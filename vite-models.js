/*
 * Packs the models of a production build with meshopt. The dev server keeps using the files as exported.
 *
 * Node transforms, names, materials, pictures and both uv sets stay as they are: the game finds parts by name and
 * reads their positions, and the flag's cloth waves by its own coordinates. (gltf-transform's ready-made `meshopt()`
 * would move the size of each mesh into its node, and store normals too coarsely for glossy candy.)
 */
import { readdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { Logger, NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS, EXTMeshoptCompression, KHRMeshQuantization } from '@gltf-transform/extensions'
import { reorder } from '@gltf-transform/functions'
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer'

/** Steps that positions are rounded to, as a share of the mesh's size. */
const POSITION_STEPS = 2 ** 14

/** Whole numbers of 16 bits, of which the lowest `spare` stay 0: those cost nothing once packed. */
function pack(accessor, type, max, spare) {
  const a = accessor.getArray(), k = a instanceof Float32Array ? max : 1, s = 2 ** spare
  accessor.setArray(type.from(a, v => Math.max(-max, Math.min(max, Math.round((v * k) / s) * s)))).setNormalized(true)
}

/** Rounds floats to a grid. */
function snap(accessor, step) { accessor.setArray(accessor.getArray().map(v => Math.round(v / step) * step)) }

/** Fewer digits, where nobody can see it. The courses come quantized already; only their normals are trimmed. */
function round(doc) {
  let small = false
  const seen = new Set()
  for (const mesh of doc.getRoot().listMeshes()) for (const p of mesh.listPrimitives()) for (const name of p.listSemantics()) {
    const accessor = p.getAttribute(name)
    const a = accessor.getArray(), plain = a instanceof Float32Array
    if (seen.has(accessor)) continue
    seen.add(accessor)
    if (name === 'NORMAL' && (plain || a instanceof Int16Array)) { pack(accessor, Int16Array, 32767, 4); small = true }
    else if (!plain) continue
    else if (name === 'POSITION') {
      const lo = accessor.getMin([]), hi = accessor.getMax([])
      snap(accessor, 2 ** Math.ceil(Math.log2(Math.max(...hi.map((h, i) => h - lo[i])) / POSITION_STEPS)))
    } else if (/^TEXCOORD/.test(name)) {
      if (a.every(v => v >= 0 && v <= 1)) { pack(accessor, Uint16Array, 65535, 2); small = true }
      else snap(accessor, 2 ** -12)
    }
  }
  if (small) doc.createExtension(KHRMeshQuantization).setRequired(true)
}

export async function packModel(io, bytes) {
  const doc = (await io.readBinary(bytes)).setLogger(new Logger(Logger.Verbosity.WARN))
  round(doc)
  await doc.transform(reorder({ encoder: MeshoptEncoder, target: 'size' }))
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE })
  return io.writeBinary(doc)
}

export async function makeIO() {
  await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready])
  return new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder })
}

export default function models() {
  let out
  return {
    name: 'pack-models',
    apply: 'build',
    configResolved(config) { out = join(config.root, config.build.outDir, 'models') },
    async closeBundle() {
      const io = await makeIO()
      let before = 0, after = 0
      for (const f of (await readdir(out, { recursive: true })).filter(f => f.endsWith('.glb'))) {
        const file = join(out, f)
        const bytes = await readFile(file)
        const small = await packModel(io, bytes)
        before += bytes.length
        after += small.length
        await writeFile(file, small)
      }
      console.log(`models: ${(before / 1e6).toFixed(1)} MB packed to ${(after / 1e6).toFixed(1)} MB`)
    },
  }
}
