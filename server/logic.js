'use strict';
const fs = require('fs');
const path = require('path');
const { q, q1, run, tx, nextCode, nowStr, todayStr, addDays, getSettings, audit, UPLOAD_DIR } = require('./db');

class HttpError extends Error { constructor(status, msg, extra) { super(msg); this.status = status; this.extra = extra; } }
const bad = (m) => new HttpError(400, m);

const C = {
  INDUSTRIES: ['Hotel', 'Restoran / Kafe', 'Toko Roti / Bakery', 'Supermarket / Retail', 'Katering', 'Produsen Makanan & Minuman', 'Pasar / Distributor', 'Lainnya'],
  // Mitra Penerima Manfaat (sub-jenis)
  BEN_CATEGORIES: ['Panti Asuhan', 'Area Distribusi', 'Perkumpulan atau Organisasi'],
  // Jenis Mitra Ruang Pangan (Mitra Penerima Manfaat memakai tabel penerima manfaat tersendiri)
  MITRA_TYPES: ['Mitra Pemerintah', 'Mitra Asosiasi dan Jejaring Kelembagaan', 'Mitra Perusahaan', 'Mitra Donatur Pangan', 'Mitra Organisasi dan Komunitas', 'Mitra Media dan Publikasi', 'Mitra Akademik dan Penelitian'],
  MITRA_SUBS: { 'Mitra Perusahaan': ['Korporasi', 'SME'] },
  FOOD_CATEGORIES: ['Makanan Siap Santap', 'Roti dan Kue', 'Buah-buahan', 'Sayuran', 'Makanan Kemasan', 'Camilan', 'Minuman', 'Produk Makanan Lainnya'],
  UNITS: ['kg', 'gram', 'pcs', 'box', 'pack', 'porsi', 'liter', 'botol', 'karung', 'ikat'],
  CONDITIONS: ['Sangat Baik', 'Baik', 'Cukup', 'Perlu Segera Dibagikan', 'Kurang Layak'],
  INSPECTIONS: ['Lulus', 'Menunggu', 'Tidak Lulus'],
  METHODS: ['Diantar ke Lokasi', 'Diambil Penerima', 'Distribusi Langsung (Titik Bagi)', 'Dapur Umum / Makan di Tempat'],
  ADJ_TYPES: ['Kedaluwarsa', 'Rusak / Tidak Layak', 'Hilang', 'Koreksi Stok'],
  STATUSES: ['Tersedia', 'Terdistribusi Sebagian', 'Hampir Kedaluwarsa', 'Kedaluwarsa', 'Habis Terdistribusi', 'Ditahan / Belum Disetujui'],
};
const KG_FACTOR = { kg: 1, gram: 0.001 };
const r3 = (x) => Math.round(x * 1000) / 1000;
const EPS = 0.0005;

