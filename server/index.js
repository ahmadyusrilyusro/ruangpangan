'use strict';
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const express = require('express');
const multer = require('multer');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { ready, onInit, q, q1, run, tx, nextCode, nowStr, todayStr, addDays, getSettings, setSetting, audit, DATA_DIR, UPLOAD_DIR } = require('./db');
const L = require('./logic');
const storage = require('./storage');
const IMG = require('./images');
const { C, HttpError, bad, str, req: need, oneOf, num, dateOnly, statusSql, REM, r3 } = L;
const R = require('./reports');
const { completeness } = require('./profile');
const { sendDoc } = require('./export');

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(express.json({ limit: '1mb' }));
app.use(async (req, res, next) => { try { await ready(); next(); } catch (e) { console.error('Database belum siap:', e.message); res.status(503).json({ error: 'Database belum siap' }); } });

const secretFile = path.join(DATA_DIR, '.jwt_secret');
const SECRET = process.env.JWT_SECRET || (process.env.DATABASE_URL ? crypto.createHash('sha256').update('rp-jwt:' + process.env.DATABASE_URL).digest('hex') : null) || (fs.existsSync(secretFile) ? fs.readFileSync(secretFile, 'utf8') : (() => { const s = crypto.randomBytes(48).toString('hex'); fs.writeFileSync(secretFile, s, { mode: 0o600 }); return s; })());

app.use(async (req, res, next) => {
  res.set({ 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'same-origin',
    'Content-Security-Policy': "default-src 'self'; img-src 'self' data: blob: https:; style-src 'self' 'unsafe-inline'; font-src 'self'; script-src 'self'; object-src 'none'; frame-src https://www.google.com https://maps.google.com; frame-ancestors 'none'; base-uri 'self'" });
  next();
});

/* ---------- auth ---------- */
const cookie = (req, n) => (req.headers.cookie || '').split(';').map((s) => s.trim().split('=')).find((p) => p[0] === n)?.[1];
const publicUser = (u) => ({ id: u.id, username: u.username, name: u.name, role: u.role, member_no: u.member_no || null, must_change_password: !!u.must_change_password });
async function auth(req, res, next) {
  try {
    const t = cookie(req, 'rp_token'); if (!t) throw 0;
    const { id } = jwt.verify(t, SECRET);
    const u = await q1('SELECT * FROM users WHERE id=? AND active=1', id); if (!u) throw 0;
    req.user = u; next();
  } catch { res.status(401).json({ error: 'Sesi berakhir, silakan masuk kembali' }); }
}
const roles = (...r) => async (req, res, next) => (r.includes(req.user.role) ? next() : res.status(403).json({ error: 'Anda tidak memiliki izin untuk tindakan ini' }));
/* kewenangan: admin (semua hak), executive (President & Vice President: + agenda dan mitra), reguler (semua menu; mencatat terima & distribusi), alumni (hanya Homepage, Struktur Organisasi, Direktori Alumni, Profil) */
const KEWENANGAN = ['admin', 'executive', 'reguler', 'alumni'];
const ADMIN = roles('admin'), WRITE = roles('admin', 'executive', 'reguler');
const fails = new Map();
const api = express.Router();
const ip = (req) => req.ip;

function startSession(req, res, u) {
  const token = jwt.sign({ id: u.id }, SECRET, { expiresIn: '12h' });
  res.append('Set-Cookie', `rp_token=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=43200${req.secure ? '; Secure' : ''}`);
}
api.use(require('./google')({ secret: SECRET, startSession }));
api.post('/auth/login', async (req, res) => {
  const username = str(req.body.username, 60).toLowerCase(); const key = ip(req) + '|' + username; const f = fails.get(key);
  if (f && f.n >= 5 && Date.now() - f.t < 15 * 60e3) return res.status(429).json({ error: 'Terlalu banyak percobaan gagal. Coba lagi dalam 15 menit.' });
  // masuk dengan username ATAU Nomor ID RP (mis. HDLRP2005)
  const u = await q1('SELECT * FROM users WHERE (username=? OR member_no=?) AND active=1', username, username.toUpperCase());
  if (!u || !bcrypt.compareSync(String(req.body.password || ''), u.password_hash)) {
    fails.set(key, { n: (f && Date.now() - f.t < 15 * 60e3 ? f.n : 0) + 1, t: Date.now() });
    await audit({ username }, 'LOGIN_GAGAL', 'user', username, null, ip(req));
    return res.status(401).json({ error: 'Username / Nomor ID atau kata sandi salah' });
  }
  fails.delete(key);
  startSession(req, res, u);
  await audit(u, 'LOGIN', 'user', u.username, null, ip(req));
  res.json({ user: publicUser(u) });
});
api.post('/auth/logout', auth, async (req, res) => {
  await audit(req.user, 'LOGOUT', 'user', req.user.username, null, ip(req));
  res.append('Set-Cookie', 'rp_token=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0'); res.json({ ok: true });
});
/* kunci profil: pengguna (selain admin) yang profilnya belum 100% hanya dapat membuka Profil sampai melengkapinya */
const LOCK_OPEN = [/^\/auth\//, /^\/profile(\/|$)/, /^\/wilayah/];
const profileLock = async (user) => { if (user.role === 'admin' || process.env.PROFILE_LOCK === 'off') return null; const g = await completeness(user); return g.complete ? null : { kosong: g.kosong, contoh: g.contoh }; };
api.get('/auth/me', auth, async (req, res) => res.json({ user: publicUser(req.user), settings: await getSettings(), constants: C, profile_lock: await profileLock(req.user), add_menus: await require('./akses').mine(req.user) }));
api.post('/auth/password', auth, async (req, res) => {
  const { current, next } = req.body;
  if (!bcrypt.compareSync(String(current || ''), req.user.password_hash)) throw bad('Kata sandi saat ini salah');
  if (String(next || '').length < 8) throw bad('Kata sandi baru minimal 8 karakter');
  if (next === current) throw bad('Kata sandi baru harus berbeda');
  await run('UPDATE users SET password_hash=?, must_change_password=0 WHERE id=?', bcrypt.hashSync(next, 10), req.user.id);
  await audit(req.user, 'GANTI_PASSWORD', 'user', req.user.username, null, ip(req)); res.json({ ok: true });
});

/* halaman publik (tanpa login): hanya data agregat/branding; mitra tampil hanya bila ditandai "tampilkan di landing page" */
api.get('/public/landing', async (req, res) => {
  const s = await getSettings(); const hist = {}; for (const k of Object.keys(s)) if (k.startsWith('hist_')) hist[k] = s[k];
  res.set('Cache-Control', 'public, max-age=60');
  res.json({ org: { name: s.org_name, city: s.org_city }, hist, partners: await q("SELECT name, logo_url, industry FROM partners WHERE public_display=1 AND status='Aktif' ORDER BY name LIMIT 80") });
});
api.use(auth);
api.use(async (req, res, next) => { if (LOCK_OPEN.some((re) => re.test(req.path))) return next(); const l = await profileLock(req.user); if (!l) return next(); res.status(403).json({ error: 'Lengkapi profil Anda hingga 100% untuk membuka menu lain.', locked: true, ...l }); });
/* kewenangan Alumni: hanya endpoint untuk Homepage, Struktur Organisasi, Direktori Alumni, dan Profil */
const ALUMNI_OK = [/^\/auth\//, /^\/profile/, /^\/wilayah/, /^\/alumni/, /^\/dir\/(meta|struktur)/, /^\/lookups$/];
api.use((req, res, next) => (req.user.role !== 'alumni' || ALUMNI_OK.some((re) => re.test(req.path)) ? next() : res.status(403).json({ error: 'Menu ini tidak tersedia untuk kewenangan Alumni' })));

/* idempotency: cegah submit ganda */
async function idem(req, res, next) {
  const key = str(req.headers['x-idempotency-key'], 80); if (!key) return next();
  const k = req.user.id + ':' + req.path + ':' + key;
  const hit = await q1('SELECT * FROM idempotency WHERE key=?', k);
  if (hit) return res.status(hit.status).json(JSON.parse(hit.body));
  const json = res.json.bind(res); // hanya respons sukses (2xx) yang disimpan: galat validasi dapat dikirim ulang dengan kunci yang sama
  res.json = async (b) => { if (res.statusCode >= 200 && res.statusCode < 300) try { await run('INSERT OR IGNORE INTO idempotency(key,status,body,created_at) VALUES(?,?,?,?)', k, res.statusCode, JSON.stringify(b), nowStr()); } catch (_) {} return json(b); };
  next();
}
onInit(() => run("DELETE FROM idempotency WHERE created_at < ?", addDays(todayStr(), -7)));

/* ---------- helpers ---------- */
async function page(req, sel, from, args, order) {
  const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 10)); const p = Math.max(1, parseInt(req.query.page, 10) || 1);
  const total = (await q1(`SELECT COUNT(*) c ${from}`, ...args)).c;
  const rows = await q(`${sel} ${from} ORDER BY ${order} LIMIT ${limit} OFFSET ${(p - 1) * limit}`, ...args);
  return { rows, total, page: p, pages: Math.max(1, Math.ceil(total / limit)), limit };
}
const like = (s) => '%' + String(s).replace(/[\\%_]/g, (m) => '\\' + m) + '%';
const parsePhotos = (r) => ({ ...r, photos: r.photos ? JSON.parse(r.photos) : [], ...(r.receipt !== undefined ? { receipt: r.receipt ? JSON.parse(r.receipt) : [] } : {}) });
const ns = (v) => (v === '' || v == null ? null : v);

