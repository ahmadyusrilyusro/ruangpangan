'use strict';
/* Modul direktori (Jadwal, Project, Event, Struktur, Kepengurusan, Alumni) — didefinisikan lewat konfigurasi;
   tabel relasional, validasi, audit, dan RBAC dibuat generik. */
const express = require('express');
const bcrypt = require('bcryptjs');
const { onInit, q, q1, run, tx, nextCode, nowStr, audit, getSettings, setSetting } = require('./db');
const { HttpError, bad, str, dateOnly } = require('./logic');

const T = (k, label, t = 'text', o = {}) => ({ k, label, t, ...o });
const STAT_PRJ = ['Perencanaan', 'Berjalan', 'Selesai', 'Ditunda', 'Dibatalkan'];
const STAT_EVT = ['Direncanakan', 'Selesai', 'Dibatalkan'];
const OPS = ['admin', 'executive']; // agenda (project, event, jadwal) dan aset: administrator dan executive

const MODS = {
  project: { table: 'projects', code: 'PRJ', label: 'Project', singular: 'Project', write: OPS, search: ['name', 'theme', 'location', 'pic'], order: 'start_date DESC, id DESC',
    fields: [T('name', 'Nama project', 'text', { req: 1, max: 150, full: 1 }), T('program', 'Program', 'enum', { opts: ['Food Rescue', 'Food Drive', 'Food Creative Campaign', 'Food Back to Nature', 'Gleaning'] }), T('theme', 'Tema', 'text', { max: 100 }), T('status', 'Status', 'enum', { opts: STAT_PRJ, def: 'Perencanaan', req: 1 }),
      T('start_date', 'Tanggal mulai', 'date', { req: 1 }), T('end_date', 'Tanggal selesai', 'date'), T('location', 'Lokasi', 'text', { max: 200 }), T('pic', 'Penanggung jawab (PIC)', 'text', { max: 100 }),
      T('partner_id', 'Mitra terkait', 'ref', { ref: { mod: 'partners' } }), T('target_beneficiaries', 'Target penerima manfaat', 'int'), T('volunteers_count', 'Jumlah relawan', 'int'), T('description', 'Deskripsi', 'longtext', { full: 1 })],
    list: ['code', 'name', 'program', 'start_date', 'location', 'pic', 'status'], filters: [{ k: 'program' }, { k: 'status' }] },
  jadwal: { table: 'schedules', code: 'JDW', label: 'Jadwal Kegiatan', singular: 'Kegiatan', write: OPS, search: ['title', 'location', 'pic'], dateField: 'start_at', order: 'start_at DESC, id DESC',
    fields: [T('title', 'Nama kegiatan', 'text', { req: 1, max: 150, full: 1 }), T('activity_type', 'Jenis kegiatan', 'enum', { opts: ['Rapat', 'Penjemputan Surplus', 'Distribusi', 'Pelatihan', 'Event', 'Lainnya'], req: 1 }), T('status', 'Status', 'enum', { opts: ['Direncanakan', 'Berlangsung', 'Selesai', 'Dibatalkan'], def: 'Direncanakan', req: 1 }),
      T('start_at', 'Mulai', 'datetime', { req: 1 }), T('end_at', 'Selesai', 'datetime'), T('location', 'Lokasi', 'text', { max: 200 }), T('pic', 'Penanggung jawab (PIC)', 'text', { max: 100 }),
      T('project_id', 'Project terkait', 'ref', { ref: { mod: 'project' } }), T('description', 'Deskripsi', 'longtext', { full: 1 })],
    list: ['code', 'title', 'activity_type', 'start_at', 'location', 'pic', 'status'], filters: [{ k: 'activity_type' }, { k: 'status' }], when: true },
  event: { table: 'events', code: 'EVT', label: 'Event', singular: 'Event', write: OPS, search: ['name', 'location', 'organizer'], order: 'event_date DESC, id DESC',
    fields: [T('name', 'Nama event', 'text', { req: 1, max: 150, full: 1 }), T('event_type', 'Jenis event', 'enum', { opts: ['Internal', 'Eksternal', 'Publik', 'Kolaborasi'], req: 1 }), T('status', 'Status', 'enum', { opts: STAT_EVT, def: 'Direncanakan', req: 1 }),
      T('event_date', 'Tanggal', 'date', { req: 1 }), T('end_date', 'Tanggal selesai', 'date'), T('location', 'Lokasi', 'text', { max: 200 }), T('organizer', 'Penyelenggara', 'text', { max: 150 }),
      T('participants', 'Jumlah peserta', 'int'), T('project_id', 'Project terkait', 'ref', { ref: { mod: 'project' } }), T('doc_url', 'Tautan dokumentasi', 'url', { max: 300 }), T('description', 'Deskripsi', 'longtext', { full: 1 })],
    list: ['code', 'name', 'event_type', 'event_date', 'location', 'participants', 'status'], filters: [{ k: 'event_type' }, { k: 'status' }] },
  struktur: { table: 'org_members', code: 'STR', label: 'Struktur Organisasi', singular: 'Anggota', write: ['admin'], search: ['name', 'position', 'division', 'team'], order: 'sort_no, id',
    fields: [T('name', 'Nama lengkap', 'text', { req: 1, max: 120 }), T('photo_url', 'Foto profil (tautan gambar)', 'url', { max: 500, hint: 'Tempel link gambar (https). Link berbagi file Google Drive juga didukung; pastikan aksesnya "siapa saja yang memiliki link".' }), T('org', 'Struktur', 'enum', { opts: ['Yayasan', 'Ruang Pangan'], req: 1 }), T('position', 'Jabatan', 'text', { req: 1, max: 120, hint: 'Ruang Pangan: President, Vice President, Team Leader, atau Team Member. Yayasan: mis. Ketua Pembina.' }),
      T('division', 'Divisi / bidang', 'text', { max: 100, hint: 'Ruang Pangan: bidang Vice President, mis. Social Impact' }), T('team', 'Tim', 'text', { max: 100 }), T('period', 'Kepengurusan / periode', 'text', { max: 40, hint: 'Awali dengan nama kepengurusan (Perdana, Bhavana, Naladhipa, Mahavira, Ghamakarta, Saivara, atau Aksanara), mis. Aksanara 2026/2027' }),
      T('member_type', 'Jenis keanggotaan (Yayasan)', 'enum', { opts: ['Anggota Tetap', 'Anggota Luar Biasa'] }), T('sort_no', 'Urutan tampil', 'int'), T('phone', 'Telepon', 'text', { max: 30 }), T('email', 'Email', 'email', { max: 120 }),
      T('status', 'Status', 'enum', { opts: ['Aktif', 'Nonaktif'], def: 'Aktif', req: 1 }), T('notes', 'Catatan', 'longtext', { full: 1 })],
    list: ['code', 'name', 'position', 'division', 'team', 'period', 'status'], filters: [{ k: 'org' }, { k: 'period', distinct: 1 }, { k: 'status' }] },
  kepengurusan: { table: 'leadership', code: 'KPG', label: 'Riwayat Kepengurusan', singular: 'Riwayat', write: ['admin'], search: ['person_name', 'position', 'division', 'period_label'], order: 'period_label DESC, id',
    fields: [T('period_label', 'Periode kepengurusan', 'text', { req: 1, max: 30, hint: 'mis. 2024–2025' }), T('person_name', 'Nama', 'text', { req: 1, max: 120 }), T('position', 'Jabatan', 'text', { req: 1, max: 120 }), T('division', 'Divisi / bidang', 'text', { max: 100 }),
      T('start_date', 'Tanggal mulai', 'date'), T('end_date', 'Tanggal berakhir', 'date'), T('notes', 'Catatan', 'longtext', { full: 1 })],
    list: ['code', 'period_label', 'person_name', 'position', 'division', 'start_date', 'end_date'], filters: [{ k: 'period_label', distinct: 1 }, { k: 'division', distinct: 1 }] },
  prosedur: { table: 'procedures', code: 'PRO', label: 'Dokumen', singular: 'Dokumen', write: ['admin'], search: ['title', 'category', 'owner', 'summary'], order: 'category, title',
    fields: [T('title', 'Nama dokumen', 'text', { req: 1, max: 150, full: 1 }), T('category', 'Kategori', 'enum', { opts: ['Penerimaan Surplus', 'Distribusi', 'Penyimpanan & Stok', 'Keamanan Pangan', 'Relawan', 'Administrasi', 'Legal & Perjanjian', 'Proposal & Laporan', 'Template', 'Lainnya'], req: 1 }),
      T('status', 'Status', 'enum', { opts: ['Draft', 'Berlaku', 'Direvisi', 'Nonaktif'], def: 'Draft', req: 1 }), T('version', 'Versi', 'text', { max: 20, hint: 'mis. 1.0' }), T('effective_date', 'Berlaku sejak', 'date'),
      T('owner', 'Penanggung jawab', 'text', { max: 100 }), T('doc_url', 'Tautan dokumen (Drive)', 'url', { max: 300 }), T('summary', 'Ringkasan / langkah utama', 'longtext', { full: 1 })],
    list: ['code', 'title', 'category', 'version', 'effective_date', 'owner', 'status', 'doc_url'], filters: [] },
  aset: { table: 'assets', code: 'AST', label: 'Aset', singular: 'Aset', write: OPS, search: ['name', 'category', 'location', 'pic', 'notes'], order: 'category, name',
    fields: [T('name', 'Nama aset', 'text', { req: 1, max: 150, full: 1 }), T('category', 'Kategori', 'enum', { opts: ['Elektronik', 'Peralatan Logistik & Dapur', 'Kendaraan', 'Perlengkapan Event', 'Furnitur', 'Media & Branding', 'Lainnya'], req: 1 }),
      T('condition', 'Kondisi', 'enum', { opts: ['Baik', 'Perlu Perbaikan', 'Rusak', 'Hilang'], def: 'Baik', req: 1 }), T('qty', 'Jumlah', 'int'), T('location', 'Lokasi penyimpanan', 'text', { max: 200 }), T('pic', 'Penanggung jawab', 'text', { max: 100 }),
      T('acquired_date', 'Tanggal perolehan', 'date'), T('source', 'Sumber perolehan', 'text', { max: 150, hint: 'mis. hibah, pembelian, pinjaman' }), T('doc_url', 'Tautan foto / dokumen (Drive)', 'url', { max: 300 }), T('notes', 'Keterangan', 'longtext', { full: 1 })],
    list: ['code', 'name', 'category', 'qty', 'condition', 'location', 'pic'], filters: [] },
  lokasi: { table: 'locations', code: 'LOK', label: 'Mitra Lokasi', singular: 'Lokasi', write: OPS, search: ['name', 'address', 'city'], order: 'name',
    fields: [T('name', 'Nama lokasi', 'text', { req: 1, max: 150, full: 1 }), T('city', 'Kota', 'text', { max: 80 }), T('address', 'Alamat', 'text', { max: 250, full: 1 }), T('maps_url', 'Tautan Google Maps', 'url', { max: 500, full: 1, hint: 'mis. https://maps.app.goo.gl/… Terisi otomatis di form Distribusi saat lokasi ini dipilih.' }),
      T('status', 'Status', 'enum', { opts: ['Aktif', 'Nonaktif'], def: 'Aktif', req: 1 }), T('notes', 'Catatan', 'longtext', { full: 1 })],
    list: ['code', 'name', 'city', 'address', 'maps_url', 'status'], filters: [{ k: 'status' }] },
  alumni: { table: 'alumni', code: 'ALM', label: 'Direktori Alumni', singular: 'Alumni', write: ['admin'], search: ['name', 'division', 'current_job', 'city', 'batch'], order: 'batch DESC, name',
    fields: [T('name', 'Nama', 'text', { req: 1, max: 120 }), T('batch', 'Angkatan', 'text', { max: 30, hint: 'mis. 2022' }), T('division', 'Divisi terakhir', 'text', { max: 100 }), T('last_position', 'Jabatan terakhir', 'text', { max: 120 }),
      T('start_year', 'Tahun bergabung', 'int'), T('end_year', 'Tahun selesai', 'int'), T('current_job', 'Pekerjaan / instansi saat ini', 'text', { max: 200 }), T('city', 'Kota', 'text', { max: 80 }),
      T('phone', 'Telepon', 'text', { max: 30 }), T('email', 'Email', 'email', { max: 120 }), T('notes', 'Catatan', 'longtext', { full: 1 })],
    list: ['code', 'name', 'batch', 'division', 'last_position', 'current_job', 'city'], filters: [{ k: 'batch', distinct: 1 }, { k: 'division', distinct: 1 }] },
};
const REF_TABLE = { partners: ['partners', 'name'], project: ['projects', 'name'], struktur: ['org_members', 'name'] };

