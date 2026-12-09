// ExileDesk Trade icon: obsidian tile, gold exchange ring (two arrows), faceted gold gem.
const C = 128, R = 80
const pt = (deg, r = R) => { const a = deg * Math.PI / 180; return [C + r * Math.cos(a), C + r * Math.sin(a)] }
const f = (n) => n.toFixed(2)
function arrow(from, to) {
  const [x1, y1] = pt(from), [x2, y2] = pt(to)
  const a = to * Math.PI / 180
  const t = [-Math.sin(a), Math.cos(a)], n = [Math.cos(a), Math.sin(a)]
  const tip = [x2 + t[0] * 20, y2 + t[1] * 20]
  const b1 = [x2 + n[0] * 15 - t[0] * 2, y2 + n[1] * 15 - t[1] * 2], b2 = [x2 - n[0] * 15 - t[0] * 2, y2 - n[1] * 15 - t[1] * 2]
  return `<path d="M${f(x1)} ${f(y1)} A${R} ${R} 0 0 1 ${f(x2)} ${f(y2)}" fill="none" stroke="url(#ring)" stroke-width="13" stroke-linecap="round"/>
  <path d="M${f(tip[0])} ${f(tip[1])} L${f(b1[0])} ${f(b1[1])} L${f(b2[0])} ${f(b2[1])} Z" fill="url(#ring)" stroke="url(#ring)" stroke-width="3" stroke-linejoin="round"/>`
}
const A = [94, 112], B = [110, 90], Cc = [146, 90], D = [162, 112], E = [128, 176], L = [117, 112], Rr = [139, 112]
const poly = (pts, fill) => `<polygon points="${pts.map(p => p.join(',')).join(' ')}" fill="${fill}"/>`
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
      <stop offset="0" stop-color="#d9b866" stop-opacity=".28"/><stop offset="1" stop-color="#d9b866" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect x="10" y="10" width="236" height="236" rx="54" fill="url(#tile)" stroke="url(#edge)" stroke-width="5"/>
  <circle cx="128" cy="134" r="70" fill="url(#glow)"/>
  ${arrow(205, 325)}
  ${arrow(25, 145)}
  <g stroke="#2a220c" stroke-width="1.6" stroke-linejoin="round">
    ${poly([B, Cc, Rr, L], '#fbe7ae')}
    ${poly([A, B, L], '#e3c370')}
    ${poly([Cc, D, Rr], '#b99442')}
    ${poly([A, L, E], '#caa553')}
    ${poly([L, Rr, E], '#f0d48e')}
    ${poly([Rr, D, E], '#8f6f2b')}
  </g>
  <path d="M${A.join(' ')} L${B.join(' ')} L${Cc.join(' ')} L${D.join(' ')} L${E.join(' ')} Z" fill="none" stroke="#fff3cf" stroke-opacity=".55" stroke-width="2.2" stroke-linejoin="round"/>
  <path d="M118 96 l4 -4 l4 4 l-4 4 z" fill="#fffbe9" opacity=".9"/>
</svg>
`
require('fs').writeFileSync(process.argv[2], svg)