/* ---------- lookups ---------- */
api.use(require('./profile')());
api.use('/dir', require('./directories')({ auth: async (req, res, next) => next(), idem }));
api.use(require('./alumni')());
api.use(require('./availability')());
require('./seed-panti');
api.use(require('./impacts')());
api.use(require('./akses').router({ ADMIN }));
api.use(require('./foodrescue')({ WRITE, ADMIN, idem }));
api.use(require('./kegiatan')({ WRITE, ADMIN, idem }));
require('./seed-kegiatan-pr'); // setelah modul kegiatan: tabel sudah dibuat (urutan onInit)
api.use(require('./akademik')({ WRITE, ADMIN, idem }));
api.use(require('./presensi')({ ADMIN, idem }));
api.use(require('./rapat')({ ADMIN, idem }));
require('./seed-tmd'); // setelah modul kegiatan dan rapat (tabel dibuat di onInit masing-masing)
api.use(require('./formulir')({ WRITE, ADMIN, idem }));
api.use(require('./konten')({ WRITE, ADMIN, idem }));
require('./seed-konten-mnc'); // setelah modul konten: tabel konten_item dibuat di onInit-nya
api.use(require('./innovative')());
api.use(require('./kas')({ ADMIN, idem }));
api.use(require('./bondong')({ ADMIN, idem }));
api.use(require('./konfirmasi').router({ WRITE, ADMIN }));
api.use(require('./push').router());
api.use(require('./ultah').router({ WRITE }));
const MEM = require('./members'); // setelah directories: akun anggota dibuat lebih dulu, lalu Nomor ID dicocokkan
api.get('/lookups', async (req, res) => req.user.role === 'alumni' ? res.json({ partners: [], beneficiaries: [], foods: [], staff: [], constants: C }) : res.json({
  partners: await q('SELECT id,code,name,status FROM partners ORDER BY name'), beneficiaries: await q('SELECT id,code,name,category,status,est_people FROM beneficiaries ORDER BY name'),
  foods: await q('SELECT id,code,name,category,default_unit,kg_per_unit FROM foods ORDER BY name'),
  staff: (await q("SELECT name FROM users WHERE active=1 ORDER BY name")).map((x) => x.name), constants: C }));

