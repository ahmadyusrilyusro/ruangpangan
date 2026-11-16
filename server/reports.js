'use strict';
const { q, q1, todayStr, addDays, getSettings } = require('./db');
const { statusSql, REM, r3 } = require('./logic');

/* ---------- periode & filter ---------- */
function resolveRange(range, from, to) {
  const today = todayStr(); const d = new Date(today + 'T00:00:00Z');
  const ymd = (x) => x.toISOString().slice(0, 10);
  switch (range) {
    case 'today': return [today, today];
    case 'week': { const dow = (d.getUTCDay() + 6) % 7; return [addDays(today, -dow), addDays(today, 6 - dow)]; }
    case 'month': { const a = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1)); const b = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)); return [ymd(a), ymd(b)]; }
    case 'custom': if (/^\d{4}-\d{2}-\d{2}$/.test(from || '') && /^\d{4}-\d{2}-\d{2}$/.test(to || '') && from <= to) return [from, to]; // eslint-disable-line no-fallthrough
    default: return [`${d.getUTCFullYear()}-01-01`, `${d.getUTCFullYear()}-12-31`];
  }
}
const intOrNull = (v) => (/^\d+$/.test(v || '') ? Number(v) : null);
function parseFilters(qs) {
  const [from, to] = resolveRange(qs.range || 'custom', qs.from, qs.to);
  return { from, to, partner: intOrNull(qs.partner), category: qs.category || null, beneficiary: intOrNull(qs.beneficiary) };
}
function incBase(f) {
  const a = [f.from, f.to]; let w = "i.status='Selesai' AND substr(i.received_at,1,10) BETWEEN ? AND ?";
  if (f.partner) { w += ' AND i.partner_id=?'; a.push(f.partner); }
  if (f.category) { w += ' AND f.category=?'; a.push(f.category); }
  return { from: `FROM incoming_items ii JOIN incoming i ON i.id=ii.incoming_id JOIN foods f ON f.id=ii.food_id JOIN partners p ON p.id=i.partner_id WHERE ${w}`, a };
}
function distBase(f) {
  const a = [f.from, f.to]; let w = "d.status='Selesai' AND substr(d.dist_at,1,10) BETWEEN ? AND ?";
  if (f.partner) { w += ' AND b.partner_id=?'; a.push(f.partner); }
  if (f.category) { w += ' AND f.category=?'; a.push(f.category); }
  if (f.beneficiary) { w += ' AND d.beneficiary_id=?'; a.push(f.beneficiary); }
  return { from: `FROM distribution_items di JOIN distributions d ON d.id=di.distribution_id JOIN batches b ON b.id=di.batch_id JOIN foods f ON f.id=b.food_id JOIN partners p ON p.id=b.partner_id JOIN beneficiaries be ON be.id=d.beneficiary_id WHERE ${w}`, a };
}
function stockBase(f, extra = '') {
  const a = []; let w = 'b.voided=0';
  if (f.partner) { w += ' AND b.partner_id=?'; a.push(f.partner); }
  if (f.category) { w += ' AND f.category=?'; a.push(f.category); }
  return { from: `FROM batches b JOIN foods f ON f.id=b.food_id JOIN partners p ON p.id=b.partner_id WHERE ${w} ${extra}`, a };
}
const ACC_KG = "SUM(CASE WHEN ii.inspection='Lulus' THEN ii.net_kg END)";
const AVAIL = `b.approved=1 AND ${REM}>0.0005 AND (b.exp_date IS NULL OR b.exp_date>='${'__T__'}')`;
const availCond = () => AVAIL.replace('__T__', todayStr());
const n0 = (x) => x || 0;