/* tautan Google Maps (opsional): hanya https ke google.com/maps, maps.google.*, goo.gl/maps, atau maps.app.goo.gl */
const MAPS_RE = /^https:\/\/((www\.|maps\.)?google\.[a-z.]+\/maps|goo\.gl\/maps|maps\.app\.goo\.gl)(\/|\?|$)\S*$/i;
const mapsUrl = (v) => { const u = v == null ? '' : String(v).trim().slice(0, 500); if (u && !MAPS_RE.test(u)) throw new HttpError(400, 'Tautan Google Maps tidak valid (contoh: https://maps.app.goo.gl/… atau https://www.google.com/maps/…)'); return u || null; };
const str = (v, max = 500) => (v == null ? '' : String(v).trim().slice(0, max));
const req = (v, label, max) => { const s = str(v, max); if (!s) throw bad(`${label} wajib diisi`); return s; };
const oneOf = (v, list, label) => { if (!list.includes(v)) throw bad(`${label} tidak valid`); return v; };
const num = (v, label, { min = 0, allowNull = false, gt = false } = {}) => {
  if (v === '' || v == null) { if (allowNull) return null; throw bad(`${label} wajib diisi`); }
  const n = Number(v); if (!Number.isFinite(n)) throw bad(`${label} harus berupa angka`);
  if (gt ? n <= min : n < min) throw bad(`${label} harus ${gt ? 'lebih besar dari' : 'minimal'} ${min}`);
  return r3(n);
};
const dateOnly = (v, label, required = false) => {
  const s = str(v, 10);
  if (!s) { if (required) throw bad(`${label} wajib diisi`); return null; }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || isNaN(Date.parse(s))) throw bad(`${label} tidak valid`);
  return s;
};
const dateTime = (v, label) => {
  const s = str(v, 19);
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(s) || isNaN(Date.parse(s))) throw bad(`${label} tidak valid`);
  return s.length === 16 ? s + ':00' : s;
};
const DRIVE_RE = /^https:\/\/(drive|docs)\.google\.com\/\S+$/i;
function driveUrl(v) {
  const u = str(v, 500); if (!u) return null;
  if (!DRIVE_RE.test(u)) throw bad('Link dokumentasi harus berupa tautan Google Drive (https://drive.google.com/...)');
  return u;
}
const FILE_RE = /^[a-f0-9-]{36}\.(jpg|png|webp|gif|pdf)$/;
async function files(v, label = 'Foto', max = 5) {
  const arr = Array.isArray(v) ? v : [];
  if (arr.length > max) throw bad(`${label} maksimal ${max} berkas`);
  for (const f of arr) if (!FILE_RE.test(f) || !(await require('./storage').exists(f))) throw bad(`Berkas ${label.toLowerCase()} tidak ditemukan, unggah ulang`);
  return JSON.stringify(arr);
}

/* ---------- batch status ---------- */
const REM = '(b.initial_qty - b.distributed_qty - b.adjusted_qty)';
async function statusSql(b = 'b') {
  const s = await getSettings(); const today = todayStr(); const near = addDays(today, parseInt(s.near_exp_days, 10) || 3);
  const rem = REM.replaceAll('b.', b + '.');
  return `(CASE WHEN ${b}.approved=0 THEN 'Ditahan / Belum Disetujui'
    WHEN ${rem} <= 0.0005 THEN 'Habis Terdistribusi'
    WHEN ${b}.exp_date IS NOT NULL AND ${b}.exp_date < '${today}' THEN 'Kedaluwarsa'
    WHEN ${b}.exp_date IS NOT NULL AND ${b}.exp_date <= '${near}' THEN 'Hampir Kedaluwarsa'
    WHEN ${b}.distributed_qty > 0 THEN 'Terdistribusi Sebagian' ELSE 'Tersedia' END)`;
}
const kgPerUnit = (qty, unit, netKg, food) => {
  if (netKg != null && qty > 0) return netKg / qty;
  if (KG_FACTOR[unit]) return KG_FACTOR[unit];
  if (food.kg_per_unit && food.default_unit === unit) return food.kg_per_unit;
  return null;
};
const movement = async (batchId, type, qty, refType, refId, note, user) =>
  await run('INSERT INTO inventory_movements(batch_id,type,qty,ref_type,ref_id,note,user_id,username,created_at) VALUES(?,?,?,?,?,?,?,?,?)',
    batchId, type, r3(qty), refType, refId, note || null, user?.id ?? null, user?.username ?? null, nowStr());

