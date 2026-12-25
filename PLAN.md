# Candyland Golf: plan (first called Gumdrop Golf 3D)

A playable 3D remake of Gumdrop Golf (`../gumdrop-golf`): same 18 holes, same physics, same rules, in the browser. Every model is made in Blender by script and textured with baked PBR maps. It should be beautiful, charming and cosy, and feel like you could eat it.

## The look

**Macro food photography of a handmade miniature.** Each hole is a cake on a table of frosting, lit by a big soft window. Not "low-poly game", not plastic.

- **The course is a cake.** Sides show sponge, cream and jam layers. Frosting covers the top edge and drips down the sides. The playing surface is short, soft felt-like turf set into the top. The rails are real twisted candy canes with glossy glaze.
- **Imperfect on purpose.** Slightly uneven drips, crumbs, sugar grains, palette-knife marks, tiny scale and rotation differences. Nothing perfectly straight that a baker would have made by hand.
- **Materials tell you what they are.** Hard candy: glassy, clear coat, coloured depth. Gumdrops: matte with real sugar crystals that sparkle. Frosting: soft sheen, no sharp highlights. Sponge: porous, matte, warm. Chocolate: satin with soft tempering marks.
- **Rounded everything.** Bevel every edge. No razor-sharp corner anywhere.
- **Colour.** Rich, clean candy colours against creamy pastels. Saturated where you play, softer in the background. If a render looks grey, dusty or washed out, it is wrong. Whites are warm cream, never blue-grey. Shadows lean plum, never black.
- **Light.** One warm, soft key from the upper left behind the camera, pastel sky fill, gentle bounce. `studio()` in `blender/common.py` is the reference; improve it there only if you own it.
- **Readability wins.** From the play camera the ball, cup, rails, hazards and moving parts must be obvious at a glance.

| World | Holes | Turf | Rails | Cake and frosting | Drink | Table and sky |
|---|---|---|---|---|---|---|
| 0 Lollipop Lawn | 1-6 | fresh green `#35b85c` | red `#e3163f` and cream candy cane | vanilla sponge, strawberry jam, pink `#ff9dc4` frosting drips | blue raspberry syrup `#1b9fe6` | pink frosting with sprinkles, peach to baby-blue sky |
| 1 The Chocolate Works | 7-12 | mint `#5cc9a7` with chocolate flecks | twisted dark and milk chocolate | chocolate sponge, cream, glossy ganache drips | melted chocolate `#50240f` | golden waffle, warm caramel sky |
| 2 Frostbite Pop | 13-18 | periwinkle `#4f7cec` | ice blue `#38c1ee` and white candy cane | blueberry sponge, white icing, sparkling sugar | grape syrup `#8b1fae` | snow-white icing drifts at dusk, violet to indigo sky with stars |

## Contracts

These let everyone work at once. If one must change, say so in your report instead of quietly changing it.

- **Scale and axes:** 1 board unit = 0.01 Blender/three units. Board `(x, y)` is Blender `(x*.01, -y*.01, z)` and three.js `(x*.01, height, y*.01)`. The turf surface is height 0. Sources are `src/game/holes.js` and `src/game/physics.js` (globals `GolfHoles`, `GolfPhysics`; do not edit them). `node tools/holes-to-json.mjs` writes `build/holes.json` with rounded outlines for Blender.
- **What the physics believes:** ball radius 9, cup radius 15, wall height 14. A model must match what the ball does: a rail's inner edge at ball height sits on the fairway outline, a gumdrop's widest ring at its listed radius, a mill arm as long and wide as listed.
- **Blender:** use `blender/common.py` (read all of it first). Run scripts with `tools/blend blender/x.py args`, which limits how many run at once. Preview renders go in `build/renders/`; look at them with your own eyes and iterate. High-res masters go in `build/masters/`; game files in `public/`.
- **PBR texture sets:** `<name>_color.webp` (sRGB), `<name>_normal.webp` (OpenGL, tangent), `<name>_orm.webp` (AO, roughness, metallic).

### Files the game loads

