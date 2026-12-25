// Drafts for the Sour 18 as one climb: ten holes drawn anew, three made harder, and a new order.
// Nothing in here is part of the game yet. Same units and lists as src/game/holes.js.
// Every hole has a way that is always open and a way that can cost you, and the second is worth it.
import { way, disc, box, join, cut, outline, depth, HUGE, upTo, ring } from './sweet.mjs'
import '../src/game/outlines.js'
import '../src/game/holes.js'
const { rect, circle, blob, bar, arc } = globalThis.GolfPhysics
const OLD = Object.fromEntries(globalThis.GolfHoles.HOLES.map(h => [h.name, h]))

const poly = p => depth([p])
/** Part of a ring, from angle a to b. */
const crescent = (x, y, r0, r1, a, b, n = 40) => [...arc(x, y, r1, a, b, n), ...arc(x, y, r0, b, a, n)]
/** A gingerbread mill with the middle of its front at (x, y), its door leading towards dir: the same size as the model. */
const mill = (x, y, speed, phase, tint, dir = 0) => {
  const c = Math.round(Math.cos((dir * Math.PI) / 180)), q = Math.round(Math.sin((dir * Math.PI) / 180))
  const turn = p => p.map(([a, b]) => [x + a * c - b * q, y + a * q + b * c])
  return {
    solids: [{ poly: turn(rect(0, -74, 130, 42)), h: 70 }, { poly: turn(rect(0, 32, 130, 42)), h: 70 }],
    sails: [{ x: x - 10 * c, y: y - 10 * q, dir, hub: 76, len: 72, w: 20, speed, phase }],
    boosts: [{ area: turn(rect(0, -32, 130, 64)), dir, a: 220, hidden: true }],
    places: [{ name: 'mill_house_2', x, y, dir, tint, cover: [0, -38, 130, 38] }],
  }
}
/** A cloud: puffs round a middle. */
const cloud = (x, y, k) => join(16, box(x - 140, y - 160, 280, 320, 80), ...Array.from({ length: 7 }, (_, i) => { const a = (i / 7) * Math.PI * 2 + k; return disc(x + Math.cos(a) * 112, y + Math.sin(a) * 138, 78 + ((i * k) % 3) * 9) }))
/** A box with a scalloped edge, like the paper under chocolates. */
const lace = (x, y, w, h, nx, ny) => join(1, box(x - w / 2 + 14, y - h / 2 + 14, w - 28, h - 28, 20),
  ...Array.from({ length: nx }, (_, i) => x - w / 2 + (w * (i + 0.5)) / nx).flatMap(a => [disc(a, y - h / 2 + 52, 76), disc(a, y + h / 2 - 52, 76)]),
  ...Array.from({ length: ny }, (_, i) => y - h / 2 + (h * (i + 0.5)) / ny).flatMap(b => [disc(x - w / 2 + 52, b, 76), disc(x + w / 2 - 52, b, 76)]))
const merge = (...l) => l.reduce((a, b) => { for (const k in b) a[k] = [...(a[k] || []), ...b[k]]; return a }, {})
/** A cannon and its carriage, aimed at `to`. */
const gun = (x, y, to, hang) => {
  const l = Math.hypot(to[0] - x, to[1] - y), c = (to[0] - x) / l, s = (to[1] - y) / l
  return { cannons: [{ x, y, r: 24, to, hang }], solids: [{ poly: rect(22, -24, 49, 48).map(([a, b]) => [x + a * c - b * s, y + a * s + b * c]), h: 40 }] }
}

