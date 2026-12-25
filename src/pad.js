/*
 * Game controllers.
 *
 * On the course: the left stick turns the line, the further the faster; the cross turns it in fine steps. Hold the bottom
 * button (or the right trigger) for power and let go to putt, the right button calls it off. The right stick looks round, the bumpers
 * zoom, the top button looks from above, the left one shows the scorecard. Start goes to the buttons at the top.
 * In menus: the left stick or the cross moves, the bottom button chooses, the right one goes back, the right stick scrolls.
 *
 * Every connected controller works, so players can pass one round or bring their own.
 */
const DEAD = 0.18
const TURN = 2.2 // radians a second with the stick all the way over
const FINE = 0.32 // and with the cross
const WAIT = 0.38, AGAIN = 0.13 // a held direction in a menu repeats

// The standard layout, by where a button is and not by what is printed on it.
const B = { bottom: 0, right: 1, left: 2, top: 3, lb: 4, rb: 5, rt: 7, card: 8, start: 9, up: 12, down: 13, west: 14, east: 15 }

const bent = v => { const a = Math.abs(v); return a < DEAD ? 0 : Math.sign(v) * ((Math.min(1, a) - DEAD) / (1 - DEAD)) }

/** What is printed on the bottom button. */
export function bottomName(id = '') {
  if (/054c|dualsense|dualshock|playstation|sony/i.test(id)) return '✕'
  if (/057e|nintendo|pro controller|joy-con/i.test(id)) return 'B'
  return 'A'
}

/** All controllers as one: { count, id, down: Set, x, y, lx, ly }. */
export function readPads(list) {
  const out = { count: 0, id: '', down: new Set(), x: 0, y: 0, lx: 0, ly: 0 }
  const add = (key, v) => { const b = bent(v || 0); if (Math.abs(b) > Math.abs(out[key])) out[key] = b }
  for (const p of list || []) {
    if (!p || p.connected === false) continue
    out.count++
    const known = p.mapping === 'standard', before = out.down.size
    // Of an unknown layout only the first stick and the four main buttons can be trusted.
    p.buttons.forEach((b, i) => { if ((known || i < 4) && (b.pressed || b.value > 0.5)) out.down.add(i) })
    add('x', p.axes[0]); add('y', p.axes[1])
    if (known) { add('lx', p.axes[2]); add('ly', p.axes[3]) }
    if (!out.id || out.down.size > before) out.id = p.id
  }
  return out
}

/** The box a step in a direction leads to: near, and as much as possible straight ahead. Boxes: { left, right, top, bottom }. */
export function nextBox(from, boxes, dir) {
  const across = dir === 'left' || dir === 'right'
  const [a0, a1, c0, c1] = across ? ['left', 'right', 'top', 'bottom'] : ['top', 'bottom', 'left', 'right']
  const ahead = dir === 'right' || dir === 'down' ? 1 : -1
  let best = -1, least = Infinity
  boxes.forEach((b, i) => {
    const far = ((b[a0] + b[a1]) / 2 - (from[a0] + from[a1]) / 2) * ahead
    const gap = ahead > 0 ? b[a0] - from[a1] : from[a0] - b[a1]
    if (far <= 1 || gap < -(from[a1] - from[a0]) / 2) return
    const beside = Math.max(0, b[c0] - from[c1], from[c0] - b[c1])
    // Sideways means sideways: not to something far above or below.
    if (beside > far * (across ? 0.6 : 3)) return
    // Side by side counts first, then the nearest middle.
    const cost = Math.max(0, gap) + beside * 3 + Math.abs(b[c0] + b[c1] - from[c0] - from[c1]) * 0.1
    if (cost < least) { least = cost; best = i }
  })
  return best
}

