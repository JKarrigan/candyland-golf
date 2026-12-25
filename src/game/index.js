// The physics and the holes are plain scripts shared with the 2D game; this makes them importable.
import './physics.js'
import './outlines.js'
import './holes.js'

export const P = globalThis.GolfPhysics
export const { HOLES, COURSES, WORLDS } = globalThis.GolfHoles
