'use strict';
/* Food Rescue: Aktivitas (laporan kegiatan), Riwayat, dan Pengaturan Donasi (project → bentuk donasi → varian + konversi).
   Nilai konversi (berat, rupiah, emisi) per satuan disalin (snapshot) ke tiap aktivitas, sehingga riwayat tidak berubah bila pengaturan diubah. */
const express = require('express');
const { q, q1, run, tx, onInit, nextCode, nowStr, todayStr, getSettings, setSetting, audit } = require('./db');
const { C, HttpError, bad, str, req: need, oneOf, num, dateOnly, r3, FILE_RE } = require('./logic');

const MAX_PHOTO = 4.5 * 1024 * 1024; // dipakai /upload (kind 'foodrescue')
const HARI = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
const BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
const tgl = (s) => { const d = new Date(s + 'T00:00:00Z'); return `${HARI[d.getUTCDay()]}, ${d.getUTCDate()} ${BULAN[d.getUTCMonth()]} ${d.getUTCFullYear()}`; };
const dot = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
const dec = (n, max = 2) => { const s = String(Math.round(n * 10 ** max) / 10 ** max); const [a, b] = s.split('.'); return dot(a) + (b ? ',' + b : ''); };
const rp = (n) => 'Rp' + dot(n);
const kg = (n) => dec(n) + ' kg';

