import {useMemo, useState} from 'react';
import resources from './resourceCatalog.json';
import './resourcesPage.css';

const categories = [...new Set(resources.map(resource => resource.category))].sort();
export function ResourcesPage() {
  const [category, setCategory] = useState('');
  const [language, setLanguage] = useState('');
  const [query, setQuery] = useState('');
  const filtered = useMemo(() => {
    const words = query.toLowerCase().trim().split(/\s+/);
    return resources.filter(resource => {
      if (category && category !== resource.category) return false;
      if (language && !resource.language.includes(language)) return false;
      const searchable = [resource.title, resource.description, resource.category, resource.kind, resource.url, ...resource.links.map(l => l.label)].join(' ').toLowerCase();
      return words.every(word => searchable.includes(word));
    });
  }, [category, query, language]);
  return <section className="resource-catalog">
    <h2>Resources</h2>
    <div className="resource-filters">
      <label>Search <input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Tablets, Expedition, Bilibili…"/></label>
      <label>Category <select aria-label="Category" value={category} onChange={event => setCategory(event.target.value)}>
        <option value="">All categories</option>{categories.map(c => <option key={c}>{c}</option>)}
      </select></label>
      <label>Language <select aria-label="Language" value={language} onChange={event => setLanguage(event.target.value)}>
        <option value="">All languages</option><option value="EN">English</option><option value="CN">Chinese</option>
      </select></label>
    </div>
    <p className="resource-count" role="status">{filtered.length} resources</p>
    {categories.map(group => {
      const entries = filtered.filter(r => r.category === group);
      return entries.length > 0 && <section key={group}><h3>{group}</h3>
        <div className="resource-grid">{entries.map(resource => <article key={resource.url}>
          <div className="resource-tags">{resource.language} · {resource.kind}</div>
          <a className="resource-name" href={resource.url} target="_blank" rel="noreferrer">{resource.title} ↗</a>
          <p>{resource.description}</p>
          {resource.links.length > 0 && <div className="resource-related">{resource.links.map(link =>
            <a key={link.url} href={link.url} target="_blank" rel="noreferrer">{link.label} ↗</a>)}</div>}
        </article>)}</div>
      </section>;
    })}
    {filtered.length === 0 && <button type="button" onClick={() => {setCategory(''); setLanguage(''); setQuery('');}}>Clear filters</button>}
  </section>;
}