/* ---------- master: partners ---------- */
function partnerInput(b) {
  const type = oneOf(str(b.mitra_type) || 'Mitra Donatur Pangan', C.MITRA_TYPES, 'Jenis mitra'); const subs = C.MITRA_SUBS[type];
  const sub = subs ? oneOf(str(b.mitra_sub), subs, 'Sub-jenis mitra') : null; // hanya Mitra Perusahaan: Korporasi / SME
  const industry = type === 'Mitra Donatur Pangan' ? oneOf(str(b.industry), C.INDUSTRIES, 'Kategori industri') : (str(b.industry) ? oneOf(str(b.industry), C.INDUSTRIES, 'Kategori industri') : null);
  return { mitra_type: type, mitra_sub: sub, name: need(b.name, 'Nama mitra', 150), industry, contact_person: str(b.contact_person, 100), phone: str(b.phone, 30),
    email: (() => { const e = str(b.email, 120); if (e && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) throw bad('Format email tidak valid'); return e; })(),
    address: need(b.address, 'Alamat lengkap', 300), city: need(b.city, 'Kota/Kabupaten', 80), start_date: dateOnly(b.start_date, 'Tanggal mulai kemitraan'),
    status: oneOf(b.status || 'Aktif', ['Aktif', 'Nonaktif'], 'Status'), notes: str(b.notes, 1000),
    logo_url: (() => { const u = str(b.logo_url, 500); if (u && !/^https:\/\/\S+$/i.test(u)) throw bad('Logo harus berupa tautan gambar https://'); return u || null; })(), public_display: b.public_display ? 1 : 0 };
}
api.get('/partners', async (req, res) => {
  let w = 'WHERE 1=1'; const a = [];
  if (req.query.q) { w += " AND (p.name LIKE ? ESCAPE '\\' OR p.code LIKE ? ESCAPE '\\' OR p.contact_person LIKE ? ESCAPE '\\' OR p.city LIKE ? ESCAPE '\\' OR p.mitra_sub LIKE ? ESCAPE '\\')"; const l = like(req.query.q); a.push(l, l, l, l, l); }
  if (req.query.type) { w += ' AND p.mitra_type=?'; a.push(req.query.type); }
  if (req.query.status) { w += ' AND p.status=?'; a.push(req.query.status); }
  if (req.query.industry) { w += ' AND p.industry=?'; a.push(req.query.industry); }
  res.json(await page(req, `SELECT p.*, (SELECT COUNT(*) FROM incoming i WHERE i.partner_id=p.id AND i.status='Selesai') trx,
    (SELECT SUM(ii.net_kg) FROM incoming_items ii JOIN incoming i ON i.id=ii.incoming_id WHERE i.partner_id=p.id AND i.status='Selesai' AND ii.inspection='Lulus') total_kg`, `FROM partners p ${w}`, a, 'p.name'));
});
api.get('/partners/:id', async (req, res) => {
  const p = await q1('SELECT * FROM partners WHERE id=?', req.params.id); if (!p) throw new HttpError(404, 'Mitra tidak ditemukan');
  const history = await q(`SELECT i.id, i.code, i.received_at, i.status, f.name food, ii.qty, ii.unit, ii.net_kg kg, ii.inspection FROM incoming i JOIN incoming_items ii ON ii.incoming_id=i.id JOIN foods f ON f.id=ii.food_id WHERE i.partner_id=? ORDER BY i.received_at DESC LIMIT 200`, p.id);
  const tot = await q1("SELECT COUNT(DISTINCT i.id) trx, SUM(CASE WHEN ii.inspection='Lulus' THEN ii.net_kg END) kg FROM incoming i JOIN incoming_items ii ON ii.incoming_id=i.id WHERE i.partner_id=? AND i.status='Selesai'", p.id);
  res.json({ ...p, history, totals: { trx: tot.trx, kg: r3(tot.kg || 0) } });
});
api.post('/partners', require('./akses').ADD('mitra'), idem, async (req, res) => {
  const d = partnerInput(req.body); const t = nowStr();
  const r = await tx(async () => { const code = await nextCode('MTR'); const id = Number((await run('INSERT INTO partners(code,mitra_type,mitra_sub,name,industry,contact_person,phone,email,address,city,start_date,status,notes,logo_url,public_display,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)', code, d.mitra_type, d.mitra_sub, d.name, d.industry, d.contact_person, d.phone, d.email, d.address, d.city, d.start_date, d.status, d.notes, d.logo_url, d.public_display, t, t)).lastInsertRowid); await audit(req.user, 'BUAT', 'mitra', code, d.name, ip(req)); return { id, code }; });
  res.status(201).json(r);
});
api.put('/partners/:id', ADMIN, async (req, res) => {
  const cur = await q1('SELECT * FROM partners WHERE id=?', req.params.id); if (!cur) throw new HttpError(404, 'Mitra tidak ditemukan');
  const d = partnerInput(req.body);
  await run('UPDATE partners SET mitra_type=?,mitra_sub=?,name=?,industry=?,contact_person=?,phone=?,email=?,address=?,city=?,start_date=?,status=?,notes=?,logo_url=?,public_display=?,updated_at=? WHERE id=?', d.mitra_type, d.mitra_sub, d.name, d.industry, d.contact_person, d.phone, d.email, d.address, d.city, d.start_date, d.status, d.notes, d.logo_url, d.public_display, nowStr(), cur.id);
  await audit(req.user, 'UBAH', 'mitra', cur.code, d.name, ip(req)); res.json({ id: cur.id });
});

/* ---------- master: beneficiaries ---------- */
function benInput(b) {
  const vp = b.verified_people === '' || b.verified_people == null ? null : Math.round(num(b.verified_people, 'Jumlah terverifikasi'));
  return { name: need(b.name, 'Nama penerima manfaat', 150), category: oneOf(str(b.category), C.BEN_CATEGORIES, 'Kategori'), contact_person: str(b.contact_person, 100), phone: str(b.phone, 30),
    address: need(b.address, 'Alamat', 300), city: need(b.city, 'Kota/Kabupaten', 80), est_people: Math.round(num(b.est_people, 'Estimasi jumlah penerima', { min: 0 })),
    verified_people: vp, reg_date: dateOnly(b.reg_date, 'Tanggal registrasi') || todayStr(), status: oneOf(b.status || 'Aktif', ['Aktif', 'Nonaktif'], 'Status'), notes: str(b.notes, 1000), maps_url: L.mapsUrl(b.maps_url) };
}
api.get('/beneficiaries', async (req, res) => {
  let w = 'WHERE 1=1'; const a = [];
  if (req.query.q) { w += " AND (b.name LIKE ? ESCAPE '\\' OR b.code LIKE ? ESCAPE '\\' OR b.contact_person LIKE ? ESCAPE '\\' OR b.city LIKE ? ESCAPE '\\' OR b.category LIKE ? ESCAPE '\\')"; const l = like(req.query.q); a.push(l, l, l, l, l); }
  if (req.query.status) { w += ' AND b.status=?'; a.push(req.query.status); }
  if (req.query.category) { w += ' AND b.category=?'; a.push(req.query.category); }
  res.json(await page(req, `SELECT b.*, (SELECT COUNT(*) FROM distributions d WHERE d.beneficiary_id=b.id AND d.status='Selesai') trx,
    (SELECT SUM(di.weight_kg) FROM distribution_items di JOIN distributions d ON d.id=di.distribution_id WHERE d.beneficiary_id=b.id AND d.status='Selesai') total_kg`, `FROM beneficiaries b ${w}`, a, 'b.name'));
});
api.get('/beneficiaries/:id', async (req, res) => {
  const b = await q1('SELECT * FROM beneficiaries WHERE id=?', req.params.id); if (!b) throw new HttpError(404, 'Penerima manfaat tidak ditemukan');
  const history = await q(`SELECT d.id, d.code, d.dist_at, d.status, d.location, d.people_count, f.name food, di.qty, di.unit, di.weight_kg kg FROM distributions d JOIN distribution_items di ON di.distribution_id=d.id JOIN batches ba ON ba.id=di.batch_id JOIN foods f ON f.id=ba.food_id WHERE d.beneficiary_id=? ORDER BY d.dist_at DESC LIMIT 200`, b.id);
  const tot = await q1("SELECT COUNT(DISTINCT d.id) trx, SUM(di.weight_kg) kg FROM distributions d JOIN distribution_items di ON di.distribution_id=d.id WHERE d.beneficiary_id=? AND d.status='Selesai'", b.id);
  res.json({ ...b, history, totals: { trx: tot.trx, kg: r3(tot.kg || 0) } });
});
api.post('/beneficiaries', require('./akses').ADD('mitra'), idem, async (req, res) => {
  const d = benInput(req.body); const t = nowStr();
  const r = await tx(async () => { const code = await nextCode('PNM'); const id = Number((await run('INSERT INTO beneficiaries(code,name,category,contact_person,phone,address,city,est_people,verified_people,reg_date,status,notes,maps_url,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)', code, d.name, d.category, d.contact_person, d.phone, d.address, d.city, d.est_people, d.verified_people, d.reg_date, d.status, d.notes, d.maps_url, t, t)).lastInsertRowid); await audit(req.user, 'BUAT', 'penerima', code, d.name, ip(req)); return { id, code }; });
  res.status(201).json(r);
});
api.put('/beneficiaries/:id', ADMIN, async (req, res) => {
  const cur = await q1('SELECT * FROM beneficiaries WHERE id=?', req.params.id); if (!cur) throw new HttpError(404, 'Penerima manfaat tidak ditemukan');
  const d = benInput(req.body);
  await run('UPDATE beneficiaries SET name=?,category=?,contact_person=?,phone=?,address=?,city=?,est_people=?,verified_people=?,reg_date=?,status=?,notes=?,maps_url=?,updated_at=? WHERE id=?', d.name, d.category, d.contact_person, d.phone, d.address, d.city, d.est_people, d.verified_people, d.reg_date, d.status, d.notes, d.maps_url, nowStr(), cur.id);
  await audit(req.user, 'UBAH', 'penerima', cur.code, d.name, ip(req)); res.json({ id: cur.id });
});

