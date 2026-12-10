// After Build-Installer.ps1 -Release: the files to upload to a GitHub release of m4vik/ExileDeskTools.
//
//   release/ExileDesk_<version>_x64-setup.exe       the installer (space-free name: GitHub renames spaces)
//   release/ExileDesk_<version>_x64-setup.exe.sig   its updater signature
//   release/latest.json                              what installed apps read to find the update
//
// The app reads https://github.com/m4vik/ExileDeskTools/releases/latest/download/latest.json, so the
// release must be tagged v<version>, be marked "latest" and carry all three files.
// Notes: `--notes "text"` or `--notes-file path` (Markdown, shown in Settings → Updates).
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const REPO = 'm4vik/ExileDeskTools';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = name => (process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] : undefined);

const version = JSON.parse(fs.readFileSync(path.join(root, 'src-tauri/tauri.conf.json'), 'utf8')).version;
const target = process.env.CARGO_TARGET_DIR ?? path.join(root, 'src-tauri/target/installer-release');
const nsis = path.join(target, 'x86_64-pc-windows-msvc/release/bundle/nsis');
const setup = fs.existsSync(nsis) && fs.readdirSync(nsis).find(name => name.endsWith(`_${version}_x64-setup.exe`));
if (!setup) throw Error(`No ${version} setup in ${nsis}. Run Build-Installer.ps1 -Release first.`);
const signature = path.join(nsis, setup + '.sig');
if (!fs.existsSync(signature)) throw Error(`${setup}.sig is missing: the build ran without the updater signing key.`);

const out = path.join(root, 'release');
fs.mkdirSync(out, {recursive: true});
const asset = `ExileDesk_${version}_x64-setup.exe`;
fs.copyFileSync(path.join(nsis, setup), path.join(out, asset));
fs.copyFileSync(signature, path.join(out, asset + '.sig'));
const notes = arg('--notes-file') ? fs.readFileSync(arg('--notes-file'), 'utf8') : arg('--notes') ?? `Exile Desk ${version}`;
const manifest = {
  version,
  notes,
  pub_date: new Date().toISOString(),
  platforms: {
    'windows-x86_64': {
      signature: fs.readFileSync(signature, 'utf8').trim(),
      url: `https://github.com/${REPO}/releases/download/v${version}/${asset}`,
    },
  },
};
fs.writeFileSync(path.join(out, 'latest.json'), JSON.stringify(manifest, null, 2) + '\n');
console.log(`release/: ${asset}, ${asset}.sig, latest.json → upload to a release tagged v${version}`);
