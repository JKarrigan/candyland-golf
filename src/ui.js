/* Words, buttons and the scorecard: everything on the page that is not the 3D scene. */
import { HOLES, COURSES } from './game/index.js'

export const $ = id => document.getElementById(id)

const esc = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
export const versus = d => (d === 0 ? 'level par' : d < 0 ? `${-d} under par` : `${d} over par`)
export const total = p => p.scores.reduce((a, b) => a + (b || 0), 0)

export function scoreName(n, par) {
  if (n === 1) return 'Hole in one!'
  const d = n - par
  return d <= -3 ? 'Albatross!' : { '-2': 'Eagle!', '-1': 'Birdie!', 0: 'Par', 1: 'Bogey', 2: 'Double bogey' }[d] || `${n} strokes`
}

function replay(el) {
  el.classList.remove('show')
  void el.offsetWidth
  el.classList.add('show')
}

export function shout(text, tone = '', seconds = 1.7) {
  const el = $('shout')
  el.className = tone
  el.textContent = text
  el.style.setProperty('--for', `${seconds}s`)
  replay(el)
}

export function banner(small, big, note) {
  const b = $('banner')
  b.children[0].textContent = small
  b.children[1].textContent = big
  b.children[2].textContent = note
  replay(b)
}

export function hush() {
  $('banner').classList.remove('show')
  $('shout').classList.remove('show')
}

/** Bouncy lettering, one candy colour per letter. */
export function letters(el, text, colors) {
  el.innerHTML = [...text].map((ch, i) =>
    `<i style="color:${colors[i % colors.length]};--y:${(Math.sin(i * 1.7) * 0.045).toFixed(3)}em;--r:${(Math.cos(i * 2.1) * 5).toFixed(1)}deg">${ch}</i>`).join('')
}

function cardTable(round, course, from, to, last) {
  const holes = HOLES.slice(from, to)
  const cell = (n, par, i) => {
    const now = i === round.hole ? ' class="now"' : ''
    if (!n) return `<td${now}></td>`
    const k = n === 1 ? 'ace' : n < par ? 'under' : n > par ? 'over' : ''
    return `<td${now}><span class="${k}">${n}</span></td>`
  }
  const sum = p => p.scores.slice(from, to).reduce((a, b) => a + (b || 0), 0) || ''
  const inn = last ? ' in' : ''
  return `<table><thead><tr><th scope="col">Hole</th>${holes.map((_, i) => `<th scope="col">${from + i + 1}</th>`).join('')}<th scope="col" class="${inn}">${last ? 'In' : 'Out'}</th>${last ? '<th scope="col">Total</th>' : ''}</tr></thead>
    <tbody><tr><th scope="row">Par</th>${holes.map(h => `<td>${h.par}</td>`).join('')}<td class="${inn}">${holes.reduce((a, h) => a + h.par, 0)}</td>${last ? `<td>${course.par}</td>` : ''}</tr>
    ${round.players.map(p => `<tr><th scope="row"><i class="chip" style="background:${p.color}"></i>${esc(p.name)}</th>${holes.map((h, i) => cell(p.scores[from + i], h.par, from + i)).join('')}<td class="sum${inn}">${sum(p)}</td>${last ? `<td class="sum">${total(p) || ''}</td>` : ''}</tr>`).join('')}</tbody></table>`
}

/** Fill in and show the scorecard. mode: next | practice | final | peek. */
export function openCard({ round, course, mode, record, holeBest }) {
  const hole = HOLES[round.hole]
  const played = round.players[0].scores.filter(Boolean).length
  const parSoFar = p => HOLES.reduce((a, h, i) => a + (p.scores[i] ? h.par : 0), 0)
  $('scoreTable').hidden = !!round.practice
  if (!round.practice) $('scoreTable').innerHTML = cardTable(round, course, course.from, course.from + 9, false) + cardTable(round, course, course.from + 9, course.to, true)
  let title = 'Scorecard', note = ''
  if (mode === 'final') {
    const low = Math.min(...round.players.map(total))
    const winners = round.players.filter(p => total(p) === low).map(p => p.name)
    title = round.players.length > 1 ? (winners.length > 1 ? `${winners.join(' and ')} tie!` : `${winners[0]} wins!`) : 'Round complete!'
    note = `${low} strokes, ${versus(low - course.par)} on ${course.name}.${record ? ' That is a new course record.' : ''}`
  } else if (round.practice) {
    title = mode === 'peek' ? hole.name : scoreName(round.players[0].scores[round.hole], hole.par)
    note = mode === 'peek' ? `Practising hole ${round.hole + 1}, par ${hole.par}.` : `Your best on this hole is ${holeBest[round.hole] ?? 'still to come'}.`
  } else if (round.players.length === 1 && played) {
    const p = round.players[0]
    note = `${total(p)} ${total(p) === 1 ? 'stroke' : 'strokes'}, ${versus(total(p) - parSoFar(p))} after ${played} ${played === 1 ? 'hole' : 'holes'}.`
  }
  $('scoreTitle').textContent = title
  $('scoreNote').textContent = note
  $('btnNext').textContent = { next: `Play hole ${round.hole + 1}`, final: 'Back to the menu', practice: 'Play it again', peek: 'Keep playing' }[mode]
  $('btnOther').hidden = !round.practice
  $('score').hidden = false
  $('btnNext').focus({ preventScroll: true })
}

export function holeGrid(holeBest) {
  $('holeGrid').innerHTML = COURSES.map(c => `<h3>${c.name}</h3>` + HOLES.slice(c.from, c.to).map((h, n) => {
    const i = c.from + n
    return `<button data-hole="${i}" style="--c:${['#ffb7d2', '#f4c887', '#a9d8ff'][h.world]}"><b>${i + 1}</b>${h.name}<small>Par ${h.par}${holeBest[i] ? `, best ${holeBest[i]}` : ''}</small></button>`
  }).join('')).join('')
}
