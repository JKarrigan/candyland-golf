/*
 * Stand-ins for the landmarks' models: plain shapes with the sizes and the part names of PLAN.md, so that a hole
 * plays and reads well before its models are there. Lengths are board units; x is ahead, z across.
 */
import * as THREE from 'three'
import { candy, layered, matte, mint, speckled, striped } from './standins.js'
import { U } from './worlds.js'

const TAU = Math.PI * 2
const mesh = (g, m) => new THREE.Mesh(g, m)
/** A named group. */
const part = (name, ...kids) => { const g = new THREE.Group(); g.name = name; g.add(...kids); return g }
const box = (x0, x1, h0, h1, z0, z1, m) => mesh(new THREE.BoxGeometry((x1 - x0) * U, (h1 - h0) * U, (z1 - z0) * U).translate(((x0 + x1) / 2) * U, ((h0 + h1) / 2) * U, ((z0 + z1) / 2) * U), m)
const drum = (r, h0, h1, m, x = 0, z = 0, r2 = r) => mesh(new THREE.CylinderGeometry(r2 * U, r * U, (h1 - h0) * U, 40).translate(x * U, ((h0 + h1) / 2) * U, z * U), m)
const ball = (r, x, h, z, m, sy = 1) => mesh(new THREE.SphereGeometry(r * U, 28, 20).scale(1, sy, 1).translate(x * U, h * U, z * U), m)
const tinted = (o = {}) => candy({ name: 'tint', ...o })
const ginger = () => matte({ map: speckled('#c67b3c', 0.1) })
const icing = () => matte({ color: '#fff6e6', roughness: 0.5 })
const cane = (n = 3) => candy({ map: striped('#fff6e6', '#e8294f', [1, n]) })

/** A solid with this outline of [x, h] points, from z0 to z1. */
function slab(points, z0, z1, m) {
  const s = new THREE.Shape(points.map(p => new THREE.Vector2(p[0] * U, p[1] * U)))
  return mesh(new THREE.ExtrudeGeometry(s, { depth: (z1 - z0) * U, bevelEnabled: false }).translate(0, 0, z0 * U), m)
}

/** A gable roof whose ridge runs along x. */
function roof(x0, x1, half, low, high, m) {
  const s = new THREE.Shape([[-half, low], [half, low], [0, high]].map(p => new THREE.Vector2(p[0] * U, p[1] * U)))
  return mesh(new THREE.ExtrudeGeometry(s, { depth: (x1 - x0) * U, bevelEnabled: false }).rotateY(Math.PI / 2).translate(x0 * U, 0, 0), m)
}

/** A gingerbread house with a way through it. */
function mill({ deep, half, way, wall, peak, axle }, roofLook) {
  const g = new THREE.Group(), dough = ginger()
  g.add(box(0, deep, 0, wall, -half, -way, dough), box(0, deep, 0, wall, way, half, dough))
  for (const z of [-way - 5, way + 5]) g.add(drum(4, 0, wall, cane(4), -3, z))
  g.add(part('top_roof',
    box(0, deep, 36, wall, -way, way, dough), roof(2, deep - 2, half - 3, wall, peak - 8, dough), roof(-9, deep + 9, half + 9, wall - 2, peak, roofLook),
    mesh(new THREE.CylinderGeometry(5 * U, 5 * U, 12 * U, 16).rotateZ(Math.PI / 2).translate(2 * U, axle * U, 0), cane(1))))
  return g
}

function sail(len, w) {
  const g = new THREE.Group(), wood = cane(6), wafer = matte({ map: speckled('#eab26d', 0.12) })
  for (let k = 0; k < 4; k++) {
    const b = new THREE.Group()
    b.add(mesh(new THREE.CapsuleGeometry(2.6 * U, (len - 6) * U, 5, 12).translate(0, (-len / 2) * U, 0), wood))
    for (const z of [-w / 2 + 2, w / 2 - 2]) b.add(box(-1.4, 1.4, -len + 3, -len * 0.26, z - 1.6, z + 1.6, wafer))
    for (let h = 0; h < 5; h++) { const y = -len * (0.29 + 0.165 * h); b.add(box(-1.4, 1.4, y - 1.6, y + 1.6, -w / 2 + 1, w / 2 - 1, wafer)) }
    b.rotation.x = (-k * Math.PI) / 2
    g.add(b)
  }
  const face = candy({ map: mint('#e8294f') })
  g.add(mesh(new THREE.CylinderGeometry(9 * U, 9 * U, 8 * U, 32).rotateZ(Math.PI / 2), [cane(1), face, face]))
  return g
}

