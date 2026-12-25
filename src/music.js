/*
 * Quiet background music, one tune per world, played by synthesised instruments. Nothing to download. The game has the
 * candy arcade band: a rounded square wave over quick broken chords, like an old handheld game with the volume down.
 *
 * It is written to be ignored: slow, soft at the top, and the melody rests about half of the time. All three tunes
 * keep to C, F and G major so the winning jingles in sound.js never clash with them.
 *
 * Other bands can play the same tunes, see BANDS and designs/music.html.
 *
 * A tune is 8-bar parts. Melody: `note:beats`, `-` rests. Chords: one or two per bar.
 */
const TUNES = [
  { // Lollipop Lawn: a music box out in the sun
    bpm: 88, lead: 'box', swing: 0.1, pluck: 0.8,
    A: {
      chords: 'C Am F G C Em F/G C',
      tune: 'E5:.5 G5:.5 A5:1 G5:2 | E5:.5 G5:.5 C5:1 E5:2 | F5:.5 A5:.5 C6:1 A5:2 | G5:1 D5:1 -:2 | E5:.5 G5:.5 A5:1 G5:1 E5:1 | B4:.5 D5:.5 G5:1 E5:2 | F5:1 E5:.5 D5:.5 D5:1 B4:1 | C5:3 -:1',
    },
    B: {
      chords: 'F Em Dm7 C F Em Dm7/G C',
      tune: 'A5:1.5 G5:.5 F5:1 C5:1 | G5:1.5 F5:.5 E5:2 | F5:1.5 E5:.5 D5:1 A4:1 | E5:3 -:1 | A5:1 C6:1 A5:1 F5:1 | G5:1 B5:1 G5:2 | F5:1 D5:1 B4:1 D5:1 | C5:3 -:1',
    },
  },
  { // The Chocolate Works: an electric piano, after hours
    bpm: 72, lead: 'keys', swing: 0.16, pluck: 0.6,
    A: {
      chords: 'Fmaj7 Dm7 Gm7 C7 Fmaj7 Am7 Bbmaj7/C7 Fmaj7',
      tune: 'A4:1 C5:.5 E5:.5 C5:2 | D5:1 C5:.5 A4:.5 F4:2 | Bb4:1 D5:.5 F5:.5 D5:2 | C5:1 Bb4:.5 G4:.5 E4:2 | A4:1 C5:.5 E5:.5 G5:2 | E5:1 D5:.5 C5:.5 A4:2 | D5:1 F5:1 E5:1 C5:1 | A4:3 -:1',
    },
    B: {
      chords: 'Bbmaj7 Am7 Gm7 Fmaj7 Bbmaj7 Am7 Gm7/C7 F',
      tune: 'D5:1.5 C5:.5 Bb4:2 | C5:1.5 Bb4:.5 A4:2 | Bb4:1 A4:.5 G4:.5 D5:2 | C5:3 -:1 | F5:1.5 D5:.5 Bb4:2 | E5:1.5 C5:.5 A4:2 | G4:1 Bb4:1 D5:1 E5:1 | F5:3 -:1',
    },
  },
  { // Frostbite Pop: bells over the snow
    bpm: 66, lead: 'bell', swing: 0, pluck: 0.5,
    A: {
      chords: 'G C G D Em C Am7/D G',
      tune: 'D5:1 G5:1 B5:2 | G5:1 E5:1 C5:2 | D5:1 G5:1 A5:1 B5:1 | A5:3 -:1 | B5:1 G5:1 E5:2 | G5:1 E5:1 C5:2 | C5:1 E5:1 F#5:1 A5:1 | G5:3 -:1',
    },
    B: {
      chords: 'C D Bm7 Em C D G G',
      tune: 'E5:2 G5:2 | F#5:2 A5:2 | D5:2 F#5:2 | E5:3 -:1 | C6:1 B5:1 G5:2 | A5:1 F#5:1 D5:2 | B4:1 D5:1 G5:2 | -:4',
    },
  },
]
/** The order of the parts; a dot leaves the melody out. */
const FORM = ['A.', 'A', 'B.', 'B', 'A', 'A.', 'B.']

