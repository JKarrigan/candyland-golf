/*
 * The big sweets some holes are built round: windmills, a bucket wheel, a merry-go-round, trains, a bear, a castle.
 * Everything that moves is placed with the physics' own functions, so what you see is what the ball hits.
 */
import * as THREE from 'three'
import { P } from '../game/index.js'
import { heightAt, liftAt } from '../game/height.js'
import { drinkFall } from './drink.js'
import { landmarks as standins } from './landmark-standins.js'
import { borrow, copy, fading, prepare } from './pieces.js'
import { CANDY, U } from './worlds.js'

const RAD = Math.PI / 180
const MOVING = ['sail', 'wheel', 'ride', 'train', 'stone', 'bridge', 'hand', 'bob', 'cuckoo'] // no sprinkles come to lie on these
const GRAVITY = 700 // as in physics.js
const TABLE = -160 // the table's surface, board units
/** The cuckoo comes out this often, stays this long, and calls at these moments. Seconds. */
const CUCKOO = { every: 12, out: 2.3, calls: [0.45, 1.2] }

/**
 * What the hole's numbers do not say: which building stands where. `dir` in degrees, `cover` the part a ball can roll
 * under, in the piece's own directions: [x0, y0, x1, y1]. `table`: stands beside the course, `r` is how much room it takes.
 * A hole may bring its own list as `places`: the baker then knows it too, for the shade.
 */
const PLACES = {
  'Gumball Pinball': [{ name: 'gumball_machine', x: 545, y: -75, table: true, r: 105 }],
  'The Gingerbread Mill': [{ name: 'mill_house_0', x: 430, y: 300, cover: [0, -40, 160, 40] }],
  'The Cuckoo Clock': [{ name: 'cuckoo', x: 500, y: -62, dir: 90, as: 'cuckoo', r: 80 }],
  'Lollipop Swirl': [{ name: 'candy_bow', x: 285, y: 418, up: 8, table: true, r: 60 }],
  'Box of Chocolates': [{ name: 'chocolate_lid', x: 500, y: -8, scale: 2.3, table: true, r: 240 }],
  'The Candy Express': [{ name: 'station', x: 134, y: 295 }],
  'Gingerbread Village': [145, 300, 455].map((y, n) => ({ name: 'mill_house_2', x: 420, y, tint: ['#e8294f', '#24c26a', '#a24dff'][n], cover: [0, -38, 130, 38] })),
  'Candy Castle': [
    ...[[446, 160], [446, 440], [876, 160], [876, 440]].map(([x, y], n) => ({ name: 'castle_tower', x, y, tint: ['#e8294f', '#5cc8f2', '#ffc83d', '#a24dff'][n] })),
    { name: 'castle_gate', x: 446, y: 300, cover: [-40, -50, 40, 50] },
  ],
}

