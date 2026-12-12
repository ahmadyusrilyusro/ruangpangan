'use strict';
/* Food Rescue: Aktivitas (laporan kegiatan), Riwayat, dan Pengaturan Donasi (project → bentuk donasi → varian + konversi).
   Nilai konversi (berat, rupiah, emisi) per satuan disalin (snapshot) ke tiap aktivitas, sehingga riwayat tidak berubah bila pengaturan diubah. */
const express = require('express');
const { q, q1, run, tx, onInit, nextCode, nowStr, todayStr, getSettings, setSetting, audit } = require('./db');
const { jam, assertPresensi, presensiRoster, hadirPresensi } = require('./jam');
const { mapsUrl, C, HttpError, bad, str, req: need, oneOf, num, dateOnly, r3, FILE_RE } = require('./logic');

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
  /* Food Drive: satu skema dipakai tiga jenis laporan (kind): rescue, terima, distribusi. Project punya program: rescue / drive. */
  "ALTER TABLE fr_projects ADD COLUMN IF NOT EXISTS program TEXT NOT NULL DEFAULT 'rescue'",
  "ALTER TABLE fr_agendas ADD COLUMN IF NOT EXISTS kind TEXT NOT NULL DEFAULT 'rescue'",
  "ALTER TABLE fr_agendas ADD COLUMN IF NOT EXISTS mode TEXT NOT NULL DEFAULT 'langsung'",
  "ALTER TABLE fr_activities ADD COLUMN IF NOT EXISTS kind TEXT NOT NULL DEFAULT 'rescue'",
  'ALTER TABLE fr_activities ALTER COLUMN photo_group DROP NOT NULL',
  'CREATE INDEX IF NOT EXISTS ix_fr_act_kind ON fr_activities(kind, act_date)',
  /* satuan per varian (mis. Nanas: pcs dan box), masing-masing dengan berat, rupiah, dan emisi per satuan */
  `CREATE TABLE IF NOT EXISTS fr_variant_units(id SERIAL PRIMARY KEY, variant_id INTEGER NOT NULL REFERENCES fr_variants(id), unit TEXT NOT NULL, kg_per_unit DOUBLE PRECISION, rupiah_per_unit DOUBLE PRECISION, co2e_per_unit DOUBLE PRECISION, active INTEGER NOT NULL DEFAULT 1, sort_no INTEGER NOT NULL DEFAULT 0, UNIQUE(variant_id, unit))`,
  'ALTER TABLE fr_projects ADD COLUMN IF NOT EXISTS deleted INTEGER NOT NULL DEFAULT 0',
  /* isi per satuan (mis. 1 box = 12 pcs), mitra penerima manfaat + tautan Google Maps pada agenda */
  'ALTER TABLE fr_variant_units ADD COLUMN IF NOT EXISTS pcs_per_unit DOUBLE PRECISION',
  'ALTER TABLE fr_act_lines ADD COLUMN IF NOT EXISTS pcs_per_unit DOUBLE PRECISION',
  'ALTER TABLE beneficiaries ADD COLUMN IF NOT EXISTS maps_url TEXT',
  'ALTER TABLE fr_agendas ADD COLUMN IF NOT EXISTS beneficiary_id INTEGER REFERENCES beneficiaries(id)',
  'ALTER TABLE fr_agendas ADD COLUMN IF NOT EXISTS maps_url TEXT',
  'ALTER TABLE fr_agendas ADD COLUMN IF NOT EXISTS lapor_tanpa_presensi INTEGER NOT NULL DEFAULT 0',
  'ALTER TABLE fr_agendas ADD COLUMN IF NOT EXISTS lapor_izin_alasan TEXT',
  'ALTER TABLE fr_agendas ADD COLUMN IF NOT EXISTS start_time TEXT',
  "ALTER TABLE fr_agendas ADD COLUMN IF NOT EXISTS panitia TEXT NOT NULL DEFAULT 'Lunik'",
  "ALTER TABLE fr_agendas ADD COLUMN IF NOT EXISTS jobs TEXT NOT NULL DEFAULT '{}'",
  /* Pilah (Food Drive – Terima): tiap baris terima dipisah Layak / Tidak Layak Konsumsi, masing-masing dengan tenggat distribusi; baris Distribusi memilih kondisi (grade) yang diambil */
  'ALTER TABLE fr_act_lines ADD COLUMN IF NOT EXISTS qty_layak DOUBLE PRECISION',
  'ALTER TABLE fr_act_lines ADD COLUMN IF NOT EXISTS qty_tidak DOUBLE PRECISION',
  'ALTER TABLE fr_act_lines ADD COLUMN IF NOT EXISTS deadline_layak TEXT',
  'ALTER TABLE fr_act_lines ADD COLUMN IF NOT EXISTS deadline_tidak TEXT',
  "ALTER TABLE fr_act_lines ADD COLUMN IF NOT EXISTS grade TEXT NOT NULL DEFAULT 'layak'",
  /* Distribusi: Lokasi Pembagian (Mitra Lokasi atau tulis singkat) dan Penerima Manfaat (Direktori atau tulis bebas) dipisah */
  'ALTER TABLE fr_agendas ADD COLUMN IF NOT EXISTS location_id INTEGER', 'ALTER TABLE fr_agendas ADD COLUMN IF NOT EXISTS location_text TEXT', 'ALTER TABLE fr_agendas ADD COLUMN IF NOT EXISTS ben_text TEXT',
  'ALTER TABLE fr_activities ADD COLUMN IF NOT EXISTS location_id INTEGER', 'ALTER TABLE fr_activities ADD COLUMN IF NOT EXISTS maps_url TEXT', 'ALTER TABLE fr_activities ADD COLUMN IF NOT EXISTS ben_text TEXT',
  `CREATE TABLE IF NOT EXISTS fr_grade_changes(id SERIAL PRIMARY KEY, variant_id INTEGER NOT NULL REFERENCES fr_variants(id), unit TEXT NOT NULL, qty DOUBLE PRECISION NOT NULL, reason TEXT NOT NULL, deadline TEXT NOT NULL, created_by INTEGER REFERENCES users(id), created_at TEXT NOT NULL)`, // Perbarui Kondisi: Layak → Tidak Layak (satu arah)
  'UPDATE fr_act_lines SET qty_layak=qty, qty_tidak=0 WHERE qty_layak IS NULL', // data lama: semua dianggap Layak Konsumsi, tanpa tenggat (idempoten)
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

onInit(() => tx(async () => { // project Food Drive awal (idempoten; penanda dicek di dalam tx)
  if ((await getSettings()).seed_fooddrive === '1') return;
  const t = nowStr(); const co2 = Number((await getSettings()).factor_co2e) || 0;
  const seed = [['Bread Drive x Holland Bakery', 'Holland Bakery', 'Roti', '🍞', [['Roti', 'pcs', 0.12, 13000, r3(0.12 * co2)]]], ['Fruit Drive x Sunpride', 'Sunpride', 'Buah', '🍍', [['Nanas HC10', 'pcs', null, null, null], ['Nanas HC15', 'pcs', null, null, null]]]];
  let n = 100;
  for (const [name, donor, form, emoji, vars] of seed) {
    const p = await run("INSERT INTO fr_projects(name,donor,form,emoji,program,sort_no,created_at,updated_at) VALUES(?,?,?,?,'drive',?,?,?) ON CONFLICT(name) DO NOTHING", name, donor, form, emoji, ++n, t, t);
    const pid = p.lastInsertRowid || (await q1('SELECT id FROM fr_projects WHERE name=?', name)).id; let v = 0;
    for (const [vn, unit, k, r, c] of vars) await run('INSERT INTO fr_variants(project_id,name,unit,kg_per_unit,rupiah_per_unit,co2e_per_unit,sort_no) VALUES(?,?,?,?,?,?,?) ON CONFLICT(project_id,name) DO NOTHING', pid, vn, unit, k, r, c, ++v);
  }
  await setSetting('seed_fooddrive', '1');
}));