export const NEW = {
  'Lollipop Swirl': {
    par: 3, world: 0, hint: 'Slide round the rim, or drop straight in and hope it stays.',
    tee: [110, 420], cup: [800, 420],
    fairway: outline(join(24, way([[110, 420], [560, 420]], 112), disc(800, 420, 312))),
    // A high rim round a low middle.
    levels: [{ area: HUGE, z: 0 }, { area: ring(800, 420, 168, 1000), z: 44, ledge: true, round: [800, 420, 168, 1000] }, { area: rect(752, 582, 96, 110), z: 44, to: 0, dir: 270 }],
    blocks: [bar(750, 580, 750, 690, 16), bar(850, 580, 850, 690, 16)],
    water: [crescent(800, 420, 92, 150, -75, 62)],
    discs: [{ x: 572, y: 420, r: 50, speed: 2.4 }],
    posts: [[800, 178, 14], [1010, 330, 14]],
    places: [{ name: 'candy_bow', x: 330, y: 530, up: 8, table: true, r: 60 }],
  },
  'The Merry-Go-Round': {
    par: 4, world: 0, hint: 'Over the wafer onto the ride, or stroll round to the gate.',
    tee: [500, 400], cup: [872, 400],
    // The canopy from above, with a scalloped hem.
    fairway: [Array.from({ length: 240 }, (_, i) => { const a = (i / 240) * Math.PI * 2, r = 306 + 26 * Math.abs(Math.sin(a * 6)); return [760 + Math.cos(a) * r, 400 + Math.sin(a) * r] })],
    ride: { x: 760, y: 400, r: 165, speed: 0.52, cup: { d: 112, a: 0 }, column: 26, riders: [50, 110, 180, 250, 310].map(a => ({ a, d: 145, r: 13 })) },
    water: [crescent(760, 400, 184, 222, 100, 260, 70)], bridges: [rect(526, 372, 60, 56)],
    posts: [[930, 160, 13]],
  },
  'The Candy Express': {
    par: 3, world: 0, hint: 'Through the yard between the trains, or the long way round the rails.',
    tee: [120, 380], cup: [1300, 560],
    fairway: outline(join(30, box(50, 90, 1000, 580, 250), way([[900, 560], [1300, 560]], 122), disc(1300, 560, 108))),
    levels: [{ area: HUGE, z: 0 }, { area: upTo(1080), z: 40 }, { area: rect(1080, -900, 100, 3000), z: 40, to: 0, dir: 0 }],
    trains: [{ track: { x: 590, y: 380, w: 300, h: 170, r: 150 }, count: 3, cars: 2, gap: 4, speed: 210 }],
    tubes: [{ in: [770, 380], out: [1262, 484], dir: 40, depth: 34 }],
    water: [blob(610, 380, 96, 62, 2)],
    sand: [blob(590, 142, 74, 32, 2)], posts: [[800, 610, 15], [380, 622, 15]], bumpers: [[1180, 530, 15]],
    solids: [{ poly: rect(88, 196, 128, 90), h: 60 }], places: [{ name: 'station', x: 152, y: 241 }],
  },
  'Pipe Dream': {
    par: 3, world: 0, hint: 'Every pipe is a bet. The ones behind the chocolate pay best.',
    tee: [120, 420], cup: [1250, 330],
    fairway: [cloud(240, 410, 1), cloud(675, 410, 2), cloud(1125, 400, 3)].flatMap(c => outline(c)),
    levels: [{ area: HUGE, z: 0 }, { area: upTo(900), z: 42 }, { area: upTo(455), z: 84 }],
    tubes: [{ in: [345, 540], out: [560, 520], dir: 300, depth: 34 }, { in: [345, 275], out: [1010, 270], dir: 60, depth: 34 }, { in: [785, 290], out: [1010, 530], dir: 330, depth: 34 }, { in: [785, 525], out: [1080, 270], dir: 30, depth: 34 }],
    water: [rect(252, 150, 56, 200), rect(690, 445, 56, 200)], bridges: [rect(244, 250, 72, 50), rect(682, 500, 72, 50)],
    posts: [[690, 380, 16], [1140, 420, 15]], sand: [blob(1140, 535, 56, 36, 2)], bumpers: [[1200, 240, 16]],
  },
  'Box of Chocolates': {
    par: 4, world: 1, hint: 'Three rows, three fillings: caramel, cherry liqueur, jelly.',
    tee: [130, 660], cup: [1240, 170],
    fairway: outline(lace(695, 420, 1290, 720, 9, 5)),
    // Left column, then three rows, then the cup's own chocolate.
    blocks: [bar(300, 30, 300, 110, 22), bar(300, 230, 300, 370, 22), bar(300, 470, 300, 610, 22), bar(300, 730, 300, 806, 22),
      bar(300, 300, 1040, 300, 22), bar(300, 540, 1040, 540, 22),
      bar(1040, 30, 1040, 116, 22), bar(1040, 224, 1040, 372, 22), bar(1040, 468, 1040, 612, 22), bar(1040, 724, 1040, 806, 22),
      bar(700, 540, 700, 806, 22)],
    belts: [{ area: rect(420, 110, 440, 120), dir: 0, v: 130 }],
    water: [rect(400, 312, 500, 216)], bridges: [rect(392, 398, 516, 44)],
    rotors: [{ x: 975, y: 420, arms: 2, len: 58, w: 13, hub: 15, speed: 2.2 }],
    springs: [{ x: 640, y: 670, r: 34, keep: true }], discs: [{ x: 460, y: 660, r: 84, speed: 1.8 }],
    posts: [[1140, 170, 14], [170, 520, 15]], sand: [blob(870, 670, 60, 40, 3), blob(1230, 420, 60, 36, 2)], bumpers: [[1180, 270, 16], [1290, 270, 16], [1160, 620, 17]],
    gates: [{ a: [1040, 116], b: [1040, 224], period: 3, open: 0.45 }],
  },
  'Death by Chocolate': {
    par: 5, world: 1, hint: 'Between the eyes and down the nose. Or creep round by the cheek and wait for the teeth.',
    tee: [110, 620], cup: [748, 868],
    // A skull with a bone for a lane.
    fairway: outline(join(30, way([[110, 620], [110, 210], [640, 210]], 116, 80), disc(62, 640, 66), disc(158, 640, 66), disc(860, 330, 304), box(690, 540, 340, 390, 90))),
    levels: [{ area: HUGE, z: 0 }, { area: rect(-900, -900, 3000, 1520), z: 72 }, { area: rect(-900, 620, 3000, 100), z: 72, to: 0, dir: 90 }],
    water: [blob(760, 372, 78, 74, 2), blob(960, 372, 78, 74, 5)],
    tubes: [{ in: [860, 520], out: [900, 800], dir: 60, depth: 34 }],
    // One tooth is shut for good, the other two open in turn.
    blocks: [bar(676, 746, 784, 746, 18)],
    gates: [{ a: [796, 746], b: [900, 746], period: 3.2, open: 0.6, phase: 0 }, { a: [922, 746], b: [1034, 746], period: 3.2, open: 0.6, phase: 0.5 }],
    posts: [[911, 746, 11]],
    bumpers: [[602, 470, 16], [1118, 470, 16]], sand: [blob(860, 120, 90, 34, 3)],
    sliders: [{ from: [836, 440], to: [884, 440], half: [0, 0], r: 12, period: 2.2 }],
  },
  'Curling Club': {
    par: 5, world: 2, hint: 'Two sheets of ice. Knock the guard off the hole and slide right into the house.',
    tee: [140, 220], cup: [270, 630],
    fairway: outline(join(20, way([[140, 220], [1170, 220], [1170, 630], [270, 630]], 190, 110), disc(270, 630, 172))),
    levels: [{ area: HUGE, z: 0 }, { area: rect(-900, -900, 3000, 1240), z: 46 }, { area: rect(900, 340, 900, 150), z: 46, to: 0, dir: 90 }],
    ice: [rect(300, 125, 720, 190), rect(480, 535, 560, 190)],
    tubes: [{ in: [860, 250], out: [640, 585], dir: 176, depth: 34 }],
    water: [rect(1010, 125, 50, 76)],
    stones: [...[0, 60, 120, 180, 240, 300].map(a => [Math.round(270 + 66 * Math.cos((a * Math.PI) / 180)), Math.round(630 + 66 * Math.sin((a * Math.PI) / 180))]), [800, 246], [430, 590], [430, 670]].map(([x, y]) => ({ x, y, r: 20 })),
    sliders: [{ from: [560, 150], to: [560, 290], half: [0, 0], r: 16, period: 2.6 }, { from: [860, 700], to: [860, 560], half: [0, 0], r: 16, period: 2.4 }],
    posts: [[1170, 420, 15]], sand: [blob(1190, 640, 56, 36, 2)],
  },
  'Plinko Peak': {
    par: 5, world: 2, hint: 'Hug the edge for the ski run. The middle pays, between two pools.',
    tee: [120, 660], cup: [1270, 400],
    fairway: outline(join(16, way([[120, 660], [120, 400], [270, 400]], 112, 60), poly([[250, 330], [560, 90], [970, 90], [970, 710], [560, 710], [250, 470]]), way([[930, 150], [1130, 150], [1270, 260], [1270, 540], [1130, 650], [930, 650]], 116, 110), disc(1270, 400, 104))),
    levels: [{ area: HUGE, z: 0 }, { area: upTo(1000), z: 42 }, { area: rect(1000, -900, 110, 3000), z: 42, to: 0, dir: 0 }, { area: upTo(280), z: 136 }, { area: rect(280, -900, 540, 3000), z: 136, to: 42, dir: 0 }],
    blocks: [bar(830, 220, 960, 220, 16), bar(830, 340, 960, 340, 16), bar(830, 460, 960, 460, 16), bar(830, 580, 960, 580, 16)],
    water: [rect(880, 228, 96, 104), rect(880, 468, 96, 104)],
    tubes: [{ in: [915, 400], out: [1190, 520], dir: 70, depth: 34 }],
    mounds: [{ x: 1270, y: 400, r0: 28, r1: 98, a: 290 }],
    gates: [{ a: [964, 98], b: [964, 214], period: 3.2, open: 0.34 }, { a: [964, 586], b: [964, 702], period: 3.2, open: 0.34, phase: 0.5 }],
    sliders: [{ from: [1232, 262], to: [1312, 262], half: [0, 0], r: 14, period: 2.2 }, { from: [1312, 540], to: [1232, 540], half: [0, 0], r: 14, period: 2.2 }],
    posts: [0, 1, 2, 3, 4].flatMap(c => Array.from({ length: 7 }, (_, r) => [370 + c * 92, 400 + (r - 3) * 92 + (c % 2 ? 46 : 0), 13])).filter(([x, y]) => Math.abs(y - 400) < Math.min(260, 74 + (x - 250) * 0.6)).concat([[1165, 400, 14], [1150, 300, 13], [1150, 500, 13]]),
    sand: [blob(1130, 160, 50, 34, 2), blob(1130, 645, 50, 34, 3)],
  },
  'Gingerbread Village': {
    par: 5, world: 2, hint: 'Slow door, long street. Fast door, and a pipe that skips the last mill.',
    tee: [120, 400], cup: [960, 790],
    fairway: outline(join(20, box(50, 80, 560, 640, 110), way([[560, 160], [1270, 160], [1270, 420]], 124, 90), way([[560, 400], [1270, 400]], 116), box(540, 574, 330, 132, 40), box(1180, 300, 180, 330, 50), way([[1270, 600], [1270, 790], [960, 790]], 116, 90), disc(960, 790, 84))),
    levels: [{ area: HUGE, z: 0 }, { area: upTo(900), z: 48 }, { area: rect(900, -900, 110, 3000), z: 48, to: 0, dir: 0 }],
    ...merge(mill(430, 160, 1.1, 0, '#e8294f'), mill(430, 400, 1.6, 0.4, '#24c26a'), mill(430, 640, 2.4, 0.8, '#a24dff'), mill(1270, 490, 1.6, 0.2, '#ffc83d', 90)),
    blocks: [bar(495, 230, 495, 330, 24), bar(495, 470, 495, 570, 24), bar(495, 60, 495, 92, 24), bar(495, 708, 495, 740, 24)],
    tubes: [{ in: [700, 640], out: [1190, 740], dir: 45, depth: 34 }],
    water: [rect(778, 560, 110, 160), rect(710, 330, 74, 140)], bridges: [rect(702, 379, 90, 42)],
    ice: [rect(580, 340, 130, 120)], sand: [blob(1080, 165, 64, 36, 2)],
    sliders: [{ from: [860, 362], to: [860, 438], half: [0, 0], r: 15, period: 2 }],
    posts: [[800, 160, 14], [1050, 762, 12]],
  },
  'Candy Castle': {
    par: 6, world: 2, hint: 'Storm the drawbridge, crawl in by the drain, or load yourself into the cannon.',
    tee: [120, 130], cup: [1170, 440],
    fairway: outline(join(14, box(40, 60, 480, 760, 190), box(440, 112, 860, 656, 20), ...[[566, 190], [566, 690], [1300, 190], [1300, 690]].map(p => disc(...p, 122)))),
    levels: [{ area: HUGE, z: 0 }, { area: upTo(300), z: 42 }, { area: rect(300, -900, 120, 3000), z: 42, to: 0, dir: 0 }, { area: [[830, 200], [1280, 200], [1280, 680], [950, 680], [950, 576], [830, 576]], z: 44, ledge: true }, { area: rect(830, 584, 120, 84), z: 0, to: 44, dir: 0 }],
    // The moat, all the way round.
    water: [rect(490, 20, 72, 840), rect(490, 20, 960, 166), rect(490, 694, 960, 166), rect(1304, 20, 160, 840), ...outline(cut(box(96, 640, 200, 160, 40), box(166, 640, 40, 60, 4), disc(186, 706, 42)))],
    blocks: [bar(576, 200, 576, 390, 28), bar(576, 490, 576, 680, 28), bar(576, 200, 1290, 200, 28), bar(576, 680, 1290, 680, 28), bar(1290, 200, 1290, 680, 28), bar(822, 576, 958, 576, 16), bar(576, 540, 744, 540, 16), bar(20, 430, 262, 430, 18)],
    gates: [{ a: [832, 584], b: [832, 668], period: 3.4, open: 0.36 }],
    ...(g => ({ cannons: g.cannons, solids: [...g.solids, ...[[576, 200], [576, 680], [1290, 200], [1290, 680]].map(p => ({ poly: circle(...p, 40), h: 100 }))] }))(gun(186, 706, [980, 470], 1.7)),
    drawbridges: [{ area: rect(482, 402, 94, 76), dir: 0, period: 7, open: 0.45 }],
    tubes: [{ in: [104, 356], out: [660, 262], dir: 0, depth: 34 }],
    rotors: [{ x: 706, y: 440, arms: 2, len: 80, w: 13, hub: 16, speed: 1.7 }],
    sand: [circle(1080, 470, 44)], bumpers: [[1200, 520, 14], [1200, 360, 14]], posts: [[440, 300, 15]],
    places: [...[[576, 200], [576, 680], [1290, 200], [1290, 680]].map(([x, y], n) => ({ name: 'castle_tower', x, y, tint: ['#e8294f', '#5cc8f2', '#ffc83d', '#a24dff'][n] })), { name: 'castle_gate', x: 576, y: 440, cover: [-40, -50, 40, 50] }],
  },
}
for (const [name, h] of Object.entries(NEW)) h.name = name

