/* Sprinkles, droplets and puffs, the aim line, and the arrows that show which way an area pushes. */
import * as THREE from 'three'
import { P } from '../game/index.js'
import { liftAt, heightAt } from '../game/height.js'
import { patch, shared } from './materials.js'
import { CANDY, U } from './worlds.js'
import { HALF, RADIUS, moveSprinkle } from './sprinkles.js'

const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), S = new THREE.Vector3(), E = new THREE.Euler(), C = new THREE.Color()

// ── Particles ─────────────────────────────────────────────────────────────

function pool(geometry, material, max) {
  const mesh = new THREE.InstancedMesh(geometry, material, max)
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  mesh.setColorAt(0, C.set('#fff'))
  mesh.count = 0
  mesh.frustumCulled = false
  return { mesh, max, list: [] }
}

export function createParticles(scene) {
  const sprinkles = pool(new THREE.CapsuleGeometry(RADIUS, HALF * 2, 5, 10), patch(new THREE.MeshPhysicalMaterial({ roughness: 0.35, clearcoat: 0.6, clearcoatRoughness: 0.15 })), 340)
  sprinkles.mesh.castShadow = true
  const drops = pool(new THREE.SphereGeometry(1, 14, 10), patch(new THREE.MeshPhysicalMaterial({ roughness: 0.06, clearcoat: 1, clearcoatRoughness: 0.03 })), 90)
  drops.mesh.castShadow = true
  const puffs = pool(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    vertexShader: 'varying vec2 vP; varying vec4 vC; void main() { vP = position.xy; vC = vec4( instanceColor, instanceMatrix[1][1] ); vec4 mv = viewMatrix * instanceMatrix[3]; mv.xy += position.xy * instanceMatrix[0][0]; gl_Position = projectionMatrix * mv; }',
    fragmentShader: 'varying vec2 vP; varying vec4 vC; void main() { float r = length( vP ); float a = smoothstep( 1.0, 0.1, r ) * vC.a; gl_FragColor = vec4( vC.rgb * ( 0.92 + 0.14 * vP.y ), a ); }',
  }), 150)
  puffs.mesh.renderOrder = 5
  const pools = [sprinkles, drops, puffs]
  for (const p of pools) scene.add(p.mesh)

  let light = 1 // puffs are not lit: at dusk they are drawn darker
  let ground = null // (x, z) => height around the cup of the hole that is on screen

  const rnd = (a, b) => a + Math.random() * (b - a)

  function add(p, o) {
    if (p.list.length >= p.max) p.list.shift()
    p.list.push({ age: 0, spin: new THREE.Vector3(rnd(-9, 9), rnd(-9, 9), rnd(-9, 9)), rot: new THREE.Vector3(rnd(0, 6), rnd(0, 6), rnd(0, 6)), ...o })
    if (p === sprinkles) { const s = p.list.at(-1); s.q = new THREE.Quaternion().setFromEuler(E.set(s.rot.x, s.rot.y, s.rot.z)) }
  }

  /** x, y, h in board units. */
  function burst(x, y, h, kind, colors = CANDY) {
    const at = () => new THREE.Vector3(x * U, h * U, y * U)
    const go = (flat, up) => { const a = Math.random() * 6.283; return new THREE.Vector3(Math.cos(a) * flat, up, Math.sin(a) * flat) }
    if (kind === 'confetti' || kind === 'cheer') {
      const n = kind === 'confetti' ? 260 : 60
      for (let i = 0; i < n; i++) add(sprinkles, { p: at(), v: go(rnd(0.15, kind === 'confetti' ? 2.3 : 1.2), rnd(1.8, kind === 'confetti' ? 5.2 : 3.4)), life: rnd(2.2, 4), color: colors[i % colors.length], size: rnd(0.7, 1.15), g: 4.6, drag: 0.9, floor: h * U, bounce: 0.25 })
    } else if (kind === 'spark') {
      for (let i = 0; i < 12; i++) add(sprinkles, { p: at().add(V.set(0, 0.2, 0)), v: go(rnd(0.5, 1.6), rnd(0.8, 2)), life: rnd(0.5, 0.9), color: colors[i % colors.length], size: rnd(0.35, 0.6), g: 6, drag: 0.5, floor: h * U, bounce: 0.3 })
    } else if (kind === 'splash') {
      for (let i = 0; i < 46; i++) add(drops, { p: at(), v: go(rnd(0.1, 1.15), rnd(1.2, 3.4)), life: rnd(0.6, 1.15), color: colors[i % colors.length], size: rnd(0.014, 0.05), g: 7.5, drag: 0.2, floor: (h - 12) * U, bounce: 0 })
    } else if (kind === 'drip') {
      for (let i = 0; i < 14; i++) add(drops, { p: at(), v: go(rnd(0.1, 0.7), rnd(0.5, 1.7)), life: rnd(0.4, 0.8), color: colors[i % colors.length], size: rnd(0.012, 0.032), g: 7.5, drag: 0.2, floor: (h - 40) * U, bounce: 0 })
    } else if (kind === 'dust') {
      for (let i = 0; i < 5; i++) add(puffs, { p: at().add(V.set(0, 0.03, 0)), v: go(rnd(0.15, 0.45), rnd(0.03, 0.15)), life: rnd(0.25, 0.45), color: colors[i % colors.length], size: rnd(0.035, 0.07), g: 0, drag: 3.5, floor: -9, soft: true })
    } else if (kind === 'puff') {
      for (let i = 0; i < 9; i++) add(puffs, { p: at().add(V.set(0, 0.03, 0)), v: go(rnd(0.25, 0.75), rnd(0.05, 0.3)), life: rnd(0.35, 0.65), color: colors[i % colors.length], size: rnd(0.06, 0.12), g: 0, drag: 3.5, floor: -9, soft: true })
    }
  }

  function update(dt) {
    for (const p of pools) {
      p.list = p.list.filter(o => (o.age += dt) < o.life)
      p.list.forEach((o, i) => {
        if (p === sprinkles) {
          moveSprinkle(o, dt, (x, z) => ground?.(x, z) ?? o.floor)
          const s = o.size * Math.min(1, (o.life - o.age) * 4)
          p.mesh.setMatrixAt(i, M.compose(o.p, o.q, S.set(s, s, s)))
          p.mesh.setColorAt(i, C.set(o.color))
          return
        }
        const k = Math.exp(-o.drag * dt)
        o.v.x *= k; o.v.z *= k
        o.v.y = o.v.y * Math.exp(-o.drag * 0.5 * dt) - o.g * dt
        o.p.addScaledVector(o.v, dt)
        if (o.p.y < o.floor + 0.02 && o.v.y < 0) {
          o.p.y = o.floor + 0.02
          o.v.y *= -o.bounce
          o.v.x *= 0.5; o.v.z *= 0.5
          o.spin.multiplyScalar(0.3)
          if (!o.bounce) o.age = o.life
        }
        o.rot.addScaledVector(o.spin, dt)
        const left = o.life - o.age
        if (o.soft) {
          const t = o.age / o.life
          M.makeScale(o.size * (1 + t * (o.grow ?? 2.2)), (o.thick ?? 0.5) * (1 - t), 1)
          M.setPosition(o.p)
        } else {
          const s = o.size * Math.min(1, left * 4)
          M.compose(o.p, Q.setFromEuler(E.set(o.rot.x, o.rot.y, o.rot.z)), S.set(s, s, s))
        }
        p.mesh.setMatrixAt(i, M)
        p.mesh.setColorAt(i, o.shine ? C.set(o.color).multiplyScalar(o.shine) : C.set(o.color).multiplyScalar(o.soft ? light : 1))
      })
      p.mesh.count = p.list.length
      p.mesh.visible = p.list.length > 0
      p.mesh.instanceMatrix.needsUpdate = true
      p.mesh.instanceColor.needsUpdate = true
    }
  }

  const air = { g: 0, floor: -9, soft: true }

  return {
    burst, update,
    /** Candy-floss smoke from a chimney. These three take three units. */
    floss(x, y, z, n = 0) {
      add(puffs, { ...air, p: new THREE.Vector3(x, y + n * 0.05, z), v: new THREE.Vector3(rnd(-0.05, 0.05), rnd(0.42, 0.55) + n * 0.12, rnd(-0.05, 0.05)), life: rnd(1.3, 1.8), color: ['#ffc4e0', '#ffd9ea', '#ffb3d6'][Math.floor(rnd(0, 3))], size: rnd(0.055, 0.075), grow: 2.6, thick: 0.72, drag: 0.9 })
    },
    /** A burning fuse: hot specks. */
    fuse(p) {
      add(puffs, { ...air, p: p.clone(), v: new THREE.Vector3(rnd(-0.7, 0.7), rnd(0.3, 1.2), rnd(-0.7, 0.7)), life: rnd(0.12, 0.26), color: Math.random() < 0.5 ? '#ffd34d' : '#ffa53a', size: rnd(0.014, 0.026), grow: -0.5, thick: 1.4, shine: 3, drag: 2, g: 2 })
    },
    /** A cannon goes off at p, pointing along `yaw`: a cloud of icing sugar, and sprinkles. */
    boom(p, yaw) {
      const ahead = new THREE.Vector3(Math.cos(yaw), 0.84, -Math.sin(yaw)).normalize()
      for (let i = 0; i < 30; i++) {
        const v = ahead.clone().multiplyScalar(rnd(0.2, 3.2)).add(V.set(rnd(-0.8, 0.8), rnd(-0.5, 0.8), rnd(-0.8, 0.8)))
        add(puffs, { ...air, p: p.clone(), v, life: rnd(0.5, 1.25), color: ['#ffffff', '#fff1f7', '#ffe3ef'][i % 3], size: rnd(0.08, 0.17), grow: 2.6, thick: 0.62, drag: 3.6 })
      }
      for (let i = 0; i < 34; i++) add(sprinkles, { p: p.clone(), v: ahead.clone().multiplyScalar(rnd(1.2, 3.8)).add(V.set(rnd(-0.7, 0.7), rnd(-0.3, 0.7), rnd(-0.7, 0.7))), life: rnd(1.1, 2), color: CANDY[i % CANDY.length], size: rnd(0.4, 0.75), g: 4.6, drag: 0.9, floor: -9, bounce: 0.25 })
    },
    setLight(k) { light = k },
    /** What sprinkles land on from now on. */
    setGround(f) { ground = f },
    clear() { for (const p of pools) p.list.length = 0 },
  }
}

