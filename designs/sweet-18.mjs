/* Writes sweet-18.html: the plan for the first 18 holes, with 3D previews. Pictures: designs/previews/. */
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { HOLES } from '../src/game/index.js'
import { withDrafts, SWEET } from './sweet.mjs'

const here = new URL('.', import.meta.url), b64 = p => readFileSync(new URL(p, here)).toString('base64')
const list = withDrafts(HOLES)

// n: [state, what it is, safe way, bold way and what it gives]
const T = {
  1: ['Stays', 'A straight putt through a gap. Learn to hold and aim.'],
  2: ['Stays', 'An L. Learn to bank off a corner.'],
  3: ['Done', 'The table is now a real, steep hill down to the cup. The starting lane is flat and has no arrows. This one is already in the game.', 'Creep over the top and let it tumble.', 'Go hard and thread the gumballs into the pocket.'],
  4: ['New', 'The first long, winding one. The fairway snakes down three levels and the river crosses it three times, with a narrower bridge each time.', 'Take the bridges one by one.', 'Sink the pipe behind the mint after the first bridge. It skips both other rivers and stops right by the cup.'],
  5: ['New', 'A cookie-shaped beach. A strip of grass winds through brown sugar, between two sugar hills.', 'Stay on the grass, three easy putts.', 'Blast straight across the sugar, between the hills. Hit it too softly and you stay stuck in the sand.'],
  6: ['Stays', 'The gingerbread mill closes the first world.', 'Go round by the garden path.', 'Time the door between the blades.'],
  7: ['Changed', 'The fountain now stands at the back edge and the cake is cut in half, so a ball can never hide behind it. Three steps come down towards you.', 'Follow the openings: right, middle, round to the cup.', 'Thread the small gap high on the right and drop straight to the cup. A perfect one is a hole in one.'],
  8: ['New', 'Three cakes at three heights, joined by pipes.', 'The purple pipe: a long walk round the corner.', 'The red pipe drops you in a big swirl. Catch its middle and a second pipe takes you to the cup’s corner.'],
  9: ['New', 'Four mesas, each lower than the last, with chocolate canyons between them. No yellow ramps: jelly pads do the jumping.', 'Wind round the ends of the canyons.', 'Bounce jelly to jelly, straight over all three. The exact speed is a hole in one, a weak one is a swim.'],
  10: ['New', 'Three bonbon bowls, each bigger than the one before. A whisk turns in the last one. About twice as long as now.', 'Up and round through the middle bowl.', 'The wafer plank over the chocolate lake goes straight from the first bowl to the last. It is as narrow as it looks.'],
  11: ['New', 'A long garden with the water wheel at its start, a stream across it and a waterfall down to the green. More than twice as long as now.', 'Up the slope, through the garden, over the narrow bridge.', 'Putt into the wheel. It lifts you onto a cocoa flume that floats you over the stream, right up to the green.'],
  12: ['New', 'Up a bend to the big gummy bear, round the hill and into the den, where three cubs rock in front of the cup.', 'Tiptoe round the bear and past the cubs.', 'Get it in his mouth. He chews, swallows and spits you over everything into the den, close to the cup.'],
  13: ['New', 'A long, winding bobsleigh run on ice, all downhill. Two ice pops swing across the track. The fun, fast one after the bear.', 'One push, then hold on.', 'Take the low line in the bend. A pipe there shoots you round the last hill.'],
  14: ['New', 'A lightning bolt. Bank off the flat corners, with a new trick on every leg: ice pop, gate, spinner, pins.', 'One leg at a time.', 'A pipe hides in the bottom corner. It skips the spinner.'],
  15: ['Stays', 'The cuckoo clock, your favourite. Nothing changes.'],
  16: ['New', 'A real ski run: a slalom down the slope, a big jelly, a gorge, then a second hill round to the cup.', 'Brake before the jelly and take the pipe under the gorge.', 'Straight down through the slalom, onto the jelly and over the gorge. Too soft and you land in the syrup. A second pipe waits on your landing line and comes out near the cup.'],
  17: ['New', 'A round, sunken maze. Three rings, each a step down, with doors that open and close and a spinning lollipop.', 'Find the openings, ring by ring.', 'The pipe on the left goes under both walls and comes out in the middle ring.'],
  18: ['New', 'The big finale, the longest hole of all. Loop, spinning lollipop, gingerbread mill, drawbridge, jelly over the sugar, pins, and a giant bowl around the last cup.', 'All of it, trick by trick.', 'Reach the cannon at the end of the top lane. It fires you over the mill and the drawbridge.'],
}
const WORLD = [
  ['Lollipop Lawn', 'One idea per hole. They grow from a straight putt to a river that comes by three times.'],
  ['The Chocolate Works', 'Machines and heights. Every hole has a safe way, and a bold way that pays.'],
  ['Frostbite Pop', 'Several tricks in a row, on ice and hills, up to the finale.'],
]
const pic = (n, alt) => `<button type="button" aria-label="Enlarge ${alt}"><img src="data:image/webp;base64,${b64(`previews/${n}.webp`)}" alt="${alt}" width="1200" height="800"></button>`
const card = n => {
  const h = list[n - 1], [state, what, safe, bold] = T[n], was = existsSync(new URL(`previews/was-${n}.jpg`, here))
  return `<li>${pic(n, `hole ${n}, ${h.name}`)}
<div class="head"><h3><b>${n}</b> ${h.name}</h3><p><span class="tag ${state.toLowerCase()}">${state}</span> Par ${h.par}</p></div>
<p>${what}</p>${safe ? `<dl><dt>Safe</dt><dd>${safe}</dd><dt class="bold">Bold</dt><dd>${bold}</dd></dl>` : ''}
${was ? `<figure><img src="data:image/jpeg;base64,${b64(`previews/was-${n}.jpg`)}" alt="Hole ${n} as it is now" width="360" height="240"><figcaption>Now: ${HOLES[n - 1].name}, par ${HOLES[n - 1].par}</figcaption></figure>` : ''}</li>`
}
const fresh = Object.keys(SWEET).length, par = l => l.slice(0, 18).reduce((a, h) => a + h.par, 0)

