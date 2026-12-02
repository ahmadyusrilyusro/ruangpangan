'use strict';
/* Profil anggota (personalisasi): identitas, pendidikan, alamat (dropdown wilayah berantai), media sosial, kontak darurat, minat, dan dua foto. */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const multer = require('multer');
const { q, q1, run, nowStr, todayStr, audit, UPLOAD_DIR, getSettings, setSetting } = require('./db');
const { HttpError, bad, str } = require('./logic');
const storage = require('./storage');
const { sendDoc } = require('./export');
const IMG = require('./images');

/* struktur Ruang Pangan (Aksanara 2026/2027): department → team */
const RP_TEAMS = {
  'Governance & Strategy': ['Secretary & Compliance', 'Treasury & Organizational Management'],
  'Talent Management': ['Talent Analytic & Acquisition', 'Talent Quality', 'Talent Experience'],
  'Social Impact': ['Food Sustainability & Campaign', 'Food Rescue and Food Drive'],
  'Public Relation': ['Business Development', 'Outreach Relations and Partnership'],
  'Media & Creative': ['Social Media Specialist', 'Design Creative'],
  Executive: [],
};
const YAYASAN_DEPTS = ['Dewan Pengurus', 'Dewan Pembina', 'Dewan Pengawas'];
const ORGS = [{ value: 'Yayasan', label: 'Yayasan Harmoni Dampak Lestari Indonesia' }, { value: 'Ruang Pangan', label: 'Ruang Pangan' }];
/* Ruang Pangan: Executive → President; department lain → Team Member/Team Leader/Vice President (Vice President tidak punya team) */
const POSISI_RP = { Executive: ['President'], Lainnya: ['Team Member', 'Team Leader', 'Vice President'] };
/* Periode Perdana s.d. Saivara memakai daftar posisi tersendiri; Aksanara memakai daftar di atas */
const POSISI_RP_LAMA = { Executive: ['President', 'Vice President', 'General Secretary', 'General Treasurer', 'General Secretary & Treasurer'], Lainnya: ['Team Member', 'Team Leader', 'Department Head', 'Vice Department Head'] };
const kpLama = (nama) => { const k = OPT.kepengurusan; return k.indexOf(nama) >= 0 && k.indexOf(nama) <= k.indexOf('Saivara'); };
const posisiFor = (org, dept, nama) => (org === 'Ruang Pangan' ? (kpLama(nama) ? POSISI_RP_LAMA : POSISI_RP)[dept === 'Executive' ? 'Executive' : 'Lainnya'] : POSISI[org] || []);
const POSISI = { 'Ruang Pangan': ['Team Member', 'Team Leader', 'Vice President', 'President'],
  Yayasan: ['Ketua', 'Sekretaris', 'Bendahara', 'Wakil Ketua', 'Wakil Sekretaris', 'Wakil Bendahara', 'Anggota'] };
/* Fakultas baku (dropdown). Data lama berupa teks bebas dipetakan ke nama baku saat dibaca; yang tidak dikenali menjadi "Lainnya" + teks aslinya. */
const FAKULTAS = ['Pertanian', 'Ekonomi dan Bisnis', 'Ekonomi dan Bisnis Islam', 'Ilmu Sosial dan Ilmu Politik', 'Matematika dan Ilmu Pengetahuan Alam', 'Teknologi Industri', 'Teknologi Infrastruktur dan Kewilayahan', 'Teknologi Informasi dan Ilmu Komputer', 'Keguruan dan Ilmu Pendidikan', 'Hukum', 'Ilmu Kesehatan', 'Teknik'];
const F = (n) => FAKULTAS.find((x) => x === n);
/* pilihan per kampus (hanya tampilan; server menerima seluruh daftar baku + Lainnya) */
const FAKULTAS_UNIV = { 'Universitas Lampung': ['Pertanian', 'Ekonomi dan Bisnis', 'Ilmu Sosial dan Ilmu Politik', 'Matematika dan Ilmu Pengetahuan Alam', 'Keguruan dan Ilmu Pendidikan', 'Hukum', 'Teknik'], 'Institut Teknologi Sumatera': ['Teknologi Industri', 'Teknologi Infrastruktur dan Kewilayahan'],
  'Universitas Islam Negeri Raden Intan Lampung': ['Ekonomi dan Bisnis Islam', 'Keguruan dan Ilmu Pendidikan', 'Hukum'], 'Politeknik Negeri Lampung': ['Pertanian'], 'IIB Darmajaya': ['Ekonomi dan Bisnis', 'Teknologi Informasi dan Ilmu Komputer'],
  'Universitas Teknokrat Indonesia': ['Ekonomi dan Bisnis', 'Teknik', 'Teknologi Informasi dan Ilmu Komputer'], 'Universitas Malahayati': ['Ilmu Kesehatan', 'Ekonomi dan Bisnis', 'Hukum'], 'Universitas Bandar Lampung': ['Ekonomi dan Bisnis', 'Hukum', 'Teknik', 'Keguruan dan Ilmu Pendidikan', 'Ilmu Sosial dan Ilmu Politik', 'Teknologi Informasi dan Ilmu Komputer'],
  'Politeknik Kesehatan Tanjung Karang': ['Ilmu Kesehatan'], 'Institut Pertanian Bogor': ['Pertanian'], 'Universitas Saburai': ['Ekonomi dan Bisnis', 'Keguruan dan Ilmu Pendidikan', 'Hukum', 'Pertanian', 'Teknik'] };
const FAK_ALIAS = { 'budidaya tanaman pangan': 'Pertanian', 'ekonomi': 'Ekonomi dan Bisnis', 'ekonomi dan manajemen': 'Ekonomi dan Bisnis', feb: 'Ekonomi dan Bisnis', febi: 'Ekonomi dan Bisnis Islam', fisip: 'Ilmu Sosial dan Ilmu Politik', 'ilmu sosial dan politik': 'Ilmu Sosial dan Ilmu Politik', mipa: 'Matematika dan Ilmu Pengetahuan Alam', fmipa: 'Matematika dan Ilmu Pengetahuan Alam', 'matematika dan ilmu pengetahuan': 'Matematika dan Ilmu Pengetahuan Alam',
  fti: 'Teknologi Industri', ftik: 'Teknologi Infrastruktur dan Kewilayahan', 'teknologi informasi': 'Teknologi Informasi dan Ilmu Komputer', 'ilmu komputer': 'Teknologi Informasi dan Ilmu Komputer', kip: 'Keguruan dan Ilmu Pendidikan', fkip: 'Keguruan dan Ilmu Pendidikan', 'pendidikan dan keguruan': 'Keguruan dan Ilmu Pendidikan' };
