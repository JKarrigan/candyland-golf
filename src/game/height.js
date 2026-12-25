/*
 * How high the turf is, in board units.
 *
 * The physics plays on a flat board where slopes and mounds are only pushes. The course
 * models draw them as real height with the same formulas (PLAN.md), and the ball, the
 * flag, the pieces and the aim line are lifted to match.
 */

import './physics.js'

const { levelAt, moundAt, ropeAt, deckLift, bridgeUp, inAny } = globalThis.GolfPhysics

export const SLOPE_H = 16
export const { MOUND_H, BOWL_H } = globalThis.GolfPhysics

const smooth = t => t * t * (3 - 2 * t)
const clamp01 = t => (t < 0 ? 0 : t > 1 ? 1 : t)

/** The unit vector a slope pushes along, from a raw hole (`dir`) or a compiled course (`v`). */
const push = s => s.v || [Math.cos((s.dir * Math.PI) / 180), Math.sin((s.dir * Math.PI) / 180)]

export function heightAt(course, x, y) {
  let h = course.levels?.length ? levelAt(course, x, y) : 0
  for (const s of course.slopes || []) {
    // Rises against its push, then stays level beyond the high side.
    const [vx, vy] = push(s)
    let lo = Infinity, hi = -Infinity
    for (const [px, py] of s.area) {
      const d = px * vx + py * vy
      if (d < lo) lo = d
      if (d > hi) hi = d
    }
    h += SLOPE_H * clamp01((hi - (x * vx + y * vy)) / (hi - lo))
  }
  return h + moundAt(course, x, y)
}

/** How far inside a convex area a point is, in board units; negative outside. */
function inside(area, x, y) {
  let turn = 0
  for (let i = 0, j = area.length - 1; i < area.length; j = i++) turn += area[j][0] * area[i][1] - area[i][0] * area[j][1]
  let d = Infinity
  for (let i = 0, j = area.length - 1; i < area.length; j = i++) {
    const ex = area[i][0] - area[j][0], ey = area[i][1] - area[j][1]
    d = Math.min(d, (Math.sign(turn) * (ex * (y - area[j][1]) - ey * (x - area[j][0]))) / Math.hypot(ex, ey))
  }
  return d
}

/** Discs stand this far above the turf in the middle and 0.6 at their edge. */
export const DISC_H = 3

/**
 * How far things laid on the turf raise the ball: the planks of a bridge, a spinning disc, the rope round a tunnel, and a ramp that rises a little towards
 * its lip (`ramp()` in blender/course.py). With a time, also the deck of a drawbridge that is down then. A ball that a
 * drawbridge tips is much higher: see ballLift.
 */
export function liftAt(course, x, y, t = null) {
  let h = 0
  for (const a of course.bridges || []) h = Math.max(h, 1.1 * clamp01(inside(a, x, y) / 4))
  for (const d of course.drawbridges || []) if (t != null && bridgeUp(d, t) < 0.03) h = Math.max(h, clamp01(inside(d.area, x, y) / 4))
  if (course.tubes?.length) h = Math.max(h, ropeAt(course, x, y))
  for (const d of course.ride ? [...(course.discs || []), course.ride] : course.discs || []) {
    const k = Math.hypot(x - d.x, y - d.y) / d.r
    if (k < 1) h = Math.max(h, (0.6 + (DISC_H - 0.6) * (1 - k * k)) * clamp01((1 - k) * d.r / 3))
  }
  for (const j of course.jumps || []) {
    const e = inside(j.area, x, y)
    if (e <= 0) continue
    const [vx, vy] = push(j), along = j.area.map(([px, py]) => px * vx + py * vy)
    const lo = Math.min(...along), k = clamp01((x * vx + y * vy - lo) / (Math.max(...along) - lo))
    h = Math.max(h, -0.6 + (0.9 + 3.2 * k ** 1.6) * smooth(clamp01(e / 2)))
  }
  return Math.max(0, h)
}

/** What raises this ball: the deck of the drawbridge it is on, else whatever lies on the turf there. */
export const ballLift = (course, b, t) => (b.deck ? deckLift(b, t) : liftAt(course, b.x, b.y, t))

