/*
 * From lit scene to picture: ambient occlusion, a slight tilt-shift blur, glow on highlights,
 * and a tone curve that keeps candy colours. One set of passes written for this game, so
 * nothing is copied between passes that does not have to be.
 */
import * as THREE from 'three'
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js'
import { NOISE_GLSL } from './shaders.js'

const VERT = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }'
const pass = (fragmentShader, uniforms = {}, defines = {}) => new THREE.ShaderMaterial({
  vertexShader: VERT, fragmentShader, defines, depthTest: false, depthWrite: false, toneMapped: false,
  uniforms: Object.fromEntries(Object.entries(uniforms).map(([k, v]) => [k, { value: v }])),
})

const DEPTH = /* glsl */`
  uniform sampler2D tDepth; uniform vec2 uClip; uniform vec2 uTan;
  float eyeZ( vec2 uv ) { float d = textureLod( tDepth, uv, 0.0 ).r; return uClip.x * uClip.y / ( uClip.y - d * ( uClip.y - uClip.x ) ); }
  vec3 eyePos( vec2 uv, float z ) { return vec3( ( uv * 2.0 - 1.0 ) * uTan * z, - z ); }
`

/** Horizon-based occlusion at half size. Output: r occlusion, g distance. */
const AO = /* glsl */`
  varying vec2 vUv; uniform vec2 uTexel; uniform float uRadius;
  ${DEPTH} ${NOISE_GLSL}
  // Depth and place must come from the same full-size pixel: this pass runs at half size, and half a pixel
  // of disagreement shows up as hatching on surfaces that lean away.
  vec2 pixel( vec2 uv ) { vec2 s = vec2( textureSize( tDepth, 0 ) ); return ( floor( uv * s ) + 0.5 ) / s; }
  void main() {
    vec2 here = pixel( vUv ), px = 1.0 / vec2( textureSize( tDepth, 0 ) );
    float z = eyeZ( here );
    if ( z > 60.0 ) { gl_FragColor = vec4( 1.0, z, 0.0, 1.0 ); return; }
    vec3 p = eyePos( here, z );
    // The flatter side gives the true surface direction next to an edge.
    float zl = eyeZ( here - vec2( px.x, 0.0 ) ), zr = eyeZ( here + vec2( px.x, 0.0 ) );
    float zd = eyeZ( here - vec2( 0.0, px.y ) ), zu = eyeZ( here + vec2( 0.0, px.y ) );
    vec3 dx = abs( zl - z ) < abs( zr - z ) ? p - eyePos( here - vec2( px.x, 0.0 ), zl ) : eyePos( here + vec2( px.x, 0.0 ), zr ) - p;
    vec3 dy = abs( zd - z ) < abs( zu - z ) ? p - eyePos( here - vec2( 0.0, px.y ), zd ) : eyePos( here + vec2( 0.0, px.y ), zu ) - p;
    vec3 n = normalize( cross( dx, dy ) );
    vec2 reach = uRadius / ( z * uTan ) * 0.5;
    float turn = ign( gl_FragCoord.xy ), jump = fract( turn * 7.13 + 0.37 );
    float sum = 0.0;
    for ( int s = 0; s < SLICES; s ++ ) {
      float a = ( float( s ) + turn ) * 3.14159265 / float( SLICES );
      vec2 dir = vec2( cos( a ), sin( a ) );
      for ( int side = 0; side < 2; side ++ ) {
        float best = 0.0;
        for ( int i = 0; i < STEPS; i ++ ) {
          float t = ( float( i ) + 0.3 + 0.7 * jump ) / float( STEPS );
          vec2 uv = pixel( here + dir * reach * t * t );
          vec3 v = eyePos( uv, eyeZ( uv ) ) - p;
          float l = length( v );
          float h = dot( v, n ) / ( l + 1e-5 ) - 0.09;
          best = max( best, h * smoothstep( uRadius, uRadius * 0.35, l ) );
        }
        sum += best;
        dir = - dir;
      }
    }
    float ao = 1.0 - clamp( sum / float( SLICES * 2 ) * 1.35, 0.0, 1.0 );
    gl_FragColor = vec4( ao, z, 0.0, 1.0 );
  }`

const AO_BLUR = /* glsl */`
  varying vec2 vUv; uniform sampler2D tMap; uniform vec2 uStep;
  void main() {
    vec2 c = texture2D( tMap, vUv ).rg;
    float sum = c.r * 0.2, w = 0.2;
    for ( int i = -3; i <= 3; i ++ ) {
      if ( i == 0 ) continue;
      vec2 s = texture2D( tMap, vUv + uStep * float( i ) ).rg;
      float k = exp( - float( i * i ) * 0.14 ) * 0.2 * exp( - abs( s.g - c.g ) * 26.0 / ( 1.0 + c.g * 0.1 ) );
      sum += s.r * k; w += k;
    }
    gl_FragColor = vec4( sum / w, c.g, 0.0, 1.0 );
  }`

