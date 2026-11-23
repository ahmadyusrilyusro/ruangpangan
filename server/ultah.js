'use strict';
/* Ulang tahun anggota di kalender Agenda + tombol "Rayakan". Hanya bulan-tanggal yang ditampilkan (tahun lahir tidak dibuka).
   Merayakan hanya pada hari H, sekali per orang per tahun; yang berulang tahun mendapat notifikasi (lonceng + push). */
const express = require('express');
const { q, q1, run, tx, onInit, nowStr, todayStr } = require('./db');
const { HttpError, bad } = require('./logic');
const PUSH = require('./push');

onInit(() => tx(async () => { await run('CREATE TABLE IF NOT EXISTS birthday_wishes(id SERIAL PRIMARY KEY, celebrant_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, from_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, year INTEGER NOT NULL, created_at TEXT NOT NULL, UNIQUE(celebrant_id, from_id, year))'); }));

const pad = (n) => String(n).padStart(2, '0');
const leap = (y) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
/* anggota aktif dengan tanggal lahir terisi → [{id, name, md:'MM-DD'}] */
async function members() {
  const rows = await q("SELECT u.id,u.name,p.data FROM users u JOIN user_profiles p ON p.user_id=u.id WHERE u.active=1 AND u.role<>'alumni' AND u.username<>'admin'");
  const out = []; for (const r of rows) { let d; try { d = JSON.parse(r.data); } catch { continue; } const tl = d?.identity?.tanggal_lahir; if (!/^\d{4}-\d{2}-\d{2}$/.test(tl || '')) continue; out.push({ id: r.id, name: (d.identity.nama_panggilan || '').trim() || r.name, full: r.name, md: tl.slice(5) }); }
  return out;
}
const dayOf = (md, year) => (md === '02-29' && !leap(year) ? `${year}-02-28` : `${year}-${md}`);

async function inMonth(month, user) {
  const y = +month.slice(0, 4), mm = month.slice(5, 7); const ws = await q('SELECT celebrant_id,from_id FROM birthday_wishes WHERE year=?', y);
  return (await members()).filter((m) => dayOf(m.md, y).slice(5, 7) === mm).map((m) => ({ type: 'birthday', date: dayOf(m.md, y), kind: 'Ulang Tahun', name: m.name, loc: '', tag: '', userId: m.id, self: m.id === user.id, count: ws.filter((w) => w.celebrant_id === m.id).length, wished: ws.some((w) => w.celebrant_id === m.id && w.from_id === user.id) }));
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
    if (ins.changes > 0) await PUSH.sendToUsers([id], { title: 'Selamat ulang tahun 🎂', body: `${req.user.name} merayakan ulang tahunmu di Rangkulan!`, url: '/#/home', tag: 'ultah-' + id }).catch(() => {});
    res.status(201).json({ ok: true, count: (await q1('SELECT COUNT(*) c FROM birthday_wishes WHERE celebrant_id=? AND year=?', id, y)).c });
  });
  return r;
}
module.exports = { router, inMonth, received };
