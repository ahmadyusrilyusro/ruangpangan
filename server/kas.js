'use strict';
/* Uang Kas (Direktori Kebendaharaan): iuran bulanan anggota Yayasan dan Ruang Pangan, 9 bulan (Okt 2026 – Juni 2027, tiga kuartal).
   Pembayaran harus penuh sesuai nominal per bulan dan mengisi bulan yang belum dibayar paling awal. Batas bayar tiap bulan: tanggal 28.
   Tabel (sheet) dan ringkasan dihitung dari data transaksi, jadi otomatis berubah. Data awal diimpor dari Excel (23 November 2026). */
const express = require('express');
const { q, q1, run, tx, onInit, nextCode, nowStr, todayStr, getSettings, setSetting, audit } = require('./db');
const { HttpError, bad, str, FILE_RE } = require('./logic');
const { ADD } = require('./akses');

const BULAN = [['2026-10', 'Okt'], ['2026-11', 'Nov'], ['2026-12', 'Des'], ['2027-01', 'Jan'], ['2027-02', 'Feb'], ['2027-03', 'Mar'], ['2027-04', 'Apr'], ['2027-05', 'Mei'], ['2027-06', 'Juni']];
const KUARTAL = [{ nama: 'Kuartal Rua', label: 'Q4 2026', dari: 0, sampai: 3 }, { nama: 'Kuartal Telu', label: 'Q1 2027', dari: 3, sampai: 6 }, { nama: 'Kuartal Pak', label: 'Q2 2027', dari: 6, sampai: 9 }];
const JATUH_TEMPO = 28; // tanggal batas bayar tiap bulan
const MANUAL = { 'Ahmad Yusril Yusro': 'HDLRP2005', Talitha: 'HDLRP2516' }; // nama di Excel yang tidak cocok otomatis dengan registri

onInit(() => tx(async () => {
  await run(`CREATE TABLE IF NOT EXISTS kas_member(id SERIAL PRIMARY KEY, urut INTEGER NOT NULL, member_no TEXT, name TEXT NOT NULL, org TEXT NOT NULL, divisi TEXT NOT NULL, team TEXT, posisi TEXT, nominal INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL)`);
  await run(`CREATE TABLE IF NOT EXISTS kas_transaksi(id SERIAL PRIMARY KEY, code TEXT UNIQUE NOT NULL, member_id INTEGER NOT NULL REFERENCES kas_member(id), jumlah_bulan INTEGER NOT NULL, nominal INTEGER NOT NULL, total INTEGER NOT NULL, bukti TEXT, tgl TEXT NOT NULL, sumber TEXT NOT NULL DEFAULT 'input', created_by INTEGER REFERENCES users(id), creator TEXT NOT NULL, created_at TEXT NOT NULL)`);
  await run(`CREATE TABLE IF NOT EXISTS kas_bayar(id SERIAL PRIMARY KEY, member_id INTEGER NOT NULL REFERENCES kas_member(id), bulan INTEGER NOT NULL CHECK(bulan BETWEEN 1 AND 9), jumlah INTEGER NOT NULL, transaksi_id INTEGER NOT NULL REFERENCES kas_transaksi(id) ON DELETE CASCADE, tgl TEXT, UNIQUE(member_id, bulan))`);
  if ((await getSettings()).seed_uang_kas === '1') return;
  const M = require('./members'); const data = require('./data/uang-kas.json'); const t = nowStr(); let tidakCocok = [];
  for (const k of data) {
    const hit = M.matchName(k.nama) || (MANUAL[k.nama] ? M.REGISTRY.find((r) => r.id === MANUAL[k.nama]) : null); if (!hit) tidakCocok.push(k.nama);
    const mid = (await run('INSERT INTO kas_member(urut,member_no,name,org,divisi,team,posisi,nominal,created_at) VALUES(?,?,?,?,?,?,?,?,?)', k.no, hit ? hit.id : null, hit ? hit.name : k.nama, /^Dewan/.test(k.divisi) ? 'Yayasan' : 'Ruang Pangan', k.divisi, k.team, k.posisi, k.nominal, t)).lastInsertRowid;
    const total = k.bayar.reduce((a, b) => a + b, 0); if (!total) continue;
    const tid = (await run("INSERT INTO kas_transaksi(code,member_id,jumlah_bulan,nominal,total,bukti,tgl,sumber,creator,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)", await nextCode('KAS', '2026'), mid, k.bayar.filter(Boolean).length, k.nominal, total, null, '2026-11-23', 'impor', 'Impor Excel 23 Nov 2026', t)).lastInsertRowid;
    for (let i = 0; i < 9; i++) if (k.bayar[i]) await run('INSERT INTO kas_bayar(member_id,bulan,jumlah,transaksi_id,tgl) VALUES(?,?,?,?,?)', mid, i + 1, k.bayar[i], tid, null);
  }
  await setSetting('seed_uang_kas', '1'); if (tidakCocok.length) console.warn('Uang Kas: nama tidak cocok dengan registri:', tidakCocok.join(', '));
}));

