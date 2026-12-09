'use strict';
const KEY = 'bhakti-data-v1';
const $ = s => document.querySelector(s);
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* ---------- Default data (gods only; add your own songs & lyrics) ---------- */
const g = (name, emoji, aka, about) => ({ id: uid(), name, emoji, aka, about, image: '', songs: [] });
function defaults() {
  return [
    g('Ganesha', '🐘', 'Vinayaka, Ganapati', 'Remover of obstacles and lord of beginnings, worshipped before any new undertaking.'),
    g('Shiva', '🔱', 'Mahadeva, Shankara', 'The destroyer and transformer in the Trimurti, the lord of yogis and of Mount Kailash.'),
    g('Vishnu', '🐚', 'Narayana, Hari', 'The preserver of the universe, who descends as avatars to restore dharma.'),
    g('Krishna', '🪈', 'Govinda, Madhava', 'The eighth avatar of Vishnu, beloved cowherd, flute player and teller of the Bhagavad Gita.'),
    g('Rama', '🏹', 'Raghava, Sita-Ram', 'The seventh avatar of Vishnu and hero of the Ramayana, ideal of righteousness.'),
    g('Hanuman', '🐒', 'Anjaneya, Maruti', 'Devoted servant of Rama, embodiment of strength, courage and selfless service.'),
    g('Lakshmi', '🪷', 'Shri, Padma', 'Goddess of wealth, prosperity and good fortune, consort of Vishnu.'),
    g('Durga', '🦁', 'Ambe, Shakti', 'Warrior goddess who defeats evil, a fierce form of the Divine Mother.'),
    g('Saraswati', '🎶', 'Vani, Sharada', 'Goddess of knowledge, music, arts and wisdom.'),
    g('Parvati', '🌸', 'Uma, Gauri', 'Divine Mother, consort of Shiva and mother of Ganesha and Kartikeya.'),
    g('Kartikeya', '🦚', 'Murugan, Subramanya', 'God of war and victory, commander of the divine army, beloved especially in South India.'),
    g('Venkateswara', '🛕', 'Balaji, Srinivasa', 'Form of Vishnu enshrined at Tirumala, one of the most visited temples in the world.'),
    g('Ayyappa', '🕉️', 'Hariharaputra, Manikandan', 'Deity of Sabarimala, son of Shiva and Vishnu (as Mohini).'),
    g('Kali', '🌑', 'Kalika, Bhadrakali', 'Fierce goddess of time and transformation who destroys ignorance and fear.'),
    g('Brahma', '📿', 'Prajapati, Svayambhu', 'The creator in the Trimurti, associated with the Vedas and knowledge.'),
  ];
}

/* ---------- Storage ---------- */
let data = load();
function load() {
  try { const d = JSON.parse(localStorage.getItem(KEY)); if (Array.isArray(d)) return d; } catch (e) {}
  const d = defaults(); localStorage.setItem(KEY, JSON.stringify(d)); return d;
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(data)); }
  catch (e) { toast('Storage full – try a smaller image or export a backup'); }
}
function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.remove('hidden');
  clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.add('hidden'), 2600);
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
  const god = data.find(x => x.id === r.god);
  const song = god && god.songs.find(s => s.id === r.song);
  $('#backBtn').classList.toggle('hidden', r.page === 'home');

  if (r.page === 'god' && god && song) return renderSong(v, god, song);
  if (r.page === 'god' && god) return renderGod(v, god);
  renderHome(v);
}

function renderHome(v) {
  $('#title').textContent = 'Bhakti';
  $('#fab').onclick = () => godForm();
  const q = search.trim().toLowerCase();
  // match by god name/aka or any song title/lyrics
  const list = data.filter(x => !q || [x.name, x.aka, x.about].some(t => (t || '').toLowerCase().includes(q))
    || x.songs.some(s => (s.title + ' ' + s.lyrics).toLowerCase().includes(q)));
  v.innerHTML = `<input class="search" id="q" placeholder="Search gods or songs…" value="${esc(search)}">` +
    (list.length ? `<div class="grid">${list.map(x => `
      <div class="card" data-id="${x.id}">
        <div class="pic"${picStyle(x)}>${picInner(x)}</div>
        <div class="name">${esc(x.name)}</div>
        <div class="sub">${x.songs.length} song${x.songs.length === 1 ? '' : 's'}</div>
      </div>`).join('')}</div>` : '<div class="empty">No matches. Tap + to add a god.</div>');
  const q$ = $('#q');
  q$.oninput = e => { search = e.target.value; const pos = e.target.selectionStart; renderHome(v); const n = $('#q'); n.focus(); n.setSelectionRange(pos, pos); };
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
    <div class="row">
      <button class="btn alt" id="editGod">Edit god</button>
      <button class="btn danger" id="delGod">Delete</button>
    </div>
    <h3>Songs & lyrics (${god.songs.length})</h3>
    ${god.songs.length ? god.songs.map(s => `
      <div class="song" data-id="${s.id}">
        <div class="t"><b>${esc(s.title)}</b><small>${esc(s.language || '')}${s.lyrics ? '' : ' · no lyrics yet'}</small></div>
        ${s.language ? `<span class="tag">${esc(s.language)}</span>` : ''}
      </div>`).join('') : '<div class="empty">No songs yet. Tap + to add one.</div>'}`;
  v.querySelectorAll('.song').forEach(c => c.onclick = () => location.hash = `#/god/${god.id}/${c.dataset.id}`);
  $('#editGod').onclick = () => godForm(god);
  $('#delGod').onclick = () => { if (confirm(`Delete ${god.name} and all its songs?`)) { data = data.filter(x => x !== god); save(); location.hash = '#/'; } };
}

