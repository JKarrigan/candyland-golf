import test from 'node:test'
import assert from 'node:assert/strict'
import { bottomName, createPad, nextBox, readPads } from '../src/pad.js'

const gamepad = (down = [], axes = [0, 0, 0, 0], o = {}) => ({ id: 'Xbox 360 Controller', connected: true, mapping: 'standard', axes, buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: down.includes(i), value: down.includes(i) ? 1 : 0 })), ...o })

/** The course with a controller in hand. frame(pads…) is one frame of a tenth of a second. */
function course() {
  let pads = [], focus = true
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { getGamepads: () => pads } })
  const clicks = []
  globalThis.document = { body: { classList: { toggle() {} } }, activeElement: null, hasFocus: () => focus, getElementById: id => ({ id, hidden: true, click: () => clicks.push(id), focus() {} }) }
  const log = [], view = { intro: false, skipIntro() { view.intro = false; log.push('skip') }, orbit: (x, y) => log.push(['orbit', Math.sign(x), Math.sign(y)]), zoom: k => log.push(['zoom', k < 1 ? 'in' : 'out']) }
  const game = { screen: 'play', playing: true, can: true, holding: null, aim: { angle: 0, power: 0 }, canAim: () => game.can, setAim: a => { game.aim = { ...game.aim, angle: a } }, toggleOverhead: () => log.push('above'), back: () => log.push('back') }
  const pad = createPad({
    game, view, letLie() {},
    hold(by) { if (!game.holding && game.can) { game.holding = by; log.push('hold') } }, letGo(by) { if (game.holding === by) { game.holding = null; log.push('putt') } }, callOff() { if (game.holding) { game.holding = null; log.push('off') } },
  })
  const frame = (...now) => { pads = now; pad.update(0.1) }
  frame(gamepad())
  return { game, view, pad, log, clicks, frame, blur: () => { focus = false }, back: () => { focus = true } }
}

test('hold and let go putts, with the bottom button or the trigger', () => {
  const { frame, log } = course()
  for (const b of [0, 7]) { frame(gamepad([b])); frame(gamepad([b])); frame(gamepad()) }
  assert.deepEqual(log, ['hold', 'putt', 'hold', 'putt'])
})

test('the right button calls a putt off, and letting go then does nothing', () => {
  const { frame, log } = course()
  frame(gamepad([0])); frame(gamepad([0, 1])); frame(gamepad([0])); frame(gamepad())
  assert.deepEqual(log, ['hold', 'off'])
})

test('a controller that is switched off, or a window that is left, never putts', () => {
  const a = course()
  a.frame(gamepad([0])); a.frame(); a.frame(gamepad())
  assert.deepEqual(a.log, ['hold', 'off'])
  // The page itself calls the putt off when it loses focus; the button still being down afterwards starts nothing.
  const b = course()
  b.blur(); b.frame(gamepad([0])); b.back(); b.frame(gamepad([0])); b.frame(gamepad([0])); b.frame(gamepad())
  assert.deepEqual(b.log, [])
})

test('the stick turns the line, further is faster, and drift does nothing', () => {
  const turn = (...a) => { const c = course(); c.frame(gamepad(...a)); return c.game.aim.angle }
  assert.equal(turn([], [0.15, 0.1, 0.1, -0.1]), 0)
  const some = turn([], [0.5, 0, 0, 0]), all = turn([], [1, 0, 0, 0]), fine = turn([15])
  assert.ok(fine > 0 && some > 0 && all > some * 3, `${fine} ${some} ${all}`)
  assert.ok(all < 0.25)
  assert.equal(turn([], [-1, 0, 0, 0]), -all)
  assert.equal(turn([14]), -fine)
})

test('the line still turns while the power builds, but calmer', () => {
  const { game, frame, log } = course()
  frame(gamepad([0], [1, 0, 0, 0]))
  frame(gamepad([0], [1, 0, 0, 0]))
  const held = game.aim.angle / 2
  assert.ok(held > 0.05 && held < 0.12, held)
  assert.deepEqual(log, ['hold'])
})

test('nothing turns or putts while the ball rolls; looking round still works', () => {
  const { game, frame, log } = course()
  game.can = false
  frame(gamepad([0], [1, 0, 1, 0])); frame(gamepad())
  assert.equal(game.aim.angle, 0)
  assert.deepEqual(log, [['orbit', -1, 0]])
})

test('the other buttons: from above, zoom, scorecard, and the first press ends the fly-over', () => {
  const { view, frame, log, clicks } = course()
  view.intro = true
  frame(gamepad([0])); frame(gamepad())
  frame(gamepad([3])); frame(gamepad([4])); frame(gamepad([5])); frame(gamepad([2]))
  assert.deepEqual(log, ['skip', 'above', ['zoom', 'out'], ['zoom', 'in']])
  assert.deepEqual(clicks, ['btnCard'])
})

test('several controllers count as one, empty slots and unknown layouts do no harm', () => {
  const odd = gamepad([1, 9], [0, 0, -1, 1], { mapping: '', id: 'Old stick' })
  const all = readPads([null, gamepad([], [0.1, 0, 0, 0]), odd, gamepad([0], [-1, 0, 0, 0], { id: 'DualSense Wireless Controller' })])
  assert.deepEqual([all.count, [...all.down].sort(), all.x, all.lx, all.ly], [3, [0, 1], -1, 0, 0])
  assert.deepEqual(readPads(null).count, 0)
  assert.deepEqual(['Xbox Wireless Controller', 'DualSense Wireless Controller (Vendor: 054c)', 'Pro Controller (Vendor: 057e)', undefined].map(bottomName), ['A', '✕', 'B', 'A'])
})

test('menus: a step goes to the nearest button that way', () => {
  const box = (left, top, w = 100, h = 40) => ({ left, top, right: left + w, bottom: top + h })
  // Two courses side by side, a wide button under them, three small ones in a row under that.
  const [sweet, sour, go, a, b, c] = [box(0, 0), box(110, 0), box(0, 60, 210), box(0, 120, 60), box(75, 120, 60), box(150, 120, 60)]
  const step = (from, dir) => { const rest = [sweet, sour, go, a, b, c].filter(q => q !== from); return rest[nextBox(from, rest, dir)] }
  assert.equal(step(sweet, 'right'), sour)
  assert.equal(step(sour, 'left'), sweet)
  assert.equal(step(sour, 'down'), go)
  assert.equal(step(go, 'down'), b)
  assert.equal(step(a, 'right'), b)
  assert.equal(step(c, 'up'), go)
  assert.equal(step(sweet, 'up'), undefined)
  assert.equal(step(c, 'right'), undefined)
  assert.equal(step(b, 'right'), c)
  // Something to the right, but far above, is not to the right.
  assert.equal(nextBox(a, [box(100, -300)], 'right'), -1)
})
