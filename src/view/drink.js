/* Syrup and melted chocolate: slow ripples, darker where it is deep, a bright line along the banks. */
import * as THREE from 'three'
import { P } from '../game/index.js'
import { patch, shared } from './materials.js'
import { U } from './worlds.js'

/** Distances on a grid round the course: r to the fairway's edge (outside is positive), g to the drink's bank (inside is positive). */
export function banks(course) {
  const pad = 170, cell = 4
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9
  for (const poly of course.fairway) for (const [x, y] of poly) {
    x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y)
  }
  x0 -= pad; y0 -= pad; x1 += pad; y1 += pad
  const w = Math.ceil((x1 - x0) / cell), h = Math.ceil((y1 - y0) / cell)
  const data = new Uint16Array(w * h * 2)
  const edges = polys => polys.flatMap(p => p.map((a, i) => { const b = p[(i + 1) % p.length]; return [a[0], a[1], b[0] - a[0], b[1] - a[1]] })).filter(e => e[2] || e[3])
  // Where two pools run into each other there is no bank between them.
  const open = (list, polys) => polys.length < 2 ? list : list.flatMap(([x, y, ex, ey]) => {
    const l = Math.hypot(ex, ey), n = Math.ceil(l / 4), out = []
    let from = -1
    for (let k = 0; k <= n; k++) {
      const t = (k + 0.5) / n, mx = x + ex * t, my = y + ey * t, nx = (ey / l) * 1.5, ny = (-ex / l) * 1.5
      const bank = k < n && !(P.inAny(polys, mx + nx, my + ny) && P.inAny(polys, mx - nx, my - ny))
      if (bank && from < 0) from = k
      if (!bank && from >= 0) { out.push([x + (ex * from) / n, y + (ey * from) / n, (ex * (k - from)) / n, (ey * (k - from)) / n]); from = -1 }
    }
    return out
  })
  const near = (list, x, y) => {
    let d = 1e18
    for (const [ax, ay, ex, ey] of list) {
      const px = x - ax, py = y - ay
      let t = (px * ex + py * ey) / (ex * ex + ey * ey)
      t = t < 0 ? 0 : t > 1 ? 1 : t
      const qx = px - t * ex, qy = py - t * ey
      const q = qx * qx + qy * qy
      if (q < d) d = q
    }
    return Math.sqrt(d)
  }
  const rim = edges(course.fairway), shore = open(edges(course.water), course.water)
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const x = x0 + (i + 0.5) * cell, y = y0 + (j + 0.5) * cell
    const inside = P.inAny(course.fairway, x, y)
    const r = near(rim, x, y)
    let g = -60
    if (shore.length) {
      g = near(shore, x, y)
      if (!P.inAny(course.water, x, y)) g = -g
      g = Math.min(g, inside ? r : -r)
    }
    data[(j * w + i) * 2] = THREE.DataUtils.toHalfFloat(inside ? -r : r)
    data[(j * w + i) * 2 + 1] = THREE.DataUtils.toHalfFloat(g)
  }
  const t = new THREE.DataTexture(data, w, h, THREE.RGFormat, THREE.HalfFloatType)
  t.minFilter = t.magFilter = THREE.LinearFilter
  t.needsUpdate = true
  shared.uBanks.value?.dispose()
  shared.uBanks.value = t
  shared.uBanksBox.value.set(x0 * U, y0 * U, w * cell * U, h * cell * U)
}

let ripples = null

