/* Writes new-sour2.html: the Sour 18 as one climb. Pictures and routes: designs/previews/climb-NN.webp and .json; strokes: designs/previews/climb.json. */
import { readFileSync, writeFileSync } from 'node:fs'
import { HOLES } from '../src/game/index.js'
import { SOUR, fate } from './sour2.mjs'

const here = new URL('.', import.meta.url), read = p => readFileSync(new URL(p, here)), b64 = p => read(p).toString('base64')
const strokes = JSON.parse(read('previews/climb.json')) // { now: { 19: 2.4, ... }, then: { ... } }

// name: [the cake, what it is, safe way, bold way]
const T = {
  'Lollipop Swirl': ['A lollipop', 'You putt up the stick to a high rim. The cup is down in the middle, with syrup behind it.', 'Follow the rim round to the ramp and roll down to the cup.', 'Straight on, over the spinning sweet and off the edge. Too hard and you land in the syrup.'],
  'The Merry-Go-Round': ['The canopy, seen from above', 'The cup still rides the carousel. There is now syrup on the near side, with one wafer across it.', 'Walk round the syrup and step onto the ride from the far side.', 'Over the wafer at the right moment, so that the cup comes round to meet your ball.'],
  'The Candy Express': ['A railway yard', 'Three trains circle the yard. The cup has moved out to a small station of its own.', 'Go round the outside of the tracks.', 'Slip between two trains, then sink the pipe in the yard. It comes out right by the cup.'],
  'Pipe Dream': ['Three clouds', 'Each cloud floats lower than the last, and only pipes join them.', 'Take the near pipes, one cloud at a time.', 'Cross the wafer to the far pipe. It skips the middle cloud completely.'],
  'Box of Chocolates': ['A box with a paper lace edge', 'Three rows, each with its own filling: caramel, cherry liqueur and jelly.', 'Top row: the caramel belt carries you. Then wait for the gate.', 'Middle row: a long, narrow wafer over the liqueur, with a turning stick at the end. The bottom row has a jelly that throws you over the wall.'],
  'Death by Chocolate': ['A skull and a bone', 'You come in along the bone. The eyes are pools of chocolate, the nose is a pipe and two of the teeth are gates. The third stays shut, with the cup hiding behind it.', 'Round the cheek, then wait for a gap in the teeth.', 'Between the eyes and down the nose, past the ice pop. The pipe comes out behind the teeth.'],
  'Plinko Peak': ['A ski slope', 'Roll down through the pegs into one of five gaps. The cup sits on its own little peak.', 'Hug the edge and take the ski run round, past a gate.', 'Aim for the middle gap, between two pools. Its pipe drops you by the peak.'],
  'Curling Club': ['Two sheets of ice', 'Down one sheet, round the bend, and back up the other to the stones round the cup.', 'Slide the whole way round.', 'Knock the guard stone away and drop into the hole behind it. The pipe skips the bend and slides you towards the cup.'],
  'Gingerbread Village': ['A village with three streets', 'The mints are gone and all three doors are open. Each mill turns at its own speed, and a fourth guards the way to the cup.', 'The red mill is the slowest, and its street is the longest. You still have to pass the yellow mill.', 'The purple mill is the fastest. Behind it a pipe skips the yellow mill, but roll past it and you are in the syrup. The green mill sits in between, with a wafer to cross.'],
  'Candy Castle': ['A star-shaped fort', 'The finale. The moat goes all the way round, and the cup is up in the keep.', 'Crawl in through the drain. Then pass the turning stick, wait for the gate and climb the ramp.', 'Load the cannon. It now fires you right over the walls and leaves you a short, straight putt. Or catch the drawbridge while it is down.'],
  'Figure Skater': ['The same figure eight', 'The cup has moved to the bottom right, and the ice pops are quicker, with two more guarding the edges.', 'Skate round both ponds.', 'Straight over both turning stages.'],
  'Avalanche': ['The same mountain', 'A fourth snowball, faster ones and narrower gaps.', 'Up through the gaps, shelf by shelf.', 'Catch the ski tow, which is now narrower.'],
}
const TABLES = ['The first table: one trick at a time', 'The chocolate table: two tricks at once', 'The ice table: everything together']
const FATE = { new: 'New design', harder: 'Made harder', moved: 'Same hole, new number', same: 'No change' }
const old = name => HOLES.findIndex(h => h.name === name) + 1
const path = q => 'M' + q.map(p => p.join(' ')).join('L')
const card = n => {
  const h = SOUR[n], was = old(h.name), old_ = HOLES[was - 1], f = fate(n)
  const head = `<div class="head"><h3><b>${n}</b> ${h.name}</h3><p>Par ${h.par}${h.par === old_.par ? '' : `, was ${old_.par}`}</p></div><p class="fate">${FATE[f]}${was === n || f === 'same' ? '' : ` (was ${was})`}</p>`
  if (!T[h.name]) return `<li class="kept"><img src="data:image/webp;base64,${b64(`photos/${was}.webp`)}" alt="Hole ${n}, ${h.name}" width="1200" height="800">${head}</li>`
  const [cake, what, safe, bold] = T[h.name], at = JSON.parse(read(`previews/climb-${n}.json`))
  const ways = k => at[k].map((q, i) => `<path class="under" d="${path(q)}"/><path class="${k}" d="${path(q)}"${i === at[k].length - 1 ? ` marker-end="url(#${k})"` : ''}/>`).join('')
  const hops = k => at[k].slice(1).map((q, i) => [at[k][i].at(-1), q[0]]).filter(([a, b]) => Math.hypot(a[0] - b[0], a[1] - b[1]) > 12).map(([a, b]) => `<path class="hop back" d="M${a.join(' ')}L${b.join(' ')}"/><path class="hop ${k}hop" d="M${a.join(' ')}L${b.join(' ')}"/>`).join('')
  return `<li><button type="button" aria-label="Enlarge hole ${n}, ${h.name}"><svg viewBox="0 0 1200 800" role="img" aria-label="Hole ${n}, ${h.name}: ${cake.toLowerCase()}, with the safe way in white and the bold way in red"><image href="data:image/webp;base64,${b64(`previews/climb-${n}.webp`)}" width="1200" height="800"/>
${at.belts.map(b => `<polygon class="belt" points="${b.join(' ')}"/>`).join('')}<g class="ways">${ways('safe')}${hops('safe')}${ways('bold')}${hops('bold')}</g></svg></button>
${head}<p class="cake">${cake}</p><p>${what}</p><dl><dt>Safe</dt><dd>${safe}</dd><dt class="red">Bold</dt><dd>${bold}</dd></dl>
<figure><img src="data:image/webp;base64,${b64(`photos/${was}.webp`)}" alt="${h.name} as it is now" width="1200" height="800"><figcaption>As it is now</figcaption></figure></li>`
}
const all = Object.keys(SOUR).map(Number), sum = l => l.reduce((a, h) => a + h.par, 0), now = HOLES.slice(18), then = all.map(n => SOUR[n])

