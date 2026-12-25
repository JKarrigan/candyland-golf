/*
 * What stands on the table round the landmark holes. Plain Node, no Blender:
 *   node blender/layout_landmarks.mjs              checks and prints, writes nothing
 *   node blender/layout_landmarks.mjs --write      also rewrites exactly these entries of layout.json
 *   ... --plan file.svg                            draws the plans
 * Each hole tells a small story round its landmark. A prop is [name, x, y, turn, scale] in board units; turn 0 faces
 * the player, positive turns it to the right. The script nudges it until it is clear of the course, of what
 * landmarks.js stands there and of its neighbours, sets it down on the table, and then looks through the game's
 * own camera from all over the hole: a prop that covers the ball, the putt or the cup is moved away or dropped.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import * as THREE from 'three'
globalThis.matchMedia = () => ({ matches: false, addEventListener() {} })
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const { HOLES, P } = await import('../src/game/index.js')
const { heightAt } = await import('../src/game/height.js')
const { createRig } = await import('../src/view/camera.js')

const ring = (r, a) => [Math.round(500 + r * Math.cos(a * Math.PI / 180)), Math.round(300 + r * Math.sin(a * Math.PI / 180))]

// ── The stories ───────────────────────────────────────────────────────────

const STORY = {
  // The gumball machine has burst: gumdrops and jelly beans roll off all over the shop.
  3: [['gumdrop_red', 395, -205, 0, 1.2], ['gumdrop_yellow', 310, -270, 40, 1.1], ['gumdrop_green', 700, -205, 0, 1.25], ['gumdrop_purple', 800, -255, 0, 1.1], ['jelly_beans', 680, -330, 20, 1.0], ['jelly_beans', 430, -340, -10, 0.95],
    ['gumdrop_red', 890, -165, 0, 0.95], ['gumdrop_yellow', 960, -60, 60, 0.9], ['gumdrop_green', 235, -175, 0, 1.0], ['gumdrop_purple', 545, -330, 0, 1.1],
    ['cupcake_cherry', 90, -200, 10, 1.05], ['lolly_rainbow', -40, -190, 10, 1.1], ['donut', 1010, -250, -12, 1.2], ['lolly_small', 1130, -170, -12, 1.35], ['cupcake_lilac', 1130, 60, 0, 1.0], ['macaron_stack', -150, -40, 0, 1.05],
    ['mint_wheel', -120, 130, 22, 0.95], ['marshmallows', -130, 310, 20, 0.85], ['gumdrop_yellow', -50, 420, 0, 0.8], ['gumdrop_red', -120, 490, 0, 0.9], ['gumdrop_green', 1040, 330, 0, 0.95], ['gumdrop_purple', 1110, 410, 0, 0.85], ['jelly_beans', 1010, 530, 30, 0.8],
    ['gumdrop_red', 250, 680, 0, 0.8], ['gumdrop_yellow', 335, 705, 0, 0.65], ['gumdrop_green', 850, 670, 0, 0.75], ['jelly_beans', 960, 690, -20, 0.62]],
  // Baking day at the mill: sacks of marshmallow flour at the back door, cakes cooling in a row, a lane with a candy-cane gate.
  6: [['marshmallows', 510, -85, 10, 0.9], ['marshmallows', 655, -170, 200, 0.7], ['meringue', 410, -130, 0, 0.9],
    ['macaron_stack', 265, -170, 0, 1.15], ['macaron_lean', 130, -120, 12, 1.0], ['cupcake_lilac', 20, -250, 10, 1.15], ['cupcake_cherry', 900, -150, -10, 1.1], ['cupcake_lilac', 1075, -70, -16, 1.0], ['cupcake_tree', 1060, -280, 0, 1.25], ['wafers', 760, -230, 0, 1.15],
    ['candy_cane', -110, -110, 4, 1.35], ['candy_cane', -250, -70, 184, 1.35], ['gumdrop_red', -80, 120, 0, 0.95], ['gumdrop_yellow', -190, 170, 0, 0.8], ['meringue', -95, 235, 0, 0.95], ['gumdrop_green', -70, 350, 0, 0.9], ['gumdrop_purple', -160, 420, 0, 0.9], ['gumdrop_red', -80, 500, 0, 0.75],
    ['donut', 1110, 150, -24, 1.1], ['mint_pile', 1080, 340, 10, 0.95], ['gumdrop_yellow', 1050, 470, 0, 0.9],
    ['meringue', 240, 690, 0, 0.8], ['gumdrop_purple', 325, 710, 0, 0.7], ['gumdrop_yellow', 700, 700, 0, 0.7], ['macaron_lean', 830, 700, 170, 0.66]],
  // Everything that wants to be dipped has gathered round the fountain in a ring.
  7: [['pretzel', 24, -66, 24, 1.05], ['strawberries', 282, -87, 8, 1], ['cherries', 513, -112, -6, 1], ['wafer_stack', 753, -55, -16, 1.05], ['cinnamon_roll', -111, 94, 40, 0.95], ['strawberries', -116, 257, 60, 0.9], ['truffles', -112, 403, 70, 0.85], ['choc_drops', -35, 516, 0, 0.85],
    ['toffees', 83, 650, 0, 0.8], ['cone_scoops', -77, -276, 10, 1.15], ['mug', 180, -296, 6, 1.15], ['pudding', 546, -295, 0, 1.15], ['cone_berry', 976, -288, -8, 1.15], ['cone_fir', -231, -115, 0, 1.1], ['pudding', 913, 94, -14, 0.85], ['choc_stack', 1120, 121, -20, 0.95],
    ['truffles', 1110, 310, -30, 0.9], ['pretzel', 1230, 220, -40, 0.95], ['strawberries', 1050, 472, 150, 0.85], ['choc_drops', 885, 507, 0, 0.9], ['cherries', 1000, 645, 180, 0.6], ['choc_drops', 585, 685, 40, 0.7]],
  // The cocoa runs out of the back of the mill: mugs queue up to be filled, and cut wafers lie at the edge of the wood.
  11: [['mug', 730, -167, 0, 1.2], ['mug', 468, -207, 14, 1], ['mug', 993, -242, -14, 0.95], ['toffees', 603, -347, 0, 0.9], ['choc_drops', 866, -117, 0, 0.7], ['cone_fir', 1319, -207, 0, 1.25], ['cone_fir', 1485, -137, 90, 0.95], ['cone_fir', 1500, -307, 40, 1.35],
    ['cone_fir', 1610, -97, 200, 1.1], ['cone_fir', 1160, -337, 10, 1.05], ['wafer_stack', 198, -147, 20, 1.15], ['choc_stack', 3, -117, -10, 1], ['cone_fir', -77, -247, 0, 1.25], ['cone_fir', -177, -127, 70, 1], ['wafer_stack', -117, 114, 50, 0.9], ['truffles', -107, 379, 40, 0.85],
    ['choc_drops', -97, 561, 0, 0.9], ['cinnamon_roll', 1640, 142, -24, 1], ['pudding', 1610, 407, 0, 0.9], ['strawberries', 1580, 630, -40, 0.85], ['choc_drops', 349, 860, 0, 0.8], ['toffees', 730, 870, 0, 0.68], ['truffles', 1176, 860, 0, 0.72]],
  // A greedy bear: sweets file past on both sides, and one bar has a bite out of it already.
  12: [['strawberries', 104, -140, 20, 1], ['cherries', 313, -160, 10, 0.95], ['pudding', 544, -170, 6, 1], ['choc_drops', 782, -110, 0, 0.95], ['choc_bar', 1048, -190, -10, 1], ['cinnamon_roll', 1301, -170, -12, 0.95], ['wafer_stack', 1470, -80, -20, 1], ['cone_scoops', -55, -260, 8, 1.2],
    ['cone_berry', 234, -390, 4, 1.25], ['mug', 1395, -370, 0, 1.2], ['cone_scoops', 1575, -230, -10, 1.15], ['pretzel', -125, 50, 40, 1], ['truffles', -95, 325, 60, 0.9], ['toffees', -105, 571, 60, 0.75], ['choc_drops', -55, 775, 0, 0.85], ['strawberries', 1475, 157, -40, 0.9],
    ['pudding', 1495, 448, 0, 0.9], ['choc_drops', 1445, 709, 0, 0.9], ['cherries', 363, 925, 180, 0.6], ['strawberries', 608, 925, 170, 0.68], ['choc_drops', 983, 925, 0, 0.8], ['toffees', 1214, 935, 30, 0.66]],
  // The village square at night: two cottages under their lamps, and the family is out to see the cuckoo call.
  15: [['house', 60, -120, 14, 1.0], ['house', 940, -120, -14, 1.0], ['lamp', 265, -90, 0, 1.1], ['lamp', 735, -90, 0, 1.1], ['gingerbread_man', 350, -180, 14, 0.9], ['gingerbread_man', 650, -180, -14, 0.8], ['gingerbread_man', 560, -235, -6, 0.5],
    ['fir_big', -150, -190, 0, 1.25], ['fir_big', 1150, -190, 40, 1.25], ['fir_small', 250, -330, 0, 1.25], ['fir_small', 760, -340, 80, 1.25], ['fir_small', -110, 60, 0, 0.95], ['snowman', 1110, 90, -20, 0.85],
    ['mochi', 0, 330, 20, 0.95], ['blueberries', 30, 480, 0, 0.85], ['gingerbread_man', -120, 440, 24, 0.75], ['macarons', 1010, 330, -20, 0.9], ['gingerbread_man', 1120, 450, -24, 0.8], ['mochi', 990, 500, 0, 0.85],
    ['blueberries', 250, 700, 0, 0.7], ['mochi', 380, 715, 60, 0.75], ['macarons', 780, 710, 160, 0.65]],
  // A family portrait: the big lollipop lies on the table and its little ones stand along the stick.
  20: [['lolly_small', 49, 181, 0, 0.7], ['lolly_small', 170, 135, 6, 0.95], ['lolly_rainbow', 307, 63, 6, 0.85], ['lolly_big', 231, -127, 8, 0.95], ['gumdrop_yellow', -6, 73, 0, 0.75], ['gumdrop_red', 709, -87, 0, 1.5], ['gumdrop_green', 887, -92, 0, 1.3], ['gumdrop_purple', 798, -192, 0, 1.4],
    ['gumdrop_yellow', 1037, -37, 0, 1.2], ['jelly_beans', 545, -107, 10, 1], ['cupcake_lilac', 1227, -47, -12, 1.1], ['candy_cane', 1377, -47, 184, 1.2], ['cupcake_cherry', 1367, 168, -20, 0.95], ['marshmallows', -106, -107, 10, 1.1], ['macaron_stack', -216, 43, 0, 1], ['meringue', -86, 274, 0, 0.95],
    ['mint_pile', -146, 460, 20, 0.9], ['gumdrop_red', -16, 659, 0, 0.85], ['meringue', 95, 737, 0, 0.8], ['meringue', 1247, 433, 0, 0.95], ['gumdrop_green', 1257, 606, 0, 0.95], ['jelly_beans', 1207, 777, 30, 0.8], ['gumdrop_purple', 450, 837, 0, 0.75], ['gumdrop_yellow', 559, 887, 0, 0.62],
    ['mint_pile', 955, 887, 0, 0.72]],
  // A railway through the lollipop woods, with cupcake mountains behind. Passengers and luggage wait at the station.
  22: [['lolly_small', 222, -135, 0, 1.1], ['lolly_rainbow', 417, -195, 60, 1.35], ['lolly_big', 573, -85, 120, 0.85], ['lolly_small', 45, -55, 200, 0.85], ['cupcake_lilac', 916, -215, 0, 1.55], ['cupcake_cherry', 1244, -165, 40, 1.2], ['lolly_small', 1473, -105, 0, 1.15], ['lolly_rainbow', 1583, 15, 90, 0.95],
    ['lolly_big', 1603, -175, 20, 1.35], ['jelly_beans', 729, -55, 0, 0.8], ['gumdrop_red', -95, 55, 30, 0.85], ['gumdrop_purple', -185, 155, 40, 0.75], ['wafers', -105, 273, 20, 0.85], ['marshmallows', -125, 439, 40, 0.8], ['macaron_stack', -75, 605, 10, 0.8], ['donut', -255, 344, 30, 0.95],
    ['mint_wheel', 1613, 226, -24, 0.95], ['mint_pile', 1563, 439, 0, 0.9], ['jelly_beans', 1513, 617, 0, 0.9], ['jelly_beans', 230, 815, 0, 0.8], ['meringue', 916, 835, 0, 0.65], ['mint_pile', 1275, 825, 0, 0.7]],
  // The fair: gumdrop children queue for a ride, stalls at the back, a bunch of lollipop balloons, a cane gate.
  24: [['gumdrop_red', 318, 400, 0, 1], ['gumdrop_green', 280, 298, 0, 0.9], ['gumdrop_yellow', 325, 203, 0, 0.8], ['gumdrop_purple', 285, 114, 0, 0.9], ['gumdrop_red', 330, 36, 0, 0.75], ['gumdrop_yellow', 390, 779, 0, 0.8], ['gumdrop_purple', 490, 849, 0, 0.7], ['candy_cane', 260, -89, 4, 1.35],
    ['candy_cane', 400, -109, 184, 1.35], ['cupcake_tree', 110, 61, 10, 1.1], ['cupcake_cherry', 570, -179, 8, 1.1], ['jelly_beans', 735, -89, 0, 0.95], ['donut', 944, -159, -6, 1.2], ['lolly_rainbow', 1200, -109, -8, 1.25], ['lolly_small', 1295, -39, 10, 1.35], ['lolly_big', 1320, -179, 8, 1.05],
    ['lolly_small', 1115, -59, -12, 1.15], ['wafers', 760, -309, 0, 1.25], ['cupcake_lilac', 1410, 95, -16, 1.05], ['mint_wheel', 200, 552, 25, 1], ['marshmallows', 1260, 298, -10, 0.95], ['jelly_beans', 1280, 476, 10, 0.95], ['mint_pile', 1250, 654, 0, 0.9], ['macaron_lean', 1430, 502, -20, 0.95],
    ['meringue', 1100, 809, 0, 0.8], ['gumdrop_green', 993, 859, 0, 0.7]],
  // The box has just been opened: a few chocolates are out already, with a mug of cocoa next to them.
  26: [['truffles', 113, -149, 10, 1.15], ['choc_drops', -49, -69, 0, 0.95], ['mug', -139, -199, 16, 1.25], ['strawberries', 11, -319, 0, 1], ['truffles', 1277, -149, -10, 1.05], ['choc_drops', 1439, -69, 0, 1], ['cinnamon_roll', 1539, -209, -16, 1.1], ['cherries', 1369, -329, -6, 1],
    ['cone_berry', 364, -469, 6, 1.15], ['cone_scoops', 1073, -479, -6, 1.15], ['choc_stack', -159, 61, 30, 0.95], ['toffees', -169, 355, 40, 0.85], ['choc_drops', -129, 616, 0, 0.9], ['strawberries', 1529, 126, -30, 0.95], ['truffles', 1529, 420, -30, 0.95], ['choc_stack', 1539, 698, -10, 0.8],
    ['truffles', 223, 969, 0, 0.75], ['choc_drops', 435, 969, 60, 0.75], ['toffees', 994, 969, 10, 0.68], ['choc_drops', 1262, 959, 0, 0.85]],
  // The whole village has come to watch: a stand full of gingerbread men and snowmen, the cup on show, tea at the far end.
  33: [['gingerbread_man', 130, -65, 8, 0.9], ['snowman', 343, -105, 6, 0.8], ['gingerbread_man', 534, -65, 4, 0.8], ['gingerbread_man', 705, -85, 0, 0.95], ['snowman', 910, -105, -6, 0.9], ['gingerbread_man', 1126, -65, -8, 0.8], ['gingerbread_man', 1290, -75, -12, 0.65], ['lamp', -35, -5, 0, 1.1],
    ['lamp', 1380, -5, 0, 1.1], ['fir_small', 229, -275, 0, 1.25], ['fir_big', 5, -325, 30, 1.25], ['house', 627, -375, 0, 1.2], ['fir_small', 1024, -295, 60, 1.25], ['fir_big', 1285, -345, 0, 1.25], ['snow_globe', 1465, 125, -16, 0.95], ['macarons', 1425, 593, -20, 0.85],
    ['mochi', 1345, 872, 0, 0.8], ['rock_blue', -145, 177, 0, 0.8], ['mochi', -115, 620, 20, 0.9], ['blueberries', -45, 872, 0, 0.75], ['macarons', 272, 982, 20, 0.66], ['blueberries', 513, 982, 0, 0.7], ['rock_pink', 925, 997, 0, 0.6], ['mochi', 1123, 972, 0, 0.75]],
  // High in the mountains: firs up to the tree line, ice rocks at the top, people sliding down and waiting at the hut below.
  34: [['fir_big', 149, -38, 0, 1.15], ['fir_small', -1, 62, 40, 1.1], ['rock_blue', 519, -93, 0, 1.4], ['fir_big', -101, -138, 60, 1.35], ['fir_big', 850, -193, 20, 1.3], ['fir_small', 257, -208, 0, 1.25], ['snowman', 1151, -108, -8, 0.9], ['gingerbread_man', 1384, -93, -14, 0.9],
    ['gingerbread_man', 1514, -68, -20, 0.65], ['house', 1664, -218, -16, 1.1], ['lamp', 1469, -248, 0, 1.2], ['fir_big', 1181, -338, 0, 1.35], ['snowflake', 1699, 42, -26, 1], ['gingerbread_man', 1529, 161, -24, 0.85], ['snowman', 1579, 348, -30, 0.7], ['mochi', 1519, 522, 0, 0.9],
    ['macarons', 1529, 683, -10, 0.8], ['fir_small', -121, 281, 0, 0.8], ['rock_blue', -91, 535, 30, 0.95], ['rock_pink', 87, 721, 0, 0.9], ['mochi', 303, 791, 0, 0.85], ['rock_blue', 488, 861, 60, 0.6], ['mochi', 904, 881, 0, 0.75], ['blueberries', 1243, 881, 0, 0.68]],
  // The edge of the village: firs on both sides, families strolling to the mills, a snowman the children built.
  35: [['fir_big', 133, -75, 0, 1.15], ['fir_small', -5, 15, 40, 1.05], ['fir_big', -85, -125, 60, 1.35], ['fir_small', 314, -95, 0, 0.95], ['snowman', 517, -125, 4, 0.85], ['lamp', 690, -125, 0, 1.05], ['gingerbread_man', 874, -125, 0, 1], ['gingerbread_man', 1096, -105, -6, 0.75],
    ['gingerbread_man', 1262, -85, -8, 0.55], ['house', 1480, -200, -14, 1.1], ['fir_big', 1695, -85, 0, 1.2], ['fir_small', 1510, 55, 60, 0.95], ['fir_small', 389, -285, 0, 1.3], ['fir_big', 1066, -375, 30, 1.3], ['lamp', -75, 156, 0, 0.95], ['gingerbread_man', -85, 359, 24, 0.85],
    ['gingerbread_man', -165, 511, 24, 0.6], ['mochi', -75, 680, 0, 0.8], ['snowflake', 1565, 291, -30, 0.9], ['gingerbread_man', 1495, 528, -24, 0.85], ['blueberries', 1505, 747, 0, 0.85], ['rock_pink', 45, 899, 0, 0.7], ['mochi', 359, 1039, 0, 0.8], ['macarons', 916, 1039, 160, 0.66],
    ['blueberries', 1187, 1039, 0, 0.7]],
  // The big day at the castle: a crowd at the back and both sides, sweets to share at the front, houses and lamps up the hill.
  36: [['gingerbread_man', 342, -110, 8, 0.85], ['gingerbread_man', 545, -110, 4, 0.65], ['gingerbread_man', 763, -130, 2, 0.95], ['snowman', 1001, -145, 0, 0.75], ['gingerbread_man', 1227, -115, -4, 0.85], ['gingerbread_man', 1422, -105, -8, 0.6], ['lamp', 524, -255, 0, 1.2], ['lamp', 1303, -255, 0, 1.2],
    ['house', 20, -195, 14, 1.1], ['house', 1612, -210, -14, 1.1], ['fir_big', -195, -85, 0, 1.2], ['fir_big', 1817, -85, 40, 1.2], ['rocket_pop', -85, -385, 0, 1.3], ['ice_pop', 1737, -405, -6, 1.3], ['fir_small', 906, -325, 0, 1.3], ['gingerbread_man', -85, 68, 24, 0.8],
    ['gingerbread_man', -115, 269, 24, 0.65], ['mochi', -105, 456, 0, 0.8], ['gingerbread_man', -95, 642, 24, 0.8], ['blueberries', -85, 825, 0, 0.7], ['gingerbread_man', 1557, 68, -24, 0.85], ['snowman', 1617, 285, -50, 0.7], ['gingerbread_man', 1557, 487, -24, 0.7], ['macarons', 1577, 673, -30, 0.8],
    ['gingerbread_man', 1537, 845, -24, 0.6], ['macarons', 286, 985, 20, 0.66], ['mochi', 540, 985, 0, 0.75], ['rock_pink', 1049, 1000, 0, 0.6], ['blueberries', 1303, 985, 0, 0.68]],
}

// Holes named after --polish keep the clusters scenery.py gave them, but every prop is tried and nudged in the same way.
if (process.argv.includes('--polish')) {
  const now = JSON.parse(fs.readFileSync(path.join(root, 'public/models/scenery/layout.json'), 'utf8'))
  for (const n of process.argv.slice(process.argv.indexOf('--polish') + 1).filter(a => /^\d+$/.test(a))) STORY[n] = now[n.padStart(2, '0')].filter(q => !far(HOLES[n - 1], q)).map(q => [q.prop, q.x, q.y, q.rot, q.scale])
}
/** Whether a prop is one of the hills behind everything. */
function far(def, q) { const x = Math.max(...def.fairway.flat().map(p => p[0])); return q.y < -600 || q.x < -480 || q.x > Math.max(1480, x + 480) }

