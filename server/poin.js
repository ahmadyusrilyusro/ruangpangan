'use strict';
/* Buku poin IMPACTS. Setiap kejadian menghasilkan baris poin (ledger) yang nilainya DIKUNCI saat dicatat: mengubah parameter admin tidak mengubah riwayat
   (admin dapat memakai "Hitung ulang"). Baris otomatis disinkronkan dari data sumber secara idempoten; baris manual (koreksi admin) tidak pernah disentuh.
   Aturan inti: SEMUA aktivitas yang sudah dilaporkan dinilai (kehadiran dan kepanitiaan dari laporan koordinator); presensi hanya memengaruhi skor presensi
   (ketepatan waktu dari scan QR; terlapor hadir tetapi tidak presensi). Admin dapat mengecualikan aktivitas tertentu (daftar di Pengaturan). */
const { q, q1, run, tx, onInit, nowStr, todayStr, getSettings, setSetting } = require('./db');
const { bad } = require('./logic');

const FIB = [0, 1, 2, 3, 5, 8, 13, 21, 34, 55];
const FIB_ALL = [...new Set(FIB.flatMap((n) => [n, -n]))].sort((a, b) => a - b);
const FIRST = '2026-Q4'; // penilaian Aksanara dimulai Kuartal 4 2026
const ASPEK = { I: 'Innovative', M: 'Memory', P: 'Passionate', A: 'Active', C: 'Collaborative', T: 'Thriving', S: 'Social Oriented' };
/* perspective menurut kategori kegiatan: project (Food Sustainability & Campaign) = S, partnership (Tetamu, Kemitraan, Pendanaan) = C, event = M */
const TYPE_VARS = ['hadir', 'tidak_hadir', 'tidak_hadir_tanpa_konf', 'tidak_hadir_konf', 'konf_tidak_datang'];
const aspekOfGrp = (grp) => (/^sust_/.test(grp) ? 'S' : /^event_/.test(grp) ? 'M' : 'C');
const TYPE_ASPEK = (key) => ({ S: 'Project', C: 'Partnership', M: 'Event' }[key]);

