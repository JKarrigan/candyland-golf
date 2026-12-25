import test from 'node:test'
import assert from 'node:assert/strict'
import { P, HOLES } from '../src/game/index.js'
import { heightAt, gradientAt, ballHeight, liftAt, seenAt, aimedAt } from '../src/game/height.js'

const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) < e, `${a} should be ${b}`)

test('flat holes are flat', () => {
  for (const def of HOLES) {
    if (def.slopes || def.mounds || def.levels) continue
    const c = P.compile(def)
    for (let x = 0; x < 1000; x += 90) for (let y = 0; y < 600; y += 90) assert.equal(heightAt(c, x, y), 0)
  }
})

// Holes that made room for the landmarks, still good for the formulas.
const board = extra => P.compile({ tee: [160, 300], cup: [800, 215], fairway: [P.rect(90, 80, 820, 440)], ...extra })
const HILL = board({ slopes: [{ area: P.rect(350, 145, 230, 310), dir: 180, a: 270 }] })
const VOLCANO = board({ tee: [165, 300], cup: [670, 300], mounds: [{ x: 670, y: 300, r0: 40, r1: 160, a: 250 }] })

test('a slope climbs to 16 against the push and stays there', () => {
  const c = HILL
  near(heightAt(c, ...c.tee), 0)
  near(heightAt(c, 350, 300), 0)
  near(heightAt(c, 465, 300), 8)
  near(heightAt(c, 580, 300), 16)
  near(heightAt(c, 900, 160), 16)
  near(heightAt(c, ...c.cup), 16)
  // The rails beside the slope climb with it.
  near(heightAt(c, 465, 130), 8)
})

test('a mound is a hill of 30 with the cup on top, hole 10 three bowls of 14', () => {
  const hill = VOLCANO
  near(heightAt(hill, ...hill.cup), 30)
  near(heightAt(hill, 670 + 100, 300), 15)
  near(heightAt(hill, 670 + 160, 300), 0)
  const bowl = P.compile(HOLES[9])
  for (const m of bowl.mounds) {
    near(heightAt(bowl, m.x, m.y), -14)
    near(heightAt(bowl, m.x, m.y - m.r1), 0)
  }
  assert.ok(heightAt(bowl, ...bowl.cup) < -5)
})

test('raw holes and compiled courses give the same height', () => {
  for (const def of HOLES) {
    const c = P.compile(def)
    for (let x = 50; x < 1000; x += 110) for (let y = 50; y < 600; y += 110) near(heightAt(def, x, y), heightAt(c, x, y))
  }
})

test('slopes and mounds push downhill', () => {
  for (const def of HOLES) {
    const c = P.compile(def)
    for (const m of c.mounds) {
      const r = (m.r0 + m.r1) / 2
      const [gx] = gradientAt(c, m.x + r, m.y)
      assert.equal(Math.sign(-gx), Math.sign(m.a))
    }
    for (const s of c.slopes) {
      const [px, py] = s.area.reduce((a, p) => [a[0] + p[0] / 4, a[1] + p[1] / 4], [0, 0])
      const [gx, gy] = gradientAt(c, px, py)
      assert.ok(gx * s.v[0] + gy * s.v[1] < 0)
    }
  }
})

test('there is no step anywhere a ball can roll, other than a ledge', () => {
  for (const def of HOLES) {
    const c = P.compile(def)
    const open = (x, y) => P.inAny(c.fairway, x, y) && !P.inAny(c.blocks, x, y) && !P.inAny(c.water, x, y)
    const on = (x, y) => c.levels.map((l, i) => (l.ledge && P.inPoly(l.area, x, y) ? i : '')).join()
    for (let y = 60; y < 1020; y += 40) for (let x = 60; x < 1720; x += 2) for (const [a, b] of [[x, y], [y * 1.7, x * 0.6]]) for (const [dx, dy] of [[2, 0], [0, 2]]) {
      if (!open(a, b) || !open(a + dx, b + dy)) continue
      if (on(a, b) !== on(a + dx, b + dy)) continue
      assert.ok(Math.abs(heightAt(c, a + dx, b + dy) - heightAt(c, a, b)) < 1.5, `${def.name} at ${a}, ${b}`)
    }
  }
})

test('a ball on a slope sits a little higher than on the level, never lower', () => {
  const c = VOLCANO
  near(ballHeight(c, ...c.tee, 9), 9)
  assert.ok(ballHeight(c, 770, 300, 9) > heightAt(c, 770, 300) + 9)
})

