/*
 * Stand-ins for models that are missing, built from the hole data: plain shapes in the right place,
 * the right size and roughly the right colour.
 */
import * as THREE from 'three'
import { TessellateModifier } from 'three/addons/modifiers/TessellateModifier.js'
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import { gradientAt, heightAt } from '../game/height.js'
import { P } from '../game/index.js'
import { U } from './worlds.js'

const TAU = Math.PI * 2

// ── Painted textures ──────────────────────────────────────────────────────

function painted(w, h, paint, repeat = [1, 1]) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  paint(c.getContext('2d'), w, h)
  const t = new THREE.CanvasTexture(c)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 8
  t.repeat.set(...repeat)
  return t
}

export const speckled = (color, amount = 0.08, repeat = [2, 2]) => painted(256, 256, (c, w, h) => {
  c.fillStyle = color
  c.fillRect(0, 0, w, h)
  for (let i = 0; i < 9000; i++) {
    c.fillStyle = i % 2 ? `rgba(255,255,255,${amount})` : `rgba(40,0,40,${amount})`
    c.fillRect(Math.random() * w, Math.random() * h, 2, 2)
  }
}, repeat)

/** Candy cane: slanted stripes that go round a tube once per tile. */
export const striped = (a, b, repeat = [1, 1]) => painted(256, 256, (c, w, h) => {
  c.fillStyle = a
  c.fillRect(0, 0, w, h)
  c.fillStyle = b
  for (let k = -1; k < 2; k++) {
    c.beginPath()
    c.moveTo(k * w, 0); c.lineTo((k + 0.5) * w, 0); c.lineTo((k + 1.5) * w, h); c.lineTo((k + 1) * w, h)
    c.fill()
  }
}, repeat)

export const layered = ([sponge, cream, jam]) => painted(64, 512, (c, w, h) => {
  c.fillStyle = sponge
  c.fillRect(0, 0, w, h)
  for (const y of [0.3, 0.66]) {
    c.fillStyle = cream
    c.fillRect(0, h * y, w, h * 0.06)
    c.fillStyle = jam
    c.fillRect(0, h * (y + 0.055), w, h * 0.04)
  }
  for (let i = 0; i < 2500; i++) {
    c.fillStyle = i % 2 ? 'rgba(255,255,255,.12)' : 'rgba(120,60,0,.12)'
    c.fillRect(Math.random() * w, Math.random() * h, 2, 2)
  }
})

export const mint = (stripe, n = 6) => painted(256, 256, (c, w, h) => {
  c.fillStyle = '#fff'
  c.fillRect(0, 0, w, h)
  c.fillStyle = stripe
  c.translate(w / 2, h / 2)
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU
    c.beginPath()
    c.moveTo(0, 0)
    c.quadraticCurveTo(Math.cos(a) * w * 0.3, Math.sin(a) * w * 0.3, Math.cos(a + 0.5) * w, Math.sin(a + 0.5) * w)
    c.lineTo(Math.cos(a + 0.5 + Math.PI / n) * w, Math.sin(a + 0.5 + Math.PI / n) * w)
    c.quadraticCurveTo(Math.cos(a + Math.PI / n) * w * 0.3, Math.sin(a + Math.PI / n) * w * 0.3, 0, 0)
    c.fill()
  }
})

export const candy = (o = {}) => new THREE.MeshPhysicalMaterial({ roughness: 0.35, clearcoat: 1, clearcoatRoughness: 0.05, ...o })
export const matte = (o = {}) => new THREE.MeshStandardMaterial({ roughness: 0.85, ...o })

// ── Shapes ────────────────────────────────────────────────────────────────

/** Points every few units along a closed outline. */
function resample(poly, gap = 6) {
  const out = []
  poly.forEach((a, i) => {
    const b = poly[(i + 1) % poly.length]
    const n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / gap))
    for (let k = 0; k < n; k++) out.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n])
  })
  return out
}

const { clamp } = THREE.MathUtils