// Three of the newer holes come too early or too easy for their place.
const again = (name, o) => ({ ...OLD[name], ...o, was: name })
export const HARDER = {
  'Figure Skater': again('Figure Skater', {
    par: 5, cup: [1150, 540], bumpers: [[1080, 610, 14]],
    tubes: [{ in: [440, 142], out: [850, 215], dir: 320, depth: 34 }],
    discs: [{ x: 390, y: 380, r: 108, speed: 2.1 }, { x: 970, y: 380, r: 108, speed: -2.1 }],
    sliders: [{ from: [650, 290], to: [650, 430], half: [0, 0], r: 16, period: 2.2 }, { from: [712, 470], to: [712, 330], half: [0, 0], r: 16, period: 2.2 }, { from: [970, 110], to: [970, 190], half: [0, 0], r: 17, period: 1.8 }, { from: [970, 650], to: [970, 570], half: [0, 0], r: 17, period: 1.8 }],
    posts: [[300, 600, 14], [900, 150, 14]],
  }),
  'Avalanche': again('Avalanche', {
    par: 5,
    belts: [{ area: rect(476, 330, 50, 420), dir: 270, v: 170 }],
    blocks: [bar(252, 614, 468, 614, 22), bar(534, 614, 966, 614, 22), bar(534, 400, 926, 400, 22)],
    sliders: [{ from: [320, 565], to: [960, 565], half: [0, 0], r: 24, period: 4, look: 'snowball' }, { from: [640, 470], to: [320, 470], half: [0, 0], r: 20, period: 3, look: 'snowball' }, { from: [820, 350], to: [440, 350], half: [0, 0], r: 22, period: 3.2, look: 'snowball' }, { from: [560, 242], to: [760, 242], half: [0, 0], r: 22, period: 2.2, look: 'snowball' }],
    posts: [[760, 790, 15], [620, 760, 15], [300, 790, 15], [660, 160, 13]],
  }),
}