writeFileSync(new URL('sweet-18.html', here), `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>The new Sweet 18, Candyland Golf</title>
<style>
@font-face { font-family: Titan; src: url(data:font/woff2;base64,${b64('../node_modules/@fontsource/titan-one/files/titan-one-latin-400-normal.woff2')}) }
@font-face { font-family: Baloo; font-weight: 600; src: url(data:font/woff2;base64,${b64('../node_modules/@fontsource/baloo-2/files/baloo-2-latin-600-normal.woff2')}) }
:root { color-scheme: light; --ink: #43173f; --soft: #7a5376; --paper: #fff6ea; --red: #c9213f; --line: #ecdcd0 }
* { box-sizing: border-box; margin: 0 }
body { background: var(--paper); color: var(--ink); font: 600 18px/1.4 Baloo, system-ui, sans-serif; padding: 40px clamp(16px, 4vw, 56px) 80px }
main { max-width: 1320px; margin: auto }
h1, h2 { font-family: Titan, sans-serif; font-weight: 400; text-wrap: balance }
h1 { font-size: clamp(32px, 5vw, 52px); line-height: 1.1 }
h1 ~ p { max-width: 66ch; margin-top: 10px }
h2 { font-size: 32px; margin-top: 60px }
h2 + p { color: var(--soft); max-width: 66ch; margin-bottom: 20px }
ul { list-style: none; padding: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 520px), 1fr)); gap: 44px 32px }
button { display: block; width: 100%; padding: 0; border: 0; background: none; cursor: zoom-in; border-radius: 14px }
button:focus-visible { outline: 4px solid var(--red); outline-offset: 3px }
img { display: block; width: 100%; height: auto; border-radius: 14px }
.head { display: flex; justify-content: space-between; align-items: center; gap: 12px; margin: 12px 0 4px }
.head p { color: var(--soft); white-space: nowrap }
h3 { font-size: 24px; line-height: 1.2 }
h3 b { font: 400 24px Titan, sans-serif; color: var(--red); margin-right: 4px }
.tag { font-size: 15px; line-height: 1; padding: 6px 10px 4px; border-radius: 7px; margin-right: 6px; background: var(--line); color: var(--ink) }
.new, .changed { background: var(--red); color: #fff } .done { background: #1f6b45; color: #fff }
dl { display: grid; grid-template-columns: auto 1fr; gap: 6px 12px; margin-top: 10px; padding-top: 10px; border-top: 2px solid var(--line) }
dt { color: var(--soft) } dt.bold { color: var(--red) } dd { margin: 0 }
figure { display: flex; align-items: center; gap: 12px; margin-top: 12px; color: var(--soft); font-size: 16px }
figure img { width: 132px; border-radius: 8px }
dialog { border: 0; padding: 0; background: none; margin: auto; max-width: none; max-height: none }
dialog::backdrop { background: rgb(40 10 38 / .82) }
dialog img { width: min(94vw, 138vh); cursor: zoom-out }
</style></head><body><main>
<h1>The new Sweet 18</h1>
<p>${fresh} holes get a new layout, and hole 3 is already done. Par goes from ${par(HOLES)} to ${par(list)}. Nothing else here has been built yet.</p>
<p>The new holes are shown as quick models with plain turf. The finished ones get the same cake, frosting and candy as the holes you already have. Click a picture to enlarge it, and use the arrow keys to go through them.</p>
${WORLD.map(([w, t], k) => `<section><h2>${w}</h2><p>${t}</p><ul>${Array.from({ length: 6 }, (_, i) => card(k * 6 + i + 1)).join('\n')}</ul></section>`).join('\n')}
</main><dialog aria-label="Enlarged picture"><img alt=""></dialog>
<script>
const box = document.querySelector('dialog'), big = box.firstChild, all = [...document.querySelectorAll('button')]
let at = 0
const show = i => { at = (i + all.length) % all.length; const s = all[at].firstChild; big.src = s.src; big.alt = s.alt }
all.forEach((b, i) => b.onclick = () => { show(i); box.showModal() })
box.onclick = () => box.close()
box.onkeydown = e => { if (e.key === 'ArrowRight') show(at + 1); if (e.key === 'ArrowLeft') show(at - 1) }
</script></body></html>
`)
