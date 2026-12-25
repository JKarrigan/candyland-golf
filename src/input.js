import { createPad } from './pad.js'

/*
 * Aiming and looking around.
 *
 * Mouse: the line points at the pointer. Hold the button and the power builds up to full and stays there, let go to
 *        putt; moving still turns the line. The right button or Esc calls it off. Right-drag looks round, the wheel zooms.
 * Touch: pull back anywhere like a slingshot and let go, back to the start cancels; two fingers look round and pinch.
 * Controller: see pad.js.
 * Keys:  left and right aim (Shift for fine steps), hold Space for power and let go to putt, O looks from above.
 *
 * Only the player turns the line. When the camera moves under a pointer that lies still, the line stays as it is on
 * the turf, and the pointer takes it up again once it really moves.
 */
export function createInput(board, { game, view, sound }) {
  let at = null // where the mouse pointer was last seen, anywhere on the page
  let loose = null // where the pointer lay when the line stopped pointing at it
  let grip = null // while the power builds: the pointer's place that the line has been turned for
  let drag = null // one finger pulling back
  let look = null // right mouse button held
  let holding = null // 'mouse', 'key' or 'pad' while the power builds
  const touches = new Map()
  let pinch = null

  const clamp01 = v => Math.max(0, Math.min(1, v))

  const wrap = a => Math.atan2(Math.sin(a), Math.cos(a))
  const place = e => ({ x: e.clientX, y: e.clientY })

  /** The direction from the ball to a spot on screen; null right on top of the ball, or up in the sky. */
  function bearing(spot) {
    const b = game.ball
    const p = view.toBoard(spot.x, spot.y, b)
    if (!p) return null
    const dx = p[0] - b.x, dy = p[1] - b.y
    return Math.hypot(dx, dy) > 5 ? Math.atan2(dy, dx) : null
  }

  /** The line and the pointer part ways: a hand resting on the mouse must not turn the line. */
  function letLie() { loose = at && { ...at } }

  /** The pointer moved: turn the line with it. */
  function follow(e) {
    // Browsers also report moves of a pointer that lies still, when the page changes under it.
    if (at && e.clientX === at.x && e.clientY === at.y) return
    if (!game.canAim()) return
    const now = bearing(place(e))
    if (holding) {
      // From wherever the line is, so that it never jumps while the power builds.
      if (now == null) return
      const was = grip && bearing(grip)
      if (was != null) game.setAim(game.aim.angle + wrap(now - was))
      grip = place(e)
      return
    }
    if (loose && Math.hypot(e.clientX - loose.x, e.clientY - loose.y) < 4) return
    loose = null
    if (now != null) game.setAim(now)
  }

  function hold(by) {
    if (holding || !game.canAim()) return
    holding = by
    grip = at
    game.charge()
  }

  function letGo(by) {
    if (holding !== by) return
    holding = null
    game.release()
  }

  function callOff() {
    if (!holding) return
    holding = null
    letLie()
    game.cancelCharge()
  }

  function aimByDrag(e) {
    const dx = drag.x - e.clientX, dy = drag.y - e.clientY
    const far = Math.hypot(dx, dy)
    const full = Math.min(innerWidth, innerHeight) * 0.42
    // Opposite to the pull as seen on screen, whatever the camera is doing.
    game.setAim(far > 4 ? view.screenAngle(game.ball, dx, dy) : game.aim.angle, clamp01((far - 12) / full))
  }

  function cancelDrag() {
    drag = null
    if (game.canAim()) game.setAim(game.aim.angle, 0)
  }

  const pad = createPad({ game, view, hold, letGo, callOff, letLie, wake: () => sound.unlock() })

  const spread = () => {
    const [a, b] = [...touches.values()]
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.hypot(a.x - b.x, a.y - b.y) }
  }

  board.addEventListener('pointerdown', e => {
    sound.unlock()
    document.activeElement?.blur?.()
    if (view.intro) { view.skipIntro(); if (e.pointerType === 'mouse' && e.button === 0) return }
    if (e.pointerType === 'mouse') {
      if (e.button === 0) {
        // Putts along the line on screen; only a pointer that moved, or was never seen before, aims first.
        follow(e)
        at = place(e)
        if (game.canAim()) { board.setPointerCapture(e.pointerId); hold('mouse') }
      } else {
        look = { x: e.clientX, y: e.clientY }
        board.setPointerCapture(e.pointerId)
      }
      return
    }
    touches.set(e.pointerId, { x: e.clientX, y: e.clientY })
    board.setPointerCapture(e.pointerId)
    if (touches.size === 2) { cancelDrag(); pinch = spread(); return }
    if (touches.size === 1 && game.canAim()) drag = { id: e.pointerId, x: e.clientX, y: e.clientY }
  })

  board.addEventListener('pointermove', e => {
    if (e.pointerType === 'mouse') {
      // A second button pressed during a hold arrives as a move.
      if (holding === 'mouse' && e.buttons & 2) callOff()
      if (look) {
        view.orbit((e.clientX - look.x) / innerHeight, (e.clientY - look.y) / innerHeight)
        look = { x: e.clientX, y: e.clientY }
      } else follow(e)
      return
    }
    if (!touches.has(e.pointerId)) return
    touches.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (touches.size === 2 && pinch) {
      const now = spread()
      const m = Math.min(innerWidth, innerHeight)
      view.orbit((now.x - pinch.x) / m * 0.8, (now.y - pinch.y) / m * 0.8)
      view.zoom(pinch.d / Math.max(20, now.d))
      pinch = now
    } else if (drag?.id === e.pointerId && game.canAim()) aimByDrag(e)
  })

  const up = e => {
    if (e.pointerType === 'mouse') {
      if (look) { look = null; letLie() }
      if (e.type === 'pointercancel') callOff()
      else letGo('mouse')
      return
    }
    touches.delete(e.pointerId)
    if (touches.size < 2) pinch = null
    if (drag?.id !== e.pointerId) return
    if (e.type === 'pointercancel') return cancelDrag()
    if (game.canAim()) { aimByDrag(e); game.shoot() }
    drag = null
  }
  board.addEventListener('pointerup', up)
  board.addEventListener('pointercancel', up)
  // Whoever picks up the mouse or the keyboard has put the controller down.
  addEventListener('pointerdown', () => pad.rest())
  addEventListener('pointermove', e => { if (!at || Math.hypot(e.clientX - at.x, e.clientY - at.y) > 3) pad.rest() })
  addEventListener('keydown', () => pad.rest())
  // After the board's own handlers, which compare with where the pointer was before.
  for (const type of ['pointermove', 'pointerdown', 'pointerup']) addEventListener(type, e => { if (e.pointerType === 'mouse') at = place(e) })
  board.addEventListener('contextmenu', e => { e.preventDefault(); callOff() })
  addEventListener('blur', callOff)
  board.addEventListener('wheel', e => {
    e.preventDefault()
    if (holding) return
    letLie()
    const px = e.deltaMode === 1 ? e.deltaY * 18 : e.deltaY
    view.zoom(Math.exp(Math.max(-90, Math.min(90, px)) * (e.ctrlKey ? 0.009 : 0.0016)))
  }, { passive: false })
  // Safari on a Mac sends its own events for a trackpad pinch.
  let gesture = 1
  addEventListener('gesturestart', e => { e.preventDefault(); gesture = 1 }, { passive: false })
  addEventListener('gesturechange', e => { e.preventDefault(); if (!touches.size && !holding) { letLie(); view.zoom(gesture / e.scale) } gesture = e.scale }, { passive: false })

  addEventListener('keydown', e => {
    if (!game.playing || e.metaKey || e.ctrlKey || e.target.closest?.('button, input')) return
    if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault()
      if (e.repeat) return
      if (view.intro) view.skipIntro()
      else hold('key')
      return
    }
    if (e.key === 'Escape') return callOff()
    if (e.key === 'o' || e.key === 'O') return holding ? undefined : game.toggleOverhead()
    if (!game.canAim()) return
    const fine = e.shiftKey ? 0.25 : 1
    const { angle } = game.aim
    if (e.key === 'ArrowLeft') game.setAim(angle - 0.035 * fine)
    else if (e.key === 'ArrowRight') game.setAim(angle + 0.035 * fine)
    else return
    letLie()
    e.preventDefault()
  })
  addEventListener('keyup', e => { if (e.key === ' ' || e.key === 'Enter') letGo('key') })

  return {
    /** Before each frame: notice when the line no longer points at the pointer, because the camera moved or a new putt began. */
    update(dt) {
      pad.update(dt)
      if (!at || loose || look || holding || !game.canAim()) return
      const now = bearing(at)
      if (now != null && Math.abs(wrap(now - game.aim.angle)) > 0.035) letLie()
    },
    forgetDrag() { drag = null; holding = null },
    pulling: () => !!drag,
    get holding() { return holding },
    pad,
  }
}
