'use strict';
const $ = s => document.querySelector(s);
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* ---------- State: who is logged in + the collection (served by the server) ---------- */
const CACHE_KEY = 'bhakti-cache-v4';
let me = null, isAdmin = false, data = [];

function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.remove('hidden');
  clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.add('hidden'), 2800);
}
async function json(url, method = 'GET', body) {
  const r = await fetch(url, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
  let j = {}; try { j = await r.json(); } catch (e) {}
  if (!r.ok) throw Object.assign(new Error(j.error || 'Request failed'), { status: r.status });
  return j;
}
async function reload() {
  try {
    const [g, m] = await Promise.all([json('/api/gods'), json('/api/me')]);
    data = g; me = m.user;
    try { localStorage.setItem(CACHE_KEY, JSON.stringify(data)); } catch (e) {}
  } catch (e) { // offline: show the copy saved on this device
    me = null;
    try { data = JSON.parse(localStorage.getItem(CACHE_KEY)) || []; if (data.length) toast('Offline – showing saved copy'); } catch (e2) { data = []; }
  }
  isAdmin = !!me && me.role === 'admin';
}
// Send the whole collection to the server (rejected unless the caller is admin).
async function persist() {
  try {
    data = await json('/api/data', 'PUT', data);
    try { localStorage.setItem(CACHE_KEY, JSON.stringify(data)); } catch (e) {}
    return true;
  } catch (e) {
    toast(e.status === 401 ? 'Session expired – please log in again' : e.status === 403 ? 'Only admins can change this' : 'Could not save – changes were not applied');
    await reload(); render(); return false;
  }
}

/* ---------- Routing ---------- */
let search = '';
let fontSize = +localStorage.getItem('bhakti-font') || 18;
window.addEventListener('hashchange', render);
function route() {
  const p = location.hash.replace(/^#\/?/, '').split('/');
  return { page: p[0] || 'home', god: p[1], song: p[2] };
}
const picStyle = o => o.image ? ` style="background-image:url('${o.image.replace(/'/g, '%27')}')"` : '';
const picInner = o => o.image ? '' : esc(o.emoji || '🙏');

function render() {
  const r = route(), v = $('#view');
  $('#menu').classList.add('hidden');
  document.body.classList.toggle('admin', isAdmin);
  renderMenu();
  $('#backBtn').classList.toggle('hidden', r.page === 'home');
  $('#fab').classList.toggle('hidden', !isAdmin);

  if (r.page === 'users' && isAdmin) return renderUsers(v);
  const god = data.find(x => x.id === r.god);
  const song = god && god.songs.find(s => s.id === r.song);
  if (r.page === 'god' && god && song) return renderSong(v, god, song);
  if (r.page === 'god' && god) return renderGod(v, god);
  renderHome(v);
}

/* ---------- Gods & songs ---------- */
function renderHome(v) {
  $('#title').textContent = 'Bhakti';
  $('#fab').onclick = () => godForm();
  const q = search.trim().toLowerCase();
  const list = data.filter(x => !q || [x.name, x.aka, x.about].some(t => (t || '').toLowerCase().includes(q))
    || x.songs.some(s => (s.title + ' ' + s.lyrics).toLowerCase().includes(q)));
  v.innerHTML = `<input class="search" id="q" placeholder="Search gods or songs…" value="${esc(search)}">` +
    (list.length ? `<div class="grid">${list.map(x => `
      <div class="card" data-id="${x.id}">
        <div class="pic"${picStyle(x)}>${picInner(x)}</div>
        <div class="name">${esc(x.name)}</div>
        <div class="sub">${x.songs.length} song${x.songs.length === 1 ? '' : 's'}</div>
      </div>`).join('')}</div>` : '<div class="empty">No matches.</div>');
  $('#q').oninput = e => { search = e.target.value; const pos = e.target.selectionStart; renderHome(v); const n = $('#q'); n.focus(); n.setSelectionRange(pos, pos); };
  v.querySelectorAll('.card').forEach(c => c.onclick = () => location.hash = '#/god/' + c.dataset.id);
}

function renderGod(v, god) {
  $('#title').textContent = god.name;
  $('#fab').onclick = () => songForm(god);
  v.innerHTML = `
    <div class="hero">
      <div class="pic"${picStyle(god)}>${picInner(god)}</div>
      <div><h2>${esc(god.name)}</h2><p>${esc(god.aka)}</p></div>
    </div>
    <p>${esc(god.about)}</p>
    ${isAdmin ? `<div class="row">
      <button class="btn alt" id="editGod">Edit god</button>
      <button class="btn danger" id="delGod">Delete</button>
    </div>` : ''}
    <h3>Songs & lyrics (${god.songs.length})</h3>
    ${god.songs.length ? god.songs.map(s => `
      <div class="song" data-id="${s.id}">
        <div class="t"><b>${esc(s.title)}</b><small>${esc(s.language || '')}${s.lyrics ? '' : ' · no lyrics yet'}</small></div>
        ${s.language ? `<span class="tag">${esc(s.language)}</span>` : ''}
      </div>`).join('') : `<div class="empty">No songs yet.${isAdmin ? ' Tap + to add one.' : ''}</div>`}`;
  v.querySelectorAll('.song').forEach(c => c.onclick = () => location.hash = `#/god/${god.id}/${c.dataset.id}`);
  if (isAdmin) {
    $('#editGod').onclick = () => godForm(god);
    $('#delGod').onclick = async () => { if (confirm(`Delete ${god.name} and all its songs?`)) { data = data.filter(x => x !== god); location.hash = '#/'; await persist(); render(); } };
  }
}

function renderSong(v, god, song) {
  $('#title').textContent = song.title;
  $('#fab').onclick = () => songForm(god, song);
  v.innerHTML = `
    <div class="row">
      ${isAdmin ? '<button class="btn alt" id="editSong">Edit</button><button class="btn danger" id="delSong">Delete</button>' : ''}
      <button class="btn alt" id="fm">A−</button>
      <button class="btn alt" id="fp">A+</button>
      <button class="btn alt" id="shareBtn">Share</button>
    </div>
    <small>${esc(god.name)}${song.language ? ' · ' + esc(song.language) : ''}</small>
    ${song.link ? `<div class="row"><a class="btn" href="${esc(song.link)}" target="_blank" rel="noopener noreferrer">▶ Listen online</a></div>` : ''}
    <div class="lyrics" id="ly" style="font-size:${fontSize}px">${song.lyrics ? esc(song.lyrics) : `<span class="empty">No lyrics yet${isAdmin ? ' — tap Edit to paste them.' : '.'}</span>`}</div>`;
  if (isAdmin) {
    $('#editSong').onclick = () => songForm(god, song);
    $('#delSong').onclick = async () => { if (confirm('Delete this song?')) { god.songs = god.songs.filter(s => s !== song); location.hash = '#/god/' + god.id; await persist(); render(); } };
  }
  const setF = d => { fontSize = Math.min(40, Math.max(12, fontSize + d)); localStorage.setItem('bhakti-font', fontSize); $('#ly').style.fontSize = fontSize + 'px'; };
  $('#fm').onclick = () => setF(-2); $('#fp').onclick = () => setF(2);
  $('#shareBtn').onclick = async () => {
    const text = `${song.title} (${god.name})\n\n${song.lyrics}`;
    try { navigator.share ? await navigator.share({ title: song.title, text }) : (await navigator.clipboard.writeText(text), toast('Copied')); } catch (e) {}
  };
}

/* ---------- Users page (admin only) ---------- */
async function renderUsers(v) {
  $('#title').textContent = 'Users';
  $('#fab').onclick = userForm;
  v.innerHTML = '<div class="empty">Loading…</div>';
  let list;
  try { list = await json('/api/users'); } catch (e) { v.innerHTML = `<div class="empty">${esc(e.message)}</div>`; return; }
  if (route().page !== 'users') return;
  v.innerHTML = `<p class="hint">Everyone can view the app without logging in. These are the admin accounts that can edit content and manage other admins.</p>` +
    list.map(u => `
      <div class="song user" data-u="${esc(u.username)}">
        <div class="t"><b>${esc(u.username)}${u.username === me.username ? ' (you)' : ''}</b><small>admin</small></div>
        <button class="btn alt sm" data-a="pw">Reset password</button>
        ${u.username === me.username ? '' : '<button class="btn danger sm" data-a="del">Delete</button>'}
      </div>`).join('');
  v.querySelectorAll('.user button').forEach(b => b.onclick = async () => {
    const name = b.closest('.user').dataset.u, u = list.find(x => x.username === name), a = b.dataset.a;
    try {
      if (a === 'pw') return pwForm(name);
      if (a === 'del') { if (!confirm(`Delete the account "${name}"?`)) return; await json('/api/users/' + name, 'DELETE'); }
      renderUsers(v);
    } catch (e) { toast(e.message); }
  });
}
function userForm() {
  openForm(`<h2>Add admin</h2>
    <label>Username<input name="username" required minlength="3" maxlength="32" autocapitalize="none" autocomplete="off"></label>
    <label>Temporary password (min 8 characters)<input name="password" type="text" required minlength="8" autocomplete="off"></label>
`,
    fd => { json('/api/users', 'POST', { username: fd.get('username'), password: fd.get('password') })
      .then(() => { toast('Admin added'); render(); }).catch(e => toast(e.message)); }, 'Add');
}
function pwForm(name) {
  openForm(`<h2>New password for ${esc(name)}</h2><label>Password (min 8 characters)<input name="password" type="text" required minlength="8" autocomplete="off"></label>`,
    fd => { json('/api/users/' + name, 'PUT', { password: fd.get('password') }).then(() => toast('Password changed')).catch(e => toast(e.message)); }, 'Change');
}

/* ---------- Forms (admin only) ---------- */
const dlg = $('#dlg'), form = $('#form');
function openForm(html, onSubmit, label = 'Save') {
  form.innerHTML = html + `<div class="actions"><button type="button" class="btn alt" id="cancel">Cancel</button><button class="btn" id="ok" type="submit">${label}</button></div>`;
  $('#cancel').onclick = () => dlg.close();
  form.onsubmit = e => { e.preventDefault(); if (onSubmit(new FormData(form)) !== false) dlg.close(); };
  dlg.showModal();
}

function godForm(god) {
  if (!isAdmin) return;
  const isNew = !god; let image = god ? god.image : '';
  openForm(`
    <h2>${isNew ? 'Add god' : 'Edit ' + esc(god.name)}</h2>
    <label>Name<input name="name" required value="${esc(god?.name)}"></label>
    <label>Also known as<input name="aka" value="${esc(god?.aka)}"></label>
    <label>Emoji (shown if no picture)<input name="emoji" maxlength="4" value="${esc(god?.emoji || '🙏')}"></label>
    <label>About<textarea name="about" style="min-height:90px">${esc(god?.about)}</textarea></label>
    <label>Picture (optional)<input type="file" id="img" accept="image/*"></label>
    ${image ? '<label style="flex-direction:row;align-items:center;gap:8px"><input type="checkbox" id="rmimg" style="width:auto"> Remove current picture</label>' : ''}`,
    fd => {
      const obj = god || { id: uid(), songs: [] };
      Object.assign(obj, { name: fd.get('name').trim(), aka: fd.get('aka').trim(), emoji: fd.get('emoji').trim(), about: fd.get('about').trim() });
      if ($('#rmimg')?.checked) image = '';
      obj.image = image;
      if (isNew) data.push(obj);
      persist().then(render);
    });
  $('#img').onchange = async e => { const f = e.target.files[0]; if (f) image = await shrink(f); };
}

function songForm(god, song) {
  if (!isAdmin) return;
  const isNew = !song;
  openForm(`
    <h2>${isNew ? 'Add song for ' + esc(god.name) : 'Edit song'}</h2>
    <label>Title<input name="title" required value="${esc(song?.title)}"></label>
    <label>Language<input name="language" list="langs" value="${esc(song?.language)}" placeholder="e.g. Sanskrit, Hindi, Tamil">
      <datalist id="langs">${['Sanskrit', 'Hindi', 'Tamil', 'Telugu', 'Kannada', 'Malayalam', 'Marathi', 'Bengali', 'Gujarati', 'Punjabi', 'Odia', 'English'].map(l => `<option>${l}</option>`).join('')}</datalist></label>
    <label>Lyrics<textarea name="lyrics">${esc(song?.lyrics)}</textarea></label>
    <label>Audio/video link (optional)<input name="link" type="url" placeholder="https://…" value="${esc(song?.link)}"></label>`,
    fd => {
      const link = fd.get('link').trim();
      if (link && !/^https?:\/\//i.test(link)) { toast('Link must start with http:// or https://'); return false; }
      const obj = song || { id: uid() };
      Object.assign(obj, { title: fd.get('title').trim(), language: fd.get('language').trim(), lyrics: fd.get('lyrics'), link });
      if (isNew) god.songs.push(obj);
      persist().then(render);
    });
}

function shrink(file) {
  return new Promise(res => {
    const img = new Image(), url = URL.createObjectURL(file);
    img.onload = () => {
      const m = 400, k = Math.min(1, m / Math.max(img.width, img.height));
      const c = document.createElement('canvas'); c.width = img.width * k; c.height = img.height * k;
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url); res(c.toDataURL('image/jpeg', .8));
    };
    img.src = url;
  });
}

/* ---------- Menu ---------- */
$('#backBtn').onclick = () => { const r = route(); location.hash = r.song ? '#/god/' + r.god : '#/'; };
$('#menuBtn').onclick = e => { e.stopPropagation(); $('#menu').classList.toggle('hidden'); };
document.addEventListener('click', () => $('#menu').classList.add('hidden'));

function renderMenu() {
  const m = $('#menu');
  m.innerHTML = !me ? '<button data-a="login">Admin login</button>'
    : `<div class="who">${esc(me.username)} · admin</div><button data-a="users">Manage admins</button><button data-a="export">Export backup (JSON)</button><button data-a="import">Import backup</button><button data-a="password">Change my password</button><button data-a="logout">Log out</button>`;
  m.querySelectorAll('button').forEach(b => b.onclick = () => actions[b.dataset.a]());
}
const actions = {
  login() {
    openForm(`<h2>Admin login</h2>
      <label>Username<input name="username" autocomplete="username" autocapitalize="none" required autofocus></label>
      <label>Password<input name="password" type="password" autocomplete="current-password" required></label>`,
      fd => { json('/api/login', 'POST', { username: fd.get('username'), password: fd.get('password') })
        .then(async () => { await reload(); render(); toast('Logged in as admin'); }).catch(e => toast(e.status ? e.message : 'Cannot reach the server')); }, 'Log in');
  },
  users() { location.hash = '#/users'; },
  password() {
    openForm(`<h2>Change my password</h2>
      <label>Current password<input name="current" type="password" required autocomplete="current-password"></label>
      <label>New password (min 8 characters)<input name="password" type="password" required minlength="8" autocomplete="new-password"></label>`,
      fd => { json('/api/password', 'POST', { current: fd.get('current'), password: fd.get('password') }).then(() => toast('Password changed')).catch(e => toast(e.message)); }, 'Change');
  },
  async logout() { try { await json('/api/logout', 'POST'); } catch (e) {} me = null; isAdmin = false; location.hash = '#/'; render(); },
  export() {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    a.download = 'bhakti-backup.json'; a.click();
  },
  import() { $('#importFile').click(); },
};
$('#importFile').onchange = async e => {
  const f = e.target.files[0]; if (!f || !isAdmin) return;
  try {
    const d = JSON.parse(await f.text());
    if (!Array.isArray(d) || d.some(x => !x.name || !Array.isArray(x.songs))) throw 0;
    if (!confirm('Replace the whole collection with this backup?')) return;
    data = d;
    if (await persist()) { location.hash = '#/'; render(); toast('Backup imported'); }
  } catch (err) { toast('Invalid backup file'); }
  e.target.value = '';
};

/* ---------- PWA ---------- */
let deferred;
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferred = e; $('#installBtn').classList.remove('hidden'); });
$('#installBtn').onclick = async () => { if (!deferred) return; deferred.prompt(); await deferred.userChoice; deferred = null; $('#installBtn').classList.add('hidden'); };
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});

reload().then(render);