/* ---------- incoming ---------- */
async function parseIncomingItem(it, i) {
  const n = `Item #${i + 1}: `;
  const food = await q1('SELECT * FROM foods WHERE id=?', it.food_id);
  if (!food) throw bad(n + 'makanan tidak ditemukan');
  const qty = num(it.qty, n + 'jumlah', { gt: true });
  const unit = oneOf(str(it.unit), C.UNITS, n + 'satuan');
  const net_kg = num(it.net_kg, n + 'berat bersih', { allowNull: true });
  const prod_date = dateOnly(it.prod_date, n + 'tanggal produksi');
  const exp_date = dateOnly(it.exp_date, n + 'tanggal kedaluwarsa');
  if (prod_date && exp_date && exp_date < prod_date) throw bad(n + 'tanggal kedaluwarsa tidak boleh sebelum tanggal produksi');
  return { id: it.id ? Number(it.id) : null, food, qty, unit, net_kg, prod_date, exp_date,
    condition: oneOf(str(it.condition), C.CONDITIONS, n + 'kondisi'),
    inspection: oneOf(str(it.inspection), C.INSPECTIONS, n + 'status inspeksi'), notes: str(it.notes) };
}
async function parseIncomingHeader(d) {
  const partner = await q1('SELECT * FROM partners WHERE id=?', d.partner_id);
  if (!partner) throw bad('Mitra tidak ditemukan');
  return { partner, received_at: dateTime(d.received_at, 'Waktu penerimaan'), staff: req(d.staff, 'Petugas penerima', 100),
    photos: await files(d.photos), drive_url: driveUrl(d.drive_url), notes: str(d.notes, 1000) };
}
async function createIncoming(d, user) {
  const h = await parseIncomingHeader(d);
  if (h.partner.status !== 'Aktif') throw bad('Mitra tidak aktif');
  if (!Array.isArray(d.items) || !d.items.length) throw bad('Minimal satu item makanan harus diisi');
  if (d.items.length > 50) throw bad('Maksimal 50 item per transaksi');
  const items = await Promise.all(d.items.map(parseIncomingItem));
  return await tx(async () => {
    const t = nowStr();
    const code = await nextCode('IN', h.received_at.slice(2, 4) + h.received_at.slice(5, 7));
    const id = Number((await run('INSERT INTO incoming(code,received_at,partner_id,staff,photos,drive_url,notes,created_by,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)',
      code, h.received_at, h.partner.id, h.staff, h.photos, h.drive_url, h.notes, user.id, t, t)).lastInsertRowid);
    for (const it of items) {
      const kpu = kgPerUnit(it.qty, it.unit, it.net_kg, it.food);
      const net = it.net_kg != null ? it.net_kg : (kpu != null ? r3(kpu * it.qty) : null);
      const iid = Number((await run(`INSERT INTO incoming_items(incoming_id,food_id,qty,unit,net_kg,prod_date,exp_date,condition,inspection,notes) VALUES(?,?,?,?,?,?,?,?,?,?)`,
        id, it.food.id, it.qty, it.unit, net, it.prod_date, it.exp_date, it.condition, it.inspection, it.notes)).lastInsertRowid);
      const approved = it.inspection === 'Lulus' ? 1 : 0;
      const bcode = await nextCode('BTH', h.received_at.slice(2, 4) + h.received_at.slice(5, 7));
      const bid = Number((await run(`INSERT INTO batches(code,incoming_item_id,food_id,partner_id,received_at,exp_date,initial_qty,unit,kg_per_unit,approved) VALUES(?,?,?,?,?,?,?,?,?,?)`,
        bcode, iid, it.food.id, h.partner.id, h.received_at, it.exp_date, it.qty, it.unit, kpu, approved)).lastInsertRowid);
      if (approved) await movement(bid, 'MASUK', it.qty, 'incoming', id, `Penerimaan ${code}`, user);
      else await movement(bid, 'TAHAN', 0, 'incoming', id, `Batch ditahan, inspeksi: ${it.inspection}`, user);
    }
    await audit(user, 'BUAT', 'penerimaan', code, { partner: h.partner.name, items: items.length });
    return { id, code };
  });
}
async function updateIncoming(id, d, user) {
  const inc = await q1('SELECT * FROM incoming WHERE id=?', id);
  if (!inc) throw new HttpError(404, 'Transaksi tidak ditemukan');
  if (inc.status === 'Dibatalkan') throw bad('Transaksi yang dibatalkan tidak dapat diubah');
  const h = await parseIncomingHeader(d);
  const incoming = Array.isArray(d.items) ? await Promise.all(d.items.map(parseIncomingItem)) : [];
  return await tx(async () => {
    await run('UPDATE incoming SET received_at=?,partner_id=?,staff=?,photos=?,drive_url=?,notes=?,updated_at=? WHERE id=?',
      h.received_at, h.partner.id, h.staff, h.photos, h.drive_url, h.notes, nowStr(), id);
    for (const it of incoming) {
      const cur = await q1('SELECT * FROM incoming_items WHERE id=? AND incoming_id=?', it.id, id);
      if (!cur) throw bad('Item transaksi tidak valid');
      const b = await q1('SELECT * FROM batches WHERE incoming_item_id=?', cur.id);
      const used = b.distributed_qty + b.adjusted_qty;
      let { qty, unit, net_kg, food } = it;
      if (used > EPS) { // item sudah dipakai: kuantitas/satuan/makanan terkunci
        if (Math.abs(qty - cur.qty) > EPS || unit !== cur.unit || it.food.id !== cur.food_id || (net_kg ?? cur.net_kg) !== cur.net_kg)
          throw bad(`Batch ${b.code} sudah didistribusikan/disesuaikan; jumlah, satuan, berat, dan jenis makanan tidak dapat diubah`);
        if (it.inspection !== 'Lulus' && cur.inspection === 'Lulus') throw bad(`Batch ${b.code} sudah dipakai; status inspeksi tidak dapat diturunkan`);
        net_kg = cur.net_kg; food = await q1('SELECT * FROM foods WHERE id=?', cur.food_id);
      }
      const kpu = kgPerUnit(qty, unit, net_kg, food);
      const net = net_kg != null ? net_kg : (kpu != null ? r3(kpu * qty) : null);
      await run(`UPDATE incoming_items SET food_id=?,qty=?,unit=?,net_kg=?,prod_date=?,exp_date=?,condition=?,inspection=?,notes=? WHERE id=?`,
        food.id, qty, unit, net, it.prod_date, it.exp_date, it.condition, it.inspection, it.notes, cur.id);
      const approved = it.inspection === 'Lulus' ? 1 : 0;
      if (b.approved && Math.abs(qty - b.initial_qty) > EPS)
        await movement(b.id, 'KOREKSI', qty - b.initial_qty, 'incoming', id, `Koreksi jumlah penerimaan ${inc.code}`, user);
      if (!b.approved && approved) await movement(b.id, 'MASUK', qty, 'incoming', id, `Lulus inspeksi, masuk stok (${inc.code})`, user);
      if (b.approved && !approved) await movement(b.id, 'TAHAN', -b.initial_qty, 'incoming', id, `Batch ditahan, inspeksi: ${it.inspection}`, user);
      await run('UPDATE batches SET food_id=?,partner_id=?,received_at=?,exp_date=?,initial_qty=?,unit=?,kg_per_unit=?,approved=? WHERE id=?',
        food.id, h.partner.id, h.received_at, it.exp_date, qty, unit, kpu, approved, b.id);
    }
    await audit(user, 'UBAH', 'penerimaan', inc.code, { partner: h.partner.name });
    return { id, code: inc.code };
  });
}
async function voidIncoming(id, reason, user) {
  const inc = await q1('SELECT * FROM incoming WHERE id=?', id);
  if (!inc) throw new HttpError(404, 'Transaksi tidak ditemukan');
  if (inc.status === 'Dibatalkan') throw bad('Transaksi sudah dibatalkan');
  const why = req(reason, 'Alasan pembatalan');
  return await tx(async () => {
    const bs = await q('SELECT b.* FROM batches b JOIN incoming_items i ON i.id=b.incoming_item_id WHERE i.incoming_id=?', id);
    for (const b of bs) {
      if (b.distributed_qty + b.adjusted_qty > EPS) throw bad(`Batch ${b.code} sudah didistribusikan/disesuaikan. Batalkan distribusi terkait terlebih dahulu.`);
      if (b.approved) await movement(b.id, 'BATAL', -b.initial_qty, 'incoming', id, `Pembatalan penerimaan ${inc.code}: ${why}`, user);
      await run('UPDATE batches SET voided=1, approved=0 WHERE id=?', b.id);
    }
    await run("UPDATE incoming SET status='Dibatalkan', void_reason=?, updated_at=? WHERE id=?", why, nowStr(), id);
    await audit(user, 'BATALKAN', 'penerimaan', inc.code, why);
    return { id };
  });
}

