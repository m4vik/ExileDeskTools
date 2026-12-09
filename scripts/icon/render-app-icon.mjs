// Rasterise public/app-icon.svg with headless Edge at every icon size (each drawn at its own size on a
// 256 px page, then cropped — Edge can't open a 16 px window), pack src-tauri/icons/icon.ico (PNG-packed,
// 16–256 px) and write public/app-icon-64.png. Windows only (msedge.exe + PowerShell for the crop).
// Usage: node scripts/icon/render-app-icon.mjs
import {execFileSync} from 'node:child_process';
import {existsSync, mkdtempSync, readFileSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const edge = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].find(existsSync);
if (!edge) throw new Error('msedge.exe not found');
const svg = readFileSync(resolve('public/app-icon.svg'), 'utf8');
const dir = mkdtempSync(join(tmpdir(), 'ed-icon-'));
const SIZES = [16, 20, 24, 32, 40, 48, 64, 128, 256];
const pngs = {};
for (const s of SIZES) {
  const html = join(dir, `i${s}.html`);
  writeFileSync(html, `<!doctype html><html><body style="margin:0;background:transparent;overflow:hidden">${svg.replace('width="256" height="256"', `width="${s}" height="${s}" style="display:block"`)}</body></html>`);
  const page = join(dir, `page-${s}.png`), out = join(dir, `icon-${s}.png`);
  execFileSync(edge, ['--headless=new', '--disable-gpu', '--no-first-run', `--user-data-dir=${join(dir, 'profile')}`, '--hide-scrollbars',
    '--force-device-scale-factor=1', '--default-background-color=00000000', '--window-size=256,256', `--screenshot=${page}`,
    pathToFileURL(html).href], {stdio: 'ignore', timeout: 60000});
  execFileSync('powershell', ['-NoProfile', '-Command', `Add-Type -AssemblyName System.Drawing; $src=[System.Drawing.Bitmap]::FromFile('${page}'); `
    + `$dst=$src.Clone((New-Object System.Drawing.Rectangle 0,0,${s},${s}), $src.PixelFormat); $dst.Save('${out}',[System.Drawing.Imaging.ImageFormat]::Png); $src.Dispose(); $dst.Dispose()`]);
  pngs[s] = readFileSync(out);
}
const head = Buffer.alloc(6); head.writeUInt16LE(0, 0); head.writeUInt16LE(1, 2); head.writeUInt16LE(SIZES.length, 4);
let offset = 6 + 16 * SIZES.length;
const entries = [], blobs = [];
for (const s of SIZES) {
  const e = Buffer.alloc(16), b = pngs[s];
  e.writeUInt8(s >= 256 ? 0 : s, 0); e.writeUInt8(s >= 256 ? 0 : s, 1);
  e.writeUInt16LE(1, 4); e.writeUInt16LE(32, 6); e.writeUInt32LE(b.length, 8); e.writeUInt32LE(offset, 12);
  offset += b.length; entries.push(e); blobs.push(b);
}
writeFileSync(resolve('src-tauri/icons/icon.ico'), Buffer.concat([head, ...entries, ...blobs]));
writeFileSync(resolve('public/app-icon-64.png'), pngs[64]);
console.log('icon.ico', SIZES.join(','), 'from', dir);