// What landmarks.js stands on the table beside the course; read from there, so the two never drift apart.
const PLACED = {}
{
  const s = fs.readFileSync(path.join(root, 'src/view/landmarks.js'), 'utf8')
  const table = new Function(`return ${s.slice(s.indexOf('{', s.indexOf('const PLACES')), s.indexOf('\n}\n', s.indexOf('const PLACES')) + 2)}`)()
  for (const [k, v] of Object.entries(table)) PLACED[k] = v.filter(p => p.r)
}

// ── Models ────────────────────────────────────────────────────────────────

function glb(file) {
  const b = fs.readFileSync(path.join(root, 'public/models/scenery', file)), n = b.readUInt32LE(12)
  const j = JSON.parse(b.subarray(20, 20 + n)), bin = b.subarray(28 + n)
  const read = i => {
    const a = j.accessors[i], v = j.bufferViews[a.bufferView], k = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[a.type]
    const T = { 5121: Uint8Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array }[a.componentType]
    if (v.byteStride && v.byteStride !== k * T.BYTES_PER_ELEMENT) throw new Error('interleaved ' + file)
    const at = bin.byteOffset + (v.byteOffset || 0) + (a.byteOffset || 0)
    return new T(b.buffer.slice(at, at + a.count * k * T.BYTES_PER_ELEMENT))
  }
  return { j, read }
}

