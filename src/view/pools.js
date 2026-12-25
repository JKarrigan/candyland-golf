/*
 * Warm pools of light around lamps and lit windows. Real lights would cost a lot for each one; this adds them up
 * once per hole into a small map seen from above, which the table, the props and the cake read.
 */
import * as THREE from 'three'
import { shared } from './materials.js'
import { LAMPS, LAMP_COLOR } from './worlds.js'

const SIZE = 192
const dark = new THREE.DataTexture(new Uint8Array(4), 1, 1)
dark.needsUpdate = true
shared.uPools.value = dark

/** Where the lamps among the placed props are: [{ x, y, z, power, wide, halo, spot }], in three units. */
export function lampsOf(place, name, k, spot) {
  return (LAMPS[name] || []).map(l => {
    const p = new THREE.Vector3(...l.at).applyMatrix4(place)
    return { x: p.x, y: p.y, z: p.z, power: l.power, wide: l.wide * k, halo: (l.halo || 0) * k, spot }
  })
}

/** Make the map for these lamps. Returns a function that frees it. */
export function pools(lamps) {
  if (!lamps.length) { shared.uPools.value = dark; return () => {} }
  let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9
  for (const l of lamps) { x0 = Math.min(x0, l.x - 5); x1 = Math.max(x1, l.x + 5); z0 = Math.min(z0, l.z - 5); z1 = Math.max(z1, l.z + 5) }
  const w = x1 - x0, h = z1 - z0
  const data = new Uint16Array(SIZE * SIZE * 4)
  const half = THREE.DataUtils.toHalfFloat, one = half(1)
  for (let j = 0; j < SIZE; j++) for (let i = 0; i < SIZE; i++) {
    const x = x0 + ((i + 0.5) / SIZE) * w, z = z0 + ((j + 0.5) / SIZE) * h
    let sum = 0
    for (const l of lamps) {
      const d2 = ((x - l.x) ** 2 + (z - l.z) ** 2) / (l.wide * l.wide)
      if (d2 < 30) sum += l.power * Math.max(0, 1 / (1 + d2) ** 1.5 - 0.006)
    }
    // Fades to nothing at the map's rim.
    const rim = Math.min(1, 12 * Math.min(i, j, SIZE - 1 - i, SIZE - 1 - j) / SIZE)
    const o = (j * SIZE + i) * 4
    data[o] = half(sum * rim); data[o + 3] = one
  }
  const t = new THREE.DataTexture(data, SIZE, SIZE, THREE.RGBAFormat, THREE.HalfFloatType)
  t.minFilter = t.magFilter = THREE.LinearFilter
  t.needsUpdate = true
  shared.uPools.value = t
  shared.uPoolsBox.value.set(x0, z0, w, h)
  shared.uPoolColor.value.set(LAMP_COLOR)
  return () => { t.dispose(); if (shared.uPools.value === t) shared.uPools.value = dark }
}

let glow = null

/** A soft glow in the air around each lamp. */
export function halos(lamps) {
  const list = lamps.filter(l => l.halo)
  if (!list.length) return null
  glow ??= new THREE.PlaneGeometry(2, 2)
  const m = new THREE.InstancedMesh(glow, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uColor: { value: new THREE.Color(LAMP_COLOR) } },
    vertexShader: /* glsl */`
      varying vec2 vAt; varying float vOn;
      void main() {
        vAt = position.xy;
        vOn = instanceColor.r;
        vec4 p = modelViewMatrix * instanceMatrix * vec4( 0.0, 0.0, 0.0, 1.0 );
        p.xy += position.xy * length( instanceMatrix[0].xyz );
        gl_Position = projectionMatrix * p;
      }`,
    fragmentShader: /* glsl */`
      varying vec2 vAt; varying float vOn; uniform vec3 uColor;
      void main() {
        float d = length( vAt );
        float a = max( 0.0, 1.0 - d );
        gl_FragColor = vec4( uColor * ( 0.55 * a * a * a + 0.14 * a ) * vOn, 1.0 );
      }`,
  }), list.length)
  const M = new THREE.Matrix4(), C = new THREE.Color(1, 1, 1)
  list.forEach((l, n) => { m.setMatrixAt(n, M.makeScale(l.halo, l.halo, l.halo).setPosition(l.x, l.y, l.z)); m.setColorAt(n, C) })
  m.computeBoundingSphere()
  m.boundingSphere.radius += 3
  m.renderOrder = 6
  /** A lamp that is faded out of the way takes its glow with it. */
  m.userData.update = () => {
    let changed = false
    list.forEach((l, n) => { if (Math.abs(m.instanceColor.getX(n) - l.spot.now) > 0.01) { m.setColorAt(n, C.setScalar(l.spot.now)); changed = true } })
    if (changed) m.instanceColor.needsUpdate = true
  }
  return m
}
