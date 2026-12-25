/*
 * The camera. One idea runs through it: from any direction there is exactly one closest place to
 * stand from which a set of points fits the picture (`fit`). Every shot is a direction plus a set of points,
 * and the camera eases towards it, so nothing ever jumps.
 *
 * Directions: yaw is the angle on the board from the target to the camera (90 degrees is the side nearest
 * the player on the board's own drawing), pitch is how high it stands.
 */
import * as THREE from 'three'
import { heightAt } from '../game/height.js'
import { P } from '../game/index.js'
import { U } from './worlds.js'

const PI = Math.PI, SOUTH = PI / 2
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a))
const lerp = (a, b, t) => a + (b - a) * t
const ease = t => t * t * t * (t * (t * 6 - 15) + 10)
const clamp = THREE.MathUtils.clamp
/** How quickly a new putt is framed: about three times this many seconds until it stands still. */
const SETTLE = 0.48

/** What a putt is about, standing still: the cup, or the middle of the ride it is on, and how much room that takes. */
export const goalOf = ({ ride, cup }) => (ride ? { x: ride.x, y: ride.y, r: ride.r } : { x: cup[0], y: cup[1], r: 0 })

/** For a putt through a door: this far off its axis, and this high, so that you see the opening and what crosses it. */
const DOOR = { off: 20 * PI / 180, pitch: 0.54 }
/** The middle of the bear that fires from this hidden cannon: the cannon itself is at his back. */
function bellyOf(course, cannon) {
  const near = course.boosts.filter(s => s.gulp).map(s => ({ x: s.area.reduce((a, p) => a + p[0], 0) / s.area.length, y: s.area.reduce((a, p) => a + p[1], 0) / s.area.length }))
  return near.sort((a, b) => Math.hypot(a.x - cannon.x, a.y - cannon.y) - Math.hypot(b.x - cannon.x, b.y - cannon.y))[0] || { x: cannon.x, y: cannon.y }
}

/** What a ball goes in at: a mill's door, a mouth, the landing of a bucket wheel. { x, y, v: the way in, top: how high it all is } */
function doorsOf(c) {
  const unit = (x, y) => [x / Math.hypot(x, y), y / Math.hypot(x, y)]
  const out = c.sails.map(s => ({ x: s.x, y: s.y, v: s.v, top: s.hub + s.len }))
  for (const w of c.wheels) out.push({ x: w.from[0], y: w.from[1], v: unit(w.to[0] - w.from[0], w.to[1] - w.from[1]), top: w.axle + w.r })
  for (const { a, b, look } of c.gates) if (look === 'mouth') {
    const x = (a[0] + b[0]) / 2, y = (a[1] + b[1]) / 2, v = unit(b[1] - a[1], a[0] - b[0])
    const k = v[0] * (c.cup[0] - x) + v[1] * (c.cup[1] - y) < 0 ? -1 : 1
    out.push({ x, y, v: [v[0] * k, v[1] * k], top: 150 })
  }
  return out
}
/** Where a point lies as seen from a ball looking the way a door leads: how far ahead, and how far to its right. */
const seenAlong = (v, b, p) => [(p.x - b.x) * v[0] + (p.y - b.y) * v[1], (p.y - b.y) * v[0] - (p.x - b.x) * v[1]]

/** A value that follows another without overshooting, whatever the frame rate. */
class Follow {
  constructor(v = 0) { this.v = v; this.s = 0 }
  to(goal, time, dt) {
    if (dt <= 0) return this.v
    const w = 2 / time, x = w * dt
    const k = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x)
    const d = this.v - goal
    const q = (this.s + w * d) * dt
    this.s = (this.s - w * q) * k
    this.v = goal + (d + q) * k
    return this.v
  }
  set(v) { this.v = v; this.s = 0 }
}

