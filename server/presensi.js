'use strict';
/* Presensi: (1) Kesekretariatan = kunjungan sekret, sekali sehari, dicek GPS (radius dari titik Yayasan);
   (2) Aktivitas = koordinator menampilkan QR yang berganti tiap 8 detik, anggota memindai dari akunnya.
   Kunci dua arah: satu HP hanya untuk satu akun, dan satu akun hanya punya satu HP terdaftar. Perangkat dikenali lewat cookie/ID perangkat (rp_dev) dan dikunci ke akun pertama yang memakainya.
   IP dicatat sebagai bukti (bukan pemblokir: IP sekret/Wi-Fi dipakai bersama banyak orang). */
const express = require('express');
const crypto = require('crypto');
const { q, q1, run, tx, onInit, nextCode, nowStr, todayStr, addDays, getSettings, setSetting, audit } = require('./db');
const { HttpError, bad, str } = require('./logic');
const FR = require('./foodrescue');
const { GROUPS } = require('./kegiatan');
const { TIME_RE, reportOk, opensAt, presensiRoster } = require('./jam');

const DDL = [
  `CREATE TABLE IF NOT EXISTS presensi_sekret(id SERIAL PRIMARY KEY, code TEXT UNIQUE NOT NULL, user_id INTEGER NOT NULL REFERENCES users(id), member_no TEXT, name TEXT NOT NULL, tgl TEXT NOT NULL, jam TEXT NOT NULL, tujuan TEXT NOT NULL,
    lat DOUBLE PRECISION, lng DOUBLE PRECISION, jarak_m INTEGER, akurasi_m INTEGER, ip TEXT, device_id TEXT, created_at TEXT NOT NULL, UNIQUE(user_id, tgl))`,
  'CREATE INDEX IF NOT EXISTS ix_ps_tgl ON presensi_sekret(tgl)',
  `CREATE TABLE IF NOT EXISTS presensi_sesi(id SERIAL PRIMARY KEY, code TEXT UNIQUE NOT NULL, src TEXT NOT NULL, act_id INTEGER NOT NULL, act_code TEXT, title TEXT NOT NULL, act_date TEXT NOT NULL, patokan TEXT NOT NULL, secret TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'Buka', opened_by INTEGER REFERENCES users(id), created_at TEXT NOT NULL, updated_at TEXT NOT NULL, UNIQUE(src, act_id))`,
  `CREATE TABLE IF NOT EXISTS presensi_aktivitas(id SERIAL PRIMARY KEY, sesi_id INTEGER NOT NULL REFERENCES presensi_sesi(id) ON DELETE CASCADE, user_id INTEGER NOT NULL REFERENCES users(id), member_no TEXT, name TEXT NOT NULL,
    scan_at TEXT NOT NULL, status TEXT NOT NULL, via TEXT NOT NULL DEFAULT 'qr', ip TEXT, device_id TEXT, UNIQUE(sesi_id, user_id))`,
  `CREATE TABLE IF NOT EXISTS presensi_devices(id SERIAL PRIMARY KEY, device_id TEXT UNIQUE NOT NULL, user_id INTEGER NOT NULL REFERENCES users(id), ip TEXT, created_at TEXT NOT NULL, last_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS presensi_operators(id SERIAL PRIMARY KEY, src TEXT NOT NULL, act_id INTEGER NOT NULL, name TEXT NOT NULL, UNIQUE(src, act_id, name))`,
];
onInit(() => tx(async () => { for (const s of DDL) await run(s); }));

const SLOT_MS = 8000; // QR berganti tiap 8 detik
const KEY = { lat: 'presensi_sekret_lat', lng: 'presensi_sekret_lng', rad: 'presensi_sekret_radius_m' };
const DEFAULT_RADIUS = 2000;

const cookieOf = (req, n) => (req.headers.cookie || '').split(';').map((s) => s.trim().split('=')).find((p) => p[0] === n)?.[1];
function deviceOf(req, res) { // ID perangkat: cookie HttpOnly (utama) atau header dari localStorage (cadangan)
  let d = cookieOf(req, 'rp_dev') || str(req.headers['x-device-id'], 64);
  if (!/^[A-Za-z0-9-]{16,64}$/.test(d || '')) d = crypto.randomUUID();
  if (cookieOf(req, 'rp_dev') !== d) res.append('Set-Cookie', `rp_dev=${d}; HttpOnly; SameSite=Strict; Path=/; Max-Age=63072000${req.secure ? '; Secure' : ''}`);
  return d;
}
async function bindDevice(deviceId, user, ip) { // satu HP = satu akun
  const t = nowStr();
  let row = await q1('SELECT id,user_id FROM presensi_devices WHERE device_id=?', deviceId);
  if (!row && await q1('SELECT 1 FROM presensi_devices WHERE user_id=?', user.id)) // satu akun = satu HP terdaftar
    throw new HttpError(403, 'Akun Anda sudah memiliki HP terdaftar untuk presensi. Gunakan HP dan browser yang sama seperti presensi sebelumnya. Jika ganti HP atau browser, minta admin melepas perangkat lama di Pengaturan › Presensi.');
  if (!row) { await run('INSERT INTO presensi_devices(device_id,user_id,ip,created_at,last_at) VALUES(?,?,?,?,?) ON CONFLICT(device_id) DO NOTHING', deviceId, user.id, ip || null, t, t); row = await q1('SELECT id,user_id FROM presensi_devices WHERE device_id=?', deviceId); }
  if (row.user_id !== user.id) {
    const o = await q1('SELECT name FROM users WHERE id=?', row.user_id);
    throw new HttpError(403, `Perangkat ini sudah terdaftar untuk presensi atas nama ${o?.name || 'anggota lain'}. Satu HP hanya boleh dipakai satu akun. Hubungi admin bila ini keliru.`);
  }
  await run('UPDATE presensi_devices SET last_at=?, ip=? WHERE id=?', t, ip || null, row.id);
}