/** Every prop as eight slices of a stack: { lo, hi, x, y, r } at scale 1, turn 0, plus how far it reaches. */
const props = {}
for (const w of [0, 1, 2]) {
  const { j, read } = glb(`world${w}.glb`)
  for (const nd of j.nodes) if (nd.mesh != null) {
    const V = j.meshes[nd.mesh].primitives.map(p => read(p.attributes.POSITION))
    let top = 0, reach = 0, tris = 0
    for (const v of V) for (let i = 0; i < v.length; i += 3) { top = Math.max(top, v[i + 1] * 100); reach = Math.max(reach, Math.hypot(v[i], v[i + 2]) * 100) }
    for (const p of j.meshes[nd.mesh].primitives) tris += j.accessors[p.indices].count / 3
    const boxes = Array.from({ length: 8 }, () => [1e9, 1e9, -1e9, -1e9])
    for (const v of V) for (let i = 0; i < v.length; i += 3) {
      const k = Math.min(7, Math.max(0, Math.floor(v[i + 1] * 100 / top * 8))), b = boxes[k], x = v[i] * 100, y = v[i + 2] * 100
      b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], y); b[2] = Math.max(b[2], x); b[3] = Math.max(b[3], y)
    }
    const slices = boxes.map((b, k) => ({ lo: top * k / 8, hi: top * (k + 1) / 8, x: (b[0] + b[2]) / 2, y: (b[1] + b[3]) / 2, r: Math.max(b[2] - b[0], b[3] - b[1]) / 2 })).filter(s => s.r > 0)
    props[nd.name] = { world: w, top, reach, tris, slices }
  }
}

