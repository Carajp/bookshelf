const $ = s => document.querySelector(s);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
let lib = null, index = {}, meta = {}, view = 'authors', haveCover = new Set();
const main = $('#main'), rail = $('#rail');
const plural = (n, w) => `${n.toLocaleString('en-GB')} ${w}${n === 1 ? '' : 's'}`;
const asof = () => meta.modified ? new Date(meta.modified).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) : '';

function say(text, action) {
  const s = $('#status'); s.hidden = !text; s.textContent = text || '';
  if (action) { const b = el('button', '', action.label); b.onclick = action.run; s.append(' ', b); }
}

/* ---------- covers: thumbnails kept on the device, fetched as they scroll into view ---------- */
const urls = new Map(), waiting = [], jobs = new Map();
let busy = 0, thumbsWork = true;
async function shrink(blob) {
  const bm = await createImageBitmap(blob), w = Math.min(280, bm.width), h = Math.round(bm.height * w / bm.width);
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  c.getContext('2d').drawImage(bm, 0, 0, w, h); bm.close();
  return new Promise(res => c.toBlob(res, 'image/jpeg', .84));
}
async function fetchCover(id) {
  const info = index[id]; let blob = null;
  if (thumbsWork && info.thumb) try {
    const r = await fetch(info.thumb.replace(/=s\d+$/, '=s420'), { referrerPolicy: 'no-referrer' });
    if (r.ok) blob = await r.blob();
  } catch { thumbsWork = false; }
  if (!blob) blob = await Drive.download(info.cover);
  await Store.set(+id, await shrink(blob), 'covers'); haveCover.add(+id);
}
function queueCover(id) {
  if (jobs.has(id)) return jobs.get(id);
  const p = new Promise((res, rej) => waiting.push({ id, res, rej }));
  jobs.set(id, p); p.finally(() => jobs.delete(id)).catch(() => {});
  pump(); return p;
}
function pump() {
  while (busy < 4 && waiting.length) {
    const j = waiting.pop(); busy++;   // newest first: whatever is on screen now
    fetchCover(j.id).then(j.res, j.rej).finally(() => { busy--; pump(); });
  }
}
async function paint(box) {
  const id = +box.dataset.id;
  try {
    if (!haveCover.has(id)) {
      if (!index[id]?.cover || !Drive.signedIn() || !navigator.onLine) return;
      await queueCover(id);
    }
    if (!urls.has(id)) { const b = await Store.get(id, 'covers'); if (!b) return; urls.set(id, URL.createObjectURL(b)); }
    if (box.querySelector('img')) return;
    const img = el('img'); img.alt = ''; img.src = urls.get(id); box.append(img);
  } catch (e) { if (e.auth) signInPrompt(); }
}
const seen = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) paint(e.target); }), { rootMargin: '400px' });
function coverBox(b) {
  const box = el('div', 'cover'); box.dataset.id = b.id; box.style.setProperty('--h', (b.id * 47) % 360);
  box.append(el('span', 'ph', b.title));
  return box;
}

/* ---------- lists ---------- */
function card(b, showAuthor) {
  const c = el('button', 'card'); c.onclick = () => openBook(b);
  const box = coverBox(b); seen.observe(box);
  if (b.pct >= 95) box.append(el('i', 'flag read', 'Read'));
  else if (b.pct > 0) box.append(el('i', 'flag', b.pct + '%'));
  else if (b.unread) box.append(el('i', 'flag unread', 'Unread'));
  c.append(box, el('span', 'title', b.title));
  const sub = [b.series && `${b.series} #${+b.idx.toFixed(2)}`, showAuthor && b.who].filter(Boolean).join(' · ');
  if (sub) c.append(el('span', 'sub', sub));
  return c;
}
const grid = (books, showAuthor) => { const g = el('div', 'grid'); books.forEach(b => g.append(card(b, showAuthor))); return g; };
function authorSection(a) {
  const s = el('section', 'author'), h = el('h2', '', a.sort);
  h.append(el('small', '', plural(a.books.length, 'book')));
  s.style.setProperty('--n', a.books.length);
  s.append(h, grid(a.books)); return s;
}
function titlesView(books) {
  const box = el('div'); let at = 0;
  const g = el('div', 'grid'), end = el('div', 'end');
  const more = () => { books.slice(at, at += 120).forEach(b => g.append(card(b, true))); if (at >= books.length) { end.remove(); o.disconnect(); } };
  const o = new IntersectionObserver(es => { if (es[0].isIntersecting) more(); }, { rootMargin: '1200px' });
  box.append(g, end); more(); if (at < books.length) o.observe(end);
  return box;
}

