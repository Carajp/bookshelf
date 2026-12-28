/* Google Drive, read-only. Every request here is a GET. */
const Drive = (() => {
  const SCOPE = 'https://www.googleapis.com/auth/drive.readonly', API = 'https://www.googleapis.com/drive/v3/files';
  let client, clientFor, token = null;
  try { token = JSON.parse(sessionStorage.getItem('token')); } catch {}
  const clientId = () => { try { return (localStorage.getItem('clientId') || '').trim(); } catch { return ''; } };
  const signedIn = () => !!token && token.until > Date.now();

  // Must be called straight from a tap, or the browser blocks Google's pop-up.
  function signIn() {
    if (signedIn()) return Promise.resolve();
    if (!clientId()) return Promise.reject(new Error('Add your Google client ID in Settings (⚙) first.'));
    if (!window.google?.accounts) return Promise.reject(new Error('Google sign-in has not loaded. Are you online?'));
    return new Promise((res, rej) => {
      if (!client || clientFor !== clientId()) {
        clientFor = clientId();
        client = google.accounts.oauth2.initTokenClient({ client_id: clientFor, scope: SCOPE, callback: () => {} });
      }
      client.callback = r => {
        if (r.error) return rej(new Error('Google sign-in failed: ' + r.error));
        if (!google.accounts.oauth2.hasGrantedAllScopes(r, SCOPE)) return rej(new Error('Drive read access was not ticked, so I cannot see your library.'));
        token = { value: r.access_token, until: Date.now() + (r.expires_in - 60) * 1000 };
        try { sessionStorage.setItem('token', JSON.stringify(token)); } catch {}
        res();
      };
      client.error_callback = e => rej(new Error('Sign-in window closed or blocked (' + e.type + ').'));
      client.requestAccessToken({ prompt: '' });
    });
  }

  async function get(url, tries = 0) {
    if (!signedIn()) throw Object.assign(new Error('Please sign in to Google again.'), { auth: true });
    const r = await fetch(url, { headers: { Authorization: 'Bearer ' + token.value } });
    if (r.ok) return r;
    if (r.status === 401) { token = null; throw Object.assign(new Error('Please sign in to Google again.'), { auth: true }); }
    if ((r.status === 429 || r.status === 403 || r.status >= 500) && tries < 4) {
      await new Promise(s => setTimeout(s, 1000 * 2 ** tries)); return get(url, tries + 1);
    }
    const why = await r.json().then(j => j.error?.message).catch(() => '');
    throw new Error(`Google Drive said ${r.status}. ${why || ''}`);
  }

  async function list(q, fields, progress) {
    let out = [], page = '';
    do {
      const p = new URLSearchParams({ q: q + ' and trashed=false', pageSize: 1000, fields: `nextPageToken,files(${fields})` });
      if (page) p.set('pageToken', page);
      const j = await (await get(API + '?' + p)).json();
      out = out.concat(j.files); page = j.nextPageToken; progress?.(out.length);
    } while (page);
    return out;
  }
  const download = async id => (await get(`${API}/${encodeURIComponent(id)}?alt=media`)).blob();

  /* The catalogue is the largest metadata.db; its folder is the library root (Root/Author/Title (id)/files). */
  async function sync(say) {
    say('Looking for your catalogue…');
    const dbs = await list("name='metadata.db'", 'id,size,parents,modifiedTime');
    if (!dbs.length) throw new Error('No metadata.db found in this Google account’s Drive.');
    dbs.sort((a, b) => b.size - a.size);
    const main = dbs[0], root = main.parents?.[0];
    say('Downloading the catalogue…');
    const bytes = await (await download(main.id)).arrayBuffer();

    const folders = await list("mimeType='application/vnd.google-apps.folder'", 'id,name,parents', n => say(`Finding book folders… ${n}`));
    const covers = await list("name='cover.jpg'", 'id,parents,modifiedTime,thumbnailLink', n => say(`Finding covers… ${n}`));
    const authorDirs = new Set(folders.filter(f => f.parents?.[0] === root).map(f => f.id));
    const coverIn = new Map();
    for (const c of covers.sort((a, b) => a.modifiedTime.localeCompare(b.modifiedTime))) coverIn.set(c.parents?.[0], c);
    const books = {};
    for (const f of folders) {
      const m = /\((\d+)\)$/.exec(f.name);
      if (!m || !authorDirs.has(f.parents?.[0])) continue;
      const c = coverIn.get(f.id), old = books[m[1]];
      if (!old || c) books[m[1]] = { folder: f.id, cover: c?.id, thumb: c?.thumbnailLink };
    }
    return { bytes, index: books, modified: main.modifiedTime };
  }

  const filesIn = folder => list(`'${folder.replace(/'/g, '')}' in parents`, 'id,name,size,modifiedTime');
  return { signIn, signedIn, sync, filesIn, download, get hasClient() { return !!clientId(); } };
})();