onInit(() => tx(async () => { // project Food Back to Nature x Sunpride (donasi tidak layak konsumsi) + laporan lama yang hanya membagikan tidak layak (sekali jalan, idempoten)
  if ((await getSettings()).seed_backtonature === '1') return;
  const NAME = 'Food Back to Nature x Sunpride', FRUIT = 'Fruit Drive x Sunpride'; const fruit = await q1('SELECT id FROM fr_projects WHERE name=?', FRUIT);
  if (!fruit) return; // belum ada project Fruit Drive: tidak ada yang disalin, coba lagi pada start berikutnya
  const t = nowStr();
  await run("INSERT INTO fr_projects(name,donor,form,emoji,program,sort_no,created_at,updated_at) VALUES(?,'Sunpride','Buah','🌱','drive',102,?,?) ON CONFLICT(name) DO NOTHING", NAME, t, t);
  const pid = (await q1('SELECT id FROM fr_projects WHERE name=?', NAME)).id;
  await run('INSERT INTO fr_variants(project_id,name,unit,kg_per_unit,rupiah_per_unit,co2e_per_unit,sort_no) SELECT ?,name,unit,kg_per_unit,rupiah_per_unit,co2e_per_unit,sort_no FROM fr_variants WHERE project_id=? ON CONFLICT(project_id,name) DO NOTHING', pid, fruit.id);
  await run('INSERT INTO fr_variant_units(variant_id,unit,kg_per_unit,rupiah_per_unit,co2e_per_unit,active,sort_no,pcs_per_unit) SELECT nv.id,u.unit,u.kg_per_unit,u.rupiah_per_unit,u.co2e_per_unit,u.active,u.sort_no,u.pcs_per_unit FROM fr_variant_units u JOIN fr_variants ov ON ov.id=u.variant_id JOIN fr_variants nv ON nv.project_id=? AND nv.name=ov.name WHERE ov.project_id=? ON CONFLICT(variant_id,unit) DO NOTHING', pid, fruit.id);
  // laporan Distribusi lama yang seluruh barisnya Tidak Layak: nama project pada laporan menjadi Food Back to Nature (tautan varian/stok tidak diubah)
  await run("UPDATE fr_act_projects SET project_name=? WHERE project_name=? AND activity_id IN (SELECT id FROM fr_activities WHERE kind='distribusi') AND EXISTS (SELECT 1 FROM fr_act_lines l WHERE l.act_project_id=fr_act_projects.id) AND NOT EXISTS (SELECT 1 FROM fr_act_lines l WHERE l.act_project_id=fr_act_projects.id AND COALESCE(l.grade,'layak')<>'tidak')", NAME, FRUIT);
  await setSetting('seed_backtonature', '1');
}));

onInit(() => tx(async () => { // varian yang belum punya satuan: satuan awal diambil dari kolom varian (idempoten)
  await run('INSERT INTO fr_variant_units(variant_id,unit,kg_per_unit,rupiah_per_unit,co2e_per_unit,active,sort_no) SELECT v.id,v.unit,v.kg_per_unit,v.rupiah_per_unit,v.co2e_per_unit,v.active,1 FROM fr_variants v WHERE NOT EXISTS (SELECT 1 FROM fr_variant_units u WHERE u.variant_id=v.id)');
}));

/* ---------- pengaturan donasi ---------- */
const KINDS = ['rescue', 'terima', 'distribusi'];
const programOf = (kind) => (kind === 'terima' || kind === 'distribusi' ? 'drive' : 'rescue');
/* stok Food Drive per varian, satuan, dan kondisi (layak/tidak) = total Terima (hasil Pilah) − total Distribusi.
   Tenggat terdekat: tiap penerimaan punya tenggat sendiri; distribusi dianggap mengambil yang tenggatnya paling dekat (FEFO), sisanya yang tersisa. */
const GRADES = ['layak', 'tidak'];
const net = (x) => r3(x.in + x.mv_in - x.out - x.mv_out);
const GRADE_NAME = { layak: 'Layak Konsumsi', tidak: 'Tidak Layak Konsumsi' };
const sk = (variantId, unit, grade) => `${variantId}|${unit}|${grade}`;
async function stockMap() { // kunci: "varianId|satuan|kondisi"
  const m = new Map(); const get = (k) => { if (!m.has(k)) m.set(k, { in: 0, out: 0, mv_in: 0, mv_out: 0, last: null, lots: [] }); return m.get(k); };
  for (const r of await q("SELECT l.variant_id, l.unit, a.act_date, l.qty_layak, l.qty_tidak, l.deadline_layak, l.deadline_tidak FROM fr_act_lines l JOIN fr_act_projects ap ON ap.id=l.act_project_id JOIN fr_activities a ON a.id=ap.activity_id WHERE a.kind='terima' AND l.variant_id IS NOT NULL ORDER BY a.act_date, l.id")) {
    for (const g of GRADES) { const qty = r3(r['qty_' + g] || 0); if (!(qty > 0)) continue; const x = get(sk(r.variant_id, r.unit, g)); x.in = r3(x.in + qty); x.last = r.act_date; x.lots.push({ qty, dl: r['deadline_' + g] || null }); }
  }
  for (const r of await q("SELECT l.variant_id, l.unit, l.grade, SUM(l.qty) qty FROM fr_act_lines l JOIN fr_act_projects ap ON ap.id=l.act_project_id JOIN fr_activities a ON a.id=ap.activity_id WHERE a.kind='distribusi' AND l.variant_id IS NOT NULL GROUP BY l.variant_id, l.unit, l.grade")) get(sk(r.variant_id, r.unit, r.grade)).out = r3(r.qty);
  for (const r of await q('SELECT variant_id, unit, qty, deadline FROM fr_grade_changes ORDER BY id')) { // Perbarui Kondisi: keluar dari Layak, masuk ke Tidak Layak dengan tenggat baru
    const a = get(sk(r.variant_id, r.unit, 'layak')); a.mv_out = r3(a.mv_out + r.qty); const b = get(sk(r.variant_id, r.unit, 'tidak')); b.mv_in = r3(b.mv_in + r.qty); b.lots.push({ qty: r.qty, dl: r.deadline });
  }
  const today = todayStr();
  for (const x of m.values()) { // habiskan tenggat terdekat lebih dulu; tenggat terdekat dari sisa
    let out = r3(x.out + x.mv_out); x.lots.sort((a, b) => (a.dl || '9999').localeCompare(b.dl || '9999'));
    const left = []; for (const lot of x.lots) { const use = Math.min(lot.qty, out); out = r3(out - use); if (lot.qty - use > 0.0005) left.push(lot); }
    const dl = left.map((l) => l.dl).filter(Boolean).sort()[0] || null; x.deadline = dl; x.expired = !!dl && dl < today; x.days_left = dl ? Math.round((new Date(dl + 'T00:00:00Z') - new Date(today + 'T00:00:00Z')) / 86400000) : null; delete x.lots;
  }
  return m;
}
const stockOf = (m, variantId, unit, grade) => { // tanpa grade = jumlah semua kondisi
  const f = (g) => { const x = m.get(sk(variantId, unit, g)); return x ? net(x) : 0; };
  return grade ? f(grade) : r3(f('layak') + f('tidak'));
};
/* Food Back to Nature: donasi Tidak Layak Konsumsi yang diolah. Variannya diambil dari stok Tidak Layak project Food Drive lain dengan donatur sama (varian bernama sama); laporan memakai varian sumber itu sehingga stoknya berkurang. */
const isBtn = (p) => /back to nature/i.test(p.name || '');
const mapBtn = (ps) => ps.map((p) => { if (!isBtn(p)) return p; const src = ps.filter((s) => !isBtn(s) && s.donor === p.donor).flatMap((s) => s.variants);
  return { ...p, variants: p.variants.map((v) => { const sv = src.find((x) => x.name.toLowerCase() === v.name.toLowerCase()); return sv ? { ...sv, grades: ['tidak'] } : null; }).filter(Boolean) }; });