| Path under `public/` | Contents |
|---|---|
| `models/holes/<nn>.glb` | One hole, `01` to `18`, in board position. Meshes named `turf`, `rail`, `cake`, `frosting`, `cup`, `tee` and, where the hole has them, `blocks`, `sand`, `ice`, `drink` (liquid surface), `bridge`, `ramp`, `boost`, `slope`, `mound`, `pipes`. No textures inside: each material's **name** is a texture set name. `uv` is for tiling textures, `uv1` for the lightmap |
| `textures/surfaces/<material>_{color,normal,orm}.webp` | Shared tiling sets, 2K |
| `textures/surfaces/materials.json` | Per material: `{ repeat, roughness, coat, coatRoughness, sheen, sheenColor, normalScale }`, whatever the look needs beyond the maps |
| `models/holes/<nn>_light.webp` | Lightmap on `uv1`: sky light plus all bounced light, **without** direct sun. Stored as `sqrt(value / 4)` per channel, where value is Blender's diffuse light without colour |
| `models/pieces/<piece>.glb` | Self-contained, textures inside: `ball`, `putter`, `flag` (nodes `pole`, `cloth`), `bumper` (radius 100 units, scaled by the game, neutral so it can be tinted), `post_<world>` (radius 100), `mill_hub` (radius 100), `mill_arm_116`, `mill_arm_155`, `mill_arm_54` (pivot at origin, pointing along +x), `slider_1` (half length 42, r 15), `slider_2` (half length 14, r 13), `tube_mouth` (inner radius 19, tintable) |
| `models/scenery/world<k>.glb` | Props as top-level nodes, each standing at the origin, base at height 0 |
| `models/scenery/ground<k>.glb` | The table surface, textures inside, 60 x 60 units, top around height -1.6 |
| `models/scenery/layout.json` | `{ "01": [{ prop, x, y, rot, scale }], ... }` in board units, clear of the course and never between the play camera and the hole |
| `sky/world<k>.hdr`, `sky/world<k>.webp` | 1K HDR for lighting and reflections, 4K background |

The physics has slopes and mounds as pushes on a flat board. Draw them as gentle real height (`slope`, `mound` meshes); the game lifts the ball by the same height, from `src/game/height.js`: `heightAt(course, x, y)` in board units, written by the game's owner from the formulas below so both sides agree.

- Slope: rises linearly against its direction across the area to 16 units. Beyond its high side the turf stays level at 16 until the fairway ends (hole 7); the cup, blocks and rails there are 16 higher.
- Terraces (`levels`): an area lies `z` high, or runs from `z` to `to` along `dir`; the last one that has a spot counts. `levelAt()` in `src/game/physics.js`. Slopes and mounds come on top. Steps are only allowed between islands or under a wall. The ball is pushed down a `z`..`to` ramp; terraces themselves are only drawn.
- Tunnels (`tubes`) run downhill: a shaft `depth` deep at `in` (34 unless given), a pipe out of its side, and a spout lying on the lower turf whose end is 10 before `out`. The level at `in` must be at least `depth + 1.5` above the one at `out`; a test checks it.
- Mound (`a > 0`) or bowl (`a < 0`): smoothstep between `r1` (0) and `r0` (30 for a mound, -14 for a bowl). The cup on or in one sits at that height.

### Budgets

- On an M-series Mac at 1440p: 60 fps with everything on. On a recent phone: 60 fps on the low tier.
- First hole playable within 25 MB of downloads; each further hole within 4 MB. At most 1.5 million triangles on screen.

## Who owns what

| Owner | Files |
|---|---|
| **Course** | `blender/course.py`, `blender/surfaces.py`, `public/models/holes/`, `public/textures/surfaces/` |
| **Pieces** | `blender/pieces.py`, `public/models/pieces/` |
| **Scenery** | `blender/scenery.py`, `blender/sky.py`, `studio()` in `common.py`, `public/models/scenery/`, `public/sky/` |
| **Game** | `package.json`, `index.html`, `src/` (except the two physics files), `tests/` |
| **Lead** | `PLAN.md`, the rest of `common.py`, `tools/`, final review |

Nobody commits; the lead does that.

## Steps