async function sums(f) {
  const I = incBase(f), D = distBase(f), S = stockBase(f, `AND ${availCond()}`);
  const inc = await q1(`SELECT COUNT(DISTINCT i.id) trx, COUNT(*) items, ${ACC_KG} kg,
      SUM(CASE WHEN ii.inspection!='Lulus' THEN ii.net_kg END) held_kg,
      SUM(CASE WHEN ii.inspection='Lulus' AND ii.net_kg IS NULL THEN 1 ELSE 0 END) no_kg ${I.from}`, ...I.a);
  const dis = await q1(`SELECT COUNT(DISTINCT d.id) trx, SUM(di.weight_kg) kg, COUNT(DISTINCT d.beneficiary_id) orgs,
      SUM(CASE WHEN di.weight_kg IS NULL THEN 1 ELSE 0 END) no_kg ${D.from}`, ...D.a);
  const reach = await q1(`SELECT SUM(people) cum FROM (SELECT DISTINCT d.id, d.people_count people ${D.from})`, ...D.a);
  const ben = await q1(`SELECT SUM(est_people) est, SUM(verified_people) ver, SUM(CASE WHEN verified_people IS NOT NULL THEN 1 ELSE 0 END) nver FROM beneficiaries WHERE id IN (SELECT DISTINCT d.beneficiary_id ${D.from})`, ...D.a);
  const inv = await q1(`SELECT SUM(${REM}*b.kg_per_unit) kg, COUNT(*) batches ${S.from}`, ...S.a);
  const near = await nearBase(f);
  return { inc, dis, reach, ben, inv, near };
}
async function nearBase(f) {
  const s = await getSettings(); const today = todayStr(); const nearDate = addDays(today, parseInt(s.near_exp_days, 10) || 3);
  const S = stockBase(f, `AND b.approved=1 AND ${REM}>0.0005 AND b.exp_date IS NOT NULL AND b.exp_date>='${today}' AND b.exp_date<='${nearDate}'`);
  return await q1(`SELECT COUNT(*) batches, SUM(${REM}*b.kg_per_unit) kg ${S.from}`, ...S.a);
}

/* ---------- capaian kumulatif: rekap resmi s.d. cutoff + transaksi aplikasi sesudahnya ---------- */
const parseId = (v) => { const t = String(v ?? '').trim(); return { n: parseFloat(t.replace('+', '').replace(/\./g, '').replace(',', '.')) || 0, plus: t.endsWith('+') }; };
async function cumulative() {
  const h = await getSettings(); const cut = /^\d{4}-\d{2}-\d{2}$/.test(h.hist_cutoff) ? h.hist_cutoff : '2026-10-31';
  const kg = (await q1("SELECT SUM(ii.net_kg) v FROM incoming_items ii JOIN incoming i ON i.id=ii.incoming_id WHERE i.status='Selesai' AND ii.inspection='Lulus' AND substr(i.received_at,1,10)>?", cut)).v || 0;
  const d = await q1("SELECT SUM(portions) portions, SUM(people_count) people, COUNT(*) trx FROM distributions WHERE status='Selesai' AND substr(dist_at,1,10)>?", cut);
  const newProjects = (await q1("SELECT COUNT(*) c FROM projects WHERE status IN ('Berjalan','Selesai') AND start_date>?", cut)).c;
  const newPartners = (await q1('SELECT COUNT(*) c FROM partners WHERE substr(created_at,1,10)>?', cut)).c;
  const fC = parseFloat(h.factor_co2e) || 0, fR = parseFloat(h.factor_rupiah) || 0; const B = (k) => parseId(h['hist_' + k]);
  const r0 = (x) => Math.round(x), r1 = (x) => Math.round(x * 10) / 10;
  return { cutoff: cut, period: h.hist_period, title: h.hist_title, live: { kg: r1(kg), portions: d.portions || 0, people: d.people || 0, partners: newPartners, projects: newProjects, dist_trx: d.trx },
    projects: { value: B('projects').n + newProjects, plus: B('projects').plus }, volunteers: { value: B('volunteers').n, manual: true },
    partners: { value: B('partners').n + newPartners }, portions: { value: B('portions').n + (d.portions || 0) }, people: { value: B('people').n + (d.people || 0) },
    kg: { value: r0(B('kg').n + kg) }, co2e: { value: r0(B('co2e').n + kg * fC) }, rupiah: { value: r1(B('rupiah').n + (kg * fR) / 1e6) },
    factors: { co2e: fC, rupiah: fR } };
}