/** The outline moved outward. */
function offset(poly, by) {
  const n = poly.length
  let area = 0
  poly.forEach((a, i) => { const b = poly[(i + 1) % n]; area += a[0] * b[1] - b[0] * a[1] })
  const s = area > 0 ? 1 : -1
  return poly.map((p, i) => {
    const a = poly[(i + n - 1) % n], b = poly[(i + 1) % n]
    const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1
    return [p[0] + (dy / l) * by * s, p[1] - (dx / l) * by * s]
  })
}

/** A flat area as a mesh lying on the turf, `up` units above it. */
function area(course, polys, up, { holes = [], fine = false, height = heightAt } = {}) {
  const shapes = polys.map(poly => {
    const s = new THREE.Shape(poly.map(p => new THREE.Vector2(p[0], p[1])))
    for (const h of holes) if (P.inPoly(poly, ...h.at)) s.holes.push(new THREE.Path(h.poly.map(p => new THREE.Vector2(p[0], p[1]))))
    return s
  })
  let g = new THREE.ShapeGeometry(shapes)
  if (fine) { g = new TessellateModifier(12, 9).modify(g); g.deleteAttribute('normal'); g.deleteAttribute('uv'); g = mergeVertices(g, 0.01) }
  const pos = g.attributes.position
  const uv = new Float32Array(pos.count * 2)
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i)
    pos.setXYZ(i, x * U, (height(course, x, y) + up) * U, y * U)
    uv[i * 2] = x * U
    uv[i * 2 + 1] = y * U
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  turn(g)
  const nor = new Float32Array(pos.count * 3)
  for (let i = 0; i < pos.count; i++) {
    const [gx, gy] = gradientAt(course, pos.getX(i) / U, pos.getZ(i) / U)
    const l = Math.hypot(gx, 1, gy)
    nor.set([-gx / l, 1 / l, -gy / l], i * 3)
  }
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3))
  return g
}

