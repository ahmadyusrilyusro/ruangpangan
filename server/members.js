'use strict';
/* Registri Nomor Anggota (HDLRP….) — nomor ID bersifat "given": berasal dari daftar resmi, tidak diisi/diubah sendiri oleh anggota.
   Nama pengguna dicocokkan ke registri secara berurutan: (1) sama persis setelah normalisasi, (2) singkatan/awalan (mis. "M." = Muhammad,
   "Aprizal Anugrah P." = Aprizal Anugrah Pratama), (3) selisih ejaan kecil. Hanya hasil TUNGGAL yang dipakai; sisanya dibiarkan kosong
   agar admin menetapkannya manual di Pengaturan > Pengguna. */
const bcrypt = require('bcryptjs');
const { onInit, q, q1, run, tx, nowStr, nextCode, getSettings, setSetting } = require('./db');
const REGISTRY = JSON.parse(require('fs').readFileSync(require('path').join(__dirname, 'data', 'members.json'), 'utf8'));

const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
const lev = (a, b) => { const d = Array.from({ length: a.length + 1 }, (_, i) => [i]); for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); return d[a.length][b.length]; };
const MUH = new Set(['muhammad', 'mohammad', 'muhamad', 'mohamad', 'moh', 'muh']);
const tokOk = (t, r) => t === r || (t.length <= 2 && (r.startsWith(t) || (t === 'm' && MUH.has(r)))) || (t.length >= 3 && r.startsWith(t) && t.length >= r.length - 3);

/* penetapan manual yang sudah dikonfirmasi (nama di daftar resmi terpotong) */
const ALIAS = { 'dela nur anggraini putri': 'HDLRP2522', 'azizah nurul fahmi kurnia': 'HDLRP2525' };

/* pilih satu entri registri untuk sebuah nama, atau null bila tidak ada / ambigu */
function matchName(name, rows = REGISTRY) {
  const k = norm(name); if (!k) return null; const kt = k.split(' ');
  if (ALIAS[k] && rows.find((r) => r.id === ALIAS[k])) return { ...rows.find((r) => r.id === ALIAS[k]), how: 'dikonfirmasi manual' };
  const exact = rows.filter((r) => norm(r.name) === k); if (exact.length === 1) return { ...exact[0], how: 'sama persis' };
  if (exact.length > 1) return null;
  const ab = rows.filter((r) => { const rt = norm(r.name).split(' '); return kt.length >= 2 && rt.length >= kt.length && kt.every((t, i) => tokOk(t, rt[i])) && rt.length - kt.length <= 2; });
  if (ab.length === 1) return { ...ab[0], how: 'singkatan/awalan' };
  const fz = rows.filter((r) => { const rn = norm(r.name); return Math.abs(rn.length - k.length) <= 4 && lev(rn, k) <= Math.max(2, Math.floor(k.length / 8)); });
  if (fz.length === 1) return { ...fz[0], how: 'selisih ejaan' };
  return null;
}

/* username = nama lengkap huruf kecil tanpa spasi/tanda baca, maksimal 3 kata (aturan yang sama dengan akun anggota struktur) */
const usernameFrom = (name) => String(name).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().split(/\s+/).filter(Boolean).slice(0, 3).join('').replace(/[^a-z0-9]/g, '');
const DEFAULT_PASSWORD = 'bertumbuh';

