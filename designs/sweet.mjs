// Drafts for the new Sweet 18: nothing in here is part of the game yet. Same units and lists as src/game/holes.js.
import '../src/game/physics.js'
const { rect, circle, blob, bar, arc, strip } = globalThis.GolfPhysics

// ── Outlines from simple shapes ───────────────────────────────────────────
// A shape tells how far a spot is outside it (negative inside). Joined shapes melt together over `k`.

const seg = (x, y, [ax, ay], [bx, by]) => {
  const dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)))
  return Math.hypot(x - ax - dx * t, y - ay - dy * t)
}
/** A winding way of width w along points; every inner point is rounded with radius `r`. */
const way = (p, w, r = 110) => { const c = bend(p, r); return (x, y) => { let d = 1e9; for (let i = 1; i < c.length; i++) d = Math.min(d, seg(x, y, c[i - 1], c[i])); return d - w / 2 } }
const disc = (cx, cy, r) => (x, y) => Math.hypot(x - cx, y - cy) - r
const box = (x0, y0, w, h, r = 40) => (x, y) => { const qx = Math.abs(x - x0 - w / 2) - w / 2 + r, qy = Math.abs(y - y0 - h / 2) - h / 2 + r; return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r }
const join = (k, ...f) => (x, y) => f.map(g => g(x, y)).reduce((a, b) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - (h * h * k) / 4 })
const cut = (f, ...g) => (x, y) => Math.max(f(x, y), ...g.map(q => -q(x, y)))

/** A line through points with its corners rounded. */
export function bend(p, r) {
  const out = [p[0]]
  for (let i = 1; i < p.length - 1; i++) {
    const [a, b, c] = [p[i - 1], p[i], p[i + 1]], la = Math.hypot(a[0] - b[0], a[1] - b[1]), lc = Math.hypot(c[0] - b[0], c[1] - b[1])
    const ua = [(a[0] - b[0]) / la, (a[1] - b[1]) / la], uc = [(c[0] - b[0]) / lc, (c[1] - b[1]) / lc]
    const half = Math.acos(Math.max(-1, Math.min(1, ua[0] * uc[0] + ua[1] * uc[1]))) / 2, cut = Math.min((b[2] ?? r) / Math.tan(half), la * 0.499, lc * 0.499), R = cut * Math.tan(half)
    const m = [ua[0] + uc[0], ua[1] + uc[1]], ml = Math.hypot(...m) || 1, o = [b[0] + (m[0] / ml) * (R / Math.sin(half)), b[1] + (m[1] / ml) * (R / Math.sin(half))]
    let a0 = Math.atan2(b[1] + ua[1] * cut - o[1], b[0] + ua[0] * cut - o[0]), a1 = Math.atan2(b[1] + uc[1] * cut - o[1], b[0] + uc[0] * cut - o[0])
    while (a1 - a0 > Math.PI) a1 -= 2 * Math.PI
    while (a1 - a0 < -Math.PI) a1 += 2 * Math.PI
    const n = Math.max(2, Math.ceil(Math.abs(a1 - a0) / 0.16))
    for (let k = 0; k <= n; k++) { const t = a0 + ((a1 - a0) * k) / n; out.push([o[0] + Math.cos(t) * R, o[1] + Math.sin(t) * R]) }
  }
  out.push(p.at(-1).slice(0, 2))
  return out
}

