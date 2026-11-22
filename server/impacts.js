'use strict';
/* Papan IMPACTS: peringkat keaktifan anggota Ruang Pangan (Aksanara) per kuartal kalender, dari poin yang bertambah per kejadian.
   Skor dihitung langsung dari data (laporan Food Rescue/Drive, kelengkapan profil), jadi otomatis berubah setiap ada laporan baru.
   Aspek yang datanya belum ada di Rangkulan (Innovative, Memory, Thriving) tampil '–' dan belum dihitung. */
const express = require('express');
const { q, getSettings, setSetting, audit, todayStr } = require('./db');
const { HttpError, bad, r3 } = require('./logic');
const { completeness, progressRows } = require('./profile');
const { aliases } = require('./foodrescue');

/* Variabel poin (dapat diubah admin di Pengaturan › Papan IMPACTS). aktif=false: datanya belum tersedia, nilai tetap disimpan untuk nanti. */
const VARS = [
  { key: 'active_project_hadir', aspek: 'A', label: 'Hadir di project (Food Rescue, Terima, Distribusi)', unit: 'poin per kegiatan', def: 10, aktif: true },
  { key: 'active_tidak_hadir', aspek: 'A', label: 'Ditugaskan tetapi tidak hadir', unit: 'poin per kejadian (negatif = pengurang)', def: -5, aktif: true },
  { key: 'active_profil_lengkap', aspek: 'A', label: 'Profil lengkap 100%', unit: 'poin per kuartal', def: 5, aktif: true },
  { key: 'active_partnership_hadir', aspek: 'A', label: 'Hadir di partnership', unit: 'poin per kegiatan', def: 10, aktif: false },
  { key: 'active_konfirmasi_tepat', aspek: 'A', label: 'Konfirmasi kehadiran tepat waktu', unit: 'poin per konfirmasi', def: 2, aktif: false },
  { key: 'active_hadir_sesuai_konfirmasi', aspek: 'A', label: 'Hadir sesuai konfirmasi', unit: 'poin per kegiatan', def: 3, aktif: false },
  { key: 'active_konfirmasi_tidak_datang', aspek: 'A', label: 'Konfirmasi hadir tetapi tidak datang', unit: 'poin per kejadian (negatif = pengurang)', def: -5, aktif: false },
  { key: 'active_tidak_konfirmasi', aspek: 'A', label: 'Tidak melakukan konfirmasi', unit: 'poin per kejadian (negatif = pengurang)', def: -3, aktif: false },
  { key: 'passionate_tambahan', aspek: 'P', label: 'Ikut kegiatan tanpa ditugaskan (pengganti / tambahan)', unit: 'poin per kegiatan', def: 8, aktif: true },
  { key: 'collab_koordinator', aspek: 'C', label: 'Menjadi koordinator', unit: 'poin per kegiatan', def: 8, aktif: true },
  { key: 'collab_panitia', aspek: 'C', label: 'Kepanitiaan (input manual)', unit: 'poin per kepanitiaan', def: 5, aktif: false },
  { key: 'social_per_100rb', aspek: 'S', label: 'Dampak rupiah dari kegiatan yang diikuti', unit: 'poin per Rp100.000', def: 1, aktif: true },
  { key: 'memory_event', aspek: 'M', label: 'Hadir Event (non Academy/Catalyst)', unit: 'poin per event', def: 6, aktif: false },
  { key: 'thriving_academy_catalyst', aspek: 'T', label: 'Hadir Event Academy atau Catalyst', unit: 'poin per event', def: 8, aktif: false },
  { key: 'thriving_luar', aspek: 'T', label: 'Pencapaian di luar Ruang Pangan (terverifikasi)', unit: 'poin per pencapaian', def: 10, aktif: false },
  { key: 'innovative_pengali', aspek: 'I', label: 'Penilaian Innovative (skor 1–5 dikali angka ini)', unit: 'pengali', def: 4, aktif: false },
];
const ASPEK = { I: 'Innovative', M: 'Memory', P: 'Passionate', A: 'Active', C: 'Collaborative', T: 'Thriving', S: 'Social Oriented' };
const POS = { President: 'P', 'Vice President': 'VP', 'Team Leader': 'TL', 'Team Member': 'TM' };
const FIRST = [2026, 4]; // penilaian Aksanara dimulai Q4 2026 (Q3 2026 tidak dihitung)

