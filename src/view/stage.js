/* Puts a hole on screen: light, ball, putter, camera, picture quality. The game only talks to this file. */
import * as THREE from 'three'
import { P, HOLES } from '../game/index.js'
import { liftAt, ballLift, ballHeight, heightAt } from '../game/height.js'
import * as assets from './assets.js'
import * as standins from './standins.js'
import { shared, setTier } from './materials.js'
import { softShadows } from './shaders.js'
import { banks, splash } from './drink.js'
import { pools } from './pools.js'
import { createParticles, createAim } from './effects.js'
import { measureGround } from './ground.js'
import { createRig, goalOf } from './camera.js'
import { createPost } from './post.js'
import { buildHole, loadBall, loadPutter, preload, rideLift } from './hole.js'
import { SUN, SUN_ANGLE, U, WORLDS } from './worlds.js'

/** pixels: the most a frame may have, in millions. texture and light: largest side of those maps. */
const TIERS = {
  high: { name: 'high', dpr: 2, pixels: 6, samples: 4, ao: [3, 5], bloom: 6, blur: true, shadow: 4096, blockers: 14, taps: 24, texture: 2048, light: 4096 },
  medium: { name: 'medium', dpr: 1.5, pixels: 3.2, samples: 4, ao: [2, 4], bloom: 5, blur: true, shadow: 2048, blockers: 9, taps: 14, texture: 1024, light: 2048 },
  low: { name: 'low', dpr: 1.5, pixels: 1.5, samples: 4, ao: null, bloom: 4, blur: false, shadow: 2048, blockers: 5, taps: 8, texture: 1024, light: 2048 },
}
const SHADOW_BOX = 15, SHADOW_DEPTH = 34

