import {useEffect, useState} from 'react';
import {readShortBooks, saveShortBook, SHORT_BOOK_EVENT, SHORT_BOOK_KEY, type ShortBook} from '../shared/shortArbitrage';
import {broadcast, read, subscribe, write} from './native';

// OCR events can overlap as names resolve. Serialize updates so neither pair can overwrite the other.
let pending: Promise<unknown> = Promise.resolve();

export function recordShortBook(book: ShortBook): Promise<void> {
  const save = pending.catch(() => {}).then(async () => {
    const saved = readShortBooks(await read<unknown>(SHORT_BOOK_KEY, []));
    await write(SHORT_BOOK_KEY, saveShortBook(saved, book));
    await broadcast(SHORT_BOOK_EVENT);
  });
  pending = save;
  return save;
}

export function useShortBooks() {
  const [books, setBooks] = useState<ShortBook[]>([]);
  useEffect(() => {
    let active = true;
    const load = () => void read<unknown>(SHORT_BOOK_KEY, []).then(value => {
      if (active) setBooks(readShortBooks(value));
    }).catch(() => {});
    const sub = subscribe(SHORT_BOOK_EVENT, load);
    const storage = (event: StorageEvent) => {if (event.key === 'exile-desk:' + SHORT_BOOK_KEY) load();};
    window.addEventListener('storage', storage);
    void sub.then(load).catch(() => {});
    return () => {
      active = false;
      window.removeEventListener('storage', storage);
      void sub.then(stop => stop()).catch(() => {});
    };
  }, []);
  return books;
}
