'use strict';
/* Direktori Alumni: 1 anggota = 1 kartu, urut nomor anggota. Sumber: registri nomor anggota resmi (member_registry),
   dilengkapi profil pengguna (foto, pendidikan, pekerjaan, kontak) bila anggota sudah punya akun dan mengisi profilnya. */
const express = require('express');
const { q, q1 } = require('./db');
const { HttpError } = require('./logic');
const { upgrade, jurusanBaku } = require('./profile');
const { KP, FORMAT } = require('./members');

/* Angkatan bergabung selalu mengikuti rentang nomor anggota (pembagian resmi), bukan isian profil. */
const COHORTS = [[2001, 2016, 'Perdana'], [2201, 2225, 'Bhavana'], [2301, 2327, 'Naladhipa'], [2328, 2364, 'Mahavira'], [2401, 2417, 'Ghamakarta'], [2501, 2535, 'Saivara'], [2601, 2629, 'Aksanara']];
const COHORT_OVERRIDE = { HDLRP2365: 'Naladhipa' }; // Heika Sazaki: nomor di luar rentang, tetap angkatan Naladhipa
const IN_MEMORIAM = new Set(['HDLRP2308']); // alumni yang telah berpulang (Redi Yansah): kartu diberi pita hitam
const cohortFromNo = (no) => { if (COHORT_OVERRIDE[no]) return COHORT_OVERRIDE[no]; const n = Number(String(no).slice(5)); return (COHORTS.find(([a, b]) => n >= a && n <= b) || [])[2] || ''; };

const SQL = `SELECT r.member_no, r.name reg_name, u.name user_name, u.dir_label, p.data, p.photo_formal,
    EXISTS(SELECT 1 FROM org_members o WHERE o.member_no=r.member_no AND o.status='Aktif' AND (o.org='Ruang Pangan' AND o.period LIKE 'Aksanara%')) aktif
  FROM member_registry r LEFT JOIN users u ON u.member_no=r.member_no AND u.active=1 LEFT JOIN user_profiles p ON p.user_id=u.id`;
const parse = (raw) => { try { return upgrade(raw ? JSON.parse(raw) : {}); } catch (_) { return upgrade({}); } };

/* status = label manual admin (Pengaturan › Pengguna) bila ada; kalau tidak, otomatis: Aktif (struktur Aksanara) / Alumni */
function base(r) {
  const d = parse(r.data);
  return { d, row: { member_no: r.member_no, name: r.user_name || r.reg_name, status: r.dir_label || (r.aktif ? 'Aktif' : 'Alumni'), angkatan: cohortFromNo(r.member_no), photo: r.photo_formal || null, ...(IN_MEMORIAM.has(r.member_no) ? { in_memoriam: true } : {}) } };
}
const year = (ym) => (ym ? ym.slice(0, 4) : '');
const span = (mulai, selesai, saat) => (mulai ? ` (${year(mulai)} - ${saat ? 'sekarang' : year(selesai) || '…'})` : '');
const newest = (a, b, flag) => (b[flag] ? 1 : 0) - (a[flag] ? 1 : 0) || String(b.selesai || '').localeCompare(String(a.selesai || '')) || String(b.mulai || '').localeCompare(String(a.mulai || ''));
/* Peran di organisasi Ruang Pangan pada kepengurusan terakhir yang dipilih anggota (entri Ruang Pangan dengan urutan kepengurusan tertinggi).
   Format: President = "President Ruang Pangan Bhavana"; Vice President = Posisi + Department; Team Leader/Member = Posisi + Tim + Department, diakhiri "Ruang Pangan <kepengurusan>". */
function peranRuangPangan(list) {
  const e = [...list].filter((x) => x.organisasi === 'Ruang Pangan' && x.posisi).sort((a, b) => KP.indexOf(b.nama) - KP.indexOf(a.nama))[0];
  if (!e) return null;
  const parts = e.posisi === 'President' ? [e.posisi] : e.posisi === 'Vice President' ? [e.posisi, e.department] : [e.posisi, e.team, e.department];
  return parts.filter(Boolean).join(' · ') + ` Ruang Pangan ${e.nama}`;
}
/* Pendidikan: "Jenjang Jurusan Nama Kampus (tahun - tahun)"; semua entri, yang terbaru/masih berjalan di atas */
function pendidikan(list) {
  return [...list].sort((a, b) => newest(a, b, 'saat_ini')).filter((e) => e.jenjang).map((e) => {
    if (e.jenjang === 'SMA') return `SMA ${e.nama_sma || ''}`.trim() + span(e.mulai, e.selesai, e.saat_ini);
    const kampus = e.universitas === 'Lainnya' ? e.universitas_lain : e.universitas;
    return [e.jenjang, e.jurusan, kampus].filter(Boolean).join(' ') + span(e.mulai, e.selesai, e.saat_ini);
  });
}
/* Pencapaian dan penghargaan: "Detail (tahun)"; tahun terbaru di atas */
function pencapaian(list) {
  return [...list].filter((a) => a.detail).sort((a, b) => String(b.tahun || '').localeCompare(String(a.tahun || ''))).map((a) => a.detail + (a.tahun ? ` (${a.tahun})` : ''));
}
/* Pekerjaan: "Jabatan · Perusahaan (tahun - tahun)"; semua entri, yang masih berlangsung/terbaru di atas */
function pekerjaan(list) {
  return [...list].sort((a, b) => newest(a, b, 'masih')).filter((j) => j.jabatan || j.perusahaan).map((j) => [j.jabatan, j.perusahaan].filter(Boolean).join(' · ') + span(j.mulai, j.selesai, j.masih));
}