/* Parameter (admin: Pengaturan › Papan IMPACTS). tipe: fib = bilangan Fibonacci (boleh negatif), pct = persen, rate = angka desimal, int = bilangan bulat */
const P = (key, aspek, label, unit, def, tipe = 'fib') => ({ key, aspek, label, unit, def, tipe });
const PARAMS = [
  ...['S', 'C', 'M'].flatMap((a) => { const j = TYPE_ASPEK(a).toLowerCase(); return [P(`hadir_${a}`, a, `Hadir di aktivitas ${j} (menurut laporan)`, 'per aktivitas', 8), P(`tidak_hadir_${a}`, a, `Penugasan langsung: ditugaskan tapi tidak hadir (${j})`, 'per kejadian', -5),
    P(`tidak_hadir_tanpa_konf_${a}`, a, `Penugasan konfirmatif: tidak hadir tanpa konfirmasi (${j})`, 'per kejadian', -5), P(`tidak_hadir_konf_${a}`, a, `Penugasan konfirmatif: tidak hadir dengan konfirmasi di Rangkulan (${j})`, 'per kejadian', -3), P(`konf_tidak_datang_${a}`, a, `Konfirmasi hadir tapi tidak datang (${j}), tambahan`, 'per kejadian', -5)]; }),
  P('akademik_isi', 'C', 'Mengisi survei Kemitraan Akademik (Pemenuhan Responden)', 'per survei', 3), P('akademik_p1', 'P', 'Survei Akademik: kecepatan lapor kelompok tercepat', 'per survei', 3), P('akademik_p2', 'P', 'Survei Akademik: kecepatan lapor kelompok tengah', 'per survei', 2), P('akademik_p3', 'P', 'Survei Akademik: kecepatan lapor kelompok terakhir', 'per survei', 1), P('akademik_tidak', 'P', 'Survei Akademik: tidak mengisi sampai aktivitas ditutup', 'per survei', -2), P('akademik_c_tidak', 'C', 'Survei Akademik: tidak mengisi sampai hari H (tenggat/ditutup)', 'per survei', 0),
  P('akademik_pct1', 'P', 'Survei Akademik: persentase kelompok tercepat', '%', 30, 'pct'), P('akademik_pct2', 'P', 'Survei Akademik: persentase kelompok tengah (sisanya terakhir)', '%', 40, 'pct'), P('dampak_per_100rb', 'S', 'Dampak rupiah dari project yang diikuti', 'poin per Rp100.000', 1, 'rate'), P('dampak_maks', 'S', 'Batas poin dampak rupiah', 'maksimal per aktivitas', 13),
  P('bondong', 'M', 'Hadir Bondong (terverifikasi)', 'per Bondong', 3), P('ucapan', 'M', 'Ucapan ulang tahun atau perayaan', 'per ucapan', 1),
  P('koordinator_lunik', 'T', 'Koordinator kepanitiaan Lunik', 'per aktivitas', 3), P('koordinator_balak', 'T', 'Koordinator kepanitiaan Balak', 'per aktivitas', 13),
  P('tugas_sekretaris_bendahara', 'T', 'Balak: Sekretaris dan Bendahara', 'per aktivitas', 8), P('tugas_moderator_acara', 'T', 'Balak: Moderator dan Acara', 'per aktivitas', 8), P('tugas_perlengkapan', 'T', 'Balak: Perlengkapan', 'per aktivitas', 8),
  P('tugas_desain_dokumentasi', 'T', 'Balak: Desain dan Dokumentasi', 'per aktivitas', 8), P('tugas_relasi_kerjasama', 'T', 'Balak: Relasi dan Kerjasama', 'per aktivitas', 5),
  P('pencapaian_profil', 'T', 'Pencapaian dan prestasi di Profil', 'per pencapaian', 8), P('pencapaian_maks', 'T', 'Batas pencapaian yang dihitung (sepanjang masa)', 'jumlah', 5, 'int'),
  P('tanpa_penugasan', 'P', 'Hadir tanpa penugasan (pengganti atau tambahan)', 'per aktivitas', 8), P('konfirmasi_p1', 'P', 'Kecepatan konfirmasi: kelompok tercepat', 'per aktivitas', 3), P('konfirmasi_p2', 'P', 'Kecepatan konfirmasi: kelompok tengah', 'per aktivitas', 2), P('konfirmasi_p3', 'P', 'Kecepatan konfirmasi: kelompok terakhir', 'per aktivitas', 1),
  P('pct_p1', 'P', 'Persentase anggota kelompok tercepat', '%', 30, 'pct'), P('pct_p2', 'P', 'Persentase anggota kelompok tengah (sisanya kelompok terakhir)', '%', 40, 'pct'), P('tidak_konfirmasi', 'P', 'Tidak konfirmasi sampai aktivitas berlangsung', 'per aktivitas', -2),
  P('tepat_waktu', 'P', 'Presensi tepat waktu', 'per presensi', 3), P('terlambat', 'P', 'Presensi terlambat', 'per presensi', -2), P('tidak_presensi', 'P', 'Terlapor hadir tetapi tidak presensi', 'per kejadian', -5),
  P('sekret', 'P', 'Kunjungan ke sekret', 'per hari', 3), P('kas_lunas', 'P', 'Uang kas lunas pada kuartal berjalan', 'per kuartal', 5), P('kas_belum', 'P', 'Uang kas belum lunas pada kuartal berjalan', 'per kuartal', -5),
  P('konten_script', 'A', 'Manajemen Konten: menyelesaikan tahap Script (PIC script)', 'per konten', 3), P('konten_design', 'A', 'Manajemen Konten: menyelesaikan tahap Design (PIC design)', 'per konten', 5), P('konten_upload', 'A', 'Manajemen Konten: menyelesaikan tahap Upload (PIC upload)', 'per konten', 3),
  P('konten_terbit', 'A', 'Manajemen Konten: konten sampai Done (PIC utama)', 'per konten', 5), P('konten_telat', 'A', 'Manajemen Konten: tahap diselesaikan setelah tenggat (pengurang)', 'per tahap', -2),
  P('rapat_hadir', 'A', 'Hadir rapat (presensi kode)', 'per rapat', 3), P('rapat_tepat_waktu', 'P', 'Rapat: presensi tepat waktu (maks. 5 menit dari jam patokan)', 'per presensi', 3), P('rapat_terlambat', 'P', 'Rapat: presensi terlambat', 'per presensi', -2),
  P('frm_isi', 'C', 'Formulir Internal: mengisi formulir', 'per formulir', 3), P('frm_p1', 'P', 'Formulir Internal: kecepatan isi kelompok tercepat', 'per formulir', 3), P('frm_p2', 'P', 'Formulir Internal: kecepatan isi kelompok tengah', 'per formulir', 2), P('frm_p3', 'P', 'Formulir Internal: kecepatan isi kelompok terakhir', 'per formulir', 1),
  P('frm_tidak', 'P', 'Formulir Internal: tidak mengisi sampai ditutup', 'per formulir', -2), P('frm_c_tidak', 'C', 'Formulir Internal: tidak mengisi sampai ditutup (Collaborative)', 'per formulir', 0),
  P('rapat_notula_telat', 'C', 'Pemimpin rapat dan notulis: notula tidak diisi pada hari pelaksanaan (diisi susulan atau tidak diisi)', 'per rapat', -3),
  P('rapat_peran', 'T', 'Pemimpin rapat dan notulis (rapat selesai dengan notula)', 'per rapat', 3),
  P('innovative_default', 'I', 'Nilai bawaan per variabel bila belum dinilai', 'per variabel (5 variabel)', 3),
];
const PKEY = new Map(PARAMS.map((p) => [p.key, p]));