/* ---------- master: foods ---------- */
function foodInput(b) {
  return { name: need(b.name, 'Nama makanan', 150), category: oneOf(str(b.category), C.FOOD_CATEGORIES, 'Kategori makanan'), default_unit: oneOf(str(b.default_unit), C.UNITS, 'Satuan default'),
    kg_per_unit: num(b.kg_per_unit, 'Konversi berat', { allowNull: true, gt: true }), storage: str(b.storage, 300), shelf_life: str(b.shelf_life, 200), handling: str(b.handling, 500), notes: str(b.notes, 1000) };
}
api.get('/foods', async (req, res) => {
  let w = 'WHERE 1=1'; const a = [];
  if (req.query.q) { w += " AND (f.name LIKE ? ESCAPE '\\' OR f.code LIKE ? ESCAPE '\\')"; const l = like(req.query.q); a.push(l, l); }
  if (req.query.category) { w += ' AND f.category=?'; a.push(req.query.category); }
  res.json(await page(req, 'SELECT f.*', `FROM foods f ${w}`, a, 'f.name'));
});
api.get('/foods/:id', async (req, res) => { const f = await q1('SELECT * FROM foods WHERE id=?', req.params.id); if (!f) throw new HttpError(404, 'Data makanan tidak ditemukan'); res.json(f); });
api.post('/foods', ADMIN, idem, async (req, res) => {
  const d = foodInput(req.body); const t = nowStr();
  const r = await tx(async () => { const code = await nextCode('PGN'); const id = Number((await run('INSERT INTO foods(code,name,category,default_unit,kg_per_unit,storage,shelf_life,handling,notes,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)', code, d.name, d.category, d.default_unit, d.kg_per_unit, d.storage, d.shelf_life, d.handling, d.notes, t, t)).lastInsertRowid); await audit(req.user, 'BUAT', 'makanan', code, d.name, ip(req)); return { id, code }; });
  res.status(201).json(r);
});
api.put('/foods/:id', ADMIN, async (req, res) => {
  const cur = await q1('SELECT * FROM foods WHERE id=?', req.params.id); if (!cur) throw new HttpError(404, 'Data makanan tidak ditemukan');
  const d = foodInput(req.body);
  await run('UPDATE foods SET name=?,category=?,default_unit=?,kg_per_unit=?,storage=?,shelf_life=?,handling=?,notes=?,updated_at=? WHERE id=?', d.name, d.category, d.default_unit, d.kg_per_unit, d.storage, d.shelf_life, d.handling, d.notes, nowStr(), cur.id);
  await audit(req.user, 'UBAH', 'makanan', cur.code, d.name, ip(req)); res.json({ id: cur.id });
});

/* ---------- uploads ---------- */
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: IMG.MAX_BYTES, files: 1 } });
api.post('/upload', WRITE, async (req, res, next) => upload.single('file')(req, res, (e) => (e ? next(e.code === 'LIMIT_FILE_SIZE' ? bad('Ukuran berkas maksimal 5 MB') : bad('Unggah gagal')) : next())), async (req, res) => {
  if (!req.file) throw bad('Berkas tidak ditemukan');
  if (req.body.kind === 'foodrescue' && req.file.size > require('./foodrescue').MAX_PHOTO) throw bad('Ukuran foto maksimal 4,5 MB');
  if (req.body.kind === 'rapat' && req.file.size > 3 * 1024 * 1024) throw bad('Ukuran foto maksimal 3 MB');
  if (req.body.kind === 'akademik' && req.file.size > 3 * 1024 * 1024) throw bad('Ukuran foto bukti maksimal 3 MB');
  if (req.body.kind === 'kas' && req.file.size > 2.5 * 1024 * 1024) throw bad('Ukuran foto bukti maksimal 2,5 MB');
  const ext0 = IMG.sniff(req.file.buffer); if (!ext0) throw bad('Format berkas harus JPG, PNG, HEIC, WEBP, GIF, atau PDF'); const ext = ext0;
  if (ext === 'pdf' && req.body.kind !== 'receipt') throw bad('PDF hanya diperbolehkan untuk bukti terima');
  const c = await IMG.compress(req.file.buffer, ext, 1600); const name = crypto.randomUUID() + '.' + c.ext; await storage.put(name, c.buffer);
  await audit(req.user, 'UNGGAH', 'berkas', name, null, ip(req)); res.status(201).json({ file: name });
});
app.get('/uploads/:file', auth, async (req, res) => {
  if (!L.FILE_RE.test(req.params.file)) return res.status(404).end();
  if (!(await storage.send(res, req.params.file))) res.status(404).end();
});