/* Ringkasan: statistik deskriptif seluruh anggota (1 orang = 1 Nomor ID). Filter kepengurusan = tercantum di struktur Ruang Pangan periode itu. */
const BELUM = 'Belum diisi';
const norm = (x) => String(x || '').replace(/\s+/g, ' ').trim();
function tally(people, pick) {
  const m = new Map();
  for (const d of people) {
    const vals = [...new Set((d ? pick(d) : []).map(norm).filter(Boolean))];
    for (const v of vals.length ? vals : [BELUM]) { const k = v.toLowerCase(); const e = m.get(k) || { label: v, n: 0 }; e.n++; m.set(k, e); }
  }
  return [...m.values()].sort((a, b) => (a.label === BELUM) - (b.label === BELUM) || b.n - a.n || a.label.localeCompare(b.label, 'id'));
}
/* grup pendidikan: sarjana = Diploma (D3/D4) dan Sarjana (S1); magister = S2 */
const kampus = (d, grp) => (d.education || []).filter((e) => (grp === 'magister' ? e.jenjang === 'S2' : ['D3', 'D4', 'S1'].includes(e.jenjang)));
function ringkasan(people, grp) {
  const edu = (f) => (d) => kampus(d, grp).map(f);
  return [
    { key: 'gender', title: 'Jenis Kelamin', items: tally(people, (d) => [d.identity && d.identity.jenis_kelamin]) },
    { key: 'agama', title: 'Agama', items: tally(people, (d) => [d.identity && d.identity.agama]) },
    { key: 'minat', title: 'Minat', items: tally(people, (d) => (d.interests && d.interests.hobi) || []) },
    { key: 'kota', title: 'Kota Alamat Asal', items: tally(people, (d) => [d.address && d.address.ktp && d.address.ktp.kab && d.address.ktp.kab.nama]) },
    { key: 'perusahaan', title: 'Perusahaan', items: tally(people, (d) => (d.jobs || []).map((j) => j.perusahaan)) },
    { key: 'posisi', title: 'Posisi', items: tally(people, (d) => (d.jobs || []).map((j) => j.jabatan)) },
    { key: 'univ', title: 'Universitas', items: tally(people, edu((e) => (e.universitas === 'Lainnya' ? e.universitas_lain : e.universitas))) },
    { key: 'fakultas', title: 'Fakultas', items: tally(people, edu((e) => (e.fakultas === 'Lainnya' ? e.fakultas_lain : e.fakultas))) },
    { key: 'jurusan', title: 'Jurusan', items: tally(people, edu((e) => jurusanBaku(e.jurusan))) },
  ];
}

module.exports = function alumniRouter() {
  const r = express.Router();
  r.get('/alumni-ringkasan', async (req, res) => {
    const per = String(req.query.period || ''); if (per && !KP.includes(per)) throw new HttpError(400, 'Kepengurusan tidak dikenal');
    let rows = await q(SQL + ' ORDER BY r.member_no');
    if (per) { const ok = new Set((await q("SELECT DISTINCT member_no FROM org_members WHERE org='Ruang Pangan' AND member_no IS NOT NULL AND period LIKE ?", per + '%')).map((x) => x.member_no)); rows = rows.filter((x) => ok.has(x.member_no)); }
    res.json({ total: rows.length, periods: KP, sections: ringkasan(rows.map((x) => (x.data && x.data !== '{}' ? parse(x.data) : null)), req.query.jenjang === 'magister' ? 'magister' : 'sarjana') });
  });
  r.get('/alumni', async (req, res) => {
    const rows = (await q(SQL + ' ORDER BY r.member_no')).map((x) => base(x).row);
    res.json({ rows, angkatan: KP, total: rows.length, aktif: rows.filter((x) => x.status === 'Aktif').length });
  });
  r.get('/alumni/:no', async (req, res) => {
    if (!FORMAT.test(req.params.no)) throw new HttpError(404, 'Anggota tidak ditemukan');
    const x = await q1(SQL + ' WHERE r.member_no=?', req.params.no); if (!x) throw new HttpError(404, 'Anggota tidak ditemukan');
    const { d, row } = base(x); const so = d.social || {};
    res.json({ ...row, peran_rp: peranRuangPangan(d.kepengurusan || []), pendidikan: pendidikan(d.education || []), pencapaian: pencapaian(d.achievements || []), ...(row.status === 'Gagal' ? { keterangan: 'Gagal Berkomitmen di Ruang Pangan' } : {}), pekerjaan: pekerjaan(d.jobs || []), profil_terisi: !!(x.data && x.data !== '{}'),
      motivasi: (d.interests && d.interests.motivasi) || '', kontak: { email: so.email || '', linkedin: so.linkedin || '', instagram: so.instagram || '', whatsapp: d.identity.whatsapp || '' } });
  });
  return r;
};
module.exports.cohortFromNo = cohortFromNo;
