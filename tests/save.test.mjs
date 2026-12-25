import test from 'node:test'
import assert from 'node:assert/strict'
import { HOLES } from './solver.mjs'
import { isRecord, shelve } from '../src/save.js'

const SWEET = [4, 5, 7, 8, 9, 10, 11, 12, 13, 14, 16, 17, 18].map(n => n - 1)
const CLIMB = Array.from({ length: 17 }, (_, i) => i + 19)
const SOUR = [18, ...CLIMB]
const AGAIN = [3, 4, 5, 11, 14, 16, 17, 19, 25, 34, 36].map(n => n - 1) // the ones that were done over last
const all = (...l) => [...new Set(l.flat())].sort((a, b) => a - b)
const GONE = [...new Set([...[3, 6, 7, 11, 12, 15, 20, 24, 25, 27, 31, 34, 35, 36].map(n => n - 1), ...SWEET, ...SOUR])].sort((a, b) => a - b)
const done = HOLES.map(h => ({ ...h, draft: undefined }))
const saved = () => ({
  names: ['A', 'B'], quality: 'high', best: { sweet: { score: 50, name: 'A' }, sour: { score: 61, name: 'B' } },
  holeBest: Object.fromEntries(HOLES.map((_, i) => [i, (i % 4) + 1])),
  round: { players: [{ name: 'A', scores: [2, 3] }], hole: 2, turn: 0, course: 'sweet' },
})
/** A save with a round in progress, written and read again. */
const round = (...scores) => {
  const s = { best: {}, holeBest: {}, round: { players: scores.map(l => ({ name: 'A', scores: l })), hole: 4, turn: 0, course: 'sweet' } }
  shelve(s, done)
  return JSON.parse(JSON.stringify(s)).round
}

test('while a hole is still a draft, a save is left alone', () => {
  const s = saved()
  assert.equal(shelve(s, HOLES.map((h, i) => ({ ...h, draft: i === 35 }))), false)
  assert.deepEqual(s, saved())
})

test('bests on replaced holes and both course records are put aside, and nothing is lost', () => {
  const s = saved(), old = saved()
  assert.equal(shelve(s, done), true)
  assert.deepEqual(Object.keys(s.before[1].holeBest).map(Number), GONE)
  assert.deepEqual({ ...s.holeBest, ...s.before[1].holeBest }, old.holeBest)
  assert.deepEqual([s.best, s.before[1].best], [{}, old.best])
  assert.deepEqual([s.round, s.names, s.quality], [old.round, old.names, old.quality])
})

test('a save from the landmark holes only loses what was replaced since', () => {
  const s = { ...saved(), layout: 2, before: { 1: { best: {}, holeBest: { 2: 4 } } } }, old = saved()
  assert.equal(shelve(s, done), true)
  assert.deepEqual(Object.keys(s.before[2].holeBest).map(Number), all(SWEET, SOUR, AGAIN))
  assert.deepEqual({ ...s.holeBest, ...s.before[2].holeBest }, old.holeBest)
  assert.deepEqual([s.best, s.before[2].best], [{}, old.best])
  assert.deepEqual(s.before[1], { best: {}, holeBest: { 2: 4 } })
  assert.equal(shelve(s, done), false)
})

test('a save from the new Sweet 18 keeps the holes there that were not done over', () => {
  const s = { ...saved(), layout: 3 }, old = saved()
  assert.equal(shelve(s, done), true)
  assert.deepEqual(Object.keys(s.before[3].holeBest).map(Number), all(SOUR, AGAIN))
  assert.deepEqual([s.best, s.before[3].best], [{}, old.best])
})

test('a save from before the Sour 18 was put in order keeps the Sweet holes that were not done over', () => {
  const s = { ...saved(), layout: 4 }, old = saved()
  assert.equal(shelve(s, done), true)
  assert.deepEqual(Object.keys(s.before[4].holeBest).map(Number), all(CLIMB, AGAIN))
  assert.deepEqual({ ...s.holeBest, ...s.before[4].holeBest }, old.holeBest)
  assert.deepEqual([s.best, s.before[4].best], [{}, old.best])
})

test('a save from version 1.1 only loses the eleven holes that were done over', () => {
  const s = { ...saved(), layout: 5 }, old = saved()
  assert.equal(shelve(s, done), true)
  assert.deepEqual(Object.keys(s.before[5].holeBest).map(Number), AGAIN)
  assert.deepEqual({ ...s.holeBest, ...s.before[5].holeBest }, old.holeBest)
})

test('that happens only once, also after a reload', () => {
  const s = saved()
  shelve(s, done)
  s.holeBest[5] = 1
  s.best = { sweet: { score: 40, name: 'B' } }
  const back = JSON.parse(JSON.stringify(s))
  assert.equal(shelve(back, done), false)
  assert.deepEqual(back, JSON.parse(JSON.stringify(s)))
})

test('a round partly played on replaced holes sets no record, any other round does', () => {
  for (const mixed of [round([2, 3, 4]), round([2, 3], [2, 3, 5])]) {
    assert.equal(mixed.mixed, true)
    assert.equal(isRecord(mixed, 30), false)
    assert.equal(isRecord(mixed, 30, { score: 60 }), false)
  }
  const fair = round([2, 3, null])
  assert.equal(isRecord(fair, 50), true)
  assert.equal(isRecord(fair, 50, { score: 51 }), true)
  assert.equal(isRecord(fair, 50, { score: 50 }), false)
})