/* ---------- incoming ---------- */
async function incWhere(qs) {
  let w = 'WHERE 1=1'; const a = [];
  if (qs.q) { const l = like(qs.q); w += " AND (i.code LIKE ? ESCAPE '\\' OR p.name LIKE ? ESCAPE '\\' OR i.staff LIKE ? ESCAPE '\\' OR EXISTS(SELECT 1 FROM incoming_items x JOIN foods fx ON fx.id=x.food_id WHERE x.incoming_id=i.id AND fx.name LIKE ? ESCAPE '\\'))"; a.push(l, l, l, l); }
  if (/^\d{4}-\d{2}-\d{2}$/.test(qs.from || '')) { w += ' AND substr(i.received_at,1,10)>=?'; a.push(qs.from); }
  if (/^\d{4}-\d{2}-\d{2}$/.test(qs.to || '')) { w += ' AND substr(i.received_at,1,10)<=?'; a.push(qs.to); }
  if (/^\d+$/.test(qs.partner || '')) { w += ' AND i.partner_id=?'; a.push(qs.partner); }
  if (qs.status) { w += ' AND i.status=?'; a.push(qs.status); }
  if (qs.category) { w += ' AND EXISTS(SELECT 1 FROM incoming_items x JOIN foods fx ON fx.id=x.food_id WHERE x.incoming_id=i.id AND fx.category=?)'; a.push(qs.category); }
  if (qs.inspection) { w += ' AND EXISTS(SELECT 1 FROM incoming_items x WHERE x.incoming_id=i.id AND x.inspection=?)'; a.push(qs.inspection); }
  return { w, a };
}
api.get('/incoming/export', async (req, res) => {
  const { w, a } = await incWhere(req.query);
  const rows = await q(`SELECT i.code, i.received_at, i.status, p.name partner, f.name food, f.category, ii.qty, ii.unit, ii.net_kg kg, ii.prod_date, ii.exp_date, ii.condition, ii.inspection, i.staff, ba.code batch, COALESCE(i.notes,'') notes, i.drive_url
    FROM incoming i JOIN partners p ON p.id=i.partner_id JOIN incoming_items ii ON ii.incoming_id=i.id JOIN foods f ON f.id=ii.food_id JOIN batches ba ON ba.incoming_item_id=ii.id ${w} ORDER BY i.received_at DESC, i.id DESC`, ...a);
  const T = (k, l, t = 'text') => ({ key: k, label: l, type: t });
  return sendDoc(res, { title: 'Data Penerimaan Surplus', period: req.query.from && req.query.to ? [req.query.from, req.query.to] : null, summary: [{ label: 'Jumlah baris', value: rows.length, type: 'num' }],
    sections: [{ title: 'Penerimaan Surplus', columns: [T('code', 'ID Transaksi'), T('received_at', 'Waktu', 'datetime'), T('partner', 'Mitra'), T('food', 'Makanan'), T('category', 'Kategori'), T('qty', 'Jumlah', 'num'), T('unit', 'Satuan'), T('kg', 'Berat (kg)', 'kg'), T('prod_date', 'Produksi', 'date'), T('exp_date', 'Kedaluwarsa', 'date'), T('condition', 'Kondisi'), T('inspection', 'Inspeksi'), T('staff', 'Petugas'), T('batch', 'Batch'), T('status', 'Status'), T('drive_url', 'Link Dokumentasi Drive', 'link')], rows }] }, req.query.format, 'penerimaan-surplus');
});
api.get('/incoming', async (req, res) => {
  const { w, a } = await incWhere(req.query);
  res.json(await page(req, `SELECT i.id,i.code,i.received_at,i.status,i.staff,i.drive_url,p.name partner,
    (SELECT COUNT(*) FROM incoming_items x WHERE x.incoming_id=i.id) item_count,
    (SELECT group_concat(fx.name, ', ') FROM incoming_items x JOIN foods fx ON fx.id=x.food_id WHERE x.incoming_id=i.id) foods,
    (SELECT SUM(CASE WHEN x.inspection='Lulus' THEN x.net_kg END) FROM incoming_items x WHERE x.incoming_id=i.id) kg,
    (SELECT group_concat(DISTINCT x.inspection) FROM incoming_items x WHERE x.incoming_id=i.id) inspections`, `FROM incoming i JOIN partners p ON p.id=i.partner_id ${w}`, a, 'i.received_at DESC, i.id DESC'));
});
api.get('/incoming/:id', async (req, res) => {
  const i = await q1('SELECT i.*, p.name partner_name, u.name created_by_name FROM incoming i JOIN partners p ON p.id=i.partner_id LEFT JOIN users u ON u.id=i.created_by WHERE i.id=?', req.params.id);
  if (!i) throw new HttpError(404, 'Transaksi tidak ditemukan');
  const items = await q(`SELECT ii.*, f.name food_name, f.category, b.id batch_id, b.code batch_code, b.distributed_qty, b.adjusted_qty, ${REM} remaining, ${await statusSql('b')} batch_status
    FROM incoming_items ii JOIN foods f ON f.id=ii.food_id JOIN batches b ON b.incoming_item_id=ii.id WHERE ii.incoming_id=? ORDER BY ii.id`, i.id);
  res.json({ ...parsePhotos(i), items });
});
api.post('/incoming', WRITE, idem, async (req, res) => res.status(201).json(await L.createIncoming(req.body, req.user)));
api.put('/incoming/:id', WRITE, async (req, res) => res.json(await L.updateIncoming(Number(req.params.id), req.body, req.user)));
api.post('/incoming/:id/void', ADMIN, async (req, res) => res.json(await L.voidIncoming(Number(req.params.id), req.body.reason, req.user)));

/* ---------- stock ---------- */
async function stockWhere(qs) {
  let w = 'WHERE b.voided=0'; const a = [];
  if (qs.q) { const l = like(qs.q); w += " AND (b.code LIKE ? ESCAPE '\\' OR f.name LIKE ? ESCAPE '\\' OR p.name LIKE ? ESCAPE '\\')"; a.push(l, l, l); }
  if (qs.category) { w += ' AND f.category=?'; a.push(qs.category); }
  if (/^\d+$/.test(qs.partner || '')) { w += ' AND b.partner_id=?'; a.push(qs.partner); }
  if (qs.status) { w += ` AND ${await statusSql('b')}=?`; a.push(qs.status); }
  if (qs.hide_done === '1') w += ` AND ${REM}>0.0005`;
  return { w, a };
}
const stockSel = async () => `SELECT b.id, b.food_id, b.code, b.received_at, b.exp_date, b.initial_qty, b.distributed_qty, b.adjusted_qty, ${REM} remaining, b.unit, b.kg_per_unit, ${REM}*b.kg_per_unit remaining_kg,
  f.name food_name, f.category, p.name partner_name, ${await statusSql('b')} status`;
