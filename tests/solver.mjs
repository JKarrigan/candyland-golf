// A bot that plays the holes: it tries many putts from the tee, keeps the resting
// places closest to the cup (by walking distance, not as the crow flies) and repeats.
import '../src/game/physics.js'
import '../src/game/outlines.js'
import '../src/game/holes.js'

const P = globalThis.GolfPhysics
export const { HOLES } = globalThis.GolfHoles

const CELL = 12

/** Walking distance to the cup on a grid, going round walls and water and through pipes. */
export function distanceField(course) {
  const reach = i => Math.max(...course.fairway.flat().map(p => p[i]))
  const W = Math.max(84, Math.ceil(reach(0) / CELL) + 3), H = Math.max(52, Math.ceil(reach(1) / CELL) + 3)
  const open = (i, j) => {
    const x = i * CELL, y = j * CELL
    if (!P.inAny(course.fairway, x, y)) return false
    if (course.solids.some(s => P.inPoly(s.poly, x, y))) return false
    // Jelly throws the ball over walls and water alike.
    if (P.inAny(course.blocks, x, y)) return course.springs.length > 0
    // The column of a turntable is in the way, its horses move on.
    if (course.ride && Math.hypot(x - course.ride.x, y - course.ride.y) < course.ride.column) return false
    if (course.posts.some(p => Math.hypot(x - p[0], y - p[1]) < p[2])) return false
    // Water in front of a ramp is meant to be flown over.
    return course.jumps.length > 0 || course.springs.length > 0 || !P.inAny(course.water, x, y) || P.inAny(course.bridges, x, y) || course.drawbridges.some(d => P.inPoly(d.area, x, y))
  }
  const level = (i, j) => (course.ledges.length ? P.levelAt(course, i * CELL, j * CELL) : 0)
  const d = new Float64Array(W * H).fill(Infinity)
  const cell = (x, y) => [Math.round(x / CELL), Math.round(y / CELL)]
  // A cup that rides round may be anywhere on its circle.
  const cups = course.ride ? P.circle(course.ride.x, course.ride.y, course.ride.cup.d, 60) : [course.cup]
  const queue = cups.map(c => cell(...c))
  for (const [i, j] of queue) d[j * W + i] = 0
  while (queue.length) {
    const [i, j] = queue.shift()
    const here = d[j * W + i]
    const next = []
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) if (a || b) next.push([i + a, j + b, Math.hypot(a, b) * CELL])
    for (const t of course.tubes) {
      if (Math.hypot(i * CELL - t.out[0], j * CELL - t.out[1]) < 20) next.push([...cell(...t.in), 60])
    }
    for (const c of course.cannons) if (Math.hypot(i * CELL - c.to[0], j * CELL - c.to[1]) < 20) next.push([...cell(c.x, c.y), 150])
    for (const w of course.wheels) if (Math.hypot(i * CELL - w.to[0] - w.out / 2, j * CELL - w.to[1]) < 20) next.push([...cell(w.from[0] - 14, w.from[1]), 100, true])
    for (const [ni, nj, c, lift] of next) {
      // From here back to there: a ball can't have come up a ledge, but a wheel may have lifted it.
      if (!lift && level(i, j) - level(ni, nj) > 12) continue
      if (ni < 0 || nj < 0 || ni >= W || nj >= H || !open(ni, nj)) continue
      if (here + c < d[nj * W + ni] - 1e-9) { d[nj * W + ni] = here + c; queue.push([ni, nj]) }
    }
  }
  return (x, y) => {
    const [i, j] = cell(x, y)
    let best = Infinity
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) best = Math.min(best, d[(j + b) * W + i + a] ?? Infinity)
    return best
  }
}

export function solve(def, { angles = 120, powers = 10, keep = 5, max = 6 } = {}) {
  const course = P.compile(def)
  const dist = distanceField(course)
  let spots = [{ x: def.tee[0], y: def.tee[1], t: 0, stones: undefined, shots: [] }]
  const stats = { strokes: null, aces: 0, tries: 0, never: 0, longest: 0 }
  for (let n = 1; n <= max; n++) {
    const rests = []
    for (const s of spots) {
      for (let a = 0; a < angles; a++) for (let p = 1; p <= powers; p++) {
        const sim = P.createSim(course, s.t, s.stones)
        P.place(sim, s.x, s.y)
        const angle = (a / angles) * Math.PI * 2, power = p / powers
        P.putt(sim, angle, power)
        const end = P.settle(sim)
        if (n === 1) stats.tries++
        stats.longest = Math.max(stats.longest, sim.t - s.t)
        const shot = { angle, power, t: s.t }
        if (end !== 'sunk' && end !== 'rest' && end !== 'splash' && end !== 'lost') stats.never++
        if (end === 'sunk') {
          if (n === 1) stats.aces++
          stats.strokes ??= n
          stats.shots ??= [...s.shots, shot]
        }
        if (end === 'rest') rests.push({ x: sim.ball.x, y: sim.ball.y, t: sim.t, stones: sim.stones, shots: [...s.shots, shot], d: dist(sim.ball.x, sim.ball.y) })
      }
    }
    if (stats.strokes) return stats
    rests.sort((a, b) => a.d - b.d)
    // Keep a spread of good places, not five copies of the same one.
    spots = []
    for (const r of rests) {
      if (spots.length >= keep) break
      if (spots.every(s => Math.hypot(s.x - r.x, s.y - r.y) > 25)) spots.push(r)
    }
    stats.best = spots[0]
  }
  return stats
}