/* ---------- skema + data awal (idempoten, aman dijalankan banyak instance: di dalam tx() yang memakai advisory lock) ---------- */
const DDL = [
  `CREATE TABLE IF NOT EXISTS fr_projects(id SERIAL PRIMARY KEY, name TEXT UNIQUE NOT NULL, donor TEXT NOT NULL, form TEXT NOT NULL, emoji TEXT NOT NULL DEFAULT '🍽️', active INTEGER NOT NULL DEFAULT 1, sort_no INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS fr_variants(id SERIAL PRIMARY KEY, project_id INTEGER NOT NULL REFERENCES fr_projects(id), name TEXT NOT NULL, unit TEXT NOT NULL DEFAULT 'pcs', kg_per_unit DOUBLE PRECISION, rupiah_per_unit DOUBLE PRECISION, co2e_per_unit DOUBLE PRECISION, active INTEGER NOT NULL DEFAULT 1, sort_no INTEGER NOT NULL DEFAULT 0, UNIQUE(project_id, name))`,
  `CREATE TABLE IF NOT EXISTS fr_activities(id SERIAL PRIMARY KEY, code TEXT UNIQUE NOT NULL, act_date TEXT NOT NULL, beneficiary_id INTEGER REFERENCES beneficiaries(id), location TEXT NOT NULL, photo_receive TEXT NOT NULL, photo_group TEXT NOT NULL, coordinator TEXT NOT NULL, volunteers TEXT NOT NULL DEFAULT '[]', created_by INTEGER REFERENCES users(id), created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS fr_act_projects(id SERIAL PRIMARY KEY, activity_id INTEGER NOT NULL REFERENCES fr_activities(id) ON DELETE CASCADE, seq INTEGER NOT NULL, project_id INTEGER REFERENCES fr_projects(id), project_name TEXT NOT NULL, donor TEXT NOT NULL, form TEXT NOT NULL, emoji TEXT NOT NULL, people INTEGER NOT NULL, kg DOUBLE PRECISION NOT NULL, co2e DOUBLE PRECISION NOT NULL, rupiah DOUBLE PRECISION NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS fr_act_lines(id SERIAL PRIMARY KEY, act_project_id INTEGER NOT NULL REFERENCES fr_act_projects(id) ON DELETE CASCADE, variant_id INTEGER REFERENCES fr_variants(id), variant_name TEXT NOT NULL, unit TEXT NOT NULL, qty DOUBLE PRECISION NOT NULL, kg_per_unit DOUBLE PRECISION NOT NULL, rupiah_per_unit DOUBLE PRECISION NOT NULL, co2e_per_unit DOUBLE PRECISION NOT NULL, kg DOUBLE PRECISION NOT NULL, co2e DOUBLE PRECISION NOT NULL, rupiah DOUBLE PRECISION NOT NULL)`,
  "ALTER TABLE fr_activities ADD COLUMN IF NOT EXISTS collab TEXT NOT NULL DEFAULT '[]'",
  "ALTER TABLE fr_activities ADD COLUMN IF NOT EXISTS assigned_coordinator TEXT",
  "ALTER TABLE fr_activities ADD COLUMN IF NOT EXISTS assigned_heroes TEXT",
  `CREATE TABLE IF NOT EXISTS fr_participants(id SERIAL PRIMARY KEY, activity_id INTEGER NOT NULL REFERENCES fr_activities(id) ON DELETE CASCADE, name TEXT NOT NULL, assigned_role TEXT, actual_role TEXT, UNIQUE(activity_id, name))`,
  'CREATE INDEX IF NOT EXISTS ix_fr_part_name ON fr_participants(name)',
  `CREATE TABLE IF NOT EXISTS fr_agendas(id SERIAL PRIMARY KEY, code TEXT UNIQUE NOT NULL, agenda_date TEXT NOT NULL, project_id INTEGER NOT NULL REFERENCES fr_projects(id), coordinator TEXT NOT NULL, heroes TEXT NOT NULL DEFAULT '[]', status TEXT NOT NULL DEFAULT 'Direncanakan' CHECK(status IN ('Direncanakan','Selesai')), activity_id INTEGER REFERENCES fr_activities(id) ON DELETE SET NULL, created_by INTEGER REFERENCES users(id), created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,
  'CREATE INDEX IF NOT EXISTS ix_fr_agenda ON fr_agendas(status, agenda_date)',
  'CREATE INDEX IF NOT EXISTS ix_fr_act_date ON fr_activities(act_date)',
  'CREATE INDEX IF NOT EXISTS ix_fr_actproj ON fr_act_projects(activity_id)',
  'CREATE INDEX IF NOT EXISTS ix_fr_lines ON fr_act_lines(act_project_id)',
];
onInit(() => tx(async () => {
  for (const s of DDL) await run(s);
  if ((await getSettings()).seed_foodrescue === '1') return;
  const t = nowStr(); const co2 = Number((await getSettings()).factor_co2e) || 0;
  /* Roti: 25 pcs = 3 kg = Rp325.000 (contoh laporan) → 0,12 kg dan Rp13.000 per pcs. Buah: nilai konversi diisi admin di Pengaturan › Pengaturan Donasi. */
  const seed = [['Bread Rescue x Holland Bakery', 'Holland Bakery', 'Roti', '🍞', [['Roti', 'pcs', 0.12, 13000, r3(0.12 * co2)]]],
    ['Fruit Rescue x Sunpride', 'Sunpride', 'Buah', '🍍', [['Nanas HC10', 'pcs', null, null, null], ['Nanas HC15', 'pcs', null, null, null]]]];
  let n = 0;
  for (const [name, donor, form, emoji, vars] of seed) {
    const p = await run('INSERT INTO fr_projects(name,donor,form,emoji,sort_no,created_at,updated_at) VALUES(?,?,?,?,?,?,?) ON CONFLICT(name) DO NOTHING', name, donor, form, emoji, ++n, t, t);
    const pid = p.lastInsertRowid || (await q1('SELECT id FROM fr_projects WHERE name=?', name)).id; let v = 0;
    for (const [vn, unit, k, r, c] of vars) await run('INSERT INTO fr_variants(project_id,name,unit,kg_per_unit,rupiah_per_unit,co2e_per_unit,sort_no) VALUES(?,?,?,?,?,?,?) ON CONFLICT(project_id,name) DO NOTHING', pid, vn, unit, k, r, c, ++v);
  }
  await setSetting('seed_foodrescue', '1');
}));

/* ---------- pengaturan donasi ---------- */
async function projectsWithVariants(all) {
  const ps = await q(`SELECT * FROM fr_projects ${all ? '' : 'WHERE active=1'} ORDER BY sort_no, id`);
  const vs = await q(`SELECT * FROM fr_variants ${all ? '' : 'WHERE active=1'} ORDER BY sort_no, id`);
  return ps.map((p) => ({ ...p, variants: vs.filter((v) => v.project_id === p.id) }));
}
function projectInput(b) {
  const name = need(b.name, 'Nama project', 120), donor = need(b.donor, 'Donatur', 120), form = need(b.form, 'Bentuk donasi', 60), emoji = str(b.emoji, 8) || '🍽️';
  if (!Array.isArray(b.variants) || !b.variants.length) throw bad('Minimal satu varian donasi');
  const seen = new Set();
  const variants = b.variants.map((v, i) => {
    const n = need(v.name, `Nama varian #${i + 1}`, 80); if (seen.has(n.toLowerCase())) throw bad(`Varian "${n}" ganda`); seen.add(n.toLowerCase());
    return { id: /^\d+$/.test(String(v.id || '')) ? Number(v.id) : null, name: n, unit: oneOf(str(v.unit) || 'pcs', C.UNITS, `Satuan ${n}`),
      kg: num(v.kg_per_unit, `Berat per porsi ${n}`, { allowNull: true }), rupiah: num(v.rupiah_per_unit, `Rupiah per porsi ${n}`, { allowNull: true }), co2e: num(v.co2e_per_unit, `Emisi karbon per porsi ${n}`, { allowNull: true }) };
  });
  return { name, donor, form, emoji, active: b.active === false || b.active === 0 || b.active === '0' ? 0 : 1, variants };
}
async function saveProject(id, d) {
  return tx(async () => {
    const t = nowStr();
    if (await q1('SELECT 1 FROM fr_projects WHERE lower(name)=lower(?) AND id<>?', d.name, id || 0)) throw bad('Nama project sudah ada');
    if (id) await run('UPDATE fr_projects SET name=?,donor=?,form=?,emoji=?,active=?,updated_at=? WHERE id=?', d.name, d.donor, d.form, d.emoji, d.active, t, id);
    else id = (await run('INSERT INTO fr_projects(name,donor,form,emoji,active,sort_no,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)', d.name, d.donor, d.form, d.emoji, d.active, (await q1('SELECT COALESCE(MAX(sort_no),0)+1 m FROM fr_projects')).m, t, t)).lastInsertRowid;
    const keep = [];
    for (const [i, v] of d.variants.entries()) {
      const cur = v.id ? await q1('SELECT id FROM fr_variants WHERE id=? AND project_id=?', v.id, id) : await q1('SELECT id FROM fr_variants WHERE project_id=? AND lower(name)=lower(?)', id, v.name);
      if (cur) { await run('UPDATE fr_variants SET name=?,unit=?,kg_per_unit=?,rupiah_per_unit=?,co2e_per_unit=?,active=1,sort_no=? WHERE id=?', v.name, v.unit, v.kg, v.rupiah, v.co2e, i + 1, cur.id); keep.push(cur.id); }
      else keep.push((await run('INSERT INTO fr_variants(project_id,name,unit,kg_per_unit,rupiah_per_unit,co2e_per_unit,sort_no) VALUES(?,?,?,?,?,?,?)', id, v.name, v.unit, v.kg, v.rupiah, v.co2e, i + 1)).lastInsertRowid);
    }
    await run(`UPDATE fr_variants SET active=0 WHERE project_id=? AND id NOT IN (${keep.map(() => '?').join(',')})`, id, ...keep); // varian yang dihapus dinonaktifkan (riwayat tetap utuh)
    return id;
  });
}