// The climb: average strokes per hole, now and with the new round.
const X = n => 60 + (n - 19) * 51.5, top = Math.ceil(Math.max(...Object.values(strokes.then), ...Object.values(strokes.now))), Y = v => 300 - ((v - 2) / (top - 2)) * 262
const line = k => 'M' + all.map(n => `${X(n).toFixed(1)} ${Y(strokes[k][n]).toFixed(1)}`).join('L')
const dots = k => all.map(n => `<circle class="${k}" cx="${X(n).toFixed(1)}" cy="${Y(strokes[k][n]).toFixed(1)}" r="5"/>`).join('')
const chart = `<div class="chart"><p class="legend"><span><i class="then"></i>New round</span><span><i class="now"></i>As it is now</span></p>
<svg viewBox="0 0 980 340" role="img" aria-label="Average strokes per hole, now and in the new round. The numbers are in the table below.">
${Array.from({ length: top - 1 }, (_, i) => i + 2).map(v => `<line class="grid" x1="40" x2="960" y1="${Y(v)}" y2="${Y(v)}"/><text x="28" y="${Y(v) + 5}" text-anchor="end">${v}</text>`).join('')}
${[24.5, 30.5].map(n => `<line class="split" x1="${X(n)}" x2="${X(n)}" y1="30" y2="300"/>`).join('')}
${all.map(n => `<text x="${X(n)}" y="326" text-anchor="middle">${n}</text>`).join('')}
<path class="now" d="${line('now')}"/>${dots('now')}<path class="then" d="${line('then')}"/>${dots('then')}
${[19, 36].map(n => `<text class="end" x="${X(n)}" y="${Y(strokes.then[n]) - 14}" text-anchor="middle">${strokes.then[n].toFixed(1)}</text>`).join('')}
${all.map(n => `<rect class="hit" data-n="${n}" x="${X(n) - 25.7}" y="20" width="51.5" height="290" tabindex="0" aria-label="Hole ${n}: ${strokes.then[n].toFixed(1)} new, ${strokes.now[n].toFixed(1)} now"/>`).join('')}</svg><div class="tip" hidden></div></div>
<details><summary>Show the numbers</summary><table><thead><tr><th>Hole</th><th>New round</th><th>Par</th><th>Strokes</th><th>As it is now</th><th>Par</th><th>Strokes</th></tr></thead><tbody>${all.map(n => `<tr><td>${n}</td><td>${SOUR[n].name}</td><td>${SOUR[n].par}</td><td>${strokes.then[n].toFixed(1)}</td><td>${HOLES[n - 1].name}</td><td>${HOLES[n - 1].par}</td><td>${strokes.now[n].toFixed(1)}</td></tr>`).join('')}</tbody></table></details>`

