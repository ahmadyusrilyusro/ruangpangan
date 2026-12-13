'use strict';
/* Kegiatan umum (Delegasi & Pemateri, Kemitraan, Pendanaan, Event): satu tabel untuk semua kategori (kolom grp).
   Aktivitas = status Direncanakan (penugasan langsung oleh admin/Massara); Riwayat = status Selesai (setelah laporan kehadiran).
   kg_participants mencatat per orang per kegiatan: assigned (ditugaskan) dan hadir; dasar poin Papan IMPACTS nanti. */
const express = require('express');
const { q, q1, run, tx, onInit, nextCode, nowStr, todayStr, audit } = require('./db');
const { HttpError, bad, str, req: need, oneOf, dateOnly, FILE_RE } = require('./logic');
const FR = require('./foodrescue');
const PNT = require('./panitia');
const KF = require('./konfirmasi');
const { jam, assertPresensi, presensiRoster, hadirPresensi } = require('./jam');
const PUSH = require('./push');
const ULTAH = require('./ultah');
const typeOf = (grp) => (grp.startsWith('event_') ? 'event' : grp.startsWith('sust_') ? 'project' : 'partnership'); // Food Rescue/Drive/Sustainability = project; Event = event; Tetamu, Kemitraan, Pendanaan = partnership
const tglId = (d) => { const x = new Date(d + 'T00:00:00Z'); return `${x.getUTCDate()}/${x.getUTCMonth() + 1}/${x.getUTCFullYear()}`; };

const GROUPS = { sust_creative: ['Food Creative Campaign', 'SCC'], sust_nature: ['Food Back to Nature', 'SBN'], sust_gleaning: ['Gleaning', 'SGL'], delegasi: ['Delegasi', 'DLG'], pemateri: ['Pemateri', 'PMT'], kemitraan_aktivitas: ['Kemitraan – Aktivitas', 'KMA'], kemitraan_akademik: ['Kemitraan – Akademik dan Penelitian', 'KMK'], kemitraan_media: ['Kemitraan – Media', 'KMM'],
  pendanaan_pengajuan: ['Pendanaan – Pengajuan Sponsorship', 'PDP'], pendanaan_program: ['Pendanaan – Program Pendanaan dan Inkubasi', 'PDI'], pendanaan_galang: ['Pendanaan – Penggalangan Dana', 'PDG'], event_internal: ['Ruang Pangan Event', 'EVT'], event_acq: ['Acquisition & Recruitment', 'ACQ'], event_memori: ['Memori dan Perayaan', 'MPY'] };
/* kunci menu otorisasi (Pengaturan > Otorisasi Menu) tiap kategori */
const MENU_OF = (g) => (g.startsWith('sust_') ? 'sustainability' : g === 'delegasi' || g === 'pemateri' ? 'tetamu' : g.startsWith('kemitraan_') ? 'kemitraan' : g.startsWith('pendanaan_') ? 'pendanaan' : 'event');
const KEYS = Object.keys(GROUPS);
/* setiap kategori (project, partnership, event) punya dua jenis penugasan: langsung dan konfirmatif. Bawaan: langsung; untuk event: konfirmatif. */
/* kategori event (Ruang Pangan Event); Catalyst konfirmatif dapat dibatasi per angkatan masuk kuliah */
const KATEGORI = ['Open Recruitment', 'Welcoming Party', 'Farewell Party', 'One Fine Day', 'Ruang Pangan Catalyst', 'Ruang Pangan Academy', 'Sport and Play'];
const CATALYST = 'Ruang Pangan Catalyst', ANGKATAN = ['23', '24', '25', '26'];
const modesOf = (g) => (/^event_/.test(g) ? ['konfirmatif', 'langsung'] : ['langsung', 'konfirmatif']);