1. **One hole, finished.** Hole 6 (Peppermint Mill) and World 0 at final quality, playable. Scripts are written for all 18 holes from the start, but only this is polished.
2. **Look review by the lead.** Screenshots against "The look" above. Fixes go back to their owners.
3. **Everything.** All 18 holes, Worlds 1 and 2.
4. **Checks.** Every hole played through, frame rate and download size measured, phone layout checked.

# Second course: The Sour 18

Holes 19 to 36 (`19.glb` ... `36.glb`) are a harder second round on the same three tables: 19-24 Lollipop Lawn, 25-30 The Chocolate Works, 31-36 Frostbite Pop. A hole's world is its `world` field, never its number. Everything above still holds: same look, same budgets, same file formats. `node tools/holes-to-json.mjs` writes all 36.

The physics files now belong to this project (the lead edits them). New things a hole can have, all in board units, positions on the turf:

| Field | What it is | How it moves | Drawn by |
|---|---|---|---|
| `loops: [{ x, y, dir, r, w }]` | A loop-the-loop. The track's centre line is `GolfPhysics.loopAt(loop, th, -14)` for `th` 0 to 2 pi: that point is where the **bottom of the ball** is. It comes on at the left (`across` -14), leaves at the right (+14); `r` is 54 or 58 | still | piece `loop` |
| `springs: [{ x, y, r }]` | A round jelly trampoline that throws the ball up | squashes when hit | piece `spring` |
| `discs: [{ x, y, r, speed }]` | A flat spinning lollipop set into the turf. Height above the turf `0.6 + 2.4 (1 - (d/r)^2)`, going down to 0 in the last 3 units | turns by `speed * t`, clockwise from above when positive (board y points down) | piece `disc` |
| `belts: [{ area, dir, v }]` | A conveyor belt, flush with the turf | its texture runs along `dir` at `v` units a second | course mesh `belt`, material `belt` |
| `gates: [{ a, b, period, open, phase }]` | A door between two blocks. Shut it is a bar from `a` to `b`, 16 thick (8 either side), 22 high | sinks 36 into a slot in the turf | piece `gate`, slot in the course mesh |

**Pieces** (`public/models/pieces/`), origin at turf height 0:
- `loop.glb`: radius 58, `dir` 0, foot at the origin, ball coming from -x. Game scales it by `r / 58`. A ribbon of candy about 26 wide with low edges, on candy-cane supports. The ball (radius 9) must be visible all the way round from the play camera, so the track is open, not a tunnel; nothing may stand in the ball's way within 30 units either side of the centre line at the foot.
- `spring.glb`: radius 100, scaled like the bumper; about 9 units high at r 34. Node `jelly` (tintable material `tint`) squashes, node `ring` stays put.
- `disc.glb`: radius 100, scaled in x and z only, so the height profile above is baked at real size. A big glossy swirl lollipop; the swirl must make its turning obvious.
- `gate_0.glb`, `gate_1.glb`, `gate_2.glb`: one per world, 100 long along x (`a` at -50), 16 thick, from -26 to +22, scaled along x by the length over 100 (76 to 113).

**Course meshes:** `belt` with uv running once per 60 units along `dir` (u) so the game can scroll it, a small rounded frame at its ends, ball surface at height 0. A dark slot in the turf, 18 wide, under every gate. Turf is cut out under discs with a neat candy ring round the hole. Liquid in a bowl (hole 25) lies in the bowl: its level is `heightAt` there minus 6.

**Running Blender:** only through `tools/blend`, which allows one job at a time, on the processor, and stops it when memory runs low. Two jobs at once on the graphics card filled this Mac's 24 GB and crashed it. A hole takes about 5 minutes that way, with 128 light samples (`SPP=` changes that); next to 768 samples the difference is about 1% and cannot be seen.

# Third part: fourteen landmark holes

**Status: built, 23 December 2026.** All 14 holes have their final cakes and pieces. Where the finished holes differ from the tables below, `src/game/holes.js` and the models are right:

- 24 turns at 0.5 (slower was too easy), 31 has nine stones, and several cups got gumdrops round them. The Sour 18 was par 62 then.
- The bear is about 153 high at its ears. The curtain of `choco_fall` is about 51 high, to clear the wall on hole 7.
- The curling rings lie 0.4 above the turf, because the ice has waves.
- To bake a cake again: `node tools/holes-to-json.mjs`, then `bash build/bake.sh <n>`. A landmark with a new outline or place needs that too, or its old shade stays on the turf.