writeFileSync(new URL('new-sour2.html', here), `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>The Sour 18 as one climb, Candyland Golf</title>
<style>
@font-face { font-family: Titan; src: url(data:font/woff2;base64,${b64('../node_modules/@fontsource/titan-one/files/titan-one-latin-400-normal.woff2')}) }
@font-face { font-family: Baloo; font-weight: 600; src: url(data:font/woff2;base64,${b64('../node_modules/@fontsource/baloo-2/files/baloo-2-latin-600-normal.woff2')}) }
:root { color-scheme: light; --ink: #43173f; --soft: #7a5376; --paper: #fff6ea; --red: #c9213f; --line: #ecdcd0; --now: #a58aa1 }
* { box-sizing: border-box; margin: 0 }
body { background: var(--paper); color: var(--ink); font: 600 18px/1.4 Baloo, system-ui, sans-serif; padding: 40px clamp(16px, 4vw, 56px) 80px }
main { max-width: 1320px; margin: auto }
h1 { font: 400 clamp(32px, 5vw, 52px)/1.1 Titan, sans-serif; text-wrap: balance }
h2 { font: 400 clamp(24px, 3vw, 32px)/1.2 Titan, sans-serif; margin-top: 64px; text-wrap: balance }
h1 ~ p, h2 + p { max-width: 66ch; margin-top: 10px }
ul { list-style: none; padding: 0; margin-top: 24px; display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 520px), 1fr)); gap: 48px 32px }
button { display: block; width: 100%; padding: 0; border: 0; background: none; cursor: zoom-in; border-radius: 14px }
button:focus-visible { outline: 4px solid var(--red); outline-offset: 3px }
li > button svg, .kept img { display: block; width: 100%; height: auto; border-radius: 14px }
.ways path { fill: none; stroke-width: 6; stroke-linecap: round; stroke-linejoin: round }
.ways .under { stroke: #43173f; stroke-width: 11; opacity: .55 }
.ways .safe { stroke: #fff } .ways .bold { stroke: #ff3b5f }
.ways .hop { stroke-width: 7; stroke-dasharray: .1 15 } .ways .boldhop { stroke: #ff3b5f } .ways .safehop { stroke: #fff } .ways .back { stroke: #43173f; stroke-width: 12 }
.belt { fill: #fff; fill-opacity: .38; stroke: #fff; stroke-width: 3 }
.plain .ways { display: none }
.head { display: flex; justify-content: space-between; align-items: center; gap: 12px; margin-top: 12px }
.head p, figure, .fate { color: var(--soft) } .head p { white-space: nowrap }
h3 { font-size: 26px; line-height: 1.2 }
h3 b { font: 400 26px Titan, sans-serif; color: var(--red); margin-right: 4px }
.cake { color: var(--red); font-size: 20px }
dl { display: grid; grid-template-columns: auto 1fr; gap: 6px 12px; margin-top: 10px; padding-top: 10px; border-top: 2px solid var(--line) }
dt { color: var(--soft) } dt.red { color: var(--red) } dd { margin: 0 }
figure { display: flex; align-items: center; gap: 12px; margin-top: 12px; font-size: 16px }
figure img { width: 132px; height: auto; border-radius: 8px }
label { display: inline-flex; align-items: center; gap: 10px; margin-top: 18px; cursor: pointer }
input { width: 22px; height: 22px; accent-color: var(--red) }
.chart { position: relative; max-width: 980px; margin-top: 20px }
.chart svg { display: block; width: 100%; height: auto; overflow: visible }
.chart text { font: 600 15px Baloo, sans-serif; fill: var(--soft) } .chart .end { fill: var(--ink); font-size: 18px }
.chart path { fill: none; stroke-width: 2; stroke-linejoin: round } path.now { stroke: var(--now) } path.then { stroke: var(--red) }
.chart circle { stroke: var(--paper); stroke-width: 2 } circle.now { fill: var(--now) } circle.then { fill: var(--red) }
.grid, .split { stroke: var(--line) } .split { stroke-width: 2 }
.hit { fill: transparent; outline: none } .hit:hover, .hit:focus { fill: rgb(67 23 63 / .06) }
.legend { display: flex; gap: 22px; margin-bottom: 8px } .legend span { display: inline-flex; align-items: center; gap: 8px }
.legend i { width: 12px; height: 12px; border-radius: 50% } i.then { background: var(--red) } i.now { background: var(--now) }
.tip { position: absolute; top: 34px; background: #fff; border: 2px solid var(--line); border-radius: 10px; padding: 6px 12px; font-size: 16px; pointer-events: none; transform: translateX(-50%); white-space: nowrap }
details { margin-top: 14px; max-width: 980px; overflow-x: auto } summary { cursor: pointer; color: var(--soft) }
table { border-collapse: collapse; margin-top: 10px; font-size: 16px } th, td { text-align: left; padding: 3px 18px 3px 0; border-bottom: 1px solid var(--line); white-space: nowrap; font-variant-numeric: tabular-nums } th { color: var(--soft) }
dialog { border: 0; padding: 0; background: none; margin: auto; max-width: none; max-height: none }
dialog::backdrop { background: rgb(40 10 38 / .82) }
dialog svg { width: min(94vw, 138vh); height: auto; border-radius: 14px; cursor: zoom-out }
</style></head><body>
<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>${[['safe', '#fff'], ['bold', '#ff3b5f']].map(([k, c]) => `<marker id="${k}" viewBox="-10 -10 20 20" markerWidth="5" markerHeight="5" orient="auto"><path d="M-7 -8 8 0-7 8Z" fill="${c}" stroke="#43173f" stroke-width="2"/></marker>`).join('')}</defs></svg>
<main>
<h1>The Sour 18 as one climb</h1>
<p>All ten old holes are drawn again, two newer ones get harder, and the order changes so that the round builds up to the castle. Every redrawn hole has a safe way and a bold way that saves strokes when it works.</p>
<p>Nothing is in the game yet. These are quick models with plain turf. Par goes from ${sum(now)} to ${sum(then)}.</p>
<h2>How hard each hole is</h2>
<p>Average strokes of a computer player with shaky hands, over 40 rounds. Give or take about a quarter of a stroke.</p>
${chart}
<label><input type="checkbox" checked> Show the ways: white is safe, red is bold, dots are pipes or flights</label>
${[0, 1, 2].map(t => `<h2>${TABLES[t]}</h2><ul>${all.slice(t * 6, t * 6 + 6).map(card).join('\n')}</ul>`).join('\n')}
</main><dialog aria-label="Enlarged picture"></dialog>
<script>
const NAMES = ${JSON.stringify(Object.fromEntries(all.map(n => [n, [SOUR[n].name, strokes.then[n].toFixed(1), HOLES[n - 1].name, strokes.now[n].toFixed(1)]])))}
const box = document.querySelector('dialog'), all = [...document.querySelectorAll('button')], tip = document.querySelector('.tip')
let at = 0
const show = i => { at = (i + all.length) % all.length; box.replaceChildren(all[at].firstElementChild.cloneNode(true)) }
all.forEach((b, i) => b.onclick = () => { show(i); box.showModal() })
box.onclick = () => box.close()
box.onkeydown = e => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d) { e.preventDefault(); show(at + d) } }
document.querySelector('input').onchange = e => document.body.classList.toggle('plain', !e.target.checked)
for (const h of document.querySelectorAll('.hit')) {
  const on = () => { const [a, b, c, d] = NAMES[h.dataset.n]; tip.replaceChildren(h.dataset.n + ' ' + a + ': ' + b, document.createElement('br'), 'Now ' + c + ': ' + d); tip.hidden = false; const w = h.closest('.chart').clientWidth, x = ((+h.getAttribute('x') + 25.7) / 980) * w; tip.style.left = Math.max(tip.offsetWidth / 2, Math.min(w - tip.offsetWidth / 2, x)) + 'px' }
  h.onpointerenter = h.onfocus = on; h.onpointerleave = h.onblur = () => { tip.hidden = true }
}
</script></body></html>
`)
