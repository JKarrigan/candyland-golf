/* Candyland Golf: every sound is synthesised, so there are no audio files to load. */
import { createMusic } from './music.js'
import { clack, rolling } from './plastic.js'

let ac = null
let out = null
let muted = false
let noiseBuf = null
let music = null
let tune = { on: true, world: null, band: undefined }
let taps = null // the pipe's plastic: a few taps, and a ball rolling

/** Browsers only allow sound after a click or key press, so this runs on the first one. */
function unlock() {
  if (!ac) {
    const AC = globalThis.AudioContext || globalThis.webkitAudioContext
    if (!AC) return
    ac = new AC()
    out = ac.createGain()
    out.gain.value = muted ? 0 : 0.55
    out.connect(ac.destination)
    noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate)
    const d = noiseBuf.getChannelData(0)
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
    const keep = a => { const b = ac.createBuffer(1, a.length, ac.sampleRate); b.getChannelData(0).set(a); return b }
    taps = { one: Array.from({ length: 5 }, () => keep(clack(ac.sampleRate))), roll: keep(rolling(ac.sampleRate)) }
    music = createMusic(ac, out, tune.band)
    music.world(tune.world)
    music.setOn(tune.on && !muted)
  }
  if (ac.state === 'suspended') ac.resume()
}

function tone(f0, f1, dur, { type = 'sine', gain = 0.3, at = 0 } = {}) {
  if (!ac || muted) return
  const t = ac.currentTime + at
  const o = ac.createOscillator(), g = ac.createGain()
  o.type = type
  o.frequency.setValueAtTime(f0, t)
  o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur)
  g.gain.setValueAtTime(0.0001, t)
  g.gain.exponentialRampToValueAtTime(gain, t + 0.006)
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
  o.connect(g).connect(out)
  o.start(t)
  o.stop(t + dur + 0.02)
}

/** `hold`: it stays as loud until near the end instead of dying away. */
function noise(dur, freq, { gain = 0.3, at = 0, q = 1, to = freq, hold = false } = {}) {
  if (!ac || muted) return
  const t = ac.currentTime + at
  const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain()
  s.buffer = noiseBuf
  f.type = 'bandpass'
  f.Q.value = q
  f.frequency.setValueAtTime(freq, t)
  f.frequency.exponentialRampToValueAtTime(to, t + dur)
  g.gain.setValueAtTime(gain, t)
  if (hold) g.gain.setValueAtTime(gain, t + dur * 0.85)
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
  s.connect(f).connect(g).connect(out)
  s.start(t, Math.random() * Math.min(0.5, Math.max(0, 1 - dur)), dur)
}

const loud = v => Math.min(1, v / 500)

/** Something hard struck: a click, and a few notes that die away at their own pace. Never twice quite the same. */
function knock(f, gain, notes, click = 0, clickAt = 3000) {
  const k = 0.96 + Math.random() * 0.08
  for (const [ratio, part, dur] of notes) tone(f * k * ratio, f * k * ratio * 0.94, dur, { gain: gain * part })
  if (click) noise(0.016, clickAt * k, { gain: gain * click, q: 0.7 })
}
/** The ball taps the plastic of a pipe. `inside`: heard through the wall, so duller. */
function plastic(gain, { rate = 1, inside = false, at = 0 } = {}) {
  if (!ac || muted) return
  const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain()
  s.buffer = taps.one[Math.floor(Math.random() * taps.one.length)]
  s.playbackRate.value = rate * (0.95 + Math.random() * 0.1)
  f.type = 'lowpass'
  f.frequency.value = inside ? 2200 : 7000
  g.gain.value = gain * 0.6
  s.connect(f).connect(g).connect(out)
  s.start(ac.currentTime + at)
}
// How a cup rings: [times the lowest note, how strong, seconds].
const CUP = [[1, 1, 0.13], [2.32, 0.5, 0.085], [4.1, 0.24, 0.045]]

