/*
 * Getting files. Anything missing comes back as null, and whoever asked draws a stand-in,
 * so the game runs while models are still being made.
 */
import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js'

const base = import.meta.env.BASE_URL
const gltf = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder) // production builds are packed, see vite-models.js
const kept = new Map() // path -> promise, for files used by more than one hole

export const report = { bytes: 0, files: {}, missing: new Set() }

/** How many downloads are going on. */
let busy = 0
export const loading = () => busy > 0

/** The current load, for the loading screen: files asked for and ready, bytes expected and here. */
let load = null
/** Follow a load. onStep gets how far it is, 0 to 1, counting both bytes and finished files. */
export function watchLoad(onStep) {
  // Files are asked for in waves, so the first few are not taken for everything: a hole has at least this many.
  const mine = load = { files: 0, ready: 0, bytes: 0, here: 0, tell() { onStep(0.6 * (mine.here / Math.max(mine.bytes, 3e6)) + 0.4 * (mine.ready / Math.max(mine.files, 12))) } }
  return () => { if (load === mine) load = null }
}
/** Count a file from asking for it until it can be used: reading a big picture takes as long as fetching it. */
const counted = get => async (...args) => {
  const l = load
  if (l) l.files++
  try { return await get(...args) } finally { if (l) { l.ready++; l.tell() } }
}

/** The answer's bytes, telling the current load as they come in. */
async function read(r) {
  const l = load, size = Number(r.headers.get('content-length')) || 0
  if (!l || !size || !r.body || r.headers.get('content-encoding')) return r.arrayBuffer()
  l.bytes += size
  const parts = [], from = r.body.getReader()
  for (;;) {
    const { done, value } = await from.read()
    if (done) break
    parts.push(value)
    l.here += value.length
    l.tell()
  }
  return new Blob(parts).arrayBuffer()
}

async function fetchFile(path) {
  busy++
  try {
    const r = await fetch(base + path)
    if (!r.ok || (r.headers.get('content-type') || '').includes('text/html')) throw new Error(String(r.status))
    const buf = await read(r)
    if (!report.files[path]) report.bytes += buf.byteLength
    report.files[path] = buf.byteLength
    report.missing.delete(path)
    return buf
  } catch {
    report.missing.add(path)
    return null
  } finally {
    busy--
  }
}

/** Load once and keep. A file that was missing is asked for again next time. */
export function keep(path, load = fetchFile) {
  if (!kept.has(path)) {
    kept.set(path, load(path).then(v => {
      if (v == null) kept.delete(path)
      return v
    }))
  }
  return kept.get(path)
}

/** Let go of kept files whose path matches; `free` gets each value. */
export function release(test, free) {
  for (const [path, p] of [...kept]) {
    if (!test(path)) continue
    kept.delete(path)
    p.then(v => v && free?.(v))
  }
}

export async function json(path) {
  const buf = await fetchFile(path)
  if (!buf) return null
  try { return JSON.parse(new TextDecoder().decode(buf)) } catch { return null }
}

/** A smaller version of a picture. */
const shrink = (img, max) => {
  const k = max / Math.max(img.width, img.height)
  return createImageBitmap(img, { resizeWidth: Math.round(img.width * k), resizeHeight: Math.round(img.height * k), resizeQuality: 'high', colorSpaceConversion: 'none', premultiplyAlpha: 'none' })
}

export const model = counted(async (path, max = Infinity) => {
  const buf = await fetchFile(path)
  if (!buf) return null
  try {
    const { scene } = await gltf.parseAsync(buf, base)
    // Blender marks nearly every material double-sided. Solid sweets are not: only the flag's cloth is seen from behind.
    scene.traverse(o => { if (o.isMesh) for (const m of [].concat(o.material)) m.side = m.name === 'cloth' ? THREE.DoubleSide : THREE.FrontSide })
    if (max < Infinity) {
      const sources = new Set()
      scene.traverse(o => { if (o.isMesh) for (const m of [].concat(o.material)) for (const t of Object.values(m)) if (t?.isTexture && Math.max(t.image.width, t.image.height) > max) sources.add(t.source) })
      await Promise.all([...sources].map(async s => { const big = s.data; s.data = await shrink(big, max); big.close?.() }))
    }
    return scene
  } catch (e) {
    console.warn(`${path} could not be read`, e)
    report.missing.add(path)
    return null
  }
})

/** An image as a texture, decoded off the main thread. Origin at the top left, as in glTF. */
export const texture = counted(async (path, { srgb = false, tile = true, max = 4096, mips = true, flip = false } = {}) => {
  const buf = await fetchFile(path)
  if (!buf) return null
  const how = { colorSpaceConversion: 'none', premultiplyAlpha: 'none', imageOrientation: flip ? 'flipY' : 'none' }
  let img
  try { img = await createImageBitmap(new Blob([buf]), how) } catch { report.missing.add(path); return null }
  if (Math.max(img.width, img.height) > max) {
    const small = await shrink(img, max)
    img.close()
    img = small
  }
  const t = new THREE.Texture(img)
  t.flipY = false
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace
  t.wrapS = t.wrapT = tile ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping
  t.generateMipmaps = mips
  t.minFilter = mips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter
  t.anisotropy = 8
  t.needsUpdate = true
  // The bitmap is not needed once it is on the graphics card.
  t.onUpdate = () => { img.close?.(); t.onUpdate = null }
  return t
})

export const hdr = counted(async path => {
  const buf = await fetchFile(path)
  if (!buf) return null
  const d = new HDRLoader().parse(buf)
  const t = new THREE.DataTexture(d.data, d.width, d.height, THREE.RGBAFormat, d.type)
  t.mapping = THREE.EquirectangularReflectionMapping
  t.colorSpace = THREE.LinearSRGBColorSpace
  t.minFilter = t.magFilter = THREE.LinearFilter
  t.flipY = true
  t.needsUpdate = true
  return t
})

/** Free everything an object holds. Textures only when asked: most are shared. */
export function dispose(root, { textures = false } = {}) {
  root?.traverse(o => {
    o.geometry?.dispose()
    if (o.isInstancedMesh) o.dispose()
    for (const m of [].concat(o.material || [])) {
      if (textures) for (const v of Object.values(m)) if (v?.isTexture) v.dispose()
      m.dispose()
    }
  })
}