/* ---------- aktivitas ---------- */
const people = async (all) => (await q(`SELECT DISTINCT name FROM org_members WHERE status='Aktif' AND ${all ? "(org='Yayasan' OR (org='Ruang Pangan' AND period LIKE 'Aksanara%'))" : "org='Ruang Pangan' AND period LIKE 'Aksanara%'"} ORDER BY name`)).map((x) => x.name);

/* Catatan keaktifan (untuk papan peringkat): satu baris per orang per aktivitas.
   assigned_role = peran penugasan awal dari agenda (NULL = tidak ditugaskan, jadi pengganti/tambahan); actual_role = peran yang benar-benar hadir (NULL = ditugaskan tetapi tidak hadir). */
async function syncParticipants(id) {
  const a = await q1('SELECT coordinator,volunteers,assigned_coordinator,assigned_heroes FROM fr_activities WHERE id=?', id); if (!a) return;
  const actualH = JSON.parse(a.volunteers || '[]'); const asgC = a.assigned_coordinator || a.coordinator; const asgH = a.assigned_heroes ? JSON.parse(a.assigned_heroes) : actualH;
  const m = new Map(); const get = (n) => { if (!m.has(n)) m.set(n, { a: null, r: null }); return m.get(n); };
  get(asgC).a = 'Koordinator'; for (const n of asgH) { const x = get(n); x.a = x.a || 'Food Hero'; }
  get(a.coordinator).r = 'Koordinator'; for (const n of actualH) { const x = get(n); x.r = x.r || 'Food Hero'; }
  await run('DELETE FROM fr_participants WHERE activity_id=?', id);
  for (const [n, x] of m) await run('INSERT INTO fr_participants(activity_id,name,assigned_role,actual_role) VALUES(?,?,?,?)', id, n, x.a, x.r);
}
onInit(() => tx(async () => { // aktivitas yang dibuat sebelum fitur ini: penugasan awal diambil dari agenda terkait (bila ada), selain itu dianggap sama dengan yang hadir
  if ((await getSettings()).seed_frparticipants === '1') return;
  for (const { id } of await q('SELECT id FROM fr_activities ORDER BY id')) {
    const g = await q1('SELECT coordinator,heroes FROM fr_agendas WHERE activity_id=?', id);
    if (g) await run('UPDATE fr_activities SET assigned_coordinator=?, assigned_heroes=? WHERE id=? AND assigned_coordinator IS NULL', g.coordinator, g.heroes, id);
    await syncParticipants(id);
  }
  await setSetting('seed_frparticipants', '1');
}));
const collabs = async () => (await q("SELECT DISTINCT name FROM partners WHERE mitra_type='Mitra Organisasi dan Komunitas' AND status='Aktif' ORDER BY name")).map((x) => x.name);
/* daftar nama dari kolom isian bebas: dibersihkan, tanpa duplikat, dan harus ada di daftar resmi */
const pick = (v, ok, label, { min = 0 } = {}) => {
  const out = [...new Set((Array.isArray(v) ? v : []).map((x) => str(x, 150)).filter(Boolean))];
  if (out.length < min) throw bad(`Pilih minimal ${min} ${label}`);
  for (const n of out) if (!ok.includes(n)) throw bad(`${label} "${n}" tidak ada dalam daftar`);
  return out;
};
async function activityInput(b) {
  const act_date = dateOnly(b.act_date, 'Tanggal', true);
  let beneficiary_id = null, location;
  if (b.beneficiary_id) { const x = await q1('SELECT id,name FROM beneficiaries WHERE id=?', b.beneficiary_id); if (!x) throw bad('Lokasi pembagian tidak ditemukan di Direktori Mitra Penerima Manfaat'); beneficiary_id = x.id; location = x.name; }
  else location = need(b.location, 'Lokasi pembagian (Lainnya)', 150);
  if (!Array.isArray(b.projects) || !b.projects.length) throw bad('Minimal satu project Food Rescue');
  if (b.projects.length > 2) throw bad('Satu aktivitas maksimal dua project Food Rescue');
  const projects = []; const usedP = new Set();
  for (const [i, bp] of b.projects.entries()) {
    const p = await q1('SELECT * FROM fr_projects WHERE id=?', bp.project_id); if (!p || (!p.active && !bp.keep)) throw bad(`Project #${i + 1} tidak valid`);
    if (usedP.has(p.id)) throw bad('Project yang sama tidak boleh dipilih dua kali'); usedP.add(p.id);
    if (!Array.isArray(bp.lines) || !bp.lines.length) throw bad(`Minimal satu varian donasi untuk ${p.name}`);
    const usedV = new Set(); let tk = 0, tc = 0, tr = 0; const lines = [];
    for (const l of bp.lines) {
      const v = await q1('SELECT * FROM fr_variants WHERE id=? AND project_id=?', l.variant_id, p.id); if (!v) throw bad(`Varian tidak valid untuk ${p.name}`);
      if (usedV.has(v.id)) throw bad(`Varian ${v.name} dipilih dua kali`); usedV.add(v.id);
      if (!(v.kg_per_unit > 0) || !(v.rupiah_per_unit > 0)) throw bad(`Konversi berat dan rupiah varian ${v.name} belum diatur. Hubungi admin: Pengaturan › Pengaturan Donasi`);
      const qty = num(l.qty, `Jumlah porsi ${v.name}`, { gt: true }); const k = qty * v.kg_per_unit, r = qty * v.rupiah_per_unit, c = qty * (v.co2e_per_unit || 0);
      tk += k; tc += c; tr += r; lines.push({ variant_id: v.id, variant_name: v.name, unit: v.unit, qty, kgu: v.kg_per_unit, rpu: v.rupiah_per_unit, cu: v.co2e_per_unit || 0, kg: r3(k), co2e: r3(c), rupiah: Math.round(r) });
    }
    const ppl = Number(bp.people); if (!Number.isInteger(ppl) || ppl < 1) throw bad(`Jumlah penerima manfaat ${p.name} harus bilangan bulat minimal 1`);
    projects.push({ p, people: ppl, lines, kg: r3(tk), co2e: r3(tc), rupiah: Math.round(tr) });
  }
  const coordinator = need(b.coordinator, 'Koordinator', 100); if (!(await people(true)).includes(coordinator)) throw bad('Koordinator harus anggota aktif Struktur Organisasi');
  const vols = pick(b.volunteers, await people(false), 'Food Heroes', { min: 1 }); const collab = pick(b.collab, await collabs(), 'Kolaborator');
  const ph = (v, label) => { const f = str(v, 80); if (!FILE_RE.test(f) || /\.pdf$/.test(f)) throw bad(`${label} wajib diunggah (1 foto)`); return f; };
  return { act_date, beneficiary_id, location, projects, coordinator, vols, collab, photo_receive: ph(b.photo_receive, 'Foto saat penerimaan'), photo_group: ph(b.photo_group, 'Foto bersama penerima manfaat') };
}
async function writeActivity(id, d, user, assigned) {
  const t = nowStr();
  if (id) { await run('UPDATE fr_activities SET act_date=?,beneficiary_id=?,location=?,photo_receive=?,photo_group=?,coordinator=?,volunteers=?,collab=?,updated_at=? WHERE id=?', d.act_date, d.beneficiary_id, d.location, d.photo_receive, d.photo_group, d.coordinator, JSON.stringify(d.vols), JSON.stringify(d.collab), t, id); await run('DELETE FROM fr_act_projects WHERE activity_id=?', id); }
  else id = (await run('INSERT INTO fr_activities(code,act_date,beneficiary_id,location,photo_receive,photo_group,coordinator,volunteers,collab,assigned_coordinator,assigned_heroes,created_by,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)', await nextCode('FRA', d.act_date.slice(0, 4)), d.act_date, d.beneficiary_id, d.location, d.photo_receive, d.photo_group, d.coordinator, JSON.stringify(d.vols), JSON.stringify(d.collab), assigned.coordinator, assigned.heroes, user.id, t, t)).lastInsertRowid;
  for (const [i, x] of d.projects.entries()) {
    const ap = (await run('INSERT INTO fr_act_projects(activity_id,seq,project_id,project_name,donor,form,emoji,people,kg,co2e,rupiah) VALUES(?,?,?,?,?,?,?,?,?,?,?)', id, i + 1, x.p.id, x.p.name, x.p.donor, x.p.form, x.p.emoji, x.people, x.kg, x.co2e, x.rupiah)).lastInsertRowid;
    for (const l of x.lines) await run('INSERT INTO fr_act_lines(act_project_id,variant_id,variant_name,unit,qty,kg_per_unit,rupiah_per_unit,co2e_per_unit,kg,co2e,rupiah) VALUES(?,?,?,?,?,?,?,?,?,?,?)', ap, l.variant_id, l.variant_name, l.unit, l.qty, l.kgu, l.rpu, l.cu, l.kg, l.co2e, l.rupiah);
  }
  await syncParticipants(id);
  return id;
}