async function points() {
  let saved = {}; try { saved = JSON.parse((await getSettings()).impacts_points || '{}'); } catch (_) { /* pakai bawaan */ }
  return Object.fromEntries(VARS.map((v) => [v.key, Number.isFinite(Number(saved[v.key])) && saved[v.key] !== undefined && saved[v.key] !== null && saved[v.key] !== '' ? Number(saved[v.key]) : v.def]));
}
function quarterList() {
  const t = todayStr(); const y = +t.slice(0, 4), n = Math.floor((+t.slice(5, 7) - 1) / 3) + 1; const out = []; let cy = FIRST[0], cq = FIRST[1];
  while (cy < y || (cy === y && cq <= n)) { out.push(`${cy}-Q${cq}`); if (++cq > 4) { cq = 1; cy++; } }
  if (!out.length) out.push(`${FIRST[0]}-Q${FIRST[1]}`);
  return out.reverse(); // terbaru di atas
}
function range(id) {
  const m = /^(\d{4})-Q([1-4])$/.exec(id); const y = +m[1], n = +m[2];
  return { from: `${y}-${String((n - 1) * 3 + 1).padStart(2, '0')}-01`, to: new Date(Date.UTC(y, n * 3, 0)).toISOString().slice(0, 10) };
}
let profCache = { t: 0, v: null }; // kelengkapan profil seluruh pengguna: cukup disegarkan tiap 60 detik
async function profilLengkap() {
  if (Date.now() - profCache.t < 60000 && profCache.v) return profCache.v;
  const rows = await progressRows(); const byNo = new Set(rows.filter((r) => r.status === 'Lengkap' && r.member_no).map((r) => r.member_no)), byName = new Set(rows.filter((r) => r.status === 'Lengkap').map((r) => r.name));
  profCache = { t: Date.now(), v: { byNo, byName } }; return profCache.v;
}
const round1 = (x) => Math.round(x * 10) / 10;

