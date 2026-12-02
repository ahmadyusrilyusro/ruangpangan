'use strict';
/* Ketersediaan anggota Ruang Pangan kepengurusan Aksanara (mulai 1 Juli 2026): Siap Berdampak (bawaan), Dispensasi Dalkot, Dispensasi Lukot, Gagal Berkomitmen.
   Hanya periode non-bawaan yang disimpan (tabel availability); riwayat dibentuk dengan mengisi celah dengan "Siap Berdampak". Anggota mengajukan perubahan, President/admin memutuskan. */
const express = require('express');
const { q, q1, run, tx, onInit, nowStr, todayStr, addDays, audit } = require('./db');
const { HttpError, bad, str, FILE_RE } = require('./logic');
const PUSH = require('./push');
const storage = require('./storage');
const { place } = require('./profile');
const { FORMAT } = require('./members');

const LABELS = ['Siap Berdampak', 'Dispensasi Dalkot', 'Dispensasi Lukot', 'Gagal Berkomitmen']; const DEFAULT = LABELS[0];
const START = '2026-07-01'; // awal kepengurusan Aksanara
const LAIN = 'Kegiatan mahasiswa lainnya';
const CATS = ['KKN', 'Pertukaran Pelajar', 'Magang', 'Sertifikasi dan Perlombaan', LAIN];
const ID_BDL = '18.71', ID_LAMPUNG = '18'; // Kota Bandar Lampung, Provinsi Lampung

onInit(() => tx(async () => {
  const cols = 'label TEXT NOT NULL, start_date TEXT NOT NULL, end_date TEXT, category TEXT, category_lain TEXT, reason TEXT, prov_kode TEXT, prov_nama TEXT, kab_kode TEXT, kab_nama TEXT, attachment TEXT';
  await run(`CREATE TABLE IF NOT EXISTS availability(id SERIAL PRIMARY KEY, member_no TEXT NOT NULL, ${cols}, source TEXT, created_by TEXT, created_at TEXT)`);
  await run(`CREATE TABLE IF NOT EXISTS availability_requests(id SERIAL PRIMARY KEY, member_no TEXT NOT NULL, ${cols}, status TEXT NOT NULL DEFAULT 'Menunggu', decision_note TEXT, decided_by TEXT, decided_at TEXT, created_at TEXT)`);
  await run('CREATE INDEX IF NOT EXISTS availability_member ON availability(member_no)');
}));

const isDate = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));
const isAksanara = async (no) => !!no && !!(await q1("SELECT 1 FROM org_members WHERE org='Ruang Pangan' AND period LIKE 'Aksanara%' AND status='Aktif' AND member_no=?", no));
const isPresident = async (u) => !!u.member_no && !!(await q1("SELECT 1 FROM org_members WHERE org='Ruang Pangan' AND period LIKE 'Aksanara%' AND status='Aktif' AND position='President' AND member_no=?", u.member_no));
const canDecide = async (u) => u.role === 'admin' || isPresident(u);
const nameOf = async (no) => (await q1("SELECT name FROM org_members WHERE org='Ruang Pangan' AND period LIKE 'Aksanara%' AND member_no=? ORDER BY id LIMIT 1", no))?.name || no;