/** The table's height, from its own mesh. */
const tables = [0, 1, 2].map(w => {
  const { j, read } = glb(`ground${w}.glb`)
  const p = j.meshes[j.nodes.find(n => n.name === 'ground').mesh].primitives[0], V = read(p.attributes.POSITION), I = read(p.indices)
  const S = 0.4, cells = new Map()
  for (let t = 0; t < I.length; t += 3) {
    const q = [0, 1, 2].map(k => I[t + k] * 3), xs = q.map(i => V[i]), ys = q.map(i => V[i + 2])
    for (let a = Math.floor(Math.min(...xs) / S); a <= Math.floor(Math.max(...xs) / S); a++) for (let b = Math.floor(Math.min(...ys) / S); b <= Math.floor(Math.max(...ys) / S); b++) {
      const k = a * 10000 + b
      if (!cells.has(k)) cells.set(k, [])
      cells.get(k).push(t)
    }
  }
  return (x, y) => {
    x /= 100; y /= 100
    let best = null
    for (const t of cells.get(Math.floor(x / S) * 10000 + Math.floor(y / S)) || []) {
      const [a, b, c] = [0, 1, 2].map(k => I[t + k] * 3)
      const d = (V[b + 2] - V[c + 2]) * (V[a] - V[c]) + (V[c] - V[b]) * (V[a + 2] - V[c + 2])
      if (Math.abs(d) < 1e-12) continue
      const u = ((V[b + 2] - V[c + 2]) * (x - V[c]) + (V[c] - V[b]) * (y - V[c + 2])) / d, v = ((V[c + 2] - V[a + 2]) * (x - V[c]) + (V[a] - V[c]) * (y - V[c + 2])) / d
      if (u < -1e-6 || v < -1e-6 || u + v > 1 + 1e-6) continue
      const z = (u * V[a + 1] + v * V[b + 1] + (1 - u - v) * V[c + 1]) * 100
      if (best === null || z > best) best = z
    }
    return best ?? -160
  }
})
const rest = (w, x, y, r) => {
  const z = Array.from({ length: 8 }, (_, i) => tables[w](x + Math.cos(i * Math.PI / 4) * r, y + Math.sin(i * Math.PI / 4) * r))
  return Math.min(...z) * 0.6 + z.reduce((a, b) => a + b) / 8 * 0.4
}

