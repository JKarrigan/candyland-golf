// Does a cake show what the ball will feel? For spots all over a hole: the topmost surface of the model against the rules.
// node tools/check_surfaces.mjs [hole …]     DRAFTS=1 reads build/drafts
import fs from 'node:fs'
import { HOLES, P } from '../src/game/index.js'
import { heightAt } from '../src/game/height.js'

const FLOOR = ['turf', 'slope', 'mound', 'drink', 'sand', 'ice', 'bridge', 'belt', 'boost', 'ramp']
const nn = n => String(n).padStart(2, '0')

function read(file) {
  const b = fs.readFileSync(file), n = b.readUInt32LE(12), j = JSON.parse(b.subarray(20, 20 + n)), bin = b.subarray(28 + n)
  const get = i => {
    const a = j.accessors[i], v = j.bufferViews[a.bufferView], k = { SCALAR: 1, VEC2: 2, VEC3: 3 }[a.type]
    const [size, f, d] = { 5120: [1, 'readInt8', 127], 5121: [1, 'readUInt8', 255], 5122: [2, 'readInt16LE', 32767], 5123: [2, 'readUInt16LE', 65535], 5125: [4, 'readUInt32LE', 1], 5126: [4, 'readFloatLE', 1] }[a.componentType]
    const step = v.byteStride || size * k, o = (v.byteOffset || 0) + (a.byteOffset || 0)
    return Array.from({ length: a.count }, (_, q) => Array.from({ length: k }, (_, w) => bin[f](o + q * step + w * size) / (a.normalized ? d : 1)))
  }
  const cells = new Map()
  for (const node of j.nodes) {
    if (node.mesh == null || !FLOOR.includes(node.name)) continue
    const T = node.translation || [0, 0, 0], S = node.scale || [1, 1, 1]
    for (const p of j.meshes[node.mesh].primitives) {
      const V = get(p.attributes.POSITION).map(v => v.map((q, i) => (q * S[i] + T[i]) * 100)), I = get(p.indices).flat()
      for (let i = 0; i < I.length; i += 3) {
        const t = { name: node.name, p: [V[I[i]], V[I[i + 1]], V[I[i + 2]]] }, X = t.p.map(q => q[0]), Y = t.p.map(q => q[2])
        for (let a = Math.floor(Math.min(...X) / 20); a <= Math.max(...X) / 20; a++) for (let c = Math.floor(Math.min(...Y) / 20); c <= Math.max(...Y) / 20; c++) {
          const k = a * 1000 + c
          if (!cells.has(k)) cells.set(k, [])
          cells.get(k).push(t)
        }
      }
    }
  }
  /** The topmost surface at a spot: { name, z }. */
  return (x, y) => {
    let best = null
    for (const { name, p: [a, b, c] } of cells.get(Math.floor(x / 20) * 1000 + Math.floor(y / 20)) || []) {
      const d = (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2])
      if (Math.abs(d) < 1e-9) continue
      const u = ((b[2] - c[2]) * (x - c[0]) + (c[0] - b[0]) * (y - c[2])) / d, v = ((c[2] - a[2]) * (x - c[0]) + (a[0] - c[0]) * (y - c[2])) / d
      if (u < -1e-6 || v < -1e-6 || u + v > 1 + 1e-6) continue
      const z = u * a[1] + v * b[1] + (1 - u - v) * c[1]
      if (!best || z > best.z) best = { name, z }
    }
    return best
  }
}

const around = [[0, 0], [9, 0], [-9, 0], [0, 9], [0, -9]]
const toLine = (x, y, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], k = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy))); return Math.hypot(a[0] + dx * k - x, a[1] + dy * k - y) }
/** The bed of a train track: straight pieces and quarter circles. */
const onTrack = (t, x, y) => { const u = Math.abs(x - t.x) - t.w + t.r, v = Math.abs(y - t.y) - t.h + t.r; return Math.abs((u > 0 && v > 0 ? Math.hypot(u, v) : Math.max(u, v)) - t.r) < 32 }
let bad = 0
for (const n of process.argv.slice(2).map(Number).filter(Boolean).concat(process.argv.length > 2 ? [] : HOLES.map((_, i) => i + 1))) {
  const def = HOLES[n - 1], c = P.compile(def), at = read(new URL(`../${process.env.DRAFTS ? 'build/drafts' : 'public/models/holes'}/${nn(n)}.glb`, import.meta.url)), wrong = {}
  let spots = 0
  const kind = (x, y) => P.inAny(def.bridges || [], x, y) ? 'bridge' : P.inAny(def.water || [], x, y) ? 'drink' : P.inAny(def.sand || [], x, y) ? 'sand' : P.inAny(def.ice || [], x, y) ? 'ice' : 'turf'
  const taken = (x, y) => [...c.tubes.map(t => [...t.in, 32]), [...c.cup, 26], ...c.discs.map(d => [d.x, d.y, d.r + 9]), ...c.springs.map(d => [d.x, d.y, d.r + 14]), ...(c.ride ? [[c.ride.x, c.ride.y, c.ride.r + 9]] : [])].some(q => Math.hypot(q[0] - x, q[1] - y) < q[2]) || P.inAny(c.solids.map(s => s.poly), x, y) || c.gates.some(g => toLine(x, y, g.a, g.b) < 16) || c.trains.some(t => onTrack(t.track, x, y))
  for (let y = 3; y < 1070; y += 6) for (let x = 3; x < 1760; x += 6) {
    // Away from every edge, where the two may differ by a hair.
    if (!around.every(([a, b]) => P.inAny(c.fairway, x + a, y + b) && !P.inAny(c.blocks, x + a, y + b)) || taken(x, y)) continue
    const want = kind(x, y)
    if (around.some(([a, b]) => kind(x + a, y + b) !== want || Math.abs(heightAt(def, x + a, y + b) - heightAt(def, x, y)) > 9)) continue
    spots++
    let is = at(x, y)
    // Between two planks you look through to the water, and beside a bucket wheel lie boards.
    if (want === 'bridge' && is?.name !== 'bridge') is = at(x + 3, y) || is
    if (want === 'turf' && is?.name === 'bridge' && c.wheels.some(w => Math.hypot(w.x - x, w.y - y) < w.r + 60)) continue
    const h = heightAt(def, x, y) - (want === 'drink' ? 6 : 0)
    const same = is && (is.name === want || (want === 'turf' && ['slope', 'mound', 'belt', 'boost', 'ramp'].includes(is.name)))
    const why = !is ? `${want} missing` : !same ? `${want} looks like ${is.name}` : Math.abs(is.z - h) > 3.6 ? `${want} too ${is.z > h ? 'high' : 'low'}` : null
    if (why) (wrong[why] ||= []).push([x, y])
  }
  const list = Object.entries(wrong).filter(([, q]) => q.length > 2)
  if (list.length) bad++
  console.log(n, def.name, spots, 'spots', list.length ? list.map(([k, q]) => `${k}: ${q.length}, e.g. ${q[0]} and ${q.at(-1)}`).join(' | ') : 'all as they look')
}
process.exitCode = bad ? 1 : 0
