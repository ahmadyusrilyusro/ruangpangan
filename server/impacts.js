'use strict';
/* Papan IMPACTS: peringkat keaktifan anggota Ruang Pangan (Aksanara) per kuartal kalender, dari buku poin (server/poin.js).
   Poin dikunci saat dicatat; halaman ini hanya membaca buku poin dan menambahkan penilaian Innovative. Pengaturan semua variabel ada di Pengaturan › Papan IMPACTS. */
const express = require('express');
const { q, q1, run, getSettings, setSetting, audit, todayStr, nowStr, nextCode } = require('./db');
const { HttpError, bad, str } = require('./logic');
const { aliases } = require('./foodrescue');
const PO = require('./poin');

const POS = { President: 'P', 'Vice President': 'VP', 'Team Leader': 'TL', 'Team Member': 'TM' };
const FIRST = [2026, 4]; // penilaian Aksanara dimulai Q4 2026
const ORDER = ['A', 'P', 'C', 'S', 'M', 'T', 'I'];
function quarterList() {
  const t = todayStr(); const y = +t.slice(0, 4), n = Math.floor((+t.slice(5, 7) - 1) / 3) + 1; const out = []; let cy = FIRST[0], cq = FIRST[1];
  while (cy < y || (cy === y && cq <= n)) { out.push(`${cy}-Q${cq}`); if (++cq > 4) { cq = 1; cy++; } }
  if (!out.length) out.push(`${FIRST[0]}-Q${FIRST[1]}`);
  return out.reverse(); // terbaru di atas
}
const round1 = PO.round1;

async function board(kuartal, user) {
  const Pm = await PO.params(); const seen = new Set(); const members = [];
  for (const m of await q("SELECT name,position,division,team,member_no FROM org_members WHERE org='Ruang Pangan' AND period LIKE 'Aksanara%' AND status='Aktif' ORDER BY sort_no, id")) if (!seen.has(m.name)) { seen.add(m.name); members.push(m); }
  const led = await q('SELECT member_no, aspek, variabel, SUM(jumlah) j, SUM(poin) p FROM impacts_poin WHERE kuartal=? AND dibatalkan=0 GROUP BY member_no, aspek, variabel', kuartal);
  const inn = new Map((await q('SELECT assessee, v_diskusi+v_inisiatif+v_kreatif+v_empati+v_terbuka s FROM impacts_innovative WHERE kuartal=?', kuartal)).map((x) => [x.assessee, x.s]));
  const al = await aliases(user);
  const rows = members.map((m) => {
    const sc = { I: 0, M: 0, T: 0, P: 0, A: 0, C: 0, S: 0 }; const rincian = [];
    for (const l of led) if (l.member_no && l.member_no === m.member_no) { sc[l.aspek] += l.p; rincian.push({ aspek: l.aspek, label: PO.label(l.variabel, l.aspek), jumlah: round1(l.j), poin: l.j ? round1(l.p / l.j) : l.p, subtotal: round1(l.p) }); }
    const dinilai = inn.has(m.name); sc.I = dinilai ? inn.get(m.name) : Pm.innovative_default * 5;
    rincian.push({ aspek: 'I', label: dinilai ? 'Penilaian Innovative' : 'Penilaian Innovative (belum dinilai: nilai bawaan)', jumlah: 5, poin: round1(sc.I / 5), subtotal: sc.I });
    for (const k of Object.keys(sc)) sc[k] = round1(sc[k]);
    return { name: m.name, posisi: POS[m.position] || m.position || '', departemen: m.division || '', tim: m.team || '', ...sc, total: round1(Object.values(sc).reduce((s, v) => s + v, 0)), rincian: rincian.filter((x) => x.subtotal !== 0 || x.aspek === 'I'), me: al.has(m.name) };
  }).sort((a, b) => b.total - a.total || a.name.localeCompare(b.name, 'id'));
  let rank = 0, prev = null; rows.forEach((r, i) => { if (r.total !== prev) { rank = i + 1; prev = r.total; } r.rank = rank; }); // poin sama = peringkat sama
  return rows;
}