const toRad = (x) => (x * Math.PI) / 180;
const haversine = (la1, lo1, la2, lo2) => { const R = 6371000, dLa = toRad(la2 - la1), dLo = toRad(lo2 - lo1); const a = Math.sin(dLa / 2) ** 2 + Math.cos(toRad(la1)) * Math.cos(toRad(la2)) * Math.sin(dLo / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(a)); };
const km = (m) => (m >= 1000 ? (m / 1000).toFixed(1).replace('.', ',') + ' km' : Math.round(m) + ' m');
const numIn = (v, label, min, max) => { const n = Number(v); if (v === '' || v == null || !Number.isFinite(n) || n < min || n > max) throw bad(`${label} tidak valid`); return n; };

async function sekretConfig() {
  const s = await getSettings(); const lat = Number(s[KEY.lat]), lng = Number(s[KEY.lng]);
  return { configured: !!(s[KEY.lat] && s[KEY.lng]) && Number.isFinite(lat) && Number.isFinite(lng), lat, lng, radius_m: Number(s[KEY.rad]) || DEFAULT_RADIUS };
}

/* ---------- aktivitas: sumber (kg = Kegiatan umum, fr = Food Rescue/Food Drive) ---------- */
const SRC = ['kg', 'fr'];
/* Pengaturan admin: berapa menit sebelum jam patokan QR presensi boleh dibuka, per jenis aktivitas (settings: presensi_buka_<kunci>; kosong = bawaan 30). */
const BUKA_FR = [['fr_rescue', 'Food Rescue', 'Food'], ['fr_terima', 'Food Drive – Terima dan Pilah', 'Food'], ['fr_distribusi', 'Food Drive – Distribusi', 'Food']];
const rumpunOf = (g) => (/^sust_/.test(g) ? 'Sustainability' : /^kemitraan_/.test(g) ? 'Kemitraan' : /^pendanaan_/.test(g) ? 'Pendanaan' : /^event_/.test(g) ? 'Event' : 'Umum');
const BUKA_RP = [['rp_kepanitiaan', 'Rapat dan Diskusi – Kepanitiaan', 'Routine'], ['rp_rutin', 'Rapat dan Diskusi – Rutin', 'Routine'], ['rp_lain', 'Rapat dan Diskusi – Lain-lain', 'Routine']]; // bawaan 0 menit (mulai tepat jam patokan); dibaca server/rapat.js
const bukaItems = () => [...BUKA_FR, ...Object.entries(GROUPS).map(([g, v]) => ['kg_' + g, v[0], rumpunOf(g)]), ...BUKA_RP];
const BUKA_BAWAAN = () => Number(process.env.QR_OPEN_MENIT) || 30;
async function bukaMenit(kunci) { const v = (await getSettings())['presensi_buka_' + kunci]; return v === undefined || v === '' || !Number.isInteger(Number(v)) ? BUKA_BAWAAN() : Number(v); }
const bukaConfig = async () => { const st = await getSettings(); return bukaItems().map(([kunci, label, rumpun]) => { const v = st['presensi_buka_' + kunci]; return { kunci, label, rumpun, bawaan: kunci.startsWith('rp_') ? 0 : BUKA_BAWAAN(), menit: v === undefined || v === '' ? null : Number(v) }; }); };

async function actInfo(src, id) {
  if (!SRC.includes(src) || !/^\d+$/.test(String(id))) throw new HttpError(404, 'Aktivitas tidak ditemukan');
  const a = src === 'kg'
    ? await q1('SELECT id,code,grp,title,act_date,start_time,coordinator,status FROM kg_activities WHERE id=?', id)
    : await q1('SELECT g.id,g.code,g.kind,g.agenda_date act_date,g.start_time,g.coordinator,g.status,p.name title FROM fr_agendas g JOIN fr_projects p ON p.id=g.project_id WHERE g.id=?', id);
  if (!a) throw new HttpError(404, 'Aktivitas tidak ditemukan');
  const KIND = { rescue: 'Food Rescue', terima: 'Food Drive – Terima dan Pilah', distribusi: 'Food Drive – Distribusi' };
  return { src, id: a.id, code: a.code, title: a.title, date: a.act_date, start: a.start_time || null, coordinator: a.coordinator, status: a.status, kunci: src === 'kg' ? 'kg_' + a.grp : 'fr_' + (a.kind || 'rescue'), label: src === 'kg' ? GROUPS[a.grp]?.[0] || 'Kegiatan' : KIND[a.kind] || 'Food Rescue' };
}
/* pemegang QR: koordinator, Vice President department koordinator (cadangan), admin, dan nama tambahan yang ditetapkan admin per aktivitas */
async function canOperate(user, act, al) {
  if (user.role === 'admin') return true;
  al = al || await FR.aliases(user);
  if (al.has(act.coordinator)) return true;
  const vps = await q(`SELECT v.name, v.member_no FROM org_members c JOIN org_members v ON v.division=c.division AND v.org='Ruang Pangan' AND v.position='Vice President' AND v.status='Aktif' AND v.period LIKE 'Aksanara%'
    WHERE c.name=? AND c.org='Ruang Pangan' AND c.status='Aktif' AND c.period LIKE 'Aksanara%' AND c.division IS NOT NULL`, act.coordinator);
  if (vps.some((v) => al.has(v.name) || (user.member_no && v.member_no === user.member_no))) return true;
  return (await q('SELECT name FROM presensi_operators WHERE src=? AND act_id=?', act.src, act.id)).some((o) => al.has(o.name));
}
/* pengganti: bila koordinator berhalangan, anggota mana pun (bukan alumni) dapat membuka QR setelah konfirmasi; yang membuka dapat menampilkan dan menutupnya */
async function canRun(user, act, al) { if (await canOperate(user, act, al)) return true; const s = await sesiOf(act.src, act.id); return !!s && s.opened_by === user.id; }
const sesiOf = (src, id) => q1('SELECT * FROM presensi_sesi WHERE src=? AND act_id=?', src, id);
const statusFor = (sesi, scanAt) => (scanAt.slice(0, 16) <= sesi.patokan.slice(0, 16) ? 'Tepat Waktu' : 'Terlambat');