const nearest = (sizes, x) => sizes.reduce((a, b) => (Math.abs(b - x) < Math.abs(a - x) ? b : a))
/** Every piece a landmark needs, from a compiled course (a plain hole will do for the names): [{ name, x, y, dir, up, as, ref, tint, ... }]. */
function plan(c) {
  const out = [], list = k => c[k] || []
  const add = (name, x, y, o) => out.push({ name, x, y, dir: 0, up: 0, ...o })
  for (const p of (c.def || c).places || PLACES[c.name || c.def?.name] || []) add(p.name, p.x, p.y, p)
  for (const s of list('sails')) add(`sail_${nearest([100, 72], s.len)}`, s.x, s.y, { dir: s.dir, up: s.hub, as: 'sail', ref: s })
  for (const w of list('wheels')) add('water_wheel', w.x, w.y, { up: w.axle, as: 'wheel', ref: w, ground: 0 })
  if (c.ride) add('carousel', c.ride.x, c.ride.y, { as: 'ride', ref: c.ride })
  list('trains').forEach((t, n) => {
    add('train_track', t.track.x, t.track.y, { as: 'track' })
    for (let i = 0; i < t.count; i++) for (let k = 0; k <= t.cars; k++) add(k ? 'train_car' : 'train_engine', 0, 0, { as: 'train', ref: t, i, k, tint: k ? CANDY[(i * 2 + k + n) % CANDY.length] : null })
  })
  // The ice has waves up to 0.4 high: the painted rings lie just on top of them.
  if (list('stones').length) add('curling_target', ...c.cup, { as: 'track', up: 0.4 })
  list('stones').forEach((s, i) => add('curling_stone', s.x, s.y, { as: 'stone', ref: s, i, tint: CANDY[i % CANDY.length] }))
  for (const b of list('drawbridges')) add('drawbridge', b.x, b.y, { dir: b.dir, as: 'bridge', ref: b })
  for (const k of list('cannons')) if (!k.hidden) add('cannon', k.x, k.y, { dir: Math.atan2(k.to[1] - k.y, k.to[0] - k.x) / RAD, as: 'cannon', ref: k })
  const hands = list('rotors').filter(r => r.look === 'hand')
  hands.forEach((r, n) => {
    // The long hand goes round above the short one.
    add(`clock_hand_${nearest([158, 100], r.len)}`, r.x, r.y, { as: 'hand', ref: r, up: r.len > 130 ? 6 : 0 })
    if (!n) add('clock_hub', r.x, r.y)
  })
  for (const s of list('sliders')) if (s.look === 'bob') add('clock_bob', ...s.from, { as: 'bob', ref: s })
  return out
}

/** The files a hole's landmark needs, to fetch them ahead of time. */
export const wanted = def => [...new Set(plan(def).map(p => `models/pieces/${p.name}.glb`))]

/** What a landmark puts on the table beside the course, so that no prop stands in it. Board units. */
export const standing = course => (course.def.places || PLACES[course.def.name] || []).filter(p => p.r)

// ── Hiding what is in the way ─────────────────────────────────────────────

const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3()

/** A part's shape as a pile of boxes, one per layer of height: close enough for roofs and cones, and cheap to test. */
function layers(node, n = 8) {
  node.updateWorldMatrix(true, true)
  const all = new THREE.Box3().setFromObject(node, true)
  if (all.isEmpty()) return []
  const lo = all.min.y, step = Math.max(1e-4, (all.max.y - lo) / n)
  const out = Array.from({ length: n }, (_, i) => new THREE.Box3().set(A.set(1e9, lo + i * step, 1e9), B.set(-1e9, lo + (i + 1) * step, -1e9)))
  const grow = (b, x, z) => { b.min.x = Math.min(b.min.x, x); b.max.x = Math.max(b.max.x, x); b.min.z = Math.min(b.min.z, z); b.max.z = Math.max(b.max.z, z) }
  // Along an edge: the piece of it inside every layer.
  const edge = (p, q) => {
    const [a, b] = p.y < q.y ? [p, q] : [q, p], h = b.y - a.y
    for (let i = Math.max(0, Math.floor((a.y - lo) / step)); i < n && lo + i * step <= b.y; i++) {
      const k0 = h > 1e-9 ? Math.max(0, (lo + i * step - a.y) / h) : 0, k1 = h > 1e-9 ? Math.min(1, (lo + (i + 1) * step - a.y) / h) : 1
      for (const k of [k0, k1]) grow(out[i], a.x + (b.x - a.x) * k, a.z + (b.z - a.z) * k)
    }
  }
  node.traverse(o => {
    if (!o.isMesh) return
    const pos = o.geometry.attributes.position, ix = o.geometry.index, count = ix ? ix.count : pos.count
    const get = (v, i) => v.fromBufferAttribute(pos, ix ? ix.getX(i) : i).applyMatrix4(o.matrixWorld)
    for (let i = 0; i + 2 < count; i += 3) { get(A, i); get(B, i + 1); get(C, i + 2); edge(A, B); edge(B, C); edge(C, A) }
  })
  return out.filter(b => b.max.x >= b.min.x)
}