function horse(m) {
  const g = new THREE.Group()
  g.add(mesh(new THREE.CapsuleGeometry(7 * U, 14 * U, 6, 14).rotateX(Math.PI / 2).translate(0, 26 * U, 0), m), ball(6.5, 0, 38, 12, m), drum(2.2, 0, 62, cane(5)))
  for (const [x, z] of [[-4, -7], [4, -7], [-4, 7], [4, 7]]) g.add(drum(2.2, 3, 22, m, x, z))
  return g
}

function truck(long, top, extra = []) {
  const g = new THREE.Group(), dark = candy({ color: '#3a1a10' })
  g.add(box(-long / 2, long / 2, 7, 12, -17, 17, dark), ...top, ...extra)
  for (const x of [-long / 3.2, long / 3.2]) for (const z of [-16.5, 16.5]) {
    const face = candy({ map: mint('#e8294f') })
    const w = part(`wheel_${x > 0 ? 'f' : 'b'}${z > 0 ? 'l' : 'r'}`, mesh(new THREE.CylinderGeometry(8 * U, 8 * U, 5 * U, 28).rotateX(Math.PI / 2), [cane(1), face, face]))
    w.position.set(x * U, 8 * U, z * U)
    g.add(w)
  }
  return g
}

/** A band along the track, w wide. */
function rail(t, side, w, up, m) {
  const g = new THREE.Shape(), hole = new THREE.Path()
  const oval = (s, by) => {
    const x = (t.w + by) * U, y = (t.h + by) * U, r = (t.r + by) * U
    s.moveTo(-x + r, -y); s.lineTo(x - r, -y); s.absarc(x - r, -y + r, r, -Math.PI / 2, 0, false); s.lineTo(x, y - r); s.absarc(x - r, y - r, r, 0, Math.PI / 2, false)
    s.lineTo(-x + r, y); s.absarc(-x + r, y - r, r, Math.PI / 2, Math.PI, false); s.lineTo(-x, -y + r); s.absarc(-x + r, -y + r, r, Math.PI, Math.PI * 1.5, false)
  }
  oval(g, side + w / 2)
  oval(hole, side - w / 2)
  g.holes.push(hole)
  return mesh(new THREE.ShapeGeometry(g, 24).rotateX(-Math.PI / 2).translate(0, up * U, 0), m)
}

const hand = (len, w, m) => mesh(new THREE.CapsuleGeometry((w / 2) * U, len * U, 8, 18).rotateZ(-Math.PI / 2).scale(1, 0.62, 1).translate((len / 2) * U, 8 * U, 0), m)

