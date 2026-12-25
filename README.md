# Candyland Golf

Mini golf on giant cakes. Two courses of 18 holes, for one to four players taking turns on one computer: the easygoing **Sweet 18** and the tricky **Sour 18**, with gingerbread windmills, loops, tunnels, a hungry gummy bear, candy trains and a castle with a cannon. Free, no ads and no account.

### [▶ Play it in your browser](https://jkarrigan.github.io/candyland-golf/)

![The menu, beside a cake with a gingerbread windmill](docs/menu.jpg)

## Play in your browser

**[jkarrigan.github.io/candyland-golf](https://jkarrigan.github.io/candyland-golf/)** needs nothing installed. Use a computer with a mouse, trackpad or controller. Each hole loads as you reach it, so you need to be online, and your scores are kept in that browser.

## Download

Install it instead if you want to play without the internet. The installed game keeps its own scores.

| | |
|---|---|
| **Windows** 10 or 11 | **[Download for Windows](https://github.com/JKarrigan/candyland-golf/releases/latest/download/Candyland-Golf-Windows-Setup.exe)** (about 205 MB) |
| **Mac** with macOS 13 or newer, Apple chip or Intel | **[Download for Mac](https://github.com/JKarrigan/candyland-golf/releases/latest/download/Candyland-Golf-Mac.dmg)** (about 320 MB) |

Your computer will warn you the first time, because this is a hobby project without a paid certificate from Microsoft or Apple. The steps below show how to get past that. Only do this with a copy from this page.

## Install on Windows

1. Click **Download for Windows** above.
2. If the browser says the file *isn't commonly downloaded*, keep it. In Edge: point at the file in the download list, click **⋯**, then **Keep**, then **Show more** and **Keep anyway**. In Chrome: click the arrow or **⋮** beside the file and choose to keep it.
3. Open **Candyland-Golf-Windows-Setup.exe**.
4. A blue window says **Windows protected your PC**. Click **More info**, then **Run anyway**.
5. That's all. The game installs itself, starts, and leaves an icon on the desktop and in the Start menu. It doesn't need an administrator password.

**No "Run anyway" button?** Some new Windows 11 computers have *Smart App Control* switched on, which blocks every app without a certificate. The game can't be installed on those. Please don't switch the protection off just for this: Windows may not let you switch it on again.

**To remove it:** Settings, Apps, Installed apps, Candyland Golf, Uninstall.

## Install on a Mac

1. Click **Download for Mac** above and open **Candyland-Golf-Mac.dmg**.
2. Drag **Candyland Golf** onto the **Applications** folder beside it.
3. Open it from Applications. The Mac says it can't check the app. Click **Done** (not *Move to Trash*).
4. Open **System Settings**, then **Privacy & Security**, and scroll down to **Security**. Beside the line about Candyland Golf click **Open Anyway**, and confirm.
5. From then on it opens like any other app.

On macOS 13 or 14 there is a shorter way for steps 3 and 4: hold **Control** and click the app, choose **Open**, then **Open** again.

**To remove it:** drag it from Applications to the Trash.

## How to play

Get the ball into the cup in as few strokes as you can. Ten strokes is the limit, then you pick it up. A ball in the drink or off the cake goes back to where it lay; only the putt counts.

| | Aim and putt | Look around |
|---|---|---|
| **Mouse** | Point. Hold the button for power, let go to putt. The right button calls it off. | Right-drag, scroll to zoom |
| **Keyboard** | Left and right arrows, with Shift for fine steps. Hold Space for power, let go to putt. Esc calls it off. | O for the view from above |
| **Controller** | Left stick, or the d-pad for fine steps. Hold A for power, let go to putt. B calls it off. | Right stick, bumpers to zoom, Y for the view from above |

- On a controller X shows the scorecard and Start goes to the buttons at the top. On a PlayStation controller A is the cross.
- **F11** switches full screen on Windows, **Control + Command + F** on a Mac. There is a button for it in the menu too.
- Names, scores and a round you left are kept on your computer.
- **Runs slowly?** Click **Graphics** in the menu until it says *low*.

![Candy Castle, the last hole](designs/photos/36.webp)

## For the curious

The game is JavaScript and three.js, the cakes and sweets are made in Blender by script, and every sound and tune is computed as it plays. [DEVELOPING.md](DEVELOPING.md) tells how to run and build it. The licences of the software and fonts it uses are in [THIRD_PARTY.txt](desktop/THIRD_PARTY.txt).