onInit(() => tx(async () => {
  await run(`CREATE TABLE IF NOT EXISTS impacts_poin(id SERIAL PRIMARY KEY, kuartal TEXT NOT NULL, member_no TEXT NOT NULL, name TEXT NOT NULL, aspek TEXT NOT NULL, variabel TEXT NOT NULL, sumber TEXT NOT NULL, ref TEXT NOT NULL,
    jumlah DOUBLE PRECISION NOT NULL DEFAULT 1, poin_satuan DOUBLE PRECISION NOT NULL DEFAULT 0, poin DOUBLE PRECISION NOT NULL DEFAULT 0, catatan TEXT NOT NULL DEFAULT '', dibatalkan INTEGER NOT NULL DEFAULT 0, created_by INTEGER REFERENCES users(id), created_at TEXT NOT NULL, UNIQUE(sumber, ref, member_no, variabel))`);
  await run('CREATE INDEX IF NOT EXISTS ix_impacts_poin ON impacts_poin(kuartal, member_no)');
  await run('CREATE TABLE IF NOT EXISTS impacts_exclude(id SERIAL PRIMARY KEY, src TEXT NOT NULL, act_id INTEGER NOT NULL, UNIQUE(src, act_id))'); // aktivitas yang tidak dihitung (diatur admin)
}));

async function params() {
  let saved = {}; try { saved = JSON.parse((await getSettings()).impacts_params || '{}'); } catch (_) { /* bawaan */ }
  return Object.fromEntries(PARAMS.map((p) => [p.key, Number.isFinite(Number(saved[p.key])) && saved[p.key] !== '' && saved[p.key] != null ? Number(saved[p.key]) : p.def]));
}
function validate(values) {
  const out = {};
  for (const p of PARAMS) {
    const raw = values[p.key]; const n = Number(raw); if (raw === '' || raw == null || !Number.isFinite(n)) throw bad(`"${p.label}" harus berupa angka`);
    if (p.tipe === 'fib' && !FIB_ALL.includes(n)) throw bad(`"${p.label}" harus bilangan Fibonacci (${FIB.slice(1).join(', ')}; boleh negatif)`);
    if (p.tipe === 'pct' && (!Number.isInteger(n) || n < 0 || n > 100)) throw bad(`"${p.label}" harus 0 sampai 100`);
    if (p.tipe === 'rate' && (n < 0 || n > 100)) throw bad(`"${p.label}" harus 0 sampai 100`);
    if (p.tipe === 'int' && (!Number.isInteger(n) || n < 1 || n > 50)) throw bad(`"${p.label}" harus bilangan bulat 1 sampai 50`);
    out[p.key] = n;
  }
  if (out.pct_p1 + out.pct_p2 > 100) throw bad('Persentase kelompok tercepat dan tengah tidak boleh melebihi 100%');
  if (out.akademik_pct1 + out.akademik_pct2 > 100) throw bad('Persentase survei akademik tercepat dan tengah tidak boleh melebihi 100%');
  return out;
}
const KUARTAL_ID = (date) => `${date.slice(0, 4)}-Q${Math.floor((+date.slice(5, 7) - 1) / 3) + 1}`;
const inScope = (k) => k >= FIRST;
const round1 = (x) => Math.round(x * 10) / 10;
function calc(variabel, aspek, jumlah, Pm) {
  if (variabel === 'dampak') return round1(Math.min(jumlah * Pm.dampak_per_100rb, Pm.dampak_maks));
  const key = TYPE_VARS.includes(variabel) ? `${variabel}_${aspek}` : variabel;
  return round1((Pm[key] ?? 0) * jumlah);
}
const label = (variabel, aspek) => {
  if (variabel === 'dampak') return PKEY.get('dampak_per_100rb').label;
  if (variabel === 'koreksi') return 'Koreksi admin';
  const p = PKEY.get(TYPE_VARS.includes(variabel) ? `${variabel}_${aspek}` : variabel); return p ? p.label : variabel;
};
const norm = (n) => String(n || '').toLowerCase().replace(/\s+/g, ' ').trim();
const JOB_VAR = { 'Sekretaris dan Bendahara': 'tugas_sekretaris_bendahara', 'Moderator dan Acara': 'tugas_moderator_acara', 'Relasi dan Kerjasama': 'tugas_relasi_kerjasama', Perlengkapan: 'tugas_perlengkapan', 'Desain dan Dokumentasi': 'tugas_desain_dokumentasi' };
const safeJson = (s, d) => { try { return JSON.parse(s || ''); } catch { return d; } };

