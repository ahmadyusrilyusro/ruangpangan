'use strict';
/* Otorisasi menu: daftar nama yang boleh MENAMBAH data per menu (diatur administrator di Pengaturan).
   Melihat: semua pengguna sesuai kewenangan. Mengubah dan menghapus: administrator saja. */
const express = require('express');
const { q, run, tx, onInit, audit } = require('./db');
const { HttpError, bad } = require('./logic');

const MENUS = { foodrescue: 'Food Rescue', terima: 'Food Drive – Terima dan Pilah', distribusi: 'Food Drive – Distribusi', kondisi: 'Food Drive – Perbarui Kondisi stok (Layak → Tidak Layak). VP Social Impact dan TL Food Rescue and Food Drive otomatis berwenang; nama di sini menambah', sustainability: 'Food Sustainability & Campaign', mitra: 'Direktori Mitra', tetamu: 'Tetamu (Delegasi, Pemateri)', kemitraan: 'Kemitraan', pendanaan: 'Pendanaan',
  event: 'Event (Ruang Pangan Event, Acquisition & Recruitment, Memori dan Perayaan)', dokumen: 'Direktori Dokumen dan Aset', kebendaharaan: 'Direktori Kebendaharaan (Uang Kas: tambah transaksi)', konten: 'Manajemen Konten (merencanakan konten; VP dan Team Leader Media & Creative otomatis berwenang, nama di sini menambah)', formulir: 'Formulir Internal (Routine: membuat formulir)', izin_lapor: 'Tombol "Izinkan lapor tanpa presensi" (detail aktivitas terlewat)', ucapan_ultah: 'Poster Ucapan Ulang Tahun: tombol Unduh (semua anggota bisa melihat posternya; yang berulang tahun otomatis bisa mengunduh miliknya)' };
const KEYS = Object.keys(MENUS);

onInit(() => tx(async () => { await run('CREATE TABLE IF NOT EXISTS menu_add(id SERIAL PRIMARY KEY, menu TEXT NOT NULL, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, UNIQUE(menu, user_id))'); }));

const mine = async (user) => (user.role === 'admin' ? KEYS : (await q('SELECT menu FROM menu_add WHERE user_id=?', user.id)).map((x) => x.menu));
const canAdd = async (user, menu) => user.role === 'admin' || (await q('SELECT 1 x FROM menu_add WHERE user_id=? AND menu=?', user.id, menu)).length > 0;
/* middleware: boleh menambah bila administrator atau tercantum pada menu itu. `menu` boleh fungsi (req) → kunci menu */
const ADD = (menu) => async (req, res, next) => { const m = typeof menu === 'function' ? menu(req) : menu; if (await canAdd(req.user, m)) return next(); res.status(403).json({ error: `Anda belum diberi akses menambah pada menu ${MENUS[m] || m}. Hubungi administrator.` }); };

function router({ ADMIN }) {
  const r = express.Router();
  r.get('/akses/saya', async (req, res) => res.json({ menus: await mine(req.user) }));
  r.get('/akses', ADMIN, async (req, res) => {
    const rows = await q('SELECT a.menu, u.id, u.name, u.username FROM menu_add a JOIN users u ON u.id=a.user_id ORDER BY u.name');
    const users = await q("SELECT id, name, username, role FROM users WHERE active=1 AND role<>'alumni' ORDER BY name");
    res.json({ menus: KEYS.map((k) => ({ id: k, label: MENUS[k], users: rows.filter((x) => x.menu === k).map((x) => ({ id: x.id, name: x.name, username: x.username })) })), users });
  });
  r.put('/akses/:menu', ADMIN, async (req, res) => {
    if (!KEYS.includes(req.params.menu)) throw new HttpError(404, 'Menu tidak ditemukan');
    const ids = [...new Set((Array.isArray(req.body.user_ids) ? req.body.user_ids : []).map(Number))]; if (ids.some((n) => !Number.isInteger(n))) throw bad('Daftar pengguna tidak valid');
    const ok = new Set((await q("SELECT id FROM users WHERE active=1 AND role<>'alumni'")).map((x) => x.id)); if (ids.some((n) => !ok.has(n))) throw bad('Ada pengguna yang tidak sah (nonaktif atau Alumni)');
    await tx(async () => { await run('DELETE FROM menu_add WHERE menu=?', req.params.menu); for (const id of ids) await run('INSERT INTO menu_add(menu,user_id) VALUES(?,?)', req.params.menu, id); });
    await audit(req.user, 'UBAH', 'otorisasi menu', req.params.menu, `${ids.length} pengguna`, req.ip); res.json({ ok: true, total: ids.length });
  });
  return r;
}
module.exports = { MENUS, canAdd, mine, ADD, router };
