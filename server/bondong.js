'use strict';
/* Bondong (Bonding, Dong): anggota Ruang Pangan mencatat pertemuan fisik dengan satu foto selfie dan daftar yang hadir (minimal 2 orang termasuk pembuat).
   Tampil sebagai kolase galeri di Memori dan Perayaan. Admin memverifikasi manual lewat foto; poin hanya dihitung bila Terverifikasi. Tanpa GPS dan tanpa batas jumlah. */
const express = require('express');
const { q, q1, run, tx, onInit, nextCode, nowStr, todayStr, addDays, audit } = require('./db');
const { HttpError, bad, str, req: need, dateOnly, FILE_RE } = require('./logic');
const FR = require('./foodrescue');

onInit(() => tx(async () => {
  await run(`CREATE TABLE IF NOT EXISTS bondong(id SERIAL PRIMARY KEY, code TEXT UNIQUE NOT NULL, tgl TEXT NOT NULL, lokasi TEXT NOT NULL, photo TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'Menunggu' CHECK(status IN ('Menunggu','Terverifikasi','Ditolak')), alasan TEXT NOT NULL DEFAULT '', created_by INTEGER REFERENCES users(id), creator TEXT NOT NULL, created_at TEXT NOT NULL, verified_by INTEGER REFERENCES users(id), verified_at TEXT)`);
  await run('CREATE TABLE IF NOT EXISTS bondong_hadir(id SERIAL PRIMARY KEY, bondong_id INTEGER NOT NULL REFERENCES bondong(id) ON DELETE CASCADE, name TEXT NOT NULL, UNIQUE(bondong_id, name))');
  await run('CREATE INDEX IF NOT EXISTS ix_bondong ON bondong(status, tgl)');
}));

const MAX_BACK = 7; // hari ke belakang yang boleh dilaporkan