api.get('/stock', async (req, res) => {
  const { w, a } = await stockWhere(req.query); const base = `FROM batches b JOIN foods f ON f.id=b.food_id JOIN partners p ON p.id=b.partner_id ${w}`;
  const out = await page(req, await stockSel(), base, a, 'b.exp_date IS NULL, b.exp_date, b.received_at');
  out.fefo_first = (await q1(`SELECT b.id FROM batches b JOIN foods f ON f.id=b.food_id WHERE ${'b.approved=1'} AND ${REM}>0.0005 AND (b.exp_date IS NULL OR b.exp_date>=?) ORDER BY b.exp_date IS NULL, b.exp_date, b.received_at LIMIT 1`, todayStr()))?.id;
  res.json(out);
});
api.get('/stock/export', async (req, res) => {
  const { w, a } = await stockWhere(req.query);
  const rows = await q(`${await stockSel()} FROM batches b JOIN foods f ON f.id=b.food_id JOIN partners p ON p.id=b.partner_id ${w} ORDER BY b.exp_date IS NULL, b.exp_date, b.received_at`, ...a);
  const T = (k, l, t = 'text') => ({ key: k, label: l, type: t });
  return sendDoc(res, { title: 'Manajemen Stok per Batch', period: null, summary: [{ label: 'Jumlah batch', value: rows.length, type: 'num' }, { label: 'Total sisa (kg)', value: r3(rows.reduce((t, r) => t + (r.status === 'Kedaluwarsa' || r.status === 'Ditahan / Belum Disetujui' ? 0 : (r.remaining_kg || 0)), 0)), type: 'kg' }],
    sections: [{ title: 'Stok', columns: [T('code', 'Batch'), T('food_name', 'Makanan'), T('category', 'Kategori'), T('partner_name', 'Mitra'), T('received_at', 'Diterima', 'date'), T('exp_date', 'Kedaluwarsa', 'date'), T('initial_qty', 'Awal', 'num'), T('distributed_qty', 'Terdistribusi', 'num'), T('remaining', 'Sisa', 'num'), T('unit', 'Satuan'), T('status', 'Status')], rows }] }, req.query.format, 'stok');
});
api.get('/stock/available', async (req, res) => {
  const a = [todayStr()]; let w = '';
  if (/^\d+$/.test(req.query.food_id || '')) { w += ' AND b.food_id=?'; a.push(req.query.food_id); }
  if (req.query.q) { w += " AND (f.name LIKE ? ESCAPE '\\' OR b.code LIKE ? ESCAPE '\\')"; const l = like(req.query.q); a.push(l, l); }
  const rows = await q(`${await stockSel()} FROM batches b JOIN foods f ON f.id=b.food_id JOIN partners p ON p.id=b.partner_id
    WHERE b.voided=0 AND b.approved=1 AND ${REM}>0.0005 AND (b.exp_date IS NULL OR b.exp_date>=?) ${w} ORDER BY b.exp_date IS NULL, b.exp_date, b.received_at LIMIT 300`, ...a);
  res.json({ rows: rows.map((r, i) => ({ ...r, fefo_rank: i + 1 })) });
});
api.get('/stock/:id', async (req, res) => {
  const b = await q1(`${await stockSel()}, b.approved, b.incoming_item_id, ii.incoming_id, i.code incoming_code FROM batches b JOIN foods f ON f.id=b.food_id JOIN partners p ON p.id=b.partner_id JOIN incoming_items ii ON ii.id=b.incoming_item_id JOIN incoming i ON i.id=ii.incoming_id WHERE b.id=?`, req.params.id);
  if (!b) throw new HttpError(404, 'Batch tidak ditemukan');
  res.json({ ...b, movements: await q('SELECT * FROM inventory_movements WHERE batch_id=? ORDER BY id DESC', b.id),
    distributions: await q("SELECT d.id, d.code, d.dist_at, be.name beneficiary, di.qty, di.unit, d.status FROM distribution_items di JOIN distributions d ON d.id=di.distribution_id JOIN beneficiaries be ON be.id=d.beneficiary_id WHERE di.batch_id=? ORDER BY d.dist_at DESC", b.id),
    adjustments: await q('SELECT * FROM inventory_adjustments WHERE batch_id=? ORDER BY id DESC', b.id) });
});
api.post('/stock/:id/adjust', ADMIN, idem, async (req, res) => res.status(201).json(await L.adjustBatch(Number(req.params.id), req.body, req.user)));
api.get('/movements', async (req, res) => {
  let w = 'WHERE 1=1'; const a = [];
  if (/^\d+$/.test(req.query.batch_id || '')) { w += ' AND m.batch_id=?'; a.push(req.query.batch_id); }
  if (req.query.type) { w += ' AND m.type=?'; a.push(req.query.type); }
  if (/^\d{4}-\d{2}-\d{2}$/.test(req.query.from || '')) { w += ' AND substr(m.created_at,1,10)>=?'; a.push(req.query.from); }
  if (/^\d{4}-\d{2}-\d{2}$/.test(req.query.to || '')) { w += ' AND substr(m.created_at,1,10)<=?'; a.push(req.query.to); }
  if (req.query.q) { const l = like(req.query.q); w += " AND (b.code LIKE ? ESCAPE '\\' OR f.name LIKE ? ESCAPE '\\')"; a.push(l, l); }
  res.json(await page(req, 'SELECT m.*, b.code batch_code, b.unit, f.name food_name', `FROM inventory_movements m JOIN batches b ON b.id=m.batch_id JOIN foods f ON f.id=b.food_id ${w}`, a, 'm.id DESC'));
});

