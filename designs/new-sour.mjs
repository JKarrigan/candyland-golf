/* Writes new-sour.html: designs for eight Sour holes. Pictures and routes: designs/previews/sour-NN.webp and .json. */
import { readFileSync, writeFileSync } from 'node:fs'
import { HOLES } from '../src/game/index.js'
import { SOUR } from './sour.mjs'

const here = new URL('.', import.meta.url), read = p => readFileSync(new URL(p, here)), b64 = p => read(p).toString('base64')

// n: [the cake, what it is, safe way, bold way]
const T = {
  19: ['Three gears', 'Three big lollipops in a row, each a step lower. Neighbours turn opposite ways, like gears.', 'Walk round the outside, past the syrup.', 'Cut across the lollipops and let the spin throw you on. The second one can fling you into a hidden nook, where a pipe runs to the green.'],
  21: ['A roller coaster', 'The ball leaves a station high up, drops down a steep hill into a loop, leans through the bend, climbs a hump, meets a second loop and rolls out to the green.', 'Ride the track. If you come to the second loop too slowly, a sandy path leads past it.', 'Come out of the first loop and catch the pipe on the outside of the bend. It skips the whole second half.'],
  22: ['A wrapped candy', 'You start in one twisted end and the cup is in the other. In between, the taffy machine: belts running round a syrup pool and two hooks that turn.', 'Hop on the top belt and ride it over. Jump off before it reaches the syrup at the end.', 'Slip straight through the middle, between the two hooks. Against the bottom belt there is a pipe, for the stubborn.'],
  23: ['A key', 'Round bow, long shaft, two teeth. Three locks open one after the other, and the cup is in the last tooth.', 'Go round the syrup and take one lock at a time. The bays between them are for waiting.', 'Over the thin wafer, flat out, at the right moment. The locks open like a green wave, and the corner sends you down to the cup. A pipe at the top of the bow skips two of them.'],
  26: ['A jelly staircase', 'The first hole that goes up. Three steps climb round a chocolate lake, with the cup on the top one.', 'Take the ramps at the outer edge and the wafer at the back.', 'Bounce up, up and over. Each jelly throws you onto the next step. Miss, and you may land in the lake.'],
  28: ['A heart-shaped box', 'Three truffle hills. The first two have a hole in the top, the third has the cup.', 'Round the first truffle, down the right side and up to the cup.', 'Sink the first truffle. Hit it cleanly and its pipe rolls you into the second, and that one towards the cup. Or leap off the cliff over the chocolate, if you dare.'],
  32: ['A figure eight', 'A skating rink in the shape of an 8. In each half a round stage turns on a syrup pond, and two ice pops cross where the halves meet.', 'Skate the eight, round one pond and then round the other.', 'Straight over the planks and both turning stages. The spin pushes you sideways, so aim off. A pipe at the top left skips the crossing.'],
  33: ['A mountain', 'You start at the foot and climb to the cup on the summit, shelf by shelf, while snowballs roll across. Too weak and you slide back down.', 'Up through the gap on the right, then the gap on the left, then the summit.', 'Catch the narrow ski tow at the foot. It carries you up two shelves, unless a snowball knocks you off.'],
}
const KEEP = [20, 24, 25, 27, 29, 30, 31, 34, 35, 36]
const path = q => 'M' + q.map(p => p.join(' ')).join('L')
const card = n => {
  const h = SOUR[n], was = HOLES[n - 1], [cake, what, safe, bold] = T[n], at = JSON.parse(read(`previews/sour-${n}.json`))
  const ways = k => at[k].map((q, i) => `<path class="under" d="${path(q)}"/><path class="${k}" d="${path(q)}"${i === at[k].length - 1 ? ` marker-end="url(#${k})"` : ''}/>`).join('')
  // A pipe, a jump or a lift between two stretches.
  const hops = at.bold.slice(1).map((q, i) => [at.bold[i].at(-1), q[0]]).filter(([a, b]) => Math.hypot(a[0] - b[0], a[1] - b[1]) > 12).map(([a, b]) => `<path class="hop back" d="M${a.join(' ')}L${b.join(' ')}"/><path class="hop" d="M${a.join(' ')}L${b.join(' ')}"/>`).join('')
  return `<li><button type="button" aria-label="Enlarge hole ${n}, ${h.name}"><svg viewBox="0 0 1200 800" role="img" aria-label="Hole ${n}, ${h.name}: ${cake.toLowerCase()}, with the safe way in white and the bold way in red"><image href="data:image/webp;base64,${b64(`previews/sour-${n}.webp`)}" width="1200" height="800"/>
${at.belts.map(b => `<polygon class="belt" points="${b.join(' ')}"/>`).join('')}<g class="ways">${ways('safe')}${ways('bold')}${hops}</g></svg></button>
<div class="head"><h2><b>${n}</b> ${h.name}</h2><p>Par ${h.par}${h.par === was.par ? '' : `, was ${was.par}`}</p></div>
<p class="cake">${cake}</p><p>${what}</p><dl><dt>Safe</dt><dd>${safe}</dd><dt class="red">Bold</dt><dd>${bold}</dd></dl>
<figure><img src="data:image/webp;base64,${b64(`photos/${n}.webp`)}" alt="Hole ${n} as it is now" width="1200" height="800"><figcaption>The hole as it is now</figcaption></figure></li>`
}
const all = Object.keys(SOUR).map(Number), sum = l => l.reduce((a, h) => a + h.par, 0), now = HOLES.slice(18), then = now.map((h, i) => SOUR[i + 19] || h)

