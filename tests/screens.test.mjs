import test from 'node:test'
import assert from 'node:assert/strict'
import { P, HOLES } from '../src/game/index.js'
import { drawMap } from '../src/map.js'
import { WORLDS } from '../src/view/worlds.js'

globalThis.matchMedia ??= () => ({ matches: false })
globalThis.document ??= { getElementById: () => null }
const { ballColors, COLORS } = await import('../src/game.js')

test('every hole can be drawn for the loading screen', () => {
  for (const h of HOLES) {
    const svg = drawMap(P.compile(h), WORLDS[h.world])
    assert.match(svg, /^<svg viewBox="[-\d. ]+"/)
    assert.doesNotMatch(svg, /NaN|undefined|Infinity/, h.name)
  }
})

test('everybody gets a ball colour of their own', () => {
  const [white, pink, lemon] = Object.keys(COLORS)
  assert.deepEqual(ballColors(undefined, 3), [white, pink, lemon])
  assert.deepEqual(ballColors([lemon], 2), [lemon, white])
  assert.deepEqual(ballColors([pink, pink, '#123456'], 3), [pink, white, lemon])
})