function renderSong(v, god, song) {
  $('#title').textContent = song.title;
  $('#fab').onclick = () => songForm(god, song);
  v.innerHTML = `
    <div class="row">
      <button class="btn alt" id="editSong">Edit</button>
      <button class="btn danger" id="delSong">Delete</button>
      <button class="btn alt" id="fm">A−</button>
      <button class="btn alt" id="fp">A+</button>
      <button class="btn alt" id="shareBtn">Share</button>
    </div>
    <small>${esc(god.name)}${song.language ? ' · ' + esc(song.language) : ''}</small>
    ${song.link ? `<div class="row"><a class="btn" href="${esc(song.link)}" target="_blank" rel="noopener noreferrer">▶ Listen online</a></div>` : ''}
    <div class="lyrics" id="ly" style="font-size:${fontSize}px">${song.lyrics ? esc(song.lyrics) : '<span class="empty">No lyrics yet — tap Edit to paste them.</span>'}</div>`;
  $('#editSong').onclick = () => songForm(god, song);
  $('#delSong').onclick = () => { if (confirm('Delete this song?')) { god.songs = god.songs.filter(s => s !== song); save(); location.hash = '#/god/' + god.id; } };
  const setF = d => { fontSize = Math.min(40, Math.max(12, fontSize + d)); localStorage.setItem('bhakti-font', fontSize); $('#ly').style.fontSize = fontSize + 'px'; };
  $('#fm').onclick = () => setF(-2); $('#fp').onclick = () => setF(2);
  $('#shareBtn').onclick = async () => {
    const text = `${song.title} (${god.name})\n\n${song.lyrics}`;
    try { navigator.share ? await navigator.share({ title: song.title, text }) : (await navigator.clipboard.writeText(text), toast('Copied')); } catch (e) {}
  };
}

/* ---------- Forms ---------- */
const dlg = $('#dlg'), form = $('#form');
function openForm(html, onSubmit) {
  form.innerHTML = html + '<div class="actions"><button type="button" class="btn alt" id="cancel">Cancel</button><button class="btn" id="ok" type="submit">Save</button></div>';
  $('#cancel').onclick = () => dlg.close();
  form.onsubmit = e => { e.preventDefault(); if (onSubmit(new FormData(form)) !== false) dlg.close(); };
  dlg.showModal();
}

function godForm(god) {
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
      save(); render();
    });
  $('#img').onchange = async e => { const f = e.target.files[0]; if (f) image = await shrink(f); };
}

function songForm(god, song) {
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
      save(); render();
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

/* ---------- Menu: backup / restore ---------- */
$('#backBtn').onclick = () => { const r = route(); location.hash = r.song ? '#/god/' + r.god : '#/'; };
$('#menuBtn').onclick = e => { e.stopPropagation(); $('#menu').classList.toggle('hidden'); };
document.addEventListener('click', () => $('#menu').classList.add('hidden'));
$('#exportBtn').onclick = () => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  a.download = 'bhakti-backup.json'; a.click();
};
$('#importBtn').onclick = () => $('#importFile').click();
$('#importFile').onchange = async e => {
  const f = e.target.files[0]; if (!f) return;
  try {
    const d = JSON.parse(await f.text());
    if (!Array.isArray(d) || d.some(x => !x.name || !Array.isArray(x.songs))) throw 0;
    if (!confirm('Replace your current collection with this backup?')) return;
    data = d.map(x => ({ id: x.id || uid(), name: String(x.name), aka: x.aka || '', emoji: x.emoji || '🙏', about: x.about || '', image: x.image || '',
      songs: x.songs.map(s => ({ id: s.id || uid(), title: String(s.title || ''), language: s.language || '', lyrics: s.lyrics || '', link: s.link || '' })) }));
    save(); location.hash = '#/'; render(); toast('Backup imported');
  } catch (err) { toast('Invalid backup file'); }
  e.target.value = '';
};
$('#resetBtn').onclick = () => { if (confirm('This deletes your changes and restores the default gods. Continue?')) { data = defaults(); save(); location.hash = '#/'; render(); } };

/* ---------- PWA ---------- */
let deferred;
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferred = e; $('#installBtn').classList.remove('hidden'); });
$('#installBtn').onclick = async () => { if (!deferred) return; deferred.prompt(); await deferred.userChoice; deferred = null; $('#installBtn').classList.add('hidden'); };
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});

render();
