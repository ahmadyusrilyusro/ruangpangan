'use strict';
/* Ulang tahun anggota di kalender Agenda + tombol "Rayakan". Hanya bulan-tanggal yang ditampilkan (tahun lahir tidak dibuka).
   Merayakan hanya pada hari H, sekali per orang per tahun; yang berulang tahun mendapat notifikasi (lonceng + push). */
const express = require('express');
const { q, q1, run, tx, onInit, nowStr, todayStr } = require('./db');
const { HttpError, bad } = require('./logic');
const PUSH = require('./push');
const { canAdd } = require('./akses');

onInit(() => tx(async () => { await run('CREATE TABLE IF NOT EXISTS birthday_wishes(id SERIAL PRIMARY KEY, celebrant_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, from_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, year INTEGER NOT NULL, created_at TEXT NOT NULL, UNIQUE(celebrant_id, from_id, year))'); }));

const pad = (n) => String(n).padStart(2, '0');
const leap = (y) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
/* anggota yang dirayakan: akun aktif yang tercatat di Struktur Yayasan atau Struktur Ruang Pangan kepengurusan saat ini (Aksanara).
   Dicocokkan lewat Nomor ID, atau nama bila Nomor ID belum tertaut. md = 'MM-DD' (kosong bila tanggal lahir belum diisi). */
const norm = (n) => String(n || '').toLowerCase().replace(/\s+/g, ' ').trim();
async function eligible() {
  const org = await q("SELECT name,member_no,org,position,division FROM org_members WHERE status='Aktif' AND (org='Ruang Pangan' AND period LIKE 'Aksanara%' OR org='Yayasan') ORDER BY CASE WHEN org='Ruang Pangan' THEN 0 ELSE 1 END, sort_no, id");
  const rows = await q("SELECT u.id,u.name,u.member_no,p.data FROM users u LEFT JOIN user_profiles p ON p.user_id=u.id WHERE u.active=1 AND u.role<>'alumni' AND u.username<>'admin'");
  const out = [];
  for (const r of rows) {
    const o = org.find((x) => (r.member_no && x.member_no === r.member_no) || norm(x.name) === norm(r.name)); if (!o) continue;
    let d = {}; try { d = JSON.parse(r.data || '{}'); } catch { /* abaikan */ } const tl = d?.identity?.tanggal_lahir;
    out.push({ id: r.id, name: (d?.identity?.nama_panggilan || '').trim() || o.name, full: o.name, position: o.position || '', division: o.division || '', md: /^\d{4}-\d{2}-\d{2}$/.test(tl || '') ? tl.slice(5) : '' });
  }
  return out;
}
const members = async () => (await eligible()).filter((m) => m.md);
const dayOf = (md, year) => (md === '02-29' && !leap(year) ? `${year}-02-28` : `${year}-${md}`);

