'use strict';
// Zero-dependency Node server: serves the PWA and a login-protected API.
// Anyone can VIEW without logging in. Only logged-in admins can edit content or manage admin accounts.
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto'), os = require('os');

const PORT = +process.env.PORT || 3000;
const PUBLIC = path.join(__dirname, 'public');
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const DATA_FILE = path.join(DATA_DIR, 'gods.json');
const USERS_FILE = path.join(DATA_DIR, 'users.json');
const LEGACY_PW_FILE = path.join(DATA_DIR, 'admin-password.txt');
const TRUST_PROXY = !!process.env.TRUST_PROXY; // set when behind Render/Railway/Cloudflare/nginx
fs.mkdirSync(DATA_DIR, { recursive: true });

const writeAtomic = (file, text) => { fs.writeFileSync(file + '.tmp', text, { mode: 0o600 }); fs.renameSync(file + '.tmp', file); };

/* ---------- Users ---------- */
const scrypt = (p, salt) => new Promise((ok, no) => crypto.scrypt(p, salt, 64, (e, k) => (e ? no(e) : ok(k))));
const DUMMY_SALT = crypto.randomBytes(16);
const NAME_RE = /^[a-z0-9_.-]{3,32}$/;
const okPassword = p => typeof p === 'string' && p.length >= 8 && p.length <= 200;
let users = [];
try { users = JSON.parse(fs.readFileSync(USERS_FILE, 'utf8')); } catch (e) {}
const saveUsers = () => writeAtomic(USERS_FILE, JSON.stringify(users, null, 2));
const findUser = n => users.find(u => u.username === n);

async function hashFor(password) {
  const salt = crypto.randomBytes(16);
  return { salt: salt.toString('hex'), hash: (await scrypt(password, salt)).toString('hex') };
}
async function checkPw(user, password) {
  const h = await scrypt(String(password).slice(0, 200), user ? Buffer.from(user.salt, 'hex') : DUMMY_SALT);
  return !!user && crypto.timingSafeEqual(h, Buffer.from(user.hash, 'hex'));
}

async function bootstrapAdmin() {
  let pw = process.env.ADMIN_PASSWORD;
  if (!pw && fs.existsSync(LEGACY_PW_FILE)) { // migrate from the previous single-password version
    pw = fs.readFileSync(LEGACY_PW_FILE, 'utf8').trim(); fs.unlinkSync(LEGACY_PW_FILE);
    console.log('Migrated the old admin password to the new "admin" user account.');
  }
  const admin = findUser('admin');
  if (pw) {
    if (!okPassword(pw)) throw new Error('ADMIN_PASSWORD must be at least 8 characters.');
    if (!admin) { users.push({ username: 'admin', role: 'admin', ...(await hashFor(pw)), created: new Date().toISOString() }); saveUsers(); }
    else if (process.env.ADMIN_PASSWORD && !(await checkPw(admin, pw))) { Object.assign(admin, await hashFor(pw)); saveUsers(); console.log('Admin password reset from ADMIN_PASSWORD.'); }
    return;
  }
  if (users.some(u => u.role === 'admin')) return;
  if (process.stdin.isTTY) {
    const rl = require('readline').createInterface({ input: process.stdin, output: process.stdout });
    pw = await new Promise(r => rl.question('First run: choose a password for the admin account (min 8 chars): ', a => { rl.close(); r(a.trim()); }));
  }
  if (!okPassword(pw)) { pw = crypto.randomBytes(9).toString('base64url'); console.log('\nGenerated admin password (shown once): ' + pw); }
  users.push({ username: 'admin', role: 'admin', ...(await hashFor(pw)), created: new Date().toISOString() }); saveUsers();
  console.log('Admin account created. Log in with username: admin\n');
}

