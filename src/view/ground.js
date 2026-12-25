/* How high everything is that a sprinkle can land on: the hole seen straight from above, once, when it is loaded. */
import * as THREE from 'three'

const LOW = -2.5, HIGH = 4 // three units; the table is at -1.6
const TEXEL = 0.012, MOST = 1024

/** Writes the height in 16 bits, red and green. */
const material = new THREE.ShaderMaterial({
  side: THREE.DoubleSide, blending: THREE.NoBlending, toneMapped: false,
  vertexShader: `varying float vY;
    void main() {
      vec4 p = vec4( position, 1.0 );
      #ifdef USE_INSTANCING
        p = instanceMatrix * p;
      #endif
      p = modelMatrix * p;
      vY = p.y;
      gl_Position = projectionMatrix * viewMatrix * p;
    }`,
  fragmentShader: `varying float vY;
    void main() {
      float v = floor( clamp( ( vY - ${LOW.toFixed(1)} ) / ${(HIGH - LOW).toFixed(1)}, 0.0, 1.0 ) * 65535.0 + 0.5 );
      gl_FragColor = vec4( floor( v / 256.0 ) / 255.0, mod( v, 256.0 ) / 255.0, 0.0, 1.0 );
    }`,
})

/**
 * Measures `group`, which must not be in a scene yet, without the objects in `loose` (what moves or cannot be stood on).
 * box: { x0, z0, x1, z1 } in three units. Gives back (x, z) => height: -Infinity where there is nothing, undefined outside the box.
 */
export function measureGround(renderer, group, loose, { x0, z0, x1, z1 }) {
  const w = Math.min(MOST, Math.ceil((x1 - x0) / TEXEL)), h = Math.min(MOST, Math.ceil((z1 - z0) / TEXEL))
  const scene = new THREE.Scene()
  scene.overrideMaterial = material
  scene.add(group)
  // Looking down with -z at the top of the picture.
  const camera = new THREE.OrthographicCamera((x0 - x1) / 2, (x1 - x0) / 2, (z1 - z0) / 2, (z0 - z1) / 2, 0.1, 40)
  camera.position.set((x0 + x1) / 2, 20, (z0 + z1) / 2)
  camera.rotation.x = -Math.PI / 2
  const target = new THREE.WebGLRenderTarget(w, h, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter })
  const px = new Uint8Array(w * h * 4)
  const hidden = loose.filter(o => o.visible)
  const before = renderer.getRenderTarget(), color = renderer.getClearColor(new THREE.Color()), alpha = renderer.getClearAlpha()
  for (const o of hidden) o.visible = false
  try {
    renderer.setClearColor(0x000000, 0)
    renderer.setRenderTarget(target)
    renderer.clear()
    renderer.render(scene, camera)
    renderer.readRenderTargetPixels(target, 0, 0, w, h, px)
  } finally {
    renderer.setRenderTarget(before)
    renderer.setClearColor(color, alpha)
    for (const o of hidden) o.visible = true
    scene.remove(group)
    target.dispose()
  }
  const map = new Float32Array(w * h)
  for (let i = 0; i < map.length; i++) map[i] = px[i * 4 + 3] ? LOW + ((px[i * 4] * 256 + px[i * 4 + 1]) / 65535) * (HIGH - LOW) : -Infinity
  return (x, z) => {
    const i = Math.floor(((x - x0) / (x1 - x0)) * w), j = Math.floor(((z1 - z) / (z1 - z0)) * h)
    return i < 0 || j < 0 || i >= w || j >= h ? undefined : map[j * w + i]
  }
}