/** The edge of a shape as polygons: marching squares, then only as many points as it needs. */
function outline(f, x0 = -200, y0 = -100, x1 = 1900, y1 = 1100, s = 10) {
  const W = Math.round((x1 - x0) / s), H = Math.round((y1 - y0) / s), v = Array.from({ length: H + 1 }, (_, j) => Array.from({ length: W + 1 }, (_, i) => f(x0 + i * s, y0 + j * s) || 1e-9)), next = new Map(), spot = new Map()
  const on = (i, j, hor) => { // where the edge crosses this side of a cell
    const key = `${i},${j},${hor}`
    if (!spot.has(key)) { const a = v[j][i], b = hor ? v[j][i + 1] : v[j + 1][i], t = a / (a - b); spot.set(key, [x0 + (i + (hor ? t : 0)) * s, y0 + (j + (hor ? 0 : t)) * s]) }
    return key
  }
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const c = [v[j][i], v[j][i + 1], v[j + 1][i + 1], v[j + 1][i]].map(q => q < 0), side = [[i, j, 1], [i + 1, j, 0], [i, j + 1, 1], [i, j, 0]]
    const ins = [], outs = []
    for (let k = 0; k < 4; k++) { const a = c[k], b = c[(k + 1) % 4]; if (a && !b) outs.push(on(...side[k])); if (!a && b) ins.push(on(...side[k])) }
    outs.forEach((o, k) => next.set(o, ins[k]))
  }
  const loops = []
  while (next.size) {
    const start = next.keys().next().value, loop = []
    for (let k = start; next.has(k);) { loop.push(spot.get(k)); const n = next.get(k); next.delete(k); k = n }
    loops.push(loop)
  }
  const area = p => p.reduce((a, q, i) => { const n = p[(i + 1) % p.length]; return a + q[0] * n[1] - n[0] * q[1] }, 0) / 2
  const thin = p => { // Douglas and Peucker
    if (p.length < 3) return p
    let best = 0, at = 0
    for (let i = 1; i < p.length - 1; i++) { const d = seg(...p[i], p[0], p.at(-1)); if (d > best) { best = d; at = i } }
    return best < 0.45 ? [p[0], p.at(-1)] : [...thin(p.slice(0, at + 1)).slice(0, -1), ...thin(p.slice(at))]
  }
  const big = Math.max(...loops.map(l => Math.abs(area(l)))), sign = Math.sign(area(loops.find(l => Math.abs(area(l)) === big)))
  // A gap inside is filled: only the outer edges count.
  return loops.filter(l => Math.sign(area(l)) === sign && Math.abs(area(l)) > 300).map(l => { const m = l.length >> 1; return [...thin(l.slice(0, m + 1)).slice(0, -1), ...thin([...l.slice(m), l[0]]).slice(0, -1)].map(([x, y]) => [+x.toFixed(1), +y.toFixed(1)]) })
}

const HUGE = rect(-900, -900, 3600, 3000)
const from = x => rect(x, -900, 3000, 3000), upTo = x => rect(-900, -900, x + 900, 3000)
const ring = (x, y, r0, r1) => [...arc(x, y, r1, 0, 360, 72), ...arc(x, y, r0, 360, 0, 72)]
const polar = (x, y, r, a) => [+(x + r * Math.cos((a * Math.PI) / 180)).toFixed(1), +(y + r * Math.sin((a * Math.PI) / 180)).toFixed(1)]
/** Points turned round a spot, in degrees. */
const round = (x, y, a) => p => { const [c, d] = [Math.cos((a * Math.PI) / 180), Math.sin((a * Math.PI) / 180)]; return [+(x + (p[0] - x) * c - (p[1] - y) * d).toFixed(1), +(y + (p[0] - x) * d + (p[1] - y) * c).toFixed(1), ...p.slice(2)] }
const wavy = (p, w, k = 9) => strip(p.map(([x, y], i) => [x + Math.sin(i * 1.7) * k, y]), w)
const line = (x0, y0, x1, y1, n = 10) => Array.from({ length: n + 1 }, (_, i) => [x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n])
/** Four blades and two walls over a passage; dir 0 or 180 is the way through. */
const mill = (x, y, dir, { deep, half, wide, h, sail, hub, len, w, speed, phase = 0 }) => {
  const s = dir ? -1 : 1, at = (a, b, d, e) => rect(Math.min(x + s * a, x + s * (a + d)), b, d, e)
  return { solids: [{ poly: at(0, y - wide, deep, wide - half), h }, { poly: at(0, y + half, deep, wide - half), h }], sails: [{ x: x - s * sail, y, dir, hub, len, w, speed, phase }], boosts: [{ area: at(0, y - half, deep, half * 2), dir, a: 220, hidden: true }] }
}

// ── The holes ─────────────────────────────────────────────────────────────

const RIVER = [[110, 560], [740, 560], [740, 335], [250, 335], [250, 110], [850, 110]]
const RUN = [[110, 150], [300, 150], [510, 340], [700, 440], [870, 390], [1040, 210], [1190, 170], [1340, 260], [1520, 430]]
const ZIG = [[130, 610], [380, 110], [630, 610], [880, 110], [1130, 610]]
const SNAKE = [[130, 150], [1330, 150], [1330, 465], [190, 465], [190, 800], [1010, 800]]

