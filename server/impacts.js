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

/* hak melihat rincian: sendiri; TL: TM di timnya; VP: TM+TL di departemennya; President: TM+TL+VP; anggota Yayasan dan admin: semua */
async function viewerRule(user) {
  if (user.role === 'admin') return () => true;
  const al = [...await aliases(user)]; const rows = await q(`SELECT org,position,division,team,period,name FROM org_members WHERE status='Aktif' AND (member_no=? OR name IN (${al.map(() => '?').join(',')}))`, user.member_no || '', ...al);
  if (rows.some((r) => r.org === 'Yayasan')) return () => true;
  const me = rows.find((r) => r.org === 'Ruang Pangan' && String(r.period || '').startsWith('Aksanara')); const code = { President: 'P', 'Vice President': 'VP', 'Team Leader': 'TL', 'Team Member': 'TM' }[me && me.position];
  return (r) => r.me || (code === 'P' && ['TM', 'TL', 'VP'].includes(r.posisi)) || (code === 'VP' && ['TM', 'TL'].includes(r.posisi) && !!me.division && r.departemen === me.division) || (code === 'TL' && r.posisi === 'TM' && !!me.team && r.tim === me.team);
}
async function board(kuartal, user) {
  const Pm = await PO.params(); const seen = new Set(); const members = [];
  for (const m of await q("SELECT name,position,division,team,member_no FROM org_members WHERE org='Ruang Pangan' AND period LIKE 'Aksanara%' AND status='Aktif' ORDER BY sort_no, id")) if (!seen.has(m.name)) { seen.add(m.name); members.push(m); }
  const led = await q('SELECT member_no, aspek, variabel, SUM(jumlah) j, SUM(poin) p FROM impacts_poin WHERE kuartal=? AND dibatalkan=0 GROUP BY member_no, aspek, variabel', kuartal);
  const inn = new Map((await q('SELECT assessee, v_diskusi+v_inisiatif+v_kreatif+v_empati+v_terbuka s FROM impacts_innovative WHERE kuartal=?', kuartal)).map((x) => [x.assessee, x.s]));
  const al = await aliases(user);
  const rows = members.map((m) => {
    const sc = { I: 0, M: 0, T: 0, P: 0, A: 0, C: 0, S: 0 }; const rincian = [];
    for (const l of led) if (l.member_no && l.member_no === m.member_no) { sc[l.aspek] += l.p; rincian.push({ aspek: l.aspek, label: PO.label(l.variabel, l.aspek), jumlah: round1(l.j), poin: l.j ? round1(l.p / l.j) : l.p, subtotal: round1(l.p), ...(l.variabel === 'dampak' ? { ket: `Rp${String(Math.round(l.j * 100000)).replace(/\B(?=(\d{3})+(?!\d))/g, '.')} × ${Pm.dampak_per_100rb} poin per Rp100.000, maksimal ${Pm.dampak_maks} poin per aktivitas` } : {}) }); }
    const dinilai = inn.has(m.name); sc.I = dinilai ? inn.get(m.name) : Pm.innovative_default * 5;
    rincian.push({ aspek: 'I', label: dinilai ? 'Penilaian Innovative' : 'Penilaian Innovative (belum dinilai: nilai bawaan)', jumlah: 5, poin: round1(sc.I / 5), subtotal: sc.I });
    for (const k of Object.keys(sc)) sc[k] = round1(sc[k]);
    return { name: m.name, posisi: POS[m.position] || m.position || '', departemen: m.division || '', tim: m.team || '', ...sc, total: round1(Object.values(sc).reduce((s, v) => s + v, 0)), rincian: rincian.filter((x) => x.subtotal !== 0 || x.aspek === 'I'), me: al.has(m.name) };
  }).sort((a, b) => b.total - a.total || a.name.localeCompare(b.name, 'id'));
  let rank = 0, prev = null; rows.forEach((r, i) => { if (r.total !== prev) { rank = i + 1; prev = r.total; } r.rank = rank; }); // poin sama = peringkat sama
  const can = await viewerRule(user); for (const r of rows) { r.bisa_detail = !!can(r); if (!r.bisa_detail) r.rincian = null; } // rincian hanya dikirim untuk yang berhak dilihat
  return rows;
}

