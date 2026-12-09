// Exile Desk app icon: obsidian tile with a gold edge (same family as ExileDesk Trade's icon),
// a gold route ring with four waypoint ticks, and a faceted gold waystone in the middle.
// Usage: node scripts/icon/make-app-icon-svg.mjs public/app-icon.svg
import {writeFileSync} from 'node:fs';
const C = 128, R = 84;
const f = n => n.toFixed(2);
const pt = (deg, r = R) => { const a = (deg - 90) * Math.PI / 180; return [C + r * Math.cos(a), C + r * Math.sin(a)]; };
// Ring: four arcs broken at the waypoints (top, right, bottom, left).
const arcs = [0, 90, 180, 270].map(start => {
  const [x1, y1] = pt(start + 13), [x2, y2] = pt(start + 77);
  return `<path d="M${f(x1)} ${f(y1)} A${R} ${R} 0 0 1 ${f(x2)} ${f(y2)}" fill="none" stroke="url(#ring)" stroke-width="9" stroke-linecap="round"/>`;
}).join('\n  ');
const ticks = [0, 90, 180, 270].map(deg => {
  const [x, y] = pt(deg);
  return `<circle cx="${f(x)}" cy="${f(y)}" r="${deg === 0 ? 10 : 7}" fill="${deg === 0 ? '#f6dc98' : '#b99442'}" stroke="#2a220c" stroke-width="1.6"/>`;
}).join('\n  ');
// Waystone: a tall crystal, lit from the upper left.
const T = [128, 70], TL = [104, 98], TR = [152, 98], BL = [104, 158], BR = [152, 158], B = [128, 186], M = [128, 108], MB = [128, 168];
const poly = (pts, fill) => `<polygon points="${pts.map(p => p.join(',')).join(' ')}" fill="${fill}"/>`;
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" width="256" height="256">
  <defs>
    <radialGradient id="tile" cx="50%" cy="30%" r="75%">
      <stop offset="0" stop-color="#2a2f29"/><stop offset=".55" stop-color="#151816"/><stop offset="1" stop-color="#0a0c0b"/>
    </radialGradient>
    <linearGradient id="edge" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#f0d48e" stop-opacity=".85"/><stop offset="1" stop-color="#6b5722" stop-opacity=".7"/>
    </linearGradient>
    <linearGradient id="ring" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#f6dc98"/><stop offset=".5" stop-color="#d9b866"/><stop offset="1" stop-color="#9a7a34"/>
    </linearGradient>
    <radialGradient id="glow" cx="50%" cy="52%" r="40%">
      <stop offset="0" stop-color="#d9b866" stop-opacity=".3"/><stop offset="1" stop-color="#d9b866" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect x="10" y="10" width="236" height="236" rx="54" fill="url(#tile)" stroke="url(#edge)" stroke-width="5"/>
  <circle cx="128" cy="128" r="72" fill="url(#glow)"/>
  ${arcs}
  ${ticks}
  <g stroke="#2a220c" stroke-width="1.6" stroke-linejoin="round">
    ${poly([T, TL, M], '#fbe7ae')}
    ${poly([T, M, TR], '#e3c370')}
    ${poly([TL, BL, MB, M], '#f0d48e')}
    ${poly([M, MB, BR, TR], '#b99442')}
    ${poly([BL, B, MB], '#caa553')}
    ${poly([MB, B, BR], '#8f6f2b')}
  </g>
  <path d="M${T.join(' ')} L${TR.join(' ')} L${BR.join(' ')} L${B.join(' ')} L${BL.join(' ')} L${TL.join(' ')} Z" fill="none" stroke="#fff3cf" stroke-opacity=".55" stroke-width="2.2" stroke-linejoin="round"/>
  <path d="M114 100 l4 -5 l4 5 l-4 5 z" fill="#fffbe9" opacity=".9"/>
</svg>
`;
writeFileSync(process.argv[2], svg);
