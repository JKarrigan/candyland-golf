/* One hole on its table: the course model, the pieces standing on it, and the scenery around it. */
import * as THREE from 'three'
import { P } from '../game/index.js'
import { heightAt, liftAt } from '../game/height.js'
import * as assets from './assets.js'
import * as standins from './standins.js'
import { patch, surfaceMaterial, shared } from './materials.js'
import { copy, piece, prepare, setFinest, wrap } from './pieces.js'
import { buildLandmarks, standing, wanted } from './landmarks.js'
import { drinkMaterial } from './drink.js'
import { pushArrows } from './effects.js'
import { halos, lampsOf } from './pools.js'
import { landmarks as looks } from './landmark-standins.js'
import { CANDY, TUBES, U, WORLDS } from './worlds.js'

const PARTS = ['turf', 'rail', 'cake', 'frosting', 'cup', 'tee', 'blocks', 'sand', 'ice', 'drink', 'bridge', 'ramp', 'boost', 'slope', 'mound', 'pipes', 'belt', 'ring', 'slot']
const nn = i => String(i + 1).padStart(2, '0')
const V = new THREE.Vector3()
/** How far before the spot where the ball comes free a pipe ends. */
const SPOUT_LIP = 10

// ── Ball, putter and flag ─────────────────────────────────────────────────

export async function loadBall() {
  const root = await piece('ball', standins.pieces.ball)
  const ball = copy(root, { tint: '#ffffff' })
  const body = [], stripe = []
  ball.traverse(o => { if (o.isMesh) for (const m of [].concat(o.material)) (/stripe/i.test(m.name) ? stripe : body).push(m) })
  // Drawn at the size the physics uses, whatever size the model came in.
  const r = new THREE.Box3().setFromObject(ball).getSize(V).y / 2
  ball.scale.multiplyScalar(P.BALL_R * U / r)
  const spin = new THREE.Group()
  spin.add(ball)
  return {
    object: spin,
    paint(color) {
      for (const m of body) m.color.set(color)
      for (const m of stripe) m.color.set(color === '#ffffff' ? '#e3163f' : '#ffffff')
    },
  }
}

export async function loadPutter() {
  const g = copy(await piece('putter', standins.pieces.putter))
  return g
}

/** The pennant ripples more the further it is from the pole. */
const FLAP = /* glsl */`
      float along = clamp( position.x / 0.5, 0.0, 1.0 );
      float wave = position.x * 11.0 - uTime * 5.2 + position.y * 2.0;
      float sway = 0.055 * along * ( 0.55 + 0.45 * along );`
const FLAPPED = /* glsl */`
      transformed.z += sin( wave ) * sway + 0.03 * along * sin( uTime * 1.9 );
      transformed.y -= 0.028 * along * along * ( 1.0 + 0.4 * sin( uTime * 2.3 ) );`
const waving = Object.assign(s => {
  s.vertexShader = 'uniform float uTime;\n' + s.vertexShader
    .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>${FLAP}
      objectNormal = normalize( objectNormal + vec3( - cos( wave ) * sway * 11.0 * sign( objectNormal.z + 1e-5 ), 0.0, 0.0 ) );`)
    .replace('#include <begin_vertex>', `#include <begin_vertex>${FLAPPED}`)
}, { key: 'wave' })

async function buildFlag(course, cupDepth) {
  const root = copy(await piece('flag', standins.pieces.flag))
  const real = !assets.report.missing.has('models/pieces/flag.glb')
  root.traverse(o => {
    if (!o.isMesh) return
    let n = o
    while (n && n.name !== 'cloth') n = n.parent
    if (!n) return
    o.material = o.material.clone()
    o.material.userData = { ready: true, own: true }
    o.material.side = THREE.DoubleSide
    patch(o.material, [], waving)
    // The shadow has to wave too.
    o.customDepthMaterial = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide })
    o.customDepthMaterial.onBeforeCompile = s => {
      s.uniforms.uTime = shared.uTime
      s.vertexShader = 'uniform float uTime;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>${FLAP}${FLAPPED}`)
    }
    o.frustumCulled = false
  })
  const [x, y] = course.cup
  root.position.set(x * U, (heightAt(course, x, y) + rideLift(course, x, y)) * U - (real ? cupDepth : 0), y * U)
  return root
}

