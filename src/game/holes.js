/*
 * Candyland Golf: two courses of 18 holes, the Sweet 18 and the much harder Sour 18.
 *
 * Coordinates are board units, x to the right and y down; directions are degrees
 * (0 right, 90 down, 180 left, 270 up). A third number on a corner rounds it.
 * `npm test` plays every hole and fails if one can't be finished within par.
 */
(function () {
  'use strict'

  const { rect, circle, blob, bar, arc, strip } = globalThis.GolfPhysics
  const shapes = globalThis.GolfOutlines // the winding fairways, and the pools that end at them

  /** A rectangle with every corner rounded. */
  const lane = (x, y, w, h, r = 34) => rect(x, y, w, h).map(p => [...p, r])

  /** A round bowl with a straight lane running into its left side. */
  function keyhole(cx, cy, r, x0, y0, y1) {
    const half = Math.asin((y1 - y0) / 2 / r)
    const out = [[x0, y1, 30], [x0, y0, 30]]
    for (let i = 0; i <= 44; i++) {
      const a = Math.PI + half + (i / 44) * (Math.PI * 2 - half * 2)
      out.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r])
    }
    return out
  }

  const wall = (x1, y1, x2, y2) => bar(x1, y1, x2, y2, 22)

  /**
   * Houses over the way: two solid sides, a passage that pushes a slow ball on, and blades `sail` in front of the door.
   * (x, y) is the middle of the front, `half` half the passage, `wide` half the house.
   */
  const mills = list => ({
    solids: list.flatMap(({ x, y, deep, half, wide, h }) => [{ poly: rect(x, y - wide, deep, wide - half), h }, { poly: rect(x, y + half, deep, wide - half), h }]),
    sails: list.map(({ x, y, sail, hub, len, w, speed, phase = 0 }) => ({ x: x - sail, y, dir: 0, hub, len, w, speed, phase })),
    boosts: list.map(({ x, y, deep, half }) => ({ area: rect(x, y - half, deep, half * 2), dir: 0, a: 220, hidden: true })),
  })

  /** A cannon and its carriage. (x, y) is the basket; the carriage stands in front of it, towards `to`. */
  function cannon(x, y, to, hang) {
    const l = Math.hypot(to[0] - x, to[1] - y), c = (to[0] - x) / l, s = (to[1] - y) / l
    return { cannons: [{ x, y, r: 24, to, hang }], carriage: { poly: rect(22, -24, 49, 48).map(([a, b]) => [x + a * c - b * s, y + a * s + b * c]), h: 40 } }
  }
  const gun = cannon(200, 450, [610, 400], 1.3)

  const HUGE = rect(-900, -900, 3600, 3000)
  const from = x => rect(x, -900, 3000, 3000), upTo = x => rect(-900, -900, x + 900, 3000)
  /** A ring as one polygon. Its seam runs along 0 degrees. */
  const ring = (x, y, r0, r1) => [...arc(x, y, r1, 0, 360, 72), ...arc(x, y, r0, 360, 0, 72)]
  const polar = (x, y, r, a) => [+(x + r * Math.cos((a * Math.PI) / 180)).toFixed(1), +(y + r * Math.sin((a * Math.PI) / 180)).toFixed(1)]
  /** Turns a point round a spot, in degrees. */
  const round = (x, y, a) => p => { const c = Math.cos((a * Math.PI) / 180), d = Math.sin((a * Math.PI) / 180); return [+(x + (p[0] - x) * c - (p[1] - y) * d).toFixed(1), +(y + (p[0] - x) * d + (p[1] - y) * c).toFixed(1), ...p.slice(2)] }

  /** Four blades and two walls over a passage; dir 0 or 180 is the way through. */
  const millTo = (x, y, dir, { deep, half, wide, h, sail, hub, len, w, speed, phase = 0 }) => {
    const s = dir ? -1 : 1, at = (a, b, d, e) => rect(Math.min(x + s * a, x + s * (a + d)), b, d, e)
    return { solids: [{ poly: at(0, y - wide, deep, wide - half), h }, { poly: at(0, y + half, deep, wide - half), h }], sails: [{ x: x - s * sail, y, dir, hub, len, w, speed, phase }], boosts: [{ area: at(0, y - half, deep, half * 2), dir, a: 220, hidden: true }] }
  }
  const sundaeMill = millTo(1010, 465, 180, { deep: 130, half: 32, wide: 74, h: 70, sail: 10, hub: 76, len: 72, w: 20, speed: 1.2 })
  /** A tier of the half cake with the fountain; it runs on behind the back rim. */
  const half = r => [...arc(500, 60, r, 0, 180, 60), [500 - r, -900], [500 + r, -900]]
  const BEAR = -40, turned = round(560, 300, BEAR)

  const HOLES = [
    // ── Lollipop Lawn ──
    {
      name: 'First Lick', par: 2, world: 0,
      hint: 'Straight through the gate.',
      tee: [170, 300], cup: [810, 300],
      fairway: [lane(90, 200, 820, 200, 50)],
      blocks: [rect(470, 200, 60, 58), rect(470, 342, 60, 58)],
    },
    {
      name: 'Candy Corner', par: 2, world: 0,
      hint: 'Bank it off the corner.',
      tee: [185, 470], cup: [790, 145],
      fairway: [[[120, 540, 30], [120, 200], [240, 80], [880, 80, 30], [880, 210, 30], [250, 210], [250, 540, 30]]],
    },
    {
      name: 'Gumball Pinball', par: 3, world: 0,
      hint: 'Up the lane, round the dome, and tumble home.',
      tee: [140, 487], cup: [165, 250],
      fairway: [[[80, 530, 26], [80, 70, 40], [680, 70], ...arc(680, 300, 230, -88, 88, 30), [680, 530]]],
      blocks: [bar(80, 444, 690, 444, 20), bar(230, 70, 230, 175, 20), bar(230, 325, 230, 444, 20)],
      // The lane and the dome lie flat, high up. Only the table between them falls, steeply, back to the cup.
      levels: [{ area: rect(-500, -500, 2000, 1600), z: 64 }, { area: rect(-500, -500, 750, 944), z: 0 }, { area: rect(250, -500, 430, 944), z: 64, to: 0, dir: 180 }],
      boosts: [{ area: rect(250, 70, 430, 364), dir: 180, a: 110, hidden: true }],
      bumpers: [[620, 170, 28, 'gumball'], [620, 330, 28, 'gumball'], [500, 250, 32, 'gumball'], [390, 150, 24, 'gumball'], [390, 350, 24, 'gumball']],
      posts: [[300, 205, 14]],
    },
    {
      name: 'Blue Razz River', par: 3, world: 0,
      hint: 'The river comes by three times. Its bridges get narrower.',
      tee: [130, 560], cup: [830, 110],
      fairway: shapes[4].fairway,
      water: shapes[4].water,
      bridges: [rect(410, 512, 100, 96), rect(454, 298, 104, 74), rect(500, 80, 112, 54)],
      levels: [{ area: HUGE, z: 0 }, { area: rect(-900, 178, 3000, 82), z: 30, to: 0, dir: 270 }, { area: rect(-900, 260, 3000, 2000), z: 30 }, { area: rect(-900, 406, 3000, 80), z: 60, to: 30, dir: 270 }, { area: rect(-900, 486, 3000, 2000), z: 60 }],
      tubes: [{ in: [655, 594], out: [680, 142], dir: 285, depth: 34 }],
      bumpers: [[735, 150, 14]], posts: [[330, 290, 14], [600, 575, 13]],
    },
    {
      name: 'Brown Sugar Beach', par: 3, world: 0,
      hint: 'Follow the grass through the sugar, or be brave and cut across.',
      tee: [150, 180], cup: [1010, 190],
      // A cookie shaped bay. The grass winds through it, sugar lies on both sides.
      fairway: shapes[5].fairway, sand: shapes[5].sand,
      mounds: [{ x: 458, y: 330, r0: 14, r1: 74, a: 130 }, { x: 726, y: 400, r0: 14, r1: 84, a: 130 }],
    },
    {
      name: 'The Gingerbread Mill', par: 3, world: 0,
      hint: 'Through the door between two blades, or round by the garden path.',
      tee: [140, 300], cup: [800, 250],
      fairway: [[[70, 540, 60], [70, 100, 110], [420, 100, 110], [420, 224], [600, 224], [600, 100, 110], [930, 100, 110], [930, 540, 60]]],
      ...mills([{ x: 430, y: 300, deep: 160, half: 34, wide: 76, h: 90, sail: 10, hub: 104, len: 100, w: 24, speed: 1.8 }]),
      blocks: [rect(430, 376, 160, 64)], // the hedge
      sand: [blob(505, 498, 60, 24, 2)],
      bumpers: [[300, 180, 22], [300, 420, 22], [750, 220, 16], [830, 210, 16], [790, 310, 16]],
      posts: [[690, 300, 16]],
    },

    // ── The Chocolate Works ──
    {
      name: 'Fondue Fountain', par: 3, world: 1,
      hint: 'Down three steps to the front. Every step opens on the other side.',
      tee: [500, 190], cup: [845, 235],
      // Half a cake: the fountain stands at the back, so no ball can hide behind it.
      fairway: shapes[7].fairway,
      levels: [{ area: half(300), z: 30, ledge: true }, { area: half(160), z: 60, ledge: true }],
      blocks: [strip(arc(500, 60, 160, 11, 20, 8), 18), strip(arc(500, 60, 160, 66, 169, 30), 18), strip(arc(500, 60, 300, 6, 22, 10), 18), strip(arc(500, 60, 300, 34, 100, 24), 18), strip(arc(500, 60, 300, 142, 174, 16), 18)],
      water: shapes[7].water,
      solids: [{ poly: circle(500, 128, 30), h: 95 }], bumpers: [[330, 420, 20], [610, 465, 18]],
      places: [{ name: 'fondue_fountain', x: 500, y: 128, as: 'fall' }],
    },
    {
      name: 'Licorice Pipes', par: 3, world: 1,
      hint: 'One pipe feeds the big swirl. The swirl feeds the cup.',
      tee: [150, 300], cup: [1050, 225],
      fairway: shapes[8].fairway,
      levels: [{ area: HUGE, z: 0 }, { area: upTo(400), z: 104 }, { area: rect(400, 50, 390, 400), z: 62 }],
      mounds: [{ x: 600, y: 250, r0: 18, r1: 160, a: -150 }],
      tubes: [
        { in: [310, 150], out: [500, 165], dir: 345, depth: 34 },
        { in: [310, 305], out: [910, 440], dir: 0, depth: 80 },
        { in: [310, 460], out: [480, 570], dir: 0, depth: 88 },
        { in: [600, 250], out: [905, 150], dir: 0, depth: 34 },
      ],
      blocks: [bar(860, 290, 1010, 290, 22)],
      posts: [[215, 215, 16], [215, 400, 16], [240, 305, 12], [660, 545, 14], [760, 595, 14], [1030, 430, 18], [990, 150, 13]],
    },
    {
      name: 'Cocoa Canyon', par: 4, world: 1,
      hint: 'Wind along the edge, or let the jelly throw you over.',
      tee: [130, 330], cup: [1290, 330],
      fairway: shapes[9].fairway,
      // Four mesas, each lower than the one before, with chocolate at the foot of every cliff.
      levels: [{ area: HUGE, z: 0 }, { area: upTo(1018), z: 24, ledge: true }, { area: upTo(693), z: 48, ledge: true }, { area: upTo(368), z: 72, ledge: true },
        { area: rect(368, 434, 120, 400), z: 72, to: 48, dir: 0 }, { area: rect(693, -200, 120, 452), z: 48, to: 24, dir: 0 }, { area: rect(1018, 434, 120, 400), z: 24, to: 0, dir: 0 }],
      blocks: [bar(362, 434, 488, 434, 18), bar(687, 252, 813, 252, 18), bar(1012, 434, 1138, 434, 18)],
      water: shapes[9].water,
      springs: [{ x: 318, y: 330, r: 36, keep: true }, { x: 645, y: 330, r: 34, keep: true }, { x: 970, y: 330, r: 32, keep: true }],
      posts: [[235, 500, 16], [575, 170, 16], [890, 480, 16], [1190, 230, 16], [1190, 430, 16]], sand: [blob(560, 545, 60, 30, 2), blob(870, 160, 60, 32, 4)],
    },
    {
      name: 'Bonbon Bowls', par: 3, world: 1,
      hint: 'Bowl to bowl to bowl. The last one has a whisk in it.',
      tee: [130, 560], cup: [1150, 500],
      fairway: shapes[10].fairway,
      water: shapes[10].water,
      blocks: [strip(arc(410, 480, 146, -34, -15, 8), 16), strip(arc(410, 480, 146, 9, 26, 8), 16), strip(arc(740, 240, 180, 38, 134, 26), 16), strip(arc(1090, 440, 220, 152, 172, 8), 16), strip(arc(1090, 440, 220, 193, 214, 8), 16)],
      bridges: [bar(530, 473, 896, 451, 58)],
      mounds: [{ x: 410, y: 480, r0: 14, r1: 132, a: -110 }, { x: 740, y: 240, r0: 16, r1: 164, a: -125 }, { x: 1090, y: 440, r0: 18, r1: 204, a: -125 }],
      posts: [[740, 262, 22], [1200, 400, 14], [1010, 540, 14]],
      rotors: [{ x: 1062, y: 335, arms: 3, len: 58, w: 12, hub: 16, speed: 1.3 }],
    },
    {
      name: 'The Cocoa Water Mill', par: 4, world: 1,
      hint: 'Ride the wheel and the flume floats you home. Or walk the garden.',
      tee: [150, 620], cup: [1330, 160],
      fairway: shapes[11].fairway,
      water: shapes[11].water,
      bridges: [rect(992, 408, 118, 56), rect(992, 165, 118, 70)], belts: [{ area: rect(610, 165, 382, 70), dir: 0, v: 170 }, { area: rect(1110, 165, 50, 70), dir: 0, v: 170 }],
      blocks: [bar(400, 60, 400, 165, 24), bar(400, 235, 400, 437, 24), bar(585, 60, 585, 165, 24), bar(585, 235, 585, 437, 24), bar(388, 425, 597, 425, 24), bar(597, 247, 1000, 247, 22), bar(200, 400, 388, 400, 22)],
      levels: [{ area: rect(400, 425, 185, 400), z: 0, to: 60, dir: 0 }, { area: from(1170), z: 26 }, { area: rect(585, -900, 585, 3000), z: 60, ledge: true }],
      wheels: [{ x: 492.5, y: 200, r: 96, axle: 29, buckets: 6, speed: 1.1, dock: 70, from: [400, 200], to: [600, 200], out: 150 }],
      solids: [{ poly: rect(610, 92, 120, 62), h: 80 }], places: [{ name: 'wheel_house', x: 670, y: 123 }],
      bumpers: [[720, 330, 20], [900, 330, 20], [1290, 330, 20]], posts: [[250, 300, 16], [760, 460, 16], [1240, 220, 14]],
    },
    {
      name: 'Hungry Gummy Bear', par: 4, world: 1,
      hint: 'Get swallowed and he spits you home. Or tiptoe past the cubs.',
      tee: [150, 650], cup: [1180, 640],
      fairway: shapes[12].fairway,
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

    // ── Frostbite Pop ──
    {
      name: 'Sherbet Slide', par: 3, world: 2,
      hint: 'One push and hold on. The low line hides a pipe.',
      tee: [130, 150], cup: [1560, 575],
      fairway: shapes[13].fairway,
      levels: [{ area: HUGE, z: 0 }, { area: upTo(230), z: 215 }, { area: rect(230, -900, 1150, 3000), z: 215, to: 0, dir: 0 }],
      ice: shapes[13].ice, sliders: [{ from: [617, 345], to: [583, 405], half: [0, 0], r: 14, period: 2.4 }, { from: [918, 277], to: [972, 323], half: [0, 0], r: 14, period: 2 }],
      mounds: [{ x: 1545, y: 452, r0: 14, r1: 84, a: 150 }], posts: [[1500, 420, 13], [1590, 470, 13]],
      tubes: [{ in: [700, 474], out: [1475, 535], dir: 350, depth: 34 }],
    },
    {
      name: 'Zig Zag Zing', par: 5, world: 2,
      hint: 'Bank it off the flat ends. Every leg has a new trick.',
      tee: [146, 560], cup: [1118, 570],
      // A lightning bolt. Its corners are cut flat, so a ball that runs down the middle of a leg bounces into the next.
      fairway: shapes[14].fairway,
      // Legs one and two lie high up. The third runs down to the last.
      levels: [{ area: HUGE, z: 0 }, { area: [[-900, -900], [626, -900], [626, 395], [804, 485], [804, 2000], [-900, 2000]], z: 44 }, { area: [[626, 395], [804, 485], [866.6, 360], [688.6, 270]], z: 44, to: 0, dir: -63.4 }],
      sliders: [{ from: [215, 345], to: [300, 375], half: [13, 13], r: 0, period: 2.8 }],
      gates: [{ a: [430, 391], b: [580, 329], period: 2.8, open: 0.6 }],
      rotors: [{ x: 826, y: 218, arms: 2, len: 50, w: 12, hub: 14, speed: 1.2 }],
      tubes: [{ in: [630, 625], out: [938, 348], dir: 0, depth: 34 }],
      bumpers: [[975, 310, 15], [1050, 400, 15]], water: shapes[14].water,
    },
    {
      name: 'The Cuckoo Clock', par: 3, world: 2,
      hint: 'Past the pendulum, between the hands, to one o’clock.',
      tee: [275, 495], cup: [582, 167],
      // The outline is the clock's own house: roof, eaves and all.
      fairway: [[[500, 40, 20], [870, 225, 14], [800, 255, 14], [800, 550, 30], [200, 550, 30], [200, 255, 14], [130, 225, 14]]],
      rotors: [
        { x: 500, y: 310, arms: 1, len: 158, w: 14, hub: 20, speed: 2.2, look: 'hand' },
        { x: 500, y: 310, arms: 1, len: 100, w: 20, hub: 20, speed: 0.9, phase: 2, look: 'hand' },
      ],
      sliders: [{ from: [400, 522], to: [600, 522], half: [0, 0], r: 18, period: 1.9, look: 'bob' }],
      // A candy for every hour, bigger at the quarters. One o'clock is the cup, with gumdrops at twelve and two.
      bumpers: [[500, 124, 16], [661, 217, 16], [600, 110, 18], [548, 108, 14]],
      // Six o'clock is a small one, clear of the pendulum.
      posts: [0, 1, 2, 4, 5, 6, 7, 8].map(i => [500 + Math.cos(i * Math.PI / 6) * 186, 310 + Math.sin(i * Math.PI / 6) * 186, i % 3 ? 9 : 14]).concat([[500, 489, 9]]),
    },
    {
      name: 'Ski Jump', par: 3, world: 2,
      hint: 'Down the slalom, onto the big jelly, over the gorge.',
      tee: [130, 190], cup: [655, 590],
      fairway: shapes[16].fairway,
      levels: [{ area: HUGE, z: 0 }, { area: rect(860, -900, 700, 1350), z: 40 }, { area: rect(1040, 424, 460, 118), z: 40, to: 0, dir: 90 }, { area: rect(-900, -900, 1760, 1350), z: 80, ledge: true }, { area: rect(-900, -900, 1130, 1350), z: 170 }, { area: rect(230, -900, 420, 1350), z: 170, to: 80, dir: 0 }],
      posts: [[300, 150, 11], [300, 215, 11], [420, 190, 11], [420, 255, 11], [540, 145, 11], [540, 210, 11], [1160, 130, 12], [820, 590, 14], [820, 690, 14]],
      springs: [{ x: 775, y: 190, r: 50, keep: true }], tubes: [{ in: [690, 275], out: [1060, 380], dir: 0, depth: 34 }, { in: [1255, 190], out: [1040, 582], dir: 140, depth: 34 }],
      ice: shapes[16].ice, sand: [blob(985, 600, 34, 36, 3)],
      water: shapes[16].water,
    },
    {
      name: 'Swirly Maze', par: 3, world: 2,
      hint: 'Three rings, three ways in: the door, the ice or the long way round.',
      tee: [120, 380], cup: [660, 380],
      fairway: shapes[17].fairway,
      // Each ring lies a step lower. Straight on: a door that opens and shuts. Down: a wide gap. Up: over the ice, past a pipe to the middle.
      levels: [{ area: HUGE, z: 0 }, { area: ring(660, 380, 126, 228), z: 28, ledge: true, round: [660, 380, 126, 228] }, { area: ring(660, 380, 228, 900), z: 56, ledge: true, round: [660, 380, 228, 900] }],
      blocks: [strip(arc(660, 380, 228, 133, 170, 14), 20), strip(arc(660, 380, 228, 190, 316, 40), 20), strip(arc(660, 380, 228, 346, 462, 36), 20),
        strip(arc(660, 380, 126, 46, 192, 34), 18), strip(arc(660, 380, 126, 224, 372, 34), 18), bar(...polar(660, 380, 138, 64), ...polar(660, 380, 217, 64), 18)],
      gates: [{ a: polar(660, 380, 228, 190), b: polar(660, 380, 228, 170), period: 2.6, open: 0.45 }, { a: polar(660, 380, 136, 0), b: polar(660, 380, 218, 0), period: 2.4, open: 0.5, phase: 0.4 }],
      tubes: [{ in: polar(660, 380, 282, 256), out: [690, 306], dir: 155, depth: 34 }], ice: shapes[17].ice,
      discs: [{ x: 800, y: 622, r: 44, speed: 1.6 }], bumpers: [[912, 500, 18]], posts: [[610, 430, 11], [715, 340, 11]],
    },
    {
      name: 'Grand Slam Sundae', par: 6, world: 2,
      hint: 'Everything you have learned. Then the funnel.',
      tee: [130, 150], cup: [1230, 825],
      fairway: shapes[18].fairway,
      // Down from the top scoop, along the middle, and down once more.
      levels: [{ area: HUGE, z: 0 }, { area: rect(-900, -900, 1100, 1200), z: 120 }, { area: rect(200, -900, 220, 1200), z: 120, to: 50, dir: 0 }, { area: rect(420, -900, 1500, 1520), z: 50 }, { area: rect(-900, 300, 1320, 320), z: 50 }, { area: rect(60, 560, 260, 130), z: 50, to: 0, dir: 90 }],
      loops: [{ x: 560, y: 150, dir: 0, r: 56, w: 64 }], blocks: [rect(500, 60, 120, 56), rect(500, 184, 120, 56)],
      discs: [{ x: 830, y: 150, r: 62, speed: 1.8 }],
      ...sundaeMill, places: [{ name: 'mill_house_2', x: 1010, y: 465, dir: 180, cover: [0, -38, 130, 38] }],
      water: shapes[18].water, drawbridges: [{ area: rect(500, 427, 170, 76), dir: 180, period: 5, open: 0.55, phase: 0 }],
      cannons: [{ x: 1350, y: 130, r: 24, to: [360, 465], hang: 2 }],
      springs: [{ x: 420, y: 800, r: 28, keep: true }], sand: [rect(505, 700, 90, 200)], bumpers: [[720, 755, 18], [780, 835, 18], [850, 770, 18]],
      mounds: [{ x: 1230, y: 825, r0: 16, r1: 195, a: -190 }],
      rotors: [{ x: 1170, y: 465, arms: 2, len: 56, w: 12, hub: 15, speed: 1.2 }],
    },

    // ════ The Sour 18 ════

    // ── Lollipop Lawn ──
    {
      name: 'Spin Cycle', par: 3, world: 0,
      hint: 'Three lollipops, turning like gears. Let them hand you on.',
      tee: [110, 590], cup: [1330, 300],
      fairway: shapes[19].fairway,
      levels: [{ area: HUGE, z: 0 }, { area: upTo(835), z: 38 }, { area: rect(835, -900, 100, 3000), z: 38, to: 0, dir: 0 }, { area: upTo(465), z: 76 }, { area: rect(465, -900, 100, 3000), z: 76, to: 38, dir: 0 }],
      discs: [{ x: 330, y: 440, r: 122, speed: 1.9 }, { x: 700, y: 280, r: 122, speed: -1.9 }, { x: 1070, y: 440, r: 122, speed: 1.9 }],
      tubes: [{ in: [806, 84], out: [1280, 262], dir: 75, depth: 34 }],
      water: shapes[19].water,
      posts: [[1245, 352, 14]],
    },
    {
      name: 'Lollipop Swirl', par: 3, world: 0,
      hint: 'Follow the swirl, or let the jelly throw you in.',
      tee: [140, 300], cup: [620, 300],
      fairway: [keyhole(620, 300, 235, 80, 245, 355)],
      blocks: [strip([...arc(620, 300, t => 235 - 72 * t, 193.5, 146, 8), ...arc(620, 300, t => 163 - 76 * t, 145, -196, 60)], 18)],
      springs: [{ x: 300, y: 300, r: 32, keep: true }],
      bumpers: [[620, 251, 18], [662, 324, 18], [578, 324, 18]],
    },
    {
      name: 'Loop de Lick', par: 4, world: 0,
      hint: 'All aboard! Drop, loop, bend, loop. Keep your hands inside.',
      tee: [120, 130], cup: [1110, 760],
      fairway: shapes[21].fairway,
      // The station stands high. One steep drop, then a bend, a hump, and down to the green.
      levels: [{ area: HUGE, z: 0 }, { area: rect(-900, -900, 3000, 1540), z: 42 }, { area: rect(60, 600, 260, 110), z: 42, to: 0, dir: 90 }, { area: rect(-900, -900, 1160, 1283), z: 150 }, { area: rect(260, -900, 260, 1283), z: 150, to: 42, dir: 0 }, { area: rect(330, 350, 190, 40), z: 42 },
        { area: rect(880, 376, 120, 244), z: 72, to: 42, dir: 0 }, { area: rect(760, 376, 120, 244), z: 72, to: 42, dir: 180 }],
      loops: [{ x: 680, y: 130, dir: 0, r: 60, w: 64 }, { x: 500, y: 490, dir: 180, r: 56, w: 64 }],
      blocks: [rect(620, 40, 120, 56), rect(620, 164, 120, 56), rect(440, 524, 120, 60)], sand: [rect(440, 414, 120, 42)],
      tubes: [{ in: [1238, 330], out: [860, 775], dir: 75, depth: 34 }],
      solids: [{ poly: rect(70, 222, 128, 90), h: 60 }], places: [{ name: 'station', x: 134, y: 267 }],
      bumpers: [[560, 765, 17], [680, 835, 17]], posts: [[1170, 740, 14]],
    },
    {
      name: 'Taffy Pull', par: 4, world: 0,
      hint: 'Ride the taffy over the top, or slip between the hooks.',
      tee: [130, 380], cup: [1300, 440],
      // A wrapped sweet: two twisted ends and the taffy in the middle.
      fairway: shapes[22].fairway,
      levels: [{ area: HUGE, z: 0 }, { area: upTo(1010), z: 44 }, { area: rect(1010, -900, 110, 3000), z: 44, to: 0, dir: 0 }],
      belts: [{ area: rect(440, 130, 500, 92), dir: 0, v: 160 }, { area: rect(440, 538, 520, 92), dir: 180, v: 120 }],
      water: shapes[22].water,
      rotors: [{ x: 610, y: 338, arms: 2, len: 54, w: 13, hub: 15, speed: 1 }, { x: 790, y: 422, arms: 2, len: 54, w: 13, hub: 15, speed: -1, phase: 0.35 }],
      tubes: [{ in: [920, 584], out: [1200, 300], dir: 0, depth: 34 }],
      bumpers: [[1210, 480, 16], [1250, 370, 16]], posts: [[420, 470, 13]],
    },
    {
      name: 'Gate Crasher', par: 4, world: 0,
      hint: 'Three locks. One perfect putt runs a green wave through all of them.',
      tee: [110, 330], cup: [1260, 610],
      // A key: a round bow with syrup in its eye, a long shaft with two collars, and two teeth.
      fairway: shapes[23].fairway,
      levels: [{ area: HUGE, z: 0 }, { area: upTo(845), z: 40 }, { area: rect(845, -900, 88, 3000), z: 40, to: 0, dir: 0 }],
      water: shapes[23].water, bridges: [rect(178, 309, 204, 42)],
      gates: [{ a: [600, 268], b: [600, 392], period: 3, open: 0.42, phase: 0 }, { a: [822, 268], b: [822, 392], period: 3, open: 0.42, phase: -0.14 }, { a: [1170, 268], b: [1170, 392], period: 3, open: 0.42, phase: -0.36 }],
      blocks: [[[1262, 262], [1346, 262], [1346, 346]]],
      tubes: [{ in: [300, 160], out: [1095, 500], dir: 270, depth: 34 }],
      posts: [[725, 268, 13], [965, 392, 13]], sand: [rect(1200, 440, 140, 60)], bumpers: [[420, 440, 17], [420, 220, 17]],
    },
    {
      name: 'The Merry-Go-Round', par: 3, world: 0,
      hint: 'Aim for where the cup is going to be.',
      tee: [288, 300], cup: [612, 300],
      // Scalloped all the way round, like the canopy.
      fairway: [Array.from({ length: 120 }, (_, i) => { const a = (i / 120) * Math.PI * 2, r = 238 + 26 * Math.abs(Math.sin(a * 5 + Math.PI / 2)); return [500 + Math.cos(a) * r, 300 + Math.sin(a) * r] })],
      ride: { x: 500, y: 300, r: 165, speed: 0.5, cup: { d: 112, a: 0 }, column: 26, riders: [50, 110, 180, 250, 310].map(a => ({ a, d: 145, r: 13 })) },
    },

    // ── The Chocolate Works ──
    {
      name: 'Box of Chocolates', par: 4, world: 1,
      hint: 'Every chocolate has a different filling.',
      tee: [170, 175], cup: [825, 415],
      fairway: [lane(75, 65, 850, 470, 26)],
      blocks: [
        wall(287, 65, 287, 125), wall(287, 215, 287, 385), wall(287, 475, 287, 535),
        wall(500, 65, 500, 195), wall(500, 285, 500, 330), wall(500, 420, 500, 535),
        wall(713, 65, 713, 125), wall(713, 215, 713, 440),
        wall(75, 300, 130, 300), wall(220, 300, 340, 300), wall(430, 300, 780, 300), wall(870, 300, 925, 300),
      ],
      bumpers: [[360, 235, 20], [430, 130, 20], [790, 350, 18]],
      sand: [blob(180, 445, 70, 45, 2), rect(735, 490, 115, 45)],
      discs: [{ x: 393, y: 418, r: 78, speed: 2 }],
      springs: [{ x: 600, y: 185, r: 28, keep: true }],
      rotors: [{ x: 606, y: 420, arms: 3, len: 66, w: 12, hub: 16, speed: 2.6 }],
      belts: [{ area: rect(735, 110, 180, 120), dir: 90, v: 130 }],
    },
    {
      name: 'Triple Trampoline', par: 5, world: 1,
      hint: 'Up, up and over. Jelly climbs the steps, ramps go round.',
      tee: [130, 640], cup: [500, 175],
      fairway: shapes[26].fairway,
      levels: [{ area: HUGE, z: 0 }, { area: rect(840, -900, 900, 3000), z: 38, ledge: true }, { area: rect(-900, -900, 3000, 1180), z: 76, ledge: true },
        { area: rect(710, 654, 130, 200), z: 38, to: 0, dir: 180 }, { area: rect(1102, 280, 200, 130), z: 76, to: 38, dir: 90 }],
      blocks: [bar(710, 648, 846, 648, 16), bar(1096, 274, 1096, 410, 16), bar(380, 272, 640, 272, 16)],
      water: shapes[26].water, bridges: [rect(656, 80, 124, 62)],
      springs: [{ x: 740, y: 592, r: 40, keep: true }, { x: 960, y: 400, r: 38, keep: true }, { x: 850, y: 200, r: 34, keep: true }],
      posts: [[330, 590, 16], [500, 690, 14]], bumpers: [[1030, 560, 18]], sand: [blob(1040, 170, 50, 36, 3)],
    },
    {
      name: 'The Candy Express', par: 3, world: 1,
      hint: 'Look both ways before you cross.',
      tee: [200, 440], cup: [600, 300],
      fairway: [lane(65, 55, 870, 490, 240)],
      trains: [{ track: { x: 540, y: 300, w: 300, h: 170, r: 150 }, count: 2, cars: 2, gap: 4, speed: 200 }],
      solids: [{ poly: rect(70, 250, 128, 90), h: 60 }],
      bumpers: [[550, 300, 16], [578, 250, 16], [578, 350, 16], [645, 268, 16], [645, 332, 16]],
      posts: [[815, 105, 16], [815, 495, 16]],
    },
    {
      name: 'Triple Truffle', par: 3, world: 1,
      hint: 'Every truffle has a hole in the top. The last one is the cup.',
      tee: [195, 300], cup: [620, 650],
      // A heart shaped box of chocolates.
      fairway: shapes[28].fairway,
      levels: [{ area: HUGE, z: 0 }, { area: rect(-900, -900, 1460, 1340), z: 66, ledge: true }, { area: rect(660, -900, 1400, 1340), z: 30 }, { area: rect(560, -900, 100, 1340), z: 66, to: 30, dir: 0 }, { area: rect(660, 440, 1400, 100), z: 30, to: 0, dir: 90 }],
      blocks: [bar(545, 440, 668, 440, 18), bar(660, 432, 660, 548, 18)],
      mounds: [{ x: 400, y: 290, r0: 30, r1: 126, a: 250 }, { x: 860, y: 290, r0: 30, r1: 126, a: 250 }, { x: 620, y: 650, r0: 36, r1: 118, a: 190 }],
      water: shapes[28].water,
      tubes: [{ in: [400, 290], out: [700, 200], dir: 29.4, depth: 34 }, { in: [860, 290], out: [775, 607], dir: 164.5, depth: 34 }],
      posts: [[500, 130, 15], [860, 480, 15]],
    },
    {
      name: 'Pipe Dream', par: 3, world: 1,
      hint: 'Five pipes down. One of them is mean.',
      tee: [140, 300], cup: [860, 300],
      fairway: [lane(70, 80, 250, 440, 40), lane(385, 80, 230, 190, 36), lane(385, 330, 230, 190, 36), lane(680, 140, 250, 320, 40)],
      tubes: [
        { in: [270, 130], out: [425, 225], dir: 0 },
        { in: [270, 470], out: [425, 375], dir: 0 },
        { in: [570, 125], out: [735, 210], dir: 20 },
        { in: [570, 475], out: [735, 390], dir: 340 },
        { in: [570, 375], out: [735, 300], dir: 0 },
      ],
      levels: [{ area: rect(-500, -500, 852, 1600), z: 42 }, { area: rect(648, -500, 1000, 1600), z: -42 }],
      posts: [[205, 300, 24], [500, 175, 17], [500, 425, 17], [800, 300, 18]],
    },
    {
      name: 'Death by Chocolate', par: 5, world: 1,
      hint: 'Loop, belt, gate, jelly. Deep breath.',
      tee: [130, 475], cup: [850, 125],
      fairway: [[[65, 540, 30], [840, 540], [935, 445], [935, 325], [840, 232], [205, 232], [205, 192], [935, 192, 40], [935, 58, 40], [160, 58], [65, 153], [65, 270], [160, 365], [800, 365], [800, 410], [65, 410, 30]]],
      loops: [{ x: 420, y: 475, dir: 0, r: 54, w: 64 }],
      blocks: [rect(355, 410, 130, 32), rect(355, 508, 130, 32)],
      belts: [{ area: rect(520, 232, 170, 133), dir: 0, v: 130 }],
      gates: [{ a: [330, 244], b: [330, 353], period: 2.4, open: 0.55 }],
      springs: [{ x: 368, y: 92, r: 31 }, { x: 368, y: 158, r: 31 }],
      water: [rect(408, 58, 92, 134)],
      posts: [[720, 125, 18]],
    },

    // ── Frostbite Pop ──
    {
      name: 'Curling Club', par: 3, world: 2,
      hint: 'Curl round the stones, or knock them out of the way.',
      tee: [130, 300], cup: [770, 300],
      fairway: [lane(70, 170, 860, 260, 126)],
      ice: [[[210, 170], ...arc(804, 296, 126, 270, 360, 10), ...arc(804, 304, 126, 0, 90, 10), [210, 430]]],
      // Six round the cup and three on guard.
      stones: [...[180, 240, 300, 0, 60, 120].map(a => [Math.round(770 + 62 * Math.cos(a * Math.PI / 180)), Math.round(300 + 62 * Math.sin(a * Math.PI / 180))]), [640, 245], [625, 300], [640, 355]].map(([x, y]) => ({ x, y, r: 20 })),
    },
    {
      name: 'Figure Skater', par: 3, world: 2,
      hint: 'Skate the eight, or cut across the stage.',
      tee: [150, 380], cup: [1210, 380],
      fairway: shapes[32].fairway,
      levels: [{ area: HUGE, z: 0 }, { area: upTo(620), z: 42 }, { area: rect(620, -900, 120, 3000), z: 42, to: 0, dir: 0 }],
      ice: shapes[32].ice,
      water: shapes[32].water,
      bridges: [rect(205, 352, 84, 56), rect(491, 352, 84, 56), rect(785, 352, 84, 56), rect(1071, 352, 84, 56)],
      discs: [{ x: 390, y: 380, r: 108, speed: 1.8 }, { x: 970, y: 380, r: 108, speed: -1.8 }],
      sliders: [{ from: [650, 290], to: [650, 430], half: [0, 0], r: 15, period: 2.6 }, { from: [712, 470], to: [712, 330], half: [0, 0], r: 15, period: 2.6 }],
      tubes: [{ in: [440, 142], out: [872, 612], dir: 20, depth: 34 }],
      posts: [[300, 600, 14], [970, 610, 14], [900, 150, 14]],
    },
    {
      name: 'Avalanche', par: 4, world: 2,
      hint: 'Climb the mountain, shelf by shelf. Or catch the ski tow.',
      tee: [1080, 800], cup: [660, 110],
      fairway: shapes[33].fairway,
      levels: [{ area: HUGE, z: 0 }, { area: rect(-900, 615, 3000, 115), z: 40, to: 0, dir: 90 }, { area: rect(-900, -900, 3000, 1515), z: 40 }, { area: rect(-900, 400, 3000, 115), z: 80, to: 40, dir: 90 }, { area: rect(-900, -900, 3000, 1300), z: 80 }, { area: rect(-900, 185, 3000, 115), z: 120, to: 80, dir: 90 }, { area: rect(-900, -900, 3000, 1085), z: 120 }],
      // The tow runs from the foot to the third shelf. Snow banks close every shelf but for one gap, now left, now right.
      belts: [{ area: rect(470, 330, 62, 420), dir: 270, v: 170 }],
      blocks: [bar(252, 614, 462, 614, 22), bar(540, 614, 950, 614, 22), bar(540, 400, 912, 400, 22)],
      sliders: [{ from: [320, 565], to: [960, 565], half: [0, 0], r: 24, period: 5.2, look: 'snowball' }, { from: [820, 350], to: [440, 350], half: [0, 0], r: 22, period: 4, look: 'snowball' }, { from: [560, 242], to: [760, 242], half: [0, 0], r: 18, period: 2.8, look: 'snowball' }],
      posts: [[760, 790, 15], [620, 760, 15], [300, 790, 15]], ice: shapes[33].ice,
    },
    {
      name: 'Plinko Peak', par: 3, world: 2,
      hint: 'Let go at the top and watch it tumble.',
      tee: [140, 300], cup: [865, 208],
      fairway: [[[75, 205, 60], [230, 205, 30], [560, 65, 40], [925, 65, 30], [925, 535, 30], [560, 535, 40], [230, 395, 30], [75, 395, 60]]],
      levels: [{ area: rect(-500, -500, 720, 1600), z: 80 }, { area: rect(220, -500, 500, 1600), z: 80, to: 0, dir: 0 }],
      blocks: [162, 254, 346, 438].map(y => bar(790, y, 925, y, 18)),
      // Five rows of pegs, wherever the mountain is wide enough.
      posts: [0, 1, 2, 3, 4].flatMap(c => Array.from({ length: c % 2 ? 4 : 5 }, (_, r) => [285 + c * 92, (c % 2 ? 162 : 116) + r * 92, 13]))
        .filter(([x, y]) => Math.abs(y - 300) < 67 + (Math.min(x, 560) - 230) * 0.424),
      sand: [rect(800, 356, 125, 72)],
      springs: [{ x: 870, y: 487, r: 26, keep: true }],
      water: [blob(880, 112, 34, 26, 3)],
    },
    {
      name: 'Gingerbread Village', par: 3, world: 2,
      hint: 'Three mills: slow, middling and fast. The fast one knows a short cut.',
      tee: [140, 300], cup: [860, 455],
      fairway: [[[65, 215, 40], [250, 65, 40], [830, 65, 40], [935, 190, 40], [935, 535, 60], [250, 535, 40], [65, 385, 40]]],
      ...mills([145, 300, 455].map((y, i) => ({ x: 420, y, deep: 130, half: 32, wide: 74, h: 70, sail: 10, hub: 76, len: 72, w: 20, speed: [0.8, 1.15, 1.7][i], phase: i * 0.4 }))),
      blocks: [bar(550, 222, 770, 222, 16), bar(550, 378, 770, 378, 16)],
      sand: [blob(660, 145, 70, 40, 3)],
      ice: [rect(550, 232, 220, 136)],
      bumpers: [[850, 300, 24], [800, 425, 18], [800, 488, 18], [888, 408, 18]],
      posts: [[285, 210, 16], [285, 390, 16]],
    },
    {
      name: 'Candy Castle', par: 5, world: 2,
      hint: 'Wait for the drawbridge, or climb into the cannon.',
      tee: [140, 140], cup: [745, 300],
      fairway: [lane(65, 55, 870, 490, 44)],
      water: [rect(360, 85, 70, 430), rect(360, 85, 530, 60), rect(360, 455, 530, 60)],
      blocks: [
        bar(446, 160, 446, 250, 28), bar(446, 350, 446, 440, 28), bar(446, 160, 876, 160, 28), bar(446, 440, 876, 440, 28), bar(876, 160, 876, 440, 28),
        strip(arc(745, 300, 84, 215, 505, 30), 18),
      ],
      solids: [...[[446, 160], [446, 440], [876, 160], [876, 440]].map(p => ({ poly: circle(...p, 40), h: 100 })), gun.carriage],
      drawbridges: [{ area: rect(352, 262, 94, 76), dir: 0, period: 7, open: 0.5 }],
      cannons: gun.cannons,
      rotors: [{ x: 560, y: 300, arms: 2, len: 80, w: 13, hub: 16, speed: 1.6 }],
      bumpers: [[640, 240, 14], [640, 360, 14]],
      sand: [blob(230, 300, 60, 40, 3)],
    },

  ]

  const par = list => list.reduce((s, h) => s + h.par, 0)
  const COURSES = [
    { key: 'sweet', name: 'The Sweet 18', note: 'Easygoing', from: 0, to: 18 },
    { key: 'sour', name: 'The Sour 18', note: 'Tricky', from: 18, to: 36 },
  ].map(c => ({ ...c, par: par(HOLES.slice(c.from, c.to)) }))

  globalThis.GolfHoles = {
    HOLES, COURSES,
    WORLDS: ['Lollipop Lawn', 'The Chocolate Works', 'Frostbite Pop'],
  }
})()
