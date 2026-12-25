// The mechanics of the fourteen landmark holes, each on a plain board of its own.
import test from 'node:test'
import assert from 'node:assert/strict'
import { P, HOLES } from '../src/game/index.js'
import { heightAt, ballHeight, ballLift, liftAt } from '../src/game/height.js'

const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) < e, `${a} should be ${b}`)
const box = extra => P.compile({ fairway: [P.rect(0, 0, 1000, 400)], tee: [100, 200], cup: [900, 40], ...extra })

/** Putt and play on to the end, looking at every step. */
function play(course, angle, power, { t = 0, at = course.tee, look, stones } = {}) {
  const sim = P.createSim(course, t, stones), seen = []
  P.place(sim, ...at)
  P.putt(sim, angle, power)
  for (let i = 0; i < 240 * 40 && P.GOING.includes(sim.ball.state); i++) {
    P.step(sim)
    look?.(sim)
    seen.push(...sim.events)
    sim.events.length = 0
  }
  return { sim, ball: sim.ball, seen, types: seen.map(e => e.type) }
}

// ── Solids ──

test('a solid is a wall up to its height, and a ball that lands on top always comes off again', () => {
  const block = h => box({ solids: [{ poly: P.rect(300, 0, 100, 400), h }], springs: [{ x: 200, y: 200, r: 34 }], fairway: [P.rect(0, 0, 4000, 400)] })
  assert.ok(play(block(90), 0, 0.8).ball.x < 300, 'too high for a hop off jelly')
  assert.ok(play(block(20), 0, 0.8).ball.x > 400, 'low enough')
  for (const power of [0.35, 0.4, 0.45, 0.5, 0.55]) {
    const { ball } = play(block(30), 0, power)
    assert.equal(ball.state, 'rest')
    assert.ok(ball.x < 300 || ball.x > 400)
  }
})

// ── The mill ──

const mill = (phase, speed = 1e-9) => box({ sails: [{ x: 300, y: 200, dir: 0, hub: 104, len: 100, w: 24, speed, phase }] })

test('a blade across the door stops the ball, between two blades it rolls through', () => {
  const shut = play(mill(0), 0, 0.5)
  assert.ok(shut.ball.x < 300 && shut.types.includes('sail'))
  assert.ok(play(mill(Math.PI / 4), 0, 0.5).ball.x > 320)
})

test('a turning blade shoves the ball the way it goes', () => {
  // A ball waiting right under the axle. Turning forwards, a blade moves towards +y down there.
  for (const way of [1, -1]) {
    const sim = P.createSim(mill(-0.4 * way, 2 * way))
    P.place(sim, 300, 200)
    for (let i = 0; i < 240; i++) P.step(sim)
    assert.ok((sim.ball.y - 200) * way > 15, `swept aside, to ${sim.ball.y}`)
  }
})

test('no ball is ever kept between the blades and the wall of the mill', () => {
  const c = box({ sails: [{ x: 290, y: 200, dir: 0, hub: 76, len: 72, w: 20, speed: 2 }], solids: [{ poly: P.rect(300, 120, 130, 48), h: 70 }, { poly: P.rect(300, 232, 130, 48), h: 70 }] })
  for (let i = 0; i < 40; i++) {
    const { sim, ball } = play(c, (i - 20) * 0.05, 0.3 + (i % 5) * 0.15, { t: i * 0.31 })
    assert.ok(ball.state !== 'moving' && sim.t - i * 0.31 < 15, `shot ${i} took ${sim.t - i * 0.31}`)
  }
})

// ── Terraces ──

const terrace = { levels: [{ area: P.rect(-100, -100, 400, 600), z: 28, ledge: true }], fairway: [P.rect(0, 0, 2000, 400)], cup: [1900, 40] }

test('off a ledge the ball flies, and never jumps on the screen', () => {
  const c = box(terrace)
  for (const power of [0.32, 0.5, 0.9]) {
    let last = null, most = 0
    const { ball, types } = play(c, 0, power, { look: ({ ball: b }) => {
      const h = ballHeight(c, b.x, b.y, P.BALL_R) + b.z
      if (last != null) most = Math.max(most, Math.abs(h - last))
      last = h
    } })
    assert.equal(types.filter(t => t === 'ledge').length, 1)
    assert.ok(ball.x > 300 && ball.state === 'rest')
    assert.ok(most < 1.3, `a step of ${most}`)
    near(last, P.BALL_R, 1e-6)
  }
})