/* ---------- narasi laporan WhatsApp ---------- */
function portions(lines) { const m = new Map(); for (const l of lines) m.set(l.unit, (m.get(l.unit) || 0) + l.qty); return [...m].map(([u, n]) => `${dec(n)} ${u}`).join(' + '); }
function narasi(a) { // judul bagian dibungkus *…* agar tebal di WhatsApp
  const P = a.projects; const emoji = [...new Set(P.map((p) => p.emoji))].join('');
  const L = [`📢 LAPORAN FOOD RESCUE ${emoji}`, `*${P.map((p) => p.project_name).join(' + ')}*`, '', '*Detail Kegiatan*', `1. Hari, Tanggal: ${tgl(a.act_date)}`, `2. Lokasi Pembagian: ${a.location}`];
  if (P.length === 1) L.push(`3. Bentuk Donasi: ${P[0].form}`, `4. Donatur: ${P[0].donor}`);
  else P.forEach((p, i) => L.push(`${3 + i * 2}. Bentuk Donasi ${i + 1}: ${p.form}`, `${4 + i * 2}. Donatur ${i + 1}: ${p.donor}`));
  L.push(`${L.length - 3}. Kolaborator: ${a.collab && a.collab.length ? a.collab.join(', ') : '-'}`, '');
  const impact = (p) => { const o = [];
    o.push(`1. Jumlah Porsi: ${portions(p.lines)}`); if (p.lines.length > 1) p.lines.forEach((l) => o.push(`    - ${l.variant_name}: ${dec(l.qty)} ${l.unit}`));
    o.push(`2. Jumlah Penerima Manfaat: ${dot(p.people)} orang`, `3. Estimasi Berat Donasi: ${kg(p.kg)}`, `4. Estimasi Pencegahan Emisi Co2: ${dec(p.co2e)} kg CO2e`, `5. Estimasi Penyetaraan Rupiah: ${rp(p.rupiah)}`); return o; };
  L.push('*Keluasan Dampak:*');
  if (P.length === 1) L.push(...impact(P[0]));
  else { L.push(`Total: ${dot(P.reduce((s, p) => s + p.people, 0))} penerima manfaat · ${kg(P.reduce((s, p) => s + p.kg, 0))} · ${dec(P.reduce((s, p) => s + p.co2e, 0))} kg CO2e · ${rp(P.reduce((s, p) => s + p.rupiah, 0))}`); P.forEach((p, i) => { L.push('', `Project ${i + 1}: ${p.project_name}`, ...impact(p)); }); }
  const thanks = a.volunteers.filter((v) => v !== a.coordinator); // koordinator tidak diulang di daftar terima kasih
  L.push('', '*Terima kasih kepada :*', ...(thanks.length ? thanks.map((n, i) => `${i + 1}. ${n}`) : ['-']), '', '*Dilaporkan dan Dikoordinasikan oleh*', a.coordinator);
  return L.join('\n');
}
async function load(id) {
  const a = await q1('SELECT a.*, u.name AS created_by_name FROM fr_activities a LEFT JOIN users u ON u.id=a.created_by WHERE a.id=?', id); if (!a) throw new HttpError(404, 'Aktivitas tidak ditemukan');
  const ps = await q('SELECT * FROM fr_act_projects WHERE activity_id=? ORDER BY seq', id); const ls = ps.length ? await q(`SELECT * FROM fr_act_lines WHERE act_project_id IN (${ps.map(() => '?').join(',')}) ORDER BY id`, ...ps.map((p) => p.id)) : [];
  a.volunteers = JSON.parse(a.volunteers || '[]'); a.collab = JSON.parse(a.collab || '[]');
  const part = await q('SELECT name,assigned_role,actual_role FROM fr_participants WHERE activity_id=? ORDER BY id', id);
  a.penugasan = { koordinator: a.assigned_coordinator || a.coordinator, heroes: a.assigned_heroes ? JSON.parse(a.assigned_heroes) : a.volunteers };
  a.kehadiran = { hadir: part.filter((x) => x.assigned_role && x.actual_role).map((x) => x.name), tidak_hadir: part.filter((x) => x.assigned_role && !x.actual_role).map((x) => x.name), pengganti: part.filter((x) => !x.assigned_role && x.actual_role).map((x) => x.name) };
  delete a.assigned_coordinator; delete a.assigned_heroes; a.projects = ps.map((p) => ({ ...p, lines: ls.filter((l) => l.act_project_id === p.id) }));
  a.totals = { people: a.projects.reduce((s, p) => s + p.people, 0), kg: r3(a.projects.reduce((s, p) => s + p.kg, 0)), co2e: r3(a.projects.reduce((s, p) => s + p.co2e, 0)), rupiah: a.projects.reduce((s, p) => s + p.rupiah, 0) };
  a.narasi = narasi(a); return a;
}

