import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { BAND, BANDS, bars, chord, pluckedString, strings } from '../src/music.js'

test('chords are spelled right', () => {
  assert.deepEqual(chord('C').notes, [0, 4, 7])
  assert.deepEqual(chord('Bbmaj7').notes, [10, 14, 17, 21])
  assert.deepEqual(chord('Am7').notes, [9, 12, 16, 19])
})

test('every part of every tune has 8 bars of 4 beats', () => {
  const src = readFileSync(new URL('../src/music.js', import.meta.url), 'utf8')
  const parts = [...src.matchAll(/chords: '([^']+)',\s+tune: '([^']+)'/g)]
  assert.equal(parts.length, 6)
  for (const [, chords, tune] of parts) {
    const list = bars({ chords, tune })
    assert.equal(list.length, 8)
    assert.equal(tune.split('|').length, 8)
    for (const b of list) assert.equal(b.beats, 4)
  }
})

test('every band has a name, a pace for each world and a loudness', () => {
  assert.ok(BANDS[BAND])
  for (const [key, b] of Object.entries(BANDS)) {
    assert.ok(b.name && b.gain > 0 && b.bright > 500, key)
    assert.equal(b.bpm.length, 3, key)
  }
})

test('the ukulele plays only notes of the chord, close to its open strings', () => {
  for (const name of ['C', 'Am', 'F', 'G', 'Em', 'Dm7', 'Bbmaj7', 'C7', 'D']) {
    const { notes } = chord(name)
    strings(notes).forEach((n, i) => {
      assert.ok(notes.some(k => (k - n) % 12 === 0), `${name}: ${n}`)
      assert.ok(Math.abs(n - [67, 60, 64, 69][i]) <= 3, `${name}: ${n}`)
    })
  }
})

test('a plucked string is in tune and dies away', () => {
  const rate = 48000
  for (const f of [98, 261.63, 440]) {
    const { samples, tune } = pluckedString(rate, f, 1.5)
    // The pitch of what was made, over fifty periods so that a tenth of a sample shows.
    const want = rate / f * tune * 50
    let best = -Infinity, lag = 0
    for (let l = Math.floor(want - 40); l < want + 40; l++) {
      let sum = 0
      for (let i = 2000; i < 12000; i++) sum += samples[i] * samples[i + l]
      if (sum > best) { best = sum; lag = l }
    }
    assert.ok(Math.abs(1200 * Math.log2(lag / want)) < 5, `${f} Hz: ${lag} for ${want}`)
    const loud = (a, b) => Math.hypot(...samples.slice(a, b))
    assert.ok(loud(60000, 62000) < loud(2000, 4000) / 5)
  }
})