/* ---------- dashboard ---------- */
function buckets(f) {
  const days = (Date.parse(f.to) - Date.parse(f.from)) / 864e5 + 1; const month = days > 62; const out = [];
  if (!month) { for (let d = f.from; d <= f.to; d = addDays(d, 1)) out.push(d); }
  else { let [y, m] = f.from.split('-').map(Number); const [ey, em] = f.to.split('-').map(Number);
    while (y < ey || (y === ey && m <= em)) { out.push(`${y}-${String(m).padStart(2, '0')}`); if (++m > 12) { m = 1; y++; } } }
  return { month, keys: out };
}
async function dashboard(f) {
  const S = await sums(f); const B = buckets(f); const len = B.month ? 7 : 10;
  const I = incBase(f), D = distBase(f);
  const incT = Object.fromEntries((await q(`SELECT substr(i.received_at,1,${len}) k, ${ACC_KG} kg ${I.from} GROUP BY k`, ...I.a)).map((r) => [r.k, r.kg]));
  const disT = Object.fromEntries((await q(`SELECT substr(d.dist_at,1,${len}) k, SUM(di.weight_kg) kg ${D.from} GROUP BY k`, ...D.a)).map((r) => [r.k, r.kg]));
  const cat = await q(`SELECT f.category label, ${ACC_KG} kg, COUNT(*) items ${I.from} GROUP BY f.category ORDER BY kg DESC NULLS LAST`, ...I.a);
  const benCat = await q(`SELECT be.category label, SUM(di.weight_kg) kg ${D.from} GROUP BY be.category ORDER BY kg DESC NULLS LAST`, ...D.a);
  const partners = await q(`SELECT p.name label, ${ACC_KG} kg ${I.from} GROUP BY p.id ORDER BY kg DESC NULLS LAST LIMIT 10`, ...I.a);
  const rescued = r3(n0(S.inc.kg)), dist = r3(n0(S.dis.kg));
  const activePartners = f.partner ? (await q1("SELECT COUNT(*) c FROM partners WHERE id=? AND status='Aktif'", f.partner)).c : (await q1("SELECT COUNT(*) c FROM partners WHERE status='Aktif'")).c;
  const bens = f.beneficiary ? (await q1("SELECT COUNT(*) c FROM beneficiaries WHERE id=? AND status='Aktif'", f.beneficiary)).c : (await q1("SELECT COUNT(*) c FROM beneficiaries WHERE status='Aktif'")).c;
  return {
    period: { from: f.from, to: f.to, granularity: B.month ? 'bulan' : 'hari' },
    kpi: { rescued_kg: rescued, distributed_kg: dist, inventory_kg: r3(n0(S.inv.kg)), inventory_batches: S.inv.batches,
      incoming_trx: S.inc.trx, dist_trx: S.dis.trx, active_partners: activePartners, beneficiaries: bens,
      near_exp_batches: S.near.batches, near_exp_kg: r3(n0(S.near.kg)), fulfillment: rescued > 0 ? r3(dist / rescued * 100) : 0 },
    trend: { labels: B.keys, incoming: B.keys.map((k) => r3(n0(incT[k]))), distributed: B.keys.map((k) => r3(n0(disT[k]))) },
    categories: cat.map((r) => ({ label: r.label, kg: r3(n0(r.kg)) })), by_beneficiary_category: benCat.map((r) => ({ label: r.label, kg: r3(n0(r.kg)) })),
    by_partner: partners.map((r) => ({ label: r.label, kg: r3(n0(r.kg)) })),
    notes: { incoming_no_kg: n0(S.inc.no_kg), dist_no_kg: n0(S.dis.no_kg) }, cumulative: await cumulative(),
  };
}

/* ---------- laporan ---------- */
const col = (key, label, type = 'text') => ({ key, label, type });
const kgR = (rows, ...keys) => rows.map((r) => { const o = { ...r }; for (const k of keys) o[k] = r3(n0(o[k])); return o; });
const monthKey = (len = 7) => len;

