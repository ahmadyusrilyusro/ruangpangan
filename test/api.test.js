'use strict';
const os = require('os'), fs = require('fs'), path = require('path');
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'rp-'));
process.env.ADMIN_PASSWORD = 'rahasia123';
const test = require('node:test'); const assert = require('node:assert');
const app = require('../server/index.js');
let base, cookie = '';
const call = async (m, u, body, hdr = {}) => {
  const r = await fetch(base + u, { method: m, headers: { 'content-type': 'application/json', cookie, ...hdr }, body: body ? JSON.stringify(body) : undefined });
  const ct = r.headers.get('content-type') || ''; const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
  return { status: r.status, body: ct.includes('json') ? await r.json() : await r.text(), headers: r.headers };
};
const ctx = {};
test.before(async () => { await new Promise((r) => { const s = app.listen(0, () => { base = 'http://localhost:' + s.address().port; ctx.s = s; r(); }); }); });
test.after(() => ctx.s.close());

test('auth wajib & login', async () => {
  assert.equal((await call('GET', '/api/partners')).status, 401);
  assert.equal((await call('POST', '/api/auth/login', { username: 'admin', password: 'salah' })).status, 401);
  assert.equal((await call('POST', '/api/auth/login', { username: 'admin', password: 'rahasia123' })).status, 200);
});
test('master data & penerimaan membuat batch', async () => {
  const p = await call('POST', '/api/partners', { name: 'Hotel A', industry: 'Hotel', address: 'Jl. X', city: 'Bandar Lampung' }); assert.equal(p.status, 201);
  ctx.partner = p.body.id; assert.match(p.body.code, /^MTR-\d{4}$/);
  const b = await call('POST', '/api/beneficiaries', { name: 'Panti B', category: 'Panti Asuhan', address: 'Jl. Y', city: 'Metro', est_people: 40 }); ctx.ben = b.body.id;
  const foods = (await call('GET', '/api/lookups')).body.foods; ctx.roti = foods.find((f) => f.name === 'Roti Tawar'); ctx.buah = foods.find((f) => f.name.startsWith('Buah'));
  const mk = (food, qty, exp, insp = 'Lulus', unit) => ({ food_id: food.id, qty, unit: unit || food.default_unit, exp_date: exp, condition: 'Baik', inspection: insp });
  const soon = (d) => new Date(Date.now() + d * 864e5).toISOString().slice(0, 10);
  const inc = await call('POST', '/api/incoming', { partner_id: ctx.partner, received_at: '2026-11-10T09:00', staff: 'Budi', items: [mk(ctx.roti, 10, soon(10)), mk(ctx.buah, 20, soon(2)), mk(ctx.roti, 5, soon(1), 'Tidak Lulus')] });
  assert.equal(inc.status, 201); ctx.inc = inc.body.id;
  const st = (await call('GET', '/api/stock')).body.rows; assert.equal(st.length, 3);
  assert.equal(st.find((r) => r.initial_qty === 5).status, 'Ditahan / Belum Disetujui');
  assert.equal(st.find((r) => r.initial_qty === 20).status, 'Hampir Kedaluwarsa');
  const av = (await call('GET', '/api/stock/available')).body.rows; assert.equal(av.length, 2); assert.equal(av[0].initial_qty, 20, 'FEFO: kedaluwarsa terdekat dulu');
  ctx.b1 = av[0]; ctx.b2 = av[1]; ctx.held = st.find((r) => r.initial_qty === 5);
});
test('distribusi: tidak melebihi stok, tidak boleh batch ditahan, FEFO tercatat', async () => {
  const dist = (items, key) => call('POST', '/api/distributions', { beneficiary_id: ctx.ben, dist_at: '2026-11-11T10:00', location: 'Panti B', method: 'Diantar ke Lokasi', people_count: 30, staff: 'Siti', items }, key ? { 'x-idempotency-key': key } : {});
  assert.equal((await dist([{ batch_id: ctx.b1.id, qty: 21 }])).status, 400);
  assert.equal((await dist([{ batch_id: ctx.held.id, qty: 1 }])).status, 400);
  assert.equal((await dist([{ batch_id: ctx.b1.id, qty: -1 }])).status, 400);
  const ok = await dist([{ batch_id: ctx.b1.id, qty: 8 }, { batch_id: ctx.b2.id, qty: 4 }], 'k1'); assert.equal(ok.status, 201); ctx.dist = ok.body.id;
  const dup = await dist([{ batch_id: ctx.b1.id, qty: 8 }, { batch_id: ctx.b2.id, qty: 4 }], 'k1'); assert.equal(dup.body.id, ok.body.id, 'idempotency mencegah submit ganda');
  const row = (await call('GET', '/api/stock')).body.rows.find((r) => r.id === ctx.b1.id); assert.equal(row.remaining, 12); assert.equal(row.status, 'Hampir Kedaluwarsa');
  assert.equal((await dist([{ batch_id: ctx.b1.id, qty: 13 }])).status, 400, 'sisa tidak cukup');
  const det = (await call('GET', '/api/distributions/' + ctx.dist)).body; assert.equal(det.items.length, 2); assert.equal(det.items[0].batch_code, ctx.b1.code);
  assert.equal(det.items[0].weight_kg, 8, 'buah 1 kg/kg');
});
test('dashboard & laporan memakai data nyata', async () => {
  const d = (await call('GET', '/api/dashboard?range=year')).body;
  assert.equal(d.kpi.incoming_trx, 1); assert.equal(d.kpi.dist_trx, 1);
  assert.equal(d.kpi.rescued_kg, 24); // 4kg roti(10x0.4) + 20kg buah; item tidak lulus tidak dihitung
  assert.equal(d.kpi.distributed_kg, 8 + 1.6);
  const imp = (await call('GET', '/api/reports/impact?from=2026-01-01&to=2026-12-31')).body;
  assert.equal(imp.summary.find((s) => s.type === 'pct').value, 40);
  assert.ok(imp.notes.some((n) => n.includes('CO₂')));
  for (const f of ['csv', 'xlsx', 'pdf']) { const r = await call('GET', `/api/reports/inventory/export?format=${f}`); assert.equal(r.status, 200); }
  const pdf = await fetch(base + '/api/reports/impact/export?format=pdf', { headers: { cookie } }); assert.equal(Buffer.from(await pdf.arrayBuffer()).slice(0, 4).toString(), '%PDF');
});
test('pembalikan distribusi memulihkan stok & jejak audit', async () => {
  assert.equal((await call('POST', `/api/distributions/${ctx.dist}/cancel`, {})).status, 400, 'alasan wajib');
  assert.equal((await call('POST', `/api/distributions/${ctx.dist}/cancel`, { reason: 'Salah input' })).status, 200);
  const row = (await call('GET', '/api/stock')).body.rows.find((r) => r.id === ctx.b1.id); assert.equal(row.remaining, 20);
  const mv = (await call('GET', '/api/stock/' + ctx.b1.id)).body.movements.map((m) => m.type); assert.deepEqual(mv, ['PEMBALIKAN', 'KELUAR', 'MASUK']);
  assert.ok((await call('GET', '/api/audit')).body.rows.some((a) => a.action === 'BATALKAN'));
});
test('penyesuaian stok wajib alasan & tidak negatif; batch ditahan lulus inspeksi', async () => {
  assert.equal((await call('POST', `/api/stock/${ctx.b1.id}/adjust`, { type: 'Rusak / Tidak Layak', qty: 3 })).status, 400);
  assert.equal((await call('POST', `/api/stock/${ctx.b1.id}/adjust`, { type: 'Rusak / Tidak Layak', qty: 99, reason: 'x' })).status, 400);
  assert.equal((await call('POST', `/api/stock/${ctx.b1.id}/adjust`, { type: 'Rusak / Tidak Layak', qty: 3, reason: 'Busuk' })).status, 201);
  const inc = (await call('GET', '/api/incoming/' + ctx.inc)).body;
  const items = inc.items.map((i) => ({ ...i, inspection: i.id === ctx.held.incoming_item_id || i.batch_id === ctx.held.id ? 'Lulus' : i.inspection }));
  const up = await call('PUT', '/api/incoming/' + ctx.inc, { ...inc, items }); assert.equal(up.status, 200);
  assert.equal((await call('GET', '/api/stock')).body.rows.find((r) => r.id === ctx.held.id).status, 'Hampir Kedaluwarsa');
  assert.equal((await call('POST', `/api/incoming/${ctx.inc}/void`, { reason: 'x' })).status, 400, 'batch sudah disesuaikan');
});
test('RBAC: viewer hanya baca, staff tidak kelola master', async () => {
  await call('POST', '/api/users', { username: 'viewer1', name: 'Viewer', password: 'password1', role: 'viewer' });
  await call('POST', '/api/users', { username: 'staff1', name: 'Staf', password: 'password1', role: 'staff' });
  await call('POST', '/api/auth/login', { username: 'viewer1', password: 'password1' });
  assert.equal((await call('GET', '/api/dashboard')).status, 200);
  assert.equal((await call('POST', '/api/incoming', {})).status, 403);
  assert.equal((await call('GET', '/api/audit')).status, 403);
  await call('POST', '/api/auth/login', { username: 'staff1', password: 'password1' });
  assert.equal((await call('POST', '/api/partners', {})).status, 403);
  assert.equal((await call('POST', `/api/stock/${ctx.b1.id}/adjust`, {})).status, 403);
  assert.equal((await call('GET', '/api/incoming')).status, 200);
});
