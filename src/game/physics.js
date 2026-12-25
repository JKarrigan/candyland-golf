/*
 * Candyland Golf: ball physics.
 *
 * Pure simulation, no drawing and no DOM, so the tests can play every hole in Node.
 * A plain script (not a module) so index.html also works when opened by double-click.
 * Units are board units (a hole is about 1000 x 600) and seconds.
 */
(function () {
  'use strict'

  const DT = 1 / 240
  const BALL_R = 9
  const CUP_R = 15
  const WALL_H = 14
  const GRAVITY = 700
  const MAX_SPEED = 860

  // The cup is a real hole: a rim, a wall and a floor. Gravity there is close to life size for a ball
  // this big; everywhere else it is lighter, so that jumps hang in the air.
  const CUP_DEPTH = 29
  const CUP_G = 3900
  const WELL_G = 2600 // once below the rim, where there is something to watch
  const RIM_E = 0.42
  const WELL_E = 0.62
  const FLOOR_E = 0.56
  const DISH = 17 // how strongly the cup's floor leads to its middle
  const CUP_MU = 34

  // A tunnel is a shaft with a rope of liquorice round it. A pipe leads downhill from the bottom to a spout that
  // lies on the turf further down.
  const ROPE = { r: 23.5, rope: 4.3, up: 0.6 }
  const ROPE_PUSH = 450
  const SHAFT = 34 // how deep, if the hole does not say
  const SPOUT_R = 14.5
  const SPOUT_BACK = 24 // from where the ball comes free to the middle of the pipe's rounded end
  const SPOUT_IN = 34 // the ball first shows this far back, inside the pipe
  const SPOUT_UP = 1.5
  const SPOUT_H = 12.5 // the middle of the pipe above the turf

  const SPRING = 275 // how hard jelly throws the ball up
  const GATE_R = 8 // half the thickness of a gate
  const GATE_MOVE = 0.2 // seconds a gate takes to go up or down

  // The landmarks of the third part.
  const SAIL_T = 3 // half the thickness of a mill's blade
  const TRAIN = { engine: 62, car: 54, w: 38, h: 44, gap: 4 }
  const LIFT_IN = 0.25 // seconds a ball takes to settle in a bucket
  const LIFT_OUT = 0.26 // how far before the end a bucket starts to tip, in radians
  const BUCKET = [-0.66, -0.66 + 0.55 * (Math.PI / 3)] // a bucket between these angles takes a ball from the dock
  const BRIDGE_MOVE = 1.2 // seconds a drawbridge takes to go up or down
  const BRIDGE_R = 4 // half the thickness of its deck
  const BRIDGE_DOWN = 0.03 // as good as flat: a ball can roll on and off
  const FUSE = 1 // seconds a ball waits in the cannon
  const MUZZLE = { along: 79, up: 51, t: 0.13 } // where the barrel ends, seen from the basket, and how long the ball is in it
  const CANNON_MAX = 560 // faster than this a ball skips over the basket
  const STONE = { m: 3, h: 20, mu: 62, drag: 0.35 }
  const STONE_OFF = 260 // how hard the edge of the cup sends a stone away

  // Rolling resistance: a constant part plus a part that grows with speed.
  const SURFACE = {
    felt: { mu: 78, drag: 0.42 },
    sand: { mu: 430, drag: 2.6 },
    ice: { mu: 16, drag: 0.1 },
    // Moving floors: the grip is on the floor, not on the ground below it.
    belt: { mu: 300, drag: 0.5 },
    disc: { mu: 170, drag: 0.3 },
  }
  const DOME = 185 // a disc is slightly domed, so nothing rides on it for ever
  const RIDE_DOME = 235 // a turntable has horses to lean on, so more

  // ── Shape helpers (every area on a hole is a polygon) ─────────────────────

  const rect = (x, y, w, h) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]]

  function circle(cx, cy, r, n = 32) {
    const out = []
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2
      out.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r])
    }
    return out
  }

  /** An organic puddle: an ellipse with a wobbly edge. */
  function blob(cx, cy, rx, ry, seed = 1) {
    const out = []
    for (let i = 0; i < 36; i++) {
      const a = (i / 36) * Math.PI * 2
      const k = 1 + 0.09 * Math.sin(a * 3 + seed) + 0.06 * Math.sin(a * 5 + seed * 2.3)
      out.push([cx + Math.cos(a) * rx * k, cy + Math.sin(a) * ry * k])
    }
    return out
  }

  /** A straight bar of width w between two points. */
  function bar(x1, y1, x2, y2, w) {
    const l = Math.hypot(x2 - x1, y2 - y1)
    const nx = (-(y2 - y1) / l) * (w / 2)
    const ny = ((x2 - x1) / l) * (w / 2)
    return [[x1 + nx, y1 + ny], [x2 + nx, y2 + ny], [x2 - nx, y2 - ny], [x1 - nx, y1 - ny]]
  }

  /** Points along an arc from a0 to a1 degrees. r may be a function of how far along, 0 to 1. */
  function arc(cx, cy, r, a0, a1, n = 24) {
    return Array.from({ length: n + 1 }, (_, i) => {
      const a = ((a0 + ((a1 - a0) * i) / n) * Math.PI) / 180, q = typeof r === 'function' ? r(i / n) : r
      return [cx + Math.cos(a) * q, cy + Math.sin(a) * q]
    })
  }

  /** A strip of width w along a line of points. */
  function strip(p, w) {
    const side = s => p.map((q, i) => {
      const a = p[Math.max(0, i - 1)], b = p[Math.min(p.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1])
      return [q[0] - ((b[1] - a[1]) / l) * s, q[1] + ((b[0] - a[0]) / l) * s]
    })
    return [...side(w / 2), ...side(-w / 2).reverse()]
  }

  /** Replace each corner that has a third number (its radius) by an arc. */
  function roundCorners(poly) {
    const out = []
    const n = poly.length
    for (let i = 0; i < n; i++) {
      const p = poly[i]
      if (!p[2]) { out.push([p[0], p[1]]); continue }
      const a = poly[(i + n - 1) % n]
      const b = poly[(i + 1) % n]
      const la = Math.hypot(a[0] - p[0], a[1] - p[1])
      const lb = Math.hypot(b[0] - p[0], b[1] - p[1])
      const r = Math.min(p[2], la / 2, lb / 2)
      const s = [p[0] + ((a[0] - p[0]) / la) * r, p[1] + ((a[1] - p[1]) / la) * r]
      const e = [p[0] + ((b[0] - p[0]) / lb) * r, p[1] + ((b[1] - p[1]) / lb) * r]
      for (let k = 0; k <= 8; k++) {
        const t = k / 8
        const u = 1 - t
        out.push([
          u * u * s[0] + 2 * u * t * p[0] + t * t * e[0],
          u * u * s[1] + 2 * u * t * p[1] + t * t * e[1],
        ])
      }
    }
    return out
  }

  function inPoly(poly, x, y) {
    let inside = false
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const xi = poly[i][0], yi = poly[i][1], xj = poly[j][0], yj = poly[j][1]
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside
    }
    return inside
  }

  const inAny = (polys, x, y) => polys.some(p => inPoly(p, x, y))

  const unit = deg => {
    const a = (deg * Math.PI) / 180
    return [Math.cos(a), Math.sin(a)]
  }

  // ── Course: a hole definition prepared for simulation ─────────────────────

  function compile(def) {
    const list = k => def[k] || []
    const course = {
      def,
      tee: def.tee,
      cup: def.cup,
      fairway: def.fairway.map(roundCorners),
      blocks: list('blocks').map(roundCorners),
      sand: list('sand'),
      ice: list('ice'),
      water: list('water'),
      bridges: list('bridges'),
      slopes: list('slopes').map(s => ({ ...s, v: unit(s.dir) })),
      boosts: list('boosts').map(s => ({ ...s, v: unit(s.dir) })),
      jumps: list('jumps').map(s => ({ ...s, v: unit(s.dir) })),
      mounds: list('mounds'),
      bumpers: list('bumpers'),
      posts: list('posts'),
      tubes: list('tubes').map(t => ({ ...t, v: unit(t.dir), u: [Math.sign(t.out[0] - t.in[0]), 0] })),
      levels: list('levels').map(l => ({ ...l, ...(l.to != null && { v: unit(l.dir) }), box: [...span(l.area, [1, 0]), ...span(l.area, [0, 1])] })),
      rotors: list('rotors'),
      sliders: list('sliders'),
      loops: list('loops').map(l => ({ ...l, v: unit(l.dir) })),
      springs: list('springs'),
      discs: list('discs'),
      belts: list('belts').map(s => ({ ...s, v: unit(s.dir), speed: s.v })),
      gates: list('gates'),
      solids: list('solids').map(s => ({ ...s, poly: roundCorners(s.poly) })),
      sails: list('sails').map(s => ({ ...s, v: unit(s.dir) })),
      wheels: list('wheels'),
      ride: def.ride || null,
      trains: list('trains'),
      stones: list('stones'),
      drawbridges: list('drawbridges').map(d => {
        const v = unit(d.dir), [lo, hi] = span(d.area, v), [a, b] = span(d.area, [-v[1], v[0]]), at = q => [v[0] * hi - v[1] * q, v[1] * hi + v[0] * q]
        // The hinge runs from a to b. The deck reaches back from it.
        return { ...d, v, len: hi - lo, w: b - a, x: at((a + b) / 2)[0], y: at((a + b) / 2)[1], a: at(a), b: at(b) }
      }),
      cannons: list('cannons'),
      segs: [],
    }
    course.floors = course.ride ? [...course.discs, course.ride] : course.discs
    for (const poly of [...course.fairway, ...course.blocks]) course.segs.push(...edges(poly))
    course.rails = course.fairway.reduce((n, p) => n + edges(p).length, 0) // so many of the segs go round the outside
    for (const s of course.solids) s.segs = edges(s.poly)
    course.ledges = course.levels.filter(l => l.ledge).flatMap(l => edges(l.area).map(e => ledgeSeg(course, l, e)))
    // On a hole with ledges a wall's top is where it stands, not a height above the ball's own turf.
    if (course.ledges.length) {
      course.tops = course.blocks.map(p => Math.max(...p.map(q => levelAt(course, ...q))))
      let i = 0
      const top = [...course.fairway.map(() => null), ...course.tops]
      ;[...course.fairway, ...course.blocks].forEach((p, k) => { for (const e of edges(p)) course.segs[i++][4] = top[k] ?? levelAt(course, (e[0] + e[2]) / 2, (e[1] + e[3]) / 2) })
    }
    course.well = { x: def.cup[0], y: def.cup[1], r: CUP_R, rope: 0, up: 0, depth: CUP_DEPTH }
    for (const t of course.tubes) {
      t.depth ??= SHAFT
      t.drop = levelAt(course, ...t.in) + moundAt(course, ...t.in) - levelAt(course, ...t.out) - moundAt(course, ...t.out)
      t.well = { x: t.in[0], y: t.in[1], ...ROPE, depth: t.depth, tube: t }
      // The end of the pipe lies on the turf, as far back as the nearest edge or wall.
      const at = k => [t.out[0] - t.v[0] * k, t.out[1] - t.v[1] * k]
      let k = SPOUT_BACK
      while (k < 200 && inAny(course.fairway, ...at(k)) && !inAny(course.blocks, ...at(k))) k += 2
      t.spout = [...at(SPOUT_BACK), ...at(k)]
    }
    return course
  }

  /** The sides of a polygon, as [x1, y1, x2, y2]. */
  function edges(poly) {
    const out = []
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length]
      if (Math.hypot(a[0] - b[0], a[1] - b[1]) > 0.01) out.push([a[0], a[1], b[0], b[1]])
    }
    return out
  }

  /** One side of a terrace with a ledge: which way is out. */
  function ledgeSeg(course, l, [ax, ay, bx, by]) {
    const d = Math.hypot(bx - ax, by - ay), n = [(by - ay) / d, (ax - bx) / d]
    const s = inPoly(l.area, (ax + bx) / 2 + n[0] * 0.2, (ay + by) / 2 + n[1] * 0.2) ? -1 : 1
    return { ax, ay, bx, by, side: [ax, ay, bx, by], nx: n[0] * s, ny: n[1] * s, area: l.area }
  }

  /**
   * Terraces: how high the turf lies here, before slopes and mounds. An area lies `z` high, or falls from `z` to `to`
   * along `dir`. The last one that has the spot counts.
   */
  /** How high the hills and bowls lift the turf at a spot. */
  const MOUND_H = 30, BOWL_H = -14
  function moundAt(course, x, y) {
    let h = 0
    for (const m of course.mounds || []) {
      const t = Math.max(0, Math.min(1, (m.r1 - Math.hypot(x - m.x, y - m.y)) / (m.r1 - m.r0)))
      h += (m.a > 0 ? MOUND_H : BOWL_H) * t * t * (3 - 2 * t)
    }
    return h
  }

  function levelAt(course, x, y) {
    let h = 0
    for (const l of course.levels || []) {
      if (l.box && (x < l.box[0] || x > l.box[1] || y < l.box[2] || y > l.box[3])) continue
      if (!inPoly(l.area, x, y)) continue
      h = l.z
      if (l.to == null) continue
      const v = l.v || unit(l.dir), [lo, hi] = span(l.area, v), k = Math.max(0, Math.min(1, (x * v[0] + y * v[1] - lo) / (hi - lo)))
      h += (l.to - l.z) * k
    }
    return h
  }

  /** From where to where an area reaches along its direction. */
  function span(area, v) {
    const d = area.map(p => p[0] * v[0] + p[1] * v[1])
    return [Math.min(...d), Math.max(...d)]
  }

  /** Where a slider is at time t: its centre and velocity. */
  function sliderAt(s, t) {
    const w = (Math.PI * 2) / s.period
    const ph = w * t + (s.phase || 0)
    const k = (1 - Math.cos(ph)) / 2
    const dk = (Math.sin(ph) * w) / 2
    return {
      x: s.from[0] + (s.to[0] - s.from[0]) * k,
      y: s.from[1] + (s.to[1] - s.from[1]) * k,
      vx: (s.to[0] - s.from[0]) * dk,
      vy: (s.to[1] - s.from[1]) * dk,
    }
  }

  const rotorAngle = (r, t) => (r.phase || 0) + r.speed * t

  /** How far a gate has sunk into the turf at time t: 0 shut, 1 open. It is open for the `open` part of each period. */
  function gateDown(g, t) {
    const u = ((((t / g.period + (g.phase || 0)) % 1) + 1) % 1) * g.period
    const end = g.open * g.period
    const k = Math.max(0, Math.min(1, Math.min(u, end - u) / GATE_MOVE + (u <= end ? 0 : -1)))
    return k * k * (3 - 2 * k)
  }

  // Where the moving parts of the landmarks are at time t. The view draws them from the same functions.

  /** How far a mill's blades have turned. Blade k is k quarter turns further; at 0 a blade hangs straight down. */
  const sailAngle = (s, t) => (s.phase || 0) + s.speed * t

  /** How far a bucket wheel has turned. At 0 bucket 0 is level with the axle on the left, on its way up. */
  const wheelAngle = (w, t) => (w.phase || 0) + w.speed * t

  /** Where bucket k carries a ball: z is the bottom of the ball above height 0 of the board, `a` the bucket's angle. */
  function bucketAt(w, t, k) {
    const a = wheelAngle(w, t) + (k / w.buckets) * Math.PI * 2
    return { x: w.x - w.r * Math.cos(a), y: w.y, z: w.axle + w.r * Math.sin(a) - BALL_R, a }
  }

  const rideAngle = (r, t) => (r.phase || 0) + r.speed * t

  /** Where the cup is and how fast it moves. On most holes it stays where it is. */
  function cupAt(course, t) {
    const r = course.ride
    if (!r) return { x: course.cup[0], y: course.cup[1], vx: 0, vy: 0 }
    const a = (r.cup.a * Math.PI) / 180 + rideAngle(r, t), dx = Math.cos(a) * r.cup.d, dy = Math.sin(a) * r.cup.d
    return { x: r.x + dx, y: r.y + dy, vx: -dy * r.speed, vy: dx * r.speed }
  }

  /** Where a horse on the turntable is. */
  function riderAt(r, h, t) {
    const a = (h.a * Math.PI) / 180 + rideAngle(r, t), dx = Math.cos(a) * h.d, dy = Math.sin(a) * h.d
    return { x: r.x + dx, y: r.y + dy, vx: -dy * r.speed, vy: dx * r.speed }
  }

  const trackLength = ({ w, h, r }) => 4 * (w - r) + 4 * (h - r) + Math.PI * 2 * r

  /** A spot on a railway, s units along it from the left end of its top straight, clockwise on the drawing. */
  function trackAt({ x, y, w, h, r }, s) {
    const all = trackLength({ w, h, r }), arc = (Math.PI / 2) * r
    s = ((s % all) + all) % all
    for (let q = 0; ; q = (q + 1) % 4) {
      // Each quarter: a straight along (c, d), then a bend to the right.
      const c = [1, 0, -1, 0][q], d = [0, 1, 0, -1][q]
      const half = q % 2 ? h - r : w - r, out = q % 2 ? w : h
      if (s < half * 2) return { x: x + c * (s - half) + d * out, y: y + d * (s - half) - c * out, angle: (q * Math.PI) / 2, bend: 0 }
      s -= half * 2
      if (s < arc) {
        const a = (q * Math.PI) / 2 + s / r
        return { x: x + c * half + d * (out - r) + Math.sin(a) * r, y: y + d * half - c * (out - r) - Math.cos(a) * r, angle: a, bend: 1 / r }
      }
      s -= arc
    }
  }

  /** Where a part of train i is: k 0 is the engine, 1 the first car. angle in radians, `turn` how fast it swings round. */
  function trainAt(tr, t, i, k) {
    const back = k ? TRAIN.engine / 2 + TRAIN.gap + TRAIN.car / 2 + (k - 1) * (TRAIN.car + (tr.gap ?? TRAIN.gap)) : 0
    const p = trackAt(tr.track, tr.speed * t + ((i / tr.count) + (tr.phase || 0)) * trackLength(tr.track) - back)
    return { x: p.x, y: p.y, angle: p.angle, vx: Math.cos(p.angle) * tr.speed, vy: Math.sin(p.angle) * tr.speed, turn: p.bend * tr.speed }
  }

  /** How far a drawbridge has risen: 0 down, 1 upright. It is down for the `open` part of each period. */
  function bridgeUp(b, t) {
    const u = ((((t / b.period + (b.phase || 0)) % 1) + 1) % 1) * b.period
    const k = Math.max(0, Math.min(1, Math.min(u - b.open * b.period, b.period - u) / BRIDGE_MOVE))
    return k * k * (3 - 2 * k)
  }

  /**
   * Where a ball is on a loop. th: how far round, 0 to 2 pi; q: where across the track it came on.
   * The way in and the way out lie side by side, so the track leans over from left to right on its way round.
   */
  const LOOP_SIDE = 14
  function loopAt(l, th, q, back = LOOP_SIDE) {
    const ease = k => (k <= 0 ? 0 : k >= 1 ? 1 : k * k * (3 - 2 * k))
    const across = th < Math.PI
      ? q + (-LOOP_SIDE - q) * ease(th / 1.2) + LOOP_SIDE * ease((th - 1.2) / (Math.PI - 1.2))
      : LOOP_SIDE * ease((th - Math.PI) / (Math.PI - 1.2)) + (back - LOOP_SIDE) * ease((th - Math.PI * 2) / 1.2 + 1)
    const along = l.r * Math.sin(th)
    return {
      x: l.x + l.v[0] * along - l.v[1] * across,
      y: l.y + l.v[1] * along + l.v[0] * across,
      z: l.r * (1 - Math.cos(th)),
    }
  }

  // ── Ball ──────────────────────────────────────────────────────────────────

  /**
   * States: rest, moving, tube (inside a pipe), loop (going round one), lift (in a bucket of a wheel), cannon (waiting
   * to be fired), and three endings: sunk, splash (in the drink) and lost (off the course). z is the height of the ball above the turf; it
   * is below zero in the cup and in a tunnel's shaft (`well`), where the ball also has a spin: w, in radians per
   * second, and hugT the last time it touched the wall. A sunk ball keeps rattling about in the cup until it lies still.
   */
  function createSim(course, t = 0, stones) {
    return {
      course,
      t,
      events: [],
      // Curling stones stay where they were pushed: hand in the stones of another sim to go on with those.
      stones: freshStones(course, stones),
      // The cup as this ball sees it. On a turntable it moves.
      well: course.ride ? { ...course.well, ...cupSpot(course, t) } : course.well,
      ball: {
        x: course.tee[0], y: course.tee[1], vx: 0, vy: 0, z: 0, vz: 0,
        state: 'rest', surface: 'felt', tube: null, tubeT: 0, tubeSpeed: 0,
        onJump: null, anchorX: 0, anchorY: 0, anchorT: 0, rollT: 0,
        well: null, cupT: 0, fell: false, enterV: 0, chute: null, hugT: -1, wx: 0, wy: 0, wz: 0, hop: false, loop: null, still: false,
        lift: null, cannon: null, fuse: 0, deck: null, tipped: false, off: false, shot: false, kept: false, gulp: null, bumps: 0,
      },
    }
  }

  const cupSpot = (course, t) => { const c = cupAt(course, t); return { x: c.x, y: c.y } }

  const freshStones = (course, from) => course.stones.map((s, i) => ({ x: s.x, y: s.y, vx: 0, vy: 0, turn: 0, spin: 0, ...from?.[i], r: s.r }))

  /** Put the curling stones back where they belong, for the next player. */
  function resetStones(sim) { sim.stones = freshStones(sim.course) }

  function place(sim, x, y) {
    // Where it lay on a drawbridge there may be no bridge now: back to the shore.
    for (const d of sim.course.drawbridges) {
      const p = (d.x - x) * d.v[0] + (d.y - y) * d.v[1], q = (y - d.y) * d.v[0] - (x - d.x) * d.v[1], back = d.len - p + 12
      if (p > 0 && p <= d.len && Math.abs(q) <= d.w / 2) { x -= d.v[0] * back; y -= d.v[1] * back }
    }
    for (const s of sim.stones) {
      const dx = s.x - x, dy = s.y - y, d = Math.hypot(dx, dy) || 1, min = s.r + BALL_R + 0.5
      if (d < min) { s.x = x + (dx / d) * min; s.y = y + (dy / d) * min }
    }
    Object.assign(sim.ball, { x, y, vx: 0, vy: 0, z: 0, vz: 0, state: 'rest', tube: null, onJump: null, well: null, cupT: 0, fell: false, chute: null, wx: 0, wy: 0, wz: 0, hop: false, loop: null, still: false, lift: null, cannon: null, deck: null, tipped: false, off: false, shot: false, kept: false, gulp: null })
  }

  function putt(sim, angle, power) {
    const b = sim.ball
    const v = MAX_SPEED * Math.max(0.03, Math.min(1, power))
    b.vx = Math.cos(angle) * v
    b.vy = Math.sin(angle) * v
    wake(sim)
  }

  function wake(sim) {
    const b = sim.ball
    b.state = 'moving'
    b.rollT = 0
    b.bumps = 0
    b.anchorX = b.x
    b.anchorY = b.y
    b.anchorT = sim.t
  }

  /** Bounce off a surface with unit normal n, itself moving at (sx, sy). Returns the impact speed. */
  function bounce(b, nx, ny, e, sx = 0, sy = 0, kick = 0) {
    const vn = (b.vx - sx) * nx + (b.vy - sy) * ny
    if (vn >= 0) return 0
    const out = Math.max(vn < -24 ? -vn * e : 0, kick)
    b.vx += (out - vn) * nx
    b.vy += (out - vn) * ny
    return -vn
  }

  function hitCapsule(sim, ax, ay, bx, by, rad, e, velAt, type) {
    const b = sim.ball
    const dx = bx - ax, dy = by - ay
    const l2 = dx * dx + dy * dy
    let k = l2 ? ((b.x - ax) * dx + (b.y - ay) * dy) / l2 : 0
    k = k < 0 ? 0 : k > 1 ? 1 : k
    const px = ax + dx * k, py = ay + dy * k
    let nx = b.x - px, ny = b.y - py
    const d2 = nx * nx + ny * ny
    const min = BALL_R + rad
    if (d2 >= min * min) return false
    const d = Math.sqrt(d2) || 1e-6
    nx /= d
    ny /= d
    b.x = px + nx * min
    b.y = py + ny * min
    const s = velAt ? velAt(px, py) : null
    const v = bounce(b, nx, ny, e, s ? s[0] : 0, s ? s[1] : 0)
    if (v > 18) sim.events.push({ type, v, x: px, y: py })
    return true
  }

  function collideMovers(sim) {
    const { course, ball: b, t } = sim
    let hit = collideLandmarks(sim)
    if (b.z > 26) return hit
    for (const r of course.rotors) {
      if (Math.hypot(b.x - r.x, b.y - r.y) > r.len + BALL_R + 10) continue
      const base = rotorAngle(r, t)
      const vel = (px, py) => [-(py - r.y) * r.speed, (px - r.x) * r.speed]
      for (let i = 0; i < r.arms; i++) {
        const a = base + (i / r.arms) * Math.PI * 2
        hit = hitCapsule(sim, r.x, r.y, r.x + Math.cos(a) * r.len, r.y + Math.sin(a) * r.len, r.w / 2, 0.55, vel, 'wood') || hit
      }
      hit = hitCapsule(sim, r.x, r.y, r.x, r.y, r.hub, 0.7, null, 'wood') || hit
    }
    for (const s of course.sliders) {
      const c = sliderAt(s, t)
      const v = [c.vx, c.vy]
      hit = hitCapsule(sim, c.x - s.half[0], c.y - s.half[1], c.x + s.half[0], c.y + s.half[1], s.r, 0.65, () => v, 'wood') || hit
    }
    for (const g of course.gates) {
      if (gateDown(g, t) > 0.5) continue
      hit = hitCapsule(sim, g.a[0], g.a[1], g.b[0], g.b[1], GATE_R, 0.6, null, 'wood') || hit
    }
    return hit
  }

  const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v)

  /** Something moving at (sx, sy) touches the ball: out along the unit normal n, a little at a time so that it never jumps. */
  function shove(sim, nx, ny, depth, e, sx, sy, type, most = 3) {
    const b = sim.ball, d = Math.min(most, depth)
    b.x += nx * d
    b.y += ny * d
    const v = bounce(b, nx, ny, e, sx, sy)
    if (v > 18) sim.events.push({ type, v, x: b.x - nx * BALL_R, y: b.y - ny * BALL_R })
    return true
  }

  function collideLandmarks(sim) {
    const { course, ball: b, t } = sim
    let hit = false
    for (const s of course.sails) hit = hitSail(sim, s) || hit
    const r = course.ride
    if (r && b.z < 40 && Math.hypot(b.x - r.x, b.y - r.y) < r.r + BALL_R) {
      hit = hitCapsule(sim, r.x, r.y, r.x, r.y, r.column, 0.7, null, 'wood') || hit
      for (const h of r.riders) {
        const p = riderAt(r, h, t), v = [p.vx, p.vy]
        if (!hitCapsule(sim, p.x, p.y, p.x, p.y, h.r, 0.7, () => v, 'wood')) continue
        hit = true
        // A ball that only leans on a horse is kicked past it, or it would ride along for ever.
        if (Math.hypot(b.vx - p.vx, b.vy - p.vy) < 30) {
          const nx = b.x - p.x, ny = b.y - p.y, d = Math.hypot(nx, ny), k = ((p.x - r.x) * ny - (p.y - r.y) * nx < 0 ? -90 : 90) / d
          b.vx = p.vx + (nx / d) * 20 - ny * k
          b.vy = p.vy + (ny / d) * 20 + nx * k
        }
      }
    }
    for (const tr of course.trains) if (b.z < TRAIN.h) hit = hitTrain(sim, tr) || hit
    for (const d of course.drawbridges) {
      const up = bridgeUp(d, t)
      if (up < BRIDGE_DOWN || b.deck === d || b.z > d.len * Math.sin((up * Math.PI) / 2)) continue
      hit = hitCapsule(sim, ...d.a, ...d.b, BRIDGE_R, 0.5, null, 'bridge') || hit
    }
    return hit
  }

  /** A mill's blades: each is a plank in the upright plane through the axle. The nearest point of it to the ball decides. */
  function hitSail(sim, s) {
    const b = sim.ball, v = s.v, dx = b.x - s.x, dy = b.y - s.y
    let hit = false
    for (let k = 0; k < 4; k++) {
      const along = (b.x - s.x) * v[0] + (b.y - s.y) * v[1]
      if (Math.abs(along) > SAIL_T + BALL_R) return hit
      const across = (b.y - s.y) * v[0] - (b.x - s.x) * v[1], up = b.z + BALL_R - s.hub
      if (Math.hypot(across, up) > s.len + s.w) return hit
      const a = sailAngle(s, sim.t) + (k * Math.PI) / 2, ca = Math.cos(a), sa = Math.sin(a)
      const r = across * sa - up * ca, q = across * ca + up * sa // along the blade, and across it
      const cr = clamp(r, 0, s.len), cq = clamp(q, -s.w / 2, s.w / 2)
      const nr = r - cr, nq = q - cq
      let nl = along - clamp(along, -SAIL_T, SAIL_T), d = Math.hypot(nr, nq, nl), gap = BALL_R - d
      if (d >= BALL_R) continue
      // Right inside the plank: out in front of the mill if at all possible, never against its wall.
      if (d < 1e-6) {
        nl = along < 4 ? -1 : 1
        d = 1
        gap = BALL_R + SAIL_T - along * nl
      }
      const push = s.speed * (cr * ca - cq * sa) // how fast the blade moves sideways there
      let na = nr * sa + nq * ca
      // From above it squeezes the ball out the way it is going.
      if (Math.hypot(na, nl) < 0.2 * d) na = 0.2 * d * (Math.sign(push) || 1)
      const m = Math.hypot(na, nl), hl = nl / m, ha = na / m
      hit = shove(sim, hl * v[0] - ha * v[1], hl * v[1] + ha * v[0], gap / Math.max(0.4, m / d), 0.55, -push * v[1], push * v[0], 'sail', 1.6)
      const on = b.vx * v[0] + b.vy * v[1]
      if (Math.abs(on) < 60 && along < 4) {
        // Dawdling in front of the door it is thrown back, so it can't be batted about between blades and wall.
        b.vx -= v[0] * (on + 80)
        b.vy -= v[1] * (on + 80)
      }
      if (Math.abs(hl) > 0.7) {
        // Flat against the blade: it drags the ball along sideways.
        const drag = (push - (b.vy * v[0] - b.vx * v[1])) * 0.3
        b.vx -= v[1] * drag
        b.vy += v[0] * drag
      }
    }
    return hit
  }

  function hitTrain(sim, tr) {
    const b = sim.ball
    let hit = false
    for (let i = 0; i < tr.count; i++) for (let k = 0; k <= tr.cars; k++) {
      const p = trainAt(tr, sim.t, i, k), dx = b.x - p.x, dy = b.y - p.y, half = (k ? TRAIN.car : TRAIN.engine) / 2, wide = TRAIN.w / 2
      if (dx * dx + dy * dy > 1700) continue
      const c = Math.cos(p.angle), s = Math.sin(p.angle), l = dx * c + dy * s, q = dy * c - dx * s
      let nl = l - clamp(l, -half, half), nq = q - clamp(q, -wide, wide), d = Math.hypot(nl, nq), gap = BALL_R - d
      if (d >= BALL_R) continue
      if (d < 1e-6) { nq = Math.sign(q) || 1; d = 1; gap = BALL_R + wide - Math.abs(q) }
      nl /= d
      nq /= d
      hit = shove(sim, nl * c - nq * s, nl * s + nq * c, gap, 0.45, p.vx - p.turn * dy, p.vy + p.turn * dx, 'train')
    }
    return hit
  }

  /** The step at the edge of a terrace: a wall from below, and an edge to roll over from above. */
  function collideLedges(sim) {
    const { course, ball: b } = sim, foot = levelAt(course, b.x, b.y) + b.z
    for (const s of course.ledges) {
      if (!beside(b, s.side, BALL_R)) continue
      const ex = s.bx - s.ax, ey = s.by - s.ay, k = clamp(((b.x - s.ax) * ex + (b.y - s.ay) * ey) / (ex * ex + ey * ey), 0, 1)
      const px = s.ax + ex * k, py = s.ay + ey * k, d = Math.hypot(b.x - px, b.y - py)
      if (d >= BALL_R || inPoly(s.area, b.x, b.y)) continue
      const top = levelAt(course, px - s.nx * 0.5, py - s.ny * 0.5), low = levelAt(course, px + s.nx * 0.5, py + s.ny * 0.5)
      if (top - low < 1.5) continue
      const c = foot + BALL_R - top // the ball's middle above the edge
      const min = c <= 0 ? BALL_R : c < BALL_R ? Math.sqrt(BALL_R * BALL_R - c * c) : 0
      if (d >= min) continue
      const nx = d > 1e-6 ? (b.x - px) / d : s.nx, ny = d > 1e-6 ? (b.y - py) / d : s.ny
      b.x = px + nx * min
      b.y = py + ny * min
      const v = bounce(b, nx, ny, 0.5)
      if (v > 18) sim.events.push({ type: 'wall', v, x: px, y: py })
      // Rolling off slowly, it still comes clear of the edge.
      const out = b.vx * nx + b.vy * ny
      if (b.off && out < 45) { b.vx += nx * (45 - out); b.vy += ny * (45 - out) }
    }
  }

  /** Cheap reject before the full test: is this side (x1, y1, x2, y2) anywhere near? */
  const beside = (b, s, r) => b.x >= Math.min(s[0], s[2]) - r && b.x <= Math.max(s[0], s[2]) + r && b.y >= Math.min(s[1], s[3]) - r && b.y <= Math.max(s[1], s[3]) + r

  function collideStatic(sim) {
    const { course, ball: b } = sim
    for (const s of course.solids) {
      // A ball just fired comes out of the barrel, over the cannon's own carriage.
      if (b.z > s.h || (b.shot && b.vz > 0)) continue
      for (const q of s.segs) if (beside(b, q, BALL_R)) hitCapsule(sim, ...q, 0, 0.7, null, 'wall')
    }
    if (course.ledges.length) {
      collideLedges(sim)
      if (b.z > WALL_H) {
        // Falling off a terrace it can clear a rim, but never the rail round the course.
        const foot = levelAt(course, b.x, b.y) + b.z
        course.segs.forEach((s, i) => { if (beside(b, s, BALL_R) && (foot <= s[4] + WALL_H || (b.off && i < course.rails))) hitCapsule(sim, s[0], s[1], s[2], s[3], 0, 0.76, null, 'wall') })
      }
    }
    // A hop off the rim of the cup is never high enough to leave the course.
    if (b.z > WALL_H && !b.hop) {
      // Nor is one off jelly that lies close to the rail.
      if (b.kept) for (let i = 0; i < course.rails; i++) if (beside(b, course.segs[i], BALL_R)) hitCapsule(sim, ...course.segs[i].slice(0, 4), 0, 0.76, null, 'wall')
      return
    }
    for (const s of course.segs) {
      if (beside(b, s, BALL_R)) hitCapsule(sim, s[0], s[1], s[2], s[3], 0, 0.76, null, 'wall')
    }
    for (const t of course.tubes) hitCapsule(sim, ...t.spout, SPOUT_R, 0.6, null, 'wall')
    for (const p of course.posts) hitCapsule(sim, p[0], p[1], p[0], p[1], p[2], course.def.pinball ? 0.88 : 0.76, null, 'wall')
    for (const g of course.bumpers) {
      const nx = b.x - g[0], ny = b.y - g[1]
      const d = Math.hypot(nx, ny) || 1e-6
      const min = BALL_R + g[2]
      if (d >= min) continue
      b.x = g[0] + (nx / d) * min
      b.y = g[1] + (ny / d) * min
      // On a tilted table a ball would roll back at the same gumball for ever, so those tire.
      const v = bounce(b, nx / d, ny / d, 0.95, 0, 0, g[3] ? (course.def.kick || 250) * 0.86 ** b.bumps++ : 250)
      if (v > 5) sim.events.push({ type: 'bumper', v, x: g[0], y: g[1], ref: g })
    }
  }

  /**
   * The ball touches something with unit normal n: bounce, and let friction trade speed for spin, as a solid
   * sphere does. Slower than `soft` it does not bounce. Returns the impact speed.
   */
  function touch(b, nx, ny, nz, e, mu, soft) {
    const vn = b.vx * nx + b.vy * ny + b.vz * nz
    if (vn >= 0) return 0
    const push = -vn * (vn < -soft ? 1 + e : 1)
    // How the skin of the ball slides over the surface where they touch.
    const ox = b.vx - BALL_R * (b.wy * nz - b.wz * ny), oy = b.vy - BALL_R * (b.wz * nx - b.wx * nz), oz = b.vz - BALL_R * (b.wx * ny - b.wy * nx)
    const sx = ox - vn * nx, sy = oy - vn * ny, sz = oz - vn * nz
    const slide = Math.hypot(sx, sy, sz)
    b.vx += nx * push
    b.vy += ny * push
    b.vz += nz * push
    if (slide > 1e-6) {
      const k = -Math.min(mu * push, (slide * 2) / 7) / slide
      const px = sx * k, py = sy * k, pz = sz * k, q = -2.5 / BALL_R
      b.vx += px
      b.vy += py
      b.vz += pz
      b.wx += q * (ny * pz - nz * py)
      b.wy += q * (nz * px - nx * pz)
      b.wz += q * (nx * py - ny * px)
    }
    return -vn
  }

  /** The ball has rolled over the edge of the cup or of a tunnel. */
  function enterWell(sim, w) {
    const b = sim.ball
    // A cup on a turntable: in it, speeds count from the cup.
    if (w === sim.well && sim.course.ride) { const c = cupAt(sim.course, sim.t); b.vx -= c.vx; b.vy -= c.vy }
    b.deck = b.gulp = null
    b.off = b.shot = b.kept = false
    Object.assign(b, {
      well: w, cupT: 0, vz: 0, hop: false, fell: false, z: ropeLift(w, Math.hypot(b.x - w.x, b.y - w.y)),
      wx: -b.vy / BALL_R, wy: b.vx / BALL_R, wz: 0, enterV: Math.hypot(b.vx, b.vy),
    })
  }

  /** How far the rope round a tunnel lifts a ball whose centre is d from the middle. The cup has no rope. */
  function ropeLift(w, d) {
    const reach = BALL_R + w.rope, k = reach * reach - (d - w.r) * (d - w.r)
    return w.rope && k > 0 ? Math.max(0, w.up + Math.sqrt(k) - BALL_R) : 0
  }

  /** The same at any spot of the course. */
  function ropeAt(course, x, y) {
    let h = 0
    for (const t of course.tubes || []) h = Math.max(h, ropeLift(ROPE, Math.hypot(x - t.in[0], y - t.in[1])))
    return h
  }

  /**
   * In or over the cup or a tunnel. The ball is a spinning sphere, the rim a ring at turf height: where they touch
   * decides everything, so dropping in, rattling, lipping out and hopping over all come from the same few lines.
   */
  function stepWell(sim) {
    const { ball: b } = sim, w = b.well
    b.cupT += DT
    b.vz -= (b.z + BALL_R > w.up ? CUP_G : WELL_G) * DT
    b.x += b.vx * DT
    b.y += b.vy * DT
    b.z += b.vz * DT
    let dx = b.x - w.x, dy = b.y - w.y
    let d = Math.hypot(dx, dy) || 1e-6
    dx /= d
    dy /= d
    const h = b.z + BALL_R - w.up // the ball's centre, above the rim's
    const say = (type, v) => sim.events.push({ type, v, x: b.x, y: b.y })

    // The way into the pipe, at the bottom of a tunnel.
    const doorway = b.fell && w.tube && dx * w.tube.u[0] + dy * w.tube.u[1] > 0.75 && b.z < 16 - w.depth
    if (h > 0) {
      // Rim: the nearest point of the ring is straight out from the middle.
      const gap = d - w.r // below zero while the centre is over the hole
      const l = Math.hypot(gap, h), reach = BALL_R + w.rope
      if (gap < 0 && l < reach) {
        const nr = gap / l, nz = h / l
        b.x += dx * nr * (reach - l)
        b.y += dy * nr * (reach - l)
        b.z += nz * (reach - l)
        const v = touch(b, dx * nr, dy * nr, nz, w.rope ? 0.3 : RIM_E, 0.12, 60)
        if (v > 60) say(w.rope ? 'rope' : 'lip', v)
      }
    } else if (d > w.r - w.rope - BALL_R && !doorway) {
      const push = d - (w.r - w.rope - BALL_R)
      b.x -= dx * push
      b.y -= dy * push
      const v = touch(b, -dx, -dy, 0, WELL_E, 0.22, 38)
      b.hugT = sim.t
      if (v > 38) say(w.tube ? 'shaft' : 'rattle', v)
    }

    if (b.z <= -w.depth) {
      b.z = -w.depth
      const v = touch(b, 0, 0, 1, FLOOR_E, 0.35, 55)
      if (v > 55) say(w.tube ? 'shaft' : 'cupFloor', v)
      if (!b.fell) {
        b.fell = true
        if (!w.tube) { b.state = 'sunk'; say('sunk', v) }
      }
      if (w.tube) {
        // The floor leads into the pipe.
        b.vx += w.tube.u[0] * 900 * DT
        b.vy += w.tube.u[1] * 900 * DT
      } else {
        // It is a shallow dish: the ball sways to and fro, slower and slower.
        const at = Math.hypot(b.x - w.x, b.y - w.y)
        b.vx -= (b.x - w.x) * DISH * DT
        b.vy -= (b.y - w.y) * DISH * DT
        const speed = Math.hypot(b.vx, b.vy), k = Math.max(0, 1 - (CUP_MU * DT) / (speed || 1))
        b.vx *= k
        b.vy *= k
        b.wx *= k
        b.wy *= k
        b.wz *= 1 - 3 * DT
        if (Math.abs(b.vz) < 1 && speed < 2.5 && at * DISH < CUP_MU * 1.4) stop(b)
      }
    }
    if (b.state === 'sunk') { if (b.cupT > 6) stop(b); return }

    d = Math.hypot(b.x - w.x, b.y - w.y)
    if (b.fell) {
      if (d > w.r - w.rope || b.cupT > 2) enterPipe(sim, w.tube)
    } else if (d >= w.r) {
      // Out again. Whatever it has left upwards becomes a small hop.
      if (w === sim.well && sim.course.ride) { const c = cupAt(sim.course, sim.t); b.vx += c.vx; b.vy += c.vy }
      b.well = null
      b.cupT = 0
      b.z = Math.max(0, b.z - ropeLift(w, d))
      b.hop = b.vz > 40
      if (!b.hop) { b.z = 0; b.vz = 0 }
      b.anchorX = b.x
      b.anchorY = b.y
      b.anchorT = sim.t
      say('lipOut', Math.hypot(b.vx, b.vy))
    } else if (b.cupT > 4) {
      // Balanced on the rim to the last grain of sugar: let it have the hole.
      b.vx = b.vy = 0
      b.x = w.x
      b.y = w.y
    }
  }

  /** The turntable takes the cup along, and a ball that is in it. */
  function rideCup(sim) {
    const { course, ball: b, well: w } = sim, c = cupAt(course, sim.t)
    if (b.well === w) {
      const a = course.ride.speed * DT, s = Math.sin(a), k = Math.cos(a), dx = b.x - w.x, dy = b.y - w.y, { vx, vy } = b
      b.x = c.x + dx * k - dy * s
      b.y = c.y + dx * s + dy * k
      b.vx = vx * k - vy * s
      b.vy = vx * s + vy * k
    }
    w.x = c.x
    w.y = c.y
  }

  function stop(b) { b.vx = b.vy = b.vz = b.wx = b.wy = b.wz = 0; b.still = true }

  /** Down the pipe out of sight. The drop makes the ball faster, so a high tunnel spits it out harder. */
  function enterPipe(sim, tube) {
    const b = sim.ball
    const speed = Math.min(480, Math.sqrt((0.5 * b.enterV) ** 2 + 1.5 * GRAVITY * Math.max(0, tube.drop)))
    b.state = 'tube'
    b.well = null
    b.tube = tube
    b.tubeSpeed = Math.max(230, speed)
    b.tubeDur = b.tubeT = Math.max(0.5, Math.hypot(tube.out[0] - tube.in[0], tube.out[1] - tube.in[1]) / 430)
    b.knocks = 0
    b.z = b.vz = 0
    sim.events.push({ type: 'tubeIn', x: b.x, y: b.y })
  }

  function stepPipe(sim) {
    const b = sim.ball, { tube } = b
    b.tubeT -= DT
    // Where the pipe bends the ball knocks against it.
    if (1 - b.tubeT / b.tubeDur > (b.knocks + 1) * 0.28 && b.knocks < 3) {
      b.knocks++
      sim.events.push({ type: 'tubeKnock', v: 80 + 60 * b.knocks, x: b.x, y: b.y })
    }
    if (b.tubeT > 0) return
    // It comes rolling out of the dark, along the end of the pipe.
    Object.assign(b, {
      state: 'moving', tube: null, chute: tube, z: SPOUT_UP,
      x: tube.out[0] - tube.v[0] * SPOUT_IN, y: tube.out[1] - tube.v[1] * SPOUT_IN,
      vx: tube.v[0] * b.tubeSpeed, vy: tube.v[1] * b.tubeSpeed,
    })
    sim.events.push({ type: 'tubeOut', v: b.tubeSpeed, x: tube.out[0], y: tube.out[1] })
  }

  function stepChute(sim) {
    const b = sim.ball, { v, out } = b.chute
    b.x += b.vx * DT
    b.y += b.vy * DT
    if ((b.x - out[0]) * v[0] + (b.y - out[1]) * v[1] < 0) return
    Object.assign(b, { chute: null, x: out[0], y: out[1], anchorX: out[0], anchorY: out[1], anchorT: sim.t })
  }

  /** Round a loop on speed alone. Too slow and it rolls back, or drops off the top. */
  function stepLoop(sim) {
    const { ball: b } = sim
    const o = b.loop, l = o.l
    o.v -= (GRAVITY * Math.sin(o.th) + o.v * 0.12) * DT
    o.th += (o.v / l.r) * DT
    // Past halfway up, only speed holds it to the track.
    if (Math.cos(o.th) < 0 && o.v * o.v < -GRAVITY * l.r * Math.cos(o.th)) {
      const at = loopAt(l, o.th, o.q, o.back)
      const flat = o.v * Math.cos(o.th)
      // The ball hangs inside the track: its lowest point, not where it touched.
      const inward = -BALL_R * Math.sin(o.th)
      Object.assign(b, { state: 'moving', loop: null, x: at.x + l.v[0] * inward, y: at.y + l.v[1] * inward, z: Math.max(1, at.z - BALL_R * (1 - Math.cos(o.th))), vx: l.v[0] * flat, vy: l.v[1] * flat, vz: o.v * Math.sin(o.th) })
      sim.events.push({ type: 'loopDrop', v: Math.abs(o.v), x: b.x, y: b.y })
      return
    }
    const done = o.th <= 0 || o.th >= Math.PI * 2
    const at = loopAt(l, Math.max(0, Math.min(Math.PI * 2, o.th)), o.q, o.back)
    b.x = at.x
    b.y = at.y
    b.z = at.z
    if (!done) { b.vx = l.v[0] * o.v * Math.cos(o.th); b.vy = l.v[1] * o.v * Math.cos(o.th); return }
    Object.assign(b, {
      state: 'moving', loop: null, z: 0, vz: 0, vx: l.v[0] * o.v, vy: l.v[1] * o.v,
      // Clear of the way in, so it does not go straight round again.
      x: at.x + l.v[0] * Math.sign(o.v), y: at.y + l.v[1] * Math.sign(o.v),
      anchorX: at.x, anchorY: at.y, anchorT: sim.t,
    })
    sim.events.push({ type: 'loopOut', v: Math.abs(o.v), x: b.x, y: b.y })
  }

  /** A bucket of the wheel takes the ball if one is at the dock just now. */
  function boardWheel(sim) {
    const { ball: b, t } = sim
    for (const w of sim.course.wheels) {
      if (b.x < w.from[0] || b.x > w.from[0] + 14 || Math.abs(b.y - w.from[1]) > w.dock / 2 || b.vx <= 0) continue
      for (let k = 0; k < w.buckets; k++) {
        const a = bucketAt(w, t, k).a, c = a - Math.PI * 2 * Math.round(a / (Math.PI * 2))
        if (c < BUCKET[0] || c > BUCKET[1]) continue
        sim.events.push({ type: 'liftIn', v: Math.hypot(b.vx, b.vy), x: b.x, y: b.y })
        Object.assign(b, { state: 'lift', vx: 0, vy: 0, vz: 0, lift: { w, k, at: t, x: b.x, y: b.y, z: levelAt(sim.course, b.x, b.y) } })
        return true
      }
    }
    return false
  }

  /** Up and over with the wheel, and out at the top end. */
  function stepLift(sim) {
    const { course, ball: b } = sim, { w, k, at, x, y, z } = b.lift, p = bucketAt(w, sim.t, k)
    const ease = q => { q = clamp(q, 0, 1); return q * q * (3 - 2 * q) }
    const high = levelAt(course, ...w.to), end = Math.PI - Math.asin((high + BALL_R - w.axle) / w.r)
    const a = p.a - Math.PI * 2 * Math.floor((p.a + Math.PI / 2) / (Math.PI * 2))
    const f = ease((sim.t - at) / LIFT_IN), g = ease((a - end + LIFT_OUT) / LIFT_OUT)
    const mix = (from, over, to) => { const q = from + (over - from) * f; return q + (to - q) * g }
    b.x = mix(x, p.x, w.to[0])
    b.y = mix(y, p.y, w.to[1])
    b.z = mix(z, p.z, high) - levelAt(course, b.x, b.y)
    if (a < end) return
    Object.assign(b, { state: 'moving', lift: null, x: w.to[0], y: w.to[1], z: 0, vz: 0, vx: w.out, vy: 0, anchorX: w.to[0], anchorY: w.to[1], anchorT: sim.t })
    sim.events.push({ type: 'liftOut', v: w.out, x: b.x, y: b.y })
  }

  /** The fuse burns, then off it goes: exactly fast enough to come down at `to`. */
  function stepCannon(sim) {
    const b = sim.ball, c = b.cannon, k = 1 - Math.exp(-14 * DT)
    const dx = c.to[0] - c.x, dy = c.to[1] - c.y, l = Math.hypot(dx, dy)
    b.fuse -= DT
    if (b.fuse > MUZZLE.t) {
      b.x += (c.x - b.x) * k
      b.y += (c.y - b.y) * k
      return
    }
    // Along the barrel, and out.
    const q = Math.min(1, 1 - b.fuse / MUZZLE.t), at = (q * MUZZLE.along) / l
    b.x = c.x + dx * at
    b.y = c.y + dy * at
    b.z = q * MUZZLE.up
    if (q < 1) return
    Object.assign(b, { state: 'moving', cannon: null, shot: true, vx: (c.to[0] - b.x) / c.hang, vy: (c.to[1] - b.y) / c.hang, vz: (GRAVITY * c.hang) / 2 - b.z / c.hang })
    b.gulp = null
    sim.events.push({ type: c.hidden ? 'spit' : 'cannonFire', v: Math.hypot(b.vx, b.vy, b.vz), x: b.x, y: b.y })
  }

  /** Is the ball on a drawbridge? b.deck remembers which, until the ball is clear of its hinge. p: how far before the hinge. */
  function findDeck(sim) {
    const b = sim.ball
    for (const d of sim.course.drawbridges) {
      const p = (d.x - b.x) * d.v[0] + (d.y - b.y) * d.v[1], q = (b.y - d.y) * d.v[0] - (b.x - d.x) * d.v[1]
      const on = Math.abs(q) <= d.w / 2 && p > -BALL_R - BRIDGE_R && p <= d.len
      if (b.deck === d) { if (!on) b.deck = null } else if (on && bridgeUp(d, sim.t) < BRIDGE_DOWN) b.deck = d
      if (b.deck === d) return p
    }
    return 0
  }

  /** A rising bridge lifts the ball and lets it slide down to the hinge. Its speed counts along the deck. */
  function stepDeck(sim) {
    const b = sim.ball, p = findDeck(sim)
    if (!b.deck) return
    const a = (bridgeUp(b.deck, sim.t) * Math.PI) / 2, a0 = (bridgeUp(b.deck, sim.t - DT) * Math.PI) / 2, v = b.deck.v
    if (a <= 0) { b.tipped = false; return }
    if (!b.tipped) { b.tipped = true; sim.events.push({ type: 'bridge', v: 90, x: b.x, y: b.y }) }
    let u = b.vx * v[0] + b.vy * v[1], more = GRAVITY * Math.sin(a) * DT
    if (p <= 0 || a > 1.35) more = Math.max(more, 120 - u)
    u += more
    let shift = 0
    if (p > 0) {
      const s = p / Math.max(0.02, Math.cos(a0))
      if (s > b.deck.len + 1) {
        // Over the far end: it drops from there.
        b.z = b.deck.len * Math.sin(a)
        b.deck = null
        return true
      }
      shift = p - s * Math.cos(a) - u * (1 - Math.cos(a)) * DT
    }
    b.vx += v[0] * more
    b.vy += v[1] * more
    b.x += v[0] * shift
    b.y += v[1] * shift
  }

  /** How high the deck of a drawbridge under the ball is. */
  function deckLift(b, t) {
    if (!b.deck) return 0
    const { x, y, v, len } = b.deck, a = (bridgeUp(b.deck, t) * Math.PI) / 2, p = Math.max(0, (x - b.x) * v[0] + (y - b.y) * v[1])
    return 1 + Math.min(len, p * Math.tan(Math.min(a, 1.56)))
  }

  /** A stone against a wall or a post: the nearest point of the line from a to b. */
  function stoneWall(s, ax, ay, bx, by, rad) {
    const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy
    const k = l2 ? clamp(((s.x - ax) * dx + (s.y - ay) * dy) / l2, 0, 1) : 0
    const nx = s.x - ax - dx * k, ny = s.y - ay - dy * k, d = Math.hypot(nx, ny) || 1e-6, min = s.r + rad
    if (d >= min) return 0
    s.x += (nx / d) * (min - d)
    s.y += (ny / d) * (min - d)
    return bounce(s, nx / d, ny / d, 0.6)
  }

  /** Two round things of mass m1 and m2 knock together. Returns how hard. */
  function knock(a, ra, m1, b, rb, m2, e) {
    let nx = b.x - a.x, ny = b.y - a.y
    const d = Math.hypot(nx, ny) || 1e-6, min = ra + rb
    if (d >= min) return -1
    nx /= d
    ny /= d
    const all = m1 + m2, gap = min - d
    a.x -= nx * gap * (m2 / all)
    a.y -= ny * gap * (m2 / all)
    b.x += nx * gap * (m1 / all)
    b.y += ny * gap * (m1 / all)
    const rx = b.vx - a.vx, ry = b.vy - a.vy, vn = rx * nx + ry * ny, side = ry * nx - rx * ny
    // Glancing blows set the stones spinning.
    if (a.spin != null) a.spin += side * 0.012
    if (b.spin != null) b.spin += side * 0.012
    if (vn >= 0) return 0
    const j = (-(1 + e) * vn) / all
    a.vx -= nx * j * m2
    a.vy -= ny * j * m2
    b.vx += nx * j * m1
    b.vy += ny * j * m1
    return -vn
  }

  const rolling = s => s.vx || s.vy

  /** Curling stones slide, spin and knock each other. The cup's edge slopes away from it, so none can stay on top. */
  function stepStones(sim) {
    const { stones, course, ball: b, well } = sim
    const free = (b.state === 'moving' || b.state === 'rest') && !b.well && b.z < STONE.h
    const over = s => Math.hypot(s.x - well.x, s.y - well.y) < s.r + CUP_R + 2
    if (!stones.some(s => rolling(s) || over(s)) && !(free && stones.some(s => Math.abs(s.x - b.x) < s.r + 12 && Math.abs(s.y - b.y) < s.r + 12))) return
    const say = (v, x, y) => { if (v > 18) sim.events.push({ type: 'stone', v, x, y }) }
    for (const s of stones) {
      const dx = s.x - well.x, dy = s.y - well.y, d = Math.hypot(dx, dy), on = over(s)
      if (on) {
        // Dead centre there is no way out, so it goes on the way it came.
        const k = d > 0.5 ? [dx / d, dy / d] : rolling(s) ? [s.vx / Math.hypot(s.vx, s.vy), s.vy / Math.hypot(s.vx, s.vy)] : [1, 0]
        s.vx += k[0] * STONE_OFF * DT
        s.vy += k[1] * STONE_OFF * DT
      }
      const v = Math.hypot(s.vx, s.vy), loss = (STONE.mu + STONE.drag * v) * DT
      if (v <= loss) { if (!on) s.vx = s.vy = 0 }
      else { s.vx -= (s.vx / v) * loss; s.vy -= (s.vy / v) * loss }
      s.x += s.vx * DT
      s.y += s.vy * DT
      s.turn += s.spin * DT
      s.spin = rolling(s) ? s.spin * (1 - 0.8 * DT) : 0
      for (const q of course.segs) if (beside(s, q, s.r)) say(stoneWall(s, q[0], q[1], q[2], q[3], 0), s.x, s.y)
      for (const p of course.posts) say(stoneWall(s, p[0], p[1], p[0], p[1], p[2]), s.x, s.y)
    }
    stones.forEach((s, i) => { for (const o of stones.slice(i + 1)) say(knock(s, s.r, 1, o, o.r, 1, 0.85), (s.x + o.x) / 2, (s.y + o.y) / 2) })
    if (!free) return
    for (const s of stones) {
      const v = knock(s, s.r, STONE.m, b, BALL_R, 1, 0.8)
      if (v < 0) continue
      say(v, (s.x + b.x) / 2, (s.y + b.y) / 2)
      if (b.state === 'rest' && v > 0) wake(sim)
    }
  }

  function splash(sim) {
    const b = sim.ball
    b.state = 'splash'
    sim.events.push({ type: 'splash', x: b.x, y: b.y })
  }

  /** Where the turf drops away under the ball, the ball is that much above it. Returns how high the turf is now. */
  function overLedge(sim, from, air) {
    const b = sim.ball, now = levelAt(sim.course, b.x, b.y), drop = from - now
    if (air) {
      b.z += drop
      b.off ||= drop > 1.5
    } else if (drop > 1.5) {
      Object.assign(b, { z: drop, vz: 0, off: true })
      sim.events.push({ type: 'ledge', v: Math.hypot(b.vx, b.vy), x: b.x, y: b.y })
    }
    return now
  }

  /** Came down on the roof of something? It bounces off, and always over the side in the end. */
  function onRoof(sim) {
    const { course, ball: b } = sim
    const top = (z, poly) => {
      b.z = z
      b.vz = Math.max(110, -b.vz * 0.5)
      const v = Math.hypot(b.vx, b.vy)
      if (v < 70) {
        // Over the nearest side, and not away from the middle: along a wall that leads into the next tower, for ever.
        let near = 1e9
        for (let i = 0; i < poly.length; i++) {
          const [px, py] = poly[i], [qx, qy] = poly[(i + 1) % poly.length], ex = qx - px, ey = qy - py
          const k = Math.max(0, Math.min(1, ((b.x - px) * ex + (b.y - py) * ey) / (ex * ex + ey * ey || 1)))
          const dx = px + ex * k - b.x, dy = py + ey * k - b.y, d = Math.hypot(dx, dy)
          if (d < 0.01 || d >= near) continue
          near = d
          b.vx = (dx / d) * 70
          b.vy = (dy / d) * 70
        }
      }
      sim.events.push({ type: 'wall', v: 200, x: b.x, y: b.y })
      return true
    }
    for (const s of course.solids) if (b.z < s.h && inPoly(s.poly, b.x, b.y)) return top(s.h, s.poly)
    if (!course.ledges.length) return false
    const here = levelAt(course, b.x, b.y)
    return course.blocks.some((p, i) => b.z + here < course.tops[i] + WALL_H && inPoly(p, b.x, b.y) && top(course.tops[i] + WALL_H - here, p))
  }

  function step(sim) {
    sim.t += DT
    const { course, ball: b } = sim
    if (sim.stones.length) stepStones(sim)
    if (course.ride) rideCup(sim)

    if (b.well) {
      if (b.state === 'sunk' ? !b.still : b.state === 'moving') stepWell(sim)
      return
    }
    if (b.state === 'loop') return stepLoop(sim)
    if (b.state === 'lift') return stepLift(sim)
    if (b.state === 'cannon') return stepCannon(sim)

    if (b.state === 'rest') {
      // Something can still come along and nudge a resting ball.
      if (course.drawbridges.length) findDeck(sim)
      if (collideMovers(sim) || (b.deck && bridgeUp(b.deck, sim.t) > 0)) wake(sim)
      return
    }
    if (b.state === 'tube') {
      return stepPipe(sim)
    }
    if (b.state !== 'moving') return
    if (b.chute) return stepChute(sim)

    b.rollT += DT
    const air = b.z > 0 || b.vz > 0
    let ax = 0, ay = 0, carried = false

    if (air) {
      b.vz -= (b.hop ? CUP_G * 0.8 : GRAVITY) * DT
      b.z += b.vz * DT
    } else {
      for (const s of course.slopes) if (inPoly(s.area, b.x, b.y)) { ax += s.v[0] * s.a; ay += s.v[1] * s.a }
      for (const s of course.boosts) if (inPoly(s.area, b.x, b.y)) { ax += s.v[0] * s.a; ay += s.v[1] * s.a }
      for (const l of course.levels) if (l.to != null && inPoly(l.area, b.x, b.y)) {
        const [lo, hi] = span(l.area, l.v), k = (GRAVITY * (l.z - l.to)) / (hi - lo)
        ax += l.v[0] * k
        ay += l.v[1] * k
      }
      // The rope round a tunnel is a little hill.
      for (const { well: w } of course.tubes) {
        const dx = b.x - w.x, dy = b.y - w.y, d = Math.hypot(dx, dy)
        if (d < w.r || !ropeLift(w, d)) continue
        const k = Math.min(1, (d - w.r) / Math.sqrt((BALL_R + w.rope) ** 2 - (d - w.r) ** 2)) * ROPE_PUSH
        ax += (dx / d) * k
        ay += (dy / d) * k
      }
      for (const m of course.mounds) {
        const dx = b.x - m.x, dy = b.y - m.y
        const d = Math.hypot(dx, dy)
        if (d > m.r0 && d < m.r1) { ax += (dx / d) * m.a; ay += (dy / d) * m.a }
      }
      b.surface = inAny(course.sand, b.x, b.y) ? 'sand' : inAny(course.ice, b.x, b.y) ? 'ice' : 'felt'
      // How fast the floor itself is moving here.
      let ux = 0, uy = 0
      for (const s of course.belts) if (inPoly(s.area, b.x, b.y)) { ux = s.v[0] * s.speed; uy = s.v[1] * s.speed; b.surface = 'belt' }
      for (const s of course.floors) {
        const dx = b.x - s.x, dy = b.y - s.y, d = Math.hypot(dx, dy)
        if (d > s.r) continue
        ux = -dy * s.speed
        uy = dx * s.speed
        b.surface = 'disc'
        const push = s.cup ? RIDE_DOME : DOME
        ax += (dx / (d || 1)) * push
        ay += (dy / (d || 1)) * push
      }
      carried = b.surface === 'belt' || b.surface === 'disc'
      const f = SURFACE[b.surface]
      b.vx += ax * DT - ux
      b.vy += ay * DT - uy
      const v = Math.hypot(b.vx, b.vy)
      const loss = (f.mu + f.drag * v) * DT
      if (v <= loss) { b.vx = 0; b.vy = 0 } else { b.vx -= (b.vx / v) * loss; b.vy -= (b.vy / v) * loss }
      b.vx += ux
      b.vy += uy
    }

    // Keep a boosted or batted ball below the speed where it could skip through a wall.
    const sp = Math.hypot(b.vx, b.vy)
    if (sp > 1300) { b.vx *= 1300 / sp; b.vy *= 1300 / sp }

    if (course.drawbridges.length && !air && stepDeck(sim)) return
    const from = course.ledges.length ? levelAt(course, b.x, b.y) : 0
    b.x += b.vx * DT
    b.y += b.vy * DT
    const flat = course.ledges.length ? overLedge(sim, from, air) : from
    collideStatic(sim)
    collideMovers(sim)
    if (course.ledges.length) overLedge(sim, flat, air || b.z > 0)
    if (!air && b.z > 0) return

    const over = [sim.well, ...course.tubes.map(t => t.well)].find(w => Math.hypot(b.x - w.x, b.y - w.y) < w.r)

    if (air) {
      if (b.vz < 0 && !b.hop && onRoof(sim)) return
      // Coming down on top of a wall it bounces off again, unless it has stopped going anywhere.
      if (!b.hop && b.vz < 0 && b.z < WALL_H && Math.hypot(b.vx, b.vy) > 40 && inAny(course.blocks, b.x, b.y)) {
        b.z = WALL_H
        b.vz = Math.max(110, -b.vz * 0.5)
        sim.events.push({ type: 'wall', v: 200, x: b.x, y: b.y })
        return
      }
      if (b.z > 0) return
      if (over) return enterWell(sim, over)
      b.z = 0
      if (!inAny(course.fairway, b.x, b.y) || inAny(course.blocks, b.x, b.y)) {
        b.state = 'lost'
        sim.events.push({ type: 'lost', x: b.x, y: b.y })
        return
      }
      // Off a terrace into the drink: no skimming over it.
      if (b.off && inAny(course.water, b.x, b.y)) return splash(sim)
      sim.events.push({ type: 'land', v: b.hop ? 0 : -b.vz, x: b.x, y: b.y })
      if (b.shot) {
        // Fired from the cannon it comes down steeply: a thud, not a bounce over the next wall.
        b.shot = false
        b.vx *= 0.55
        b.vy *= 0.55
        b.vz *= 0.55
      }
      b.off = false
      b.vz = b.vz < (b.hop ? -160 : -130) ? -b.vz * 0.34 : 0
      if (!b.vz) b.hop = b.kept = false
      if (b.vz > 0) return
    }

    // Leaving the lip of a jump throws the ball up in proportion to its speed.
    let onJump = null
    for (const j of course.jumps) if (inPoly(j.area, b.x, b.y)) onJump = j
    if (b.onJump && !onJump) {
      const j = b.onJump
      const v = b.vx * j.v[0] + b.vy * j.v[1]
      if (v > 40) {
        b.vz = Math.min(v * 0.42, 250)
        b.onJump = null
        sim.events.push({ type: 'jump', v, x: b.x, y: b.y })
        return
      }
    }
    b.onJump = onJump

    if (course.wheels.length && boardWheel(sim)) return
    if (inAny(course.water, b.x, b.y) && !inAny(course.bridges, b.x, b.y)) {
      if (course.drawbridges.length) findDeck(sim)
      if (!b.deck) return splash(sim)
    }

    if (over) return enterWell(sim, over)

    for (const c of course.cannons) {
      const v = Math.hypot(b.vx, b.vy)
      if (Math.hypot(b.x - c.x, b.y - c.y) > c.r - 3 || v > CANNON_MAX) continue
      if (!c.hidden) sim.events.push({ type: 'cannonIn', v, x: b.x, y: b.y }) // a hidden one is the bear's belly
      Object.assign(b, { state: 'cannon', cannon: c, fuse: FUSE, vx: 0, vy: 0 })
      return
    }

    // In at the bear's mouth, and out at its back.
    const belly = course.boosts.find(s => s.gulp && inPoly(s.area, b.x, b.y))
    if (belly && !b.gulp) sim.events.push({ type: 'gulp', v: Math.hypot(b.vx, b.vy), x: b.x, y: b.y })
    else if (!belly && b.gulp && b.x * b.gulp.v[0] + b.y * b.gulp.v[1] > span(b.gulp.area, b.gulp.v)[1] - 1) sim.events.push({ type: 'burp', v: Math.hypot(b.vx, b.vy), x: b.x, y: b.y })
    b.gulp = belly || null

    for (const g of course.springs) {
      if (Math.hypot(b.x - g.x, b.y - g.y) > g.r || Math.hypot(b.vx, b.vy) < 60) continue
      b.vz = SPRING
      b.vx *= 0.94
      b.vy *= 0.94
      b.kept = !!g.keep
      sim.events.push({ type: 'spring', v: SPRING, x: g.x, y: g.y, ref: g })
      return
    }

    for (const l of course.loops) {
      const px = b.x - l.x, py = b.y - l.y
      const along = px * l.v[0] + py * l.v[1], across = -px * l.v[1] + py * l.v[0]
      const v = b.vx * l.v[0] + b.vy * l.v[1]
      // Only when it has just crossed the foot of the loop, either way.
      if (Math.abs(across) > l.w / 2 || Math.abs(v) < 20 || along * v < 0 || Math.abs(along) > Math.abs(v) * DT + 1e-9) continue
      b.state = 'loop'
      b.loop = v > 0 ? { l, th: 0, v, q: across } : { l, th: Math.PI * 2, v, q: -LOOP_SIDE, back: across }
      sim.events.push({ type: 'loopIn', v: Math.abs(v), x: b.x, y: b.y })
      return
    }

    // A gap or a squeeze by a moving part should never strand the ball outside.
    if (!inAny(course.fairway, b.x, b.y)) {
      b.state = 'lost'
      sim.events.push({ type: 'lost', x: b.x, y: b.y, squeezed: true })
      return
    }

    // At rest: stopped on the level, or going nowhere for a while (wedged where a slope meets a wall).
    const speed = Math.hypot(b.vx, b.vy)
    carried ||= !!b.deck && bridgeUp(b.deck, sim.t) > 0
    const settled = !carried && speed < 4 && Math.hypot(ax, ay) <= SURFACE[b.surface].mu
    if (Math.hypot(b.x - b.anchorX, b.y - b.anchorY) > 2.5) {
      b.anchorX = b.x
      b.anchorY = b.y
      b.anchorT = sim.t
    }
    if (settled || sim.t - b.anchorT > 0.7 || b.rollT > 30) {
      b.vx = 0
      b.vy = 0
      b.state = 'rest'
    }
  }

  /** The states of a ball that is still on its way. */
  const GOING = ['moving', 'tube', 'loop', 'lift', 'cannon']

  /** Run until the ball stops, drops, or is gone, and the stones round it lie still. */
  function settle(sim, maxSeconds = 32) {
    const end = sim.t + maxSeconds
    while (sim.t < end && (GOING.includes(sim.ball.state) || (sim.ball.state === 'rest' && sim.stones.some(rolling)))) step(sim)
    return sim.ball.state
  }

  globalThis.GolfPhysics = {
    DT, BALL_R, CUP_R, CUP_DEPTH, WALL_H, ROPE, SPOUT_R, SPOUT_BACK, SPOUT_H, GATE_R, LOOP_SIDE, MAX_SPEED, TRAIN, GOING,
    rect, circle, blob, bar, arc, strip, inPoly, inAny, unit,
    compile, createSim, place, putt, step, settle, sliderAt, rotorAngle, gateDown, loopAt, levelAt, moundAt, MOUND_H, BOWL_H, ropeAt,
    sailAngle, wheelAngle, bucketAt, rideAngle, riderAt, cupAt, trackAt, trackLength, trainAt, bridgeUp, deckLift, resetStones,
  }
})()
