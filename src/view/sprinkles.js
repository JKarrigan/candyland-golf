/* How a loose sprinkle flies, bounces, tips over and comes to lie on whatever is below it. */
import * as THREE from 'three'

/** The sprinkle's shape at size 1: a capsule along its own y axis. */
export const RADIUS = 0.026, HALF = 0.05
const STEP = 1 / 60
const WALL = 0.03 // ground this far above a sprinkle is a wall, not something to land on

const A = new THREE.Vector3(), B = new THREE.Vector3(), Q = new THREE.Quaternion(), PART = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0)

/** o: { p, v, q, spin, size, g, drag, bounce, lying }. ground: (x, z) => height. */
export function moveSprinkle(o, dt, ground) {
  for (let left = dt; left > 1e-6; left -= STEP) step(o, Math.min(left, STEP), ground)
}

function fly(o, dt, ground) {
  const { p, v } = o, k = Math.exp(-o.drag * dt)
  v.x *= k; v.z *= k
  v.y = v.y * Math.exp(-o.drag * 0.5 * dt) - o.g * dt
  // Sideways first, so that running into something and dropping onto it are told apart.
  const x = p.x + v.x * dt, z = p.z + v.z * dt, wall = p.y + WALL
  if (ground(x, z) > wall && ground(p.x, p.z) <= wall) { v.x *= -0.35; v.z *= -0.35 } else { p.x = x; p.z = z }
  p.y += v.y * dt
  const w = o.spin.length()
  if (w > 1e-4) o.q.premultiply(Q.setFromAxisAngle(A.copy(o.spin).divideScalar(w), w * dt)).normalize()
}

function step(o, dt, ground) {
  const { p, v } = o, half = HALF * o.size, r = RADIUS * o.size, top = p.y + WALL
  if (!o.lying) fly(o, dt, ground)
  A.copy(UP).applyQuaternion(o.q)
  const flat = Math.hypot(A.x, A.z)

  // What the middle and the two ends stand on. An end inside a wall is no support: it pushes the sprinkle away.
  const mid = ground(p.x, p.z), one = ground(p.x + A.x * half, p.z + A.z * half), two = ground(p.x - A.x * half, p.z - A.z * half)
  const holds = h => h <= top || h <= mid + half * flat
  let rest = mid <= top ? mid + r : -Infinity, push = 0
  if (holds(one)) rest = Math.max(rest, one + r - A.y * half); else push -= 1
  if (holds(two)) rest = Math.max(rest, two + r + A.y * half); else push += 1
  // In a corner pushing is not enough: turn as well, until it fits.
  if (!holds(one) || !holds(two)) o.q.premultiply(Q.setFromAxisAngle(UP, 4 * dt))
  // Hanging over an edge by one end: slip off.
  if (p.y <= rest && mid + r < rest - half) push += one > two ? -1 : 1
  if (flat > 0.02) { p.x += (A.x / flat) * push * 0.8 * dt; p.z += (A.z / flat) * push * 0.8 * dt }

  if (o.lying && p.y > rest + 0.04) o.lying = false
  if (!o.lying && p.y > rest) return
  p.y = o.lying ? Math.max(rest, p.y - 0.8 * dt) : rest
  if (!o.lying && v.y < 0) {
    v.y *= -o.bounce
    v.x *= 0.5; v.z *= 0.5
    o.spin.multiplyScalar(0.3)
    if (v.y < 0.25) { o.lying = true; v.set(0, 0, 0); o.spin.set(0, 0, 0) }
  }

  // Tip over until it lies along the surface.
  if (flat > 0.02) {
    const rise = (one - two) / (2 * half * flat)
    B.set(A.x / flat, Math.abs(rise) < 1 ? rise : 0, A.z / flat).normalize()
  } else B.set(1, 0, 0)
  o.q.premultiply(PART.identity().slerp(Q.setFromUnitVectors(A, B), 1 - Math.exp(-16 * dt))).normalize()
}
