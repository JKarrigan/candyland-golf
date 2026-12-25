// Drafts for eight new Sour holes: nothing in here is part of the game yet. Same units and lists as src/game/holes.js.
// Every cake is the thing it is named after: gears, a coaster, a wrapped sweet, a key, stairs, a heart, a figure eight, a mountain.
import { way, disc, box, join, cut, outline, depth, HUGE, upTo } from './sweet.mjs'
const { rect, circle, blob, bar, arc } = globalThis.GolfPhysics

const poly = p => depth([p])
/** A river at the foot of a cliff that runs left to right: a straight bank under it, a wavy one on the other side. */
const footY = (y, h, x0, x1) => [[x0, y], ...Array.from({ length: 15 }, (_, i) => [x0 + ((x1 - x0) * i) / 14, y + h + Math.sin(i * 1.3) * 6]), [x1, y]]
/** The twisted end of a wrapper: narrow at the neck, wide and scalloped outside. s: 1 opens to the right, -1 to the left. */
const fan = (x, y, s, long, neck, wide) => [[x, y - neck], ...Array.from({ length: 41 }, (_, i) => { const t = i / 40, a = (t * 2 - 1) * wide; return [x + s * (long - 34 * (a / wide) ** 2 + 16 * Math.abs(Math.sin(t * Math.PI * 5))), y + a] }), [x, y + neck]]

