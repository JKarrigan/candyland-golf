import '@fontsource/titan-one/latin-400.css'
import '@fontsource/baloo-2/latin-600.css'
import '@fontsource/baloo-2/latin-800.css'
import './style.css'
import { createStage } from './view/stage.js'
import { createGame } from './game.js'
import { createLoader } from './loader.js'
import { sound } from './sound.js'
import { $ } from './ui.js'

const loader = createLoader()
const view = createStage($('board'), loader)
const game = createGame(view, loader)

let prev = performance.now()
function frame(now) {
  requestAnimationFrame(frame)
  const ms = now - prev
  prev = now
  view.watch(ms)
  const dt = Math.min(0.05, ms / 1000)
  game.advance(dt)
  game.draw(dt)
}

addEventListener('resize', () => game.resize())
const wanted = Number(new URLSearchParams(location.search).get('hole'))
Promise.resolve(wanted ? game.practise(wanted - 1) : game.showMenu()).then(() => {
  document.body.classList.add('ready')
  requestAnimationFrame(frame)
})

// For the browser console and play-testing. In a hidden tab requestAnimationFrame hardly runs, so step by hand:
//   await CandylandGolf.practise(5); CandylandGolf.setAim(0, .5); CandylandGolf.shoot(); CandylandGolf.advance(2); CandylandGolf.draw()
globalThis.CandylandGolf = {
  practise: i => game.practise(i),
  menu: () => game.showMenu(),
  setAim: (angle, power) => game.setAim(angle, power),
  shoot: () => game.shoot(),
  /** Run the game for a while; in small steps, so the camera and particles keep up. */
  advance(seconds) { for (let left = seconds; left > 1e-6; left -= 1 / 60) { const dt = Math.min(left, 1 / 60); game.advance(dt); game.pose(dt) } },
  draw: (dt = 0) => game.draw(dt),
  camera: {
    orbit: (yaw, pitch = 0) => view.orbit(yaw / 3.2, pitch / 2.2),
    zoom: k => view.zoom(k),
    overhead: (on = !view.overhead) => { if (on !== view.overhead) game.toggleOverhead() },
    skipIntro: () => view.skipIntro(),
    rig: view.rig,
  },
  quality: q => game.setQuality(q),
  get stats() {
    return { ...view.stats, quality: view.quality, size: [view.post.target.width, view.post.target.height], megabytes: +(view.assets.bytes / 1e6).toFixed(2), missing: [...view.assets.missing], standin: view.hole?.standin }
  },
  /** Average time to draw a frame, waiting for the graphics card each time. */
  bench(n = 40) {
    const gl = view.renderer.getContext(), px = new Uint8Array(4)
    const once = () => { game.draw(1 / 60); view.renderer.setRenderTarget(null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px) }
    once()
    const t = performance.now()
    for (let i = 0; i < n; i++) once()
    return +((performance.now() - t) / n).toFixed(2)
  },
  view, game,
  get sim() { return game.sim },
  get phase() { return game.phase },
  /** Which world's tune is playing, or null. */
  get music() { return sound.music },
}
