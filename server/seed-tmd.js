'use strict';
/* Backdate Talent Management (Okt-Des 2026), server/data/tmd-okt2026.json: 1 kegiatan Ruang Pangan Academy #1 (riwayat, Lunik, hadir = koordinator + anggota)
   dan 6 rapat kepanitiaan (Selesai; notulis = pemimpin; semua hadir Tepat Waktu; lokasi Daring). Poin dihitung otomatis.
   Idempoten dan aman bersamaan: penanda diperiksa di dalam tx(); data yang sudah ada (judul + tanggal) dilewati. Anggota tanpa akun dilewati pada presensi rapat. */
const { q1, run, tx, onInit, nextCode, nowStr, getSettings, setSetting } = require('./db');
const D = require('./data/tmd-okt2026.json');
onInit(() => tx(async () => {
  if (process.env.SEED_TMD === '0' || (await getSettings()).seed_tmd_okt2026 === '1') return;
  const t = nowStr(), e = D.event;
  if (!(await q1('SELECT id FROM kg_activities WHERE grp=? AND title=? AND act_date=?', e.grp, e.title, e.date))) {
    const id = (await run("INSERT INTO kg_activities(code,grp,mode,title,act_date,location,description,coordinator,members,panitia,jobs,kategori,status,report_note,reported_at,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
      await nextCode('EVT', e.date.slice(0, 4)), e.grp, e.mode, e.title, e.date, e.location, e.description, e.coordinator, JSON.stringify(e.members), e.panitia, '{}', e.kategori, 'Selesai', e.description, t, t, t)).lastInsertRowid;
    for (const n of [e.coordinator, ...e.members]) await run('INSERT INTO kg_participants(activity_id,name,assigned,hadir) VALUES(?,?,1,1)', id, n);
  }
  for (const r of D.rapat) {
    if (await q1('SELECT id FROM rapat WHERE title=? AND act_date=?', r.title, r.date)) continue;
    const id = (await run("INSERT INTO rapat(code,title,jenis,scopes,teams,depts,adhoc,act_date,start_time,durasi,format,lokasi,pemimpin,notulis,pod,ambil_keputusan,putusan,lampiran,status,mulai_at,akhir_at,notula,notula_at,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
      await nextCode('RPT', r.date.slice(0, 4)), r.title, 'Kepanitiaan', '["adhoc"]', '[]', '[]', JSON.stringify(r.hadir), r.date, r.start, r.durasi, 'Daring', 'Daring', r.pemimpin, r.pemimpin, '[]', 0, '[]', '', 'Selesai',
      `${r.date}T${r.start}:00`, `${r.date}T${r.start}:00`, '{}', `${r.date}T23:00:00`, t, t)).lastInsertRowid;
    for (const n of r.hadir) {
      const u = await q1("SELECT u.id,u.member_no FROM users u JOIN org_members o ON o.member_no=u.member_no WHERE o.name=? AND o.org='Ruang Pangan' AND o.period LIKE 'Aksanara%' LIMIT 1", n); if (!u) continue;
      await run("INSERT INTO rapat_hadir(rapat_id,user_id,member_no,name,scan_at,status) VALUES(?,?,?,?,?,?) ON CONFLICT(rapat_id,user_id) DO NOTHING", id, u.id, u.member_no, n, `${r.date}T${r.start}:00`, 'Tepat Waktu');
    }
  }
  await setSetting('seed_tmd_okt2026', '1');
}));