const mapIf = (kind, ps) => (kind === 'distribusi' ? mapBtn(ps) : ps);
async function projectsWithVariants(all, program, withStock) {
  const ps = await q(`SELECT * FROM fr_projects WHERE 1=1 ${all ? '' : 'AND active=1'} ${program ? 'AND program=?' : ''} ORDER BY sort_no, id`, ...(program ? [program] : []));
  const vs = await q(`SELECT * FROM fr_variants ${all ? '' : 'WHERE active=1'} ORDER BY sort_no, id`); const us = await q(`SELECT * FROM fr_variant_units ${all ? '' : 'WHERE active=1'} ORDER BY sort_no, id`); const sm = withStock ? await stockMap() : null;
  return ps.map((p) => ({ ...p, variants: vs.filter((v) => v.project_id === p.id).map((v) => {
    const units = us.filter((u) => u.variant_id === v.id).map((u) => ({ unit: u.unit, kg_per_unit: u.kg_per_unit, rupiah_per_unit: u.rupiah_per_unit, co2e_per_unit: u.co2e_per_unit, pcs_per_unit: u.pcs_per_unit, active: u.active, ...(sm ? { stock: stockOf(sm, v.id, u.unit), stock_layak: stockOf(sm, v.id, u.unit, 'layak'), stock_tidak: stockOf(sm, v.id, u.unit, 'tidak') } : {}) }));
    return { ...v, units, ...(units[0] ? { unit: units[0].unit, kg_per_unit: units[0].kg_per_unit, rupiah_per_unit: units[0].rupiah_per_unit, co2e_per_unit: units[0].co2e_per_unit } : {}) };
  }) }));
}
async function assertStock(keys) { // stok tidak boleh negatif setelah perubahan apa pun (dipanggil di dalam tx); keys = ["varianId|satuan", ...]
  const want = [...new Set(keys)]; if (!want.length) return; const m = await stockMap();
  for (const k of want) { const [id, unit, grade] = k.split('|'); const x = m.get(k); const left = x ? net(x) : 0; if (left < -0.0005) { const v = await q1('SELECT name FROM fr_variants WHERE id=?', id); throw bad(`Stok ${v.name} (${unit}, ${GRADE_NAME[grade]}) tidak mencukupi (kekurangan ${dec(-left)} ${unit})`); } }
}
const variantIdsOf = async (activityId) => (await q('SELECT l.variant_id, l.unit FROM fr_act_lines l JOIN fr_act_projects p ON p.id=l.act_project_id WHERE p.activity_id=? AND l.variant_id IS NOT NULL', activityId)).flatMap((x) => GRADES.map((g) => sk(x.variant_id, x.unit, g)));
function projectInput(b) {
  const name = need(b.name, 'Nama project', 120), donor = need(b.donor, 'Donatur', 120), form = need(b.form, 'Bentuk donasi', 60), emoji = str(b.emoji, 8) || '🍽️';
  if (!Array.isArray(b.variants) || !b.variants.length) throw bad('Minimal satu varian donasi');
  const seen = new Set();
  const variants = b.variants.map((v, i) => {
    const n = need(v.name, `Nama varian #${i + 1}`, 80); if (seen.has(n.toLowerCase())) throw bad(`Varian "${n}" ganda`); seen.add(n.toLowerCase());
    const raw = Array.isArray(v.units) && v.units.length ? v.units : [{ unit: v.unit, kg_per_unit: v.kg_per_unit, rupiah_per_unit: v.rupiah_per_unit, co2e_per_unit: v.co2e_per_unit }]; // bentuk lama: satu satuan
    const us = new Set();
    const units = raw.map((u) => { const un = oneOf(str(u.unit) || 'pcs', C.UNITS, `Satuan ${n}`); if (us.has(un)) throw bad(`Satuan ${un} pada varian "${n}" ganda`); us.add(un);
      return { unit: un, kg: num(u.kg_per_unit, `Berat per ${un} (${n})`, { allowNull: true }), rupiah: num(u.rupiah_per_unit, `Rupiah per ${un} (${n})`, { allowNull: true }), co2e: num(u.co2e_per_unit, `Emisi karbon per ${un} (${n})`, { allowNull: true }), pcs: un === 'pcs' ? null : num(u.pcs_per_unit, `Isi per ${un} dalam pcs (${n})`, { allowNull: true, gt: true }) }; });
    return { id: /^\d+$/.test(String(v.id || '')) ? Number(v.id) : null, name: n, units };
  });
  const program = oneOf(str(b.program) || 'rescue', ['rescue', 'drive'], 'Program');
  return { name, donor, form, emoji, program, active: b.active === false || b.active === 0 || b.active === '0' ? 0 : 1, variants };
}
async function saveProject(id, d) {
  return tx(async () => {
    const t = nowStr();
    if (await q1('SELECT 1 FROM fr_projects WHERE lower(name)=lower(?) AND id<>?', d.name, id || 0)) throw bad('Nama project sudah ada');
    if (id) await run('UPDATE fr_projects SET name=?,donor=?,form=?,emoji=?,program=?,active=?,updated_at=? WHERE id=?', d.name, d.donor, d.form, d.emoji, d.program, d.active, t, id);
    else id = (await run('INSERT INTO fr_projects(name,donor,form,emoji,program,active,sort_no,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?)', d.name, d.donor, d.form, d.emoji, d.program, d.active, (await q1('SELECT COALESCE(MAX(sort_no),0)+1 m FROM fr_projects')).m, t, t)).lastInsertRowid;
    const keep = []; const sm = await stockMap();
    for (const [i, v] of d.variants.entries()) {
      const cur = v.id ? await q1('SELECT id FROM fr_variants WHERE id=? AND project_id=?', v.id, id) : await q1('SELECT id FROM fr_variants WHERE project_id=? AND lower(name)=lower(?)', id, v.name);
      const u0 = v.units[0]; let vid;
      if (cur) { vid = cur.id; await run('UPDATE fr_variants SET name=?,unit=?,kg_per_unit=?,rupiah_per_unit=?,co2e_per_unit=?,active=1,sort_no=? WHERE id=?', v.name, u0.unit, u0.kg, u0.rupiah, u0.co2e, i + 1, vid); }
      else vid = (await run('INSERT INTO fr_variants(project_id,name,unit,kg_per_unit,rupiah_per_unit,co2e_per_unit,sort_no) VALUES(?,?,?,?,?,?,?)', id, v.name, u0.unit, u0.kg, u0.rupiah, u0.co2e, i + 1)).lastInsertRowid;
      keep.push(vid); const ukeep = [];
      for (const [j, u] of v.units.entries()) {
        const uc = await q1('SELECT id FROM fr_variant_units WHERE variant_id=? AND unit=?', vid, u.unit);
        if (uc) await run('UPDATE fr_variant_units SET kg_per_unit=?,rupiah_per_unit=?,co2e_per_unit=?,pcs_per_unit=?,active=1,sort_no=? WHERE id=?', u.kg, u.rupiah, u.co2e, u.pcs, j + 1, uc.id);
        else await run('INSERT INTO fr_variant_units(variant_id,unit,kg_per_unit,rupiah_per_unit,co2e_per_unit,pcs_per_unit,sort_no) VALUES(?,?,?,?,?,?,?)', vid, u.unit, u.kg, u.rupiah, u.co2e, u.pcs, j + 1);
        ukeep.push(u.unit);
      }
      for (const u of await q('SELECT unit FROM fr_variant_units WHERE variant_id=? AND active=1', vid)) if (!ukeep.includes(u.unit)) { // satuan yang dihapus: tidak boleh bila stoknya masih ada
        if (stockOf(sm, vid, u.unit) > 0.0005) throw bad(`Satuan ${u.unit} pada varian "${v.name}" tidak dapat dihapus: stok masih ${dec(stockOf(sm, vid, u.unit))}`);
        await run('UPDATE fr_variant_units SET active=0 WHERE variant_id=? AND unit=?', vid, u.unit);
      }
    }
    for (const old of await q('SELECT id,name FROM fr_variants WHERE project_id=? AND active=1', id)) if (!keep.includes(old.id)) { // varian yang dihapus dinonaktifkan (riwayat tetap utuh), kecuali stoknya masih ada
      for (const u of await q('SELECT unit FROM fr_variant_units WHERE variant_id=?', old.id)) if (stockOf(sm, old.id, u.unit) > 0.0005) throw bad(`Varian "${old.name}" tidak dapat dihapus: stok masih ada`);
      await run('UPDATE fr_variants SET active=0 WHERE id=?', old.id); await run('UPDATE fr_variant_units SET active=0 WHERE variant_id=?', old.id);
    }
    return id;
  });
}