function fakultasBaku(raw) {
  const t = String(raw || '').replace(/&/g, ' dan ').replace(/[^a-zA-Z ]/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase(); if (!t) return '';
  const k = t.replace(/^fakultas /, ''); return FAKULTAS.find((x) => x.toLowerCase() === k) || FAK_ALIAS[k] || '';
}
/* { fakultas, fakultas_lain } dari isian lama/baru */
function fakultasOf(e) {
  const v = String(e.fakultas || '').trim(); if (!v) return { fakultas: '', fakultas_lain: '' };
  if (v === 'Lainnya') return { fakultas: 'Lainnya', fakultas_lain: String(e.fakultas_lain || '').trim() };
  const b = fakultasBaku(v); return b ? { fakultas: b, fakultas_lain: '' } : { fakultas: 'Lainnya', fakultas_lain: v };
}
/* Jurusan: isian bebas, dirapikan saat dibaca (spasi/kapital, awalan Jurusan/S1, salah ketik). Nama fakultas atau "-" di kolom jurusan dianggap salah isi (''). */
const JURUSAN = ['Agribisnis', 'Akuntansi', 'Manajemen', 'Biologi', 'Teknologi Hasil Pertanian', 'Ilmu Komunikasi', 'Sosiologi', 'Teknologi Pangan', 'Ekonomi Pembangunan', 'Fisika', 'Ilmu Administrasi Bisnis', 'Kimia', 'Administrasi Publik', 'Budidaya Tanaman Pangan', 'Ekonomi Syariah', 'Farmasi', 'Ilmu Hukum', 'Matematika', 'Pendidikan Bahasa Inggris', 'Pendidikan Bahasa dan Sastra Indonesia', 'Teknik Elektro', 'Teknik Lingkungan', 'Teknik Mesin'];
const JUR_ALIAS = { 'budidaya tanaman panga': 'Budidaya Tanaman Pangan', hukum: 'Ilmu Hukum' };
function jurusanBaku(raw) {
  let t = String(raw || '').replace(/\s+/g, ' ').trim().replace(/^(jurusan|s1|s2|d3|d4|prodi|program studi)\s+/i, '').trim(); if (!t || /^[-–.]+$/.test(t)) return '';
  if (t === t.toLowerCase() || t === t.toUpperCase()) t = t.toLowerCase().replace(/(^|\s)(\S)/g, (m, a, c) => a + c.toUpperCase()).replace(/\bDan\b/g, 'dan');
  const k = t.toLowerCase(); if (JUR_ALIAS[k]) return JUR_ALIAS[k];
  if (k === 'ilmu pengetahuan sosial' || fakultasBaku(t)) return ''; // nama fakultas, bukan jurusan
  return JURUSAN.find((x) => x.toLowerCase() === k) || t;
}
const OPT = {
  jurusan: JURUSAN,
  fakultas: FAKULTAS, fakultas_univ: FAKULTAS_UNIV,
  organisasi: ORGS, teams: RP_TEAMS, posisi: POSISI, posisi_rp: POSISI_RP, posisi_rp_lama: POSISI_RP_LAMA, kepengurusan_lama_sd: 'Saivara',
  departments: { 'Ruang Pangan': Object.keys(RP_TEAMS), Yayasan: YAYASAN_DEPTS },
  kepengurusan: ['Perdana', 'Bhavana', 'Naladhipa', 'Mahavira', 'Ghamakarta', 'Saivara', 'Aksanara'], // urut dari yang paling awal
  jenjang: ['SMA', 'D3', 'D4', 'S1', 'S2'],
  universitas: ['Universitas Lampung', 'Institut Teknologi Sumatera', 'Universitas Islam Negeri Raden Intan Lampung', 'Politeknik Negeri Lampung', 'IIB Darmajaya', 'Universitas Teknokrat Indonesia', 'Universitas Malahayati', 'Universitas Bandar Lampung', 'Politeknik Kesehatan Tanjung Karang', 'Universitas Saburai', 'Institut Pertanian Bogor', 'Lainnya'],
  hubungan: ['Ayah', 'Ibu', 'Saudara Kandung', 'Teman'],
  hobi: ['Membaca', 'Menulis', 'Memasak', 'Fotografi', 'Videografi', 'Desain Grafis', 'Musik', 'Menyanyi', 'Olahraga', 'Traveling', 'Berkebun', 'Menonton Film', 'Bermain Game', 'Berbicara di Depan Umum', 'Kegiatan Sosial', 'Kerajinan Tangan', 'Lainnya'],
  kendaraan: ['Ya', 'Tidak'],
  jenis_kelamin: ['Laki-Laki', 'Perempuan'],
  agama: ['Islam', 'Kristen Protestan', 'Katolik', 'Hindu', 'Buddha', 'Konghucu'], // enam agama resmi di Indonesia
  tipe_kerja: ['Penuh Waktu', 'Paruh Waktu', 'Lepas (Freelance)', 'Kontrak', 'Magang'],
};

/* ---------- wilayah (Kepmendagri No 300.2.2-2138/2025, lisensi MIT) ---------- */
let W;
function wil() {
  if (W) return W;
  const rows = JSON.parse(fs.readFileSync(path.join(__dirname, 'data', 'wilayah.json'), 'utf8')); const names = new Map(rows); const kids = new Map();
  const parent = (k) => (k.length === 2 ? '' : k.length === 5 ? k.slice(0, 2) : k.length === 8 ? k.slice(0, 5) : k.slice(0, 8));
  for (const [k, n] of rows) { const p = parent(k); if (!kids.has(p)) kids.set(p, []); kids.get(p).push([k, n]); }
  for (const arr of kids.values()) arr.sort((a, b) => a[1].localeCompare(b[1], 'id'));
  return (W = { names, kids });
}
const LEVEL_LEN = { prov: 2, kab: 5, kec: 8, kel: 13 };
function place(sel, level, parentCode, label) {
  if (!sel || !sel.kode) return null;
  const code = String(sel.kode); const w = wil();
  if (code.length !== LEVEL_LEN[level] || !w.names.has(code)) throw bad(`${label} tidak valid`);
  if (parentCode && !code.startsWith(parentCode + '.') ) throw bad(`${label} tidak sesuai dengan pilihan wilayah sebelumnya`);
  return { kode: code, nama: w.names.get(code) };
}
/* Riwayat pendidikan: daftar (maks. 6). SMA = nama sekolah + provinsi/kota-kab/kecamatan; D3–S2 = universitas, fakultas, jurusan, prodi.
   Format lama (objek tunggal) tetap diterima sebagai satu entri. */
function eduEntry(e, n) {
  if (!e || typeof e !== 'object') return null;
  const jenjang = optEnum(e.jenjang, OPT.jenjang, `Jenjang pendidikan #${n}`);
  if (jenjang === 'SMA') {
    const prov = place(e.prov, 'prov', null, `Provinsi SMA #${n}`), kab = place(e.kab, 'kab', null, `Kota/Kabupaten SMA #${n}`);
    if (kab && (!prov || !kab.kode.startsWith(prov.kode + '.'))) throw bad(`Kota/Kabupaten SMA #${n} tidak sesuai dengan provinsi`);
    const kec = place(e.kec, 'kec', kab?.kode, `Kecamatan SMA #${n}`); if (kec && !kab) throw bad(`Pilih Kota/Kabupaten SMA #${n} terlebih dahulu`);
    return { jenjang, nama_sma: str(e.nama_sma, 150), prov, kab, kec, ...eduDates(e, n) };
  }
  const univ = optEnum(e.universitas, OPT.universitas, `Universitas #${n}`);
  const fk = fakultasOf({ fakultas: str(e.fakultas, 100), fakultas_lain: str(e.fakultas_lain, 100) });
  if (!jenjang && !univ && !str(e.fakultas, 100) && !str(e.jurusan, 100) && !str(e.prodi, 100) && !str(e.mulai, 7)) return null;
  return { jenjang, universitas: univ, universitas_lain: univ === 'Lainnya' ? str(e.universitas_lain, 120) : '', ...fk, jurusan: str(e.jurusan, 100), prodi: str(e.prodi, 100), ...eduDates(e, n) };
}
/* periode pendidikan: bulan-tahun mulai & selesai; bila "pendidikan saat ini" dicentang, tanggal selesai dikosongkan */
function eduDates(e, n) {
  const saat = !!e.saat_ini; const mulai = ym(e.mulai, `Tanggal mulai pendidikan #${n}`); const selesai = saat ? '' : ym(e.selesai, `Tanggal selesai pendidikan #${n}`, true);
  if (mulai && selesai && selesai < mulai) throw bad(`Tanggal selesai pendidikan #${n} tidak boleh sebelum tanggal mulai`);
  return { mulai, saat_ini: saat, selesai };
}
function education(v) {
  const list = Array.isArray(v) ? v : v && typeof v === 'object' ? [v] : [];
  if (list.length > 5) throw bad('Maksimal 5 riwayat pendidikan');
  return list.map((e, i) => eduEntry(e, i + 1)).filter(Boolean);
}
/* Riwayat pekerjaan (opsional): daftar maks. 10. Tanggal berupa 'YYYY-MM'. Bila masih bekerja, tanggal selesai dikosongkan. */
const ym = (v, label, future = false) => { const x = str(v, 7); if (!x) return ''; if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(x) || +x.slice(0, 4) < 1960) throw bad(`${label} tidak valid`); if (!future && x > todayStr().slice(0, 7)) throw bad(`${label} tidak boleh di masa depan`); if (future && +x.slice(0, 4) > +todayStr().slice(0, 4) + 10) throw bad(`${label} tidak valid`); return x; };
function jobs(v) {
  const list = Array.isArray(v) ? v : []; if (list.length > 5) throw bad('Maksimal 5 riwayat pekerjaan');
  return list.map((e, i) => {
    if (!e || typeof e !== 'object') return null; const n = i + 1;
    const prov = place(e.prov, 'prov', null, `Provinsi pekerjaan #${n}`), kab = place(e.kab, 'kab', null, `Kota/Kabupaten pekerjaan #${n}`);
    if (kab && (!prov || !kab.kode.startsWith(prov.kode + '.'))) throw bad(`Kota/Kabupaten pekerjaan #${n} tidak sesuai dengan provinsi`);
    const kec = place(e.kec, 'kec', kab?.kode, `Kecamatan pekerjaan #${n}`); if (kec && !kab) throw bad(`Pilih Kota/Kabupaten pekerjaan #${n} terlebih dahulu`);
    const masih = !!e.masih; const mulai = ym(e.mulai, `Tanggal mulai pekerjaan #${n}`); const selesai = masih ? '' : ym(e.selesai, `Tanggal selesai pekerjaan #${n}`);
    if (mulai && selesai && selesai < mulai) throw bad(`Tanggal selesai pekerjaan #${n} tidak boleh sebelum tanggal mulai`);
    const o = { jabatan: str(e.jabatan, 100), perusahaan: str(e.perusahaan, 150), tipe: optEnum(e.tipe, OPT.tipe_kerja, `Tipe pekerjaan #${n}`), mulai, masih, selesai, prov, kab, kec };
    return o.jabatan || o.perusahaan || o.tipe || o.mulai || prov ? o : null;
  }).filter(Boolean);
}
/* Pencapaian dan penghargaan (opsional): daftar maks. 5, tiap entri berisi detail dan tahun (4 digit, tidak di masa depan). */
function achievements(v) {
  const list = Array.isArray(v) ? v : []; if (list.length > 5) throw bad('Maksimal 5 pencapaian dan penghargaan');
  const now = +todayStr().slice(0, 4);
  return list.map((e, i) => {
    if (!e || typeof e !== 'object') return null; const n = i + 1;
    const detail = str(e.detail, 200); const tahun = str(e.tahun, 4);
    if (tahun && (!/^\d{4}$/.test(tahun) || +tahun < 1970 || +tahun > now)) throw bad(`Tahun pencapaian #${n} tidak valid`);
    return detail || tahun ? { detail, tahun } : null;
  }).filter(Boolean);
}
/* Organisasi lain di luar Ruang Pangan (opsional): maks. 10; tanggal 'YYYY-MM'; bila masih aktif, tanggal selesai dikosongkan. */
function orgs(v) {
  const list = Array.isArray(v) ? v : []; if (list.length > 5) throw bad('Maksimal 5 organisasi lain');
  return list.map((e, i) => {
    if (!e || typeof e !== 'object') return null; const n = i + 1;
    const masih = !!e.masih; const mulai = ym(e.mulai, `Tanggal mulai organisasi #${n}`); const selesai = masih ? '' : ym(e.selesai, `Tanggal selesai organisasi #${n}`);
    if (mulai && selesai && selesai < mulai) throw bad(`Tanggal selesai organisasi #${n} tidak boleh sebelum tanggal mulai`);
    const o = { nama: str(e.nama, 150), posisi: str(e.posisi, 100), mulai, masih, selesai };
    return o.nama || o.posisi || o.mulai ? o : null;
  }).filter(Boolean);
}
function address(a, who) {
  if (!a || typeof a !== 'object') return null;
  const prov = place(a.prov, 'prov', null, `Provinsi (${who})`);
  const kab = place(a.kab, 'kab', null, `Kota/Kabupaten (${who})`);
  if (kab && (!prov || !kab.kode.startsWith(prov.kode + '.'))) throw bad(`Kota/Kabupaten (${who}) tidak sesuai dengan provinsi`);
  const kec = place(a.kec, 'kec', kab?.kode, `Kecamatan (${who})`); if (kec && !kab) throw bad(`Pilih Kota/Kabupaten (${who}) terlebih dahulu`);
  const kel = place(a.kel, 'kel', kec?.kode, `Kelurahan (${who})`); if (kel && !kec) throw bad(`Pilih Kecamatan (${who}) terlebih dahulu`);
  const pos = str(a.kode_pos, 5); if (pos && !/^\d{5}$/.test(pos)) throw bad(`Kode pos (${who}) harus 5 digit angka`);
  const alamat = str(a.alamat, 300);
  if (!prov && !pos && !alamat) return null;
  return { prov, kab, kec, kel, kode_pos: pos, alamat };
}

