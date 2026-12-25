# Working on Candyland Golf

How to play and install it is in the [README](README.md).

Mini golf on cakes, for one to four players taking turns: the easygoing Sweet 18 and the tricky Sour 18, with loops, jelly trampolines, spinning lollipops, conveyor belts and doors that open and shut. The Sweet 18 start simple and grow more intricate hole by hole, and most offer a risky short cut next to a safe way round. The Sour 18 are one climb too, from par 3 to a castle of par 6: a roller coaster, a jelly staircase, a skull you putt down the nose of, a mountain with rolling snowballs. Many holes are built round a landmark you putt through, over or onto: gingerbread windmills, a tiered fountain, a water wheel, a hungry gummy bear, a merry-go-round, candy trains, a castle with a cannon. The courses and sweets are modelled in Blender and drawn with three.js. It began as a 3D version of the 2D game Gumdrop Golf, which is why the folder and the saved scores still carry that name; its physics and holes have grown since.

```bash
npm install
npm run dev      # http://localhost:4190
npm test         # physics, heights, and every hole solved within par
npm run build    # static files in dist/, npm run preview serves them
```

The build packs the models to about half their size (`vite-models.js`); the dev server uses them as exported. The first screen is a download of about 16 MB, each further hole 2 to 4 MB, and a new world about 12 MB, fetched while the hole before it is played.

## How it behaves

Power builds up to full in a little over a second and stays there until you let go. You can still turn the line while you hold; the camera waits. Only you turn the line: it stays as it is on the turf when the camera moves.

The cup is a real hole with a rim, a wall and a floor: a ball can drop, rattle, lip out or hop over it, depending on its speed and where it meets the rim. It spins, circles the wall and bounces until it lies still. Tunnels work the same way: a shaft, a pipe that runs downhill inside or between the cakes, and a spout lower down.

Progress, names and settings are kept in the browser (`gumdrop-golf-3d.v1`). Graphics quality is chosen automatically and drops when frames are slow; the menu can fix it.

## The apps for Windows and Mac

`desktop/` puts the finished game in a window of its own, with Electron. It has its own `package.json`, so the game itself stays free of it.

```bash
npm run build                 # first the game: the apps carry dist/
cd desktop
npm install
npm start                     # the app, without an installer
npm run check                 # opens it unseen, plays five holes, says what is wrong
npm run win                   # out/Candyland-Golf-Windows-Setup.exe
npm run mac                   # out/Candyland-Golf-Mac.dmg, for Apple and Intel; needs a Mac
```

Both are made on a Mac. An installed app checks itself too: start it with `--check`. The installers are not signed with a paid certificate, so Windows and macOS warn about them; the README tells players what to do. `desktop/assets/icon.svg` is the icon, `npx electron assets/draw-icon.mjs` draws the pictures from it. For a new version, raise `version` in `desktop/package.json`, build both, and attach them to a new release under the same file names: the links in the README always lead to the latest.

## Where things are

- `src/game/`: physics, holes and terrain height. No drawing here.
- `src/game.js`: turns, scores, saving. `src/save.js` puts bests aside when their holes are replaced. `src/input.js`, `src/sound.js`, `src/ui.js` do what they say.
- `src/music.js`: the background music, one tune per world, written as notes and played by synthesised instruments. The game has the candy arcade band (`BAND`). Four others can play the same tunes (`BANDS`): compare them on `/designs/music.html`, or play with one through `/?music=ukulele` (`toy`, `ukulele`, `bossa`, `lofi`, `arcade`).
- `src/plastic.js`: the sound of the ball in a pipe, tapping and rolling on plastic.
- `src/pad.js`: game controllers. Buttons are meant by their place, and every connected controller works.
- `src/loader.js`: the loading screen between holes. `src/map.js` draws the hole on it from the same lists the physics uses.
- `src/view/`: everything on screen. `stage.js` is what the game talks to. `landmarks.js` places and moves the big pieces some holes are built round (mills, trains, the bear, the castle); where a building stands is in the hole's own `places`, or else in its `PLACES` table by hole name.
- `tests/`: `holes-0` to `holes-5` each solve a sixth of the holes, side by side. `node tools/difficulty.mjs 19 20` tells how hard a hole is for a player with shaky hands. `node tools/check_surfaces.mjs 11` compares a finished cake with what the ball feels: hidden water, turf at the wrong height.
- `blender/`: scripts that make the models in `public/`. `PLAN.md` describes the file formats. A missing model gets a simple stand-in, so the game always runs.

## Trying things from the console

`?hole=6` opens a hole directly. `CandylandGolf` has `practise(i)` (counted from 0), `setAim(angle, power)`, `shoot()`, `advance(seconds)`, `draw()`, `camera`, `quality(name)`, `stats` and `bench(frames)`; `advance` and `draw` also work in a hidden tab.