/** The climb: each table teaches its tricks one by one, and its last hole asks for all of them. */
export const ORDER = ['Spin Cycle', 'Lollipop Swirl', 'Triple Truffle', 'The Candy Express', 'Pipe Dream', 'The Merry-Go-Round',
  'Loop de Lick', 'Box of Chocolates', 'Gate Crasher', 'Taffy Pull', 'Triple Trampoline', 'Death by Chocolate',
  'Avalanche', 'Figure Skater', 'Curling Club', 'Plinko Peak', 'Gingerbread Village', 'Candy Castle']

for (const h of Object.values(NEW)) for (const k of ['ice', 'water']) if (h[k]) h[k] = h[k].flatMap(a => { const f = depth(h.fairway), g = depth([a]); return outline((x, y) => Math.max(f(x, y) - 6, g(x, y))) })

export const SOUR = Object.fromEntries(ORDER.map((name, i) => [i + 19, { ...(NEW[name] || HARDER[name] || OLD[name]), world: Math.floor(i / 6) }]))
/** What becomes of a hole: 'new', 'harder', 'moved' or 'same'. */
export const fate = n => { const { name } = SOUR[n]; return NEW[name] ? 'new' : HARDER[name] ? 'harder' : globalThis.GolfHoles.HOLES[n - 1].name === name ? 'same' : 'moved' }
export const withSour = HOLES => { const f = Object.fromEntries(Object.keys(SOUR).map(n => [n, fate(n)])); return HOLES.map((h, i) => (SOUR[i + 1] ? { ...SOUR[i + 1], draft: f[i + 1] !== 'same' } : h)) }
