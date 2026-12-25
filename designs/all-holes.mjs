/* Writes all-holes.html: a picture list of every hole. Photos: designs/photos/NN.webp, taken in the game. */
import { readFileSync, writeFileSync } from 'node:fs'
import { HOLES } from '../src/game/index.js'

const here = new URL('.', import.meta.url)
const b64 = p => readFileSync(new URL(p, here)).toString('base64')
const NEW = [3, 4, 5, 11, 14, 16, 17, 19, 25, 34, 36], BOX = [1]
const WHAT = `Straight putt through a gap|L-shape, bank off the corner|Pull the plunger and tumble through the gumballs|Liquorice ferry round the bends, or thread the mints to the tunnel|Skip over two lagoons on the jellies, or walk the beach|Windmill door, or the garden path
Down a fountain of cake, tier by tier|Three cakes, four pipes: pick a colour|Jump three rivers, or walk down the ramps|Three bowls, and a narrow bridge past the second|Catch a bucket and the flume floats you into the hole, or walk the garden|Feed the bear and he spits you to the cup
Long ice slide, with a pipe at the bend|Zigzag past a gate, then a tunnel or an ice chute round the bend|Between the clock hands, past the pendulum|Straight down the hill, off the jelly and over the gorge|Skate the snail shell down to the bowl, or stop at the pipe|Loop, cannon, mill, drawbridge, then the funnel
Three lollipops that turn like gears, or a pipe past the last|Slide round the high rim, or drop into the middle|Truffle hills with a hole in every top|Through the yard between the trains, or round the rails|Three clouds, four pipes: the ones behind the chocolate pay|Over the wafer onto the ride, or round to the gate
Drop, loop, bend, loop and a lift home, or a tunnel into the sugar|Three rows of chocolates, three fillings|Three locks, and one green wave through them all|Ride the taffy, or slip between the hooks|Up a jelly staircase, or round by the ramps|Between the eyes and down the nose, or past the teeth
Up past rolling snowballs, or catch the ski tow|Skate the eight, or cut across both stages|Two sheets of ice and a pipe behind the guard|Plinko pegs on a fast hill, two pools and a ski run at each edge|Four mills, and a pipe that skips the last one|Down the yard into the cannon, or by drain or drawbridge`.split(/[|\n]/)
const WORLDS = ['Lollipop Lawn', 'The Chocolate Works', 'Frostbite Pop']

const card = n => {
  const h = HOLES[n - 1], tag = NEW.includes(n) ? '<span class="tag new">Redone in 1.2</span>' : BOX.includes(n) ? '<span class="tag box">Plain rectangle</span>' : ''
  return `<li><button type="button" data-n="${n}" aria-label="Enlarge hole ${n}, ${h.name}"><img src="data:image/webp;base64,${b64(`photos/${String(n).padStart(2, '0')}.webp`)}" alt="Hole ${n}, ${h.name}" width="1200" height="800"></button>
<h4><b>${n}</b> ${h.name}</h4><p>${WHAT[n - 1]}</p><p class="meta">Par ${h.par}${tag}</p></li>`
}
const course = (name, from) => `<section><h2>${name} <small>holes ${from} to ${from + 17}, par ${HOLES.slice(from - 1, from + 17).reduce((a, h) => a + h.par, 0)}</small></h2>
${WORLDS.map((w, k) => `<h3>${w}</h3><ul>${Array.from({ length: 6 }, (_, i) => card(from + k * 6 + i)).join('\n')}</ul>`).join('\n')}</section>`

writeFileSync(new URL('all-holes.html', here), `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>All 36 holes, Candyland Golf</title>
<style>
@font-face { font-family: Titan; src: url(data:font/woff2;base64,${b64('../node_modules/@fontsource/titan-one/files/titan-one-latin-400-normal.woff2')}) }
@font-face { font-family: Baloo; font-weight: 600; src: url(data:font/woff2;base64,${b64('../node_modules/@fontsource/baloo-2/files/baloo-2-latin-600-normal.woff2')}) }
:root { color-scheme: light; --ink: #43173f; --soft: #7a5376; --paper: #fff6ea; --red: #c9213f }
* { box-sizing: border-box; margin: 0 }
body { background: var(--paper); color: var(--ink); font: 600 17px/1.4 Baloo, system-ui, sans-serif; padding: 40px clamp(16px, 4vw, 56px) 80px }
main { max-width: 1320px; margin: auto }
h1, h2 { font-family: Titan, sans-serif; font-weight: 400; text-wrap: balance }
h1 { font-size: clamp(32px, 5vw, 52px); line-height: 1.1 }
h1 + p { max-width: 60ch; margin-top: 10px; font-size: 19px }
h2 { font-size: 32px; margin-top: 56px }
h2 small { font: 600 18px Baloo, sans-serif; color: var(--soft); margin-left: 6px }
h3 { font-size: 22px; margin: 26px 0 12px }
ul { list-style: none; padding: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 340px), 1fr)); gap: 28px 22px }
button { display: block; width: 100%; padding: 0; border: 0; background: none; cursor: zoom-in; border-radius: 14px }
button:focus-visible { outline: 4px solid var(--red); outline-offset: 3px }
img { display: block; width: 100%; height: auto; border-radius: 14px }
h4 { font-size: 21px; line-height: 1.2; margin-top: 10px }
h4 b { font: 400 21px Titan, sans-serif; color: var(--red); margin-right: 4px }
.meta { color: var(--soft); display: flex; gap: 10px; align-items: center; margin-top: 2px }
.tag { font-size: 14px; line-height: 1; padding: 5px 9px 4px; border-radius: 7px }
.new { background: var(--red); color: #fff } .box { background: #ecdcd0; color: var(--ink) }
dialog { border: 0; padding: 0; background: none; margin: auto; max-width: none; max-height: none }
dialog::backdrop { background: rgb(40 10 38 / .82) }
dialog img { width: min(94vw, 138vh); cursor: zoom-out }
</style></head><body><main>
<h1>All 36 holes</h1><p>Photographed in the game as it is now. Click a picture to enlarge it, and use the arrow keys to go through them.</p>
${course('The Sweet 18', 1)}
${course('The Sour 18', 19)}
</main><dialog aria-label="Enlarged picture"><img alt=""></dialog>
<script>
const box = document.querySelector('dialog'), big = box.firstChild, all = [...document.querySelectorAll('button')]
let at = 0
const show = i => { at = (i + all.length) % all.length; const s = all[at].firstChild; big.src = s.src; big.alt = s.alt }
all.forEach((b, i) => b.onclick = () => { show(i); box.showModal() })
box.onclick = () => box.close()
box.onkeydown = e => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d) { e.preventDefault(); show(at + d) } }
</script></body></html>`)
