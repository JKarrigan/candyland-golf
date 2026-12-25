/* What differs between the three worlds: light, drinks, and the colours of the stand-ins. */

export const CANDY = ['#ff3d6e', '#ffc21f', '#24c26a', '#2aa7ff', '#a24dff', '#ff7a1f']
export const TUBES = ['#ff3d6e', '#ffc21f', '#a24dff', '#24c26a', '#2aa7ff']

/** Board units to three units. */
export const U = 0.01

export const WORLDS = [
  {
    key: 0,
    turf: '#35b85c', rail: ['#fff3e2', '#e3163f'], cake: ['#f6d58e', '#fff1da', '#c4102f'], frosting: '#ff9dc4',
    ground: '#ffb7d2', sky: ['#6fb4f5', '#ffd2b8', '#ffc2c2'],
    drink: { deep: '#0a6fc4', shallow: '#3fc4ff', edge: '#d8f6ff', foam: 0.75, rough: 0.05, glow: 0.35 },
    post: '#ef2b52', slider: ['#38c1ee', '#ffffff'],
    sun: { color: '#fff0d9', power: 3.4 }, exposure: 1, shade: [0.4, 0.2, 0.34],
  },
  {
    key: 1,
    turf: '#5cc9a7', rail: ['#87492a', '#4a2110'], cake: ['#7a4524', '#fff0dc', '#c86a1c'], frosting: '#4a2010',
    ground: '#e9b064', sky: ['#ffc987', '#ffdcae', '#e0a468'],
    drink: { deep: '#4a1a08', shallow: '#8a4218', edge: '#f0c08a', foam: 0.8, rough: 0.05, glow: 0.2, swirl: 0.6, cream: '#a8602c' },
    post: '#24c26a', slider: ['#e8294f', '#ffd34d'],
    sun: { color: '#fff2e0', power: 3.4 }, exposure: 1, shade: [0.42, 0.22, 0.2],
  },
  {
    key: 2,
    turf: '#7d9ff2', rail: ['#ffffff', '#38c1ee'], cake: ['#a59ce8', '#fffaf2', '#5a2aa8'], frosting: '#f4f2ff',
    ground: '#cfd4ff', sky: ['#5a48c8', '#c9a4f0', '#d8c8f4'],
    drink: { deep: '#5c0c7c', shallow: '#b646e0', edge: '#f0c4ff', foam: 0.7, rough: 0.05, glow: 0.4, swirl: 0.35, cream: '#c66af0' },
    post: '#38c1ee', slider: ['#38c1ee', '#ffffff'],
    sun: { color: '#eef3ff', power: 3.4 }, exposure: 1, shade: [0.2, 0.16, 0.5],
    // Dusk. Models and baked light are made for daylight, so sun, sky and lightmap are all turned down by the same amount.
    dim: 0.41, tint: [0.93, 0.95, 1.12], lit: 3.6, backdrop: 0.86,
  },
]

/**
 * Props that shine: spots of light in the prop's own space (x, height, z towards its front), with how strong and
 * how wide they are. They light the table around them (see pools.js); `halo` adds a glow in the air.
 */
export const LAMPS = {
  lamp: [{ at: [0, 2.38, 0], power: 2.6, wide: 1.5, halo: 1.9 }],
  house: [{ at: [0, 0.5, 1.15], power: 1.5, wide: 0.75 }, { at: [1.2, 0.5, 0], power: 0.8, wide: 0.6 }, { at: [-1.2, 0.5, 0], power: 0.8, wide: 0.6 }],
  snow_globe: [{ at: [0.2, 0.9, 0.3], power: 0.9, wide: 0.9, halo: 1.3 }],
  fir_big: [{ at: [0, 0.9, 0], power: 0.5, wide: 1.2 }],
}
export const LAMP_COLOR = '#ffa53a'

/** Towards the sun, in three.js space. Must match studio() in blender/common.py, whose bounces are in the lightmaps. */
export const SUN = [-0.604, 0.643, 0.472]
/** The sun's width in the sky, degrees: how soft shadows get. */
export const SUN_ANGLE = 7
