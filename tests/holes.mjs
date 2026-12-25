// Solves every hole. Split over the files holes-0 to holes-5, which node runs side by side.
import test from 'node:test'
import assert from 'node:assert/strict'
import { solve, HOLES } from './solver.mjs'

const P = globalThis.GolfPhysics
const PARTS = 6

export function solveHoles(part) {
  HOLES.forEach((def, i) => {
    if (i % PARTS !== part) return
    test(`hole ${i + 1}, ${def.name}: can be finished in par ${def.par}, and the ball always stops`, () => {
      const course = P.compile(def)
      for (const [x, y] of [def.tee, def.cup, ...course.tubes.map(t => t.out)]) {
        assert.ok(P.inAny(course.fairway, x, y) && !P.inAny(course.blocks, x, y) && !course.solids.some(q => P.inPoly(q.poly, x, y)), 'tee, cup and pipe ends are on the felt')
        assert.ok(!P.inAny(course.water, x, y), 'and dry')
      }
      const s = solve(def)
      assert.ok(s.strokes && s.strokes <= def.par, `best found: ${s.strokes}`)
      assert.equal(s.never, 0, 'every putt comes to an end')
      assert.ok(s.aces / s.tries < 0.05, 'not a gimme')
    })
  })
}