const sundaeMill = mill(1010, 465, 180, { deep: 130, half: 32, wide: 74, h: 70, sail: 10, hub: 76, len: 72, w: 20, speed: 1.2 })

const BEAR = -40, turned = round(560, 300, BEAR)

export const SWEET = {
  4: {
    name: 'Blue Razz River', par: 3, hint: 'The river comes by three times. Its bridges get narrower.',
    tee: [130, 560], cup: [830, 110],
    fairway: outline(way(RIVER, 128, 118)),
    water: [wavy(line(470, 460, 450, 660), 62), wavy(line(515, 240, 495, 430), 70), wavy(line(570, 20, 540, 200), 78)],
    bridges: [rect(410, 512, 100, 96), rect(454, 298, 104, 74), rect(500, 80, 112, 54)],
    levels: [{ area: HUGE, z: 0 }, { area: rect(-900, 178, 3000, 82), z: 30, to: 0, dir: 270 }, { area: rect(-900, 260, 3000, 2000), z: 30 }, { area: rect(-900, 406, 3000, 80), z: 60, to: 30, dir: 270 }, { area: rect(-900, 486, 3000, 2000), z: 60 }],
    tubes: [{ in: [655, 594], out: [668, 92], dir: 0, depth: 34 }],
    bumpers: [[735, 150, 14]], posts: [[330, 290, 14], [600, 575, 13]],
  },
  5: {
    name: 'Brown Sugar Beach', par: 3, hint: 'Follow the grass through the sugar, or be brave and cut across.',
    tee: [150, 180], cup: [1010, 190],
    // A cookie shaped bay. The grass winds through it, sugar lies on both sides.
    fairway: outline(join(90, disc(210, 230, 170), disc(480, 400, 210), disc(790, 360, 215), disc(980, 220, 155))),
    path: bend([[150, 180], [330, 180], [330, 470], [590, 500], [590, 230], [850, 230], [860, 450], [1030, 420], [1010, 190]], 80),
    mounds: [{ x: 458, y: 330, r0: 14, r1: 74, a: 130 }, { x: 726, y: 400, r0: 14, r1: 84, a: 130 }],
  },
  7: {
    name: 'Fondue Fountain', par: 3, hint: 'Down three steps to the front. Every step opens on the other side.',
    tee: [500, 190], cup: [845, 235],
    // Half a cake: the fountain stands at the back, so no ball can hide behind it.
    fairway: outline(cut(disc(500, 90, 440), box(-100, -500, 1200, 590, 0))),
    levels: [{ area: [...arc(500, 60, 300, 0, 180, 60)], z: 30, ledge: true }, { area: [...arc(500, 60, 160, 0, 180, 40)], z: 60, ledge: true }],
    blocks: [strip(arc(500, 60, 160, 11, 20, 8), 18), strip(arc(500, 60, 160, 66, 169, 30), 18), strip(arc(500, 60, 300, 6, 22, 10), 18), strip(arc(500, 60, 300, 34, 100, 24), 18), strip(arc(500, 60, 300, 142, 174, 16), 18)],
    water: [strip(arc(500, 60, 330, 37, 66, 16), 44)],
    solids: [{ poly: circle(500, 128, 30), h: 95 }], bumpers: [[330, 420, 20], [610, 465, 18]],
    places: [{ name: 'fondue_fountain', x: 500, y: 128, as: 'fall' }],
  },
  8: {
    name: 'Licorice Pipes', par: 3, hint: 'One pipe feeds the big swirl. The swirl feeds the cup.',
    tee: [150, 300], cup: [1050, 225],
    fairway: [...outline(box(60, 90, 300, 430, 44)), ...outline(disc(600, 250, 168)), ...outline(join(40, box(430, 500, 690, 140, 44), box(860, 70, 260, 570, 44)))],
    levels: [{ area: HUGE, z: 0 }, { area: upTo(400), z: 100 }, { area: rect(400, 50, 390, 400), z: 50 }],
    mounds: [{ x: 600, y: 250, r0: 18, r1: 160, a: -150 }],
    tubes: [
      { in: [310, 150], out: [500, 165], dir: 345, depth: 34 },
      { in: [310, 305], out: [905, 430], dir: 90, depth: 60 },
      { in: [310, 460], out: [480, 570], dir: 0, depth: 88 },
      { in: [600, 250], out: [905, 150], dir: 0, depth: 60 },
    ],
    blocks: [bar(860, 290, 1010, 290, 22)],
    posts: [[215, 215, 16], [215, 400, 16], [240, 305, 12], [660, 545, 14], [760, 595, 14], [1030, 430, 18], [990, 150, 13]],
  },
  9: {
    name: 'Cocoa Canyon', par: 5, hint: 'Wind along the edge, or let the jelly throw you over.',
    tee: [130, 330], cup: [1290, 330],
    fairway: outline(join(70, box(60, 120, 330, 470, 130), box(330, 60, 390, 560, 130), box(690, 90, 390, 560, 130), box(1030, 70, 350, 520, 140))),
    // Four mesas, each lower than the one before, with chocolate in the cracks between them.
    levels: [{ area: HUGE, z: 0 }, { area: upTo(1060), z: 24 }, { area: upTo(735), z: 48 }, { area: upTo(410), z: 72 },
      { area: rect(350, 435, 120, 300), z: 72, to: 48, dir: 0 }, { area: rect(675, -100, 120, 352), z: 48, to: 24, dir: 0 }, { area: rect(1000, 435, 120, 300), z: 24, to: 0, dir: 0 }],
    water: [wavy(line(410, 40, 410, 425), 84, 8), wavy(line(735, 262, 735, 680), 84, 8), wavy(line(1060, 40, 1060, 425), 84, 8)],
    springs: [{ x: 318, y: 330, r: 36, keep: true }, { x: 645, y: 330, r: 34, keep: true }, { x: 970, y: 330, r: 32, keep: true }],
    posts: [[235, 500, 16], [575, 170, 16], [890, 480, 16], [1190, 230, 16], [1190, 430, 16]], sand: [blob(560, 545, 60, 30, 2), blob(870, 160, 60, 32, 4)],
  },
  10: {
    name: 'Bonbon Bowls', par: 3, hint: 'Bowl to bowl to bowl. The last one has a whisk in it.',
    tee: [130, 560], cup: [1150, 500],
    fairway: outline(join(46, way([[120, 560], [400, 500]], 116), disc(410, 480, 140), way([[410, 480], [560, 200], [730, 230]], 112, 80), disc(740, 240, 172), way([[740, 240], [1080, 430]], 116), disc(1090, 440, 212), box(470, 380, 440, 170, 60))),
    water: [outline(cut(box(480, 330, 420, 204, 20), disc(410, 480, 150), disc(740, 240, 184), disc(1090, 440, 224)))[0]],
    blocks: [strip(arc(410, 480, 146, -34, -15, 8), 16), strip(arc(410, 480, 146, 9, 26, 8), 16), strip(arc(740, 240, 180, 38, 134, 26), 16), strip(arc(1090, 440, 220, 152, 172, 8), 16), strip(arc(1090, 440, 220, 193, 214, 8), 16)],
    bridges: [bar(530, 473, 896, 451, 58)],
    mounds: [{ x: 410, y: 480, r0: 14, r1: 132, a: -110 }, { x: 740, y: 240, r0: 16, r1: 164, a: -125 }, { x: 1090, y: 440, r0: 18, r1: 204, a: -125 }],
    posts: [[740, 262, 22], [1200, 400, 14], [1010, 540, 14]],
    rotors: [{ x: 1062, y: 335, arms: 3, len: 58, w: 12, hub: 16, speed: 1.3 }],
  },
}
Object.assign(SWEET, {
  11: {
    name: 'The Cocoa Water Mill', par: 4, hint: 'Ride the wheel and the flume floats you home. Or walk the garden.',
    tee: [150, 620], cup: [1330, 160],
    fairway: outline(join(30, box(70, 80, 1360, 450, 90), box(70, 80, 260, 620, 80))),
    water: [rect(400, 60, 185, 365), wavy(line(1050, 60, 1050, 560), 92, 8)],
    bridges: [rect(992, 408, 118, 56), rect(992, 165, 118, 70)], belts: [{ area: rect(610, 165, 382, 70), dir: 0, v: 170 }, { area: rect(1110, 165, 50, 70), dir: 0, v: 170 }],
    blocks: [bar(400, 60, 400, 165, 24), bar(400, 235, 400, 437, 24), bar(585, 60, 585, 165, 24), bar(585, 235, 585, 437, 24), bar(388, 425, 597, 425, 24), bar(597, 247, 1000, 247, 22), bar(200, 400, 388, 400, 22)],
    levels: [{ area: rect(400, 425, 185, 400), z: 0, to: 60, dir: 0 }, { area: from(1170), z: 26 }, { area: rect(585, -900, 585, 3000), z: 60, ledge: true }],
    wheels: [{ x: 492.5, y: 200, r: 96, axle: 29, buckets: 6, speed: 1.1, dock: 70, from: [400, 200], to: [600, 200], out: 150 }],
    solids: [{ poly: rect(610, 92, 120, 62), h: 80 }], places: [{ name: 'wheel_house', x: 670, y: 123 }],
    bumpers: [[720, 330, 20], [900, 330, 20], [1290, 330, 20]], posts: [[250, 300, 16], [760, 460, 16], [1240, 220, 14]],
  },
  12: {
    name: 'Hungry Gummy Bear', par: 4, hint: 'Get swallowed and he spits you home. Or tiptoe past the cubs.',
    tee: [150, 650], cup: [1180, 640],
    fairway: outline(join(60, way([[140, 660], [400, 440]], 130), box(240, 80, 640, 440, 200), way([[860, 300], [1120, 300], [1140, 560]], 130, 120), disc(1150, 590, 165))),
    // He looks straight at the tee.
    solids: [
      { poly: arc(560, 300, 112, 193.42 + BEAR, 346.58 + BEAR, 40), h: 100 }, { poly: arc(560, 300, 112, 13.42 + BEAR, 166.58 + BEAR, 40), h: 100 },
      ...[[505, 205, 26], [505, 395, 26], [600, 205, 34], [600, 395, 34]].map(turned).map(p => ({ poly: circle(...p), h: 40 })),
    ],
    gates: [{ a: turned([462, 274]), b: turned([462, 326]), period: 2.2, open: 0.45, look: 'mouth' }],
    boosts: [{ area: rect(472, 274, 160, 52).map(turned), dir: BEAR, a: 160, hidden: true, gulp: true }], cannons: [{ x: turned([640, 300])[0], y: turned([640, 300])[1], r: 26, to: [1090, 640], hang: 2, hidden: true }],
    bumpers: [[400, 180, 22], [760, 150, 20], [720, 440, 20]], posts: [[330, 330, 14]],
    // Three cubs rock from side to side in front of the den.
    sliders: [{ from: [1075, 455], to: [1130, 455], half: [0, 0], r: 24, period: 2.6 }, { from: [1235, 520], to: [1180, 520], half: [0, 0], r: 24, period: 2.6 }, { from: [1060, 570], to: [1115, 570], half: [0, 0], r: 24, period: 2.6, phase: 2 }],
    places: [{ name: 'gummy_bear', x: 560, y: 300, dir: BEAR, as: 'bear', glow: 0.8, only: /gummy/i, cover: [-112, -30, 112, 30] }],
  },
  13: {
    name: 'Sherbet Slide', par: 3, hint: 'One push and hold on. The low line hides a pipe.',
    tee: [130, 150], cup: [1645, 385],
    fairway: outline(join(40, way(RUN, 118, 130), disc(700, 446, 76), disc(1560, 460, 150))),
    levels: [{ area: HUGE, z: 0 }, { area: upTo(230), z: 215 }, { area: rect(230, -900, 1150, 3000), z: 215, to: 0, dir: 0 }],
    ice: [rect(230, -50, 1150, 1100)], sliders: [{ from: [617, 345], to: [583, 405], half: [0, 0], r: 14, period: 2.4 }, { from: [918, 277], to: [972, 323], half: [0, 0], r: 14, period: 2 }],
    mounds: [{ x: 1545, y: 452, r0: 14, r1: 84, a: 150 }], posts: [[1590, 372, 13], [1655, 445, 13]],
    tubes: [{ in: [700, 474], out: [1475, 535], dir: 10, depth: 34 }],
  },
  14: {
    name: 'Zig Zag Zing', par: 5, hint: 'Bank it off the flat ends. Every leg has a new trick.',
    tee: [146, 560], cup: [1118, 570],
    // A lightning bolt. Its corners are cut flat, so a ball that runs down the middle of a leg bounces into the next.
    fairway: outline(cut(way(ZIG, 158, 1), box(-300, -400, 2300, 460, 0), box(-300, 660, 2300, 500, 0))),
    sliders: [{ from: [215, 345], to: [300, 375], half: [13, 13], r: 0, period: 2.8 }],
    gates: [{ a: [430, 391], b: [580, 329], period: 2.8, open: 0.6 }],
    rotors: [{ x: 755, y: 360, arms: 2, len: 50, w: 12, hub: 14, speed: 1.2 }],
    tubes: [{ in: [630, 625], out: [905, 175], dir: 60, depth: 34 }],
    bumpers: [[975, 310, 15], [1050, 400, 15]], water: [blob(392, 150, 24, 28, 3), blob(1005, 480, 20, 34, 2)],
  },
  16: {
    name: 'Ski Jump', par: 4, hint: 'Down the slalom, onto the big jelly, over the gorge.',
    tee: [130, 190], cup: [655, 590],
    fairway: outline(join(40, box(60, 90, 1280, 220, 80), box(1010, 90, 330, 330, 80), way([[1240, 300], [1240, 620], [690, 640]], 150, 130), disc(690, 640, 120))),
    levels: [{ area: HUGE, z: 0 }, { area: rect(-900, -900, 1130, 1350), z: 130 }, { area: rect(230, -900, 420, 1350), z: 130, to: 40, dir: 0 }, { area: rect(650, -900, 290, 1350), z: 40 }, { area: rect(940, -900, 560, 1350), z: 40 }, { area: rect(1100, 440, 400, 130), z: 40, to: 0, dir: 90 }],
    posts: [[300, 150, 11], [300, 215, 11], [420, 190, 11], [420, 255, 11], [540, 145, 11], [540, 210, 11], [1160, 130, 12], [820, 590, 14], [820, 690, 14]],
    springs: [{ x: 775, y: 190, r: 50, keep: true }], tubes: [{ in: [690, 275], out: [1060, 380], dir: 0, depth: 34 }, { in: [1255, 190], out: [900, 640], dir: 180, depth: 60 }],
    ice: [rect(1000, 540, 300, 200)], sand: [blob(985, 600, 34, 36, 3)],
    water: [wavy(line(925, 60, 925, 340), 130, 8)],
  },
  17: {
    name: 'Swirly Maze', par: 4, hint: 'Three rings, three ways in: the door, the ice or the long way round.',
    tee: [120, 380], cup: [660, 380],
    fairway: outline(join(20, disc(660, 380, 330), box(60, 320, 320, 120, 40))),
    // Each ring lies a step lower. Straight on: a door that opens and shuts. Down: a wide gap. Up: over the ice, past a pipe to the middle.
    levels: [{ area: HUGE, z: 0 }, { area: ring(660, 380, 126, 228), z: 28, ledge: true, round: [660, 380, 126, 228] }, { area: ring(660, 380, 228, 900), z: 56, ledge: true, round: [660, 380, 228, 900] }],
    blocks: [strip(arc(660, 380, 228, 133, 170, 14), 20), strip(arc(660, 380, 228, 190, 316, 40), 20), strip(arc(660, 380, 228, 346, 462, 36), 20),
      strip(arc(660, 380, 126, 46, 192, 34), 18), strip(arc(660, 380, 126, 224, 372, 34), 18), bar(...polar(660, 380, 138, 64), ...polar(660, 380, 217, 64), 18)],
    gates: [{ a: polar(660, 380, 228, 190), b: polar(660, 380, 228, 170), period: 2.6, open: 0.45 }, { a: polar(660, 380, 136, 0), b: polar(660, 380, 218, 0), period: 2.4, open: 0.5, phase: 0.4 }],
    tubes: [{ in: polar(660, 380, 282, 256), out: [660, 300], dir: 180, depth: 34 }], ice: [strip(arc(660, 380, 279, 208, 290, 26), 98)],
    discs: [{ x: 800, y: 622, r: 44, speed: 1.6 }], bumpers: [[912, 500, 18]], posts: [[610, 430, 11], [715, 340, 11]],
  },
  18: {
    name: 'Grand Slam Sundae', par: 6, hint: 'Everything you have learned. Then the funnel.',
    tee: [130, 150], cup: [1230, 825],
    fairway: outline(join(50, way(SNAKE, 150, 140), disc(1330, 160, 120), disc(150, 150, 100), disc(1230, 825, 200))),
    // Down from the top scoop, along the middle, and down once more.
    levels: [{ area: HUGE, z: 0 }, { area: rect(-900, -900, 1100, 1200), z: 120 }, { area: rect(200, -900, 220, 1200), z: 120, to: 50, dir: 0 }, { area: rect(420, -900, 1500, 1520), z: 50 }, { area: rect(-900, 300, 1320, 320), z: 50 }, { area: rect(60, 560, 260, 130), z: 50, to: 0, dir: 90 }],
    loops: [{ x: 560, y: 150, dir: 0, r: 56, w: 64 }], blocks: [rect(500, 60, 120, 56), rect(500, 184, 120, 56)],
    discs: [{ x: 830, y: 150, r: 62, speed: 1.8 }],
    ...sundaeMill, places: [{ name: 'mill_house_2', x: 1010, y: 465, dir: 180, cover: [0, -38, 130, 38] }],
    water: [rect(500, 380, 170, 170)], drawbridges: [{ area: rect(500, 427, 170, 76), dir: 180, period: 5, open: 0.55, phase: 0 }],
    cannons: [{ x: 1350, y: 130, r: 24, to: [360, 465], hang: 2 }],
    springs: [{ x: 420, y: 800, r: 28, keep: true }], sand: [rect(505, 700, 90, 200)], bumpers: [[720, 755, 18], [780, 835, 18], [850, 770, 18]],
    mounds: [{ x: 1230, y: 825, r0: 16, r1: 195, a: -190 }],
    rotors: [{ x: 1170, y: 465, arms: 2, len: 56, w: 12, hub: 15, speed: 1.2 }],
  },
})

