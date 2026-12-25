/*
 * A hard ball on a plastic pipe, worked out sample by sample: a tap makes the wall ring at a few pitches that do not
 * belong together, for some hundredths of a second, so it clacks instead of singing. Rolling is a rain of tiny taps.
 */

/** How the wall rings: [pitch, loudness, seconds until it has nearly died away]. */
export const WALL = [[430, 0.6, 0.045], [965, 0.9, 0.034], [1710, 1, 0.022], [2890, 0.8, 0.014], [4350, 0.5, 0.009]]

/** One tap. Its loudest sample is 1. */
export function clack(rate, random = Math.random) {
  const out = new Float32Array(Math.ceil(rate * 0.12))
  for (const [f, loud, long] of WALL) {
    // Never struck in quite the same place.
    const w = 2 * Math.PI * f * (0.97 + random() * 0.06) / rate, a = loud * (0.7 + random() * 0.6)
    for (let i = 0; i < out.length; i++) out[i] += a * Math.sin(w * i) * Math.exp(-3 * i / (long * rate))
  }
  const click = Math.round(rate * 0.0015)
  for (let i = 0; i < click; i++) out[i] += (random() * 2 - 1) * 0.9 * (1 - i / click)
  return level(out)
}

/** A ball rolling along inside, for so many seconds; the end runs on into the beginning. */
export function rolling(rate, seconds = 2, random = Math.random) {
  const out = new Float32Array(Math.round(rate * seconds))
  const taps = Array.from({ length: 5 }, () => clack(rate, random))
  const add = (at, gain) => { const tap = taps[Math.floor(random() * taps.length)]; for (let i = 0, k = Math.floor(at * out.length); i < tap.length; i++, k++) out[k % out.length] += tap[i] * gain }
  // The fine grain of the wall, and over it the ball hopping a little.
  for (let i = 0; i < 420 * seconds; i++) add(random(), 0.12 * (random() * 2 - 1))
  for (let i = 0; i < 34 * seconds; i++) add(random(), 0.15 + 0.65 * random() ** 3)
  return level(out)
}

function level(a) {
  let top = 0
  for (const v of a) top = Math.max(top, Math.abs(v))
  return a.map(v => v / top)
}