/** The cup of a merry-go-round lies in its floor, a little above the turf. */
export const rideLift = (course, x, y) => (course.ride ? liftAt(course, x, y) : 0)

// ── The course ────────────────────────────────────────────────────────────

async function surfaceSet(name, max) {
  const at = (map, srgb) => assets.keep(`textures/surfaces/${name}_${map}.webp`, p => assets.texture(p, { srgb, max }))
  const [color, normal, orm] = await Promise.all([at('color', true), at('normal', false), at('orm', false)])
  return { color, normal, orm }
}

const FALLBACK = {
  turf: { roughness: 0.9 }, rail: { roughness: 0.3, coat: 1 }, blocks: { roughness: 0.3, coat: 1 }, ice: { roughness: 0.1, coat: 1, color: '#c8efff' },
}

async function buildCourse(i, course, world, tier) {
  // A hole marked as a draft has a new layout, and the model that is there is still of the old one.
  const { draft } = course.def
  const [root, light, specs] = await Promise.all([
    draft ? null : assets.model(`models/holes/${nn(i)}.glb`),
    draft ? null : assets.texture(`models/holes/${nn(i)}_light.webp`, { tile: false, max: tier.light }),
    assets.keep('textures/surfaces/materials.json', assets.json),
  ])
  if (light) light.channel = 1
  if (!root) {
    light?.dispose()
    const g = standins.hole(course, world)
    for (const o of g.children) if (['sand', 'ice', 'ramp', 'boost'].includes(o.name) || o.material.userData.inside) { o.material.userData.ready = true; patch(o.material, ['inside']) }
    prepare(g)
    g.traverse(o => { if (o.name === 'drink') { o.material = drinkMaterial(world.drink); o.castShadow = false } })
    g.userData.standin = true
    return g
  }
  // Each material's name is the name of a texture set.
  const names = new Set()
  root.traverse(o => { if (o.isMesh) for (const m of [].concat(o.material)) names.add(m.name) })
  const made = new Map()
  await Promise.all([...names].map(async name => {
    if (/^drink/.test(name)) return
    const maps = await surfaceSet(name, tier.texture)
    const spec = { ...FALLBACK[name.split('_')[0]], ...specs?.[name] }
    for (const t of Object.values(maps)) if (t && spec.repeat) {
      // uv counts up from the bottom in Blender and down from the top in glTF.
      t.repeat.set(...spec.repeat)
      t.offset.set(0, 1 - spec.repeat[1])
    }
    made.set(name, [surfaceMaterial(name, spec, maps, light, world.dim), surfaceMaterial(name, spec, maps, null, world.dim)])
  }))
  const used = new Set()
  root.traverse(o => {
    if (!o.isMesh) return
    let part = o
    while (part.parent && !PARTS.some(p => part.name.startsWith(p))) part = part.parent
    o.castShadow = o.receiveShadow = true
    const swap = m => {
      if (/^drink/.test(m.name) || part.name.startsWith('drink')) { o.castShadow = false; return drinkMaterial(world.drink) }
      const pair = made.get(m.name)
      const n = pair[o.geometry.attributes.uv1 && light ? 0 : 1]
      used.add(n)
      return n
    }
    const old = o.material
    o.material = Array.isArray(old) ? old.map(swap) : swap(old)
    for (const m of [].concat(old)) m.dispose()
    if (part.name.startsWith('turf')) o.castShadow = false
  })
  for (const pair of made.values()) for (const m of pair) if (!used.has(m)) m.dispose()
  root.userData.light = light
  for (const m of used) if (/^belt/.test(m.name) && m.map) root.userData.belt = [m.map, m.normalMap, m.roughnessMap].filter(Boolean)
  // The arrows painted on a boost run along it, and shine a little.
  for (const m of used) if (/^boost/.test(m.name) && m.map) {
    m.emissive.set('#ffffff')
    m.emissiveMap = m.map
    m.emissiveIntensity = 0.42
    root.userData.running = [m.map, m.normalMap, m.roughnessMap].filter(Boolean)
  }
  return root
}

