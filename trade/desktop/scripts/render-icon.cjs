// Usage (from trade/desktop): electron scripts/render-icon.cjs <dir holding icon.svg> — then copy icon-512.png → build/icon.png, icon.ico → build/icon.ico, icon-256.png → src/assets/app-icon.png.
// Rasterise icon.svg at every size with Chromium (Electron), write PNGs and a PNG-packed .ico.
const { app, BrowserWindow } = require('electron')
const fs = require('fs'), path = require('path')
const dir = process.argv[process.argv.length - 1]
const SIZES = [16, 20, 24, 32, 40, 48, 64, 128, 256, 512]
app.whenReady().then(async () => {
  const w = new BrowserWindow({ show: false, webPreferences: { offscreen: true } })
  await w.loadURL('data:text/html,<body></body>')
  const svg = fs.readFileSync(path.join(dir, 'icon.svg'), 'utf8')
  const out = await w.webContents.executeJavaScript(`(async () => {
    const img = new Image(); img.src = 'data:image/svg+xml;base64,' + ${JSON.stringify(Buffer.from(svg).toString('base64'))}
    await img.decode()
    const res = {}
    for (const s of ${JSON.stringify(SIZES)}) {
      const c = document.createElement('canvas'); c.width = c.height = s
      const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(img, 0, 0, s, s)
      res[s] = c.toDataURL('image/png').split(',')[1]
    }
    return res
  })()`)
  const pngs = {}
  for (const s of SIZES) { pngs[s] = Buffer.from(out[s], 'base64'); fs.writeFileSync(path.join(dir, `icon-${s}.png`), pngs[s]) }
  const ico = [16, 20, 24, 32, 40, 48, 64, 128, 256]
  const head = Buffer.alloc(6); head.writeUInt16LE(0, 0); head.writeUInt16LE(1, 2); head.writeUInt16LE(ico.length, 4)
  let offset = 6 + 16 * ico.length
  const entries = [], blobs = []
  for (const s of ico) {
    const e = Buffer.alloc(16); const b = pngs[s]
    e.writeUInt8(s >= 256 ? 0 : s, 0); e.writeUInt8(s >= 256 ? 0 : s, 1); e.writeUInt8(0, 2); e.writeUInt8(0, 3)
    e.writeUInt16LE(1, 4); e.writeUInt16LE(32, 6); e.writeUInt32LE(b.length, 8); e.writeUInt32LE(offset, 12)
    offset += b.length; entries.push(e); blobs.push(b)
  }
  fs.writeFileSync(path.join(dir, 'icon.ico'), Buffer.concat([head, ...entries, ...blobs]))
  app.quit()
})
