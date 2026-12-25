// How hard is a hole for a person? A player who picks sensible putts but has shaky hands plays it many times.
//   node tools/difficulty.mjs 19 20 21      hole numbers; all of them without arguments. Runs on all cores but three,
// or on as many as WORKERS= says.
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads'
import { availableParallelism } from 'node:os'
import { HOLES, distanceField } from '../tests/solver.mjs'

const ROUNDS = 24, PART = 4, MAX = 10
const P = globalThis.GolfPhysics

function play(def, seed) {
  // Small repeatable random numbers.
  let s = seed
  const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32)
  const gauss = () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(6.283 * rnd())
  const course = P.compile(def), dist = distanceField(course)
  const scores = []
  const shot = (at, t, angle, power, stones) => {
    const sim = P.createSim(course, t, stones)
    P.place(sim, ...at)
    P.putt(sim, angle, power)
    const end = P.settle(sim), b = sim.ball
    // What is left after this putt, in strokes, roughly.
    const cost = end === 'sunk' ? 0 : end === 'rest' ? 1 + Math.min(4, dist(b.x, b.y) / 330) : 2 + Math.min(4, dist(...at) / 330)
    return { end, cost, at: [b.x, b.y], t: sim.t, stones: sim.stones }
  }
  for (let r = 0; r < PART; r++) {
    let at = def.tee, t = rnd() * 10, n = 0, stones
    while (n < MAX) {
      const plans = []
      for (let a = 0; a < 48; a++) for (let p = 1; p <= 7; p++) {
        const angle = ((a + rnd()) / 48) * 6.283, power = (p / 7) ** 1.2
        plans.push({ angle, power, cost: shot(at, t, angle, power, stones).cost })
      }
      plans.sort((a, b) => a.cost - b.cost)
      // Of the best ideas, take the one that forgives the most.
      const noisy = q => shot(at, t + rnd() * 0.35, q.angle + gauss() * 0.035, Math.min(1, q.power * (1 + gauss() * 0.07)), stones)
      for (const q of plans.slice(0, 8)) { q.cost = 0; for (let k = 0; k < 6; k++) q.cost += noisy(q).cost }
      const best = plans.slice(0, 8).reduce((a, b) => (b.cost < a.cost ? b : a))
      const out = noisy(best)
      n++
      t = out.t + 1 + rnd() * 3
      stones = out.stones
      if (out.end === 'sunk') break
      if (out.end === 'rest') at = out.at
      else n++
    }
    scores.push(Math.min(MAX, n))
  }
  return scores
}

if (isMainThread) {
  const want = process.argv.slice(2).map(Number)
  const todo = (want.length ? want : HOLES.map((_, i) => i + 1)), rows = []
  const queue = todo.flatMap(n => Array.from({ length: ROUNDS / PART }, (_, k) => [n, k]))
  await Promise.all(Array.from({ length: Number(process.env.WORKERS) || Math.max(1, availableParallelism() - 3) }, () => new Promise(done => {
    const w = new Worker(new URL(import.meta.url), { workerData: 1 })
    const next = () => { const job = queue.shift(); if (job) w.postMessage(job); else { w.terminate(); done() } }
    w.on('message', m => { const r = rows.find(q => q.n === m.n); r ? r.scores.push(...m.scores) : rows.push(m); next() })
    next()
  })))
  rows.sort((a, b) => a.n - b.n)
  const mean = l => l.reduce((a, b) => a + b, 0) / l.length
  for (const { n, scores } of rows) {
    const d = HOLES[n - 1], m = mean(scores)
    console.log(String(n).padStart(2), d.name.padEnd(19), `par ${d.par}  average ${m.toFixed(1)}  (${m - d.par >= 0 ? '+' : ''}${(m - d.par).toFixed(1)})  aces ${scores.filter(s => s === 1).length}  picked up ${scores.filter(s => s >= MAX).length}`)
  }
  for (const [name, a, b] of [['Sweet', 1, 18], ['Sour', 19, 36]]) {
    const l = rows.filter(r => r.n >= a && r.n <= b)
    if (l.length === 18) console.log(name, 'round:', l.reduce((q, r) => q + mean(r.scores), 0).toFixed(1), 'strokes, par', l.reduce((q, r) => q + HOLES[r.n - 1].par, 0))
  }
} else parentPort.on('message', ([n, k]) => parentPort.postMessage({ n, scores: play(HOLES[n - 1], n * 7919 + k * 104729) }))