/* ---------- validator isian ---------- */
const optEnum = (v, list, label) => { const s = str(v, 120); if (!s) return ''; if (!list.includes(s)) throw bad(`${label} tidak valid`); return s; };
function phone(v, label) {
  const raw = str(v, 30); if (!raw) return ''; let d = raw.replace(/[\s\-().]/g, '');
  if (d.startsWith('+')) d = d.slice(1); if (d.startsWith('0')) d = '62' + d.slice(1);
  if (!/^628\d{7,12}$/.test(d)) throw bad(`${label} harus nomor WhatsApp Indonesia yang valid (mis. 0812xxxxxxx)`);
  return '+' + d;
}
function handle(v, label, host, max) {
  let s = str(v, 200); if (!s) return '';
  const m = s.match(new RegExp(`^(?:https?://)?(?:www\\.)?${host.replace('.', '\\.')}/@?([A-Za-z0-9._]+)/?(?:\\?.*)?$`, 'i')); if (m) s = m[1];
  s = s.replace(/^@/, ''); if (!new RegExp(`^[A-Za-z0-9._]{1,${max}}$`).test(s)) throw bad(`${label}: tulis username (mis. @namaanda) atau tautan profil`);
  return s;
}
function linkedin(v) {
  let s = str(v, 250); if (!s) return ''; if (!/^https?:\/\//i.test(s)) s = 'https://' + s;
  if (!/^https:\/\/([a-z]{2,3}\.)?linkedin\.com\/\S+$/i.test(s)) throw bad('LinkedIn harus berupa tautan profil (mis. https://www.linkedin.com/in/namaanda)');
  return s;
}
const birthDate = (v) => { const x = str(v, 10); if (!x) return ''; if (!/^\d{4}-\d{2}-\d{2}$/.test(x) || isNaN(Date.parse(x)) || new Date(x).toISOString().slice(0, 10) !== x) throw bad('Tanggal lahir tidak valid'); if (x > todayStr() || +x.slice(0, 4) < 1930) throw bad('Tanggal lahir tidak valid'); return x; };
/* posisi tanpa team: Vice President (Aksanara) dan Department Head (Perdana–Saivara) */
const noTeam = (org, posisi, nama) => (kpLama(nama) ? ['Department Head', 'Vice Department Head'].includes(posisi) : posisi === 'Vice President');
function peranEntry(e, nama) {
  const org = optEnum(e.organisasi, ORGS.map((o) => o.value), `Organisasi ${nama}`);
  const dept = org ? optEnum(e.department, OPT.departments[org], `Department ${nama}`) : '';
  const posisi = org ? optEnum(e.posisi, posisiFor(org, dept, nama), `Posisi ${nama}`) : '';
  const team = org === 'Ruang Pangan' && dept && posisi && !noTeam(org, posisi, nama) && RP_TEAMS[dept].length ? optEnum(e.team, RP_TEAMS[dept], `Team ${nama}`) : '';
  return { organisasi: org, department: dept, team, posisi };
}
function kepengurusan(list, awal, aktif) {
  if (list.length > 7) throw bad('Kepengurusan tidak valid'); const seen = new Set(); const out = [];
  for (const e of list) {
    if (!e || typeof e !== 'object') continue; const nama = optEnum(e.nama, KP, 'Kepengurusan'); if (!nama) continue;
    if (seen.has(nama)) throw bad(`Kepengurusan ${nama} terisi lebih dari sekali`); seen.add(nama);
    if (awal && aktif && !kpRange(awal, aktif).includes(nama)) throw bad(`Kepengurusan ${nama} di luar rentang ${awal} – ${aktif}`);
    out.push({ nama, ...peranEntry(e, nama) });
  }
  return out.sort((a, b) => KP.indexOf(a.nama) - KP.indexOf(b.nama));
}
/* Kepengurusan: tiap periode dari "awal bergabung" sampai "saat ini aktif" wajib punya peran sendiri (organisasi, department, posisi, team).
   Data lama (angkatan_*, satu objek peran) dinaikkan ke bentuk baru saat dibaca. */
const KP = OPT.kepengurusan;
const kpRange = (awal, aktif) => (KP.includes(awal) && KP.includes(aktif) && KP.indexOf(awal) <= KP.indexOf(aktif) ? KP.slice(KP.indexOf(awal), KP.indexOf(aktif) + 1) : []);
const needsTeam = (e) => e.organisasi === 'Ruang Pangan' && !!e.department && !!e.posisi && !noTeam(e.organisasi, e.posisi, e.nama) && (RP_TEAMS[e.department] || []).length > 0;
function upgrade(d) {
  d = d || {}; const id = { ...(d.identity || {}) };
  id.kepengurusan_awal = id.kepengurusan_awal || id.angkatan_awal || ''; id.kepengurusan_aktif = id.kepengurusan_aktif || id.angkatan_aktif || ''; delete id.angkatan_awal; delete id.angkatan_aktif;
  const kep = Array.isArray(d.kepengurusan) ? d.kepengurusan : (d.peran && d.peran.posisi && id.kepengurusan_aktif ? [{ nama: id.kepengurusan_aktif, ...d.peran }] : []);
  const fkEdu = (e) => (e && e.jenjang && e.jenjang !== 'SMA' ? { ...e, ...fakultasOf(e) } : e);
  return { ...d, identity: id, kepengurusan: kep, ...(Array.isArray(d.education) ? { education: d.education.map(fkEdu) } : {}), orgs_ada: d.orgs_ada || (Array.isArray(d.orgs) && d.orgs.length ? 'ya' : '') };
}
/* semua isian wajib kecuali: seluruh section Pekerjaan dan TikTok. Mengembalikan daftar isian yang masih kosong. */
function missing(d, name, hasPhoto, hasCeremony) {
  const m = []; const need = (v, l) => { if (!v || (Array.isArray(v) && !v.length)) m.push(l); };
  need(hasPhoto, 'Foto formal'); need(hasCeremony, 'Foto seremoni'); need(name, 'Nama lengkap');
  const i = d.identity; need(i.nama_panggilan, 'Nama panggilan'); need(i.jenis_kelamin, 'Jenis kelamin'); need(i.agama, 'Agama'); need(i.whatsapp, 'Nomor WhatsApp'); need(i.tempat_lahir, 'Tempat lahir'); need(i.tanggal_lahir, 'Tanggal lahir'); need(i.kepengurusan_awal, 'Kepengurusan awal bergabung'); need(i.kepengurusan_aktif, 'Kepengurusan saat ini aktif');
  for (const nm of kpRange(i.kepengurusan_awal, i.kepengurusan_aktif)) { // setiap kepengurusan dalam rentang wajib terisi
    const e = (d.kepengurusan || []).find((x) => x.nama === nm) || {}; const x = (l) => `Kepengurusan ${nm}: ${l}`;
    need(e.organisasi, x('Organisasi')); need(e.department, x('Department')); need(e.posisi, x('Posisi')); if (needsTeam(e)) need(e.team, x('Team'));
  }
  if (!d.education.length) m.push('Pendidikan');
  d.education.forEach((e, k) => { const x = (l) => `Pendidikan ${k + 1}: ${l}`; need(e.jenjang, x('Jenjang'));
    if (e.jenjang === 'SMA') { need(e.nama_sma, x('Nama SMA')); need(e.prov, x('Provinsi')); need(e.kab, x('Kota/Kabupaten')); need(e.kec, x('Kecamatan')); }
    else if (e.jenjang) { need(e.universitas, x('Universitas')); if (e.universitas === 'Lainnya') need(e.universitas_lain, x('Nama universitas')); need(e.fakultas, x('Fakultas')); if (e.fakultas === 'Lainnya') need(e.fakultas_lain, x('Nama fakultas')); need(e.jurusan, x('Jurusan')); need(e.prodi, x('Program studi')); }
    if (e.jenjang) { need(e.mulai, x('Tanggal mulai')); if (!e.saat_ini) need(e.selesai, x('Tanggal selesai')); } });
  /* Organisasi lain: pertanyaan Ya/Tidak wajib dijawab; bila Ya, minimal satu organisasi dengan isian lengkap */
  if (!d.orgs_ada) m.push('Organisasi lain: pilih Ya atau Tidak');
  else if (d.orgs_ada === 'ya') {
    if (!d.orgs.length) m.push('Organisasi lain: isi minimal satu organisasi');
    d.orgs.forEach((o, k) => { const x = (l) => `Organisasi lain ${k + 1}: ${l}`; need(o.nama, x('Nama organisasi')); need(o.posisi, x('Posisi')); need(o.mulai, x('Tanggal mulai')); if (!o.masih) need(o.selesai, x('Tanggal selesai')); });
  }
  const addr = (a, l) => { a = a || {}; need(a.prov, `${l}: Provinsi`); need(a.kab, `${l}: Kota/Kabupaten`); need(a.kec, `${l}: Kecamatan`); need(a.kel, `${l}: Kelurahan`); need(a.kode_pos, `${l}: Kode pos`); need(a.alamat, `${l}: Alamat lengkap`); };
  addr(d.address.ktp, 'Alamat KTP'); if (!d.address.same_as_ktp) addr(d.address.domisili, 'Alamat domisili');
  need(d.social.email, 'Email'); need(d.social.linkedin, 'LinkedIn'); need(d.social.instagram, 'Instagram');
  const em = d.emergency; need(em.nama, 'Nama kontak darurat'); need(em.hubungan, 'Hubungan kontak darurat'); need(em.whatsapp, 'WhatsApp kontak darurat');
  const it = d.interests; need(it.hobi, 'Hobi'); if (it.hobi.includes('Lainnya')) need(it.hobi_lain, 'Hobi lainnya'); need(it.karir_impian, 'Karir impian'); need(it.motivasi, 'Kalimat motivasi'); need(it.kendaraan, 'Kendaraan pribadi');
  return m;
}
function clean(b) {
  const id = b.identity || {}, ad = b.address || {}, so = b.social || {}, em = b.emergency || {}, it = b.interests || {};
  const orgsAda = optEnum(b.orgs_ada, ['ya', 'tidak'], 'Organisasi lain') || (Array.isArray(b.orgs) && b.orgs.length ? 'ya' : ''); // jawaban kosong tetapi ada isian = Ya
  const full = str(b.full_name, 100); if (full && full.length < 2) throw bad('Nama lengkap terlalu pendek');
  const awal = optEnum(id.kepengurusan_awal ?? id.angkatan_awal, KP, 'Kepengurusan awal bergabung'), aktif = optEnum(id.kepengurusan_aktif ?? id.angkatan_aktif, KP, 'Kepengurusan saat ini aktif');
  if (awal && aktif && KP.indexOf(awal) > KP.indexOf(aktif)) throw bad('Kepengurusan saat ini aktif tidak boleh sebelum kepengurusan awal bergabung');
  const kep = kepengurusan(Array.isArray(b.kepengurusan) ? b.kepengurusan : (b.peran && typeof b.peran === 'object' && aktif ? [{ nama: aktif, ...b.peran }] : []), awal, aktif);
  const peranAktif = kep.find((e) => e.nama === aktif) || { organisasi: '', department: '', team: '', posisi: '' };
  const hobi = Array.isArray(it.hobi) ? [...new Set(it.hobi.map((x) => str(x, 60)))] : []; for (const h of hobi) if (!OPT.hobi.includes(h)) throw bad('Pilihan hobi tidak valid');
  const email = str(so.email, 120); if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw bad('Format email tidak valid');
  const ktp = address(ad.ktp, 'alamat KTP'); const same = !!ad.same_as_ktp;
  const dom = same ? (ktp ? { ...ktp } : null) : address(ad.domisili, 'alamat domisili');
  return { full_name: full,
    data: {
      identity: { nama_panggilan: str(id.nama_panggilan, 50), jenis_kelamin: optEnum(id.jenis_kelamin, OPT.jenis_kelamin, 'Jenis kelamin'), agama: optEnum(id.agama, OPT.agama, 'Agama'), tempat_lahir: str(id.tempat_lahir, 100), tanggal_lahir: birthDate(id.tanggal_lahir), whatsapp: phone(id.whatsapp, 'Nomor WhatsApp'), kepengurusan_awal: awal, kepengurusan_aktif: aktif },
      kepengurusan: kep,
      peran: { organisasi: peranAktif.organisasi, department: peranAktif.department, team: peranAktif.team, posisi: peranAktif.posisi }, // peran kepengurusan aktif (dipakai untuk sebutan posisi)
      education: education(b.education),
      jobs: jobs(b.jobs),
      orgs_ada: orgsAda,
      orgs: orgsAda === 'tidak' ? [] : orgs(b.orgs),
      achievements: achievements(b.achievements),
      address: { ktp, same_as_ktp: same, domisili: dom },
      social: { email, linkedin: linkedin(so.linkedin), instagram: handle(so.instagram, 'Instagram', 'instagram.com', 30), tiktok: handle(so.tiktok, 'TikTok', 'tiktok.com', 24) },
      emergency: { nama: str(em.nama, 100), hubungan: optEnum(em.hubungan, OPT.hubungan, 'Hubungan kontak darurat'), whatsapp: phone(em.whatsapp, 'Nomor WhatsApp kontak darurat') },
      interests: { hobi, hobi_lain: hobi.includes('Lainnya') ? str(it.hobi_lain, 100) : '', karir_impian: str(it.karir_impian, 100), motivasi: str(it.motivasi, 200), kendaraan: optEnum(it.kendaraan, OPT.kendaraan, 'Kendaraan pribadi') },
    } };
}

/* ---------- foto ---------- */
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: IMG.MAX_BYTES, files: 1 } });
const COL = { formal: 'photo_formal', ceremony: 'photo_ceremony' };
const rmFile = (f) => { if (f && /^[a-f0-9-]{36}\.(jpg|png|webp)$/.test(f)) storage.remove(f); };