const DDL = [
  `CREATE TABLE IF NOT EXISTS kg_activities(id SERIAL PRIMARY KEY, code TEXT UNIQUE NOT NULL, grp TEXT NOT NULL, title TEXT NOT NULL, act_date TEXT NOT NULL, location TEXT NOT NULL DEFAULT '', description TEXT NOT NULL DEFAULT '', coordinator TEXT NOT NULL, members TEXT NOT NULL DEFAULT '[]',
    status TEXT NOT NULL DEFAULT 'Direncanakan' CHECK(status IN ('Direncanakan','Selesai')), report_note TEXT NOT NULL DEFAULT '', photos TEXT NOT NULL DEFAULT '[]', reported_by INTEGER REFERENCES users(id), reported_at TEXT, created_by INTEGER REFERENCES users(id), created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,
  'CREATE INDEX IF NOT EXISTS ix_kg_act ON kg_activities(grp, status, act_date)',
  `CREATE TABLE IF NOT EXISTS kg_participants(id SERIAL PRIMARY KEY, activity_id INTEGER NOT NULL REFERENCES kg_activities(id) ON DELETE CASCADE, name TEXT NOT NULL, assigned INTEGER NOT NULL DEFAULT 0, hadir INTEGER NOT NULL DEFAULT 0, UNIQUE(activity_id, name))`,
];
DDL.push('ALTER TABLE kg_activities ADD COLUMN IF NOT EXISTS start_time TEXT', 'ALTER TABLE kg_activities ADD COLUMN IF NOT EXISTS lapor_tanpa_presensi INTEGER NOT NULL DEFAULT 0', 'ALTER TABLE kg_activities ADD COLUMN IF NOT EXISTS lapor_izin_alasan TEXT');
DDL.push("ALTER TABLE kg_activities ADD COLUMN IF NOT EXISTS mode TEXT NOT NULL DEFAULT 'langsung'");
DDL.push("ALTER TABLE kg_activities ADD COLUMN IF NOT EXISTS panitia TEXT NOT NULL DEFAULT 'Lunik'", "ALTER TABLE kg_activities ADD COLUMN IF NOT EXISTS jobs TEXT NOT NULL DEFAULT '{}'");
DDL.push("ALTER TABLE kg_activities ADD COLUMN IF NOT EXISTS kategori TEXT NOT NULL DEFAULT ''", "ALTER TABLE kg_activities ADD COLUMN IF NOT EXISTS angkatan TEXT NOT NULL DEFAULT '[]'");
onInit(() => tx(async () => { for (const s of DDL) await run(s); }));

const people = async (withYayasan) => (await q(`SELECT DISTINCT name FROM org_members WHERE status='Aktif' AND ${withYayasan ? "(org='Yayasan' OR (org='Ruang Pangan' AND period LIKE 'Aksanara%'))" : "org='Ruang Pangan' AND period LIKE 'Aksanara%'"} ORDER BY name`)).map((x) => x.name);
const pick = (v, ok, label, min = 0) => {
  const out = [...new Set((Array.isArray(v) ? v : []).map((x) => str(x, 150)).filter(Boolean))];
  if (out.length < min) throw bad(`Pilih minimal ${min} ${label}`);
  for (const n of out) if (!ok.includes(n)) throw bad(`${label} "${n}" tidak ada dalam daftar`);
  return out;
};
const AKSES = require('./akses');
const ADD = AKSES.ADD((req) => MENU_OF(KEYS.includes(req.body?.grp) ? req.body.grp : 'event_internal'));
const MANAGE = (req, res, next) => (req.user.role === 'admin' ? next() : res.status(403).json({ error: 'Hanya administrator yang dapat mengubah atau menghapus aktivitas' })); // ubah/hapus: admin saja
const parse = (x) => ({ ...x, angkatan: JSON.parse(x.angkatan || '[]'), jobs: JSON.parse(x.jobs || '{}'), members: JSON.parse(x.members || '[]'), photos: JSON.parse(x.photos || '[]') });
const grpOf = (v) => oneOf(str(v), KEYS, 'Kategori');

/* aktivitas terbuka yang menugaskan pengguna ini (untuk lonceng notifikasi) */
async function myActivities(user) {
  const al = await FR.aliases(user);
  return (await q("SELECT id,grp,title,act_date,coordinator,members FROM kg_activities WHERE status='Direncanakan' AND mode='langsung' ORDER BY act_date,id")).map(parse).filter((g) => al.has(g.coordinator) || g.members.some((m) => al.has(m)))
    .map((g) => ({ id: g.id, grp: g.grp, agenda_date: g.act_date, project_name: g.title, role: al.has(g.coordinator) ? 'Koordinator' : 'Peserta', link: '#/' + g.grp }));
}

module.exports = function kegiatanRouter({ WRITE, ADMIN, idem }) {
  const r = express.Router();
  const input = async (b, strict = true) => { const d = await input0(b, strict); let kategori = '', angkatan = [];
    if (d.grp === 'event_internal') { kategori = str(b.kategori, 50) || ''; if (kategori) oneOf(kategori, KATEGORI, 'Kategori'); else if (strict) throw bad('Pilih kategori event'); }
    if (kategori === CATALYST && d.mode === 'konfirmatif') { angkatan = [...new Set((Array.isArray(b.angkatan) ? b.angkatan : []).map(String))].sort(); if (!angkatan.length || angkatan.some((a) => !ANGKATAN.includes(a))) throw bad('Pilih minimal satu angkatan (23, 24, 25, 26)'); }
    return { ...d, kategori, angkatan }; };
  const input0 = async (b, strict = true) => ({
    start: jam(b.start_time, strict), grp: grpOf(b.grp), mode: oneOf(str(b.mode) || modesOf(grpOf(b.grp))[0], modesOf(grpOf(b.grp)), 'Jenis penugasan'), title: need(b.title, 'Nama kegiatan', 150), date: dateOnly(b.act_date, 'Tanggal', true), location: str(b.location, 150) || '', description: str(b.description, 1000) || '',
    coordinator: await (async () => { const c = need(b.coordinator, 'Koordinator', 100); if (!(await people(false)).includes(c)) throw bad('Koordinator harus anggota aktif Struktur Organisasi Ruang Pangan terkini'); return c; })(),
    members: pick(b.members, await people(true), 'Anggota Regu Tugas'),
  });
  const withCrew = (d, b) => ({ ...d, ...PNT.crew(b, d.members) });
  async function syncAssigned(id, d) { // daftar penugasan awal (hadir diisi saat laporan)
    await run('DELETE FROM kg_participants WHERE activity_id=?', id);
    for (const n of new Set([d.coordinator, ...d.members])) await run('INSERT INTO kg_participants(activity_id,name,assigned,hadir) VALUES(?,?,1,0)', id, n);
  }
  async function petaAngkatan() { const co = await KF.cohorts(), all = (await KF.aksanaraInfo()).map((m) => m.name), by = (y) => co.filter((c) => c.yy === y).map((c) => c.name);
    return { angkatan: Object.fromEntries(ANGKATAN.map((y) => [y, by(y)])), lain: co.filter((c) => !ANGKATAN.includes(c.yy)).map((c) => `${c.name} (${c.yy})`), tanpa: all.filter((n) => !co.some((c) => c.name === n)) }; }
  r.get('/kg/config', async (req, res) => res.json({ peta: req.query.grp === 'event_internal' ? await petaAngkatan() : null, kategori: req.query.grp === 'event_internal' ? KATEGORI : [], catalyst: CATALYST, angkatan: ANGKATAN, modes: modesOf(KEYS.includes(req.query.grp) ? req.query.grp : ''), can_manage: req.user.role === 'admin', can_add: await AKSES.canAdd(req.user, MENU_OF(KEYS.includes(req.query.grp) ? req.query.grp : 'event_internal')), people: await people(true), koordinator: await people(false) }));
  r.get('/kg/agendas', async (req, res) => {
    const grp = grpOf(req.query.grp); const al = await FR.aliases(req.user);
    const rows = (await q("SELECT * FROM kg_activities WHERE grp=? AND status='Direncanakan' ORDER BY act_date, id", grp)).map(parse).map((g) => { const mine = al.has(g.coordinator) || g.members.some((m) => al.has(m)); return { ...g, mine, need_confirm: false, can_report: mine && g.act_date <= todayStr() }; });
    res.json({ rows: await KF.attach('kg', rows, req.user), can_manage: req.user.role === 'admin', can_add: await AKSES.canAdd(req.user, MENU_OF(grp)), modes: modesOf(grp) });
  });
  /* kalender Agenda: seluruh aktivitas (kegiatan umum + Food Rescue/Drive), semua status, pada satu bulan */
  r.get('/agenda/calendar', async (req, res) => {
    const m = /^\d{4}-(0[1-9]|1[0-2])$/.test(req.query.month || '') ? req.query.month : todayStr().slice(0, 7); const a = m + '-01', b = m + '-31';
    const kg = await q('SELECT id,grp,title,act_date,location,coordinator,status FROM kg_activities WHERE act_date>=? AND act_date<=? ORDER BY act_date,id', a, b);
    const fr = await q('SELECT g.id,g.kind,g.agenda_date,g.status,g.coordinator,p.name project_name FROM fr_agendas g JOIN fr_projects p ON p.id=g.project_id WHERE g.status=\'Direncanakan\' AND g.agenda_date>=? AND g.agenda_date<=? ORDER BY g.agenda_date,g.id', a, b);
    /* yang sudah dilaporkan tampil menurut tanggal laporan (termasuk aktivitas lama tanpa agenda), jadi semua aktivitas pada satu tanggal ikut tampil */
    const done = await q("SELECT x.id,x.kind,x.act_date,x.coordinator,(SELECT string_agg(project_name, ' + ' ORDER BY seq) FROM fr_act_projects WHERE activity_id=x.id) project_name FROM fr_activities x WHERE x.act_date>=? AND x.act_date<=? ORDER BY x.act_date,x.id", a, b);
    const rp = await q('SELECT id,title,jenis,act_date,lokasi,pemimpin,status FROM rapat WHERE act_date>=? AND act_date<=? ORDER BY act_date,start_time,id', a, b);
    const dir = await ULTAH.directory(); const co = (n) => { const d = dir(n); return { coord: d.name, division: d.division }; };
    const FRK = { rescue: ['Food Rescue', '#/foodrescue'], terima: ['Food Drive · Terima dan Pilah', '#/terima'], distribusi: ['Food Drive · Distribusi', '#/distribusi'] };
    res.json({ month: m, items: [...await ULTAH.inMonth(m, req.user), ...rp.map((x) => ({ type: 'routine', date: x.act_date, kind: 'Rapat · ' + x.jenis, name: x.title, loc: x.lokasi, coord: x.pemimpin, division: '', tag: x.status, link: '#/rapat' })), ...await require('./akademik').calendar(a, b), ...await require('./formulir').calendar(a, b, req.user), ...kg.map((x) => ({ type: typeOf(x.grp), date: x.act_date, kind: GROUPS[x.grp][0], name: x.title, loc: x.location, ...co(x.coordinator), tag: x.status, link: '#/' + x.grp })), ...fr.map((x) => ({ type: 'project', date: x.agenda_date, kind: FRK[x.kind][0], name: x.project_name, loc: '', ...co(x.coordinator), tag: x.status, link: FRK[x.kind][1], frId: String(x.id) })), ...done.map((x) => ({ type: 'project', date: x.act_date, kind: FRK[x.kind][0], name: x.project_name || FRK[x.kind][0], loc: '', ...co(x.coordinator), tag: 'Selesai', link: FRK[x.kind][1] }))] });
  });
  r.post('/kg/agendas', ADD, idem, async (req, res) => {
    const d = withCrew(await input(req.body, true), req.body); const t = nowStr();
    if (d.date < todayStr() && req.user.role !== 'admin') throw new HttpError(403, 'Aktivitas dengan tanggal yang sudah lewat (backdate) hanya dapat ditambahkan admin');
    const id = await tx(async () => { const nid = (await run('INSERT INTO kg_activities(code,grp,mode,title,act_date,start_time,location,description,coordinator,members,panitia,jobs,kategori,angkatan,created_by,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)', await nextCode(GROUPS[d.grp][1], d.date.slice(0, 4)), d.grp, d.mode, d.title, d.date, d.start, d.location, d.description, d.coordinator, JSON.stringify(d.members), d.panitia, d.jobs, d.kategori, JSON.stringify(d.angkatan), req.user.id, t, t)).lastInsertRowid; await syncAssigned(nid, d); return nid; });
    if (d.mode === 'konfirmatif') { const pl = { title: 'Konfirmasi kehadiran', body: `${d.title}${d.angkatan.length ? ' (angkatan ' + d.angkatan.join(', ') + ')' : ''} · ${tglId(d.date)}. Hadir atau tidak?`, url: '/#/' + d.grp, tag: 'kg-' + id };
      if (d.angkatan.length) { try { await PUSH.sendToUsers((await KF.cohorts()).filter((c) => d.angkatan.includes(c.yy)).map((c) => c.uid), pl); } catch { /* push gagal tidak menggagalkan penyimpanan */ } } else await PUSH.notifyAksanara(pl); }
    await audit(req.user, 'TAMBAH', 'kegiatan', id, `${GROUPS[d.grp][0]} · ${d.title}`, req.ip); res.status(201).json(parse(await q1('SELECT * FROM kg_activities WHERE id=?', id)));
  });
  r.put('/kg/agendas/:id', MANAGE, async (req, res) => {
    const cur = await q1('SELECT id,status,grp FROM kg_activities WHERE id=?', req.params.id); if (!cur) throw new HttpError(404, 'Aktivitas tidak ditemukan'); if (cur.status !== 'Direncanakan') throw bad('Aktivitas yang sudah dilaporkan tidak dapat diubah');
    const d = withCrew(await input({ ...req.body, grp: cur.grp }, false), req.body);
    await tx(async () => { await run('UPDATE kg_activities SET mode=?,title=?,act_date=?,start_time=COALESCE(?,start_time),location=?,description=?,coordinator=?,members=?,panitia=?,jobs=?,kategori=?,angkatan=?,updated_at=? WHERE id=?', d.mode, d.title, d.date, d.start, d.location, d.description, d.coordinator, JSON.stringify(d.members), d.panitia, d.jobs, d.kategori, JSON.stringify(d.angkatan), nowStr(), cur.id); await syncAssigned(cur.id, d); });
    await audit(req.user, 'UBAH', 'kegiatan', cur.id, d.title, req.ip); res.json(parse(await q1('SELECT * FROM kg_activities WHERE id=?', cur.id)));
  });
  r.delete('/kg/agendas/:id', MANAGE, async (req, res) => {
    const cur = await q1('SELECT id,status,title FROM kg_activities WHERE id=?', req.params.id); if (!cur) throw new HttpError(404, 'Aktivitas tidak ditemukan'); if (cur.status !== 'Direncanakan') throw bad('Aktivitas yang sudah dilaporkan tidak dapat dihapus di sini');
    await run('DELETE FROM kg_activities WHERE id=?', cur.id); await audit(req.user, 'HAPUS', 'kegiatan', cur.id, cur.title, req.ip); res.json({ ok: true });
  });
  /* laporan: kehadiran sebenarnya (hadir / tidak hadir / tambahan) + catatan + foto */
  r.post('/kg/agendas/:id/report', WRITE, idem, async (req, res) => {
    if (!/^\d+$/.test(req.params.id)) throw new HttpError(404, 'Aktivitas tidak ditemukan');
    await assertPresensi(req.user, 'kg', req.params.id); // laporan wajib didahului presensi
    const ros = await presensiRoster('kg', req.params.id); // aktivitas wajib presensi: hadir = yang presensi; hanya admin boleh menambah di luar presensi
    const hadir = ros.wajib && req.user.role !== 'admin' ? hadirPresensi(ros, req.body.hadir) : pick(req.body.hadir, await people(true), 'Peserta hadir', 1); const note = need(req.body.note, 'Catatan kegiatan', 2000);
    const photos = (Array.isArray(req.body.photos) ? req.body.photos : []).map((f) => str(f, 80)).filter(Boolean); if (photos.length > 5 || photos.some((f) => !FILE_RE.test(f))) throw bad('Foto tidak valid (maksimal 5)');
    const al = await FR.aliases(req.user);
    await tx(async () => {
      const g = await q1('SELECT * FROM kg_activities WHERE id=?', req.params.id); if (!g) throw new HttpError(404, 'Aktivitas tidak ditemukan'); if (g.status !== 'Direncanakan') throw bad('Aktivitas ini sudah dilaporkan');
      const mine = al.has(g.coordinator) || parse(g).members.some((m) => al.has(m));
      if (!mine && req.body.confirm_joined !== true) throw bad('Anda tidak ditugaskan pada aktivitas ini. Konfirmasi terlebih dahulu bahwa Anda memang mengikuti kegiatan ini.'); if (g.act_date > todayStr()) throw bad('Laporan baru dapat diisi pada tanggal aktivitas');
      for (const n of hadir) await run('INSERT INTO kg_participants(activity_id,name,assigned,hadir) VALUES(?,?,0,1) ON CONFLICT(activity_id,name) DO UPDATE SET hadir=1', g.id, n);
      await run("UPDATE kg_activities SET status='Selesai', report_note=?, photos=?, reported_by=?, reported_at=?, updated_at=? WHERE id=?", note, JSON.stringify(photos), req.user.id, nowStr(), nowStr(), g.id);
    });
    await audit(req.user, 'LAPOR', 'kegiatan', req.params.id, null, req.ip); res.status(201).json({ ok: true });
  });
  r.get('/kg/activities', async (req, res) => {
    const gs = String(req.query.grp || '').split(',').map(grpOf); let w = `WHERE x.status='Selesai' AND x.grp IN (${gs.map(() => '?').join(',')})`; const a = [...gs];
    if (req.query.q) { const l = '%' + String(req.query.q).replace(/[\\%_]/g, (m) => '\\' + m) + '%'; w += " AND (x.title LIKE ? ESCAPE '\\' OR x.location LIKE ? ESCAPE '\\' OR x.coordinator LIKE ? ESCAPE '\\' OR x.code LIKE ? ESCAPE '\\')"; a.push(l, l, l, l); }
    if (/^\d{4}-\d{2}-\d{2}$/.test(req.query.from || '')) { w += ' AND x.act_date>=?'; a.push(req.query.from); }
    if (/^\d{4}-\d{2}-\d{2}$/.test(req.query.to || '')) { w += ' AND x.act_date<=?'; a.push(req.query.to); }
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 10)); const p = Math.max(1, parseInt(req.query.page, 10) || 1);
    const total = (await q1(`SELECT COUNT(*) c FROM kg_activities x ${w}`, ...a)).c;
    const rows = await q(`SELECT x.id,x.code,x.grp,x.title,x.act_date,x.location,x.coordinator,(SELECT COUNT(*) FROM kg_participants k WHERE k.activity_id=x.id AND k.hadir=1) hadir FROM kg_activities x ${w} ORDER BY x.act_date DESC, x.id DESC LIMIT ${limit} OFFSET ${(p - 1) * limit}`, ...a);
    res.json({ rows: rows.map((x) => ({ ...x, grp_label: GROUPS[x.grp][0] })), total, page: p, pages: Math.max(1, Math.ceil(total / limit)), limit });
  });
  r.get('/kg/activities/:id', async (req, res) => {
    if (!/^\d+$/.test(req.params.id)) throw new HttpError(404, 'Aktivitas tidak ditemukan');
    const g = await q1("SELECT x.*, u.name reporter FROM kg_activities x LEFT JOIN users u ON u.id=x.reported_by WHERE x.id=? AND x.status='Selesai'", req.params.id); if (!g) throw new HttpError(404, 'Aktivitas tidak ditemukan');
    const part = await q('SELECT name,assigned,hadir FROM kg_participants WHERE activity_id=? ORDER BY name', g.id); const o = parse(g);
    res.json({ ...o, grp_label: GROUPS[o.grp][0], kehadiran: { hadir: part.filter((x) => x.assigned && x.hadir).map((x) => x.name), tidak_hadir: part.filter((x) => x.assigned && !x.hadir).map((x) => x.name), tambahan: part.filter((x) => !x.assigned && x.hadir).map((x) => x.name) } });
  });
  /* admin: ubah kegiatan yang sudah dilaporkan (data kegiatan, kepanitiaan, kehadiran, catatan, foto); alasan wajib; poin dihitung ulang */
  r.put('/kg/activities/:id', ADMIN, async (req, res) => {
    if (!/^\d+$/.test(req.params.id)) throw new HttpError(404, 'Aktivitas tidak ditemukan');
    const cur = await q1("SELECT * FROM kg_activities WHERE id=? AND status='Selesai'", req.params.id); if (!cur) throw new HttpError(404, 'Aktivitas tidak ditemukan');
    const alasan = str(req.body.alasan, 300); if (!alasan) throw bad('Alasan perubahan wajib diisi');
    const d = withCrew(await input({ ...req.body, grp: cur.grp, mode: cur.mode, start_time: cur.start_time }, false), req.body);
    const hadir = pick(req.body.hadir, await people(true), 'Peserta hadir', 1); const note = need(req.body.note, 'Catatan kegiatan', 2000);
    const photos = (Array.isArray(req.body.photos) ? req.body.photos : []).map((f) => str(f, 80)).filter(Boolean); if (photos.length > 5 || photos.some((f) => !FILE_RE.test(f))) throw bad('Foto tidak valid (maksimal 5)');
    await tx(async () => {
      await run('UPDATE kg_activities SET title=?,act_date=?,location=?,description=?,coordinator=?,members=?,panitia=?,jobs=?,report_note=?,photos=?,updated_at=? WHERE id=?', d.title, d.date, d.location, d.description, d.coordinator, JSON.stringify(d.members), d.panitia, d.jobs, note, JSON.stringify(photos), nowStr(), cur.id);
      await run('DELETE FROM kg_participants WHERE activity_id=?', cur.id); const asg = new Set([d.coordinator, ...d.members]);
      for (const n of asg) await run('INSERT INTO kg_participants(activity_id,name,assigned,hadir) VALUES(?,?,1,?)', cur.id, n, hadir.includes(n) ? 1 : 0);
      for (const n of hadir) if (!asg.has(n)) await run('INSERT INTO kg_participants(activity_id,name,assigned,hadir) VALUES(?,?,0,1)', cur.id, n);
    });
    await audit(req.user, 'UBAH', 'kegiatan', cur.id, `${cur.code} · ${d.title} · alasan: ${alasan}`, req.ip); await require('./poin').sync(true); res.json({ ok: true });
  });
  r.delete('/kg/activities/:id', ADMIN, async (req, res) => {
    const cur = await q1("SELECT id,title FROM kg_activities WHERE id=? AND status='Selesai'", req.params.id); if (!cur) throw new HttpError(404, 'Aktivitas tidak ditemukan');
    await run('DELETE FROM kg_activities WHERE id=?', cur.id); await audit(req.user, 'HAPUS', 'kegiatan', cur.id, cur.title, req.ip); res.json({ ok: true });
  });
  return r;
};
module.exports.myActivities = myActivities;
module.exports.GROUPS = GROUPS;