module.exports = function impactsRouter() {
  const r = express.Router();
  const admin = (req) => { if (req.user.role !== 'admin') throw new HttpError(403, 'Hanya untuk administrator'); };
  r.get('/impacts/settings', async (req, res) => {
    admin(req); const P = await PO.params(); const s = await getSettings();
    res.json({ groups: ORDER.map((a) => ({ aspek: a, nama: PO.ASPEK[a], items: PO.PARAMS.filter((p) => p.aspek === a).map((p) => ({ key: p.key, label: p.label, unit: p.unit, tipe: p.tipe, def: p.def, value: P[p.key] })) })), fib: PO.FIB_ALL, kuartal_list: quarterList(), diperbarui: s.impacts_updated_at || null });
  });
  r.put('/impacts/settings', async (req, res) => { admin(req); const out = PO.validate(req.body.values || {}); await setSetting('impacts_params', JSON.stringify(out)); await audit(req.user, 'UBAH', 'papan impacts', 'parameter', out, req.ip); res.json({ ok: true }); });
  r.post('/impacts/hitung-ulang', async (req, res) => {
    admin(req); const k = str(req.body.kuartal); if (k && !quarterList().includes(k)) throw bad('Kuartal tidak valid');
    await PO.recompute(k || null); await audit(req.user, 'HITUNG_ULANG', 'papan impacts', k || 'semua kuartal', null, req.ip); res.json({ ok: true, diperbarui: (await getSettings()).impacts_updated_at });
  });
  /* koreksi poin manual (admin): baris buku poin bersumber 'manual', tidak tersentuh sinkronisasi; dibatalkan, bukan dihapus */
  r.get('/impacts/koreksi', async (req, res) => { admin(req); const seen = new Set(); const anggota = []; for (const m of await q("SELECT name,member_no FROM org_members WHERE org='Ruang Pangan' AND period LIKE 'Aksanara%' AND status='Aktif' AND member_no IS NOT NULL ORDER BY sort_no, id")) if (!seen.has(m.member_no)) { seen.add(m.member_no); anggota.push(m); }
    res.json({ rows: await q("SELECT id,kuartal,name,member_no,aspek,poin,catatan,dibatalkan,created_at FROM impacts_poin WHERE sumber='manual' ORDER BY id DESC LIMIT 200"), aspek: PO.ASPEK, anggota, kuartal_list: quarterList() }); });
  r.post('/impacts/koreksi', async (req, res) => {
    admin(req); const kuartal = str(req.body.kuartal); if (!quarterList().includes(kuartal)) throw bad('Kuartal tidak valid'); const aspek = str(req.body.aspek); if (!PO.ASPEK[aspek]) throw bad('Perspective tidak valid');
    const m = await q1("SELECT name,member_no FROM org_members WHERE org='Ruang Pangan' AND period LIKE 'Aksanara%' AND status='Aktif' AND member_no=? LIMIT 1", str(req.body.member_no)); if (!m) throw bad('Pilih anggota Ruang Pangan');
    const poin = Number(req.body.poin); if (!Number.isInteger(poin) || poin === 0 || Math.abs(poin) > 100) throw bad('Poin harus bilangan bulat bukan nol (maksimal ±100)'); const alasan = str(req.body.alasan, 300); if (!alasan) throw bad('Alasan koreksi wajib diisi');
    const ref = await nextCode('KRS', kuartal.slice(0, 4)); await run("INSERT INTO impacts_poin(kuartal,member_no,name,aspek,variabel,sumber,ref,jumlah,poin_satuan,poin,catatan,created_by,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)", kuartal, m.member_no, m.name, aspek, 'koreksi', 'manual', ref, 1, poin, poin, alasan, req.user.id, nowStr());
    await audit(req.user, 'KOREKSI_POIN', 'papan impacts', ref, `${kuartal} · ${m.name} · ${aspek} ${poin > 0 ? '+' : ''}${poin} · ${alasan}`, req.ip); res.status(201).json({ ok: true, ref });
  });
  r.delete('/impacts/koreksi/:id', async (req, res) => {
    admin(req); const k = await q1("SELECT id,ref,name FROM impacts_poin WHERE id=? AND sumber='manual'", req.params.id); if (!k) throw new HttpError(404, 'Koreksi tidak ditemukan');
    await run('UPDATE impacts_poin SET dibatalkan=1 WHERE id=?', k.id); await audit(req.user, 'BATAL_KOREKSI', 'papan impacts', k.ref, k.name, req.ip); res.json({ ok: true });
  });
  r.get('/impacts', async (req, res) => {
    await PO.sync(); const list = quarterList(); const kuartal = list.includes(req.query.kuartal) ? req.query.kuartal : list[0];
    const rows = await board(kuartal, req.user); const me = rows.find((x) => x.me) || null;
    res.json({ kuartal, kuartal_list: list, rows, me: me ? { name: me.name, rank: me.rank, total: me.total } : null, departemen: [...new Set(rows.map((x) => x.departemen).filter(Boolean))].sort(), belum_tersedia: [], menunggu: ['A'], aspek: PO.ASPEK, diperbarui: (await getSettings()).impacts_updated_at || null });
  });
  return r;
};
module.exports.quarterList = quarterList;