test('bridge planks and ramps raise the ball a little, and only there', () => {
  const river = P.compile(HOLES[3])
  near(liftAt(river, 460, 560), 1.1)
  near(liftAt(river, 460, 620), 0)
  near(liftAt(river, ...river.tee), 0)
  // No hole has a yellow ramp any more, but the game still knows them.
  assert.ok(HOLES.every(h => !h.jumps))
  const canyon = board({ jumps: [{ area: P.rect(330, 200, 80, 200), dir: 0 }] })
  near(liftAt(canyon, 320, 300), 0)
  assert.ok(liftAt(canyon, 345, 300) < 1 && liftAt(canyon, 405, 300) > 2.5)
  near(liftAt(canyon, 420, 300), 0)
})

test('every tunnel runs downhill, steeply enough for its shaft and its spout', () => {
  for (const def of HOLES) for (const t of P.compile(def).tubes) {
    near(t.drop, heightAt(def, ...t.in) - heightAt(def, ...t.out))
    // The middle of the pipe where it leaves the shaft, and where it lies on the turf, from the same level.
    assert.ok(t.drop - t.depth + 11 >= 12.5, `${def.name}: ${t.drop} down, ${t.depth} deep`)
  }
})

test('hole 17 goes down a step from ring to ring, hole 14 down its third leg', () => {
  const maze = P.compile(HOLES[16])
  near(heightAt(maze, ...maze.tee), 120)
  near(heightAt(maze, 700, 101), 56)
  near(heightAt(maze, 660, 550), 28)
  near(P.levelAt(maze, ...maze.cup), 0)
  const bolt = P.compile(HOLES[13])
  near(heightAt(bolt, ...bolt.tee), 44)
  near(heightAt(bolt, 745, 378), 22, 1)
  near(heightAt(bolt, ...bolt.cup), 0)
})

test('pointing at a loop aims at the loop, and moving off it never makes the aim jump', () => {
  const c = P.compile(HOLES[24]), [tx, ty] = c.tee, l = c.loops[0], b = { x: tx, y: ty }, base = heightAt(c, l.x, l.y)
  const eye = [tx - 260, ty + 20, heightAt(c, tx, ty) + 230], aim = (y, z) => { const p = aimedAt(c, b, eye, [l.x - eye[0], y - eye[1], z - eye[2]]); return Math.atan2(p[1] - ty, p[0] - tx) }
  near(aim(l.y, base + l.r), Math.atan2(l.y - ty, l.x - tx), 0.01)
  let was = aim(l.y - 200, base + l.r)
  for (let y = l.y - 199; y < l.y + 200; y++) { const a = aim(y, base + l.r); assert.ok(Math.abs(a - was) < 0.03, `jumps at ${y}`); was = a }
})

test('the pointer finds the very spot on the turf that lies under it, on every hole', () => {
  // From a camera behind the tee, one beside it and a steep one: what it sees of a spot leads back to that spot, unless something higher hides it.
  for (const def of HOLES) {
    const c = P.compile(def), [tx, ty] = def.tee, base = heightAt(c, tx, ty)
    let seen = 0, all = 0
    for (const [dx, dy, up] of [[-300, 250, 420], [0, 450, 480], [150, 300, 600]]) for (let a = 0; a < 24; a++) for (let r = 40; r <= 520; r += 40) {
      const x = tx + r * Math.cos(a * Math.PI / 12), y = ty + r * Math.sin(a * Math.PI / 12)
      // Right beside a ledge a hair to the side is another level.
      if (!P.inAny(c.fairway, x, y) || [[7, 0], [-7, 0], [0, 7], [0, -7]].some(([i, j]) => Math.abs(heightAt(c, x + i, y + j) - heightAt(c, x, y)) > 10)) continue
      const eye = [tx + dx, ty + dy, base + up], h = heightAt(c, x, y), p = seenAt(c, eye, [x - eye[0], y - eye[1], h - eye[2]])
      all++
      if (Math.hypot(p[0] - x, p[1] - y) < 1.5) seen++
      else assert.ok(Math.hypot(p[0] - eye[0], p[1] - eye[1]) < Math.hypot(x - eye[0], y - eye[1]), `${def.name}: looks through the turf at ${x | 0}, ${y | 0}`)
    }
    assert.ok(seen > all * 0.85, `${def.name}: found ${seen} of ${all}`)
  }
})