The user approved the designs in `designs/new-holes.html` (drafts of the layouts: `designs/ideas.mjs`, front views: `designs/pictures.mjs`; look at both). They replace holes 3, 6, 7, 11, 12, 15, 20, 24, 25, 27, 31, 34, 35 and 36. Every hole is built round one big candy landmark that you play through, over or round. Everything above still holds. What is below wins over the drafts.

**It must be fun to look at and easy to read.** Handmade, edible, generous shapes, the same quality as the best pieces so far. From the play camera (behind the ball, looking at the cup from 30 to 40 degrees up) the way in, the danger and the cup must be clear.

## New fields of a hole

Board units. `t` is the time of the simulation; everything that moves is a pure function of `t` (except stones), exported from `GolfPhysics` and used by the view too, so what you see is what the ball hits. `dir` in degrees, `v` the unit vector along it, across is `(-v.y, v.x)`.

| Field | Meaning | Exported |
|---|---|---|
| `solids: [{ poly, h }]` | Collides like a block but `h` high, and the course does **not** draw it: a landmark does. A ball in the air below `h` hits it, one that lands on top bounces off | |
| `sails: [{ x, y, dir, hub, len, w, speed, phase }]` | Four windmill blades turning in the upright plane through (x, y) across `dir`. `hub` is the axle's height, blades are `len` long, `w` wide, 6 thick. At angle `a` a blade's tip is `sin(a) len` across and `hub - cos(a) len` high. A real contact test between ball and blade: it knocks the ball back and shoves it sideways | `sailAngle(s, t)`, blade k adds k quarter turns |
| `ledge: true` on a level | Its edge is a real step you can fall off: the ball flies off with `z` = the drop. From below, the step is a wall | |
| `wheels: [{ x, y, r, axle, buckets, speed, dock, from, to, out }]` | A bucket wheel in the upright plane along x. A ball that rolls off the dock at `from` lands in a bucket if one is there (about 55% of the time), rides up over the top (state `lift`) and is tipped out at `to` with speed `out`. No bucket: splash | `wheelAngle(w, t)`, `bucketAt(w, t, k)` gives x, y, z |
| `ride: { x, y, r, speed, cup: { d, a }, column, riders: [{ a, d, r }] }` | A turntable like a disc, but the **cup rides on it** at distance `d`; a fixed column in the middle, horses that turn along as round posts. All cup physics in the frame of the moving cup | `rideAngle(ride, t)`, `cupAt(course, t)` for **every** hole |
| `trains: [{ track: { x, y, w, h, r }, count, cars, gap, speed }]` | `count` trains evenly spread on a track of straight pieces and quarter circles (centre x, y, half sizes w, h), clockwise on the drawing. Engine 62 long, cars 54, all 38 wide, 4 between them. Shoves the ball along | `trainAt(train, t, i, k)` gives x, y, angle, vx, vy (k 0 is the engine) |
| `stones: [{ x, y, r }]` | Curling stones, three times as heavy as the ball, that slide, spin and knock each other. Live in the sim (`sim.stones`), stay where they are pushed for the rest of that player's hole, and start afresh for the next player | `sim.stones[i]` x, y, vx, vy, turn |
| `drawbridges: [{ area, dir, period, open, phase }]` | A bridge over water, hinged at its end towards `dir`. Down, it is a bridge. Rising, it tips a ball on it along `dir`. Up, there is no bridge and it shuts the way like a gate | `bridgeUp(b, t)` 0 down to 1 upright |
| `cannons: [{ x, y, r, to, hang }]` | A ball that rolls into the basket at (x, y) waits one second (state `cannon`) and is fired so that it lands at `to` after `hang` seconds | |
| `hidden: true` on a boost | Not drawn. Keeps a ball from stopping inside a building | |
| `look` on a bumper, gate, slider or rotor | Which piece to draw instead of the usual one | |