const GROUP_DEPT = { Pembina: 'Dewan Pembina', Pengawas: 'Dewan Pengawas', Pengurus: 'Dewan Pengurus' };
async function defaultsFor(user) {
  const m = await q1("SELECT * FROM org_members WHERE lower(name)=lower(?) AND status='Aktif' AND (org='Yayasan' OR period LIKE 'Aksanara%') ORDER BY (org='Ruang Pangan' AND period LIKE 'Aksanara%') DESC, id LIMIT 1", user.name);
  const none = { full_name: user.name, organisasi: '', department: '', team: '', posisi: '', kepengurusan_aktif: '' };
  if (!m) return none;
  if (m.org === 'Yayasan') {
    const posisi = m.position.replace(/ (Pembina|Pengawas|Pengurus)$/, ''); const wakil = /^Wakil Ketua/.test(m.position) ? 'Wakil Ketua' : posisi;
    return { ...none, organisasi: 'Yayasan', department: GROUP_DEPT[m.division] || '', posisi: POSISI.Yayasan.includes(wakil) ? wakil : '' };
  }
  const dept = m.position === 'President' ? 'Executive' : (m.division || '');
  return { ...none, organisasi: 'Ruang Pangan', department: dept, team: m.position !== 'Vice President' && RP_TEAMS[dept]?.includes(m.team) ? m.team : '', posisi: posisiFor('Ruang Pangan', dept).includes(m.position) ? m.position : '', kepengurusan_aktif: /^Aksanara/.test(m.period || '') ? 'Aksanara' : '' };
}
/* Sebutan posisi: Yayasan → "Ketua Dewan Pengurus"; Ruang Pangan → hanya posisi (tanpa nama department) */
const titleOf = (p) => (!p || !p.organisasi || !p.posisi ? '' : p.organisasi === 'Yayasan' ? `${p.posisi} ${p.department || ''}`.trim() : p.posisi);
async function titleFor(user, row) {
  const sd = row ? upgrade(JSON.parse(row.data)) : null; const saved = sd ? (sd.kepengurusan.find((e) => e.nama === sd.identity.kepengurusan_aktif) || sd.peran) : null;
  return titleOf(saved && saved.posisi ? saved : await defaultsFor(user));
}
/* fakultas per universitas: pengaturan admin (settings.fakultas_univ); bila belum diatur memakai bawaan */
const fakultasUniv = async () => { try { const v = JSON.parse((await getSettings()).fakultas_univ || ''); if (v && typeof v === 'object') return { ...FAKULTAS_UNIV, ...v }; } catch (_) { /* bawaan */ } return FAKULTAS_UNIV; };
const view = async (user) => {
  const row = await q1('SELECT * FROM user_profiles WHERE user_id=?', user.id);
  return { account: { id: user.id, username: user.username, name: user.name, role: user.role, member_no: user.member_no || null }, profile: row ? upgrade(JSON.parse(row.data)) : null, photos: { formal: row?.photo_formal || null, ceremony: row?.photo_ceremony || null },
    title: await titleFor(user, row), updated_at: row?.updated_at || null, defaults: await defaultsFor(user), options: { ...OPT, fakultas_univ: await fakultasUniv() } };
};