// ── Scenery ───────────────────────────────────────────────────────────────

/** The table comes with hundreds of loose sprinkles. Those that share a shape and a material are drawn in one go. */
function gather(root) {
  if (root.userData.gathered) return root.userData.gathered.clone()
  root.updateMatrixWorld(true)
  const sets = new Map()
  root.traverse(o => {
    if (!o.isMesh) return
    const key = `${o.geometry.uuid} ${[].concat(o.material).map(m => m.uuid)}`
    if (!sets.has(key)) sets.set(key, [])
    sets.get(key).push(o)
  })
  const out = new THREE.Group()
  for (const list of sets.values()) {
    const { geometry, material } = list[0]
    const m = new THREE.InstancedMesh(geometry, material, list.length)
    list.forEach((o, n) => m.setMatrixAt(n, o.matrixWorld))
    m.computeBoundingSphere()
    out.add(m)
  }
  root.userData.gathered = out
  return out.clone()
}

/** Whether a prop would stand in the cake: layouts of the table are made for one outline of a hole. */
function inCake(course, s, r) {
  for (const poly of course.fairway) {
    if (P.inPoly(poly, s.x, s.y)) return true
    for (let i = 0; i < poly.length; i++) {
      const [ax, ay] = poly[i], [bx, by] = poly[(i + 1) % poly.length], dx = bx - ax, dy = by - ay
      const k = Math.max(0, Math.min(1, ((s.x - ax) * dx + (s.y - ay) * dy) / (dx * dx + dy * dy || 1)))
      if (Math.hypot(ax + dx * k - s.x, ay + dy * k - s.y) < r + 22) return true
    }
  }
  return false
}

