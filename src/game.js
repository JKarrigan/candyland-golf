/* The round: turns, scoring, menus and saving. The same rules as the 2D game. */
import { P, HOLES, COURSES, WORLDS } from './game/index.js'
import { sound as S } from './sound.js'
import { createInput } from './input.js'
import { isRecord, shelve } from './save.js'
import { $, shout, banner, hush, letters, openCard, holeGrid, scoreName, total } from './ui.js'

/** Colours for the ball. No green: it would get lost on the grass. */
export const COLORS = { '#ffffff': 'Marshmallow', '#ff7ac0': 'Bubblegum', '#ffe14d': 'Lemon', '#7ad7ff': 'Blueberry', '#f2354f': 'Cherry', '#ff9130': 'Orange', '#a86bff': 'Grape', '#46324f': 'Licorice' }
const MAX_PLAYERS = 4
const MAX_STROKES = 10
// The game's first name: changing it would lose everybody's scores.
const SAVE_KEY = 'gumdrop-golf-3d.v1'
const MENU_HOLE = 5
/** Holding builds power for this many seconds, up to full. */
const CHARGE = 1.25
/** Nobody waits longer than this for curling stones to come to rest. */
const PATIENCE = 6
const COARSE = matchMedia('(pointer: coarse)').matches

/** One colour each: keep what was chosen, and give the others the first ones left. */
export function ballColors(chosen, players) {
  const out = []
  for (let i = 0; i < players; i++) {
    const c = chosen?.[i]
    out.push(COLORS[c] && !out.includes(c) ? c : null)
  }
  return out.map((c, i) => c || (out[i] = Object.keys(COLORS).find(k => !out.includes(k))))
}