export const SOUR = {
  19: {
    name: 'Spin Cycle', par: 3, world: 0, hint: 'Three lollipops, turning like gears. Let them hand you on.',
    tee: [110, 590], cup: [1330, 300],
    fairway: outline(join(36, way([[110, 590], [330, 440]], 124), disc(330, 440, 188), way([[330, 440], [700, 280]], 130), disc(700, 280, 188), way([[700, 280], [1070, 440]], 130), disc(1070, 440, 188), way([[1070, 440], [1330, 300]], 124), disc(1330, 300, 92), disc(800, 92, 56))),
    levels: [{ area: HUGE, z: 0 }, { area: upTo(835), z: 38 }, { area: rect(835, -900, 100, 3000), z: 38, to: 0, dir: 0 }, { area: upTo(465), z: 76 }, { area: rect(465, -900, 100, 3000), z: 76, to: 38, dir: 0 }],
    discs: [{ x: 330, y: 440, r: 122, speed: 1.9 }, { x: 700, y: 280, r: 122, speed: -1.9 }, { x: 1070, y: 440, r: 122, speed: 1.9 }],
    tubes: [{ in: [806, 84], out: [1280, 262], dir: 75, depth: 34 }],
    water: [blob(700, 436, 74, 20, 2), blob(1070, 284, 74, 20, 4), blob(330, 284, 60, 20, 1)],
    posts: [[1245, 352, 14]],
  },
  21: {
    name: 'Loop de Lick', par: 4, world: 0, hint: 'All aboard! Drop, loop, bend, loop. Keep your hands inside.',
    tee: [120, 130], cup: [1110, 760],
    fairway: outline(join(20, box(40, 60, 250, 280, 50), way([[120, 130], [1200, 130], [1200, 490], [180, 490], [180, 800], [1090, 800]], 140, 150), disc(1090, 800, 110))),
    // The station stands high. One steep drop, then a bend, a hump, and down to the green.
    levels: [{ area: HUGE, z: 0 }, { area: rect(-900, -900, 3000, 1540), z: 42 }, { area: rect(60, 600, 260, 110), z: 42, to: 0, dir: 90 }, { area: rect(-900, -900, 1160, 1283), z: 150 }, { area: rect(260, -900, 260, 1283), z: 150, to: 42, dir: 0 }, { area: rect(330, 350, 190, 40), z: 42 },
      { area: rect(880, 376, 120, 244), z: 72, to: 42, dir: 0 }, { area: rect(760, 376, 120, 244), z: 72, to: 42, dir: 180 }],
    loops: [{ x: 680, y: 130, dir: 0, r: 60, w: 64 }, { x: 500, y: 490, dir: 180, r: 56, w: 64 }],
    blocks: [rect(620, 40, 120, 56), rect(620, 164, 120, 56), rect(440, 524, 120, 60)], sand: [rect(440, 414, 120, 42)],
    tubes: [{ in: [1238, 330], out: [860, 775], dir: 75, depth: 34 }],
    solids: [{ poly: rect(70, 222, 128, 90), h: 60 }], places: [{ name: 'station', x: 134, y: 267 }],
    bumpers: [[560, 765, 17], [680, 835, 17]], posts: [[1170, 740, 14]],
  },
  22: {
    name: 'Taffy Pull', par: 4, world: 0, hint: 'Ride the taffy over the top, or slip between the hooks.',
    tee: [130, 380], cup: [1300, 440],
    // A wrapped sweet: two twisted ends and the taffy in the middle.
    fairway: outline(join(26, box(330, 100, 740, 560, 250), poly(fan(350, 380, -1, 290, 62, 180)), poly(fan(1050, 380, 1, 330, 62, 200)))),
    levels: [{ area: HUGE, z: 0 }, { area: upTo(1010), z: 44 }, { area: rect(1010, -900, 110, 3000), z: 44, to: 0, dir: 0 }],
    belts: [{ area: rect(440, 130, 500, 92), dir: 0, v: 160 }, { area: rect(440, 538, 520, 92), dir: 180, v: 120 }],
    water: [...outline(cut(box(480, 262, 440, 236, 80), box(300, 322, 800, 116, 0))), blob(1000, 236, 26, 30, 2)],
    rotors: [{ x: 610, y: 338, arms: 2, len: 54, w: 13, hub: 15, speed: 1 }, { x: 790, y: 422, arms: 2, len: 54, w: 13, hub: 15, speed: -1, phase: 0.35 }],
    tubes: [{ in: [920, 584], out: [1200, 300], dir: 0, depth: 34 }],
    bumpers: [[1210, 480, 16], [1250, 370, 16]], posts: [[420, 470, 13]],
  },
  23: {
    name: 'Gate Crasher', par: 4, world: 0, hint: 'Three locks. One perfect putt runs a green wave through all of them.',
    tee: [110, 330], cup: [1260, 610],
    // A key: a round bow with syrup in its eye, a long shaft with two collars, and two teeth.
    fairway: outline(join(22, disc(280, 330, 230), box(440, 268, 900, 124, 6), disc(725, 330, 104), disc(965, 330, 104), box(1040, 300, 110, 270, 14), box(1200, 300, 140, 390, 14))),
    levels: [{ area: HUGE, z: 0 }, { area: upTo(845), z: 40 }, { area: rect(845, -900, 88, 3000), z: 40, to: 0, dir: 0 }],
    water: [circle(280, 330, 96, 40)], bridges: [rect(178, 309, 204, 42)],
    gates: [{ a: [600, 268], b: [600, 392], period: 3, open: 0.42, phase: 0 }, { a: [822, 268], b: [822, 392], period: 3, open: 0.42, phase: -0.14 }, { a: [1170, 268], b: [1170, 392], period: 3, open: 0.42, phase: -0.36 }],
    blocks: [[[1262, 262], [1346, 262], [1346, 346]]],
    tubes: [{ in: [300, 160], out: [1095, 500], dir: 270, depth: 34 }],
    posts: [[725, 268, 13], [965, 392, 13]], sand: [rect(1200, 440, 140, 60)], bumpers: [[420, 440, 17], [420, 220, 17]],
  },
  26: {
    name: 'Triple Trampoline', par: 5, world: 1, hint: 'Up, up and over. Jelly climbs the steps, ramps go round.',
    tee: [130, 640], cup: [500, 175],
    fairway: outline(join(20, box(60, 540, 1130, 200, 70), box(860, 80, 330, 660, 70), box(390, 80, 800, 200, 70), box(400, 260, 500, 300, 10))),
    levels: [{ area: HUGE, z: 0 }, { area: rect(840, -900, 900, 3000), z: 38, ledge: true }, { area: rect(-900, -900, 3000, 1180), z: 76, ledge: true },
      { area: rect(710, 654, 130, 200), z: 38, to: 0, dir: 180 }, { area: rect(1102, 280, 200, 130), z: 76, to: 38, dir: 90 }],
    blocks: [bar(710, 648, 846, 648, 16), bar(1096, 274, 1096, 410, 16), bar(380, 272, 640, 272, 16)],
    water: [rect(400, 280, 440, 262), rect(670, 60, 96, 219)], bridges: [rect(656, 80, 124, 62)],
    springs: [{ x: 740, y: 592, r: 40, keep: true }, { x: 960, y: 400, r: 38, keep: true }, { x: 850, y: 200, r: 34, keep: true }],
    posts: [[330, 590, 16], [500, 690, 14]], bumpers: [[1030, 560, 18]], sand: [blob(1040, 170, 50, 36, 3)],
  },
  28: {
    name: 'Triple Truffle', par: 3, world: 1, hint: 'Every truffle has a hole in the top. The last one is the cup.',
    tee: [195, 300], cup: [620, 650],
    // A heart shaped box of chocolates.
    fairway: outline(join(20, disc(390, 300, 245), disc(850, 300, 245), poly([[175, 410], [390, 240], [620, 300], [850, 240], [1065, 410], [735, 800], [690, 842], [650, 860], [620, 864], [590, 860], [550, 842], [505, 800]]))),
    levels: [{ area: HUGE, z: 0 }, { area: rect(-900, -900, 1460, 1340), z: 66, ledge: true }, { area: rect(660, -900, 1400, 1340), z: 30 }, { area: rect(560, -900, 100, 1340), z: 66, to: 30, dir: 0 }, { area: rect(660, 440, 1400, 100), z: 30, to: 0, dir: 90 }],
    blocks: [bar(545, 440, 668, 440, 18), bar(660, 432, 660, 548, 18)],
    mounds: [{ x: 400, y: 290, r0: 30, r1: 126, a: 250 }, { x: 860, y: 290, r0: 30, r1: 126, a: 250 }, { x: 620, y: 650, r0: 36, r1: 118, a: 190 }],
    water: [footY(440, 92, 130, 548), blob(1010, 210, 40, 44, 2)],
    tubes: [{ in: [400, 290], out: [700, 200], dir: 29.4, depth: 34 }, { in: [860, 290], out: [775, 607], dir: 164.5, depth: 34 }],
    posts: [[500, 130, 15], [860, 480, 15]],
  },
  32: {
    name: 'Figure Skater', par: 3, world: 2, hint: 'Skate the eight, or cut across the stage.',
    tee: [150, 380], cup: [1210, 380],
    fairway: outline(join(60, disc(390, 380, 292), disc(970, 380, 292))),
    levels: [{ area: HUGE, z: 0 }, { area: upTo(620), z: 42 }, { area: rect(620, -900, 120, 3000), z: 42, to: 0, dir: 0 }],
    ice: [390, 970].flatMap(x => [40, 380].flatMap(y => outline(cut(poly(rect(x < 600 ? 210 : 740, y, 410, y < 100 ? 340 : 360)), disc(x, 380, 180))))),
    water: [390, 970].flatMap(x => [0, 180].map(a => [...arc(x, 380, 176, a, a + 180, 30), ...arc(x, 380, 118, a + 180, a, 30)])),
    bridges: [rect(205, 352, 84, 56), rect(491, 352, 84, 56), rect(785, 352, 84, 56), rect(1071, 352, 84, 56)],
    discs: [{ x: 390, y: 380, r: 108, speed: 1.8 }, { x: 970, y: 380, r: 108, speed: -1.8 }],
    sliders: [{ from: [650, 290], to: [650, 430], half: [0, 0], r: 15, period: 2.6 }, { from: [712, 470], to: [712, 330], half: [0, 0], r: 15, period: 2.6 }],
    tubes: [{ in: [440, 142], out: [872, 612], dir: 20, depth: 34 }],
    posts: [[300, 600, 14], [970, 610, 14], [900, 150, 14]],
  },
  33: {
    name: 'Avalanche', par: 4, world: 2, hint: 'Climb the mountain, shelf by shelf. Or catch the ski tow.',
    tee: [1080, 800], cup: [660, 110],
    fairway: outline(join(16, poly([[70, 870], [1230, 870], [1170, 690], [1080, 640], [1040, 500], [930, 420], [900, 290], [810, 210], [790, 60], [660, 30], [530, 60], [500, 200], [400, 280], [380, 420], [270, 500], [230, 640], [130, 700]]))),
    levels: [{ area: HUGE, z: 0 }, { area: rect(-900, 615, 3000, 115), z: 40, to: 0, dir: 90 }, { area: rect(-900, -900, 3000, 1515), z: 40 }, { area: rect(-900, 400, 3000, 115), z: 80, to: 40, dir: 90 }, { area: rect(-900, -900, 3000, 1300), z: 80 }, { area: rect(-900, 185, 3000, 115), z: 120, to: 80, dir: 90 }, { area: rect(-900, -900, 3000, 1085), z: 120 }],
    // The tow runs from the foot to the third shelf. Snow banks close every shelf but for one gap, now left, now right.
    belts: [{ area: rect(470, 330, 62, 420), dir: 270, v: 170 }],
    blocks: [bar(252, 614, 462, 614, 22), bar(540, 614, 950, 614, 22), bar(540, 400, 912, 400, 22)],
    sliders: [{ from: [320, 565], to: [960, 565], half: [0, 0], r: 24, period: 5.2, look: 'snowball' }, { from: [820, 350], to: [440, 350], half: [0, 0], r: 22, period: 4, look: 'snowball' }, { from: [560, 242], to: [760, 242], half: [0, 0], r: 18, period: 2.8, look: 'snowball' }],
    posts: [[760, 790, 15], [620, 760, 15], [300, 790, 15]], ice: [rect(540, 302, 500, 86)],
  },
}

// Ice and rivers end where the cake does.
for (const h of Object.values(SOUR)) for (const k of ['ice', 'water']) if (h[k]) h[k] = h[k].flatMap(a => { const f = depth(h.fairway), g = depth([a]); return outline((x, y) => Math.max(f(x, y) - 6, g(x, y))) })

/** All 36 holes as they would be. */
export const withSour = HOLES => HOLES.map((h, i) => (SOUR[i + 1] ? { draft: true, ...SOUR[i + 1] } : h))