/* Hak membuat/mengubah aktivitas (penugasan): Administrator dan Massara Hannifa (Nomor ID HDLRP2501; nama juga dicocokkan agar tetap berlaku bila Nomor ID belum tertaut). */
const PENGELOLA_NO = ['HDLRP2501'];
const normName = (n) => String(n || '').toLowerCase().replace(/[^a-z]/g, '').replace(/nn/g, 'n');
const PENGELOLA_NAMA = new Set(['massarahanifa']);
const canManage = (u) => u.role === 'admin' || PENGELOLA_NO.includes(u.member_no) || PENGELOLA_NAMA.has(normName(u.name));
const MANAGE = (req, res, next) => (canManage(req.user) ? next() : res.status(403).json({ error: 'Hanya Massara Hannifa dan Administrator yang dapat menambah atau mengubah aktivitas Food Rescue' }));
/* nama-nama yang menunjuk pengguna ini: nama akun + nama di Struktur Organisasi yang tertaut ke Nomor ID-nya */
async function aliases(user) { const set = new Set([user.name]); if (user.member_no) for (const r of await q('SELECT name FROM org_members WHERE member_no=?', user.member_no)) set.add(r.name); return set; }
const assignedTo = (ag, al) => al.has(ag.coordinator) || ag.heroes.some((h) => al.has(h));
const parseAg = (x) => ({ ...x, heroes: JSON.parse(x.heroes || '[]') });
/* aktivitas terbuka (belum dilaporkan) yang menugaskan pengguna ini: untuk notifikasi akun */
async function myAgendas(user) {
  const al = await aliases(user);
  return (await q('SELECT g.id,g.agenda_date,g.coordinator,g.heroes,p.name project_name FROM fr_agendas g JOIN fr_projects p ON p.id=g.project_id WHERE g.status=? ORDER BY g.agenda_date, g.id', 'Direncanakan')).map(parseAg).filter((g) => assignedTo(g, al))
    .map((g) => ({ id: g.id, agenda_date: g.agenda_date, project_name: g.project_name, role: al.has(g.coordinator) ? 'Koordinator' : 'Food Hero' }));
}