/* token QR: RP1.<sesi>.<slot>.<hmac>; slot = detik/8. Berlaku slot sekarang dan 2 slot sebelumnya (tangkapan layar tidak berguna) */
const slotNow = () => Math.floor(Date.now() / SLOT_MS);
const sign = (sesi, slot) => crypto.createHmac('sha256', sesi.secret).update(`${sesi.id}.${slot}`).digest('base64url').slice(0, 20);
const makeToken = (sesi, slot = slotNow()) => `RP1.${sesi.id}.${slot}.${sign(sesi, slot)}`;
async function readToken(token) {
  const p = String(token || '').split('.'); if (p.length !== 4 || p[0] !== 'RP1' || !/^\d+$/.test(p[1]) || !/^\d+$/.test(p[2])) throw bad('QR tidak dikenali');
  const sesi = await q1('SELECT * FROM presensi_sesi WHERE id=?', p[1]); if (!sesi) throw bad('QR tidak dikenali');
  const a = Buffer.from(p[3]), b = Buffer.from(sign(sesi, Number(p[2])));
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) throw bad('QR tidak dikenali');
  const diff = slotNow() - Number(p[2]); if (diff < -1 || diff > 2) throw bad('QR sudah kedaluwarsa. Pindai ulang QR yang sedang tampil di layar koordinator.');
  return sesi;
}

/* perbandingan: yang ditugaskan langsung / menjawab Hadir (konfirmatif) / terlapor hadir, dibandingkan dengan presensi yang tercatat */
const normN = (n) => String(n || '').toLowerCase().replace(/\s+/g, ' ').trim();
async function banding(src, id) {
  const act = await actInfo(src, id); const sesi = await sesiOf(act.src, act.id);
  const orgs = await q('SELECT name,member_no,org,period,status FROM org_members WHERE member_no IS NOT NULL'); const nameNo = new Map(orgs.map((o) => [normN(o.name), o.member_no])); const noName = new Map();
  for (const o of orgs) if (o.org === 'Ruang Pangan' && String(o.period || '').startsWith('Aksanara') && o.status === 'Aktif') noName.set(o.member_no, o.name);
  const accounts = new Set((await q('SELECT member_no FROM users WHERE active=1 AND member_no IS NOT NULL')).map((u) => u.member_no));
  let mode, coord, assigned = [], reported = null, resp = [];
  if (act.src === 'kg') { const a = await q1('SELECT mode,coordinator,members,status FROM kg_activities WHERE id=?', act.id); mode = a.mode; coord = a.coordinator; assigned = JSON.parse(a.members || '[]'); if (a.status === 'Selesai') reported = (await q('SELECT name FROM kg_participants WHERE activity_id=? AND hadir=1', act.id)).map((x) => x.name); }
  else { const a = await q1('SELECT mode,coordinator,heroes,status,activity_id FROM fr_agendas WHERE id=?', act.id); mode = a.mode; coord = a.coordinator; assigned = JSON.parse(a.heroes || '[]'); if (a.status === 'Selesai' && a.activity_id) reported = (await q('SELECT name FROM fr_participants WHERE activity_id=? AND actual_role IS NOT NULL', a.activity_id)).map((x) => x.name); }
  if (mode === 'konfirmatif') resp = (await q("SELECT name FROM ag_responses WHERE src=? AND agenda_id=? AND answer='Hadir'", act.src, act.id)).map((x) => x.name);
  const pres = new Map((sesi ? await q('SELECT id,member_no,scan_at,status FROM presensi_aktivitas WHERE sesi_id=?', sesi.id) : []).map((x) => [x.member_no, x]));
  const out = new Map(); const add = (name, label) => { const no = nameNo.get(normN(name)); if (!no) return; if (!out.has(no)) out.set(no, { member_no: no, name: noName.get(no) || name, sumber: [] }); const e = out.get(no); if (!e.sumber.includes(label)) e.sumber.push(label); };
  add(coord, 'Koordinator'); if (mode === 'konfirmatif') resp.forEach((n) => add(n, 'Konfirmasi Hadir')); else assigned.forEach((n) => add(n, 'Ditugaskan langsung')); (reported || []).forEach((n) => add(n, 'Terlapor hadir'));
  const repNos = new Set((reported || []).map((n) => nameNo.get(normN(n))));
  const rows = [...out.values()].map((e) => { const p = pres.get(e.member_no); return { ...e, laporan: reported ? (repNos.has(e.member_no) ? 'Hadir' : 'Tidak hadir') : null, presensi: p ? { id: p.id, status: p.status, jam: p.scan_at.slice(11, 16) } : null, akun: accounts.has(e.member_no) }; })
    .sort((a, b) => (a.presensi ? 1 : 0) - (b.presensi ? 1 : 0) || a.name.localeCompare(b.name, 'id'));
  return { act, mode, rows, belum: rows.filter((x) => !x.presensi).length };
}
const hadirRows = (sesiId) => q('SELECT name,member_no,scan_at,status,via FROM presensi_aktivitas WHERE sesi_id=? ORDER BY scan_at,id', sesiId);
const shape = (r) => ({ name: r.name, member_no: r.member_no, jam: r.scan_at.slice(11, 16), status: r.status, via: r.via });