/** Board y points down the page, so faces have to be turned to look up. */
function turn(g) {
  const ix = g.index.array
  for (let i = 0; i < ix.length; i += 3) [ix[i], ix[i + 1]] = [ix[i + 1], ix[i]]
  return g
}
/** A closed round tube along an outline. */
function tube(course, poly, r, up, tile = 34, sides = 14, at = null) {
  const pts = resample(poly)
  const n = pts.length
  const pos = [], uv = [], ix = []
  let len = 0
  const whole = pts.reduce((s, p, i) => s + Math.hypot(p[0] - pts[(i + 1) % n][0], p[1] - pts[(i + 1) % n][1]), 0)
  const reps = Math.max(1, Math.round(whole / tile))
  for (let i = 0; i <= n; i++) {
    const p = pts[i % n], a = pts[(i + n - 1) % n], b = pts[(i + 1) % n]
    const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1
    const h = (at ?? heightAt(course, ...p)) + up
    for (let k = 0; k <= sides; k++) {
      const t = (k / sides) * TAU
      pos.push((p[0] + (dy / l) * Math.cos(t) * r) * U, (h + Math.sin(t) * r) * U, (p[1] - (dx / l) * Math.cos(t) * r) * U)
      uv.push((len / whole) * reps, k / sides)
    }
    len += Math.hypot(b[0] - p[0], b[1] - p[1])
  }
  const m = sides + 1
  for (let i = 0; i < n; i++) for (let k = 0; k < sides; k++) {
    const q = i * m + k
    ix.push(q, q + m, q + 1, q + 1, q + m, q + m + 1)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setIndex(ix)
  g.computeVertexNormals()
  return g
}

/** A wall straight down from an outline. `top` is a height, or gives one for a point. */
function skirt(poly, top, bottom) {
  const pts = resample(poly, 10)
  const pos = [], uv = [], ix = []
  for (let i = 0; i <= pts.length; i++) {
    const p = pts[i % pts.length]
    pos.push(p[0] * U, (top.call ? top(...p) : top) * U, p[1] * U, p[0] * U, bottom * U, p[1] * U)
    uv.push(i / 12, 1, i / 12, 0)
    if (i < pts.length) ix.push(i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setIndex(ix)
  g.computeVertexNormals()
  return g
}

/** One whole hole. Returns a group with meshes named as in PLAN.md. */
export function hole(course, world) {
  const out = new THREE.Group()
  const add = (name, g, m) => {
    if (!g) return
    if (Array.isArray(g)) g = g.length ? mergeGeometries(g.map(x => (x.index ? x.toNonIndexed() : x))) : null
    if (!g) return
    const mesh = new THREE.Mesh(g, m)
    mesh.name = name
    out.add(mesh)
  }
  const { ride } = course, ledges = course.levels.filter(l => l.ledge)
  const hilly = course.slopes.length + course.mounds.length + course.levels.length > 0
  // The ledges are cakes of their own on top of the rest.
  const under = ledges.length ? { ...course, levels: course.levels.filter(l => !l.ledge) } : course
  const cup = { at: course.cup, poly: P.circle(...course.cup, P.CUP_R, 40) }
  const pit = ride && { at: [ride.x, ride.y], poly: P.circle(ride.x, ride.y, ride.r + 2, 72) }
  const grass = matte({ map: speckled(world.turf), side: THREE.DoubleSide }), sponge = matte({ map: layered(world.cake), side: THREE.DoubleSide })
  add('turf', [
    area(course, course.fairway, 0, { holes: [pit || cup], fine: hilly, height: (_, x, y) => heightAt(under, x, y) }),
  ], grass)
  if (ledges.length) {
    const inside = m => { m.userData.inside = true; return m } // they may reach further than the fairway
    add('turf', ledges.map(l => area(course, [l.area], 0, { height: () => l.z })), inside(grass.clone()))
    add('cake', ledges.map(l => skirt(l.area, l.z, 0)), inside(sponge.clone()))
    add('frosting', ledges.map(l => tube(course, l.area, 3.4, 0, 34, 10, l.z - 4.4)), inside(matte({ color: world.frosting, roughness: 0.4, side: THREE.DoubleSide })))
    // A ramp runs on over the edge it leads up to, with a level strip at its end.
    const ramps = course.levels.filter(l => l.to != null).flatMap(l => {
      const along = l.area.map(p => p[0] * l.v[0] + p[1] * l.v[1]), lo = Math.min(...along), hi = Math.max(...along)
      const top = l.to > l.z ? hi : lo, out = l.to > l.z ? 7 : -7
      const end = [0, out].flatMap(d => { const q = l.area.filter((p, i) => along[i] === top).map(p => [p[0] + l.v[0] * d, p[1] + l.v[1] * d]); return d ? q.reverse() : q })
      return [l.area, end].map(poly => area(course, [poly], 0.4, { height: (_, x, y) => l.z + (l.to - l.z) * clamp((x * l.v[0] + y * l.v[1] - lo) / (hi - lo), 0, 1) }))
    })
    if (ramps.length) add('turf', ramps, inside(grass.clone()))
  }
  if (pit) {
    add('slot', [skirt(pit.poly, 0, -36), area(course, [pit.poly], -36)], matte({ color: '#4a1f2c', side: THREE.DoubleSide }))
    add('ring', tube(course, P.circle(ride.x, ride.y, ride.r + 5, 72), 3.2, 0.6), candy({ map: striped(...world.rail), side: THREE.DoubleSide }))
  }
  const stripes = candy({ map: striped(...world.rail), side: THREE.DoubleSide })
  add('rail', course.fairway.map(p => tube(course, offset(p, 8.5), 8.5, 6)), stripes)
  add('cake', course.fairway.map(p => skirt(offset(p, 19), (x, y) => heightAt(course, x, y) + 2, -165)), sponge)
  const icing = matte({ color: world.frosting, roughness: 0.5, side: THREE.DoubleSide })
  add('frosting', course.fairway.flatMap(p => {
    const edge = offset(p, 19)
    const drips = resample(edge, 26).map(([x, y], i) => {
      const l = 14 + ((i * 7919) % 31)
      return new THREE.CapsuleGeometry(8 * U, l * U, 5, 10).translate(x * U, (heightAt(course, x, y) - l / 2) * U, y * U)
    })
    return [tube(course, edge, 9, -1), ...drips]
  }), icing)
  add('blocks', course.blocks.map(p => {
    const hs = p.map(q => heightAt(course, ...q)), low = Math.min(...hs), high = Math.max(...hs)
    // On a slope a wall leans along with it; where the turf steps up it reaches from below to above.
    const step = high - low > 20 ? high - low : 0
    const s = new THREE.Shape(offset(p, -3).map(q => new THREE.Vector2(q[0], q[1])))
    const g = new THREE.ExtrudeGeometry(s, { depth: 8 + step, bevelSize: 3, bevelThickness: 3, bevelSegments: 3 })
    g.rotateX(Math.PI / 2).translate(0, 11 + step, 0)
    const pos = g.attributes.position
    for (let i = 0; i < pos.count; i++) pos.setY(i, pos.getY(i) + (step ? low : heightAt(course, pos.getX(i), pos.getZ(i))))
    g.scale(U, U, U).computeVertexNormals()
    return g
  }), candy({ map: striped(...world.rail, [4, 4]), side: THREE.DoubleSide }))
  add('sand', course.sand.length && area(course, course.sand, 0.6), matte({ map: speckled('#e2ac66', 0.35, [4, 4]), roughness: 1 }))
  add('ice', course.ice.length && area(course, course.ice, 0.5), candy({ color: '#c8efff', roughness: 0.12 }))
  add('drink', course.water.map(w => { const low = Math.min(...w.map(p => heightAt(course, ...p))); return area(course, [w], 0.5, { height: () => low }) }), candy({ color: world.drink.shallow }))
  add('bridge', course.bridges.map(p => box(p, heightAt(course, ...p[0]) + 3, heightAt(course, ...p[0]) - 1)), matte({ color: '#eab26d' }))
  add('ramp', course.jumps.length && area(course, course.jumps.map(j => j.area), 0.8), candy({ color: '#ffc21f' }))
  const seen = course.boosts.filter(b => !b.hidden)
  add('boost', seen.length && area(course, seen.map(j => j.area), 0.8), candy({ color: '#ff2f92' }))
  add('pipes', course.fairway.length > 1 && course.tubes.map(t => {
    const mx = (t.in[0] + t.out[0]) / 2, v = (x, y, z) => new THREE.Vector3(x * U, y * U, z * U)
    return new THREE.TubeGeometry(new THREE.CubicBezierCurve3(v(t.in[0], -20, t.in[1]), v(mx, -60, t.in[1]), v(mx, -60, t.out[1]), v(t.out[0], -20, t.out[1])), 40, 16 * U, 12)
  }), candy({ color: '#ff7ac0' }))
  const [cx, cy] = course.cup
  const h = heightAt(course, cx, cy)
  if (!ride) add('cup', new THREE.CylinderGeometry(P.CUP_R * U, P.CUP_R * U, 26 * U, 40, 1, true).translate(cx * U, (h - 13) * U, cy * U), candy({ color: '#ffffff', side: THREE.BackSide }))
  add('tee', new THREE.CylinderGeometry(24 * U, 24 * U, 0.8 * U, 40).translate(course.tee[0] * U, (heightAt(course, ...course.tee) + 0.4) * U, course.tee[1] * U), matte({ color: '#fff3e2' }))
  return out
}

function box(poly, top, bottom) {
  const xs = poly.map(p => p[0]), ys = poly.map(p => p[1])
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys)
  return new THREE.BoxGeometry((x1 - x0) * U, (top - bottom) * U, (y1 - y0) * U).translate(((x0 + x1) / 2) * U, ((top + bottom) / 2) * U, ((y0 + y1) / 2) * U)
}

// ── Pieces, sized as PLAN.md says the real ones are ────────────────────────

const bar = (len, w, tex) => new THREE.Mesh(new THREE.CapsuleGeometry((w / 2) * U, len * U, 8, 20).rotateZ(-Math.PI / 2).translate((len / 2) * U, 12 * U, 0), candy({ map: tex }))

export const pieces = {
  ball() {
    const g = new THREE.SphereGeometry(0.09, 48, 32)
    return new THREE.Mesh(g, candy({ roughness: 0.3, map: painted(256, 128, (c, w, h) => {
      c.fillStyle = '#fff'
      c.fillRect(0, 0, w, h)
      c.fillStyle = '#ef2b52'
      for (const [x, y] of [[0.2, 0.5], [0.7, 0.5], [0.45, 0.2], [0.95, 0.75]]) { c.beginPath(); c.ellipse(x * w, y * h, 13, 13, 0, 0, TAU); c.fill() }
    }) }))
  },
  putter() {
    const g = new THREE.Group()
    g.add(new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.13, 0.42).translate(0, 0.09, 0), candy({ color: '#dfe5f1', metalness: 0.7, roughness: 0.25 })))
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 1.7, 14).translate(0, 0.85, 0), candy({ map: striped('#ffffff', '#ef2b52', [1, 8]) }))
    shaft.position.set(0, 0.1, -0.1)
    shaft.rotation.set(-0.35, 0, 0.12)
    g.add(shaft)
    return g
  },
  flag() {
    const g = new THREE.Group()
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.95, 14).translate(0, 0.475, 0), candy({ map: striped('#ffffff', '#ef2b52', [1, 6]) }))
    pole.name = 'pole'
    const s = new THREE.Shape([[0, 0], [0.5, 0.15], [0, 0.32]].map(p => new THREE.Vector2(...p)))
    const cloth = new THREE.Mesh(new TessellateModifier(0.06, 6).modify(new THREE.ShapeGeometry(s)).translate(0.02, 0.6, 0), matte({ color: '#ff3d6e', side: THREE.DoubleSide }))
    cloth.geometry.computeVertexNormals()
    cloth.name = 'cloth'
    g.add(pole, cloth)
    return g
  },
  bumper() {
    const pts = [[0, 1.2], [0.35, 1.17], [0.62, 1.02], [0.8, 0.75], [0.93, 0.4], [1, 0.16], [0.97, 0.03], [0.85, 0]].map(p => new THREE.Vector2(...p))
    return new THREE.Mesh(new THREE.LatheGeometry(new THREE.SplineCurve(pts.reverse()).getPoints(28), 48), matte({ roughness: 0.55 }))
  },
  post: world => new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 0.75, 48).translate(0, 0.375, 0), [candy(), candy({ map: mint(world.post) }), candy()]),
  mill_hub: () => new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 0.9, 48).translate(0, 0.45, 0), [candy(), candy({ map: mint('#ef2b52') }), candy()]),
  arm: r => bar(r.len, r.w, striped('#ffffff', '#ef2b52', [1, 1])),
  slider(s, world) {
    const half = Math.max(...s.half)
    const g = new THREE.CapsuleGeometry(s.r * U, half * 2 * U, 8, 20).rotateX(Math.PI / 2).scale(1, 0.75, 1).translate(0, s.r * 0.75 * U, 0)
    return new THREE.Mesh(g, candy({ map: striped(...world.slider, [1, 3]) }))
  },
  snowball() {
    const g = new THREE.IcosahedronGeometry(24 * U, 5), p = g.attributes.position
    for (let i = 0; i < p.count; i++) { const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)].map(q => q / U / 24), k = 1 + 0.03 * Math.sin(x * 7 + y * 4) * Math.sin(z * 6 - y * 5); p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k) }
    g.computeVertexNormals()
    return new THREE.Mesh(g, matte({ color: '#f7f9ff', roughness: 0.8 }))
  },
  loop() {
    const l = { x: 0, y: 0, r: 58, v: [1, 0] }, pos = [], uv = [], index = []
    for (let i = 0; i <= 96; i++) {
      const p = P.loopAt(l, (i / 96) * TAU, -14)
      for (const s of [-13, 13]) { pos.push(p.x * U, p.z * U, (p.y + s) * U); uv.push(i / 96, s > 0 ? 1 : 0) }
      if (i < 96) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2)
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
    g.setIndex(index)
    g.computeVertexNormals()
    return new THREE.Mesh(g, candy({ map: striped('#ff3d6e', '#ffc21f', [12, 1]), side: THREE.DoubleSide }))
  },
  spring() {
    const g = new THREE.Group()
    const jelly = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.86, 0.26, 48).translate(0, 0.13, 0), candy({ roughness: 0.12 }))
    jelly.name = 'jelly'
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.9, 0.1, 14, 56).rotateX(Math.PI / 2).translate(0, 0.05, 0), matte({ color: '#fff3e2' }))
    ring.name = 'ring'
    ring.material.name = 'cream'
    g.add(jelly, ring)
    return g
  },
  disc: () => new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 0.012, 72).translate(0, 0.006, 0), [candy(), candy({ map: mint('#ff2f92') }), candy()]),
  gate: world => new THREE.Mesh(new THREE.BoxGeometry(1, 0.48, 0.16).translate(0, -0.02, 0), candy({ map: striped(...world.slider, [6, 1]) })),
  tube_mouth() {
    const g = new THREE.Group()
    g.add(new THREE.Mesh(new THREE.TorusGeometry(0.215, 0.035, 14, 48).rotateX(Math.PI / 2).translate(0, 0.03, 0), candy()))
    const dark = new THREE.Mesh(new THREE.CircleGeometry(0.19, 40).rotateX(-Math.PI / 2).translate(0, 0.012, 0), new THREE.MeshBasicMaterial({ color: '#1c0612' }))
    dark.name = 'dark'
    g.add(dark)
    return g
  },
}