// ── Looking through the camera ────────────────────────────────────────────

const clear = (course, x, y) => {
  let m = 1e9
  for (const f of course.fairway) {
    if (P.inPoly(f, x, y)) return 0
    for (let i = 0; i < f.length; i++) {
      const [ax, ay] = f[i], [bx, by] = f[(i + 1) % f.length], dx = bx - ax, dy = by - ay
      const k = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)))
      m = Math.min(m, Math.hypot(ax + dx * k - x, ay + dy * k - y))
    }
  }
  return m
}

/** Every view a player gets: { eye, see: [points that matter], kind }. */
function views(course) {
  const out = [], cup = { x: course.cup[0], y: course.cup[1] }
  const goal = course.ride || cup
  const balls = [{ x: course.tee[0], y: course.tee[1], tee: true }]
  for (let x = 20; x < 1760; x += 55) for (let y = 20; y < 1060; y += 55) if (P.inAny(course.fairway, x, y) && clearIn(course, x, y) > 14 && !P.inAny(course.blocks, x, y)) balls.push({ x, y })
  const turf = []
  for (let x = 10; x < 1760; x += 40) for (let y = 10; y < 1060; y += 40) if (P.inAny(course.fairway, x, y)) turf.push([x, y, heightAt(course, x, y) + 4])
  for (const [kind, w, h, inset] of [['wide', 1440, 860, { top: 80, bottom: 78, left: 14, right: 14 }], ['phone', 390, 844, { top: 110, bottom: 78, left: 14, right: 14 }]]) for (const b of balls) for (const turn of b.tee ? [0, -0.5, 0.5] : [0]) {
    const cam = new THREE.PerspectiveCamera(30, w / h, 0.1, 140), rig = createRig(cam)
    rig.setFrame(w, h, inset); rig.setCourse(course); rig.setMode('play')
    const ball = { x: b.x, y: b.y, z: 0, vx: 0, vy: 0, state: 'rest' }
    rig.shot(ball, false); rig.user.yaw = turn; rig.snap()
    rig.update({ ball, cup, sunkT: 0, hold: false }, 1 / 60)
    for (let i = 0; i < 40; i++) rig.update({ ball, cup, sunkT: 0, hold: false }, 1 / 20)
    const eye = [cam.position.x * 100, cam.position.z * 100, cam.position.y * 100]
    const up = (x, y, z) => [x, y, heightAt(course, x, y) + z]
    const must = [up(b.x, b.y, 9), up(goal.x, goal.y, 4), up(goal.x, goal.y, 60)]
    for (let k = 1; k < 8; k++) must.push(up(b.x + (goal.x - b.x) * k / 8, b.y + (goal.y - b.y) * k / 8, 6))
    const v = new THREE.Vector3()
    const near = turf.filter(([x, y]) => Math.hypot(x - b.x, y - b.y) < 260)
    const inside = turf.filter(([x, y, z]) => { v.set(x / 100, z / 100, y / 100).project(cam); return Math.abs(v.x) < 1 && Math.abs(v.y) < 1 })
    out.push({ eye, must, near, inside, kind, tee: b.tee && !turn, ball: b })
  }
  return out
}
const clearIn = (course, x, y) => { let m = 1e9; for (const f of course.fairway) for (let i = 0; i < f.length; i++) { const [ax, ay] = f[i], [bx, by] = f[(i + 1) % f.length], dx = bx - ax, dy = by - ay, k = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1))); m = Math.min(m, Math.hypot(ax + dx * k - x, ay + dy * k - y)) } return m }

