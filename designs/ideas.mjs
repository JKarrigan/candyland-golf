// Drafts only: nothing in here is part of the game. Same units and lists as src/game/holes.js.
import '../src/game/physics.js'
const { rect, circle, blob, bar } = globalThis.GolfPhysics
const lane = (x, y, w, h, r = 34) => rect(x, y, w, h).map(p => [...p, r])
const rad = d => (d * Math.PI) / 180
export const arc = (cx, cy, r, a0, a1, n = 24) => Array.from({ length: n + 1 }, (_, i) => { const a = rad(a0 + ((a1 - a0) * i) / n), q = typeof r === 'function' ? r(i / n) : r; return [cx + Math.cos(a) * q, cy + Math.sin(a) * q] })
/** A strip of width w along a line of points. */
export function strip(p, w) {
  const side = s => p.map((q, i) => { const a = p[Math.max(0, i - 1)], b = p[Math.min(p.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [q[0] - ((b[1] - a[1]) / l) * s, q[1] + ((b[0] - a[0]) / l) * s] })
  return [...side(w / 2), ...side(-w / 2).reverse()]
}
function keyhole(cx, cy, r, x0, y0, y1) {
  const half = Math.asin((y1 - y0) / 2 / r), out = [[x0, y1, 30], [x0, y0, 30]]
  for (let i = 0; i <= 44; i++) { const a = Math.PI + half + (i / 44) * (Math.PI * 2 - half * 2); out.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]) }
  return out
}
const wall = (x1, y1, x2, y2) => bar(x1, y1, x2, y2, 22)
const swirl = [...arc(620, 300, t => 235 - 72 * t, 193.5, 146, 8), ...arc(620, 300, t => 163 - 76 * t, 145, -196, 60)]
const ring = (r, a0, a1) => strip(arc(500, 300, r, a0, a1, 24), 18)

/** A gingerbread house over the way: two walls with a passage, and blades that shut the door each time one comes by. */
const mill = (x, y, period, phase = 0, half = 32, deep = 130, wide = 62) => ({
  blocks: [rect(x, y - half - wide + 20, deep, wide - 20), rect(x, y + half, deep, wide - 20)],
  gate: { a: [x + 6, y - half], b: [x + 6, y + half], period, open: 0.55, phase },
})
const big = mill(430, 300, 1.5, 0, 34, 160, 62), row = [mill(420, 145, 2.4, 0), mill(420, 300, 1.8, 0.4), mill(420, 455, 1.15, 0.7)]