/** Shrink by half; the first step also keeps only what is brighter than paper. */
const DOWN = /* glsl */`
  varying vec2 vUv; uniform sampler2D tMap; uniform vec2 uTexel;
  vec3 at( float x, float y ) { return min( texture2D( tMap, vUv + uTexel * vec2( x, y ) ).rgb, vec3( 24.0 ) ); }
  #ifdef FIRST
    // Weighted by brightness so a single glint does not flicker.
    vec4 box( vec3 a, vec3 b, vec3 c, vec3 d ) { vec3 m = ( a + b + c + d ) * 0.25; float w = 1.0 / ( 1.0 + max( m.r, max( m.g, m.b ) ) ); return vec4( m * w, w ); }
  #else
    vec4 box( vec3 a, vec3 b, vec3 c, vec3 d ) { return vec4( ( a + b + c + d ) * 0.25, 1.0 ); }
  #endif
  void main() {
    vec3 a = at( -2.0, 2.0 ), b = at( 0.0, 2.0 ), c = at( 2.0, 2.0 ), d = at( -2.0, 0.0 ), e = at( 0.0, 0.0 ), f = at( 2.0, 0.0 ), g = at( -2.0, -2.0 ), h = at( 0.0, -2.0 ), i = at( 2.0, -2.0 );
    vec3 j = at( -1.0, 1.0 ), k = at( 1.0, 1.0 ), l = at( -1.0, -1.0 ), m = at( 1.0, -1.0 );
    vec4 s = box( j, k, l, m ) * 0.5 + ( box( a, b, d, e ) + box( b, c, e, f ) + box( d, e, g, h ) + box( e, f, h, i ) ) * 0.125;
    vec3 col = s.rgb / s.a;
    #ifdef FIRST
      float top = max( col.r, max( col.g, col.b ) );
      col *= smoothstep( 0.0, 1.0, ( top - THRESHOLD ) / 1.6 );
    #endif
    gl_FragColor = vec4( col, 1.0 );
  }`

const UP = /* glsl */`
  varying vec2 vUv; uniform sampler2D tMap; uniform vec2 uTexel; uniform float uGain;
  void main() {
    vec3 s = texture2D( tMap, vUv ).rgb * 4.0;
    for ( int i = 0; i < 4; i ++ ) {
      vec2 o = vec2( i < 2 ? -1.0 : 1.0, i == 0 || i == 2 ? -1.0 : 1.0 );
      s += texture2D( tMap, vUv + o * uTexel ).rgb;
      s += texture2D( tMap, vUv + ( i < 2 ? vec2( o.y, 0.0 ) : vec2( 0.0, o.y ) ) * uTexel ).rgb * 2.0;
    }
    gl_FragColor = vec4( s / 16.0 * uGain, 1.0 );
  }`

/** The out-of-focus picture at half size; alpha says how far out of focus a spot is. */
const COC = /* glsl */`
  uniform vec3 uFocus; // distance, sharp depth range, strength
  float coc( float z ) { float d = z - uFocus.x; return clamp( ( abs( d ) - uFocus.y ) / z * uFocus.z, 0.0, 1.0 ); }
`
const BLUR = /* glsl */`
  varying vec2 vUv; uniform sampler2D tMap; uniform vec2 uTexel;
  ${DEPTH} ${COC} ${NOISE_GLSL}
  void main() {
    float z = eyeZ( vUv );
    float r = coc( z );
    vec3 sum = min( texture2D( tMap, vUv ).rgb, vec3( 6.0 ) ); float w = 1.0;
    if ( r > 0.01 ) {
      float phi = ign( gl_FragCoord.xy ) * 6.2831853;
      for ( int i = 0; i < 18; i ++ ) {
        vec2 uv = vUv + vogel( i, 18, phi ) * uTexel * r * BLUR_SIZE;
        float k = 0.05 + coc( eyeZ( uv ) );
        sum += min( texture2D( tMap, uv ).rgb, vec3( 6.0 ) ) * k; w += k;
      }
    }
    gl_FragColor = vec4( sum / w, r );
  }`