/** Whether a standing prop is on the line from a to b. */
function hides(q, a, b) {
  const p = props[q.prop], c = Math.cos(-q.rot * Math.PI / 180), s = Math.sin(-q.rot * Math.PI / 180)
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], L = Math.hypot(dx, dy)
  if (Math.abs((q.x - a[0]) * dy - (q.y - a[1]) * dx) / L > p.reach * q.scale) return false
  for (const e of p.slices) {
    const lo = q.z + e.lo * q.scale, hi = q.z + e.hi * q.scale
    let t0 = (lo - a[2]) / dz, t1 = (hi - a[2]) / dz
    if (t0 > t1) [t0, t1] = [t1, t0]
    t0 = Math.max(0, t0); t1 = Math.min(0.995, t1)
    if (t0 >= t1) continue
    const x = q.x + (e.x * c - e.y * s) * q.scale - a[0], y = q.y + (e.x * s + e.y * c) * q.scale - a[1]
    const t = Math.max(t0, Math.min(t1, (x * dx + y * dy) / (L * L)))
    if (Math.hypot(dx * t - x, dy * t - y) < e.r * q.scale) return true
  }
  return false
}

/** What a prop spoils: views where it covers the ball, the way or the cup, and the largest share of the turf it covers. */
function harm(q, V) {
  let bad = 0, wide = 0, most = 0, tee = 0
  for (const v of V) {
    const hit = v.must.some(m => hides(q, v.eye, m)) || v.near.filter(m => hides(q, v.eye, m)).length > 1
    if (hit) { bad++; if (v.kind === 'wide') wide++; if (v.tee) tee++ }
    if (v.inside.length) most = Math.max(most, v.inside.filter(m => hides(q, v.eye, m)).length / v.inside.length)
  }
  return { bad, wide, most, tee }
}