export function createRig(camera) {
  let course = null
  let mode = 'menu' // menu | play
  let over = false
  let frame = { w: 1, h: 1, top: 0, bottom: 0, left: 0, right: 0 }
  let shotYaw = SOUTH
  let intro = null // { t, long }
  let clock = 0
  let still = 0 // time since the last shot was framed
  const user = { yaw: 0, pitch: 0, zoom: 1 }
  const f = { yaw: new Follow(SOUTH), pitch: new Follow(0.6), dist: new Follow(9), x: new Follow(5), y: new Follow(0), z: new Follow(3), uy: new Follow(0), up: new Follow(0), uz: new Follow(1), fov: new Follow(30), over: new Follow(0) }
  let snap = true
  let pace = 1 // how fast time runs for the camera: 0 while the player holds a putt
  let reach = [], reachFor = null
  let goal = null // see goalOf()
  let doors = [], door = null // the one this putt starts in front of
  let landing = null // where a ball out of a cannon comes down
  let host = null // the bear that has the ball in his belly: he stays in the picture while he chews, and a moment longer. { x, y, left }
  const pos = new THREE.Vector3(), focus = new THREE.Vector3(), SPOT = new THREE.Vector3()
  const F = new THREE.Vector3(), R = new THREE.Vector3(), T = new THREE.Vector3()
  const calm = matchMedia('(prefers-reduced-motion: reduce)')

  const tall = () => frame.w < frame.h * 0.95
  const at = (x, y, up = 0) => new THREE.Vector3(x * U, (heightAt(course, x, y) + up) * U, y * U)

  function axes(yaw, pitch) {
    const c = Math.cos(pitch)
    F.set(-Math.cos(yaw) * c, -Math.sin(pitch), -Math.sin(yaw) * c)
    R.set(Math.sin(yaw), 0, -Math.cos(yaw))
    T.crossVectors(R, F)
  }

  /** The closest camera, looking along yaw and pitch, that keeps every point clear of the bars on screen. */
  function fit(points, yaw, pitch, fov) {
    axes(yaw, pitch)
    const ty = Math.tan((fov * PI) / 360), tx = (ty * frame.w) / frame.h
    const l = tx * (1 - (2 * frame.left) / frame.w), r = tx * (1 - (2 * frame.right) / frame.w)
    const t = ty * (1 - (2 * frame.top) / frame.h), b = ty * (1 - (2 * frame.bottom) / frame.h)
    let ar = -1e9, al = 1e9, at_ = -1e9, ab = 1e9
    for (const p of points) {
      const x = p.dot(R), y = p.dot(T), z = p.dot(F)
      ar = Math.max(ar, x - r * z); al = Math.min(al, x + l * z)
      at_ = Math.max(at_, y - t * z); ab = Math.min(ab, y + b * z)
    }
    const z = Math.min((al - ar) / (l + r), (ab - at_) / (t + b))
    const x = (ar + r * z + al - l * z) / 2, y = (at_ + t * z + ab - b * z) / 2
    pos.set(0, 0, 0).addScaledVector(R, x).addScaledVector(T, y).addScaledVector(F, z)
    // Described as a point on the table's surface and a distance from it, which eases well.
    const dist = Math.max(0.5, pos.y / Math.max(0.12, -F.y))
    focus.copy(pos).addScaledVector(F, dist)
    return dist
  }

  /** How far out in the picture the ball is as things stand: 0 in the middle, 1 at the edge. */
  function edge(ball) {
    SPOT.set(ball.x * U, (heightAt(course, ball.x, ball.y) + ball.z) * U, ball.y * U).project(camera)
    return Math.max(Math.abs(SPOT.x), Math.abs(SPOT.y))
  }

  function around(p, r, up = 0) {
    return [at(p.x + r, p.y, up), at(p.x - r, p.y, up), at(p.x, p.y + r, up), at(p.x, p.y - r, up)]
  }

  /** The way from the ball to the cup over the turf and round the walls, as points up to `far` along it. */
  function route(b, far) {
    const S = 20, key = (i, j) => i * 1000 + j
    const open = (i, j) => { const x = i * S, y = j * S; return P.inAny(course.fairway, x, y) && (course.springs.length > 0 || !P.inAny(course.blocks, x, y)) }
    const from = [Math.round(goal.x / S), Math.round(goal.y / S)]
    // Spread out from the cup until the ball is reached; tubes carry the spread along.
    const dist = new Map([[key(...from), 0]]), queue = [from]
    const start = [Math.round(b.x / S), Math.round(b.y / S)]
    for (let q = 0; q < queue.length; q++) {
      const [i, j] = queue[q], d = dist.get(key(i, j))
      if (Math.abs(i - start[0]) <= 1 && Math.abs(j - start[1]) <= 1) {
        const out = []
        let at = [i, j], gone = 0
        while (gone < far) {
          out.push([...at, gone])
          const next = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([u, v]) => [at[0] + u, at[1] + v]).reduce((m, n) => ((dist.get(key(...n)) ?? 1e9) < (dist.get(key(...m)) ?? 1e9) ? n : m), at)
          if (next === at) break
          at = next
          gone += S
        }
        return out.filter((_, n) => n % 3 === 0 || n === out.length - 1).map(([u, v, d]) => ({ x: u * S, y: v * S, gone: d }))
      }
      for (const [u, v] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const k = key(i + u, j + v)
        if (!dist.has(k) && open(i + u, j + v)) { dist.set(k, d + 1); queue.push([i + u, j + v]) }
      }
    }
    return []
  }

  /** What to have in view for a putt: turf around the ball, for aiming sideways, and the way to the cup. */
  function nearby(b, r, far) {
    const out = []
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * PI * 2, c = Math.cos(a), s = Math.sin(a)
      let gone = 0
      for (let d = 20; d <= r; d += 20) if (P.inAny(course.fairway, b.x + c * d, b.y + s * d)) gone = d
      out.push(at(b.x + c * gone, b.y + s * gone))
    }
    const way = route(b, 4000), toCup = Math.hypot(goal.x - b.x, goal.y - b.y)
    // On a narrow screen a way that winds back past the ball would make everything tiny: show only the next stretch.
    const upTo = tall() && way.length * 60 > toCup * 1.9 ? 330 : far
    for (const p of way) if (p.gone <= upTo) out.push(...around(p, 34))
    return out
  }

  function whole(pad) {
    const out = []
    for (const poly of course.fairway) for (let i = 0; i < poly.length; i++) out.push(at(poly[i][0], poly[i][1]))
    let c = out.reduce((a, p) => a.add(p), new THREE.Vector3()).divideScalar(out.length)
    return out.map(p => { const d = p.clone().sub(c).setY(0); return p.addScaledVector(d.normalize(), pad * U) })
  }

  /** The door this ball lies in front of, with the cup somewhere beyond it. */
  function doorFor(ball) {
    let best = null, least = 0.62 // about 32 degrees to either side
    for (const d of doors) {
      const [far, side] = seenAlong(d.v, ball, d), k = Math.abs(side) / far
      if (far > 45 && k < least && seenAlong(d.v, d, goal)[0] > 0) { best = d; least = k }
    }
    return best
  }
  /** Behind the ball, a little to the side the cup is on, or else to the player's. */
  function yawAt(d) {
    const side = seenAlong(d.v, d, goal)[1], south = seenAlong(d.v, { x: 0, y: 0 }, { x: 0, y: 1 })[1]
    // A step to the right of someone who looks along v turns the camera the other way round the board.
    return Math.atan2(-d.v[1], -d.v[0]) - Math.sign(Math.abs(side) > 25 ? side : south || 1) * DOOR.off
  }

  /** The best side to putt from: behind the ball, but swung towards the player's side so ball and cup spread across a wide screen. */
  function yawFor(ball) {
    const behind = Math.atan2(ball.y - goal.y, ball.x - goal.x)
    const off = wrap(behind - SOUTH)
    const k = tall() ? 0.86 : 0.4
    const a = SOUTH + clamp(off * k, -2, 2)
    if (Math.abs(off) < 2.5) return a
    // Straight away from the player either side would do: take the nearer one.
    const b = SOUTH - clamp(off * k, -2, 2)
    return Math.abs(wrap(a - f.yaw.v)) < Math.abs(wrap(b - f.yaw.v)) ? a : b
  }

  return {
    get intro() { return !!intro },
    get over() { return over },
    get yaw() { return f.yaw.v },
    /** Distance from the camera to what it looks at. */
    get distance() { return f.dist.v },
    user,
    /** Whether the ball still has to go in at the door it was putted at. */
    before: ball => !!door && !over && mode === 'play' && ball.state !== 'sunk' && seenAlong(door.v, ball, door)[0] > 12,

    setCourse(c) { course = c; goal = goalOf(c); doors = doorsOf(c); door = null; landing = host = null; reachFor = null; user.yaw = user.pitch = 0; user.zoom = 1; snap = true; f.uy.set(0); f.up.set(0); f.uz.set(1) },
    setFrame(w, h, insets) { frame = { w, h, ...insets } },
    setMode(m) { mode = m; if (m === 'menu') { over = false; intro = null; user.yaw = user.pitch = 0; user.zoom = 1 } },
    setOver(v) { over = v },
    snap() { snap = true },

    /** A new putt from here. */
    shot(ball, withIntro) {
      door = doorFor(ball)
      shotYaw = door ? wrap(yawAt(door)) : yawFor(ball)
      user.yaw = 0
      still = 0
      if (withIntro && !calm.matches) intro = { t: 0, long: 3.1 }
      else if (withIntro) snap = true
    },
    skipIntro() { if (intro) intro.t = Math.max(intro.t, intro.long * 0.72), intro.fast = true },

    orbit(dx, dy) {
      user.yaw += dx * 3.2
      user.pitch = clamp(user.pitch + dy * 2.2, -0.45, 0.8)
    },
    zoom(k) { user.zoom = clamp(user.zoom * k, 0.35, 1.9) },

    /** scene: { ball, cup, sunkT, hold }. Moves the camera on by dt seconds, or brings it to a halt while `hold` is set. */
    update({ ball, cup, sunkT, hold }, dt) {
      if (!course) return
      pace = snap ? 1 : clamp(pace + (hold ? -dt / 0.1 : dt / 0.3), 0, 1)
      dt *= pace
      clock += dt
      still += dt
      const phone = tall()
      const rolling = P.GOING.includes(ball.state)
      // On the merry-go-round the picture is of the whole ride, not of the cup: that would swing the camera about.
      const toCup = Math.hypot(ball.x - goal.x, ball.y - goal.y)
      if (ball.cannon?.hidden) host = { ...bellyOf(course, ball.cannon), left: 0.45 }
      else if (host && (host.left -= dt) <= 0) host = null
      if (ball.cannon) landing = ball.cannon.to
      else if (!ball.shot) landing = null
      let yaw, pitch, points, fov = phone ? 38 : 30, min = 5, zoom = 1

      if (mode === 'menu') {
        yaw = SOUTH + 0.42 * Math.sin(clock * 0.11) + (phone ? 0.9 : 0.35)
        pitch = 0.5 + 0.06 * Math.sin(clock * 0.083)
        points = whole(phone ? -40 : 0)
      } else if (over) {
        yaw = phone ? PI : SOUTH
        pitch = 1.5
        points = whole(28)
      } else {
        yaw = shotYaw
        pitch = door ? DOOR.pitch + (phone ? 0.1 : 0) : phone ? 0.78 : 0.66
        // A loop is worth seeing up close: until the ball is nearer, keep only the way towards the cup in view.
        const part = course.loops.length && rolling ? Math.min(1, 210 / toCup) : 1
        const to = { x: lerp(ball.x, goal.x, part), y: lerp(ball.y, goal.y, part) }
        points = goal.r ? [...around(to, goal.r + 24), at(to.x, to.y, 118)] : [...around(to, 46), at(to.x, to.y, 95)]
        if (door && !rolling) points.push(at(door.x, door.y, door.top))
        if (host) points.push(...around(host, 150), at(host.x, host.y, 165))
        if (landing && !host) points.push(...around({ x: landing[0], y: landing[1] }, 40))
        if (ball.state === 'loop') points.push(at(ball.loop.l.x, ball.loop.l.y, ball.loop.l.r * 2 + 20))
        if (ball.state === 'tube') {
          const [a, b] = [ball.tube.in, ball.tube.out]
          const k = ease(clamp(1 - ball.tubeT / ball.tubeDur, 0, 1))
          // The pipe runs downhill between two terraces: no jump where one ends.
          const x = lerp(a[0], b[0], k) * U, z = lerp(a[1], b[1], k) * U, h = lerp(heightAt(course, ...a), heightAt(course, ...b), k) * U
          for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) points.push(new THREE.Vector3(x + i * 70 * U, h, z + j * 70 * U))
        } else if (ball.state === 'sunk') {
          // Lean in as it drops, then step back to leave room for the score.
          const k = (1 - Math.exp(-sunkT * 2.4)) * (1 - THREE.MathUtils.smoothstep(sunkT, 1.3, 2.9))
          zoom = lerp(lerp(1, 1.45, THREE.MathUtils.smoothstep(sunkT, 1.3, 2.9)), 0.72, k)
          pitch += 0.34 * k // to see into the cup
        } else {
          // Look a little ahead of a rolling ball.
          const lead = rolling ? 0.22 : 0
          if (!rolling) { if (reachFor !== ball.x * 7 + ball.y) { reachFor = ball.x * 7 + ball.y; reach = nearby(ball, clamp(toCup * 1.1, 110, phone ? 230 : 290), phone ? 640 : 1500) } }
          points.push(...(rolling ? [] : reach), ...around(ball, 62), ...around({ x: ball.x + ball.vx * lead, y: ball.y + ball.vy * lead }, 40), at(ball.x, ball.y, ball.z + 20))
        }
        min = lerp(4.4, 5.6, clamp(toCup / 300, 0, 1))
        if (phone) min *= 1.15
      }

      const uy = f.uy.to(over ? 0 : user.yaw, 0.1, dt), up = f.up.to(over ? 0 : user.pitch, 0.1, dt), uz = f.uz.to(user.zoom, 0.14, dt)

      let introYaw = 0, introPitch = 0, k = 1
      if (intro) {
        intro.t += dt * (intro.fast ? 2.4 : 1)
        if (intro.t >= intro.long) intro = null
        else {
          k = ease(clamp((intro.t - 0.25) / (intro.long - 0.25), 0, 1))
          // Starts low beside the cup and swings round to stand behind the ball.
          introYaw = lerp(phone ? 0.95 : 0.8, 0, k)
          introPitch = lerp(-0.2, 0, k)
        }
      }

      const go = snap || k < 1
      // Setting up a putt: everything eases together, straight to the finished shot.
      const settling = !go && mode === 'play' && !over && ball.state === 'rest'
      if (go && k < 1) { f.yaw.set(yaw); f.pitch.set(pitch) }
      else if (snap) { f.yaw.set(yaw); f.pitch.set(pitch); f.over.set(over ? 1 : 0) }
      else {
        // The short way round.
        f.yaw.to(f.yaw.v + wrap(yaw - f.yaw.v), rolling ? 1.6 : settling ? SETTLE : 1.0, dt)
        f.pitch.to(pitch, settling ? SETTLE : 0.75, dt)
      }
      const y = f.yaw.v + uy + introYaw
      const p = clamp(f.pitch.v + up + introPitch, 0.2, 1.52)
      let dist = Math.max(settling ? fit(points, yaw + uy, clamp(pitch + up, 0.2, 1.52), fov) : fit(points, y, p, fov), min) * zoom * uz
      if (ball.state === 'sunk' && mode === 'play' && !over) focus.lerp(at(cup.x, cup.y), 1 - Math.exp(-sunkT * 3))

      if (k < 1) {
        const near = at(cup.x, cup.y, 24)
        focus.lerpVectors(near, focus, k)
        dist = Math.exp(lerp(Math.log(4.1), Math.log(dist), k))
      }
      if (go) { f.x.set(focus.x); f.y.set(focus.y); f.z.set(focus.z); f.dist.set(dist); f.fov.set(fov) }
      else {
        // Quick while the ball moves so it is never left behind, and quicker still when it nears the edge of the picture.
        const time = mode === 'menu' ? 0.9 : settling ? SETTLE : rolling ? lerp(0.42, 0.2, THREE.MathUtils.smoothstep(edge(ball), 0.7, 1.05)) : 0.6
        f.x.to(focus.x, time, dt); f.y.to(focus.y, time, dt); f.z.to(focus.z, time, dt); f.dist.to(dist, settling ? time : time * 1.15, dt)
      }
      snap = false

      axes(y, p)
      focus.set(f.x.v, f.y.v, f.z.v)
      camera.fov = f.fov.to(fov, 0.5, dt)
      camera.aspect = frame.w / frame.h
      camera.position.copy(focus).addScaledVector(F, -f.dist.v)
      camera.up.set(0, 1, 0)
      if (p > 1.45) camera.up.set(-Math.cos(y), 0, -Math.sin(y))
      camera.lookAt(focus)
      camera.near = Math.max(0.1, f.dist.v * 0.12)
      camera.far = 140
      camera.updateProjectionMatrix()
      camera.updateMatrixWorld()
    },
  }
}