/** A tiling map of ripple slopes: waves in random directions that all fit the tile. */
function rippleMap() {
  if (ripples) return ripples
  const n = 256, waves = []
  for (let i = 0; i < 46; i++) {
    const a = Math.random() * Math.PI * 2, f = 2 + Math.random() * Math.random() * 16
    const kx = Math.round(Math.cos(a) * f), ky = Math.round(Math.sin(a) * f)
    if (kx || ky) waves.push([kx, ky, Math.random() * 6.28, 1 / Math.pow(Math.hypot(kx, ky), 1.25)])
  }
  const d = new Uint8Array(n * n * 4)
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    let sx = 0, sy = 0, v = 0
    for (const [kx, ky, p, a] of waves) {
      const ph = ((kx * i + ky * j) / n) * Math.PI * 2 + p
      sx += Math.cos(ph) * kx * a; sy += Math.cos(ph) * ky * a; v += Math.sin(ph) * a
    }
    const o = (j * n + i) * 4
    d[o] = Math.max(0, Math.min(255, 128 + sx * 17)); d[o + 1] = Math.max(0, Math.min(255, 128 + sy * 17)); d[o + 2] = Math.max(0, Math.min(255, 128 + v * 60)); d[o + 3] = 255
  }
  ripples = new THREE.DataTexture(d, n, n)
  ripples.wrapS = ripples.wrapT = THREE.RepeatWrapping
  ripples.magFilter = THREE.LinearFilter
  ripples.minFilter = THREE.LinearMipmapLinearFilter
  ripples.generateMipmaps = true
  ripples.anisotropy = 8
  ripples.needsUpdate = true
  return ripples
}

/** A new splash spreads rings from here. */
export const splash = { value: new THREE.Vector3(0, 0, -99) }

export function drinkMaterial(look) {
  const m = new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: look.rough + 0.12, clearcoat: 1, clearcoatRoughness: look.rough, ior: 1.42 })
  m.name = 'drink'
  const add = s => {
    Object.assign(s.uniforms, {
      uRipples: { value: rippleMap() }, uSplash: splash,
      uDeep: { value: new THREE.Color(look.deep) }, uShallow: { value: new THREE.Color(look.shallow) }, uEdge: { value: new THREE.Color(look.edge) },
      uFoam: { value: look.foam }, uSwirl: { value: look.swirl || 0 }, uCream: { value: new THREE.Color(look.cream || look.edge) }, uGlowDrink: { value: look.glow },
    })
    s.vertexShader = 'varying vec3 vWorld;\n' + s.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\nvWorld = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;')
    s.fragmentShader = /* glsl */`
      varying vec3 vWorld;
      uniform float uTime, uFoam, uGlowDrink, uSwirl;
      uniform vec3 uSplash, uDeep, uShallow, uEdge, uCream, uSunView, uSunColor;
      uniform sampler2D uRipples, uBanks;
      uniform vec4 uBanksBox;
    ` + s.fragmentShader
      .replace('#include <map_fragment>', /* glsl */`
      vec2 q = vWorld.xz;
      vec3 r1 = texture2D( uRipples, q * 0.42 + vec2( 0.012, 0.021 ) * uTime ).xyz - 0.5;
      vec3 r2 = texture2D( uRipples, q.yx * 0.71 + vec2( -0.019, 0.013 ) * uTime ).xyz - 0.5;
      float bank = texture2D( uBanks, ( q - uBanksBox.xy ) / uBanksBox.zw ).g;
      float wob = ( r1.z + r2.z ) * 5.0;
      // Rings from the last splash.
      vec2 away = q - uSplash.xy;
      float far = length( away ), age = uTime - uSplash.z;
      float ring = age < 3.0 ? sin( far * 34.0 - age * 15.0 ) * exp( -far * 1.6 - age * 1.7 ) * smoothstep( age * 1.1 + 0.1, age * 1.1 - 0.1, far ) : 0.0;
      vec2 slope = ( r1.xy + r2.yx ) * 0.34 + normalize( away + 1e-4 ) * ring * 0.9;
      // The surface curls up where it meets the bank.
      float swell = texture2D( uRipples, q * 0.09 + 0.004 * uTime ).z - 0.5;
      float depth = smoothstep( 0.0, 1.0, 1.0 - exp( -max( bank + wob + swell * 26.0, 0.0 ) / 26.0 ) );
      vec3 tint = mix( uShallow, uDeep, depth );
      float line = smoothstep( 5.2, 3.4, bank + wob * 0.55 ) * smoothstep( -3.0, 1.0, bank );
      float line2 = smoothstep( 1.3, 0.0, abs( bank + wob * 1.3 - 10.0 - 1.6 * sin( uTime * 0.7 + q.x * 3.0 ) ) ) * 0.42;
      float foam = clamp( line + line2, 0.0, 1.0 ) * uFoam;
      // Ribbons of cream folded into thick drinks.
      vec2 fold = q * 0.13 + vec2( 0.003, -0.002 ) * uTime;
      float warp = ( texture2D( uRipples, fold ).z - 0.5 ) * 11.0 + ( texture2D( uRipples, fold.yx * 1.9 + 0.31 ).z - 0.5 ) * 3.5;
      float ribbon = 1.0 - abs( sin( q.x * 0.9 + q.y * 1.5 + warp ) );
      tint = mix( tint, uCream, uSwirl * ( 0.5 * smoothstep( 0.66, 0.98, ribbon ) + 0.4 * smoothstep( 0.2, 0.9, ribbon ) ) );
      diffuseColor.rgb = mix( tint, uEdge, foam );`)
      .replace('#include <normal_fragment_maps>', /* glsl */`
      normal = normalize( ( viewMatrix * vec4( normalize( vec3( slope.x, 1.0, slope.y ) ), 0.0 ) ).xyz );`)
      .replace('#include <clearcoat_normal_fragment_begin>', 'vec3 clearcoatNormal = normal;')
      .replace('#include <opaque_fragment>', /* glsl */`
      outgoingLight += uGlowDrink * diffuseColor.rgb * uSunColor * RECIPROCAL_PI * ( 0.35 + 0.5 * ( 1.0 - depth ) );
      #include <opaque_fragment>`)
  }
  add.key = 'drink'
  return patch(m, [], add)
}