function render() {
  seen.disconnect(); main.replaceChildren(); rail.replaceChildren(); rail.hidden = true;
  if (!lib) return welcome();
  $('#count').textContent = plural(lib.books.length, 'book') + (asof() ? ' · as of ' + asof() : '');
  const q = $('#q').value.trim();
  if (Library.fold(q)) {
    const r = Library.search(lib, q);
    if (!r.authors.length && !r.books.length) {
      const d = el('div', 'none');
      d.append(el('h2', '', 'Not on your shelves'), el('p', '', `Nothing matches “${q}” among ${plural(lib.books.length, 'book')}${asof() ? ' (as of ' + asof() + ')' : ''}. Try just the surname, or one word from the title, before you buy.`));
      main.append(d); return;
    }
    r.authors.slice(0, 40).forEach(a => main.append(authorSection(a)));
    if (r.authors.length > 40) main.append(el('p', 'hint', `${r.authors.length - 40} more authors match. Keep typing to narrow it down.`));
    if (r.books.length) main.append(el('h2', 'group', r.authors.length ? 'Also matching by title or series' : plural(r.books.length, 'matching book')), titlesView(r.books));
    return;
  }
  if (view === 'titles') main.append(titlesView(lib.books));
  else if (view === 'recent') main.append(titlesView([...lib.books].sort((a, b) => b.added.localeCompare(a.added)).slice(0, 300)));
  else {
    const marks = new Map();
    for (const a of lib.authors) {
      const s = authorSection(a); main.append(s);
      let l = Library.fold(a.sort).charAt(0).toUpperCase(); if (!/[A-Z]/.test(l)) l = '#';
      if (!marks.has(l)) marks.set(l, s);
    }
    for (const [l, s] of marks) { const b = el('button', '', l); b.onclick = () => s.scrollIntoView({ block: 'start' }); rail.append(b); }
    rail.hidden = false;
  }
}

function welcome() {
  $('#count').textContent = '';
  const d = el('div', 'none'), b = el('button', 'primary', Drive.hasClient ? 'Fetch my library' : 'Set up');
  b.onclick = () => Drive.hasClient ? update() : openSettings();
  d.append(el('h2', '', 'Your shelves are empty… for now'), el('p', '', 'Connect Google Drive once and the catalogue is kept on this device, so you can check it in any bookshop, signal or none.'), b);
  main.append(d);
}

/* ---------- one book ---------- */
function plain(html) {
  const doc = new DOMParser().parseFromString(html.replace(/<\/(p|div|h\d|li)>|<br\s*\/?>/gi, '$&\n'), 'text/html');
  return doc.body.textContent.split(/\n+/).map(s => s.trim()).filter(Boolean);
}
const ORDER = ['EPUB', 'KEPUB', 'AZW3', 'MOBI', 'AZW', 'ORIGINAL_AZW3', 'PDF'];
const ranked = b => [...b.formats].sort((x, y) => ((ORDER.indexOf(x.fmt) + 1) || 99) - ((ORDER.indexOf(y.fmt) + 1) || 99));
const best = b => ranked(b)[0];
const KINDLE = ['AZW3', 'MOBI', 'AZW', 'ORIGINAL_AZW3'];

