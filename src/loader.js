/*
 * What is on screen while a hole is fetched: its name, a drawing of it, and the player's ball rolling to the cup as
 * the files come in. It moves by CSS transitions on transforms, so it keeps going while the scene is being prepared.
 */
import { $, letters } from './ui.js'
import { drawMap } from './map.js'
import { WORLDS } from './view/worlds.js'

const SKIES = [['#ffe9f1', '#ffb7d2', '#f58db8'], ['#fff0d8', '#f4c887', '#d9984f'], ['#eef0ff', '#c3cdff', '#8f9df0']]
const NAMES = ['#ff5c86', '#ffd23d', '#4fdc8c', '#5fc3ff', '#c48bff', '#ff9a4d']
/** A hole's name and drawing stay at least this long, or they would only flash by. */
const LONG_ENOUGH = 1500
const wait = ms => new Promise(r => setTimeout(r, ms))

export function createLoader() {
  const veil = $('veil'), track = $('veilTrack')
  let at = 0, goal = 0, since = 0, isHole = false, timer = 0

  function show(p) {
    at = Math.max(at, p)
    track.style.setProperty('--p', at.toFixed(3))
  }
  /** Towards what has been loaded, but no faster than a gentle putt. Never quite still, even during one big file. */
  function roll() {
    goal += (0.9 - goal) * 0.006
    show(Math.min(goal, isHole ? (performance.now() - since) / (LONG_ENOUGH - 400) : 1))
  }

  return {
    /** What is coming. Without a course it is the menu. */
    about(course, i, color) {
      isHole = !!course
      const world = course ? course.def.world : 0
      SKIES[world].forEach((c, k) => veil.style.setProperty(`--sky${k}`, c))
      track.style.setProperty('--ball', color)
      track.style.setProperty('--stripe', color === '#ffffff' ? '#e3163f' : '#ffffff')
      const name = course ? course.def.name : 'Candyland Golf'
      $('veilHole').textContent = course ? `Hole ${i + 1}` : ''
      $('veilPar').textContent = course ? `Par ${course.def.par}` : ''
      $('veilHint').textContent = course ? course.def.hint || '' : ''
      // Words stay whole when the name needs two lines.
      $('veilName').innerHTML = ''
      let k = 0
      for (const word of name.split(' ')) {
        const el = document.createElement('span')
        letters(el, word, [...NAMES.slice(k % NAMES.length), ...NAMES])
        k += word.length
        $('veilName').append(el)
      }
      $('veilMap').innerHTML = course ? drawMap(course, WORLDS[world]) : ''
    },
    start() {
      at = goal = 0
      since = performance.now()
      track.classList.add('back')
      show(0)
      void track.offsetWidth // back to the start at once, not rolling
      track.classList.remove('back', 'in')
      veil.classList.add('on')
      clearInterval(timer)
      timer = setInterval(roll, 120)
    },
    /** 0 to 1; it only ever goes forward. */
    progress(p) { goal = Math.max(goal, p * 0.92) },
    /** Roll the ball in, then lift the curtain. `current` says whether this is still the hole that is wanted. */
    async finish(current = () => true) {
      goal = 0.92
      if (isHole) await wait(LONG_ENOUGH - 450 - (performance.now() - since))
      if (!current()) return
      clearInterval(timer)
      show(1)
      await wait(isHole ? 330 : 120)
      if (!current()) return
      track.classList.add('in')
      await wait(isHole ? 170 : 0)
      if (current()) veil.classList.remove('on')
    },
    close() { clearInterval(timer); veil.classList.remove('on') },
  }
}