/** Curtains of the same drink pouring down: for a piece whose origin is the middle of its fountain. */
export function drinkFall(look) {
  const m = new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: look.rough + 0.14, clearcoat: 1, clearcoatRoughness: look.rough + 0.03, ior: 1.42 })
  m.name = 'drink_fall'
  const add = s => {
    Object.assign(s.uniforms, { uRipples: { value: rippleMap() }, uDeep: { value: new THREE.Color(look.deep) }, uShallow: { value: new THREE.Color(look.shallow) }, uEdge: { value: new THREE.Color(look.edge) }, uGlowDrink: { value: look.glow } })
    s.vertexShader = 'varying vec3 vFall; varying vec3 vRight;\n' + s.vertexShader.replace('#include <project_vertex>', /* glsl */`#include <project_vertex>
      vFall = transformed;
      vRight = normalMatrix * vec3( - transformed.z, 0.0, transformed.x );`)
    s.fragmentShader = /* glsl */`
      varying vec3 vFall; varying vec3 vRight;
      uniform float uTime, uGlowDrink; uniform vec3 uDeep, uShallow, uEdge, uSunColor; uniform sampler2D uRipples;
    ` + s.fragmentShader
      .replace('#include <map_fragment>', /* glsl */`
      // Streaks that are long the way it falls, and slide down; the second layer is slower and wider.
      vec2 q = vec2( atan( vFall.z, vFall.x ) * length( vFall.xz ), vFall.y );
      vec3 r1 = texture2D( uRipples, vec2( q.x * 0.9, q.y * 0.22 + uTime * 0.17 ) ).xyz - 0.5;
      vec3 r2 = texture2D( uRipples, vec2( q.x * 0.37 + 0.4, q.y * 0.12 + uTime * 0.1 ) ).xyz - 0.5;
      float streak = r1.z + r2.z;
      float foot = smoothstep( 0.045, 0.0, vFall.y + r1.z * 0.05 );
      diffuseColor.rgb = mix( mix( uDeep, uShallow, clamp( 0.42 + streak * 1.5, 0.0, 1.0 ) ), uEdge, foot * 0.55 );`)
      .replace('#include <normal_fragment_maps>', /* glsl */`
      normal = normalize( normal - vRight / max( length( vRight ), 1e-4 ) * ( r1.x * 0.75 + r2.x * 0.8 ) );`)
      .replace('#include <clearcoat_normal_fragment_begin>', 'vec3 clearcoatNormal = normal;')
      .replace('#include <opaque_fragment>', /* glsl */`
      outgoingLight += uGlowDrink * diffuseColor.rgb * uSunColor * RECIPROCAL_PI * 0.6;
      #include <opaque_fragment>`)
  }
  add.key = 'drink_fall'
  return patch(m, [], add)
}
