'use strict';
/* Manajemen Konten (Routine): rencana konten dengan lima tahap (Plan, Script, Design, Upload, Done). Aturan tahap, platform, ukuran, dan templat caption diatur admin
   (tabel konten_config). Merencanakan: admin, VP dan Team Leader Media & Creative, atau nama di Otorisasi Menu. Menggeser kartu wajib menyertakan tautan bukti. */
const express = require('express');
const { q, q1, run, tx, onInit, nextCode, nowStr, todayStr, audit } = require('./db');
const { HttpError, bad, str, req: need, oneOf, dateOnly } = require('./logic');
const AKSES = require('./akses');
const FR = require('./foodrescue');
const PO = require('./poin');

const STAGES = ['plan', 'script', 'design', 'upload', 'done'];
const BENTUK = ['video', 'non_video'];
const MODE_SCRIPT = ['skip', 'wajib', 'pilihan'], MODE_PROJECT = ['none', 'opsional', 'wajib'];
const DEFAULT = {
  jenis: [
    { id: 'hari_besar', nama: 'Peringatan Hari Besar', script: 'skip', upload: true, project: 'none', off_script: 8, off_design: 4, caption: 'Selamat memperingati {judul}. Mari terus bergerak bersama untuk pangan yang lebih baik.' },
    { id: 'acara', nama: 'Kebutuhan Acara (poster dan pengumuman)', script: 'skip', upload: true, project: 'wajib', off_script: 8, off_design: 5, caption: 'Segera hadir: {judul}. Catat tanggalnya dan sampai jumpa di {project}.' },
    { id: 'edukasi', nama: 'Konten Edukasi', script: 'wajib', upload: true, project: 'none', off_script: 10, off_design: 4, caption: 'Tahukah kamu? {judul}. Simak selengkapnya dan bagikan ke temanmu.' },
    { id: 'lap_carousel', nama: 'Laporan Kegiatan Carousel', script: 'wajib', upload: true, project: 'wajib', off_script: 9, off_design: 4, caption: 'Laporan kegiatan {project}: {judul}. Terima kasih kepada semua relawan dan mitra.' },
    { id: 'lap_video', nama: 'Laporan Kegiatan Video', script: 'pilihan', upload: true, project: 'wajib', off_script: 8, off_design: 4, caption: 'Cuplikan kegiatan {project}: {judul}. Terima kasih sudah ikut berdampak.' },
    { id: 'template', nama: 'Template', script: 'skip', upload: false, project: 'opsional', off_script: 8, off_design: 0, caption: '' },
    { id: 'perlengkapan', nama: 'Desain Perlengkapan', script: 'skip', upload: false, project: 'none', off_script: 8, off_design: 0, caption: '' },
  ],
  platforms: [{ id: 'instagram', nama: 'Instagram', aktif: true }, { id: 'tiktok', nama: 'TikTok', aktif: true }, { id: 'linkedin', nama: 'LinkedIn', aktif: true }, { id: 'youtube', nama: 'YouTube', aktif: true }],
  ukuran: [{ id: '1:1', nama: '1:1', aktif: true }, { id: '4:5', nama: '4:5', aktif: true }, { id: '9:16', nama: '9:16', aktif: true }, { id: '16:9', nama: '16:9', aktif: true }],
  hashtag: '#RuangPangan #FoodRescue #ZeroHunger', penutup: 'Ikuti akun Ruang Pangan untuk kabar terbaru.', arsip_hari: 30,
};

onInit(() => tx(async () => {
  await run(`CREATE TABLE IF NOT EXISTS konten_config(id INTEGER PRIMARY KEY, data TEXT NOT NULL, updated_at TEXT NOT NULL)`);
  await run(`CREATE TABLE IF NOT EXISTS konten_item(id SERIAL PRIMARY KEY, code TEXT UNIQUE NOT NULL, jenis_id TEXT NOT NULL, jenis_nama TEXT NOT NULL, title TEXT NOT NULL, bentuk TEXT NOT NULL, ukuran TEXT NOT NULL,
    platforms TEXT NOT NULL DEFAULT '[]', project_id INTEGER REFERENCES kg_activities(id) ON DELETE SET NULL, brief TEXT NOT NULL DEFAULT '', tgl_akhir TEXT NOT NULL, stages TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'plan',
    pic_utama TEXT NOT NULL, pic TEXT NOT NULL DEFAULT '{}', due TEXT NOT NULL DEFAULT '{}', evid TEXT NOT NULL DEFAULT '{}', selesai TEXT NOT NULL DEFAULT '{}', caption TEXT NOT NULL DEFAULT '', done_at TEXT, created_by INTEGER REFERENCES users(id), created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`);
  await run("ALTER TABLE konten_item ADD COLUMN IF NOT EXISTS selesai TEXT NOT NULL DEFAULT '{}'"); // tanggal tiap tahap diselesaikan (dasar Poin A)
  await run('CREATE INDEX IF NOT EXISTS ix_konten_item ON konten_item(status, tgl_akhir)');
  await run('INSERT OR IGNORE INTO konten_config(id,data,updated_at) VALUES(1,?,?)', JSON.stringify(DEFAULT), nowStr());
}));