async function inMonth(month, user) {
  const y = +month.slice(0, 4), mm = month.slice(5, 7); const ws = await q('SELECT celebrant_id,from_id FROM birthday_wishes WHERE year=?', y);
  const pic = await canAdd(user, 'ucapan_ultah'), hariIni = todayStr();
  return (await members()).filter((m) => dayOf(m.md, y).slice(5, 7) === mm).map((m) => ({ kartu: dayOf(m.md, y) <= hariIni && y === +hariIni.slice(0, 4) && (pic || m.id === user.id),  type: 'birthday', date: dayOf(m.md, y), kind: 'Ulang Tahun', name: m.name, full: m.full, position: m.position, division: m.division, loc: '', tag: '', userId: m.id, self: m.id === user.id, count: ws.filter((w) => w.celebrant_id === m.id).length, wished: ws.some((w) => w.celebrant_id === m.id && w.from_id === user.id) }));
}
/* notifikasi lonceng untuk yang berulang tahun: rekan yang merayakan hari ini */
async function received(user) {
  const t = todayStr(); const n = (await q1('SELECT COUNT(*) c FROM birthday_wishes WHERE celebrant_id=? AND year=? AND created_at>=?', user.id, +t.slice(0, 4), t)).c;
  return n ? [{ id: 'ultah', label: 'Selamat ulang tahun 🎂', project_name: `${n} rekan merayakan ulang tahunmu`, agenda_date: t, role: 'Terima kasih dari Rangkulan', link: '#/home' }] : [];
}
function router({ WRITE }) {
  const r = express.Router();
  r.post('/ultah/rayakan', WRITE, async (req, res) => {
    const id = parseInt(req.body.user_id, 10); if (!id) throw bad('Anggota tidak valid'); if (id === req.user.id) throw bad('Anda tidak dapat merayakan ulang tahun sendiri');
    const m = (await members()).find((x) => x.id === id); if (!m) throw new HttpError(404, 'Anggota tidak ditemukan');
    const t = todayStr(), y = +t.slice(0, 4); if (dayOf(m.md, y) !== t) throw bad('Perayaan hanya dapat dikirim pada hari ulang tahunnya');
    const ins = await run('INSERT INTO birthday_wishes(celebrant_id,from_id,year,created_at) VALUES(?,?,?,?) ON CONFLICT(celebrant_id,from_id,year) DO NOTHING', id, req.user.id, y, nowStr());
    if (ins.changes > 0 && (await q1('SELECT COUNT(*) c FROM birthday_wishes WHERE celebrant_id=? AND year=?', id, y)).c === 1) { // perayaan pertama hari itu: ajak seluruh anggota ikut merayakan (tanpa menyebut siapa perayunya)
      const all = (await eligible()).map((x) => x.id).filter((x) => x !== id && x !== req.user.id); await PUSH.sendToUsers(all, { title: 'Ulang tahun 🎂', body: `Hari ini ${m.name} berulang tahun. Ayo ikut merayakan di Rangkulan!`, url: '/#/home', tag: 'ultah-all-' + id }).catch(() => {}); }
    if (ins.changes > 0) await PUSH.sendToUsers([id], { title: 'Selamat ulang tahun 🎂', body: 'Seorang rekan merayakan ulang tahunmu di Rangkulan!', url: '/#/home', tag: 'ultah-' + id }).catch(() => {});
    res.status(201).json({ ok: true, count: (await q1('SELECT COUNT(*) c FROM birthday_wishes WHERE celebrant_id=? AND year=?', id, y)).c });
  });
  /* data kartu ucapan (gambar dibuat di browser): sejak hari H sampai akhir tahun berjalan (tanggal yang sudah lewat tetap bisa), untuk yang berulang tahun dan PIC (Otorisasi Menu: ucapan_ultah). Departemen: President = Executive, lainnya nama divisi */
  r.get('/ultah/kartu/:id', async (req, res) => {
    const id = parseInt(req.params.id, 10); const m = id ? (await members()).find((x) => x.id === id) : null; if (!m) throw new HttpError(404, 'Anggota tidak ditemukan');
    const t = todayStr(), tgl = dayOf(m.md, +t.slice(0, 4)); if (tgl > t) throw bad('Kartu ucapan baru dapat dibuat mulai hari ulang tahunnya');
    if (m.id !== req.user.id && !(await canAdd(req.user, 'ucapan_ultah'))) throw new HttpError(403, 'Anda belum diberi akses kartu ucapan ulang tahun. Hubungi administrator.');
    const ph = await q1('SELECT photo_ceremony FROM user_profiles WHERE user_id=?', id); if (!ph?.photo_ceremony) throw bad(`Foto seremoni ${m.name} belum diunggah di profil`);
    res.json({ nama: m.name, dept: m.position === 'President' ? 'Executive' : (m.division || m.position || ''), tanggal: tgl, photo: ph.photo_ceremony });
  });
  /* batalkan perayaan (seperti membatalkan like) */
  r.delete('/ultah/rayakan/:id', WRITE, async (req, res) => {
    const id = parseInt(req.params.id, 10); if (!id) throw bad('Anggota tidak valid'); const y = +todayStr().slice(0, 4);
    await run('DELETE FROM birthday_wishes WHERE celebrant_id=? AND from_id=? AND year=?', id, req.user.id, y);
    res.json({ ok: true, count: (await q1('SELECT COUNT(*) c FROM birthday_wishes WHERE celebrant_id=? AND year=?', id, y)).c });
  });
  return r;
}
/* nama tampil + department per nama lengkap (untuk koordinator aktivitas di kalender): nama panggilan bila ada akunnya */
async function directory() {
  const org = await q("SELECT name,division FROM org_members WHERE status='Aktif' AND (org='Ruang Pangan' AND period LIKE 'Aksanara%' OR org='Yayasan') ORDER BY CASE WHEN org='Ruang Pangan' THEN 0 ELSE 1 END, sort_no, id"); const map = new Map();
  for (const o of org) if (!map.has(norm(o.name))) map.set(norm(o.name), { name: o.name, division: o.division || '' });
  for (const m of await eligible()) { const k = norm(m.full); if (map.has(k)) map.get(k).name = m.name; }
  return (full) => map.get(norm(full)) || { name: full, division: '' };
}
module.exports = { router, inMonth, received, directory };
