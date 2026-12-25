/* A small drawing of a hole seen from above, as SVG, for the loading screen. Made from the same lists the physics uses. */
import './game/physics.js'

const { trainAt, TRAIN } = globalThis.GolfPhysics
const CANDY = ['#ff3d6e', '#ffc21f', '#24c26a', '#2aa7ff', '#a24dff', '#ff7a1f']
const PLUM = '#4a1140', CREAM = '#fff6e6'

const n = v => +v.toFixed(1)
const pts = poly => poly.map(p => `${n(p[0])},${n(p[1])}`).join(' ')
const poly = (p, fill, more = '') => `<polygon points="${pts(p)}" fill="${fill}" ${more}/>`
const dot = (x, y, r, fill, more = '') => `<circle cx="${n(x)}" cy="${n(y)}" r="${n(r)}" fill="${fill}" ${more}/>`
const line = (a, b, w, color, more = '') => `<line x1="${n(a[0])}" y1="${n(a[1])}" x2="${n(b[0])}" y2="${n(b[1])}" stroke="${color}" stroke-width="${w}" stroke-linecap="round" ${more}/>`
const middle = p => { const x = p.map(q => q[0]), y = p.map(q => q[1]); return [(Math.min(...x) + Math.max(...x)) / 2, (Math.min(...y) + Math.max(...y)) / 2] }

/** An arrow head at (x, y), pointing along degrees `dir`. */
const arrow = (x, y, dir, color) => `<path d="M-12 -13 6 0-12 13" transform="translate(${n(x)} ${n(y)}) rotate(${dir})" fill="none" stroke="${color}" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/>`

const GINGER = '#c67b3c', RED = '#e3163f'
const edge = `stroke="${PLUM}" stroke-width="5" stroke-linejoin="round"`
const spin = (x, y, a, inner) => `<g transform="translate(${n(x)} ${n(y)}) rotate(${n(a)})">${inner}</g>`
const box = (x, y, w, h, fill, more = edge) => `<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" fill="${fill}" ${more}/>`
const reach = polys => { const p = polys.flat(), x = p.map(q => q[0]), y = p.map(q => q[1]); return [Math.min(...x), Math.min(...y), Math.max(...x) - Math.min(...x), Math.max(...y) - Math.min(...y)] }

/** A gingerbread house from above, its ridge along x: two halves of a roof, icing on the ridge, gumdrops. */
const roof = (x, y, w, h, fill = GINGER) => box(x, y, w, h, fill) + box(x, y, w, h / 2, '#000', 'opacity=".12"') +
  line([x + 8, y + h / 2], [x + w - 8, y + h / 2], 11, CREAM) + [0.2, 0.5, 0.8].map((k, i) => dot(x + w * k, y + h / 2, 8, CANDY[i], `stroke="${PLUM}" stroke-width="3"`)).join('')

/** The blades of a mill, edge on in front of its door. */
const sail = s => spin(s.x, s.y, s.dir + 90, line([-s.len, 0], [s.len, 0], 19, PLUM) + line([-s.len, 0], [s.len, 0], 11, CREAM) + `<path d="M${-s.len} 0H${s.len}" stroke="${RED}" stroke-width="11" stroke-dasharray="11 13"/>`)

/** The gummy bear: tongue, paws, body, eyes and an open mouth. The first two solids are its halves. */
function bear(solids) {
  const [x, y, w, h] = reach(solids.slice(0, 2).map(s => s.poly)), cy = y + h / 2, red = '#e8294f'
  return box(x - 83, cy - 26, 96, 52, '#ff8fb8', `rx="20" ${edge}`) + solids.slice(2).map(s => dot(...middle(s.poly), reach([s.poly])[2] / 2, red, edge)).join('') +
    dot(x + w / 2, cy, w / 2, red, edge) + dot(x + 52, cy - 36, 8, PLUM) + dot(x + 52, cy + 36, 8, PLUM) + box(x + 3, cy - 28, 20, 56, '#4a0818', 'rx="8"')
}