/* baris poin yang seharusnya ada menurut data sumber saat ini */
async function desired(Pm) {
  const out = new Map(); const now = nowStr(); const today = todayStr();
  const orgs = await q("SELECT name,member_no,position,division,org,period,status FROM org_members WHERE member_no IS NOT NULL");
  const nameNo = new Map(orgs.map((o) => [norm(o.name), o.member_no])); const noName = new Map();
  const aksanara = []; const seen = new Set();
  for (const o of orgs) if (o.org === 'Ruang Pangan' && String(o.period || '').startsWith('Aksanara') && o.status === 'Aktif' && !seen.has(o.member_no)) { seen.add(o.member_no); aksanara.push(o); }
  for (const o of aksanara) noName.set(o.member_no, o.name);
  const users = await q('SELECT id,name,member_no FROM users WHERE member_no IS NOT NULL'); const userNo = new Map(users.map((u) => [u.id, u.member_no]));
  const nameOf = (no, fb) => noName.get(no) || fb || no;
  const no = (name) => nameNo.get(norm(name));
  const add = (r) => { if (!r.member_no || !inScope(r.kuartal)) return; const key = `${r.sumber}|${r.ref}|${r.member_no}|${r.variabel}`; out.set(key, { jumlah: 1, catatan: '', ...r, name: nameOf(r.member_no, r.name) }); };

  /* --- aktivitas yang sudah dilaporkan dan punya sesi presensi --- */
  const sesi = await q('SELECT id,src,act_id FROM presensi_sesi'); const presRows = await q('SELECT sesi_id,user_id,status FROM presensi_aktivitas');
  const legacy = new Set((await q("SELECT ref,member_no FROM impacts_poin WHERE sumber='aktivitas' AND variabel='tidak_hadir'")).map((x) => `${x.ref}|${x.member_no}`)); // baris tidak_hadir yang sudah tercatat tetap dipertahankan
  const excl = new Set((await q('SELECT src,act_id FROM impacts_exclude')).map((x) => `${x.src}:${x.act_id}`)); const presOf = new Map(); for (const s of sesi) { const m = new Map(); for (const p of presRows) if (p.sesi_id === s.id && userNo.get(p.user_id)) m.set(userNo.get(p.user_id), p.status); presOf.set(`${s.src}:${s.act_id}`, m); }
  const confs = await q('SELECT src,agenda_id,name,answer FROM ag_responses ORDER BY COALESCE(first_answered_at, answered_at), id'); const confOf = new Map();
  for (const c of confs) { const k = `${c.src}:${c.agenda_id}`; if (!confOf.has(k)) confOf.set(k, []); confOf.get(k).push(c); }
  const process = ({ src, id, aspek, date, panitia, jobs, attended, assigned, coordNo, rupiah, projek, mode }) => {
    if (excl.has(`${src}:${id}`)) return; const pres = presOf.get(`${src}:${id}`) || null; // semua aktivitas yang dilaporkan dinilai; presensi hanya memengaruhi skor presensi
    const kuartal = KUARTAL_ID(date); const ref = `${src}:${id}`; const attNos = new Set();
    for (const n of attended) { const m = no(n); if (!m) continue; attNos.add(m);
      add({ kuartal, member_no: m, aspek, variabel: 'hadir', sumber: 'aktivitas', ref, name: n });
      if (!assigned.has(norm(n))) add({ kuartal, member_no: m, aspek: 'P', variabel: 'tanpa_penugasan', sumber: 'aktivitas', ref, name: n });
      if (projek && rupiah > 0) add({ kuartal, member_no: m, aspek: 'S', variabel: 'dampak', sumber: 'aktivitas', ref, jumlah: rupiah / 100000, name: n });
      if (pres) { if (pres.has(m)) add({ kuartal, member_no: m, aspek: 'P', variabel: pres.get(m) === 'Tepat Waktu' ? 'tepat_waktu' : 'terlambat', sumber: 'aktivitas', ref, name: n }); else add({ kuartal, member_no: m, aspek: 'P', variabel: 'tidak_presensi', sumber: 'aktivitas', ref, name: n }); } // skor presensi hanya bila aktivitas punya sesi presensi
    }
    const resp = new Map(); for (const c of confOf.get(ref) || []) { const m = no(c.name); if (m) resp.set(m, c.answer); }
    if (mode === 'konfirmatif') for (const m of aksanara) if (!attNos.has(m.member_no)) { // penugasan konfirmatif: seluruh anggota diharapkan hadir
      const lama = legacy.has(`${ref}|${m.member_no}`); const v = lama ? 'tidak_hadir' : resp.has(m.member_no) ? 'tidak_hadir_konf' : 'tidak_hadir_tanpa_konf'; // baris lama tetap (poin dikunci)
      add({ kuartal, member_no: m.member_no, aspek, variabel: v, sumber: 'aktivitas', ref, name: m.name }); }
    if (mode !== 'konfirmatif') for (const n of assigned) { const m = no(n) ; if (m && !attNos.has(m)) add({ kuartal, member_no: m, aspek, variabel: 'tidak_hadir', sumber: 'aktivitas', ref, name: n }); }
    for (const c of confOf.get(ref) || []) if (c.answer === 'Hadir') { const m = no(c.name); if (m && !attNos.has(m)) add({ kuartal, member_no: m, aspek, variabel: 'konf_tidak_datang', sumber: 'aktivitas', ref, name: c.name }); }
    /* kepanitiaan (perspective T): menurut laporan */
    if (coordNo) add({ kuartal, member_no: coordNo, aspek: 'T', variabel: panitia === 'Balak' ? 'koordinator_balak' : 'koordinator_lunik', sumber: 'aktivitas', ref });
    if (panitia === 'Balak') for (const [n, job] of Object.entries(jobs || {})) { const m = no(n); if (m && m !== coordNo && attNos.has(m) && JOB_VAR[job]) add({ kuartal, member_no: m, aspek: 'T', variabel: JOB_VAR[job], sumber: 'aktivitas', ref, name: n }); }
  };
  const frPart = await q('SELECT activity_id,name,assigned_role,actual_role FROM fr_participants'); const rup = new Map((await q('SELECT activity_id, SUM(rupiah) r FROM fr_act_projects GROUP BY activity_id')).map((x) => [x.activity_id, Number(x.r)]));
  for (const g of await q("SELECT g.id,g.kind,g.panitia,g.jobs,g.mode,a.id act_id,a.act_date FROM fr_agendas g JOIN fr_activities a ON a.id=g.activity_id WHERE g.status='Selesai'")) {
    const ps = frPart.filter((p) => p.activity_id === g.act_id); const koor = ps.find((p) => p.actual_role === 'Koordinator');
    process({ src: 'fr', id: g.id, aspek: 'S', date: g.act_date, panitia: g.panitia, jobs: safeJson(g.jobs, {}), attended: ps.filter((p) => p.actual_role).map((p) => p.name), assigned: new Set(ps.filter((p) => p.assigned_role).map((p) => norm(p.name))), coordNo: koor ? no(koor.name) : null, rupiah: rup.get(g.act_id) || 0, projek: g.kind !== 'terima', mode: g.mode });
  }
  const kgPart = await q('SELECT activity_id,name,assigned,hadir FROM kg_participants');
  for (const a of await q("SELECT a.id,a.grp,a.mode,a.act_date,a.panitia,a.jobs,a.coordinator,a.reported_by,u.member_no rep_no FROM kg_activities a LEFT JOIN users u ON u.id=a.reported_by WHERE a.status='Selesai'")) {
    const ps = kgPart.filter((p) => p.activity_id === a.id); const hadir = ps.filter((p) => p.hadir).map((p) => p.name); const cNo = no(a.coordinator); const hadirNos = new Set(hadir.map(no));
    process({ src: 'kg', id: a.id, aspek: aspekOfGrp(a.grp), date: a.act_date, panitia: a.panitia, jobs: safeJson(a.jobs, {}), attended: hadir, assigned: new Set(ps.filter((p) => p.assigned).map((p) => norm(p.name))), coordNo: cNo && hadirNos.has(cNo) ? cNo : (a.rep_no && hadirNos.has(a.rep_no) ? a.rep_no : null), rupiah: 0, projek: false, mode: a.mode });
  }

  try { /* Rapat dan Diskusi: hadir (A) dan presensi (P) menurut kode; pemimpin dan notulis (T) hanya bila notula sudah diisi */
    const rp = await q('SELECT id,act_date,pemimpin,notulis,status,mulai_at,notula_at FROM rapat'); const rh = await q('SELECT rapat_id,member_no,name,status FROM rapat_hadir WHERE member_no IS NOT NULL'); const R = new Map(rp.map((x) => [x.id, x]));
    for (const h of rh) { const a = R.get(h.rapat_id); if (!a) continue; const kuartal = KUARTAL_ID(a.act_date), ref = 'rp:' + a.id;
      add({ kuartal, member_no: h.member_no, aspek: 'A', variabel: 'rapat_hadir', sumber: 'rapat', ref, name: h.name }); add({ kuartal, member_no: h.member_no, aspek: 'P', variabel: h.status === 'Tepat Waktu' ? 'rapat_tepat_waktu' : 'rapat_terlambat', sumber: 'rapat', ref, name: h.name }); }
    const hariIni = todayStr();
    for (const a of rp) { /* notula tepat hari H: peran (T); rapat sudah dimulai tetapi notula telat atau belum ada setelah hari H: pengurang Collaborative (C) */
      const telat = a.status === 'Selesai' ? String(a.notula_at || '').slice(0, 10) > a.act_date : !!a.mulai_at && a.act_date < hariIni;
      if (a.status === 'Selesai' || telat) for (const n of new Set([a.pemimpin, a.notulis])) add({ kuartal: KUARTAL_ID(a.act_date), member_no: no(n), aspek: telat ? 'C' : 'T', variabel: telat ? 'rapat_notula_telat' : 'rapat_peran', sumber: 'rapat', ref: 'rp:' + a.id, name: n }); }
  } catch (_) { /* modul rapat belum ada */ }
  try { /* Survei Akademik: Collaborative (langsung), kecepatan lapor Passionate (baseline 60 anggota, urutan klik), penalti bila tidak mengisi setelah ditutup */
    const BASE = 60, t1 = Math.round((BASE * Pm.akademik_pct1) / 100), t2 = Math.round((BASE * (Pm.akademik_pct1 + Pm.akademik_pct2)) / 100); const rank = new Map();
    for (const f of await q('SELECT activity_id,member_no,name,created_at FROM akd_fills ORDER BY created_at,id')) { const k = f.activity_id, r = rank.get(k) || 0; rank.set(k, r + 1); const kuartal = KUARTAL_ID(String(f.created_at).slice(0, 10)), ref = String(k);
      add({ kuartal, member_no: f.member_no, aspek: 'C', variabel: 'akademik_isi', sumber: 'akademik', ref, name: f.name }); add({ kuartal, member_no: f.member_no, aspek: 'P', variabel: r < t1 ? 'akademik_p1' : r < t2 ? 'akademik_p2' : 'akademik_p3', sumber: 'akademik', ref, name: f.name }); }
    const filled = new Set((await q('SELECT activity_id,member_no FROM akd_fills')).map((f) => `${f.activity_id}|${f.member_no}`));
    for (const a of await q("SELECT id,deadline,status,closed_at FROM akd_activities WHERE bentuk='Pemenuhan Responden'")) { if (a.status !== 'Ditutup' && a.deadline >= today) continue; const kuartal = KUARTAL_ID(a.status === 'Ditutup' && a.closed_at ? String(a.closed_at).slice(0, 10) : a.deadline);
      for (const m of aksanara) if (!filled.has(`${a.id}|${m.member_no}`)) { add({ kuartal, member_no: m.member_no, aspek: 'P', variabel: 'akademik_tidak', sumber: 'akademik', ref: String(a.id), name: m.name }); if (Pm.akademik_c_tidak) add({ kuartal, member_no: m.member_no, aspek: 'C', variabel: 'akademik_c_tidak', sumber: 'akademik', ref: String(a.id), name: m.name }); } }
  } catch (_) { /* modul akademik belum ada */ }
  try { /* Formulir Internal: mengisi (C), kecepatan (P; ambang menurut jumlah responden dan persentase survei akademik), tidak mengisi sampai ditutup (P, C) */
    const rank = new Map(); const fills = await q('SELECT form_id,member_no,created_at FROM frm_fills ORDER BY created_at,id'); const filled = new Set(fills.filter((f) => f.member_no).map((f) => `${f.form_id}|${f.member_no}`));
    const forms = new Map(); for (const f of await q('SELECT * FROM frm_forms')) { const j = (s) => { try { return JSON.parse(s); } catch { return []; } }; const o = { ...f, scopes: j(f.scopes), depts: j(f.depts), teams: j(f.teams), adhoc: j(f.adhoc) }; o.nos = [...new Set([...await require('./formulir').target(o)].map(no).filter(Boolean))]; forms.set(f.id, o); }
    for (const f of fills) { const fm = forms.get(f.form_id); if (!f.member_no || !fm) continue; const r = rank.get(f.form_id) || 0; rank.set(f.form_id, r + 1); const N = Math.max(fm.nos.length, 1), t1 = Math.round((N * Pm.akademik_pct1) / 100), t2 = Math.round((N * (Pm.akademik_pct1 + Pm.akademik_pct2)) / 100); const kuartal = KUARTAL_ID(String(f.created_at).slice(0, 10)), ref = String(f.form_id);
      add({ kuartal, member_no: f.member_no, aspek: 'C', variabel: 'frm_isi', sumber: 'formulir', ref }); add({ kuartal, member_no: f.member_no, aspek: 'P', variabel: r < t1 ? 'frm_p1' : r < t2 ? 'frm_p2' : 'frm_p3', sumber: 'formulir', ref }); }
    for (const fm of forms.values()) { if (fm.status !== 'Ditutup' && fm.deadline >= today) continue; const kuartal = KUARTAL_ID(fm.status === 'Ditutup' && fm.closed_at ? String(fm.closed_at).slice(0, 10) : fm.deadline);
      for (const m of fm.nos) if (!filled.has(`${fm.id}|${m}`)) { add({ kuartal, member_no: m, aspek: 'P', variabel: 'frm_tidak', sumber: 'formulir', ref: String(fm.id) }); if (Pm.frm_c_tidak) add({ kuartal, member_no: m, aspek: 'C', variabel: 'frm_c_tidak', sumber: 'formulir', ref: String(fm.id) }); } }
  } catch (_) { /* modul formulir belum ada */ }

  try { /* Manajemen Konten (Poin A): tiap tahap yang diselesaikan PIC-nya, konten Done untuk PIC utama, dan pengurang bila lewat tenggat */
    const j = (s) => { try { return JSON.parse(s); } catch { return {}; } };
    for (const x of await q('SELECT id,pic,pic_utama,due,tgl_akhir,selesai FROM konten_item')) { const pic = j(x.pic), due = j(x.due);
      for (const [st, d] of Object.entries(j(x.selesai))) { const n = st === 'done' ? x.pic_utama : pic[st]; const m = n && d ? no(n) : null; if (!m) continue; const kuartal = KUARTAL_ID(d), ref = `${x.id}:${st}`;
        add({ kuartal, member_no: m, aspek: 'A', variabel: st === 'done' ? 'konten_terbit' : 'konten_' + st, sumber: 'konten', ref, name: n }); const dl = st === 'upload' ? x.tgl_akhir : due[st];
        if (st !== 'done' && dl && d > dl) add({ kuartal, member_no: m, aspek: 'A', variabel: 'konten_telat', sumber: 'konten', ref, name: n }); } }
  } catch (_) { /* modul konten belum ada */ }

  /* --- kecepatan konfirmasi (perspective P): dihitung setelah jam patokan aktivitas konfirmatif --- */
  const cut1 = Pm.pct_p1, cut2 = Pm.pct_p1 + Pm.pct_p2;
  const konf = [...(await q("SELECT id,act_date date,start_time,coordinator FROM kg_activities WHERE mode='konfirmatif' AND start_time IS NOT NULL")).map((x) => ({ ...x, src: 'kg' })), ...(await q("SELECT id,agenda_date date,start_time,coordinator FROM fr_agendas WHERE mode='konfirmatif' AND start_time IS NOT NULL")).map((x) => ({ ...x, src: 'fr' }))];
  for (const a of konf) {
    if (now < `${a.date}T${a.start_time}:00`) continue; const kuartal = KUARTAL_ID(a.date); const ref = `${a.src}:${a.id}`; const cNo = no(a.coordinator);
    const wajib = aksanara.filter((m) => m.member_no !== cNo); const N = wajib.length; const t1 = Math.round((N * cut1) / 100), t2 = Math.round((N * cut2) / 100);
    const order = []; for (const c of confOf.get(ref) || []) { const m = no(c.name); if (m && !order.includes(m) && wajib.some((w) => w.member_no === m)) order.push(m); }
    wajib.forEach((m) => { const r = order.indexOf(m.member_no); add({ kuartal, member_no: m.member_no, aspek: 'P', variabel: r < 0 ? 'tidak_konfirmasi' : r < t1 ? 'konfirmasi_p1' : r < t2 ? 'konfirmasi_p2' : 'konfirmasi_p3', sumber: 'konfirmasi', ref, name: m.name }); });
  }

  /* --- sekret, Bondong, ucapan, pencapaian profil, uang kas --- */
  for (const s of await q('SELECT id,user_id,tgl FROM presensi_sekret')) add({ kuartal: KUARTAL_ID(s.tgl), member_no: userNo.get(s.user_id), aspek: 'P', variabel: 'sekret', sumber: 'sekret', ref: String(s.id) });
  for (const b of await q("SELECT b.id,b.tgl,h.name FROM bondong b JOIN bondong_hadir h ON h.bondong_id=b.id WHERE b.status='Terverifikasi'")) add({ kuartal: KUARTAL_ID(b.tgl), member_no: no(b.name), aspek: 'M', variabel: 'bondong', sumber: 'bondong', ref: String(b.id), name: b.name });
  for (const w of await q('SELECT id,from_id,created_at FROM birthday_wishes')) add({ kuartal: KUARTAL_ID(String(w.created_at).slice(0, 10)), member_no: userNo.get(w.from_id), aspek: 'M', variabel: 'ucapan', sumber: 'ucapan', ref: 'ultah:' + w.id });
  try { for (const w of await q('SELECT id,from_id,created_at FROM perayaan_wishes')) add({ kuartal: KUARTAL_ID(String(w.created_at).slice(0, 10)), member_no: userNo.get(w.from_id), aspek: 'M', variabel: 'ucapan', sumber: 'ucapan', ref: 'perayaan:' + w.id }); } catch (_) { /* tabel perayaan belum ada */ }
  for (const pr of await q('SELECT user_id,data FROM user_profiles')) { const m = userNo.get(pr.user_id); if (!m) continue; const list = (safeJson(pr.data, {}).achievements || []).filter((a) => a && a.detail).slice(0, Pm.pencapaian_maks); list.forEach((_, i) => add({ kuartal: KUARTAL_ID(today), member_no: m, aspek: 'T', variabel: 'pencapaian_profil', sumber: 'profil', ref: `${m}:${i}` })); }
  const QS = [['2026-10', '2026-Q4'], ['2027-01', '2027-Q1'], ['2027-04', '2027-Q2']];
  try {
    const kas = await q('SELECT id,member_no,nominal FROM kas_member WHERE member_no IS NOT NULL AND nominal>0'); const paid = await q('SELECT member_id,bulan FROM kas_bayar');
    for (const k of kas) QS.forEach(([start, kuartal], qi) => { if (today < `${start}-01`) return; const ok = [1, 2, 3].every((i) => paid.some((p) => p.member_id === k.id && p.bulan === qi * 3 + i)); add({ kuartal, member_no: k.member_no, aspek: 'P', variabel: ok ? 'kas_lunas' : 'kas_belum', sumber: 'kas', ref: `kas:${qi}` }); });
  } catch (_) { /* modul kas belum ada */ }
  return out;
}