async function buildScenery(i, world, course) {
  const k = world.key
  const [props, layout, table] = await Promise.all([
    assets.keep(`models/scenery/world${k}.glb`, assets.model),
    assets.keep('models/scenery/layout.json', assets.json),
    assets.keep(`models/scenery/ground${k}.glb`, assets.model),
  ])
  const out = new THREE.Group()
  const ground = table ? gather(table) : standins.ground(world)
  ground.traverse(o => {
    if (!o.isMesh) return
    o.receiveShadow = true
    o.castShadow = false
    if (!o.material.userData.ready) { o.material.userData.ready = true; patch(o.material, world.dim < 1 ? ['table', 'lamps'] : ['table']) }
  })
  if (!table) ground.userData.standin = true
  out.add(ground)

  const spots = [], lamps = []
  const groups = new Map()
  for (const s of (props && layout?.[nn(i)]) || []) {
    if (!groups.has(s.prop)) groups.set(s.prop, [])
    groups.get(s.prop).push(s)
  }
  const M = new THREE.Matrix4(), R = new THREE.Matrix4()
  const beside = standing(course)
  for (const [name, all] of groups) {
    const src = props.children.find(c => c.name === name)
    if (!src) continue
    src.updateMatrixWorld(true)
    const size = new THREE.Box3().setFromObject(src)
    const wide = Math.max(size.max.x - size.min.x, size.max.z - size.min.z) / 2 / U
    const list = all.filter(s => !inCake(course, s, wide * s.scale * 0.7) && !beside.some(b => Math.hypot(b.x - s.x, b.y - s.y) < b.r + wide * s.scale * 0.8))
    if (!list.length) continue
    const fade = new THREE.InstancedBufferAttribute(new Float32Array(list.length).fill(1), 1)
    fade.setUsage(THREE.DynamicDrawUsage)
    const place = list.map(s => {
      const m = new THREE.Matrix4().makeRotationY(rotation(s))
      m.scale(V.set(s.scale, s.scale, s.scale)).setPosition(s.x * U, (s.z ?? -160) * U, s.y * U)
      return m
    })
    src.traverse(o => {
      if (!o.isMesh) return
      for (const m of [].concat(o.material)) if (!m.userData.ready) {
        m.userData.ready = true
        m.userData.glow = m.userData.glow ?? 0
        if (/^lit/.test(m.name)) m.emissiveIntensity *= world.lit || 1
        patch(m, world.dim < 1 ? ['fade', 'lampsAbove'] : ['fade'])
      }
      // The geometry is shared with the other holes of this world; only the fading is ours.
      const g = new THREE.BufferGeometry()
      for (const [n, a] of Object.entries(o.geometry.attributes)) g.setAttribute(n, a)
      g.setIndex(o.geometry.index)
      for (const q of o.geometry.groups) g.addGroup(q.start, q.count, q.materialIndex)
      g.setAttribute('aFade', fade)
      g.boundingSphere = o.geometry.boundingSphere
      const mesh = new THREE.InstancedMesh(g, o.material, list.length)
      R.copy(src.matrixWorld).setPosition(0, 0, 0)
      const local = new THREE.Matrix4().copy(src.matrixWorld).invert().multiply(o.matrixWorld)
      place.forEach((m, n) => mesh.setMatrixAt(n, M.copy(m).multiply(R).multiply(local)))
      mesh.computeBoundingSphere()
      mesh.castShadow = mesh.receiveShadow = true
      mesh.userData.shared = true
      out.add(mesh)
    })
    list.forEach((s, n) => {
      const spot = {
      fade, n, x: s.x * U, z: s.y * U, now: 1,
      r: (Math.max(size.max.x - size.min.x, size.max.z - size.min.z) / 2) * s.scale, top: (s.z ?? -160) * U + size.max.y * s.scale,
      }
      spots.push(spot)
      if (world.dim < 1) lamps.push(...lampsOf(place[n], name, s.scale, spot))
    })
  }
  const glow = halos(lamps)
  if (glow) out.add(glow)
  return { group: out, spots, lamps, glow }
}

/** Layout angles are degrees as in Blender (anticlockwise from above), which is the same way round in three.js. */
const rotation = s => ((s.rot || 0) * Math.PI) / 180

// ── All together ──────────────────────────────────────────────────────────

