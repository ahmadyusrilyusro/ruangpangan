'use strict';
/* Backdate Manajemen Konten (Routine) MnC Okt-Nov 2026 (server/data/konten-mnc-okt2026.json), langsung berstatus Done.
   Tanggal selesai tiap tahap = tenggat akhir (tanpa pengurang telat); bukti tiap tahap = tautan pengerjaan. Poin A dihitung otomatis dari konten_item.
   Idempoten dan aman bersamaan: penanda diperiksa di dalam tx(); konten dengan judul + tenggat + kode kegiatan sama dilewati. Project dicocokkan hanya bila tepat satu kegiatan event berjudul memuat kode. */
const { q, q1, run, tx, onInit, nextCode, nowStr, getSettings, setSetting } = require('./db');
const DATA = require('./data/konten-mnc-okt2026.json');
const NAMA = { perlengkapan: 'Desain Perlengkapan', acara: 'Kebutuhan Acara (poster dan pengumuman)', lap_carousel: 'Laporan Kegiatan Carousel', lap_video: 'Laporan Kegiatan Video', template: 'Template' };
onInit(() => tx(async () => {
  if (process.env.SEED_KONTEN_MNC === '0' || (await getSettings()).seed_konten_mnc_okt2026 === '1') return;
  const t = nowStr();
  for (const d of DATA) {
    if (await q1('SELECT id FROM konten_item WHERE title=? AND tgl_akhir=? AND brief=?', d.title, d.tgl_akhir, d.proyek || '')) continue;
    let pid = null;
    if (d.proyek) { const m = await q("SELECT id FROM kg_activities WHERE grp LIKE 'event\\_%' AND UPPER(title) LIKE ? ESCAPE '\\'", '%' + d.proyek + '%'); if (m.length === 1) pid = m[0].id; }
    const evid = {}; for (const k of ['script', 'design', 'done']) if (k === 'done' || d.stages.includes(k)) evid[k] = { url: d.link, by: 'Impor backdate', at: t };
    await run("INSERT INTO konten_item(code,jenis_id,jenis_nama,title,bentuk,ukuran,platforms,project_id,brief,tgl_akhir,stages,status,pic_utama,pic,due,evid,selesai,caption,done_at,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
      await nextCode('KTN', d.tgl_akhir.slice(0, 4)), d.jenis_id, NAMA[d.jenis_id], d.title, d.bentuk, d.ukuran, JSON.stringify(d.platforms), pid, d.proyek || '', d.tgl_akhir, JSON.stringify(d.stages), 'done', d.pic_utama, JSON.stringify(d.pic), JSON.stringify(d.due), JSON.stringify(evid), JSON.stringify(d.selesai), '', t, t, t);
  }
  await setSetting('seed_konten_mnc_okt2026', '1');
}));