/* skema */

/* ---- akun pengguna untuk seluruh anggota Yayasan dan Ruang Pangan (Aksanara): dibuat satu kali per database ----
   username = nama lengkap (maks. 3 kata), huruf kecil tanpa spasi/tanda baca; kata sandi awal sama untuk semua dan WAJIB diganti saat login pertama. */
const DEFAULT_MEMBER_PASSWORD = 'bertumbuh';
const usernameFrom = (name) => name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().split(/\s+/).filter(Boolean).slice(0, 3).join('').replace(/[^a-z0-9]/g, '');
async function seedMemberUsers() {
  if ((await getSettings()).seed_member_users === '1') return;
  const members = await q("SELECT name FROM org_members WHERE status='Aktif' AND (org='Yayasan' OR (org='Ruang Pangan' AND period LIKE 'Aksanara%')) ORDER BY sort_no, id");
  if (!members.length) return;
  const hash = bcrypt.hashSync(DEFAULT_MEMBER_PASSWORD, 10); const ts = nowStr(); const used = new Set((await q('SELECT username FROM users')).map((u) => u.username));
  await tx(async () => {
    for (const { name } of members) {
      let u = usernameFrom(name); if (u.length < 3) continue; let n = 2; const base = u; while (used.has(u)) u = base + n++;
      used.add(u); await run('INSERT INTO users(username,name,password_hash,role,active,must_change_password,created_at) VALUES(?,?,?,?,1,1,?)', u, name, hash, 'viewer', ts);
    }
    await setSetting('seed_member_users', '1');
  });
}
const sqlType = (t) => (t === 'int' || t === 'ref' ? 'INTEGER' : 'TEXT');
async function initTables() {
  for (const m of Object.values(MODS)) {
    await run(`CREATE TABLE IF NOT EXISTS ${m.table}(id SERIAL PRIMARY KEY, code TEXT UNIQUE NOT NULL, ${m.fields.map((f) => `${f.k} ${sqlType(f.t)}`).join(', ')},
      created_by INTEGER, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`);
    for (const f of m.fields) await run(`ALTER TABLE ${m.table} ADD COLUMN IF NOT EXISTS ${f.k} ${sqlType(f.t)}`); // migrasi kolom baru
    const df = m.dateField || m.fields.find((f) => f.t === 'date')?.k; if (df) await run(`CREATE INDEX IF NOT EXISTS ix_${m.table}_date ON ${m.table}(${df})`);
  }
}

