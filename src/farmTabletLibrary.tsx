import {useState} from 'react';
import catalog from './farmTablets.json';

export function FarmTabletLibrary() {
  const [query, setQuery] = useState('');
  const [view, setView] = useState<'bases' | 'uniques' | 'affixes'>('bases');
  const tables = {
    bases: ['Base', 'Effect and uses'],
    uniques: ['Unique', 'Base', 'Uses', 'Modifiers'],
    affixes: ['Type', 'Modifier'],
  };
  const filter = query.trim().toLowerCase();
  const rows = catalog[view].filter(row => row.some(cell => cell.toLowerCase().includes(filter)));
  return <details className="fm-tablet-library">
    <summary>Precursor Tablets · bases, uniques and modifiers</summary>
    <div className="fm-controls">
      <label>Show <select aria-label="Tablet section" value={view} onChange={event => setView(event.target.value as typeof view)}>
        <option value="bases">Bases</option><option value="uniques">Unique tablets</option><option value="affixes">Prefixes and suffixes</option>
      </select></label>
      <label>Find <input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Strongboxes, Tribute…"/></label>
      <a href="https://poe2db.tw/us/Tablet" target="_blank" rel="noreferrer">PoE2DB · Dec 9, 2026</a>
    </div>
    {rows.length ? <div className="fm-table-wrap"><table className="fm-table">
      <thead><tr>{tables[view].map(name => <th key={name}>{name}</th>)}</tr></thead>
      <tbody>{rows.map((row, i) => <tr key={i}>{row.map((cell, j) => <td key={j}>{cell}</td>)}</tr>)}</tbody>
    </table></div> : <p>No matching tablet entries.</p>}
  </details>;
}