/* ---------- pemantauan kelengkapan profil (admin) ---------- */
/* data lama/kosong dinormalkan ke bentuk yang dipakai missing() */
const normData = (raw) => {
  let d = {}; try { d = raw ? JSON.parse(raw) : {}; } catch (_) { d = {}; } d = upgrade(d);
  const edu = Array.isArray(d.education) ? d.education : d.education && typeof d.education === 'object' && d.education.jenjang ? [d.education] : [];
  const it = d.interests || {};
  return { identity: d.identity || {}, peran: d.peran || {}, kepengurusan: d.kepengurusan, education: edu.map((e) => (e && e.jenjang && e.jenjang !== 'SMA' ? { ...e, ...fakultasOf(e) } : e)), jobs: Array.isArray(d.jobs) ? d.jobs : [], orgs_ada: d.orgs_ada || (Array.isArray(d.orgs) && d.orgs.length ? 'ya' : ''), orgs: Array.isArray(d.orgs) ? d.orgs : [], achievements: Array.isArray(d.achievements) ? d.achievements : [], address: d.address || {}, social: d.social || {}, emergency: d.emergency || {}, interests: { ...it, hobi: Array.isArray(it.hobi) ? it.hobi : [] } };
};
async function progressRows() {
  const us = await q("SELECT u.id,u.username,u.name,u.role,u.member_no,p.data,p.photo_formal,p.photo_ceremony,p.updated_at FROM users u LEFT JOIN user_profiles p ON p.user_id=u.id WHERE u.active=1 AND u.username<>'admin' ORDER BY u.name");
  const rows = []; const soBy = new Map(); // Struktur Organisasi Ruang Pangan per kepengurusan: nama yang tercantum di SO tersebut (bukan isian profil)
  for (const o of await q("SELECT member_no, period FROM org_members WHERE org='Ruang Pangan' AND status='Aktif' AND member_no IS NOT NULL AND period IS NOT NULL")) { const k = OPT.kepengurusan.find((x) => o.period.toLowerCase().startsWith(x.toLowerCase())); if (k) { if (!soBy.has(o.member_no)) soBy.set(o.member_no, new Set()); soBy.get(o.member_no).add(k); } }
  for (const u of us) {
    const d = normData(u.data); const started = !!(u.data && Object.keys(JSON.parse(u.data)).length);
    const miss = missing(d, u.name, !!u.photo_formal, !!u.photo_ceremony); const title = await titleFor(u, u.data ? { data: u.data } : null);
    const job = d.jobs.length > 0 && d.jobs.every((j) => j.jabatan && j.perusahaan && j.tipe && j.mulai && (j.masih || j.selesai) && j.kec);
    const opt = { tiktok: !!d.social.tiktok, pekerjaan: job };
    rows.push({ id: u.id, name: u.name, username: u.username, member_no: u.member_no || '', title, status: !miss.length ? 'Lengkap' : (started || u.photo_formal ? 'Belum lengkap' : 'Belum mulai'),
      so: OPT.kepengurusan.filter((k) => soBy.get(u.member_no)?.has(k)), kosong: miss.length, missing: miss, opsional_terisi: Object.values(opt).filter(Boolean).length, opt, updated_at: u.updated_at || null });
  }
  return rows;
}
const bySo = (rows, so) => (OPT.kepengurusan.includes(so) ? rows.filter((x) => x.so.includes(so)) : rows);
const ORDER = { 'Belum mulai': 0, 'Belum lengkap': 1, Lengkap: 2 };