const YAYASAN = [ // [nama, jabatan, kelompok]
  ['Ahyarudin', 'Ketua Pembina', 'Pembina'], ['Reza Latansya', 'Anggota Pembina', 'Pembina'], ['Elci Oktaria', 'Anggota Pembina', 'Pembina'],
  ['Azzahra Sefta S', 'Ketua Pengawas', 'Pengawas'], ['Denis Anelka', 'Anggota Pengawas', 'Pengawas'], ['Muhammad Rian', 'Anggota Pengawas', 'Pengawas'],
  ['Salsabila Maharani', 'Sekretaris', 'Pengurus'], ['Stevani Fifi', 'Wakil Sekretaris', 'Pengurus'], ['Ahmad Yusril', 'Ketua Pengurus', 'Pengurus'], ['Jovanca Imtinan', 'Wakil Ketua Pengurus', 'Pengurus'],
  ['Arini Dzuriati', 'Bendahara', 'Pengurus'], ['Arum Zahara', 'Wakil Bendahara', 'Pengurus'],
  ...['Zedriansyah', 'Muhammad Dhefath Raihan', 'Muhammad Azmi Ghulam Zaky', 'Muhammad Muammar Raychan', 'Nara Yaumi Azka', 'Muhammad Retdhito Nozaputra', 'Tryolla Putri Noor Harvani'].map((n) => [n, 'Anggota Pengurus', 'Pengurus']),
];
/* ---- data awal struktur organisasi (dari bagan resmi); hanya jika tabel masih kosong ---- */
async function seedOrg() {
  if ((await q1('SELECT COUNT(*) c FROM org_members')).c) return;
  const ts = nowStr(); let n = 0;
  const rows = []; const add = (org, name, position, o = {}) => { n++; rows.push([org, name, position, o, n]); };
  for (const [nama, jabatan, grup] of YAYASAN) add('Yayasan', nama, jabatan, { division: grup });
  // Ruang Pangan — Aksanara 2026/2027
  const P = 'Aksanara 2026/2027'; add('Ruang Pangan', 'Alya Adi Andrajati', 'President', { period: P });
  const VP = [
    ['Governance & Strategy', 'Calista Raihana Chandra', [['Secretary & Compliance', 'Nurfeyza Ayuna Chandra', ['Kiki Novilia Andrianes Putri', 'Kayla Zalfa Nasywa Thalita']], ['Treasury & Organizational Management', 'Tegar Ryamizard', ['Nurul Refiah', 'Syifa Binar Sayekti', 'Aprizal Anugrah P.']]]],
    ['Talent Management', 'Nazila Azzahra', [['Talent Analytic & Acquisition', 'Dela Nur Anggraini Putri', ['Dhaifira Zalfadhia Hadyansa', 'Syaqira Hammam', 'M. Mufid Akbar', 'M. Rafli Firmansyah']], ['Talent Quality', 'Azizah Nurul Fahmi Kurnia', ['Al Ikhsan Prasetyo', 'Jennifer Alberta W.', 'Reyhan Atthariq', 'Sofi Amalia Yusika']], ['Talent Experience', 'Nova Fitriani', ['M. Fachri Primatama', 'Tanqila Adiba', 'Flora Bintang A.', 'Malik Badruzzaman']]]],
    ['Social Impact', 'Massara Hannifa', [['Food Sustainability & Campaign', 'Ravi Nur Alfarizie', ['Regita Amelia Winarta', 'Danah Mutiara', 'Muhammad Bob Ivan', 'Brigitta Chery', 'Siti Anisa Mariam', 'Govin Gautama', 'Allysa Jasmine P.', 'Damai Syafiqa']], ['Food Rescue and Food Drive', "Annisa Nur'aini Agustin", ['Niken Ayu Caila Putri', 'M. Fabiean Putra', 'Rio Fernando', 'Citra Ayu Maharani']]]],
    ['Public Relation', 'Devi Permatasari', [['Business Development', 'Carlos Roberto', ['Syafa Riza Azahra', 'Zaskia Syahlaa', 'Masella Putriana', 'Vidky Rafly S.']], ['Outreach Relations and Partnership', 'Rahmat Hidayat', ['Khanum Nuraini Dameria', 'Rannisa Rizkiana P.', 'Selvy Amelia', 'Dwi Bayu Tata S.']]]],
    ['Media & Creative', 'Rizqiana Amaliya Putri', [['Social Media Specialist', 'Cahayassa Pratama', ['Abyan Arif Kurniawan', 'Tiara Aprilia', 'Nashita Shafiyah']], ['Design Creative', 'Ashwa Nur Afifah', ['M. Hanif Zaidil', 'Nabila Hidayatullah', 'Septi Uli Artha P.']]]],
  ];
  for (const [div, vp, teams] of VP) { add('Ruang Pangan', vp, 'Vice President', { division: div, period: P });
    for (const [team, lead, members] of teams) { add('Ruang Pangan', lead, 'Team Leader', { division: div, team, period: P }); for (const m of members) add('Ruang Pangan', m, 'Team Member', { division: div, team, period: P }); } }
  for (const [org, name, position, o, no] of rows) await run('INSERT INTO org_members(code,name,org,position,division,team,period,sort_no,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)', await nextCode('STR'), name, org, position, o.division || null, o.team || null, o.period || null, no, 'Aktif', ts, ts);
}
/* ---- struktur Ruang Pangan Saivara 2025/2026 (sekali per database; dari bagan resmi) ---- */
const SAIVARA = {
  executive: [['Zedriansyah', 'President'], ['Muhammad Dhefath Raihan', 'Vice President External'], ['Muhammad Azmi Ghulam Zaky', 'Vice President Internal'], ['Muhammad Retdhito Nozaputra', 'General Secretary 1'], ['Nara Yaumi Azka', 'General Secretary 2'], ['Muhammad Muammar Raychan', 'General Treasurer 1'], ['Tryolla Putri Noor Harvani', 'General Treasurer 2']],
  departments: [
    ['Social Impact', 'Salma Salsabila', [
      ['Food Creative Campaign', 'Hikmah Rojabiyah', ['Regita Amelia Winarta', 'Brigitta Chery Pradita', 'Massara Hannifa', 'Ravi Nur Alfarizie']],
      ['Food Back to Nature and Gleaning', 'Rosa Arum Kinasih', ['M. Zikriyan', 'Niken Ayu Caila Putri', 'Raihan Eka Darma', 'Danah Mutiara']],
      ['Food Rescue and Food Drive', 'Carlos Roberto', ['Nurul Refiah', 'Annisa Nur’aini Agustin', 'Syifa Binar Sayekti', 'Alya Najwa Ramadhani']]]],
    ['Talent Management', 'Alya Adi Andrajati', [
      ['Talent Analytics', 'Calista Raihana Chandra', ['Addin Hidayatul Khasanah', 'Dafit Permana', 'Dhaifira Zalfadhia Hadyansa']],
      ['Talent Quality', 'Nurfeyza Ayuna Chandra', ['Azizah Nurul Fahmi Kurnia', 'Muhammad Rasyad Hilmy', 'Muhammad Bob Ivan', 'Dela Nur Anggraini Putri']],
      ['Talent Experience', 'Amelda Shalsabila Putri', ['Zaskia Syahlaa', 'Nova Fitriani', 'Nazila Azzahra', 'Robi Nopandi']]]],
    ['Public Relation', 'Ilham Abi Yansyah', [
      ['Outreach Relation and Partnership', 'Ali Akbar Raksa Gandi', ['Kayla Zalfa Nasywa Thalita', 'Alya Syahiera Kamania', 'Bunga Syavira Arip', 'Rahmat Hidayat']],
      ['Business Development', 'Tegar Ryamizard', ['Amanda Ramadhani', 'Devi Permatasari', 'Syafa Riza Azahra', 'Kiki Novilia Andrianes Putri']]]],
    ['Media & Creative', 'Atania Bilqis', [
      ['Design Creative', 'Ashwa Nur Afifah', ['Khanum Nuraini Dameria', 'Susana', 'Bagus Kurniawan']],
      ['Social Media Specialist', 'Rizqiana Amaliya Putri', ['Cahayassa Pratama', 'Abyan Arif Kurniawan']]]],
  ],
};
async function seedSaivara() {
  if ((await getSettings()).seed_saivara === '1') return;
  const P = 'Saivara 2025/2026'; const ts = nowStr(); let n = (await q1('SELECT COALESCE(MAX(sort_no),0) m FROM org_members')).m;
  const add = async (name, position, division, team) => run('INSERT INTO org_members(code,name,org,position,division,team,period,sort_no,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)', await nextCode('STR'), name, 'Ruang Pangan', position, division || null, team || null, P, ++n, 'Aktif', ts, ts);
  for (const [name, pos] of SAIVARA.executive) await add(name, pos, pos === 'President' ? null : 'Executive', null);
  for (const [div, head, teams] of SAIVARA.departments) {
    await add(head, 'Department Head', div, null);
    for (const [team, lead, members] of teams) { await add(lead, 'Team Leader', div, team); for (const m of members) await add(m, 'Team Member', div, team); }
  }
  await setSetting('seed_saivara', '1');
}
onInit(async () => {
  await initTables();
  await tx(async () => { // lokasi awal Mitra Lokasi (idempoten; penanda dicek di dalam tx)
    if ((await getSettings()).seed_lokasi === '1') return; const ts = nowStr();
    await run('INSERT INTO locations(code,name,city,maps_url,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?)', await nextCode('LOK'), 'Kesekretariatan Ruang Pangan', 'Bandar Lampung', 'https://maps.app.goo.gl/if1Qu97JmKmfK1JD9', 'Aktif', ts, ts);
    await setSetting('seed_lokasi', '1');
  });
  /* dua agenda contoh (sekali): satu project dan satu event, agar halaman Agenda dan Homepage langsung terisi */
  if (process.env.SEED_SAMPLE_AGENDA !== '0' && (await getSettings()).seed_agenda !== '1') {
    const ts = nowStr();
    await run('INSERT INTO projects(code,name,program,theme,status,start_date,end_date,location,pic,description,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)', await nextCode('PRJ'), 'Car Free Day Edition', 'Food Creative Campaign', 'Kampanye pangan di Car Free Day', 'Perencanaan', '2026-12-06', '2026-12-06', 'Bandar Lampung', 'Tim Social Impact', 'Contoh agenda: kampanye penyelamatan pangan dan ajakan relawan di area Car Free Day.', ts, ts);
    await run('INSERT INTO events(code,name,event_type,status,event_date,location,organizer,description,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)', await nextCode('EVT'), 'Aksanara One Fine Day', 'Internal', 'Direncanakan', '2026-12-13', 'Bandar Lampung', 'Pengurus Ruang Pangan Aksanara', 'Contoh agenda: hari kebersamaan seluruh pengurus dan relawan Ruang Pangan Aksanara.', ts, ts);
    await setSetting('seed_agenda', '1');
  }
  await tx(seedOrg);
  await tx(async () => { // migrasi satu kali: jabatan Yayasan versi lama → kelompok Pembina/Pengawas/Pengurus + anggota pengurus
    if (!await q1("SELECT 1 FROM org_members WHERE org='Yayasan' LIMIT 1") || await q1("SELECT 1 FROM org_members WHERE org='Yayasan' AND position='Anggota Pembina'")) return;
    const ts = nowStr(); let n = (await q1('SELECT COALESCE(MAX(sort_no),0) m FROM org_members')).m;
    for (const [nama, jabatan, grup] of YAYASAN) {
      const r = await run("UPDATE org_members SET position=?, division=?, updated_at=? WHERE org='Yayasan' AND name=?", jabatan, grup, ts, nama);
      if (!r.changes) await run('INSERT INTO org_members(code,name,org,position,division,sort_no,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?)', await nextCode('STR'), nama, 'Yayasan', jabatan, grup, ++n, 'Aktif', ts, ts);
    }
  });
  await run("UPDATE org_members SET position='Team Member' WHERE org='Ruang Pangan' AND position='Anggota'");
  await seedMemberUsers();
  await tx(seedSaivara);

});