/* akses menambah transaksi: admin dan Tegar Ryamizard (sekali, saat pertama dipakai; admin dapat mengubahnya di Pengaturan › Otorisasi Menu) */
let granted = false;
async function ensureAkses() {
  if (granted) return; const s = await getSettings();
  if (s.seed_kas_akses !== '1') { await tx(async () => { await run("INSERT INTO menu_add(menu,user_id) SELECT 'kebendaharaan', id FROM users WHERE active=1 AND username='tegarryamizard' ON CONFLICT DO NOTHING"); await setSetting('seed_kas_akses', '1'); }); }
  granted = true;
}

const dueDate = (i) => `${BULAN[i][0]}-${JATUH_TEMPO}`;
async function load(f = {}) {
  const w = []; const a = []; if (f.org) { w.push('org=?'); a.push(f.org); } if (f.divisi) { w.push('divisi=?'); a.push(f.divisi); } if (f.team) { w.push('team=?'); a.push(f.team); }
  if (f.q) { w.push("name ILIKE ? ESCAPE '\\'"); a.push('%' + String(f.q).replace(/[\\%_]/g, (m) => '\\' + m) + '%'); }
  const ms = await q(`SELECT * FROM kas_member ${w.length ? 'WHERE ' + w.join(' AND ') : ''} ORDER BY urut`, ...a);
  const ps = ms.length ? await q(`SELECT member_id,bulan,jumlah,tgl FROM kas_bayar WHERE member_id IN (${ms.map(() => '?').join(',')})`, ...ms.map((m) => m.id)) : [];
  return ms.map((m) => { const bayar = Array(9).fill(0); for (const p of ps) if (p.member_id === m.id) bayar[p.bulan - 1] = p.jumlah; const total = bayar.reduce((x, y) => x + y, 0);
    return { id: m.id, no: m.urut, member_no: m.member_no, name: m.name, org: m.org, divisi: m.divisi, team: m.team || '', posisi: m.posisi || '', nominal: m.nominal, bayar, total, progres: m.nominal > 0 ? total / (m.nominal * 9) : 0 }; });
}
const bulanLabels = (idx) => idx.map((i) => BULAN[i][1]).join(', ');

