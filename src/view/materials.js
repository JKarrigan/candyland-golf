/*
 * Materials. Every material in the scene goes through `patch`, which adds what three.js lacks:
 * baked light, light glowing through gumdrops, fading scenery, and ground that darkens under the cake.
 */
import * as THREE from 'three'
import { NOISE_GLSL } from './shaders.js'

const all = new Set()
let tierKey = ''

/** Shared by every patched material. */
export const shared = {
  uTime: { value: 0 },
  uBallView: { value: new THREE.Vector4(0, 0, 0, 0) }, // the ball's centre in view space, and its radius; 0: no ball
  uSunView: { value: new THREE.Vector3(0, 1, 0) }, // towards the sun, in view space
  uSunColor: { value: new THREE.Color(1, 1, 1) },
  uBanks: { value: null }, // distances to the fairway's edge (r) and to the drink's bank (g), board units
  uPools: { value: null }, // light of the lamps on the table (r), see pools.js
  uPoolsBox: { value: new THREE.Vector4(0, 0, 1, 1) },
  uPoolColor: { value: new THREE.Color(0, 0, 0) },
  uBanksBox: { value: new THREE.Vector4(0, 0, 1, 1) }, // x0, y0, width, height in three units
}

/** The shadow sample counts live in the shader text, so a new quality tier recompiles everything. */
export function setTier(name) {
  if (tierKey === name) return
  tierKey = name
  for (const m of all) m.needsUpdate = true
}

/** Light of the lamps at a spot, for a surface facing n. Full on the table, less the higher up. */
const POOL = /* glsl */`
  varying vec3 vPlace;
  uniform sampler2D uPools; uniform vec4 uPoolsBox; uniform vec3 uPoolColor;
  vec3 lamplight( vec3 n ) {
    vec2 at = ( vPlace.xz - uPoolsBox.xy ) / uPoolsBox.zw;
    float e = 0.012;
    float here = texture2D( uPools, at ).r;
    if ( here < 0.001 ) return vec3( 0.0 );
    // Lamplight comes from where the map gets brighter.
    vec2 to = vec2( texture2D( uPools, at + vec2( e, 0.0 ) ).r - texture2D( uPools, at - vec2( e, 0.0 ) ).r, texture2D( uPools, at + vec2( 0.0, e ) ).r - texture2D( uPools, at - vec2( 0.0, e ) ).r );
    vec3 dir = normalize( vec3( to / ( here + 0.02 ), 0.55 ).xzy );
    return uPoolColor * here * clamp( dot( n, dir ) * 0.75 + 0.25, 0.0, 1.0 );
  }
`
const pool = (s, gain) => {
  s.vertexShader = 'varying vec3 vPlace;\n' + s.vertexShader.replace('#include <project_vertex>', /* glsl */`#include <project_vertex>
    #ifdef USE_INSTANCING
      vPlace = ( modelMatrix * instanceMatrix * vec4( transformed, 1.0 ) ).xyz;
    #else
      vPlace = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;
    #endif`)
  s.fragmentShader = POOL + s.fragmentShader.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
    reflectedLight.indirectDiffuse += ${gain} * diffuseColor.rgb * lamplight( inverseTransformDirection( normal, viewMatrix ) );`)
}

const PARTS = {
  // The ball shades the ground around the spot it rests on: how much of the sky a sphere hides (Quilez, "sphere occlusion").
  contact(s) {
    s.fragmentShader = 'uniform vec4 uBallView;\n' + s.fragmentShader.replace('#include <lights_fragment_end>', /* glsl */`#include <lights_fragment_end>
      if ( uBallView.w > 0.0 ) {
        vec3 toBall = uBallView.xyz + vViewPosition;
        float gap2 = dot( toBall, toBall );
        float hidden = saturate( dot( nonPerturbedNormal, toBall ) / sqrt( gap2 ) * uBallView.w * uBallView.w / gap2 );
        hidden *= hidden * ( 3.0 - 2.0 * hidden ) * 0.4 + 0.8;
        reflectedLight.indirectDiffuse *= 1.0 - saturate( hidden );
        reflectedLight.indirectSpecular *= 1.0 - saturate( hidden );
        reflectedLight.directDiffuse *= 1.0 - 0.65 * saturate( hidden );
      }`)
  },
  lamps(s) { pool(s, '1.0') },
  lampsAbove(s) { pool(s, 'exp( - 0.55 * max( vPlace.y + 1.6, 0.0 ) )') },
  // The lightmap holds sky light and bounces as sqrt(value / 4), where value is irradiance / PI. It replaces
  // the diffuse light of the environment; reflections stay, held back where the baked light says it is a nook.
  light(s) {
    s.fragmentShader = s.fragmentShader.replace('#include <lights_fragment_maps>', /* glsl */`
      vec3 baked = texture2D( lightMap, vLightMapUv ).rgb;
      baked = 4.0 * baked * baked * lightMapIntensity;
      irradiance += PI * baked;
      radiance += getIBLRadiance( geometryViewDir, geometryNormal, material.roughness );
      float open = mix( 0.3, 1.0, saturate( dot( baked, vec3( 0.2126, 0.7152, 0.0722 ) ) * 1.9 ) );
      radiance *= open;
      #ifdef USE_CLEARCOAT
        clearcoatRadiance += getIBLRadiance( geometryViewDir, geometryClearcoatNormal, material.clearcoatRoughness ) * open;
      #endif
    `)
  },
  // Sweets let light through: brighter against the sun, at thin edges and low down where light gathers.
  glow(s, m) {
    s.uniforms.uGlow = { value: m.userData.glow }
    s.fragmentShader = 'uniform float uGlow; uniform vec3 uSunView; uniform vec3 uSunColor;\n' + s.fragmentShader.replace('#include <opaque_fragment>', /* glsl */`
      float through = pow( saturate( dot( geometryViewDir, - uSunView ) * 0.5 + 0.5 ), 2.5 );
      float wrap = saturate( dot( normal, uSunView ) * 0.5 + 0.6 );
      float thin = pow( 1.0 - saturate( dot( normal, geometryViewDir ) ), 2.0 );
      vec3 tone = diffuseColor.rgb * mix( vec3( 1.0 ), diffuseColor.rgb, 0.35 );
      outgoingLight += uGlow * tone * uSunColor * RECIPROCAL_PI * ( 0.16 * wrap + 0.75 * through + 0.4 * thin * wrap );
      #include <opaque_fragment>`)
  },
  // Scenery between the camera and the ball dissolves instead of blocking the view.
  fade(s) {
    s.vertexShader = 'attribute float aFade; varying float vFade;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvFade = aFade;')
    s.fragmentShader = 'varying float vFade;\n' + NOISE_GLSL + s.fragmentShader.replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif ( vFade < 0.995 && vFade < ign( gl_FragCoord.xy ) ) discard;')
  },
  // The same for one part of a piece: a roof the ball rolls under, say.
  dissolve(s, m) {
    s.uniforms.uFade = m.userData.fade
    s.fragmentShader = 'uniform float uFade;\n' + NOISE_GLSL + s.fragmentShader.replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif ( uFade < 0.995 && uFade < ign( gl_FragCoord.xy ) ) discard;')
  },
  // Nothing past the fairway's edge: for areas that are drawn larger than the turf they lie on.
  inside(s) {
    s.vertexShader = 'varying vec2 vBoard;\n' + s.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\nvBoard = ( modelMatrix * vec4( transformed, 1.0 ) ).xz;')
    s.fragmentShader = 'varying vec2 vBoard; uniform sampler2D uBanks; uniform vec4 uBanksBox;\n' + s.fragmentShader.replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif ( texture2D( uBanks, ( vBoard - uBanksBox.xy ) / uBanksBox.zw ).r > 1.0 ) discard;')
  },
  // The cake keeps sky light off the table around it.
  table(s) {
    s.vertexShader = 'varying vec3 vWorld;\n' + s.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\nvWorld = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;')
    s.fragmentShader = 'varying vec3 vWorld; uniform sampler2D uBanks; uniform vec4 uBanksBox;\n' + s.fragmentShader.replace('#include <aomap_fragment>', /* glsl */`
      #include <aomap_fragment>
      vec2 bankUv = ( vWorld.xz - uBanksBox.xy ) / uBanksBox.zw;
      float gap = texture2D( uBanks, clamp( bankUv, 0.0, 1.0 ) ).r;
      gap += length( max( abs( bankUv - 0.5 ) - 0.5, 0.0 ) * uBanksBox.zw ) * 100.0;
      float dim = 0.62 * exp( - max( gap - 18.0, 0.0 ) / 55.0 );
      reflectedLight.indirectDiffuse *= mix( vec3( 1.0 ), vec3( 0.3, 0.16, 0.26 ), dim );
      reflectedLight.indirectSpecular *= 1.0 - dim;`)
  },
}