/* ---------- distribution ---------- */
async function distWhere(qs) {
  let w = 'WHERE 1=1'; const a = [];
  if (qs.q) { const l = like(qs.q); w += " AND (d.code LIKE ? ESCAPE '\\' OR be.name LIKE ? ESCAPE '\\' OR d.location LIKE ? ESCAPE '\\' OR d.staff LIKE ? ESCAPE '\\')"; a.push(l, l, l, l); }
  if (/^\d{4}-\d{2}-\d{2}$/.test(qs.from || '')) { w += ' AND substr(d.dist_at,1,10)>=?'; a.push(qs.from); }
  if (/^\d{4}-\d{2}-\d{2}$/.test(qs.to || '')) { w += ' AND substr(d.dist_at,1,10)<=?'; a.push(qs.to); }
  if (/^\d+$/.test(qs.beneficiary || '')) { w += ' AND d.beneficiary_id=?'; a.push(qs.beneficiary); }
  if (qs.status) { w += ' AND d.status=?'; a.push(qs.status); }
  if (qs.method) { w += ' AND d.method=?'; a.push(qs.method); }
  return { w, a };
}
api.get('/distributions/export', async (req, res) => {
  const { w, a } = await distWhere(req.query);
  const rows = await q(`SELECT d.code, d.dist_at, d.status, be.name beneficiary, d.location, f.name food, ba.code batch, di.qty, di.unit, di.weight_kg kg, d.people_count people, d.method, d.staff, COALESCE(d.notes,'') notes, d.drive_url
    FROM distributions d JOIN beneficiaries be ON be.id=d.beneficiary_id JOIN distribution_items di ON di.distribution_id=d.id JOIN batches ba ON ba.id=di.batch_id JOIN foods f ON f.id=ba.food_id ${w} ORDER BY d.dist_at DESC, d.id DESC`, ...a);
  const T = (k, l, t = 'text') => ({ key: k, label: l, type: t });
  return sendDoc(res, { title: 'Data Distribusi Surplus', period: req.query.from && req.query.to ? [req.query.from, req.query.to] : null, summary: [{ label: 'Jumlah baris', value: rows.length, type: 'num' }],
    sections: [{ title: 'Distribusi Surplus', columns: [T('code', 'ID Transaksi'), T('dist_at', 'Waktu', 'datetime'), T('beneficiary', 'Penerima'), T('location', 'Lokasi'), T('food', 'Makanan'), T('batch', 'Batch'), T('qty', 'Jumlah', 'num'), T('unit', 'Satuan'), T('kg', 'Berat (kg)', 'kg'), T('people', 'Individu', 'num'), T('method', 'Metode'), T('staff', 'Petugas'), T('status', 'Status'), T('drive_url', 'Link Dokumentasi Drive', 'link')], rows }] }, req.query.format, 'distribusi-surplus');
});
api.get('/distributions', async (req, res) => {
  const { w, a } = await distWhere(req.query);
  res.json(await page(req, `SELECT d.id,d.code,d.dist_at,d.status,d.location,d.method,d.people_count,d.staff,d.drive_url,be.name beneficiary,
    (SELECT COUNT(*) FROM distribution_items x WHERE x.distribution_id=d.id) item_count,
    (SELECT group_concat(DISTINCT fx.name) FROM distribution_items x JOIN batches bx ON bx.id=x.batch_id JOIN foods fx ON fx.id=bx.food_id WHERE x.distribution_id=d.id) foods,
    (SELECT SUM(x.weight_kg) FROM distribution_items x WHERE x.distribution_id=d.id) kg`, `FROM distributions d JOIN beneficiaries be ON be.id=d.beneficiary_id ${w}`, a, 'd.dist_at DESC, d.id DESC'));
});
api.get('/distributions/:id', async (req, res) => {
  const d = await q1('SELECT d.*, be.name beneficiary_name, be.category beneficiary_category, u.name created_by_name FROM distributions d JOIN beneficiaries be ON be.id=d.beneficiary_id LEFT JOIN users u ON u.id=d.created_by WHERE d.id=?', req.params.id);
  if (!d) throw new HttpError(404, 'Transaksi tidak ditemukan');
  const items = await q(`SELECT di.*, b.code batch_code, b.exp_date, f.name food_name, f.category, p.name partner_name, i.code incoming_code, ii.incoming_id
    FROM distribution_items di JOIN batches b ON b.id=di.batch_id JOIN foods f ON f.id=b.food_id JOIN partners p ON p.id=b.partner_id JOIN incoming_items ii ON ii.id=b.incoming_item_id JOIN incoming i ON i.id=ii.incoming_id WHERE di.distribution_id=? ORDER BY di.id`, d.id);
  res.json({ ...parsePhotos(d), items });
});
api.post('/distributions', WRITE, idem, async (req, res) => res.status(201).json(await L.createDistribution(req.body, req.user)));
api.put('/distributions/:id', WRITE, async (req, res) => res.json(await L.updateDistribution(Number(req.params.id), req.body, req.user)));
api.post('/distributions/:id/cancel', ADMIN, async (req, res) => res.json(await L.cancelDistribution(Number(req.params.id), req.body.reason, req.user)));

/* ---------- dashboard, laporan, notifikasi ---------- */
api.get('/dashboard', async (req, res) => res.json(await R.dashboard(R.parseFilters(req.query))));
api.get('/reports/:type', async (req, res) => {
  const fn = R.REPORTS[req.params.type]; if (!fn) throw new HttpError(404, 'Jenis laporan tidak ditemukan');
  const f = R.parseFilters({ range: 'custom', ...req.query }); res.json({ ...await fn(f), period: [f.from, f.to] });
});
api.get('/reports/:type/export', async (req, res) => {
  const fn = R.REPORTS[req.params.type]; if (!fn) throw new HttpError(404, 'Jenis laporan tidak ditemukan');
  const f = R.parseFilters({ range: 'custom', ...req.query }); await audit(req.user, 'EKSPOR', 'laporan', req.params.type, req.query.format, ip(req));
  return sendDoc(res, { ...await fn(f), period: [f.from, f.to] }, req.query.format, 'laporan-' + req.params.type);
});
api.get('/notifications', async (req, res) => {
  const today = todayStr(); const near = addDays(today, parseInt((await getSettings()).near_exp_days, 10) || 3);
  const rows = await q(`SELECT b.id, b.code, b.exp_date, ${REM} remaining, b.unit, f.name food_name, ${await statusSql('b')} status FROM batches b JOIN foods f ON f.id=b.food_id
    WHERE b.voided=0 AND b.approved=1 AND ${REM}>0.0005 AND b.exp_date IS NOT NULL AND b.exp_date<=? ORDER BY b.exp_date LIMIT 30`, near);
  const held = await q(`SELECT b.id, b.code, f.name food_name FROM batches b JOIN foods f ON f.id=b.food_id WHERE b.voided=0 AND b.approved=0 LIMIT 20`);
  res.json({ expiring: rows, held, agenda: [...await require('./foodrescue').myAgendas(req.user), ...await require('./kegiatan').myActivities(req.user), ...await require('./konfirmasi').pending(req.user), ...await require('./ultah').received(req.user), ...await require('./konten').reminders(req.user)] });
});