`places: [{ name, x, y, dir, as, cover, … }]` on a hole says which big sweets stand where. `hidden: true` on a cannon: not drawn, and its shot is a `spit` (the bear). `round: [x, y, r0, r1]` on a ledge level: it is a ring, for the baker; `cut`: the outline of a ramp that leads up through it, so that its sides become cake. The winding fairways of the Sweet 18 are drawn in `tools/outlines.mjs`, which writes `src/game/outlines.js`.

New events: `sail`, `ledge`, `liftIn`, `liftOut`, `train`, `stone`, `bridge`, `cannonIn`, `cannonFire`, `gulp` (through the bear's mouth), `burp` (out at its back), `spit` (thrown by the bear). All with `x, y, v`.

## Fixed sizes

The rules owner may move posts, sand, bumpers and tune speeds, pushes, phases and pars. Everything in this table is **fixed**, because models are made to it. If something here cannot work, report it, do not change it.

| Hole | Fixed |
|---|---|
| 3 Gumball Pinball | Layout as drafted. Bumpers have `look: 'gumball'`: glossy balls sunk a little into the turf |
| 6 The Gingerbread Mill | House front at x 430, depth 160, y 224 to 376, passage y 266 to 334. `solids` for both sides (h 90). Sails at (420, 300), dir 0, hub 104, len 100, w 24. Hidden boost through the passage, dir 0. The hedge is a block |
| 7 Fondue Fountain | The fountain (`fondue_fountain`) stands at (500, 128), named in the hole's own `places` |
| 11 The Cocoa Water Mill | Wheel and `wheel_house` (670, 123) keep the size and place of the first version; the course grew to the right of them |
| 12 Hungry Gummy Bear | Bear at (560, 300), r 112, turned -40 degrees so that he looks down the lane at the tee: two `solids` (h 100) with a passage 52 wide between them, a gate with `look: 'mouth'`, and inside a cannon with `hidden: true` that spits the ball towards the cup |
| 15 The Cuckoo Clock | The house-shaped outline as drafted. Hands: rotors at (500, 310), len 158 w 14 and len 100 w 20, `look: 'hand'`; hub 20. Pendulum bob: slider `look: 'bob'`, r 18, (400, 522) to (600, 522) |
| 24 The Merry-Go-Round | `ride` at (760, 400), r 165, cup d 112 a 0, column 26, horses r 13 at d 145, a 50, 110, 180, 250, 310 degrees. Speed 0.52 |
| 26 Box of Chocolates | The lid (`chocolate_lid`, scale 3.4) leans behind the box, named in the hole's own `places` |
| 22 The Candy Express | Track centre (590, 380), w 300, h 170, r 150. Three trains of an engine and two cars. Station `solid` x 88 to 216, y 196 to 286, h 60 |
| 33 Curling Club | Stones r 20. Target rings r 100, 66, 32 round the cup, only drawn |
| 34 Plinko Peak | Slope from 136 down to 42 between x 280 and 820, then a ramp to 0 |
| 35 Gingerbread Village | Four houses as `house(x, y, …)` in `holes.js` makes them: 130 deep, 148 wide, passage 64 wide, `solids` h 70, sail hub 76, len 72, w 20. The fourth is turned by 90 degrees |
| 36 Candy Castle | Towers: `solids` r 40, h 100 at (576, 200), (576, 680), (1290, 200), (1290, 680). Gate in the wall at x 576, y 390 to 490. Drawbridge x 482 to 576, y 402 to 478, dir 0. Cannon basket (186, 706), r 24 |

## New pieces (`public/models/pieces/`)

Self-contained like the others. Unless noted: origin on the turf at the point named, `dir` 0 along +x, true size (0.01 per unit). Nothing may stand inside a passage, or stick out below 30 high beyond the shape the ball hits. Parts that can hide the ball or the cup are nodes named `top_...`; the game fades those out when they do. Materials named `tint` are recoloured by the game. Up to 60,000 triangles for a big landmark, 15,000 for something small; at most one 2K texture set each.

| Piece | Origin | What |
|---|---|---|
| `mill_house_0` | middle of the front, turf | Hole 6. Gingerbread windmill, footprint x 0 to 160, y ±76, arched passage ±34 wide and at least 34 high right through. Iced roof with gumdrops, sugar-glass windows glowing warm, candy canes by the door. Axle end at x -4, height 104 |
| `mill_house_2` | same | Hole 35, four times, roof in `tint`. Footprint x 0 to 130, y ±74, passage ±32, axle at 76. Snow on the roof and sills |
| `sail_100`, `sail_72` | axle | Four blades in the y-z plane, turning about x: a candy-cane spar with a wafer lattice, w 24 and 20, 6 thick, a peppermint on the axle |
| `water_wheel` | axle | Hole 11. In the x-z plane, turning about y. Six wafer buckets whose floor carries a ball with its centre at r 96, liquorice spokes, 54 wide |
| `wheel_house` | middle of the floor | 120 x 62, 80 high. Gingerbread house for the wheel |
| `gummy_bear` | centre | Hole 12. Sits facing -x, r 112, about 130 high, red gummy you can see light through. Node `jaw` is the part that shuts the mouth (up when open, 30 down when shut), node `tongue`. Paws as in the table. Friendly and a bit greedy, never scary |
| `clock_hand_158`, `clock_hand_100`, `clock_hub`, `clock_bob` | pivot; bob: centre | Hole 15. Hands along +x lying just over the turf, 14 high, chocolate and candy cane. Hub r 20 fits both. Bob r 18, a big caramel coin |
| `cuckoo` | middle of the back, turf | A little house, about 90 wide, that stands behind the roof peak facing the player (+x is out of its door). Node `bird` slides out 34 along +x |
| `carousel` | centre | Hole 24. Node `floor` (turns: r 165 with the height profile of `disc`, a round hole r 17 at d 112, a 0, five gingerbread horses on canes at the places in the table), node `cup` (rides in that hole, like the course's cup, 29 deep), `column` (fixed, r 26), `top_canopy` (striped, scalloped, r 100, starts 85 above the turf) |
| `train_engine`, `train_car` | centre, turf | Hole 22. Facing +x. 62 and 54 long, 38 wide, 44 high. Car body `tint`, loaded with sweets. Wheels are nodes `wheel_...` |
| `train_track` | track centre | The whole track, sunk into the turf so that nothing is higher than 0.6 |
| `station` | middle of the floor | 128 x 90, 60 high |
| `curling_stone` | centre | r 20, 20 high: sugar-granite, handle in `tint` |
| `curling_target` | cup | Flat rings, 0.3 high at most, with a hole r 15.5 |
| `castle_tower` | centre | r 40, 100 high plus a cone roof in `tint`, a flag |
| `castle_gate` | middle of the opening | Arch over y ±50, at least 44 high inside, `top_` above 30 |
| `drawbridge` | hinge, turf | Reaches from 0 to x -94, y ±38, top surface at height 1. Turns about y |
| `cannon` | basket | Chocolate cannon, barrel along +x up 40 degrees, a cookie basket at the back that a ball rolls into. Node `barrel` |
| `choco_fall` | fountain centre | Curtains of chocolate from r 173, 27 high, down to the turf, over the angles of both pools (24 to 56 and 304 to 324 degrees, clockwise on the drawing). Material name `drink_fall` |
| `fondue_fountain` | centre, on the top tier | Hole 7. Basin r 30 and 22 high, two bells of flowing chocolate (`drink_fall`), 95 high, node `top_fountain` above 30 |
| `gumball` | centre | r 100 units, scaled like the bumper, glossy, `tint` |
| `gumball_machine`, `candy_bow`, `chocolate_lid` | base | Decoration beside holes 3, 20 (a ribbon round the stick, at the neck) and 26 (the lid, leaning behind the box). At most 220 wide |

## Course meshes

`solids`, `sails`, `wheels`, `ride`, `trains`, `stones`, `cannons`, `tongue` and hidden boosts are not drawn by the course. The course does: the ledges of holes 7 and 11 as cut cake (sponge layers, icing on the edge, drips), a pit 36 deep under the whole ride of hole 24 with the usual ring round it and **no** cup of its own, no turf under the track where the track piece lies, a quay at both docks of hole 11, the moat of hole 36 as `drink`. For the light bake, put plain stand-ins where landmarks stand (`dummy_props`), so that they shade the turf.

## Who does what

| Owner | Files, this time |
|---|---|
| **Rules** | `src/game/`, `tests/`, `tools/difficulty.mjs`, `src/map.js` |
| **Pieces** | `blender/pieces.py` or a new `blender/landmarks.py`, `public/models/pieces/` |
| **Course** | as before; bakes a hole only when the lead says its layout is final |
| **Game** | the rest of `src/` |
| **Lead** | this file, order of the Blender queue, review |

# Fourth part: eight new Sour holes

**Status: built, 24 December 2026.** All eight have their final cakes.

The plain rectangles of the Sour 18 (19, 21, 22, 23, 26, 28, 32, 33) were redesigned; the user approved the drawings in `designs/new-sour.html` (layouts: `designs/sour.mjs`, routes: `designs/sour-routes.mjs`). `src/game/holes.js` is what counts now: 22 and 26 became easier than drawn, and the pipe of 21 comes in over the upper rail so that it does not lie across the lane. Each hole has a safe way and a bold one. The Sour 18 is par 65.

- Their fairways, liquid and ice are drawn in `tools/outlines.mjs`, like those of the Sweet 18.
- `look: 'snowball'` on a slider (33): piece `snowball`, r 24, origin in its middle, scaled by `r / 24`; the game rolls it as far as it moves.
- A belt may run over slopes (33), a tube may start in the top of a mound (28), a spring may throw a ball up a ledge of about 40 (26).
- `LAYOUT` 4 in `src/save.js` puts bests on the old eight and the Sour course record aside.

# Fifth part: the Sour 18 as one climb

**Status: built, 24 December 2026.**

Ten Sour holes were drawn anew, two were made harder (Avalanche, Figure Skater), and all of them put in a new order: each table teaches its tricks one by one, and its last hole asks for all of them. The user approved the drawings in `designs/new-sour2.html` (layouts: `designs/sour2.mjs`, routes: `designs/sour2-routes.mjs`). The Sour 18 is par 76, from 3 up to 6.

- The numbers in the fourth part are the old ones: 21, 22, 23, 26, 28, 32, 33 are now 25, 28, 27, 29, 21, 32, 31.
- `src/game/holes.js` is what counts. It differs from the drawings where the finished cake asked for it: on Pipe Dream the middle cloud is upside down, because pipes cannot cross under a cake; the pipes of 30, 32, 33 and 34 come out of a wall or over a rail and no longer out of the middle of the turf; the snowball on the third shelf of 31 rolls less far, because it could bat a ball about for half a minute.
- Every hole has a way that is always open and one that can cost a stroke, and the second is worth it. Check both with a shaky player before moving an obstacle: one post more or less is worth up to three strokes.
- A ball that lands on a wall or a roof rolls off over the nearest side.
- `BENDS` in `blender/course.py` holds the bends of pipes that must turn back sharply (`build/bend_try.py`), and of the one on 23 that has to dive under the middle cloud. `build/pokes.py` tells whether a pipe comes up through the turf on its way.
- Levels: keep the border of a level at least 45 from the side of a cake that stands on another height, or the cake's side opens up (33, 35). Water areas that touch are drawn as one pool; arrows only show where a ramp really tilts.
- `LAYOUT` 5 in `src/save.js` puts bests on holes 20 to 36 and the Sour course record aside: those numbers are other holes now.

## Sixth part: eleven holes done over, after playing them

Holes 3, 4, 5, 11, 14, 16, 17, 19, 25, 34 and 36 were played and found wanting: one way was the only good one, or the fun part could not be reached.

- Measure both ways: let the shaky player play a hole with and without its short cut (`tubes: []`, `cannons: []`). More than about a stroke apart, and there is no choice.
- `pinball: true` on a hole (3, 34) makes its arrows race and its mints springier; `kick` is how hard gumballs throw. The pull itself is a hidden boost over the ramp, about five times what the tilt does. `arrows: true` on a hidden boost draws white arrows for it.
- Water costs only the putt that went in. The same goes for falling off the course.
- What the pointer means is `aimedAt()` in `src/game/height.js`: the turf under it, or the loop it points at.
- An island in a pool cannot be built (pools are drawn as one outline), a causeway can.
- `LAYOUT` 6 puts bests on the eleven and both course records aside. The Sweet 18 is par 59 now, the Sour 18 par 74.