const NAMES = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }
const semitone = s => NAMES[s[0]] + (s[1] === '#' ? 1 : s[1] === 'b' ? -1 : 0)
const midi = s => 12 * (Number(s.at(-1)) + 1) + semitone(s)
const hz = m => 440 * 2 ** ((m - 69) / 12)
const KINDS = { '': [0, 4, 7], m: [0, 3, 7], 7: [0, 4, 7, 10], m7: [0, 3, 7, 10], maj7: [0, 4, 7, 11] }

export function chord(name) {
  const [, root, kind] = /^([A-G][#b]?)(.*)$/.exec(name)
  return { root: semitone(root), notes: KINDS[kind].map(n => semitone(root) + n) }
}

/** Every bar of a tune's part: { chords: [..], melody: [{ at, beats, note }] }, times in beats. */
export function bars(part) {
  const tune = part.tune.split('|')
  return part.chords.split(' ').map((c, i) => {
    let at = 0
    const melody = []
    for (const n of tune[i].trim().split(/\s+/)) {
      const [note, beats] = n.split(':')
      if (note !== '-') melody.push({ at, beats: Number(beats), note: midi(note) })
      at += Number(beats)
    }
    return { chords: c.split('/').map(chord), melody, beats: at }
  })
}

const SCORE = TUNES.map(t => ({ ...t, A: bars(t.A), B: bars(t.B) }))

/** Who can play. bpm: per world; bright: where the top is rounded off; gain evens out how loud they are. */
export const BANDS = {
  toy: { name: 'Toy band', bpm: TUNES.map(t => t.bpm), bright: 3400, gain: 1 },
  ukulele: { name: 'Ukulele', bpm: [104, 90, 82], bright: 4200, gain: 2.2 },
  bossa: { name: 'Bossa lounge', bpm: [104, 92, 84], bright: 3600, gain: 0.95 },
  lofi: { name: 'Lo-fi', bpm: [76, 68, 62], bright: 2000, gain: 1 },
  arcade: { name: 'Candy arcade', bpm: [106, 92, 84], bright: 3000, gain: 1.4 },
}

/** The one the game has. */
export const BAND = 'arcade'

/** One plucked string: a burst of noise going round a loop that dulls it (Karplus and Strong). */
export function pluckedString(rate, f, seconds = 1.5, random = Math.random) {
  const n = Math.max(2, Math.round(rate / f + 0.5)), loop = new Float32Array(n), out = new Float32Array(Math.round(rate * seconds))
  let low = 0
  // A fingertip, not a plectrum.
  for (let i = 0; i < n; i++) { low += (random() * 2 - 1 - low) * 0.45; loop[i] = low }
  const mean = loop.reduce((a, b) => a + b, 0) / n
  for (let i = 0; i < n; i++) loop[i] -= mean
  const keep = 0.5 * 0.001 ** (1 / (f * seconds))
  let top = 0
  for (let i = 0, k = 0; i < out.length; i++) {
    const next = (k + 1) % n
    out[i] = loop[k]
    loop[k] = (loop[k] + loop[next]) * keep
    k = next
    top = Math.max(top, Math.abs(out[i]))
  }
  const fade = rate * 0.05
  for (let i = 0; i < out.length; i++) out[i] *= Math.min(1, (out.length - i) / fade) / top
  // Averaging makes each round half a sample short, and the loop is a whole number of samples: the player makes up for the rest.
  return { samples: out, tune: f / (rate / (n - 0.5)) }
}

/** The four strings of a ukulele for a chord: for each string the chord's nearest note. */
export const strings = notes => [67, 60, 64, 69].map(s => {
  const near = notes.map(k => s + ((((k - s) % 12) + 18) % 12) - 6)
  return near.reduce((a, b) => (Math.abs(b - s) < Math.abs(a - s) ? b : a))
})

/** The band in one audio context: instruments, a little room around them, and one output. */
export function createBand(ac, out, who = BAND) {
  const { bpm, bright, gain: even } = BANDS[who]
  const room = ac.createConvolver()
  const long = 2.2, n = Math.floor(ac.sampleRate * long), b = ac.createBuffer(2, n, ac.sampleRate)
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c)
    let low = 0
    // Noise that dies away, dull rather than hissing.
    for (let i = 0; i < n; i++) { low += (Math.random() * 2 - 1 - low) * 0.25; d[i] = low * (1 - i / n) ** 3 }
  }
  room.buffer = b
  const soft = ac.createBiquadFilter()
  soft.type = 'lowpass'
  soft.frequency.value = bright
  const wet = ac.createGain()
  wet.gain.value = 0.5
  const all = ac.createGain()
  all.gain.value = even
  all.connect(out)
  soft.connect(all)
  soft.connect(room).connect(wet).connect(all)

  /** One struck note: partials [times the pitch, loudness, share of the length]. */
  function strike(t, note, gain, long, partials, attack = 0.005, pan = 0) {
    const f = hz(note), p = ac.createStereoPanner()
    p.pan.value = pan
    p.connect(soft)
    for (const [k, loud, part] of partials) {
      const o = ac.createOscillator(), g = ac.createGain(), end = t + long * part
      o.frequency.value = f * k
      g.gain.setValueAtTime(0.00001, t)
      g.gain.exponentialRampToValueAtTime(gain * loud, t + attack)
      g.gain.exponentialRampToValueAtTime(0.00001, end)
      o.connect(g).connect(p)
      o.start(t)
      o.stop(end + 0.02)
    }
  }

  const play = {
    box: (t, n, v) => strike(t, n + 12, v * 0.5, 1.7, [[1, 1, 1], [3.01, 0.16, 0.35], [5.4, 0.05, 0.15]], 0.004, 0.12),
    keys: (t, n, v) => strike(t, n, v * 0.85, 1.9, [[1, 1, 1], [2, 0.22, 0.6], [4, 0.05, 0.2]], 0.012, 0.1),
    bell: (t, n, v) => strike(t, n + 12, v * 0.42, 2.8, [[1, 1, 1], [2.76, 0.12, 0.4], [5.4, 0.03, 0.2]], 0.006, 0.15),
    pluck: (t, n, v) => strike(t, n, v * 0.3, 0.9, [[1, 1, 1], [2, 0.2, 0.5]], 0.006, -0.22),
    bass: (t, n, v) => strike(t, n, v * 0.75, 1.5, [[1, 1, 1], [2, 0.18, 0.5]], 0.02),
    pad(t, n, v, long) {
      for (const cents of [-5, 5]) {
        const o = ac.createOscillator(), g = ac.createGain()
        o.type = 'triangle'
        o.frequency.value = hz(n)
        o.detune.value = cents
        g.gain.setValueAtTime(0, t)
        g.gain.linearRampToValueAtTime(v * 0.055, t + long * 0.4)
        g.gain.linearRampToValueAtTime(0, t + long * 1.25)
        o.connect(g).connect(soft)
        o.start(t)
        o.stop(t + long * 1.25 + 0.02)
      }
    },
  }

  // ── What only the other bands use ───────────────────────────────────────

  const hissing = ac.createBuffer(1, ac.sampleRate, ac.sampleRate)
  { const d = hissing.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1 }
  /** Shaker, brush, hi-hat. */
  function hiss(t, gain, long, type, freq, attack = 0.004, pan = 0.25) {
    const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(), p = ac.createStereoPanner()
    s.buffer = hissing
    f.type = type
    f.frequency.value = freq
    p.pan.value = pan
    g.gain.setValueAtTime(0, t)
    g.gain.linearRampToValueAtTime(gain, t + attack)
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + long)
    // Past the filter that rounds off the top, or nothing would be left of it.
    s.connect(f).connect(g).connect(p).connect(all)
    s.start(t, Math.random() * 0.5, attack + long + 0.02)
  }
  function kick(t, gain) {
    const o = ac.createOscillator(), g = ac.createGain()
    o.frequency.setValueAtTime(105, t)
    o.frequency.exponentialRampToValueAtTime(46, t + 0.09)
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(gain, t + 0.008)
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.24)
    o.connect(g).connect(soft)
    o.start(t)
    o.stop(t + 0.26)
  }
  const plucked = new Map()
  function string(t, note, gain, long = 1.5, pan = 0) {
    if (!plucked.has(note)) {
      const { samples, tune } = pluckedString(ac.sampleRate, hz(note)), b = ac.createBuffer(1, samples.length, ac.sampleRate)
      b.getChannelData(0).set(samples)
      plucked.set(note, { b, tune })
    }
    const { b, tune } = plucked.get(note), s = ac.createBufferSource(), g = ac.createGain(), p = ac.createStereoPanner()
    s.buffer = b
    s.playbackRate.value = tune
    p.pan.value = pan
    g.gain.setValueAtTime(gain, t)
    g.gain.setTargetAtTime(0, t + long * 0.7, 0.05)
    s.connect(g).connect(p).connect(soft)
    s.start(t)
    s.stop(t + long + 0.2)
  }
  /** A note that is held: whistling, or the square wave of an old game. */
  function sung(t, note, gain, long, { type = 'sine', attack = 0.05, wobble = 5, cutoff = 6000, pan = 0.1 } = {}) {
    const o = ac.createOscillator(), v = ac.createOscillator(), depth = ac.createGain(), f = ac.createBiquadFilter(), g = ac.createGain(), p = ac.createStereoPanner()
    o.type = type
    o.frequency.value = hz(note)
    v.frequency.value = 5.2
    depth.gain.setValueAtTime(0, t)
    depth.gain.linearRampToValueAtTime(wobble, t + Math.min(long, 0.35))
    v.connect(depth).connect(o.detune)
    f.type = 'lowpass'
    f.frequency.value = cutoff
    p.pan.value = pan
    g.gain.setValueAtTime(0, t)
    g.gain.linearRampToValueAtTime(gain, t + attack)
    g.gain.setValueAtTime(gain, t + Math.max(attack, long * 0.8))
    g.gain.linearRampToValueAtTime(0, t + long + 0.06)
    o.connect(f).connect(g).connect(p).connect(soft)
    for (const x of [o, v]) { x.start(t); x.stop(t + long + 0.08) }
  }
  const low = c => 36 + c.root + (c.root < 4 ? 12 : 0)

  /** b: { chords, melody (empty while it rests), odd, world, beat (seconds), t, chordAt(beat), feel() } */
  const arrange = {
    /** Strummed down, down-up, up-down-up, with someone whistling along. */
    ukulele(b) {
      const at = swung(b, 0.12)
      for (const [q, up, v] of [[0, 0, 1], [1, 0, 0.8], [1.5, 1, 0.5], [2.5, 1, 0.6], [3, 0, 0.8], [3.5, 1, 0.5]]) {
        const s = strings(b.chordAt(q).notes)
        if (up) s.reverse()
        s.forEach((n, i) => string(at(q) + i * 0.013, n, 0.13 * v * b.feel(), 0.55, -0.2))
      }
      for (const [q, k] of [[0, 0], [2, b.chords.length > 1 ? 0 : 7]]) string(at(q), low(b.chordAt(q)) + k, 0.42 * b.feel(), 0.9)
      for (let q = 0; q < 4; q += 0.5) hiss(at(q), (q % 1 ? 0.03 : 0.016) * b.feel(), 0.05, 'highpass', 6500, 0.012)
      for (const m of b.melody) sung(at(m.at), m.note, 0.13 * b.feel(), m.beats * b.beat * 0.85, { wobble: 14 })
    },
    /** A nylon guitar a little ahead of the beat, a vibraphone, a shaker and a stick on the rim. */
    bossa(b) {
      const at = swung(b, 0)
      for (const q of b.odd ? [0.5, 1.5, 3] : [0, 1.5, 2.5]) {
        const c = b.chordAt(q)
        c.notes.slice(-3).forEach((k, i) => string(at(q) + i * 0.006, 48 + k + (k < 5 ? 12 : 0), 0.24 * b.feel(), 0.75, -0.2))
      }
      for (const [q, k, v] of [[0, 0, 1], [1.5, 7, 0.55], [2, b.chords.length > 1 ? 0 : 7, 0.9], [3.5, 0, 0.5]]) play.bass(at(q), low(b.chordAt(q)) + k, v * b.feel())
      for (let q = 0; q < 4; q += 0.5) hiss(at(q), (q % 1 ? 0.028 : 0.018) * b.feel(), 0.045, 'highpass', 6000, 0.014)
      for (const q of b.odd ? [1, 2] : [0, 1.5, 3]) strike(at(q), 92, 0.045 * b.feel(), 0.05, [[1, 1, 1], [1.62, 0.6, 0.6]], 0.001, 0.3)
      for (const m of b.melody) strike(at(m.at), m.note, 0.4 * b.feel(), 1.9, [[1, 1, 1], [4, 0.1, 0.25]], 0.004, 0.15)
    },
    /** Slow and lazy: dull electric piano, soft drums that drag their feet. */
    lofi(b) {
      const at = swung(b, 0.17)
      const spread = c => {
        // Sevenths on every chord, that is half of the mood.
        if (c.notes.length > 3) return c.notes
        const minor = c.notes[1] - c.notes[0] === 3, fifth = c.root === [7, 0, 2][b.world]
        return [...c.notes, c.root + (minor || fifth ? 10 : 11)]
      }
      for (const [q, v, long] of b.chords.length > 1 ? [[0, 1, 1.4], [2, 0.9, 1.4]] : [[0, 1, 2.2], [2.5, 0.6, 1.2]]) {
        for (const k of spread(b.chordAt(q))) strike(at(q) + Math.random() * 0.02, 48 + k + (k < 4 ? 12 : 0), 0.2 * v * b.feel(), long * b.beat * 1.3, [[1, 1, 1], [2, 0.25, 0.6], [3, 0.06, 0.3]], 0.014, -0.15)
      }
      for (const [q, v] of [[0, 1], [2.5, 0.6]]) { play.bass(at(q), low(b.chordAt(q)), v * b.feel()); kick(at(q), 0.5 * v) }
      for (const q of [1, 3]) hiss(at(q) + 0.012, 0.075 * b.feel(), 0.13, 'bandpass', 1700, 0.003, 0)
      for (let q = 0; q < 4; q += 0.5) hiss(at(q), (q % 1 ? 0.012 : 0.02) * b.feel(), 0.03, 'highpass', 7000)
      for (const m of b.melody) play.keys(at(m.at) + 0.02, m.note - (b.world === 1 ? 0 : 12), 0.75 * b.feel())
    },
    /** An old handheld game with the volume down: a rounded square wave over quick broken chords. */
    arcade(b) {
      const at = swung(b, 0)
      for (let q = 0; q < 4; q += 0.5) {
        const c = b.chordAt(q), k = [0, 1, 2, 1, 0, 2, 1, 2][q * 2]
        sung(at(q), 60 + c.notes[k], 0.075 * b.feel(), b.beat * 0.3, { type: 'triangle', attack: 0.005, wobble: 0, pan: -0.25 })
        sung(at(q), low(c) + (q % 1 ? 12 : 0), q % 1 ? 0.11 : 0.24, b.beat * 0.32, { type: 'triangle', attack: 0.006, wobble: 0, cutoff: 900, pan: 0 })
      }
      for (const q of [0, 2]) kick(at(q), 0.32)
      for (const q of [1, 3]) hiss(at(q), 0.035, 0.06, 'bandpass', 3200, 0.002, 0)
      for (const m of b.melody) sung(at(m.at), m.note, 0.085 * b.feel(), m.beats * b.beat * 0.75, { type: 'square', attack: 0.008, wobble: 9, cutoff: 2400 })
    },
  }
  /** Off-beats that come late, and hands that are never quite exact. */
  const swung = (b, late) => q => b.t + (q + (q % 1 >= 0.5 ? late : 0)) * b.beat + Math.random() * 0.008

  return {
    /** Write bar number `n` of a tune into the calendar, starting at time t. Returns how long it lasts. */
    bar(which, n, t) {
      const s = SCORE[which], beat = 60 / bpm[which]
      const part = FORM[Math.floor(n / 8) % FORM.length], bar = s[part[0]][n % 8]
      const sings = part.length === 1
      if (arrange[who]) {
        arrange[who]({ chords: bar.chords, melody: sings ? bar.melody : [], odd: n % 2 === 1, world: which, beat, t, chordAt: q => bar.chords[Math.floor(q * bar.chords.length / 4)], feel: () => 0.88 + Math.random() * 0.24 })
        return 4 * beat
      }
      // Off-beats come a little late, and nobody plays like a machine.
      const when = at => t + (at + (at % 1 >= 0.5 ? s.swing : 0)) * beat + Math.random() * 0.012
      const feel = () => 0.85 + Math.random() * 0.3
      bar.chords.forEach((c, i) => {
        const from = (i * 4) / bar.chords.length, beats = 4 / bar.chords.length
        for (const k of c.notes) play.pad(t + from * beat, 48 + k + (k < 4 ? 12 : 0), 1, beats * beat)
        play.bass(when(from), 36 + c.root + (c.root < 4 ? 12 : 0), feel())
        if (beats === 4 && n % 2) play.bass(when(2.5), 36 + c.root + 7, 0.5 * feel())
        for (let q = 0; q < beats; q++) {
          // A broken chord, up and back, with holes in it.
          if (Math.random() < 0.12) continue
          const step = [0, 1, 2, 1][(q + from) % 4]
          play.pluck(when(from + q + 0.5), 60 + c.notes[Math.min(step + (c.notes.length > 3 ? 1 : 0), c.notes.length - 1)], s.pluck * feel())
        }
      })
      if (sings) for (const m of bar.melody) play[s.lead](when(m.at), m.note, (m.beats < 1 ? 0.75 : 0.95) * feel())
      return 4 * beat
    },
  }
}