// ── Putting it together ───────────────────────────────────────────────────

const file = path.join(root, 'public/models/scenery/layout.json')
const before = fs.readFileSync(file, 'utf8'), old = JSON.parse(before)
const ROOM = 70 // between the course and the outermost part of a prop
const made = {}, drawn = []
const only = process.argv.filter(a => /^\d+$/.test(a)).map(Number)

for (const nr of Object.keys(STORY).map(Number)) {
  if (only.length && !only.includes(nr)) continue
  const def = HOLES[nr - 1], course = P.compile(def), beside = (def.places || PLACED[def.name] || []).filter(p => p.r), V = views(course)
  const put = [], notes = []
  const free = (x, y, name, k) => {
    const r = props[name].reach * k
    return clear(course, x, y) >= ROOM + r && beside.every(b => Math.hypot(b.x - x, b.y - y) >= b.r + r + 6) && put.every(q => Math.hypot(q.x - x, q.y - y) >= (r + props[q.prop].reach * q.scale) * 0.82)
  }
  const lay = (name, x, y, rot, k) => ({ prop: name, x: Math.round(x), y: Math.round(y), z: Math.round((rest(def.world, x, y, props[name].reach * k * 0.6) - 2) * 10) / 10, rot, scale: k })
  for (const [name, x, y, rot, k] of STORY[nr]) {
    if (props[name].world !== def.world) throw new Error(`${name} is not of world ${def.world}`)
    let best = null, first = null
    for (let r = 0; r <= 170 && !best; r += 10) for (let i = 0; i < (r ? 24 : 1); i++) {
      const a = i / 24 * Math.PI * 2, u = x + Math.cos(a) * r, v = y + Math.sin(a) * r
      if (!free(u, v, name, k)) continue
      const q = lay(name, u, v, rot, k)
      if (q.z > -120 || q.z < -175) continue // up on a hill
      const h = harm(q, V)
      first ??= { r, h }
      if (h.wide === 0 && h.bad <= V.length * 0.03 && h.tee === 0 && h.most < 0.04) { best = { q, r, h }; break }
    }
    if (!best) { notes.push(`  dropped ${name} at ${x},${y}: ${first ? `covers something in ${first.h.bad} views (${first.h.wide} wide), up to ${Math.round(first.h.most * 100)}% of the turf` : 'no room'}`); continue }
    if (best.r > 50) notes.push(`  moved ${name} ${x},${y} by ${best.r} to ${best.q.x},${best.q.y}`)
    put.push(best.q)
  }
  const near = put.length
  // The far hills keep what they had.
  for (const q of old[String(nr).padStart(2, '0')]) if (far(def, q)) {
    if (put.length && put.some(p => Math.hypot(p.x - q.x, p.y - q.y) < (props[p.prop].reach * p.scale + props[q.prop].reach * q.scale) * 0.8)) continue
    if (near && old.done) continue
    const h = harm(q, V)
    if (h.bad) { notes.push(`  far ${q.prop} at ${q.x},${q.y} left out: covers something in ${h.bad} views`); continue }
    put.push(q)
  }
  let gap = 1e9, bad = 0, wide = 0
  for (const q of put) { gap = Math.min(gap, clear(course, q.x, q.y) - props[q.prop].reach * q.scale); const h = harm(q, V); bad += h.bad; wide += h.wide }
  const tall = put.slice(0, near).filter(q => q.z + props[q.prop].top * q.scale > 40).length
  console.log(`${nr} ${def.name}: ${near} near (${tall} rise above the turf), ${put.length - near} far, nearest ${Math.round(gap)}; ${V.length} views, ${wide} spoiled on a wide screen, ${bad - wide} on a phone; ${Math.round(put.reduce((a, q) => a + props[q.prop].tris, 0) / 1000)}k triangles`)
  for (const n of notes) console.log(n)
  made[String(nr).padStart(2, '0')] = put
  drawn.push({ nr, def, course, put, beside, V })
}

