import test from 'node:test'
import assert from 'node:assert/strict'
import { HOLES } from './solver.mjs'

const P = globalThis.GolfPhysics

const { COURSES } = globalThis.GolfHoles

test('there are two courses of 18 holes, and no two holes share a name', () => {
  assert.deepEqual(COURSES.map(c => [c.from, c.to]), [[0, 18], [18, 36]])
  assert.equal(HOLES.length, 36)
  assert.equal(new Set(HOLES.map(h => h.name)).size, 36)
})

const box = extra => P.compile({ fairway: [P.rect(0, 0, 1000, 400)], tee: [100, 200], cup: [900, 200], ...extra })
const putt = (course, angle, power) => {
  const sim = P.createSim(course)
  P.putt(sim, angle, power)
  P.settle(sim)
  return sim
}

test('a putt that is too hard runs over the cup', () => {
  assert.notEqual(putt(box({ cup: [250, 200], fairway: [P.rect(0, 0, 4000, 400)] }), 0, 1).ball.state, 'sunk')
  assert.equal(putt(box({ cup: [250, 200] }), 0, 0.25).ball.state, 'sunk')
})

test('water takes the ball, a bridge does not', () => {
  const water = [P.rect(300, 0, 100, 400)]
  assert.equal(putt(box({ water }), 0, 0.7).ball.state, 'splash')
  assert.notEqual(putt(box({ water, bridges: [P.rect(290, 150, 120, 100)] }), 0, 0.7).ball.state, 'splash')
})

test('a jump needs speed', () => {
  // A lane long enough that the ball can't come back off the far wall into the water.
  const def = { fairway: [P.rect(0, 0, 4000, 400)], water: [P.rect(320, 0, 150, 400)], jumps: [{ area: P.rect(230, 100, 80, 200), dir: 0 }] }
  assert.equal(putt(box(def), 0, 0.45).ball.state, 'splash')
  assert.notEqual(putt(box(def), 0, 0.9).ball.state, 'splash')
})

test('a ball that stops in the way of a moving bar is pushed along', () => {
  const sim = P.createSim(box({ sliders: [{ from: [200, 200], to: [40, 200], half: [0, 30], r: 12, period: 4 }] }))
  for (let i = 0; i < 480 * 2; i++) P.step(sim)
  assert.ok(sim.ball.x < 60)
})

// ── The cup ──

/** Roll a ball at a cup 60 away, this fast and this far off its middle. */
const atCup = (speed, off) => {
  const sim = P.createSim(P.compile({ fairway: [P.rect(0, 0, 4000, 400)], tee: [100, 200 + off], cup: [160, 200] }))
  P.putt(sim, 0, speed / P.MAX_SPEED)
  const seen = new Set()
  let high = 0
  for (let i = 0; i < 240 * 20 && ['moving', 'sunk'].includes(sim.ball.state) && !sim.ball.still; i++) {
    P.step(sim)
    high = Math.max(high, sim.ball.z)
    for (const e of sim.events) seen.add(e.type)
    sim.events.length = 0
  }
  return { ball: sim.ball, seen, high }
}

test('a gentle ball drops in, even off centre, and ends lying on the floor of the cup', () => {
  for (const off of [0, 5, -9]) {
    const { ball } = atCup(190, off)
    assert.equal(ball.state, 'sunk')
    assert.ok(ball.still && Math.abs(ball.z + P.CUP_DEPTH) < 0.5)
    assert.ok(Math.hypot(ball.x - 160, ball.y - 200) <= P.CUP_R - P.BALL_R + 0.5)
  }
})

test('a ball that catches the edge lips out and changes direction', () => {
  const { ball, seen } = atCup(420, 11)
  assert.notEqual(ball.state, 'sunk')
  assert.ok(seen.has('lipOut'))
  assert.ok(Math.abs(ball.y - 211) > 15, `turned to ${ball.y}`)
})

test('a ball that is far too fast hops off the back of the rim', () => {
  const { ball, seen, high } = atCup(800, 0)
  assert.notEqual(ball.state, 'sunk')
  assert.ok(seen.has('lip') && high > 6)
})

test('the ball rattles about in the cup, rolling, before it lies still', () => {
  const sim = P.createSim(P.compile({ fairway: [P.rect(0, 0, 4000, 400)], tee: [100, 205], cup: [160, 200] }))
  P.putt(sim, 0, 200 / P.MAX_SPEED)
  let inside = 0, hits = 0, turned = 0, low = 0
  for (let i = 0; i < 240 * 12 && !sim.ball.still; i++) {
    P.step(sim)
    const b = sim.ball
    if (b.state === 'sunk') { inside += P.DT; turned += Math.hypot(b.wx, b.wy, b.wz) * P.DT }
    low = Math.min(low, b.z)
    hits += sim.events.filter(e => e.type === 'rattle' || e.type === 'cupFloor').length
    sim.events.length = 0
  }
  assert.ok(sim.ball.still)
  assert.ok(inside > 0.6 && inside < 3.5, `${inside.toFixed(2)} seconds`)
  assert.ok(hits >= 4, `${hits} knocks`)
  assert.ok(turned > 1.5, `turned ${turned.toFixed(1)} radians`)
  assert.ok(low >= -P.CUP_DEPTH)
})

