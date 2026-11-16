'use strict';
/* Direktori Alumni: 1 anggota = 1 kartu, urut nomor anggota. Sumber: registri nomor anggota resmi (member_registry),
   dilengkapi profil pengguna (foto, pendidikan, pekerjaan, kontak) bila anggota sudah punya akun dan mengisi profilnya. */
const express = require('express');
const { q, q1 } = require('./db');
const { HttpError } = require('./logic');
const { upgrade } = require('./profile');
const { KP, FORMAT } = require('./members');

/* Angkatan bergabung. Bila profil belum diisi, diturunkan dari 2 digit tahun pada nomor anggota (HDLRP<tahun><urut>):
   20 → Perdana, 21 → Bhavana, 22 → Naladhipa, 23 → Mahavira, 24 → Ghamakarta, 25 → Saivara, 26 → Aksanara. */
const cohortFromNo = (no) => KP[Number(String(no).slice(5, 7)) - 20] || '';

const SQL = `SELECT r.member_no, r.name reg_name, u.name user_name, p.data, p.photo_formal,
    EXISTS(SELECT 1 FROM org_members o WHERE o.member_no=r.member_no AND o.status='Aktif' AND (o.org='Yayasan' OR o.period LIKE 'Aksanara%')) aktif
  FROM member_registry r LEFT JOIN users u ON u.member_no=r.member_no AND u.active=1 LEFT JOIN user_profiles p ON p.user_id=u.id`;
const parse = (raw) => { try { return upgrade(raw ? JSON.parse(raw) : {}); } catch (_) { return upgrade({}); } };

function base(r) {
  const d = parse(r.data); const awal = d.identity.kepengurusan_awal;
  return { d, row: { member_no: r.member_no, name: r.user_name || r.reg_name, status: r.aktif ? 'Aktif' : 'Alumni', angkatan: awal || cohortFromNo(r.member_no), angkatan_dari: awal ? 'profil' : 'nomor', photo: r.photo_formal || null } };
}
const year = (ym) => (ym ? ym.slice(0, 4) : '');
const span = (mulai, selesai, saat) => (mulai ? ` (${year(mulai)}–${saat ? 'sekarang' : year(selesai) || '…'})` : '');
/* pendidikan terkini / terakhir: yang masih berjalan, bila tidak ada maka yang paling akhir selesai */
function pendidikan(list) {
  const e = [...list].sort((a, b) => (b.saat_ini ? 1 : 0) - (a.saat_ini ? 1 : 0) || String(b.selesai || '').localeCompare(String(a.selesai || '')) || String(b.mulai || '').localeCompare(String(a.mulai || '')))[0];
  if (!e || !e.jenjang) return null;
  const nama = e.jenjang === 'SMA' ? e.nama_sma : (e.universitas === 'Lainnya' ? e.universitas_lain : e.universitas);
  const prodi = e.jenjang === 'SMA' ? '' : e.prodi;
  return [`${e.jenjang}${prodi ? ' ' + prodi : ''}`, nama].filter(Boolean).join(' · ') + span(e.mulai, e.selesai, e.saat_ini);
}
/* pekerjaan terkini: yang masih berlangsung, bila tidak ada maka yang paling akhir */
function pekerjaan(list) {
  const j = [...list].sort((a, b) => (b.masih ? 1 : 0) - (a.masih ? 1 : 0) || String(b.selesai || '').localeCompare(String(a.selesai || '')) || String(b.mulai || '').localeCompare(String(a.mulai || '')))[0];
  if (!j || !(j.jabatan || j.perusahaan)) return null;
  return [j.jabatan, j.perusahaan].filter(Boolean).join(' · ') + span(j.mulai, j.selesai, j.masih);
}

module.exports = function alumniRouter() {
  const r = express.Router();
  r.get('/alumni', async (req, res) => {
    const rows = (await q(SQL + ' ORDER BY r.member_no')).map((x) => base(x).row);
    res.json({ rows, angkatan: KP, total: rows.length, aktif: rows.filter((x) => x.status === 'Aktif').length });
  });
  r.get('/alumni/:no', async (req, res) => {
    if (!FORMAT.test(req.params.no)) throw new HttpError(404, 'Anggota tidak ditemukan');
    const x = await q1(SQL + ' WHERE r.member_no=?', req.params.no); if (!x) throw new HttpError(404, 'Anggota tidak ditemukan');
    const { d, row } = base(x); const so = d.social || {};
    res.json({ ...row, pendidikan: pendidikan(d.education || []), pekerjaan: pekerjaan(d.jobs || []), profil_terisi: !!(x.data && x.data !== '{}'),
      kontak: { email: so.email || '', linkedin: so.linkedin || '', instagram: so.instagram || '', whatsapp: d.identity.whatsapp || '' } });
  });
  return r;
};
module.exports.cohortFromNo = cohortFromNo;
