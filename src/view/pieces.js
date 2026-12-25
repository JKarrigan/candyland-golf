/* The models that stand on a hole: loading them, stand-ins for missing ones, and copies in other colours. */
import * as THREE from 'three'
import * as assets from './assets.js'
import { patch } from './materials.js'

/** Give every material of a loaded or built model the game's additions, once. */
export function prepare(root, parts = []) {
  root.traverse(o => {
    if (!o.isMesh) return
    o.castShadow = o.receiveShadow = true
    for (const m of [].concat(o.material)) if (!m.userData.ready && !m.isMeshBasicMaterial) {
      m.userData.ready = true
      patch(m, parts)
    }
  })
  return root
}

export function wrap(o) {
  const g = new THREE.Group()
  g.add(o)
  return g
}

const made = new Map() // stand-ins by name

/** Side of the obstacles' textures at most. Larger ones than these were tried: no difference on screen. */
let finest = 2048
export function setFinest(size) { finest = size }

/** A piece by file name; `make` builds the stand-in. The original is shared, so use `copy`. */
export async function piece(name, make) {
  const max = name === 'disc' ? finest * 2 : finest
  const real = await assets.keep(`models/pieces/${name}.glb`, p => assets.model(p, /^(ball|putter)$/.test(name) ? Infinity : max))
  if (real) return prepare(real)
  if (!made.has(name)) made.set(name, prepare(wrap(make())))
  return made.get(name)
}

/**
 * The pieces of a landmark. They are big and stand on one hole only, so they are not kept: `free` lets go of them
 * together with that hole. `real(name)` tells whether it is the model or a stand-in.
 */
export function borrow() {
  const here = new Map(), found = new Set()
  return {
    real: name => found.has(name),
    get(name, make) {
      if (!here.has(name)) here.set(name, assets.model(`models/pieces/${name}.glb`, finest).then(o => {
        if (o) found.add(name)
        return prepare(o || wrap(make()))
      }))
      return here.get(name)
    },
    free() { for (const p of here.values()) p.then(o => assets.dispose(o, { textures: true })) },
  }
}

/** A copy that shares geometry. `tint` recolours the parts meant for it, and `glow` lets light through them. */
export function copy(root, { tint, glow = 0, only = null } = {}) {
  const c = root.clone(true)
  if (!tint && !glow) return c
  const made = new Map()
  c.traverse(o => {
    if (!o.isMesh) return
    const one = m => {
      if (m.isMeshBasicMaterial) return m
      const sugar = /sugar/i.test(m.name)
      if (only && !only.test(m.name)) return m
      if (!made.has(m)) {
        const n = m.clone()
        n.userData = { ready: true, own: true, glow: sugar ? glow * 0.6 : glow }
        if (tint) n.color.set(sugar ? new THREE.Color(tint).lerp(new THREE.Color('#ffffff'), 0.3) : tint)
        patch(n, glow ? ['glow'] : [])
        made.set(m, n)
      }
      return made.get(m)
    }
    o.material = Array.isArray(o.material) ? o.material.map(one) : one(o.material)
  })
  return c
}

/** Let one part of a copy dissolve by itself. Gives back { value }: 1 is all there, 0 is gone. */
export function fading(node) {
  const fade = { value: 1 }, made = new Map()
  const one = m => {
    if (!made.has(m)) {
      const n = m.clone()
      n.userData = { ...m.userData, ready: true, own: true, fade }
      patch(n, [...(m.userData.parts || []), 'dissolve'], m.userData.extra)
      if (m.userData.own) m.dispose()
      made.set(m, n)
    }
    return made.get(m)
  }
  node.traverse(o => { if (o.isMesh) o.material = Array.isArray(o.material) ? o.material.map(one) : one(o.material) })
  return fade
}