// ── Aim line ──────────────────────────────────────────────────────────────

const MAX_DOTS = 20

export function createAim(scene) {
  const group = new THREE.Group()
  group.renderOrder = 3
  // Sweets laid on the turf: a coloured drop with a cream rim and a soft shadow under it.
  const flat = (r, color, order) => {
    const m = new THREE.InstancedMesh(new THREE.CircleGeometry(r, 28).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }), MAX_DOTS)
    m.renderOrder = order
    m.frustumCulled = false
    group.add(m)
    return m
  }
  const under = flat(1.62, new THREE.Color(0.16, 0.02, 0.14), 3)
  under.material.opacity = 0.34
  const rim = flat(1.36, new THREE.Color(1.15, 1.1, 1.02), 4)
  const dot = flat(0.95, new THREE.Color(1, 1, 1), 5)
  const shape = k => {
    const s = new THREE.Shape()
    // A plump arrowhead with rounded corners and a small notch at the back.
    s.moveTo(14.5 * k, -2.2 * k)
    s.quadraticCurveTo(17 * k, 0, 14.5 * k, 2.2 * k)
    s.quadraticCurveTo(4 * k, 8.6 * k, -5 * k, 11.6 * k)
    s.quadraticCurveTo(-8.6 * k, 12 * k, -7.4 * k, 8.4 * k)
    s.quadraticCurveTo(-3.6 * k, 0, -7.4 * k, -8.4 * k)
    s.quadraticCurveTo(-8.6 * k, -12 * k, -5 * k, -11.6 * k)
    s.quadraticCurveTo(4 * k, -8.6 * k, 14.5 * k, -2.2 * k)
    return new THREE.ShapeGeometry(s, 10).rotateX(-Math.PI / 2).scale(U, U, U)
  }
  const tip = new THREE.Group()
  const part = (k, mat, order) => { const m = new THREE.Mesh(shape(k), mat); m.renderOrder = order; tip.add(m); return m }
  part(1.12, under.material, 3).position.set(0.02, 0, 0.02)
  part(1.0, rim.material, 4)
  part(0.72, dot.material, 5)
  group.add(tip)
  scene.add(group)

  /** ball: board position; aim: { angle, power }; t: the simulation's time. */
  function update(course, ball, aim, show, t) {
    group.visible = !!show
    if (!group.visible) return
    const len = 46 + aim.power * 210
    const ca = Math.cos(aim.angle), sa = Math.sin(aim.angle)
    // Plain while only pointing; green to red as the power grows.
    dot.material.color.setHSL((135 - 135 * aim.power) / 360, 0.95, 0.5).lerp(C.set('#ff8fc4'), Math.max(0, 1 - aim.power / 0.04)).multiplyScalar(1.15)
    let n = 0
    for (let d = 22; d < len - 6 && n < MAX_DOTS; d += 15, n++) {
      const r = (4.4 - (d / len) * 1.5) * U
      const x = ball.x + ca * d, y = ball.y + sa * d, h = (heightAt(course, x, y) + liftAt(course, x, y, t) + 1.2) * U
      M.makeScale(r, 1, r).setPosition(x * U, h, y * U)
      rim.setMatrixAt(n, M)
      dot.setMatrixAt(n, M)
      M.setPosition(x * U + 0.012, h, y * U + 0.014)
      under.setMatrixAt(n, M)
    }
    for (const m of [rim, dot, under]) { m.count = n; m.instanceMatrix.needsUpdate = true }
    const x = ball.x + ca * (len + 1), y = ball.y + sa * (len + 1)
    const h0 = heightAt(course, x - ca * 6, y - sa * 6), h1 = heightAt(course, x + ca * 10, y + sa * 10)
    tip.position.set(x * U, (heightAt(course, x, y) + liftAt(course, x, y, t) + 1.4) * U, y * U)
    tip.rotation.set(0, -aim.angle, THREE.MathUtils.clamp(Math.atan2(h1 - h0, 16), -0.5, 0.5), 'YXZ')
  }
  return { update, group }
}