const FINAL = /* glsl */`
  varying vec2 vUv;
  uniform sampler2D tMap, tAo, tBloom, tBlur;
  uniform vec2 uAoTexel; uniform float uExposure, uBloom, uPainted; uniform vec3 uShade, uTint;
  ${DEPTH}
  float hash( vec2 p ) { return fract( sin( dot( p, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 ); }

  // Khronos' neutral curve leaves colours alone up to a shoulder; here the shoulder starts lower and
  // bright colours keep more of their hue, because on candy they should.
  vec3 curve( vec3 c ) {
    float low = min( c.r, min( c.g, c.b ) );
    c -= low < 0.08 ? low - 6.25 * low * low : 0.04;
    float peak = max( c.r, max( c.g, c.b ) );
    const float start = 0.66;
    if ( peak > start ) {
      float d = 1.0 - start;
      float top = 1.0 - d * d / ( peak + d - start );
      c *= top / peak;
      c = mix( vec3( top ), c, 1.0 / ( 0.11 * ( peak - top ) + 1.0 ) );
    }
    return c;
  }

  void main() {
    vec3 col = texture2D( tMap, vUv ).rgb;
    #ifdef USE_AO
      // Take the occlusion from whichever half-size pixels lie on the same surface.
      float z = eyeZ( vUv ), sum = 0.0, w = 0.0;
      vec2 base = ( floor( vUv / uAoTexel - 0.5 ) + 0.5 ) * uAoTexel;
      for ( int i = 0; i < 4; i ++ ) {
        vec2 uv = base + vec2( i & 1, i >> 1 ) * uAoTexel;
        vec2 s = texture2D( tAo, uv ).rg;
        vec2 f = 1.0 - abs( vUv - uv ) / uAoTexel;
        float k = ( f.x * f.y + 0.02 ) / ( 0.01 + abs( s.g - z ) );
        sum += s.r * k; w += k;
      }
      vec3 ao = mix( uShade, vec3( 1.0 ), sum / w );
    #else
      vec3 ao = vec3( 1.0 );
    #endif
    col *= ao;
    #ifdef USE_BLUR
      vec4 soft = texture2D( tBlur, vUv );
      col = mix( col, soft.rgb * ao, smoothstep( 0.03, 0.35, soft.a ) );
    #endif
    #ifdef USE_BLOOM
      col += texture2D( tBloom, vUv ).rgb * uBloom;
    #endif
    vec2 v = vUv - 0.5;
    col *= uExposure * ( 1.0 - 0.32 * dot( v, v ) );
    // The backdrop is painted for the screen already.
    float open = step( uClip.y * 0.97, eyeZ( vUv ) ) * uPainted;
    col = mix( curve( max( col * uTint, vec3( 0.0 ) ) ), min( col / uExposure, vec3( 1.0 ) ), open );
    // A touch of contrast and colour, with plum rather than black at the bottom.
    float l = dot( col, vec3( 0.2126, 0.7152, 0.0722 ) );
    col = mix( vec3( l ), col, 1.1 );
    col = mix( col, col * col * ( 3.0 - 2.0 * col ), 0.16 );
    col = max( col, 0.0 ) + vec3( 0.0042, 0.0012, 0.0034 ) * ( 1.0 - l );
    gl_FragColor = vec4( col, 1.0 );
    #include <colorspace_fragment>
    gl_FragColor.rgb += ( hash( gl_FragCoord.xy ) - 0.5 ) / 255.0;
  }`