test('from below a ledge is a wall', () => {
  const { ball, types } = play(box(terrace), Math.PI, 0.8, { at: [600, 200] })
  assert.ok(ball.x > 305 && types.includes('wall') && !types.includes('ledge'))
  near(heightAt(box(terrace), 299, 200), 28)
  near(heightAt(box(terrace), 301, 200), 0)
})

test('a ball that rolls off very slowly still comes clear of the edge', () => {
  const c = box({ ...terrace, tee: [270, 200] })
  for (let p = 0.07; p < 0.14; p += 0.004) {
    const { ball } = play(c, 0, p)
    assert.ok(ball.x <= 300 || ball.x >= 309, `it stopped at ${ball.x}`)
  }
})

test('the rail of the course holds a ball that falls off a terrace', () => {
  const c = box({ ...terrace, fairway: [P.rect(0, 0, 360, 400)], cup: [340, 40] })
  for (const power of [0.5, 0.8, 1]) for (const a of [0, 0.4, -0.7]) assert.notEqual(play(c, a, power).ball.state, 'lost')
})

// ── The bucket wheel ──

const wheel = phase => box({
  tee: [300, 200], cup: [900, 200],
  wheels: [{ x: 492.5, y: 200, r: 96, axle: 29, buckets: 6, speed: 1, phase, dock: 70, from: [400, 200], to: [600, 200], out: 170 }],
  water: [P.rect(400, 0, 185, 400)], levels: [{ area: P.rect(585, -100, 1000, 600), z: 60, ledge: true }],
})

test('a bucket lifts the ball to the upper lawn; without one it splashes', () => {
  let up = 0
  for (let i = 0; i < 40; i++) {
    const c = wheel((i / 40) * (Math.PI / 3))
    let last = null, most = 0
    const { ball, types } = play(c, 0, 0.4, { look: ({ ball: b }) => {
      const h = heightAt(c, b.x, b.y) + b.z
      if (last != null && b.state !== 'splash') most = Math.max(most, Math.abs(h - last))
      last = h
    } })
    if (types.includes('liftIn')) {
      up++
      assert.ok(types.includes('liftOut') && ball.x > 600 && ball.y === 200, `${ball.x}, ${ball.y}`)
      assert.ok(most < 2, `a step of ${most}`)
    } else assert.equal(ball.state, 'splash')
  }
  assert.ok(up > 16 && up < 28, `${up} of 40 found a bucket`)
})

// ── The turntable ──

const table = (speed, more = {}) => box({ fairway: [P.rect(0, 0, 1000, 600)], tee: [100, 560], cup: [612, 300], ride: { x: 500, y: 300, r: 165, speed, cup: { d: 112, a: 0 }, column: 26, riders: [50, 110, 180, 250, 310].map(a => ({ a, d: 145, r: 13 })) }, ...more })

test('the cup rides round, and a ball in it goes along until it lies still and after', () => {
  const c = table(0.5), sim = P.createSim(c), at = t => P.cupAt(c, t)
  near(at(0).x, 612)
  near(at(0).y, 300)
  near(at(Math.PI).x, 500, 1e-6)
  near(at(Math.PI).y, 412, 1e-6)
  // Laid down just in front of the cup, moving with the floor and a little faster.
  P.place(sim, 612, 280)
  sim.ball.vx = 0
  sim.ball.vy = 56 + 110
  sim.ball.state = 'moving'
  for (let i = 0; i < 240 * 8; i++) {
    P.step(sim)
    if (sim.ball.state !== 'sunk') continue
    const p = at(sim.t)
    assert.ok(Math.hypot(sim.ball.x - p.x, sim.ball.y - p.y) <= P.CUP_R - P.BALL_R + 0.5)
  }
  assert.equal(sim.ball.state, 'sunk')
  assert.ok(sim.ball.still && Math.abs(sim.ball.z + P.CUP_DEPTH) < 0.5)
  assert.equal(c.well.x, 612, 'the course itself is not changed')
})

test('no ball stays on the turntable, not even behind a horse', () => {
  const c = table(0.4)
  for (let i = 0; i < 60; i++) {
    const a = i * 1.1, d = 45 + (i * 37) % 110, sim = P.createSim(c, i * 0.7)
    P.place(sim, 500 + Math.cos(a) * d, 300 + Math.sin(a) * d)
    P.putt(sim, a * 2, 0.05)
    P.settle(sim)
    if (sim.ball.state === 'sunk') continue
    assert.equal(sim.ball.state, 'rest')
    assert.ok(Math.hypot(sim.ball.x - 500, sim.ball.y - 300) > 160, `shot ${i} stopped on it`)
    assert.ok(sim.t - i * 0.7 < 15)
  }
  assert.ok(liftAt(c, 530, 300) > 2.5 && liftAt(c, 500, 480) === 0, 'it is a disc a little above the turf')
})

