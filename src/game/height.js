/*
 * How high the turf is, in board units.
 *
 * The physics plays on a flat board where slopes and mounds are only pushes. The course
 * models draw them as real height with the same formulas (PLAN.md), and the ball, the
 * flag, the pieces and the aim line are lifted to match.
 */

import './physics.js'

const { levelAt, moundAt, ropeAt, deckLift, bridgeUp } = globalThis.GolfPhysics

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