/** Whether a box lies on the way from a to b, `room` wider than it is. */
function between(box, a, b, room) {
  let t0 = 0, t1 = 1
  for (const k of ['x', 'y', 'z']) {
    const d = b[k] - a[k], lo = box.min[k] - room - a[k], hi = box.max[k] + room - a[k]
    if (Math.abs(d) < 1e-9) { if (lo > 0 || hi < 0) return false; continue }
    t0 = Math.max(t0, Math.min(lo / d, hi / d))
    t1 = Math.min(t1, Math.max(lo / d, hi / d))
    if (t0 > t1) return false
  }
  return true
}

// ── Building ──────────────────────────────────────────────────────────────

/**
 * Puts a hole's landmark into `group`. Gives back null when it has none, else
 * { update(t, dt, live), on(event), clear(from, seen, way, dt), covers(x, y), eaten(x, y), floor(x, z), loose, dispose }.
 * live: { ball, stones, fx, say }.
 */
export async function buildLandmarks(course, world, group, draft) {
  const things = plan(course)
  if (!things.length) return null
  const shelf = borrow()
  const roots = await Promise.all(things.map(p => shelf.get(p.name, () => (standins[p.name] || standins.unknown)(world))))
  const moves = [], tops = [], covers = [], mouths = [], loose = [], answers = {}
  const when = (type, run) => { (answers[type] ??= []).push(run) }

  things.forEach((p, n) => {
    const o = copy(roots[n], { tint: p.tint, glow: p.glow, only: p.only || /tint/i })
    const at = new THREE.Group()
    at.name = p.name
    const ground = p.table ? TABLE : p.ground ?? heightAt(course, p.x, p.y)
    // On a stand-in course the turf has no room cut out for things that lie in it.
    at.position.set(p.x * U, (ground + p.up + (draft && p.as === 'track' ? 0.9 : 0)) * U, p.y * U)
    at.rotation.y = -p.dir * RAD
    if (p.scale) at.scale.setScalar(p.scale)
    at.add(o)
    group.add(at)
    KINDS[p.as]?.({ p, o, at, course, world, moves, when })
    if (MOVING.includes(p.as)) loose.push(at)
    if (p.cover) covers.push({ c: Math.cos(p.dir * RAD), s: Math.sin(p.dir * RAD), x: p.x, y: p.y, box: p.cover })
    if (p.cover && p.as === 'bear') mouths.push({ ...covers.at(-1), box: [p.cover[0] - 75, p.cover[1] - 20, p.cover[2] + 15, p.cover[3] + 20] })
    // Outermost parts named top_: a chimney on a roof goes with the roof.
    const found = []
    const look = q => { if (/^top_/.test(q.name)) found.push(q); else q.children.forEach(look) }
    look(o)
    for (const q of found) tops.push({ boxes: layers(q), fade: fading(q), node: q, held: 0 })
  })

  return {
    loose,
    /** Move everything to time t. */
    update(t, dt, live) { for (const m of moves) m(t, dt, live) },
    on(e, live) { for (const run of answers[e.type] || []) run(e, live) },
    /** Whether a ball at (x, y) is under or inside something. */
    covers: (x, y) => covers.some(b => within(b, x, y)),
    /** Whether a ball at (x, y) is on a bear's tongue or in his belly: then he is the one to look at. */
    eaten: (x, y) => mouths.some(b => within(b, x, y)),
    /**
     * Dissolve the parts that hide something from `from`: `seen` are points that must be in plain view,
     * `way` points on the turf that are good to see.
     */
    clear(from, seen, way, dt) {
      for (const q of tops) {
        const hides = (list, room) => list.some(b => q.boxes.some(box => between(box, from, b, room)))
        // Held for a moment, so that something passing by does not make it flicker.
        const want = hides(seen, 0.07) ? 0.1 : hides(way, 0) ? 0.3 : 1
        if (want < 1) { q.held = 0.45; q.want = want } else if ((q.held -= dt) <= 0) q.want = 1
        q.fade.value += ((q.want ?? 1) - q.fade.value) * (dt >= 1 ? 1 : 1 - Math.exp(-dt * 6.5))
        if (Math.abs(q.want - q.fade.value) < 0.004) q.fade.value = q.want
      }
    },
    /** What a sprinkle lands on where the floor itself is on its way round. Three units. */
    floor(x, z) {
      const r = course.ride
      return r && Math.hypot(x / U - r.x, z / U - r.y) < r.r ? (heightAt(course, x / U, z / U) + liftAt(course, x / U, z / U)) * U : undefined
    },
    dispose() { shelf.free() },
  }
}