// The sugar of the beach: everything but the grass. A band on either side of the path, wide enough to reach the rail.
{
  const h = SWEET[5], p = h.path, w = 88
  const off = s => strip(p, 1) && p.map((q, i) => { const a = p[Math.max(0, i - 1)], b = p[Math.min(p.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [q[0] - ((b[1] - a[1]) / l) * s, q[1] + ((b[0] - a[0]) / l) * s] })
  h.grass = strip(p, w); h.off = off; delete h.off
  h.sand = outline((x, y) => { let inside = -1e9; for (const f of h.fairway) inside = Math.max(inside, globalThis.GolfPhysics.inPoly(f, x, y) ? 1 : -1); let d = 1e9; for (let i = 1; i < p.length; i++) d = Math.min(d, seg(x, y, p[i - 1], p[i])); d -= w / 2; d = Math.min(d, Math.hypot(x - p[0][0], y - p[0][1]) - 70, Math.hypot(x - h.cup[0], y - h.cup[1]) - 74); return Math.max(-d, inside > 0 ? -20 : 8) })
  delete h.path; delete h.grass
}

// Ice and rivers end where the cake does.
const depth = polys => (x, y) => { let d = 1e9, inside = false; for (const p of polys) { if (globalThis.GolfPhysics.inPoly(p, x, y)) inside = true; p.forEach((q, i) => { d = Math.min(d, seg(x, y, q, p[(i + 1) % p.length])) }) } return inside ? -d : d }
for (const h of Object.values(SWEET)) for (const k of ['ice', 'water']) if (h[k]) h[k] = h[k].flatMap(a => { const f = depth(h.fairway), g = depth([a]); return outline((x, y) => Math.max(f(x, y) - 6, g(x, y))) })

/** The Sweet 18 as it would be: [number, hole]. World by position. */
export const withDrafts = HOLES => HOLES.slice(0, 18).map((h, i) => (SWEET[i + 1] ? { world: Math.floor(i / 6), draft: true, ...SWEET[i + 1] } : h))

export { way, disc, box, join, cut, outline, depth, HUGE, from, upTo, ring, polar, round, wavy, line, mill }
