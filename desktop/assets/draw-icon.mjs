/* Draws icon.svg as the two pictures the installers need: electron assets/draw-icon.mjs. A Mac icon has air round it, a Windows one has not. */
import { app, BrowserWindow } from 'electron'
import { readFileSync, writeFileSync } from 'node:fs'

const svg = readFileSync(new URL('icon.svg', import.meta.url), 'utf8')
app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false })
  await win.loadURL('data:text/html,')
  for (const [name, box] of [['mac', '0 0 1024 1024'], ['win', '92 92 840 840']]) {
    const url = await win.webContents.executeJavaScript(`new Promise((yes, no) => { const i = new Image(); i.onload = () => { const c = document.createElement('canvas'); c.width = c.height = 1024; c.getContext('2d').drawImage(i, 0, 0, 1024, 1024); yes(c.toDataURL('image/png')) }; i.onerror = no; i.src = 'data:image/svg+xml;base64,' + ${JSON.stringify(Buffer.from(svg.replace('viewBox="0 0 1024 1024"', `width="1024" height="1024" viewBox="${box}"`)).toString('base64'))} })`)
    writeFileSync(new URL(`icon-${name}.png`, import.meta.url), Buffer.from(url.split(',')[1], 'base64'))
  }
  app.quit()
})
