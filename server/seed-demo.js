'use strict';
/* Data contoh untuk demo/uji coba. Dibuat lewat logika bisnis yang sama dengan aplikasi (stok, batch, audit tetap konsisten).
   Jalankan:  npm run seed:demo   — hanya berjalan pada database yang belum memiliki transaksi. */
const { q, q1, run, nowStr, todayStr, addDays, nextCode } = require('./db');
const L = require('./logic');

async function seedDemo() {
if ((await q1('SELECT COUNT(*) c FROM incoming')).c) { console.log('Database sudah berisi transaksi. Seed demo dibatalkan.'); return; }
const admin = await q1("SELECT * FROM users WHERE role='admin' ORDER BY id LIMIT 1");
let seed = 42; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647; const pick = (a) => a[Math.floor(rnd() * a.length)]; const between = (a, b) => Math.round(a + rnd() * (b - a));
const t = nowStr(); const today = todayStr();

const P = [['Hotel Grand Lampung', 'Hotel', 'Bandar Lampung'], ['Bakery Roti Kita', 'Toko Roti / Bakery', 'Bandar Lampung'], ['Supermarket Segar Mart', 'Supermarket / Retail', 'Bandar Lampung'], ['Katering Nusantara', 'Katering', 'Metro'], ['Restoran Pesisir', 'Restoran / Kafe', 'Lampung Selatan'], ['Pasar Induk Segar', 'Pasar / Distributor', 'Bandar Lampung']];
for (const [n, ind, city] of P) await run('INSERT INTO partners(code,name,industry,contact_person,phone,address,city,start_date,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)', await nextCode('MTR'), n, ind, 'Narahubung ' + n.split(' ')[0], '0812' + between(1e7, 9e7), 'Jl. Contoh No. ' + between(1, 99), city, addDays(today, -between(200, 600)), 'Aktif', t, t);
const B = [['Panti Asuhan Harapan', 'Panti Asuhan', 45], ['Yayasan Peduli Sesama', 'Perkumpulan atau Organisasi', 120], ['Shelter Kasih', 'Perkumpulan atau Organisasi', 30], ['Komunitas Warga Kemiling', 'Area Distribusi', 200], ['Karang Taruna Sukarame', 'Perkumpulan atau Organisasi', 60], ['Panti Jompo Bahagia', 'Perkumpulan atau Organisasi', 25], ['Warga Bantaran Way Halim', 'Area Distribusi', 150]];
for (const [n, c, e] of B) await run('INSERT INTO beneficiaries(code,name,category,contact_person,phone,address,city,est_people,verified_people,reg_date,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)', await nextCode('PNM'), n, c, 'Pengurus', '0813' + between(1e7, 9e7), 'Jl. Contoh No. ' + between(1, 99), 'Bandar Lampung', e, rnd() > .5 ? Math.round(e * 0.8) : null, addDays(today, -between(60, 300)), 'Aktif', t, t);

const partners = await q('SELECT * FROM partners'); const bens = await q('SELECT * FROM beneficiaries'); const foods = await q('SELECT * FROM foods');
const dt = (dayOffset, h) => `${addDays(today, dayOffset)}T${String(h).padStart(2, '0')}:${String(between(0, 59)).padStart(2, '0')}`;
const staff = ['Rina', 'Dimas', 'Putri'];
for (let off = -165; off <= -1; off += between(5, 9)) {
  const items = Array.from({ length: between(2, 4) }, () => { const f = pick(foods); const unit = f.default_unit; const qty = unit === 'kg' ? between(8, 40) : between(10, 80);
    const fresh = /Roti|Sayur|Buah|Nasi/.test(f.name); const exp = addDays(today, off > -10 ? between(1, 4) : between(8, 70));
    return { food_id: f.id, qty, unit, exp_date: exp, condition: pick(['Sangat Baik', 'Baik', 'Baik']), inspection: rnd() > 0.93 ? 'Tidak Lulus' : 'Lulus', net_kg: unit === 'liter' || unit === 'box' ? qty * (unit === 'liter' ? 1 : 0.35) : null, notes: fresh ? 'Surplus harian' : '' }; });
  await L.createIncoming({ partner_id: pick(partners).id, received_at: dt(off, between(8, 17)), staff: pick(staff), items }, admin);
  if (rnd() > 0.35) { // distribusi FEFO beberapa hari kemudian
    const doff = Math.min(-1, off + between(1, 3)); const ben = pick(bens); const lines = []; const used = {};
    const av = await q(`SELECT b.id, ${L.REM} rem FROM batches b WHERE b.approved=1 AND b.voided=0 AND (b.exp_date IS NULL OR b.exp_date>='${today}') AND b.received_at<='${addDays(today, doff)}T23:59' AND ${L.REM}>0.0005 ORDER BY b.exp_date, b.received_at LIMIT 12`);
    for (const b of av.slice(0, between(1, 3))) { const take = Math.max(1, Math.floor(b.rem * (0.4 + rnd() * 0.6))); if (take > 0) lines.push({ batch_id: b.id, qty: take }); }
    if (lines.length) await L.createDistribution({ beneficiary_id: ben.id, dist_at: dt(doff, between(9, 16)), location: ben.name, method: pick(L.C.METHODS), people_count: Math.round(ben.est_people * (0.5 + rnd() * 0.5)), staff: pick(staff), items: lines }, admin);
  }
}
// contoh batch kedaluwarsa & ditahan agar status terlihat
const f1 = foods.find((f) => f.name.startsWith('Roti Tawar'));
await L.createIncoming({ partner_id: partners[1].id, received_at: dt(-4, 9), staff: 'Rina', items: [{ food_id: f1.id, qty: 30, unit: 'pcs', exp_date: addDays(today, -1), condition: 'Cukup', inspection: 'Lulus' }, { food_id: f1.id, qty: 12, unit: 'pcs', exp_date: addDays(today, 2), condition: 'Kurang Layak', inspection: 'Menunggu', notes: 'Menunggu pemeriksaan ulang' }] }, admin);
console.log('Seed demo selesai:', (await q1('SELECT COUNT(*) c FROM incoming')).c, 'penerimaan,', (await q1('SELECT COUNT(*) c FROM distributions')).c, 'distribusi,', (await q1('SELECT COUNT(*) c FROM batches')).c, 'batch.');
}
module.exports = seedDemo;
if (require.main === module) require('./db').ready().then(seedDemo).then(() => process.exit(0));