const js = (s, d) => { try { return JSON.parse(s || ''); } catch { return d; } };
const parse = (x) => ({ ...x, platforms: js(x.platforms, []), stages: js(x.stages, []), pic: js(x.pic, {}), due: js(x.due, {}), evid: js(x.evid, {}), selesai: js(x.selesai, {}) });
const config = async () => ({ ...DEFAULT, ...js((await q1('SELECT data FROM konten_config WHERE id=1'))?.data, {}) });
const addDays = (d, n) => { const x = new Date(d + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const url = (v, label) => { let u = str(v, 1000); if (u && !/^[a-z][a-z0-9+.-]*:\/\//i.test(u)) u = 'https://' + u.replace(/^\/+/, ''); if (!/^https?:\/\/[^\s\/]+\.[^\s\/]+(\S*)$/i.test(u)) throw bad(`${label} tidak valid. Tempel tautan yang bisa dibuka, mis. docs.google.com/…`); return u; }; // awalan https:// ditambahkan otomatis bila tidak ada
const BUKTI = { design: ['script', 'Tautan script'], upload: ['design', 'Tautan desain'], done: ['done', 'Tautan postingan atau berkas'] }; // tahap tujuan → kunci bukti

/* tahap yang dipakai kartu menurut aturan jenis (dan pilihan "perlu script") */
const stagesOf = (j, needScript) => ['plan', ...(j.script === 'wajib' || (j.script === 'pilihan' && needScript) ? ['script'] : []), 'design', ...(j.upload ? ['upload'] : []), 'done'];

/* VP dan Team Leader Media & Creative (Struktur Organisasi Ruang Pangan Aksanara, tertaut lewat nama/Nomor ID) */
async function isPlanner(user) {
  if (await AKSES.canAdd(user, 'konten')) return true; const al = await FR.aliases(user);
  return (await q("SELECT name FROM org_members WHERE org='Ruang Pangan' AND period LIKE 'Aksanara%' AND status='Aktif' AND division='Media & Creative' AND (position LIKE '%Vice President%' OR position LIKE '%Team Leader%')")).some((x) => al.has(x.name));
}
async function picOptions() {
  const n = (await q("SELECT DISTINCT name FROM org_members WHERE org='Ruang Pangan' AND period LIKE 'Aksanara%' AND status='Aktif' AND division='Media & Creative' ORDER BY name")).map((x) => x.name);
  return n.length ? n : (await FR.people(false));
}

function cfgInput(b) {
  const lst = (v, label) => { if (!Array.isArray(v) || !v.length) throw bad(`${label}: isi minimal 1`); return v; };
  const ids = new Set();
  const jenis = lst(b.jenis, 'Jenis konten').map((x, i) => {
    const id = str(x.id, 40) || 'j' + Date.now().toString(36) + i; if (!/^[a-z0-9_]+$/.test(id) || ids.has(id)) throw bad(`ID jenis ${i + 1} tidak valid atau ganda`); ids.add(id);
    const off = (v, l) => { const n = Number(v); if (!Number.isInteger(n) || n < 0 || n > 60) throw bad(`${l} jenis ${i + 1}: isi 0 sampai 60 hari`); return n; };
    return { id, nama: need(x.nama, `Nama jenis ${i + 1}`, 80), script: oneOf(x.script, MODE_SCRIPT, `Aturan Script jenis ${i + 1}`), upload: x.upload === true, project: oneOf(x.project, MODE_PROJECT, `Aturan project jenis ${i + 1}`), off_script: off(x.off_script ?? 8, 'Jarak Script'), off_design: off(x.off_design ?? 4, 'Jarak Design'), caption: str(x.caption, 600) };
  });
  const pl = lst(b.platforms, 'Platform').map((x, i) => ({ id: need(x.id, `ID platform ${i + 1}`, 30), nama: need(x.nama, `Nama platform ${i + 1}`, 40), aktif: x.aktif !== false }));
  const uk = lst(b.ukuran, 'Ukuran').map((x, i) => ({ id: need(x.id, `ID ukuran ${i + 1}`, 20), nama: need(x.nama, `Nama ukuran ${i + 1}`, 30), aktif: x.aktif !== false }));
  for (const [a, l] of [[pl, 'Platform'], [uk, 'Ukuran']]) if (new Set(a.map((x) => x.id)).size !== a.length) throw bad(`${l} ganda`);
  const hari = Number(b.arsip_hari); if (!Number.isInteger(hari) || hari < 7 || hari > 365) throw bad('Arsip Done: isi 7 sampai 365 hari');
  return { jenis, platforms: pl, ukuran: uk, hashtag: str(b.hashtag, 300), penutup: str(b.penutup, 300), arsip_hari: hari };
}

module.exports = function kontenRouter({ WRITE, ADMIN, idem }) {
  const r = express.Router();
  const load = async (id) => { if (!/^\d+$/.test(String(id))) throw new HttpError(404, 'Konten tidak ditemukan'); const x = await q1('SELECT * FROM konten_item WHERE id=?', Number(id)); if (!x) throw new HttpError(404, 'Konten tidak ditemukan'); return parse(x); };
  const mine = async (user, x) => { const al = await FR.aliases(user); return al.has(x.pic_utama) || Object.values(x.pic).some((n) => al.has(n)); };
  const view = async (x, user, planner) => { const proj = x.project_id ? await q1('SELECT id,code,title,grp FROM kg_activities WHERE id=?', x.project_id) : null;
    return { ...x, project: proj, can_move: planner || (await mine(user, x)), can_edit: planner, can_delete: user.role === 'admin' }; };

  r.get('/konten/config', async (req, res) => {
    const cfg = await config(); const planner = await isPlanner(req.user);
    res.json({ config: cfg, can_plan: planner, can_admin: req.user.role === 'admin', pics: await picOptions(), stages: STAGES,
      projects: await q("SELECT id,code,title,grp,act_date FROM kg_activities ORDER BY act_date DESC, id DESC LIMIT 300") });
  });
  r.put('/konten/config', ADMIN, async (req, res) => {
    const cfg = cfgInput(req.body || {});
    await run('UPDATE konten_config SET data=?, updated_at=? WHERE id=1', JSON.stringify(cfg), nowStr()); await audit(req.user, 'UBAH', 'pengaturan manajemen konten', 1, `${cfg.jenis.length} jenis`, req.ip); res.json(cfg);
  });

  r.get('/konten/items', async (req, res) => {
    const cfg = await config(); const planner = await isPlanner(req.user); const batas = addDays(todayStr(), -cfg.arsip_hari); const arsip = req.query.arsip === '1';
    const rows = (await q('SELECT * FROM konten_item ORDER BY tgl_akhir, id')).map(parse).filter((x) => arsip || x.status !== 'done' || !x.done_at || x.done_at.slice(0, 10) >= batas);
    const out = []; for (const x of rows) out.push(await view(x, req.user, planner)); res.json({ rows: out });
  });

  async function input(b, cfg, base = {}) {
    const j = cfg.jenis.find((x) => x.id === (base.jenis_id || b.jenis_id)); if (!j) throw bad('Jenis konten tidak valid');
    const needScript = j.script === 'pilihan' ? b.need_script === true : j.script === 'wajib'; const stages = stagesOf(j, needScript);
    const bentuk = oneOf(str(b.bentuk), BENTUK, 'Bentuk'); const ukuran = oneOf(str(b.ukuran), cfg.ukuran.filter((u) => u.aktif).map((u) => u.id), 'Ukuran');
    let platforms = []; if (j.upload) { platforms = [...new Set((Array.isArray(b.platforms) ? b.platforms : []).map((p) => str(p, 30)))]; const ok = cfg.platforms.filter((p) => p.aktif).map((p) => p.id); if (!platforms.length) throw bad('Pilih minimal 1 platform upload'); if (platforms.some((p) => !ok.includes(p))) throw bad('Platform tidak valid'); }
    let project_id = null; if (j.project !== 'none' && b.project_id) { project_id = Number(b.project_id); if (!Number.isInteger(project_id) || !(await q1('SELECT 1 x FROM kg_activities WHERE id=?', project_id))) throw bad('Kartu project tidak ditemukan'); }
    if (j.project === 'wajib' && !project_id) throw bad('Jenis ini wajib ditautkan ke kartu project. Buat kartu project lebih dulu.');
    const tgl_akhir = dateOnly(j.upload ? b.due?.upload || b.tgl_akhir : b.due?.design || b.tgl_akhir, j.upload ? 'Tenggat Upload' : 'Tenggat Design', true); // tanggal akhir = tenggat tahap terakhir (Upload, atau Design bila tanpa Upload)
    const pics = await picOptions(); const pic = {}; const due = {};
    for (const s of stages.filter((x) => ['script', 'design', 'upload'].includes(x))) { const n = need(b.pic?.[s], `PIC ${s}`, 100); if (!pics.includes(n)) throw bad(`PIC ${s} harus anggota Media & Creative aktif`); pic[s] = n; }
    due.script = needScript ? dateOnly(b.due?.script || addDays(tgl_akhir, -j.off_script), 'Tenggat Script', true) : null; due.design = dateOnly(b.due?.design || addDays(tgl_akhir, -j.off_design), 'Tenggat Design', true); due.upload = j.upload ? tgl_akhir : null;
    if (due.script && due.script > due.design) throw bad('Tenggat Script tidak boleh setelah tenggat Design'); if (due.design > tgl_akhir) throw bad(`Tenggat Design tidak boleh setelah ${j.upload ? 'tanggal upload' : 'tanggal selesai'}`);
    const pic_utama = str(b.pic_utama, 100) || pic.script || pic.design; if (!pics.includes(pic_utama)) throw bad('PIC utama harus anggota Media & Creative aktif');
    return { jenis_id: j.id, jenis_nama: j.nama, title: need(b.title, 'Judul konten', 150), bentuk, ukuran, platforms, project_id, brief: str(b.brief, 3000), tgl_akhir, stages, pic, due, pic_utama };
  }
  const PLAN = async (req, res, next) => ((await isPlanner(req.user)) ? next() : res.status(403).json({ error: 'Hanya admin, VP, dan Team Leader Media & Creative yang dapat merencanakan konten' }));

  r.post('/konten/items', WRITE, PLAN, idem, async (req, res) => {
    const d = await input(req.body || {}, await config()); const t = nowStr();
    const id = await tx(async () => (await run('INSERT INTO konten_item(code,jenis_id,jenis_nama,title,bentuk,ukuran,platforms,project_id,brief,tgl_akhir,stages,status,pic_utama,pic,due,created_by,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
      await nextCode('KTN', todayStr().slice(0, 4)), d.jenis_id, d.jenis_nama, d.title, d.bentuk, d.ukuran, JSON.stringify(d.platforms), d.project_id, d.brief, d.tgl_akhir, JSON.stringify(d.stages), 'plan', d.pic_utama, JSON.stringify(d.pic), JSON.stringify(d.due), req.user.id, t, t)).lastInsertRowid);
    await audit(req.user, 'TAMBAH', 'manajemen konten', id, d.title, req.ip); res.status(201).json(await view(await load(id), req.user, true));
  });
  r.put('/konten/items/:id', WRITE, PLAN, async (req, res) => {
    const x = await load(req.params.id); if (x.status === 'done') throw bad('Konten yang sudah Done tidak dapat diubah'); const cfg = await config();
    const d = await input({ ...req.body, jenis_id: x.jenis_id, need_script: x.stages.includes('script') }, cfg, { jenis_id: x.jenis_id });
    if (!d.stages.includes(x.status)) throw bad('Tahap saat ini tidak ada pada aturan baru');
    await run('UPDATE konten_item SET title=?,bentuk=?,ukuran=?,platforms=?,project_id=?,brief=?,tgl_akhir=?,pic_utama=?,pic=?,due=?,updated_at=? WHERE id=?', d.title, d.bentuk, d.ukuran, JSON.stringify(d.platforms), d.project_id, d.brief, d.tgl_akhir, d.pic_utama, JSON.stringify(d.pic), JSON.stringify(d.due), nowStr(), x.id);
    await audit(req.user, 'UBAH', 'manajemen konten', x.id, d.title, req.ip); res.json(await view(await load(x.id), req.user, true));
  });
  /* geser kartu: maju satu tahap yang dipakai dengan tautan bukti; mundur hanya perencana */
  r.post('/konten/items/:id/pindah', WRITE, idem, async (req, res) => {
    const planner = await isPlanner(req.user); let out;
    await tx(async () => {
      const x = await load(req.params.id); if (!planner && !(await mine(req.user, x))) throw new HttpError(403, 'Hanya PIC kartu ini atau perencana yang dapat menggesernya');
      const ke = oneOf(str(req.body?.ke), x.stages, 'Tahap tujuan'); const from = x.stages.indexOf(x.status), to = x.stages.indexOf(ke); if (to === from) throw bad('Kartu sudah berada di tahap itu');
      const evid = { ...x.evid }; const selesai = { ...x.selesai }; let done_at = x.done_at;
      if (to > from) {
        if (to !== from + 1) throw bad('Kartu hanya dapat maju satu tahap yang dipakai');
        const need1 = ke === 'design' && !x.stages.includes('script') ? null : BUKTI[ke]; const key = need1?.[0];
        if (need1) { const u = str(req.body?.url) ? url(req.body.url, need1[1]) : evid[key]?.url; if (!u) throw bad(`${need1[1]} wajib diisi sebelum kartu digeser`); evid[key] = { url: u, by: req.user.name, at: nowStr() }; }
        if (x.status !== 'plan') selesai[x.status] = todayStr(); if (ke === 'done') { done_at = nowStr(); selesai.done = todayStr(); }
      } else { if (!planner) throw new HttpError(403, 'Hanya perencana yang dapat menggeser kartu mundur'); done_at = null; for (const k of Object.keys(selesai)) if (x.stages.indexOf(k) >= to) delete selesai[k]; }
      await run('UPDATE konten_item SET status=?, evid=?, selesai=?, done_at=?, updated_at=? WHERE id=?', ke, JSON.stringify(evid), JSON.stringify(selesai), done_at, nowStr(), x.id); await audit(req.user, 'PINDAH', 'manajemen konten', x.id, `${x.status} → ${ke}`, req.ip);
      out = await view(await load(x.id), req.user, planner);
    });
    await PO.sync(true).catch(() => {}); res.json(out);
  });
  r.post('/konten/items/:id/caption', WRITE, async (req, res) => {
    const x = await load(req.params.id); const planner = await isPlanner(req.user); if (!planner && !(await mine(req.user, x))) throw new HttpError(403, 'Hanya PIC kartu ini atau perencana yang dapat membuat caption');
    const cfg = await config(); const j = cfg.jenis.find((k) => k.id === x.jenis_id); const proj = x.project_id ? await q1('SELECT title FROM kg_activities WHERE id=?', x.project_id) : null;
    const names = Object.fromEntries(cfg.platforms.map((p) => [p.id, p.nama]));
    const body = (j?.caption || '{judul}').replace(/\{judul\}/g, x.title).replace(/\{platform\}/g, x.platforms.map((p) => names[p] || p).join(', ')).replace(/\{project\}/g, proj?.title || 'kegiatan kami');
    const caption = [body, cfg.penutup, cfg.hashtag].filter(Boolean).join('\n\n'); await run('UPDATE konten_item SET caption=?, updated_at=? WHERE id=?', caption, nowStr(), x.id); res.json({ caption });
  });
  r.put('/konten/items/:id/caption', WRITE, async (req, res) => {
    const x = await load(req.params.id); const planner = await isPlanner(req.user); if (!planner && !(await mine(req.user, x))) throw new HttpError(403, 'Hanya PIC kartu ini atau perencana yang dapat mengubah caption');
    await run('UPDATE konten_item SET caption=?, updated_at=? WHERE id=?', str(req.body?.caption, 4000), nowStr(), x.id); res.json({ ok: true });
  });
  r.delete('/konten/items/:id', ADMIN, async (req, res) => { const x = await load(req.params.id); await run('DELETE FROM konten_item WHERE id=?', x.id); await audit(req.user, 'HAPUS', 'manajemen konten', x.id, x.title, req.ip); res.json({ ok: true }); });
  return r;
};
module.exports.stagesOf = stagesOf;
/* pengingat lonceng: tahap yang sedang menjadi tanggung jawab pengguna (PIC tahap) dan tenggatnya hari ini, besok, atau sudah lewat */
module.exports.reminders = async (user) => {
  const al = await FR.aliases(user); const today = todayStr(), besok = addDays(today, 1); const out = [];
  for (const x of (await q("SELECT * FROM konten_item WHERE status<>'done' ORDER BY tgl_akhir,id")).map(parse)) {
    const st = x.status === 'plan' ? x.stages[1] : x.status; if (!['script', 'design', 'upload'].includes(st) || !al.has(x.pic[st])) continue;
    const d = x.due[st] || (st === 'upload' ? x.tgl_akhir : null); if (!d || d > besok) continue; const nm = st[0].toUpperCase() + st.slice(1);
    out.push({ id: x.id, project_name: x.title, agenda_date: d, role: `PIC ${nm}`, label: d < today ? `Terlambat (${nm})` : d === today ? `Tenggat ${nm} hari ini` : `Tenggat ${nm} besok`, link: '#/konten' });
  }
  return out;
};