async function board(qid, user) {
  const P = await points(); const { from, to } = range(qid); const prof = await profilLengkap();
  const seen = new Set(); const members = [];
  for (const m of await q("SELECT name,position,division,team,member_no FROM org_members WHERE org='Ruang Pangan' AND period LIKE 'Aksanara%' AND status='Aktif' ORDER BY sort_no, id")) if (!seen.has(m.name)) { seen.add(m.name); members.push(m); }
  const part = await q('SELECT p.name,p.assigned_role,p.actual_role,a.id activity_id,a.kind FROM fr_participants p JOIN fr_activities a ON a.id=p.activity_id WHERE a.act_date>=? AND a.act_date<=?', from, to);
  const rp = new Map((await q("SELECT ap.activity_id, SUM(ap.rupiah) r FROM fr_act_projects ap JOIN fr_activities a ON a.id=ap.activity_id WHERE a.kind IN ('rescue','distribusi') AND a.act_date>=? AND a.act_date<=? GROUP BY ap.activity_id", from, to)).map((x) => [x.activity_id, Number(x.r)]));
  const by = new Map(); for (const x of part) { if (!by.has(x.name)) by.set(x.name, []); by.get(x.name).push(x); }
  const al = await aliases(user);
  const rows = members.map((m) => {
    const L = by.get(m.name) || []; const hadir = L.filter((x) => x.actual_role); const tidak = L.filter((x) => x.assigned_role && !x.actual_role).length; const peng = L.filter((x) => !x.assigned_role && x.actual_role).length;
    const koor = L.filter((x) => x.actual_role === 'Koordinator').length; const rupiah = hadir.filter((x) => x.kind !== 'terima').reduce((s, x) => s + (rp.get(x.activity_id) || 0), 0);
    const lengkap = (m.member_no && prof.byNo.has(m.member_no)) || prof.byName.has(m.name);
    const sc = { I: 0, M: 0, T: 0, P: round1(peng * P.passionate_tambahan), C: round1(koor * P.collab_koordinator), S: round1((rupiah / 100000) * P.social_per_100rb), A: round1(hadir.length * P.active_project_hadir + tidak * P.active_tidak_hadir + (lengkap ? P.active_profil_lengkap : 0)) };
    const rincian = [
      ['A', 'Hadir di project', hadir.length, P.active_project_hadir], ['A', 'Ditugaskan tetapi tidak hadir', tidak, P.active_tidak_hadir], ['A', 'Profil lengkap 100%', lengkap ? 1 : 0, P.active_profil_lengkap],
      ['P', 'Ikut tanpa ditugaskan (pengganti / tambahan)', peng, P.passionate_tambahan], ['C', 'Menjadi koordinator', koor, P.collab_koordinator], ['S', `Dampak Rp${String(Math.round(rupiah)).replace(/\B(?=(\d{3})+(?!\d))/g, '.')}`, round1(rupiah / 100000), P.social_per_100rb],
    ].map(([a, label, n, pt]) => ({ aspek: a, label, jumlah: n, poin: pt, subtotal: round1(n * pt) })).filter((x) => x.jumlah);
    return { name: m.name, posisi: POS[m.position] || m.position || '', departemen: m.division || '', tim: m.team || '', ...sc, total: round1(Object.values(sc).reduce((s, v) => s + v, 0)), rincian, me: al.has(m.name) };
  }).sort((a, b) => b.total - a.total || a.name.localeCompare(b.name, 'id'));
  let rank = 0, prev = null; rows.forEach((r, i) => { if (r.total !== prev) { rank = i + 1; prev = r.total; } r.rank = rank; }); // peringkat sama untuk poin sama
  return rows;
}

module.exports = function impactsRouter() {
  const r = express.Router();
  const gate = async (req) => (req.user.role === 'admin' ? { complete: true, kosong: 0, contoh: [] } : completeness(req.user));
  r.get('/impacts/akses', async (req, res) => { const g = await gate(req); res.json({ locked: !g.complete, kosong: g.kosong, contoh: g.contoh }); });
  r.use('/impacts', async (req, res, next) => { const g = await gate(req); if (g.complete) return next(); res.status(403).json({ error: 'Papan IMPACTS terbuka setelah profil Anda lengkap 100%.', locked: true, kosong: g.kosong }); });
  r.get('/impacts/settings', async (req, res) => {
    if (req.user.role !== 'admin') throw new HttpError(403, 'Hanya untuk administrator');
    const P = await points(); res.json({ vars: VARS.map((v) => ({ ...v, value: P[v.key] })), aspek: ASPEK });
  });
  r.put('/impacts/settings', async (req, res) => {
    if (req.user.role !== 'admin') throw new HttpError(403, 'Hanya untuk administrator');
    const b = req.body.values || {}; const out = {};
    for (const v of VARS) { const n = Number(b[v.key]); if (b[v.key] === '' || b[v.key] == null || !Number.isFinite(n)) throw bad(`Poin "${v.label}" harus berupa angka`); if (Math.abs(n) > 100000) throw bad(`Poin "${v.label}" terlalu besar`); out[v.key] = n; }
    await setSetting('impacts_points', JSON.stringify(out)); await audit(req.user, 'UBAH', 'papan impacts', 'poin', out, req.ip); res.json({ ok: true });
  });
  r.get('/impacts', async (req, res) => {
    const list = quarterList(); const kuartal = list.includes(req.query.kuartal) ? req.query.kuartal : list[0];
    const rows = await board(kuartal, req.user); const me = rows.find((x) => x.me) || null;
    res.json({ kuartal, kuartal_list: list, rows, me: me ? { name: me.name, rank: me.rank, total: me.total } : null, departemen: [...new Set(rows.map((x) => x.departemen).filter(Boolean))].sort(), belum_tersedia: ['I', 'M', 'T'], aspek: ASPEK });
  });
  return r;
};
