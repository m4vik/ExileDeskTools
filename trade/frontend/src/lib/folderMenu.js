import { FOLDER_ICONS, FOLDER_CURRENCY_ICONS, FOLDER_COLORS } from './folderLive.js'
import { TONES, playPing } from './ping-sound.js'
import { notifyPrefs } from './notifications.js'
import { openIconPicker } from './iconPicker.js'

// The folder right-click submenus shared by Workspace and Live: icon, color, ping sound, OS
// notification. Every choice is a field on the folder node (persisted with the workspace document);
// searches inherit sound/notify from their nearest folder (folderLive.alertFor).
const tick = (on) => (on ? '✓ ' : ' ')
const ICON_LABEL = { folder: 'Folder', star: 'Star', bolt: 'Bolt', gem: 'Gem', sword: 'Weapon', shield: 'Armour', ring: 'Jewellery', flask: 'Flask', target: 'Target', flame: 'Flame', crown: 'Crown', coin: 'Coin' }

export function folderStyleItems(d, setField) {
  if (d.kind !== 'folder' || d.sys) return []
  const alert = d.alert || {}
  const setAlert = (patch) => {
    const next = { ...alert, ...patch }
    for (const k of Object.keys(next)) if (next[k] === undefined || next[k] === null) delete next[k]
    setField(d.id, { alert: Object.keys(next).length ? next : undefined })
  }
  const prefs = notifyPrefs()
  return [
    { id: 'folder-style', sep: true },
    // The catalog (game currency art, items, symbols) first; the quick list below stays for the regulars.
    { id: 'icon:catalog', label: 'Icon catalog…', run: () => openIconPicker({ value: d.icon, title: `Icon for “${d.name || 'folder'}”`, onPick: (icon) => setField(d.id, { icon }) }) },
    { label: 'Icon', children: [
      { id: 'icon:none', label: `${tick(!d.icon)}Default`, run: () => setField(d.id, { icon: undefined }) },
      ...FOLDER_ICONS.map(i => ({ id: `icon:${i}`, label: `${tick(d.icon === i)}${ICON_LABEL[i] || i}`, run: () => setField(d.id, { icon: i }) })),
      ...FOLDER_CURRENCY_ICONS.map(n => ({ id: `icon:cur:${n}`, label: `${tick(d.icon === `cur:${n}`)}${n}`, run: () => setField(d.id, { icon: `cur:${n}` }) })),
    ] },
    { label: 'Color', children: [
      { id: 'color:none', label: `${tick(!d.color)}Default`, run: () => setField(d.id, { color: undefined }) },
      ...FOLDER_COLORS.map(c => ({ id: `color:${c.id}`, label: `${tick(d.color === c.id)}${c.label}`, run: () => setField(d.id, { color: c.id }) })),
    ] },
    { label: 'Ping sound', children: [
      { id: 'tone:inherit', label: `${tick(!alert.tone && !alert.mute)}Inherit`, run: () => setAlert({ tone: undefined, mute: undefined }) },
      { id: 'tone:mute', label: `${tick(!!alert.mute)}Mute`, run: () => setAlert({ mute: true }) },
      ...Object.entries(TONES).map(([id, t]) => ({ id: `tone:${id}`, label: `${tick(!alert.mute && alert.tone === id)}${t.label}`,
        run: () => { setAlert({ tone: id, mute: undefined }); playPing(prefs.volume, id, { preview: true }) } })),
    ] },
    { label: 'OS notification', children: [
      { id: 'os:inherit', label: `${tick(alert.os === undefined)}Inherit (${prefs.live.os ? 'on' : 'off'})`, run: () => setAlert({ os: undefined }) },
      { id: 'os:on', label: `${tick(alert.os === true)}On`, run: () => setAlert({ os: true }) },
      { id: 'os:off', label: `${tick(alert.os === false)}Off`, run: () => setAlert({ os: false }) },
    ] },
  ]
}
