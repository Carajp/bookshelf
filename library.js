/* Reads Calibre's metadata.db (in memory, never written back) and searches it. */
const Library = (() => {
  const fold = s => (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/ø/g, 'o').replace(/æ/g, 'ae').replace(/ß/g, 'ss').replace(/['’‘]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  // "J. R. R. Tolkien" should be found by "jrr tolkien" too
  const haystack = s => { const f = fold(s); const j = f.replace(/\b(\p{L}) (?=\p{L}\b)/gu, '$1'); return j === f ? f : f + ' ' + j; };
  const pretty = n => n.replace(/\|/g, ',');

  async function parse(bytes) {
    const SQL = await initSqlJs({ locateFile: f => 'vendor/' + f });
    const db = new SQL.Database(new Uint8Array(bytes));
    const rows = sql => { const r = db.exec(sql)[0]; return r ? r.values : []; };
    try {
      const books = new Map(), authors = new Map();
      for (const [id, title, sort, path, idx, added, cover, pub] of rows(
        'select id,title,sort,path,series_index,timestamp,has_cover,pubdate from books'))
        books.set(id, { id, title, sort: sort || title, path, idx, added: added || '', hasCover: !!cover,
          year: +String(pub).slice(0, 4) > 1000 ? +String(pub).slice(0, 4) : 0, authors: [], formats: [], tags: [], series: '', desc: '', pct: 0 });
      for (const [id, name, sort] of rows('select id,name,sort from authors'))
        authors.set(id, { id, name: pretty(name), sort: pretty(sort || name), books: [] });
      for (const [b, a] of rows('select book,author from books_authors_link order by id')) {
        const bk = books.get(b), au = authors.get(a); if (bk && au) { bk.authors.push(au); au.books.push(bk); }
      }
      for (const [b, fmt, size, name] of rows('select book,format,uncompressed_size,name from data'))
        books.get(b)?.formats.push({ fmt, size, name });
      for (const [b, s] of rows('select l.book,s.name from books_series_link l join series s on s.id=l.series'))
        if (books.get(b)) books.get(b).series = s;
      for (const [b, t] of rows('select l.book,t.name from books_tags_link l join tags t on t.id=l.tag'))
        books.get(b)?.tags.push(t);
      for (const [b, t] of rows('select book,text from comments')) if (books.get(b)) books.get(b).desc = t;
      const col = rows("select id from custom_columns where label='kobo_percent_read'")[0];
      if (col) for (const [b, v] of rows(`select book,value from custom_column_${+col[0]}`)) if (books.get(b)) books.get(b).pct = v;

      const bySeries = (a, b) => a.series.localeCompare(b.series) || (a.series ? a.idx - b.idx : 0) || a.sort.localeCompare(b.sort);
      for (const b of books.values()) {
        b.unread = b.tags.some(t => t.toLowerCase() === 'unread');
        b.who = b.authors.map(a => a.name).join(' & ');
        b.find = haystack([b.title, b.series, b.who].join(' '));
      }
      const list = [...authors.values()].filter(a => a.books.length);
      for (const a of list) { a.books.sort(bySeries); a.find = haystack(a.name); }
      list.sort((a, b) => a.sort.localeCompare(b.sort));
      return { books: [...books.values()].sort((a, b) => a.sort.localeCompare(b.sort)), authors: list };
    } finally { db.close(); }
  }

  function search(lib, text) {
    const words = fold(text).split(' ').filter(Boolean);
    const hit = x => words.every(w => x.find.includes(w));
    const authors = lib.authors.filter(hit);
    const shown = new Set(authors.flatMap(a => a.books.map(b => b.id)));
    return { authors, books: lib.books.filter(b => !shown.has(b.id) && hit(b)) };
  }
  return { parse, search, fold };
})();