export function createStage(canvas, loader) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, stencil: false, powerPreference: 'high-performance' })
  renderer.info.autoReset = false
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.BasicShadowMap // read through softShadows()
  renderer.toneMapping = THREE.NoToneMapping // post.js does it
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 140)
  const rig = createRig(camera)
  const post = createPost(renderer)
  const pmrem = new THREE.PMREMGenerator(renderer)

  const sun = new THREE.DirectionalLight('#ffffff', 3)
  const toSun = new THREE.Vector3(...SUN).normalize()
  sun.castShadow = true
  Object.assign(sun.shadow.camera, { left: -SHADOW_BOX / 2, right: SHADOW_BOX / 2, top: SHADOW_BOX / 2, bottom: -SHADOW_BOX / 2, near: 0.5, far: 0.5 + SHADOW_DEPTH })
  sun.shadow.bias = -0.00012
  sun.shadow.normalBias = 0.006
  sun.shadow.radius = (SHADOW_DEPTH * Math.tan((SUN_ANGLE * Math.PI) / 360)) / SHADOW_BOX
  scene.add(sun, sun.target)

  const particles = createParticles(scene)
  const aimLine = createAim(scene)

  let hole = null, course = null, world = WORLDS[0], sky = null
  let ball = null, putter = null, ballColor = ''
  let cup = { x: 0, y: 0 } // where it is right now
  const live = { ball: null, stones: null, fx: particles, say: name => api.onSound?.(name) }
  let tier = TIERS.medium, auto = true
  let scale = 1 // resolution, lowered when frames take too long
  let insets = { top: 0, bottom: 0, left: 0, right: 0 }
  let request = 0
  let clock = 0
  let follow = null // the putter's swing through after the ball has gone
  let pop = 1, seen = true
  let unlight = null
  let lift = 0
  let hand = 1, flip = 1, tip = 0 // the putter: which way it leans, on its way there, and how much extra
  let current = { x: 0, y: 0, vx: 0, vy: 0, z: 0, state: 'rest' }
  const stats = { fps: 0, ms: 0, calls: 0, triangles: 0, programs: 0 }

  // ── Quality ─────────────────────────────────────────────────────────────

  function guess() {
    const gl = renderer.getContext()
    const ext = gl.getExtension('WEBGL_debug_renderer_info')
    const gpu = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER))
    if (matchMedia('(pointer: coarse)').matches) return /Apple|Adreno.*[78]\d\d|Mali-G[67]\d\d|Immortalis|Xclipse/i.test(gpu) ? 'medium' : 'low'
    if (/swiftshader|llvmpipe|software/i.test(gpu)) return 'low'
    if (/Apple|RTX|Radeon (RX|Pro)|GTX 1[06]/i.test(gpu)) return 'high'
    return /Intel|UHD|Iris/i.test(gpu) ? 'low' : 'medium'
  }

  function useTier(name) {
    tier = TIERS[name]
    softShadows({ blockers: tier.blockers, taps: tier.taps, search: 0.15 / SHADOW_BOX })
    setTier(name)
    if (sun.shadow.mapSize.x !== tier.shadow) {
      sun.shadow.mapSize.set(tier.shadow, tier.shadow)
      sun.shadow.map?.depthTexture?.dispose()
      sun.shadow.map?.dispose()
      sun.shadow.map = null
    }
    size()
    api.onQuality?.()
  }

  function size() {
    const w = window.innerWidth, h = window.innerHeight
    let dpr = Math.min(tier.dpr, window.devicePixelRatio || 1)
    dpr = Math.min(dpr, Math.sqrt((tier.pixels * 1e6) / (w * h))) * scale
    renderer.setPixelRatio(dpr)
    renderer.setSize(w, h, false)
    const s = renderer.getDrawingBufferSize(new THREE.Vector2())
    post.setSize(s.x, s.y, tier)
    rig.setFrame(w, h, insets)
  }

  const slow = []
  /** Fed with the time between frames: when they are late for a while, draw fewer pixels, then fewer extras. */
  function watch(ms) {
    if (ms > 250 || assets.loading()) { slow.length = 0; return }
    slow.push(ms)
    if (slow.length < 60) return
    const avg = slow.reduce((a, b) => a + b, 0) / slow.length
    stats.ms = avg
    stats.fps = 1000 / avg
    slow.length = 0
    if (avg < 19.5) return
    if (scale > 0.62) { scale *= 0.86; size() } else if (auto && tier.name !== 'low') { scale = 1; useTier(tier.name === 'high' ? 'medium' : 'low') }
  }

  // ── A hole ──────────────────────────────────────────────────────────────

  async function light(w) {
    if (sky?.world === w) return
    const [hdr, back] = await Promise.all([assets.hdr(`sky/world${w.key}.hdr`), assets.texture(`sky/world${w.key}.webp`, { srgb: true, tile: false, flip: true, mips: false })])
    const src = hdr || standins.sky(w, SUN)
    const env = pmrem.fromEquirectangular(src)
    let background = back
    if (back) { back.mapping = THREE.EquirectangularReflectionMapping; src.dispose() } else background = src
    const old = sky
    sky = { world: w, env, background, painted: !!back }
    scene.environment = env.texture
    scene.background = background
    scene.backgroundBlurriness = back ? 0 : 0.15
    sun.color.set(w.sun.color)
    const dim = w.dim ?? 1
    sun.intensity = w.sun.power * dim
    scene.environmentIntensity = dim
    scene.backgroundIntensity = w.backdrop ?? 1
    shared.uSunColor.value.copy(sun.color).multiplyScalar(sun.intensity)
    old?.env.dispose()
    old?.background.dispose()
  }

  const pause = ms => new Promise(r => setTimeout(r, ms))

  /**
   * Resolves when the hole is on screen. Asking for the hole that is already there costs nothing.
   * Gives back whether the loading screen was shown.
   */
  async function loadHole(i, c) {
    const mine = ++request
    if (hole?.index === i) {
      course = c
      rebind(c)
      rig.setCourse(c)
      loader.close() // of another hole that is no longer wanted
      return false
    }
    loader.start()
    const unwatch = assets.watchLoad(p => { if (mine === request) loader.progress(p) })
    const w = WORLDS[c.def.world]
    const [next] = await Promise.all([
      buildHole(i, c, tier),
      ball || loadBall().then(b => { if (!ball) { ball = b; scene.add(b.object, ghost) } }),
      putter || loadPutter().then(p => { if (!putter) { putter = p; scene.add(p) } }),
      hole ? pause(260) : null,
    ])
    if (mine !== request) { next.dispose(); return true }
    await light(w)
    unwatch()
    if (mine !== request) { next.dispose(); return true }
    const old = hole
    if (old) scene.remove(old.group)
    hole = next
    course = c
    world = w
    banks(c)
    unlight?.()
    unlight = pools(hole.lamps)
    particles.clear()
    const ground = measureGround(renderer, hole.group, hole.loose, reach()), { landmark } = hole
    particles.setGround((x, z) => landmark?.floor(x, z) ?? ground(x, z))
    particles.setLight(w.dim < 1 ? 0.7 : 1)
    scene.add(hole.group)
    aimAtCourse()
    rig.setCourse(c)
    // Everything the old world alone used can go.
    if (old && old.world !== w) assets.release(p => new RegExp(`(_|world|ground)${old.world.key}(_|\\.)`).test(p), v => (v.isTexture ? v.dispose() : assets.dispose(v, { textures: true })))
    // Compile and upload behind the veil, not during the first putt.
    try { await renderer.compileAsync(scene, camera) } catch { /* it will compile when drawn */ }
    old?.dispose()
    await loader.finish(() => mine === request)
    return true
  }

  /** The same hole for the next player: events point at the new course's own arrays. */
  function rebind(c) { hole.alias = new Map(['bumpers', 'springs'].flatMap(k => c[k].map((g, n) => [g, hole.course[k][n]]))) }

  /** How far sprinkles fly from the cup, in three units. */
  function reach() {
    const { x, y, r } = goalOf(course), far = 3 + r * U
    return { x0: x * U - far, z0: y * U - far, x1: x * U + far, z1: y * U + far }
  }

  function aimAtCourse() {
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9
    for (const poly of course.fairway) for (const [x, y] of poly) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y) }
    sun.target.position.set(((x0 + x1) / 2) * U, -0.4, ((y0 + y1) / 2) * U)
    sun.position.copy(sun.target.position).addScaledVector(toSun, SHADOW_DEPTH / 2)
    sun.target.updateMatrixWorld()
  }

  // ── Ball and putter ─────────────────────────────────────────────────────

  const axis = new THREE.Vector3(), turn = new THREE.Quaternion()

  function rollBall(dx, dy) {
    const l = Math.hypot(dx, dy)
    if (!l || !ball) return
    ball.object.quaternion.premultiply(turn.setFromAxisAngle(axis.set(dy / l, 0, -dx / l), l / P.BALL_R))
  }

  /** The spin of a ball in the cup or a shaft. The board is a mirror image of the scene, so the turn goes the other way. */
  function spinBall(b, dt) {
    const w = Math.hypot(b.wx, b.wy, b.wz)
    if (w > 1e-3 && ball) ball.object.quaternion.premultiply(turn.setFromAxisAngle(axis.set(-b.wx / w, -b.wz / w, -b.wy / w), w * dt)).normalize()
  }

  // Seen through whatever is in front of it, while the ball is inside a landmark: a soft disc in its own colour.
  const ghost = new THREE.Mesh(new THREE.SphereGeometry(P.BALL_R * U * 1.03, 32, 20), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, depthFunc: THREE.GreaterDepth }))
  ghost.renderOrder = 7
  ghost.visible = false

  function placeGhost(b, dt) {
    const on = ball.object.visible && !b.well && (b.state === 'lift' || hole.landmark?.covers(b.x, b.y)), m = ghost.material
    m.opacity += ((on ? 0.6 : 0) - m.opacity) * (1 - Math.exp(-dt * 12))
    ghost.visible = m.opacity > 0.01
    ghost.position.copy(ball.object.position)
  }

  function placeBall(b, t, dt) {
    const o = ball.object
    // It sinks into the cannon, and is next seen when it has left the barrel.
    const inside = b.cannon ? 1 - b.fuse : 0, leaving = b.shot && b.vz > 0 && b.z < 95
    const shown = b.state !== 'tube' && b.state !== 'splash' && b.state !== 'lost' && inside < 0.42 && !leaving
    if (shown && !seen && b.state === 'rest') pop = 0
    seen = shown
    pop = Math.min(1, pop + dt / 0.32)
    o.visible = shown
    let x = b.x, y = b.y, h
    if (b.well) {
      // In the cup or a tunnel's shaft, or teetering on the rim: the physics knows exactly where.
      h = heightAt(course, b.well.x, b.well.y) + rideLift(course, b.well.x, b.well.y) + P.BALL_R + b.z
      lift = 0
    } else if (b.state === 'loop') {
      // The ball rides on the inside of the track.
      const { l, th } = b.loop, r = P.BALL_R
      x -= l.v[0] * r * Math.sin(th)
      y -= l.v[1] * r * Math.sin(th)
      h = heightAt(course, l.x, l.y) + b.z + r * Math.cos(th)
      lift = 0
    } else {
      // Leaving a ramp or a bridge is a small step down; ease it.
      const up = b.state === 'lift' ? 0 : Math.max(0, ballLift(course, b, t) - (b.hop ? b.z : 0))
      lift = shown && dt < 1 ? lift + (up - lift) * (1 - Math.exp(-dt * 40)) : up
      h = ballHeight(course, b.x, b.y, P.BALL_R) + lift + b.z - 20 * THREE.MathUtils.smoothstep(inside, 0.14, 0.42)
    }
    o.position.set(x * U, h * U, y * U)
    const s = pop < 1 ? 1 + Math.sin(pop * Math.PI * 1.5) * 0.3 * (1 - pop) - (1 - pop) ** 3 : 1
    o.scale.setScalar(Math.max(0.01, s))
  }

  function placePutter(b, aim, swing, t, dt) {
    let at = null
    if (aim && b.state === 'rest') {
      const back = swing ? (1 - swing.k * swing.k) * (14 + aim.power * 56) : 14 + aim.power * 56
      at = { x: b.x, y: b.y, angle: aim.angle, back, up: 0, k: 1 }
      follow = { x: b.x, y: b.y, angle: aim.angle, power: aim.power, t: -1 }
    } else if (follow && follow.t >= 0) {
      follow.t += dt
      const k = follow.t / 0.55
      if (k < 1) at = { ...follow, back: -(14 + follow.power * 46) * Math.sin(Math.min(1, k * 1.6) * Math.PI / 2), up: k * k * 26, k: 1 - Math.max(0, k - 0.55) / 0.45 }
    }
    putter.visible = !!at && !rig.intro
    if (!putter.visible) return
    const d = at.back + P.BALL_R * 0.98
    const x = at.x - Math.cos(at.angle) * d, y = at.y - Math.sin(at.angle) * d
    const arc = Math.max(0, Math.abs(at.back) - 12) ** 2 * 0.0035
    // The shaft leans to the player's right. Mirror it when that is where the camera looks from, and tip it
    // further only when the camera is right behind the ball. The head stays flat on the turf otherwise.
    const side = Math.sin(rig.yaw - at.angle)
    if (Math.abs(side) > 0.08) hand = side < 0 ? 1 : -1
    const turn = 1 - Math.exp(-dt * 16)
    flip = dt ? flip + (hand - flip) * turn : hand
    tip += ((Math.abs(side) < 0.25 ? 0.24 : 0) - tip) * turn
    const m = Math.sign(flip || 1) * Math.max(0.05, Math.abs(flip))
    const ground = Math.max(heightAt(course, x, y) + liftAt(course, x, y, t), heightAt(course, at.x, at.y) - 2)
    putter.position.set(x * U, (ground + 7.3 + Math.sin(tip) * 15 + arc + at.up) * U, y * U)
    putter.rotation.set(tip * m, -at.angle, -at.back * 0.0042, 'YXZ')
    putter.scale.set(at.k, at.k, at.k * m)
  }

  // ── Scenery in the way ──────────────────────────────────────────────────

  function clearView(dt) {
    const c = camera.position
    const targets = [ball.object.position, V1.set(cup.x * U, heightAt(course, cup.x, cup.y) * U, cup.y * U)]
    if (hole.landmark) {
      // A fast ball is under a roof before the roof has gone: look a moment ahead.
      const o = targets[0], ahead = V2.set(o.x + current.vx * 0.2 * U, o.y, o.z + current.vy * 0.2 * U)
      // In front of a mill's door it is the mill you want to see; the flag above it is enough to show where the cup is.
      if (rig.before(current)) targets[1].y += 85 * U
      // On its way through the bear's mouth it is the bear you want to see: he has it in his belly, and chews.
      // A ball he has just spat out is high up in plain view.
      const his = current.gulp || current.shot || current.cannon?.hidden
      const rolling = current.state === 'rest' ? [o] : his ? [] : (current.state === 'moving' ? [o, ahead] : [o]).filter(q => !hole.landmark.eaten(q.x / U, q.z / U))
      hole.landmark.clear(c, [...rolling, targets[1]], theWay(), dt)
      targets[1].y = heightAt(course, cup.x, cup.y) * U
    }
    for (const s of hole.spots) {
      let want = 1
      if (Math.hypot(c.x - s.x, c.z - s.z) < s.r + 0.5 && c.y < s.top + 0.4) want = 0
      else for (const t of targets) {
        const dx = t.x - c.x, dz = t.z - c.z
        const k = ((s.x - c.x) * dx + (s.z - c.z) * dz) / (dx * dx + dz * dz)
        if (k <= 0 || k > 1.02) continue
        const gap = Math.hypot(c.x + dx * k - s.x, c.z + dz * k - s.z)
        if (gap < s.r * 0.85 + 0.12 && c.y + (t.y - c.y) * k < s.top + 0.05) want = 0.08
      }
      if (Math.abs(want - s.now) < 0.002) continue
      s.now += (want - s.now) * (1 - Math.exp(-dt * 6))
      s.fade.setX(s.n, s.now)
      s.fade.needsUpdate = true
    }
  }
  /**
   * The ground just ahead of the ball and, once it is near, just before the cup. Not the stretch inside a building:
   * that is what the roof is for. From far away only the cup itself has to show, or a landmark would never be whole.
   */
  const way = Array.from({ length: 6 }, () => new THREE.Vector3())
  function theWay() {
    if (current.state !== 'rest') return []
    const dx = cup.x - current.x, dy = cup.y - current.y, l = Math.hypot(dx, dy) || 1
    return way.filter((p, n) => {
      const d = n < 3 ? (n + 1) * 30 : l - (n - 2) * 24
      const x = current.x + (dx / l) * d, y = current.y + (dy / l) * d
      p.set(x * U, (heightAt(course, x, y) + 3) * U, y * U)
      return d > 0 && d < l && (n < 3 || l < 260) && !hole.landmark.covers(x, y)
    })
  }

  const V1 = new THREE.Vector3(), V2 = new THREE.Vector3(), V3 = new THREE.Vector3()

  // ── Frame ───────────────────────────────────────────────────────────────

  /** Bring the scene up to date without drawing it. view: { t, dt, ball, stones, color, aim, swing, sunkT, hold } */
  function pose({ t, dt, ball: b, stones, color, aim, swing, sunkT, hold }) {
    if (!hole || !ball) return false
    current = b
    cup = P.cupAt(course, t)
    live.ball = b
    live.stones = stones
    clock += dt
    shared.uTime.value = clock
    if (color !== ballColor) { ball.paint(ballColor = color); ghost.material.color.set(color) }
    placeBall(b, t, dt)
    placeGhost(b, dt)
    placePutter(b, aim, swing, t, dt)
    rig.update({ ball: b, cup, sunkT, hold }, dt)
    const on = ball?.object.visible
    V2.copy(on ? ball.object.position : V2.set(0, 0, 0)).applyMatrix4(camera.matrixWorldInverse)
    shared.uBallView.value.set(V2.x, V2.y, V2.z, on ? P.BALL_R * U : 0)
    shared.uSunView.value.copy(toSun).transformDirection(camera.matrixWorldInverse)
    const d = Math.hypot(b.x - cup.x, b.y - cup.y)
    hole.update(t, dt, ball.object.visible ? 1 - THREE.MathUtils.smoothstep(d, 45, 95) : 0, rig.yaw, live)
    particles.update(dt)
    aimLine.update(course, b, aim || { power: 0, angle: 0 }, aim && !swing && b.state === 'rest', t)
    clearView(dt)
    return true
  }

  function draw(view) {
    if (!pose(view)) return
    renderer.info.reset()
    const focus = rig.distance
    post.render(scene, camera, {
      exposure: world.exposure, painted: sky?.painted, bloom: 0.34, shade: world.shade, tint: world.tint,
      focus, range: rig.over ? 50 : focus * 0.22, blur: 1.15,
    })
    stats.calls = renderer.info.render.calls
    stats.triangles = renderer.info.render.triangles
    stats.programs = renderer.info.programs?.length
  }

  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2()

  const api = {
    renderer, scene, camera, rig, post, stats, assets: assets.report,
    /** onSound: told about sounds that come from the scene itself, like a cuckoo. */
    onQuality: null, onLook: null, onSound: null,
    get intro() { return rig.intro },
    get overhead() { return rig.over },
    get quality() { return tier.name },
    get hole() { return hole },
    skipIntro: () => rig.skipIntro(),
    setOverhead: v => rig.setOver(v),
    setMode: m => rig.setMode(m),
    setQuality(q) { auto = q === 'auto'; scale = 1; useTier(auto ? guess() : q) },
    layout(i) { insets = i; size() },
    loadHole, draw, pose, rollBall, spinBall, watch,
    preload(i) { preload(i, HOLES[i]) },
    frameShot(b, { intro }) { rig.shot(b, intro) },
    struck() { if (follow) follow.t = 0 },
    orbit(dx, dy) { rig.orbit(dx, dy); api.onLook?.() },
    zoom(k) { rig.zoom(k); api.onLook?.() },

    /** At the cup. */
    burst(kind) { if (course) particles.burst(cup.x, cup.y, heightAt(course, cup.x, cup.y), kind) },
    onEvent(e, b) {
      if (!hole || !course) return
      const h = heightAt(course, e.x, e.y)
      hole.landmark?.on(e, live)
      if (e.type === 'bumper') { hole.hit(hole.alias?.get(e.ref) || e.ref, b.x - e.x, b.y - e.y, e.v); particles.burst(b.x, b.y, h + 10, 'spark') }
      if (e.type === 'spring') hole.hit(hole.alias?.get(e.ref) || e.ref, 0, 0, e.v)
      if (e.type === 'loopOut') particles.burst(e.x, e.y, h + 4, 'spark')
      if (e.type === 'splash') {
        const k = world.drink
        particles.burst(e.x, e.y, h, 'splash', [k.shallow, k.deep, k.shallow, k.edge])
        splash.value.set(e.x * U, e.y * U, clock)
      }
      if (e.type === 'liftIn') {
        const k = world.drink
        particles.burst(e.x, e.y, h, 'drip', [k.shallow, k.deep, k.edge])
      }
      if (e.type === 'sail' || e.type === 'train') particles.burst(e.x, e.y, h + 10, 'spark')
      if (e.type === 'stone' && e.v > 40) particles.burst(e.x, e.y, h + 1, 'dust', ['#ffffff', '#dff3ff'])
      if (e.type === 'burp' || e.type === 'spit') particles.burst(e.x, e.y, h + (e.type === 'spit' ? 70 : 8), 'puff', ['#ffb3c4', '#ffd3dc'])
      if ((e.type === 'land' && e.v > 60) || e.type === 'tubeOut' || e.type === 'lost') particles.burst(e.x, e.y, h + 2, 'puff', e.type === 'land' && course.sand.some(p => P.inPoly(p, e.x, e.y)) ? ['#f0c890', '#e2ac66'] : ['#fff6ec', '#ffffff'])
    },

    /** The board point under a spot on screen, on the turf's surface. */
    toBoard(px, py) {
      if (!course) return null
      ndc.set((px / innerWidth) * 2 - 1, 1 - (py / innerHeight) * 2)
      ray.setFromCamera(ndc, camera)
      const { origin: o, direction: d } = ray.ray
      if (d.y > -0.02) return null
      let h = heightAt(course, current.x, current.y), x = 0, y = 0
      for (let i = 0; i < 3; i++) {
        const k = (h * U - o.y) / d.y
        x = (o.x + d.x * k) / U
        y = (o.z + d.z * k) / U
        h = P.inAny(course.fairway, x, y) ? heightAt(course, x, y) : h
      }
      return [x, y]
    },
    /** The direction on the board that looks like (dx, dy) on screen, at the ball. */
    screenAngle(b, dx, dy) {
      const h = heightAt(course, b.x, b.y) * U
      V1.set(b.x * U, h, b.y * U).project(camera)
      V2.set(b.x * U + 0.1, h, b.y * U).project(camera).sub(V1)
      V3.set(b.x * U, h, b.y * U + 0.1).project(camera).sub(V1)
      const w = innerWidth, e = innerHeight
      const a = V2.x * w, c = -V2.y * e, q = V3.x * w, s = -V3.y * e
      const det = a * s - c * q
      return Math.atan2((a * dy - c * dx) / det, (s * dx - q * dy) / det)
    },
  }
  canvas.addEventListener('webglcontextlost', e => e.preventDefault())
  canvas.addEventListener('webglcontextrestored', () => location.reload())
  return api
}