/* ---------- aktivitas ---------- */
/* koordinator: hanya Struktur Organisasi Ruang Pangan terkini (Aksanara); Food Heroes: Aksanara dan Yayasan (anggota aktif) */
const people = async (withYayasan) => (await q(`SELECT DISTINCT name FROM org_members WHERE status='Aktif' AND ${withYayasan ? "(org='Yayasan' OR (org='Ruang Pangan' AND period LIKE 'Aksanara%'))" : "org='Ruang Pangan' AND period LIKE 'Aksanara%'"} ORDER BY name`)).map((x) => x.name);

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
async function activityInput(b, kind = 'rescue', fromPresensi = false) {
  const prog = kind === 'rescue' ? 'Food Rescue' : 'Food Drive';
  const act_date = dateOnly(b.act_date, 'Tanggal', true);
  let beneficiary_id = null, location, location_id = null, maps_url = null, ben_text = null;
  if (kind === 'terima') location = need(b.location, 'Lokasi penerimaan', 150);
  else if (kind === 'distribusi') { // Lokasi Pembagian: Mitra Lokasi (tautan Maps ikut lokasi) atau "Lainnya" tulis singkat; Penerima Manfaat: Direktori atau "Lainnya"
    if (b.location_id) { const x = await q1('SELECT id,name,maps_url FROM locations WHERE id=?', b.location_id); if (!x) throw bad('Lokasi pembagian tidak ditemukan di Direktori Mitra Lokasi'); location_id = x.id; location = x.name; maps_url = x.maps_url || null; }
    else { location = need(b.location, 'Lokasi pembagian (Lainnya)', 150); maps_url = mapsUrl(b.maps_url); }
    if (b.beneficiary_id) { const x = await q1('SELECT id FROM beneficiaries WHERE id=?', b.beneficiary_id); if (!x) throw bad('Penerima manfaat tidak ditemukan di Direktori Mitra Penerima Manfaat'); beneficiary_id = x.id; }
    else ben_text = need(b.ben_text, 'Penerima manfaat (Lainnya)', 150);
  }
  else if (b.beneficiary_id) { const x = await q1('SELECT id,name FROM beneficiaries WHERE id=?', b.beneficiary_id); if (!x) throw bad('Lokasi pembagian tidak ditemukan di Direktori Mitra Penerima Manfaat'); beneficiary_id = x.id; location = x.name; }
  else location = need(b.location, 'Lokasi pembagian (Lainnya)', 150);
  if (!Array.isArray(b.projects) || !b.projects.length) throw bad(`Minimal satu project ${prog}`);
  if (b.projects.length > 2) throw bad(`Satu aktivitas maksimal dua project ${prog}`);
  const projects = []; const usedP = new Set();
  for (const [i, bp] of b.projects.entries()) {
    const p = await q1('SELECT * FROM fr_projects WHERE id=?', bp.project_id); if (!p || (!p.active && !bp.keep) || p.program !== programOf(kind)) throw bad(`Project #${i + 1} tidak valid untuk ${prog}`);
    if (usedP.has(p.id)) throw bad('Project yang sama tidak boleh dipilih dua kali'); usedP.add(p.id);
    if (!Array.isArray(bp.lines) || !bp.lines.length) throw bad(`Minimal satu varian donasi untuk ${p.name}`);
    const usedV = new Set(); let tk = 0, tc = 0, tr = 0; const lines = [];
    for (const l of bp.lines) {
      const btn = kind === 'distribusi' && isBtn(p); const v = btn ? await q1("SELECT v.* FROM fr_variants v JOIN fr_projects sp ON sp.id=v.project_id WHERE v.id=? AND sp.program='drive' AND sp.donor=? AND sp.id<>? AND sp.name NOT ILIKE '%back to nature%'", l.variant_id, p.donor, p.id) : await q1('SELECT * FROM fr_variants WHERE id=? AND project_id=?', l.variant_id, p.id); if (!v || (!v.active && !bp.keep)) throw bad(`Varian tidak valid untuk ${p.name}`);
      const us = await q('SELECT * FROM fr_variant_units WHERE variant_id=? ORDER BY sort_no, id', v.id); const un = str(l.unit) || (us.find((x) => x.active) || {}).unit;
      const u = us.find((x) => x.unit === un && (x.active || bp.keep)); if (!u) throw bad(`Satuan ${un || ''} tidak tersedia untuk ${v.name}`);
      const dk = v.id + '|' + u.unit + '|' + (kind === 'distribusi' ? str(l.grade) || 'layak' : ''); if (usedV.has(dk)) throw bad(`Varian ${v.name} (${u.unit}) dipilih dua kali`); usedV.add(dk);
      if (kind !== 'terima' && (!(u.kg_per_unit > 0) || !(u.rupiah_per_unit > 0))) throw bad(`Konversi berat dan rupiah varian ${v.name} (${u.unit}) belum diatur. Hubungi admin: Pengaturan › Pengaturan Donasi`);
      const qty = num(l.qty, `Jumlah porsi ${v.name}`, { gt: true }); const k = qty * (u.kg_per_unit || 0), r = qty * (u.rupiah_per_unit || 0), c = qty * (u.co2e_per_unit || 0);
      let grade = 'layak', ql = qty, qt = 0, dl = null, dt = null;
      if (kind === 'terima') { // Pilah wajib sekaligus: Layak + Tidak Layak = jumlah diterima; tenggat distribusi wajib untuk tiap kondisi yang ada isinya
        ql = num(l.qty_layak, `Jumlah Layak Konsumsi ${v.name}`); qt = num(l.qty_tidak, `Jumlah Tidak Layak Konsumsi ${v.name}`);
        if (Math.abs(ql + qt - qty) > 0.0005) throw bad(`Pilah ${v.name} (${u.unit}): Layak (${dec(ql)}) + Tidak Layak (${dec(qt)}) harus sama dengan jumlah diterima (${dec(qty)})`);
        const dd = (val, label) => { const d0 = dateOnly(val, `Tenggat distribusi ${label} ${v.name}`, true); if (d0 < act_date) throw bad(`Tenggat distribusi ${label} ${v.name} tidak boleh sebelum tanggal penerimaan`); return d0; };
        if (ql > 0) dl = dd(l.deadline_layak, 'Layak Konsumsi'); if (qt > 0) dt = dd(l.deadline_tidak, 'Tidak Layak Konsumsi');
      } else if (kind === 'distribusi') { grade = oneOf(str(l.grade) || 'layak', GRADES, 'Kondisi makanan'); if (btn && grade !== 'tidak') throw bad(`${p.name} hanya memakai stok Tidak Layak Konsumsi`); }
      tk += k; tc += c; tr += r; lines.push({ variant_id: v.id, variant_name: v.name, unit: u.unit, qty, grade, ql, qt, dl, dt, ppu: u.pcs_per_unit || null, kgu: u.kg_per_unit || 0, rpu: u.rupiah_per_unit || 0, cu: u.co2e_per_unit || 0, kg: r3(k), co2e: r3(c), rupiah: Math.round(r) });
    }
    const ppl = kind === 'terima' ? 0 : Number(bp.people); if (kind !== 'terima' && (!Number.isInteger(ppl) || ppl < 1)) throw bad(`Jumlah penerima manfaat ${p.name} harus bilangan bulat minimal 1`);
    projects.push({ p, people: ppl, lines, kg: r3(tk), co2e: r3(tc), rupiah: Math.round(tr) });
  }
  if (kind === 'distribusi' && new Set(projects.flatMap((x) => x.lines.map((l) => l.grade))).size > 1) throw bad('Donasi layak konsumsi dan tidak layak konsumsi harus dilaporkan terpisah: buat satu laporan untuk yang layak dan satu laporan lagi untuk yang tidak layak');
  const coordinator = need(b.coordinator, 'Koordinator', 100); if (!fromPresensi && !(await people(false)).includes(coordinator)) throw bad('Koordinator harus anggota aktif Struktur Organisasi Ruang Pangan terkini');
  const vols = fromPresensi ? [...new Set(b.volunteers || [])].filter((n) => n !== coordinator) : pick(b.volunteers, await people(true), 'Food Heroes', { min: 1 }); const collab = pick(b.collab, await collabs(), 'Kolaborator');
  const ph = (v, label) => { const f = str(v, 80); if (!FILE_RE.test(f) || /\.pdf$/.test(f)) throw bad(`${label} wajib diunggah (1 foto)`); return f; };
  return { kind, act_date, beneficiary_id, location, location_id, maps_url, ben_text, projects, coordinator, vols, collab, photo_receive: ph(b.photo_receive, kind === 'distribusi' ? 'Foto bersama penerima manfaat' : 'Foto saat penerimaan'), photo_group: kind === 'rescue' ? ph(b.photo_group, 'Foto bersama penerima manfaat') : null }; // Distribusi: satu foto saja (bersama penerima manfaat)
}
async function writeActivity(id, d, user, assigned) {
  const t = nowStr();
  if (id) { await run('UPDATE fr_activities SET act_date=?,beneficiary_id=?,location=?,location_id=?,maps_url=?,ben_text=?,photo_receive=?,photo_group=?,coordinator=?,volunteers=?,collab=?,updated_at=? WHERE id=?', d.act_date, d.beneficiary_id, d.location, d.location_id, d.maps_url, d.ben_text, d.photo_receive, d.photo_group, d.coordinator, JSON.stringify(d.vols), JSON.stringify(d.collab), t, id); await run('DELETE FROM fr_act_projects WHERE activity_id=?', id); }
  else id = (await run('INSERT INTO fr_activities(code,act_date,beneficiary_id,location,location_id,maps_url,ben_text,photo_receive,photo_group,coordinator,volunteers,collab,assigned_coordinator,assigned_heroes,kind,created_by,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)', await nextCode({ rescue: 'FRA', terima: 'FDT', distribusi: 'FDD' }[d.kind], d.act_date.slice(0, 4)), d.act_date, d.beneficiary_id, d.location, d.location_id, d.maps_url, d.ben_text, d.photo_receive, d.photo_group, d.coordinator, JSON.stringify(d.vols), JSON.stringify(d.collab), assigned.coordinator, assigned.heroes, d.kind, user.id, t, t)).lastInsertRowid;
  for (const [i, x] of d.projects.entries()) {
    const ap = (await run('INSERT INTO fr_act_projects(activity_id,seq,project_id,project_name,donor,form,emoji,people,kg,co2e,rupiah) VALUES(?,?,?,?,?,?,?,?,?,?,?)', id, i + 1, x.p.id, x.p.name, x.p.donor, x.p.form, x.p.emoji, x.people, x.kg, x.co2e, x.rupiah)).lastInsertRowid;
    for (const l of x.lines) await run('INSERT INTO fr_act_lines(act_project_id,variant_id,variant_name,unit,qty,pcs_per_unit,kg_per_unit,rupiah_per_unit,co2e_per_unit,kg,co2e,rupiah,grade,qty_layak,qty_tidak,deadline_layak,deadline_tidak) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)', ap, l.variant_id, l.variant_name, l.unit, l.qty, l.ppu, l.kgu, l.rpu, l.cu, l.kg, l.co2e, l.rupiah, l.grade, l.ql, l.qt, l.dl, l.dt);
  }
  await syncParticipants(id);
  return id;
}

