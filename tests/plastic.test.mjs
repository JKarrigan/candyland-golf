import test from 'node:test'
import assert from 'node:assert/strict'
import { WALL, clack, rolling } from '../src/plastic.js'

const RATE = 48000
const loud = a => Math.sqrt(a.reduce((s, v) => s + v * v, 0) / a.length)
/** The same dice every time. */
const dice = (s = 7) => () => (s = (s * 16807) % 2147483647) / 2147483647

test('a tap is short and has no tune: it is over in a twentieth of a second, and its pitches do not belong together', () => {
  const a = clack(RATE, dice())
  assert.ok(Math.abs(Math.max(...a.map(Math.abs)) - 1) < 1e-6)
  assert.ok(loud(a.slice(RATE * 0.05, RATE * 0.07)) < loud(a.slice(0, RATE * 0.01)) / 12)
  for (let i = 1; i < WALL.length; i++) {
    const r = WALL[i][0] / WALL[0][0]
    assert.ok(Math.abs(r - Math.round(r)) > 0.02, `${r} times the lowest is a harmonic`)
  }
})

test('rolling is rough but steady, and goes round without a click', () => {
  const a = rolling(RATE, 2, dice())
  const parts = Array.from({ length: 10 }, (_, i) => loud(a.slice(i * RATE / 5, (i + 1) * RATE / 5)))
  assert.ok(Math.max(...parts) < Math.min(...parts) * 2.5, parts.join(' '))
  let step = 0
  for (let i = 1; i < a.length; i++) step = Math.max(step, Math.abs(a[i] - a[i - 1]))
  assert.ok(Math.abs(a[0] - a.at(-1)) <= step)
})