/* ---------- pengaturan & pengguna (admin) ---------- */
api.get('/settings', async (req, res) => res.json(await getSettings()));
api.put('/settings', ADMIN, async (req, res) => {
  const b = req.body; const nd = Math.round(num(b.near_exp_days, 'Batas hampir kedaluwarsa', { min: 1 }));
  if (nd > 60) throw bad('Batas hampir kedaluwarsa maksimal 60 hari');
  await setSetting('org_name', need(b.org_name, 'Nama organisasi', 80)); await setSetting('org_city', str(b.org_city, 80)); await setSetting('near_exp_days', nd); await setSetting('report_footer', str(b.report_footer, 120));
  for (const k of ['projects', 'volunteers', 'partners', 'portions', 'people', 'kg', 'co2e', 'rupiah', 'rupiah_idr']) {
    if (b['hist_' + k] === undefined) continue; const v = str(b['hist_' + k], 14);
    if (!/^[0-9][0-9.,]*\+?$/.test(v)) throw bad('Capaian historis hanya boleh berisi angka (contoh: 1.390, 542,9, atau 2000+)');
    await setSetting('hist_' + k, v);
  }
  if (b.hist_cutoff !== undefined) await setSetting('hist_cutoff', dateOnly(b.hist_cutoff, 'Tanggal batas rekap', true));
  for (const k of ['factor_co2e', 'factor_rupiah']) if (b[k] !== undefined) await setSetting(k, num(String(b[k]).replace(',', '.'), 'Faktor konversi', { min: 0 }));
  if (b.hist_period !== undefined) await setSetting('hist_period', str(b.hist_period, 80)); if (b.hist_title !== undefined) await setSetting('hist_title', str(b.hist_title, 80));
  await audit(req.user, 'UBAH', 'pengaturan', 'aplikasi', null, ip(req)); res.json(await getSettings());
});
api.get('/users', ADMIN, async (req, res) => res.json({ rows: await q("SELECT u.id,u.username,u.email,u.name,u.role,u.active,u.member_no,u.created_at,u.dir_label,COALESCE(u.dir_label, CASE WHEN EXISTS(SELECT 1 FROM org_members o WHERE o.member_no=u.member_no AND o.status='Aktif' AND o.org='Ruang Pangan' AND o.period LIKE 'Aksanara%') THEN 'Aktif' ELSE 'Alumni' END) label,(SELECT photo_formal FROM user_profiles WHERE user_id=u.id) photo FROM users u ORDER BY u.name") }));
const userEmail = async (v, id = 0) => {
  const e = str(v, 120).toLowerCase(); if (!e) return null;
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) throw bad('Format email tidak valid');
  if (await q1('SELECT 1 FROM users WHERE lower(email)=? AND id<>?', e, id)) throw new HttpError(409, 'Email sudah dipakai pengguna lain');
  return e;
};
/* Nomor ID anggota: diisi admin (atau otomatis dari registri resmi bila nama cocok); anggota tidak dapat mengubahnya sendiri */
const memberNo = async (v, id = 0, autoName = null) => {
  let m = str(v, 20).toUpperCase();
  if (!m && autoName) { const hit = MEM.matchName(autoName); m = hit ? hit.id : ''; if (m && await q1('SELECT 1 FROM users WHERE member_no=?', m)) m = ''; }
  if (!m) return null;
  if (!MEM.FORMAT.test(m)) throw bad('Format Nomor ID harus HDLRP diikuti 4 angka, mis. HDLRP2005');
  if (!(await q1('SELECT 1 FROM member_registry WHERE member_no=?', m))) throw bad('Nomor ID tidak ada dalam daftar anggota resmi');
  if (await q1('SELECT 1 FROM users WHERE member_no=? AND id<>?', m, id)) throw new HttpError(409, 'Nomor ID sudah dipakai pengguna lain');
  return m;
};
api.post('/users', ADMIN, idem, async (req, res) => {
  const b = req.body; const username = need(b.username, 'Username', 40).toLowerCase(); const email = await userEmail(b.email);
  if (!/^[a-z0-9._-]{3,40}$/.test(username)) throw bad('Username 3-40 karakter: huruf kecil, angka, titik, strip, garis bawah');
  const pw = String(b.password || '');
  if (!pw && !email) throw bad('Isi kata sandi, atau isi email agar pengguna dapat masuk dengan Google');
  if (pw && pw.length < 8) throw bad('Kata sandi minimal 8 karakter');
  if (await q1('SELECT 1 FROM users WHERE username=?', username)) throw new HttpError(409, 'Username sudah digunakan');
  // tanpa kata sandi → akun khusus login Google (hash acak, tidak dapat dipakai login sandi)
  const hash = bcrypt.hashSync(pw || crypto.randomBytes(24).toString('hex'), 10);
  const mno = await memberNo(b.member_no, 0, need(b.name, 'Nama', 100)); const id = Number((await run('INSERT INTO users(username,email,name,member_no,password_hash,role,must_change_password,created_at) VALUES(?,?,?,?,?,?,?,?)', username, email, need(b.name, 'Nama', 100), mno, hash, oneOf(b.role, KEWENANGAN, 'Kewenangan'), pw ? 1 : 0, nowStr())).lastInsertRowid);
  await audit(req.user, 'BUAT', 'pengguna', username, { role: b.role, email }, ip(req)); res.status(201).json({ id });
});
api.put('/users/:id', ADMIN, async (req, res) => {
  const u = await q1('SELECT * FROM users WHERE id=?', req.params.id); if (!u) throw new HttpError(404, 'Pengguna tidak ditemukan');
  const b = req.body; const role = oneOf(b.role, KEWENANGAN, 'Kewenangan'); const active = b.active ? 1 : 0; const email = await userEmail(b.email, u.id);
  if (u.id === req.user.id && (role !== 'admin' || !active)) throw bad('Anda tidak dapat menurunkan kewenangan atau menonaktifkan akun sendiri');
  await run('UPDATE users SET name=?, role=?, active=?, email=?, member_no=? WHERE id=?', need(b.name, 'Nama', 100), role, active, email, b.member_no === undefined ? u.member_no : await memberNo(b.member_no, u.id), u.id);
  if (b.dir_label !== undefined) { const lb = str(b.dir_label, 10); if (lb && !['Aktif', 'Alumni', 'Gagal'].includes(lb)) throw bad('Label harus Aktif, Alumni, atau Gagal'); await run('UPDATE users SET dir_label=? WHERE id=?', lb || null, u.id); }
  if (b.password) { if (String(b.password).length < 8) throw bad('Kata sandi minimal 8 karakter'); await run('UPDATE users SET password_hash=?, must_change_password=1 WHERE id=?', bcrypt.hashSync(b.password, 10), u.id); }
  await audit(req.user, 'UBAH', 'pengguna', u.username, { role, active, email, reset_password: !!b.password }, ip(req)); res.json({ id: u.id });
});
api.get('/audit', ADMIN, async (req, res) => {
  let w = 'WHERE 1=1'; const a = [];
  if (req.query.q) { const l = like(req.query.q); w += " AND (username LIKE ? ESCAPE '\\' OR entity_id LIKE ? ESCAPE '\\' OR detail LIKE ? ESCAPE '\\')"; a.push(l, l, l); }
  if (req.query.entity) { w += ' AND entity=?'; a.push(req.query.entity); }
  if (req.query.action) { w += ' AND action=?'; a.push(req.query.action); }
  if (/^\d{4}-\d{2}-\d{2}$/.test(req.query.from || '')) { w += ' AND substr(created_at,1,10)>=?'; a.push(req.query.from); }
  if (/^\d{4}-\d{2}-\d{2}$/.test(req.query.to || '')) { w += ' AND substr(created_at,1,10)<=?'; a.push(req.query.to); }
  res.json({ ...await page(req, 'SELECT *', `FROM audit_logs ${w}`, a, 'id DESC'), entities: (await q('SELECT DISTINCT entity FROM audit_logs WHERE entity IS NOT NULL ORDER BY 1')).map((r) => r.entity), actions: (await q('SELECT DISTINCT action FROM audit_logs ORDER BY 1')).map((r) => r.action) });
});

app.get('/login', async (req, res) => res.sendFile(path.join(__dirname, '..', 'public', 'index.html')));
app.use('/api', api);
app.use('/api', async (req, res) => res.status(404).json({ error: 'Endpoint tidak ditemukan' }));
app.use(express.static(path.join(__dirname, '..', 'public'), { extensions: ['html'], maxAge: 0 }));
app.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
  if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Format data tidak valid' });
  if (/constraint/i.test(err.message || '')) { console.error(err); return res.status(409).json({ error: 'Operasi ditolak karena melanggar aturan integritas data (mis. stok tidak boleh negatif atau data duplikat)' }); }
  console.error(err); res.status(500).json({ error: 'Terjadi kesalahan pada server' });
});

if (require.main === module) {
  const port = process.env.PORT || 3000;
  app.listen(port, () => console.log(`Ruang Pangan berjalan di http://localhost:${port}`));
}
module.exports = app;