onInit(async () => {
  await run('CREATE TABLE IF NOT EXISTS member_registry(member_no TEXT PRIMARY KEY, name TEXT NOT NULL)');
  await run('ALTER TABLE users ADD COLUMN IF NOT EXISTS member_no TEXT');
  await run('CREATE UNIQUE INDEX IF NOT EXISTS ux_users_member_no ON users(member_no) WHERE member_no IS NOT NULL');
  for (const r of REGISTRY) await run('INSERT INTO member_registry(member_no,name) VALUES(?,?) ON CONFLICT(member_no) DO UPDATE SET name=excluded.name', r.id, r.name);
  /* HDLRP2324 kini milik Yosnita Anggriani; Heika Sazaki dipindah ke HDLRP2365: akun Heika (username dan profil) ikut pindah nomor, lalu akun Yosnita dibuat di bawah. Sekali jalan (kondisi nomor lama). */
  await run("UPDATE users SET member_no='HDLRP2365' WHERE member_no='HDLRP2324' AND name='Heika Sazaki' AND NOT EXISTS (SELECT 1 FROM users x WHERE x.member_no='HDLRP2365')");
  const taken = new Set((await q('SELECT member_no FROM users WHERE member_no IS NOT NULL')).map((x) => x.member_no));
  for (const u of await q("SELECT id,name FROM users WHERE member_no IS NULL AND username<>'admin' ORDER BY id")) {
    const m = matchName(u.name); if (!m || taken.has(m.id)) continue;
    taken.add(m.id); await run('UPDATE users SET member_no=? WHERE id=?', m.id, u.id);
  }
  /* label status di Direktori Alumni per pengguna (Aktif/Alumni/Gagal); kosong = otomatis (Aktif bila di struktur Aksanara, selain itu Alumni). Diubah admin di Pengaturan › Pengguna. */
  await run('DO $$ BEGIN ALTER TABLE users ADD COLUMN IF NOT EXISTS dir_label TEXT; EXCEPTION WHEN duplicate_column THEN NULL; END $$'); // aman bila beberapa instance serverless start bersamaan
  /* struktur organisasi ↔ akun: foto profil ditautkan lewat Nomor ID (bukan hanya kesamaan nama, karena nama di profil dapat diperbarui) */
  await run('ALTER TABLE org_members ADD COLUMN IF NOT EXISTS member_no TEXT');
  for (const o of await q('SELECT id,name FROM org_members WHERE member_no IS NULL')) { const m = matchName(o.name); if (m) await run('UPDATE org_members SET member_no=? WHERE id=?', m.id, o.id); }
  /* migrasi peran lama → kewenangan (sekali; idempotent): staff → reguler; viewer: President/Vice President Aksanara → executive,
     anggota struktur Ruang Pangan Aksanara lainnya → reguler, selebihnya (alumni) → alumni */
  const aktif = "EXISTS(SELECT 1 FROM org_members o WHERE o.member_no=u.member_no AND o.status='Aktif' AND o.org='Ruang Pangan' AND o.period LIKE 'Aksanara%'"; 
  await run("UPDATE users u SET role='reguler' WHERE u.role='staff'");
  await run(`UPDATE users u SET role='executive' WHERE u.role='viewer' AND ${aktif} AND o.position IN ('President','Vice President'))`);
  await run(`UPDATE users u SET role='reguler' WHERE u.role='viewer' AND ${aktif})`);
  await run("UPDATE users u SET role='alumni' WHERE u.role='viewer'");
  /* akun untuk setiap anggota di registri yang belum punya akun (alumni): sandi awal sama, wajib diganti saat login pertama */
  const have = new Set((await q('SELECT member_no FROM users WHERE member_no IS NOT NULL')).map((x) => x.member_no)); const todo = REGISTRY.filter((r) => !have.has(r.id));
  if (todo.length) {
    const hash = bcrypt.hashSync(DEFAULT_PASSWORD, 10); const ts = nowStr(); const used = new Set((await q('SELECT username FROM users')).map((x) => x.username));
    await tx(async () => {
      for (const r of todo) {
        let u = usernameFrom(r.name); if (u.length < 3) u = 'anggota' + r.id.slice(5); const base = u; let n = 2; while (used.has(u)) u = base + n++;
        used.add(u); await run("INSERT INTO users(username,name,member_no,password_hash,role,active,must_change_password,created_at) VALUES(?,?,?,?,'alumni',1,1,?)", u, r.name, r.id, hash, ts);
      }
    });
  }
  // setelah seluruh akun bermigrasi: hanya empat kewenangan yang sah
  // idempoten dan aman bila beberapa instance serverless menjalankan inisialisasi bersamaan (tanpa DROP lalu ADD)
  await run(`DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='users_kewenangan_check' AND conrelid='users'::regclass) THEN
      ALTER TABLE users ADD CONSTRAINT users_kewenangan_check CHECK (role IN ('admin','executive','reguler','alumni'));
    END IF;
  EXCEPTION WHEN duplicate_object THEN NULL; END $$`);
  /* struktur Ruang Pangan kepengurusan Perdana (sekali per database; tanpa tahun karena belum diketahui): Founders, lalu tiga department.
     Nomor ID ditetapkan langsung (nama di bagan lebih lengkap daripada di registri). */
  { // pemeriksaan penanda dilakukan di dalam transaksi (terkunci) agar instance serverless yang start bersamaan tidak memasukkan data dua kali
    const P = 'Perdana September 2020 - Desember 2021'; const ts = nowStr(); let n = (await q1('SELECT COALESCE(MAX(sort_no),0) m FROM org_members')).m;
    const add = async (name, no, position, division) => run('INSERT INTO org_members(code,name,org,position,division,period,member_no,sort_no,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)', await nextCode('STR'), name, 'Ruang Pangan', position, division, P, no, ++n, 'Aktif', ts, ts);
    await tx(async () => {
      if ((await getSettings()).seed_perdana === '1') return;
      n = (await q1('SELECT COALESCE(MAX(sort_no),0) m FROM org_members')).m;
      await add('Ahyarudin', 'HDLRP2002', 'Co Founder', 'Founders'); await add('Reza Latansya', 'HDLRP2001', 'Founder', 'Founders'); await add('Elci Oktaria', 'HDLRP2003', 'Co Founder', 'Founders');
      for (const [div, list] of [['Social Impact', [['Dimas Ferdiansyah', 'HDLRP2006'], ['Denis Anelka', 'HDLRP2004'], ['Dian Anjar Sari', 'HDLRP2007'], ['Ahmad Yusril', 'HDLRP2005']]],
        ['Public Relation', [['Sahrul Ari Irawan', 'HDLRP2008'], ['Wahyu Pratama', 'HDLRP2009'], ['Muhammad Rian Hidayat', 'HDLRP2010'], ['Arda Kurnia', 'HDLRP2011']]],
        ['Media & Creative', [['Ade Asep Kurnia', 'HDLRP2012'], ['Azzahra Sefta Soleha', 'HDLRP2013'], ['Dira Nurul Aini', 'HDLRP2014'], ['Meirda Yanti', 'HDLRP2015']]]]) {
        for (const [name, no, pos] of list) await add(name, no, pos || 'Team Member', div);
      }
      await setSetting('seed_perdana', '1');
    });
  }
  /* struktur Ruang Pangan kepengurusan Naladhipa (sekali per database; tanpa tahun karena belum diketahui). Nama mengikuti registri anggota. */
  { // pemeriksaan penanda dilakukan di dalam transaksi (terkunci) agar instance serverless yang start bersamaan tidak memasukkan data dua kali
    const P = 'Naladhipa'; const ts = nowStr(); let n = (await q1('SELECT COALESCE(MAX(sort_no),0) m FROM org_members')).m;
    const add = async (name, no, position, division) => run('INSERT INTO org_members(code,name,org,position,division,period,member_no,sort_no,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)', await nextCode('STR'), name, 'Ruang Pangan', position, division, P, no, ++n, 'Aktif', ts, ts);
    await tx(async () => {
      if ((await getSettings()).seed_naladhipa === '1') return;
      n = (await q1('SELECT COALESCE(MAX(sort_no),0) m FROM org_members')).m;
      await add('Azzahra Sefta Soleha', 'HDLRP2013', 'President', null); await add('Siti Maryani', 'HDLRP2210', 'General Secretary', 'Executive'); await add('Az Zahra Fithri Salsabia', 'HDLRP2221', 'General Treasurer', 'Executive');
      const D = [['Talent Management', ['Arini Dzuriati Fayza', 'HDLRP2218'], ['Safromi', 'HDLRP2205'], [['Friski Fahira', 'HDLRP2326'], ['Mutia Rahmanita', 'HDLRP2225'], ['Muhammad Alfian Jamal', 'HDLRP2325']]],
        ['Public Relation', ['Salsabila Maharani', 'HDLRP2215'], ['Maula Arifatuzzakiyah', 'HDLRP2208'], [['Azetya Ayu Prasasti', 'HDLRP2303'], ['Afra Syadza', 'HDLRP2301'], ['Lusia Dhea Mutiara', 'HDLRP2302'], ['Winengsih Sri Rahayu', 'HDLRP2305'], ['Naufal Akmal Raihan', 'HDLRP2304'], ['Andre Setiawan', 'HDLRP2307'], ['Eko Ramadhan', 'HDLRP2309'], ['Stevani Fifi', 'HDLRP2306'], ['Redi Yansah', 'HDLRP2308']]],
        ['Social Impact', ['Yoga Adit Ramadhani', 'HDLRP2207'], ['Siti Amanda Anisatuz Zahra', 'HDLRP2206'], [['Arum Zahara', 'HDLRP2319'], ['Cahaya Salsabia', 'HDLRP2321'], ['Iqbal Zulkarnain', 'HDLRP2320'], ['Rizki Pebrianto', 'HDLRP2323'], ['Andru Fakhrial Saleh', 'HDLRP2322'], ['Eka Safitri', 'HDLRP2318'], ['Muhammad Varhisky', 'HDLRP2327']]],
        ['Media & Creative', ['Jovanca Imtinan', 'HDLRP2313'], ['Annisa Lutfiya Effendi', 'HDLRP2314'], [['Tina Pratiwi', 'HDLRP2316'], ['Andrean Johandra', 'HDLRP2317'], ['Rini Apriliyani', 'HDLRP2312'], ['Yosnita Anggriani', 'HDLRP2324'], ['Lutifa Ayu Fakhira', 'HDLRP2315']]]];
      for (const [div, head, vice, members] of D) {
        if (head) await add(head[0], head[1], 'Department Head', div); if (vice) await add(vice[0], vice[1], 'Vice Department Head', div);
        for (const [name, no] of members) await add(name, no, 'Team Member', div);
      }
      await setSetting('seed_naladhipa', '1');
    });
  }
  /* struktur Ruang Pangan kepengurusan Ghamakarta (sekali per database; tanpa tahun karena belum diketahui). Nomor ID ditetapkan langsung. */
  {
    const P = 'Ghamakarta'; const ts = nowStr(); let n = 0;
    const add = async (name, no, position, division, team) => run('INSERT INTO org_members(code,name,org,position,division,team,period,member_no,sort_no,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)', await nextCode('STR'), name, 'Ruang Pangan', position, division, team || null, P, no, ++n, 'Aktif', ts, ts);
    await tx(async () => {
      if ((await getSettings()).seed_ghamakarta === '1') return;
      n = (await q1('SELECT COALESCE(MAX(sort_no),0) m FROM org_members')).m;
      await add('Jovanca Imtinan', 'HDLRP2313', 'President', null); await add('Annisa Lutfiya Effendi', 'HDLRP2314', 'Vice President', 'Executive');
      await add('Friski Fahira', 'HDLRP2326', 'General Secretary 1', 'Executive'); await add('Yosnita Anggriani', 'HDLRP2324', 'General Secretary 2', 'Executive');
      await add('Lusia Dhea Mutiara', 'HDLRP2302', 'General Treasurer 1', 'Executive'); await add('Afra Syadza', 'HDLRP2301', 'General Treasurer 2', 'Executive');
      const D = [
        ['Social Impact', ['Muhammad Dhefath Raihan', 'HDLRP2350'], [
          ['Food Creative Campaign', ['Nurfeyza Ayuna Chandra', 'HDLRP2353'], [['Hikmah Rojabiyah', 'HDLRP2406'], ['Rosa Arum Kinasih', 'HDLRP2407']]],
          ['Food Back to Nature and Gleaning', ['Ikhwan Fajar Khatamy', 'HDLRP2352'], [['Salma Salsabila Chandra', 'HDLRP2403'], ['Carlos Roberto', 'HDLRP2404'], ['Muhammad Rasyad Hilmy', 'HDLRP2417']]],
          ['Food Rescue and Food Drive', ['Elsia Nur Azizah', 'HDLRP2348'], [['Muhammad Rezi Revando', 'HDLRP2408'], ['Mazaya Ajrina Nahdah', 'HDLRP2409'], ['Tryolla Putri Noor Harvani', 'HDLRP2405']]]]],
        ['Public Relation', ['Zedriansyah', 'HDLRP2332'], [
          ['Business Development', ['Sora Krisnanda Sari', 'HDLRP2329'], [['Mohammad Hafid Hak', 'HDLRP2334'], ['Clarisa Septia Damayanti', 'HDLRP2328'], ['Ilham Abi Yansyah', 'HDLRP2402']]],
          ['Outreach Relation and Partnership', ['Ali Akbar Raksa Gandi', 'HDLRP2330'], [['Amti Miftakhur Rizki', 'HDLRP2335'], ['Alfia Nuril Zaki', 'HDLRP2401']]]]],
        ['Media & Creative', ['Kautsar Dzaki Muzhaffar', 'HDLRP2343'], [
          ['Social Media Specialist', ['Ahmanda Camelia', 'HDLRP2337'], [['Siti Nurhasanah', 'HDLRP2341'], ['Ahmad Mutashim Billah', 'HDLRP2339'], ['Ragil Bangkit Prasojo', 'HDLRP2410']]],
          ['Design Creative', ['Aulia Senawati', 'HDLRP2340'], [['Atania Bilqis Nogiputri', 'HDLRP2411'], ['Zaka Kurnia Rahman', 'HDLRP2336'], ['Habib Pandaya', 'HDLRP2342']]]]],
        ['Talent Management', ['Muhammad Azmi Ghulam Zaky', 'HDLRP2356'], [
          ['Talent Analytics & Acquisition', ['Muhammad Retdhito Nozaputra', 'HDLRP2364'], [['Addin Hidayatul Khasanah', 'HDLRP2333'], ['Calista Raihana Chandra', 'HDLRP2413'], ['Amelda Shalsabila Putri', 'HDLRP2412']]],
          ['Talent Quality', ['Muhammad Muammar Raychan', 'HDLRP2361'], [['Nara Yaumi Azka', 'HDLRP2360'], ['Robi Nopandi', 'HDLRP2415']]],
          ['Talent Experience', ['Alya Adi Andrajati', 'HDLRP2362'], [['R.H. Oktaviani', 'HDLRP2338'], ['Salsabila Mujahidah', 'HDLRP2416']]]]]];
      for (const [div, head, teams] of D) {
        await add(head[0], head[1], 'Department Head', div);
        for (const [team, lead, members] of teams) { await add(lead[0], lead[1], 'Team Leader', div, team); for (const [name, no] of members) await add(name, no, 'Team Member', div, team); }
      }
      await setSetting('seed_ghamakarta', '1');
    });
  }
  /* struktur Ruang Pangan kepengurusan Mahavira (sekali per database; tanpa tahun karena belum diketahui). Nama mengikuti registri anggota;
     Nomor ID ditetapkan langsung (Rizky Rinto tidak ada di registri sehingga tanpa Nomor ID). */
  {
    const P = 'Mahavira'; const ts = nowStr(); let n = 0;
    const add = async (name, no, position, division, team) => run('INSERT INTO org_members(code,name,org,position,division,team,period,member_no,sort_no,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)', await nextCode('STR'), name, 'Ruang Pangan', position, division, team || null, P, no, ++n, 'Aktif', ts, ts);
    await tx(async () => {
      if ((await getSettings()).seed_mahavira === '1') return;
      n = (await q1('SELECT COALESCE(MAX(sort_no),0) m FROM org_members')).m;
      await add('Salsabila Maharani', 'HDLRP2215', 'President', null); await add('Safromi', 'HDLRP2205', 'Vice President', 'Executive');
      await add('Az Zahra Fithri Salsabia', 'HDLRP2221', 'General Secretary 1', 'Executive'); await add('Jovanca Imtinan', 'HDLRP2313', 'General Secretary 2', 'Executive'); await add('Arini Dzuriati Fayza', 'HDLRP2218', 'General Treasurer', 'Executive');
      const D = [
        ['Social Impact', ['Arum Zahara', 'HDLRP2319'], ['Afra Syadza', 'HDLRP2301'], [
          ['Food Rescue and Food Drive', ['Eka Safitri', 'HDLRP2318'], [['Elsia Nur Azizah', 'HDLRP2348'], ['Abdul Jalil', 'HDLRP2349'], ['Deni Kurniawan', 'HDLRP2346']]],
          ['Food Creative Campaign', ['Ikhwan Fajar Khatamy', 'HDLRP2352'], [['Tiur Paulina Malik', 'HDLRP2355'], ['Nurfeyza Ayuna Chandra', 'HDLRP2353'], ['Muhammad Dhefath Raihan', 'HDLRP2350']]],
          ['Food Back to Nature & Gleaning', ['Andru Fakhrial Saleh', 'HDLRP2322'], [['Asti Purwaningsih', 'HDLRP2347'], ['Muhammad Rasyid Ridlo', 'HDLRP2351'], ['Gilang Permana', 'HDLRP2354']]]]],
        ['Media & Creative', ['Annisa Lutfiya Effendi', 'HDLRP2314'], ['Tina Pratiwi', 'HDLRP2316'], [
          ['Social Media Specialization', ['Kautsar Dzaki Muzhaffar', 'HDLRP2343'], [['Ahmanda Camelia', 'HDLRP2337'], ['Resty Putri Ulyanah', 'HDLRP2345'], ['Sheni Faradhiba Yusuf', 'HDLRP2344'], ['Ahmad Mutashim Billah', 'HDLRP2339']]],
          ['Design Creative', ['Aulia Senawati', 'HDLRP2340'], [['Habib Pandya', 'HDLRP2342'], ['Siti Nurhasanah', 'HDLRP2341'], ['R.H. Oktaviani', 'HDLRP2338'], ['Zaka Kurnia R', 'HDLRP2336']]]]],
        ['Public Relation', ['Stevani Fifi', 'HDLRP2306'], ['Redi Yansah', 'HDLRP2308'], [
          ['Business Development', ['Muhammad Varhisky', 'HDLRP2327'], [['Mohammad Hafid Hak', 'HDLRP2334'], ['Clarisa Septia Damayanti', 'HDLRP2328'], ['Sora Krisnanda Sari', 'HDLRP2329']]],
          ['Outreach Relations & Partnership', ['Lusia Dhea Mutiara', 'HDLRP2302'], [['Addin Hidayatul Khasanah', 'HDLRP2333'], ['Eko Ramadhan', 'HDLRP2309'], ['Amti Miftakhur Rizki', 'HDLRP2335']]],
          ['Strategic Public Affair', ['Rizky Rinto', null], [['Zedriansyah', 'HDLRP2332'], ['Elsa Dea Damayanti', 'HDLRP2331']]]]],
        ['Talent Management', ['Muhammad Alfian Jamal', 'HDLRP2325'], ['Friski Fahira', 'HDLRP2326'], [
          ['Talent Acquisition and Analysis Report', ['Andre Setiawan', 'HDLRP2307'], [['Muhammad Azmi Ghulam Zaky', 'HDLRP2356'], ['Azzahra Khoirunnisa', 'HDLRP2357'], ['Muhammad Retdhito Nozaputra', 'HDLRP2364']]],
          ['Talent Quality', ['Yosnita Anggriani', 'HDLRP2324'], [['Alya Adi Andrajati', 'HDLRP2362'], ['Muhammad Muammar Raychan', 'HDLRP2361'], ['Natasya Valentina Putri', 'HDLRP2363']]],
          ['Talent Experience', ['Rini Apriliyani', 'HDLRP2312'], [['Dinda Agustin C.W.P', 'HDLRP2359'], ['Meydina Eka Cahyani', 'HDLRP2358'], ['Nara Yaumi Azka', 'HDLRP2360']]]]]];
      for (const [div, head, vice, teams] of D) {
        await add(head[0], head[1], 'Department Head', div); await add(vice[0], vice[1], 'Vice Department Head', div);
        for (const [team, lead, members] of teams) { await add(lead[0], lead[1], 'Team Leader', div, team); for (const [name, no] of members) await add(name, no, 'Team Member', div, team); }
      }
      await setSetting('seed_mahavira', '1');
    });
  }
  /* struktur Ruang Pangan kepengurusan Bhavana (sekali per database; tanpa tahun karena belum diketahui). Nama mengikuti registri; Nomor ID ditetapkan langsung. */
  {
    const P = 'Bhavana'; const ts = nowStr(); let n = 0;
    const add = async (name, no, position, division) => run('INSERT INTO org_members(code,name,org,position,division,period,member_no,sort_no,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)', await nextCode('STR'), name, 'Ruang Pangan', position, division, P, no, ++n, 'Aktif', ts, ts);
    await tx(async () => {
      if ((await getSettings()).seed_bhavana === '1') return;
      n = (await q1('SELECT COALESCE(MAX(sort_no),0) m FROM org_members')).m;
      await add('Ahmad Yusril Yusro', 'HDLRP2005', 'President', null); await add('Muhammad Rian Hidayat', 'HDLRP2010', 'Vice President', 'Executive'); await add('Mutia Rahmanita', 'HDLRP2225', 'General Secretary & Treasurer', 'Executive');
      for (const [div, head, members] of [
        ['Social Impact', ['Denis Anelka', 'HDLRP2004'], [['Bagio Alief', 'HDLRP2201'], ['Cindy Veronica', 'HDLRP2202'], ['Maya Nirwana', 'HDLRP2203'], ['Qintara Faiza', 'HDLRP2204'], ['Dimas Ferdiansyah', 'HDLRP2006'], ['Siti Amanda Anisatuz Zahra', 'HDLRP2206'], ['Yoga Adit Ramadhani', 'HDLRP2207'], ['Maula Arifatuzzakiyah', 'HDLRP2208'], ['Doni Juliansyah', 'HDLRP2209'], ['Siti Maryani', 'HDLRP2210']]],
        ['Public Relation', ['Arda Kurnia', 'HDLRP2011'], [['Reynaldo', 'HDLRP2211'], ['Anindya Putri Nismara', 'HDLRP2212'], ['Muhammad Fadil Akbar', 'HDLRP2213'], ['Resti Apriliyani', 'HDLRP2214'], ['Salsabila Maharani', 'HDLRP2215'], ['Salsabila Hanifa Yolanda', 'HDLRP2216']]],
        ['Media & Creative', ['Raihan Adhyiatma Attala', 'HDLRP2016'], [['Fajar Hamzah', 'HDLRP2220'], ['Dina Yulia Astuti', 'HDLRP2219'], ['Az Zahra Fithri Salsabia', 'HDLRP2221'], ['Adela Melati Thohiroh Ajima', 'HDLRP2217'], ['Bayu Hendarto', 'HDLRP2223'], ['Zulfa Salsabila Khaer', 'HDLRP2224']]],
        ['Talent Management', ['Azzahra Sefta Soleha', 'HDLRP2013'], [['Muhammad Al Adli Adabi', 'HDLRP2222'], ['Arini Dzuriati Fayza', 'HDLRP2218'], ['Safromi', 'HDLRP2205']]]]) {
        await add(head[0], head[1], 'Department Head', div); for (const [name, no] of members) await add(name, no, 'Team Member', div);
      }
      await setSetting('seed_bhavana', '1');
    });
  }
  /* bersihkan baris ganda pada struktur yang di-seed (Perdana, Naladhipa, Saivara) akibat inisialisasi bersamaan; sisakan baris paling awal (idempoten) */
  await tx(() => run(`DELETE FROM org_members a USING org_members b WHERE a.id > b.id AND a.org='Ruang Pangan' AND b.org=a.org AND (a.period LIKE 'Perdana%' OR a.period LIKE 'Naladhipa%' OR a.period LIKE 'Ghamakarta%' OR a.period LIKE 'Mahavira%' OR a.period LIKE 'Bhavana%' OR a.period LIKE 'Saivara%')
    AND COALESCE(a.period,'')=COALESCE(b.period,'') AND a.name=b.name AND COALESCE(a.position,'')=COALESCE(b.position,'') AND COALESCE(a.division,'')=COALESCE(b.division,'') AND COALESCE(a.team,'')=COALESCE(b.team,'')`));
  /* Naladhipa › Talent Management: Arini = Department Head, Safromi = Vice Department Head (idempoten; juga untuk database yang sudah ter-seed) */
  await run("UPDATE org_members SET position='Department Head' WHERE period='Naladhipa' AND division='Talent Management' AND member_no='HDLRP2218' AND position='Team Member'");
  await run("UPDATE org_members SET position='Vice Department Head' WHERE period='Naladhipa' AND division='Talent Management' AND member_no='HDLRP2205' AND position='Team Member'");
  /* penyesuaian data yang sudah ada (idempoten, aman diulang): Perdana tanpa Koordinator dan dengan periode lengkap; nama department "Media and Creative" → "Media & Creative" */
  await run("DELETE FROM org_members WHERE period LIKE 'Perdana%' AND position='Koordinator'");
  await run("UPDATE org_members SET period='Perdana September 2020 - Desember 2021' WHERE period='Perdana'");
  await run("UPDATE org_members SET division='Media & Creative' WHERE division='Media and Creative'");
  await run("UPDATE user_profiles SET data=REPLACE(data, 'Media and Creative', 'Media & Creative') WHERE data LIKE '%Media and Creative%'");
  /* penanda awal (sekali), dijalankan setelah semua akun anggota tersedia */
  if ((await getSettings()).seed_gagal !== '1') { // awal (sekali): delapan anggota yang gagal berkomitmen
    await run("UPDATE users SET dir_label='Gagal' WHERE dir_label IS NULL AND member_no IN ('HDLRP2209','HDLRP2201','HDLRP2214','HDLRP2311','HDLRP2504','HDLRP2415','HDLRP2513','HDLRP2365')");
    await setSetting('seed_gagal', '1');
  }
});
module.exports = { usernameFrom, DEFAULT_PASSWORD, matchName, norm, REGISTRY, FORMAT: /^HDLRP\d{4}$/, KP: ['Perdana', 'Bhavana', 'Naladhipa', 'Mahavira', 'Ghamakarta', 'Saivara', 'Aksanara'] };