writeFileSync(new URL('new-sour.html', here), `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Eight new Sour holes, Candyland Golf</title>
<style>
@font-face { font-family: Titan; src: url(data:font/woff2;base64,${b64('../node_modules/@fontsource/titan-one/files/titan-one-latin-400-normal.woff2')}) }
@font-face { font-family: Baloo; font-weight: 600; src: url(data:font/woff2;base64,${b64('../node_modules/@fontsource/baloo-2/files/baloo-2-latin-600-normal.woff2')}) }
:root { color-scheme: light; --ink: #43173f; --soft: #7a5376; --paper: #fff6ea; --red: #c9213f; --line: #ecdcd0 }
* { box-sizing: border-box; margin: 0 }
body { background: var(--paper); color: var(--ink); font: 600 18px/1.4 Baloo, system-ui, sans-serif; padding: 40px clamp(16px, 4vw, 56px) 80px }
main { max-width: 1320px; margin: auto }
h1 { font: 400 clamp(32px, 5vw, 52px)/1.1 Titan, sans-serif; text-wrap: balance }
h1 ~ p { max-width: 66ch; margin-top: 10px }
ul { list-style: none; padding: 0; margin-top: 36px; display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 520px), 1fr)); gap: 48px 32px }
button { display: block; width: 100%; padding: 0; border: 0; background: none; cursor: zoom-in; border-radius: 14px }
button:focus-visible { outline: 4px solid var(--red); outline-offset: 3px }
svg { display: block; width: 100%; height: auto; border-radius: 14px }
.ways path { fill: none; stroke-width: 6; stroke-linecap: round; stroke-linejoin: round }
.ways .under { stroke: #43173f; stroke-width: 11; opacity: .55 }
.ways .safe { stroke: #fff } .ways .bold { stroke: #ff3b5f }
.ways .hop { stroke: #ff3b5f; stroke-width: 7; stroke-dasharray: .1 15 } .ways .back { stroke: #43173f; stroke-width: 12 }
.belt { fill: #fff; fill-opacity: .38; stroke: #fff; stroke-width: 3 }
.plain .ways { display: none }
.head { display: flex; justify-content: space-between; align-items: center; gap: 12px; margin-top: 12px }
.head p, figure { color: var(--soft) } .head p { white-space: nowrap }
h2 { font-size: 26px; line-height: 1.2 }
h2 b { font: 400 26px Titan, sans-serif; color: var(--red); margin-right: 4px }
.cake { color: var(--red); font-size: 20px }
dl { display: grid; grid-template-columns: auto 1fr; gap: 6px 12px; margin-top: 10px; padding-top: 10px; border-top: 2px solid var(--line) }
dt { color: var(--soft) } dt.red { color: var(--red) } dd { margin: 0 }
figure { display: flex; align-items: center; gap: 12px; margin-top: 12px; font-size: 16px }
figure img { width: 132px; height: auto; border-radius: 8px }
label { display: inline-flex; align-items: center; gap: 10px; margin-top: 18px; cursor: pointer }
input { width: 22px; height: 22px; accent-color: var(--red) }
dialog { border: 0; padding: 0; background: none; margin: auto; max-width: none; max-height: none }
dialog::backdrop { background: rgb(40 10 38 / .82) }
dialog svg { width: min(94vw, 138vh); cursor: zoom-out }
</style></head><body>
<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>${[['safe', '#fff'], ['bold', '#ff3b5f']].map(([k, c]) => `<marker id="${k}" viewBox="-10 -10 20 20" markerWidth="5" markerHeight="5" orient="auto"><path d="M-7 -8 8 0-7 8Z" fill="${c}" stroke="#43173f" stroke-width="2"/></marker>`).join('')}</defs></svg>
<main>
<h1>Eight new Sour holes</h1>
<p>Each cake takes the shape of the thing it is about. The white line is a safe way, the red one a bold way that pays off if you get it right. Dots are pipes. Pale strips are moving belts.</p>
<p>These are quick models with plain turf, and nothing is in the game yet. Finished holes get the same cake, frosting and candy as the rest, and on 33 the ice pops become snowballs. Par for the Sour 18 would go from ${sum(now)} to ${sum(then)}. Holes ${KEEP.slice(0, -1).join(', ')} and ${KEEP.at(-1)} stay as they are.</p>
<label><input type="checkbox" checked> Show the ways</label>
<ul>${all.map(card).join('\n')}</ul>
</main><dialog aria-label="Enlarged picture"></dialog>
<script>
const box = document.querySelector('dialog'), all = [...document.querySelectorAll('button')]
let at = 0
const show = i => { at = (i + all.length) % all.length; box.replaceChildren(all[at].firstElementChild.cloneNode(true)) }
all.forEach((b, i) => b.onclick = () => { show(i); box.showModal() })
box.onclick = () => box.close()
box.onkeydown = e => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d) { e.preventDefault(); show(at + d) } }
document.querySelector('input').onchange = e => document.body.classList.toggle('plain', !e.target.checked)
</script></body></html>
`)