/* ---------- distribution ---------- */
async function parseDistHeader(d) {
  const ben = await q1('SELECT * FROM beneficiaries WHERE id=?', d.beneficiary_id);
  if (!ben) throw bad('Penerima manfaat tidak ditemukan');
  return { ben, dist_at: dateTime(d.dist_at, 'Waktu distribusi'), location: req(d.location, 'Lokasi distribusi', 200),
    method: oneOf(str(d.method), C.METHODS, 'Metode distribusi'), people: Math.round(num(d.people_count, 'Jumlah individu penerima', { min: 0 })),
    portions: d.portions === '' || d.portions == null ? null : Math.round(num(d.portions, 'Jumlah porsi', { min: 0 })), staff: req(d.staff, 'Petugas penanggung jawab', 100), photos: await files(d.photos), receipt: await files(d.receipt, 'Bukti terima', 3), drive_url: driveUrl(d.drive_url), notes: str(d.notes, 1000) };
}
async function createDistribution(d, user) {
  const h = await parseDistHeader(d);
  if (h.ben.status !== 'Aktif') throw bad('Penerima manfaat tidak aktif');
  if (!Array.isArray(d.items) || !d.items.length) throw bad('Minimal satu batch makanan harus dipilih');
  if (d.items.length > 50) throw bad('Maksimal 50 baris per transaksi');
  const lines = d.items.map((it, i) => ({ batch_id: Number(it.batch_id), qty: num(it.qty, `Baris #${i + 1}: jumlah`, { gt: true }),
    weight_kg: num(it.weight_kg, `Baris #${i + 1}: berat`, { allowNull: true }) }));
  return await tx(async () => {
    const t = nowStr(); const today = todayStr();
    const code = await nextCode('OUT', h.dist_at.slice(2, 4) + h.dist_at.slice(5, 7));
    const id = Number((await run(`INSERT INTO distributions(code,dist_at,beneficiary_id,location,method,people_count,portions,staff,photos,receipt,drive_url,notes,created_by,created_at,updated_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`, code, h.dist_at, h.ben.id, h.location, h.method, h.people, h.portions, h.staff, h.photos, h.receipt, h.drive_url, h.notes, user.id, t, t)).lastInsertRowid);
    for (const l of lines) {
      const b = await q1('SELECT b.*, f.name food_name FROM batches b JOIN foods f ON f.id=b.food_id WHERE b.id=?', l.batch_id);
      if (!b) throw bad('Batch tidak ditemukan');
      if (b.voided || !b.approved) throw bad(`Batch ${b.code} tidak disetujui / ditahan sehingga tidak dapat didistribusikan`);
      if (b.exp_date && b.exp_date < today) throw bad(`Batch ${b.code} (${b.food_name}) sudah kedaluwarsa`);
      const rem = b.initial_qty - b.distributed_qty - b.adjusted_qty;
      if (l.qty > rem + EPS) throw bad(`Stok batch ${b.code} (${b.food_name}) tidak cukup: tersedia ${r3(rem)} ${b.unit}, diminta ${l.qty}`);
      const w = b.kg_per_unit != null ? r3(l.qty * b.kg_per_unit) : l.weight_kg;
      await run('UPDATE batches SET distributed_qty=distributed_qty+? WHERE id=?', l.qty, b.id);
      await run('INSERT INTO distribution_items(distribution_id,batch_id,qty,unit,weight_kg) VALUES(?,?,?,?,?)', id, b.id, l.qty, b.unit, w);
      await movement(b.id, 'KELUAR', -l.qty, 'distribution', id, `Distribusi ${code} ke ${h.ben.name}`, user);
    }
    await audit(user, 'BUAT', 'distribusi', code, { penerima: h.ben.name, baris: lines.length });
    return { id, code };
  });
}
async function updateDistribution(id, d, user) {
  const cur = await q1('SELECT * FROM distributions WHERE id=?', id);
  if (!cur) throw new HttpError(404, 'Transaksi tidak ditemukan');
  if (cur.status === 'Dibatalkan') throw bad('Transaksi yang dibatalkan tidak dapat diubah');
  const h = await parseDistHeader(d);
  return await tx(async () => {
    await run('UPDATE distributions SET dist_at=?,beneficiary_id=?,location=?,method=?,people_count=?,portions=?,staff=?,photos=?,receipt=?,drive_url=?,notes=?,updated_at=? WHERE id=?',
      h.dist_at, h.ben.id, h.location, h.method, h.people, h.portions, h.staff, h.photos, h.receipt, h.drive_url, h.notes, nowStr(), id);
    await audit(user, 'UBAH', 'distribusi', cur.code, { penerima: h.ben.name });
    return { id, code: cur.code };
  });
}
async function cancelDistribution(id, reason, user) {
  const cur = await q1('SELECT * FROM distributions WHERE id=?', id);
  if (!cur) throw new HttpError(404, 'Transaksi tidak ditemukan');
  if (cur.status === 'Dibatalkan') throw bad('Transaksi sudah dibatalkan');
  const why = req(reason, 'Alasan pembatalan');
  return await tx(async () => {
    for (const it of await q('SELECT * FROM distribution_items WHERE distribution_id=?', id)) {
      await run('UPDATE batches SET distributed_qty=distributed_qty-? WHERE id=?', it.qty, it.batch_id);
      await movement(it.batch_id, 'PEMBALIKAN', it.qty, 'distribution', id, `Pembatalan ${cur.code}: ${why}`, user);
    }
    await run("UPDATE distributions SET status='Dibatalkan', void_reason=?, updated_at=? WHERE id=?", why, nowStr(), id);
    await audit(user, 'BATALKAN', 'distribusi', cur.code, why);
    return { id };
  });
}