/** What stands on the solids: mills over their passage, the bear, houses, and round towers or a fountain. */
function landmarks({ solids, sails, gates, cannons, levels }) {
  if (sails.length) return sails.map((s, i) => roof(...reach([solids[i * 2].poly, solids[i * 2 + 1].poly]), sails.length > 1 ? ['#e8294f', '#24c26a', '#a24dff'][i % 3] : GINGER)).join('')
  if (gates.some(g => g.look === 'mouth')) return bear(solids)
  return solids.map(({ poly: p, h }) => {
    if (cannons.length && h === 40) return '' // the carriage, drawn with its cannon
    if (p.length <= 12) return roof(...reach([p]))
    const [a, b] = levels.length ? ['#6b3a1e', '#f3cf94'] : ['#ff9dc4', '#e8294f'], r = reach([p])[2] / 2
    return dot(...middle(p), r + 2, a, edge) + dot(...middle(p), r * 0.42, b, edge)
  }).join('')
}

/** course: a compiled hole. look: { turf, rail: [a, b], cake: [sponge], frosting, drink: { shallow } } */
export function drawMap(course, look) {
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9
  for (const p of course.fairway) for (const [x, y] of p) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y) }
  const out = []
  const all = (k, draw) => course[k].forEach((o, i) => out.push(draw(o, i)))
  const fair = (fill, more) => all('fairway', p => poly(p, fill, more))

  // The cake it stands on, then the candy rail, then the turf.
  out.push('<g transform="translate(0 34)">'); fair(PLUM, `stroke="${PLUM}" stroke-width="48" stroke-linejoin="round"`); out.push('</g>')
  out.push('<g transform="translate(0 26)">'); fair(look.cake[0], `stroke="${look.cake[0]}" stroke-width="34" stroke-linejoin="round"`); out.push('</g>')
  fair(PLUM, `stroke="${PLUM}" stroke-width="48" stroke-linejoin="round"`)
  fair(look.rail[0], `stroke="${look.rail[0]}" stroke-width="34" stroke-linejoin="round"`)
  fair('none', `stroke="${look.rail[1]}" stroke-width="34" stroke-dasharray="20 22"`)
  fair(look.turf)

  all('mounds', m => dot(m.x, m.y, m.r1, m.a < 0 ? '#ffffff' : PLUM, 'opacity=".13"'))
  all('sand', p => poly(p, '#f0c890'))
  all('ice', p => poly(p, '#d3f3ff'))
  // Terraces with a ledge: lighter the higher they lie, and only as far as the fairway goes.
  if (course.ledges.length) {
    out.push(`<clipPath id="map-turf">${course.fairway.map(p => `<polygon points="${pts(p)}"/>`).join('')}</clipPath><g clip-path="url(#map-turf)">`)
    all('levels', l => {
      if (l.ledge) return poly(l.area, '#ffffff', `fill-opacity=".2" stroke="${CREAM}" stroke-width="7"`)
      const [x, y, w] = reach([l.area])
      return poly(l.area, '#ffffff', 'opacity=".1"') + (l.to == null ? '' : arrow(x + w / 2, (y + y1) / 2, l.to > l.z ? l.dir + 180 : l.dir, 'rgba(255,255,255,.75)'))
    })
    out.push('</g>')
  } else {
    // Hills: an arrow down every ramp.
    out.push(`<clipPath id="map-turf">${course.fairway.map(p => `<polygon points="${pts(p)}"/>`).join('')}</clipPath><g clip-path="url(#map-turf)">`)
    all('levels', l => {
      if (l.to == null) return ''
      const [x, y, w, h] = reach([l.area]), top = Math.max(y, y0), end = Math.min(y + h, y1)
      return poly(l.area, '#ffffff', 'opacity=".16"') + arrow(x + w / 2, (top + end) / 2, l.to > l.z ? l.dir + 180 : l.dir, 'rgba(255,255,255,.75)')
    })
    out.push('</g>')
  }
  all('water', p => poly(p, look.drink.shallow))
  all('bridges', p => poly(p, '#e8b26a'))
  all('slopes', s => poly(s.area, '#ffffff', 'opacity=".16"') + arrow(...middle(s.area), s.dir, 'rgba(255,255,255,.75)'))
  all('belts', b => poly(b.area, '#6b3a5c') + arrow(...middle(b.area), b.dir, CREAM))
  all('boosts', b => b.hidden ? '' : poly(b.area, '#ffd23d') + arrow(...middle(b.area), b.dir, PLUM))
  all('jumps', b => poly(b.area, '#ff9a4d') + arrow(...middle(b.area), b.dir, CREAM))
  all('discs', d => dot(d.x, d.y, d.r, '#ff8fb8') + dot(d.x, d.y, d.r * 0.66, CREAM) + dot(d.x, d.y, d.r * 0.33, '#ff8fb8'))
  // A curling target, a turntable with its horses, a railway, a drawbridge.
  if (course.stones.length) out.push(...[100, 66, 32].map((r, i) => dot(...course.cup, r, ['#5cc8f2', CREAM, '#ff8fa6'][i], 'opacity=".9"')))
  if (course.ride) {
    const { x, y, r, cup, column, riders } = course.ride
    out.push(dot(x, y, r, '#ff8fb8'), dot(x, y, r * 0.94, CREAM), dot(x, y, cup.d, 'none', `stroke="${PLUM}" stroke-width="7" stroke-dasharray="3 18" stroke-linecap="round"`))
    out.push(...riders.map(h => spin(x, y, h.a, spin(h.d, 0, 90, box(-17, -10, 34, 20, GINGER, `rx="9" stroke="${PLUM}" stroke-width="4"`)))), dot(x, y, column, RED, edge), dot(x, y, column * 0.45, CREAM))
  }
  all('trains', ({ track: { x, y, w, h, r } }) => [[30, '#6b3a1e', 'stroke-dasharray="7 15"'], [22, CREAM, ''], [14, '#6b3a1e', '']].map(([k, c, more]) => box(x - w, y - h, w * 2, h * 2, 'none', `rx="${r}" stroke="${c}" stroke-width="${k}" ${more}`)).join(''))
  all('drawbridges', b => poly(b.area, '#e0a35c', edge) + [0.2, 0.4, 0.6, 0.8].map(k => line(...[b.a, b.b].map(p => [p[0] - b.v[0] * b.len * k, p[1] - b.v[1] * b.len * k]), 5, '#8f4f22')).join(''))
  all('blocks', p => poly(p, look.rail[1], `stroke="${CREAM}" stroke-width="5" stroke-linejoin="round"`))
  all('tubes', (t, i) => [t.in, t.out].map(p => dot(...p, 20, PLUM, `stroke="${CANDY[i % CANDY.length]}" stroke-width="11"`)).join(''))
  all('springs', s => dot(s.x, s.y, s.r, '#a24dff', `stroke="${CREAM}" stroke-width="6"`))
  all('loops', l => line([l.x - l.v[0] * l.r, l.y - l.v[1] * l.r], [l.x + l.v[0] * l.r, l.y + l.v[1] * l.r], l.w * 0.7, '#ff7ac0') + arrow(l.x, l.y, l.dir, CREAM))
  out.push(landmarks(course))
  all('sails', sail)
  all('wheels', w => box(w.x - w.r, w.y - 32, w.r * 2, 64, '#f3cf94', `rx="8" ${edge}`) + [-0.66, -0.33, 0, 0.33, 0.66].map(k => line([w.x + w.r * k, w.y - 28], [w.x + w.r * k, w.y + 28], 6, '#8f4f22')).join(''))
  all('cannons', c => c.hidden ? '' : dot(c.x, c.y, c.r + 4, '#f3cf94', edge) + spin(c.x, c.y, (Math.atan2(c.to[1] - c.y, c.to[0] - c.x) * 180) / Math.PI, box(16, -22, 72, 44, '#5a2c17', `rx="14" ${edge}`)))
  all('gates', g => g.look === 'mouth' ? '' : line(g.a, g.b, 18, PLUM) + line(g.a, g.b, 10, '#ffd23d'))
  all('bumpers', (b, i) => dot(b[0], b[1], b[2], CANDY[i % CANDY.length], `stroke="${CREAM}" stroke-width="4"`))
  all('posts', p => dot(p[0], p[1], p[2], CREAM, 'stroke="#e3163f" stroke-width="7"'))
  all('rotors', r => Array.from({ length: r.arms }, (_, i) => {
    const a = (r.phase || 0) + 0.4 + (i / r.arms) * Math.PI * 2
    return line([r.x, r.y], [r.x + Math.cos(a) * r.len, r.y + Math.sin(a) * r.len], r.w, CREAM)
  }).join('') + dot(r.x, r.y, r.hub, '#e3163f'))
  all('stones', (s, i) => dot(s.x, s.y, s.r, CANDY[i % CANDY.length], edge) + box(s.x - 10, s.y - 4, 20, 8, '#fff', 'rx="4"'))
  all('trains', t => Array.from({ length: t.count * (t.cars + 1) }, (_, j) => {
    const i = Math.floor(j / (t.cars + 1)), k = j % (t.cars + 1), p = trainAt(t, 0, i, k), l = k ? TRAIN.car : TRAIN.engine
    return spin(p.x, p.y, (p.angle * 180) / Math.PI, box(-l / 2, -TRAIN.w / 2, l, TRAIN.w, k ? CANDY[(k + i * t.cars) % 5 + 1] : '#e8294f', `rx="8" ${edge}`) + (k ? '' : `<path d="M8-13L26 0 8 13z" fill="#ffc83d" stroke="${PLUM}" stroke-width="4" stroke-linejoin="round"/>`))
  }).join(''))
  all('sliders', s => {
    const x = (s.from[0] + s.to[0]) / 2, y = (s.from[1] + s.to[1]) / 2, [a, b] = s.half
    if (s.look === 'bob') return `<path d="M${s.from}L${s.to}" stroke="${PLUM}" stroke-width="7" stroke-linecap="round" stroke-dasharray="1 16" opacity=".5"/>` + dot(x, y, s.r, '#ffc21f', edge)
    if (s.look === 'snowball') return `<path d="M${s.from}L${s.to}" stroke="${PLUM}" stroke-width="7" stroke-linecap="round" stroke-dasharray="1 16" opacity=".5"/>` + dot(x, y, s.r, '#ffffff', edge)
    return line([x - a, y - b], [x + a, y + b], s.r * 2, '#e8294f')
  })

  const [tx, ty] = course.tee, [cx, cy] = course.cup
  out.push(`<rect x="${tx - 21}" y="${ty - 21}" width="42" height="42" rx="8" fill="#ffd6e6"/>`, dot(tx, ty, 11, '#fff', `stroke="${PLUM}" stroke-width="4"`))
  out.push(dot(cx, cy, 17, PLUM), line([cx, cy], [cx, cy - 84], 8, CREAM), `<path d="M${cx} ${cy - 88}l52 19-52 19z" fill="#ef2b52" stroke="${PLUM}" stroke-width="4" stroke-linejoin="round"/>`)

  const pad = 30, top = Math.min(y0 - pad, cy - 100)
  return `<svg viewBox="${n(x0 - pad)} ${n(top)} ${n(x1 - x0 + pad * 2)} ${n(y1 + 62 - top)}" aria-hidden="true">${out.join('')}</svg>`
}