module.exports = function profileRouter() {
  const r = express.Router();
  const adminOnly = (req, res, next) => (req.user.role === 'admin' ? next() : next(new HttpError(403, 'Hanya untuk administrator')));
  r.get('/fakultas-univ', adminOnly, async (req, res) => res.json({ universitas: OPT.universitas.filter((u) => u !== 'Lainnya'), fakultas: FAKULTAS, map: await fakultasUniv() }));
  r.put('/fakultas-univ', adminOnly, async (req, res) => {
    const m = (req.body && req.body.map) || {}; const out = {};
    for (const u of OPT.universitas.filter((x) => x !== 'Lainnya')) { const l = Array.isArray(m[u]) ? m[u] : []; if (l.some((f) => !FAKULTAS.includes(f))) throw bad(`Fakultas tidak valid untuk ${u}`); out[u] = FAKULTAS.filter((f) => l.includes(f)); }
    await setSetting('fakultas_univ', JSON.stringify(out)); await audit(req.user, 'UBAH', 'pengaturan', 'fakultas_univ', null, req.ip); res.json({ ok: true, map: out });
  });
  r.get('/profile-progress', adminOnly, async (req, res) => {
    const rows = bySo(await progressRows(), req.query.so).sort((a, b) => ORDER[a.status] - ORDER[b.status] || b.kosong - a.kosong || a.name.localeCompare(b.name, 'id'));
    const n = (s) => rows.filter((x) => x.status === s).length;
    res.json({ rows, summary: { total: rows.length, lengkap: n('Lengkap'), belum_lengkap: n('Belum lengkap'), belum_mulai: n('Belum mulai') } });
  });
  r.get('/profile-progress/export', adminOnly, async (req, res) => {
    const rows = bySo(await progressRows(), req.query.so).sort((a, b) => ORDER[a.status] - ORDER[b.status] || a.name.localeCompare(b.name, 'id')); const n = (s) => rows.filter((x) => x.status === s).length;
    const col = (key, label, type = 'text') => ({ key, label, type });
    await sendDoc(res, { title: 'Pemantauan Kelengkapan Profil', summary: [{ label: 'Total pengguna', value: rows.length, type: 'num' }, { label: 'Lengkap', value: n('Lengkap'), type: 'num' }, { label: 'Belum lengkap', value: n('Belum lengkap'), type: 'num' }, { label: 'Belum mulai', value: n('Belum mulai'), type: 'num' }],
      sections: [{ title: 'Daftar pengguna', columns: [col('name', 'Nama'), col('username', 'Username'), col('member_no', 'Nomor ID'), col('title', 'Posisi'), col('status', 'Status'), col('kosong', 'Isian wajib kosong', 'num'), col('opsional_terisi', 'Opsional terisi (dari 2)', 'num'), col('updated_at', 'Terakhir diubah', 'datetime'), col('belum', 'Yang belum diisi')],
        rows: rows.map((x) => ({ ...x, belum: x.missing.join('; ') })) }] }, req.query.format || 'xlsx', 'kelengkapan-profil');
  });
  r.get('/wilayah', async (req, res) => {
    const parent = String(req.query.parent || ''); if (!/^[0-9.]{0,13}$/.test(parent)) throw bad('Parameter tidak valid');
    const w = wil(); if (parent && !w.names.has(parent)) throw new HttpError(404, 'Wilayah tidak ditemukan');
    res.set('Cache-Control', 'private, max-age=3600'); res.json((w.kids.get(parent) || []).map(([kode, nama]) => ({ kode, nama })));
  });
  /* administrator dapat membuka/mengubah profil pengguna lain lewat ?uid=ID; selain itu selalu profil sendiri */
  r.use(async (req, res, next) => {
    if (!/^\/profile(\/|$)/.test(req.path)) return next();
    const id = Number(req.query.uid); req.tg = req.user;
    if (req.user.role === 'admin' && id && id !== req.user.id) { const u = await q1('SELECT * FROM users WHERE id=?', id); if (!u) throw new HttpError(404, 'Pengguna tidak ditemukan'); req.tg = u; }
    next();
  });
  r.get('/profile', async (req, res) => res.json(await view(req.tg)));
  r.put('/profile', async (req, res) => {
    const { full_name, data } = clean(req.body || {}); const t = nowStr();
    const cur = await q1('SELECT photo_formal, photo_ceremony FROM user_profiles WHERE user_id=?', req.tg.id);
    const miss = missing(data, full_name || req.tg.name, !!cur?.photo_formal, !!cur?.photo_ceremony);
    if (!req.body?.draft && miss.length) throw bad(`Lengkapi isian wajib: ${miss.slice(0, 8).join(', ')}${miss.length > 8 ? ` dan ${miss.length - 8} isian lainnya` : ''}`);
    await run('INSERT INTO user_profiles(user_id,data,updated_at) VALUES(?,?,?) ON CONFLICT(user_id) DO UPDATE SET data=excluded.data, updated_at=excluded.updated_at', req.tg.id, JSON.stringify(data), t);
    if (full_name && full_name !== req.tg.name) await run('UPDATE users SET name=? WHERE id=?', full_name, req.tg.id);
    await audit(req.user, 'UBAH', 'profil', req.tg.username, req.tg.id !== req.user.id ? { oleh_admin: true } : null, req.ip);
    res.json(await view(await q1('SELECT * FROM users WHERE id=?', req.tg.id)));
  });
  r.post('/profile/photo/:kind', async (req, res, next) => { if (!COL[req.params.kind]) return next(new HttpError(404, 'Jenis foto tidak dikenal')); upload.single('file')(req, res, (e) => (e ? next(e.code === 'LIMIT_FILE_SIZE' ? bad('Ukuran foto maksimal 5 MB') : bad('Unggah gagal')) : next())); }, async (req, res) => {
    if (!req.file) throw bad('Foto tidak ditemukan'); const ext = IMG.sniff(req.file.buffer); if (!ext || ext === 'pdf') throw bad('Format foto harus JPG, PNG, HEIC, atau WEBP');
    const c = await IMG.compress(req.file.buffer, ext === 'gif' ? 'png' : ext, req.params.kind === 'formal' ? 1000 : 1400); const name = crypto.randomUUID() + '.' + c.ext; await storage.put(name, c.buffer);
    const col = COL[req.params.kind]; const old = (await q1(`SELECT ${col} f FROM user_profiles WHERE user_id=?`, req.tg.id))?.f; const t = nowStr();
    await run(`INSERT INTO user_profiles(user_id,data,${col},updated_at) VALUES(?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET ${col}=excluded.${col}, updated_at=excluded.updated_at`, req.tg.id, '{}', name, t);
    rmFile(old); await audit(req.user, 'UNGGAH', 'foto profil', req.params.kind, { pengguna: req.tg.username }, req.ip); res.status(201).json({ file: name });
  });
  r.delete('/profile/photo/:kind', async (req, res) => {
    const col = COL[req.params.kind]; if (!col) throw new HttpError(404, 'Jenis foto tidak dikenal');
    const old = (await q1(`SELECT ${col} f FROM user_profiles WHERE user_id=?`, req.tg.id))?.f; await run(`UPDATE user_profiles SET ${col}=NULL, updated_at=? WHERE user_id=?`, nowStr(), req.tg.id); rmFile(old); res.json({ ok: true });
  });
  return r;
};
module.exports.OPT = OPT;
module.exports.progressRows = progressRows;
module.exports.upgrade = upgrade;
module.exports.place = place;
module.exports.jurusanBaku = jurusanBaku;
/* kelengkapan profil 100% (seluruh isian wajib terisi) — dipakai untuk membuka Direktori Alumni */
module.exports.completeness = async (user) => {
  const row = await q1('SELECT data, photo_formal, photo_ceremony FROM user_profiles WHERE user_id=?', user.id);
  const miss = missing(normData(row?.data), user.name, !!row?.photo_formal, !!row?.photo_ceremony);
  return { complete: miss.length === 0, kosong: miss.length, contoh: miss.slice(0, 4) };
};