const WOOD = [[1, 1, 0.1], [2.7, 0.35, 0.05], [5.1, 0.14, 0.025]]
const GRANITE = [[1, 1, 0.16], [2.76, 0.42, 0.1], [5.4, 0.16, 0.04]]

/** Old wood under load: a row of tiny ticks whose pitch wanders. */
function creak(f, dur, gain, at = 0) {
  const n = Math.round(dur * 42)
  for (let i = 0; i < n; i++) {
    const k = i / n, p = f * (1 + 0.35 * Math.sin(k * 5 + f)) * (0.97 + Math.random() * 0.06)
    tone(p, p * 0.82, 0.02, { type: 'triangle', gain: gain * Math.sin(Math.PI * (k * 0.9 + 0.05)), at: at + k * dur })
  }
}
/** One soft note of a wooden pipe. */
function flute(f, dur, at) {
  tone(f, f * 0.99, dur, { gain: 0.055, at })
  tone(f * 2, f * 1.98, dur * 0.7, { gain: 0.012, at })
  noise(0.05, f * 3, { gain: 0.014, at })
}
/** Toot toot. A train that keeps pushing the ball does not keep tooting. */
let tooted = -9
function toot() {
  if (ac.currentTime - tooted < 1.6) return
  tooted = ac.currentTime
  for (const [at, dur] of [[0.06, 0.15], [0.28, 0.32]]) for (const f of [587, 740]) tone(f, f * 0.985, dur, { type: 'triangle', gain: 0.075, at })
}

/** The sound of a rolling ball, which goes on until told otherwise. In a pipe it is clearer the nearer it is to the end. */
const ROLLS = { cup: { f: 760, up: 700, q: 1.6, gain: 0.36 } }
let rumble = null
let pipe = null
let turns = 0
function roll(kind, level = 0) {
  rollPipe(kind === 'pipe' ? level : 0)
  if (kind === 'pipe') kind = null
  if (!ac || (!kind && !rumble?.on)) return
  if (!rumble) {
    const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain()
    s.buffer = noiseBuf
    s.loop = true
    f.type = 'bandpass'
    g.gain.value = 0
    s.connect(f).connect(g).connect(out)
    s.start()
    rumble = { f, g, on: false }
  }
  const r = ROLLS[kind], t = ac.currentTime
  rumble.on = !!kind
  if (!r) return rumble.g.gain.setTargetAtTime(0, t, 0.03)
  // It swells once a turn, as no ball is perfectly round.
  turns += 0.12 + 0.35 * level
  rumble.f.Q.value = r.q
  rumble.f.frequency.setTargetAtTime(r.f + r.up * level, t, 0.03)
  rumble.g.gain.setTargetAtTime(r.gain * level * (0.8 + 0.2 * Math.sin(turns)), t, 0.025)
}
function rollPipe(level) {
  if (!ac || (!level && !pipe?.on)) return
  if (!pipe) {
    const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain()
    s.buffer = taps.roll
    s.loop = true
    f.type = 'lowpass'
    g.gain.value = 0
    s.connect(f).connect(g).connect(out)
    s.start()
    pipe = { s, f, g, on: false }
  }
  const t = ac.currentTime
  pipe.on = !!level
  if (!level) return pipe.g.gain.setTargetAtTime(0, t, 0.02)
  pipe.s.playbackRate.setTargetAtTime(0.94 + 0.12 * level, t, 0.05)
  pipe.f.frequency.setTargetAtTime(900 + 4200 * level ** 2, t, 0.03)
  pipe.g.gain.setTargetAtTime(0.4 * level, t, 0.02)
}
const jingle = (notes, gap, o) => notes.forEach((n, i) => tone(n, n, 0.26, { type: 'triangle', gain: 0.24, ...o, at: i * gap }))

