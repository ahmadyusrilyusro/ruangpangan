'use strict';
/* Backdate riwayat Kegiatan Partnership (PR) Oktober-November 2026 (server/data/kegiatan-pr-okt2026.json), langsung berstatus Selesai.
   Peserta hadir = koordinator + anggota; catatan laporan = deskripsi. Idempoten dan aman bersamaan: penanda diperiksa di dalam tx().
   Kode berprefiks seperti kegiatan biasa; baris yang sudah ada (grp+judul+tanggal sama) dilewati. */
const { q1, run, tx, onInit, nextCode, nowStr, getSettings, setSetting } = require('./db');
const DATA = require('./data/kegiatan-pr-okt2026.json');
const CODE = { delegasi: 'DLG', pemateri: 'PMT', kemitraan_aktivitas: 'KMA', kemitraan_akademik: 'KMK', pendanaan_pengajuan: 'PDP' };
onInit(() => tx(async () => {
  if (process.env.SEED_KEGIATAN_PR === '0' || (await getSettings()).seed_kegiatan_pr_okt2026 === '1') return; // SEED_KEGIATAN_PR=0: dipakai tes agar buku poin tes tidak tercampur
  const t = nowStr();
  for (const d of DATA) {
    if (await q1('SELECT id FROM kg_activities WHERE grp=? AND title=? AND act_date=?', d.grp, d.title, d.date)) continue;
    const id = (await run("INSERT INTO kg_activities(code,grp,mode,title,act_date,location,description,coordinator,members,panitia,jobs,status,report_note,reported_at,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
      await nextCode(CODE[d.grp], d.date.slice(0, 4)), d.grp, d.mode, d.title, d.date, d.location, d.description, d.coordinator, JSON.stringify(d.members), d.panitia, '{}', 'Selesai', d.description, t, t, t)).lastInsertRowid;
    for (const n of [d.coordinator, ...d.members]) await run('INSERT INTO kg_participants(activity_id,name,assigned,hadir) VALUES(?,?,1,1)', id, n);
  }
  await setSetting('seed_kegiatan_pr_okt2026', '1');
}));