// ── The train ──

const line = { track: { x: 540, y: 300, w: 300, h: 170, r: 150 }, count: 2, cars: 2, gap: 4, speed: 200 }

test('the trains go round their track without a jump, engine first, evenly spread', () => {
  const all = P.trackLength(line.track)
  for (let i = 0; i < 400; i++) {
    const a = P.trackAt(line.track, (i / 400) * all), b = P.trackAt(line.track, ((i + 1) / 400) * all)
    near(Math.hypot(b.x - a.x, b.y - a.y), all / 400, 0.02)
  }
  const [e, car, car2, other] = [[0, 0], [0, 1], [0, 2], [1, 0]].map(q => P.trainAt(line, 1, ...q))
  near(e.x - car.x, P.TRAIN.engine / 2 + 4 + P.TRAIN.car / 2)
  assert.ok(car2.x < car.x)
  near(e.x + other.x, 1080)
  near(e.y + other.y, 600)
})

test('a train shoves the ball along, and does not swallow it', () => {
  const c = box({ fairway: [P.rect(0, 0, 1100, 600)], trains: [line], tee: [600, 130], cup: [1050, 40] }), sim = P.createSim(c)
  let hits = 0
  for (let i = 0; i < 240 * 6; i++) {
    P.step(sim)
    hits += sim.events.filter(e => e.type === 'train').length
    sim.events.length = 0
    for (let k = 0; k < 3; k++) for (let n = 0; n < 2; n++) {
      const p = P.trainAt(line, sim.t, n, k), dx = sim.ball.x - p.x, dy = sim.ball.y - p.y, s = Math.sin(p.angle), q = Math.cos(p.angle)
      assert.ok(Math.abs(dx * q + dy * s) > 20 || Math.abs(dy * q - dx * s) > 14, 'the ball is inside the train')
    }
  }
  assert.ok(hits > 0 && sim.ball.x > 650, `shoved to ${sim.ball.x}`)
})

// ── Curling ──

const rink = (stones, more = {}) => box({ stones, cup: [700, 200], ...more })

test('a stone takes over most of a hard hit, moves on and stays where it stops', () => {
  const c = rink([{ x: 300, y: 200, r: 20 }]), { sim, types } = play(c, 0, 0.8)
  P.settle(sim)
  assert.ok(types.includes('stone'))
  assert.ok(sim.stones[0].x > 340 && sim.stones[0].vx === 0)
  assert.equal(c.stones[0].x, 300)
  // The next stroke goes on with the same stones, the next player starts afresh.
  near(P.createSim(c, 0, sim.stones).stones[0].x, sim.stones[0].x)
  near(P.createSim(c).stones[0].x, 300)
  const x = sim.stones[0].x
  P.place(sim, 100, 200)
  near(sim.stones[0].x, x)
  P.resetStones(sim)
  near(sim.stones[0].x, 300)
})

test('stones knock each other and stay on the course, clear of each other', () => {
  const c = rink([[300, 200], [345, 190], [345, 235], [390, 210]].map(([x, y]) => ({ x, y, r: 20 })), { fairway: [P.rect(0, 100, 1000, 200)] })
  for (let i = 0; i < 12; i++) {
    const { sim } = play(c, (i - 6) * 0.02, 1)
    P.settle(sim)
    for (const s of sim.stones) {
      assert.ok(s.x > 19 && s.x < 981 && s.y > 119 && s.y < 281, `${s.x}, ${s.y}`)
      for (const o of sim.stones) if (o !== s) assert.ok(Math.hypot(o.x - s.x, o.y - s.y) > 39)
    }
  }
})

test('no stone ever stays on the cup', () => {
  for (let i = 0; i < 40; i++) {
    const sim = P.createSim(rink([{ x: 640, y: 200, r: 20 }, { x: 745, y: 200, r: 20 }, { x: 700, y: 160, r: 20 }, { x: 700, y: 240, r: 20 }]))
    P.place(sim, 60, 60)
    sim.stones[0].vx = 40 + i * 7
    sim.stones[0].vy = (i % 5) - 2
    P.settle(sim)
    for (const s of sim.stones) assert.ok(Math.hypot(s.x - 700, s.y - 200) >= 20 + P.CUP_R, `shot ${i}: ${s.x}, ${s.y}`)
  }
})

// ── The drawbridge ──

const moat = phase => box({ water: [P.rect(308, 0, 78, 400)], drawbridges: [{ area: P.rect(300, 160, 94, 80), dir: 0, period: 8, open: 0.5, phase }] })