/** Whether (x, y) lies in a box that is turned about its own middle. */
function within({ c, s, x: cx, y: cy, box }, x, y) {
  const dx = x - cx, dy = y - cy, u = dx * c + dy * s, w = -dx * s + dy * c
  return u > box[0] && w > box[1] && u < box[2] && w < box[3]
}

const node = (o, name) => o.getObjectByName(name)
const find = (o, test) => { let hit = null; o.traverse(q => { if (!hit && test.test(q.name)) hit = q }); return hit }

/** A stiff spring that takes a while to calm down: kick it, and it shakes round 0. */
function spring(stiff, damp) {
  const s = { v: 0, speed: 0, step(dt) {
    for (let n = 0; n < 4; n++) { s.speed += (-stiff * s.v - damp * s.speed) * (dt / 4); s.v += s.speed * (dt / 4) }
    return s.v
  } }
  return s
}

/** How far a part reaches, in the directions of the group it belongs to. */
function boxIn(q, group) {
  group.updateWorldMatrix(true, true)
  const out = new THREE.Box3(), box = new THREE.Box3(), back = group.matrixWorld.clone().invert(), m = new THREE.Matrix4()
  q.traverse(o => {
    if (!o.isMesh) return
    if (!o.geometry.boundingBox) o.geometry.computeBoundingBox()
    out.union(box.copy(o.geometry.boundingBox).applyMatrix4(m.multiplyMatrices(back, o.matrixWorld)))
  })
  return out
}

/** A wheel turns round its own middle, wherever its model has its origin. */
function pivot(q) {
  q.updateWorldMatrix(true, true)
  const box = new THREE.Box3().setFromObject(q), mid = q.parent.worldToLocal(box.getCenter(new THREE.Vector3()))
  const g = new THREE.Group()
  g.position.copy(mid)
  q.parent.add(g)
  g.attach(q)
  return { g, r: Math.max(0.02, (box.max.y - box.min.y) / 2) }
}

