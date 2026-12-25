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
  const gun = cannon(150, 690, [900, 290], 1.7)
  const TOWERS = [[576, 200], [576, 680], [1290, 200], [1290, 680]]

  /** A house of the gingerbread village, the size of its model. (x, y) is the middle of the front; the door leads towards dir, 0 or 90. */
  const house = (x, y, speed, phase, tint, dir = 0) => {
    const turn = p => (dir ? p.map(([a, b]) => [x - b, y + a]) : p.map(([a, b]) => [x + a, y + b]))
    return {
      solids: [{ poly: turn(rect(0, -74, 130, 42)), h: 70 }, { poly: turn(rect(0, 32, 130, 42)), h: 70 }],
      sails: [{ x: dir ? x : x - 10, y: dir ? y - 10 : y, dir, hub: 76, len: 72, w: 20, speed, phase }],
      boosts: [{ area: turn(rect(0, -32, 130, 64)), dir, a: 220, hidden: true }],
      places: [{ name: 'mill_house_2', x, y, dir, tint, cover: [0, -38, 130, 38] }],
    }
  }
  const merge = (...l) => l.reduce((a, b) => { for (const k in b) a[k] = [...(a[k] || []), ...b[k]]; return a }, {})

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
      hint: 'Pull the plunger and let it rattle. The table brings you home.',
      tee: [140, 487], cup: [125, 120],
      fairway: [[[80, 530, 26], [80, 70, 40], [680, 70], ...arc(680, 300, 230, -88, 88, 30), [680, 530]]],
      // A bar off the dome throws the ball in among the gumballs, and two slings at the bottom lead it out.
      blocks: [bar(80, 444, 690, 444, 20), bar(680, 56, 600, 116, 20), bar(350, 58, 230, 185, 20), bar(350, 440, 230, 315, 20)],
      // The lane and the dome lie flat, high up. Only the table between them falls, steeply, back to the cup.
      levels: [{ area: rect(-500, -500, 2000, 1600), z: 64 }, { area: rect(-500, -500, 750, 944), z: 0 }, { area: rect(250, -500, 430, 944), z: 64, to: 0, dir: 180 }],
      // About five times what the tilt alone would do, a push off the dome, and the plunger in the lane.
      boosts: [{ area: rect(250, 70, 430, 364), dir: 180, a: 700, hidden: true }, { area: rect(680, 40, 240, 380), dir: 180, a: 260, hidden: true, arrows: true }, { area: rect(200, 455, 300, 75), dir: 0, a: 1000, hidden: true }],
      pinball: true, kick: 400,
      bumpers: [[610, 190, 26], [610, 285, 26], [610, 376, 24], [510, 140, 24], [515, 230, 26], [510, 320, 26], [410, 115, 22], [410, 250, 30], [410, 385, 22]].map(b => [...b, 'gumball']),
    },
    {
      name: 'Blue Razz River', par: 3, world: 0,
      hint: 'Take the liquorice ferry round the bends, or thread the mints to the tunnel.',
      tee: [130, 560], cup: [830, 110],
      fairway: shapes[4].fairway,
      water: shapes[4].water,
      bridges: [rect(410, 504, 100, 108), rect(500, 72, 112, 76)], belts: [{ area: rect(300, 272, 400, 126), dir: 180, v: 210 }],
      levels: [{ area: HUGE, z: 0 }, { area: rect(-900, 178, 3000, 82), z: 30, to: 0, dir: 270 }, { area: rect(-900, 260, 3000, 2000), z: 30 }, { area: rect(-900, 406, 3000, 80), z: 60, to: 30, dir: 270 }, { area: rect(-900, 486, 3000, 2000), z: 60 }],
      tubes: [{ in: [668, 590], out: [680, 142], dir: 285, depth: 48 }],
      bumpers: [[735, 150, 14]], posts: [[606, 548, 12], [606, 616, 12]],
    },
    {
      name: 'Brown Sugar Beach', par: 3, world: 0,
      hint: 'Skip over both lagoons on the jellies, walk to the causeway and hop once, or go all the way round.',
      tee: [130, 410], cup: [1050, 410],
      fairway: shapes[5].fairway, sand: shapes[5].sand, water: shapes[5].water,
      springs: [{ x: 278, y: 410, r: 40, keep: true }, { x: 640, y: 410, r: 40, keep: true }],
      bumpers: [[330, 125, 24], [600, 80, 24], [870, 125, 24]],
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
      hint: 'Catch a bucket and the flume carries you all the way into the hole. Or walk the garden.',
      tee: [150, 620], cup: [1330, 200],
      fairway: shapes[11].fairway,
      water: shapes[11].water,
      bridges: [rect(992, 408, 118, 56)], belts: [{ area: rect(610, 165, 555, 70), dir: 0, v: 170 }],
      mounds: [{ x: 1330, y: 200, r0: 14, r1: 120, a: -120 }], // a ball off the flume always goes in
      blocks: [bar(400, 60, 400, 165, 24), bar(400, 235, 400, 437, 24), bar(585, 60, 585, 165, 24), bar(585, 235, 585, 437, 24), bar(388, 425, 597, 425, 24), bar(597, 247, 1160, 247, 22), bar(738, 153, 1160, 153, 22), bar(200, 400, 388, 400, 22)],
      levels: [{ area: rect(400, 425, 185, 400), z: 0, to: 60, dir: 0 }, { area: from(1170), z: 26 }, { area: rect(585, -900, 585, 3000), z: 60, ledge: true }],
      wheels: [{ x: 492.5, y: 200, r: 96, axle: 29, buckets: 6, speed: 1.1, dock: 70, from: [400, 200], to: [600, 200], out: 150 }],
      solids: [{ poly: rect(610, 92, 120, 62), h: 80 }], places: [{ name: 'wheel_house', x: 670, y: 123 }],
      bumpers: [[720, 330, 20], [900, 330, 20], [1290, 330, 20]], posts: [[250, 300, 16], [760, 460, 16]],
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
      name: 'Zig Zag Zing', par: 4, world: 2,
      hint: 'Bank it off the flat ends. The tunnel saves a leg, the ice chute hurls you round it.',
      tee: [146, 560], cup: [1118, 570],
      // A lightning bolt. Its corners are cut flat, so a ball that runs down the middle of a leg bounces into the next.
      fairway: shapes[14].fairway,
      // Legs one and two lie high up. The third runs down to the last.
      levels: [{ area: HUGE, z: 0 }, { area: [[-900, -900], [626, -900], [626, 395], [804, 485], [804, 2000], [-900, 2000]], z: 44 }, { area: [[626, 395], [804, 485], [866.6, 360], [688.6, 270]], z: 44, to: 0, dir: -63.4 }],
      sliders: [{ from: [215, 345], to: [300, 375], half: [13, 13], r: 0, period: 2.8 }],
      gates: [{ a: [430, 391], b: [580, 329], period: 2.8, open: 0.6 }],
      rotors: [{ x: 826, y: 218, arms: 2, len: 50, w: 12, hub: 14, speed: 1.2 }],
      tubes: [{ in: [630, 625], out: [938, 348], dir: 0, depth: 34 }],
      bumpers: [[975, 310, 15]], water: shapes[14].water, ice: shapes[14].ice,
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
      hint: 'Straight down the hill, onto the big jelly and over the gorge. Too gentle and you go for a swim.',
      tee: [130, 190], cup: [655, 590],
      fairway: shapes[16].fairway,
      levels: [{ area: HUGE, z: 0 }, { area: rect(860, -900, 700, 1350), z: 40 }, { area: rect(1040, 424, 460, 118), z: 40, to: 0, dir: 90 }, { area: rect(-900, -900, 1760, 1350), z: 80, ledge: true }, { area: rect(-900, -900, 1130, 1350), z: 240 }, { area: rect(230, -900, 420, 1350), z: 240, to: 80, dir: 0 }],
      posts: [[1160, 130, 12], [820, 590, 14], [820, 690, 14]],
      springs: [{ x: 775, y: 190, r: 50, keep: true }], tubes: [{ in: [690, 275], out: [1060, 380], dir: 0, depth: 34 }, { in: [1255, 190], out: [1040, 582], dir: 140, depth: 34 }],
      ice: shapes[16].ice, sand: [blob(985, 600, 34, 36, 3)],
      water: shapes[16].water,
    },
    {
      name: 'Swirly Maze', par: 3, world: 2,
      hint: 'Hit it hard and skate the swirl all the way down. Or stop half way, at the pipe.',
      tee: [130, 101], cup: [660, 380],
      // A snail's shell. The lane from the tee runs into the outer lap along the rail, which curls in after one round and
      // leads the ball a step down into the inner lap; the wall of that one curls in to the bowl round the cup.
      fairway: [[[60, 152, 40], [60, 50, 40], ...arc(660, 380, 330, 270, 510, 54), ...arc(660, 380, q => 330 - 94 * q ** 1.3, 512, 591, 24), [516, 176, 14], [488, 152, 30]]],
      levels: [{ area: HUGE, z: 0 }, { area: ring(660, 380, 126, 228), z: 28, ledge: true, round: [660, 380, 126, 228] }, { area: ring(660, 380, 228, 900), z: 56, ledge: true, round: [660, 380, 228, 900] },
        { area: rect(-900, -900, 1100, 3000), z: 120 }, { area: [[200, -900], [400, -900], [400, 200], [330, 240], [200, 400]], z: 120, to: 56, dir: 0 }],
      blocks: [strip(arc(660, 380, 228, 233, 538, 60), 20), strip([...arc(660, 380, q => 229 - 103 * q, 95, 180, 24), ...arc(660, 380, 126, 185, 374, 38)], 20), strip(arc(660, 380, 126, 56, 85, 8), 20)],
      gates: [{ a: polar(660, 380, 126, 14), b: polar(660, 380, 126, 56), period: 2.2, open: 0.5 }],
      tubes: [{ in: polar(660, 380, 270, 80), out: [682, 462], dir: 235, depth: 46 }], ice: [[...arc(660, 380, 332, 272, 512, 50), ...arc(660, 380, q => 332 - 94 * (q * 71 / 79) ** 1.3, 513, 583, 20), ...arc(660, 380, 229, 583, 272, 70)]],
      mounds: [{ x: 660, y: 380, r0: 14, r1: 112, a: -130 }], posts: [[800, 500, 13], [752, 628, 13]],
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
      hint: 'Three lollipops, turning like gears. Let them hand you on to the dish, or sneak through the pipe.',
      tee: [110, 590], cup: [1330, 300],
      fairway: shapes[19].fairway,
      levels: [{ area: HUGE, z: 0 }, { area: upTo(835), z: 38 }, { area: rect(835, -900, 100, 3000), z: 38, to: 0, dir: 0 }, { area: upTo(465), z: 76 }, { area: rect(465, -900, 100, 3000), z: 76, to: 38, dir: 0 }],
      discs: [{ x: 330, y: 440, r: 122, speed: 1.9 }, { x: 700, y: 280, r: 122, speed: -1.9 }, { x: 1070, y: 440, r: 122, speed: 1.9 }],
      tubes: [{ in: [806, 84], out: [1250, 272], dir: 80, depth: 34 }],
      water: shapes[19].water,
      mounds: [{ x: 1330, y: 300, r0: 14, r1: 64, a: -90 }],
    },
    {
      name: 'Lollipop Swirl', par: 3, world: 0,
      hint: 'Slide round the rim, or drop straight in and hope it stays.',
      tee: [110, 420], cup: [800, 420],
      fairway: shapes[20].fairway,
      // A high rim round a low middle.
      levels: [{ area: HUGE, z: 0 }, { area: ring(800, 420, 168, 1000), z: 44, ledge: true, round: [800, 420, 168, 1000], cut: rect(752, 560, 96, 132) }, { area: rect(752, 582, 96, 110), z: 44, to: 0, dir: 270 }],
      blocks: [bar(750, 580, 750, 690, 16), bar(850, 580, 850, 690, 16)],
      water: shapes[20].water,
      discs: [{ x: 572, y: 420, r: 50, speed: 2.4 }],
      posts: [[800, 178, 14], [1010, 330, 14]],
      places: [{ name: 'candy_bow', x: 330, y: 530, up: 8, table: true, r: 60 }],
    },
    {
      name: 'Triple Truffle', par: 3, world: 0,
      hint: 'Every truffle has a hole in the top. The last one is the cup.',
      tee: [195, 300], cup: [620, 650],
      // A heart shaped box of chocolates.
      fairway: shapes[21].fairway,
      levels: [{ area: HUGE, z: 0 }, { area: rect(-900, -900, 1460, 1340), z: 66, ledge: true }, { area: rect(660, -900, 1400, 1340), z: 30 }, { area: rect(560, -900, 100, 1340), z: 66, to: 30, dir: 0 }, { area: rect(660, 440, 1400, 100), z: 30, to: 0, dir: 90 }],
      blocks: [bar(545, 440, 668, 440, 18), bar(660, 432, 660, 548, 18)],
      mounds: [{ x: 400, y: 290, r0: 30, r1: 126, a: 250 }, { x: 860, y: 290, r0: 30, r1: 126, a: 250 }, { x: 620, y: 650, r0: 36, r1: 118, a: 190 }],
      water: shapes[21].water,
      tubes: [{ in: [400, 290], out: [700, 200], dir: 29.4, depth: 34 }, { in: [860, 290], out: [775, 607], dir: 164.5, depth: 34 }],
      posts: [[500, 130, 15], [860, 480, 15]],
    },
    {
      name: 'The Candy Express', par: 3, world: 0,
      hint: 'Through the yard between the trains, or the long way round the rails.',
      tee: [120, 380], cup: [1300, 560],
      fairway: shapes[22].fairway,
      levels: [{ area: HUGE, z: 0 }, { area: upTo(1080), z: 40 }, { area: rect(1080, -900, 100, 3000), z: 40, to: 0, dir: 0 }],
      trains: [{ track: { x: 590, y: 380, w: 300, h: 170, r: 150 }, count: 3, cars: 2, gap: 4, speed: 210 }],
      tubes: [{ in: [770, 380], out: [1262, 484], dir: 40, depth: 34 }],
      water: shapes[22].water,
      sand: [blob(590, 142, 74, 32, 2)], posts: [[800, 610, 15], [380, 622, 15]], bumpers: [[1180, 530, 15]],
      solids: [{ poly: rect(88, 196, 128, 90), h: 60 }], places: [{ name: 'station', x: 152, y: 241 }],
    },
    {
      name: 'Pipe Dream', par: 3, world: 0,
      hint: 'Every pipe is a bet. The ones behind the chocolate pay best.',
      tee: [120, 420], cup: [1250, 330],
      fairway: shapes[23].fairway,
      levels: [{ area: HUGE, z: 0 }, { area: upTo(900), z: 42 }, { area: upTo(455), z: 84 }],
      // They must not cross: under the cake there is only room for one.
      tubes: [{ in: [345, 540], out: [560, 520], dir: 330, depth: 34 }, { in: [345, 275], out: [1015, 400], dir: 0, depth: 34 }, { in: [785, 530], out: [1010, 530], dir: 330, depth: 34 }, { in: [785, 290], out: [1080, 270], dir: 30, depth: 34 }],
      water: shapes[23].water, bridges: [rect(244, 250, 72, 50), rect(682, 270, 72, 50)],
      posts: [[690, 440, 16], [1140, 440, 15]], sand: [blob(1140, 535, 56, 36, 2)], bumpers: [[1200, 240, 16]],
    },
    {
      name: 'The Merry-Go-Round', par: 4, world: 0,
      hint: 'Over the wafer onto the ride, or stroll round to the gate.',
      tee: [500, 400], cup: [872, 400],
      // The canopy from above, with a scalloped hem.
      fairway: shapes[24].fairway,
      ride: { x: 760, y: 400, r: 165, speed: 0.52, cup: { d: 112, a: 0 }, column: 26, riders: [50, 110, 180, 250, 310].map(a => ({ a, d: 145, r: 13 })) },
      water: shapes[24].water, bridges: [rect(526, 372, 60, 56)],
      posts: [[930, 160, 13]],
    },

    // ── The Chocolate Works, sour ──
    {
      name: 'Loop de Lick', par: 4, world: 1,
      hint: 'Drop, loop, bend, loop, and the lift takes you home. The tunnel is shorter, but it ends in sugar.',
      tee: [120, 130], cup: [1110, 760],
      fairway: shapes[25].fairway,
      // The station stands high. One steep drop, a bend that leans inwards, and a second drop into the second loop.
      levels: [{ area: HUGE, z: 0 }, { area: rect(-900, -900, 3000, 1210), z: 72 }, { area: rect(-900, 310, 3000, 330), z: 42 }, { area: rect(1010, 190, 900, 210), z: 72, to: 42, dir: 90 },
        { area: [[-900, 383], [330, 383], [330, 310], [640, 310], [640, 2000], [-900, 2000]], z: 0 }, { area: rect(640, 310, 240, 330), z: 42, to: 0, dir: 180 },
        { area: rect(-900, -900, 1160, 1283), z: 170 }, { area: rect(260, -900, 260, 1210), z: 170, to: 72, dir: 0 }],
      loops: [{ x: 680, y: 130, dir: 0, r: 60, w: 64 }, { x: 500, y: 490, dir: 180, r: 56, w: 84 }],
      // The lift brings a ball that has done both loops right beside the cup. The tunnel ends in a pocket of sugar next to it.
      belts: [{ area: rect(110, 560, 140, 170), dir: 90, v: 170 }, { area: rect(180, 802, 820, 64), dir: 0, v: 170 }],
      blocks: [rect(620, 40, 120, 56), rect(620, 164, 120, 56), rect(440, 534, 120, 60), rect(600, 793, 220, 9)], sand: [rect(600, 734, 200, 59)],
      tubes: [{ in: [1238, 330], out: [740, 775], dir: 125, depth: 34 }],
      solids: [{ poly: rect(70, 222, 128, 90), h: 60 }], places: [{ name: 'station', x: 134, y: 267 }],
      posts: [[1170, 740, 14]],
    },
    {
      name: 'Box of Chocolates', par: 4, world: 1,
      hint: 'Three rows, three fillings: caramel, cherry liqueur, jelly.',
      tee: [130, 660], cup: [1240, 170],
      fairway: shapes[26].fairway,
      // Left column, then three rows, then the cup's own chocolate.
      blocks: [bar(300, 30, 300, 110, 22), bar(300, 230, 300, 370, 22), bar(300, 470, 300, 610, 22), bar(300, 730, 300, 806, 22),
        bar(300, 300, 1040, 300, 22), bar(300, 540, 1040, 540, 22),
        bar(1040, 30, 1040, 116, 22), bar(1040, 224, 1040, 372, 22), bar(1040, 468, 1040, 612, 22), bar(1040, 724, 1040, 806, 22),
        bar(700, 540, 700, 806, 22)],
      belts: [{ area: rect(420, 110, 440, 120), dir: 0, v: 130 }],
      water: shapes[26].water, bridges: [rect(392, 398, 516, 44)],
      rotors: [{ x: 975, y: 420, arms: 2, len: 58, w: 13, hub: 15, speed: 2.2 }],
      springs: [{ x: 640, y: 670, r: 34, keep: true }], discs: [{ x: 460, y: 660, r: 84, speed: 1.8 }],
      posts: [[1140, 170, 14], [170, 520, 15]], sand: [blob(870, 670, 60, 40, 3), blob(1230, 420, 60, 36, 2)], bumpers: [[1180, 270, 16], [1290, 270, 16], [1160, 620, 17]],
      gates: [{ a: [1040, 116], b: [1040, 224], period: 3, open: 0.45 }],
      places: [{ name: 'chocolate_lid', x: 695, y: -72, scale: 3.4, table: true, r: 355 }],
    },
    {
      name: 'Gate Crasher', par: 4, world: 1,
      hint: 'Three locks. One perfect putt runs a green wave through all of them.',
      tee: [110, 330], cup: [1260, 610],
      // A key: a round bow with syrup in its eye, a long shaft with two collars, and two teeth.
      fairway: shapes[27].fairway,
      levels: [{ area: HUGE, z: 0 }, { area: upTo(845), z: 40 }, { area: rect(845, -900, 88, 3000), z: 40, to: 0, dir: 0 }],
      water: shapes[27].water, bridges: [rect(178, 309, 204, 42)],
      gates: [{ a: [600, 268], b: [600, 392], period: 3, open: 0.42, phase: 0 }, { a: [822, 268], b: [822, 392], period: 3, open: 0.42, phase: -0.14 }, { a: [1170, 268], b: [1170, 392], period: 3, open: 0.42, phase: -0.36 }],
      blocks: [[[1262, 262], [1346, 262], [1346, 346]]],
      tubes: [{ in: [300, 160], out: [1095, 500], dir: 270, depth: 34 }],
      posts: [[725, 268, 13], [965, 392, 13]], sand: [rect(1200, 440, 140, 60)], bumpers: [[420, 440, 17], [420, 220, 17]],
    },
    {
      name: 'Taffy Pull', par: 4, world: 1,
      hint: 'Ride the taffy over the top, or slip between the hooks.',
      tee: [130, 380], cup: [1300, 440],
      // A wrapped sweet: two twisted ends and the taffy in the middle.
      fairway: shapes[28].fairway,
      levels: [{ area: HUGE, z: 0 }, { area: upTo(1010), z: 44 }, { area: rect(1010, -900, 110, 3000), z: 44, to: 0, dir: 0 }],
      belts: [{ area: rect(440, 130, 500, 92), dir: 0, v: 160 }, { area: rect(440, 538, 520, 92), dir: 180, v: 120 }],
      water: shapes[28].water,
      rotors: [{ x: 610, y: 338, arms: 2, len: 54, w: 13, hub: 15, speed: 1 }, { x: 790, y: 422, arms: 2, len: 54, w: 13, hub: 15, speed: -1, phase: 0.35 }],
      tubes: [{ in: [920, 584], out: [1200, 300], dir: 0, depth: 34 }],
      bumpers: [[1210, 480, 16], [1250, 370, 16]], posts: [[420, 470, 13]],
    },
    {
      name: 'Triple Trampoline', par: 5, world: 1,
      hint: 'Up, up and over. Jelly climbs the steps, ramps go round.',
      tee: [130, 640], cup: [500, 175],
      fairway: shapes[29].fairway,
      levels: [{ area: HUGE, z: 0 }, { area: rect(840, -900, 900, 3000), z: 38, ledge: true }, { area: rect(-900, -900, 3000, 1180), z: 76, ledge: true },
        { area: rect(710, 654, 130, 200), z: 38, to: 0, dir: 180 }, { area: rect(1102, 280, 200, 130), z: 76, to: 38, dir: 90 }],
      blocks: [bar(710, 648, 846, 648, 16), bar(1096, 274, 1096, 410, 16), bar(380, 272, 640, 272, 16)],
      water: shapes[29].water, bridges: [rect(656, 80, 124, 62)],
      springs: [{ x: 740, y: 592, r: 40, keep: true }, { x: 960, y: 400, r: 38, keep: true }, { x: 850, y: 200, r: 34, keep: true }],
      posts: [[330, 590, 16], [500, 690, 14]], bumpers: [[1030, 560, 18]], sand: [blob(1040, 170, 50, 36, 3)],
    },
    {
      name: 'Death by Chocolate', par: 5, world: 1,
      hint: 'Between the eyes and down the nose. Or creep round by the cheek and wait for the teeth.',
      tee: [110, 620], cup: [748, 868],
      // A skull with a bone for a lane.
      fairway: shapes[30].fairway,
      levels: [{ area: HUGE, z: 0 }, { area: rect(-900, -900, 3000, 1520), z: 72 }, { area: rect(-900, -900, 1300, 3000), z: 72 }, { area: rect(400, 620, 1700, 100), z: 72, to: 0, dir: 90 }],
      water: shapes[30].water,
      tubes: [{ in: [860, 520], out: [700, 782], dir: 90, depth: 34 }],
      // One tooth is shut for good, the other two open in turn.
      blocks: [bar(676, 746, 784, 746, 18)],
      gates: [{ a: [796, 746], b: [900, 746], period: 3.2, open: 0.4, phase: 0 }, { a: [922, 746], b: [1034, 746], period: 3.2, open: 0.4, phase: 0.5 }],
      posts: [[911, 746, 11], [806, 880, 13], [330, 210, 14], [520, 235, 14]],
      bumpers: [[602, 470, 16], [1118, 470, 16]], sand: [blob(860, 120, 90, 34, 3)],
      sliders: [{ from: [830, 440], to: [890, 440], half: [0, 0], r: 17, period: 1.8 }],
    },

    // ── Frostbite Pop, sour ──
    {
      name: 'Avalanche', par: 5, world: 2,
      hint: 'Climb the mountain, shelf by shelf. Or catch the ski tow.',
      tee: [1080, 800], cup: [660, 110],
      fairway: shapes[31].fairway,
      levels: [{ area: HUGE, z: 0 }, { area: rect(-900, 615, 3000, 115), z: 40, to: 0, dir: 90 }, { area: rect(-900, -900, 3000, 1515), z: 40 }, { area: rect(-900, 400, 3000, 115), z: 80, to: 40, dir: 90 }, { area: rect(-900, -900, 3000, 1300), z: 80 }, { area: rect(-900, 185, 3000, 115), z: 120, to: 80, dir: 90 }, { area: rect(-900, -900, 3000, 1085), z: 120 }],
      // The tow runs from the foot to the third shelf. Snow banks close every shelf but for one gap, now left, now right.
      belts: [{ area: rect(476, 330, 50, 420), dir: 270, v: 170 }],
      blocks: [bar(252, 614, 468, 614, 22), bar(534, 614, 966, 614, 22), bar(534, 400, 926, 400, 22)],
      sliders: [{ from: [320, 565], to: [960, 565], half: [0, 0], r: 24, period: 4, look: 'snowball' }, { from: [640, 470], to: [320, 470], half: [0, 0], r: 20, period: 3, look: 'snowball' }, { from: [820, 372], to: [600, 372], half: [0, 0], r: 22, period: 3.6, look: 'snowball' }, { from: [560, 242], to: [760, 242], half: [0, 0], r: 22, period: 2.2, look: 'snowball' }],
      posts: [[760, 790, 15], [620, 760, 15], [300, 790, 15], [660, 160, 13]], ice: shapes[31].ice,
    },
    {
      name: 'Figure Skater', par: 5, world: 2,
      hint: 'Skate the eight, or cut across the stage.',
      tee: [150, 380], cup: [1150, 540],
      fairway: shapes[32].fairway,
      levels: [{ area: HUGE, z: 0 }, { area: upTo(620), z: 42 }, { area: rect(620, -900, 120, 3000), z: 42, to: 0, dir: 0 }],
      ice: shapes[32].ice,
      water: shapes[32].water,
      bridges: [rect(205, 352, 84, 56), rect(491, 352, 84, 56), rect(785, 352, 84, 56), rect(1071, 352, 84, 56)],
      discs: [{ x: 390, y: 380, r: 108, speed: 2.1 }, { x: 970, y: 380, r: 108, speed: -2.1 }],
      sliders: [{ from: [650, 290], to: [650, 430], half: [0, 0], r: 16, period: 2.2 }, { from: [712, 470], to: [712, 330], half: [0, 0], r: 16, period: 2.2 }, { from: [970, 110], to: [970, 190], half: [0, 0], r: 17, period: 1.8 }, { from: [970, 650], to: [970, 570], half: [0, 0], r: 17, period: 1.8 }],
      tubes: [{ in: [440, 142], out: [850, 172], dir: 8, depth: 34 }],
      posts: [[300, 600, 14], [1040, 130, 14], [1210, 300, 14]], bumpers: [[1080, 610, 14]],
    },
    {
      name: 'Curling Club', par: 5, world: 2,
      hint: 'Two sheets of ice. Knock the guard off the hole and slide right into the house.',
      tee: [140, 220], cup: [270, 630],
      fairway: shapes[33].fairway,
      levels: [{ area: HUGE, z: 0 }, { area: rect(-900, -900, 3000, 1240), z: 46 }, { area: rect(-900, -900, 1900, 1286), z: 46 }, { area: rect(1000, 340, 800, 150), z: 46, to: 0, dir: 90 }],
      ice: shapes[33].ice,
      tubes: [{ in: [860, 250], out: [760, 572], dir: 145, depth: 34 }],
      water: shapes[33].water,
      stones: [...[0, 60, 120, 180, 240, 300].map(a => [Math.round(270 + 66 * Math.cos((a * Math.PI) / 180)), Math.round(630 + 66 * Math.sin((a * Math.PI) / 180))]), [800, 246], [430, 590], [430, 670]].map(([x, y]) => ({ x, y, r: 20 })),
      sliders: [{ from: [560, 150], to: [560, 290], half: [0, 0], r: 16, period: 2.6 }, { from: [860, 700], to: [860, 560], half: [0, 0], r: 16, period: 2.4 }],
      posts: [[1170, 420, 15]], sand: [blob(1190, 640, 56, 36, 2)],
    },
    {
      name: 'Plinko Peak', par: 4, world: 2,
      hint: 'Hug the edge for the ski run. The middle pays, between two pools.',
      tee: [120, 660], cup: [1270, 400],
      fairway: shapes[34].fairway,
      levels: [{ area: HUGE, z: 0 }, { area: upTo(1000), z: 42 }, { area: rect(1000, -900, 110, 3000), z: 42, to: 0, dir: 0 }, { area: upTo(280), z: 136 }, { area: rect(280, -900, 540, 3000), z: 136, to: 42, dir: 0 }],
      boosts: [{ area: rect(280, -900, 540, 3000), dir: 0, a: 490, hidden: true }], pinball: true, // about five times what the tilt alone would do
      blocks: [bar(830, 220, 960, 220, 16), bar(830, 340, 960, 340, 16), bar(830, 460, 960, 460, 16), bar(830, 580, 960, 580, 16)],
      water: shapes[34].water,
      tubes: [{ in: [915, 400], out: [1190, 622], dir: 275, depth: 34 }],
      mounds: [{ x: 1270, y: 400, r0: 28, r1: 98, a: 290 }],
      gates: [{ a: [964, 98], b: [964, 214], period: 3.2, open: 0.34 }, { a: [964, 586], b: [964, 702], period: 3.2, open: 0.34, phase: 0.5 }],
      sliders: [{ from: [1232, 262], to: [1312, 262], half: [0, 0], r: 14, period: 2.2 }, { from: [1312, 540], to: [1232, 540], half: [0, 0], r: 14, period: 2.2 }],
      posts: [0, 1, 2, 3, 4].flatMap(c => Array.from({ length: 7 }, (_, r) => [370 + c * 92, 400 + (r - 3) * 92 + (c % 2 ? 46 : 0), 13])).filter(([x, y]) => Math.abs(y - 400) < Math.min(260, 74 + (x - 250) * 0.6)).concat([[1165, 400, 14], [1150, 300, 13], [1150, 500, 13]]),
      sand: [blob(1130, 160, 50, 34, 2), blob(1130, 645, 50, 34, 3)],
    },
    {
      name: 'Gingerbread Village', par: 5, world: 2,
      hint: 'Slow door, long street. Fast door, and a pipe that skips the last mill.',
      tee: [120, 400], cup: [960, 850],
      fairway: shapes[35].fairway,
      levels: [{ area: HUGE, z: 0 }, { area: upTo(900), z: 48 }, { area: rect(900, -900, 110, 3000), z: 48, to: 0, dir: 0 }, { area: [[886, 737], [1200, 532], [1200, 1400], [500, 1400], [500, 989]], z: 0 }],
      ...merge(house(430, 160, 1.1, 0, '#e8294f'), house(430, 400, 1.6, 0.4, '#24c26a'), house(430, 640, 2.4, 0.8, '#a24dff'), house(1270, 490, 1.6, 0.2, '#ffc83d', 90)),
      blocks: [bar(495, 230, 495, 330, 24), bar(495, 470, 495, 570, 24), bar(495, 60, 495, 92, 24), bar(495, 708, 495, 740, 24)],
      tubes: [{ in: [700, 640], out: [1190, 800], dir: 45, depth: 34 }],
      water: shapes[35].water, bridges: [rect(702, 379, 90, 42)],
      ice: shapes[35].ice, sand: [blob(1080, 165, 64, 36, 2)],
      sliders: [{ from: [860, 362], to: [860, 438], half: [0, 0], r: 15, period: 2 }],
      posts: [[800, 160, 14], [1050, 822, 12]],
    },
    {
      name: 'Candy Castle', par: 5, world: 2,
      hint: 'Straight down the yard into the cannon, past the guard. Or try the drain, or storm the drawbridge.',
      tee: [120, 130], cup: [1210, 600],
      fairway: shapes[36].fairway,
      levels: [{ area: HUGE, z: 0 }, { area: upTo(300), z: 42 }, { area: rect(300, -900, 120, 3000), z: 42, to: 0, dir: 0 }, { area: [[830, 200], [1280, 200], [1280, 680], [950, 680], [950, 576], [830, 576]], z: 44, ledge: true }, { area: rect(830, 584, 120, 84), z: 0, to: 44, dir: 0 }],
      // The moat, all the way round.
      water: shapes[36].water,
      blocks: [bar(576, 200, 576, 390, 28), bar(576, 490, 576, 680, 28), bar(576, 200, 1290, 200, 28), bar(576, 680, 1290, 680, 28), bar(1290, 200, 1290, 680, 28), bar(822, 576, 958, 576, 16), bar(576, 540, 744, 540, 16), bar(40, 530, 122, 668, 14), bar(262, 560, 192, 640, 14)],
      gates: [{ a: [832, 584], b: [832, 668], period: 3.4, open: 0.36 }],
      cannons: gun.cannons, solids: [gun.carriage, ...TOWERS.map(p => ({ poly: circle(...p, 40), h: 100 }))],
      drawbridges: [{ area: rect(482, 402, 94, 76), dir: 0, period: 7, open: 0.45 }],
      tubes: [{ in: [250, 290], out: [660, 262], dir: 0, depth: 34 }],
      rotors: [{ x: 706, y: 440, arms: 2, len: 80, w: 13, hub: 16, speed: 1.7 }],
      sand: [circle(1080, 470, 44)], bumpers: [[1130, 520, 14], [1240, 480, 14]],
      // One guard walks before the cannon, one before the cup.
      sliders: [{ from: [100, 520], to: [240, 520], half: [0, 0], r: 15, period: 2.4 }, { from: [1080, 600], to: [1210, 520], half: [0, 0], r: 17, period: 1.9 }], posts: [[440, 300, 15]],
      places: [...TOWERS.map(([x, y], n) => ({ name: 'castle_tower', x, y, tint: ['#e8294f', '#5cc8f2', '#ffc83d', '#a24dff'][n] })), { name: 'castle_gate', x: 576, y: 440, cover: [-40, -50, 40, 50] }],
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