// ── Tunnels ──

const tunnel = {
  fairway: [P.rect(0, 0, 400, 400), P.rect(500, 0, 3000, 400)], cup: [3400, 40],
  tubes: [{ in: [250, 200], out: [560, 300], dir: 0 }], levels: [{ area: P.rect(-100, -100, 550, 600), z: 60 }],
}

test('a ball drops down a tunnel and rolls out of the pipe below, faster than a crawl', () => {
  for (const power of [0.3, 0.45]) {
    const sim = P.createSim(box(tunnel)), seen = []
    P.putt(sim, 0, power)
    let low = 0, shown = null
    for (let i = 0; i < 240 * 20 && sim.ball.state !== 'rest'; i++) {
      P.step(sim)
      low = Math.min(low, sim.ball.z)
      if (sim.ball.chute) shown ??= sim.ball.x
      for (const e of sim.events) seen.push(e.type)
      sim.events.length = 0
    }
    assert.ok(Math.abs(low + 34) < 0.5, 'to the bottom of the shaft')
    assert.deepEqual(['tubeIn', 'tubeOut'].map(e => seen.filter(s => s === e).length), [1, 1])
    assert.ok(seen.includes('shaft') && seen.includes('tubeKnock'))
    assert.ok(shown < 535, 'it is first seen inside the pipe')
    assert.ok(sim.ball.x > 640 && Math.abs(sim.ball.y - 300) < 1)
  }
})

test('a ball that is much too fast hops over a tunnel, a crawling one does not get over its rope', () => {
  assert.ok(putt(box({ ...tunnel, fairway: [P.rect(0, 0, 4000, 400)], levels: [] }), 0, 1).ball.x > 300)
  const sim = P.createSim(box(tunnel))
  P.place(sim, 205, 200)
  P.putt(sim, 0, 0.07)
  assert.equal(P.settle(sim), 'rest')
  assert.ok(sim.ball.x < 226)
})

test('the end of the pipe is in the way of a ball that comes back', () => {
  const sim = P.createSim(box(tunnel))
  P.place(sim, 700, 300)
  P.putt(sim, Math.PI, 0.5)
  P.settle(sim)
  assert.ok(sim.ball.x > 558)
})

// ── The Sour 18's obstacles ──

test('a loop needs speed: enough goes round, too little comes back', () => {
  const def = { fairway: [P.rect(0, 0, 4000, 400)], cup: [3900, 40], loops: [{ x: 300, y: 200, dir: 0, r: 58, w: 64 }] }
  assert.ok(putt(box(def), 0, 1).ball.x > 400)
  assert.ok(putt(box(def), 0, 0.42).ball.x < 300)
})

test('jelly throws the ball over a wall', () => {
  const def = { fairway: [P.rect(0, 0, 4000, 400)], cup: [3900, 40], blocks: [P.bar(420, 0, 420, 400, 26)] }
  assert.ok(putt(box(def), 0, 0.7).ball.x < 420)
  assert.ok(putt(box({ ...def, springs: [{ x: 300, y: 200, r: 34 }] }), 0, 0.7).ball.x > 440)
})

test('a belt carries the ball off, and a disc turns it round', () => {
  assert.ok(putt(box({ belts: [{ area: P.rect(200, 0, 150, 400), dir: 90, v: 170 }] }), 0, 0.5).ball.y > 230)
  const a = putt(box({ discs: [{ x: 320, y: 200, r: 110, speed: 2 }] }), 0, 0.5).ball
  const b = putt(box({ discs: [{ x: 320, y: 200, r: 110, speed: -2 }] }), 0, 0.5).ball
  assert.ok(Math.abs(a.y - 200) > 20 && Math.abs(a.y + b.y - 400) < 1, 'and the other way round it is the mirror image')
})

test('a gate stops the ball only while it is shut', () => {
  const gate = phase => box({ gates: [{ a: [300, 0], b: [300, 400], period: 100, open: 0.5, phase }] })
  assert.ok(putt(gate(0.1), 0, 0.6).ball.x > 320)
  assert.ok(putt(gate(0.6), 0, 0.6).ball.x < 300)
})