/* ---------- Gods data ---------- */
const uid = () => Date.now().toString(36) + crypto.randomBytes(3).toString('hex');
const g = (name, emoji, aka, about) => ({ id: uid(), name, emoji, aka, about, image: '', songs: [] });
const DEFAULTS = () => [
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
const str = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');
const idOf = v => (typeof v === 'string' && /^[A-Za-z0-9]{1,40}$/.test(v) ? v : uid());
const IMG = /^data:image\/(jpeg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/;
function clean(arr) { // validate/normalise whatever the client sends; null if invalid
  if (!Array.isArray(arr) || arr.length > 500) return null;
  const out = [];
  for (const x of arr) {
    if (!x || typeof x !== 'object' || !Array.isArray(x.songs) || x.songs.length > 2000) return null;
    const name = str(x.name, 100).trim();
    if (!name) return null;
    out.push({
      id: idOf(x.id), name, aka: str(x.aka, 200), emoji: str(x.emoji, 8), about: str(x.about, 3000),
      image: typeof x.image === 'string' && x.image.length < 1.5e6 && IMG.test(x.image) ? x.image : '',
      songs: x.songs.map(s => ({
        id: idOf(s && s.id), title: str(s && s.title, 200).trim() || 'Untitled', language: str(s && s.language, 40),
        lyrics: str(s && s.lyrics, 100000), link: /^https?:\/\//i.test(s && s.link) ? str(s.link, 500) : '',
      })),
    });
  }
  return out;
}
let gods;
try { gods = clean(JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'))); } catch (e) {}
const saveGods = () => writeAtomic(DATA_FILE, JSON.stringify(gods, null, 2));
if (!gods) { gods = DEFAULTS(); saveGods(); }

/* ---------- Sessions & login throttling ---------- */
const SESSION_MS = 12 * 3600e3;
const sessions = new Map(); // token -> { username, exp }
const fails = new Map();    // "ip|username" -> { n, until }
const cookieOf = req => Object.fromEntries((req.headers.cookie || '').split(';').map(c => c.trim().split('=')).filter(p => p[0]));
const clientIp = req => (TRUST_PROXY && (req.headers['x-forwarded-for'] || '').split(',').pop().trim()) || req.socket.remoteAddress;
function currentUser(req) { // role is read live, so deleting/demoting a user takes effect immediately
  const t = cookieOf(req).sid, s = t && sessions.get(t);
  if (!s) return null;
  const u = s.exp > Date.now() && findUser(s.username);
  if (!u) { sessions.delete(t); return null; }
  return u;
}
const dropSessions = (username, exceptToken) => { for (const [t, s] of sessions) if (s.username === username && t !== exceptToken) sessions.delete(t); };
setInterval(() => { const n = Date.now(); for (const [k, v] of sessions) if (v.exp < n) sessions.delete(k); }, 600e3).unref();
const publicUser = u => ({ username: u.username, role: u.role });

/* ---------- HTTP helpers ---------- */
const HEADERS = {
  'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer',
  'Content-Security-Policy': "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'",
};
const send = (res, code, body, type = 'application/json', extra = {}) => {
  res.writeHead(code, { ...HEADERS, 'Content-Type': type, ...extra });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
};
const fail = (code, msg) => Object.assign(new Error(msg), { code });
function readJson(req, limit = 15e6) {
  return new Promise((ok, no) => {
    if (!/^application\/json/i.test(req.headers['content-type'] || '')) return no(fail(415, 'Expected JSON'));
    let size = 0; const chunks = [];
    req.on('data', c => { size += c.length; if (size > limit) { no(fail(413, 'Too large')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => { try { ok(JSON.parse(Buffer.concat(chunks).toString('utf8'))); } catch (e) { no(fail(400, 'Bad JSON')); } });
    req.on('error', no);
  });
}
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png' };

/* ---------- API ---------- */
async function api(req, res, url) {
  const me = currentUser(req);
  const need = admin => { if (!me) throw fail(401, 'Please log in'); if (admin && me.role !== 'admin') throw fail(403, 'Admin only'); };
  const m = req.method;

  if (url === '/api/me' && m === 'GET') return send(res, 200, { user: me ? publicUser(me) : null }, undefined, { 'Cache-Control': 'no-store' });

  if (url === '/api/login' && m === 'POST') {
    const body = await readJson(req, 1e4);
    const username = str(body.username, 64).trim().toLowerCase(), key = clientIp(req) + '|' + username;
    const f = fails.get(key) || { n: 0, until: 0 };
    if (f.until > Date.now()) throw fail(429, 'Too many attempts. Try again in a few minutes.');
    const u = findUser(username);
    if (!(await checkPw(u, body.password))) {
      f.n++; if (f.n >= 5) { f.until = Date.now() + 15 * 60e3; f.n = 0; }
      fails.set(key, f);
      throw fail(401, 'Wrong username or password');
    }
    fails.delete(key);
    const token = crypto.randomBytes(24).toString('base64url');
    sessions.set(token, { username: u.username, exp: Date.now() + SESSION_MS });
    const secure = req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : '';
    return send(res, 200, { user: publicUser(u) }, undefined, { 'Set-Cookie': `sid=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${SESSION_MS / 1000}${secure}` });
  }
  if (url === '/api/logout' && m === 'POST') {
    sessions.delete(cookieOf(req).sid);
    return send(res, 200, { user: null }, undefined, { 'Set-Cookie': 'sid=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0' });
  }

  if (url === '/api/gods' && m === 'GET') return send(res, 200, gods, undefined, { 'Cache-Control': 'no-cache' }); // public: no login needed to view
  if (url === '/api/data' && m === 'PUT') {
    need(true);
    const c = clean(await readJson(req));
    if (!c) throw fail(400, 'Invalid data');
    gods = c; saveGods();
    return send(res, 200, gods);
  }

  if (url === '/api/password' && m === 'POST') { // any logged-in user changes their own password
    need(false);
    const b = await readJson(req, 1e4);
    if (!(await checkPw(me, b.current))) throw fail(403, 'Current password is wrong');
    if (!okPassword(b.password)) throw fail(400, 'New password must be 8-200 characters');
    Object.assign(me, await hashFor(b.password)); saveUsers();
    dropSessions(me.username, cookieOf(req).sid);
    return send(res, 200, { ok: true });
  }

  if (url === '/api/users' && m === 'GET') { need(true); return send(res, 200, users.map(u => ({ ...publicUser(u), created: u.created })), undefined, { 'Cache-Control': 'no-store' }); }
  if (url === '/api/users' && m === 'POST') {
    need(true);
    const b = await readJson(req, 1e4), name = str(b.username, 64).trim().toLowerCase();
    if (!NAME_RE.test(name)) throw fail(400, 'Username: 3-32 characters, letters, digits, . _ -');
    if (!okPassword(b.password)) throw fail(400, 'Password must be 8-200 characters');
    if (findUser(name)) throw fail(409, 'That username already exists');
    users.push({ username: name, role: 'admin', ...(await hashFor(b.password)), created: new Date().toISOString() });
    saveUsers();
    return send(res, 201, { ok: true });
  }
  const um = url.match(/^\/api\/users\/([a-z0-9_.-]{3,32})$/);
  if (um && m === 'PUT') {
    need(true);
    const u = findUser(um[1]); if (!u) throw fail(404, 'No such user');
    const b = await readJson(req, 1e4);
    if (b.role !== undefined) {
      if (!['user', 'admin'].includes(b.role)) throw fail(400, 'Bad role');
      if (u.role === 'admin' && b.role !== 'admin' && users.filter(x => x.role === 'admin').length < 2) throw fail(400, 'There must be at least one admin');
      u.role = b.role;
    }
    if (b.password !== undefined) {
      if (!okPassword(b.password)) throw fail(400, 'Password must be 8-200 characters');
      Object.assign(u, await hashFor(b.password)); dropSessions(u.username, u === me ? cookieOf(req).sid : undefined);
    }
    saveUsers();
    return send(res, 200, { ok: true });
  }
  if (um && m === 'DELETE') {
    need(true);
    const u = findUser(um[1]); if (!u) throw fail(404, 'No such user');
    if (u === me) throw fail(400, 'You cannot delete your own account');
    users = users.filter(x => x !== u); saveUsers(); dropSessions(u.username);
    return send(res, 200, { ok: true });
  }
  throw fail(404, 'Not found');
}

function serveStatic(req, res, url) {
  let rel = url === '/' ? '/index.html' : url;
  try { rel = decodeURIComponent(rel); } catch (e) { return send(res, 400, 'Bad request', 'text/plain'); }
  const file = path.normalize(path.join(PUBLIC, rel));
  if (!file.startsWith(PUBLIC + path.sep)) return send(res, 403, 'Forbidden', 'text/plain');
  fs.readFile(file, (err, buf) => {
    if (err) return send(res, 404, 'Not found', 'text/plain');
    send(res, 200, buf, MIME[path.extname(file)] || 'application/octet-stream', file.endsWith('sw.js') ? { 'Cache-Control': 'no-cache' } : {});
  });
}

bootstrapAdmin().then(() => http.createServer((req, res) => {
  const url = req.url.split('?')[0];
  if (url.startsWith('/api/')) api(req, res, url).catch(e => send(res, e.code || 500, { error: e.code ? e.message : 'Server error' }));
  else if (req.method === 'GET' || req.method === 'HEAD') serveStatic(req, res, url);
  else send(res, 405, 'Method not allowed', 'text/plain');
}).listen(PORT, '0.0.0.0', () => {
  console.log(`Bhakti server running.\n  On this PC:     http://localhost:${PORT}`);
  for (const list of Object.values(os.networkInterfaces()))
    for (const i of list) if (i.family === 'IPv4' && !i.internal) console.log(`  Same Wi-Fi/LAN: http://${i.address}:${PORT}`);
  console.log('\nPress Ctrl+C to stop.\n');
})).catch(e => { console.error(e.message); process.exit(1); });