const { GROUPS } = require('./kegiatan');
const PRES = require('./presensi');
const TIPE_FR = { rescue: 'Food Rescue', terima: 'Food Drive – Terima dan Pilah', distribusi: 'Food Drive – Distribusi' };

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
  /* daftar aktivitas yang dilaporkan dan masuk hitungan IMPACTS (admin dapat mengecualikan satu per satu) */
  r.get('/impacts/aktivitas', async (req, res) => {
    admin(req); const kq = str(req.query.kuartal); const rows = [];
    const hadirFr = new Map((await q('SELECT activity_id, COUNT(*) c FROM fr_participants WHERE actual_role IS NOT NULL GROUP BY activity_id')).map((x) => [x.activity_id, x.c])); const hadirKg = new Map((await q('SELECT activity_id, COUNT(*) c FROM kg_participants WHERE hadir=1 GROUP BY activity_id')).map((x) => [x.activity_id, x.c]));
    const pres = new Map((await q('SELECT s.src,s.act_id, COUNT(p.id) n FROM presensi_sesi s LEFT JOIN presensi_aktivitas p ON p.sesi_id=s.id GROUP BY s.src,s.act_id')).map((x) => [`${x.src}:${x.act_id}`, x.n]));
    const poin = new Map((await q("SELECT ref, SUM(poin) p FROM impacts_poin WHERE sumber='aktivitas' AND dibatalkan=0 GROUP BY ref")).map((x) => [x.ref, x.p])); const ex = new Set((await q('SELECT src,act_id FROM impacts_exclude')).map((x) => `${x.src}:${x.act_id}`));
    const push = (src, id, code, title, jenis, aspek, date, hadir) => { const k = `${src}:${id}`; const kuartal = PO.KUARTAL_ID(date); rows.push({ src, id, code, title, jenis, aspek, date, kuartal, hadir: hadir || 0, presensi: pres.has(k) ? pres.get(k) : null, poin: round1(poin.get(k) || 0), dihitung: !ex.has(k), periode: kuartal >= PO.FIRST }); };
    for (const g of await q("SELECT g.id,g.code,g.kind,a.id act_id,a.act_date,p.name title FROM fr_agendas g JOIN fr_activities a ON a.id=g.activity_id JOIN fr_projects p ON p.id=g.project_id WHERE g.status='Selesai'")) push('fr', g.id, g.code, g.title, TIPE_FR[g.kind] || 'Food Rescue', 'S', g.act_date, hadirFr.get(g.act_id));
    for (const a of await q("SELECT id,code,title,grp,act_date FROM kg_activities WHERE status='Selesai'")) push('kg', a.id, a.code, a.title, GROUPS[a.grp] ? GROUPS[a.grp][0] : a.grp, PO.aspekOfGrp(a.grp), a.act_date, hadirKg.get(a.id));
    const all = rows.filter((x) => !kq || x.kuartal === kq).sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id);
    for (const x of all) { try { x.belum_presensi = (await PRES.banding(x.src, x.id)).belum; } catch (_) { x.belum_presensi = 0; } } // yang seharusnya presensi tetapi belum tercatat
    res.json({ rows: all, kuartal_list: [...new Set(rows.map((x) => x.kuartal))].sort().reverse() });
  });
  r.put('/impacts/aktivitas/:src/:id', async (req, res) => {
    admin(req); const src = req.params.src; if (!['kg', 'fr'].includes(src) || !/^\d+$/.test(req.params.id)) throw new HttpError(404, 'Aktivitas tidak ditemukan');
    const ok = await q1(src === 'kg' ? "SELECT id FROM kg_activities WHERE id=? AND status='Selesai'" : "SELECT id FROM fr_agendas WHERE id=? AND status='Selesai'", req.params.id); if (!ok) throw new HttpError(404, 'Aktivitas yang sudah dilaporkan tidak ditemukan');
    if (req.body.dihitung === false) await run('INSERT INTO impacts_exclude(src,act_id) VALUES(?,?) ON CONFLICT DO NOTHING', src, ok.id); else await run('DELETE FROM impacts_exclude WHERE src=? AND act_id=?', src, ok.id);
    await PO.sync(true); await audit(req.user, req.body.dihitung === false ? 'KECUALIKAN' : 'HITUNG', 'aktivitas impacts', `${src}:${ok.id}`, null, req.ip); res.json({ ok: true });
  });
  r.get('/impacts', async (req, res) => {
    await PO.sync(); const list = quarterList(); const kuartal = list.includes(req.query.kuartal) ? req.query.kuartal : list[0];
    const rows = await board(kuartal, req.user); const me = rows.find((x) => x.me) || null;
    res.json({ kuartal, kuartal_list: list, rows, me: me ? { name: me.name, rank: me.rank, total: me.total } : null, departemen: [...new Set(rows.map((x) => x.departemen).filter(Boolean))].sort(), belum_tersedia: [], menunggu: ['A'], aspek: PO.ASPEK, diperbarui: (await getSettings()).impacts_updated_at || null });
  });
  return r;
};
module.exports.quarterList = quarterList;