module.exports = function foodRescueRouter({ WRITE, ADMIN, idem }) {
  const r = express.Router();
  r.get('/fr/config', async (req, res) => res.json({ can_manage: canManage(req.user), projects: await projectsWithVariants(false), heroes: await people(false), koordinator: await people(true), kolaborator: await collabs(), units: C.UNITS }));
  r.get('/fr/projects', ADMIN, async (req, res) => res.json({ projects: await projectsWithVariants(true), units: C.UNITS }));
  r.post('/fr/projects', ADMIN, async (req, res) => { const d = projectInput(req.body); const id = await saveProject(null, d); await audit(req.user, 'TAMBAH', 'pengaturan donasi', id, d.name, req.ip); res.status(201).json({ id }); });
  r.put('/fr/projects/:id', ADMIN, async (req, res) => {
    const cur = await q1('SELECT id FROM fr_projects WHERE id=?', req.params.id); if (!cur) throw new HttpError(404, 'Project tidak ditemukan');
    const d = projectInput(req.body); await saveProject(cur.id, d); await audit(req.user, 'UBAH', 'pengaturan donasi', cur.id, d.name, req.ip); res.json({ id: cur.id });
  });
  const agRow = parseAg;
  const agSel = 'SELECT g.*, p.name project_name, p.emoji FROM fr_agendas g JOIN fr_projects p ON p.id=g.project_id';
  async function agInput(b) {
    const p = await q1('SELECT id FROM fr_projects WHERE id=? AND active=1', b.project_id); if (!p) throw bad('Pilih project Food Rescue');
    const coordinator = need(b.coordinator, 'Koordinator', 100); if (!(await people(true)).includes(coordinator)) throw bad('Koordinator harus anggota aktif Struktur Organisasi');
    return { date: dateOnly(b.agenda_date, 'Tanggal agenda', true), project_id: p.id, coordinator, heroes: pick(b.heroes, await people(false), 'Food Heroes', { min: 1 }) };
  }
  r.get('/fr/agendas', async (req, res) => {
    const st = req.query.status === 'Selesai' ? 'Selesai' : 'Direncanakan'; const al = await aliases(req.user);
    const rows = (await q(`${agSel} WHERE g.status=? ORDER BY g.agenda_date ${st === 'Selesai' ? 'DESC' : ''}, g.id`, st)).map(agRow).map((g) => { const mine = assignedTo(g, al); return { ...g, mine, need_confirm: !mine && req.user.role !== 'admin' }; });
    res.json({ rows, can_manage: canManage(req.user) });
  });
  r.post('/fr/agendas', MANAGE, idem, async (req, res) => {
    const d = await agInput(req.body); const t = nowStr();
    const id = (await run('INSERT INTO fr_agendas(code,agenda_date,project_id,coordinator,heroes,created_by,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)', await nextCode('FRG', d.date.slice(0, 4)), d.date, d.project_id, d.coordinator, JSON.stringify(d.heroes), req.user.id, t, t)).lastInsertRowid;
    await audit(req.user, 'TAMBAH', 'agenda food rescue', id, `${d.date} · ${d.coordinator}`, req.ip); res.status(201).json(agRow(await q1(`${agSel} WHERE g.id=?`, id)));
  });
  r.put('/fr/agendas/:id', MANAGE, async (req, res) => {
    const cur = await q1('SELECT id,status FROM fr_agendas WHERE id=?', req.params.id); if (!cur) throw new HttpError(404, 'Agenda tidak ditemukan'); if (cur.status !== 'Direncanakan') throw bad('Agenda yang sudah dilaporkan tidak dapat diubah');
    const d = await agInput(req.body); await run('UPDATE fr_agendas SET agenda_date=?,project_id=?,coordinator=?,heroes=?,updated_at=? WHERE id=?', d.date, d.project_id, d.coordinator, JSON.stringify(d.heroes), nowStr(), cur.id);
    await audit(req.user, 'UBAH', 'agenda food rescue', cur.id, `${d.date} · ${d.coordinator}`, req.ip); res.json(agRow(await q1(`${agSel} WHERE g.id=?`, cur.id)));
  });
  r.delete('/fr/agendas/:id', MANAGE, async (req, res) => {
    const cur = await q1('SELECT id,status FROM fr_agendas WHERE id=?', req.params.id); if (!cur) throw new HttpError(404, 'Agenda tidak ditemukan'); if (cur.status !== 'Direncanakan') throw bad('Agenda yang sudah dilaporkan tidak dapat dihapus');
    await run('DELETE FROM fr_agendas WHERE id=?', cur.id); await audit(req.user, 'HAPUS', 'agenda food rescue', cur.id, null, req.ip); res.json({ ok: true });
  });
  r.get('/fr/activities', async (req, res) => {
    let w = 'WHERE 1=1'; const a = [];
    if (req.query.q) { const l = '%' + String(req.query.q).replace(/[\\%_]/g, (m) => '\\' + m) + '%'; w += " AND (x.location LIKE ? ESCAPE '\\' OR x.coordinator LIKE ? ESCAPE '\\' OR x.code LIKE ? ESCAPE '\\' OR EXISTS(SELECT 1 FROM fr_act_projects p WHERE p.activity_id=x.id AND p.project_name LIKE ? ESCAPE '\\'))"; a.push(l, l, l, l); }
    if (/^\d{4}-\d{2}-\d{2}$/.test(req.query.from || '')) { w += ' AND x.act_date>=?'; a.push(req.query.from); }
    if (/^\d{4}-\d{2}-\d{2}$/.test(req.query.to || '')) { w += ' AND x.act_date<=?'; a.push(req.query.to); }
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 10)); const p = Math.max(1, parseInt(req.query.page, 10) || 1);
    const total = (await q1(`SELECT COUNT(*) c FROM fr_activities x ${w}`, ...a)).c;
    const rows = await q(`SELECT x.id,x.code,x.act_date,x.location,x.coordinator,
      (SELECT string_agg(project_name, ' + ' ORDER BY seq) FROM fr_act_projects WHERE activity_id=x.id) projects,
      (SELECT COALESCE(SUM(people),0) FROM fr_act_projects WHERE activity_id=x.id) people, (SELECT COALESCE(SUM(kg),0) FROM fr_act_projects WHERE activity_id=x.id) kg,
      (SELECT COALESCE(SUM(rupiah),0) FROM fr_act_projects WHERE activity_id=x.id) rupiah FROM fr_activities x ${w} ORDER BY x.act_date DESC, x.id DESC LIMIT ${limit} OFFSET ${(p - 1) * limit}`, ...a);
    res.json({ rows, total, page: p, pages: Math.max(1, Math.ceil(total / limit)), limit });
  });
  r.get('/fr/activities/:id', async (req, res) => { if (!/^\d+$/.test(req.params.id)) throw new HttpError(404, 'Aktivitas tidak ditemukan'); res.json(await load(req.params.id)); });
  r.post('/fr/activities', WRITE, idem, async (req, res) => {
    if (!/^\d+$/.test(String(req.body.agenda_id || ''))) throw bad('Pilih agenda yang akan dilaporkan');
    const d = await activityInput(req.body); const al = await aliases(req.user); let diluarPenugasan = false;
    const id = await tx(async () => { // agenda hanya boleh dilaporkan satu kali (pemeriksaan di dalam tx yang diserialkan)
      const ag = await q1('SELECT id,status,coordinator,heroes FROM fr_agendas WHERE id=?', req.body.agenda_id); if (!ag) throw new HttpError(404, 'Agenda tidak ditemukan'); if (ag.status !== 'Direncanakan') throw bad('Agenda ini sudah dilaporkan');
      if (!assignedTo({ coordinator: ag.coordinator, heroes: JSON.parse(ag.heroes) }, al) && req.user.role !== 'admin') { // pelapor di luar penugasan: wajib konfirmasi ikut serta
        if (req.body.confirm_joined !== true) throw bad('Anda tidak ditugaskan pada aktivitas ini. Konfirmasi terlebih dahulu bahwa Anda memang mengikuti project ini.'); diluarPenugasan = true;
      }
      const nid = await writeActivity(null, d, req.user, { coordinator: ag.coordinator, heroes: ag.heroes }); await run("UPDATE fr_agendas SET status='Selesai', activity_id=?, updated_at=? WHERE id=?", nid, nowStr(), ag.id); return nid;
    }); const a = await load(id);
    await audit(req.user, 'TAMBAH', 'food rescue', a.code, `${a.location} · ${a.projects.map((p) => p.project_name).join(' + ')}${diluarPenugasan ? ' · pelapor di luar penugasan (dikonfirmasi ikut serta)' : ''}`, req.ip); res.status(201).json(a);
  });
  r.put('/fr/activities/:id', ADMIN, async (req, res) => {
    const cur = await q1('SELECT id,code FROM fr_activities WHERE id=?', req.params.id); if (!cur) throw new HttpError(404, 'Aktivitas tidak ditemukan');
    const d = await activityInput({ ...req.body, projects: (req.body.projects || []).map((p) => ({ ...p, keep: true })) }); await tx(() => writeActivity(cur.id, d, req.user));
    await audit(req.user, 'UBAH', 'food rescue', cur.code, d.location, req.ip); res.json(await load(cur.id));
  });
  r.delete('/fr/activities/:id', ADMIN, async (req, res) => {
    const cur = await q1('SELECT id,code,location FROM fr_activities WHERE id=?', req.params.id); if (!cur) throw new HttpError(404, 'Aktivitas tidak ditemukan');
    await tx(async () => { await run("UPDATE fr_agendas SET status='Direncanakan', activity_id=NULL WHERE activity_id=?", cur.id); await run('DELETE FROM fr_activities WHERE id=?', cur.id); }); /* agenda kembali menunggu laporan */ await audit(req.user, 'HAPUS', 'food rescue', cur.code, cur.location, req.ip); res.json({ ok: true });
  });
  return r;
};
module.exports.MAX_PHOTO = MAX_PHOTO;
module.exports.myAgendas = myAgendas;
module.exports.narasi = narasi;