export async function buildHole(i, course, tier) {
  setFinest(tier.texture)
  const world = WORLDS[course.def.world]
  const group = new THREE.Group()
  const [body, scenery] = await Promise.all([buildCourse(i, course, world, tier), buildScenery(i, world, course)])
  group.add(body, scenery.group)

  const cup = body.getObjectByName('cup')
  let cupDepth = course.ride ? P.CUP_DEPTH * U : 0.24
  if (cup) {
    const b = new THREE.Box3().setFromObject(cup)
    cupDepth = THREE.MathUtils.clamp(heightAt(course, ...course.cup) * U - b.min.y, 0.12, 0.6)
  }

  const stand = (o, x, y, up = 0) => { o.position.set(x * U, (heightAt(course, x, y) + up) * U, y * U); group.add(o); return o }

  const landmark = await buildLandmarks(course, world, group, !!body.userData.standin)

  const bumpers = new Map()
  if (course.bumpers.length) {
    const src = await Promise.all(course.bumpers.map(g => (g[3] ? piece(g[3], looks[g[3]] || standins.pieces.bumper) : piece('bumper', standins.pieces.bumper))))
    course.bumpers.forEach((g, n) => {
      const o = stand(copy(src[n], { tint: CANDY[n % CANDY.length], glow: g[3] ? 0.5 : 1, only: g[3] ? /tint/i : null }), g[0], g[1])
      const r = g[2] * U
      o.scale.setScalar(r)
      o.rotation.y = n * 1.7
      const holder = new THREE.Group()
      holder.position.copy(o.position)
      o.position.set(0, 0, 0)
      holder.add(o)
      group.add(holder)
      bumpers.set(g, { o, holder, r, squash: 0, speed: 0, lean: 0, leanSpeed: 0, dir: 0 })
    })
  }
  if (course.posts.length) {
    const src = await piece(`post_${world.key}`, () => standins.pieces.post(world))
    const posts = []
    course.posts.forEach((p, n) => { const o = stand(copy(src), p[0], p[1]); o.scale.setScalar(p[2] * U); o.rotation.y = n * 2.1; posts.push(o) })
    if (course.posts.length > 8) {
      // A whole field of them: drawing each one a second time for its shadow is dear, and a plain drum of the same size gives the same one.
      const box = new THREE.Box3().setFromObject(src), wide = (box.max.x - box.min.x) * 0.485, top = box.max.y * 0.9
      const drum = new THREE.InstancedMesh(new THREE.CylinderGeometry(wide * 0.86, wide, top, 20).translate(0, top / 2, 0), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }), course.posts.length)
      course.posts.forEach((p, n) => drum.setMatrixAt(n, new THREE.Matrix4().makeScale(p[2] * U, p[2] * U, p[2] * U).setPosition(p[0] * U, heightAt(course, p[0], p[1]) * U, p[1] * U)))
      drum.name = 'post_shadows'
      drum.castShadow = true
      group.add(drum)
      drum.userData.standin = true // made here, so freed with the hole
      for (const o of posts) o.traverse(m => { m.castShadow = false })
    }
  }
  const mills = []
  // Pieces with a look of their own belong to a landmark.
  for (const r of course.rotors) if (!r.look) {
    const len = [54, 116, 155].reduce((a, b) => (Math.abs(Math.log(b / r.len)) < Math.abs(Math.log(a / r.len)) ? b : a))
    const [hub, arm] = await Promise.all([piece('mill_hub', standins.pieces.mill_hub), piece(`mill_arm_${len}`, () => standins.pieces.arm(r))])
    const mill = stand(new THREE.Group(), r.x, r.y)
    const h = copy(hub)
    h.scale.setScalar(r.hub * U)
    mill.add(h)
    for (let n = 0; n < r.arms; n++) {
      const a = copy(arm)
      if (Math.abs(r.len - len) > 3) a.scale.x = r.len / len
      a.rotation.y = (-n / r.arms) * Math.PI * 2
      mill.add(a)
    }
    mills.push([r, mill])
  }
  const sliders = [], snowballs = []
  for (const s of course.sliders) if (s.look === 'snowball') {
    const o = copy(await piece('snowball', standins.pieces.snowball)), holder = new THREE.Group()
    o.scale.setScalar(s.r / 24)
    o.position.y = s.r * U
    holder.add(o)
    snowballs.push([s, stand(holder, ...s.from), o])
  } else if (!s.look) {
    const src = await piece(Math.max(...s.half) > 25 ? 'slider_1' : 'slider_2', () => standins.pieces.slider(s, world))
    const o = copy(src)
    // The ice pop's stick would reach past the shape the ball bounces off: push it into the ice.
    o.traverse(m => { if (m.isMesh && m.material.name === 'stick') m.position.z += 6.2 * U })
    // Lay its long side the way the bar lies, however it was modelled.
    const size = new THREE.Box3().setFromObject(src).getSize(new THREE.Vector3())
    if ((size.x > size.z) !== (s.half[0] > s.half[1])) o.rotation.y = Math.PI / 2
    sliders.push([s, stand(wrap(o), ...s.from)])
  }
  if (course.tubes.length) {
    const src = await piece('tube_mouth', standins.pieces.tube_mouth)
    course.tubes.forEach((t, n) => {
      const rope = () => {
        const o = copy(src, { tint: TUBES[n % TUBES.length], only: /tint|^$/ })
        // The piece comes with a painted hole. The course has a real one.
        o.traverse(m => { if (m.isMesh && (m.name === 'dark' || m.material.name === 'dark')) m.visible = false })
        return o
      }
      stand(rope(), ...t.in)
      // The same rope, smaller and upright, round the end of the pipe.
      const [x, y] = [t.out[0] - t.v[0] * SPOUT_LIP, t.out[1] - t.v[1] * SPOUT_LIP]
      const o = stand(rope(), x, y, P.SPOUT_H)
      o.scale.setScalar(0.57)
      o.quaternion.setFromUnitVectors(V.set(0, 1, 0), new THREE.Vector3(t.v[0], 0, t.v[1]))
    })
  }
  const loops = course.loops.length && await piece('loop', standins.pieces.loop)
  for (const l of course.loops) {
    const o = stand(copy(loops), l.x, l.y)
    o.scale.setScalar(l.r / 58)
    o.rotation.y = -Math.atan2(l.v[1], l.v[0])
  }
  const jellies = new Map()
  if (course.springs.length) {
    const src = await piece('spring', standins.pieces.spring)
    course.springs.forEach((g, n) => {
      const o = stand(copy(src, { tint: CANDY[(n + 4) % CANDY.length], only: /tint|^$/, glow: 1 }), g.x, g.y)
      o.scale.setScalar(g.r * U)
      const jelly = o.getObjectByName('jelly') || o
      jellies.set(g, { jelly, size: jelly.scale.clone(), squash: 0, speed: 0 })
    })
  }
  const discs = []
  if (course.discs.length) {
    const src = await piece('disc', standins.pieces.disc)
    for (const d of course.discs) { const o = stand(copy(src), d.x, d.y); o.scale.set(d.r * U, 1, d.r * U); discs.push([d, o]) }
  }
  const gates = []
  for (const g of course.gates) if (!g.look) {
    const o = stand(copy(await piece(`gate_${world.key}`, () => standins.pieces.gate(world))), (g.a[0] + g.b[0]) / 2, (g.a[1] + g.b[1]) / 2)
    o.scale.x = Math.hypot(g.b[0] - g.a[0], g.b[1] - g.a[1]) / 100
    o.rotation.y = -Math.atan2(g.b[1] - g.a[1], g.b[0] - g.a[0])
    gates.push([g, o, o.position.y])
  }
  const flag = await buildFlag(course, cupDepth)
  group.add(flag)
  const arrows = pushArrows(course, !body.userData.running, !body.userData.belt)
  group.add(arrows)

  // What sprinkles pass by instead of landing on it: it moves, or it is only light.
  const loose = [flag, arrows, scenery.glow, ...mills.map(m => m[1]), ...sliders.map(s => s[1]), ...snowballs.map(s => s[1]), ...gates.map(g => g[1]), ...(landmark?.loose || [])].filter(Boolean)

  let lifted = 0

  return {
    index: i, course, world, group, cupDepth, landmark, spots: scenery.spots, lamps: scenery.lamps, loose,
    standin: !!body.userData.standin,

    hit(g, dx, dy, v) {
      const j = jellies.get(g)
      if (j) { j.speed += 9; return }
      const b = bumpers.get(g)
      if (!b) return
      b.speed += 5 + Math.min(6, v / 60)
      b.leanSpeed += 3.4
      b.dir = Math.atan2(dy, dx)
    },

    /** Move everything to time t. ballNear: how close the ball is to the cup, 0..1; yaw: where the camera is; live: see landmarks.js. */
    update(t, dt, ballNear, yaw, live) {
      landmark?.update(t, dt, live)
      scenery.glow?.userData.update()
      for (const map of body.userData.running || []) map.offset.x = -((t * 1.7) % 1)
      // The belt's picture repeats every 60 units along its way.
      for (const map of body.userData.belt || []) map.offset.x = -(((t * course.belts[0].speed) / 60) % 1)
      for (const [d, o] of discs) o.rotation.y = -d.speed * t
      for (const [g, o, up] of gates) o.position.y = up - P.gateDown(g, t) * 36 * U
      for (const j of jellies.values()) {
        for (let n = 0; n < 4; n++) {
          j.speed += (-420 * j.squash - 6 * j.speed) * (dt / 4)
          j.squash += j.speed * (dt / 4)
        }
        const k = Math.max(0.35, 1 - j.squash), w = 1 + (1 - k) * 0.12
        j.jelly.scale.set(j.size.x * w, j.size.y * k, j.size.z * w)
      }
      for (const [r, mill] of mills) mill.rotation.y = -P.rotorAngle(r, t)
      for (const [s, o, ball] of snowballs) {
        const c = P.sliderAt(s, t), dx = c.x - s.from[0], dy = c.y - s.from[1], l = Math.hypot(s.to[0] - s.from[0], s.to[1] - s.from[1])
        o.position.x = c.x * U; o.position.z = c.y * U
        // It rolls over the line across its way, as far round as it has come.
        ball.quaternion.setFromAxisAngle(V.set((s.to[1] - s.from[1]) / l, 0, -(s.to[0] - s.from[0]) / l), Math.hypot(dx, dy) / s.r)
      }
      for (const [s, o] of sliders) { const c = P.sliderAt(s, t); o.position.x = c.x * U; o.position.z = c.y * U }
      for (const b of bumpers.values()) {
        // Jelly: a stiff spring that takes a while to calm down.
        for (let n = 0; n < 4; n++) {
          const h = dt / 4
          b.speed += (-520 * b.squash - 9 * b.speed) * h
          b.squash += b.speed * h
          b.leanSpeed += (-420 * b.lean - 8 * b.leanSpeed) * h
          b.lean += b.leanSpeed * h
        }
        const k = 1 - b.squash
        const w = 1 / Math.sqrt(Math.max(0.5, k))
        b.o.scale.set(b.r * w, b.r * k, b.r * w)
        b.holder.rotation.set(Math.sin(b.dir) * b.lean, 0, -Math.cos(b.dir) * b.lean)
      }
      // The flag is lifted out for a ball that comes close, and hangs towards the camera's right.
      lifted += (ballNear - lifted) * (1 - Math.exp(-dt * 7))
      flag.userData.y ??= flag.position.y
      if (course.ride) { const c = P.cupAt(course, t); flag.position.x = c.x * U; flag.position.z = c.y * U }
      flag.position.y = flag.userData.y + lifted * 0.75
      const want = Math.PI / 2 - yaw + 0.35
      const turn = flag.userData.set ? 1 - Math.exp(-dt * 1.5) : 1
      flag.userData.set = true
      flag.rotation.y += Math.atan2(Math.sin(want - flag.rotation.y), Math.cos(want - flag.rotation.y)) * turn
    },

    dispose() {
      body.userData.light?.dispose()
      if (body.userData.standin) assets.dispose(body, { textures: true })
      else assets.dispose(body)
      assets.dispose(arrows)
      landmark?.dispose()
      group.traverse(o => { if (o.userData.standin && o !== body) assets.dispose(o, { textures: true }) })
      if (scenery.glow) { scenery.glow.material.dispose(); scenery.glow.dispose() }
      group.traverse(o => {
        if (o.userData.shared) { o.geometry.dispose(); o.dispose() }
        else if (o.isInstancedMesh) o.dispose()
        else if (o.isMesh) for (const m of [].concat(o.material)) if (m.userData.own) m.dispose()
        o.customDepthMaterial?.dispose()
      })
    },
  }
}

/** Fetch a hole's files ahead of time, so walking to it is quick. The browser's cache keeps them. */
export function preload(i, def) {
  const { world } = def
  const files = def.draft ? [] : [`models/holes/${nn(i)}.glb`, `models/holes/${nn(i)}_light.webp`]
  for (const p of [...files, ...wanted(def)]) fetch(import.meta.env.BASE_URL + p).then(r => r.ok && r.blob()).catch(() => {})
  assets.keep(`models/scenery/world${world}.glb`, assets.model)
  assets.keep(`models/scenery/ground${world}.glb`, assets.model)
}
