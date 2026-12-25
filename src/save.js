/* Keeping saved scores honest when holes are replaced by new ones. */

/** Goes up when holes are replaced. A save remembers which set of holes its bests were made on. */
export const LAYOUT = 6
/** What each layout replaced: holes by index, and the courses they are on. */
const REPLACED = {
  2: { holes: [2, 5, 6, 10, 11, 14, 19, 23, 24, 26, 30, 33, 34, 35], courses: ['sweet', 'sour'] }, // the fourteen landmark holes
  3: { holes: [3, 4, 6, 7, 8, 9, 10, 11, 12, 13, 15, 16, 17], courses: ['sweet'] }, // the new Sweet 18
  4: { holes: [18, 20, 21, 22, 25, 27, 31, 32], courses: ['sour'] }, // the plain ones of the Sour 18
  5: { holes: Array.from({ length: 17 }, (_, i) => 19 + i), courses: ['sour'] }, // the Sour 18 as one climb: from hole 20 on every number is another hole
  6: { holes: [2, 3, 4, 10, 13, 15, 16, 18, 24, 33, 35], courses: ['sweet', 'sour'] }, // eleven played and found wanting
}

/**
 * Once every new hole is finished, moves the bests on the holes they replaced and those courses' records into
 * `saved.before[the layout they were made on]`: kept, but not shown. Happens once; other bests and a round in progress stay.
 * A round with scores on replaced holes is marked, see isRecord(). Tells whether any bests were moved.
 */
export function shelve(saved, holes) {
  const was = saved.layout || 1
  if (was >= LAYOUT || holes.some(h => h.draft)) return false
  saved.layout = LAYOUT
  const later = Object.keys(REPLACED).filter(n => n > was).map(n => REPLACED[n])
  const gone = new Set(later.flatMap(r => r.holes)), courses = new Set(later.flatMap(r => r.courses))
  if (saved.round?.players?.some(p => [...gone].some(i => p.scores?.[i] > 0))) saved.round.mixed = true
  const split = (all, isGone) => [true, false].map(k => Object.fromEntries(Object.entries(all || {}).filter(([i]) => isGone(i) === k)))
  const [holeBest, holesStay] = split(saved.holeBest, i => gone.has(+i))
  const [best, bestStay] = split(saved.best, c => courses.has(c))
  if (!Object.keys(best).length && !Object.keys(holeBest).length) return false
  saved.before = { ...saved.before, [was]: { best, holeBest } }
  saved.best = bestStay
  saved.holeBest = holesStay
  return true
}

/** Whether a finished round with this lowest score is a course record. Never one that was partly played on holes that are gone. */
export const isRecord = (round, low, old) => !round.mixed && (!old || low < old.score)
