'use strict';
process.env.TZ = 'Asia/Jakarta';
const path = require('path');
const fs = require('fs');
const bcrypt = require('bcryptjs');
const { DatabaseSync } = require('node:sqlite');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const db = new DatabaseSync(process.env.DB_FILE || path.join(DATA_DIR, 'ruangpangan.db'));
db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');

db.exec(`
CREATE TABLE IF NOT EXISTS users(
  id INTEGER PRIMARY KEY, username TEXT UNIQUE NOT NULL, name TEXT NOT NULL,
  password_hash TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN ('admin','staff','viewer')),
  active INTEGER NOT NULL DEFAULT 1, must_change_password INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS counters(name TEXT PRIMARY KEY, val INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT);
CREATE TABLE IF NOT EXISTS partners(
  id INTEGER PRIMARY KEY, code TEXT UNIQUE NOT NULL, name TEXT NOT NULL, industry TEXT,
  contact_person TEXT, phone TEXT, email TEXT, address TEXT, city TEXT, start_date TEXT,
  status TEXT NOT NULL DEFAULT 'Aktif' CHECK(status IN ('Aktif','Nonaktif')), notes TEXT,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS beneficiaries(
  id INTEGER PRIMARY KEY, code TEXT UNIQUE NOT NULL, name TEXT NOT NULL, category TEXT NOT NULL,
  contact_person TEXT, phone TEXT, address TEXT, city TEXT, est_people INTEGER NOT NULL DEFAULT 0,
  verified_people INTEGER, reg_date TEXT,
  status TEXT NOT NULL DEFAULT 'Aktif' CHECK(status IN ('Aktif','Nonaktif')), notes TEXT,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS foods(
  id INTEGER PRIMARY KEY, code TEXT UNIQUE NOT NULL, name TEXT NOT NULL, category TEXT NOT NULL,
  default_unit TEXT NOT NULL DEFAULT 'kg', kg_per_unit REAL, storage TEXT, shelf_life TEXT,
  handling TEXT, notes TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS incoming(
  id INTEGER PRIMARY KEY, code TEXT UNIQUE NOT NULL, received_at TEXT NOT NULL,
  partner_id INTEGER NOT NULL REFERENCES partners(id), staff TEXT NOT NULL, photos TEXT,
  notes TEXT, status TEXT NOT NULL DEFAULT 'Selesai' CHECK(status IN ('Selesai','Dibatalkan')),
  void_reason TEXT, created_by INTEGER REFERENCES users(id), created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS incoming_items(
  id INTEGER PRIMARY KEY, incoming_id INTEGER NOT NULL REFERENCES incoming(id),
  food_id INTEGER NOT NULL REFERENCES foods(id), qty REAL NOT NULL CHECK(qty>0), unit TEXT NOT NULL,
  net_kg REAL, prod_date TEXT, exp_date TEXT, condition TEXT NOT NULL,
  inspection TEXT NOT NULL CHECK(inspection IN ('Lulus','Tidak Lulus','Menunggu')), notes TEXT);
CREATE TABLE IF NOT EXISTS batches(
  id INTEGER PRIMARY KEY, code TEXT UNIQUE NOT NULL, incoming_item_id INTEGER UNIQUE NOT NULL REFERENCES incoming_items(id),
  food_id INTEGER NOT NULL REFERENCES foods(id), partner_id INTEGER NOT NULL REFERENCES partners(id),
  received_at TEXT NOT NULL, exp_date TEXT, initial_qty REAL NOT NULL, distributed_qty REAL NOT NULL DEFAULT 0,
  adjusted_qty REAL NOT NULL DEFAULT 0, unit TEXT NOT NULL, kg_per_unit REAL,
  approved INTEGER NOT NULL DEFAULT 0, voided INTEGER NOT NULL DEFAULT 0,
  CHECK(distributed_qty>=0 AND adjusted_qty>=0 AND distributed_qty+adjusted_qty<=initial_qty+0.0005));
CREATE TABLE IF NOT EXISTS distributions(
  id INTEGER PRIMARY KEY, code TEXT UNIQUE NOT NULL, dist_at TEXT NOT NULL,
  beneficiary_id INTEGER NOT NULL REFERENCES beneficiaries(id), location TEXT NOT NULL, method TEXT NOT NULL,
  people_count INTEGER NOT NULL DEFAULT 0, staff TEXT NOT NULL, photos TEXT, receipt TEXT, notes TEXT,
  status TEXT NOT NULL DEFAULT 'Selesai' CHECK(status IN ('Selesai','Dibatalkan')), void_reason TEXT,
  created_by INTEGER REFERENCES users(id), created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS distribution_items(
  id INTEGER PRIMARY KEY, distribution_id INTEGER NOT NULL REFERENCES distributions(id),
  batch_id INTEGER NOT NULL REFERENCES batches(id), qty REAL NOT NULL CHECK(qty>0), unit TEXT NOT NULL, weight_kg REAL);
CREATE TABLE IF NOT EXISTS inventory_movements(
  id INTEGER PRIMARY KEY, batch_id INTEGER NOT NULL REFERENCES batches(id),
  type TEXT NOT NULL, qty REAL NOT NULL, ref_type TEXT, ref_id INTEGER, note TEXT,
  user_id INTEGER, username TEXT, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS inventory_adjustments(
  id INTEGER PRIMARY KEY, batch_id INTEGER NOT NULL REFERENCES batches(id),
  type TEXT NOT NULL, qty REAL NOT NULL, weight_kg REAL, reason TEXT NOT NULL,
  user_id INTEGER, username TEXT, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS audit_logs(
  id INTEGER PRIMARY KEY, user_id INTEGER, username TEXT, action TEXT NOT NULL,
  entity TEXT, entity_id TEXT, detail TEXT, ip TEXT, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS user_profiles(
  user_id INTEGER PRIMARY KEY REFERENCES users(id), data TEXT NOT NULL DEFAULT '{}', photo_formal TEXT, photo_ceremony TEXT, updated_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS idempotency(key TEXT PRIMARY KEY, status INTEGER, body TEXT, created_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS ix_batches_food ON batches(food_id);
CREATE INDEX IF NOT EXISTS ix_batches_exp ON batches(exp_date);
CREATE INDEX IF NOT EXISTS ix_incoming_date ON incoming(received_at);
CREATE INDEX IF NOT EXISTS ix_dist_date ON distributions(dist_at);
CREATE INDEX IF NOT EXISTS ix_mov_batch ON inventory_movements(batch_id);
CREATE INDEX IF NOT EXISTS ix_dist_items_batch ON distribution_items(batch_id);
CREATE INDEX IF NOT EXISTS ix_audit_date ON audit_logs(created_at);
`);