/** parts: any of PARTS, by name; or extra functions with a `key`. */
export function patch(m, parts = [], extra = null) {
  all.add(m)
  m.userData.parts = parts
  if (extra) m.userData.extra = extra // for a copy, see fading()
  m.addEventListener('dispose', () => all.delete(m))
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, shared)
    for (const p of parts) PARTS[p](s, m)
    extra?.(s, m)
  }
  const key = parts.join('+') + (extra?.key ? `+${extra.key}` : '')
  m.customProgramCacheKey = () => `${key}|${tierKey}`
  return m
}

// ── Surfaces: tiling texture sets shared by all holes ─────────────────────

/** Settings from materials.json turned into a three.js material. */
export function surfaceMaterial(name, spec = {}, maps = {}, lightMap = null, dim = 1) {
  const coat = spec.coat || 0, sheen = spec.sheen || 0
  const Kind = coat || sheen || spec.specular != null ? THREE.MeshPhysicalMaterial : THREE.MeshStandardMaterial
  const m = new Kind({
    name,
    map: maps.color || null,
    normalMap: maps.normal || null,
    roughnessMap: maps.orm || null,
    metalnessMap: maps.orm || null,
    aoMap: maps.orm || null,
    roughness: maps.orm ? spec.roughness ?? 1 : spec.roughness ?? 0.6,
    metalness: maps.orm ? 1 : 0,
    color: maps.color ? '#ffffff' : spec.color || '#ffffff',
    side: spec.doubleSided ? THREE.DoubleSide : THREE.FrontSide,
  })
  const n = spec.normalScale ?? 1
  m.normalScale.set(n, n)
  if (coat) { m.clearcoat = coat; m.clearcoatRoughness = spec.coatRoughness ?? 0.06 }
  if (sheen) { m.sheen = sheen; m.sheenColor.set(spec.sheenColor || '#ffffff'); m.sheenRoughness = spec.sheenRoughness ?? 0.6 }
  if (spec.specular != null) m.specularIntensity = spec.specular
  const parts = []
  if (lightMap) {
    m.lightMap = lightMap
    m.lightMapIntensity = dim
    parts.push('light')
  }
  if (dim < 1) parts.push('lampsAbove')
  parts.push('contact')
  if (spec.glow) { m.userData.glow = spec.glow; parts.push('glow') }
  return patch(m, parts)
}