/** How loud the band is beside the effects. */
export const LEVEL = 0.32
const AHEAD = 1.6 // seconds written in advance, so a busy moment in the game is never heard

/** ac: audio context, out: where to play. */
export function createMusic(ac, out, who = BAND) {
  if (!BANDS[who]) who = BAND
  const duck = ac.createGain()
  duck.connect(out)
  let now = null // { which, fader, band, bar, next }
  let on = false, wanted = null, timer = 0

  function stop(seconds) {
    if (!now) return
    const { fader } = now, t = ac.currentTime
    fader.gain.cancelScheduledValues(t)
    fader.gain.setTargetAtTime(0, t, seconds / 4)
    setTimeout(() => fader.disconnect(), seconds * 1000 + 400)
    now = null
    clearInterval(timer)
  }

  function start(which) {
    const fader = ac.createGain(), t = ac.currentTime
    fader.gain.setValueAtTime(0, t)
    fader.gain.linearRampToValueAtTime(LEVEL, t + 3)
    fader.connect(duck)
    now = { which, who, fader, band: createBand(ac, fader, who), bar: 0, next: t + 0.4 }
    const write = () => {
      // After a long pause go on from here instead of catching up.
      if (now.next < ac.currentTime) now.next = ac.currentTime + 0.1
      while (now.next < ac.currentTime + AHEAD) { now.next += now.band.bar(now.which, now.bar, now.next); now.bar++ }
    }
    write()
    timer = setInterval(write, 300)
  }

  function settle() {
    const which = on && !document.hidden ? wanted : null
    if ((now?.which === which && now?.who === who) || (!now && which == null)) return
    stop(1.4)
    if (which != null) start(which)
  }
  document.addEventListener('visibilitychange', settle)

  return {
    /** Which world's tune; the same one simply goes on. */
    world(w) { wanted = w; settle() },
    setOn(v) { on = v; settle() },
    /** Another band takes over. */
    band(name) { who = BANDS[name] ? name : BAND; settle() },
    /** Step back for a jingle. */
    hush(seconds) {
      const t = ac.currentTime
      duck.gain.cancelScheduledValues(t)
      duck.gain.setTargetAtTime(0.25, t, 0.05)
      duck.gain.setTargetAtTime(1, t + seconds, 0.5)
    },
    get playing() { return now?.which ?? null },
    get who() { return now?.who ?? null },
  }
}