const play = {
  putt: p => { tone(900, 420, 0.07, { type: 'triangle', gain: 0.2 + 0.3 * p }); noise(0.03, 2600, { gain: 0.25 }) },
  wall: v => tone(330, 190, 0.07, { type: 'triangle', gain: 0.06 + 0.24 * loud(v) }),
  wood: v => { tone(230, 120, 0.1, { type: 'square', gain: 0.04 + 0.1 * loud(v) }); noise(0.04, 900, { gain: 0.15 }) },
  bumper: () => tone(260, 760, 0.17, { gain: 0.34 }),
  splash: () => { noise(0.5, 1300, { gain: 0.5, to: 300 }); tone(420, 130, 0.3, { gain: 0.2, at: 0.05 }) },
  lost: () => tone(520, 110, 0.5, { type: 'triangle', gain: 0.25 }),
  jump: () => tone(260, 640, 0.28, { gain: 0.2 }),
  land: v => { tone(170, 80, 0.1, { gain: 0.1 + 0.2 * loud(v) }) },
  // A tunnel: over the soft rope, then nothing but the ball against the plastic, down, along (see roll) and out.
  rope: v => { tone(210, 130, 0.06, { type: 'triangle', gain: 0.06 + 0.16 * loud(v) }); noise(0.03, 700, { gain: 0.08 }) },
  shaft: v => plastic(0.12 + 0.6 * loud(v * 1.3), { rate: 0.9 }),
  tubeIn: () => plastic(0.5, { rate: 0.85 }),
  // At a bend it hits one side, then the other.
  tubeKnock: v => { plastic(0.4 + 0.4 * loud(v), { inside: true }); plastic(0.2 + 0.2 * loud(v), { rate: 1.08, inside: true, at: 0.055 }) },
  tubeOut: v => plastic(0.4 + 0.3 * loud(v), { rate: 1.05 }),
  // The cup: a tick off the rim, hollow knocks off the wall and floor that quicken and fade as the ball comes to rest.
  lip: v => { tone(1150, 780, 0.05, { type: 'triangle', gain: 0.08 + 0.22 * loud(v) }); noise(0.02, 3200, { gain: 0.12 }) },
  rattle: v => knock(640, 0.03 + 0.3 * loud(v * 1.7), CUP, 0.6),
  cupFloor: v => { knock(430, 0.04 + 0.34 * loud(v * 1.2), CUP, 0.5, 2200); if (v > 150) tone(170, 90, 0.09, { gain: 0.24 * loud(v) }) },
  lipOut: () => tone(480, 350, 0.16, { gain: 0.12, at: 0.03 }),
  sunk: () => { tone(300, 125, 0.16, { gain: 0.36 }); tone(660, 660, 0.12, { gain: 0.07, at: 0.05 }) },
  spring: () => { tone(150, 620, 0.2, { gain: 0.34 }); tone(620, 380, 0.16, { gain: 0.16, at: 0.18 }) },
  loopIn: () => { noise(0.75, 500, { gain: 0.16, to: 1900, q: 0.8 }); tone(240, 720, 0.6, { gain: 0.1 }) },
  loopDrop: () => tone(640, 150, 0.45, { type: 'triangle', gain: 0.22 }),
  // Windmill: a wooden clack, and the blades creak.
  sail: v => { knock(250, 0.12 + 0.16 * loud(v), WOOD, 0.8, 1500); creak(330, 0.32, 0.045, 0.05) },
  ledge: () => tone(430, 230, 0.2, { gain: 0.1 }),
  // Water wheel: the ball plops into a wet bucket, wood takes the weight; on top it is tipped out.
  liftIn: () => { knock(210, 0.2, WOOD, 0.5, 1000); noise(0.3, 1500, { gain: 0.2, to: 500 }); tone(360, 190, 0.16, { gain: 0.14, at: 0.04 }); creak(240, 0.75, 0.05, 0.22) },
  liftOut: () => { creak(300, 0.3, 0.05); knock(260, 0.15, WOOD, 0.5, 1200); noise(0.2, 1900, { gain: 0.1, to: 900, at: 0.05 }) },
  // The bump, and two notes like a wooden toy whistle.
  train: v => { knock(190, 0.14 + 0.14 * loud(v), WOOD, 0.6, 1100); toot() },
  stone: v => { knock(520, 0.1 + 0.34 * loud(v * 1.4), GRANITE, 0.5, 2400); tone(150, 90, 0.1, { gain: 0.05 + 0.2 * loud(v) }) },
  bridge: () => { for (let i = 0; i < 9; i++) noise(0.03, 2300 + Math.random() * 1500, { gain: 0.06 + 0.03 * Math.random(), q: 5, at: i * 0.062 }); creak(170, 0.5, 0.05, 0.06) },
  // Cannon: into the basket, a second of fuse, and a big round boom with nothing sharp in it.
  cannonIn: () => { knock(230, 0.2, WOOD, 0.5, 900); noise(0.95, 5200, { gain: 0.09, q: 0.7, to: 7600, at: 0.08, hold: true }) },
  cannonFire: () => { tone(150, 38, 0.55, { gain: 0.62 }); tone(260, 60, 0.22, { type: 'triangle', gain: 0.24 }); noise(0.5, 420, { gain: 0.5, q: 0.6, to: 110 }); noise(0.7, 2600, { gain: 0.07, to: 900, at: 0.09 }) },
  gulp: () => { tone(170, 330, 0.1, { gain: 0.3 }); tone(300, 105, 0.2, { gain: 0.3, at: 0.1 }) },
  spit: () => { tone(120, 330, 0.09, { gain: 0.34 }); tone(520, 180, 0.2, { gain: 0.26, at: 0.07 }); noise(0.3, 900, { gain: 0.22, q: 0.7, to: 260, at: 0.06 }) },
  burp: () => { for (let i = 0; i < 6; i++) tone(150 - i * 7, 104 - i * 5, 0.06, { type: 'triangle', gain: 0.17 - i * 0.018, at: i * 0.042 }); tone(210, 420, 0.08, { gain: 0.12, at: 0.26 }) },
  cuckoo: () => { flute(622, 0.17, 0); flute(494, 0.3, 0.27) },
  charge: p => tone(300 + 520 * p, 320 + 560 * p, 0.05, { gain: 0.035 + 0.05 * p }),
  full: () => tone(1040, 1240, 0.13, { type: 'triangle', gain: 0.13 }),
  good: () => jingle([523, 659, 784], 0.09, { at: 0 }),
  ace: () => jingle([523, 659, 784, 1047, 784, 1047, 1319], 0.1),
  meh: () => jingle([392, 330], 0.15),
  click: () => tone(620, 760, 0.05, { gain: 0.14 }),
}

/** Tunes of their own, for which the music steps back this many seconds. */
const JINGLES = { good: 0.7, ace: 1.3, meh: 0.6 }

const last = {}

export const sound = {
  unlock, roll,
  play(name, v = 0) {
    if (!ac || !play[name]) return
    // A ball that chatters against a wall is one sound, not twenty.
    if (ac.currentTime - (last[name] ?? -1) < 0.018) return
    last[name] = ac.currentTime
    if (JINGLES[name]) music.hush(JINGLES[name])
    play[name](v)
  },
  setMuted(m) { muted = m; if (out) out.gain.value = m ? 0 : 0.55; music?.setOn(tune.on && !m) },
  /** The background music: on or off, and which world's tune. It starts with the first click or key. */
  setMusic(on) { tune.on = on; music?.setOn(on && !muted) },
  /** Which band plays it, see BANDS in music.js. */
  setBand(name) { tune.band = name; music?.band(name) },
  setWorld(w) { tune.world = w; music?.world(w) },
  get music() { return music?.playing ?? null },
  get band() { return music?.who ?? null },
}
