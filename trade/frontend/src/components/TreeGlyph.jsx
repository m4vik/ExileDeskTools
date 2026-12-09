import Cur from './Cur.jsx'

// Line icons for the search tree (folders, searches) — replaces the old emoji glyphs, which rendered
// differently on every OS and ignored the theme. 24-unit, stroke = currentColor, so a folder's color
// tints its icon. `cur:<Currency name>` renders that currency's own icon instead.
const P = {
  folder: <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />,
  folderOpen: <><path d="M3 7a2 2 0 0 1 2-2h4l2 2h6a2 2 0 0 1 2 2v1" /><path d="M3 17l2.5-6.5A1.5 1.5 0 0 1 6.9 9.5H21l-2.6 7.6a2 2 0 0 1-1.9 1.4H5a2 2 0 0 1-2-2z" /></>,
  star: <path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8L3.5 9.7l5.9-.9z" />,
  bolt: <path d="M13 2 4 14h7l-1 8 9-12h-7z" />,
  gem: <><path d="M6 3h12l3 6-9 12L3 9z" /><path d="M3 9h18M9 3l3 18 3-18" /></>,
  sword: <><path d="M14.5 17.5 3 6V3h3l11.5 11.5" /><path d="m13 19 6-6M16 16l4 4M19 21l2-2" /></>,
  shield: <path d="M12 3l8 3v6c0 4.5-3.4 8.2-8 9-4.6-.8-8-4.5-8-9V6z" />,
  ring: <><circle cx="12" cy="14" r="6" /><path d="M9.5 8.5 8 4h8l-1.5 4.5" /></>,
  flask: <><path d="M9 3h6M10 3v6L4.5 18.5A1.7 1.7 0 0 0 6 21h12a1.7 1.7 0 0 0 1.5-2.5L14 9V3" /><path d="M7 15h10" /></>,
  target: <><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="5" /><circle cx="12" cy="12" r="1" /></>,
  flame: <path d="M12 3c1 3.5 5 5.5 5 10a5 5 0 0 1-10 0c0-2.5 1.5-3.5 2-5 .8 1.5 1.5 2 2.5 2C11.5 7.5 11 5.5 12 3z" />,
  crown: <><path d="M3 7l4.5 4L12 5l4.5 6L21 7l-2 11H5z" /><path d="M5 21h14" /></>,
  coin: <><circle cx="12" cy="12" r="9" /><path d="M14.8 9.2A3 3 0 0 0 12 8c-1.7 0-3 .9-3 2s1.3 1.7 3 2 3 .9 3 2-1.3 2-3 2a3 3 0 0 1-2.8-1.2M12 6.5v11" /></>,
  // Game-world symbols for folders (owner, 2026-12-09: a stash folder gets a chest, a map folder a map).
  chest: <><path d="M3 10a5 5 0 0 1 5-5h8a5 5 0 0 1 5 5v9H3z" /><path d="M3 12h18M10 12v3h4v-3" /></>,
  map: <><path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2z" /><path d="M9 4v14M15 6v14" /></>,
  tablet: <><rect x="5" y="3" width="14" height="18" rx="2" /><circle cx="12" cy="12" r="3" /><path d="M12 6v3M12 15v3" /></>,
  skull: <><path d="M5 11a7 7 0 1 1 14 0c0 2.5-1.5 4-3 4.8V19H8v-3.2C6.5 15 5 13.5 5 11z" /><circle cx="9.5" cy="11" r="1.5" /><circle cx="14.5" cy="11" r="1.5" /></>,
  key: <><circle cx="8" cy="15" r="4" /><path d="m11 12 9-9M17 6l3 3M15 8l2 2" /></>,
  hourglass: <path d="M6 3h12M6 21h12M7 3c0 5 10 5 10 9s-10 4-10 9M17 3c0 5-10 5-10 9s10 4 10 9" />,
  scroll: <><path d="M6 4h11a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H7a3 3 0 0 1-3-3V6a2 2 0 0 1 2-2z" /><path d="M8 8h7M8 12h7M8 16h4" /></>,
  gear: <><circle cx="12" cy="12" r="3" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1" /></>,
  eye: <><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></>,
  history: <><path d="M3 12a9 9 0 1 0 3-6.7L3 8" /><path d="M3 3v5h5M12 7v5l3 2" /></>,
  search: <><circle cx="11" cy="11" r="6.5" /><path d="m20 20-4.3-4.3" /></>,
  note: <><path d="M6 3h9l4 4v14H6z" /><path d="M14 3v5h5M9 13h7M9 17h5" /></>,
  warn: <><path d="M12 3 2 20h20z" /><path d="M12 10v4M12 17.5v.01" /></>,
  mute: <><path d="M4 9v6h4l5 4V5L8 9z" /><path d="m16 9 5 6M21 9l-5 6" /></>,
  pencil: <path d="M4 20l1-4L16.5 4.5a2.1 2.1 0 0 1 3 3L8 19z" />,
}

// `art:<file>`: game art bundled in public/regex-art (waystone, precursor tablets).
export const ART_BASE = '/regex-art/'

export default function TreeGlyph({ icon = 'folder', size = 15, color, title }) {
  if (typeof icon === 'string' && icon.startsWith('art:')) {
    return <span className="tree-glyph cur-glyph" title={title} style={{ width: size, height: size }}><img src={ART_BASE + icon.slice(4)} alt={title || ''} width={size} height={size} /></span>
  }
  if (typeof icon === 'string' && icon.startsWith('cur:')) {
    return <span className="tree-glyph cur-glyph" title={title} style={{ width: size, height: size }}><Cur name={icon.slice(4)} size={size} /></span>
  }
  return (
    <svg className="tree-glyph" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden={title ? undefined : 'true'}
      role={title ? 'img' : undefined} style={color ? { color } : undefined}>
      {title && <title>{title}</title>}
      {P[icon] || P.folder}
    </svg>
  )
}