export function createPad({ game, view, hold, letGo, callOff, letLie, wake }) {
  let before = null // the buttons that were down in the last frame; null: whatever is down now does not count as pressed
  let count = 0
  let on = false // whether the controller is what the player uses now
  let name = 'A'
  let bar = false // among the buttons at the top
  let held = null, heldFor = 0 // a direction in a menu

  const body = () => document.body

  function use(yes) {
    if (on === yes) return
    on = yes
    body()?.classList.toggle('pad', yes)
    // Where the browser lets a controller do that, the sound starts with it.
    if (yes) wake?.()
    else leaveBar()
    game.refresh?.()
  }

  function leaveBar() {
    if (!bar) return
    bar = false
    document.activeElement?.blur?.()
  }

  // ── Menus ───────────────────────────────────────────────────────────────

  /** The part of the page the controller moves about in, or null out on the course. */
  function layer() {
    const $ = id => document.getElementById(id)
    if (!$('score').hidden) return $('score')
    if (!$('practice').hidden) return $('practice')
    if (game.screen === 'menu') return $('menu')
    return bar ? $('hud') : null
  }

  // Names are for a keyboard: a controller passes them by.
  const choices = l => [...l.querySelectorAll('button:not(:disabled)')].filter(b => b.getClientRects().length)
  function focus(el) {
    el?.focus({ preventScroll: true, focusVisible: true })
    el?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
  }
  /** Where to begin: a round to go on with, else the main button. */
  const first = l => l.querySelector('#btnContinue:not([hidden])') || l.querySelector('[data-first]') || choices(l)[0]

  function menus(l, now, pressed, dt) {
    let el = document.activeElement
    // The first step only shows where you are.
    const fresh = !l.contains(el)
    if (fresh) focus(el = first(l))
    const dir = now.down.has(B.up) || now.y < -0.5 ? 'up' : now.down.has(B.down) || now.y > 0.5 ? 'down'
      : now.down.has(B.west) || now.x < -0.5 ? 'left' : now.down.has(B.east) || now.x > 0.5 ? 'right' : null
    let step = false
    if (dir !== held) { held = dir; heldFor = 0; step = !!dir }
    else if (dir) { heldFor += dt; if (heldFor > WAIT) { heldFor -= AGAIN; step = true } }
    if (step && el && !fresh) {
      const all = choices(l).filter(b => b !== el), k = nextBox(el.getBoundingClientRect(), all.map(b => b.getBoundingClientRect()), dir)
      if (k >= 0) focus(all[k])
    }
    if (now.ly) l.scrollBy(0, now.ly * 1100 * dt)
    if (pressed(B.bottom)) {
      if (el?.tagName !== 'BUTTON') return
      const wasBar = bar
      el.click()
      if (wasBar) leaveBar()
    } else if (pressed(B.right) || (bar && pressed(B.start))) { if (bar) leaveBar(); else game.back() }
    else if (l.id === 'score' && (pressed(B.left) || pressed(B.card))) game.back()
  }

  // ── On the course ───────────────────────────────────────────────────────

  function play(now, pressed, released, dt) {
    if (pressed(B.bottom) || pressed(B.rt)) {
      if (view.intro) view.skipIntro()
      else hold('pad')
    }
    if (released(B.bottom) || released(B.rt)) letGo('pad')
    if (pressed(B.right)) callOff()
    const holding = game.holding
    if (!holding) {
      if (pressed(B.top)) game.toggleOverhead()
      if (pressed(B.left) || pressed(B.card)) return document.getElementById('btnCard').click()
      if (pressed(B.start)) { bar = true; return focus(document.getElementById('btnView')) }
    }
    if (game.canAim()) {
      // Gently near the middle of the stick, and calmer while the power builds.
      const fine = (now.down.has(B.east) ? 1 : 0) - (now.down.has(B.west) ? 1 : 0)
      const turn = (Math.sign(now.x) * Math.abs(now.x) ** 2.2 * TURN * (holding ? 0.45 : 1) + fine * FINE) * dt
      if (turn) { letLie(); game.setAim(game.aim.angle + turn) }
    }
    if (now.lx || now.ly) { letLie(); view.orbit(-now.lx * Math.abs(now.lx) * 0.7 * dt, now.ly * Math.abs(now.ly) * 0.6 * dt) }
    const zoom = (now.down.has(B.lb) ? 1 : 0) - (now.down.has(B.rb) ? 1 : 0)
    if (zoom) { letLie(); view.zoom(Math.exp(zoom * 1.3 * dt)) }
  }

  return {
    /** Once a frame. */
    update(dt = 0) {
      const list = globalThis.navigator?.getGamepads?.()
      if (!list) return
      if (document.hasFocus?.() === false) { before = null; return }
      const now = readPads(list)
      // One that is switched off mid-putt must not putt.
      if (now.count < count) callOff()
      count = now.count
      if (!count) { before = null; return use(false) }
      const last = before
      before = now.down
      if (!last) return
      const pressed = i => now.down.has(i) && !last.has(i), released = i => !now.down.has(i) && last.has(i)
      if (now.down.size || Math.max(Math.abs(now.x), Math.abs(now.y), Math.abs(now.lx), Math.abs(now.ly)) > 0.3) {
        const n = bottomName(now.id)
        if (n !== name) { name = n; if (on) game.refresh?.() }
        use(true)
      }
      if (!on) return
      if (bar && !game.playing) bar = false
      const l = layer()
      if (l) menus(l, now, pressed, dt)
      else { held = null; if (game.playing) play(now, pressed, released, dt) }
    },
    /** The mouse, a finger or the keyboard took over. */
    rest() { use(false) },
    get on() { return on },
    /** What to press for power, as printed on the controller. */
    get button() { return name },
    /** Shakes a little, if the controller can. strength 0..1 */
    rumble(strength, ms = 90) {
      if (!on) return
      for (const p of navigator.getGamepads()) p?.vibrationActuator?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: strength, weakMagnitude: Math.min(1, strength * 1.2) })?.catch?.(() => {})
    },
  }
}