async function clean(m, body, id = 0) {
  const o = {};
  for (const f of m.fields) {
    let v = body[f.k]; v = v === '' || v == null ? null : v;
    if (v == null && f.def && !id) v = f.def;
    if (v == null) { if (f.req) throw bad(`${f.label} wajib diisi`); o[f.k] = null; continue; }
    switch (f.t) {
      case 'text': case 'longtext': o[f.k] = str(v, f.t === 'longtext' ? 2000 : f.max || 200); break;
      case 'enum': if (!f.opts.includes(v)) throw bad(`${f.label} tidak valid`); o[f.k] = v; break;
      case 'date': o[f.k] = dateOnly(v, f.label, true); break;
      case 'datetime': { const s = str(v, 19); if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(s) || isNaN(Date.parse(s))) throw bad(`${f.label} tidak valid`); o[f.k] = s.length === 16 ? s + ':00' : s; break; }
      case 'int': { const n = Number(v); if (!Number.isInteger(n) || n < 0 || n > 1e9) throw bad(`${f.label} harus berupa bilangan bulat ≥ 0`); o[f.k] = n; break; }
      case 'email': { const e = str(v, 120); if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) throw bad('Format email tidak valid'); o[f.k] = e; break; }
      case 'url': { const u = str(v, 300); if (!/^https?:\/\/\S+$/i.test(u)) throw bad(`${f.label} harus diawali http:// atau https://`); o[f.k] = u; break; }
      case 'ref': { const n = Number(v); const [tb] = REF_TABLE[f.ref.mod]; if (!await q1(`SELECT 1 FROM ${tb} WHERE id=?`, n)) throw bad(`${f.label} tidak ditemukan`); if (f.ref.mod === 'struktur' && id && n === id) throw bad('Atasan tidak boleh diri sendiri'); o[f.k] = n; break; }
    }
  }
  for (const f of m.fields) if (f.t === 'date' || f.t === 'datetime') { /* urutan tanggal */ }
  if (m.table === 'projects' && o.end_date && o.end_date < o.start_date) throw bad('Tanggal selesai tidak boleh sebelum tanggal mulai');
  if (m.table === 'events' && o.end_date && o.end_date < o.event_date) throw bad('Tanggal selesai tidak boleh sebelum tanggal mulai');
  if (m.table === 'schedules' && o.end_at && o.end_at < o.start_at) throw bad('Waktu selesai tidak boleh sebelum waktu mulai');
  if (m.table === 'alumni' && o.start_year && o.end_year && o.end_year < o.start_year) throw bad('Tahun selesai tidak boleh sebelum tahun bergabung');
  if (m.table === 'org_members' && id && o.parent_id) { // cegah siklus
    let p = o.parent_id; for (let i = 0; i < 50 && p; i++) { if (p === id) throw bad('Atasan menyebabkan siklus struktur'); p = (await q1('SELECT parent_id FROM org_members WHERE id=?', p))?.parent_id; }
  }
  return o;
}
const linkMember = async (id, name) => { const hit = require('./members').matchName(name); await run('UPDATE org_members SET member_no=? WHERE id=?', hit ? hit.id : null, id); };
const like = (s) => '%' + String(s).replace(/[\\%_]/g, (c) => '\\' + c) + '%';
const profilePhotoSel = "(SELECT up.photo_formal FROM user_profiles up JOIN users us ON us.id=up.user_id WHERE us.active=1 AND up.photo_formal IS NOT NULL AND ((t.member_no IS NOT NULL AND us.member_no=t.member_no) OR lower(us.name)=lower(t.name)) ORDER BY (us.member_no=t.member_no) DESC NULLS LAST LIMIT 1) AS profile_photo";
const refSel = (m) => (m.table === 'org_members' ? [profilePhotoSel] : []).concat(m.fields.filter((f) => f.t === 'ref').map((f) => { const [tb, lb] = REF_TABLE[f.ref.mod]; return `(SELECT ${lb} FROM ${tb} WHERE id=t.${f.k}) AS ${f.k}_label`; }));