/* ---------- adjustment ---------- */
async function adjustBatch(batchId, d, user) {
  const b = await q1('SELECT * FROM batches WHERE id=?', batchId);
  if (!b || b.voided) throw new HttpError(404, 'Batch tidak ditemukan');
  const type = oneOf(str(d.type), C.ADJ_TYPES, 'Jenis penyesuaian');
  const qty = num(d.qty, 'Jumlah penyesuaian', { gt: true });
  const reason = req(d.reason, 'Alasan penyesuaian', 500);
  return await tx(async () => {
    const cur = await q1('SELECT * FROM batches WHERE id=?', batchId);
    const rem = cur.initial_qty - cur.distributed_qty - cur.adjusted_qty;
    if (qty > rem + EPS) throw bad(`Penyesuaian melebihi sisa stok (${r3(rem)} ${cur.unit}); stok tidak boleh negatif`);
    const w = cur.kg_per_unit != null ? r3(qty * cur.kg_per_unit) : null;
    await run('UPDATE batches SET adjusted_qty=adjusted_qty+? WHERE id=?', qty, batchId);
    await run('INSERT INTO inventory_adjustments(batch_id,type,qty,weight_kg,reason,user_id,username,created_at) VALUES(?,?,?,?,?,?,?,?)',
      batchId, type, qty, w, reason, user.id, user.username, nowStr());
    await movement(batchId, 'PENYESUAIAN', -qty, 'adjustment', batchId, `${type}: ${reason}`, user);
    await audit(user, 'PENYESUAIAN', 'stok', cur.code, { type, qty, reason });
    return { id: batchId };
  });
}

module.exports = { C, HttpError, bad, mapsUrl, str, req, oneOf, num, dateOnly, files, statusSql, REM, r3, createIncoming, updateIncoming, voidIncoming,
  createDistribution, updateDistribution, cancelDistribution, adjustBatch, FILE_RE };