/** How each kind of piece moves. */
const KINDS = {
  sail({ p, o, moves, when }) {
    // Hit by the ball the blades shiver.
    const shake = spring(700, 9)
    when('sail', e => { if (Math.hypot(e.x - p.x, e.y - p.y) < p.ref.len + 20) shake.speed += 1.6 })
    moves.push((t, dt) => { o.rotation.x = -P.sailAngle(p.ref, t); o.rotation.y = shake.step(dt) * 0.8 })
  },

  wheel({ p, o, moves }) {
    // At 0 a bucket is level with the axle on the left. It rises there, so seen from the player the wheel turns clockwise.
    moves.push(t => { o.rotation.z = -P.wheelAngle(p.ref, t) })
  },

  ride({ p, o, moves }) {
    const floor = node(o, 'floor') || o, cup = node(o, 'cup'), top = node(o, 'top_canopy')
    // The cup rides along, whether it is a part of the floor or not.
    if (cup && floor !== o) { let up = cup.parent; while (up && up !== floor) up = up.parent; if (!up) floor.attach(cup) }
    moves.push(t => {
      floor.rotation.y = -P.rideAngle(p.ref, t)
      if (top) top.rotation.y = floor.rotation.y
    })
  },

  train({ p, o, at, course, moves, when }) {
    const { ref, i, k } = p
    const wheels = []
    o.traverse(q => { if (/^wheel/.test(q.name) && !/^wheel/.test(q.parent?.name || '')) wheels.push(q) })
    const axles = wheels.map(pivot)
    for (const w of wheels) w.traverse(q => { q.castShadow = false }) // the wagon's own shadow covers theirs
    const chimney = !k && find(o, /chimney|smoke|funnel/i)
    const hop = spring(520, 11)
    let next = 0
    when('train', e => {
      const c = P.trainAt(ref, now, i, k)
      if (Math.hypot(c.x - e.x, c.y - e.y) < 60) hop.speed += 3
      if (!k && Math.hypot(c.x - e.x, c.y - e.y) < 230) next = -1
    })
    let now = 0
    moves.push((t, dt, live) => {
      now = t
      const c = P.trainAt(ref, t, i, k)
      at.position.set(c.x * U, heightAt(course, c.x, c.y) * U, c.y * U)
      at.rotation.y = -c.angle
      const h = hop.step(dt)
      o.scale.set(1 + h * 0.3, 1 - h, 1 + h * 0.3)
      for (const w of axles) w.g.rotation.z = -(ref.speed * t * U) / w.r
      if (k || !live?.fx) return
      if (next < 0) { next = 0.3; for (let n = 0; n < 4; n++) puff(live, n) }
      if ((next -= dt) > 0) return
      next = 0.34
      puff(live, 0)
    })
    const V = new THREE.Vector3()
    function puff(live, n) {
      if (chimney) new THREE.Box3().setFromObject(chimney).getCenter(V)
      else V.set(0.17, 0.4, 0)
      if (!chimney) at.localToWorld(V)
      live.fx.floss(V.x, V.y + 0.05, V.z, n)
    }
  },

  stone({ p, o, at, course, moves }) {
    moves.push((t, dt, live) => {
      const s = live?.stones?.[p.i] || p.ref
      at.position.set(s.x * U, (heightAt(course, s.x, s.y) + 0.4) * U, s.y * U)
      o.rotation.y = -(s.turn || 0)
    })
  },

  bridge({ p, o, moves }) {
    moves.push(t => { o.rotation.z = -P.bridgeUp(p.ref, t) * Math.PI / 2 })
  },

  cannon({ p, o, at, moves, when }) {
    const barrel = node(o, 'barrel') || o, fuse = find(o, /fuse|wick/i), rest = barrel.position.clone()
    const kick = spring(210, 13), V = new THREE.Vector3(), tilt = barrel.rotation.z
    const box = boxIn(barrel, at), axle = barrel.position
    // The mouth is the far end of the barrel, which is modelled 40 degrees up. While the fuse burns it swings up to the ball's own way.
    const long = Math.hypot(box.max.x - axle.x, box.max.y - axle.y) * 0.94, steep = Math.atan2(GRAVITY * p.ref.hang / 2, Math.hypot(p.ref.to[0] - p.x, p.ref.to[1] - p.y) / p.ref.hang)
    const most = steep - 40 * RAD
    let next = 0, up = 0
    when('cannonIn', () => { kick.speed -= 1.2 })
    when('cannonFire', (e, live) => {
      kick.speed = 7.5
      at.updateMatrixWorld()
      live?.fx?.boom(at.localToWorld(V.set(rest.x + Math.cos(steep) * long, rest.y + Math.sin(steep) * long, 0)), at.rotation.y)
    })
    moves.push((t, dt, live) => {
      const back = kick.step(dt) * 0.42, waiting = live?.ball?.state === 'cannon'
      up += ((waiting ? most : 0) - up) * (1 - Math.exp(-dt * (waiting ? 6 : 2.2)))
      barrel.rotation.z = tilt + up
      barrel.position.set(rest.x - back * Math.cos(40 * RAD + up), rest.y - back * Math.sin(40 * RAD + up), rest.z)
      // It trembles while the fuse burns.
      barrel.rotation.x = waiting ? Math.sin(t * 90) * 0.012 : 0
      if (!waiting || !live.fx || (next -= dt) > 0) return
      next = 0.022
      if (fuse) new THREE.Box3().setFromObject(fuse).getCenter(V)
      else at.localToWorld(V.set(-0.02, 0.5, 0))
      live.fx.fuse(V)
    })
  },

  bear({ p, o, course, moves, when }) {
    const jaw = node(o, 'jaw'), tongue = node(o, 'tongue')
    const mouth = course.gates.find(g => g.look === 'mouth')
    const jawAt = jaw?.position.y ?? 0, long = tongue?.scale.clone()
    const belly = spring(260, 7)
    when('gulp', () => { belly.speed += 2.4 })
    when('burp', () => { belly.speed -= 2.1 })
    const lean = spring(120, 7)
    when('spit', () => { belly.speed -= 5; lean.speed -= 2.6 })
    let chew = 0
    moves.push((t, dt, live) => {
      // With a ball in his belly he chews, then rears up and spits.
      const eating = live?.ball?.state === 'cannon'
      chew += ((eating ? 1 : 0) - chew) * (1 - Math.exp(-dt * 14))
      const shut = Math.max((mouth ? 1 - P.gateDown(mouth, t) : 0) * (1 - chew), chew * (0.55 + 0.45 * Math.cos(t * 17)))
      if (jaw) jaw.position.y = jawAt - shut * 30 * U
      const b = belly.step(dt) + chew * 0.035 * Math.sin(t * 17), breath = Math.sin(t * 1.7) * 0.006
      o.rotation.z = lean.step(dt) * 0.5
      o.scale.set(1 + b * 0.35, 1 - b + breath, 1 + b * 0.5)
      // The tongue draws in a little when the mouth shuts. Its root is the end in the mouth.
      if (tongue) tongue.scale.set(long.x, long.y * (1 + 0.25 * shut), long.z * (1 - 0.05 * shut))
    })
  },

  hand({ p, o, moves }) { moves.push(t => { o.rotation.y = -P.rotorAngle(p.ref, t) }) },

  bob({ p, at, moves }) {
    moves.push(t => { const c = P.sliderAt(p.ref, t); at.position.x = c.x * U; at.position.z = c.y * U; at.rotation.y = (c.x - p.ref.from[0]) * -0.02 })
  },

  cuckoo({ o, at, world, moves }) {
    const base = prepare(standins.plinth(world))
    base.userData.standin = true // made here, so freed with the hole
    at.add(base)
    const bird = node(o, 'bird')
    if (!bird) return
    const rest = bird.position.x, smooth = THREE.MathUtils.smoothstep
    let was = null
    moves.push((t, dt, live) => {
      const u = ((t % CUCKOO.every) + CUCKOO.every) % CUCKOO.every
      const out = smooth(u, 0, 0.22) * (1 - smooth(u, CUCKOO.out - 0.3, CUCKOO.out))
      bird.position.x = rest + 34 * U * out
      // A bow with each call.
      bird.rotation.z = -CUCKOO.calls.reduce((s, c) => s + Math.max(0, 1 - Math.abs(u - c - 0.16) / 0.26), 0) * 0.3
      if (was != null && dt < 0.5) for (const c of CUCKOO.calls) if (was < c && u >= c) live?.say?.('cuckoo')
      was = u
    })
  },

  fall({ o, world }) {
    const m = drinkFall(world.drink)
    m.userData.own = true
    o.traverse(q => {
      if (!q.isMesh || !/drink/.test([].concat(q.material).map(x => x.name).join())) return
      q.material = Array.isArray(q.material) ? q.material.map(x => (/drink/.test(x.name) ? m : x)) : m
      q.castShadow = false
    })
  },
}