function openBook(b) {
  const d = $('#book'); d.replaceChildren();
  const x = el('button', 'close', '×'); x.onclick = () => history.back();
  const top = el('div', 'top'), box = coverBox(b), info = el('div');
  info.append(el('h2', '', b.title), el('p', 'who', b.who));
  if (b.series) info.append(el('p', '', `${b.series}, book ${+b.idx.toFixed(2)}`));
  if (b.year) info.append(el('p', 'small', 'Published ' + b.year));
  const chips = el('p', 'chips');
  if (b.pct) chips.append(el('i', '', b.pct >= 95 ? 'Read on the Kobo' : `${b.pct}% read on the Kobo`));
  b.tags.forEach(t => chips.append(el('i', '', t)));
  info.append(chips, el('p', 'small', 'In your library as: ' + (b.formats.map(f => f.fmt).join(', ') || 'no file, just the record')));
  const f = best(b);
  if (f) {
    const btn = el('button', 'primary', f.fmt === 'EPUB' || f.fmt === 'KEPUB' ? 'Download EPUB' : KINDLE.includes(f.fmt) ? 'Download as EPUB' : 'Download ' + f.fmt);
    const note = el('p', 'small note');
    btn.onclick = () => getBook(b, f, btn, note);
    info.append(btn, note);
  }
  top.append(box, info);
  const desc = el('div', 'desc'); plain(b.desc).forEach(p => desc.append(el('p', '', p)));
  d.append(x, top, desc); d.showModal(); d.scrollTop = 0; paint(box);
  history.pushState({ dialog: 'book' }, '');
}