/* migrasi: kolom email untuk login Google */
if (!db.prepare('PRAGMA table_info(users)').all().some((c) => c.name === 'email')) db.exec('ALTER TABLE users ADD COLUMN email TEXT');
for (const [t, c, def] of [['partners', 'public_display', 'INTEGER NOT NULL DEFAULT 0'], ['partners', 'logo_url', 'TEXT']]) if (!db.prepare(`PRAGMA table_info(${t})`).all().some((x) => x.name === c)) db.exec(`ALTER TABLE ${t} ADD COLUMN ${c} ${def}`);
for (const t of ['incoming', 'distributions']) if (!db.prepare(`PRAGMA table_info(${t})`).all().some((c) => c.name === 'drive_url')) db.exec(`ALTER TABLE ${t} ADD COLUMN drive_url TEXT`);
if (!db.prepare('PRAGMA table_info(distributions)').all().some((c) => c.name === 'portions')) db.exec('ALTER TABLE distributions ADD COLUMN portions INTEGER');
db.exec('CREATE UNIQUE INDEX IF NOT EXISTS ux_users_email ON users(lower(email)) WHERE email IS NOT NULL');

/* ---------- time helpers (Asia/Jakarta) ---------- */
const fmtParts = (d) => {
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta', hourCycle: 'h23',
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' })
    .formatToParts(d).reduce((a, x) => (a[x.type] = x.value, a), {});
  return p;
};
const nowStr = () => { const p = fmtParts(new Date()); return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}`; };
const todayStr = () => nowStr().slice(0, 10);
const addDays = (ymd, n) => { const d = new Date(ymd + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

/* ---------- transactions ---------- */
function tx(fn) {
  db.exec('BEGIN IMMEDIATE');
  try { const r = fn(); db.exec('COMMIT'); return r; }
  catch (e) { try { db.exec('ROLLBACK'); } catch (_) {} throw e; }
}
const q = (sql, ...a) => db.prepare(sql).all(...a);
const q1 = (sql, ...a) => db.prepare(sql).get(...a);
const run = (sql, ...a) => db.prepare(sql).run(...a);

function nextCode(prefix, period = '') {
  const name = prefix + period;
  run('INSERT INTO counters(name,val) VALUES(?,1) ON CONFLICT(name) DO UPDATE SET val=val+1', name);
  const v = q1('SELECT val FROM counters WHERE name=?', name).val;
  return `${prefix}-${period ? period + '-' : ''}${String(v).padStart(4, '0')}`;
}

/* ---------- settings ---------- */
const DEFAULT_SETTINGS = { org_name: 'Ruang Pangan', org_city: 'Lampung, Indonesia', near_exp_days: '3',
  report_footer: 'Yayasan Harmoni Dampak Lestari Indonesia',
  // Rekap capaian historis resmi (diinput manual; terpisah dari data transaksi aplikasi)
  hist_period: 'September 2020 – Oktober 2026', hist_title: 'Dampak Ruang Pangan dalam 6 Tahun',
  hist_projects: '2000+', hist_volunteers: '1.390', hist_partners: '240', hist_portions: '40.800', hist_people: '27.700',
  hist_kg: '3.963', hist_co2e: '9.839', hist_rupiah: '542,9', hist_rupiah_idr: '542.935.000',
  // Rekap historis berlaku s.d. tanggal ini; transaksi aplikasi SESUDAH tanggal ini ditambahkan ke capaian kumulatif
  hist_cutoff: '2026-10-31',
  // Faktor konversi (dapat diubah admin). Nilai awal = rasio dari rekap historis: 9.839 kg CO2e / 3.963 kg dan Rp542,9 juta / 3.963 kg
  factor_co2e: '2.483', factor_rupiah: '136990' };
function getSettings() {
  const s = { ...DEFAULT_SETTINGS };
  for (const r of q('SELECT key,value FROM settings')) s[r.key] = r.value;
  return s;
}
function setSetting(k, v) { run('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value', k, String(v)); }

/* ---------- audit ---------- */
function audit(user, action, entity, entityId, detail, ip) {
  run('INSERT INTO audit_logs(user_id,username,action,entity,entity_id,detail,ip,created_at) VALUES(?,?,?,?,?,?,?,?)',
    user?.id ?? null, user?.username ?? null, action, entity ?? null, entityId != null ? String(entityId) : null,
    detail == null ? null : (typeof detail === 'string' ? detail : JSON.stringify(detail)), ip ?? null, nowStr());
}

/* ---------- seed ---------- */
const FOOD_SEED = [
  ['Nasi Kotak', 'Makanan Siap Santap', 'box', null, 'Suhu ruang, konsumsi < 6 jam', '6 jam', 'Periksa aroma dan tekstur sebelum dibagikan'],
  ['Roti Tawar', 'Roti dan Kue', 'pcs', 0.4, 'Suhu ruang, tempat kering', '3-5 hari', 'Pastikan tidak berjamur'],
  ['Roti Manis / Pastry', 'Roti dan Kue', 'pcs', 0.1, 'Suhu ruang, tempat kering', '1-3 hari', 'Pisahkan yang berisi krim'],
  ['Buah Segar Campur', 'Buah-buahan', 'kg', 1, 'Tempat sejuk, sirkulasi udara baik', '3-7 hari', 'Buang bagian busuk'],
  ['Sayur Segar Campur', 'Sayuran', 'kg', 1, 'Chiller 2-8°C', '2-4 hari', 'Cuci sebelum dibagikan'],
  ['Mi Instan', 'Makanan Kemasan', 'pack', 0.08, 'Suhu ruang, tempat kering', '6-12 bulan', 'Periksa kemasan tidak rusak'],
  ['Biskuit Kemasan', 'Camilan', 'pack', 0.1, 'Suhu ruang, tempat kering', '6-9 bulan', 'Periksa kemasan tidak sobek'],
  ['Air Mineral Kemasan', 'Minuman', 'liter', null, 'Suhu ruang, hindari sinar matahari', '12 bulan', ''],
  ['Susu UHT Kemasan', 'Minuman', 'pack', 0.25, 'Suhu ruang sebelum dibuka', '6 bulan', 'Periksa kemasan tidak menggembung'],
];
function seed() {
  if (!q1('SELECT COUNT(*) c FROM users').c) {
    const pw = process.env.ADMIN_PASSWORD || 'admin123';
    run('INSERT INTO users(username,name,password_hash,role,must_change_password,created_at) VALUES(?,?,?,?,?,?)',
      'admin', 'Administrator', bcrypt.hashSync(pw, 10), 'admin', process.env.ADMIN_PASSWORD ? 0 : 1, nowStr());
    console.log('Akun admin awal dibuat: admin /', process.env.ADMIN_PASSWORD ? '(dari ADMIN_PASSWORD)' : 'admin123 (wajib diganti saat login pertama)');
  }
  if (!q1('SELECT COUNT(*) c FROM foods').c) {
    const t = nowStr();
    for (const f of FOOD_SEED)
      run('INSERT INTO foods(code,name,category,default_unit,kg_per_unit,storage,shelf_life,handling,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)',
        nextCode('PGN'), f[0], f[1], f[2], f[3], f[4], f[5], f[6], t, t);
  }
}
seed();

module.exports = { db, q, q1, run, tx, nextCode, nowStr, todayStr, addDays, getSettings, setSetting, audit, DATA_DIR, UPLOAD_DIR };