test('a drawbridge that is down is a bridge, one that is up is not, and shuts the way from behind', () => {
  assert.ok(play(moat(0), 0, 0.6).ball.x > 394)
  assert.equal(play(moat(0.7), 0, 0.6).ball.state, 'splash')
  const back = play(moat(0.7), Math.PI, 0.5, { at: [600, 200] })
  assert.ok(back.ball.x > 394 && back.types.includes('bridge'))
  assert.ok(P.bridgeUp(moat(0).drawbridges[0], 1) === 0 && P.bridgeUp(moat(0).drawbridges[0], 6) === 1)
})

test('a rising drawbridge tips the ball on it over its hinge, smoothly', () => {
  const c = moat(0)
  for (const x of [303, 330, 350, 380, 392]) {
    const sim = P.createSim(c, 2)
    P.place(sim, 250, 200)
    Object.assign(sim.ball, { x, y: 200 })
    let last = null, most = 0, high = 0, types = []
    for (let i = 0; i < 240 * 5; i++) {
      P.step(sim)
      const h = ballLift(c, sim.ball, sim.t) + sim.ball.z
      if (last != null) most = Math.max(most, Math.abs(h - last))
      last = h
      high = Math.max(high, h)
      types.push(...sim.events.map(e => e.type))
      sim.events.length = 0
    }
    assert.ok(sim.ball.x > 394, `from ${x} it came to ${sim.ball.x}, ${sim.ball.state}`)
    assert.ok(types.includes('bridge'))
    assert.ok(most < 2.5, `a step of ${most}`)
    if (x < 340) assert.ok(high > 15, `lifted ${high}`)
  }
})

test('a ball is never put back where the bridge was', () => {
  const sim = P.createSim(moat(0.7))
  P.place(sim, 340, 200)
  assert.ok(sim.ball.x < 300)
})

// ── The cannon ──

test('the cannon waits a second, then drops the ball where it says', () => {
  const c = box({ cannons: [{ x: 250, y: 200, r: 24, to: [700, 150], hang: 1.4 }], blocks: [P.bar(450, 0, 450, 400, 26)] })
  let high = 0
  const { sim, seen, types } = play(c, 0, 0.45, { look: s => { high = Math.max(high, s.ball.z) } })
  const fired = types.indexOf('cannonFire')
  const land = seen.slice(fired).find(e => e.type === 'land')
  assert.ok(types.indexOf('cannonIn') >= 0 && fired > types.indexOf('cannonIn'))
  assert.ok(Math.hypot(land.x - 700, land.y - 150) < 4, `${land.x}, ${land.y}`)
  assert.ok(high > 100 && sim.ball.x > 463 && sim.ball.state === 'rest')
  assert.ok(!play(box({ cannons: c.cannons, fairway: [P.rect(0, 0, 4000, 400)] }), 0, 1).types.includes('cannonIn'), 'far too fast it skips over the basket')
})

// ── The bear ──

test('the bear swallows a ball that rolls in at his mouth, and spits it into the den', () => {
  const def = HOLES[11], c = P.compile({ ...def, gates: [], bumpers: [], sliders: [] })
  const aim = Math.atan2(300 - c.tee[1], 560 - c.tee[0])
  let fed = 0
  for (const power of [0.7, 0.8, 0.9]) {
    const { types, ball } = play(c, aim, power)
    if (!types.includes('gulp')) continue
    fed++
    assert.ok(types.indexOf('spit') > types.indexOf('gulp') && !types.includes('burp') && !types.includes('cannonFire'), types.join())
    assert.ok(Math.hypot(ball.x - c.cup[0], ball.y - c.cup[1]) < 160, `${ball.x}, ${ball.y}`)
  }
  assert.ok(fed, 'from the tee you can putt straight into his mouth')
})

// ── All of them ──

test('no putt on a landmark hole or in the Sweet 18 gets stuck, and none leaves a course it should not', () => {
  for (const n of [3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 20, 24, 27, 31, 34, 35, 36]) {
    const def = HOLES[n - 1], c = P.compile(def)
    for (let i = 0; i < 60; i++) {
      const t = i * 0.37, sim = P.createSim(c, t)
      P.putt(sim, i * 2.39996, 0.2 + ((i * 7) % 17) / 20)
      const end = P.settle(sim)
      assert.ok(['rest', 'sunk', 'splash'].includes(end), `${def.name}, putt ${i}: ${end}`)
      if (end === 'rest') assert.ok(!c.solids.some(s => P.inPoly(s.poly, sim.ball.x, sim.ball.y)) && !P.inAny(c.blocks, sim.ball.x, sim.ball.y), `${def.name}, putt ${i} lies inside something`)
    }
  }
})