module.exports = function kasRouter({ ADMIN, idem }) {
  const r = express.Router();
  const guard = async (req, res, next) => { if (req.user.role === 'alumni') return res.status(403).json({ error: 'Uang Kas untuk anggota Yayasan dan Ruang Pangan' }); await ensureAkses(); next(); };
  r.use('/kas', guard);
  const filt = (req) => ({ org: str(req.query.org), divisi: str(req.query.divisi), team: str(req.query.team), q: str(req.query.q, 80) });

  r.get('/kas', async (req, res) => {
    const rows = await load(filt(req)); const all = await q('SELECT org,divisi,team FROM kas_member ORDER BY urut');
    const opsi = []; for (const x of all) if (!opsi.some((o) => o.org === x.org && o.divisi === x.divisi && o.team === (x.team || ''))) opsi.push({ org: x.org, divisi: x.divisi, team: x.team || '' });
    const perBulan = BULAN.map((_, i) => ({ jumlah: rows.reduce((s, x) => s + x.bayar[i], 0), anggota: rows.filter((x) => x.bayar[i] > 0).length }));
    const { canAdd } = require('./akses');
    res.json({ bulan: BULAN.map(([key, label], i) => ({ key, label, jatuh_tempo: dueDate(i) })), kuartal: KUARTAL, rows, opsi, per_bulan: perBulan.map((x) => ({ ...x, progres: rows.length ? x.anggota / rows.length : 0 })),
      total: { nominal: rows.reduce((s, x) => s + x.nominal, 0), terkumpul: rows.reduce((s, x) => s + x.total, 0) }, can_add: await canAdd(req.user, 'kebendaharaan'), is_admin: req.user.role === 'admin', jatuh_tempo_tgl: JATUH_TEMPO });
  });
  r.get('/kas/anggota', async (req, res) => res.json({ rows: (await load()).map((x) => ({ id: x.id, name: x.name, org: x.org, divisi: x.divisi, team: x.team, nominal: x.nominal, belum: x.bayar.map((v, i) => (v ? -1 : i)).filter((i) => i >= 0), belum_label: x.bayar.map((v, i) => (v ? null : BULAN[i][1])).filter(Boolean) })) }));
  r.get('/kas/riwayat', async (req, res) => {
    const f = filt(req); const w = []; const a = []; if (f.org) { w.push('m.org=?'); a.push(f.org); } if (f.divisi) { w.push('m.divisi=?'); a.push(f.divisi); } if (f.team) { w.push('m.team=?'); a.push(f.team); }
    if (f.q) { w.push("m.name ILIKE ? ESCAPE '\\'"); a.push('%' + f.q.replace(/[\\%_]/g, (m) => '\\' + m) + '%'); }
    const W = w.length ? 'WHERE ' + w.join(' AND ') : ''; const page = Math.max(1, parseInt(req.query.page, 10) || 1); const limit = Math.min(50, Math.max(1, parseInt(req.query.limit, 10) || 5));
    const total = (await q1(`SELECT COUNT(*) c FROM kas_transaksi t JOIN kas_member m ON m.id=t.member_id ${W}`, ...a)).c;
    const rows = await q(`SELECT t.id,t.code,t.tgl,t.jumlah_bulan,t.nominal,t.total,t.bukti,t.sumber,t.creator,m.name,m.divisi FROM kas_transaksi t JOIN kas_member m ON m.id=t.member_id ${W} ORDER BY t.tgl DESC, t.id DESC LIMIT ${limit} OFFSET ${(page - 1) * limit}`, ...a);
    const bs = rows.length ? await q(`SELECT transaksi_id,bulan FROM kas_bayar WHERE transaksi_id IN (${rows.map(() => '?').join(',')}) ORDER BY bulan`, ...rows.map((x) => x.id)) : [];
    res.json({ total, page, pages: Math.max(1, Math.ceil(total / limit)), rows: rows.map((x) => ({ ...x, bulan: bulanLabels(bs.filter((b) => b.transaksi_id === x.id).map((b) => b.bulan - 1)), can_delete: req.user.role === 'admin' })) });
  });
  r.post('/kas/transaksi', ADD('kebendaharaan'), idem, async (req, res) => {
    const n = Number(req.body.jumlah_bulan); if (!Number.isInteger(n) || n < 1 || n > 9) throw bad('Jumlah bulan pembayaran harus 1 sampai 9');
    const bukti = str(req.body.bukti, 80); if (!FILE_RE.test(bukti) || bukti.endsWith('.pdf') || !(await require('./storage').exists(bukti))) throw bad('Upload foto bukti pembayaran terlebih dulu (maksimal 2,5 MB)');
    const out = await tx(async () => {
      const m = await q1('SELECT * FROM kas_member WHERE id=?', req.body.member_id); if (!m) throw new HttpError(404, 'Anggota tidak ditemukan');
      if (!(m.nominal > 0)) throw bad('Nominal uang kas anggota ini belum diatur (hubungi admin)');
      const paid = new Set((await q('SELECT bulan FROM kas_bayar WHERE member_id=?', m.id)).map((x) => x.bulan)); const free = []; for (let i = 1; i <= 9; i++) if (!paid.has(i)) free.push(i);
      if (n > free.length) throw bad(free.length ? `Anggota ini hanya memiliki ${free.length} bulan yang belum dibayar` : 'Uang kas anggota ini sudah lunas 9 bulan');
      const bulan = free.slice(0, n); const total = m.nominal * n; const t = nowStr(); const tgl = todayStr(); const year = tgl.slice(0, 4);
      const tid = (await run('INSERT INTO kas_transaksi(code,member_id,jumlah_bulan,nominal,total,bukti,tgl,sumber,created_by,creator,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)', await nextCode('KAS', year), m.id, n, m.nominal, total, bukti, tgl, 'input', req.user.id, req.user.name, t)).lastInsertRowid;
      for (const b of bulan) await run('INSERT INTO kas_bayar(member_id,bulan,jumlah,transaksi_id,tgl) VALUES(?,?,?,?,?)', m.id, b, m.nominal, tid, tgl);
      return { id: tid, nama: m.name, bulan: bulanLabels(bulan.map((b) => b - 1)), total };
    });
    await audit(req.user, 'TAMBAH', 'uang kas', out.id, `${out.nama} · ${out.bulan} · Rp${out.total}`, req.ip); res.status(201).json(out);
  });
  r.delete('/kas/transaksi/:id', ADMIN, async (req, res) => {
    const t = await q1('SELECT t.id,t.code,m.name FROM kas_transaksi t JOIN kas_member m ON m.id=t.member_id WHERE t.id=?', req.params.id); if (!t) throw new HttpError(404, 'Transaksi tidak ditemukan');
    await run('DELETE FROM kas_transaksi WHERE id=?', t.id); await audit(req.user, 'HAPUS', 'uang kas', t.code, t.name, req.ip); res.json({ ok: true });
  });
  r.put('/kas/anggota/:id/nominal', ADMIN, async (req, res) => {
    const n = Number(req.body.nominal); if (!Number.isInteger(n) || n < 0 || n > 1000000) throw bad('Nominal harus bilangan bulat 0 sampai 1.000.000');
    const m = await q1('SELECT id,name,nominal FROM kas_member WHERE id=?', req.params.id); if (!m) throw new HttpError(404, 'Anggota tidak ditemukan');
    await run('UPDATE kas_member SET nominal=? WHERE id=?', n, m.id); await audit(req.user, 'UBAH', 'nominal uang kas', m.id, `${m.name}: ${m.nominal} → ${n}`, req.ip); res.json({ ok: true });
  });
  r.get('/kas/ringkasan', async (req, res) => {
    const rows = await load(); const divisi = [];
    for (const x of rows) { let d = divisi.find((v) => v.divisi === x.divisi); if (!d) divisi.push(d = { divisi: x.divisi, org: x.org, anggota: 0, sudah_bayar: 0, iuran: 0, terkumpul: 0, progres: 0 }); d.anggota++; if (x.total > 0) d.sudah_bayar++; d.iuran += x.nominal; d.terkumpul += x.total; d.progres += x.progres; }
    for (const d of divisi) d.progres = d.anggota ? d.progres / d.anggota : 0;
    const bulan = BULAN.map(([key, label], i) => ({ key, label, kuartal: ((k) => `${k.nama} (${k.label})`)(KUARTAL.find((k) => i >= k.dari && i < k.sampai)), pemasukan: rows.reduce((s, x) => s + x.bayar[i], 0), anggota: rows.filter((x) => x.bayar[i] > 0).length }));
    res.json({ divisi, bulan, total: { anggota: rows.length, terkumpul: rows.reduce((s, x) => s + x.total, 0), iuran: rows.reduce((s, x) => s + x.nominal, 0) } });
  });
  return r;
};
