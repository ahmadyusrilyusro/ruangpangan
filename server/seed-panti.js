'use strict';
/* Data awal Direktori Mitra Penerima Manfaat: daftar panti asuhan/yayasan hasil pendataan Ruang Pangan (server/data/panti-asuhan.json).
   Idempoten dan aman dijalankan banyak instance bersamaan: penanda diperiksa di dalam tx() (advisory lock); nama yang sudah ada dilewati. */
const { q, run, tx, onInit, nextCode, nowStr, todayStr, getSettings, setSetting } = require('./db');
const DATA = require('./data/panti-asuhan.json');
const key = (n) => String(n).toLowerCase().replace(/[^a-z0-9]/g, '');
onInit(() => tx(async () => {
  if ((await getSettings()).seed_panti_2026 === '1') return;
  const have = new Set((await q('SELECT name FROM beneficiaries')).map((x) => key(x.name))); const t = nowStr();
  for (const d of DATA) {
    if (have.has(key(d.name))) continue;
    await run('INSERT INTO beneficiaries(code,name,category,contact_person,phone,address,city,est_people,reg_date,status,notes,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)',
      await nextCode('PNM'), d.name, 'Panti Asuhan', d.contact_person || null, d.phone || null, d.address, d.city, d.est_people, todayStr(), 'Aktif', d.notes || null, t, t);
  }
  await setSetting('seed_panti_2026', '1');
}));