/* riwayat = periode tersimpan + celah diisi "Siap Berdampak" sejak START */
function timeline(entries) {
  const out = []; let cur = START;
  for (const e of [...entries].sort((a, b) => a.start_date.localeCompare(b.start_date))) {
    if (e.start_date > cur) out.push({ label: DEFAULT, start_date: cur, end_date: addDays(e.start_date, -1) });
    out.push(e); cur = e.end_date ? addDays(e.end_date, 1) : null; if (!cur) break;
  }
  if (cur) out.push({ label: DEFAULT, start_date: cur, end_date: null });
  return out;
}
const covers = (e, d) => e.start_date <= d && (!e.end_date || e.end_date >= d);
async function assertFree(no, s, e, exceptId) {
  for (const r of await q('SELECT id,start_date,end_date FROM availability WHERE member_no=?', no)) { if (r.id === exceptId) continue; if (s <= (r.end_date || '9999-12-31') && r.start_date <= (e || '9999-12-31')) throw bad('Rentang tanggal bertabrakan dengan periode ketersediaan lain'); }
}
/* validasi isian (admin dan pengajuan memakai aturan yang sama); lampiran 1 foto wajib (maks 3 MB, dibatasi di unggahan) */
async function clean(b) {
  b = b || {}; const label = b.label; if (!LABELS.includes(label) || label === DEFAULT) throw bad('Pilih Dispensasi Dalkot, Dispensasi Lukot, atau Gagal Berkomitmen');
  const start = b.start_date; if (!isDate(start) || start < START) throw bad('Tanggal mulai tidak valid (paling awal 1 Juli 2026)');
  const dispen = label !== 'Gagal Berkomitmen'; let end = null;
  if (dispen) { end = b.end_date; if (!isDate(end) || end < start) throw bad('Tanggal selesai wajib diisi dan tidak boleh sebelum tanggal mulai'); }
  const category = CATS.includes(b.category) ? b.category : null; if (!category) throw bad('Pilih kategori alasan');
  const lain = category === LAIN ? str(b.category_lain, 100) : ''; if (category === LAIN && !lain) throw bad('Isi kegiatan mahasiswa lainnya');
  const reason = str(b.reason, 500); if (reason.length < 5) throw bad('Penjelasan alasan wajib diisi');
  let prov = null, kab = null;
  if (dispen) {
    prov = place(b.prov, 'prov', null, 'Provinsi'); kab = place(b.kab, 'kab', null, 'Kota/Kabupaten'); if (!prov || !kab) throw bad('Provinsi dan Kota/Kabupaten tempat menjalankan wajib diisi'); if (!kab.kode.startsWith(prov.kode + '.')) throw bad('Kota/Kabupaten tidak sesuai dengan provinsi');
    if (label === 'Dispensasi Dalkot' && prov.kode !== ID_LAMPUNG) throw bad('Dispensasi Dalkot dijalankan di Bandar Lampung dan sekitarnya (Provinsi Lampung)');
    if (label === 'Dispensasi Lukot' && kab.kode === ID_BDL) throw bad('Dispensasi Lukot dijalankan di luar Bandar Lampung');
  }
  const att = b.attachment ? String(b.attachment) : ''; if (!att) throw bad('Lampiran foto wajib diunggah');
  if (!FILE_RE.test(att) || att.endsWith('.pdf') || !(await storage.exists(att))) throw bad('Lampiran harus berupa 1 foto (JPG/PNG/WEBP), unggah ulang');
  return { label, start_date: start, end_date: end, category, category_lain: lain, reason, prov_kode: prov?.kode || null, prov_nama: prov?.nama || null, kab_kode: kab?.kode || null, kab_nama: kab?.nama || null, attachment: att || null };
}
const F = ['label', 'start_date', 'end_date', 'category', 'category_lain', 'reason', 'prov_kode', 'prov_nama', 'kab_kode', 'kab_nama', 'attachment'];
const insertEntry = (no, c, source, by) => run(`INSERT INTO availability(member_no,${F.join(',')},source,created_by,created_at) VALUES(?,${F.map(() => '?').join(',')},?,?,?)`, no, ...F.map((k) => c[k]), source, by, nowStr());
const shape = (e, see) => ({ id: e.id || null, label: e.label, start_date: e.start_date, end_date: e.end_date || null, source: e.source || null, ...(e.category ? { category: e.category, category_lain: e.category_lain || '', reason: e.reason || '', prov: e.prov_nama || '', kab: e.kab_nama || '', ...(see && e.attachment ? { attachment: e.attachment } : {}) } : {}) });

