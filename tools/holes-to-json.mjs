// Writes the hole layouts, with rounded corners worked out, for the Blender scripts.
import '../src/game/physics.js'
import '../src/game/outlines.js'
import '../src/game/holes.js'
import { mkdirSync, writeFileSync } from 'node:fs'
const holes = globalThis.GolfHoles.HOLES.map(h => ({ ...h, ...globalThis.GolfPhysics.compile(h), def: undefined, segs: undefined }))
mkdirSync('build', { recursive: true })
// A tube's well points back at its tube; the scripts only need the tube.
writeFileSync('build/holes.json', JSON.stringify(holes, (k, v) => k === 'well' ? undefined : v))
console.log(`${holes.length} holes`)