export function createPost(renderer) {
  const quad = new FullScreenQuad()
  const half = { type: THREE.HalfFloatType, depthBuffer: false }
  let main = null, ao = [], down = [], up = [], blur = null
  let tier = null
  const size = new THREE.Vector2()

  const m = {
    ao: pass(AO, { tDepth: null, uClip: new THREE.Vector2(), uTan: new THREE.Vector2(), uTexel: new THREE.Vector2(), uRadius: 0.42 }, { SLICES: 3, STEPS: 5 }),
    aoBlur: pass(AO_BLUR, { tMap: null, uStep: new THREE.Vector2() }),
    first: pass(DOWN, { tMap: null, uTexel: new THREE.Vector2() }, { FIRST: 1, THRESHOLD: '1.9' }),
    down: pass(DOWN, { tMap: null, uTexel: new THREE.Vector2() }),
    up: pass(UP, { tMap: null, uTexel: new THREE.Vector2(), uGain: 1 }),
    blur: pass(BLUR, { tMap: null, tDepth: null, uClip: new THREE.Vector2(), uTan: new THREE.Vector2(), uTexel: new THREE.Vector2(), uFocus: new THREE.Vector3() }, { BLUR_SIZE: '9.0' }),
    final: pass(FINAL, { tMap: null, tAo: null, tBloom: null, tBlur: null, tDepth: null, uClip: new THREE.Vector2(), uTan: new THREE.Vector2(), uAoTexel: new THREE.Vector2(), uExposure: 1, uBloom: 0.5, uPainted: 0, uShade: new THREE.Vector3(0.3, 0.2, 0.3), uTint: new THREE.Vector3(1, 1, 1) }),
  }
  m.up.blending = THREE.AdditiveBlending
  m.up.transparent = true

  function free() {
    for (const t of [main, blur, ...ao, ...down, ...up]) { t?.depthTexture?.dispose(); t?.dispose() }
    main = blur = null
    ao = []; down = []; up = []
  }

  function draw(material, target) {
    quad.material = material
    renderer.setRenderTarget(target)
    quad.render(renderer)
  }

  return {
    setSize(w, h, t) {
      if (tier === t && main?.width === w && main.height === h) return
      free()
      tier = t
      size.set(w, h)
      const depthTexture = new THREE.DepthTexture(w, h, THREE.UnsignedIntType)
      main = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: t.samples, depthTexture })
      const w2 = Math.ceil(w / 2), h2 = Math.ceil(h / 2)
      if (t.ao) ao = [0, 1].map(() => new THREE.WebGLRenderTarget(w2, h2, { ...half, format: THREE.RGFormat }))
      if (t.blur) blur = new THREE.WebGLRenderTarget(w2, h2, half)
      if (t.bloom) {
        let a = w2, b = h2
        for (let i = 0; i < t.bloom && Math.min(a, b) > 6; i++) {
          down.push(new THREE.WebGLRenderTarget(a, b, half))
          a = Math.ceil(a / 2); b = Math.ceil(b / 2)
        }
      }
      if (t.ao && m.ao.defines.SLICES !== t.ao[0]) { m.ao.defines.SLICES = t.ao[0]; m.ao.defines.STEPS = t.ao[1]; m.ao.needsUpdate = true }
      m.final.defines = { ...(t.ao && { USE_AO: 1 }), ...(t.bloom && { USE_BLOOM: 1 }), ...(t.blur && { USE_BLUR: 1 }) }
      m.final.needsUpdate = true
    },

    /** look: { exposure, bloom, shade, focus, range, blur } */
    render(scene, camera, look) {
      renderer.setRenderTarget(main)
      renderer.clear()
      renderer.render(scene, camera)
      const tan = Math.tan((camera.fov * Math.PI) / 360)
      for (const k of ['ao', 'blur', 'final']) {
        const u = m[k].uniforms
        u.tDepth.value = main.depthTexture
        u.uClip.value.set(camera.near, camera.far)
        u.uTan.value.set(tan * camera.aspect, tan)
      }
      const f = m.final.uniforms
      if (ao.length) {
        m.ao.uniforms.uTexel.value.set(1 / ao[0].width, 1 / ao[0].height)
        draw(m.ao, ao[0])
        m.aoBlur.uniforms.tMap.value = ao[0].texture
        m.aoBlur.uniforms.uStep.value.set(1 / ao[0].width, 0)
        draw(m.aoBlur, ao[1])
        m.aoBlur.uniforms.tMap.value = ao[1].texture
        m.aoBlur.uniforms.uStep.value.set(0, 1 / ao[0].height)
        draw(m.aoBlur, ao[0])
        f.tAo.value = ao[0].texture
        f.uAoTexel.value.set(1 / ao[0].width, 1 / ao[0].height)
      }
      if (down.length) {
        let src = main
        down.forEach((t, i) => {
          const mat = i ? m.down : m.first
          mat.uniforms.tMap.value = src.texture
          mat.uniforms.uTexel.value.set(1 / src.width, 1 / src.height)
          draw(mat, t)
          src = t
        })
        renderer.autoClear = false
        for (let i = down.length - 2; i >= 0; i--) {
          m.up.uniforms.tMap.value = down[i + 1].texture
          m.up.uniforms.uTexel.value.set(1 / down[i + 1].width, 1 / down[i + 1].height)
          m.up.uniforms.uGain.value = 0.72
          draw(m.up, down[i])
        }
        f.tBloom.value = down[0].texture
      }
      if (blur) {
        const u = m.blur.uniforms
        u.tMap.value = main.texture
        u.uTexel.value.set(1 / 1440 * (size.y / size.x), 1 / 1440).multiplyScalar(1)
        u.uFocus.value.set(look.focus, look.range, look.blur)
        draw(m.blur, blur)
        f.tBlur.value = blur.texture
      }
      f.tMap.value = main.texture
      f.uExposure.value = look.exposure
      f.uBloom.value = look.bloom
      f.uPainted.value = look.painted ? 1 : 0
      f.uShade.value.set(...look.shade)
      f.uTint.value.set(...(look.tint || [1, 1, 1]))
      renderer.autoClear = true
      draw(m.final, null)
    },
    get target() { return main },
    dispose: free,
  }
}