/* ---------- narasi laporan WhatsApp ---------- */
const tglS = (s) => (s ? s.split('-').reverse().join('/') : '-');
const pcsOf = (l) => (l.pcs_per_unit > 0 && l.unit !== 'pcs' ? ` (${dec(l.qty * l.pcs_per_unit)} pcs)` : ''); // mis. "10 box (120 pcs)"
function portions(lines) { const m = new Map(); for (const l of lines) { const x = m.get(l.unit) || { n: 0, p: 0 }; x.n += l.qty; x.p += l.qty * (l.pcs_per_unit > 0 && l.unit !== 'pcs' ? l.pcs_per_unit : 0); m.set(l.unit, x); } return [...m].map(([u, x]) => `${dec(x.n)} ${u}${x.p ? ` (${dec(x.p)} pcs)` : ''}`).join(' + '); }
function narasi(a) { // judul bagian dibungkus *…* agar tebal di WhatsApp
  const P = a.projects; const emoji = [...new Set(P.map((p) => p.emoji))].join(''); const kind = a.kind || 'rescue';
  const btn = kind === 'distribusi' && P.length > 0 && P.every((p) => /back to nature/i.test(p.project_name)); // Food Back to Nature: donasi tidak layak konsumsi yang diolah
  const title = btn ? 'LAPORAN FOOD BACK TO NATURE' : { rescue: 'LAPORAN FOOD RESCUE', terima: 'LAPORAN FOOD DRIVE: TERIMA DAN PILAH', distribusi: 'LAPORAN FOOD DRIVE: DISTRIBUSI' }[kind];
  const L = [`📢 ${title} ${emoji}`, `*${P.map((p) => p.project_name).join(' + ')}*`, '', '*Detail Kegiatan*', `1. Hari, Tanggal: ${tgl(a.act_date)}`, `2. ${kind === 'terima' ? 'Lokasi Penerimaan' : 'Lokasi Pembagian'}: ${a.location}`];
  const x = kind === 'distribusi' ? 2 : 0; if (x) L.push(`3. Google Maps: ${a.maps_url || '-'}`, `4. Penerima Manfaat: ${a.penerima || '-'}`);
  if (P.length === 1) L.push(`${3 + x}. Bentuk Donasi: ${P[0].form}`, `${4 + x}. Donatur: ${P[0].donor}`);
  else P.forEach((p, i) => L.push(`${3 + x + i * 2}. Bentuk Donasi ${i + 1}: ${p.form}`, `${4 + x + i * 2}. Donatur ${i + 1}: ${p.donor}`));
  L.push(`${L.length - 3}. Kolaborator: ${a.collab && a.collab.length ? a.collab.join(', ') : '-'}`, '');
  const porsi = (p) => { const o = [`1. Jumlah Porsi${btn ? ' Diolah' : ''}: ${portions(p.lines)}`]; if (p.lines.length > 1 || p.lines.some((l) => l.grade === 'tidak')) p.lines.forEach((l) => o.push(`    - ${l.variant_name}: ${dec(l.qty)} ${l.unit}${pcsOf(l)}${kind === 'distribusi' ? ` (${GRADE_NAME[l.grade] || GRADE_NAME.layak})` : ''}`)); return o; };
  const pilah = (p) => ['*Hasil Pilah:*', ...p.lines.flatMap((l) => [`- ${l.variant_name} (${l.unit}) diterima ${dec(l.qty)}`, `    Layak Konsumsi: ${dec(l.qty_layak ?? l.qty)}${l.deadline_layak ? ` · distribusi paling lambat ${tglS(l.deadline_layak)}` : ''}`, `    Tidak Layak Konsumsi: ${dec(l.qty_tidak || 0)}${l.deadline_tidak ? ` · distribusi paling lambat ${tglS(l.deadline_tidak)}` : ''}`])];
  const gr = (p) => (kind === 'distribusi' && !btn ? ['layak', 'tidak'].map((g) => { const ls = p.lines.filter((l) => (l.grade || 'layak') === g); return `    ${GRADE_NAME[g]}: ${ls.length ? portions(ls) : '0'}`; }) : []);
  const impact = (p) => [...porsi(p), ...gr(p), `2. Jumlah Penerima Manfaat: ${dot(p.people)} orang`, `3. Estimasi Berat Donasi: ${kg(p.kg)}`, `4. Estimasi Pencegahan Emisi Co2: ${dec(p.co2e)} kg CO2e`, `5. Estimasi Penyetaraan Rupiah: ${rp(p.rupiah)}`];
  if (kind === 'terima') { // laporan penerimaan: hanya donasi yang diterima (tanpa penerima manfaat dan keluasan dampak)
    L.push('*Detail Donasi:*');
    if (P.length === 1) L.push(...porsi(P[0]), '', ...pilah(P[0])); else P.forEach((p, i) => L.push(...(i ? [''] : []), `Project ${i + 1}: ${p.project_name}`, ...porsi(p), '', ...pilah(p)));
  } else {
    L.push('*Keluasan Dampak:*');
    if (P.length === 1) L.push(...impact(P[0]));
    else { L.push(`Total: ${dot(P.reduce((s, p) => s + p.people, 0))} penerima manfaat · ${kg(P.reduce((s, p) => s + p.kg, 0))} · ${dec(P.reduce((s, p) => s + p.co2e, 0))} kg CO2e · ${rp(P.reduce((s, p) => s + p.rupiah, 0))}`); P.forEach((p, i) => { L.push('', `Project ${i + 1}: ${p.project_name}`, ...impact(p)); }); }
  }
  const thanks = a.volunteers.filter((v) => v !== a.coordinator); // koordinator tidak diulang di daftar terima kasih
  L.push('', '*Terima kasih kepada :*', ...(thanks.length ? thanks.map((n, i) => `${i + 1}. ${n}`) : ['-']), '', '*Dilaporkan dan Dikoordinasikan oleh*', a.coordinator);
  return L.join('\n');
}

/* kode aktivitas di semua menu sama dengan Presensi: memakai kode agenda (FRG/FDG) bila laporan berasal dari agenda */
async function useAgendaCode(rows) {
  const ids = rows.map((r) => r.id).filter(Boolean); if (!ids.length) return;
  const m = new Map(); for (const g of await q(`SELECT activity_id,code FROM fr_agendas WHERE activity_id IN (${ids.map(() => '?').join(',')}) ORDER BY id DESC`, ...ids)) m.set(g.activity_id, g.code);
  for (const r of rows) if (m.has(r.id)) { r.report_code = r.code; r.code = m.get(r.id); }
}

async function load(id) {
  const a = await q1('SELECT a.*, u.name AS created_by_name FROM fr_activities a LEFT JOIN users u ON u.id=a.created_by WHERE a.id=?', id); if (!a) throw new HttpError(404, 'Aktivitas tidak ditemukan');
  const ps = await q('SELECT * FROM fr_act_projects WHERE activity_id=? ORDER BY seq', id); const ls = ps.length ? await q(`SELECT * FROM fr_act_lines WHERE act_project_id IN (${ps.map(() => '?').join(',')}) ORDER BY id`, ...ps.map((p) => p.id)) : [];
  await useAgendaCode([a]);
  a.volunteers = JSON.parse(a.volunteers || '[]'); a.collab = JSON.parse(a.collab || '[]');
  a.penerima = a.ben_text || (a.beneficiary_id ? (await q1('SELECT name FROM beneficiaries WHERE id=?', a.beneficiary_id))?.name : null) || null;
  const agj = await q1('SELECT id,start_time,lapor_tanpa_presensi,lapor_izin_alasan FROM fr_agendas WHERE activity_id=?', id); a.agenda_id = agj ? agj.id : null; a.tanpa_presensi = agj && agj.lapor_tanpa_presensi ? agj.lapor_izin_alasan || 'izin admin' : null; a.start_time = agj ? agj.start_time : null;
  const part = await q('SELECT name,assigned_role,actual_role FROM fr_participants WHERE activity_id=? ORDER BY id', id);
  a.penugasan = { koordinator: a.assigned_coordinator || a.coordinator, heroes: a.assigned_heroes ? JSON.parse(a.assigned_heroes) : a.volunteers };
  a.kehadiran = { hadir: part.filter((x) => x.assigned_role && x.actual_role).map((x) => x.name), tidak_hadir: part.filter((x) => x.assigned_role && !x.actual_role).map((x) => x.name), pengganti: part.filter((x) => !x.assigned_role && x.actual_role).map((x) => x.name) };
  delete a.assigned_coordinator; delete a.assigned_heroes; a.projects = ps.map((p) => ({ ...p, lines: ls.filter((l) => l.act_project_id === p.id) }));
  a.totals = { people: a.projects.reduce((s, p) => s + p.people, 0), kg: r3(a.projects.reduce((s, p) => s + p.kg, 0)), co2e: r3(a.projects.reduce((s, p) => s + p.co2e, 0)), rupiah: a.projects.reduce((s, p) => s + p.rupiah, 0) };
  a.narasi = narasi(a); return a;
}

