'use strict';
/* Kemitraan Akademik: (1) Pemenuhan Responden = pihak luar meminta anggota Ruang Pangan menjadi responden penelitian; (2) Kunjungan dan Penerimaan.
   Aktivitas Dibuka sampai tanggal terakhir pukul 23.59 WIB (otomatis Ditutup setelahnya) atau ditutup manual oleh admin / pembuat. Yang sudah ditutup = Riwayat.
   Pemenuhan Responden: setiap anggota Aksanara aktif (kecuali pembuat) menekan "Sudah Isi" dengan bukti tangkapan layar, lalu mendapat poin Collaborative (parameter akademik_isi). */
const express = require('express');
const { q, q1, run, tx, onInit, nextCode, nowStr, todayStr, getSettings, setSetting, audit } = require('./db');
const { HttpError, bad, str, req: need, oneOf, dateOnly, FILE_RE } = require('./logic');
const AKSES = require('./akses');
const PO = require('./poin');

const BENTUK = ['Pemenuhan Responden', 'Kunjungan dan Penerimaan'];
const DDL = [
  `CREATE TABLE IF NOT EXISTS akd_activities(id SERIAL PRIMARY KEY, code TEXT UNIQUE NOT NULL, bentuk TEXT NOT NULL, title TEXT NOT NULL, research_title TEXT NOT NULL DEFAULT '', requester TEXT NOT NULL, university TEXT NOT NULL, faculty TEXT NOT NULL DEFAULT '', major TEXT NOT NULL DEFAULT '',
    expected INTEGER NOT NULL DEFAULT 0, deadline TEXT NOT NULL, survey_url TEXT NOT NULL DEFAULT '', description TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'Dibuka' CHECK(status IN ('Dibuka','Ditutup')), closed_by INTEGER REFERENCES users(id), closed_at TEXT, created_by INTEGER REFERENCES users(id), created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,
  'ALTER TABLE akd_activities ADD COLUMN IF NOT EXISTS duration INTEGER NOT NULL DEFAULT 0',
  'CREATE INDEX IF NOT EXISTS ix_akd_act ON akd_activities(status, deadline)',
  'CREATE TABLE IF NOT EXISTS akd_fills(id SERIAL PRIMARY KEY, activity_id INTEGER NOT NULL REFERENCES akd_activities(id) ON DELETE CASCADE, user_id INTEGER NOT NULL REFERENCES users(id), member_no TEXT NOT NULL, name TEXT NOT NULL, proof TEXT NOT NULL, created_at TEXT NOT NULL, UNIQUE(activity_id, member_no))',
];
onInit(() => tx(async () => { for (const s of DDL) await run(s); }));

const isOpen = (x) => x.status === 'Dibuka' && x.deadline >= todayStr(); // tutup otomatis setelah tanggal terakhir 23.59 WIB
const members = async () => q("SELECT DISTINCT member_no, name FROM org_members WHERE org='Ruang Pangan' AND period LIKE 'Aksanara%' AND status='Aktif' AND member_no IS NOT NULL ORDER BY name");
const HTTPS = /^https:\/\/[^\s<>"']{3,480}$/i;

function input(b, strict = true) {
  const bentuk = oneOf(str(b.bentuk), BENTUK, 'Bentuk Kemitraan Akademik'); const resp = bentuk === BENTUK[0];
  const url = str(b.survey_url, 500) || ''; if (resp && !HTTPS.test(url)) throw bad('Tautan Formulir Survei harus berupa tautan https yang valid');
  const n = Number(b.expected); if (b.expected !== '' && b.expected != null && (!Number.isInteger(n) || n < 0 || n > 100000)) throw bad(resp ? 'Ekspektasi Jumlah Responden harus bilangan bulat' : 'Jumlah Peserta harus bilangan bulat');
  const dur = Number(b.duration || 0); if (!Number.isInteger(dur) || dur < 0 || dur > 600) throw bad('Durasi pengisian harus bilangan bulat menit (0 sampai 600)');
  const deadline = dateOnly(b.deadline, resp ? 'Tanggal Survei Terakhir' : 'Tanggal Kunjungan', true); if (strict && deadline < todayStr()) throw bad(`${resp ? 'Tanggal Survei Terakhir' : 'Tanggal Kunjungan'} tidak boleh sebelum hari ini`);
  return { bentuk, title: need(b.title, 'Judul Aktivitas', 150), research: resp ? need(b.research_title, 'Judul Penelitian', 250) : str(b.research_title, 250) || '', requester: need(b.requester, 'Nama Pemohon', 120), university: need(b.university, 'Universitas', 120), faculty: str(b.faculty, 120) || '', major: str(b.major, 120) || '', expected: Number.isFinite(n) ? n : 0, duration: resp ? dur : 0, deadline, url: resp ? url : '', description: str(b.description, 1000) || '' };
}

module.exports = function akademikRouter({ WRITE, ADMIN, idem }) {
  const r = express.Router(); const ADD = AKSES.ADD('kemitraan');
  const canClose = (user, x) => user.role === 'admin' || x.created_by === user.id;
  const view = async (x, user, detail) => {
    const creator = x.created_by ? await q1('SELECT member_no FROM users WHERE id=?', x.created_by) : null; const need = await members(); // pembuat ikut daftar dan wajib mengisi
    const fills = await q('SELECT member_no,name,proof,created_at FROM akd_fills WHERE activity_id=? ORDER BY created_at, id', x.id); const done = new Set(fills.map((f) => f.member_no)); const resp = x.bentuk === BENTUK[0];
    const me = user.member_no || ''; const eligible = resp && !!me && need.some((m) => m.member_no === me); const open = isOpen(x); const manage = canClose(user, x);
    const out = { id: x.id, code: x.code, bentuk: x.bentuk, title: x.title, research_title: x.research_title, requester: x.requester, university: x.university, faculty: x.faculty, major: x.major, expected: x.expected, duration: x.duration, deadline: x.deadline, survey_url: x.survey_url, description: x.description,
      status: open ? 'Dibuka' : 'Ditutup', closed_manual: x.status === 'Ditutup', closed_at: x.closed_at, can_close: open && manage, can_edit: open && manage, can_delete: user.role === 'admin', created_by: x.created_by, can_fill: resp && open && eligible && !done.has(me), filled_by_me: resp && !!me && done.has(me), is_creator: x.created_by === user.id,
      progress: resp ? { total: need.length, filled: need.filter((m) => done.has(m.member_no)).length } : null };
    if (detail && resp) { out.sudah = fills.filter((f) => need.some((m) => m.member_no === f.member_no)).map((f) => ({ name: f.name, proof: manage || f.member_no === me ? f.proof : null })); const belum = need.filter((m) => !done.has(m.member_no)).map((m) => m.name); const K = require('./konfirmasi'); out.belum = belum; out.belum_grup = K.groupByDept(belum, await K.aksanaraInfo()); }
    return out;
  };
  r.get('/akd/config', async (req, res) => res.json({ bentuk: BENTUK, can_add: await AKSES.canAdd(req.user, 'kemitraan'), poin: (await PO.params()).akademik_isi }));
  r.get('/akd', async (req, res) => {
    const closed = req.query.status === 'closed'; const rows = (await q('SELECT * FROM akd_activities ORDER BY deadline DESC, id DESC')).filter((x) => isOpen(x) !== closed);
    if (!closed) rows.reverse(); res.json({ rows: await Promise.all(rows.map((x) => view(x, req.user, false))) });
  });
  const AK = ['akademik_isi', 'akademik_p1', 'akademik_p2', 'akademik_p3', 'akademik_tidak', 'akademik_c_tidak', 'akademik_pct1', 'akademik_pct2'];
  r.get('/akd/poin', ADMIN, async (req, res) => { const p = await PO.params(); res.json({ values: Object.fromEntries(AK.map((k) => [k, p[k]])) }); });
  r.put('/akd/poin', ADMIN, async (req, res) => {
    const inc = req.body.values || {}; const out = PO.validate({ ...(await PO.params()), ...Object.fromEntries(AK.filter((k) => k in inc).map((k) => [k, inc[k]])) }); await setSetting('impacts_params', JSON.stringify(out));
    await audit(req.user, 'UBAH', 'otorisasi menu', 'skor akademik', JSON.stringify(Object.fromEntries(AK.map((k) => [k, out[k]]))), req.ip); res.json({ ok: true }); // poin yang sudah tercatat tetap; "Hitung ulang" di Papan IMPACTS untuk menerapkan ke riwayat
  });
  r.get('/akd/:id', async (req, res) => {
    if (!/^\d+$/.test(req.params.id)) throw new HttpError(404, 'Aktivitas tidak ditemukan'); const x = await q1('SELECT * FROM akd_activities WHERE id=?', req.params.id); if (!x) throw new HttpError(404, 'Aktivitas tidak ditemukan'); res.json(await view(x, req.user, true));
  });
  r.post('/akd', ADD, idem, async (req, res) => {
    const d = input(req.body, true); const t = nowStr();
    const id = await tx(async () => (await run('INSERT INTO akd_activities(code,bentuk,title,research_title,requester,university,faculty,major,expected,duration,deadline,survey_url,description,created_by,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)', await nextCode('KAK', todayStr().slice(0, 4)), d.bentuk, d.title, d.research, d.requester, d.university, d.faculty, d.major, d.expected, d.duration, d.deadline, d.url, d.description, req.user.id, t, t)).lastInsertRowid);
    await audit(req.user, 'TAMBAH', 'kemitraan akademik', id, `${d.bentuk} · ${d.title}`, req.ip); res.status(201).json(await view(await q1('SELECT * FROM akd_activities WHERE id=?', id), req.user, true));
  });
  r.put('/akd/:id', WRITE, async (req, res) => {
    const x = await q1('SELECT * FROM akd_activities WHERE id=?', req.params.id); if (!x) throw new HttpError(404, 'Aktivitas tidak ditemukan'); if (!isOpen(x) || !canClose(req.user, x)) throw new HttpError(403, 'Hanya administrator atau pembuat aktivitas yang dapat mengubah aktivitas yang masih dibuka');
    const d = input({ ...req.body, bentuk: x.bentuk }, false); await run('UPDATE akd_activities SET title=?,research_title=?,requester=?,university=?,faculty=?,major=?,expected=?,duration=?,deadline=?,survey_url=?,description=?,updated_at=? WHERE id=?', d.title, d.research, d.requester, d.university, d.faculty, d.major, d.expected, d.duration, d.deadline, d.url, d.description, nowStr(), x.id);
    await audit(req.user, 'UBAH', 'kemitraan akademik', x.id, d.title, req.ip); res.json(await view(await q1('SELECT * FROM akd_activities WHERE id=?', x.id), req.user, true));
  });
  r.post('/akd/:id/close', WRITE, async (req, res) => {
    const x = await q1('SELECT * FROM akd_activities WHERE id=?', req.params.id); if (!x) throw new HttpError(404, 'Aktivitas tidak ditemukan'); if (!canClose(req.user, x)) throw new HttpError(403, 'Hanya administrator atau pembuat aktivitas yang dapat menutup aktivitas');
    if (x.status === 'Dibuka') { await run("UPDATE akd_activities SET status='Ditutup', closed_by=?, closed_at=?, updated_at=? WHERE id=?", req.user.id, nowStr(), nowStr(), x.id); await audit(req.user, 'TUTUP', 'kemitraan akademik', x.id, x.title, req.ip); }
    res.json({ ok: true });
  });
  r.post('/akd/:id/fill', WRITE, idem, async (req, res) => {
    const proof = str(req.body.proof, 80); if (!proof || !FILE_RE.test(proof)) throw bad('Lampirkan foto tangkapan layar bukti selesai mengisi');
    await tx(async () => {
      const x = await q1('SELECT * FROM akd_activities WHERE id=?', req.params.id); if (!x) throw new HttpError(404, 'Aktivitas tidak ditemukan'); if (x.bentuk !== BENTUK[0]) throw bad('Aktivitas ini tidak memerlukan pengisian survei'); if (!isOpen(x)) throw bad('Aktivitas sudah ditutup');
      const me = req.user.member_no; const m = (await members()).find((k) => k.member_no === me);
      if (!m) throw new HttpError(403, 'Pengisian survei hanya untuk anggota aktif Struktur Ruang Pangan');
      if (await q1('SELECT 1 x FROM akd_fills WHERE activity_id=? AND member_no=?', x.id, me)) throw bad('Anda sudah menandai sudah mengisi');
      await run('INSERT INTO akd_fills(activity_id,user_id,member_no,name,proof,created_at) VALUES(?,?,?,?,?,?)', x.id, req.user.id, me, m.name, proof, nowStr());
    });
    await audit(req.user, 'ISI', 'kemitraan akademik', req.params.id, null, req.ip); await PO.sync(true).catch(() => {}); res.status(201).json({ ok: true });
  });
  r.delete('/akd/:id', ADMIN, async (req, res) => {
    const x = await q1('SELECT id,title FROM akd_activities WHERE id=?', req.params.id); if (!x) throw new HttpError(404, 'Aktivitas tidak ditemukan');
    await run('DELETE FROM akd_activities WHERE id=?', x.id); await audit(req.user, 'HAPUS', 'kemitraan akademik', x.id, x.title, req.ip); await PO.sync(true).catch(() => {}); res.json({ ok: true });
  });
  return r;
};
/* item kalender Agenda (bulan YYYY-MM): tanggal terakhir pengisian / kunjungan, ikon Partnership (bintang emas) */
module.exports.calendar = async (a, b) => (await q('SELECT id,bentuk,title,deadline,university,status,created_by FROM akd_activities WHERE deadline>=? AND deadline<=? ORDER BY deadline,id', a, b)).map((x) => ({ type: 'partnership', date: x.deadline, kind: x.bentuk === BENTUK[0] ? 'Batas Pengisian Survei Akademik' : 'Kunjungan Akademik', name: x.title, loc: x.university, coord: '', division: '', tag: isOpen(x) ? 'Dibuka' : 'Ditutup', link: '#/kemitraan/akademik?id=' + x.id }));