const plan = process.argv.indexOf('--plan')
if (plan > 0) {
  const poly = (p, a) => `<polygon points="${p.map(q => q[0] + ',' + q[1]).join(' ')}" ${a}/>`
  const COLOR = { fir: '#0b8f80', cone_fir: '#6b3a1a', gum: '#e04', lolly: '#f0a', house: '#b5651d', ginger: '#d08030', lamp: '#fb0', snow: '#99f', cup: '#96c', choc: '#5a2a10', truffles: '#5a2a10', mug: '#0a9' }
  const cols = Math.min(3, drawn.length)
  const svg = drawn.map(({ nr, def, course, put, beside, V }, i) => `<g transform="translate(${(i % cols) * 1900 + 450},${Math.floor(i / cols) * 1450 + 560})"><rect x="-440" y="-550" width="1880" height="1430" fill="#f4eef8"/><text x="-420" y="-490" font-size="50">${nr} ${def.name}</text>` +
    course.fairway.map(f => poly(f, 'fill="#8fdca6" stroke="#c33" stroke-width="10"')).join('') + course.blocks.map(b => poly(b, 'fill="#c33"')).join('') + (course.solids || []).map(s => poly(s.poly, 'fill="#a63"')).join('') +
    beside.map(b => `<circle cx="${b.x}" cy="${b.y}" r="${b.r}" fill="none" stroke="#06c" stroke-width="8" stroke-dasharray="20 14"/>`).join('') +
    `<circle cx="${course.tee[0]}" cy="${course.tee[1]}" r="16" fill="#fff" stroke="#000" stroke-width="5"/><circle cx="${course.cup[0]}" cy="${course.cup[1]}" r="16"/>` +
    put.filter(q => q.y > -550 && q.x > -440 && q.x < 1440).map(q => { const p = props[q.prop], up = q.z + p.top * q.scale > 0; return `<circle cx="${q.x}" cy="${q.y}" r="${p.reach * q.scale}" fill="${COLOR[Object.keys(COLOR).find(k => q.prop.startsWith(k))] || '#c8a'}" fill-opacity="${up ? 0.75 : 0.35}" stroke="#000" stroke-width="${up ? 5 : 1}"/><text x="${q.x}" y="${q.y + 8}" font-size="24" text-anchor="middle">${q.prop.replace('gingerbread_', 'g_')}</text>` }).join('') + '</g>').join('')
  const W = cols * 1900, H = Math.ceil(drawn.length / cols) * 1450, side = Math.max(W, H)
  fs.writeFileSync(process.argv[plan + 1], `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${side} ${side}" width="${side}" height="${side}"><rect width="${side}" height="${side}" fill="#fff"/>${svg}</svg>`)
}

if (process.argv.includes('--write')) {
  // Same spelling as Python's json.dumps, and every other line exactly as it was.
  const say = q => `{"prop": "${q.prop}", "x": ${q.x}, "y": ${q.y}, "z": ${Number.isInteger(q.z) ? q.z + '.0' : q.z}, "rot": ${q.rot}, "scale": ${q.scale}}`
  const lines = fs.readFileSync(file, 'utf8').split('\n') // read again: another run may have written other holes meanwhile
    .map(l => {
    const k = /^"(\d\d)": /.exec(l)?.[1]
    return k && made[k] ? `"${k}": [${made[k].map(say).join(', ')}]${l.endsWith(',') ? ',' : ''}` : l
  })
  JSON.parse(lines.join('\n'))
  fs.writeFileSync(file, lines.join('\n'))
  console.log('written', Object.keys(made).join(' '))
}
