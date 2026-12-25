import test from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { HALF, RADIUS, moveSprinkle } from '../src/view/sprinkles.js'

let seed = 7
const rnd = (a, b) => { seed = (seed * 16807) % 2147483647; return a + (seed / 2147483647) * (b - a) }

/** Shoots n sprinkles like the confetti does and lets them come down. */
function shoot(ground, n = 260, dt = 1 / 60) {
  const all = []
  for (let i = 0; i < n; i++) {
    const a = rnd(0, 6.283), flat = rnd(0.15, 2.3)
    const o = {
      p: new THREE.Vector3(0, ground(0, 0), 0), v: new THREE.Vector3(Math.cos(a) * flat, rnd(1.8, 5.2), Math.sin(a) * flat),
      q: new THREE.Quaternion().setFromEuler(new THREE.Euler(rnd(0, 6), rnd(0, 6), rnd(0, 6))),
      spin: new THREE.Vector3(rnd(-9, 9), rnd(-9, 9), rnd(-9, 9)), size: rnd(0.7, 1.15), g: 4.6, drag: 0.9, bounce: 0.25,
    }
    for (let t = 0; t < 4; t += dt) moveSprinkle(o, dt, ground)
    all.push(o)
  }
  return all
}

/** How deep the sprinkle is in the ground, at the worst of five places along it. */
function depth(o, ground) {
  const a = new THREE.Vector3(0, 1, 0).applyQuaternion(o.q)
  return Math.max(...[-1, -0.5, 0, 0.5, 1].map(k => ground(o.p.x + a.x * HALF * k * o.size, o.p.z + a.z * HALF * k * o.size) - (o.p.y + a.y * HALF * k * o.size - RADIUS * o.size)))
}

const grounds = {
  'flat turf': () => 0,
  'a slope': x => x * 0.25,
  'a mound': (x, z) => 0.3 * Math.exp(-((x - 0.6) ** 2 + z * z) * 4),
  'a cake with a rail, on a table': (x, z) => { const d = Math.max(Math.abs(x), Math.abs(z)); return d < 0.7 ? 0 : d < 0.85 ? 0.12 : -1.6 },
}

for (const [name, ground] of Object.entries(grounds)) for (const dt of [1 / 60, 1 / 20]) {
  test(`sprinkles come to lie on ${name}, ${Math.round(1 / dt)} fps`, () => {
    const all = shoot(ground, 260, dt)
    const deep = all.filter(o => depth(o, ground) > 0.012), up = all.filter(o => !o.lying)
    assert.equal(deep.length, 0, `${deep.length} in the ground, worst ${Math.max(...all.map(o => depth(o, ground))).toFixed(3)}`)
    // One or two may just be slipping off an edge.
    assert.ok(up.length <= 4, `${up.length} still moving after 4 seconds`)
  })
}