// ── Table and sky ─────────────────────────────────────────────────────────

export function ground(world) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(60, 60).rotateX(-Math.PI / 2).translate(0, -1.62, 0), matte({ map: speckled(world.ground, 0.06, [30, 30]), roughness: 0.7 }))
  m.name = 'ground'
  return m
}

/** The same light as studio() in blender/common.py: a pastel sky and one big warm window round the sun. */
export function sky(world, sun) {
  const w = 512, h = 256
  const data = new Float32Array(w * h * 4)
  const [top, mid, low] = world.sky.map(c => new THREE.Color(c))
  const smooth = THREE.MathUtils.smoothstep
  const c = new THREE.Color(), d = new THREE.Vector3(), s = new THREE.Vector3(...sun).normalize()
  const side = new THREE.Vector3(0, 1, 0).cross(s).normalize(), up = s.clone().cross(side)
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const lat = ((j + 0.5) / h - 0.5) * Math.PI, lon = ((i + 0.5) / w - 0.5) * TAU
    d.set(Math.cos(lat) * Math.cos(lon), Math.sin(lat), Math.cos(lat) * Math.sin(lon))
    const z = d.y * 0.5 + 0.5
    c.copy(low).lerp(mid, smooth(z, 0.36, 0.52)).lerp(top, smooth(z, 0.5, 0.8))
    const q = d.dot(s)
    const x = Math.abs(d.dot(side) / Math.max(q, 0.01)), y = Math.abs(d.dot(up) / Math.max(q, 0.01))
    const pane = q > 0 ? (1 - smooth(x, 0.36, 0.5)) * (1 - smooth(y, 0.46, 0.62)) * 3.4 : 0
    const o = (j * w + i) * 4
    data[o] = c.r * 0.62 + pane; data[o + 1] = c.g * 0.62 + pane * 0.87; data[o + 2] = c.b * 0.62 + pane * 0.72; data[o + 3] = 1
  }
  const t = new THREE.DataTexture(data, w, h, THREE.RGBAFormat, THREE.FloatType)
  t.mapping = THREE.EquirectangularReflectionMapping
  t.minFilter = t.magFilter = THREE.LinearFilter
  t.needsUpdate = true
  return t
}
