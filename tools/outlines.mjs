/*
 * The winding fairways of both courses, worked out from simple shapes, and the rivers and ice that end at their rails.
 * Writes src/game/outlines.js:  node tools/outlines.mjs
 */
import { writeFileSync } from 'node:fs'
import '../src/game/physics.js'
const { rect, circle, blob, arc, strip, inPoly } = globalThis.GolfPhysics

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
function bend(p, r) {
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

const wavy = (p, w, k = 9) => strip(p.map(([x, y], i) => [x + Math.sin(i * 1.7) * k, y]), w)
/** A river at the foot of a cliff: a straight bank under it, a wavy one on the other side. */
const foot = (x, w, y0, y1) => [[x, y0], ...Array.from({ length: 15 }, (_, i) => [x + w + Math.sin(i * 1.3) * 7, y0 + ((y1 - y0) * i) / 14]), [x, y1]]
const line = (x0, y0, x1, y1, n = 10) => Array.from({ length: n + 1 }, (_, i) => [x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n])

const depth = polys => (x, y) => { let d = 1e9, inside = false; for (const p of polys) { if (inPoly(p, x, y)) inside = true; p.forEach((q, i) => { d = Math.min(d, seg(x, y, q, p[(i + 1) % p.length])) }) } return inside ? -d : d }
const poly = p => depth([p])
/** A river at the foot of a cliff that runs left to right: a straight bank under it, a wavy one on the other side. */
const footY = (y, h, x0, x1) => [[x0, y], ...Array.from({ length: 15 }, (_, i) => [x0 + ((x1 - x0) * i) / 14, y + h + Math.sin(i * 1.3) * 6]), [x1, y]]
/** The twisted end of a wrapper: narrow at the neck, wide and scalloped outside. s: 1 opens to the right, -1 to the left. */
const fan = (x, y, s, long, neck, wide) => [[x, y - neck], ...Array.from({ length: 41 }, (_, i) => { const t = i / 40, a = (t * 2 - 1) * wide; return [x + s * (long - 34 * (a / wide) ** 2 + 16 * Math.abs(Math.sin(t * Math.PI * 5))), y + a] }), [x, y + neck]]

/** Part of a ring, from angle a to b. */
const crescent = (x, y, r0, r1, a, b, n = 40) => [...arc(x, y, r1, a, b, n), ...arc(x, y, r0, b, a, n)]
/** A cloud: puffs round a middle. */
const cloud = (x, y, k) => join(16, box(x - 140, y - 160, 280, 320, 80), ...Array.from({ length: 7 }, (_, i) => { const a = (i / 7) * Math.PI * 2 + k; return disc(x + Math.cos(a) * 112, y + Math.sin(a) * 138, 78 + ((i * k) % 3) * 9) }))
/** A box with a scalloped edge, like the paper under chocolates. */
const lace = (x, y, w, h, nx, ny) => join(1, box(x - w / 2 + 14, y - h / 2 + 14, w - 28, h - 28, 20),
  ...Array.from({ length: nx }, (_, i) => x - w / 2 + (w * (i + 0.5)) / nx).flatMap(a => [disc(a, y - h / 2 + 52, 76), disc(a, y + h / 2 - 52, 76)]),
  ...Array.from({ length: ny }, (_, i) => y - h / 2 + (h * (i + 0.5)) / ny).flatMap(b => [disc(x - w / 2 + 52, b, 76), disc(x + w / 2 - 52, b, 76)]))

// ── The holes ─────────────────────────────────────────────────────────────

const LAGOON = join(60, box(330, 262, 530, 600, 130), disc(470, 420, 160), disc(730, 400, 160))
const RIVER = [[110, 560], [740, 560], [740, 335], [250, 335], [250, 110], [850, 110]]
const RUN = [[110, 150], [300, 150], [510, 340], [700, 440], [870, 390], [1040, 210], [1190, 170], [1340, 260], [1520, 430]]
const ZIG = [[130, 610], [380, 110], [630, 610], [880, 110], [1130, 610]]
const SNAKE = [[130, 150], [1330, 150], [1330, 465], [190, 465], [190, 800], [1010, 800]]

const SHAPES = {
  4: {
    fairway: outline(way(RIVER, 128, 118)),
    water: [wavy(line(470, 460, 450, 660), 62), wavy(line(570, 20, 540, 200), 78)],
  },
  5: {
    // Two lagoons with a causeway between them. The grass goes round outside the beach; gaps in the sugar lead to the jellies.
    fairway: outline(box(40, 50, 1110, 600, 240)),
    sand: outline(cut((x, y) => Math.max(LAGOON(x, y) - 74, 16 - LAGOON(x, y)), box(40, 366, 300, 88, 20), box(556, 0, 88, 400, 0))),
    water: outline(cut(LAGOON, (x, y) => Math.abs(x - 600) - 62 - 44 * Math.exp(-(((y - 410) / 90) ** 2)))),
  },
  7: {
    fairway: outline(cut(disc(500, 90, 440), box(-100, -500, 1200, 590, 0))),
    water: [strip(arc(500, 60, 330, 37, 66, 16), 44)],
  },
  8: {
    fairway: [...outline(box(60, 90, 300, 430, 44)), ...outline(disc(600, 250, 168)), ...outline(join(40, box(430, 500, 690, 140, 44), box(860, 70, 260, 570, 44)))],
  },
  9: {
    fairway: outline(join(70, box(60, 120, 330, 470, 130), box(330, 60, 390, 560, 130), box(690, 90, 390, 560, 130), box(1030, 70, 350, 520, 140))),
    water: [foot(368, 84, 40, 434), foot(693, 84, 252, 680), foot(1018, 84, 40, 434)],
  },
  10: {
    fairway: outline(join(46, way([[120, 560], [400, 500]], 116), disc(410, 480, 140), way([[410, 480], [560, 200], [730, 230]], 112, 80), disc(740, 240, 172), way([[740, 240], [1080, 430]], 116), disc(1090, 440, 212), box(470, 380, 440, 170, 60))),
    water: [outline(cut(box(480, 330, 420, 250, 20), disc(410, 480, 150), disc(740, 240, 184), disc(1090, 440, 224)))[0]],
  },
  11: {
    fairway: outline(join(30, box(70, 80, 1360, 450, 90), box(70, 80, 260, 620, 80))),
    // The river goes under the flume.
    water: [rect(400, 60, 185, 365), wavy(line(1050, 60, 1050, 136), 92, 8), wavy(line(1050, 256, 1050, 560), 92, 8)],
  },
  12: {
    fairway: outline(join(60, way([[140, 660], [400, 440]], 130), box(240, 80, 640, 440, 200), way([[860, 300], [1120, 300], [1140, 560]], 130, 120), disc(1150, 590, 165))),
  },
  13: {
    fairway: outline(join(40, way(RUN, 118, 130), disc(700, 446, 76), disc(1560, 460, 150))),
    ice: [rect(230, -50, 1150, 1100)],
  },
  14: {
    fairway: outline(cut(way(ZIG, 158, 1), box(-300, -400, 2300, 460, 0), box(-300, 660, 2300, 500, 0))),
    water: [blob(392, 150, 24, 28, 3), blob(1005, 480, 20, 34, 2)],
    ice: [strip([[640, 590], [880, 110]], 160), strip([[880, 110], [1010, 370]], 160)],
  },
  16: {
    fairway: outline(join(40, box(60, 90, 1280, 220, 80), box(1010, 90, 330, 330, 80), way([[1240, 300], [1240, 620], [690, 640]], 150, 130), disc(690, 640, 120))),
    water: [foot(860, 124, 60, 340)],
    ice: [rect(1000, 540, 300, 200)],
  },
  18: {
    fairway: outline(join(50, way(SNAKE, 150, 140), disc(1330, 160, 120), disc(150, 150, 100), disc(1230, 825, 200))),
    water: [rect(500, 380, 170, 170)],
  },
  19: {
    fairway: outline(join(36, way([[110, 590], [330, 440]], 124), disc(330, 440, 188), way([[330, 440], [700, 280]], 130), disc(700, 280, 188), way([[700, 280], [1070, 440]], 130), disc(1070, 440, 188), way([[1070, 440], [1330, 300]], 124), disc(1330, 300, 92), disc(800, 92, 56))),
    water: [blob(700, 436, 74, 20, 2), blob(330, 284, 60, 20, 1)],
  },
  20: {
    fairway: outline(join(24, way([[110, 420], [560, 420]], 112), disc(800, 420, 312))),
    water: [crescent(800, 420, 92, 150, -75, 62)],
  },
  21: {
    fairway: outline(join(20, disc(390, 300, 245), disc(850, 300, 245), poly([[175, 410], [390, 240], [620, 300], [850, 240], [1065, 410], [735, 800], [690, 842], [650, 860], [620, 864], [590, 860], [550, 842], [505, 800]]))),
    water: [footY(440, 92, 130, 548), blob(1010, 210, 40, 44, 2)],
  },
  22: {
    fairway: outline(join(30, box(50, 90, 1000, 580, 250), way([[900, 560], [1300, 560]], 122), disc(1300, 560, 108))),
    water: [blob(610, 380, 96, 62, 2)],
  },
  23: {
    fairway: [cloud(240, 410, 1), cloud(675, 410, 2), cloud(1125, 400, 3)].flatMap(c => outline(c)),
    water: [rect(252, 150, 56, 200), rect(690, 175, 56, 200)],
  },
  24: {
    // The canopy from above, with a scalloped hem.
    fairway: [Array.from({ length: 240 }, (_, i) => { const a = (i / 240) * Math.PI * 2, r = 306 + 26 * Math.abs(Math.sin(a * 6)); return [+(760 + Math.cos(a) * r).toFixed(1), +(400 + Math.sin(a) * r).toFixed(1)] })],
    water: [crescent(760, 400, 184, 222, 100, 260, 70)],
  },
  25: {
    fairway: outline(join(20, box(40, 60, 250, 280, 50), way([[120, 130], [1200, 130], [1200, 490], [180, 490], [180, 800], [1090, 800]], 140, 150), disc(1090, 800, 110))),
  },
  26: {
    fairway: outline(lace(695, 420, 1290, 720, 9, 5)),
    water: [rect(400, 312, 500, 216)],
  },
  27: {
    fairway: outline(join(22, disc(280, 330, 230), box(440, 268, 900, 124, 6), disc(725, 330, 104), disc(965, 330, 104), box(1040, 300, 110, 270, 14), box(1200, 300, 140, 390, 14))),
    water: [circle(280, 330, 96, 40)],
  },
  28: {
    fairway: outline(join(26, box(330, 100, 740, 560, 250), poly(fan(350, 380, -1, 290, 62, 180)), poly(fan(1050, 380, 1, 330, 62, 200)))),
    water: [...outline(cut(box(480, 262, 440, 236, 80), box(300, 322, 800, 116, 0))), blob(1000, 236, 26, 30, 2)],
  },
  29: {
    fairway: outline(join(20, box(60, 540, 1130, 200, 70), box(860, 80, 330, 660, 70), box(390, 80, 800, 200, 70), box(400, 260, 500, 300, 10))),
    water: [rect(400, 280, 440, 262), rect(670, 60, 96, 219)],
  },
  30: {
    // A skull with a bone for a lane.
    fairway: outline(join(30, way([[110, 620], [110, 210], [640, 210]], 116, 80), disc(62, 640, 66), disc(158, 640, 66), disc(860, 330, 304), box(690, 540, 340, 390, 90))),
    water: [blob(760, 372, 78, 74, 2), blob(960, 372, 78, 74, 5)],
  },
  31: {
    fairway: outline(join(16, poly([[70, 870], [1230, 870], [1170, 690], [1080, 640], [1040, 500], [930, 420], [900, 290], [810, 210], [790, 60], [660, 30], [530, 60], [500, 200], [400, 280], [380, 420], [270, 500], [230, 640], [130, 700]]))),
    ice: [rect(540, 302, 500, 86)],
  },
  32: {
    fairway: outline(join(60, disc(390, 380, 292), disc(970, 380, 292))),
    water: [390, 970].flatMap(x => [0, 180].map(a => [...arc(x, 380, 176, a, a + 180, 30), ...arc(x, 380, 118, a + 180, a, 30)])),
    ice: [390, 970].flatMap(x => [40, 380].flatMap(y => outline(cut(poly(rect(x < 600 ? 210 : 740, y, x < 600 ? 410 : 380, y < 100 ? 340 : 360)), disc(x, 380, 180))))),
  },
  33: {
    fairway: outline(join(20, way([[140, 220], [1170, 220], [1170, 630], [270, 630]], 190, 110), disc(270, 630, 172))),
    ice: [rect(300, 125, 720, 190), rect(480, 535, 560, 190)],
    water: [rect(1010, 125, 50, 76)],
  },
  34: {
    fairway: outline(join(16, way([[120, 660], [120, 400], [270, 400]], 112, 60), poly([[250, 330], [560, 90], [970, 90], [970, 710], [560, 710], [250, 470]]), way([[930, 150], [1130, 150], [1270, 260], [1270, 540], [1130, 650], [930, 650]], 116, 110), disc(1270, 400, 104))),
    water: [rect(880, 228, 96, 104), rect(880, 468, 96, 104)],
  },
  35: {
    fairway: outline(join(20, box(50, 80, 560, 640, 110), way([[560, 160], [1270, 160], [1270, 420]], 124, 90), way([[560, 400], [1270, 400]], 116), box(540, 574, 330, 132, 40), box(1180, 300, 180, 330, 50), way([[1270, 600], [1270, 850], [960, 850]], 116, 90), disc(960, 850, 84))),
    water: [rect(778, 560, 110, 160), rect(710, 330, 74, 140)],
    ice: [rect(580, 340, 130, 120)],
  },
  36: {
    fairway: outline(join(14, box(40, 60, 480, 760, 190), box(440, 112, 860, 656, 20), ...[[566, 190], [566, 690], [1300, 190], [1300, 690]].map(p => disc(...p, 122)))),
    // The moat, all the way round.
    water: [rect(490, 20, 72, 840), rect(490, 20, 960, 166), rect(490, 694, 960, 166), rect(1304, 20, 160, 840), ...outline(cut(box(40, 640, 256, 190, 40), box(20, 560, 216, 180, 30)))],
  },
}

const out = {}
for (const [n, s] of Object.entries(SHAPES)) {
  const f = depth(s.fairway), o = (out[n] = { fairway: s.fairway })
  for (const k of ['water', 'ice', 'sand']) if (s[k]) o[k] = s[k].flatMap(a => { const g = depth([a]); return outline((x, y) => Math.max(f(x, y) - 6, g(x, y))) })
  // Sugar everywhere but on the path, as far as under the rail.
  if (s.path) o.sand = outline((x, y) => {
    let d = 1e9
    for (let i = 1; i < s.path.length; i++) d = Math.min(d, seg(x, y, s.path[i - 1], s.path[i]) - 44)
    for (const [a, b, r] of s.ends) d = Math.min(d, Math.hypot(x - a, y - b) - r)
    return Math.max(-d, f(x, y) - 8)
  })
}
writeFileSync(new URL('../src/game/outlines.js', import.meta.url), `// Written by tools/outlines.mjs. Change the shapes there.
globalThis.GolfOutlines = {
${Object.entries(out).map(([n, o]) => `  ${n}: {\n${Object.entries(o).map(([k, v]) => `    ${k}: ${JSON.stringify(v)},`).join('\n')}\n  },`).join('\n')}
}
`)
console.log(Object.entries(out).map(([n, o]) => `${n}: ${Object.entries(o).map(([k, v]) => `${k} ${v.map(p => p.length)}`).join(', ')}`).join('\n'))