module.exports = function presensiRouter({ ADMIN, idem }) {
  const r = express.Router();
  const NOT_ALUMNI = (req, res, next) => (req.user.role === 'alumni' ? res.status(403).json({ error: 'Presensi hanya untuk anggota Ruang Pangan dan Yayasan' }) : next());
  const VIEW_ALL = (req, res, next) => (['admin', 'executive'].includes(req.user.role) ? next() : res.status(403).json({ error: 'Hanya admin dan executive yang dapat melihat rekap presensi' }));
  r.use('/presensi', NOT_ALUMNI);

  /* ID perangkat: klien menyimpan salinannya di localStorage */
  r.get('/presensi/device', async (req, res) => res.json({ device_id: deviceOf(req, res) }));

  /* ===== Kesekretariatan ===== */
  r.get('/presensi/sekret', async (req, res) => {
    const c = await sekretConfig(); const today = todayStr();
    const riwayat = await q('SELECT code,tgl,jam,tujuan,jarak_m FROM presensi_sekret WHERE user_id=? ORDER BY tgl DESC LIMIT 30', req.user.id);
    res.json({ configured: c.configured, radius_m: c.radius_m, hari_ini: riwayat.find((x) => x.tgl === today) || null, riwayat, can_all: ['admin', 'executive'].includes(req.user.role), device_id: deviceOf(req, res) });
  });
  r.post('/presensi/sekret', idem, async (req, res) => {
    const c = await sekretConfig(); if (!c.configured) throw bad('Lokasi sekretariat belum diatur oleh admin (Pengaturan › Presensi)');
    const tujuan = str(req.body.tujuan, 120); if (!tujuan || tujuan.length < 3) throw bad('Tujuan kehadiran wajib diisi (minimal 3 karakter)');
    const lat = numIn(req.body.lat, 'Lokasi (lintang)', -90, 90), lng = numIn(req.body.lng, 'Lokasi (bujur)', -180, 180);
    const akurasi = req.body.akurasi == null || req.body.akurasi === '' ? null : Math.round(numIn(req.body.akurasi, 'Akurasi GPS', 0, 1e6));
    const jarak = Math.round(haversine(lat, lng, c.lat, c.lng));
    if (jarak > c.radius_m) throw new HttpError(403, `Anda berada ${km(jarak)} dari sekretariat. Presensi hanya bisa dilakukan dalam radius ${km(c.radius_m)}.`);
    const dev = deviceOf(req, res); const t = nowStr(); const tgl = t.slice(0, 10);
    const out = await tx(async () => {
      await bindDevice(dev, req.user, req.ip);
      const ada = await q1('SELECT jam FROM presensi_sekret WHERE user_id=? AND tgl=?', req.user.id, tgl); if (ada) throw bad(`Anda sudah presensi sekretariat hari ini pukul ${ada.jam}. Presensi hanya sekali per hari.`);
      const code = await nextCode('PSK', tgl.slice(0, 4));
      await run('INSERT INTO presensi_sekret(code,user_id,member_no,name,tgl,jam,tujuan,lat,lng,jarak_m,akurasi_m,ip,device_id,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)', code, req.user.id, req.user.member_no || null, req.user.name, tgl, t.slice(11, 16), tujuan, lat, lng, jarak, akurasi, req.ip || null, dev, t);
      return { code, tgl, jam: t.slice(11, 16), nama: req.user.name, member_no: req.user.member_no || null, tujuan, jarak_m: jarak };
    });
    await audit(req.user, 'PRESENSI_SEKRET', 'presensi', out.code, `${out.tgl} ${out.jam} · ${tujuan}`, req.ip);
    res.status(201).json(out);
  });
  r.get('/presensi/sekret/semua', VIEW_ALL, async (req, res) => {
    const from = /^\d{4}-\d{2}-\d{2}$/.test(req.query.from || '') ? req.query.from : addDays(todayStr(), -30), to = /^\d{4}-\d{2}-\d{2}$/.test(req.query.to || '') ? req.query.to : todayStr();
    res.json({ from, to, rows: await q('SELECT code,tgl,jam,name,member_no,tujuan,jarak_m FROM presensi_sekret WHERE tgl>=? AND tgl<=? ORDER BY tgl DESC, jam DESC LIMIT 1000', from, to) });
  });

  /* ===== Riwayat gabungan (aktivitas + kesekretariatan): milik semua orang, dapat dilihat semua anggota ===== */
  r.get('/presensi/riwayat', async (req, res) => {
    const ok = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v || ''); const from = ok(req.query.from) ? req.query.from : addDays(todayStr(), -30), to = ok(req.query.to) ? req.query.to : todayStr();
    const like = req.query.q ? '%' + String(req.query.q).replace(/[\\%_]/g, (m) => '\\' + m) + '%' : null;
    const sk = await q(`SELECT code,tgl,jam,name,member_no,tujuan FROM presensi_sekret WHERE tgl>=? AND tgl<=? ${like ? "AND (name LIKE ? ESCAPE '\\' OR tujuan LIKE ? ESCAPE '\\')" : ''} ORDER BY tgl DESC, jam DESC LIMIT 500`, from, to, ...(like ? [like, like] : []));
    const ak = await q(`SELECT a.name,a.member_no,a.scan_at,a.status,a.via,s.src,s.act_id,s.title,s.act_date,s.act_code FROM presensi_aktivitas a JOIN presensi_sesi s ON s.id=a.sesi_id WHERE s.act_date>=? AND s.act_date<=? ${like ? "AND (a.name LIKE ? ESCAPE '\\' OR s.title LIKE ? ESCAPE '\\')" : ''} ORDER BY s.act_date DESC, a.scan_at DESC LIMIT 500`, from, to, ...(like ? [like, like] : []));
    const grp = new Map(); for (const x of ak) { const k = x.act_code + '|' + x.act_date + '|' + x.title; if (!grp.has(k)) grp.set(k, { src: x.src, act_id: x.act_id, title: x.title, act_date: x.act_date, act_code: x.act_code, orang: [] }); grp.get(k).orang.push({ name: x.name, member_no: x.member_no, scan_at: x.scan_at, status: x.status, via: x.via }); } // satu baris per aktivitas
    res.json({ from, to, sekret: sk, aktivitas: [...grp.values()].map((g) => ({ ...g, hadir: g.orang.length })) });
  });

  /* ===== Aktivitas ===== */
  async function windowActs() { // aktivitas terbuka (belum dilaporkan) mulai kemarin sampai 14 hari ke depan
    const a = addDays(todayStr(), -1), b = addDays(todayStr(), 14);
    const kg = await q("SELECT id FROM kg_activities WHERE status='Direncanakan' AND act_date>=? AND act_date<=? ORDER BY act_date,id", a, b);
    const fr = await q("SELECT id FROM fr_agendas WHERE status='Direncanakan' AND agenda_date>=? AND agenda_date<=? ORDER BY agenda_date,id", a, b);
    const all = [...await Promise.all(kg.map((x) => actInfo('kg', x.id))), ...await Promise.all(fr.map((x) => actInfo('fr', x.id)))];
    return all.sort((x, y) => x.date.localeCompare(y.date) || x.title.localeCompare(y.title));
  }
  r.get('/presensi/aktivitas', async (req, res) => {
    const al = await FR.aliases(req.user); const today = todayStr(); const rows = [];
    for (const a of await windowActs()) {
      const s = await sesiOf(a.src, a.id); const mine = s ? await q1('SELECT scan_at,status FROM presensi_aktivitas WHERE sesi_id=? AND user_id=?', s.id, req.user.id) : null;
      rows.push({ ...a, hari_ini: a.date === today, can_operate: await canOperate(req.user, a, al), pengganti: !(await canOperate(req.user, a, al)), can_run: await canRun(req.user, a, al),
        sesi: s ? { code: s.code, patokan: s.patokan.slice(11, 16), status: s.status, hadir: (await q1('SELECT COUNT(*) c FROM presensi_aktivitas WHERE sesi_id=?', s.id)).c } : null, mine: mine ? { jam: mine.scan_at.slice(11, 16), status: mine.status } : null });
    }
    res.json({ rows, today, device_id: deviceOf(req, res) });
  });
  /* operator: buka QR. Jam patokan = jam yang ditetapkan saat aktivitas dibuat (tidak dapat diubah koordinator).
     Membuka QR mencatat presensi pembuka (koordinator, VP cadangan): Tepat Waktu bila sampai jam patokan, Terlambat sesudahnya. QR dapat dibuka kapan saja pada hari pelaksanaan. */
  r.post('/presensi/aktivitas/:src/:id/sesi', idem, async (req, res) => {
    const act = await actInfo(req.params.src, req.params.id); const pengganti = !(await canOperate(req.user, act)); const ada = await sesiOf(act.src, act.id);
    if (pengganti && ada && ada.opened_by !== req.user.id) throw bad('Presensi aktivitas ini sudah dibuka. Silakan memindai QR yang ditampilkan.');
    if (pengganti && req.body?.confirm_pengganti !== true) throw bad('Konfirmasi dulu bahwa koordinator berhalangan hadir dan Anda yang membuka presensi.');
    if (act.status !== 'Direncanakan') throw bad('Aktivitas ini sudah dilaporkan');
    if (act.date !== todayStr()) throw bad('Presensi hanya dapat dibuka pada hari pelaksanaan aktivitas');
    if (!act.start || !TIME_RE.test(act.start)) throw bad('Jam patokan aktivitas belum diisi. Minta admin atau pembuat aktivitas mengisinya lewat Ubah aktivitas.');
    const mb = await bukaMenit(act.kunci), oat = opensAt(act.start, mb);
    if (nowStr().slice(0, 16) < `${act.date}T${oat}`) throw bad(`QR presensi baru dapat dibuka mulai pukul ${oat} (${mb} menit sebelum jam patokan ${act.start})`);
    const patokan = `${act.date}T${act.start}:00`;
    const out = await tx(async () => {
      let s = await sesiOf(act.src, act.id); const t = nowStr();
      if (!s) { await run('INSERT INTO presensi_sesi(code,src,act_id,act_code,title,act_date,patokan,secret,status,opened_by,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)', await nextCode('PSA', act.date.slice(0, 4)), act.src, act.id, act.code, act.title, act.date, patokan, crypto.randomBytes(24).toString('hex'), 'Buka', req.user.id, t, t); }
      else await run("UPDATE presensi_sesi SET patokan=?, status='Buka', updated_at=? WHERE id=?", patokan, t, s.id); // patokan mengikuti kartu aktivitas
      return sesiOf(act.src, act.id);
    });
    let hadir = null; // presensi pembuka (admin tidak ikut dicatat kehadirannya)
    if (req.user.role !== 'admin' && !(await q1('SELECT 1 x FROM presensi_aktivitas WHERE sesi_id=? AND user_id=?', out.id, req.user.id))) hadir = await record(req, res, out, 'buka');
    await audit(req.user, 'PRESENSI_BUKA', 'presensi', out.code, `${act.code} · ${act.title} · patokan ${act.start}${pengganti ? ' · dibuka oleh pengganti (bukan koordinator/VP)' : ''}`, req.ip);
    res.json({ code: out.code, patokan: act.start, status: out.status, hadir });
  });
  /* status tombol di detail aktivitas: Buka QR Presensi (30 menit sebelum jam patokan) dan syarat Lapor */
  r.get('/presensi/aktivitas/:src/:id/status', async (req, res) => {
    const act = await actInfo(req.params.src, req.params.id); const s = await sesiOf(act.src, act.id);
    const mine = s ? !!(await q1('SELECT 1 x FROM presensi_aktivitas WHERE sesi_id=? AND user_id=?', s.id, req.user.id)) : false; const ok = !!act.start && TIME_RE.test(act.start); const oa = ok ? opensAt(act.start, await bukaMenit(act.kunci)) : null;
    res.json({ src: act.src, id: act.id, title: act.title, label: act.label, code: act.code, date: act.date, start: ok ? act.start : null, can_operate: await canRun(req.user, act) || !s, pengganti: !(await canOperate(req.user, act)), opens_at: oa, can_open: ok && act.status === 'Direncanakan' && act.date === todayStr() && nowStr().slice(0, 16) >= `${act.date}T${oa}`, opened: !!s, mine, lapor_ok: await reportOk(req.user, act.src, act.id), can_grant: (await require('./akses').canAdd(req.user, 'izin_lapor')) && act.status === 'Direncanakan' && act.date < todayStr() && !s && !(await q1(act.src === 'kg' ? 'SELECT 1 x FROM kg_activities WHERE id=? AND lapor_tanpa_presensi=1' : 'SELECT 1 x FROM fr_agendas WHERE id=? AND lapor_tanpa_presensi=1', act.id)) });
  });
  /* daftar hadir laporan (dari presensi) untuk form laporan; wajib=false berarti isian manual (aktivitas lama / backdate / izin lapor tanpa presensi / Memori dan Perayaan) */
  r.get('/presensi/aktivitas/:src/:id/roster', async (req, res) => { const act = await actInfo(req.params.src, req.params.id); const x = await presensiRoster(act.src, act.id); res.json({ wajib: x.wajib, rows: x.rows }); });
  /* admin: izinkan lapor tanpa presensi untuk aktivitas yang terlewat (tanggal sudah lewat, QR tidak pernah dibuka); alasan wajib */
  r.post('/presensi/admin/izin-lapor/:src/:id', async (req, res) => {
    if (!(await require('./akses').canAdd(req.user, 'izin_lapor'))) throw new HttpError(403, 'Anda belum diberi akses untuk mengizinkan lapor tanpa presensi (Pengaturan › Otorisasi Menu)');
    const act = await actInfo(req.params.src, req.params.id); const alasan = str(req.body.alasan, 300); if (!alasan) throw bad('Alasan wajib diisi');
    if (act.status !== 'Direncanakan') throw bad('Aktivitas ini sudah dilaporkan');
    if (act.date >= todayStr()) throw bad('Izin hanya untuk aktivitas yang tanggalnya sudah lewat; untuk hari ini gunakan QR presensi'); if (await sesiOf(act.src, act.id)) throw bad('QR presensi aktivitas ini sudah pernah dibuka');
    await run(act.src === 'kg' ? 'UPDATE kg_activities SET lapor_tanpa_presensi=1, lapor_izin_alasan=?, updated_at=? WHERE id=?' : 'UPDATE fr_agendas SET lapor_tanpa_presensi=1, lapor_izin_alasan=?, updated_at=? WHERE id=?', alasan, nowStr(), act.id);
    await audit(req.user, 'IZIN_LAPOR_TANPA_PRESENSI', 'presensi', `${act.src}:${act.id}`, `${act.code} · ${act.title} · ${alasan}`, req.ip); res.json({ ok: true });
  });
  /* operator: QR terkini + daftar hadir (dipanggil klien tiap 8 detik) */
  r.get('/presensi/aktivitas/:src/:id/qr', async (req, res) => {
    const act = await actInfo(req.params.src, req.params.id); if (!(await canRun(req.user, act))) throw new HttpError(403, 'Hanya koordinator aktivitas, Vice President-nya, admin, atau pengganti yang membukanya yang dapat menampilkan QR');
    const s = await sesiOf(act.src, act.id); if (!s) throw bad('Atur jam patokan terlebih dulu');
    const hadir = (await hadirRows(s.id)).map(shape);
    res.json({ token: s.status === 'Buka' ? makeToken(s) : null, ms_next: SLOT_MS - (Date.now() % SLOT_MS), status: s.status, code: s.code, patokan: s.patokan.slice(11, 16), act: { title: act.title, code: act.code, date: act.date }, hadir });
  });
  r.post('/presensi/aktivitas/:src/:id/tutup', async (req, res) => {
    const act = await actInfo(req.params.src, req.params.id); if (!(await canRun(req.user, act))) throw new HttpError(403, 'Hanya koordinator aktivitas, Vice President-nya, admin, atau pengganti yang membukanya yang dapat menutup presensi');
    const s = await sesiOf(act.src, act.id); if (!s) throw bad('Presensi belum dibuka');
    await run("UPDATE presensi_sesi SET status=?, updated_at=? WHERE id=?", req.body.buka ? 'Buka' : 'Tutup', nowStr(), s.id);
    await audit(req.user, req.body.buka ? 'PRESENSI_BUKA_LAGI' : 'PRESENSI_TUTUP', 'presensi', s.code, act.title, req.ip); res.json({ ok: true });
  });
  r.get('/presensi/aktivitas/:src/:id/hadir', async (req, res) => {
    const act = await actInfo(req.params.src, req.params.id); if (!(await canRun(req.user, act)) && !['admin', 'executive'].includes(req.user.role)) throw new HttpError(403, 'Tidak memiliki izin');
    const s = await sesiOf(act.src, act.id); res.json({ act, sesi: s ? { code: s.code, patokan: s.patokan.slice(11, 16), status: s.status } : null, rows: s ? (await hadirRows(s.id)).map(shape) : [] });
  });

  async function record(req, res, s, via) {
    if (s.act_date !== todayStr()) throw bad('Sesi presensi ini sudah berakhir');
    const dev = deviceOf(req, res);
    return tx(async () => {
      await bindDevice(dev, req.user, req.ip);
      const ada = await q1('SELECT scan_at,status FROM presensi_aktivitas WHERE sesi_id=? AND user_id=?', s.id, req.user.id); if (ada) throw bad(`Anda sudah presensi pukul ${ada.scan_at.slice(11, 16)} (${ada.status})`);
      const t = nowStr(); const st = statusFor(s, t);
      await run('INSERT INTO presensi_aktivitas(sesi_id,user_id,member_no,name,scan_at,status,via,ip,device_id) VALUES(?,?,?,?,?,?,?,?,?)', s.id, req.user.id, req.user.member_no || null, req.user.name, t, st, via, req.ip || null, dev);
      await audit(req.user, 'PRESENSI_AKTIVITAS', 'presensi', s.code, `${s.act_code} · ${s.title} · ${t.slice(11, 16)} ${st}`, req.ip);
      return { ok: true, jam: t.slice(11, 16), status: st, title: s.title, act_code: s.act_code, nama: req.user.name, member_no: req.user.member_no || null };
    });
  }
  /* anggota: pindai QR */
  r.post('/presensi/scan', async (req, res) => {
    const s = await readToken(req.body.token); if (s.status !== 'Buka') throw bad('Presensi untuk aktivitas ini sudah ditutup');
    res.json(await record(req, res, s, 'qr'));
  });

  /* ===== Admin: koreksi presensi aktivitas (ubah status, tambah, hapus). Alasan wajib dan tercatat di jejak audit; poin IMPACTS ikut berubah. ===== */
  const alasanOf = (req) => { const a = str(req.body.alasan, 300); if (!a) throw bad('Alasan koreksi wajib diisi'); return a; };
  const statusOf = (v) => { if (!['Tepat Waktu', 'Terlambat'].includes(v)) throw bad('Status harus Tepat Waktu atau Terlambat'); return v; };
  r.get('/presensi/admin/koreksi/:src/:id', ADMIN, async (req, res) => {
    const act = await actInfo(req.params.src, req.params.id); const s = await sesiOf(act.src, act.id);
    const rows = s ? await q('SELECT id,name,member_no,scan_at,status,via FROM presensi_aktivitas WHERE sesi_id=? ORDER BY scan_at,id', s.id) : [];
    const done = new Set(rows.map((x) => x.member_no)); const anggota = []; const seen = new Set();
    for (const m of await q("SELECT o.name,o.member_no FROM org_members o JOIN users u ON u.member_no=o.member_no AND u.active=1 WHERE o.org='Ruang Pangan' AND o.period LIKE 'Aksanara%' AND o.status='Aktif' ORDER BY o.sort_no,o.id")) if (!seen.has(m.member_no)) { seen.add(m.member_no); if (!done.has(m.member_no)) anggota.push(m); }
    const bd = await banding(act.src, act.id);
    res.json({ banding: bd.rows, mode: bd.mode, belum: bd.belum, act, sesi: s ? { patokan: s.patokan.slice(11, 16), status: s.status } : null, rows: rows.map((x) => ({ id: x.id, name: x.name, member_no: x.member_no, jam: x.scan_at.slice(11, 16), status: x.status, via: x.via })), anggota });
  });
  r.post('/presensi/admin/koreksi/:src/:id', ADMIN, async (req, res) => {
    const act = await actInfo(req.params.src, req.params.id); const status = statusOf(str(req.body.status)); const alasan = alasanOf(req);
    if (!act.start || !TIME_RE.test(act.start)) throw bad('Jam patokan aktivitas belum diisi (Ubah aktivitas dulu)');
    const u = await q1("SELECT u.id,o.name FROM users u JOIN org_members o ON o.member_no=u.member_no WHERE u.active=1 AND u.member_no=? AND o.org='Ruang Pangan' AND o.period LIKE 'Aksanara%' LIMIT 1", str(req.body.member_no)); if (!u) throw bad('Pilih anggota Ruang Pangan yang memiliki akun');
    const patokan = `${act.date}T${act.start}:00`; const [h, m] = act.start.split(':').map(Number); const plus = h * 60 + m + 1 > 1439 ? 1439 : h * 60 + m + 1; const scan = status === 'Tepat Waktu' ? patokan : `${act.date}T${String(Math.floor(plus / 60)).padStart(2, '0')}:${String(plus % 60).padStart(2, '0')}:00`;
    const out = await tx(async () => {
      let s = await sesiOf(act.src, act.id); const t = nowStr();
      if (!s) { await run('INSERT INTO presensi_sesi(code,src,act_id,act_code,title,act_date,patokan,secret,status,opened_by,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)', await nextCode('PSA', act.date.slice(0, 4)), act.src, act.id, act.code, act.title, act.date, patokan, crypto.randomBytes(24).toString('hex'), 'Tutup', req.user.id, t, t); s = await sesiOf(act.src, act.id); }
      if (await q1('SELECT 1 x FROM presensi_aktivitas WHERE sesi_id=? AND user_id=?', s.id, u.id)) throw bad('Anggota ini sudah tercatat presensi pada aktivitas ini');
      await run("INSERT INTO presensi_aktivitas(sesi_id,user_id,member_no,name,scan_at,status,via) VALUES(?,?,?,?,?,?,'admin')", s.id, u.id, str(req.body.member_no), u.name, scan, status); return s;
    });
    await audit(req.user, 'PRESENSI_TAMBAH_ADMIN', 'presensi', out.code, `${act.title} · ${u.name} · ${status} · ${alasan}`, req.ip); await require('./poin').sync(true); res.status(201).json({ ok: true });
  });
  r.put('/presensi/admin/koreksi/:src/:id/:rowId', ADMIN, async (req, res) => {
    const act = await actInfo(req.params.src, req.params.id); const s = await sesiOf(act.src, act.id); const status = statusOf(str(req.body.status)); const alasan = alasanOf(req);
    const row = s && await q1('SELECT id,name,status FROM presensi_aktivitas WHERE id=? AND sesi_id=?', req.params.rowId, s.id); if (!row) throw new HttpError(404, 'Presensi tidak ditemukan');
    await run("UPDATE presensi_aktivitas SET status=?, via='admin' WHERE id=?", status, row.id); await audit(req.user, 'PRESENSI_UBAH_ADMIN', 'presensi', s.code, `${act.title} · ${row.name} · ${row.status} → ${status} · ${alasan}`, req.ip); await require('./poin').sync(true); res.json({ ok: true });
  });
  r.delete('/presensi/admin/koreksi/:src/:id/:rowId', ADMIN, async (req, res) => {
    const act = await actInfo(req.params.src, req.params.id); const s = await sesiOf(act.src, act.id); const alasan = alasanOf(req);
    const row = s && await q1('SELECT id,name FROM presensi_aktivitas WHERE id=? AND sesi_id=?', req.params.rowId, s.id); if (!row) throw new HttpError(404, 'Presensi tidak ditemukan');
    await run('DELETE FROM presensi_aktivitas WHERE id=?', row.id); await audit(req.user, 'PRESENSI_HAPUS_ADMIN', 'presensi', s.code, `${act.title} · ${row.name} · ${alasan}`, req.ip); await require('./poin').sync(true); res.json({ ok: true });
  });

  /* admin: isi atau ubah jam patokan aktivitas (termasuk yang sudah dilaporkan); sesi presensi ikut diperbarui; status presensi hasil QR dapat dinilai ulang */
  /* hapus kartu Riwayat presensi (admin, alasan wajib, tercatat di audit): satu presensi kesekretariatan, atau seluruh presensi satu aktivitas (sesi tetap ada) */
  r.delete('/presensi/admin/riwayat/sekret/:code', ADMIN, async (req, res) => {
    const alasan = alasanOf(req); const row = await q1('SELECT code,tgl,name,tujuan FROM presensi_sekret WHERE code=?', req.params.code); if (!row) throw new HttpError(404, 'Presensi tidak ditemukan');
    await run('DELETE FROM presensi_sekret WHERE code=?', row.code); await audit(req.user, 'PRESENSI_HAPUS_SEKRET', 'presensi', row.code, `${row.tgl} · ${row.name} · ${alasan}`, req.ip); await require('./poin').sync(true); res.json({ ok: true });
  });
  r.delete('/presensi/admin/riwayat/:src/:id', ADMIN, async (req, res) => {
    const alasan = alasanOf(req); const s = await q1('SELECT id,code,title FROM presensi_sesi WHERE src=? AND act_id=?', req.params.src, req.params.id); if (!s) throw new HttpError(404, 'Presensi aktivitas tidak ditemukan');
    await run('DELETE FROM presensi_aktivitas WHERE sesi_id=?', s.id); await audit(req.user, 'PRESENSI_HAPUS_SEMUA_ADMIN', 'presensi', s.code, `${s.title} · ${alasan}`, req.ip); await require('./poin').sync(true); res.json({ ok: true });
  });
  r.put('/presensi/admin/patokan/:src/:id', ADMIN, async (req, res) => {
    const act = await actInfo(req.params.src, req.params.id); const hm = str(req.body.start_time, 5); if (!TIME_RE.test(hm)) throw bad('Jam patokan tidak valid (format JJ:MM)'); const alasan = alasanOf(req); let n = 0;
    await tx(async () => {
      const t = nowStr(); await run(act.src === 'kg' ? 'UPDATE kg_activities SET start_time=?, updated_at=? WHERE id=?' : 'UPDATE fr_agendas SET start_time=?, updated_at=? WHERE id=?', hm, t, act.id);
      const s = await sesiOf(act.src, act.id); if (!s) return; const patokan = `${act.date}T${hm}:00`; await run('UPDATE presensi_sesi SET patokan=?, updated_at=? WHERE id=?', patokan, t, s.id);
      if (req.body.hitung_ulang === true) for (const p of await q("SELECT id,scan_at,status FROM presensi_aktivitas WHERE sesi_id=? AND via<>'admin'", s.id)) { const st = p.scan_at.slice(0, 16) <= patokan.slice(0, 16) ? 'Tepat Waktu' : 'Terlambat'; if (st !== p.status) { await run('UPDATE presensi_aktivitas SET status=? WHERE id=?', st, p.id); n++; } }
    });
    await audit(req.user, 'UBAH_JAM_PATOKAN', 'presensi', `${act.src}:${act.id}`, `${act.title} · ${act.start || '–'} → ${hm} · ${alasan}${req.body.hitung_ulang === true ? ` · status dinilai ulang (${n} berubah)` : ''}`, req.ip);
    await require('./poin').sync(true); res.json({ ok: true, diubah: n });
  });
  /* ===== Admin: lokasi sekret, pemegang QR tambahan, perangkat ===== */
  r.get('/presensi/buka-config', ADMIN, async (req, res) => res.json({ rows: await bukaConfig(), bawaan: BUKA_BAWAAN() }));
  r.put('/presensi/buka-config', ADMIN, async (req, res) => {
    const nilai = req.body?.nilai; if (!nilai || typeof nilai !== 'object' || Array.isArray(nilai)) throw bad('Data tidak valid');
    const ok = new Set(bukaItems().map((x) => x[0])); const ubah = [];
    for (const [k, v] of Object.entries(nilai)) { if (!ok.has(k)) throw bad('Jenis aktivitas tidak dikenal'); const n = Number(v); if (v === '' || v === null || !Number.isInteger(n) || n < 0 || n > 720) throw bad('Menit harus bilangan bulat 0–720'); ubah.push([k, n]); }
    for (const [k, n] of ubah) await setSetting('presensi_buka_' + k, n);
    await audit(req.user, 'UBAH', 'presensi', 'jendela buka QR', ubah.map(([k, n]) => `${k}=${n}`).join(', ') || '–', req.ip); res.json({ rows: await bukaConfig() });
  });
  r.get('/presensi/config', ADMIN, async (req, res) => res.json(await sekretConfig()));
  r.put('/presensi/config', ADMIN, async (req, res) => {
    const lat = numIn(req.body.lat, 'Lintang', -90, 90), lng = numIn(req.body.lng, 'Bujur', -180, 180), rad = Math.round(numIn(req.body.radius_m, 'Radius (meter)', 50, 50000));
    await setSetting(KEY.lat, lat); await setSetting(KEY.lng, lng); await setSetting(KEY.rad, rad);
    await audit(req.user, 'UBAH', 'presensi', 'lokasi sekret', `${lat}, ${lng} · radius ${rad} m`, req.ip); res.json(await sekretConfig());
  });
  r.get('/presensi/admin/aktivitas', ADMIN, async (req, res) => {
    const rows = []; for (const a of await windowActs()) rows.push({ ...a, operators: (await q('SELECT name FROM presensi_operators WHERE src=? AND act_id=? ORDER BY name', a.src, a.id)).map((x) => x.name) });
    res.json({ rows, people: await FR.people(true) });
  });
  r.put('/presensi/admin/operators/:src/:id', ADMIN, async (req, res) => {
    const act = await actInfo(req.params.src, req.params.id); const ok = await FR.people(true);
    const names = [...new Set((Array.isArray(req.body.names) ? req.body.names : []).map((n) => str(n, 150)).filter(Boolean))];
    for (const n of names) if (!ok.includes(n)) throw bad(`"${n}" tidak ada dalam daftar anggota`);
    await tx(async () => { await run('DELETE FROM presensi_operators WHERE src=? AND act_id=?', act.src, act.id); for (const n of names) await run('INSERT INTO presensi_operators(src,act_id,name) VALUES(?,?,?)', act.src, act.id, n); });
    await audit(req.user, 'UBAH', 'presensi', act.code, `pemegang QR tambahan: ${names.join(', ') || '–'}`, req.ip); res.json({ ok: true, names });
  });
  r.get('/presensi/admin/devices', ADMIN, async (req, res) => res.json({ rows: await q('SELECT d.id, substr(d.device_id,1,8) kode, u.name, u.member_no, d.ip, d.created_at, d.last_at FROM presensi_devices d JOIN users u ON u.id=d.user_id ORDER BY d.last_at DESC LIMIT 500') }));
  r.delete('/presensi/admin/devices/:id', ADMIN, async (req, res) => {
    const d = await q1('SELECT d.id, u.name FROM presensi_devices d JOIN users u ON u.id=d.user_id WHERE d.id=?', req.params.id); if (!d) throw new HttpError(404, 'Perangkat tidak ditemukan');
    await run('DELETE FROM presensi_devices WHERE id=?', d.id); await audit(req.user, 'HAPUS', 'presensi', d.id, `lepas perangkat milik ${d.name}`, req.ip); res.json({ ok: true });
  });
  return r;
};
module.exports.banding = banding;
