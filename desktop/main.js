/*
 * Candyland Golf as an app for Windows and Mac: a window round the finished game in ../dist.
 *
 * The game is served from app://game/, a made-up address inside the app. Opened as plain files, browsers refuse
 * module scripts and fetch. Nothing goes over the network, and the game asks for nothing from the computer.
 *
 * `--check` opens the game unseen, plays through each world, prints what it found and leaves with 0 if all is well.
 * With `--picture` it also leaves check.png, a picture of the menu.
 */
import { app, BrowserWindow, ipcMain, Menu, net, protocol, session } from 'electron'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve, sep } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const HERE = fileURLToPath(new URL('.', import.meta.url))
const GAME = app.isPackaged ? join(process.resourcesPath, 'game') : resolve(HERE, '../dist')
const START = 'app://game/index.html'
const MAC = process.platform === 'darwin'
const CHECK = process.argv.includes('--check')

protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }])
// Laptops with two graphics chips: the fast one, please.
app.commandLine.appendSwitch('force_high_performance_gpu')
// Music from the start, also for players who only touch a controller.
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required')
// A check starts from nothing and leaves nobody's scores changed.
const scratch = CHECK && mkdtempSync(join(tmpdir(), 'candyland-golf-check-'))
if (scratch) app.setPath('userData', scratch)

const POLICY = "default-src 'self' data: blob:; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; object-src 'none'; frame-src 'none'; base-uri 'none'; form-action 'none'"

/** A file of the game, and nothing outside its folder. */
async function serve(request) {
  const none = new Response('Not found', { status: 404 })
  let path
  try { path = decodeURIComponent(new URL(request.url).pathname) } catch { return none }
  const file = resolve(GAME, `.${path}`)
  // The game copes with a missing model by itself, as long as it is told.
  if (!file.startsWith(GAME + sep) || !existsSync(file)) return none
  const answer = await net.fetch(pathToFileURL(file).href)
  const headers = new Headers(answer.headers)
  headers.set('Content-Security-Policy', POLICY)
  return new Response(answer.body, { status: answer.status, headers })
}

// ── The window, where and as large as it was last time ────────────────────

const memory = () => join(app.getPath('userData'), 'window.json')
function remembered() {
  try {
    const { width, height, full, large } = JSON.parse(readFileSync(memory(), 'utf8'))
    return { width: Math.max(640, Number(width) || 1280), height: Math.max(480, Number(height) || 800), full: !!full, large: !!large }
  } catch { return { width: 1280, height: 800, full: false, large: false } }
}