// ── Arrows drifting the way an area pushes ─────────────────────────────────

export function pushArrows(course, boosts = true, belts = true) {
  const out = new THREE.Group()
  const add = (a, v, { speed, color, size, gap, up, strength, ramp }) => {
    const xs = a.map(p => p[0]), ys = a.map(p => p[1])
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys)
    // A later level can lie over part of a ramp, and be flat.
    const tilts = (x, y) => Math.abs(P.levelAt(course, x + v[0] * 2, y + v[1] * 2) - P.levelAt(course, x - v[0] * 2, y - v[1] * 2)) > 0.01
    const g = new THREE.PlaneGeometry(1, 1, 48, 48)
    const pos = g.attributes.position, uv = g.attributes.uv, on = new Float32Array(pos.count)
    for (let i = 0; i < pos.count; i++) {
      const x = x0 + uv.getX(i) * (x1 - x0), y = y0 + (1 - uv.getY(i)) * (y1 - y0)
      pos.setXYZ(i, x * U, (heightAt(course, x, y) + up) * U, y * U)
      const cx = x - (x0 + x1) / 2, cy = y - (y0 + y1) / 2
      // Nothing beside the turf. Tested a touch inwards, because many areas end exactly on its edge.
      on[i] = P.inAny(course.fairway, x - Math.sign(cx) * 2, y - Math.sign(cy) * 2) && (!ramp || tilts(x, y)) ? 1 : 0
      uv.setXY(i, cx * v[0] + cy * v[1], -cx * v[1] + cy * v[0]) // along, across
    }
    g.setAttribute('aOn', new THREE.BufferAttribute(on, 1))
    const across = Math.abs(v[0]) > 0.5 ? y1 - y0 : x1 - x0, along = Math.abs(v[0]) > 0.5 ? x1 - x0 : y1 - y0
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2,
      uniforms: { uTime: shared.uTime, uColor: { value: new THREE.Color(color) }, uA: { value: new THREE.Vector4(speed, size, gap, strength) }, uB: { value: new THREE.Vector2(across / Math.max(1, Math.round(across / Math.max(gap * 1.15, size * 3))), along / 2) } },
      vertexShader: 'attribute float aOn; varying float vOn; varying vec2 vQ; void main() { vQ = uv; vOn = aOn; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }',
      fragmentShader: /* glsl */`
        varying vec2 vQ; varying float vOn; uniform float uTime; uniform vec3 uColor; uniform vec4 uA; uniform vec2 uB;
        float seg( vec2 p, vec2 a, vec2 b ) { vec2 d = b - a; return length( p - a - d * clamp( dot( p - a, d ) / dot( d, d ), 0.0, 1.0 ) ); }
        void main() {
          float s = uA.y;
          vec2 p = vec2( mod( vQ.x - uTime * uA.x, uA.z ) - uA.z * 0.5, mod( vQ.y + ROWS, uB.x ) - uB.x * 0.5 );
          float d = min( seg( p, vec2( - s * 0.5, - s ), vec2( s * 0.5, 0.0 ) ), seg( p, vec2( - s * 0.5, s ), vec2( s * 0.5, 0.0 ) ) );
          float w = fwidth( d );
          float a = smoothstep( s * 0.21 + w, s * 0.21 - w, d ) * smoothstep( uB.y, uB.y - 14.0, abs( vQ.x ) ) * smoothstep( 0.4, 0.95, vOn );
          gl_FragColor = vec4( uColor, a * uA.w );
        }`.replace('ROWS', (across / 2).toFixed(2)),
    }))
    m.renderOrder = 2
    m.name = 'arrows'
    out.add(m)
  }
  // Where a pinball table pulls hard, its arrows race.
  const calm = { speed: 26, color: '#ffffff', size: 11, gap: 46, up: 1, strength: 0.42 }, wild = { ...calm, speed: 150, size: 16, gap: 52, strength: 0.85 }
  const mid = a => [0, 1].map(i => { const q = a.map(p => p[i]); return (Math.min(...q) + Math.max(...q)) / 2 })
  const pull = a => (course.def.pinball && course.boosts.some(b => b.hidden && P.inPoly(b.area, ...mid(a))) ? wild : calm)
  for (const l of course.levels) if (l.to != null) {
    // Only as much of the ramp as lies on the fairway.
    const f = course.fairway.flat(), clip = i => { const q = f.map(p => p[i]), lo = Math.min(...q), hi = Math.max(...q); return v => Math.max(lo, Math.min(hi, v)) }
    const cx = clip(0), cy = clip(1), way = l.to > l.z ? -1 : 1
    const area = l.area.map(p => [cx(p[0]), cy(p[1])])
    add(area, l.v.map(c => c * way), { ...pull(area), ramp: true })
  }
  for (const s of course.slopes) add(s.area, s.v, pull(s.area))
  for (const s of course.boosts) if (s.arrows) add(s.area, s.v, wild)
  if (boosts) for (const s of course.boosts) if (!s.hidden) add(s.area, s.v, { speed: 130, color: '#fff27a', size: 15, gap: 34, up: 1.6, strength: 0.9 })
  if (belts) for (const s of course.belts) add(s.area, s.v, { speed: s.speed, color: '#ffe9c9', size: 16, gap: 60, up: 1, strength: 0.8 })
  return out
}
