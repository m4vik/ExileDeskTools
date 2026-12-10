import React, {useLayoutEffect, useRef, useState} from 'react';

/** `drop`: items with a higher value give way first (default 0); among equals, the last one goes first. */
export type FitItem = {key: string; node: React.ReactNode; className?: string; drop?: number};

/**
 * A list that never overflows its box. The info bars sit over the game and cannot scroll, so instead of clipping
 * the last lines mid-way, the list drops whole items from the end until the rest fits and says how many it left
 * out. Give it a box with a bounded height (a flex child with `min-height: 0`); it re-fits when that box resizes
 * or the items change. Items are ordered by importance: the first ones always win.
 */
export function FitList({items, className, more = n => `+${n} more`}: {items: FitItem[]; className?: string; more?: (n: number) => string}) {
  const box = useRef<HTMLUListElement>(null);
  const signature = items.map(item => item.key).join('\u0001');
  const [fit, setFit] = useState({signature, count: items.length, size: ''});
  const count = fit.signature === signature ? Math.min(fit.count, items.length) : items.length;

  // Measure before paint: while the list overflows, drop one more item. Every step is a synchronous re-render,
  // so the player never sees the overflowing frame.
  useLayoutEffect(() => {
    const node = box.current;
    if (!node) return;
    if (fit.signature !== signature) {setFit({signature, count: items.length, size: fit.size}); return;}
    if (count > 0 && (node.scrollHeight > node.clientHeight + 1 || node.scrollWidth > node.clientWidth + 1)) setFit(prev => ({...prev, count: Math.min(prev.count, items.length) - 1}));
  });

  // A taller or wider box may fit more again: start over from the full list.
  useLayoutEffect(() => {
    const node = box.current;
    if (!node || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => {
      const size = Math.round(entry.contentRect.width) + 'x' + Math.round(entry.contentRect.height);
      setFit(prev => prev.size === size ? prev : {signature: prev.signature, count: Number.MAX_SAFE_INTEGER, size});
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const hidden = items.length - count;
  // Which items give way: highest `drop` first, then from the end. The rest keep their order on screen.
  const gone = new Set(items.map((item, i) => ({i, drop: item.drop ?? 0})).sort((a, b) => b.drop - a.drop || b.i - a.i).slice(0, hidden).map(x => x.i));
  return <ul ref={box} className={'fit-list' + (className ? ' ' + className : '')}>
    {items.filter((_, i) => !gone.has(i)).map(item => <li key={item.key} className={item.className}>{item.node}</li>)}
    {hidden > 0 && <li className="fit-more" aria-label={`${hidden} more not shown`}>{more(hidden)}</li>}
  </ul>;
}