let win = null
function open() {
  const was = remembered()
  win = new BrowserWindow({
    width: was.width, height: was.height, minWidth: 640, minHeight: 480, show: false, fullscreen: was.full && !CHECK,
    title: 'Candyland Golf', backgroundColor: '#ffb7d2', autoHideMenuBar: true,
    webPreferences: { preload: join(HERE, 'preload.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false, backgroundThrottling: !CHECK, devTools: !app.isPackaged, spellcheck: false },
  })
  if (was.large) win.maximize()
  if (!CHECK) win.once('ready-to-show', () => win.show())
  win.on('close', () => {
    if (CHECK) return
    const { width, height } = win.getNormalBounds()
    try { writeFileSync(memory(), JSON.stringify({ width, height, full: win.isFullScreen(), large: win.isMaximized() })) } catch { /* then it opens at its usual size */ }
  })
  win.on('closed', () => { win = null })
  for (const kind of ['enter-full-screen', 'leave-full-screen']) win.on(kind, () => win?.webContents.send('full', win.isFullScreen()))
  // The game has no links and opens nothing.
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('will-navigate', e => e.preventDefault())
  win.webContents.on('before-input-event', (e, key) => {
    if (key.type !== 'keyDown' || key.isAutoRepeat) return
    if (key.key === 'F11' || (key.key === 'Enter' && key.alt)) { e.preventDefault(); toggleFull() }
  })
  win.loadURL(START)
  return win
}
const toggleFull = () => win?.setFullScreen(!win.isFullScreen())

ipcMain.on('full', toggleFull)
ipcMain.on('quit', () => app.quit())
ipcMain.handle('is-full', () => !!win?.isFullScreen())

// ── Checking itself ───────────────────────────────────────────────────────

async function check() {
  const problems = []
  const page = open().webContents
  page.on('console-message', e => { if (e.level === 'error') problems.push(`console: ${e.message}`) })
  page.on('render-process-gone', (_, d) => problems.push(`the page is gone: ${d.reason}`))
  const found = await page.executeJavaScript(`(async () => {
    const wait = ms => new Promise(r => setTimeout(r, ms)), G = CandylandGolf, out = { holes: [] }
    for (let i = 0; i < 600 && !document.body.classList.contains('ready'); i++) await wait(100)
    out.ready = document.body.classList.contains('ready')
    const gl = G.view.renderer.getContext(), info = gl.getExtension('WEBGL_debug_renderer_info')
    out.graphics = info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : 'unknown'
    for (const i of [0, 7, 14, 20, 35]) {
      await G.practise(i)
      G.camera.skipIntro()
      G.advance(1); G.setAim(G.game.aim.angle, 0.4); G.shoot(); G.advance(3); G.draw()
      out.holes.push({ hole: i + 1, missing: G.stats.missing, standin: G.stats.standin, strokes: Number(document.getElementById('hudStrokes').textContent) })
    }
    out.saves = !!localStorage.getItem('gumdrop-golf-3d.v1')
    out.controllers = typeof navigator.getGamepads
    out.music = G.music
    out.buttons = [btnFull.hidden, btnQuit.hidden]
    return out
  })()`).catch(e => { problems.push(String(e)); return null })
  if (!found?.ready) problems.push('the game never got ready')
  for (const h of found?.holes || []) if (h.missing.length || h.standin || h.strokes < 1) problems.push(`hole ${h.hole}: ${JSON.stringify(h)}`)
  if (found && (!found.saves || found.music == null || found.buttons.some(Boolean))) problems.push('saving, music or the buttons of the app do not work')
  const outside = await net.fetch('app://game/..%2f..%2fpackage.json').then(r => r.status, () => 404)
  if (outside !== 404) problems.push('files outside the game can be read')
  if (process.argv.includes('--picture')) {
    await page.executeJavaScript('CandylandGolf.menu().then(() => new Promise(r => setTimeout(r, 4000)))')
    writeFileSync(join(process.cwd(), 'check.png'), (await page.capturePage()).toPNG())
  }
  console.log(JSON.stringify({ version: app.getVersion(), system: `${process.platform} ${process.arch}`, found, problems }, null, 1))
  win?.destroy()
  await session.defaultSession.clearStorageData().catch(() => {})
  process.on('exit', () => { try { rmSync(scratch, { recursive: true, force: true }) } catch { /* the system clears it */ } })
  app.exit(problems.length ? 1 : 0)
}

// ── Life ──────────────────────────────────────────────────────────────────

if (!CHECK && !app.requestSingleInstanceLock()) app.quit()
else {
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus() } })
  app.on('window-all-closed', () => { if (!CHECK) app.quit() })
  app.whenReady().then(() => {
    protocol.handle('app', serve)
    session.defaultSession.setPermissionRequestHandler((_, __, answer) => answer(false))
    // No menu bar on Windows; on a Mac there always is one.
    Menu.setApplicationMenu(MAC ? Menu.buildFromTemplate([{ role: 'appMenu' }, { role: 'editMenu' }, { label: 'View', submenu: [{ role: 'togglefullscreen' }] }, { role: 'windowMenu' }]) : null)
    if (CHECK) { setTimeout(() => { console.log('{"problems":["took too long"]}'); app.exit(1) }, 150_000); check() }
    else open()
  })
}