const AKSES = require('./akses');
const PNT = require('./panitia');
/* Menambah aktivitas: administrator atau nama yang diberi akses pada menu (Pengaturan > Otorisasi Menu). Mengubah/menghapus: administrator saja. */
const menuOf = (kind) => (kind === 'terima' || kind === 'distribusi' ? kind : 'foodrescue'); // kunci menu otorisasi
const ADD_AG = AKSES.ADD((req) => menuOf(req.body?.kind));
/* Perbarui Kondisi: Administrator, nama di Otorisasi Menu, VP Social Impact, dan Team Leader Food Rescue and Food Drive (Struktur Organisasi Ruang Pangan Aksanara, tertaut lewat nama/Nomor ID) */
async function canGrade(user) {
  if (await AKSES.canAdd(user, 'kondisi')) return true; const al = await aliases(user); // admin atau nama yang diberi akses di Pengaturan › Otorisasi Menu
  return (await q("SELECT name FROM org_members WHERE org='Ruang Pangan' AND period LIKE 'Aksanara%' AND status='Aktif' AND ((position='Vice President' AND division='Social Impact') OR (position='Team Leader' AND team='Food Rescue and Food Drive'))")).some((x) => al.has(x.name));
}
const MANAGE = (req, res, next) => (req.user.role === 'admin' ? next() : res.status(403).json({ error: 'Hanya administrator yang dapat mengubah atau menghapus aktivitas' }));
/* nama-nama yang menunjuk pengguna ini: nama akun + nama di Struktur Organisasi yang tertaut ke Nomor ID-nya */
async function aliases(user) { const set = new Set([user.name]); if (user.member_no) for (const r of await q('SELECT name FROM org_members WHERE member_no=?', user.member_no)) set.add(r.name); return set; }
const assignedTo = (ag, al) => al.has(ag.coordinator) || ag.heroes.some((h) => al.has(h));
const parseAg = (x) => ({ ...x, jobs: JSON.parse(x.jobs || '{}'), heroes: JSON.parse(x.heroes || '[]') });
/* aktivitas terbuka (belum dilaporkan) yang menugaskan pengguna ini: untuk notifikasi akun */
async function myAgendas(user) {
  const al = await aliases(user);
  return (await q('SELECT g.id,g.kind,g.agenda_date,g.coordinator,g.heroes,p.name project_name FROM fr_agendas g JOIN fr_projects p ON p.id=g.project_id WHERE g.status=? AND g.mode=? ORDER BY g.agenda_date, g.id', 'Direncanakan', 'langsung')).map(parseAg).filter((g) => assignedTo(g, al))
    .map((g) => ({ id: g.id, kind: g.kind, agenda_date: g.agenda_date, project_name: g.project_name, role: al.has(g.coordinator) ? 'Koordinator' : 'Food Hero' }));
}