module.exports = function bondongRouter({ ADMIN, idem }) {
  const r = express.Router();
  const noAlumni = (req, res, next) => (req.user.role === 'alumni' ? res.status(403).json({ error: 'Bondong untuk anggota Ruang Pangan' }) : next());
  r.use('/bondong', noAlumni);
  /* nama pengguna di daftar anggota Ruang Pangan (Aksanara); null bila bukan anggota */
  const myName = async (user, people) => { const al = await FR.aliases(user); return people.find((n) => al.has(n)) || null; };
  const shape = async (rows, user) => {
    if (!rows.length) return [];
    const hs = await q(`SELECT bondong_id,name FROM bondong_hadir WHERE bondong_id IN (${rows.map(() => '?').join(',')}) ORDER BY id`, ...rows.map((x) => x.id));
    return rows.map((x) => { const own = x.created_by === user.id; const staff = user.role === 'admin';
      return { id: x.id, code: x.code, tgl: x.tgl, lokasi: x.lokasi, photo: x.photo, status: x.status, alasan: own || staff ? x.alasan : '', creator: x.creator, mine: own, hadir: hs.filter((h) => h.bondong_id === x.id).map((h) => h.name),
        can_delete: staff || (own && x.status !== 'Terverifikasi') }; });
  };

  r.get('/bondong/config', async (req, res) => { const people = await FR.people(false); res.json({ people, me: await myName(req.user, people), is_admin: req.user.role === 'admin', min_date: addDays(todayStr(), -MAX_BACK), today: todayStr() }); });
  r.get('/bondong', async (req, res) => {
    const staff = req.user.role === 'admin'; const st = ['Menunggu', 'Terverifikasi', 'Ditolak'].includes(req.query.status) ? req.query.status : null;
    const rows = await q(`SELECT * FROM bondong WHERE (status='Terverifikasi' OR created_by=? ${staff ? 'OR 1=1' : ''}) ${st ? 'AND status=?' : ''} ORDER BY tgl DESC, id DESC LIMIT 500`, req.user.id, ...(st ? [st] : []));
    const menunggu = staff ? (await q1("SELECT COUNT(*) c FROM bondong WHERE status='Menunggu'")).c : 0;
    res.json({ rows: await shape(rows, req.user), menunggu });
  });
  r.post('/bondong', idem, async (req, res) => {
    const people = await FR.people(false); const me = await myName(req.user, people);
    if (!me && req.user.role !== 'admin') throw new HttpError(403, 'Hanya anggota Ruang Pangan yang dapat menambahkan Bondong');
    const tgl = dateOnly(req.body.tgl, 'Tanggal', true); if (tgl > todayStr()) throw bad('Tanggal tidak boleh di masa depan'); if (tgl < addDays(todayStr(), -MAX_BACK)) throw bad(`Bondong hanya dapat dilaporkan maksimal ${MAX_BACK} hari setelah bertemu`);
    const lokasi = need(req.body.lokasi, 'Nama lokasi', 150); const photo = str(req.body.photo, 80); if (!FILE_RE.test(photo) || photo.endsWith('.pdf')) throw bad('Upload foto selfie terlebih dulu');
    const names = [...new Set((Array.isArray(req.body.hadir) ? req.body.hadir : []).map((n) => str(n, 150)).filter(Boolean))];
    for (const n of names) if (!people.includes(n)) throw bad(`"${n}" bukan anggota Ruang Pangan`);
    if (me && !names.includes(me)) names.unshift(me); // pembuat otomatis ikut hadir
    if (names.length < 2) throw bad('Bondong minimal dihadiri 2 orang (termasuk Anda)');
    const t = nowStr();
    const id = await tx(async () => {
      const nid = (await run('INSERT INTO bondong(code,tgl,lokasi,photo,status,created_by,creator,created_at) VALUES(?,?,?,?,?,?,?,?)', await nextCode('BDG', tgl.slice(0, 4)), tgl, lokasi, photo, 'Menunggu', req.user.id, me || req.user.name, t)).lastInsertRowid;
      for (const n of names) await run('INSERT INTO bondong_hadir(bondong_id,name) VALUES(?,?)', nid, n);
      return nid;
    });
    await audit(req.user, 'TAMBAH', 'bondong', id, `${tgl} · ${lokasi} · ${names.length} orang`, req.ip);
    res.status(201).json((await shape(await q('SELECT * FROM bondong WHERE id=?', id), req.user))[0]);
  });
  /* admin: setujui atau tolak (alasan wajib saat menolak) */
  r.post('/bondong/:id/verifikasi', ADMIN, async (req, res) => {
    const b = await q1('SELECT id,code,status FROM bondong WHERE id=?', req.params.id); if (!b) throw new HttpError(404, 'Bondong tidak ditemukan');
    const aksi = req.body.aksi === 'tolak' ? 'tolak' : req.body.aksi === 'setuju' ? 'setuju' : null; if (!aksi) throw bad('Aksi tidak valid');
    const alasan = aksi === 'tolak' ? need(req.body.alasan, 'Alasan penolakan', 300) : '';
    await run('UPDATE bondong SET status=?, alasan=?, verified_by=?, verified_at=? WHERE id=?', aksi === 'setuju' ? 'Terverifikasi' : 'Ditolak', alasan, req.user.id, nowStr(), b.id);
    await audit(req.user, aksi === 'setuju' ? 'VERIFIKASI' : 'TOLAK', 'bondong', b.code, alasan || null, req.ip); res.json({ ok: true });
  });
  r.delete('/bondong/:id', async (req, res) => {
    const b = await q1('SELECT id,code,status,created_by FROM bondong WHERE id=?', req.params.id); if (!b) throw new HttpError(404, 'Bondong tidak ditemukan');
    const ok = req.user.role === 'admin' || (b.created_by === req.user.id && b.status !== 'Terverifikasi'); if (!ok) throw new HttpError(403, 'Bondong yang sudah terverifikasi hanya dapat dihapus admin');
    await run('DELETE FROM bondong WHERE id=?', b.id); await audit(req.user, 'HAPUS', 'bondong', b.code, null, req.ip); res.json({ ok: true });
  });
  return r;
};
