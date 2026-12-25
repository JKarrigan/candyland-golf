/*
 * Changes to three.js' own shaders.
 *
 * Shadows: three's plain depth shadow map, read with contact hardening (PCSS), so a shadow
 * is crisp where the ball touches the turf and soft under the top of a lollipop, as with a window for a light.
 * The sample counts are part of the shader text, so changing them means recompiling (see materials.js).
 */
import { ShaderChunk } from 'three'

const plain = ShaderChunk.shadowmap_pars_fragment

const NOISE = /* glsl */`
#ifndef IGN
#define IGN
float ign( vec2 p ) { return fract( 52.9829189 * fract( dot( p, vec2( 0.06711056, 0.00583715 ) ) ) ); }
vec2 vogel( int i, int n, float phi ) {
  float a = float( i ) * 2.399963229728653 + phi;
  return vec2( cos( a ), sin( a ) ) * sqrt( ( float( i ) + 0.5 ) / float( n ) );
}
#endif
`
export const NOISE_GLSL = NOISE

/** search: how far to look for whatever casts the shadow, as a part of the map's width. */
export function softShadows({ blockers, taps, search }) {
  // The last getShadow is the one for plain (Basic) maps; it runs to the end of its #if.
  const fn = plain.lastIndexOf('float getShadow(')
  const at = plain.lastIndexOf('#else', fn)
  const end = plain.search(/#endif\s*#if NUM_SUN_LIGHT_SHADOWS > 0\s*float getSunShadow/)
  if (fn < 0 || at < 0 || end < at) throw new Error('three.js changed its shadow shader')
  ShaderChunk.shadowmap_pars_fragment = plain.slice(0, at) + '#else\n' + /* glsl */`
  ${NOISE}
  float getShadow( sampler2D shadowMap, vec2 shadowMapSize, float shadowIntensity, float shadowBias, float shadowRadius, vec4 shadowCoord ) {
    vec3 c = shadowCoord.xyz / shadowCoord.w;
    // How the receiving surface itself leans, so a wide search does not shade it with itself.
    vec3 dx = dFdx( c ), dy = dFdy( c );
    float det = dx.x * dy.y - dx.y * dy.x;
    vec2 lean = abs( det ) > 1e-14 ? vec2( dy.y * dx.z - dx.y * dy.z, dx.x * dy.z - dy.x * dx.z ) / det : vec2( 0.0 );
    lean = clamp( lean, vec2( -1.2 ), vec2( 1.2 ) );
    if ( any( lessThan( c, vec3( 0.0 ) ) ) || any( greaterThan( c, vec3( 1.0 ) ) ) ) return 1.0;
    c.z += shadowBias;
    float phi = ign( gl_FragCoord.xy ) * 6.2831853;
    float sum = 0.0, n = 0.0;
    for ( int i = 0; i < ${blockers}; i ++ ) {
      vec2 o = vogel( i, ${blockers}, phi ) * ${search.toFixed(6)};
      float d = textureLod( shadowMap, c.xy + o, 0.0 ).r;
      if ( d < c.z + min( dot( lean, o ), 0.0 ) ) { sum += d; n += 1.0; }
    }
    if ( n < 0.5 ) return 1.0;
    float size = clamp( ( c.z - sum / n ) * shadowRadius, 1.6 / shadowMapSize.x, ${search.toFixed(6)} );
    float lit = 0.0;
    for ( int i = 0; i < ${taps}; i ++ ) {
      vec2 o = vogel( i, ${taps}, phi ) * size;
      lit += step( c.z + min( dot( lean, o ), 0.0 ), textureLod( shadowMap, c.xy + o, 0.0 ).r );
    }
    vec2 edge = smoothstep( vec2( 0.5 ), vec2( 0.44 ), abs( c.xy - 0.5 ) );
    return mix( 1.0, lit / ${taps}.0, shadowIntensity * edge.x * edge.y );
  }
  \n` + plain.slice(end)
}