export function createGame(view, loader) {
  // ── Saved between visits ────────────────────────────────────────────────

  const saved = { names: ['Player 1'], colors: [], muted: false, music: true, best: {}, holeBest: {}, round: null, quality: 'auto', looked: false, held: false }
  try { Object.assign(saved, JSON.parse(localStorage.getItem(SAVE_KEY)) || {}) } catch { /* first visit, or storage is off */ }
  // From before there was a second course.
  if (!saved.best || 'score' in saved.best) saved.best = saved.best ? { sweet: saved.best } : {}
  shelve(saved, HOLES)
  saved.colors = ballColors(saved.colors, saved.names.length)
  // A round that no longer makes sense is dropped instead of breaking the menu.
  if (saved.round && !(saved.round.players?.length && HOLES[saved.round.hole] && saved.round.players[saved.round.turn])) saved.round = null
  function save() {
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(saved)) } catch { /* play on without saving */ }
  }

  // ── State ───────────────────────────────────────────────────────────────

  let screen = 'menu' // menu | play
  let phase = 'idle' // load | aim | swing | roll | wait (something is being shown) | idle
  let round = null // { players: [{ name, color, scores }], hole, turn, practice }
  let sim = null
  let strokes = 0
  let spot = null // where the last putt was taken from
  let aim = { angle: 0, power: 0 }
  let charging = null // { t, tick } while the putt is held
  let swing = null
  let sunkT = 0
  let later = null // { at, run }
  let cheer = null // the same, for the applause
  let clock = 0
  let demoWait = 1.2
  let cardMode = null
  let visit = 0 // goes up with every hole asked for, so a slow download can't barge in later
  let owed = 0
  let waited = 0 // for stones that still slide after the ball has stopped
  let input = null
  let picking = saved.names.length === 1 ? 0 : -1 // whose colours are open in the menu

  const hole = () => HOLES[round.hole]
  const course = () => COURSES.find(c => c.key === round.course) || COURSES[0]
  const player = () => round.players[round.turn]
  const after = (seconds, run) => { later = { at: clock + seconds, run } }
  const goingOn = () => P.GOING.includes(sim.ball.state)
  const canAim = () => phase === 'aim' && screen === 'play' && !cardMode && !view.intro && sim.ball.state === 'rest'

  function insets() {
    const { innerWidth: w, innerHeight: h } = window
    if (screen !== 'play') {
      // Beside the menu on a wide screen, above it on a tall one.
      return w > h * 1.1 ? { top: 20, bottom: 20, left: Math.min(w * 0.42, 560), right: 20 } : { top: h * 0.2, bottom: h * 0.42, left: 10, right: 10 }
    }
    const hud = $('hud')
    return { top: Math.max(66, hud.offsetHeight + hud.offsetTop) + 8, bottom: 78, left: 14, right: 14 }
  }

  async function loadHole(i) {
    const mine = ++visit
    const course = P.compile(HOLES[i])
    sim = P.createSim(course, clock)
    owed = 0
    S.setWorld(HOLES[i].world)
    loader.about(screen === 'play' ? course : null, i, round ? player().color : saved.colors[0])
    const curtain = await view.loadHole(i, course)
    return mine === visit && { curtain }
  }

  // ── A turn ──────────────────────────────────────────────────────────────

  async function startTurn({ intro = true } = {}) {
    later = cheer = null
    strokes = 0
    swing = null
    charging = null
    screen = 'play'
    phase = 'load'
    input.forgetDrag()
    document.body.dataset.screen = 'play'
    updateHud()
    hush()
    view.layout(insets())
    const loaded = await loadHole(round.hole)
    if (!loaded) return
    spot = hole().tee
    view.setMode('play')
    startAim({ intro })
    // The loading screen has just said which hole this is.
    if (intro && !loaded.curtain) banner(round.players.length > 1 && round.turn > 0 ? `${player().name}, you're up` : `Hole ${round.hole + 1}`, hole().name, `Par ${hole().par}`)
    if (!round.practice && round.hole + 1 < course().to) view.preload(round.hole + 1)
  }

  /** The way to where the cup is now. */
  function toCup() {
    const cup = P.cupAt(sim.course, sim.t)
    return Math.atan2(cup.y - sim.ball.y, cup.x - sim.ball.x)
  }

  /** Ready for a putt, aimed at the cup until the player turns the line. */
  function startAim({ intro = false } = {}) {
    phase = 'aim'
    aim = { angle: toCup(), power: 0 }
    view.frameShot(sim.ball, { intro })
    showPower()
  }

  function charge() {
    if (!canAim()) return
    S.unlock()
    charging = { t: 0, tick: 0 }
  }

  /** Power climbs slowly at first, so short putts are easy to judge, then stays full until let go. */
  function chargeOn(dt) {
    if (!canAim()) return cancelCharge()
    charging.t += dt
    const k = Math.min(1, charging.t / CHARGE)
    aim.power = k ** 1.4
    const tick = Math.floor(k * 10)
    if (tick !== charging.tick) { charging.tick = tick; S.play(k < 1 ? 'charge' : 'full', aim.power) }
    showPower()
  }

  /** Let go: putt with what there is. A mere tap does nothing. */
  function release() {
    if (!charging) return
    charging = null
    if (aim.power < 0.03) return cancelCharge()
    if (!saved.held) { saved.held = true; save() }
    shoot()
  }

  function cancelCharge() {
    charging = null
    if (phase !== 'aim') return
    aim.power = 0
    showPower()
  }

  function shoot() {
    if (phase !== 'aim' || aim.power < 0.03 || sim.ball.state !== 'rest') return
    S.unlock()
    phase = 'swing'
    swing = { k: 0 }
    spot = [sim.ball.x, sim.ball.y]
  }

  function strike() {
    strokes++
    updateHud()
    P.putt(sim, aim.angle, aim.power)
    S.play('putt', aim.power)
    input.pad.rumble(0.15 + aim.power * 0.5, 70 + aim.power * 60)
    swing = null
    phase = 'roll'
    view.struck()
    showPower()
  }

  function onEvent(e) {
    view.onEvent(e, sim.ball)
    if (screen === 'play') S.play(e.type, e.v)
  }

  /** The ball has stopped, dropped or gone: what happens next. */
  function ballDone(squeezed) {
    const st = sim.ball.state
    if (st === 'sunk') return finishHole(strokes)
    if (st === 'splash' || st === 'lost') {
      phase = 'wait'
      if (!squeezed) {
        // Back to where it was; the putt counts, nothing more.
        input.pad.rumble(0.35, 220)
        shout(st === 'splash' ? 'Splash!' : 'Off the course!', 'bad', 1.2)
      }
      return after(1.15, () => {
        P.place(sim, ...spot)
        if (strokes >= MAX_STROKES) return pickUp()
        startAim()
      })
    }
    if (strokes >= MAX_STROKES) return pickUp()
    startAim()
  }

  function pickUp() {
    shout('Pick it up!', 'bad', 1.6)
    S.play('meh')
    finishHole(MAX_STROKES, false)
  }

  function finishHole(n, sunk = true) {
    phase = 'wait'
    sunkT = 0
    const par = hole().par
    if (sunk) {
      input.pad.rumble(0.5, 160)
      // First let it be seen and heard rattling about in the cup.
      cheer = { at: clock + 0.85, run: () => {
        shout(scoreName(n, par), n <= par ? 'good' : '', n === 1 ? 2.4 : 1.7)
        if (n === 1) { view.burst('confetti'); S.play('ace') }
        else if (n < par) { view.burst('cheer'); S.play('good') }
        else if (n > par) S.play('meh')
      } }
      const best = saved.holeBest[round.hole]
      if (!best || n < best) saved.holeBest[round.hole] = n
    }
    player().scores[round.hole] = n
    save()
    after(!sunk ? 2.3 : n === 1 ? 3.8 : 2.9, () => {
      if (round.turn + 1 < round.players.length) {
        round.turn++
        saveRound()
        return startTurn()
      }
      round.turn = 0
      if (round.practice) return showCard('practice')
      if (round.hole + 1 >= course().to) return finishRound()
      round.hole++
      saveRound()
      showCard('next')
    })
  }

  function saveRound() {
    if (round.practice) return
    saved.round = round
    save()
  }

  function finishRound() {
    const low = Math.min(...round.players.map(total))
    const record = isRecord(round, low, saved.best[course().key])
    if (record) saved.best[course().key] = { score: low, name: round.players.find(p => total(p) === low).name }
    saved.round = null
    save()
    showCard('final', record)
    view.burst('confetti')
    S.play('ace')
  }

  // ── The bars at the top and bottom ──────────────────────────────────────

  function hint() {
    if (input.pad.on) {
      if (strokes === 1 && !saved.looked) return 'Right stick looks around, bumpers zoom.'
      return strokes > 0 ? '' : round.hole === 0 || !saved.held ? `Left stick aims. Hold ${input.pad.button} for power, let go to putt.` : hole().hint
    }
    if (strokes === 1 && !saved.looked) return COARSE ? 'Two fingers look around and zoom.' : 'Right-drag to look around, scroll to zoom.'
    if (strokes > 0) return ''
    if (COARSE ? round.hole === 0 || !Object.keys(saved.holeBest).length : round.hole === 0 || !saved.held) return COARSE ? 'Pull back anywhere, then let go to putt.' : 'Point to aim. Hold the mouse button for power, let go to putt.'
    return hole().hint
  }

  function updateHud() {
    $('hudHole').textContent = round.hole + 1
    $('hudName').innerHTML = hole().name.replace(/^The /, '<span class="the">The </span>')
    $('hudPar').textContent = `Par ${hole().par}`
    $('hudStrokes').textContent = strokes
    $('hudTurn').hidden = round.players.length < 2
    $('hudPlayer').textContent = player().name
    $('hudDot').style.background = player().color
    $('hint').textContent = hint()
  }

  const showPower = () => $('meter').style.setProperty('--p', phase === 'roll' ? 0 : aim.power)

  function showCard(mode, record = false) {
    cardMode = mode
    if (mode !== 'peek') phase = 'idle'
    openCard({ round, course: course(), mode, record, holeBest: saved.holeBest })
  }

  function closeCard() {
    $('score').hidden = true
    const mode = cardMode
    cardMode = null
    if (mode === 'next') startTurn()
    else if (mode === 'practice') { round.players[0].scores = []; startTurn({ intro: false }) }
    else if (mode === 'final') showMenu()
  }

  // ── Menu ────────────────────────────────────────────────────────────────

  async function showMenu() {
    screen = 'menu'
    phase = 'idle'
    $('score').hidden = true
    cardMode = null
    later = cheer = null
    swing = null
    charging = null
    round = null
    hush()
    document.body.dataset.screen = 'menu'
    const r = saved.round
    $('btnContinue').hidden = !r
    if (r) $('btnContinue').textContent = `Continue, hole ${r.hole + 1}`
    $('best').textContent = COURSES.filter(c => saved.best[c.key]).map(c => `${c.name}: ${saved.best[c.key].score} by ${saved.best[c.key].name}`).join(' · ')
    if ($('best').textContent) $('best').textContent = `Records. ${$('best').textContent}`
    renderPlayers()
    demoWait = 1.5
    setOverhead(false)
    view.layout(insets())
    if (await loadHole(MENU_HOLE)) view.setMode('menu')
  }

  function renderPlayers() {
    const list = $('players')
    list.innerHTML = ''
    saved.names.forEach((name, i) => {
      const li = document.createElement('li')
      const chip = ballButton(saved.colors[i])
      chip.setAttribute('aria-label', `Ball colour of player ${i + 1}: ${COLORS[saved.colors[i]]}`)
      chip.setAttribute('aria-expanded', String(picking === i))
      chip.title = 'Ball colour'
      chip.onclick = () => { picking = picking === i ? -1 : i; renderPlayers(); list.querySelectorAll('[aria-expanded]')[i].focus() }
      const field = document.createElement('input')
      field.value = name
      field.maxLength = 14
      field.autocomplete = 'off'
      field.setAttribute('aria-label', `Name of player ${i + 1}`)
      field.oninput = () => { saved.names[i] = field.value; save() }
      field.onfocus = () => field.select()
      li.append(chip, field)
      if (saved.names.length > 1) {
        const x = document.createElement('button')
        x.textContent = '×'
        x.setAttribute('aria-label', `Remove ${name || `player ${i + 1}`}`)
        x.onclick = () => { saved.names.splice(i, 1); saved.colors.splice(i, 1); picking = -1; save(); renderPlayers() }
        li.append(x)
      }
      list.append(li)
      if (picking === i) list.append(palette(i))
    })
    $('btnAdd').hidden = saved.names.length >= MAX_PLAYERS
  }

  function ballButton(color) {
    const b = document.createElement('button')
    b.className = 'ball'
    b.style.setProperty('--c', color)
    b.append(document.createElement('i'))
    return b
  }

  /** The colours to choose from. One that somebody else has can't be taken. */
  function palette(i) {
    const li = document.createElement('li')
    li.className = 'colors'
    for (const [color, name] of Object.entries(COLORS)) {
      const b = ballButton(color)
      const owner = saved.colors.indexOf(color)
      b.disabled = owner >= 0 && owner !== i
      b.title = name
      b.setAttribute('aria-label', name)
      b.setAttribute('aria-pressed', String(owner === i))
      b.onclick = () => {
        S.unlock()
        S.play('click')
        saved.colors[i] = color
        // A round to go on with takes the new colour along.
        const r = saved.round
        if (r && r.players.length === saved.names.length) r.players[i].color = color
        save()
        renderPlayers()
        $('players').querySelector('.colors [aria-pressed="true"]').focus()
      }
      li.append(b)
    }
    return li
  }

  const newPlayers = names => names.map((n, i) => ({ name: n.trim() || `Player ${i + 1}`, color: saved.colors[i], scores: [] }))

  function practise(i) {
    S.unlock()
    $('practice').hidden = true
    $('score').hidden = true
    cardMode = null
    round = { players: newPlayers(saved.names.slice(0, 1)), course: COURSES.find(c => i < c.to).key, hole: i, turn: 0, practice: true }
    return startTurn()
  }

  $('btnAdd').onclick = () => {
    saved.names.push(`Player ${saved.names.length + 1}`)
    saved.colors = ballColors(saved.colors, saved.names.length)
    picking = -1
    save()
    renderPlayers()
    $('players').lastElementChild.querySelector('input').focus()
  }
  for (const c of COURSES) {
    const b = $(`btn-${c.key}`)
    b.querySelector('small').textContent = `${c.note}, par ${c.par}`
    b.onclick = () => {
      S.unlock()
      round = { players: newPlayers(saved.names), course: c.key, hole: c.from, turn: 0, practice: false }
      saveRound()
      startTurn()
    }
  }
  $('btnContinue').onclick = () => { S.unlock(); round = saved.round; startTurn() }
  $('btnPractice').onclick = () => {
    holeGrid(saved.holeBest)
    $('practice').hidden = false
    $('holeGrid').querySelector('button').focus()
  }
  $('btnBack').onclick = () => { $('practice').hidden = true; $('btnPractice').focus() }
  $('holeGrid').onclick = e => {
    const b = e.target.closest('button')
    if (b) practise(Number(b.dataset.hole))
  }
  $('btnNext').onclick = () => { S.play('click'); closeCard() }
  $('btnOther').onclick = () => { $('score').hidden = true; cardMode = null; showMenu(); $('btnPractice').click() }
  $('btnCard').onclick = e => { e.currentTarget.blur(); if (!cardMode && !['wait', 'load'].includes(phase)) showCard('peek') }
  $('btnMenu').onclick = e => { e.currentTarget.blur(); showMenu() }

  function setMuted(m) {
    saved.muted = m
    S.setMuted(m)
    $('btnSound').classList.toggle('muted', m)
    $('btnSound').setAttribute('aria-pressed', String(!m))
    save()
  }
  $('btnSound').onclick = e => { e.currentTarget.blur(); setMuted(!saved.muted) }

  function setMusic(on) {
    saved.music = on
    S.setMusic(on)
    $('btnTune').classList.toggle('muted', !on)
    $('btnTune').setAttribute('aria-pressed', String(on))
    $('btnMusic').textContent = `Music: ${on ? 'on' : 'off'}`
    save()
  }
  $('btnTune').onclick = e => { e.currentTarget.blur(); setMusic(!saved.music) }
  $('btnMusic').onclick = () => { S.unlock(); setMusic(!saved.music) }
  // Browsers keep quiet until the first click or key, wherever that is.
  for (const kind of ['pointerdown', 'keydown']) addEventListener(kind, () => S.unlock(), { once: true, capture: true })

  function setOverhead(on) {
    view.setOverhead(on)
    $('btnView').setAttribute('aria-pressed', String(on))
  }
  const toggleOverhead = () => { if (screen === 'play') { view.skipIntro(); setOverhead(!view.overhead) } }
  $('btnView').onclick = e => { e.currentTarget.blur(); toggleOverhead() }

  const LEVELS = ['auto', 'high', 'medium', 'low']
  function setQuality(q) {
    if (saved.quality !== q) { saved.quality = q; save() }
    view.setQuality(q)
    showQuality()
  }
  const showQuality = () => { $('btnQuality').textContent = saved.quality === 'auto' ? `Graphics: auto (${view.quality})` : `Graphics: ${saved.quality}` }
  $('btnQuality').onclick = () => setQuality(LEVELS[(LEVELS.indexOf(saved.quality) + 1) % LEVELS.length])
  view.onQuality = showQuality

  /** One step back: from the list of holes to the menu, from the scorecard to the game. */
  function back() {
    if (!$('practice').hidden) $('btnBack').click()
    else if (cardMode === 'peek') closeCard()
  }
  // Installed as an app (desktop/), which has no window buttons in full screen.
  const { desktop } = globalThis
  if (desktop) {
    $('btnFull').hidden = $('btnQuit').hidden = false
    $('btnFull').onclick = () => desktop.full()
    $('btnQuit').onclick = () => desktop.quit()
    desktop.onFull(on => { $('btnFull').textContent = on ? 'Leave full screen' : 'Full screen' })
  }

  addEventListener('keydown', e => {
    if (e.key === 'Escape') back()
    else if (e.key === 'Tab' && cardMode) {
      // Keep the keyboard on the card's own buttons.
      e.preventDefault()
      const other = !$('btnOther').hidden && document.activeElement !== $('btnOther')
      $(other ? 'btnOther' : 'btnNext').focus()
    }
  })

  // ── Time ────────────────────────────────────────────────────────────────

  function advance(dt) {
    clock += dt
    if (cheer && clock >= cheer.at) { const { run } = cheer; cheer = null; run() }
    if (later && clock >= later.at) { const run = later.run; later = null; run() }
    if (charging) chargeOn(dt)
    if (swing) {
      swing.k += dt / 0.11
      if (swing.k >= 1) strike()
    }
    owed += dt
    let squeezed = false
    while (owed >= P.DT) {
      owed -= P.DT
      const b = sim.ball
      const x = b.x, y = b.y, before = b.state, th = b.loop?.th
      P.step(sim)
      if (b.well) view.spinBall(b, P.DT)
      else if (b.state === 'moving' && before === 'moving') view.rollBall(b.x - x, b.y - y)
      else if (b.loop && th != null) { const l = b.loop.l, d = (b.loop.th - th) * l.r; view.rollBall(l.v[0] * d, l.v[1] * d) }
      for (const e of sim.events) { squeezed ||= !!e.squeezed; onEvent(e) }
      sim.events.length = 0
    }
    const st = sim.ball.state
    rolling()
    if (screen === 'play') {
      // A mill or candy bar can knock a waiting ball: let it roll, no stroke counted.
      if (phase === 'aim' && st === 'moving') { phase = 'roll'; charging = null; input.forgetDrag(); showPower() }
      if (phase === 'roll' && !goingOn()) {
        // Stones the ball has set going come to rest first: they may still come by.
        const sliding = st === 'rest' && sim.stones.some(s => s.vx || s.vy)
        if (sliding && waited < PATIENCE) waited += dt
        else { waited = 0; ballDone(squeezed) }
      }
    } else if (!goingOn()) {
      // Behind the menu the game plays itself.
      demoWait -= dt
      if (demoWait <= 0) {
        const c = sim.course
        if (st !== 'rest') P.place(sim, ...c.tee)
        P.putt(sim, toCup() + (Math.random() - 0.5) * 0.5, 0.4 + Math.random() * 0.5)
        demoWait = 1
      }
    }
    if (st === 'sunk') sunkT += dt
    else sunkT = 0
  }

  /** The sound of a ball that rolls round the cup or down a pipe goes on for as long as it does. */
  function rolling() {
    const b = sim.ball, v = Math.hypot(b.vx, b.vy)
    if (screen !== 'play') return S.roll(null)
    if (b.state === 'tube') return S.roll('pipe', 0.45 + 0.55 * (1 - b.tubeT / b.tubeDur))
    if (b.chute) return S.roll('pipe', 0.8)
    if (b.well && !b.still && (b.z < 1.5 - b.well.depth || sim.t - b.hugT < 0.04)) return S.roll('cup', Math.min(1, v / 110))
    S.roll(null)
  }

  function draw(dt = 0, only = view.draw) {
    input.update(dt)
    only({
      t: sim.t, dt, ball: sim.ball, stones: sim.stones, sunkT, swing, hold: !!(charging || swing),
      color: round ? player().color : saved.colors[Math.max(0, picking)],
      aim: screen === 'play' && (phase === 'aim' || phase === 'swing') && !view.intro ? aim : null,
    })
  }

  const api = {
    advance, draw, pose: dt => draw(dt, view.pose), shoot, practise, canAim, toggleOverhead, showMenu, setQuality, charge, release, cancelCharge,
    /** Turns the line; without a power it keeps what has built up. */
    setAim(angle, power = aim.power) { aim = { angle, power }; if (phase === 'aim') showPower() },
    looked() { if (!saved.looked) { saved.looked = true; save(); if (round) updateHud() } },
    get ball() { return sim.ball },
    get aim() { return aim },
    get sim() { return sim },
    get phase() { return phase },
    get screen() { return screen },
    get playing() { return screen === 'play' && !cardMode },
    back,
    /** Something about the controls changed: say so in the hint. */
    refresh() { if (round && screen === 'play') updateHud() },
    get holding() { return input.holding },
    resize() { view.layout(insets()) },
  }
  view.onLook = api.looked
  view.onSound = name => { if (screen === 'play' && !cardMode) S.play(name) }
  input = createInput($('board'), { game: api, view, sound: S })
  api.input = input

  // For trying out the other bands: ?music=ukulele
  S.setBand(new URLSearchParams(globalThis.location?.search).get('music') ?? undefined)
  setMuted(saved.muted)
  setMusic(saved.music)
  setQuality(saved.quality)
  letters(document.querySelector('.l1'), 'Candyland', ['#ff5c86', '#ffd23d', '#4fdc8c', '#5fc3ff', '#c48bff', '#ff9a4d'])
  letters(document.querySelector('.l2'), 'Golf', ['#fff'])
  $('practice').querySelector('h2').title = WORLDS.join(', ')
  return api
}