export const landmarks = {
  mill_house_0: () => mill({ deep: 160, half: 76, way: 34, wall: 78, peak: 150, axle: 104 }, candy({ color: '#ff9dc4', roughness: 0.4 })),
  mill_house_2: () => mill({ deep: 130, half: 74, way: 32, wall: 58, peak: 118, axle: 76 }, tinted({ roughness: 0.4 })),
  sail_100: () => sail(100, 24),
  sail_72: () => sail(72, 20),
  water_wheel() {
    const g = new THREE.Group(), wafer = matte({ map: speckled('#eab26d', 0.12), side: THREE.DoubleSide }), dark = candy({ color: '#4a2110' })
    for (const z of [-25, 25]) g.add(mesh(new THREE.TorusGeometry(88 * U, 3.4 * U, 10, 72).translate(0, 0, z * U), dark))
    for (let k = 0; k < 6; k++) {
      const s = new THREE.Group()
      s.add(mesh(new THREE.BoxGeometry(84 * U, 4 * U, 5 * U).translate(44 * U, 0, -25 * U), dark), mesh(new THREE.BoxGeometry(84 * U, 4 * U, 5 * U).translate(44 * U, 0, 25 * U), dark))
      s.rotation.z = (k / 6) * TAU
      const b = new THREE.Group()
      // It carries the ball on its way up on the left, where this side is below, and over the top on its inner wall.
      b.add(box(-12, 13, 9, 11.5, -25, 25, wafer), box(-12, -9.5, -8, 11, -25, 25, wafer), box(11, 13, 2, 11, -25, 25, wafer))
      b.position.x = 96 * U
      s.add(b)
      g.add(s)
    }
    g.add(mesh(new THREE.CylinderGeometry(9 * U, 9 * U, 60 * U, 24).rotateX(Math.PI / 2), cane(2)))
    return g
  },
  wheel_house() {
    const g = new THREE.Group()
    g.add(box(-60, 60, 0, 52, -31, 31, ginger()), part('top_roof', roof(-66, 66, 38, 50, 80, candy({ color: '#5a2c17' }))))
    return g
  },
  gummy_bear() {
    const g = new THREE.Group(), red = () => candy({ name: 'gummy', color: '#e8294f', roughness: 0.25 }), m = red(), dark = candy({ color: '#3a0818' })
    const side = s => mesh(new THREE.CylinderGeometry(112 * U, 112 * U, 70 * U, 48, 1, false, s > 0 ? -Math.PI / 2 + 0.24 : Math.PI / 2 + 0.24, Math.PI - 0.48).translate(0, 35 * U, 0), m)
    g.add(side(1), side(-1))
    for (const [x, z, r] of [[-55, -95, 26], [-55, 95, 26], [40, -95, 34], [40, 95, 34]]) g.add(ball(r, x, 18, z, m, 0.9))
    const head = [ball(96, 6, 78, 0, m, 0.62), ball(26, 10, 128, -62, m), ball(26, 10, 128, 62, m), ball(9, -78, 96, -30, dark), ball(9, -78, 96, 30, dark), ball(10, -92, 80, 0, dark, 0.7)]
    g.add(part('top_head', ...head))
    const jaw = part('jaw', box(-106, -92, 0, 30, -27, 27, candy({ color: '#fff6e6' })))
    jaw.position.y = 32 * U
    const tongue = part('tongue', box(-195, -103, 0.1, 0.9, -24, 24, candy({ color: '#ff8fb8' })))
    g.add(jaw, tongue)
    return g
  },
  clock_hand_158: () => hand(158, 14, cane(8)),
  clock_hand_100: () => hand(100, 20, candy({ color: '#4a2110' })),
  clock_hub: () => { const g = new THREE.Group(); g.add(mesh(new THREE.CylinderGeometry(20 * U, 20 * U, 17 * U, 40).translate(0, 8.5 * U, 0), [candy(), candy({ map: mint('#e8294f') }), candy()])); return g },
  clock_bob: () => drum(18, 0, 14, candy({ color: '#d98a2b' })),
  cuckoo() {
    const g = new THREE.Group(), y = '#ffc83d'
    g.add(box(0, 42, 0, 60, -36, 36, ginger()), roof(-4, 50, 46, 56, 104, icing()), box(41, 43, 14, 52, -14, 14, candy({ color: '#3a1a10' })))
    const bird = part('bird', ball(10, 34, 30, 0, candy({ color: y })), ball(7, 41, 42, 0, candy({ color: y })), mesh(new THREE.ConeGeometry(3 * U, 9 * U, 14).rotateZ(-Math.PI / 2).translate(51 * U, 41 * U, 0), candy({ color: '#ff7a1f' })))
    g.add(bird)
    return g
  },
  /** Not a stand-in: what the cuckoo's house stands on, a small cake of its own behind the big one. */
  plinth(world) {
    const g = new THREE.Group(), white = matte({ color: world.frosting, roughness: 0.5 })
    g.add(mesh(new THREE.CylinderGeometry(62 * U, 66 * U, 158 * U, 56, 1, true).translate(30 * U, -84 * U, 0), matte({ map: layered(world.cake) })), drum(62, -6, -1, white, 30))
    g.add(mesh(new THREE.TorusGeometry(62 * U, 7 * U, 12, 56).rotateX(Math.PI / 2).translate(30 * U, -7 * U, 0), white))
    for (let k = 0; k < 16; k++) { const a = (k / 16) * TAU, l = 12 + ((k * 37) % 23); g.add(mesh(new THREE.CapsuleGeometry(6.5 * U, l * U, 5, 10).translate((30 + Math.cos(a) * 63) * U, (-10 - l / 2) * U, Math.sin(a) * 63 * U), white)) }
    return g
  },
  carousel() {
    const g = new THREE.Group(), floor = part('floor')
    // A disc with a round hole, slightly domed.
    const s = new THREE.Shape(), h = new THREE.Path()
    s.absarc(0, 0, 165 * U, 0, TAU, false)
    h.absarc(112 * U, 0, 17 * U, 0, TAU, true)
    s.holes.push(h)
    for (let k = 0; k < 10; k++) {
      const a = (k / 10) * TAU, wedge = new THREE.Shape([new THREE.Vector2(0, 0), ...Array.from({ length: 13 }, (_, i) => new THREE.Vector2(Math.cos(a + (i / 12) * (TAU / 20)) * 163 * U, Math.sin(a + (i / 12) * (TAU / 20)) * 163 * U))])
      if (k) floor.add(mesh(new THREE.ShapeGeometry(wedge).rotateX(-Math.PI / 2).translate(0, 2 * U, 0), candy({ color: '#ff9dc4' })))
    }
    floor.add(mesh(new THREE.ExtrudeGeometry(s, { depth: 1.6 * U, bevelEnabled: false, curveSegments: 72 }).rotateX(-Math.PI / 2), candy({ color: '#fff6e6' })))
    for (const a of [50, 110, 180, 250, 310]) {
      const o = horse(ginger()), q = (a * Math.PI) / 180
      o.position.set(Math.cos(q) * 145 * U, 1 * U, Math.sin(q) * 145 * U)
      o.rotation.y = -q
      floor.add(o)
    }
    const cup = part('cup', mesh(new THREE.CylinderGeometry(15.4 * U, 15.4 * U, 29 * U, 40, 1, true).translate(0, -12.6 * U, 0), candy({ color: '#fff6e6', side: THREE.BackSide })), mesh(new THREE.CircleGeometry(15.4 * U, 40).rotateX(-Math.PI / 2).translate(0, -26.8 * U, 0), candy({ color: '#fff6e6' })),
      mesh(new THREE.TorusGeometry(16.2 * U, 1.3 * U, 10, 44).rotateX(Math.PI / 2).translate(0, 2 * U, 0), candy({ color: '#e8294f' })))
    cup.position.x = 112 * U
    const canopy = part('top_canopy', mesh(new THREE.ConeGeometry(100 * U, 44 * U, 20, 1, true).translate(0, 107 * U, 0), candy({ map: striped('#fff6e6', '#e8294f', [10, 1]), side: THREE.DoubleSide })), ball(8, 0, 132, 0, candy({ color: '#ffc83d' })))
    g.add(floor, cup, part('column', drum(26, 0, 90, cane(3))), canopy)
    return g
  },
  train_engine: () => truck(62, [
    mesh(new THREE.CylinderGeometry(12 * U, 12 * U, 34 * U, 28).rotateZ(Math.PI / 2).translate(12 * U, 23 * U, 0), candy({ color: '#e8294f' })),
    box(-29, -8, 12, 38, -15, 15, candy({ color: '#ffc83d' })), part('top_cab', box(-32, -5, 38, 42, -18, 18, icing())),
  ], [part('chimney', drum(4, 32, 44, cane(2), 20, 0, 6))]),
  train_car: () => truck(54, [box(-26, 26, 12, 30, -17, 17, tinted())], [[-14, -7], [0, 6], [14, -5], [-10, 9], [12, 9]].map(([x, z], n) => ball(8.5, x, 32, z, candy({ color: ['#ffc21f', '#24c26a', '#ff7ac0', '#7ad7ff', '#fff6e6'][n] })))),
  train_track() {
    const t = { w: 300, h: 170, r: 150 }, g = new THREE.Group()
    g.add(rail(t, 0, 44, 0.1, matte({ map: speckled('#7a4524', 0.12, [8, 8]) })), rail(t, 14, 3.4, 0.5, candy({ color: '#fff6e6' })), rail(t, -14, 3.4, 0.5, candy({ color: '#fff6e6' })))
    return g
  },
  station() {
    const g = new THREE.Group()
    g.add(box(-64, 64, 0, 8, -45, 45, icing()), box(-50, 40, 8, 42, -32, 24, ginger()), part('top_roof', roof(-58, 50, 42, 40, 60, candy({ color: '#e8294f' })).translateZ(-4 * U)))
    return g
  },
  curling_stone() {
    const g = new THREE.Group(), rock = candy({ map: speckled('#cfd6e6', 0.3), roughness: 0.3 })
    g.add(mesh(new THREE.LatheGeometry([[0, 0], [15, 0], [19, 3], [20, 7], [19, 11], [15, 14], [0, 14.5]].map(p => new THREE.Vector2(p[0] * U, p[1] * U)), 44), rock))
    const m = tinted()
    g.add(box(-9, 10, 17, 20, -2.6, 2.6, m), drum(3, 13, 19, m, -7), mesh(new THREE.TorusGeometry(12 * U, 1 * U, 8, 40).rotateX(Math.PI / 2).translate(0, 14 * U, 0), m))
    return g
  },
  curling_target() {
    const g = new THREE.Group()
    for (const [a, b, c] of [[66, 100, '#5cc8f2'], [32, 66, '#fff6e6'], [15.5, 32, '#ff6f8f']]) g.add(mesh(new THREE.RingGeometry(a * U, b * U, 64).rotateX(-Math.PI / 2).translate(0, 0.2 * U, 0), candy({ color: c, roughness: 0.25 })))
    return g
  },
  castle_tower() {
    const g = new THREE.Group(), wall = matte({ map: speckled('#ff9dc4', 0.08, [3, 3]), roughness: 0.6 })
    g.add(drum(40, 0, 92, wall))
    for (let k = 0; k < 10; k++) { const a = (k / 10) * TAU; g.add(ball(7.5, Math.cos(a) * 35, 95, Math.sin(a) * 35, icing())) }
    g.add(part('top_cone', mesh(new THREE.ConeGeometry(43 * U, 74 * U, 40).translate(0, 137 * U, 0), tinted({ roughness: 0.4 })), ball(6, 0, 176, 0, candy({ color: '#fff6e6' }))))
    return g
  },
  castle_gate() {
    const g = new THREE.Group(), pink = matte({ map: speckled('#ff9dc4', 0.08), roughness: 0.6 })
    for (const z of [-56, 56]) g.add(drum(7, 0, 44, cane(3), 0, z))
    g.add(part('top_arch', box(-13, 13, 46, 72, -66, 66, pink), ...[-54, -27, 0, 27, 54].map(z => box(-13, 13, 72, 82, z - 8, z + 8, icing()))))
    return g
  },
  drawbridge() {
    const g = new THREE.Group()
    for (let k = 0; k < 6; k++) g.add(box(-94 + k * 15.7, -94 + k * 15.7 + 14.4, -5, 1, -38, 38, matte({ map: speckled(k % 2 ? '#e0a35c' : '#d2914b', 0.12) })))
    for (const z of [-34, 34]) g.add(box(-94, 0, -7, -5, z - 3, z + 3, candy({ color: '#5a2c17' })))
    return g
  },
  cannon() {
    const g = new THREE.Group(), choc = candy({ color: '#4a2110', side: THREE.DoubleSide })
    const tube = mesh(new THREE.LatheGeometry([[0, -16], [16, -12], [20, 0], [18, 24], [16, 58], [20, 60], [20, 68], [14, 68], [14, 20]].map(p => new THREE.Vector2(p[0] * U, p[1] * U)), 36).rotateZ(-Math.PI / 2), choc)
    const barrel = part('barrel', tube)
    barrel.rotation.z = 40 * Math.PI / 180
    barrel.position.set(16 * U, 22 * U, 0)
    g.add(barrel, mesh(new THREE.TorusGeometry(22 * U, 4 * U, 12, 40).rotateX(Math.PI / 2).translate(0, 3 * U, 0), matte({ map: speckled('#d29a55', 0.16) })))
    const face = candy({ map: mint('#e8294f') })
    for (const z of [-24, 24]) g.add(mesh(new THREE.CylinderGeometry(17 * U, 17 * U, 7 * U, 32).rotateX(Math.PI / 2).translate(26 * U, 17 * U, z * U), [cane(1), face, face]))
    return g
  },
  fondue_fountain() {
    const flow = () => candy({ name: 'drink_fall', color: '#5a2c17' }), wafer = matte({ map: speckled('#eab26d', 0.12) })
    const spun = (points, m) => mesh(new THREE.LatheGeometry(points.map(p => new THREE.Vector2(p[0] * U, p[1] * U)), 48), m)
    // A sheet of chocolate that arches out of the middle and comes down at r.
    const bell = (r, low, high) => spun([[r, low], [r * 0.97, low + (high - low) * 0.45], [r * 0.82, low + (high - low) * 0.78], [r * 0.5, high - 1], [0, high]], flow())
    return new THREE.Group().add(
      spun([[27, 0], [30, 3], [30, 20], [28.5, 22], [26, 20], [25, 14], [0, 14]], wafer), spun([[25.5, 17], [0, 17]], flow()), drum(4, 14, 32, cane(1)),
      part('top_fountain', bell(21, 30, 62), drum(4, 58, 72, cane(1)), bell(12, 64, 88), ball(6, 0, 89, 0, candy({ color: '#e8294f' }))))
  },
  choco_fall() {
    const g = new THREE.Group(), m = candy({ name: 'drink_fall', color: '#5a2c17', side: THREE.DoubleSide })
    for (const [a, b] of [[24, 56], [304, 324]]) {
      // The angles run clockwise on the drawing, from +x towards +z.
      const n = 28, pos = [], ix = []
      for (let i = 0; i <= n; i++) {
        const q = ((a + ((b - a) * i) / n) * Math.PI) / 180
        for (const [r, h] of [[151, 28.6], [153, 50], [157, 55], [171, 55], [176, 50], [177, 26], [178, 0.6]]) pos.push(Math.cos(q) * r * U, h * U, Math.sin(q) * r * U)
        if (i < n) for (let k = 0; k < 6; k++) { const p = i * 7 + k; ix.push(p, p + 7, p + 1, p + 1, p + 7, p + 8) }
      }
      const s = new THREE.BufferGeometry()
      s.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
      s.setIndex(ix)
      s.computeVertexNormals()
      g.add(mesh(s, m))
    }
    return g
  },
  gumball: () => ball(100, 0, 74, 0, tinted()),
  gumball_machine() {
    const g = new THREE.Group(), red = candy({ color: '#e3163f' })
    g.add(drum(80, 0, 90, red, 0, 0, 62), drum(70, 90, 104, candy({ color: '#fff6e6' })), ball(92, 0, 186, 0, candy({ color: '#ffd9ea', roughness: 0.1 })), drum(60, 266, 288, red, 0, 0, 40))
    return g
  },
  candy_bow() {
    const g = new THREE.Group(), pink = candy({ color: '#ff5c86', roughness: 0.4 })
    for (const s of [-1, 1]) g.add(ball(34, s * 36, 90, 86, pink, 0.7))
    g.add(ball(17, 0, 90, 90, pink))
    return g
  },
  chocolate_lid() {
    const g = new THREE.Group(), o = box(-6, 6, 0, 200, -110, 110, candy({ color: '#a24dff', roughness: 0.4 }))
    o.rotation.z = 0.3
    g.add(o)
    return g
  },
  unknown: () => drum(20, 0, 40, tinted()),
}
