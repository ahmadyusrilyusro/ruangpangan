'use strict';
/* Bentuk kepanitiaan kartu aktivitas: Lunik (koordinator + anggota) atau Balak (tiap anggota punya spesifik tugas, dengan batas orang per tugas). */
const { bad } = require('./logic');
const JOBS = [['Sekretaris dan Bendahara', 1], ['Moderator dan Acara', 3], ['Relasi dan Kerjasama', 2], ['Perlengkapan', 3], ['Desain dan Dokumentasi', 1]];
const FORMS = ['Lunik', 'Balak'];
function crew(b, names) { // names = anggota yang sudah divalidasi
  const panitia = b.panitia == null || b.panitia === '' ? 'Lunik' : b.panitia; if (!FORMS.includes(panitia)) throw bad('Bentuk kepanitiaan harus Lunik atau Balak');
  const jobs = {}; if (panitia === 'Balak') {
    const raw = b.jobs && typeof b.jobs === 'object' ? b.jobs : {}; const n = {};
    for (const nm of names) { const j = raw[nm]; if (!JOBS.some((x) => x[0] === j)) throw bad(`Pilih spesifik tugas untuk ${nm}`); jobs[nm] = j; n[j] = (n[j] || 0) + 1; }
    for (const [j, max] of JOBS) if ((n[j] || 0) > max) throw bad(`Spesifik tugas "${j}" maksimal ${max} orang`);
  }
  return { panitia, jobs: JSON.stringify(jobs) };
}
module.exports = { JOBS, FORMS, crew };