/** How steep the turf is: [dh/dx, dh/dy]. The step of a ledge is not a slope. */
export function gradientAt(course, x, y, e = 0.5) {
  if (!course.slopes?.length && !course.mounds?.length && !course.levels?.length) return [0, 0]
  const ledge = course.levels?.some(l => l.ledge)
  const steep = d => (ledge && Math.abs(d) > 4 ? 0 : d / (2 * e))
  return [
    steep(heightAt(course, x + e, y) - heightAt(course, x - e, y)),
    steep(heightAt(course, x, y + e) - heightAt(course, x, y - e)),
  ]
}

/** Height of the centre of a ball of radius r that rests on the turf at (x, y). */
export function ballHeight(course, x, y, r) {
  const [gx, gy] = gradientAt(course, x, y)
  return heightAt(course, x, y) + r * Math.sqrt(1 + gx * gx + gy * gy)
}

/** The height of the turf, and beside it that of the nearest edge, so that it carries on where the turf ends. */
function groundAt(course, x, y) {
  if (inAny(course.fairway, x, y)) return heightAt(course, x, y)
  let best = Infinity, ex = x, ey = y
  for (const poly of course.fairway) for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ax, ay] = poly[j], dx = poly[i][0] - ax, dy = poly[i][1] - ay
    const k = clamp01(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)), qx = ax + dx * k, qy = ay + dy * k
    const q = (qx - x) ** 2 + (qy - y) ** 2
    if (q < best) { best = q; ex = qx; ey = qy }
  }
  // A touch inwards: many areas end exactly on the edge.
  const l = Math.sqrt(best) || 1
  return heightAt(course, ex + ((ex - x) / l) * 2, ey + ((ey - y) / l) * 2)
}

/**
 * Where a line of sight first meets the turf: `eye` and `way` are [x, y, height] in board units, and `way` points down.
 * It has to be walked. Guessing the height and correcting it jumps to and fro over a steep ramp, and the aim with it.
 */
export function seenAt(course, eye, way) {
  let top = 60, low = -60
  for (const l of course.levels || []) top = Math.max(top, 60 + l.z, 60 + (l.to ?? l.z))
  top += SLOPE_H * (course.slopes?.length || 0)
  const at = k => [eye[0] + way[0] * k, eye[1] + way[1] * k, eye[2] + way[2] * k]
  const over = k => { const [x, y, h] = at(k); return h - groundAt(course, x, y) }
  let a = Math.max(0, (top - eye[2]) / way[2])
  const end = Math.max(a, (low - eye[2]) / way[2])
  const n = Math.max(1, Math.min(800, Math.ceil(((end - a) * Math.hypot(way[0], way[1])) / 2.5))), step = (end - a) / n
  for (let i = 0; i < n; i++, a += step) if (over(a + step) <= 0) {
    let b = a + step
    for (let j = 0; j < 12; j++) { const m = (a + b) / 2; if (over(m) > 0) a = m; else b = m }
    return at(b).slice(0, 2)
  }
  return at(end).slice(0, 2)
}

/**
 * Where a player who points along this ray wants the ball to go. Pointing at a loop that stands before the ball means the
 * loop, not the turf one sees through it; towards its rim the one fades into the other, so that the aim never jumps.
 */
export function aimedAt(course, ball, eye, way) {
  const seen = seenAt(course, eye, way)
  for (const l of course.loops || []) {
    const [vx, vy] = l.v, ahead = (l.x - ball.x) * vx + (l.y - ball.y) * vy, turn = way[0] * vx + way[1] * vy
    if (ahead < 40 || turn < 1e-3) continue
    const k = ((l.x - eye[0]) * vx + (l.y - eye[1]) * vy) / turn, x = eye[0] + way[0] * k, y = eye[1] + way[1] * k
    if (k <= 0) continue
    const d = Math.hypot(x - l.x, y - l.y, eye[2] + way[2] * k - groundAt(course, l.x, l.y) - l.r)
    const q = Math.max(0, Math.min(1, (l.r + 12 - d) / (l.r * 0.4 + 12))), w = q * q * (3 - 2 * q)
    if (w > 0) return [seen[0] + (x - seen[0]) * w, seen[1] + (y - seen[1]) * w]
  }
  return seen
}