function save(blob, name) {
  const a = el('a'); a.href = URL.createObjectURL(blob); a.download = name.replace(/[\\/:*?"<>|]+/g, ' ').trim();
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
function convert(buffer) {
  return new Promise((res, rej) => {
    const w = new Worker('convert-worker.js');
    w.onmessage = ({ data }) => { w.terminate(); data.error ? rej(new Error(data.error)) : res(new Blob([data.epub], { type: 'application/epub+zip' })); };
    w.onerror = () => { w.terminate(); rej(new Error('The converter did not start.')); };
    w.postMessage(buffer, [buffer]);
  });
}
async function getBook(b, f, btn, note) {
  btn.disabled = true;
  try {
    await Drive.signIn();
    const folder = index[b.id]?.folder;
    if (!folder) throw new Error('This book’s folder was not in Drive at the last update. Try updating the library.');
    note.textContent = 'Fetching the file…';
    const files = (await Drive.filesIn(folder)).sort((x, y) => y.modifiedTime.localeCompare(x.modifiedTime));
    // If the preferred format has not reached the backup, take the next one that has.
    let file, ext;
    for (const g of ranked(b)) {
      const e = '.' + g.fmt.toLowerCase();
      const hit = files.find(x => x.name === g.name + e) || files.find(x => x.name.toLowerCase().endsWith(e));
      if (hit) { file = hit; ext = e; f = g; break; }
    }
    if (!file) throw new Error('No copy of this book’s file is in the Drive backup yet.');
    let blob = await Drive.download(file.id), out = ext;
    if (f.fmt === 'EPUB' || f.fmt === 'KEPUB') { out = '.epub'; blob = new Blob([blob], { type: 'application/epub+zip' }); }
    else if (KINDLE.includes(f.fmt)) {
      note.textContent = 'Converting to EPUB…';
      try { blob = await convert(await blob.arrayBuffer()); out = '.epub'; }
      catch (e) {
        note.textContent = e.message + ' ';
        const raw = el('button', '', 'Download the original instead'); raw.onclick = () => save(blob, `${b.title} - ${b.who}${ext}`);
        note.append(raw); return;
      }
    }
    save(blob, `${b.title} - ${b.who}${out}`);
    note.textContent = 'Saved to your Downloads folder. Open it from the download notice or your reader app.';
  } catch (e) { note.textContent = e.message; }
  finally { btn.disabled = false; }
}

/* ---------- loading and updating ---------- */
function signInPrompt() { say('Sign in to fetch missing covers.', { label: 'Sign in', run: async () => { try { await Drive.signIn(); say(''); render(); } catch (e) { say(e.message); } } }); }
async function load(bytes) { lib = await Library.parse(bytes); }
let updating = false;
async function update() {
  if (updating) return say('Still working on the last request…');
  try {
    // Say something at once: a blocked or lost Google window otherwise looks like a dead button.
    if (!Drive.signedIn()) say('Opening Google sign-in… If no Google window appears, allow pop-ups for this site, reload and try again.');
    await Drive.signIn();
    if (updating) return;
    updating = true;
    if ($('#settings').open) history.back();
    const r = await Drive.sync(say);
    say('Reading the catalogue…');
    await load(r.bytes);                       // parse first: a half-copied file must not replace a good one
    const old = index; index = r.index; meta = { modified: r.modified };
    for (const id of haveCover) if (old[id] && old[id].cover !== index[id]?.cover) { haveCover.delete(id); urls.delete(id); }
    await Store.set('db', r.bytes); await Store.set('index', index); await Store.set('meta', meta);
    navigator.storage?.persist?.();
    say(''); render();
    updating = false;
  } catch (e) { updating = false; say(e.message); }
}
async function allCovers() {
  try {
    await Drive.signIn();
    history.back();
    const todo = Object.keys(index).map(Number).filter(id => index[id].cover && !haveCover.has(id));
    let done = 0, failed = 0;
    for (let i = 0; i < todo.length; i += 4) {
      await Promise.all(todo.slice(i, i + 4).map(id => queueCover(id).catch(e => { if (e.auth) throw e; failed++; })));
      done = Math.min(todo.length, i + 4); say(`Fetching covers… ${done} of ${todo.length}`);
    }
    say(failed ? `Done, but ${failed} covers would not come down.` : ''); render();
  } catch (e) { say(e.message + ' Covers already fetched are kept; run it again to carry on.'); }
}

function openSettings() {
  $('#asof').textContent = lib ? `${plural(lib.books.length, 'book')}, catalogue dated ${asof() || 'unknown'}. ${haveCover.size} covers stored here.` : 'No library on this device yet.';
  try { $('#clientId').value = localStorage.getItem('clientId') || ''; } catch {}
  $('#settings').showModal(); history.pushState({ dialog: 'settings' }, '');
}
$('#settingsBtn').onclick = openSettings;
$('#settings .close').onclick = () => history.back();
for (const d of document.querySelectorAll('dialog')) {
  d.addEventListener('cancel', e => { e.preventDefault(); history.back(); });
  d.addEventListener('click', e => { if (e.target === d) history.back(); });
}
addEventListener('popstate', () => document.querySelectorAll('dialog[open]').forEach(d => d.close()));
$('#clientId').oninput = e => { try { localStorage.setItem('clientId', e.target.value.trim()); } catch {} };
$('#clientId').onchange = () => { if (!lib) render(); };
$('#syncBtn').onclick = update;
$('#allCovers').onclick = allCovers;
$('#forget').onclick = async () => {
  if (!confirm('Remove the catalogue and covers from this device? Drive is not touched.')) return;
  await Store.clear(); lib = null; index = {}; meta = {}; haveCover.clear(); urls.clear(); history.back(); render();
};
$('#dbFile').onchange = async e => {
  const file = e.target.files[0]; if (!file) return;
  try {
    const bytes = await file.arrayBuffer(); await load(bytes); meta = { modified: file.lastModified };
    await Store.set('db', bytes); await Store.set('meta', meta); history.back(); say(''); render();
  } catch { say('That does not look like a Calibre metadata.db.'); }
  e.target.value = '';
};

let typing;
$('#q').oninput = () => { clearTimeout(typing); typing = setTimeout(() => { scrollTo(0, 0); render(); }, 180); };
$('#tabs').onclick = e => {
  const v = e.target.dataset.v; if (!v) return;
  view = v; $('#q').value = ''; document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.v === v));
  scrollTo(0, 0); render();
};

(async () => {
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
  try {
    const [bytes, i, m, keys] = await Promise.all([Store.get('db'), Store.get('index'), Store.get('meta'), Store.keys('covers')]);
    index = i || {}; meta = m || {}; haveCover = new Set(keys);
    if (bytes) await load(bytes);
  } catch (e) { say('Could not open the saved library: ' + e.message); }
  render();
})();