module.exports = function foodRescueRouter({ WRITE, ADMIN, idem }) {
  const r = express.Router();
  r.get('/fr/config', async (req, res) => { const kind = KINDS.includes(req.query.kind) ? req.query.kind : 'rescue'; res.json({ can_manage: req.user.role === 'admin', can_add: await AKSES.canAdd(req.user, menuOf(req.query.kind)), projects: mapIf(kind, await projectsWithVariants(false, programOf(kind), kind === 'distribusi')), heroes: await people(true), koordinator: await people(false), kolaborator: await collabs(), units: C.UNITS, locations: kind === 'distribusi' ? await q("SELECT id,name,city,maps_url FROM locations WHERE status='Aktif' ORDER BY (name='Kesekretariatan Ruang Pangan') DESC, name") : [], beneficiaries: kind === 'terima' ? [] : await q("SELECT id,name,city,maps_url FROM beneficiaries WHERE status='Aktif' ORDER BY name") }); });
  r.get('/fr/projects', ADMIN, async (req, res) => res.json({ projects: mapIf(req.query.kind, await projectsWithVariants(true, KINDS.includes(req.query.kind) ? programOf(req.query.kind) : null, req.query.kind === 'distribusi')), units: C.UNITS }));
  r.post('/fr/projects', ADMIN, async (req, res) => { const d = projectInput(req.body); const id = await saveProject(null, d); await audit(req.user, 'TAMBAH', 'pengaturan donasi', id, d.name, req.ip); res.status(201).json({ id }); });
  r.put('/fr/projects/:id', ADMIN, async (req, res) => {
    const cur = await q1('SELECT id FROM fr_projects WHERE id=?', req.params.id); if (!cur) throw new HttpError(404, 'Project tidak ditemukan');
    const d = projectInput(req.body); await saveProject(cur.id, d); await audit(req.user, 'UBAH', 'pengaturan donasi', cur.id, d.name, req.ip); res.json({ id: cur.id });
  });
  const agRow = parseAg;
  const fillMaps = async (d) => { if (d.kind === 'rescue' && d.beneficiary_id && d.maps_url) await run('UPDATE beneficiaries SET maps_url=? WHERE id=? AND (maps_url IS NULL OR maps_url=?)', d.maps_url, d.beneficiary_id, ''); }; // tautan yang diisi di agenda ikut masuk ke Mitra Penerima Manfaat bila mitra itu belum punya
  const agSel = 'SELECT g.*, p.name project_name, p.emoji, b.name beneficiary_name, COALESCE(l.name, g.location_text) lokasi, COALESCE(b.name, g.ben_text) penerima, CASE WHEN g.location_id IS NOT NULL OR g.location_text IS NOT NULL THEN COALESCE(g.maps_url, l.maps_url) ELSE COALESCE(g.maps_url, b.maps_url) END maps_link FROM fr_agendas g JOIN fr_projects p ON p.id=g.project_id LEFT JOIN beneficiaries b ON b.id=g.beneficiary_id LEFT JOIN locations l ON l.id=g.location_id';
  async function agInput(b, kind, strict = false) {
    const p = await q1('SELECT id FROM fr_projects WHERE id=? AND active=1 AND program=?', b.project_id, programOf(kind)); if (!p) throw bad(`Pilih project ${kind === 'rescue' ? 'Food Rescue' : 'Food Drive'}`);
    const coordinator = need(b.coordinator, 'Koordinator', 100); if (!(await people(false)).includes(coordinator)) throw bad('Koordinator harus anggota aktif Struktur Organisasi Ruang Pangan terkini');
    let beneficiary_id = null; if (kind !== 'terima' && b.beneficiary_id) { const x = await q1('SELECT id FROM beneficiaries WHERE id=?', b.beneficiary_id); if (!x) throw bad('Mitra penerima manfaat tidak ditemukan'); beneficiary_id = x.id; }
    let maps_url = kind === 'terima' ? null : mapsUrl(b.maps_url), location_id = null, location_text = null, ben_text = null;
    if (kind === 'distribusi') { // Lokasi Pembagian (Mitra Lokasi atau tulis singkat + Maps) dan Penerima Manfaat (Direktori atau tulis bebas); keduanya boleh dikosongkan di agenda, wajib saat laporan
      if (b.location_id) { if (!(await q1('SELECT 1 x FROM locations WHERE id=?', b.location_id))) throw bad('Lokasi pembagian tidak ditemukan'); location_id = Number(b.location_id); maps_url = null; } else location_text = str(b.location_text, 150) || null;
      if (!location_text) maps_url = null; if (beneficiary_id == null) ben_text = str(b.ben_text, 150) || null;
    }
    const heroes = pick(b.heroes, await people(true), 'Anggota', { min: 1 });
    return { ...PNT.crew(b, heroes), kind, start: jam(b.start_time, strict), beneficiary_id, location_id, location_text, ben_text, maps_url, mode: oneOf(str(b.mode) || 'langsung', ['langsung', 'konfirmatif'], 'Jenis penugasan'), date: dateOnly(b.agenda_date, 'Tanggal agenda', true), project_id: p.id, coordinator, heroes };
  }
  r.get('/fr/agendas', async (req, res) => {
    const st = req.query.status === 'Selesai' ? 'Selesai' : 'Direncanakan'; const al = await aliases(req.user); const kind = req.query.kind === 'all' ? null : KINDS.includes(req.query.kind) ? req.query.kind : 'rescue'; // 'all' = semua jenis (untuk Homepage)
    const rows = (await q(`${agSel} WHERE g.status=? ${kind ? 'AND g.kind=?' : ''} ORDER BY g.agenda_date ${st === 'Selesai' ? 'DESC' : ''}, g.id`, st, ...(kind ? [kind] : []))).map(agRow).map((g) => { const mine = assignedTo(g, al); return { ...g, mine, need_confirm: !mine && req.user.role !== 'admin' }; });
    res.json({ rows: await require('./konfirmasi').attach('fr', rows, req.user), can_manage: req.user.role === 'admin', can_add: await AKSES.canAdd(req.user, menuOf(kind)) });
  });
  r.post('/fr/agendas', ADD_AG, idem, async (req, res) => {
    const kind = oneOf(str(req.body.kind) || 'rescue', KINDS, 'Jenis aktivitas'); const d = await agInput(req.body, kind, true); const t = nowStr();
    if (d.date < todayStr() && req.user.role !== 'admin') throw new HttpError(403, 'Aktivitas dengan tanggal yang sudah lewat (backdate) hanya dapat ditambahkan admin');
    const id = (await run('INSERT INTO fr_agendas(code,agenda_date,start_time,project_id,coordinator,heroes,kind,mode,beneficiary_id,maps_url,location_id,location_text,ben_text,panitia,jobs,created_by,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)', await nextCode({ rescue: 'FRG', terima: 'FDG-T', distribusi: 'FDG-D' }[kind], d.date.slice(0, 4)), d.date, d.start, d.project_id, d.coordinator, JSON.stringify(d.heroes), kind, d.mode, d.beneficiary_id, d.maps_url, d.location_id, d.location_text, d.ben_text, d.panitia, d.jobs, req.user.id, t, t)).lastInsertRowid;
    await fillMaps(d);
    if (d.mode === 'konfirmatif') { const pn = await q1('SELECT name FROM fr_projects WHERE id=?', d.project_id); await require('./push').notifyAksanara({ title: 'Konfirmasi kehadiran', body: `Food Drive – Distribusi · ${pn.name} · ${d.date.split('-').reverse().join('/')}. Hadir atau tidak?`, url: '/#/distribusi', tag: 'fr-' + id }); }
    await audit(req.user, 'TAMBAH', 'agenda food rescue', id, `${d.date} · ${d.coordinator}`, req.ip); res.status(201).json(agRow(await q1(`${agSel} WHERE g.id=?`, id)));
  });
  r.put('/fr/agendas/:id', MANAGE, async (req, res) => {
    const cur = await q1('SELECT id,status,kind FROM fr_agendas WHERE id=?', req.params.id); if (!cur) throw new HttpError(404, 'Agenda tidak ditemukan'); if (cur.status !== 'Direncanakan') throw bad('Agenda yang sudah dilaporkan tidak dapat diubah');
    const d = await agInput(req.body, cur.kind); await run('UPDATE fr_agendas SET mode=?,agenda_date=?,start_time=COALESCE(?,start_time),project_id=?,coordinator=?,heroes=?,beneficiary_id=?,maps_url=?,location_id=?,location_text=?,ben_text=?,panitia=?,jobs=?,updated_at=? WHERE id=?', d.mode, d.date, d.start, d.project_id, d.coordinator, JSON.stringify(d.heroes), d.beneficiary_id, d.maps_url, d.location_id, d.location_text, d.ben_text, d.panitia, d.jobs, nowStr(), cur.id); await fillMaps(d);
    await audit(req.user, 'UBAH', 'agenda food rescue', cur.id, `${d.date} · ${d.coordinator}`, req.ip); res.json(agRow(await q1(`${agSel} WHERE g.id=?`, cur.id)));
  });
  r.delete('/fr/agendas/:id', MANAGE, async (req, res) => {
    const cur = await q1('SELECT id,status FROM fr_agendas WHERE id=?', req.params.id); if (!cur) throw new HttpError(404, 'Agenda tidak ditemukan'); if (cur.status !== 'Direncanakan') throw bad('Agenda yang sudah dilaporkan tidak dapat dihapus');
    await run('DELETE FROM fr_agendas WHERE id=?', cur.id); await audit(req.user, 'HAPUS', 'agenda food rescue', cur.id, null, req.ip); res.json({ ok: true });
  });
  r.get('/fr/activities', async (req, res) => {
    const kind = KINDS.includes(req.query.kind) ? req.query.kind : 'rescue'; let w = 'WHERE x.kind=?'; const a = [kind];
    if (req.query.q) { const l = '%' + String(req.query.q).replace(/[\\%_]/g, (m) => '\\' + m) + '%'; w += " AND (x.location LIKE ? ESCAPE '\\' OR x.coordinator LIKE ? ESCAPE '\\' OR x.code LIKE ? ESCAPE '\\' OR EXISTS(SELECT 1 FROM fr_act_projects p WHERE p.activity_id=x.id AND p.project_name LIKE ? ESCAPE '\\'))"; a.push(l, l, l, l); }
    if (/^\d{4}-\d{2}-\d{2}$/.test(req.query.from || '')) { w += ' AND x.act_date>=?'; a.push(req.query.from); }
    if (/^\d{4}-\d{2}-\d{2}$/.test(req.query.to || '')) { w += ' AND x.act_date<=?'; a.push(req.query.to); }
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 10)); const p = Math.max(1, parseInt(req.query.page, 10) || 1);
    const total = (await q1(`SELECT COUNT(*) c FROM fr_activities x ${w}`, ...a)).c;
    const rows = await q(`SELECT x.id,x.code,x.act_date,x.location,x.coordinator,x.kind,
      (SELECT string_agg(l.variant_name || ' ' || CAST(l.qty_layak AS TEXT) || ' ' || l.unit, ', ' ORDER BY l.id) FROM fr_act_lines l JOIN fr_act_projects ap ON ap.id=l.act_project_id WHERE ap.activity_id=x.id AND l.qty_layak>0) terima_layak,
      (SELECT string_agg(l.variant_name || ' ' || CAST(l.qty_tidak AS TEXT) || ' ' || l.unit, ', ' ORDER BY l.id) FROM fr_act_lines l JOIN fr_act_projects ap ON ap.id=l.act_project_id WHERE ap.activity_id=x.id AND l.qty_tidak>0) terima_tidak, COALESCE(x.ben_text,(SELECT b.name FROM beneficiaries b WHERE b.id=x.beneficiary_id)) penerima,
      (SELECT string_agg(l.variant_name || ' ' || CAST(l.qty AS TEXT) || ' ' || l.unit, ', ' ORDER BY l.id) FROM fr_act_lines l JOIN fr_act_projects ap ON ap.id=l.act_project_id WHERE ap.activity_id=x.id AND l.grade='layak') porsi_layak,
      (SELECT string_agg(l.variant_name || ' ' || CAST(l.qty AS TEXT) || ' ' || l.unit, ', ' ORDER BY l.id) FROM fr_act_lines l JOIN fr_act_projects ap ON ap.id=l.act_project_id WHERE ap.activity_id=x.id AND l.grade='tidak') porsi_tidak,
      (SELECT string_agg(l.variant_name || ' ' || CAST(l.qty AS TEXT) || ' ' || l.unit, ', ' ORDER BY l.id) FROM fr_act_lines l JOIN fr_act_projects ap ON ap.id=l.act_project_id WHERE ap.activity_id=x.id) porsi,
      (SELECT string_agg(project_name, ' + ' ORDER BY seq) FROM fr_act_projects WHERE activity_id=x.id) projects,
      (SELECT COALESCE(SUM(people),0) FROM fr_act_projects WHERE activity_id=x.id) people, (SELECT COALESCE(SUM(kg),0) FROM fr_act_projects WHERE activity_id=x.id) kg,
      (SELECT COALESCE(SUM(rupiah),0) FROM fr_act_projects WHERE activity_id=x.id) rupiah FROM fr_activities x ${w} ORDER BY x.act_date DESC, x.id DESC LIMIT ${limit} OFFSET ${(p - 1) * limit}`, ...a);
    await useAgendaCode(rows);
    res.json({ rows, total, page: p, pages: Math.max(1, Math.ceil(total / limit)), limit });
  });
  r.get('/fr/activities/:id', async (req, res) => { if (!/^\d+$/.test(req.params.id)) throw new HttpError(404, 'Aktivitas tidak ditemukan'); res.json(await load(req.params.id)); });
  r.post('/fr/activities', WRITE, idem, async (req, res) => {
    if (!/^\d+$/.test(String(req.body.agenda_id || ''))) throw bad('Pilih agenda yang akan dilaporkan');
    const ag0 = await q1('SELECT kind FROM fr_agendas WHERE id=?', req.body.agenda_id); if (!ag0) throw new HttpError(404, 'Agenda tidak ditemukan');
    await assertPresensi(req.user, 'fr', req.body.agenda_id); // laporan wajib didahului presensi
    const ros = await presensiRoster('fr', req.body.agenda_id); let body = req.body; const dariPresensi = ros.wajib && req.user.role !== 'admin'; // hadir = yang presensi; hanya admin boleh menambah di luar presensi
    if (dariPresensi) { const names = hadirPresensi(ros, [...(Array.isArray(req.body.volunteers) ? req.body.volunteers : []), req.body.coordinator]); const ag1 = await q1('SELECT coordinator FROM fr_agendas WHERE id=?', req.body.agenda_id); const korIni = await people(false);
      const coord = names.includes(ag1.coordinator) ? ag1.coordinator : names.includes(req.user.name) ? req.user.name : names.find((n) => korIni.includes(n)) || names[0]; // koordinator pengganti: pelapor (yang presensi), atau anggota Aksanara pertama yang presensi
      body = { ...req.body, coordinator: coord, volunteers: names.filter((n) => n !== coord) }; }
    const d = await activityInput(body, ag0.kind, dariPresensi); const al = await aliases(req.user); let diluarPenugasan = false;
    const id = await tx(async () => { // agenda hanya boleh dilaporkan satu kali (pemeriksaan di dalam tx yang diserialkan)
      const ag = await q1('SELECT id,status,coordinator,heroes FROM fr_agendas WHERE id=?', req.body.agenda_id); if (!ag) throw new HttpError(404, 'Agenda tidak ditemukan'); if (ag.status !== 'Direncanakan') throw bad('Agenda ini sudah dilaporkan');
      if (!assignedTo({ coordinator: ag.coordinator, heroes: JSON.parse(ag.heroes) }, al) && req.user.role !== 'admin') { // pelapor di luar penugasan: wajib konfirmasi ikut serta
        if (req.body.confirm_joined !== true) throw bad('Anda tidak ditugaskan pada aktivitas ini. Konfirmasi terlebih dahulu bahwa Anda memang mengikuti project ini.'); diluarPenugasan = true;
      }
      const nid = await writeActivity(null, d, req.user, { coordinator: ag.coordinator, heroes: ag.heroes }); if (d.kind !== 'rescue') await assertStock(await variantIdsOf(nid)); await run("UPDATE fr_agendas SET status='Selesai', activity_id=?, updated_at=? WHERE id=?", nid, nowStr(), ag.id); return nid;
    }); const a = await load(id);
    await audit(req.user, 'TAMBAH', a.kind === 'rescue' ? 'food rescue' : 'food drive ' + a.kind, a.code, `${a.location} · ${a.projects.map((p) => p.project_name).join(' + ')}${diluarPenugasan ? ' · pelapor di luar penugasan (dikonfirmasi ikut serta)' : ''}`, req.ip); res.status(201).json(a);
  });
  r.put('/fr/activities/:id', ADMIN, async (req, res) => {
    const cur = await q1('SELECT id,code,kind FROM fr_activities WHERE id=?', req.params.id); if (!cur) throw new HttpError(404, 'Aktivitas tidak ditemukan');
    const alasan = str(req.body.alasan, 300); if (!alasan) throw bad('Alasan perubahan wajib diisi');
    const d = await activityInput({ ...req.body, projects: (req.body.projects || []).map((p) => ({ ...p, keep: true })) }, cur.kind);
    await tx(async () => { const old = await variantIdsOf(cur.id); await writeActivity(cur.id, d, req.user); if (cur.kind !== 'rescue') await assertStock([...old, ...(await variantIdsOf(cur.id))]); });
    await audit(req.user, 'UBAH', cur.kind === 'rescue' ? 'food rescue' : 'food drive ' + cur.kind, cur.code, `${d.location} · alasan: ${alasan}`, req.ip); await require('./poin').sync(true); res.json(await load(cur.id));
  });
  r.delete('/fr/activities/:id', ADMIN, async (req, res) => {
    const cur = await q1('SELECT id,code,location,kind FROM fr_activities WHERE id=?', req.params.id); if (!cur) throw new HttpError(404, 'Aktivitas tidak ditemukan');
    await tx(async () => { const ids = await variantIdsOf(cur.id); await run("UPDATE fr_agendas SET status='Direncanakan', activity_id=NULL WHERE activity_id=?", cur.id); await run('DELETE FROM fr_activities WHERE id=?', cur.id); if (cur.kind !== 'rescue') await assertStock(ids); }); /* agenda kembali menunggu laporan */ await audit(req.user, 'HAPUS', cur.kind === 'rescue' ? 'food rescue' : 'food drive ' + cur.kind, cur.code, cur.location, req.ip); res.json({ ok: true });
  });
  /* Manajemen Stok Food Drive: donasi diterima (laporan Terima) − didistribusikan (laporan Distribusi), per project dan varian */
  r.get('/fd/stok', async (req, res) => { // dua bagian: Layak dan Tidak Layak Konsumsi; hanya yang benar-benar ada stoknya
    const sm = await stockMap(); const ps = await projectsWithVariants(true, 'drive', true); const out = {};
    for (const g of GRADES) out[g] = ps.map((p) => ({ id: p.id, name: p.name, donor: p.donor, form: p.form, emoji: p.emoji, variants: p.variants.map((v) => ({ id: v.id, name: v.name, units: v.units.map((u) => { const x = sm.get(sk(v.id, u.unit, g)) || { in: 0, out: 0, mv_in: 0, mv_out: 0, last: null }; return { unit: u.unit, in: x.in, out: x.out, moved_in: x.mv_in, moved_out: x.mv_out, stock: net(x), kg: u.kg_per_unit ? r3(net(x) * u.kg_per_unit) : null, last_in: x.last, deadline: x.deadline || null, days_left: x.days_left ?? null, expired: !!x.expired }; }).filter((u) => u.stock > 0.0005) })).filter((v) => v.units.length) })).filter((p) => p.variants.length);
    out.can_grade = await canGrade(req.user);
    out.changes = await q('SELECT c.id, c.created_at, c.unit, c.qty, c.reason, c.deadline, v.name variant_name, u.name by_name FROM fr_grade_changes c JOIN fr_variants v ON v.id=c.variant_id LEFT JOIN users u ON u.id=c.created_by ORDER BY c.id DESC LIMIT 100');
    res.json(out);
  });
  /* Perbarui Kondisi: Layak → Tidak Layak (satu arah, tidak dapat dikembalikan); tenggat baru dan alasan wajib */
  r.post('/fd/kondisi', idem, async (req, res) => {
    if (!(await canGrade(req.user))) throw new HttpError(403, 'Hanya Administrator, VP Social Impact, dan Team Leader Food Rescue and Food Drive yang dapat memperbarui kondisi');
    const b = req.body || {}; const v = await q1('SELECT v.id, v.name FROM fr_variants v JOIN fr_projects p ON p.id=v.project_id WHERE v.id=? AND p.program=?', b.variant_id, 'drive'); if (!v) throw bad('Varian tidak ditemukan');
    const unit = str(b.unit); if (!(await q1('SELECT 1 x FROM fr_variant_units WHERE variant_id=? AND unit=?', v.id, unit))) throw bad('Satuan tidak valid');
    const qty = num(b.qty, 'Jumlah', { gt: true }); const reason = need(b.reason, 'Alasan', 500); const deadline = dateOnly(b.deadline, 'Tenggat distribusi baru', true); if (deadline < todayStr()) throw bad('Tenggat distribusi baru tidak boleh sebelum hari ini');
    await tx(async () => {
      const left = stockOf(await stockMap(), v.id, unit, 'layak'); if (qty > left + 0.0005) throw bad(`Jumlah melebihi stok Layak Konsumsi (${dec(left)} ${unit})`);
      await run('INSERT INTO fr_grade_changes(variant_id,unit,qty,reason,deadline,created_by,created_at) VALUES(?,?,?,?,?,?,?)', v.id, unit, qty, reason, deadline, req.user.id, nowStr());
    });
    await audit(req.user, 'UBAH', 'kondisi stok food drive', v.id, `${v.name} ${qty} ${unit}: Layak → Tidak Layak · ${reason}`, req.ip); res.status(201).json({ ok: true });
  });
  /* hapus varian / project (admin): disembunyikan, riwayat laporan tetap utuh; ditolak bila stok masih ada */
  r.delete('/fr/variants/:id', ADMIN, async (req, res) => {
    const v = await q1('SELECT * FROM fr_variants WHERE id=?', req.params.id); if (!v || !v.active) throw new HttpError(404, 'Varian tidak ditemukan');
    await tx(async () => {
      if ((await q1('SELECT COUNT(*) c FROM fr_variants WHERE project_id=? AND active=1', v.project_id)).c <= 1) throw bad('Project harus punya minimal satu varian. Hapus project bila tidak dipakai lagi.');
      const sm = await stockMap(); for (const u of await q('SELECT unit FROM fr_variant_units WHERE variant_id=?', v.id)) if (stockOf(sm, v.id, u.unit) > 0.0005) throw bad(`Varian "${v.name}" tidak dapat dihapus: stok masih ada (${dec(stockOf(sm, v.id, u.unit))} ${u.unit})`);
      await run('UPDATE fr_variants SET active=0 WHERE id=?', v.id); await run('UPDATE fr_variant_units SET active=0 WHERE variant_id=?', v.id);
    });
    await audit(req.user, 'HAPUS', 'pengaturan donasi', v.id, `varian ${v.name}`, req.ip); res.json({ ok: true });
  });
  r.delete('/fr/projects/:id', ADMIN, async (req, res) => {
    const p = await q1('SELECT * FROM fr_projects WHERE id=? AND deleted=0', req.params.id); if (!p) throw new HttpError(404, 'Project tidak ditemukan');
    await tx(async () => {
      const open = (await q1("SELECT COUNT(*) c FROM fr_agendas WHERE project_id=? AND status='Direncanakan'", p.id)).c; if (open) throw bad(`Project masih dipakai ${open} aktivitas yang belum dilaporkan. Hapus atau laporkan aktivitas itu dulu.`);
      const sm = await stockMap(); for (const v of await q('SELECT id,name FROM fr_variants WHERE project_id=?', p.id)) for (const u of await q('SELECT unit FROM fr_variant_units WHERE variant_id=?', v.id)) if (stockOf(sm, v.id, u.unit) > 0.0005) throw bad(`Project tidak dapat dihapus: stok ${v.name} masih ada (${dec(stockOf(sm, v.id, u.unit))} ${u.unit})`);
      await run('UPDATE fr_projects SET deleted=1, active=0, name=?, updated_at=? WHERE id=?', `${p.name} (dihapus #${p.id})`, nowStr(), p.id); // nama dibebaskan agar bisa dipakai lagi
      await run('UPDATE fr_variants SET active=0 WHERE project_id=?', p.id); await run('UPDATE fr_variant_units SET active=0 WHERE variant_id IN (SELECT id FROM fr_variants WHERE project_id=?)', p.id);
    });
    await audit(req.user, 'HAPUS', 'pengaturan donasi', p.id, `project ${p.name}`, req.ip); res.json({ ok: true });
  });
  return r;
};
module.exports.MAX_PHOTO = MAX_PHOTO;
module.exports.myAgendas = myAgendas;
module.exports.aliases = aliases;
module.exports.people = people;
module.exports.narasi = narasi;