module.exports = function availabilityRouter() {
  const r = express.Router(); const ip = (req) => req.ip;
  const need = async (req, no) => { if (!FORMAT.test(no) || !(await isAksanara(no))) throw new HttpError(404, 'Anggota Aksanara tidak ditemukan'); };

  r.get('/availability', async (req, res) => {
    const today = todayStr(); const map = {};
    for (const e of await q('SELECT member_no,label,start_date,end_date,category FROM availability')) if (covers(e, today)) map[e.member_no] = { label: e.label, end_date: e.end_date || null, category: e.category };
    const dec = await canDecide(req.user);
    res.json({ labels: LABELS, cats: CATS, start: START, today, map, me: req.user.member_no || null, is_admin: req.user.role === 'admin', can_decide: dec, pending: dec ? (await q1("SELECT COUNT(*) c FROM availability_requests WHERE status='Menunggu'")).c : 0 });
  });
  r.get('/availability/:no', async (req, res) => {
    const no = req.params.no; await need(req, no); const dec = await canDecide(req.user); const own = req.user.member_no === no; const see = dec || own;
    const entries = await q('SELECT * FROM availability WHERE member_no=? ORDER BY start_date', no); const pend = await q1("SELECT * FROM availability_requests WHERE member_no=? AND status='Menunggu'", no);
    res.json({ member_no: no, name: await nameOf(no), today: todayStr(), history: timeline(entries).map((e) => shape(e, see)), can_request: own && !pend, is_admin: req.user.role === 'admin', pending: pend && see ? shape(pend, true) : (pend ? { label: pend.label } : null) });
  });
  r.post('/availability/:no', async (req, res) => { // admin: ubah langsung
    if (req.user.role !== 'admin') throw new HttpError(403, 'Hanya untuk administrator'); await need(req, req.params.no);
    const c = await clean(req.body); await assertFree(req.params.no, c.start_date, c.end_date);
    await insertEntry(req.params.no, c, 'admin', req.user.username); await audit(req.user, 'UBAH', 'ketersediaan', req.params.no, { label: c.label, mulai: c.start_date, selesai: c.end_date }, ip(req)); res.status(201).json({ ok: true });
  });
  r.delete('/availability-entry/:id', async (req, res) => {
    if (req.user.role !== 'admin') throw new HttpError(403, 'Hanya untuk administrator'); const e = await q1('SELECT * FROM availability WHERE id=?', Number(req.params.id)); if (!e) throw new HttpError(404, 'Data tidak ditemukan');
    await run('DELETE FROM availability WHERE id=?', e.id); await audit(req.user, 'HAPUS', 'ketersediaan', e.member_no, { label: e.label, mulai: e.start_date }, ip(req)); res.json({ ok: true });
  });
  r.post('/availability-requests', async (req, res) => {
    const no = req.user.member_no; await need(req, no);
    if (await q1("SELECT 1 FROM availability_requests WHERE member_no=? AND status='Menunggu'", no)) throw bad('Masih ada pengajuan yang menunggu keputusan');
    const c = await clean(req.body); await assertFree(no, c.start_date, c.end_date);
    await run(`INSERT INTO availability_requests(member_no,${F.join(',')},created_at) VALUES(?,${F.map(() => '?').join(',')},?)`, no, ...F.map((k) => c[k]), nowStr());
    const pres = await q("SELECT u.id FROM users u WHERE u.active=1 AND u.member_no IN (SELECT member_no FROM org_members WHERE org='Ruang Pangan' AND period LIKE 'Aksanara%' AND status='Aktif' AND position='President')");
    PUSH.sendToUsers(pres.map((x) => x.id), { title: 'Pengajuan ketersediaan', body: `${await nameOf(no)} mengajukan ${c.label}.`, url: '/#/struktur/ruangpangan', tag: 'av-req' }).catch(() => {});
    await audit(req.user, 'AJUKAN', 'ketersediaan', no, { label: c.label }, ip(req)); res.status(201).json({ ok: true });
  });
  r.get('/availability-requests', async (req, res) => {
    const dec = await canDecide(req.user); if (!dec && !req.user.member_no) return res.json({ rows: [] });
    const rows = await q(`SELECT * FROM availability_requests ${dec ? '' : 'WHERE member_no=?'} ORDER BY CASE WHEN status='Menunggu' THEN 0 ELSE 1 END, id DESC LIMIT 60`, ...(dec ? [] : [req.user.member_no]));
    res.json({ rows: await Promise.all(rows.map(async (x) => ({ ...shape(x, true), id: x.id, member_no: x.member_no, name: await nameOf(x.member_no), status: x.status, decision_note: x.decision_note || '', decided_by: x.decided_by || '', created_at: x.created_at }))) });
  });
  r.post('/availability-requests/:id/decide', async (req, res) => {
    if (!(await canDecide(req.user))) throw new HttpError(403, 'Hanya President atau administrator yang dapat memutuskan');
    const x = await q1('SELECT * FROM availability_requests WHERE id=?', Number(req.params.id)); if (!x) throw new HttpError(404, 'Pengajuan tidak ditemukan'); if (x.status !== 'Menunggu') throw bad('Pengajuan sudah diputuskan');
    if (x.member_no === req.user.member_no && req.user.role !== 'admin') throw new HttpError(403, 'Pengajuan sendiri diputuskan oleh administrator');
    const ok = !!req.body.approve; const note = str(req.body.note, 300); if (!ok && !note) throw bad('Catatan penolakan wajib diisi');
    await tx(async () => {
      if (ok) { await assertFree(x.member_no, x.start_date, x.end_date); await insertEntry(x.member_no, x, 'pengajuan', req.user.username); }
      await run('UPDATE availability_requests SET status=?, decision_note=?, decided_by=?, decided_at=? WHERE id=?', ok ? 'Disetujui' : 'Ditolak', note, req.user.name || req.user.username, nowStr(), x.id);
    });
    const u = await q1('SELECT id FROM users WHERE member_no=? AND active=1', x.member_no);
    if (u) PUSH.sendToUsers([u.id], { title: ok ? 'Pengajuan disetujui' : 'Pengajuan ditolak', body: `${x.label}${note ? ' · ' + note : ''}`, url: '/#/struktur/ruangpangan', tag: 'av-dec' }).catch(() => {});
    await audit(req.user, ok ? 'SETUJUI' : 'TOLAK', 'ketersediaan', x.member_no, { label: x.label }, ip(req)); res.json({ ok: true });
  });
  return r;
};
module.exports.timeline = timeline; module.exports.LABELS = LABELS; module.exports.START = START;