async function incomingReport(f) {
  const I = incBase(f); const S = await sums(f);
  const byPartner = kgR(await q(`SELECT p.name name, COUNT(DISTINCT i.id) trx, COUNT(*) items, ${ACC_KG} kg ${I.from} GROUP BY p.id ORDER BY kg DESC NULLS LAST`, ...I.a), 'kg');
  const byCat = kgR(await q(`SELECT f.category name, COUNT(*) items, ${ACC_KG} kg ${I.from} GROUP BY f.category ORDER BY kg DESC NULLS LAST`, ...I.a), 'kg');
  const byMonth = kgR(await q(`SELECT substr(i.received_at,1,7) name, COUNT(DISTINCT i.id) trx, ${ACC_KG} kg ${I.from} GROUP BY 1 ORDER BY 1`, ...I.a), 'kg');
  const detail = await q(`SELECT i.code, i.received_at, p.name partner, f.name food, f.category, ii.qty, ii.unit, ii.net_kg kg, ii.exp_date, ii.condition, ii.inspection ${I.from} ORDER BY i.received_at DESC, i.id DESC`, ...I.a);
  return { title: 'Laporan Penerimaan Surplus', summary: [
    { label: 'Total makanan diterima (lulus inspeksi)', value: r3(n0(S.inc.kg)), type: 'kg' }, { label: 'Jumlah transaksi penerimaan', value: S.inc.trx, type: 'num' },
    { label: 'Jumlah item makanan', value: S.inc.items, type: 'num' }, { label: 'Ditahan / tidak lulus (kg)', value: r3(n0(S.inc.held_kg)), type: 'kg' },
    { label: 'Item lulus tanpa data berat (kg)', value: n0(S.inc.no_kg), type: 'num' }],
  sections: [
    { title: 'Kontribusi per Mitra', chart: { type: 'bar', label: 'name', value: 'kg' }, columns: [col('name', 'Mitra'), col('trx', 'Transaksi', 'num'), col('items', 'Item', 'num'), col('kg', 'Berat (kg)', 'kg')], rows: byPartner },
    { title: 'Kategori Makanan Diterima', chart: { type: 'doughnut', label: 'name', value: 'kg' }, columns: [col('name', 'Kategori'), col('items', 'Item', 'num'), col('kg', 'Berat (kg)', 'kg')], rows: byCat },
    { title: 'Tren Penerimaan per Bulan', chart: { type: 'line', label: 'name', value: 'kg' }, columns: [col('name', 'Bulan', 'month'), col('trx', 'Transaksi', 'num'), col('kg', 'Berat (kg)', 'kg')], rows: byMonth },
    { title: 'Rincian Penerimaan', columns: [col('code', 'ID Transaksi'), col('received_at', 'Waktu', 'datetime'), col('partner', 'Mitra'), col('food', 'Makanan'), col('category', 'Kategori'), col('qty', 'Jumlah', 'num'), col('unit', 'Satuan'), col('kg', 'Berat (kg)', 'kg'), col('exp_date', 'Kedaluwarsa', 'date'), col('condition', 'Kondisi'), col('inspection', 'Inspeksi')], rows: detail }] };
}
async function distributionReport(f) {
  const D = distBase(f); const S = await sums(f);
  const byBen = kgR(await q(`SELECT be.name name, be.category category, COUNT(DISTINCT d.id) trx, SUM(di.weight_kg) kg ${D.from} GROUP BY be.id ORDER BY kg DESC NULLS LAST`, ...D.a), 'kg');
  const byLoc = kgR(await q(`SELECT d.location name, COUNT(DISTINCT d.id) trx, SUM(di.weight_kg) kg ${D.from} GROUP BY d.location ORDER BY kg DESC NULLS LAST`, ...D.a), 'kg');
  const byCat = kgR(await q(`SELECT f.category name, SUM(di.weight_kg) kg ${D.from} GROUP BY f.category ORDER BY kg DESC NULLS LAST`, ...D.a), 'kg');
  const byMonth = kgR(await q(`SELECT substr(d.dist_at,1,7) name, COUNT(DISTINCT d.id) trx, SUM(di.weight_kg) kg ${D.from} GROUP BY 1 ORDER BY 1`, ...D.a), 'kg');
  const detail = await q(`SELECT d.code, d.dist_at, be.name beneficiary, d.location, f.name food, b.code batch, di.qty, di.unit, di.weight_kg kg, d.people_count people, d.method ${D.from} ORDER BY d.dist_at DESC, d.id DESC`, ...D.a);
  return { title: 'Laporan Distribusi Surplus', summary: [
    { label: 'Total makanan didistribusikan', value: r3(n0(S.dis.kg)), type: 'kg' }, { label: 'Jumlah transaksi distribusi', value: S.dis.trx, type: 'num' },
    { label: 'Jumlah penerima manfaat (organisasi)', value: S.dis.orgs, type: 'num' }, { label: 'Baris distribusi tanpa data berat', value: n0(S.dis.no_kg), type: 'num' }],
  sections: [
    { title: 'Distribusi per Penerima Manfaat', chart: { type: 'bar', label: 'name', value: 'kg' }, columns: [col('name', 'Penerima'), col('category', 'Kategori'), col('trx', 'Transaksi', 'num'), col('kg', 'Berat (kg)', 'kg')], rows: byBen },
    { title: 'Distribusi per Lokasi', columns: [col('name', 'Lokasi'), col('trx', 'Transaksi', 'num'), col('kg', 'Berat (kg)', 'kg')], rows: byLoc },
    { title: 'Distribusi per Kategori Makanan', chart: { type: 'doughnut', label: 'name', value: 'kg' }, columns: [col('name', 'Kategori'), col('kg', 'Berat (kg)', 'kg')], rows: byCat },
    { title: 'Tren Distribusi per Bulan', chart: { type: 'line', label: 'name', value: 'kg' }, columns: [col('name', 'Bulan', 'month'), col('trx', 'Transaksi', 'num'), col('kg', 'Berat (kg)', 'kg')], rows: byMonth },
    { title: 'Rincian Distribusi', columns: [col('code', 'ID Transaksi'), col('dist_at', 'Waktu', 'datetime'), col('beneficiary', 'Penerima'), col('location', 'Lokasi'), col('food', 'Makanan'), col('batch', 'Batch'), col('qty', 'Jumlah', 'num'), col('unit', 'Satuan'), col('kg', 'Berat (kg)', 'kg'), col('people', 'Individu', 'num'), col('method', 'Metode')], rows: detail }] };
}
async function inventoryReport(f) {
  const S = stockBase(f); const A = stockBase(f, `AND ${availCond()}`); const st = await statusSql('b');
  const s = await getSettings(); const today = todayStr(); const nearDate = addDays(today, parseInt(s.near_exp_days, 10) || 3);
  const sel = `SELECT b.code batch, f.name food, f.category, p.name partner, b.received_at, b.exp_date, b.initial_qty initial, b.distributed_qty distributed, ${REM} remaining, b.unit, ${REM}*b.kg_per_unit kg, ${st} status`;
  const byCat = kgR(await q(`SELECT f.category name, COUNT(*) batches, SUM(${REM}*b.kg_per_unit) kg ${A.from} GROUP BY f.category ORDER BY kg DESC NULLS LAST`, ...A.a), 'kg');
  const byPartner = kgR(await q(`SELECT p.name name, COUNT(*) batches, SUM(${REM}*b.kg_per_unit) kg ${A.from} GROUP BY p.id ORDER BY kg DESC NULLS LAST`, ...A.a), 'kg');
  const byBatch = kgR(await q(`${sel} ${S.from} AND ${REM}>0.0005 ORDER BY b.exp_date IS NULL, b.exp_date, b.received_at`, ...S.a), 'kg', 'remaining');
  const near = kgR(await q(`${sel} ${S.from} AND b.approved=1 AND ${REM}>0.0005 AND b.exp_date>='${today}' AND b.exp_date<='${nearDate}' ORDER BY b.exp_date`, ...S.a), 'kg', 'remaining');
  const exp = kgR(await q(`${sel} ${S.from} AND b.approved=1 AND ${REM}>0.0005 AND b.exp_date<'${today}' ORDER BY b.exp_date`, ...S.a), 'kg', 'remaining');
  const adjA = []; let w = 'WHERE substr(a.created_at,1,10) BETWEEN ? AND ?'; adjA.push(f.from, f.to);
  if (f.partner) { w += ' AND b.partner_id=?'; adjA.push(f.partner); } if (f.category) { w += ' AND fo.category=?'; adjA.push(f.category); }
  const adj = await q(`SELECT a.created_at date, b.code batch, fo.name food, a.type, a.qty, b.unit, a.weight_kg kg, a.reason, a.username FROM inventory_adjustments a JOIN batches b ON b.id=a.batch_id JOIN foods fo ON fo.id=b.food_id ${w} ORDER BY a.created_at DESC`, ...adjA);
  const sm = await sums(f); const lossKg = adj.reduce((t, r) => t + n0(r.kg), 0);
  const cols = [col('batch', 'Batch'), col('food', 'Makanan'), col('partner', 'Mitra'), col('exp_date', 'Kedaluwarsa', 'date'), col('remaining', 'Sisa', 'num'), col('unit', 'Satuan'), col('kg', 'Sisa (kg)', 'kg'), col('status', 'Status')];
  return { title: 'Laporan Stok Persediaan', summary: [
    { label: 'Stok tersedia (kg)', value: r3(n0(sm.inv.kg)), type: 'kg' }, { label: 'Batch tersedia', value: sm.inv.batches, type: 'num' },
    { label: 'Hampir kedaluwarsa (batch)', value: sm.near.batches, type: 'num' }, { label: 'Kedaluwarsa belum ditindak (batch)', value: exp.length, type: 'num' },
    { label: 'Kerugian & penyesuaian pada periode (kg)', value: r3(lossKg), type: 'kg' }],
  sections: [
    { title: 'Stok per Kategori Makanan', chart: { type: 'doughnut', label: 'name', value: 'kg' }, columns: [col('name', 'Kategori'), col('batches', 'Batch', 'num'), col('kg', 'Stok (kg)', 'kg')], rows: byCat },
    { title: 'Stok per Mitra', chart: { type: 'bar', label: 'name', value: 'kg' }, columns: [col('name', 'Mitra'), col('batches', 'Batch', 'num'), col('kg', 'Stok (kg)', 'kg')], rows: byPartner },
    { title: 'Stok per Batch', columns: cols, rows: byBatch },
    { title: 'Hampir Kedaluwarsa', columns: cols, rows: near },
    { title: 'Kedaluwarsa (perlu penyesuaian)', columns: cols, rows: exp },
    { title: 'Kerugian dan Penyesuaian Stok', columns: [col('date', 'Waktu', 'datetime'), col('batch', 'Batch'), col('food', 'Makanan'), col('type', 'Jenis'), col('qty', 'Jumlah', 'num'), col('unit', 'Satuan'), col('kg', 'Berat (kg)', 'kg'), col('reason', 'Alasan'), col('username', 'Oleh')], rows: adj }] };
}
async function histRows() {
  const h = await getSettings();
  return [['Output', 'Project dijalankan', h.hist_projects, 'project'], ['Output', 'Relawan bergabung', h.hist_volunteers, 'relawan'], ['Output', 'Mitra kolaborasi', h.hist_partners, 'mitra'],
    ['Outcome', 'Porsi makanan dibagikan & diselamatkan', h.hist_portions, 'porsi'], ['Outcome', 'Penerima manfaat', h.hist_people, 'orang'], ['Outcome', 'Berat makanan diselamatkan', h.hist_kg, 'kg'],
    ['Outcome', 'Emisi CO₂ dicegah', h.hist_co2e, 'kg CO₂e'], ['Outcome', 'Estimasi rupiah diselamatkan', 'Rp' + h.hist_rupiah, 'juta']].map(([g, n, v, u]) => ({ name: `${g}: ${n}`, value: v, unit: u }));
}
async function impactReport(f) {
  const S = await sums(f); const D = distBase(f);
  const rescued = r3(n0(S.inc.kg)), dist = r3(n0(S.dis.kg));
  const byBen = await q(`SELECT be.category name, COUNT(DISTINCT be.id) orgs, SUM(di.weight_kg) kg ${D.from} GROUP BY be.category ORDER BY kg DESC NULLS LAST`, ...D.a);
  const orgs = await q(`SELECT DISTINCT be.id, be.est_people est, be.verified_people ver ${D.from}`, ...D.a);
  const estByCat = Object.fromEntries((await q(`SELECT cat name, SUM(est_people) est FROM (SELECT DISTINCT be.id, be.category cat, be.est_people ${D.from}) x GROUP BY cat`, ...D.a)).map((r) => [r.name, r.est]));
  const rate = rescued > 0 ? r3(dist / rescued * 100) : 0;
  return { title: 'Laporan Dampak Food Rescue', summary: [
    { label: 'Total Food Rescued (kg)', value: rescued, type: 'kg', accent: true }, { label: 'Total Food Distributed (kg)', value: dist, type: 'kg', accent: true },
    { label: 'Sisa Persediaan Saat Ini (kg)', value: r3(n0(S.inv.kg)), type: 'kg' }, { label: 'Mitra Aktif', value: (await q1("SELECT COUNT(*) c FROM partners WHERE status='Aktif'")).c, type: 'num' },
    { label: 'Organisasi Penerima Manfaat (pada periode)', value: S.dis.orgs, type: 'num' },
    { label: 'Estimasi Individu Terjangkau (per organisasi dihitung sekali)', value: n0(S.ben.est), type: 'num', accent: true },
    { label: 'Individu Terverifikasi Unik', value: n0(S.ben.ver), type: 'num', accent: true },
    { label: 'Aktivitas Food Rescue (penerimaan + distribusi)', value: S.inc.trx + S.dis.trx, type: 'num' },
    { label: 'Tingkat Pemenuhan Distribusi', value: rate, type: 'pct', accent: true }],
  notes: ['Tingkat Pemenuhan Distribusi = Total Berat Terdistribusi ÷ Total Berat Diterima (lulus inspeksi) × 100%, pada periode yang sama.',
    `Estimasi individu terjangkau dihitung dari estimasi jumlah anggota tiap organisasi penerima (setiap organisasi dihitung satu kali, tidak dijumlahkan per transaksi). Jangkauan kumulatif antar-kejadian distribusi (bukan individu unik): ${(n0(S.reach.cum)).toLocaleString('id-ID')} orang.`,
    `Individu terverifikasi unik hanya dijumlahkan dari organisasi yang kolom "Jumlah Terverifikasi"-nya telah diisi (${n0(S.ben.nver)} dari ${orgs.length} organisasi).`,
    'Metrik lingkungan (CO₂e) dan estimasi rupiah hanya tampil pada Capaian Historis resmi yang diinput manual oleh administrator; aplikasi tidak menghitungnya sendiri dari data transaksi karena belum ada metodologi konversi terdokumentasi.',
    `Kualitas data: ${n0(S.inc.no_kg)} item penerimaan dan ${n0(S.dis.no_kg)} baris distribusi belum memiliki data berat (kg) sehingga tidak masuk agregasi kilogram.`],
  sections: [
    { title: `Capaian Historis Resmi (${(await getSettings()).hist_period})`, columns: [col('name', 'Indikator'), col('value', 'Capaian'), col('unit', 'Satuan')], rows: await histRows() },
    { title: 'Dampak per Kategori Penerima Manfaat', chart: { type: 'bar', label: 'name', value: 'kg' }, columns: [col('name', 'Kategori Penerima'), col('orgs', 'Organisasi', 'num'), col('est', 'Estimasi Individu', 'num'), col('kg', 'Berat (kg)', 'kg')],
      rows: byBen.map((r) => ({ ...r, kg: r3(n0(r.kg)), est: n0(estByCat[r.name]) })) },
    { title: 'Kontribusi Mitra terhadap Dampak', columns: [col('name', 'Mitra'), col('kg', 'Berat Diselamatkan (kg)', 'kg')],
      rows: kgR(await q(`SELECT p.name name, ${ACC_KG} kg ${incBase(f).from} GROUP BY p.id ORDER BY kg DESC NULLS LAST`, ...incBase(f).a), 'kg') }] };
}
async function rekapReport(f) {
  const a = [f.from, f.to]; let w = "i.status='Selesai' AND substr(i.received_at,1,10) BETWEEN ? AND ?";
  if (f.partner) { w += ' AND i.partner_id=?'; a.push(f.partner); }
  if (f.category) { w += ' AND fo.category=?'; a.push(f.category); }
  if (f.beneficiary) { w += ' AND d.beneficiary_id=?'; a.push(f.beneficiary); }
  const rows = await q(`SELECT i.code in_code, i.received_at, p.name partner, fo.name food, ii.qty in_qty, ii.unit, ii.net_kg in_kg, ii.exp_date, ii.inspection, b.code batch,
      d.code out_code, d.dist_at, be.name beneficiary, d.location, di.qty out_qty, di.weight_kg out_kg, d.people_count people, i.drive_url in_link, d.drive_url out_link
    FROM incoming_items ii JOIN incoming i ON i.id=ii.incoming_id JOIN partners p ON p.id=i.partner_id JOIN foods fo ON fo.id=ii.food_id JOIN batches b ON b.incoming_item_id=ii.id
    LEFT JOIN distribution_items di ON di.batch_id=b.id AND EXISTS(SELECT 1 FROM distributions x WHERE x.id=di.distribution_id AND x.status='Selesai')
    LEFT JOIN distributions d ON d.id=di.distribution_id LEFT JOIN beneficiaries be ON be.id=d.beneficiary_id
    WHERE ${w} ORDER BY i.received_at DESC, i.id DESC, b.id, d.dist_at`, ...a);
  const noIn = new Set(rows.filter((r) => !r.in_link).map((r) => r.in_code)).size; const outs = rows.filter((r) => r.out_code);
  const noOut = new Set(outs.filter((r) => !r.out_link).map((r) => r.out_code)).size;
  return { title: 'Rekap Surplus & Distribusi', summary: [
    { label: 'Baris rekap (surplus → distribusi)', value: rows.length, type: 'num' }, { label: 'Penerimaan tanpa link dokumentasi', value: noIn, type: 'num' }, { label: 'Distribusi tanpa link dokumentasi', value: noOut, type: 'num' }],
  notes: ['Satu baris = satu item surplus yang diterima beserta satu distribusinya. Surplus yang dibagikan ke beberapa penerima tampil di beberapa baris; surplus yang belum didistribusikan tampil dengan kolom distribusi kosong. Periode berdasarkan tanggal penerimaan.', 'Dua kolom paling kanan berisi tautan folder Google Drive dokumentasi (foto) penerimaan dan distribusi.'],
  sections: [{ title: 'Rekap Surplus & Distribusi',
    columns: [col('in_code', 'ID Penerimaan'), col('received_at', 'Diterima', 'datetime'), col('partner', 'Mitra'), col('food', 'Makanan'), col('in_qty', 'Jumlah', 'num'), col('unit', 'Satuan'), col('in_kg', 'Berat (kg)', 'kg'), col('exp_date', 'Kedaluwarsa', 'date'), col('inspection', 'Inspeksi'), col('batch', 'Batch'),
      col('out_code', 'ID Distribusi'), col('dist_at', 'Didistribusikan', 'datetime'), col('beneficiary', 'Penerima'), col('location', 'Lokasi'), col('out_qty', 'Jumlah Distribusi', 'num'), col('out_kg', 'Berat Distribusi (kg)', 'kg'), col('people', 'Individu', 'num'),
      col('in_link', 'Dokumentasi Penerimaan (Drive)', 'link'), col('out_link', 'Dokumentasi Distribusi (Drive)', 'link')], rows }] };
}
const REPORTS = { rekap: rekapReport, incoming: incomingReport, distribution: distributionReport, inventory: inventoryReport, impact: impactReport };

module.exports = { parseFilters, resolveRange, dashboard, REPORTS, incBase, distBase, nearBase };