module.exports = function directories({ auth, idem }) {
  const r = express.Router();
  r.use(auth);
  r.get('/meta', async (req, res) => { const dokAdd = await require('./akses').canAdd(req.user, 'dokumen'); res.json(Object.fromEntries(Object.entries(MODS).map(([k, m]) => [k, { label: m.label, singular: m.singular, fields: m.fields, list: m.list, filters: m.filters, when: !!m.when, tree: !!m.tree, canWrite: k === 'prosedur' || k === 'aset' ? req.user.role === 'admin' : m.write.includes(req.user.role), canAdd: k === 'prosedur' || k === 'aset' ? dokAdd : m.write.includes(req.user.role) }]))); });
  const mod = (req) => { const m = MODS[req.params.mod]; if (!m) throw new HttpError(404, 'Modul tidak ditemukan'); if (req.user.role === 'alumni' && req.params.mod !== 'struktur') throw new HttpError(403, 'Menu ini tidak tersedia untuk kewenangan Alumni'); return m; };
  const writer = (req, m) => { if (!m.write.includes(req.user.role)) throw new HttpError(403, 'Anda tidak memiliki izin untuk tindakan ini'); };

  r.get('/:mod/distinct/:k', async (req, res) => { const m = mod(req); if (!m.fields.some((f) => f.k === req.params.k)) throw bad('Kolom tidak valid'); res.json((await q(`SELECT DISTINCT ${req.params.k} v FROM ${m.table} WHERE ${req.params.k} IS NOT NULL AND ${req.params.k}<>'' ORDER BY 1`)).map((x) => x.v)); });
  r.get('/:mod', async (req, res) => {
    const m = mod(req); let w = 'WHERE 1=1'; const a = [];
    if (req.query.q) { w += ' AND (' + m.search.map((c) => `t.${c} LIKE ? ESCAPE '\\'`).join(' OR ') + ')'; m.search.forEach(() => a.push(like(req.query.q))); }
    for (const f of m.filters || []) if (req.query[f.k]) { w += ` AND t.${f.k}=?`; a.push(req.query[f.k]); }
    let order = m.order;
    if (m.dateField) {
      const now = nowStr();
      if (req.query.when === 'upcoming') { w += ` AND t.${m.dateField}>=?`; a.push(now); order = `${m.dateField} ASC, id`; } else if (req.query.when === 'past') { w += ` AND t.${m.dateField}<?`; a.push(now); }
      if (/^\d{4}-\d{2}-\d{2}$/.test(req.query.from || '')) { w += ` AND substr(t.${m.dateField},1,10)>=?`; a.push(req.query.from); }
      if (/^\d{4}-\d{2}-\d{2}$/.test(req.query.to || '')) { w += ` AND substr(t.${m.dateField},1,10)<=?`; a.push(req.query.to); }
    }
    const all = req.query.all === '1'; const limit = all ? 500 : Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 10)); const p = all ? 1 : Math.max(1, parseInt(req.query.page, 10) || 1);
    const total = (await q1(`SELECT COUNT(*) c FROM ${m.table} t ${w}`, ...a)).c;
    const rows = await q(`SELECT t.*${refSel(m).map((x) => ', ' + x).join('')} FROM ${m.table} t ${w} ORDER BY ${order.replace(/\b(start_at|start_date|event_date|period_label|batch|division|name)\b/g, 't.$1')} LIMIT ${limit} OFFSET ${(p - 1) * limit}`, ...a);
    res.json({ rows, total, page: p, pages: Math.max(1, Math.ceil(total / limit)), limit });
  });
  r.get('/:mod/:id', async (req, res) => {
    const m = mod(req); const row = await q1(`SELECT t.*${refSel(m).map((x) => ', ' + x).join('')} FROM ${m.table} t WHERE t.id=?`, req.params.id); if (!row) throw new HttpError(404, 'Data tidak ditemukan');
    res.json(row);
  });
  const DOK = { prosedur: 1, aset: 1 }; // Direktori Dokumen dan Aset: tambah lewat otorisasi menu "dokumen", ubah admin saja
  r.post('/:mod', idem, async (req, res) => {
    const m = mod(req); if (DOK[req.params.mod]) { if (!(await require('./akses').canAdd(req.user, 'dokumen'))) throw new HttpError(403, 'Anda belum diberi akses menambah pada menu Direktori Dokumen dan Aset. Hubungi administrator.'); } else writer(req, m); const d = await clean(m, req.body); const t = nowStr(); const keys = m.fields.map((f) => f.k);
    const out = await tx(async () => {
      const code = await nextCode(m.code);
      const id = Number((await run(`INSERT INTO ${m.table}(code,${keys.join(',')},created_by,created_at,updated_at) VALUES(?,${keys.map(() => '?').join(',')},?,?,?)`, code, ...keys.map((k) => d[k]), req.user.id, t, t)).lastInsertRowid);
      if (m.table === 'org_members') await linkMember(id, d.name);
      await audit(req.user, 'BUAT', m.label.toLowerCase(), code, d[keys[0]], req.ip); return { id, code };
    });
    res.status(201).json(out);
  });
  r.put('/:mod/:id', async (req, res) => {
    const m = mod(req); if (DOK[req.params.mod]) { if (req.user.role !== 'admin') throw new HttpError(403, 'Hanya administrator yang dapat mengubah'); } else writer(req, m); const cur = await q1(`SELECT * FROM ${m.table} WHERE id=?`, req.params.id); if (!cur) throw new HttpError(404, 'Data tidak ditemukan');
    const d = await clean(m, req.body, cur.id); const keys = m.fields.map((f) => f.k);
    await run(`UPDATE ${m.table} SET ${keys.map((k) => k + '=?').join(',')}, updated_at=? WHERE id=?`, ...keys.map((k) => d[k]), nowStr(), cur.id);
    if (m.table === 'org_members') await linkMember(cur.id, d.name);
    await audit(req.user, 'UBAH', m.label.toLowerCase(), cur.code, d[keys[0]], req.ip); res.json({ id: cur.id, code: cur.code });
  });
  /* hapus: hanya administrator, khusus Agenda (project, event, jadwal) */
  r.delete('/:mod/:id', async (req, res) => {
    const m = mod(req); if (!['project', 'event', 'jadwal'].includes(req.params.mod)) throw new HttpError(405, 'Modul ini tidak dapat dihapus');
    if (req.user.role !== 'admin') throw new HttpError(403, 'Hanya administrator yang dapat menghapus');
    const cur = await q1(`SELECT * FROM ${m.table} WHERE id=?`, req.params.id); if (!cur) throw new HttpError(404, 'Data tidak ditemukan');
    await run(`DELETE FROM ${m.table} WHERE id=?`, cur.id); await audit(req.user, 'HAPUS', m.label.toLowerCase(), cur.code, cur[m.fields[0].k], req.ip); res.json({ ok: true });
  });
  return r;
};
module.exports.MODS = MODS;
