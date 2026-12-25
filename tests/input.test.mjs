import test from 'node:test'
import assert from 'node:assert/strict'
import { createInput } from '../src/input.js'

/** A page with just enough in it for the input code. The camera is a plain shift of the board. */
function page() {
  const target = () => { const on = {}; return { on, addEventListener: (type, f) => (on[type] ||= []).push(f), setPointerCapture() {} } }
  const win = target(), board = target()
  Object.assign(globalThis, { addEventListener: win.addEventListener, document: { activeElement: null }, innerWidth: 1000, innerHeight: 800 })
  const camera = { x: 0, y: 0 }
  const game = {
    ball: { x: 100, y: 100 }, aim: { angle: 0, power: 0 }, playing: true, can: true, log: [],
    canAim: () => game.can,
    setAim(angle, power = game.aim.power) { game.aim = { angle, power } },
    charge() { game.log.push('charge') }, release() { game.log.push('putt') }, cancelCharge() { game.log.push('off'); game.aim.power = 0 },
    toggleOverhead() { game.log.push('above') }, shoot() { game.log.push('shoot') },
  }
  const view = {
    zooms: 0, intro: false, toBoard: (x, y) => [x + camera.x, y + camera.y], orbit(dx) { camera.x += dx * 100 }, zoom() { view.zooms++ }, screenAngle: (b, x, y) => Math.atan2(y, x),
  }
  const input = createInput(board, { game, view, sound: { unlock() {} } })
  const send = (type, o = {}) => {
    const e = { pointerType: 'mouse', pointerId: 1, button: 0, buttons: 0, preventDefault() {}, target: {}, ...o, type }
    if (!type.startsWith('key')) for (const f of board.on[type] || []) f(e)
    for (const f of win.on[type] || []) f(e)
  }
  const mouse = (type, x, y, o) => send(type, { clientX: x, clientY: y, ...o })
  return { game, view, camera, input, send, mouse }
}

test('the camera never turns the line, a real move of the mouse does', () => {
  const { game, camera, input, mouse } = page()
  mouse('pointermove', 200, 200)
  assert.equal(game.aim.angle, Math.PI / 4)
  for (let i = 0; i < 60; i++) { camera.x += 3; input.update(); mouse('pointermove', 200, 200) }
  assert.equal(game.aim.angle, Math.PI / 4)
  mouse('pointermove', 202, 200) // a hand resting on the mouse
  assert.equal(game.aim.angle, Math.PI / 4)
  mouse('pointermove', 206, 200)
  assert.equal(game.aim.angle, Math.atan2(100, 286))
})

test('a press putts along the line on screen; only a pointer never seen before aims first', () => {
  const { game, camera, input, mouse } = page()
  mouse('pointerdown', 100, 300)
  assert.equal(game.aim.angle, Math.PI / 2)
  mouse('pointerup', 100, 300)
  // A new putt, aimed at the cup, seen from elsewhere.
  game.aim = { angle: 1, power: 0 }
  camera.x = 150
  input.update()
  mouse('pointerdown', 100, 300)
  mouse('pointermove', 100, 300)
  mouse('pointerup', 100, 300)
  assert.equal(game.aim.angle, 1)
  assert.deepEqual(game.log, ['charge', 'putt', 'charge', 'putt'])
})

test('moving during a hold turns the line from where it is and keeps the power', () => {
  const { game, input, mouse } = page()
  mouse('pointermove', 200, 100)
  game.aim = { angle: 1, power: 0 }
  input.update()
  mouse('pointerdown', 200, 100)
  game.aim.power = 0.6
  mouse('pointermove', 200, 200, { buttons: 1 })
  assert.ok(Math.abs(game.aim.angle - 1 - Math.PI / 4) < 1e-9)
  assert.equal(game.aim.power, 0.6)
  mouse('pointermove', 201, 200, { buttons: 3 })
  assert.deepEqual(game.log, ['charge', 'off'])
})

test('looking round and zooming leave the line alone, and wait while a putt is held', () => {
  const { game, view, camera, input, mouse, send } = page()
  mouse('pointermove', 200, 200)
  mouse('pointerdown', 200, 200, { button: 2 })
  mouse('pointermove', 500, 260, { buttons: 2 })
  mouse('pointerup', 500, 260, { button: 2 })
  assert.ok(camera.x > 0)
  send('wheel', { deltaY: 50, deltaMode: 0, clientX: 500, clientY: 260 })
  input.update()
  assert.equal(game.aim.angle, Math.PI / 4)
  assert.equal(view.zooms, 1)
  mouse('pointerdown', 500, 260)
  send('wheel', { deltaY: 50, deltaMode: 0 })
  send('keydown', { key: 'o' })
  assert.equal(view.zooms, 1)
  assert.equal(game.aim.angle, Math.PI / 4)
  assert.deepEqual(game.log, ['charge'])
})

test('arrows steer while Space is held; Esc and losing focus call the putt off', () => {
  const { game, send } = page()
  send('keydown', { key: ' ' })
  game.aim.power = 0.5
  send('keydown', { key: 'ArrowRight' })
  assert.deepEqual(game.aim, { angle: 0.035, power: 0.5 })
  send('keydown', { key: 'Escape' })
  send('keyup', { key: ' ' })
  send('keydown', { key: ' ' })
  send('blur')
  send('keyup', { key: ' ' })
  assert.deepEqual(game.log, ['charge', 'off', 'charge', 'off'])
})

test('touch: pull back and let go, back to the start cancels', () => {
  const { game, mouse } = page()
  const touch = { pointerType: 'touch', pointerId: 7 }
  mouse('pointerdown', 300, 300, touch)
  mouse('pointermove', 132, 300, touch)
  assert.ok(Math.abs(game.aim.power - 156 / 336) < 1e-9)
  assert.equal(game.aim.angle, 0)
  mouse('pointerup', 132, 300, touch)
  assert.deepEqual(game.log, ['shoot'])
})