export const IDEAS = [
  {
    at: 3, name: 'Gumball Pinball', par: 3, world: 0, tee: [140, 487], cup: [165, 250],
    fairway: [[[80, 530, 26], [80, 70, 40], [680, 70], ...arc(680, 300, 230, -88, 88, 30), [680, 530]]],
    blocks: [bar(80, 444, 690, 444, 20), bar(230, 70, 230, 175, 20), bar(230, 325, 230, 444, 20)],
    slopes: [{ area: rect(250, 70, 430, 460), dir: 180, a: 130 }],
    bumpers: [[620, 170, 28], [620, 330, 28], [500, 250, 32], [390, 150, 24], [390, 350, 24]], posts: [[290, 250, 14]],
  },
  {
    at: 6, name: 'The Gingerbread Mill', par: 3, world: 0, tee: [140, 300], cup: [800, 250],
    fairway: [[[70, 540, 60], [70, 100, 110], [420, 100, 110], [420, 224], [600, 224], [600, 100, 110], [930, 100, 110], [930, 540, 60]]],
    blocks: [...big.blocks, rect(430, 376, 160, 64)], gates: [big.gate],
    sand: [blob(505, 498, 60, 24, 2)], bumpers: [[300, 180, 22], [300, 420, 22]], posts: [[700, 330, 16]],
  },
  {
    at: 7, name: 'Fondue Fountain', par: 3, world: 1, tee: [500, 300], cup: [845, 300],
    fairway: [[...arc(500, 300, 245, 13, 347, 60), [900, 245, 30], [900, 355, 30]]],
    blocks: [ring(84, 25, 145), ring(84, 185, 335), ring(164, -60, 60), ring(164, 95, 205), ring(164, 240, 262)],
    water: [strip(arc(500, 300, 190, 24, 56, 10), 40), strip(arc(500, 300, 184, 304, 324, 10), 28)],
  },
  {
    at: 11, name: 'The Cocoa Water Mill', par: 3, world: 1, tee: [140, 200], cup: [840, 200],
    fairway: [[[70, 530, 50], [70, 80, 50], [400, 80, 30], [400, 425], [585, 425], [585, 80, 30], [930, 80, 50], [930, 530, 50]]],
    river: rect(424, 40, 137, 362), wheel: { x: 492, y: 200, r: 78, w: 54 },
    house: [rect(596, 92, 120, 62)], blocks: [rect(596, 92, 120, 62)], posts: [[250, 430, 18], [760, 400, 18]],
    levels: [{ area: rect(400, 425, 185, 200), z: 0, to: 60, dir: 0 }, { area: rect(585, 0, 500, 700), z: 60 }],
  },
  {
    at: 12, name: 'Hungry Gummy Bear', par: 3, world: 1, tee: [145, 300], cup: [815, 300],
    fairway: [lane(70, 80, 860, 440, 190)],
    blocks: [strip(arc(560, 300, 82, 197, 343, 24), 62), strip(arc(560, 300, 82, 17, 163, 24), 62)],
    gates: [{ a: [462, 268], b: [462, 332], period: 2.4, open: 0.5 }], bumpers: [[470, 135, 24], [350, 490, 24]], posts: [[700, 170, 16], [700, 430, 16]],
    tongue: rect(365, 272, 92, 56),
  },
  {
    at: 15, name: 'The Cuckoo Clock', par: 3, world: 2, tee: [275, 495], cup: [582, 167],
    // The outline is the clock's own house: roof, eaves and all.
    fairway: [[[500, 40, 20], [870, 225, 14], [800, 255, 14], [800, 550, 30], [200, 550, 30], [200, 255, 14], [130, 225, 14]]],
    rotors: [{ x: 500, y: 310, arms: 1, len: 158, w: 14, hub: 20, speed: 1.5 }, { x: 500, y: 310, arms: 1, len: 100, w: 20, hub: 20, speed: 0.5, phase: 2 }],
    sliders: [{ from: [400, 522], to: [600, 522], half: [0, 0], r: 18, period: 1.9 }],
    posts: Array.from({ length: 12 }, (_, i) => i).filter(i => i !== 10).map(i => [500 + Math.cos(i * Math.PI / 6) * 186, 310 + Math.sin(i * Math.PI / 6) * 186, i % 3 ? 9 : 14]),
  },
  {
    at: 20, name: 'Lollipop Swirl', par: 4, world: 0, tee: [140, 300], cup: [620, 300],
    fairway: [keyhole(620, 300, 235, 80, 245, 355)], blocks: [strip(swirl, 18)], springs: [{ x: 300, y: 300, r: 32 }],
  },
  {
    at: 24, name: 'The Merry-Go-Round', par: 4, world: 0, tee: [288, 300], cup: [592, 236],
    // Scalloped all the way round, like the canopy.
    fairway: [Array.from({ length: 120 }, (_, i) => { const a = (i / 120) * Math.PI * 2, r = 238 + 26 * Math.abs(Math.sin(a * 5 + Math.PI / 2)); return [500 + Math.cos(a) * r, 300 + Math.sin(a) * r] })],
    discs: [{ x: 500, y: 300, r: 165, speed: 0.6 }], ride: { x: 500, y: 300, r: 112 },
  },
  {
    at: 25, name: 'Box of Chocolates', par: 4, world: 1, tee: [170, 175], cup: [825, 415],
    fairway: [lane(75, 65, 850, 470, 26)],
    blocks: [
      wall(287, 65, 287, 125), wall(287, 215, 287, 385), wall(287, 475, 287, 535),
      wall(500, 65, 500, 195), wall(500, 285, 500, 330), wall(500, 420, 500, 535),
      wall(713, 65, 713, 125), wall(713, 215, 713, 440),
      wall(75, 300, 130, 300), wall(220, 300, 340, 300), wall(430, 300, 780, 300), wall(870, 300, 925, 300),
    ],
    bumpers: [[360, 235, 20], [430, 130, 20]], sand: [blob(180, 445, 70, 45, 2)], discs: [{ x: 393, y: 418, r: 78, speed: 2 }],
    springs: [{ x: 600, y: 185, r: 28 }], rotors: [{ x: 606, y: 420, arms: 3, len: 66, w: 12, hub: 16, speed: 1.4 }],
    belts: [{ area: rect(735, 110, 180, 120), dir: 90, v: 130 }],
  },
  {
    at: 27, name: 'The Candy Express', par: 4, world: 1, tee: [200, 440], cup: [600, 300],
    fairway: [lane(65, 55, 870, 490, 240)], track: { x: 540, y: 300, w: 300, h: 170, r: 150 },
    blocks: [rect(70, 250, 128, 90)], house: [rect(70, 250, 128, 90)], posts: [[470, 250, 16], [470, 350, 16], [815, 105, 16], [815, 495, 16]],
  },
  {
    at: 31, name: 'Curling Club', par: 3, world: 2, tee: [130, 300], cup: [770, 300],
    fairway: [lane(70, 170, 860, 260, 126)], ice: [[[210, 170], ...arc(804, 296, 126, 270, 360, 10), ...arc(804, 304, 126, 0, 90, 10), [210, 430]]], stones: [[655, 255], [662, 345], [712, 300], [800, 235], [830, 345]],
  },
  {
    at: 34, name: 'Plinko Peak', par: 3, world: 2, tee: [140, 300], cup: [865, 208],
    fairway: [[[75, 205, 60], [230, 205, 30], [560, 65, 40], [925, 65, 30], [925, 535, 30], [560, 535, 40], [230, 395, 30], [75, 395, 60]]],
    levels: [{ area: rect(-500, -500, 720, 1600), z: 80 }, { area: rect(220, -500, 500, 1600), z: 80, to: 0, dir: 0 }],
    blocks: [bar(790, 162, 925, 162, 18), bar(790, 254, 925, 254, 18), bar(790, 346, 925, 346, 18), bar(790, 438, 925, 438, 18)],
    posts: [0, 1, 2, 3, 4].flatMap(c => Array.from({ length: c % 2 ? 4 : 5 }, (_, r) => [285 + c * 92, (c % 2 ? 162 : 116) + r * 92, 13])).filter(([x, y]) => Math.abs(y - 300) < 95 + (Math.min(x, 560) - 230) * 0.424 - 28),
    sand: [rect(800, 356, 125, 72)], springs: [{ x: 870, y: 487, r: 26 }], water: [blob(880, 112, 34, 26, 3)],
  },
  {
    at: 35, name: 'Gingerbread Village', par: 4, world: 2, tee: [140, 300], cup: [860, 455],
    fairway: [[[65, 215, 40], [250, 65, 40], [830, 65, 40], [935, 190, 40], [935, 535, 60], [250, 535, 40], [65, 385, 40]]],
    blocks: [...row.flatMap(m => m.blocks), rect(420, 65, 130, 7), bar(550, 222, 770, 222, 16), bar(550, 378, 770, 378, 16)],
    gates: row.map(m => m.gate), sand: [blob(660, 145, 70, 40, 3)], ice: [rect(550, 232, 220, 136)], bumpers: [[850, 300, 24]], posts: [[285, 210, 16], [285, 390, 16]],
  },
  {
    at: 36, name: 'Candy Castle', par: 6, world: 2, tee: [140, 140], cup: [745, 300],
    fairway: [lane(65, 55, 870, 490, 44)],
    water: [rect(360, 85, 70, 430), rect(360, 85, 530, 60), rect(360, 455, 530, 60)],
    blocks: [bar(446, 160, 446, 250, 28), bar(446, 350, 446, 440, 28), bar(446, 160, 876, 160, 28), bar(446, 440, 876, 440, 28), bar(876, 160, 876, 440, 28), circle(446, 160, 40), circle(446, 440, 40), circle(876, 160, 40), circle(876, 440, 40),
      strip(arc(745, 300, 84, 215, 505, 30), 18)],
    sand: [blob(230, 300, 60, 40, 3)], rotors: [{ x: 560, y: 300, arms: 2, len: 80, w: 13, hub: 16, speed: 1.4 }],
    bridge: rect(352, 262, 96, 76), cannon: [200, 450],
  },
]