/* sinkronkan baris otomatis: tambah yang baru (poin dikunci pada parameter saat itu), hapus yang sumbernya hilang, perbarui jumlah yang berubah */
let lastSync = 0;
async function sync(force = false) {
  if (!force && Date.now() - lastSync < 10000) return; const Pm = await params(); const want = await desired(Pm); const t = nowStr();
  await tx(async () => {
    const have = await q("SELECT id,sumber,ref,member_no,variabel,jumlah,aspek FROM impacts_poin WHERE sumber<>'manual'"); const hk = new Map(have.map((h) => [`${h.sumber}|${h.ref}|${h.member_no}|${h.variabel}`, h]));
    for (const [k, h] of hk) if (!want.has(k)) await run('DELETE FROM impacts_poin WHERE id=?', h.id);
    for (const [k, w] of want) {
      const h = hk.get(k); const poin = calc(w.variabel, w.aspek, w.jumlah, Pm); const satuan = w.jumlah ? round1(poin / w.jumlah) : 0;
      if (!h) await run('INSERT INTO impacts_poin(kuartal,member_no,name,aspek,variabel,sumber,ref,jumlah,poin_satuan,poin,catatan,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT DO NOTHING', w.kuartal, w.member_no, w.name, w.aspek, w.variabel, w.sumber, w.ref, w.jumlah, satuan, poin, w.catatan, t);
      else if (Math.abs(h.jumlah - w.jumlah) > 1e-9 || h.aspek !== w.aspek) await run('UPDATE impacts_poin SET jumlah=?, aspek=?, poin_satuan=?, poin=? WHERE id=?', w.jumlah, w.aspek, satuan, poin, h.id); // jumlah atau perspective berubah (mis. koreksi pemetaan)
    }
    await setSetting('impacts_updated_at', t);
  });
  lastSync = Date.now();
}
/* hitung ulang: hapus baris otomatis (satu kuartal atau semua) lalu bangun lagi dengan parameter terbaru; baris manual tetap */
async function recompute(kuartal) { await tx(async () => { await run(kuartal ? "DELETE FROM impacts_poin WHERE sumber<>'manual' AND kuartal=?" : "DELETE FROM impacts_poin WHERE sumber<>'manual'", ...(kuartal ? [kuartal] : [])); }); await sync(true); }

module.exports = { aspekOfGrp, PARAMS, FIB_ALL, ASPEK, params, validate, sync, recompute, label, calc, KUARTAL_ID, FIRST, round1 };
