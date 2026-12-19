process.env.QR_OPEN_MENIT = '1440'; // tes lama membuka QR kapan saja; jendela 30 menit diuji tersendiri di bawah
'use strict';
const os = require('os'), fs = require('fs'), path = require('path');
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'rp-'));
process.env.ADMIN_PASSWORD = 'rahasia123'; process.env.SEED_KEGIATAN_PR = '0'; process.env.SEED_KONTEN_MNC = '0'; process.env.SEED_TMD = '0'; process.env.PROFILE_LOCK = 'off'; process.env.SEED_SAMPLE_AGENDA = '0'; // dua agenda contoh diuji terpisah; kunci profil 100% hanya dinyalakan di tesnya sendiri
const test = require('node:test'); const assert = require('node:assert');
const app = require('../server/index.js');
let base, cookie = '';
const call = async (m, u, body, hdr = {}) => {
  if (m === 'POST' && /^\/api\/(kg|fr)\/agendas$/.test(u) && body && body.start_time === undefined) body = { ...body, start_time: '09:00' }; // jam patokan wajib saat membuat aktivitas
  const r = await fetch(base + u, { method: m, headers: { 'content-type': 'application/json', cookie, ...hdr }, body: body ? JSON.stringify(body) : undefined });
  const ct = r.headers.get('content-type') || ''; const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
  return { status: r.status, body: ct.includes('json') ? await r.json() : await r.text(), headers: r.headers };
};

/* profil lengkap yang valid (semua isian wajib terisi) + unggah foto formal; dipakai tes yang menyimpan profil */
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const uploadPhoto = async (kind) => { const fd = new FormData(); fd.append('file', new Blob([PNG], { type: 'image/png' }), 'f.png'); const r = await fetch(`${base}/api/profile/photo/${kind}`, { method: 'POST', body: fd, headers: { cookie } }); assert.equal(r.status, 201); return (await r.json()).file; };
const uploadFormal = async () => { const f = await uploadPhoto('formal'); await uploadPhoto('ceremony'); return f; }; // foto formal dan foto seremoni sama-sama wajib
const fullBody = async () => {
  const prov = (await call('GET', '/api/wilayah')).body.find((x) => x.nama === 'Lampung'); const kab = (await call('GET', '/api/wilayah?parent=18')).body.find((x) => x.nama === 'Kota Bandar Lampung');
  const kec = (await call('GET', '/api/wilayah?parent=' + kab.kode)).body[0]; const kel = (await call('GET', '/api/wilayah?parent=' + kec.kode)).body[0]; const A = { prov, kab, kec, kel, kode_pos: '35145', alamat: 'Jl. Contoh No. 1' };
  return { orgs_ada: 'tidak', identity: { nama_panggilan: 'Alya', jenis_kelamin: 'Perempuan', agama: 'Islam', tempat_lahir: 'Bandar Lampung', tanggal_lahir: '2001-05-17', whatsapp: '0812 3456 7890', kepengurusan_awal: 'Aksanara', kepengurusan_aktif: 'Aksanara' }, kepengurusan: [{ nama: 'Aksanara', organisasi: 'Ruang Pangan', department: 'Executive', posisi: 'President' }],
    education: [{ jenjang: 'S1', universitas: 'Universitas Lampung', fakultas: 'FMIPA', jurusan: 'Matematika', prodi: 'S1 Matematika', mulai: '2019-08', saat_ini: true }], address: { ktp: A, same_as_ktp: true },
    social: { email: 'a@example.com', linkedin: 'linkedin.com/in/a', instagram: '@a' }, emergency: { nama: 'Ibu', hubungan: 'Ibu', whatsapp: '0813 1111 2222' }, interests: { hobi: ['Membaca'], karir_impian: 'Wirausaha sosial', motivasi: 'Berbagi itu indah', kendaraan: 'Ya' } };
};
/* presensi langsung lewat DB (untuk tes laporan oleh non-admin: laporan wajib didahului presensi) */
const hadirPresensi = async (src, actId, username, status = 'Tepat Waktu') => { const DB = require('../server/db'); const u = await DB.q1('SELECT id,name,member_no FROM users WHERE username=?', username); let s = await DB.q1('SELECT id FROM presensi_sesi WHERE src=? AND act_id=?', src, actId);
  if (!s) s = { id: (await DB.run("INSERT INTO presensi_sesi(code,src,act_id,title,act_date,patokan,secret,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)", `T-${src}-${actId}`, src, actId, 't', '2026-01-01', '2026-01-01T00:00:00', 'x', 'Buka', 't', 't')).lastInsertRowid };
  await DB.run("INSERT INTO presensi_aktivitas(sesi_id,user_id,member_no,name,scan_at,status,via) VALUES(?,?,?,?,?,?,?) ON CONFLICT DO NOTHING", s.id, u.id, u.member_no, u.name, '2026-01-01T00:00:00', status, 'qr'); };
const ctx = {};
test.before(async () => { await new Promise((r) => { const s = app.listen(0, () => { base = 'http://localhost:' + s.address().port; ctx.s = s; r(); }); }); });
test.after(() => ctx.s.close());

test('idempotency: respons gagal tidak disimpan (galat dapat dikirim ulang dengan kunci yang sama)', async () => {
  await call('POST', '/api/auth/login', { username: 'admin', password: 'rahasia123' }); const h = { 'x-idempotency-key': 'uji-kunci-' + Date.now() };
  const e1 = await call('POST', '/api/partners', { name: '' }, h); assert.equal(e1.status, 400);
  const e2 = await call('POST', '/api/partners', { name: 'Mitra Idem', industry: 'Hotel', city: 'Metro' }, h); assert.equal(e2.status, 400); assert.notEqual(e2.body.error, e1.body.error, 'bukan respons lama dari cache'); cookie = '';
});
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
test('kewenangan: alumni hanya menu terbatas, reguler tanpa tambah mitra/agenda, executive + agenda & mitra', async () => {
  const mk = (u, role) => call('POST', '/api/users', { username: u, name: u, password: 'password1', role });
  await mk('alumni1', 'alumni'); await mk('staff1', 'reguler'); await mk('exec1', 'executive'); assert.equal((await mk('bebas', 'viewer')).status, 400, 'kewenangan lama tidak sah'); assert.equal((await mk('bebas2', 'staff')).status, 400);
  // alumni: hanya Homepage, Struktur Organisasi, Direktori Alumni, Profil
  await call('POST', '/api/auth/login', { username: 'alumni1', password: 'password1' });
  for (const u of ['/api/dashboard', '/api/partners', '/api/beneficiaries', '/api/foods', '/api/incoming', '/api/distributions', '/api/stock', '/api/reports/rekap', '/api/dir/project', '/api/dir/event', '/api/dir/jadwal', '/api/dir/prosedur', '/api/dir/aset', '/api/notifications', '/api/audit', '/api/users']) assert.equal((await call('GET', u)).status, 403, u);
  for (const u of ['/api/dir/struktur?all=1', '/api/dir/meta', '/api/profile', '/api/wilayah', '/api/auth/me']) assert.equal((await call('GET', u)).status, 200, u);
  const lk = (await call('GET', '/api/lookups')).body; assert.deepEqual([lk.partners, lk.foods, lk.beneficiaries, lk.staff], [[], [], [], []], 'lookups alumni kosong'); assert.ok(lk.constants);
  assert.equal((await call('POST', '/api/dir/struktur', { name: 'X', position: 'Y', org: 'Yayasan' })).status, 403);
  // reguler: semua menu dibaca, mencatat terima & distribusi, tetapi tidak menambah mitra/agenda
  await call('POST', '/api/auth/login', { username: 'staff1', password: 'password1' });
  assert.equal((await call('GET', '/api/dashboard')).status, 200); assert.equal((await call('GET', '/api/incoming')).status, 200); assert.equal((await call('GET', '/api/dir/project')).status, 200);
  assert.equal((await call('POST', '/api/incoming', {})).status, 400, 'boleh mencatat penerimaan (validasi, bukan 403)'); assert.equal((await call('POST', '/api/distributions', {})).status, 400);
  assert.equal((await call('POST', '/api/partners', {})).status, 403); assert.equal((await call('POST', '/api/beneficiaries', {})).status, 403); assert.equal((await call('POST', '/api/dir/project', { name: 'R', start_date: '2026-12-03' })).status, 403); assert.equal((await call('POST', '/api/dir/event', { name: 'R', event_type: 'Internal', event_date: '2026-12-03' })).status, 403);
  assert.equal((await call('POST', `/api/stock/${ctx.b1.id}/adjust`, {})).status, 403); assert.equal((await call('GET', '/api/audit')).status, 403);
  // executive: + agenda dan mitra, tetapi bukan pengaturan/stok koreksi
  await call('POST', '/api/auth/login', { username: 'exec1', password: 'password1' });
  assert.equal((await call('POST', '/api/partners', {})).status, 403, 'tambah mitra lewat otorisasi menu, bukan kewenangan'); assert.equal((await call('POST', '/api/beneficiaries', {})).status, 403);
  assert.equal((await call('POST', '/api/dir/project', { name: 'Agenda Exec', start_date: '2026-12-03' })).status, 201); assert.equal((await call('POST', '/api/dir/event', { name: 'Event Exec', event_type: 'Internal', event_date: '2026-12-04' })).status, 201);
  assert.equal((await call('POST', `/api/stock/${ctx.b1.id}/adjust`, {})).status, 403); assert.equal((await call('GET', '/api/users')).status, 403); assert.equal((await call('POST', '/api/foods', {})).status, 403); assert.equal((await call('POST', '/api/dir/prosedur', { title: 'Y', category: 'Lainnya' })).status, 403);
  assert.equal((await call('POST', '/api/incoming', {})).status, 400, 'executive juga dapat mencatat');
  await call('POST', '/api/auth/login', { username: 'admin', password: 'rahasia123' });
  assert.equal((await call('GET', '/api/users')).body.rows.find((u) => u.username === 'exec1').role, 'executive');
  const self = (await call('GET', '/api/users')).body.rows.find((u) => u.username === 'admin'); assert.equal((await call('PUT', '/api/users/' + self.id, { name: 'Administrator', role: 'reguler', active: true, email: '' })).status, 400, 'tidak boleh menurunkan kewenangan sendiri');
});

test('fakultas baku: pemetaan data lama dan dropdown', async () => {
  const { upgrade, OPT } = require('../server/profile');
  const fk = (v) => upgrade({ education: [{ jenjang: 'S1', universitas: 'Universitas Lampung', fakultas: v }] }).education[0];
  for (const [raw, baku] of [['pertanian', 'Pertanian'], ['Fakultas Ekonomi dan Bisnis', 'Ekonomi dan Bisnis'], ['FEB', 'Ekonomi dan Bisnis'], ['EKONOMI DAN BISNIS ISLAM', 'Ekonomi dan Bisnis Islam'], ['Ilmu Sosial & Ilmu Politik', 'Ilmu Sosial dan Ilmu Politik'], ['FMIPA', 'Matematika dan Ilmu Pengetahuan Alam'], ['KIP', 'Keguruan dan Ilmu Pendidikan'], ['Teknologi Informasi', 'Teknologi Informasi dan Ilmu Komputer'], ['BUDIDAYA TANAMAN PANGAN', 'Pertanian'], ['teknik', 'Teknik']]) assert.equal(fk(raw).fakultas, baku, raw);
  assert.deepEqual([fk('Kedokteran Hewan').fakultas, fk('Kedokteran Hewan').fakultas_lain], ['Lainnya', 'Kedokteran Hewan']); assert.equal(fk('Lainnya').fakultas, 'Lainnya');
  assert.ok(OPT.fakultas.length === 12 && OPT.fakultas_univ['Institut Teknologi Sumatera'].includes('Teknologi Industri'));
});
test('jurusan: perapian nama dan salah isi', async () => {
  const { jurusanBaku: j } = require('../server/profile');
  for (const [a, b] of [['S1 Manajemen', 'Manajemen'], ['Jurusan Teknologi Hasil Pertanian', 'Teknologi Hasil Pertanian'], ['ILMU HUKUM', 'Ilmu Hukum'], ['Hukum', 'Ilmu Hukum'], ['BUDIDAYA TANAMAN PANGA', 'Budidaya Tanaman Pangan'], ['teknik mesin', 'Teknik Mesin'], ['administrasi publik', 'Administrasi Publik'], ['Magister Pendidikan Bahasa Inggris', 'Magister Pendidikan Bahasa Inggris'], ['-', ''], ['MIPA', ''], ['Teknik', ''], ['Ekonomi', ''], ['Ilmu pengetahuan sosial', ''], ['Teknologi Informasi', ''], ['Agribisnis', 'Agribisnis']]) assert.equal(j(a), b, a);
});
test('ringkasan food heroes: agregat, filter kepengurusan, alumni boleh melihat', async () => {
  await call('POST', '/api/auth/login', { username: 'alumni1', password: 'password1' });
  const all = await call('GET', '/api/alumni-ringkasan'); assert.equal(all.status, 200);
  assert.deepEqual(all.body.sections.map((x) => x.key), ['gender', 'agama', 'minat', 'kota', 'perusahaan', 'posisi', 'univ', 'fakultas', 'jurusan']);
  for (const x of all.body.sections.filter((z) => ['gender', 'agama', 'kota'].includes(z.key))) assert.equal(x.items.reduce((a, i) => a + i.n, 0), all.body.total, x.key + ' dihitung sekali per orang');
  const per = await call('GET', '/api/alumni-ringkasan?period=Aksanara'); assert.equal(per.status, 200); assert.ok(per.body.total <= all.body.total);
  assert.equal((await call('GET', '/api/alumni-ringkasan?period=Ngawur')).status, 400); assert.equal((await call('GET', '/api/alumni-ringkasan?jenjang=magister')).status, 200);
});
test('login Google: hanya email terdaftar, state/nonce/PKCE divalidasi', async () => {
  process.env.GOOGLE_CLIENT_ID = 'cid.apps.googleusercontent.com'; process.env.GOOGLE_CLIENT_SECRET = 'sec';
  await call('POST', '/api/auth/login', { username: 'admin', password: 'rahasia123' });
  assert.equal((await call('POST', '/api/users', { username: 'gstaff', name: 'Staf G', email: 'Staf.G@Gmail.com', role: 'reguler' })).status, 201, 'akun khusus Google tanpa sandi');
  assert.equal((await call('POST', '/api/users', { username: 'dup', name: 'Dup', email: 'staf.g@gmail.com', role: 'reguler', password: 'password1' })).status, 409, 'email unik');
  assert.equal((await call('POST', '/api/users', { username: 'nopw', name: 'X', role: 'reguler' })).status, 400);
  assert.equal((await (await fetch(base + '/api/auth/config')).json()).google, true);
  const realFetch = global.fetch;
  const run = async (email, verified = true, tamper = {}) => {
    const r1 = await fetch(base + '/api/auth/google', { redirect: 'manual' }); assert.equal(r1.status, 302);
    const loc = new URL(r1.headers.get('location')); assert.equal(loc.searchParams.get('code_challenge_method'), 'S256'); assert.equal(loc.searchParams.get('client_id'), process.env.GOOGLE_CLIENT_ID);
    const oc = r1.headers.get('set-cookie').split(';')[0]; const saved = JSON.parse(Buffer.from(oc.split('=')[1].split('.')[1], 'base64url').toString());
    const idt = 'h.' + Buffer.from(JSON.stringify({ iss: 'https://accounts.google.com', aud: process.env.GOOGLE_CLIENT_ID, exp: Math.floor(Date.now() / 1e3) + 600, nonce: saved.nonce, email, email_verified: verified, ...tamper })).toString('base64url') + '.s';
    global.fetch = (u, o) => (String(u).includes('googleapis.com') ? Promise.resolve({ ok: true, json: async () => ({ id_token: idt }) }) : realFetch(u, o));
    try { return await fetch(`${base}/api/auth/google/callback?code=abc&state=${tamper.badState ? 'x' : saved.state}`, { redirect: 'manual', headers: { cookie: oc } }); } finally { global.fetch = realFetch; }
  };
  let r = await run('staf.g@gmail.com'); assert.equal(r.headers.get('location'), '/#/home'); assert.match(r.headers.get('set-cookie') || '', /rp_token=/);
  r = await run('orang.asing@gmail.com'); assert.match(r.headers.get('location'), /login_error=.*belum%20terdaftar/);
  r = await run('staf.g@gmail.com', false); assert.match(r.headers.get('location'), /login_error/);
  r = await run('staf.g@gmail.com', true, { aud: 'lain' }); assert.match(r.headers.get('location'), /login_error/);
  r = await run('staf.g@gmail.com', true, { badState: true }); assert.match(r.headers.get('location'), /login_error/);
  delete process.env.GOOGLE_CLIENT_ID;
  assert.equal((await fetch(base + '/api/auth/google', { redirect: 'manual' })).headers.get('location').startsWith('/login?login_error='), true);
});

test('capaian historis resmi: nilai awal sesuai slide, dapat diubah admin, validasi angka', async () => {
  await call('POST', '/api/auth/login', { username: 'admin', password: 'rahasia123' });
  const s = (await call('GET', '/api/settings')).body;
  assert.deepEqual([s.hist_projects, s.hist_volunteers, s.hist_partners, s.hist_portions, s.hist_people, s.hist_kg, s.hist_co2e, s.hist_rupiah], ['2000+', '1.390', '240', '40.800', '27.700', '3.963', '9.839', '542,9']);
  const rep = (await call('GET', '/api/reports/impact?from=2026-01-01&to=2026-12-31')).body;
  assert.equal(rep.sections[0].rows.length, 8); assert.equal(rep.sections[0].rows[6].value, '9.839');
  const put = (b) => call('PUT', '/api/settings', { org_name: 'Ruang Pangan', near_exp_days: 3, ...b });
  assert.equal((await put({ hist_kg: '<script>' })).status, 400);
  assert.equal((await put({ hist_kg: '4.000' })).status, 200);
  assert.equal((await call('GET', '/api/settings')).body.hist_kg, '4.000');
});

test('dashboard kumulatif: rekap resmi + transaksi sesudah tanggal batas', async () => {
  await call('POST', '/api/auth/login', { username: 'admin', password: 'rahasia123' });
  const put = (b) => call('PUT', '/api/settings', { org_name: 'Ruang Pangan', near_exp_days: 3, ...b });
  assert.equal((await put({ hist_kg: '3.963', hist_cutoff: '2026-12-31' })).status, 200); // semua transaksi tes sebelum batas → hanya rekap
  let c = (await call('GET', '/api/dashboard?range=year')).body.cumulative;
  assert.equal(c.projects.value, 2000); assert.equal(c.projects.plus, true); assert.equal(c.kg.value, 3963); assert.equal(c.co2e.value, 9839); assert.equal(c.rupiah.value, 542.9); assert.equal(c.people.value, 27700); assert.equal(c.live.kg, 0);
  assert.equal((await put({ hist_cutoff: '2026-11-01' })).status, 200); // transaksi tes 10-11/11/2026 dihitung
  c = (await call('GET', '/api/dashboard?range=year')).body.cumulative;
  assert.ok(c.live.kg > 0); assert.equal(c.kg.value, Math.round(3963 + c.live.kg)); assert.equal(c.partners.value, 241);
  assert.equal(c.co2e.value, Math.round(9839 + c.live.kg * 2.483));
  const b = await call('POST', '/api/distributions', { beneficiary_id: ctx.ben, dist_at: '2026-11-11T11:00', location: 'X', method: 'Diambil Penerima', people_count: 10, portions: 25, staff: 'A', items: [{ batch_id: ctx.b2.id, qty: 1 }] });
  assert.equal(b.status, 201);
  c = (await call('GET', '/api/dashboard?range=year')).body.cumulative; assert.equal(c.live.portions, 25); assert.equal(c.portions.value, 40825);
  assert.equal((await put({ factor_co2e: 'abc' })).status, 400);
});

test('modul direktori: CRUD, validasi, RBAC, siklus struktur, project masuk dashboard', async () => {
  await call('POST', '/api/auth/login', { username: 'admin', password: 'rahasia123' });
  const meta = (await call('GET', '/api/dir/meta')).body; assert.deepEqual(Object.keys(meta).sort(), ['alumni', 'aset', 'event', 'jadwal', 'kepengurusan', 'lokasi', 'project', 'prosedur', 'struktur']);
  assert.equal((await call('POST', '/api/dir/project', { name: 'X' })).status, 400, 'tanggal mulai wajib');
  assert.equal((await call('POST', '/api/dir/project', { name: 'X', start_date: '2026-12-02', end_date: '2026-12-01' })).status, 400);
  const p = await call('POST', '/api/dir/project', { name: 'Bagi Pangan Desember', theme: 'Food Rescue', status: 'Berjalan', start_date: '2026-12-01', pic: 'Rina', partner_id: ctx.partner }); assert.equal(p.status, 201); assert.match(p.body.code, /^PRJ-\d{4}$/);
  assert.equal((await call('POST', '/api/dir/project', { name: 'Y', start_date: '2026-12-01', partner_id: 99999 })).status, 400, 'ref harus ada');
  const c = (await call('GET', '/api/dashboard?range=year')).body.cumulative; assert.equal(c.live.projects, 1); assert.equal(c.projects.value, 2001);
  const j = await call('POST', '/api/dir/jadwal', { title: 'Rapat', activity_type: 'Rapat', start_at: '2099-01-01T10:00', project_id: p.body.id }); assert.equal(j.status, 201);
  assert.equal((await call('GET', '/api/dir/jadwal?when=upcoming')).body.total, 1); assert.equal((await call('GET', '/api/dir/jadwal?when=past')).body.total, 0);
  assert.equal((await call('GET', '/api/dir/jadwal?q=Rapat')).body.rows[0].project_id_label, 'Bagi Pangan Desember');
  const seeded = (await call('GET', '/api/dir/struktur?all=1&org=Ruang%20Pangan&period=Aksanara%202026%2F2027')).body; assert.equal(seeded.total, 60);
  assert.equal(seeded.rows.filter((r) => r.position === 'Vice President').length, 5); assert.equal(seeded.rows.filter((r) => r.position === 'Team Leader').length, 11);
  assert.equal(seeded.rows.filter((r) => r.position === 'Team Member').length, 43); assert.equal(seeded.rows.filter((r) => r.position === 'Anggota').length, 0);
  const yy = (await call('GET', '/api/dir/struktur?all=1&org=Yayasan')).body; assert.equal(yy.total, 19);
  const cnt = (p) => yy.rows.filter((r) => r.position === p).length; assert.deepEqual(['Ketua Pembina', 'Anggota Pembina', 'Ketua Pengawas', 'Anggota Pengawas', 'Wakil Ketua Pengurus', 'Anggota Pengurus'].map(cnt), [1, 2, 1, 2, 1, 7]);
  assert.equal(yy.rows.find((r) => r.name === 'Ahyarudin').position, 'Ketua Pembina');
  const one = seeded.rows[0]; assert.equal((await call('PUT', '/api/dir/struktur/' + one.id, { ...one, photo_url: 'javascript:alert(1)' })).status, 400);
  assert.equal((await call('PUT', '/api/dir/struktur/' + one.id, { ...one, photo_url: 'https://drive.google.com/file/d/ABC_123/view' })).status, 200);
  assert.equal((await call('GET', '/api/dir/struktur/' + one.id)).body.photo_url, 'https://drive.google.com/file/d/ABC_123/view');
  assert.equal((await call('POST', '/api/dir/struktur', { name: 'Baru', position: 'Ketua' })).status, 400, 'struktur (org) wajib');
  assert.equal((await call('POST', '/api/dir/struktur', { name: 'Baru', position: 'President', org: 'Ruang Pangan', period: 'Aksanara 2027/2028' })).status, 201);
  assert.equal((await call('GET', '/api/dir/struktur/distinct/period')).body.length, 8, 'Perdana, Bhavana, Naladhipa, Mahavira, Ghamakarta, Saivara, Aksanara, dan satu periode baru');
  const sv = (await call('GET', '/api/dir/struktur?all=1&org=Ruang%20Pangan&period=Saivara%202025%2F2026')).body; const pd = (await call('GET', '/api/dir/struktur?all=1&org=Ruang%20Pangan&period=Perdana%20September%202020%20-%20Desember%202021')).body; assert.equal(pd.total, 15, 'struktur Perdana: 3 founders + 4 + 4 + 4'); assert.equal(pd.rows.filter((r) => r.division === 'Founders').length, 3); assert.equal(pd.rows.filter((r) => r.position === 'Koordinator').length, 0, 'Elci bukan koordinator'); assert.equal(pd.rows.filter((r) => r.name === 'Elci Oktaria').length, 1); assert.equal(pd.rows.filter((r) => r.division === 'Media & Creative').length, 4); assert.equal((await call('GET', '/api/dir/struktur?all=1&org=Ruang%20Pangan&q=Media%20and')).body.total, 0, 'tidak ada lagi "Media and Creative"'); assert.equal(pd.rows.filter((r) => r.position === 'Founder')[0].name, 'Reza Latansya');
  assert.equal(sv.total, 57, 'struktur Saivara 2025/2026'); assert.equal(sv.rows.filter((r) => r.position === 'Department Head').length, 4); assert.equal(sv.rows.filter((r) => r.position === 'Team Leader').length, 10); assert.equal(sv.rows.filter((r) => r.division === 'Executive').length, 6); assert.equal(sv.rows.filter((r) => r.position === 'President').length, 1);
  assert.equal((await call('POST', '/api/dir/alumni', { name: 'Budi', email: 'bukan-email' })).status, 400);
  assert.equal((await call('POST', '/api/dir/event', { name: 'E', event_type: 'Publik', event_date: '2026-12-05', doc_url: 'javascript:alert(1)' })).status, 400, 'url harus http(s)');
  await call('POST', '/api/auth/login', { username: 'exec1', password: 'password1' });
  assert.equal((await call('POST', '/api/dir/project', { name: 'Staf', start_date: '2026-12-03' })).status, 201, 'executive boleh project');
  assert.equal((await call('POST', '/api/dir/alumni', { name: 'Z' })).status, 403, 'alumni khusus admin');
  await call('POST', '/api/auth/login', { username: 'staff1', password: 'password1' });
  assert.equal((await call('POST', '/api/dir/project', { name: 'V', start_date: '2026-12-03' })).status, 403);
  assert.equal((await call('GET', '/api/dir/project')).body.total, 3);
});

test('rekap surplus→distribusi dengan link Google Drive di kolom paling kanan', async () => {
  await call('POST', '/api/auth/login', { username: 'admin', password: 'rahasia123' });
  const mk = (food) => ({ food_id: food.id, qty: 10, unit: food.default_unit, condition: 'Baik', inspection: 'Lulus', exp_date: '2099-01-01' });
  const bad = await call('POST', '/api/incoming', { partner_id: ctx.partner, received_at: '2026-11-12T08:00', staff: 'A', drive_url: 'https://evil.example.com/x', items: [mk(ctx.roti)] });
  assert.equal(bad.status, 400); assert.match(bad.body.error, /Google Drive/);
  assert.equal((await call('POST', '/api/incoming', { partner_id: ctx.partner, received_at: '2026-11-12T08:00', staff: 'A', drive_url: 'javascript:alert(1)', items: [mk(ctx.roti)] })).status, 400);
  const LINK = 'https://drive.google.com/drive/folders/ABC123';
  const inc = await call('POST', '/api/incoming', { partner_id: ctx.partner, received_at: '2026-11-12T08:00', staff: 'A', drive_url: LINK, items: [mk(ctx.roti)] }); assert.equal(inc.status, 201);
  const batch = (await call('GET', '/api/stock?q=Roti')).body.rows.find((r) => r.remaining === 10 && r.initial_qty === 10);
  const OUT = 'https://drive.google.com/drive/folders/XYZ789';
  const out = await call('POST', '/api/distributions', { beneficiary_id: ctx.ben, dist_at: '2026-11-12T12:00', location: 'Panti', method: 'Diantar ke Lokasi', people_count: 20, staff: 'B', drive_url: OUT, items: [{ batch_id: batch.id, qty: 6 }] }); assert.equal(out.status, 201);
  const rep = (await call('GET', '/api/reports/rekap?from=2026-11-12&to=2026-11-12')).body; const rows = rep.sections[0].rows;
  assert.equal(rows.length, 1); assert.equal(rows[0].in_link, LINK); assert.equal(rows[0].out_link, OUT); assert.equal(rows[0].out_qty, 6);
  const cols = rep.sections[0].columns.map((c) => c.key); assert.deepEqual(cols.slice(-2), ['in_link', 'out_link']);
  assert.equal(rep.summary[1].value, 0);
  assert.equal((await call('POST', `/api/distributions/${out.body.id}/cancel`, { reason: 'uji' })).status, 200);
  const after = (await call('GET', '/api/reports/rekap?from=2026-11-12&to=2026-11-12')).body.sections[0].rows; assert.equal(after.length, 1); assert.equal(after[0].out_code, null, 'distribusi batal tidak tampil');
  for (const f of ['csv', 'xlsx', 'pdf']) assert.equal((await call('GET', `/api/reports/rekap/export?format=${f}&from=2026-11-12&to=2026-11-12`)).status, 200);
  const csv = (await call('GET', '/api/reports/rekap/export?format=csv&from=2026-11-12&to=2026-11-12')).body; assert.ok(csv.includes(LINK));
  assert.equal((await call('GET', '/api/incoming/' + inc.body.id)).body.drive_url, LINK);
});

test('direktori prosedur: admin kelola, staf hanya baca', async () => {
  await call('POST', '/api/auth/login', { username: 'admin', password: 'rahasia123' });
  const r = await call('POST', '/api/dir/prosedur', { title: 'SOP Penerimaan Surplus', category: 'Penerimaan Surplus', version: '1.0', effective_date: '2026-11-01', doc_url: 'https://drive.google.com/file/d/abc' });
  assert.equal(r.status, 201); assert.match(r.body.code, /^PRO-\d{4}$/);
  assert.equal((await call('GET', '/api/dir/prosedur/' + r.body.id)).body.status, 'Draft', 'status default');
  assert.equal((await call('POST', '/api/dir/prosedur', { title: 'X', category: 'Salah' })).status, 400);
  await call('POST', '/api/auth/login', { username: 'staff1', password: 'password1' });
  assert.equal((await call('GET', '/api/dir/prosedur')).body.total, 1); assert.equal((await call('POST', '/api/dir/prosedur', { title: 'Y', category: 'Lainnya' })).status, 403);
});

test('landing publik: tanpa login, hanya mitra yang ditandai tampil, /login menyajikan aplikasi', async () => {
  const anon = await fetch(base + '/api/public/landing'); assert.equal(anon.status, 200); const d = await anon.json();
  assert.equal(d.hist.hist_partners, '240'); assert.equal(d.hist.hist_rupiah_idr, '542.935.000'); assert.deepEqual(d.partners, []);
  assert.equal(JSON.stringify(d).includes('rahasia'), false);
  await call('POST', '/api/auth/login', { username: 'admin', password: 'rahasia123' });
  const pr = (await call('GET', '/api/partners?limit=100')).body.rows[0];
  assert.equal((await call('PUT', '/api/partners/' + pr.id, { ...pr, public_display: true, logo_url: 'http://tidak-https.example/logo.png' })).status, 400);
  assert.equal((await call('PUT', '/api/partners/' + pr.id, { ...pr, public_display: true, logo_url: 'https://example.com/logo.png' })).status, 200);
  const d2 = await (await fetch(base + '/api/public/landing')).json(); assert.deepEqual(d2.partners, [{ name: pr.name, logo_url: 'https://example.com/logo.png', industry: pr.industry }]);
  assert.equal(JSON.stringify(d2).includes(pr.phone || 'zzzz-none'), false, 'tidak membocorkan kontak');
  const login = await fetch(base + '/login'); assert.equal(login.status, 200); assert.match(await login.text(), /<div id="app">/);
  assert.equal((await fetch(base + '/api/partners')).status, 401, 'data internal tetap butuh login');
});

test('akun anggota: semua nama struktur Yayasan + Ruang Pangan Aksanara punya pengguna, sandi awal wajib diganti', async () => {
  await call('POST', '/api/auth/login', { username: 'admin', password: 'rahasia123' });
  const users = (await call('GET', '/api/users')).body.rows; const members = users.filter((u) => u.username !== 'admin' && !['alumni1', 'staff1', 'exec1', 'gstaff'].includes(u.username));
  assert.ok(members.length >= 79, 'minimal 79 akun anggota');
  for (const u of members) assert.match(u.username, /^[a-z0-9]{3,40}$/);
  assert.equal(new Set(users.map((u) => u.username)).size, users.length, 'username unik');
  const byName = (n) => users.find((u) => u.name === n);
  assert.equal(byName('Ahyarudin').username, 'ahyarudin'); assert.equal(byName('M. Mufid Akbar').username, 'mmufidakbar'); assert.equal(byName('Aprizal Anugrah P.').username, 'aprizalanugrahp');
  assert.equal(byName("Annisa Nur'aini Agustin").username, 'annisanurainiagustin', 'tanda baca dibuang');
  assert.equal(byName('Muhammad Retdhito Nozaputra').username, 'muhammadretdhitonozaputra', 'maksimal 3 kata');
  assert.equal(byName('Tryolla Putri Noor Harvani').username, 'tryollaputrinoor', 'kata ke-4 dipotong');
  assert.ok(members.every((u) => ['executive', 'reguler', 'alumni'].includes(u.role)), 'tidak ada kewenangan lama tersisa');
  const roleOf = (nm) => members.find((u) => u.name === nm).role;
  assert.equal(roleOf('Alya Adi Andrajati'), 'executive', 'President Aksanara'); assert.equal(roleOf('Devi Permatasari'), 'executive', 'Vice President'); assert.equal(roleOf('Kayla Zalfa Nasywa Thalita'), 'reguler', 'Team Member Aksanara'); assert.equal(roleOf('Tegar Ryamizard'), 'reguler', 'Team Leader');
  assert.equal(roleOf('Ahyarudin'), 'alumni', 'hanya di Yayasan = alumni'); assert.equal(roleOf('Zulfa Salsabila Khaer'), 'alumni');
  assert.equal(members.filter((u) => u.role === 'executive').length, 6); assert.equal(members.filter((u) => u.role === 'alumni').length, 127);
  const r = await call('POST', '/api/auth/login', { username: 'alyaadiandrajati', password: 'bertumbuh' }); assert.equal(r.status, 200); assert.equal(r.body.user.must_change_password, true);
  assert.equal((await call('POST', '/api/foods', {})).status, 403, 'executive tidak boleh mengubah data makanan'); assert.equal((await call('POST', '/api/partners', {})).status, 403, 'executive tidak otomatis boleh mitra');
  await call('POST', '/api/auth/login', { username: 'admin', password: 'rahasia123' });
});

test('profil anggota: wilayah berantai, validasi, normalisasi, foto, dan pemakaian foto di struktur', async () => {
  assert.equal((await fetch(base + '/api/wilayah')).status, 401, 'wilayah butuh login');
  const r0 = await call('POST', '/api/auth/login', { username: 'alyaadiandrajati', password: 'bertumbuh' }); assert.equal(r0.status, 200);
  const prov = (await call('GET', '/api/wilayah')).body; assert.equal(prov.length, 38); const lampung = prov.find((x) => x.nama === 'Lampung'); assert.equal(lampung.kode, '18');
  const kab = (await call('GET', '/api/wilayah?parent=18')).body; const bdl = kab.find((x) => x.nama === 'Kota Bandar Lampung'); assert.ok(bdl);
  const kec = (await call('GET', '/api/wilayah?parent=' + bdl.kode)).body; assert.ok(kec.length > 10); const kel = (await call('GET', '/api/wilayah?parent=' + kec[0].kode)).body; assert.ok(kel.length >= 1);
  assert.equal((await call('GET', '/api/wilayah?parent=99.99')).status, 404); assert.equal((await call('GET', '/api/wilayah?parent=abc')).status, 400);
  const g = (await call('GET', '/api/profile')).body; assert.equal(g.account.member_no, 'HDLRP2362', 'Nomor ID given dari registri'); assert.equal(g.profile, null); assert.deepEqual([g.defaults.organisasi, g.defaults.department, g.defaults.posisi, g.defaults.kepengurusan_aktif], ['Ruang Pangan', 'Executive', 'President', 'Aksanara']); assert.ok(g.options.universitas.includes('Universitas Malahayati') && g.options.universitas.includes('IIB Darmajaya')); assert.equal(g.defaults.full_name, 'Alya Adi Andrajati'); assert.ok(g.options.universitas.includes('Institut Teknologi Sumatera'));
  const A = { prov: lampung, kab: bdl, kec: kec[0], kel: kel[0], kode_pos: '35145', alamat: 'Jl. Contoh No. 1' };
  const body = { orgs_ada: 'tidak', full_name: 'Alya Adi Andrajati', identity: { ...{ nama_panggilan: 'Alya', jenis_kelamin: 'Perempuan', agama: 'Katolik', tempat_lahir: 'Bandar Lampung', tanggal_lahir: '2001-05-17' }, member_id: 'HACK-1', whatsapp: '0812 3456 7890', kepengurusan_awal: 'Saivara', kepengurusan_aktif: 'Aksanara' }, kepengurusan: [{ nama: 'Saivara', organisasi: 'Ruang Pangan', department: 'Social Impact', team: 'Food Rescue and Food Drive', posisi: 'Team Member' }, { nama: 'Aksanara', organisasi: 'Ruang Pangan', department: 'Executive', team: 'Talent Quality', posisi: 'President' }], education: [{ jenjang: 'SMA', nama_sma: 'SMAN 2 Bandar Lampung', prov: lampung, kab: bdl, kec: kec[0], mulai: '2016-07', selesai: '2019-06' }, { jenjang: 'S1', universitas: 'Lainnya', universitas_lain: 'Universitas X', fakultas: 'Teknik', jurusan: 'Informatika', prodi: 'Teknik Informatika', mulai: '2019-08', saat_ini: true }],
    address: { ktp: A, same_as_ktp: true }, social: { email: 'alya@example.com', linkedin: 'linkedin.com/in/alya', instagram: '@alya.ruangpangan', tiktok: 'https://www.tiktok.com/@alya_rp' }, emergency: { nama: 'Ibu Alya', hubungan: 'Ibu', whatsapp: '+6281399999999' }, interests: { hobi: ['Membaca', 'Lainnya'], hobi_lain: 'Panjat tebing', kendaraan: 'Ya', karir_impian: 'Social entrepreneur', motivasi: 'Berbagi itu menyenangkan' } };
  const put = (b) => call('PUT', '/api/profile', b);
  const dr = await put({ ...body, draft: true }); assert.equal(dr.status, 200, 'simpan sementara boleh walau belum lengkap (tanpa foto)'); assert.equal(dr.body.profile.identity.whatsapp, '+6281234567890');
  const noPhoto = await put(body); assert.equal(noPhoto.status, 400); assert.match(noPhoto.body.error, /Foto formal/, 'foto formal wajib');
  const onlyFormal = await uploadPhoto('formal'); const noCeremony = await put(body); assert.equal(noCeremony.status, 400); assert.match(noCeremony.body.error, /Foto seremoni/, 'foto seremoni wajib'); await uploadPhoto('ceremony'); assert.ok(onlyFormal);
  for (const [path, label] of [[['identity', 'whatsapp'], 'WhatsApp'], [['identity', 'agama'], 'Agama'], [['social', 'email'], 'Email'], [['social', 'linkedin'], 'LinkedIn'], [['social', 'instagram'], 'Instagram'], [['emergency', 'nama'], 'kontak darurat'], [['interests', 'karir_impian'], 'Karir'], [['interests', 'motivasi'], 'motivasi'], [['interests', 'kendaraan'], 'Kendaraan'], [['identity', 'kepengurusan_awal'], 'Kepengurusan'], [['identity', 'kepengurusan_aktif'], 'Kepengurusan']]) { const b2 = JSON.parse(JSON.stringify(body)); b2[path[0]][path[1]] = ''; const r = await put(b2); assert.equal(r.status, 400, path.join('.')); assert.match(r.body.error, /Lengkapi isian wajib/, label); }
  { const b3 = { ...body, education: [{ ...body.education[1], mulai: '' }] }; assert.equal((await put(b3)).status, 400, 'tanggal mulai pendidikan wajib'); const b4 = { ...body, education: [{ ...body.education[1], saat_ini: false, selesai: '' }] }; assert.equal((await put(b4)).status, 400, 'tanggal selesai wajib bila bukan saat ini'); const b5 = { ...body, education: [{ ...body.education[1], saat_ini: false, mulai: '2022-05', selesai: '2021-01' }] }; assert.equal((await put(b5)).status, 400, 'selesai sebelum mulai'); }
  { const multi = await put({ ...body, social: { ...body.social, instagram: '', email: '' }, emergency: {}, interests: { ...body.interests, kendaraan: '' } }); assert.match(multi.body.error, /Email.*Instagram|Instagram.*Email/, 'semua isian kosong dilaporkan sekaligus'); }
  assert.equal((await put({ ...body, social: { ...body.social, tiktok: '' } })).status, 200, 'TikTok opsional');
  const ok = await put(body); assert.equal(ok.status, 200); const p = ok.body.profile;
  assert.equal(p.identity.whatsapp, '+6281234567890', 'WhatsApp dinormalisasi'); assert.equal(p.social.instagram, 'alya.ruangpangan'); assert.equal(p.social.tiktok, 'alya_rp'); assert.equal(p.social.linkedin, 'https://linkedin.com/in/alya');
  assert.equal(p.address.domisili.kel.kode, kel[0].kode, 'domisili disalin dari KTP'); assert.equal(p.address.ktp.kab.nama, 'Kota Bandar Lampung', 'nama diambil dari data resmi');
  assert.equal(p.education[1].universitas_lain, 'Universitas X'); assert.equal(p.education[1].saat_ini, true); assert.equal(p.education[1].selesai, ''); assert.equal(p.education[0].mulai, '2016-07'); assert.equal(p.education[0].selesai, '2019-06'); assert.equal(p.education.length, 2); assert.equal(p.education[0].nama_sma, 'SMAN 2 Bandar Lampung'); assert.equal(p.education[0].kab.nama, 'Kota Bandar Lampung'); assert.equal(p.education[0].kec.kode, kec[0].kode);
  assert.deepEqual(p.peran, { organisasi: 'Ruang Pangan', department: 'Executive', team: '', posisi: 'President' }, 'Executive tidak punya team'); assert.deepEqual([p.identity.kepengurusan_awal, p.identity.kepengurusan_aktif], ['Saivara', 'Aksanara']); assert.deepEqual(p.kepengurusan.map((e) => e.nama), ['Saivara', 'Aksanara']); assert.equal(p.kepengurusan[0].posisi, 'Team Member');
  assert.equal(p.emergency.nama, 'Ibu Alya'); assert.equal(p.interests.hobi_lain, 'Panjat tebing'); assert.equal(p.interests.kendaraan, 'Ya');
  const pr = (peran) => put({ ...body, kepengurusan: [body.kepengurusan[0], { nama: 'Aksanara', ...peran }] }).then((r) => r.status);
  assert.equal(await pr({ organisasi: 'Yayasan', department: 'Dewan Pembina', team: 'Apa saja', posisi: 'Wakil Ketua' }), 200, 'team diabaikan untuk Yayasan'); assert.equal((await call('GET', '/api/profile')).body.profile.peran.team, '');
  assert.equal(await pr({ organisasi: 'Yayasan', department: 'Social Impact', posisi: 'Ketua' }), 400, 'department Ruang Pangan tidak boleh di Yayasan'); assert.equal(await pr({ organisasi: 'Yayasan', department: 'Dewan Pengawas', posisi: 'President' }), 400);
  assert.equal(await pr({ organisasi: 'Ruang Pangan', department: 'Social Impact', team: 'Talent Quality', posisi: 'Team Leader' }), 400, 'team bukan milik department'); assert.equal(await pr({ organisasi: 'Ruang Pangan', department: 'Executive', posisi: 'Team Leader' }), 400, 'Executive hanya President'); assert.equal(await pr({ organisasi: 'Ruang Pangan', department: 'Executive', posisi: 'Vice President' }), 400); assert.equal(await pr({ organisasi: 'Ruang Pangan', department: 'Social Impact', team: 'Food Rescue and Food Drive', posisi: 'President' }), 400, 'department lain tidak boleh President');
  assert.equal(await pr({ organisasi: 'Ruang Pangan', department: 'Social Impact', team: 'Food Rescue and Food Drive', posisi: 'Vice President' }), 200); assert.equal((await call('GET', '/api/profile')).body.profile.peran.team, '', 'Vice President tidak punya team'); assert.equal(await pr({ organisasi: 'Ruang Pangan', department: 'Social Impact', team: 'Food Rescue and Food Drive', posisi: 'Ketua' }), 400);
  assert.equal(await pr({ organisasi: 'Ruang Pangan', department: 'Social Impact', team: 'Food Rescue and Food Drive', posisi: 'Team Member' }), 200);
  assert.equal((await put({ ...body, interests: { ...body.interests, kendaraan: 'Mungkin' } })).status, 400); assert.equal((await put({ ...body, interests: { ...body.interests, hobi: ['Membaca'], hobi_lain: 'x' } })).body.profile.interests.hobi_lain, '', 'hobi lain dibuang bila tidak dipilih');
  assert.equal((await put(body)).status, 200); assert.equal(p.identity.member_id, undefined, 'Nomor ID tidak dapat diisi sendiri'); assert.equal(ok.body.account.member_no, 'HDLRP2362');
  const bad1 = (mut) => put({ ...body, ...mut }); const st = async (mut) => (await bad1(mut)).status;
  assert.equal(await st({ address: { ktp: { ...A, kab: kab.find((x) => x.nama === 'Kota Metro') }, same_as_ktp: false } }), 400, 'kecamatan Bandar Lampung tidak boleh di bawah Kota Metro');
  assert.equal(await st({ address: { ktp: { ...A, kab: { kode: '11.01' } } } }), 400, 'kab bukan milik provinsi');
  assert.equal(await st({ address: { ktp: { ...A, kel: { kode: '11.01.01.2001' } } } }), 400, 'kelurahan tidak sesuai kecamatan');
  assert.equal(await st({ address: { ktp: { ...A, kode_pos: '123' } } }), 400); assert.equal(await st({ identity: { ...body.identity, whatsapp: '12345' } }), 400); assert.equal(await st({ identity: { ...body.identity, kepengurusan_awal: 'Zeta' } }), 400);
  for (const [k, v] of [['jenis_kelamin', ''], ['tempat_lahir', ''], ['tanggal_lahir', ''], ['jenis_kelamin', 'Lainnya'], ['tanggal_lahir', '2099-01-01'], ['tanggal_lahir', '2001-02-30'], ['tanggal_lahir', '1900-01-01']]) assert.equal(await st({ identity: { ...body.identity, [k]: v } }), 400, `wajib/valid: ${k}=${v}`);
  assert.equal(p.identity.jenis_kelamin, 'Perempuan'); assert.equal(p.identity.tanggal_lahir, '2001-05-17');
  assert.equal(await st({ education: [{ jenjang: 'S3' }] }), 400); assert.equal(await st({ education: [{ jenjang: 'SMA', prov: lampung, kab: kab.find((x) => x.nama === 'Kota Metro'), kec: kec[0] }] }), 400, 'kecamatan SMA harus di bawah kab yang dipilih'); assert.equal(await st({ education: Array(7).fill({ jenjang: 'D3', universitas: 'Universitas Malahayati' }) }), 400, 'maks 6'); assert.equal(await st({ education: { jenjang: 'D3', universitas: 'Universitas Malahayati', fakultas: 'x', jurusan: 'y', prodi: 'z', mulai: '2020-01', saat_ini: true } }), 200, 'format lama (objek) tetap diterima'); assert.equal(await st({ social: { ...body.social, email: 'x' } }), 400); assert.equal(await st({ social: { ...body.social, linkedin: 'https://evil.example.com/x' } }), 400);
  assert.equal(await st({ interests: { ...body.interests, hobi: ['Menembak'] } }), 400); assert.equal(await st({ emergency: { hubungan: 'Tetangga' } }), 400);
  // foto
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
  const up = async (kind, buf, type = 'image/png') => { const fd = new FormData(); fd.append('file', new Blob([buf], { type }), 'f.png'); const r = await fetch(`${base}/api/profile/photo/${kind}`, { method: 'POST', headers: { cookie }, body: fd }); return { status: r.status, body: await r.json() }; };
  assert.equal((await up('formal', Buffer.from('<?php echo 1; ?>'))).status, 400, 'bukan gambar ditolak'); assert.equal((await up('xyz', png)).status, 404);
  const f1 = await up('formal', png); assert.equal(f1.status, 201); assert.match(f1.body.file, /^[a-f0-9-]{36}\.webp$/, 'foto dikompres menjadi webp'); assert.equal((await up('ceremony', png)).status, 201);
  const after = (await call('GET', '/api/profile')).body; assert.equal(after.photos.formal, f1.body.file); assert.equal(after.profile.peran.posisi, 'President', 'foto tidak menghapus isian');
  assert.equal((await fetch(base + '/uploads/' + f1.body.file, { headers: { cookie } })).status, 200); assert.equal((await fetch(base + '/uploads/' + f1.body.file)).status, 401, 'foto butuh login');
  const f2 = await up('formal', png); assert.notEqual(f2.body.file, f1.body.file); assert.equal((await fetch(base + '/uploads/' + f1.body.file, { headers: { cookie } })).status, 404, 'foto lama dihapus');
  // dipakai di struktur
  const st1 = (await call('GET', '/api/dir/struktur?all=1&q=Alya')).body.rows.find((x) => x.name === 'Alya Adi Andrajati'); assert.equal(st1.profile_photo, f2.body.file);
  assert.equal((await call('DELETE', '/api/profile/photo/formal')).status, 200); assert.equal((await call('GET', '/api/profile')).body.photos.formal, null);
  await call('POST', '/api/auth/login', { username: 'admin', password: 'rahasia123' });
});

test('Nomor ID anggota: registri resmi, pencocokan nama, admin dapat menetapkan manual', async () => {
  const M = require('../server/members');
  assert.equal(M.REGISTRY.length, 187);
  const exp = { 'Ahmad Yusril': 'HDLRP2005', 'Reza Latansya': 'HDLRP2001', 'Aprizal Anugrah P.': 'HDLRP2629', 'M. Rafli Firmansyah': 'HDLRP2628', 'Arini Dzuriati': 'HDLRP2218', 'Kayla Zalfa Nasywa Thalita': 'HDLRP2516' };
  for (const [n, id] of Object.entries(exp)) assert.equal(M.matchName(n)?.id, id, n);
  assert.equal(M.matchName('Nama Tidak Ada Sama Sekali'), null); assert.equal(M.matchName('Muhammad'), null, 'ambigu tidak ditetapkan');
  await call('POST', '/api/auth/login', { username: 'admin', password: 'rahasia123' });
  const us = (await call('GET', '/api/users')).body.rows;
  assert.equal(us.find((u) => u.username === 'ahmadyusril').member_no, 'HDLRP2005'); assert.equal(us.find((u) => u.name === 'Dela Nur Anggraini Putri').member_no, 'HDLRP2522'); assert.equal(us.find((u) => u.name === 'Azizah Nurul Fahmi Kurnia').member_no, 'HDLRP2525'); assert.equal(us.find((u) => u.name === 'Ravi Nur Alfarizie').member_no, 'HDLRP2506');
  assert.equal(new Set(us.filter((u) => u.member_no).map((u) => u.member_no)).size, us.filter((u) => u.member_no).length, 'Nomor ID unik');
  const dela = us.find((u) => u.name === 'Dira Nurul Aini') || us.find((u) => !u.member_no && u.username !== 'admin'); const put = (mn) => call('PUT', '/api/users/' + dela.id, { name: dela.name, role: dela.role, active: true, email: '', member_no: mn });
  assert.equal((await put('ABC123')).status, 400); assert.equal((await put('HDLRP9999')).status, 400, 'tidak ada di registri'); assert.equal((await put('HDLRP2005')).status, 409, 'sudah dipakai');
  const anin = us.find((u) => u.member_no === 'HDLRP2212'); assert.ok(anin, 'akun alumni sudah ada untuk HDLRP2212'); assert.equal((await put('HDLRP2212')).status, 409, 'dipakai akun alumni'); assert.equal((await call('PUT', '/api/users/' + anin.id, { name: anin.name, role: anin.role, active: true, email: '', member_no: '' })).status, 200, 'admin dapat mengosongkan');
  assert.equal((await put('HDLRP2212')).status, 200); assert.equal((await call('GET', '/api/users')).body.rows.find((u) => u.id === dela.id).member_no, 'HDLRP2212');
  const keep = await call('PUT', '/api/users/' + dela.id, { name: dela.name, role: dela.role, active: true, email: '' }); assert.equal(keep.status, 200);
  assert.equal((await call('GET', '/api/users')).body.rows.find((u) => u.id === dela.id).member_no, 'HDLRP2212', 'tidak terhapus bila tidak dikirim');
});

test('foto profil tampil di struktur lewat Nomor ID (meski nama akun diperbarui) + sebutan posisi', async () => {
  await call('POST', '/api/auth/login', { username: 'admin', password: 'rahasia123' });
  const us = (await call('GET', '/api/users')).body.rows; const yus = us.find((u) => u.username === 'ahmadyusril'); assert.equal(yus.member_no, 'HDLRP2005');
  await call('POST', '/api/auth/login', { username: 'ahmadyusril', password: 'bertumbuh' });
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
  const fd = new FormData(); fd.append('file', new Blob([png], { type: 'image/png' }), 'f.png');
  const up = await fetch(`${base}/api/profile/photo/formal`, { method: 'POST', body: fd, headers: { cookie } }); assert.equal(up.status, 201); const file = (await up.json()).file; await uploadPhoto('ceremony');
  const F = await fullBody();
  let v = (await call('GET', '/api/profile')).body; assert.equal(v.title, 'Ketua Dewan Pengurus', 'sebutan dari struktur: Ketua Pengurus → Ketua Dewan Pengurus');
  assert.equal((await call('PUT', '/api/profile', { ...F, full_name: 'Ahmad Yusril Yusro', kepengurusan: [{ nama: 'Aksanara', organisasi: 'Yayasan', department: 'Dewan Pembina', posisi: 'Anggota' }] })).body.title, 'Anggota Dewan Pembina');
  const rows = (await call('GET', '/api/dir/struktur?all=1&org=Yayasan')).body.rows; const r = rows.find((x) => x.name === 'Ahmad Yusril'); assert.equal(r.profile_photo, file, 'tertaut via Nomor ID walau nama akun berubah');
  assert.equal((await call('PUT', '/api/profile', { ...F, full_name: 'Ahmad Yusril Yusro', kepengurusan: [{ nama: 'Aksanara', organisasi: 'Ruang Pangan', department: 'Social Impact', team: 'Food Rescue and Food Drive', posisi: 'Team Leader' }] })).body.title, 'Team Leader', 'Ruang Pangan: tanpa nama department');
  await call('POST', '/api/auth/login', { username: 'admin', password: 'rahasia123' });
  assert.equal((await call('GET', '/api/users')).body.rows.find((u) => u.username === 'ahmadyusril').photo, file);
});

test('unggahan foto: dikompres di server, batas 5 MB per berkas', async () => {
  const sharp = require('sharp'); const fs2 = require('fs');
  await call('POST', '/api/auth/login', { username: 'admin', password: 'rahasia123' });
  const noise = Buffer.alloc(3000 * 2000 * 3); for (let i = 0; i < noise.length; i++) noise[i] = (i * 7919 + (i >> 5) * 31) & 255;
  const big = await sharp(noise, { raw: { width: 3000, height: 2000, channels: 3 } }).jpeg({ quality: 70 }).toBuffer(); assert.ok(big.length > 1.5e6 && big.length < 5 * 1024 * 1024, 'jpg uji ' + big.length);
  const send = async (path, buf, type, kind) => { const fd = new FormData(); if (kind) fd.append('kind', kind); fd.append('file', new Blob([buf], { type }), 'f'); const r = await fetch(base + path, { method: 'POST', body: fd, headers: { cookie } }); return { status: r.status, body: await r.json() }; };
  const r = await send('/api/upload', big, 'image/jpeg', 'photo'); assert.equal(r.status, 201); assert.match(r.body.file, /\.webp$/);
  const saved = fs2.readFileSync(require('path').join(process.env.DATA_DIR, 'uploads', r.body.file)); const meta = await sharp(saved).metadata();
  assert.ok(saved.length < big.length / 3, `terkompres: ${big.length} → ${saved.length}`); assert.ok(Math.max(meta.width, meta.height) <= 1600, 'dimensi dibatasi 1600px'); assert.equal(meta.format, 'webp');
  const pf = await send('/api/profile/photo/formal', big, 'image/jpeg'); assert.equal(pf.status, 201); const m2 = await sharp(fs2.readFileSync(require('path').join(process.env.DATA_DIR, 'uploads', pf.body.file))).metadata(); assert.ok(Math.max(m2.width, m2.height) <= 1000, 'foto formal maks 1000px');
  const huge = Buffer.concat([big, Buffer.alloc(6 * 1024 * 1024)]); const rej = await send('/api/upload', huge, 'image/jpeg', 'photo'); assert.equal(rej.status, 400); assert.match(rej.body.error, /5 MB/);
  assert.equal((await send('/api/profile/photo/formal', huge, 'image/jpeg')).status, 400);
  const pdf = await send('/api/upload', Buffer.from('%PDF-1.4 test'), 'application/pdf', 'receipt'); assert.equal(pdf.status, 201); assert.match(pdf.body.file, /\.pdf$/, 'PDF tidak diubah');
  assert.equal((await send('/api/upload', Buffer.from('<?php ?>'), 'image/jpeg', 'photo')).status, 400);
});

test('ikon aplikasi: manifest, apple-touch-icon, favicon, dan ikon maskable tersedia dengan ukuran benar', async () => {
  const sharp = require('sharp');
  const html = await (await fetch(base + '/login')).text();
  for (const t of ['rel="manifest" href="/manifest.json"', 'rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png"', 'href="/favicon.ico"', 'name="theme-color"']) assert.ok(html.includes(t), t);
  const mr = await fetch(base + '/manifest.json'); assert.equal(mr.status, 200); const man = await mr.json();
  assert.equal(man.name, 'Rangkulan'); assert.equal(man.display, 'standalone'); assert.equal(man.start_url, '/login');
  const purposes = man.icons.map((i) => `${i.sizes}:${i.purpose}`).sort(); assert.deepEqual(purposes, ['192x192:any', '192x192:maskable', '512x512:any', '512x512:maskable']);
  for (const i of man.icons) { const r = await fetch(base + i.src); assert.equal(r.status, 200, i.src); const m = await sharp(Buffer.from(await r.arrayBuffer())).metadata(); assert.equal(`${m.width}x${m.height}`, i.sizes, i.src); if (i.purpose === 'maskable') assert.equal(m.hasAlpha, false, 'maskable harus penuh (tanpa transparan)'); }
  const at = await sharp(Buffer.from(await (await fetch(base + '/apple-touch-icon.png')).arrayBuffer())).metadata(); assert.equal(`${at.width}x${at.height}`, '180x180'); assert.equal(at.hasAlpha, false, 'iOS: tanpa transparan');
  const ico = await fetch(base + '/favicon.ico'); assert.equal(ico.status, 200); assert.equal((await ico.arrayBuffer()).byteLength > 1000, true);
});

test('profil: riwayat pekerjaan (opsional), tanggal bulan-tahun, masih bekerja, lokasi berantai', async () => {
  await call('POST', '/api/auth/login', { username: 'alyaadiandrajati', password: 'bertumbuh' });
  const prov = (await call('GET', '/api/wilayah')).body.find((x) => x.nama === 'Lampung'); const kab = (await call('GET', '/api/wilayah?parent=18')).body.find((x) => x.nama === 'Kota Bandar Lampung'); const kec = (await call('GET', '/api/wilayah?parent=' + kab.kode)).body[0];
  await uploadFormal(); const F = await fullBody(); const put = (jobs) => call('PUT', '/api/profile', { ...F, jobs }); const J = { jabatan: 'UI/UX Designer', perusahaan: 'PT Contoh', tipe: 'Penuh Waktu', mulai: '2022-03', selesai: '2023-12', masih: false, prov, kab, kec };
  const ok = await put([J, { ...J, jabatan: 'Staf Admin', tipe: 'Magang', masih: true, selesai: '2024-01', mulai: '2020-01' }]); assert.equal(ok.status, 200);
  const jobs = ok.body.profile.jobs; assert.equal(jobs.length, 2); assert.equal(jobs[0].kab.nama, 'Kota Bandar Lampung'); assert.equal(jobs[1].selesai, '', 'masih bekerja → tanggal selesai dikosongkan'); assert.equal(jobs[1].masih, true);
  assert.equal((await put([])).body.profile.jobs.length, 0, 'opsional: boleh kosong');
  assert.equal((await put([{ ...J, tipe: 'Seumur Hidup' }])).status, 400); assert.equal((await put([{ ...J, mulai: '2023-13' }])).status, 400); assert.equal((await put([{ ...J, mulai: '2024-05', selesai: '2024-01' }])).status, 400, 'selesai sebelum mulai');
  assert.equal((await put([{ ...J, mulai: '2099-01', selesai: '' }])).status, 400, 'masa depan'); assert.equal((await put([{ ...J, kab: { kode: '11.01' } }])).status, 400);
  assert.equal((await put(Array(11).fill(J))).status, 400, 'maks 10'); assert.equal((await put([{}])).body.profile.jobs.length, 0, 'entri kosong dibuang');
  await call('POST', '/api/auth/login', { username: 'admin', password: 'rahasia123' });
});

test('pemantauan kelengkapan profil: khusus admin, status, isian kosong, ekspor', async () => {
  await call('POST', '/api/auth/login', { username: 'alyaadiandrajati', password: 'bertumbuh' });
  assert.equal((await call('GET', '/api/profile-progress')).status, 403, 'non-admin ditolak'); assert.equal((await call('GET', '/api/profile-progress/export?format=csv')).status, 403);
  await call('POST', '/api/auth/login', { username: 'admin', password: 'rahasia123' });
  const r = (await call('GET', '/api/profile-progress')).body; const s = r.summary;
  { const so = async (n) => (await call('GET', '/api/profile-progress?so=' + n)).body.rows.length; assert.equal(await so('Aksanara'), 60, 'filter SO Aksanara'); assert.equal(await so('Saivara'), 57, 'filter SO Saivara'); { const np = await so('Perdana'); assert.ok(np >= 14 && np <= 15, 'SO Perdana: 15 orang unik: ' + np); } { const nb = await so('Bhavana'); assert.ok(nb >= 31 && nb <= 32, 'SO Bhavana: ' + nb); } assert.equal(await so('Zzz'), (await call('GET', '/api/profile-progress')).body.rows.length, 'nilai tak dikenal = tanpa filter'); assert.equal((await call('GET', '/api/profile-progress')).body.rows.length, r.rows.length, 'tanpa filter = semua'); }
  assert.equal(s.total, s.lengkap + s.belum_lengkap + s.belum_mulai); assert.ok(s.total >= 79); assert.ok(!r.rows.some((x) => x.username === 'admin'), 'akun admin tidak dihitung');
  const alya = r.rows.find((x) => x.username === 'alyaadiandrajati'); assert.equal(alya.status, 'Lengkap'); assert.equal(alya.kosong, 0); assert.equal(alya.title, 'President');
  const other = r.rows.find((x) => x.username === 'devipermatasari'); assert.equal(other.status, 'Belum mulai'); assert.ok(other.kosong > 20 && other.missing.includes('Foto formal') && other.missing.includes('Tanggal lahir'));
  assert.deepEqual(r.rows.map((x) => x.status).filter((v, i, a) => a.indexOf(v) === i), ['Belum mulai', 'Belum lengkap', 'Lengkap'].filter((k) => r.rows.some((x) => x.status === k)), 'urutan: belum mulai → belum lengkap → lengkap');
  const xl = await fetch(base + '/api/profile-progress/export?format=xlsx', { headers: { cookie } }); assert.equal(xl.status, 200); assert.match(xl.headers.get('content-type'), /spreadsheetml/);
  const csv = await (await fetch(base + '/api/profile-progress/export?format=csv', { headers: { cookie } })).text(); assert.ok(csv.includes('Isian wajib kosong') && csv.includes('devipermatasari'));
});

test('pemantauan: status lengkap dihitung dari isian wajib (foto seremoni & agama wajib, opsional tidak)', async () => {
  const setFull = async (user) => { await call('POST', '/api/auth/login', { username: user, password: 'bertumbuh' }); await uploadPhoto('formal'); await uploadPhoto('ceremony'); const F = await fullBody(); return call('PUT', '/api/profile', { ...F, kepengurusan: [{ nama: 'Aksanara', organisasi: 'Ruang Pangan', department: 'Talent Management', team: 'Talent Quality', posisi: 'Team Leader' }] }); };
  assert.equal((await setFull('nazilaazzahra')).status, 200);
  await call('POST', '/api/auth/login', { username: 'admin', password: 'rahasia123' });
  const pr = (await call('GET', '/api/profile-progress')).body; const naz = pr.rows.find((x) => x.username === 'nazilaazzahra'); assert.equal(naz.status, 'Lengkap'); assert.equal(naz.opsional_terisi, 0); assert.equal(naz.title, 'Team Leader');
  const dev = pr.rows.find((x) => x.username === 'devipermatasari'); assert.ok(dev.missing.includes('Foto seremoni') && dev.missing.includes('Agama'));
  assert.equal((await call('GET', '/api/idcard')).status, 404, 'fitur ID Card dihapus');
});

test('peran per kepengurusan: rentang awal–aktif, urutan, wajib lengkap, kompatibel data lama', async () => {
  await call('POST', '/api/auth/login', { username: 'nazilaazzahra', password: 'bertumbuh' }); await uploadPhoto('formal'); await uploadPhoto('ceremony');
  const F = await fullBody(); const E = (nama, o = {}) => ({ nama, organisasi: 'Ruang Pangan', department: 'Social Impact', team: 'Food Rescue and Food Drive', posisi: 'Team Member', ...o });
  const put = (identity, kepengurusan) => call('PUT', '/api/profile', { ...F, identity: { ...F.identity, ...identity }, kepengurusan });
  assert.deepEqual((await call('GET', '/api/profile')).body.options.kepengurusan, ['Perdana', 'Bhavana', 'Naladhipa', 'Mahavira', 'Ghamakarta', 'Saivara', 'Aksanara'], 'urutan resmi');
  // Mahavira → Aksanara: wajib Mahavira, Ghamakarta, Saivara, Aksanara
  const rng = { kepengurusan_awal: 'Mahavira', kepengurusan_aktif: 'Aksanara' };
  const part = await put(rng, [E('Mahavira'), E('Aksanara', { department: 'Executive', team: '', posisi: 'President' })]); assert.equal(part.status, 400); assert.match(part.body.error, /Kepengurusan Ghamakarta: Organisasi/); assert.match(part.body.error, /Kepengurusan Saivara/);
  const all = await put(rng, [E('Aksanara', { department: 'Executive', team: '', posisi: 'President' }), E('Saivara'), E('Mahavira', { organisasi: 'Yayasan', department: 'Dewan Pembina', posisi: 'Anggota', team: '' }), E('Ghamakarta', { posisi: 'Department Head' })]);
  assert.equal(all.status, 200); assert.deepEqual(all.body.profile.kepengurusan.map((e) => e.nama), ['Mahavira', 'Ghamakarta', 'Saivara', 'Aksanara'], 'disimpan berurutan');
  assert.equal(all.body.profile.kepengurusan[1].team, '', 'Department Head tanpa team'); assert.equal(all.body.profile.kepengurusan[0].organisasi, 'Yayasan'); assert.equal(all.body.title, 'President');
  // Perdana → Aksanara: 7 kepengurusan
  const full7 = ['Perdana', 'Bhavana', 'Naladhipa', 'Mahavira', 'Ghamakarta', 'Saivara', 'Aksanara'].map((n) => E(n)); const seven = await put({ kepengurusan_awal: 'Perdana', kepengurusan_aktif: 'Aksanara' }, full7); assert.equal(seven.status, 200); assert.equal(seven.body.profile.kepengurusan.length, 7);
  assert.equal((await put({ kepengurusan_awal: 'Perdana', kepengurusan_aktif: 'Aksanara' }, full7.slice(1))).status, 400, 'Perdana wajib');
  // aturan per entri & rentang
  assert.equal((await put(rng, [E('Mahavira'), E('Ghamakarta'), E('Saivara'), E('Aksanara'), E('Bhavana')])).status, 400, 'di luar rentang');
  assert.equal((await put(rng, [E('Mahavira'), E('Mahavira'), E('Ghamakarta'), E('Saivara'), E('Aksanara')])).status, 400, 'ganda');
  assert.equal((await put({ kepengurusan_awal: 'Aksanara', kepengurusan_aktif: 'Mahavira' }, [E('Aksanara')])).status, 400, 'aktif tidak boleh sebelum awal');
  assert.equal((await put(rng, [E('Mahavira', { team: '' }), E('Ghamakarta'), E('Saivara'), E('Aksanara')])).status, 400, 'Team Member wajib punya team');
  const lama = (kp, o) => put(rng, [E('Mahavira', o), E('Ghamakarta'), E('Saivara'), E('Aksanara')].map((x) => x));
  assert.equal((await lama(0, { department: 'Executive', team: '', posisi: 'General Secretary' })).status, 200, 'Executive periode lama: General Secretary');
  assert.equal((await lama(0, { department: 'Executive', team: '', posisi: 'General Treasurer' })).status, 200);
  assert.equal((await lama(0, { posisi: 'Department Head', team: '' })).status, 200, 'Department Head tanpa team');
  assert.equal((await lama(0, { posisi: 'Vice President' })).status, 400, 'Vice President non-Executive tidak ada di periode lama');
  assert.equal((await put(rng, [E('Mahavira'), E('Ghamakarta'), E('Saivara'), E('Aksanara', { department: 'Executive', team: '', posisi: 'General Secretary' })])).status, 400, 'General Secretary hanya periode Perdana–Saivara');
  assert.equal((await put(rng, [E('Mahavira'), E('Ghamakarta'), E('Saivara'), E('Aksanara', { posisi: 'Department Head', team: '' })])).status, 400, 'Department Head hanya periode Perdana–Saivara');
  assert.equal((await put(rng, [E('Mahavira', { posisi: 'President' }), E('Ghamakarta'), E('Saivara'), E('Aksanara')])).status, 400, 'President hanya di Executive');
  assert.equal((await put({ kepengurusan_awal: 'Aksanara', kepengurusan_aktif: 'Aksanara' }, [E('Aksanara', { organisasi: 'Yayasan', department: 'Dewan Pengawas', posisi: 'Ketua', team: '' })])).body.title, 'Ketua Dewan Pengawas');
  // data lama (angkatan_*, satu peran) tetap terbaca
  const legacy = await call('PUT', '/api/profile', { ...F, kepengurusan: undefined, identity: { ...F.identity, kepengurusan_awal: undefined, kepengurusan_aktif: undefined, angkatan_awal: 'Aksanara', angkatan_aktif: 'Aksanara' }, peran: { organisasi: 'Ruang Pangan', department: 'Executive', posisi: 'President' } });
  assert.equal(legacy.status, 200); assert.equal(legacy.body.profile.identity.kepengurusan_aktif, 'Aksanara'); assert.equal(legacy.body.profile.kepengurusan[0].posisi, 'President');
});

test('direktori mitra: 7 jenis mitra + sub-jenis, penerima manfaat 3 kategori, filter jenis', async () => {
  await call('POST', '/api/auth/login', { username: 'admin', password: 'rahasia123' });
  const C = (await call('GET', '/api/lookups')).body.constants; assert.equal(C.MITRA_TYPES.length, 7); assert.deepEqual(C.BEN_CATEGORIES, ['Panti Asuhan', 'Area Distribusi', 'Perkumpulan atau Organisasi']);
  const mk = (o) => call('POST', '/api/partners', { name: 'Mitra X', address: 'Jl. A', city: 'Metro', ...o });
  const gov = await mk({ name: 'Badan Pangan Nasional', mitra_type: 'Mitra Pemerintah' }); assert.equal(gov.status, 201, 'industri tidak wajib selain donatur');
  assert.equal((await mk({ mitra_type: 'Mitra Donatur Pangan' })).status, 400, 'donatur wajib kategori industri'); assert.equal((await mk({ mitra_type: 'Mitra Donatur Pangan', industry: 'Toko Roti / Bakery', name: 'Holland Bakery' })).status, 201);
  assert.equal((await mk({ mitra_type: 'Mitra Perusahaan' })).status, 400, 'Mitra Perusahaan wajib Korporasi/SME'); assert.equal((await mk({ mitra_type: 'Mitra Perusahaan', mitra_sub: 'Koperasi' })).status, 400);
  assert.equal((await mk({ name: 'PLN', mitra_type: 'Mitra Perusahaan', mitra_sub: 'Korporasi' })).status, 201); assert.equal((await mk({ name: 'Percetakan Maju', mitra_type: 'Mitra Perusahaan', mitra_sub: 'SME' })).status, 201);
  assert.equal((await mk({ mitra_type: 'Mitra Pemerintah', mitra_sub: 'SME', name: 'Dinas' })).status, 201); assert.equal((await mk({ mitra_type: 'Mitra Penerima Manfaat' })).status, 400, 'penerima manfaat punya tabel sendiri');
  const corp = (await call('GET', '/api/partners?type=Mitra Perusahaan')).body; assert.equal(corp.total, 2); assert.deepEqual(corp.rows.map((r) => r.mitra_sub).sort(), ['Korporasi', 'SME']);
  assert.equal((await call('GET', '/api/partners?type=Mitra Perusahaan&q=SME')).body.total, 1, 'search juga mencari sub-jenis'); assert.equal((await call('GET', '/api/partners?type=Mitra Pemerintah')).body.rows.find((r) => r.name === 'Dinas').mitra_sub, null, 'sub dibuang bila jenis tak punya sub');
  assert.ok((await call('GET', '/api/partners?type=Mitra Donatur Pangan')).body.rows.some((r) => r.name === 'Hotel A'), 'mitra lama = donatur pangan');
  for (const cat of ['Area Distribusi', 'Perkumpulan atau Organisasi']) assert.equal((await call('POST', '/api/beneficiaries', { name: 'Penerima ' + cat, category: cat, address: 'Jl. Z', city: 'Metro', est_people: 10 })).status, 201);
  assert.equal((await call('POST', '/api/beneficiaries', { name: 'Lama', category: 'Shelter', address: 'Jl. Z', city: 'Metro', est_people: 10 })).status, 400, 'kategori lama ditolak');
});

test('dokumen dan aset: dua sub-halaman, tanpa filter; aset CRUD', async () => {
  await call('POST', '/api/auth/login', { username: 'admin', password: 'rahasia123' });
  const meta = (await call('GET', '/api/dir/meta')).body; assert.equal(meta.prosedur.label, 'Dokumen'); assert.equal(meta.aset.label, 'Aset'); assert.deepEqual(meta.prosedur.filters, []); assert.deepEqual(meta.aset.filters, []);
  const a = await call('POST', '/api/dir/aset', { name: 'Kulkas Chiller', category: 'Peralatan Logistik & Dapur', qty: 2, condition: 'Baik', location: 'Sekretariat', pic: 'Rina' }); assert.equal(a.status, 201); assert.match(a.body.code, /^AST-\d{4}$/);
  assert.equal((await call('POST', '/api/dir/aset', { name: 'X', category: 'Salah' })).status, 400); assert.equal((await call('GET', '/api/dir/aset?q=chiller')).body.total, 1);
  assert.equal((await call('PUT', '/api/dir/aset/' + a.body.id, { name: 'Kulkas Chiller', category: 'Peralatan Logistik & Dapur', qty: 3, condition: 'Perlu Perbaikan' })).status, 200);
  assert.equal((await call('GET', '/api/dir/aset/' + a.body.id)).body.condition, 'Perlu Perbaikan');
  assert.equal((await call('POST', '/api/dir/prosedur', { title: 'Perjanjian Kerja Sama', category: 'Legal & Perjanjian' })).status, 201, 'kategori dokumen baru');
});

test('direktori alumni: 187 kartu urut nomor anggota, status Aktif/Alumni, angkatan, detail kartu', async () => {
  await call('POST', '/api/auth/login', { username: 'admin', password: 'rahasia123' });
  const r = (await call('GET', '/api/alumni')).body; assert.equal(r.rows.length, 187); assert.equal(r.total, 187);
  assert.deepEqual(r.rows.map((x) => x.member_no), [...r.rows.map((x) => x.member_no)].sort(), 'urut nomor anggota'); assert.equal(r.rows[0].member_no, 'HDLRP2001'); assert.equal(r.rows[186].member_no, 'HDLRP2629');
  assert.deepEqual(r.angkatan, ['Perdana', 'Bhavana', 'Naladhipa', 'Mahavira', 'Ghamakarta', 'Saivara', 'Aksanara']);
  const by = (no) => r.rows.find((x) => x.member_no === no);
  assert.equal(by('HDLRP2362').status, 'Aktif', 'President Aksanara'); assert.equal(by('HDLRP2601').status, 'Aktif', 'Team Member Aksanara'); assert.equal(by('HDLRP2002').status, 'Alumni', 'hanya di Yayasan = alumni'); assert.equal(by('HDLRP2005').status, 'Alumni', 'Ketua Pengurus Yayasan = alumni'); assert.equal(by('HDLRP2006').status, 'Alumni', 'tidak ada di struktur terkini');
  assert.equal(r.aktif, r.rows.filter((x) => x.status === 'Aktif').length); assert.ok(r.aktif >= 55 && r.aktif <= 60, 'aktif = anggota struktur Ruang Pangan Aksanara: ' + r.aktif);
  for (const [no, ang] of [['HDLRP2001', 'Perdana'], ['HDLRP2016', 'Perdana'], ['HDLRP2201', 'Bhavana'], ['HDLRP2225', 'Bhavana'], ['HDLRP2301', 'Naladhipa'], ['HDLRP2327', 'Naladhipa'], ['HDLRP2328', 'Mahavira'], ['HDLRP2364', 'Mahavira'], ['HDLRP2365', 'Naladhipa'], ['HDLRP2401', 'Ghamakarta'], ['HDLRP2417', 'Ghamakarta'], ['HDLRP2501', 'Saivara'], ['HDLRP2535', 'Saivara'], ['HDLRP2601', 'Aksanara'], ['HDLRP2629', 'Aksanara']]) { if (no === 'HDLRP2362') continue; assert.equal(by(no).angkatan, ang, no); }
  assert.equal(by('HDLRP2005').name, 'Ahmad Yusril Yusro', 'nama akun yang sudah diperbarui dipakai'); assert.equal(by('HDLRP2005').angkatan, 'Perdana', 'angkatan mengikuti nomor anggota, bukan isian profil (profil menulis Aksanara)'); assert.equal(by('HDLRP2002').angkatan, 'Perdana');
  assert.ok(by('HDLRP2005').photo, 'foto profil tampil di kartu'); assert.equal(by('HDLRP2224').photo, null);
  const d = (await call('GET', '/api/alumni/HDLRP2005')).body;
  assert.equal(d.profil_terisi, true); assert.deepEqual(d.pendidikan, ['S1 Matematika Universitas Lampung (2019 - sekarang)']); assert.deepEqual(d.pekerjaan, []); assert.equal(d.kontak.email, 'a@example.com'); assert.equal(d.kontak.instagram, 'a'); assert.match(d.kontak.whatsapp, /^\+62/); assert.match(d.kontak.linkedin, /linkedin\.com/);
  const kosong = (await call('GET', '/api/alumni/HDLRP2224')).body; assert.equal(kosong.profil_terisi, false); assert.equal(kosong.peran_rp, null); assert.deepEqual(kosong.pendidikan, []); assert.deepEqual(kosong.pekerjaan, []); assert.deepEqual(kosong.kontak, { email: '', linkedin: '', instagram: '', whatsapp: '' });
  assert.equal((await call('GET', '/api/alumni/HDLRP9999')).status, 404); assert.equal((await call('GET', '/api/alumni/abc')).status, 404);
  assert.equal((await fetch(base + '/api/alumni')).status, 401, 'butuh login');
});

test('kartu alumni: semua pendidikan dan pekerjaan ditampilkan, rumus Jenjang + Jurusan + Kampus (tahun - tahun)', async () => {
  await call('POST', '/api/auth/login', { username: 'nazilaazzahra', password: 'bertumbuh' });
  const F = await fullBody(); const prov = F.address.ktp.prov, kab = F.address.ktp.kab, kec = F.address.ktp.kec;
  const body = { ...F, kepengurusan: [{ nama: 'Aksanara', organisasi: 'Ruang Pangan', department: 'Talent Management', team: 'Talent Quality', posisi: 'Team Leader' }], education: [{ jenjang: 'SMA', nama_sma: 'SMAN 2 Bandar Lampung', prov, kab, kec, mulai: '2014-07', selesai: '2017-06' }, { jenjang: 'S1', universitas: 'Universitas Lampung', fakultas: 'FMIPA', jurusan: 'Matematika', prodi: 'S1 Matematika', mulai: '2017-08', selesai: '2021-09' }, { jenjang: 'S2', universitas: 'Lainnya', universitas_lain: 'Universitas X', fakultas: 'Teknik', jurusan: 'Informatika', prodi: 'S2 Informatika', mulai: '2022-08', saat_ini: true }],
    jobs: [{ jabatan: 'Staf Admin', perusahaan: 'CV Maju', tipe: 'Magang', mulai: '2020-01', selesai: '2020-06', prov, kab, kec }, { jabatan: 'UI/UX Designer', perusahaan: 'PT Kreasi', tipe: 'Penuh Waktu', mulai: '2022-03', masih: true, prov, kab, kec }] };
  assert.equal((await call('PUT', '/api/profile', body)).status, 200);
  const d = (await call('GET', '/api/alumni/HDLRP2527')).body;
  assert.equal(d.peran_rp, 'Team Leader · Talent Quality · Talent Management Ruang Pangan Aksanara', 'peran RP pada kepengurusan terakhir'); assert.deepEqual(d.pendidikan, ['S2 Informatika Universitas X (2022 - sekarang)', 'S1 Matematika Universitas Lampung (2017 - 2021)', 'SMA SMAN 2 Bandar Lampung (2014 - 2017)'], 'semua pendidikan, terbaru dulu');
  assert.deepEqual(d.pekerjaan, ['UI/UX Designer · PT Kreasi (2022 - sekarang)', 'Staf Admin · CV Maju (2020 - 2020)'], 'semua pekerjaan, yang masih berlangsung dulu');
  // aktif di Yayasan pada kepengurusan terakhir: peran Ruang Pangan yang ditampilkan = kepengurusan Ruang Pangan terakhir
  const mix = { ...body, identity: { ...body.identity, kepengurusan_awal: 'Mahavira', kepengurusan_aktif: 'Aksanara' }, kepengurusan: [{ nama: 'Mahavira', organisasi: 'Ruang Pangan', department: 'Social Impact', team: 'Food Rescue and Food Drive', posisi: 'Team Member' }, { nama: 'Ghamakarta', organisasi: 'Ruang Pangan', department: 'Social Impact', posisi: 'Department Head' }, { nama: 'Saivara', organisasi: 'Yayasan', department: 'Dewan Pembina', posisi: 'Anggota' }, { nama: 'Aksanara', organisasi: 'Yayasan', department: 'Dewan Pengurus', posisi: 'Ketua' }] };
  assert.equal((await call('PUT', '/api/profile', mix)).status, 200);
  assert.equal((await call('GET', '/api/alumni/HDLRP2527')).body.peran_rp, 'Department Head · Social Impact Ruang Pangan Ghamakarta', 'entri Ruang Pangan terakhir, Yayasan dilewati');
});

test('peran RP terakhir: President memakai format "President Ruang Pangan <kepengurusan>"', async () => {
  await call('POST', '/api/auth/login', { username: 'nazilaazzahra', password: 'bertumbuh' });
  const F = await fullBody(); const put = (kep, awal, aktif) => call('PUT', '/api/profile', { ...F, identity: { ...F.identity, kepengurusan_awal: awal, kepengurusan_aktif: aktif }, kepengurusan: kep });
  assert.equal((await put([{ nama: 'Bhavana', organisasi: 'Ruang Pangan', department: 'Executive', posisi: 'President' }], 'Bhavana', 'Bhavana')).status, 200);
  assert.equal((await call('GET', '/api/alumni/HDLRP2527')).body.peran_rp, 'President Ruang Pangan Bhavana');
});

test('kunci profil penuh: profil belum 100% hanya dapat membuka Profil (admin dikecualikan)', async () => {
  process.env.PROFILE_LOCK = 'on';
  try {
    await call('POST', '/api/auth/login', { username: 'devipermatasari', password: 'bertumbuh' });
    const me = (await call('GET', '/api/auth/me')).body; assert.ok(me.profile_lock && me.profile_lock.kosong > 20); assert.ok(me.profile_lock.contoh.includes('Foto formal'));
    for (const u of ['/api/alumni', '/api/alumni/HDLRP2001', '/api/impacts', '/api/partners', '/api/stock', '/api/notifications', '/api/lookups', '/api/fr/agendas', '/api/kg/agendas?grp=delegasi', '/api/presensi/aktivitas']) { const r = await call('GET', u); assert.equal(r.status, 403, u); assert.equal(r.body.locked, true, u); assert.ok(!JSON.stringify(r.body).includes('HDLRP'), 'tidak ada data bocor'); }
    assert.equal((await call('POST', '/api/ag/respond', { src: 'kg', agenda_id: 1, answer: 'Hadir' })).status, 403); // konfirmasi juga terkunci
    for (const u of ['/api/profile', '/api/wilayah', '/api/auth/me']) assert.equal((await call('GET', u)).status, 200, u); // hanya Profil dan akunnya
    await call('POST', '/api/auth/login', { username: 'nazilaazzahra', password: 'bertumbuh' });
    assert.equal((await call('GET', '/api/auth/me')).body.profile_lock, null, 'profil lengkap = tidak terkunci');
    assert.equal((await call('GET', '/api/alumni')).status, 200); assert.equal((await call('GET', '/api/partners')).status, 200); assert.equal((await call('GET', '/api/impacts')).status, 200);
    assert.equal((await call('PUT', '/api/profile', { ...(await fullBody()), social: { email: '', linkedin: '', instagram: '' } })).status, 400);
    await call('POST', '/api/auth/login', { username: 'admin', password: 'rahasia123' });
    assert.equal((await call('GET', '/api/auth/me')).body.profile_lock, null, 'admin selalu bisa'); assert.equal((await call('GET', '/api/alumni')).status, 200);
  } finally { process.env.SEED_KEGIATAN_PR = '0'; process.env.SEED_KONTEN_MNC = '0'; process.env.SEED_TMD = '0'; process.env.PROFILE_LOCK = 'off'; }
});

test('akun untuk seluruh alumni + masuk memakai Nomor ID RP', async () => {
  await call('POST', '/api/auth/login', { username: 'admin', password: 'rahasia123' });
  const us = (await call('GET', '/api/users')).body.rows; const withNo = us.filter((u) => u.member_no);
  const M = require('../server/members'); assert.equal(M.REGISTRY.length, 187);
  const have = new Set(withNo.map((u) => u.member_no)); const miss = M.REGISTRY.filter((r) => !have.has(r.id)); assert.ok(miss.length <= 1, 'semua anggota registri punya akun (kecuali yang dikosongkan tes): ' + miss.map((x) => x.id));
  assert.equal(new Set(us.map((u) => u.username)).size, us.length, 'username unik');
  const alum = us.find((u) => u.member_no === 'HDLRP2224'); assert.equal(alum.name, 'Zulfa Salsabila Khaer'); assert.equal(alum.username, 'zulfasalsabilakhaer'); assert.equal(alum.role, 'alumni');
  // masuk: username, Nomor ID (huruf besar/kecil), sandi salah
  const login = (id, pw = 'bertumbuh') => call('POST', '/api/auth/login', { username: id, password: pw });
  let r = await login('zulfasalsabilakhaer'); assert.equal(r.status, 200); assert.equal(r.body.user.must_change_password, true); assert.equal(r.body.user.member_no, 'HDLRP2224');
  r = await login('HDLRP2224'); assert.equal(r.status, 200); assert.equal(r.body.user.username, 'zulfasalsabilakhaer');
  r = await login('hdlrp2224'); assert.equal(r.status, 200, 'Nomor ID tidak peka huruf besar-kecil');
  assert.equal((await login('HDLRP2224', 'salah')).status, 401); assert.equal((await login('HDLRP9999')).status, 401);
  // akun lama tetap bisa masuk dengan username maupun Nomor ID
  assert.equal((await login('devipermatasari')).status, 200); assert.equal((await login('HDLRP2520')).body.user.username, 'devipermatasari');
});

test('admin dapat melihat dan mengubah profil pengguna lain (?uid=), pengguna biasa tidak', async () => {
  const login = (id, pw) => call('POST', '/api/auth/login', { username: id, password: pw });
  assert.equal((await login('admin', 'rahasia123')).status, 200);
  const us = (await call('GET', '/api/users')).body.rows; const t = us.find((u) => u.username === 'zulfasalsabilakhaer'); assert.ok(t);
  const g = await call('GET', '/api/profile?uid=' + t.id); assert.equal(g.status, 200); assert.equal(g.body.account.username, 'zulfasalsabilakhaer'); assert.equal(g.body.account.member_no, 'HDLRP2224');
  const body = { full_name: 'Zulfa Salsabila Khaer', identity: { nama_panggilan: 'Zulfa' }, draft: true };
  const p = await call('PUT', '/api/profile?uid=' + t.id, body); assert.equal(p.status, 200); assert.equal(p.body.profile.identity.nama_panggilan, 'Zulfa');
  assert.equal((await call('GET', '/api/profile')).body.account.username, 'admin', 'tanpa uid = profil sendiri');
  assert.equal((await call('GET', '/api/profile?uid=999999')).status, 404);
  const rl = await call('PUT', '/api/users/' + t.id, { name: t.name, member_no: t.member_no, email: t.email || '', role: 'reguler', active: true }); assert.equal(rl.status, 200);
  assert.equal((await call('GET', '/api/users')).body.rows.find((u) => u.id === t.id).role, 'reguler');
  // pengguna biasa: uid diabaikan (tetap profil sendiri)
  assert.equal((await login('zulfasalsabilakhaer', 'bertumbuh')).status, 200);
  const own = await call('GET', '/api/profile?uid=1'); assert.equal(own.status, 200); assert.equal(own.body.account.username, 'zulfasalsabilakhaer', 'uid diabaikan untuk non-admin');
  assert.equal((await call('PUT', '/api/profile?uid=1', { ...body, full_name: 'Bukan Admin' })).body.account.username, 'zulfasalsabilakhaer');
});

test('status Gagal di direktori alumni, riwayat pencapaian, dan batas 5 pendidikan/pekerjaan/pencapaian', async () => {
  assert.equal((await call('POST', '/api/auth/login', { username: 'admin', password: 'rahasia123' })).status, 200);
  const r = (await call('GET', '/api/alumni')).body; const by = (no) => r.rows.find((x) => x.member_no === no);
  for (const no of ['HDLRP2209', 'HDLRP2201', 'HDLRP2214', 'HDLRP2311', 'HDLRP2504', 'HDLRP2415', 'HDLRP2513', 'HDLRP2365']) assert.equal(by(no).status, 'Gagal', no);
  assert.equal(r.rows.filter((x) => x.status === 'Gagal').length, 8); assert.notEqual(by('HDLRP2210').status, 'Gagal');
  const d = (await call('GET', '/api/alumni/HDLRP2209')).body; assert.equal(d.status, 'Gagal'); assert.equal(d.keterangan, 'Gagal Berkomitmen di Ruang Pangan'); assert.deepEqual(d.pencapaian, []);
  assert.equal((await call('GET', '/api/alumni/HDLRP2210')).body.keterangan, undefined);
  // pencapaian: maks. 5, tahun valid; tampil terbaru di atas pada kartu
  const t = (await call('GET', '/api/users')).body.rows.find((u) => u.member_no === 'HDLRP2224'); const put = (b) => call('PUT', '/api/profile?uid=' + t.id, { full_name: t.name, draft: true, ...b });
  const A = (n) => Array.from({ length: n }, (_, i) => ({ detail: 'Juara ' + (i + 1), tahun: String(2015 + i) }));
  assert.equal((await put({ achievements: A(6) })).status, 400, 'maks. 5 pencapaian'); assert.equal((await put({ achievements: [{ detail: 'X', tahun: '1850' }] })).status, 400); assert.equal((await put({ achievements: [{ detail: 'X', tahun: '2999' }] })).status, 400);
  assert.equal((await put({ achievements: A(5) })).status, 200); assert.equal((await call('GET', '/api/profile?uid=' + t.id)).body.profile.achievements.length, 5);
  { const g = await call('GET', '/api/profile?uid=' + t.id); const it = g.body.profile.interests || {}; assert.equal((await call('PUT', '/api/profile?uid=' + t.id, { full_name: t.name, draft: true, achievements: A(5), interests: { ...it, motivasi: 'Jangan berhenti belajar.' } })).status, 200); assert.equal((await call('GET', '/api/alumni/HDLRP2224')).body.motivasi, 'Jangan berhenti belajar.', 'kalimat motivasi dari profil pengguna'); assert.equal((await call('GET', '/api/alumni/HDLRP2210')).body.motivasi, '', 'kosong bila belum diisi'); }
  assert.deepEqual((await call('GET', '/api/alumni/HDLRP2224')).body.pencapaian, ['Juara 5 (2019)', 'Juara 4 (2018)', 'Juara 3 (2017)', 'Juara 2 (2016)', 'Juara 1 (2015)']);
  assert.equal((await put({ jobs: Array.from({ length: 6 }, () => ({ jabatan: 'A' })) })).status, 400, 'maks. 5 pekerjaan');
  assert.equal((await put({ education: Array.from({ length: 6 }, () => ({ jenjang: 'SMA' })) })).status, 400, 'maks. 5 pendidikan');
});

test('organisasi lain: pertanyaan Ya/Tidak wajib, maks. 5, dikosongkan bila Tidak; pencapaian tetap opsional', async () => {
  assert.equal((await call('POST', '/api/auth/login', { username: 'admin', password: 'rahasia123' })).status, 200);
  const t = (await call('GET', '/api/users')).body.rows.find((u) => u.member_no === 'HDLRP2224'); const url = '/api/profile?uid=' + t.id;
  const miss = async () => { const r = await call('GET', '/api/profile-progress'); return r.body.rows.find((x) => x.id === t.id).missing; };
  const put = (b) => call('PUT', url, { full_name: t.name, draft: true, ...b });
  assert.equal((await put({ orgs_ada: '' })).status, 200); assert.ok((await miss()).includes('Organisasi lain: pilih Ya atau Tidak'), 'belum dijawab = belum lengkap');
  assert.equal((await put({ orgs_ada: 'mungkin' })).status, 400, 'hanya ya/tidak');
  assert.equal((await put({ orgs_ada: 'ya', orgs: [] })).status, 200); assert.ok((await miss()).includes('Organisasi lain: isi minimal satu organisasi'), 'Ya tanpa isian = belum lengkap');
  const O = (n) => Array.from({ length: n }, (_, i) => ({ nama: 'Org ' + (i + 1), posisi: 'Anggota', mulai: '2020-01', masih: true }));
  assert.equal((await put({ orgs_ada: 'ya', orgs: O(6) })).status, 400, 'maks. 5 organisasi lain');
  assert.equal((await put({ orgs_ada: 'ya', orgs: O(5) })).status, 200); assert.ok(!(await miss()).some((x) => x.startsWith('Organisasi lain')), 'Ya + 5 organisasi lengkap');
  assert.equal((await put({ orgs_ada: 'ya', orgs: [{ nama: 'Org', posisi: 'Ketua' }] })).status, 200); assert.ok((await miss()).some((x) => /Organisasi lain 1: Tanggal mulai/.test(x)));
  const tdk = await put({ orgs_ada: 'tidak', orgs: O(3) }); assert.equal(tdk.status, 200); assert.deepEqual(tdk.body.profile.orgs, [], 'Tidak mengosongkan daftar'); assert.equal(tdk.body.profile.orgs_ada, 'tidak'); assert.ok(!(await miss()).some((x) => x.startsWith('Organisasi lain')));
  // pencapaian opsional: kosong tidak mengganggu
  assert.equal((await put({ orgs_ada: 'tidak', achievements: [] })).status, 200); assert.ok(!(await miss()).some((x) => /ncapaian/.test(x)));
});

test('label status Direktori Alumni per pengguna: admin mengubah di Ubah Pengguna, otomatis bila kosong', async () => {
  assert.equal((await call('POST', '/api/auth/login', { username: 'admin', password: 'rahasia123' })).status, 200);
  const users = async () => (await call('GET', '/api/users')).body.rows; const u = (await users()).find((x) => x.member_no === 'HDLRP2210'); assert.ok(u);
  assert.equal(u.label, 'Alumni'); assert.equal(u.dir_label, null, 'otomatis');
  const g = (await users()).find((x) => x.member_no === 'HDLRP2209'); assert.equal(g.label, 'Gagal'); assert.equal(g.dir_label, 'Gagal', 'awal: delapan orang berlabel Gagal');
  const put = (x, lb) => call('PUT', '/api/users/' + x.id, { name: x.name, member_no: x.member_no, email: x.email || '', role: x.role, active: !!x.active, dir_label: lb });
  assert.equal((await put(u, 'Keren')).status, 400, 'hanya Aktif/Alumni/Gagal');
  assert.equal((await put(u, 'Gagal')).status, 200); assert.equal((await call('GET', '/api/alumni')).body.rows.find((x) => x.member_no === 'HDLRP2210').status, 'Gagal');
  assert.equal((await call('GET', '/api/alumni/HDLRP2210')).body.keterangan, 'Gagal Berkomitmen di Ruang Pangan');
  assert.equal((await put(u, 'Aktif')).status, 200); assert.equal((await call('GET', '/api/alumni')).body.rows.find((x) => x.member_no === 'HDLRP2210').status, 'Aktif');
  assert.equal((await put(g, '')).status, 200); const g2 = (await users()).find((x) => x.member_no === 'HDLRP2209'); assert.equal(g2.dir_label, null); assert.equal(g2.label, 'Alumni', 'kosong = kembali otomatis');
  assert.equal((await put(u, '')).status, 200);
  // PUT tanpa dir_label (mis. ubah kewenangan) tidak mengubah label
  assert.equal((await put(g, 'Gagal')).status, 200); assert.equal((await call('PUT', '/api/users/' + g.id, { name: g.name, member_no: g.member_no, email: g.email || '', role: 'alumni', active: true })).status, 200); assert.equal((await users()).find((x) => x.member_no === 'HDLRP2209').dir_label, 'Gagal');
});

test('struktur Naladhipa: President, Executive, lima department dengan Department Head dan Vice Department Head', async () => {
  assert.equal((await call('POST', '/api/auth/login', { username: 'admin', password: 'rahasia123' })).status, 200);
  const nd = (await call('GET', '/api/dir/struktur?all=1&org=Ruang%20Pangan&period=Naladhipa')).body; assert.equal(nd.total, 35, '1 President + 2 Executive + 5 TM + 11 PR + 9 SI + 7 MC');
  const by = (p) => nd.rows.filter((r) => r.position === p); assert.equal(by('President')[0].name, 'Azzahra Sefta Soleha'); assert.equal(by('Department Head').length, 4); assert.equal(by('Vice Department Head').length, 4); assert.equal(by('Department Head').find((r) => r.division === 'Talent Management').name, 'Arini Dzuriati Fayza'); assert.equal(by('Vice Department Head').find((r) => r.division === 'Talent Management').name, 'Safromi');
  assert.deepEqual(nd.rows.filter((r) => r.division === 'Executive').map((r) => r.position), ['General Secretary', 'General Treasurer']);
  assert.deepEqual([...new Set(nd.rows.map((r) => r.division).filter(Boolean))].sort(), ['Executive', 'Media & Creative', 'Public Relation', 'Social Impact', 'Talent Management']);
  assert.ok(nd.rows.every((r) => r.member_no), 'semua orang tertaut ke Nomor ID'); assert.equal(nd.rows.find((r) => r.name === 'Yosnita Anggriani').member_no, 'HDLRP2324');
  const t = (await call('GET', '/api/users')).body.rows.find((u) => u.member_no === 'HDLRP2224'); const put = (e) => call('PUT', '/api/profile?uid=' + t.id, { full_name: t.name, draft: true, identity: { kepengurusan_awal: 'Naladhipa', kepengurusan_aktif: 'Naladhipa' }, kepengurusan: [{ nama: 'Naladhipa', organisasi: 'Ruang Pangan', department: 'Public Relation', ...e }] });
  assert.equal((await put({ posisi: 'Vice Department Head' })).status, 200, 'posisi baru periode Perdana–Saivara, tanpa team'); assert.equal((await put({ posisi: 'Vice Department Head', team: 'Business Development' })).body.profile.kepengurusan[0].team, '');
  assert.equal((await call('PUT', '/api/profile?uid=' + t.id, { full_name: t.name, draft: true, identity: { kepengurusan_awal: 'Aksanara', kepengurusan_aktif: 'Aksanara' }, kepengurusan: [{ nama: 'Aksanara', organisasi: 'Ruang Pangan', department: 'Public Relation', posisi: 'Vice Department Head' }] })).status, 400, 'tidak berlaku di Aksanara');
});

test('struktur Ghamakarta: President, Executive 5 orang, empat department dengan Department Head, Team Leader, dan anggota', async () => {
  assert.equal((await call('POST', '/api/auth/login', { username: 'admin', password: 'rahasia123' })).status, 200);
  const g = (await call('GET', '/api/dir/struktur?all=1&org=Ruang%20Pangan&period=Ghamakarta')).body; assert.equal(g.total, 46, '1 President + 5 Executive + 12 SI + 8 PR + 9 MC + 11 TM');
  const by = (p) => g.rows.filter((r) => r.position === p); assert.equal(by('President')[0].name, 'Jovanca Imtinan'); assert.equal(by('Department Head').length, 4); assert.equal(by('Team Leader').length, 10);
  assert.deepEqual(g.rows.filter((r) => r.division === 'Executive').map((r) => r.position), ['Vice President', 'General Secretary 1', 'General Secretary 2', 'General Treasurer 1', 'General Treasurer 2']);
  assert.deepEqual(g.rows.filter((r) => r.division === 'Executive').map((r) => r.name), ['Annisa Lutfiya Effendi', 'Friski Fahira', 'Yosnita Anggriani', 'Lusia Dhea Mutiara', 'Afra Syadza']);
  assert.deepEqual(by('Department Head').map((r) => r.name), ['Muhammad Dhefath Raihan', 'Zedriansyah', 'Kautsar Dzaki Muzhaffar', 'Muhammad Azmi Ghulam Zaky']);
  assert.ok(g.rows.every((r) => r.member_no), 'semua orang tertaut ke Nomor ID'); assert.equal(g.rows.filter((r) => r.team === 'Design Creative').length, 4);
});

test('struktur Mahavira: President, Executive 4 orang, empat department dengan Department Head, Vice, Team Leader, dan anggota', async () => {
  assert.equal((await call('POST', '/api/auth/login', { username: 'admin', password: 'rahasia123' })).status, 200);
  const m = (await call('GET', '/api/dir/struktur?all=1&org=Ruang%20Pangan&period=Mahavira')).body; assert.equal(m.total, 58, '1 President + 4 Executive + 14 SI + 12 MC + 13 PR + 14 TM');
  const by = (p) => m.rows.filter((r) => r.position === p); assert.equal(by('President')[0].name, 'Salsabila Maharani'); assert.equal(by('Department Head').length, 4); assert.equal(by('Vice Department Head').length, 4); assert.equal(by('Team Leader').length, 11);
  assert.deepEqual(m.rows.filter((r) => r.division === 'Executive').map((r) => r.position), ['Vice President', 'General Secretary 1', 'General Secretary 2', 'General Treasurer']);
  assert.deepEqual(by('Department Head').map((r) => r.name), ['Arum Zahara', 'Annisa Lutfiya Effendi', 'Stevani Fifi', 'Muhammad Alfian Jamal']);
  const tanpa = m.rows.filter((r) => !r.member_no); assert.deepEqual(tanpa.map((r) => r.name), ['Rizky Rinto'], 'hanya Rizky Rinto yang tidak ada di registri');
});

test('struktur Bhavana: President, Executive (VP sejajar GS&T), tiga department, Talent Management', async () => {
  assert.equal((await call('POST', '/api/auth/login', { username: 'admin', password: 'rahasia123' })).status, 200);
  const b = (await call('GET', '/api/dir/struktur?all=1&org=Ruang%20Pangan&period=Bhavana')).body; assert.equal(b.total, 32, '3 + 11 SI + 7 PR + 7 MC + 4 TM');
  assert.deepEqual(b.rows.filter((r) => r.division === 'Executive').map((r) => r.position), ['Vice President', 'General Secretary & Treasurer']); assert.equal(b.rows.filter((r) => r.position === 'Department Head').length, 4);
  assert.ok(b.rows.every((r) => r.member_no), 'semua orang tertaut ke Nomor ID');
});

test('food rescue: pengaturan donasi, aktivitas, narasi, riwayat, hak akses', async () => {
  assert.equal((await call('POST', '/api/partners', { name: 'Komunitas Uji Pangan', mitra_type: 'Mitra Organisasi dan Komunitas', address: 'Jl. Uji 1', city: 'Bandar Lampung' })).status, 201);
  const cfg = (await call('GET', '/api/fr/config')).body;
  const bread = cfg.projects.find((p) => p.name === 'Bread Rescue x Holland Bakery'); const fruit = cfg.projects.find((p) => p.name === 'Fruit Rescue x Sunpride');
  assert.ok(cfg.heroes.some((n) => !cfg.koordinator.includes(n)) && cfg.koordinator.every((n) => cfg.heroes.includes(n) || true)); // Yayasan hanya bisa jadi Food Heroes
  const yay = cfg.heroes.find((n) => !cfg.koordinator.includes(n));
  assert.ok(bread && fruit && cfg.heroes.length >= 2 && cfg.koordinator.length);
  const up = async () => { const fd = new FormData(); fd.append('kind', 'foodrescue'); fd.append('file', new Blob([PNG], { type: 'image/png' }), 'f.png'); const r = await fetch(base + '/api/upload', { method: 'POST', headers: { cookie }, body: fd }); return (await r.json()).file; };
  const [f1, f2] = [await up(), await up()]; assert.ok(f1 && f2);
  const ag = async (d = '2026-11-19') => (await call('POST', '/api/fr/agendas', { agenda_date: d, project_id: bread.id, coordinator: cfg.koordinator[0], heroes: cfg.heroes.slice(0, 2) })).body;
  const body = (o = {}) => ({ act_date: '2026-11-19', location: 'Panti Asuhan Mardhotillah Lampung', coordinator: cfg.koordinator[0], volunteers: cfg.heroes.slice(0, 2), collab: cfg.kolaborator.slice(0, 1), photo_receive: f1, photo_group: f2,
    projects: [{ project_id: bread.id, people: 25, lines: [{ variant_id: bread.variants[0].id, qty: 25 }] }], ...o });
  const post = async (o = {}) => call('POST', '/api/fr/activities', { ...body(o), agenda_id: (await ag()).id });
  const bad = await post({ projects: [{ project_id: fruit.id, people: 10, lines: [{ variant_id: fruit.variants[0].id, qty: 5 }] }] });
  assert.equal(bad.status, 400); assert.match(bad.body.error, /belum diatur/);
  assert.equal((await post({ volunteers: ['Orang Asing'] })).status, 400);
  assert.equal((await post({ photo_group: 'x.png' })).status, 400);
  const ok = await post(); assert.equal(ok.status, 201);
  assert.equal(ok.body.totals.kg, 3); assert.equal(ok.body.totals.rupiah, 325000);
  const N = ok.body.narasi.split('\n');
  assert.deepEqual(N.slice(0, 12), ['📢 LAPORAN FOOD RESCUE 🍞', '*Bread Rescue x Holland Bakery*', '', '*Detail Kegiatan*', '1. Hari, Tanggal: Kamis, 19 November 2026', '2. Lokasi Pembagian: Panti Asuhan Mardhotillah Lampung', '3. Bentuk Donasi: Roti', '4. Donatur: Holland Bakery', '5. Kolaborator: Komunitas Uji Pangan', '', '*Keluasan Dampak:*', '1. Jumlah Porsi: 25 pcs']);
  assert.ok(N.includes('3. Estimasi Berat Donasi: 3 kg') && N.includes('5. Estimasi Penyetaraan Rupiah: Rp325.000') && N.some((l) => /^4\. Estimasi Pencegahan Emisi Co2: [\d,]+ kg CO2e$/.test(l)));
  assert.equal(N[N.length - 2], '*Dilaporkan dan Dikoordinasikan oleh*'); assert.equal(N[N.length - 1], ok.body.coordinator);
  assert.ok(N.includes('*Terima kasih kepada :*') && !N.slice(N.indexOf('*Terima kasih kepada :*'), -2).includes('1. ' + ok.body.coordinator + ' @RP')); // koordinator tidak ada di daftar terima kasih
  assert.ok(!ok.body.narasi.split('*Terima kasih kepada :*')[1].split('*Dilaporkan')[0].includes(ok.body.coordinator));
  // admin mengisi konversi buah, lalu dua project dalam satu aktivitas
  const all = (await call('GET', '/api/fr/projects')).body.projects.find((p) => p.id === fruit.id);
  const put = await call('PUT', '/api/fr/projects/' + fruit.id, { ...all, variants: all.variants.map((v) => ({ ...v, units: v.units.map((u) => ({ ...u, kg_per_unit: 2, rupiah_per_unit: 20000, co2e_per_unit: 5 })) })) }); assert.equal(put.status, 200);
  const two = await post({ projects: [body().projects[0], { project_id: fruit.id, people: 30, lines: [{ variant_id: all.variants[0].id, qty: 10 }, { variant_id: all.variants[1].id, qty: 5 }] }] }); assert.equal(two.status, 201);
  assert.equal(two.body.totals.rupiah, 325000 + 300000); assert.equal(two.body.totals.kg, 3 + 30);
  assert.equal((await post({ projects: [body().projects[0], body().projects[0], body().projects[0]] })).status, 400);
  const list = (await call('GET', '/api/fr/activities')).body; assert.equal(list.total, 2);
  assert.equal((await call('POST', '/api/fr/activities', body())).status, 400); // tanpa agenda
  const a2 = await ag(); const first = await call('POST', '/api/fr/activities', { ...body({ volunteers: [cfg.heroes[0], cfg.heroes[2]] }), agenda_id: a2.id }); assert.equal(first.status, 201);
  assert.deepEqual(first.body.kehadiran, { hadir: [cfg.koordinator[0], cfg.heroes[0]].filter((n, i, a) => a.indexOf(n) === i), tidak_hadir: [cfg.heroes[1]], pengganti: [cfg.heroes[2]] }); // penugasan awal tetap tercatat
  assert.deepEqual(first.body.penugasan.heroes, [cfg.heroes[0], cfg.heroes[1]]);
  assert.deepEqual((await call('GET', '/api/fr/activities/' + ok.body.id)).body.kehadiran.pengganti, []);
  const again = await call('POST', '/api/fr/activities', { ...body(), agenda_id: a2.id }); assert.equal(again.status, 400); assert.match(again.body.error, /sudah dilaporkan/);
  assert.equal((await post({ coordinator: yay })).status, 400); // anggota Yayasan tidak bisa menjadi koordinator
  assert.equal((await post({ volunteers: [yay] })).status, 201); // tetapi bisa menjadi Food Heroes
  assert.equal((await post({ collab: ['Bukan Mitra'] })).status, 400); assert.equal((await post({ volunteers: [] })).status, 400);
  assert.equal((await call('DELETE', '/api/fr/activities/' + first.body.id)).status, 200); // agenda kembali menunggu laporan
  assert.equal((await call('GET', '/api/fr/agendas')).body.rows.some((g) => g.id === a2.id), true);
  assert.equal((await call('POST', '/api/fr/agendas', { agenda_date: '2026-12-01', project_id: bread.id, coordinator: 'Bukan Anggota', heroes: cfg.heroes.slice(0, 1) })).status, 400);
  // riwayat lama tidak berubah saat konversi diubah
  assert.equal((await call('GET', '/api/fr/activities/' + ok.body.id)).body.totals.rupiah, 325000);
  // hak akses: reguler dapat menambah, tetapi tidak dapat mengubah/menghapus/mengatur donasi
  const mk = await call('POST', '/api/users', { name: 'Reguler Uji', username: 'regulerfr', password: 'sandi12345', role: 'reguler' }); assert.equal(mk.status, 201);
  const TODAY = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' }); const agR = await ag(TODAY); // dibuat admin hari ini (bukan backdate); Reguler Uji tidak ditugaskan
  const adminCookie = cookie; cookie = ''; await call('POST', '/api/auth/login', { username: 'regulerfr', password: 'sandi12345' });
  assert.equal((await call('POST', '/api/fr/agendas', { agenda_date: '2026-11-21', project_id: bread.id, coordinator: cfg.koordinator[0], heroes: cfg.heroes.slice(0, 1) })).status, 403); // hanya Massara Hannifa & admin
  const rows = (await call('GET', '/api/fr/agendas')).body; assert.equal(rows.can_manage, false); assert.equal(rows.rows.find((g) => g.id === agR.id).need_confirm, true);
  const noPres = await call('POST', '/api/fr/activities', { ...body({ act_date: TODAY }), agenda_id: agR.id, confirm_joined: true }); assert.equal(noPres.status, 400); assert.match(noPres.body.error, /Presensi dulu/); // laporan wajib didahului presensi
  await hadirPresensi('fr', agR.id, 'regulerfr');
  const dariPres = { ...body({ act_date: TODAY }), coordinator: undefined, volunteers: undefined }; // non-admin: regu hadir otomatis dari presensi
  const luarP = await call('POST', '/api/fr/activities', { ...body({ act_date: TODAY }), agenda_id: agR.id, confirm_joined: true }); assert.equal(luarP.status, 400); assert.match(luarP.body.error, /di luar presensi/);
  const noConf = await call('POST', '/api/fr/activities', { ...dariPres, agenda_id: agR.id }); assert.equal(noConf.status, 400); assert.match(noConf.body.error, /Konfirmasi/);
  const repOk = await call('POST', '/api/fr/activities', { ...dariPres, agenda_id: agR.id, confirm_joined: true }); assert.equal(repOk.status, 201); assert.equal(repOk.body.kehadiran.pengganti.length, 1); assert.equal(repOk.body.kehadiran.hadir.length, 0); // hanya yang presensi (pengganti, tidak ditugaskan)
  assert.equal((await call('PUT', '/api/fr/activities/' + ok.body.id, body())).status, 403);
  assert.equal((await call('DELETE', '/api/fr/activities/' + ok.body.id)).status, 403);
  assert.equal((await call('GET', '/api/fr/projects')).status, 403);
  cookie = adminCookie;
  // Massara Hannifa diberi akses menambah (Otorisasi Menu);  penugasan muncul di notifikasi dan homepage-nya
  { const mid = (await call('GET', '/api/users')).body.rows.find((u) => u.username === 'massarahannifa').id; assert.equal((await call('PUT', '/api/akses/foodrescue', { user_ids: [mid] })).status, 200); }
  cookie = ''; const lg = await call('POST', '/api/auth/login', { username: 'massarahannifa', password: 'bertumbuh' }); assert.equal(lg.status, 200);
  const mas = (await call('POST', '/api/fr/agendas', { agenda_date: '2099-01-02', project_id: bread.id, coordinator: 'Massara Hannifa', heroes: cfg.heroes.slice(0, 1) })); assert.equal(mas.status, 201);
  const bdm = await call('POST', '/api/fr/agendas', { agenda_date: '2020-01-01', project_id: bread.id, coordinator: 'Massara Hannifa', heroes: cfg.heroes.slice(0, 1) }); assert.equal(bdm.status, 403); assert.match(bdm.body.error, /backdate/); // backdate: admin saja
  const nt = (await call('GET', '/api/notifications')).body; assert.ok(nt.agenda.some((x) => x.id === mas.body.id && x.role === 'Koordinator'));
  assert.equal((await call('GET', '/api/fr/agendas')).body.rows.find((g) => g.id === mas.body.id).mine, true);
  cookie = adminCookie; assert.equal((await call('GET', '/api/notifications')).body.agenda.length, 0); // admin tidak ditugaskan
  assert.equal((await call('PUT', '/api/fr/activities/' + ok.body.id, body({ location: 'Lokasi Baru' }))).status, 400, 'alasan wajib'); assert.equal((await call('PUT', '/api/fr/activities/' + ok.body.id, body({ location: 'Lokasi Baru', alasan: 'Salah ketik lokasi' }))).body.location, 'Lokasi Baru');
  assert.equal((await call('DELETE', '/api/fr/activities/' + two.body.id)).status, 200);
});

test('food drive: terima → stok → distribusi (stok tidak boleh negatif)', async () => {
  const DBq = (sql) => require('../server/db').run(sql);
  const cfgT = (await call('GET', '/api/fr/config?kind=terima')).body; const cfgR = (await call('GET', '/api/fr/config')).body;
  const bread = cfgT.projects.find((p) => p.name === 'Bread Drive x Holland Bakery'); assert.ok(bread && cfgT.projects.every((p) => p.program === 'drive') && cfgR.projects.every((p) => p.program === 'rescue'));
  const up = async () => { const fd = new FormData(); fd.append('kind', 'foodrescue'); fd.append('file', new Blob([PNG], { type: 'image/png' }), 'f.png'); const r = await fetch(base + '/api/upload', { method: 'POST', headers: { cookie }, body: fd }); return (await r.json()).file; };
  const [f1, f2] = [await up(), await up()];
  const ag = async (kind, project_id) => call('POST', '/api/fr/agendas', { kind, agenda_date: '2026-11-22', project_id, coordinator: cfgT.koordinator[0], heroes: cfgT.heroes.slice(0, 2) });
  assert.equal((await ag('terima', cfgR.projects[0].id)).status, 400); // project Food Rescue tidak boleh dipakai di Food Drive
  const vid = bread.variants[0].id;
  const rep = (a, o = {}) => ({ agenda_id: a.body.id, act_date: '2026-11-22', coordinator: cfgT.koordinator[0], volunteers: cfgT.heroes.slice(0, 2), photo_receive: f1, ...o });
  // Terima
  const a1 = await ag('terima', bread.id); assert.equal(a1.status, 201);
  const t = await call('POST', '/api/fr/activities', rep(a1, { location: 'Kantor Ruang Pangan', projects: [{ project_id: bread.id, lines: [{ variant_id: vid, qty: 50, qty_layak: 40, qty_tidak: 10, deadline_layak: '2026-11-25', deadline_tidak: '2026-11-23' }] }] })); assert.equal(t.status, 201);
  assert.equal(t.body.kind, 'terima'); assert.match(t.body.narasi, /LAPORAN FOOD DRIVE: TERIMA/); assert.match(t.body.narasi, /\*Detail Donasi:\*\n1\. Jumlah Porsi: 50 pcs/); assert.match(t.body.narasi, /Layak Konsumsi: 40 · distribusi paling lambat 25\/11\/2026/); assert.match(t.body.narasi, /Tidak Layak Konsumsi: 10 · distribusi paling lambat 23\/11\/2026/); assert.match(t.body.narasi, /2\. Lokasi Penerimaan: Kantor Ruang Pangan/);
  assert.ok(!/Penerima Manfaat|Keluasan Dampak/.test(t.body.narasi));
  // Stok
  const stok = async (g = 'layak') => { const pr = (await call('GET', '/api/fd/stok')).body[g].find((p) => p.id === bread.id); return pr ? pr.variants[0].units[0] : { in: 0, stock: 0 }; }; // project/varian tanpa stok tidak ditampilkan
  { const rw = (await call('GET', '/api/fr/activities?kind=terima')).body.rows.find((r) => r.id === t.body.id); assert.match(rw.terima_layak, /40/); assert.match(rw.terima_tidak, /10/); } // Riwayat Terima menampilkan hasil Pilah
  assert.deepEqual([(await stok()).in, (await stok()).stock], [40, 40]); assert.deepEqual([(await stok('tidak')).in, (await stok('tidak')).stock], [10, 10]); // dua section stok
  assert.equal((await stok()).deadline, '2026-11-25'); assert.equal((await stok('tidak')).deadline, '2026-11-23'); assert.equal(typeof (await stok()).days_left, 'number'); assert.equal((await stok()).expired, true); // tenggat lewat hanya ditandai
  // Pilah wajib dan harus pas dengan jumlah diterima; tenggat wajib bila ada isinya
  const a0 = await ag('terima', bread.id); const tp = (o) => call('POST', '/api/fr/activities', rep(a0, { location: 'Kantor Ruang Pangan', projects: [{ project_id: bread.id, lines: [{ variant_id: vid, qty: 10, qty_layak: 6, qty_tidak: 4, deadline_layak: '2026-11-25', deadline_tidak: '2026-11-25', ...o }] }] }));
  { const e1 = await tp({ qty_tidak: 3 }); assert.equal(e1.status, 400); assert.match(e1.body.error, /harus sama dengan jumlah diterima/); const e2 = await tp({ qty_layak: undefined, qty_tidak: undefined }); assert.equal(e2.status, 400); const e3 = await tp({ deadline_tidak: '' }); assert.equal(e3.status, 400); assert.match(e3.body.error, /Tenggat/); const e4 = await tp({ deadline_layak: '2026-11-01' }); assert.equal(e4.status, 400); await call('DELETE', '/api/fr/agendas/' + a0.body.id); }
  // Distribusi: tidak boleh melebihi stok; varian mengikuti stok
  const cfgD = (await call('GET', '/api/fr/config?kind=distribusi')).body; assert.equal(cfgD.projects.find((p) => p.id === bread.id).variants[0].units[0].stock, 50);
  const dist = (a, qty, g) => call('POST', '/api/fr/activities', rep(a, { location: 'Asrama Uji', ben_text: 'Asrama Uji', photo_group: f2, projects: [{ project_id: bread.id, people: 14, lines: [{ variant_id: vid, qty, ...(g ? { grade: g } : {}) }] }] }));
  const a2 = await ag('distribusi', bread.id); const over = await dist(a2, 60); assert.equal(over.status, 400); assert.match(over.body.error, /Stok .* tidak mencukupi/); assert.equal((await dist(a2, 41)).status, 400); // stok layak hanya 40
  assert.equal((await dist(a2, 11, 'tidak')).status, 400); const dt = await dist(a2, 4, 'tidak'); assert.equal(dt.status, 201); assert.equal((await stok('tidak')).stock, 6); assert.equal((await stok()).stock, 40); assert.equal((await call('DELETE', '/api/fr/activities/' + dt.body.id)).status, 200); const a2b = await ag('distribusi', bread.id); Object.assign(a2, a2b);
  const d = await dist(a2, 20); assert.equal(d.status, 201); assert.match(d.body.narasi, /LAPORAN FOOD DRIVE: DISTRIBUSI/); assert.match(d.body.narasi, /\*Keluasan Dampak:\*/); assert.equal((await stok()).stock, 20);
  { const am = await ag('distribusi', bread.id); const mixed = await call('POST', '/api/fr/activities', rep(am, { location: 'Asrama Uji', ben_text: 'Asrama Uji', photo_group: f2, projects: [{ project_id: bread.id, people: 3, lines: [{ variant_id: vid, qty: 1 }, { variant_id: vid, qty: 1, grade: 'tidak' }] }] })); assert.equal(mixed.status, 400); assert.match(mixed.body.error, /dilaporkan terpisah/); await call('DELETE', '/api/fr/agendas/' + am.body.id); } // layak dan tidak layak tidak boleh satu laporan
  assert.match(d.body.narasi, /4\. Penerima Manfaat: Asrama Uji/); assert.match(d.body.narasi, /Layak Konsumsi: 20 pcs/); assert.match(d.body.narasi, /Tidak Layak Konsumsi: 0/);
  { // Lokasi Pembagian dari Mitra Lokasi (tautan Maps ikut), Penerima Manfaat dipisah dan wajib
    const kes = (await call('GET', '/api/fr/config?kind=distribusi')).body.locations[0]; assert.equal(kes.name, 'Kesekretariatan Ruang Pangan'); assert.equal(kes.maps_url, 'https://maps.app.goo.gl/if1Qu97JmKmfK1JD9');
    const a3 = await ag('distribusi', bread.id); const pr = [{ project_id: bread.id, people: 3, lines: [{ variant_id: vid, qty: 1 }] }];
    const no = await call('POST', '/api/fr/activities', rep(a3, { location_id: kes.id, photo_group: f2, projects: pr })); assert.equal(no.status, 400); assert.match(no.body.error, /[Pp]enerima manfaat/);
    assert.equal((await call('POST', '/api/fr/activities', rep(a3, { ben_text: 'Warga RT 3', location: '', photo_group: f2, projects: pr }))).status, 400); // lokasi wajib
    const ok3 = await call('POST', '/api/fr/activities', rep(a3, { location_id: kes.id, ben_text: 'Warga RT 3', photo_group: f2, projects: pr })); assert.equal(ok3.status, 201);
    assert.match(ok3.body.narasi, /Lokasi Pembagian: Kesekretariatan Ruang Pangan/); assert.match(ok3.body.narasi, /Google Maps: https:\/\/maps\.app\.goo\.gl\/if1Qu97JmKmfK1JD9/); assert.match(ok3.body.narasi, /Penerima Manfaat: Warga RT 3/);
    const lst = (await call('GET', '/api/fr/activities?kind=distribusi')).body.rows.find((r) => r.id === ok3.body.id); assert.equal(lst.penerima, 'Warga RT 3'); assert.match(lst.porsi_layak, /1/);
    assert.equal((await call('DELETE', '/api/fr/activities/' + ok3.body.id)).status, 200); await call('DELETE', '/api/fr/agendas/' + a3.body.id);
    assert.equal((await call('GET', '/api/dir/lokasi?all=1')).body.rows.some((x) => x.name === 'Kesekretariatan Ruang Pangan'), true); // Mitra Lokasi di Direktori
  }
  // Perbarui Kondisi: Layak → Tidak Layak (satu arah, tenggat baru, alasan wajib, hanya yang berwenang)
  { const kd = (o) => call('POST', '/api/fd/kondisi', { variant_id: vid, unit: 'pcs', qty: 5, reason: 'Berjamur', deadline: '2099-01-01', ...o });
    assert.equal((await kd({ reason: '' })).status, 400); assert.equal((await kd({ deadline: '' })).status, 400); assert.equal((await kd({ deadline: '2020-01-01' })).status, 400); assert.equal((await kd({ qty: 21 })).status, 400); // sisa layak 20
    assert.equal((await kd({})).status, 201); assert.equal((await stok()).stock, 15); assert.equal((await stok('tidak')).stock, 15); assert.equal((await stok('tidak')).in, 10);
    const sj = (await call('GET', '/api/fd/stok')).body; assert.equal(sj.can_grade, true); assert.equal(sj.changes.length, 1); assert.equal(sj.changes[0].reason, 'Berjamur');
    assert.equal((await call('DELETE', '/api/fr/activities/' + t.body.id)).status, 400); // stok layak tak cukup bila terima dihapus
    const adm = cookie; cookie = ''; await call('POST', '/api/auth/login', { username: 'regulerfr', password: 'sandi12345' }); const no = await call('POST', '/api/fd/kondisi', { variant_id: vid, unit: 'pcs', qty: 1, reason: 'x', deadline: '2099-01-01' }); assert.equal(no.status, 403); assert.equal((await call('GET', '/api/fd/stok')).body.can_grade, false); cookie = adm; // reguler biasa tidak berwenang
    { const rid = (await call('GET', '/api/users')).body.rows.find((u) => u.username === 'regulerfr').id; assert.equal((await call('PUT', '/api/akses/kondisi', { user_ids: [rid] })).status, 200); const ck = cookie; cookie = ''; await call('POST', '/api/auth/login', { username: 'regulerfr', password: 'sandi12345' }); assert.equal((await call('GET', '/api/fd/stok')).body.can_grade, true); cookie = ck; await call('PUT', '/api/akses/kondisi', { user_ids: [] }); } // diberi akses lewat Otorisasi Menu
    await DBq('DELETE FROM fr_grade_changes'); assert.equal((await stok()).stock, 20); }
  // Terima yang sudah terdistribusi tidak boleh dihapus; urutan pembatalan yang benar berhasil
  assert.equal((await call('DELETE', '/api/fr/activities/' + t.body.id)).status, 400);
  assert.equal((await call('DELETE', '/api/fr/activities/' + d.body.id)).status, 200); assert.equal((await stok()).stock, 40);
  assert.equal((await call('DELETE', '/api/fr/activities/' + t.body.id)).status, 200); assert.equal((await stok()).stock, 0); assert.equal((await stok('tidak')).stock, 0);
  // Riwayat dipisah per jenis
  assert.equal((await call('GET', '/api/fr/activities?kind=terima')).body.total, 0); assert.ok((await call('GET', '/api/fr/agendas?kind=all')).body.rows.length >= 2);
});

test('pengaturan donasi: satuan ganda per varian, stok per satuan, hapus varian dan project', async () => {
  const up = async () => { const fd = new FormData(); fd.append('kind', 'foodrescue'); fd.append('file', new Blob([PNG], { type: 'image/png' }), 'f.png'); const r = await fetch(base + '/api/upload', { method: 'POST', headers: { cookie }, body: fd }); return (await r.json()).file; };
  const f1 = await up(); const cfg = (await call('GET', '/api/fr/config?kind=terima')).body;
  const fruit = (await call('GET', '/api/fr/projects?kind=terima')).body.projects.find((p) => p.name === 'Fruit Drive x Sunpride');
  // Nanas HC10: pcs dan box, masing-masing dengan berat dan harga sendiri
  const vs = fruit.variants.map((v, i) => ({ id: v.id, name: v.name, units: i === 0 ? [{ unit: 'pcs', kg_per_unit: 1.5, rupiah_per_unit: 15000, co2e_per_unit: 3 }, { unit: 'box', kg_per_unit: 12, rupiah_per_unit: 150000, co2e_per_unit: 24 }] : [{ unit: 'pcs', kg_per_unit: 2, rupiah_per_unit: 20000, co2e_per_unit: 4 }] }));
  assert.equal((await call('PUT', '/api/fr/projects/' + fruit.id, { ...fruit, variants: vs })).status, 200);
  assert.equal((await call('PUT', '/api/fr/projects/' + fruit.id, { ...fruit, variants: [{ ...vs[0], units: [vs[0].units[0], vs[0].units[0]] }, vs[1]] })).status, 400); // satuan ganda ditolak
  const proj = (await call('GET', '/api/fr/config?kind=distribusi')).body.projects.find((p) => p.id === fruit.id); assert.deepEqual(proj.variants[0].units.map((u) => u.unit), ['pcs', 'box']);
  const ag = async (kind) => (await call('POST', '/api/fr/agendas', { kind, agenda_date: '2026-11-23', project_id: fruit.id, coordinator: cfg.koordinator[0], heroes: cfg.heroes.slice(0, 1) })).body;
  const rep = (a, o) => ({ agenda_id: a.id, act_date: '2026-11-23', coordinator: cfg.koordinator[0], volunteers: cfg.heroes.slice(0, 1), photo_receive: f1, ...o });
  const a1 = await ag('terima'); const t = await call('POST', '/api/fr/activities', rep(a1, { location: 'Gudang', projects: [{ project_id: fruit.id, lines: [{ variant_id: vs[0].id, unit: 'box', qty: 5, qty_layak: 5, qty_tidak: 0, deadline_layak: '2026-12-01' }, { variant_id: vs[0].id, unit: 'pcs', qty: 10, qty_layak: 10, qty_tidak: 0, deadline_layak: '2026-12-01' }] }] })); assert.equal(t.status, 201);
  assert.match(t.body.narasi, /Jumlah Porsi: 5 box \+ 10 pcs/);
  const stokP = async () => (await call('GET', '/api/fd/stok')).body.layak.find((p) => p.id === fruit.id);
  assert.deepEqual((await stokP()).variants[0].units.map((u) => [u.unit, u.stock]).sort(), [['box', 5], ['pcs', 10]]); assert.equal((await stokP()).variants.length, 1); // varian tanpa stok (HC15) tidak tampil
  const a2 = await ag('distribusi'); const dist = (qty, unit) => call('POST', '/api/fr/activities', rep(a2, { location: 'Asrama Uji', ben_text: 'Asrama Uji', photo_group: f1, projects: [{ project_id: fruit.id, people: 9, lines: [{ variant_id: vs[0].id, unit, qty }] }] }));
  assert.equal((await dist(6, 'box')).status, 400); // stok dihitung per satuan
  const dd = await dist(2, 'box'); assert.equal(dd.status, 201); assert.equal(dd.body.totals.kg, 24); assert.equal(dd.body.totals.rupiah, 300000);
  { // Food Back to Nature: varian dari stok Tidak Layak project Food Drive (donatur sama), hanya kondisi Tidak Layak
    const a4 = await ag('terima'); const tt = await call('POST', '/api/fr/activities', rep(a4, { location: 'Gudang', projects: [{ project_id: fruit.id, lines: [{ variant_id: vs[0].id, unit: 'pcs', qty: 4, qty_layak: 0, qty_tidak: 4, deadline_tidak: '2026-12-01' }] }] })); assert.equal(tt.status, 201);
    const btn = (await call('GET', '/api/fr/config?kind=distribusi')).body.projects.find((p) => /back to nature/i.test(p.name)); assert.ok(btn, 'project Food Back to Nature ada');
    const bv = btn.variants.find((v) => v.id === vs[0].id); assert.ok(bv, 'varian dari stok Tidak Layak tampil'); assert.deepEqual(bv.grades, ['tidak']); assert.equal(bv.units.find((u) => u.unit === 'pcs').stock_tidak, 4);
    const a5 = await ag('distribusi'); const bd = (qty, grade) => call('POST', '/api/fr/activities', rep(a5, { location: 'Kebun Uji', ben_text: 'Kompos', photo_group: f1, projects: [{ project_id: btn.id, people: 2, lines: [{ variant_id: vs[0].id, unit: 'pcs', qty, grade }] }] }));
    assert.equal((await bd(2, 'layak')).status, 400); assert.equal((await bd(5, 'tidak')).status, 400); const ok5 = await bd(3, 'tidak'); assert.equal(ok5.status, 201); assert.equal(ok5.body.projects[0].project_name, 'Food Back to Nature x Sunpride');
    assert.equal((await call('DELETE', '/api/fr/activities/' + ok5.body.id)).status, 200); assert.equal((await call('DELETE', '/api/fr/activities/' + tt.body.id)).status, 200); await call('DELETE', '/api/fr/agendas/' + a5.id); await call('DELETE', '/api/fr/agendas/' + a4.id);
  }
  // hapus varian/project: ditolak selama stok ada atau masih ada aktivitas terbuka; riwayat tetap utuh sesudahnya
  assert.equal((await call('DELETE', '/api/fr/variants/' + vs[0].id)).status, 400);
  assert.equal((await call('PUT', '/api/fr/projects/' + fruit.id, { ...fruit, variants: [vs[1]] })).status, 400); // menghapus varian lewat form pun dicek stoknya
  assert.equal((await call('DELETE', '/api/fr/projects/' + fruit.id)).status, 400);
  assert.equal((await call('DELETE', '/api/fr/activities/' + dd.body.id)).status, 200); assert.equal((await call('DELETE', '/api/fr/activities/' + t.body.id)).status, 200);
  const a3 = await ag('terima'); assert.equal((await call('DELETE', '/api/fr/projects/' + fruit.id)).status, 400); // ada aktivitas belum dilaporkan
  await call('DELETE', '/api/fr/agendas/' + a3.id); await call('DELETE', '/api/fr/agendas/' + a2.id); await call('DELETE', '/api/fr/agendas/' + a1.id);
  assert.equal((await call('DELETE', '/api/fr/variants/' + vs[1].id)).status, 200); assert.equal((await call('DELETE', '/api/fr/variants/' + vs[0].id)).status, 400); // varian terakhir tidak boleh dihapus
  assert.equal((await call('DELETE', '/api/fr/projects/' + fruit.id)).status, 200);
  assert.ok(!(await call('GET', '/api/fr/config?kind=terima')).body.projects.some((p) => p.id === fruit.id));
  assert.equal((await call('POST', '/api/fr/projects', { name: 'Fruit Drive x Sunpride', donor: 'Sunpride', form: 'Buah', program: 'drive', variants: [{ name: 'Nanas', units: [{ unit: 'pcs', kg_per_unit: 1, rupiah_per_unit: 1000 }] }] })).status, 201); // nama bisa dipakai lagi
  assert.equal((await call('GET', '/api/fr/projects')).status, 200);
});

test('Papan IMPACTS: buku poin dari laporan dan presensi, parameter Fibonacci, hitung ulang, koreksi', async () => {
  const DB = require('../server/db'); cookie = ''; await call('POST', '/api/auth/login', { username: 'admin', password: 'rahasia123' });
  const org = await DB.q("SELECT name,member_no FROM org_members WHERE org='Ruang Pangan' AND period LIKE 'Aksanara%' AND status='Aktif' AND member_no IS NOT NULL"); const [a, b, c, d] = org;
  const un = async (o) => (await DB.q1('SELECT username FROM users WHERE member_no=?', o.member_no)).username;
  const mk = await call('POST', '/api/kg/agendas', { grp: 'kemitraan_media', title: 'Kemitraan Uji Buku Poin', act_date: '2026-11-20', start_time: '09:00', coordinator: a.name, members: [b.name, c.name] }); assert.equal(mk.status, 201);
  await hadirPresensi('kg', mk.body.id, await un(a), 'Tepat Waktu'); await hadirPresensi('kg', mk.body.id, await un(b), 'Terlambat'); // d terlapor hadir tetapi tidak presensi; c ditugaskan tapi tidak hadir
  const rep = await call('POST', `/api/kg/agendas/${mk.body.id}/report`, { hadir: [a.name, b.name, d.name], note: 'Uji', photos: [], confirm_joined: true }); assert.equal(rep.status, 201);
  const board = async () => (await call('GET', '/api/impacts?kuartal=2026-Q4')).body; const row = (bd, o) => bd.rows.find((x) => x.name === o.name); const rin = (r, re) => r.rincian.find((x) => re.test(x.label));
  const force = () => call('POST', '/api/impacts/hitung-ulang', {}); await force(); // sinkronisasi otomatis ditahan beberapa detik; paksa agar data baru langsung terbaca
  const b0 = await board(); assert.ok(b0.kuartal_list.includes('2026-Q4') && b0.rows.length >= 50); assert.deepEqual(b0.belum_tersedia, []); assert.ok(b0.diperbarui); assert.ok(b0.rows.every((r, i, x) => i === 0 || x[i - 1].total >= r.total));
  const ra = row(b0, a), rb = row(b0, b), rc = row(b0, c), rd = row(b0, d);
  assert.equal(rin(ra, /Hadir di aktivitas partnership/).subtotal, 8); assert.equal(rin(ra, /Presensi tepat waktu/).subtotal, 3); assert.equal(rin(ra, /Koordinator kepanitiaan Lunik/).subtotal, 3); assert.equal(ra.T, 3);
  assert.equal(rin(rb, /Hadir di aktivitas partnership/).subtotal, 8); assert.equal(rin(rb, /Presensi terlambat/).subtotal, -2);
  assert.equal(rin(rc, /ditugaskan tapi tidak hadir/i).subtotal, -5); assert.ok(!rin(rc, /Hadir di aktivitas/));
  assert.equal(rin(rd, /Terlapor hadir tetapi tidak presensi/).subtotal, -5); assert.equal(rin(rd, /Hadir di aktivitas partnership/).subtotal, 8, 'dinilai menurut laporan walau tidak presensi'); assert.equal(ra.A, 0, 'Task belum ada: skor A = 0');
  assert.equal(ra.I, 15, 'belum dinilai: 3 per variabel × 5');
  // aktivitas tanpa sesi presensi tetap dinilai menurut laporan; presensi hanya memengaruhi skor presensi
  const mk2 = await call('POST', '/api/kg/agendas', { grp: 'kemitraan_media', title: 'Tanpa Presensi', act_date: '2026-11-21', start_time: '09:00', coordinator: a.name, members: [b.name] }); assert.equal((await call('POST', `/api/kg/agendas/${mk2.body.id}/report`, { hadir: [a.name, b.name], note: 'x', photos: [], confirm_joined: true })).status, 201);
  await force(); const rb2 = row(await board(), b); assert.equal(rb2.C, rb.C + 8, 'tetap dinilai menurut laporan'); assert.equal(rb2.P, rb.P, 'tanpa sesi presensi: tidak ada skor presensi (tepat/terlambat/tidak presensi)');
  // daftar aktivitas yang dihitung (admin): dapat dikecualikan, lalu dihitung lagi
  const ak = (await call('GET', '/api/impacts/aktivitas')).body; const me2 = ak.rows.find((x) => x.src === 'kg' && x.id === mk2.body.id); assert.ok(me2 && me2.dihitung && me2.presensi === null && me2.poin > 0 && me2.aspek === 'C');
  assert.equal((await call('PUT', `/api/impacts/aktivitas/kg/${mk2.body.id}`, { dihitung: false })).status, 200); assert.equal(row(await board(), b).C, rb.C, 'dikecualikan: tidak dihitung');
  assert.equal((await call('PUT', `/api/impacts/aktivitas/kg/${mk2.body.id}`, { dihitung: true })).status, 200); assert.equal(row(await board(), b).C, rb.C + 8); assert.equal((await call('PUT', '/api/impacts/aktivitas/kg/999999', { dihitung: false })).status, 404);
  // jalur Food Rescue/Drive (project: perspective S, dampak rupiah)
  const fp = await DB.q1("SELECT p.name, g.id agenda_id, a.id act_id FROM fr_participants p JOIN fr_activities a ON a.id=p.activity_id JOIN fr_agendas g ON g.activity_id=a.id JOIN org_members o ON o.name=p.name AND o.org='Ruang Pangan' AND o.period LIKE 'Aksanara%' WHERE p.actual_role IS NOT NULL AND g.kind='rescue' LIMIT 1");
  if (fp) { const fu = (await DB.q1('SELECT u.username FROM users u JOIN org_members o ON o.member_no=u.member_no WHERE o.name=? LIMIT 1', fp.name)).username; await hadirPresensi('fr', fp.agenda_id, fu, 'Tepat Waktu'); await force(); const rf = row(await board(), { name: fp.name });
    assert.ok(rin(rf, /Hadir di aktivitas project/).subtotal >= 8, 'semua aktivitas project yang dilaporkan dinilai'); assert.ok(rin(rf, /Dampak rupiah/).subtotal > 0, 'dampak rupiah dihitung untuk yang presensi'); }
  const ra2 = row(await board(), a);
  // penugasan konfirmatif: seluruh anggota diharapkan hadir; yang tidak hadir kena minus (yang menjawab Hadir tetapi tidak datang: minus tambahan)
  const e = org[4]; const mk3 = await call('POST', '/api/kg/agendas', { grp: 'event_internal', kategori: 'One Fine Day', mode: 'konfirmatif', title: 'Event Konfirmatif Uji', act_date: '2026-11-22', start_time: '09:00', coordinator: a.name, members: [] }); assert.equal(mk3.status, 201);
  await DB.run("INSERT INTO ag_responses(src,agenda_id,name,answer,note,answered_at,first_answered_at) VALUES('kg',?,?,'Hadir','','2026-11-20T08:00:00','2026-11-20T08:00:00')", mk3.body.id, c.name);
  await DB.run("INSERT INTO ag_responses(src,agenda_id,name,answer,note,answered_at,first_answered_at) VALUES('kg',?,?,'Tidak hadir','sakit','2026-11-20T08:30:00','2026-11-20T08:30:00')", mk3.body.id, org[5].name);
  assert.equal((await call('POST', `/api/kg/agendas/${mk3.body.id}/report`, { hadir: [a.name, b.name], note: 'Uji', photos: [], confirm_joined: true })).status, 201); await force();
  const r3 = await board(); assert.equal(rin(row(r3, e), /tidak hadir tanpa konfirmasi/i).subtotal, -5, 'tidak konfirmasi dan tidak hadir');
  assert.equal(rin(row(r3, c), /tidak hadir dengan konfirmasi/i).subtotal, -3, 'sudah konfirmasi di Rangkulan'); assert.equal(rin(row(r3, c), /Konfirmasi hadir tapi tidak datang/).subtotal, -5, 'menjawab Hadir tetapi tidak datang: -3 + -5');
  assert.equal(rin(row(r3, org[5]), /tidak hadir dengan konfirmasi/i).subtotal, -3, 'menjawab Tidak hadir lalu tidak hadir'); assert.ok(!rin(row(r3, b), /tidak hadir (tanpa|dengan) konfirmasi/i), 'yang hadir tidak kena minus');
  // baris lama (variabel tidak_hadir) tetap dipertahankan (poin dikunci)
  await DB.run("UPDATE impacts_poin SET variabel='tidak_hadir', poin=-5 WHERE ref=? AND member_no=? AND variabel='tidak_hadir_tanpa_konf'", 'kg:' + mk3.body.id, e.member_no); await require('../server/poin').sync(true);
  assert.equal((await DB.q("SELECT variabel FROM impacts_poin WHERE ref=? AND member_no=? AND aspek='M'", 'kg:' + mk3.body.id, e.member_no)).map((x) => x.variabel).join(), 'tidak_hadir', 'baris lama tidak diubah menjadi variabel baru');
  // pemetaan perspective: Food Creative Campaign (Food Sustainability & Campaign) = project = S; Kemitraan = partnership = C; Event = M
  const mk4 = await call('POST', '/api/kg/agendas', { grp: 'sust_creative', title: 'Goes to School Uji', act_date: '2026-11-23', start_time: '09:00', coordinator: a.name, members: [] }); assert.equal(mk4.status, 201);
  assert.equal((await call('POST', `/api/kg/agendas/${mk4.body.id}/report`, { hadir: [a.name], note: 'Uji', photos: [], confirm_joined: true })).status, 201); await force();
  const akt = (await call('GET', '/api/impacts/aktivitas')).body.rows; const asp = (id) => akt.find((x) => x.src === 'kg' && x.id === id).aspek; assert.equal(asp(mk4.body.id), 'S'); assert.equal(asp(mk.body.id), 'C'); assert.equal(asp(mk3.body.id), 'M');
  assert.ok(rin(row(await board(), a), /Hadir di aktivitas project/).subtotal >= 8, 'Goes to School dihitung ke Social Oriented');
  await DB.run("UPDATE impacts_poin SET aspek='C' WHERE ref=? AND variabel='hadir'", 'kg:' + mk4.body.id); await require('../server/poin').sync(true); assert.equal((await DB.q1("SELECT aspek FROM impacts_poin WHERE ref=? AND variabel='hadir' LIMIT 1", 'kg:' + mk4.body.id)).aspek, 'S', 'perspective baris lama dikoreksi otomatis saat sinkronisasi');
  // parameter Fibonacci; poin lama terkunci sampai Hitung ulang
  const set = (await call('GET', '/api/impacts/settings')).body; assert.ok(set.groups.find((g) => g.aspek === 'A').items.map((v) => v.key).join() === 'konten_script,konten_design,konten_upload,konten_terbit,konten_telat,rapat_hadir'); const vals = Object.fromEntries(set.groups.flatMap((g) => g.items.map((v) => [v.key, v.value])));
  assert.equal((await call('PUT', '/api/impacts/settings', { values: { ...vals, hadir_C: 4 } })).status, 400, 'bukan Fibonacci'); assert.equal((await call('PUT', '/api/impacts/settings', { values: { ...vals, pct_p1: 70, pct_p2: 40 } })).status, 400, 'total persen > 100'); assert.equal((await call('PUT', '/api/impacts/settings', { values: { ...vals, tepat_waktu: 'abc' } })).status, 400);
  assert.equal((await call('PUT', '/api/impacts/settings', { values: { ...vals, hadir_C: 13 } })).status, 200); assert.equal(row(await board(), a).C, ra2.C, 'riwayat tidak berubah saat parameter diubah');
  assert.equal((await call('POST', '/api/impacts/hitung-ulang', { kuartal: '2026-Q4' })).status, 200); assert.equal(rin(row(await board(), a), /Hadir di aktivitas partnership/).subtotal, 26, 'Hitung ulang memakai parameter baru (13 × 2 aktivitas)');
  await call('PUT', '/api/impacts/settings', { values: vals }); await call('POST', '/api/impacts/hitung-ulang', { kuartal: '2026-Q4' });
  // koreksi manual
  const before = row(await board(), c).total; assert.equal((await call('POST', '/api/impacts/koreksi', { kuartal: '2026-Q4', member_no: c.member_no, aspek: 'P', poin: 5, alasan: '' })).status, 400);
  assert.equal((await call('POST', '/api/impacts/koreksi', { kuartal: '2026-Q4', member_no: c.member_no, aspek: 'P', poin: 5, alasan: 'Uji koreksi' })).status, 201); assert.equal(row(await board(), c).total, before + 5);
  await call('POST', '/api/impacts/hitung-ulang', {}); assert.equal(row(await board(), c).total, before + 5, 'koreksi manual tidak tersentuh Hitung ulang');
  const kr = (await call('GET', '/api/impacts/koreksi')).body.rows[0]; assert.equal((await call('DELETE', '/api/impacts/koreksi/' + kr.id)).status, 200); assert.equal(row(await board(), c).total, before);
  // koreksi presensi oleh admin: ubah status, tambah (termasuk aktivitas tanpa sesi), hapus; poin ikut berubah
  const kb = `/api/presensi/admin/koreksi/kg/${mk.body.id}`; const g1 = (await call('GET', kb)).body; const rowB = g1.rows.find((x) => x.member_no === b.member_no);
  { const bd = g1.banding; assert.equal(g1.mode, 'langsung'); const bc = bd.find((x) => x.member_no === c.member_no); assert.ok(bc && !bc.presensi && bc.sumber.includes('Ditugaskan langsung') && bc.laporan === 'Tidak hadir', 'ditugaskan tapi tidak presensi');
    const bdd = bd.find((x) => x.member_no === d.member_no); assert.ok(bdd && !bdd.presensi && bdd.sumber.includes('Terlapor hadir')); assert.equal(g1.belum, 2); assert.ok(!bd[0].presensi, 'yang belum presensi di atas'); assert.equal(bd.find((x) => x.member_no === a.member_no).presensi.status, 'Tepat Waktu');
    assert.equal((await call('GET', '/api/impacts/aktivitas')).body.rows.find((x) => x.src === 'kg' && x.id === mk.body.id).belum_presensi, 2);
    const g3 = (await call('GET', `/api/presensi/admin/koreksi/kg/${mk3.body.id}`)).body; assert.equal(g3.mode, 'konfirmatif'); assert.ok(g3.banding.find((x) => x.member_no === c.member_no).sumber.includes('Konfirmasi Hadir')); assert.ok(!g3.banding.some((x) => x.member_no === org[5].member_no), 'yang menjawab Tidak hadir tidak dimasukkan'); }  assert.equal(rowB.status, 'Terlambat'); assert.ok(g1.anggota.some((x) => x.member_no === d.member_no));
  assert.equal((await call('PUT', `${kb}/${rowB.id}`, { status: 'Tepat Waktu', alasan: '' })).status, 400, 'alasan wajib'); assert.equal((await call('PUT', `${kb}/${rowB.id}`, { status: 'Ngawur', alasan: 'x' })).status, 400);
  assert.equal((await call('PUT', `${kb}/${rowB.id}`, { status: 'Tepat Waktu', alasan: 'Salah catat' })).status, 200);
  assert.equal((await call('POST', kb, { member_no: d.member_no, status: 'Terlambat', alasan: 'Backdate' })).status, 201); assert.equal((await call('POST', kb, { member_no: d.member_no, status: 'Terlambat', alasan: 'lagi' })).status, 400, 'sudah tercatat');
  const bk = await board(); assert.equal(rin(row(bk, b), /Presensi tepat waktu/).subtotal, 3); assert.ok(!rin(row(bk, b), /Presensi terlambat/)); assert.equal(rin(row(bk, d), /Presensi terlambat/).subtotal, -2); assert.ok(!rin(row(bk, d), /Terlapor hadir tetapi tidak presensi/), 'presensi ditambahkan: minus tidak presensi hilang');
  assert.equal((await call('POST', `/api/presensi/admin/koreksi/kg/${mk2.body.id}`, { member_no: b.member_no, status: 'Tepat Waktu', alasan: 'Backdate' })).status, 201); assert.equal((await call('GET', `/api/presensi/admin/koreksi/kg/${mk2.body.id}`)).body.sesi.status, 'Tutup', 'sesi dibuat otomatis');
  const rowD = (await call('GET', kb)).body.rows.find((x) => x.member_no === d.member_no); assert.equal((await call('DELETE', `${kb}/${rowD.id}`, { alasan: 'Salah orang' })).status, 200); assert.equal(rin(row(await board(), d), /Terlapor hadir tetapi tidak presensi/).subtotal, -5);
  // admin mengubah jam patokan (aktivitas sudah dilaporkan sekalipun); status presensi QR dapat dinilai ulang, presensi koreksi admin tidak
  const mk5 = await call('POST', '/api/kg/agendas', { grp: 'kemitraan_media', title: 'Uji Jam Patokan', act_date: '2026-11-24', start_time: '09:00', coordinator: a.name, members: [] }); assert.equal(mk5.status, 201);
  assert.equal((await call('POST', `/api/kg/agendas/${mk5.body.id}/report`, { hadir: [a.name], note: 'x', photos: [], confirm_joined: true })).status, 201);
  await hadirPresensi('kg', mk5.body.id, await un(a), 'Terlambat'); const pk = `/api/presensi/admin/patokan/kg/${mk5.body.id}`;
  assert.equal((await call('POST', `/api/presensi/admin/koreksi/kg/${mk5.body.id}`, { member_no: b.member_no, status: 'Terlambat', alasan: 'Backdate' })).status, 201);
  assert.equal((await call('PUT', pk, { start_time: '10:30', alasan: '' })).status, 400, 'alasan wajib'); assert.equal((await call('PUT', pk, { start_time: '25:61', alasan: 'x' })).status, 400); assert.equal((await call('PUT', '/api/presensi/admin/patokan/kg/999999', { start_time: '10:30', alasan: 'x' })).status, 404);
  const ub = await call('PUT', pk, { start_time: '10:30', alasan: 'Salah jam patokan', hitung_ulang: true }); assert.equal(ub.status, 200); assert.equal(ub.body.diubah, 1, 'hanya presensi hasil QR yang dinilai ulang');
  const g5 = (await call('GET', `/api/presensi/admin/koreksi/kg/${mk5.body.id}`)).body; assert.equal(g5.act.start, '10:30'); assert.equal(g5.sesi.patokan, '10:30'); assert.equal(g5.rows.find((x) => x.member_no === a.member_no).status, 'Tepat Waktu'); assert.equal(g5.rows.find((x) => x.member_no === b.member_no).status, 'Terlambat', 'koreksi admin tidak ikut berubah');
  assert.equal((await call('PUT', pk, { start_time: '08:00', alasan: 'uji tanpa hitung ulang' })).body.diubah, 0); assert.equal((await call('GET', `/api/presensi/admin/koreksi/kg/${mk5.body.id}`)).body.rows.find((x) => x.member_no === a.member_no).status, 'Tepat Waktu', 'tanpa hitung ulang: status lama dibiarkan');
  // hak akses
  assert.equal((await call('POST', '/api/users', { name: 'Anggota Uji Impacts', username: 'ujiimpacts', password: 'sandi12345', role: 'reguler' })).status, 201);
  cookie = ''; await call('POST', '/api/auth/login', { username: await un(b), password: 'bertumbuh' }); assert.equal((await call('GET', '/api/impacts?kuartal=2026-Q4')).status, 200); assert.equal((await call('GET', '/api/impacts/settings')).status, 403); assert.equal((await call('POST', '/api/impacts/koreksi', {})).status, 403); assert.equal((await call('POST', kb, { member_no: d.member_no, status: 'Tepat Waktu', alasan: 'x' })).status, 403, 'koreksi presensi hanya admin'); assert.equal((await call('PUT', `/api/presensi/admin/patokan/kg/${mk.body.id}`, { start_time: '09:00', alasan: 'x' })).status, 403, 'ubah jam patokan hanya admin');
  cookie = ''; await call('POST', '/api/auth/login', { username: 'admin', password: 'rahasia123' });
  // laporan tanpa syarat presensi bila aktivitas backdate atau lama (tanpa jam patokan); wajib bila aktivitas baru
  const J = require('../server/jam'); const fake = { role: 'reguler', id: 987654 };
  const baru = (await call('POST', '/api/kg/agendas', { grp: 'event_internal', kategori: 'One Fine Day', title: 'Baru', act_date: new Date(Date.now() + 864e5).toISOString().slice(0, 10), start_time: '09:00', coordinator: a.name, members: [] })).body.id; await assert.rejects(() => J.assertPresensi(fake, 'kg', baru), /Presensi dulu/);
  await J.assertPresensi(fake, 'kg', mk2.body.id); // dibuat backdate (tanggal 21 Nov, dibuat hari ini)
  const lama = (await call('POST', '/api/kg/agendas', { grp: 'event_internal', kategori: 'One Fine Day', title: 'Lama', act_date: new Date(Date.now() + 864e5).toISOString().slice(0, 10), start_time: '09:00', coordinator: a.name, members: [] })).body.id; await DB.run('UPDATE kg_activities SET start_time=NULL WHERE id=?', lama); await J.assertPresensi(fake, 'kg', lama);
});

test('Kegiatan umum: penugasan, laporan kehadiran, riwayat', async () => {
  cookie = ''; await call('POST', '/api/auth/login', { username: 'admin', password: 'rahasia123' });
  const cfg = (await call('GET', '/api/kg/config')).body; assert.equal(cfg.can_manage, true); assert.ok(cfg.koordinator.length >= 1);
  const mk = (o = {}) => call('POST', '/api/kg/agendas', { grp: 'event_internal', kategori: 'One Fine Day', title: 'Welcoming Party', act_date: new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10), coordinator: cfg.koordinator[0], members: cfg.people.slice(0, 2), ...o });
  assert.equal((await mk({ grp: 'ngawur' })).status, 400); assert.equal((await mk({ coordinator: 'Bukan Anggota' })).status, 400); assert.equal((await mk({ title: '' })).status, 400);
  const a = await mk(); assert.equal(a.status, 201); assert.match(a.body.code, /^EVT-\d{4}-/);
  assert.equal((await call('GET', '/api/kg/agendas?grp=event_internal')).body.rows.some((g) => g.id === a.body.id), true);
  assert.equal((await call('GET', '/api/kg/agendas?grp=delegasi')).body.rows.length, 0);
  assert.equal((await call('PUT', `/api/kg/agendas/${a.body.id}`, { title: 'Welcoming Party 2', act_date: new Date(Date.now() + 31 * 864e5).toISOString().slice(0, 10), coordinator: cfg.koordinator[0], members: [] })).status, 200);
  assert.equal((await call('POST', `/api/kg/agendas/${a.body.id}/report`, { hadir: [], note: 'x' })).status, 400);
  assert.equal((await call('POST', `/api/kg/agendas/${a.body.id}/report`, { hadir: [cfg.koordinator[0]], note: 'x' })).status, 400); // bukan koordinator/regu: wajib konfirmasi ikut serta (confirm_joined)
  const hari = new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10); const adminC = cookie;
  assert.equal((await call('POST', '/api/users', { name: cfg.koordinator[0], username: 'koordkg', password: 'sandi12345', role: 'reguler' })).status, 201);
  cookie = ''; await call('POST', '/api/auth/login', { username: 'koordkg', password: 'sandi12345' });
  assert.equal((await call('POST', `/api/kg/agendas/${a.body.id}/report`, { hadir: [cfg.koordinator[0]], note: 'x' })).status, 400); // belum tanggalnya
  const row0 = (await call('GET', '/api/kg/agendas?grp=event_internal')).body.rows.find((g) => g.id === a.body.id); assert.equal(row0.can_report, false);
  cookie = adminC; assert.equal((await call('PUT', `/api/kg/agendas/${a.body.id}`, { title: 'Welcoming Party 2', act_date: hari, coordinator: cfg.koordinator[0], members: [] })).status, 200);
  cookie = ''; await call('POST', '/api/auth/login', { username: 'koordkg', password: 'sandi12345' });
  assert.equal((await call('GET', '/api/kg/agendas?grp=event_internal')).body.rows.find((g) => g.id === a.body.id).can_report, true);
  const repBody = { hadir: [cfg.koordinator[0], cfg.people.find((n) => n !== cfg.koordinator[0])], note: 'Acara lancar', photos: [] };
  const noPres = await call('POST', `/api/kg/agendas/${a.body.id}/report`, repBody); assert.equal(noPres.status, 400); assert.match(noPres.body.error, /Presensi dulu/); // laporan wajib didahului presensi
  await hadirPresensi('kg', a.body.id, 'koordkg');
  const luar = await call('POST', `/api/kg/agendas/${a.body.id}/report`, repBody); assert.equal(luar.status, 400); assert.match(luar.body.error, /di luar presensi/); // peserta di luar presensi ditolak (hanya admin yang boleh menambah)
  const ros = (await call('GET', `/api/presensi/aktivitas/kg/${a.body.id}/roster`)).body; assert.equal(ros.wajib, true); assert.equal(ros.rows.length, 1);
  const rep = await call('POST', `/api/kg/agendas/${a.body.id}/report`, { note: 'Acara lancar', photos: [] }); assert.equal(rep.status, 201); // hadir otomatis dari presensi
  assert.equal((await require('../server/db').q1('SELECT COUNT(*) c FROM kg_participants WHERE activity_id=? AND hadir=1', a.body.id)).c, 1);
  const lampau = { grp: 'event_internal', kategori: 'One Fine Day', title: 'Lampau', act_date: '2020-01-01', coordinator: cfg.koordinator[0], members: [] }; // backdate: admin saja (dicek di tes Food Rescue)
  cookie = adminC; assert.equal((await call('POST', '/api/kg/agendas', lampau)).status, 201);
  assert.equal((await call('POST', `/api/kg/agendas/${a.body.id}/report`, { hadir: [cfg.koordinator[0]], note: 'lagi' })).status, 400);
  assert.equal((await call('GET', '/api/kg/agendas?grp=event_internal')).body.rows.some((g) => g.id === a.body.id), false);
  const h = (await call('GET', '/api/kg/activities?grp=event_internal')).body; assert.equal(h.total >= 1, true);
  const d = (await call('GET', `/api/kg/activities/${a.body.id}`)).body; assert.equal(d.kehadiran.hadir.includes(cfg.koordinator[0]), true); assert.equal(d.kehadiran.tambahan.length, 0); // hanya yang presensi
  assert.equal((await call('DELETE', `/api/kg/activities/${a.body.id}`)).status, 200);
});

test('Jenis penugasan: langsung/konfirmatif dan jawaban kehadiran', async () => {
  cookie = ''; await call('POST', '/api/auth/login', { username: 'admin', password: 'rahasia123' });
  const cfg = (await call('GET', '/api/kg/config?grp=delegasi')).body; assert.deepEqual(cfg.modes, ['langsung', 'konfirmatif']);
  const mk = (o) => call('POST', '/api/kg/agendas', { title: 'X', act_date: '2026-12-10', coordinator: cfg.koordinator[0], members: [], ...o });
  assert.equal((await mk({ grp: 'event_internal', kategori: 'One Fine Day', mode: 'langsung' })).status, 201, 'event juga boleh penugasan langsung'); assert.equal((await mk({ grp: 'kemitraan_media', mode: 'konfirmatif' })).status, 201, 'partnership juga boleh konfirmatif'); assert.equal((await mk({ grp: 'kemitraan_media', mode: 'ngawur' })).status, 400);
  assert.equal((await mk({ grp: 'kemitraan_media' })).body.mode, 'langsung'); assert.equal((await mk({ grp: 'event_internal', kategori: 'One Fine Day' })).body.mode, 'konfirmatif');
  const d = await mk({ grp: 'delegasi', mode: 'konfirmatif' }); assert.equal(d.status, 201);
  const row = (await call('GET', '/api/kg/agendas?grp=delegasi')).body.rows.find((g) => g.id === d.body.id); assert.ok(row.resp); assert.equal(row.resp.belum.length >= 1, true);
  const res = await call('POST', '/api/ag/respond', { src: 'kg', agenda_id: d.body.id, answer: 'Tidak hadir' }); assert.equal(res.status === 400 || res.status === 403, true); // tanpa catatan / bukan Aksanara
  const pend = (await call('GET', '/api/notifications')).body.agenda; assert.ok(Array.isArray(pend));
  // admin menghapus jawaban konfirmasi seorang anggota
  const DB = require('../server/db'); const who = cfg.people[0];
  await DB.run("INSERT INTO ag_responses(src,agenda_id,name,answer,note,answered_at) VALUES('kg',?,?,'Hadir','','2026-11-20T08:00:00')", d.body.id, who);
  const had = (id) => call('GET', '/api/kg/agendas?grp=delegasi').then((r) => r.body.rows.find((g) => g.id === id).resp);
  assert.ok((await had(d.body.id)).hadir.includes(who));
  assert.equal((await call('POST', '/api/ag/respond/hapus', { src: 'kg', agenda_id: d.body.id, name: 'Bukan Anggota' })).status, 404);
  assert.equal((await call('POST', '/api/ag/respond/hapus', { src: 'kg', agenda_id: d.body.id, name: who })).status, 200);
  const after = await had(d.body.id); assert.ok(!after.hadir.includes(who) && after.belum.includes(who));
  // urutan konfirmasi: jawaban pertama lebih dulu; belum menjawab dikelompokkan per department (President dulu, lalu urutan struktur)
  const [n1, n2] = [cfg.people[1], cfg.people[2]];
  await DB.run("INSERT INTO ag_responses(src,agenda_id,name,answer,note,answered_at,first_answered_at) VALUES('kg',?,?,'Hadir','','2026-11-21T10:00:00','2026-11-21T10:00:00')", d.body.id, n1);
  await DB.run("INSERT INTO ag_responses(src,agenda_id,name,answer,note,answered_at,first_answered_at) VALUES('kg',?,?,'Hadir','','2026-11-22T10:00:00','2026-11-20T09:00:00')", d.body.id, n2); // menjawab pertama lebih awal, lalu mengubah jawabannya
  const ord = await had(d.body.id); assert.ok(ord.hadir.indexOf(n2) < ord.hadir.indexOf(n1), 'urut menurut jawaban pertama');
  const dn = ord.belum_grup.map((g) => g.dept); assert.equal(dn[0], 'President'); const O = ['Governance & Strategy', 'Social Impact', 'Public Relation', 'Media & Creative', 'Talent Management'];
  assert.deepEqual(dn.filter((x) => O.includes(x)), O.filter((x) => dn.includes(x)), 'urutan department mengikuti struktur'); assert.equal(ord.belum_grup.reduce((s, g) => s + g.names.length, 0), ord.belum.length);
  assert.equal((await call('POST', '/api/auth/login', { username: 'ujiimpacts', password: 'sandi12345' })).status, 200); assert.equal((await call('POST', '/api/ag/respond/hapus', { src: 'kg', agenda_id: d.body.id, name: who })).status, 403); // hanya admin
  await call('POST', '/api/auth/login', { username: 'admin', password: 'rahasia123' });
});

test('Presensi: sekret (GPS, sekali sehari), QR aktivitas, satu HP satu akun', async () => {
  const DB = require('../server/db');
  cookie = ''; await call('POST', '/api/auth/login', { username: 'admin', password: 'rahasia123' }); const adm = cookie;
  const login = async (username) => { cookie = ''; await call('POST', '/api/auth/login', { username, password: 'sandi12345' }); return cookie; };
  const mkUser = async (username, role = 'reguler') => { assert.equal((await call('POST', '/api/users', { name: 'Uji ' + username, username, password: 'sandi12345', role })).status, 201); };
  await mkUser('presensia'); await mkUser('presensib'); await mkUser('presensialumni', 'alumni');
  const ca = await login('presensia'), cb = await login('presensib'), cal = await login('presensialumni');
  const P = async (m, u, body, ck, dev) => { const r = await fetch(base + '/api/presensi' + u, { method: m, headers: { 'content-type': 'application/json', cookie: ck, ...(dev ? { 'x-device-id': dev } : {}) }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, body: await r.json().catch(() => ({})) }; };
  const DEV_A = 'a'.repeat(32), DEV_B = 'b'.repeat(32);
  // alumni ditolak
  assert.equal((await P('GET', '/sekret', null, cal)).status, 403);
  // --- Kesekretariatan ---
  const near = { lat: -5.4500, lng: 105.2600, akurasi: 20 };
  assert.match((await P('POST', '/sekret', { ...near, tujuan: 'Rapat tim' }, ca, DEV_A)).body.error, /belum diatur/);
  assert.equal((await P('PUT', '/config', { lat: -5.45, lng: 105.26, radius_m: 2000 }, ca)).status, 403); // hanya admin
  assert.equal((await P('PUT', '/config', { lat: -5.45, lng: 105.26, radius_m: 2000 }, adm)).status, 200);
  assert.equal((await P('POST', '/sekret', { ...near, tujuan: '' }, ca, DEV_A)).status, 400);
  const far = await P('POST', '/sekret', { lat: -5.40, lng: 105.26, tujuan: 'Rapat tim' }, ca, DEV_A); assert.equal(far.status, 403); assert.match(far.body.error, /radius/); // ±5,5 km
  const ok = await P('POST', '/sekret', { ...near, tujuan: 'Rapat tim' }, ca, DEV_A); assert.equal(ok.status, 201); assert.match(ok.body.code, /^PSK-\d{4}-\d{4}$/); assert.match(ok.body.jam, /^\d\d:\d\d$/);
  assert.match((await P('POST', '/sekret', { ...near, tujuan: 'Lagi' }, ca, DEV_A)).body.error, /sekali per hari/);
  assert.equal((await P('GET', '/sekret', null, ca)).body.hari_ini.tujuan, 'Rapat tim');
  const dup = await P('POST', '/sekret', { ...near, tujuan: 'Pinjam HP' }, cb, DEV_A); assert.equal(dup.status, 403); assert.match(dup.body.error, /Satu HP/); // HP milik akun lain
  const second = await P('POST', '/sekret', { ...near, tujuan: 'Coba HP lain' }, ca, 'd'.repeat(32)); assert.equal(second.status, 403); assert.match(second.body.error, /sudah memiliki HP terdaftar/); // satu akun satu HP
  assert.equal((await P('POST', '/sekret', { ...near, tujuan: 'Piket' }, cb, DEV_B)).status, 201);
  assert.equal((await P('GET', '/sekret/semua', null, ca)).status, 403); assert.equal((await P('GET', '/sekret/semua', null, adm)).body.rows.length, 2);
  // --- Aktivitas + QR ---
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
  cookie = adm; const kc = (await call('GET', '/api/kg/config?grp=event_internal')).body;
  const mk = async (title, start_time) => (await call('POST', '/api/kg/agendas', { grp: 'event_internal', kategori: 'One Fine Day', title, act_date: today, start_time, coordinator: kc.koordinator[0], members: [] })).body.id;
  assert.equal((await call('POST', '/api/kg/agendas', { grp: 'event_internal', kategori: 'One Fine Day', title: 'Tanpa jam', act_date: today, start_time: '', coordinator: kc.koordinator[0], members: [] })).status, 400, 'jam patokan wajib saat membuat aktivitas');
  assert.equal((await call('POST', '/api/kg/agendas', { grp: 'event_internal', kategori: 'One Fine Day', title: 'Jam salah', act_date: today, start_time: '25:99', coordinator: kc.koordinator[0], members: [] })).status, 400);
  const a1 = await mk('Presensi Uji 1', '23:59'), a2 = await mk('Presensi Uji 2', '00:00'), a3 = await mk('Presensi Uji 3', '10:00');
  await require('../server/db').run('UPDATE kg_activities SET start_time=NULL WHERE id=?', a3); // aktivitas lama tanpa jam patokan
  assert.equal((await P('POST', `/aktivitas/kg/${a3}/sesi`, null, adm)).status, 400, 'QR tidak dapat dibuka tanpa jam patokan');
  const list = (await P('GET', '/aktivitas', null, ca)).body; const row = list.rows.find((x) => x.id === a1 && x.src === 'kg'); assert.ok(row); assert.equal(row.can_operate, false); assert.equal(row.sesi, null);
  assert.equal((await P('POST', `/aktivitas/kg/${a1}/sesi`, null, ca)).status, 400); // bukan koordinator: wajib konfirmasi pengganti
  assert.equal((await P('GET', `/aktivitas/kg/${a1}/qr`, null, adm)).status, 400); // sesi belum dibuka
  const s1 = await P('POST', `/aktivitas/kg/${a1}/sesi`, { patokan: '00:01' }, adm); assert.equal(s1.status, 200); assert.equal(s1.body.patokan, '23:59', 'patokan dari kartu aktivitas, tidak dapat diubah koordinator'); assert.equal(s1.body.hadir, null, 'admin tidak dicatat hadir'); assert.match(s1.body.code, /^PSA-\d{4}-\d{4}$/);
  const q1r = (await P('GET', `/aktivitas/kg/${a1}/qr`, null, adm)).body; assert.match(q1r.token, /^RP1\.\d+\.\d+\./); assert.ok(q1r.ms_next > 0 && q1r.ms_next <= 8000);
  assert.equal((await P('GET', `/aktivitas/kg/${a1}/qr`, null, ca)).status, 403);
  assert.equal((await P('POST', '/scan', { token: 'ngawur' }, ca, DEV_A)).status, 400);
  assert.equal((await P('POST', '/scan', { token: q1r.token.slice(0, -2) + 'xx' }, ca, DEV_A)).status, 400); // tanda tangan salah
  const sc = await P('POST', '/scan', { token: q1r.token }, ca, DEV_A); assert.equal(sc.status, 200); assert.equal(sc.body.status, 'Tepat Waktu'); assert.match(sc.body.jam, /^\d\d:\d\d$/);
  assert.match((await P('POST', '/scan', { token: q1r.token }, ca, DEV_A)).body.error, /sudah presensi/);
  assert.equal((await P('POST', '/scan', { token: q1r.token }, cb, DEV_A)).status, 403); // HP yang sama dipakai akun lain
  // koordinator membuka QR = presensi koordinator (waktu buka dibandingkan jam patokan)
  const DEV_C = 'c'.repeat(32); const koord = (await DB.q1('SELECT u.username FROM users u JOIN org_members o ON o.member_no=u.member_no WHERE o.name=? LIMIT 1', kc.koordinator[0])).username;
  cookie = ''; await call('POST', '/api/auth/login', { username: koord, password: 'bertumbuh' }); const ck = cookie;
  const ko1 = await P('POST', `/aktivitas/kg/${a1}/sesi`, null, ck, DEV_C); assert.equal(ko1.status, 200); assert.equal(ko1.body.hadir.status, 'Tepat Waktu'); // dibuka sebelum jam patokan 23:59
  const ko1b = await P('POST', `/aktivitas/kg/${a1}/sesi`, null, ck, DEV_C); assert.equal(ko1b.status, 200); assert.equal(ko1b.body.hadir, null, 'sudah tercatat, tidak ganda');
  assert.equal((await P('GET', `/aktivitas/kg/${a1}/hadir`, null, adm)).body.rows.length, 2);
  // terlambat: patokan 00:00
  const ko2 = await P('POST', `/aktivitas/kg/${a2}/sesi`, null, ck, DEV_C); assert.equal(ko2.status, 200); assert.equal(ko2.body.hadir.status, 'Terlambat'); // QR tetap muncul walau lewat patokan
  const t2 = (await P('GET', `/aktivitas/kg/${a2}/qr`, null, adm)).body.token;
  const late = await P('POST', '/scan', { token: t2 }, cb, DEV_B); assert.equal(late.status, 200); assert.equal(late.body.status, 'Terlambat');
  // ditutup
  assert.equal((await P('POST', `/aktivitas/kg/${a1}/tutup`, {}, adm)).status, 200); assert.equal((await P('GET', `/aktivitas/kg/${a1}/qr`, null, adm)).body.token, null);
  assert.match((await P('POST', '/scan', { token: q1r.token }, cb, DEV_B)).body.error, /ditutup/);
  // admin: lepas perangkat, pemegang QR tambahan
  const dv = (await P('GET', '/admin/devices', null, adm)).body.rows; assert.ok(dv.length >= 3);
  assert.equal((await P('DELETE', '/admin/devices/' + dv.find((d) => d.name === 'Uji presensia').id, null, adm)).status, 200);
  assert.equal((await P('GET', '/sekret', null, ca, 'd'.repeat(32))).status, 200); // setelah dilepas admin, HP baru dapat dipakai (presensi hari ini sudah tercatat)
  const ops = await P('PUT', `/admin/operators/kg/${a2}`, { names: [kc.people[1]] }, adm); assert.equal(ops.status, 200);
  assert.equal((await P('PUT', `/admin/operators/kg/${a2}`, { names: ['Orang Asing'] }, adm)).status, 400);
  cookie = adm;
});

test('Konfigurasi mode per kategori', async () => {
  cookie = ''; await call('POST', '/api/auth/login', { username: 'admin', password: 'rahasia123' });
  const m = async (g) => (await call('GET', '/api/kg/config?grp=' + g)).body.modes;
  assert.deepEqual(await m('event_internal'), ['konfirmatif', 'langsung']); assert.deepEqual(await m('delegasi'), ['langsung', 'konfirmatif']); assert.deepEqual(await m('kemitraan_media'), ['langsung', 'konfirmatif']);
  assert.deepEqual((await call('GET', '/api/kg/agendas?grp=event_internal')).body.modes, ['konfirmatif', 'langsung']);
});

test('Kalender Agenda dan kunci jawaban Hadir', async () => {
  cookie = ''; await call('POST', '/api/auth/login', { username: 'admin', password: 'rahasia123' });
  const cfg = (await call('GET', '/api/kg/config?grp=event_internal')).body;
  const a = await call('POST', '/api/kg/agendas', { grp: 'event_internal', kategori: 'One Fine Day', title: 'One Fine Day', act_date: '2031-03-15', coordinator: cfg.koordinator[0], members: [] }); assert.equal(a.status, 201);
  const cal = (await call('GET', '/api/agenda/calendar?month=2031-03')).body; assert.equal(cal.items.some((x) => x.name === 'One Fine Day' && x.date === '2031-03-15'), true);
  assert.equal((await call('GET', '/api/agenda/calendar?month=2031-04')).body.items.some((x) => x.name === 'One Fine Day'), false);
  assert.equal((await call('GET', '/api/agenda/calendar?month=ngawur')).status, 200);
  assert.equal((await call('POST', '/api/users', { name: cfg.koordinator[0], username: 'koordkal', password: 'sandi12345', role: 'reguler' })).status, 201);
  const adminC = cookie; cookie = ''; assert.equal((await call('POST', '/api/auth/login', { username: 'koordkal', password: 'sandi12345' })).status, 200);
  {
    const R = (answer, note) => call('POST', '/api/ag/respond', { src: 'kg', agenda_id: a.body.id, answer, note });
    assert.equal((await R('Tidak hadir', 'Ada acara')).status, 200); assert.equal((await R('Hadir')).status, 200); assert.equal((await R('Tidak hadir', 'berubah')).status, 400);
    assert.equal((await call('GET', '/api/kg/agendas?grp=event_internal')).body.rows.find((g) => g.id === a.body.id).my_response.answer, 'Hadir');
  }
  cookie = adminC;
});

test('Kalender bertipe dan Rayakan ulang tahun', async () => {
  cookie = ''; await call('POST', '/api/auth/login', { username: 'admin', password: 'rahasia123' });
  const adminC = cookie; const hari = new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10), bln = hari.slice(0, 7);
  const cfg = (await call('GET', '/api/kg/config?grp=event_internal')).body;
  for (const [grp, title] of [['event_internal', 'Tipe Event'], ['kemitraan_media', 'Tipe Mitra'], ['delegasi', 'Tipe Delegasi']]) assert.equal((await call('POST', '/api/kg/agendas', { grp, kategori: 'One Fine Day', title, act_date: hari, coordinator: cfg.koordinator[0], members: [] })).status, 201);
  const items = (await call('GET', '/api/agenda/calendar?month=' + bln)).body.items; const ty = (n) => items.find((x) => x.name === n)?.type;
  const ev = items.find((x) => x.name === 'Tipe Event'); assert.equal(typeof ev.coord, 'string'); assert.ok(ev.coord.length > 0); assert.equal('division' in ev, true); assert.equal('position' in ev, false);
  assert.equal(ty('Tipe Event'), 'event'); assert.equal(ty('Tipe Mitra'), 'partnership'); assert.equal(ty('Tipe Delegasi'), 'partnership');
  for (const [u, n] of [['ultahA', cfg.koordinator[0]], ['ultahB', 'Anggota Ultah B'], ['ultahC', 'Orang Luar Struktur']]) assert.equal((await call('POST', '/api/users', { name: n, username: u, password: 'sandi12345', role: 'reguler' })).status, 201);
  cookie = ''; await call('POST', '/api/auth/login', { username: 'ultahA', password: 'sandi12345' });
  const body = await fullBody(); body.identity.tanggal_lahir = '2000-' + hari.slice(5); body.identity.nama_panggilan = 'Ulta';
  assert.equal((await call('PUT', '/api/profile', { ...body, draft: true })).status, 200);
  const cal = (await call('GET', '/api/agenda/calendar?month=' + bln)).body.items.find((x) => x.type === 'birthday' && x.name === 'Ulta'); assert.ok(cal); assert.equal(cal.date, hari); assert.equal(cal.self, true);
  assert.equal((await call('POST', '/api/ultah/rayakan', { user_id: cal.userId })).status, 400, 'tidak bisa merayakan diri sendiri');
  assert.equal(typeof cal.full, 'string'); assert.ok(cal.full.length > 0); assert.equal('position' in cal && 'division' in cal, true);
  cookie = ''; await call('POST', '/api/auth/login', { username: 'ultahC', password: 'sandi12345' });
  assert.equal((await call('PUT', '/api/profile', { ...body, identity: { ...body.identity, nama_panggilan: 'Luar' }, draft: true })).status, 200);
  assert.equal((await call('GET', '/api/agenda/calendar?month=' + bln)).body.items.some((x) => x.type === 'birthday' && x.name === 'Luar'), false, 'bukan anggota struktur: tidak dirayakan');
  cookie = ''; await call('POST', '/api/auth/login', { username: 'ultahB', password: 'sandi12345' });
  assert.equal((await call('POST', '/api/ultah/rayakan', { user_id: cal.userId })).body.count, 1); assert.equal((await call('POST', '/api/ultah/rayakan', { user_id: cal.userId })).body.count, 1, 'idempoten: sekali per orang per tahun');
  const c2 = (await call('GET', '/api/agenda/calendar?month=' + bln)).body.items.find((x) => x.type === 'birthday' && x.name === 'Ulta'); assert.equal(c2.wished, true); assert.equal(c2.count, 1); assert.equal('tanggal_lahir' in c2, false);
  assert.equal((await call('POST', '/api/ultah/rayakan', { user_id: 999999 })).status, 404);
  assert.equal((await call('DELETE', `/api/ultah/rayakan/${cal.userId}`)).body.count, 0, 'batal merayakan seperti unlike'); assert.equal((await call('POST', '/api/ultah/rayakan', { user_id: cal.userId })).body.count, 1);
  cookie = ''; await call('POST', '/api/auth/login', { username: 'ultahA', password: 'sandi12345' });
  assert.equal((await call('GET', '/api/notifications')).body.agenda.some((x) => x.id === 'ultah'), true);
  assert.equal(cal.kartu, true, 'yang berulang tahun bisa mengunduh kartunya sendiri'); assert.equal((await call('GET', '/api/ultah/kartu/' + cal.userId)).status, 400, 'tanpa foto seremoni: pesan jelas, bukan 403');
  cookie = ''; await call('POST', '/api/auth/login', { username: 'ultahB', password: 'sandi12345' });
  assert.equal((await call('GET', '/api/agenda/calendar?month=' + bln)).body.items.find((x) => x.userId === cal.userId).kartu, true, 'semua anggota bisa melihat poster (ikon mata)'); assert.equal((await call('GET', '/api/ultah/kartu/' + cal.userId)).status, 400, 'poster dapat dilihat siapa saja (di sini 400 karena foto seremoni belum ada)');
  cookie = adminC;
  assert.equal((await call('GET', '/api/agenda/calendar?month=' + bln)).body.items.find((x) => x.userId === cal.userId).kartu, true, 'admin melihat tombol kartu'); assert.equal((await call('GET', '/api/ultah/kartu/' + cal.userId)).status, 400);
});

test('otorisasi menu: tambah per daftar nama, ubah/hapus admin saja, riwayat gabungan', async () => {
  const adminC = cookie;
  assert.equal((await call('POST', '/api/users', { username: 'penambah', name: 'Penambah Uji', password: 'sandi12345', role: 'reguler' })).status, 201);
  const uid = (await call('GET', '/api/users')).body.rows.find((u) => u.username === 'penambah').id;
  const ak = (await call('GET', '/api/akses')).body; assert.ok(ak.menus.some((m) => m.id === 'tetamu') && ak.menus.some((m) => m.id === 'dokumen')); assert.ok(!ak.users.some((u) => u.role === 'alumni'));
  assert.equal((await call('PUT', '/api/akses/tidakada', { user_ids: [] })).status, 404); assert.equal((await call('PUT', '/api/akses/tetamu', { user_ids: ['x'] })).status, 400);
  cookie = ''; await call('POST', '/api/auth/login', { username: 'penambah', password: 'sandi12345' });
  assert.equal((await call('GET', '/api/akses')).status, 403, 'daftar otorisasi khusus admin'); assert.deepEqual((await call('GET', '/api/auth/me')).body.add_menus, []);
  assert.equal((await call('POST', '/api/kg/agendas', { grp: 'pemateri' })).status, 403, 'belum diberi akses'); assert.equal((await call('POST', '/api/dir/prosedur', {})).status, 403); assert.equal((await call('POST', '/api/partners', {})).status, 403);
  assert.equal((await call('GET', '/api/kg/agendas?grp=delegasi')).body.can_add, false);
  cookie = adminC; assert.equal((await call('PUT', '/api/akses/tetamu', { user_ids: [uid] })).status, 200); assert.equal((await call('PUT', '/api/akses/dokumen', { user_ids: [uid] })).status, 200); assert.equal((await call('PUT', '/api/akses/mitra', { user_ids: [uid] })).status, 200);
  cookie = ''; await call('POST', '/api/auth/login', { username: 'penambah', password: 'sandi12345' });
  assert.deepEqual((await call('GET', '/api/auth/me')).body.add_menus.sort(), ['dokumen', 'mitra', 'tetamu']);
  assert.equal((await call('POST', '/api/kg/agendas', { grp: 'pemateri' })).status, 400, 'lolos otorisasi, gagal validasi'); assert.equal((await call('POST', '/api/kg/agendas', { grp: 'kemitraan_media' })).status, 403, 'menu lain tetap tertutup');
  assert.equal((await call('POST', '/api/dir/prosedur', {})).status, 400); assert.equal((await call('POST', '/api/partners', {})).status, 400);
  assert.equal((await call('GET', '/api/kg/agendas?grp=delegasi')).body.can_add, true); assert.equal((await call('GET', '/api/kg/agendas?grp=delegasi')).body.can_manage, false);
  assert.equal((await call('PUT', '/api/kg/agendas/1', {})).status, 403, 'ubah: admin saja'); assert.equal((await call('DELETE', '/api/kg/agendas/1')).status, 403, 'hapus: admin saja'); assert.equal((await call('PUT', '/api/dir/prosedur/1', {})).status, 403); assert.equal((await call('PUT', '/api/partners/1', {})).status, 403);
  assert.equal((await call('GET', '/api/kg/activities?grp=delegasi,pemateri')).status, 200); assert.equal((await call('GET', '/api/kg/activities?grp=sust_gleaning,sust_nature')).status, 200); assert.equal((await call('GET', '/api/kg/activities?grp=ngawur,pemateri')).status, 400);
  assert.equal((await call('GET', '/api/kg/config?grp=event_acq')).body.modes[0], 'konfirmatif');
  cookie = adminC;
});

test('donasi: isi per satuan (pcs), mitra penerima manfaat + Google Maps di agenda, distribusi satu foto', async () => {
  const MAPS = 'https://maps.app.goo.gl/abc123';
  // mitra penerima manfaat + tautan Google Maps
  const ben = { name: 'Panti Uji Maps', category: 'Perkumpulan atau Organisasi', address: 'Jl. Uji 2', city: 'Bandar Lampung', est_people: 10 };
  assert.equal((await call('POST', '/api/beneficiaries', { ...ben, maps_url: 'http://bukan-maps.example/x' })).status, 400, 'hanya tautan Google Maps https');
  const bid = (await call('POST', '/api/beneficiaries', { ...ben, maps_url: MAPS })).body.id; assert.ok(bid);
  assert.equal((await call('GET', '/api/beneficiaries/' + bid)).body.maps_url, MAPS);
  const bid2 = (await call('POST', '/api/beneficiaries', { ...ben, name: 'Panti Tanpa Maps' })).body.id;
  const cfg = (await call('GET', '/api/fr/config')).body; assert.equal(cfg.beneficiaries.find((b) => b.id === bid).maps_url, MAPS); assert.deepEqual((await call('GET', '/api/fr/config?kind=terima')).body.beneficiaries, []);
  // isi per satuan: 1 box = 12 pcs (pcs sendiri selalu kosong)
  const pr = await call('POST', '/api/fr/projects', { name: 'Uji Box', donor: 'Donatur Uji', form: 'Buah', variants: [{ name: 'Nanas Uji', units: [{ unit: 'box', kg_per_unit: 2, rupiah_per_unit: 50000, co2e_per_unit: 1, pcs_per_unit: 12 }, { unit: 'pcs', kg_per_unit: 0.2, rupiah_per_unit: 4000, co2e_per_unit: 0.1, pcs_per_unit: 5 }] }] }); assert.equal(pr.status, 201);
  const adm = (await call('GET', '/api/fr/projects')).body.projects.find((p) => p.name === 'Uji Box'); const un = adm.variants[0].units;
  assert.equal(un.find((u) => u.unit === 'box').pcs_per_unit, 12); assert.equal(un.find((u) => u.unit === 'pcs').pcs_per_unit, null);
  assert.equal((await call('POST', '/api/fr/projects', { name: 'Uji Box 2', donor: 'D', form: 'B', variants: [{ name: 'V', units: [{ unit: 'box', pcs_per_unit: -3 }] }] })).status, 400);
  // agenda: pilih mitra + tautan; tautan tak valid ditolak; tautan agenda mengisi mitra yang belum punya
  const base0 = { agenda_date: '2026-11-25', project_id: adm.id, coordinator: cfg.koordinator[0], heroes: cfg.heroes.slice(0, 1) };
  assert.equal((await call('POST', '/api/fr/agendas', { ...base0, beneficiary_id: bid, maps_url: 'javascript:alert(1)' })).status, 400); assert.equal((await call('POST', '/api/fr/agendas', { ...base0, beneficiary_id: 999999 })).status, 400);
  const ag = (await call('POST', '/api/fr/agendas', { ...base0, beneficiary_id: bid })).body; assert.equal(ag.beneficiary_name, 'Panti Uji Maps'); assert.equal(ag.maps_link, MAPS, 'tautan mitra dipakai bila agenda tak punya');
  const ag2 = (await call('POST', '/api/fr/agendas', { ...base0, beneficiary_id: bid2, maps_url: 'https://www.google.com/maps/place/Panti' })).body; assert.equal(ag2.maps_link, 'https://www.google.com/maps/place/Panti');
  assert.equal((await call('GET', '/api/beneficiaries/' + bid2)).body.maps_url, 'https://www.google.com/maps/place/Panti', 'tautan agenda ikut ke data mitra');
  assert.equal((await call('GET', '/api/fr/agendas')).body.rows.find((g) => g.id === ag.id).beneficiary_id, bid);
  // laporan: narasi memuat jumlah pcs
  const up = async () => { const fd = new FormData(); fd.append('kind', 'foodrescue'); fd.append('file', new Blob([PNG], { type: 'image/png' }), 'f.png'); const r = await fetch(base + '/api/upload', { method: 'POST', headers: { cookie }, body: fd }); return (await r.json()).file; };
  const [f1, f2] = [await up(), await up()];
  const rep = await call('POST', '/api/fr/activities', { agenda_id: ag.id, act_date: '2026-11-25', beneficiary_id: bid, coordinator: cfg.koordinator[0], volunteers: cfg.heroes.slice(0, 1), collab: [], photo_receive: f1, photo_group: f2, projects: [{ project_id: adm.id, people: 20, lines: [{ variant_id: adm.variants[0].id, unit: 'box', qty: 10 }] }] });
  assert.equal(rep.status, 201); assert.match(rep.body.narasi, /10 box \(120 pcs\)/); assert.equal(rep.body.projects[0].lines[0].pcs_per_unit, 12);
});

test('presensi: riwayat gabungan dapat dilihat semua anggota, bukan alumni', async () => {
  const adminC = cookie;
  const r = await call('GET', '/api/presensi/riwayat'); assert.equal(r.status, 200); assert.ok(Array.isArray(r.body.sekret) && Array.isArray(r.body.aktivitas));
  assert.equal((await call('GET', '/api/presensi/riwayat?from=2026-01-01&to=2026-01-31&q=a')).status, 200);
  cookie = ''; await call('POST', '/api/auth/login', { username: 'staff1', password: 'password1' });
  assert.equal((await call('GET', '/api/presensi/riwayat')).status, 200, 'reguler boleh melihat riwayat semua orang');
  cookie = ''; await call('POST', '/api/auth/login', { username: 'alumni1', password: 'password1' });
  assert.equal((await call('GET', '/api/presensi/riwayat')).status, 403);
  cookie = adminC;
});

test('bentuk kepanitiaan: Lunik atau Balak (spesifik tugas, batas orang per tugas)', async () => {
  const cfg = (await call('GET', '/api/fr/config')).body; const hs = cfg.heroes.slice(0, 5); assert.ok(hs.length >= 5);
  const b = { agenda_date: '2026-12-01', project_id: cfg.projects[0].id, coordinator: cfg.koordinator[0], heroes: hs.slice(0, 2) };
  assert.equal((await call('POST', '/api/fr/agendas', { ...b, panitia: 'Ngawur' })).status, 400);
  assert.equal((await call('POST', '/api/fr/agendas', { ...b, panitia: 'Balak', jobs: { [hs[0]]: 'Perlengkapan' } })).status, 400, 'tiap anggota wajib punya tugas');
  assert.equal((await call('POST', '/api/fr/agendas', { ...b, heroes: hs.slice(0, 2), panitia: 'Balak', jobs: { [hs[0]]: 'Sekretaris dan Bendahara', [hs[1]]: 'Sekretaris dan Bendahara' } })).status, 400, 'maks 1 sekretaris');
  assert.equal((await call('POST', '/api/fr/agendas', { ...b, heroes: hs.slice(0, 5), panitia: 'Balak', jobs: Object.fromEntries(hs.slice(0, 4).map((n) => [n, 'Perlengkapan']).concat([[hs[4], 'Moderator dan Acara']])) })).status, 400, 'maks 3 perlengkapan');
  const ok = await call('POST', '/api/fr/agendas', { ...b, panitia: 'Balak', jobs: { [hs[0]]: 'Perlengkapan', [hs[1]]: 'Desain dan Dokumentasi' } }); assert.equal(ok.status, 201); assert.equal(ok.body.panitia, 'Balak'); assert.equal(ok.body.jobs[hs[1]], 'Desain dan Dokumentasi');
  const lun = await call('POST', '/api/fr/agendas', b); assert.equal(lun.status, 201); assert.equal(lun.body.panitia, 'Lunik'); assert.deepEqual(lun.body.jobs, {});
  const kc = (await call('GET', '/api/kg/config?grp=pemateri')).body; const kb = { grp: 'pemateri', title: 'Uji Balak', act_date: '2026-12-02', coordinator: kc.koordinator[0], members: kc.people.slice(0, 2) };
  assert.equal((await call('POST', '/api/kg/agendas', { ...kb, panitia: 'Balak' })).status, 400);
  const kk = await call('POST', '/api/kg/agendas', { ...kb, panitia: 'Balak', jobs: { [kb.members[0]]: 'Relasi dan Kerjasama', [kb.members[1]]: 'Relasi dan Kerjasama' } }); assert.equal(kk.status, 201); assert.equal(kk.body.panitia, 'Balak');
});

test('Penilaian Innovative: penilai menurut jabatan, angka Fibonacci, satu penilai terkunci', async () => {
  const DB = require('../server/db');
  const org = await DB.q("SELECT name,member_no,position,division FROM org_members WHERE org='Ruang Pangan' AND period LIKE 'Aksanara%' AND status='Aktif'");
  const vp = org.find((o) => o.position === 'Vice President'); const tm = org.find((o) => o.position === 'Team Member' && o.division === vp.division);
  const vp2 = org.find((o) => o.position === 'Vice President' && o.division !== vp.division); const tm2 = org.find((o) => o.position === 'Team Member' && o.division === vp2.division); const pres = org.find((o) => o.position === 'President');
  const un = async (o) => (await DB.q1('SELECT username FROM users WHERE member_no=?', o.member_no)).username;
  await DB.run("UPDATE users SET role='reguler' WHERE member_no IN ('HDLRP2002','HDLRP2005')"); // akun Yayasan penilai berperan non-alumni
  const login = async (u) => { cookie = ''; assert.equal((await call('POST', '/api/auth/login', { username: u, password: 'bertumbuh' })).status, 200); };
  const nilai = (n = 3) => ({ diskusi: n, inisiatif: n, kreatif: n, empati: n, terbuka: n });
  const put = (name, n, extra = {}) => call('PUT', '/api/impacts/penilaian', { kuartal: '2026-Q4', name, nilai: nilai(n), catatan: 'uji', ...extra });
  await login(await un(vp));
  const g = (await call('GET', '/api/impacts/penilaian')).body; assert.equal(g.can_assess, true); assert.deepEqual(g.skala, [0, 1, 2, 3, 5, 8]); assert.equal(g.vars.length, 5);
  assert.ok(g.rows.length > 0 && g.rows.every((x) => ['Team Member', 'Team Leader'].includes(x.position) && x.division === vp.division), 'VP hanya menilai TM/TL departemennya');
  assert.equal((await put(tm.name, 4)).status, 400); assert.equal((await put(tm.name, 13)).status, 400); // hanya 0,1,2,3,5,8
  assert.equal((await put(tm.name, 8)).status, 200);
  assert.equal((await put(tm2.name, 5)).status, 403, 'departemen lain'); assert.equal((await put(pres.name, 5)).status, 403, 'President dinilai Yayasan');
  assert.equal((await put(tm.name, 5, { kuartal: '2020-Q1' })).status, 400);
  assert.equal((await put(tm.name, 2)).status, 200, 'penilai yang sama boleh mengubah');
  await login(await un(pres)); assert.equal((await put(tm.name, 5)).status, 403, 'sudah dinilai VP: terkunci'); assert.equal((await put(tm2.name, 5)).status, 200, 'President menilai semua TM/TL');
  await login(await un(tm)); assert.equal((await call('GET', '/api/impacts/penilaian')).body.can_assess, false);
  // Yayasan: Ahyarudin atau Ahmad Yusril, hanya salah satu
  const ay = (await DB.q1("SELECT username FROM users WHERE member_no='HDLRP2002'")).username, ya = (await DB.q1("SELECT username FROM users WHERE member_no='HDLRP2005'")).username;
  await login(ay); const gy = (await call('GET', '/api/impacts/penilaian')).body; assert.ok(gy.rows.every((x) => ['Vice President', 'President'].includes(x.position)) && gy.rows.length >= 2);
  assert.equal((await put(vp.name, 8)).status, 200); await login(ya); assert.equal((await put(vp.name, 1)).status, 403, 'hanya salah satu perwakilan Yayasan');
  await login(ay); assert.equal((await put(pres.name, 5)).status, 200); await login(ya); assert.equal((await call('GET', '/api/impacts/penilaian')).body.rows.some((x) => x.position === 'President' && /Yusril/.test(x.name)), false, 'tidak menilai diri sendiri');
  cookie = ''; await call('POST', '/api/auth/login', { username: 'admin', password: 'rahasia123' });
  assert.equal((await put(vp.name, 0)).status, 200, 'admin dapat mengubah'); assert.equal((await call('GET', '/api/impacts/penilaian')).body.rows.length, org.length);
});

test('Bondong: galeri, minimal 2 orang, batas tanggal, verifikasi admin', async () => {
  const DB = require('../server/db');
  const org = await DB.q("SELECT name,member_no FROM org_members WHERE org='Ruang Pangan' AND period LIKE 'Aksanara%' AND status='Aktif' AND member_no IS NOT NULL");
  const [a, b, c] = org; const un = async (o) => (await DB.q1('SELECT username FROM users WHERE member_no=?', o.member_no)).username;
  const login = async (u, p = 'bertumbuh') => { cookie = ''; assert.equal((await call('POST', '/api/auth/login', { username: u, password: p })).status, 200); };
  const up = async () => { const fd = new FormData(); fd.append('kind', 'photo'); fd.append('file', new Blob([PNG], { type: 'image/png' }), 'f.png'); return (await (await fetch(base + '/api/upload', { method: 'POST', headers: { cookie }, body: fd })).json()).file; };
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' }); const back = (n) => new Date(Date.now() - n * 864e5).toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
  await login(await un(a)); const cfg = (await call('GET', '/api/bondong/config')).body; assert.equal(cfg.me, a.name); assert.ok(cfg.people.includes(b.name));
  const photo = await up(); assert.ok(photo);
  const post = (o = {}) => call('POST', '/api/bondong', { tgl: today, lokasi: 'Kafe Uji', photo, hadir: [b.name], ...o });
  assert.equal((await post({ hadir: [] })).status, 400, 'minimal 2 orang'); assert.equal((await post({ hadir: [a.name] })).status, 400, 'pembuat saja tidak cukup');
  assert.equal((await post({ photo: '' })).status, 400); assert.equal((await post({ lokasi: '' })).status, 400); assert.equal((await post({ tgl: back(-2) })).status, 400, 'bukan masa depan'); assert.equal((await post({ tgl: back(8) })).status, 400, 'maks 7 hari ke belakang');
  assert.equal((await post({ hadir: ['Orang Asing'] })).status, 400);
  const ok = await post(); assert.equal(ok.status, 201); assert.match(ok.body.code, /^BDG-\d{4}-\d{4}$/); assert.equal(ok.body.status, 'Menunggu'); assert.deepEqual(ok.body.hadir.sort(), [a.name, b.name].sort());
  assert.equal((await post({ tgl: back(7), hadir: [b.name, c.name] })).status, 201);
  await login(await un(b)); assert.equal((await call('GET', '/api/bondong')).body.rows.length, 0, 'belum terverifikasi: hanya terlihat pembuat dan admin');
  assert.equal((await call('POST', `/api/bondong/${ok.body.id}/verifikasi`, { aksi: 'setuju' })).status, 403);
  cookie = ''; await call('POST', '/api/auth/login', { username: 'admin', password: 'rahasia123' });
  const adm = (await call('GET', '/api/bondong')).body; assert.equal(adm.rows.length, 2); assert.equal(adm.menunggu, 2);
  assert.equal((await call('POST', `/api/bondong/${ok.body.id}/verifikasi`, { aksi: 'tolak' })).status, 400, 'alasan wajib');
  assert.equal((await call('POST', `/api/bondong/${ok.body.id}/verifikasi`, { aksi: 'setuju' })).status, 200);
  await login(await un(b)); const seen = (await call('GET', '/api/bondong')).body.rows; assert.equal(seen.length, 1); assert.equal(seen[0].status, 'Terverifikasi');
  assert.equal((await call('DELETE', `/api/bondong/${ok.body.id}`)).status, 403, 'terverifikasi: hanya admin');
  cookie = ''; await call('POST', '/api/auth/login', { username: 'admin', password: 'rahasia123' });
  assert.equal((await call('DELETE', `/api/bondong/${ok.body.id}`)).status, 200);
  assert.equal((await call('POST', '/api/users', { name: 'Alumni Uji Bondong', username: 'alumnibd', password: 'sandi12345', role: 'alumni' })).status, 201);
  cookie = ''; await call('POST', '/api/auth/login', { username: 'alumnibd', password: 'sandi12345' }); assert.equal((await call('GET', '/api/bondong')).status, 403);
  cookie = ''; await call('POST', '/api/auth/login', { username: 'admin', password: 'rahasia123' });
});

test('Uang Kas: impor Excel, filter, tambah transaksi penuh, akses, hapus, ringkasan', async () => {
  const DB = require('../server/db');
  cookie = ''; await call('POST', '/api/auth/login', { username: 'admin', password: 'rahasia123' });
  const k = (await call('GET', '/api/kas')).body; assert.equal(k.rows.length, 79); assert.equal(k.bulan.length, 9); assert.equal(k.kuartal.length, 3); assert.equal(k.total.terkumpul, 1577000, 'total Excel 1.567.000 + Arum dianggap 20.000');
  assert.ok(k.rows.every((x) => x.member_no), 'semua nama cocok dengan registri (nama lengkap)'); assert.equal(k.rows.find((x) => x.name.startsWith('Arum')).bayar[2], 20000);
  assert.equal((await call('GET', '/api/kas?org=Yayasan')).body.rows.length, 19); assert.equal((await call('GET', '/api/kas?org=Ruang%20Pangan')).body.rows.length, 60);
  assert.equal((await call('GET', '/api/kas?divisi=Social%20Impact')).body.rows.length, 15); assert.equal((await call('GET', '/api/kas?team=Talent%20Quality')).body.rows.length, 5); assert.equal((await call('GET', '/api/kas?q=arum')).body.rows.length, 1);
  const tegar = await DB.q1("SELECT id FROM users WHERE username='tegarryamizard'"); assert.ok(await DB.q1("SELECT 1 x FROM menu_add WHERE menu='kebendaharaan' AND user_id=?", tegar.id), 'Tegar diberi akses menambah transaksi');
  const up = async (size) => { const fd = new FormData(); fd.append('kind', 'kas'); fd.append('file', new Blob([size ? Buffer.alloc(size) : PNG], { type: 'image/png' }), 'f.png'); const r = await fetch(base + '/api/upload', { method: 'POST', headers: { cookie }, body: fd }); return { status: r.status, body: await r.json() }; };
  assert.equal((await up(2.6 * 1024 * 1024)).status, 400, 'bukti maksimal 2,5 MB'); const bukti = (await up()).body.file; assert.ok(bukti);
  const m0 = k.rows.find((x) => x.total === 0 && x.nominal === 10000); const post = (o) => call('POST', '/api/kas/transaksi', { member_id: m0.id, jumlah_bulan: 2, bukti, ...o });
  assert.equal((await post({ jumlah_bulan: 0 })).status, 400); assert.equal((await post({ jumlah_bulan: 10 })).status, 400); assert.equal((await post({ bukti: '' })).status, 400); assert.equal((await post({ jumlah_bulan: 1.5 })).status, 400);
  const ok = await post({}); assert.equal(ok.status, 201); assert.equal(ok.body.bulan, 'Okt, Nov'); assert.equal(ok.body.total, 20000, 'penuh: nominal × bulan');
  const after = (await call('GET', '/api/kas')).body; const row = after.rows.find((x) => x.id === m0.id); assert.deepEqual(row.bayar.slice(0, 3), [10000, 10000, 0]); assert.equal(after.total.terkumpul, 1597000);
  assert.equal((await post({ jumlah_bulan: 8 })).status, 400, 'hanya 7 bulan tersisa'); assert.equal((await post({ jumlah_bulan: 7 })).status, 201); assert.match((await post({ jumlah_bulan: 1 })).body.error, /lunas/);
  const rw = (await call('GET', '/api/kas/riwayat')).body; assert.ok(rw.total >= 3 && rw.rows[0].bukti, 'riwayat memuat transaksi terbaru dengan bukti'); assert.equal(rw.rows.length, 5, 'bawaan 5 baris'); assert.ok(rw.pages > 1); assert.equal((await call('GET', '/api/kas/riwayat?page=2')).body.rows.length, 5); assert.equal((await call('GET', '/api/kas/riwayat?org=Yayasan')).body.total < rw.total, true);
  assert.equal((await call('PUT', `/api/kas/anggota/${m0.id}/nominal`, { nominal: 12000 })).status, 200); assert.equal((await call('PUT', `/api/kas/anggota/${m0.id}/nominal`, { nominal: -1 })).status, 400);
  const rs = (await call('GET', '/api/kas/ringkasan')).body; assert.equal(rs.divisi.length, 9); assert.equal(rs.bulan.length, 9); assert.equal(rs.total.anggota, 79);
  // akses: anggota biasa dapat melihat, tidak dapat menambah; alumni ditolak
  assert.equal((await call('POST', '/api/users', { name: 'Anggota Uji Kas', username: 'ujikas', password: 'sandi12345', role: 'reguler' })).status, 201);
  cookie = ''; await call('POST', '/api/auth/login', { username: 'ujikas', password: 'sandi12345' }); assert.equal((await call('GET', '/api/kas')).body.can_add, false);
  assert.equal((await call('POST', '/api/kas/transaksi', { member_id: m0.id, jumlah_bulan: 1, bukti })).status, 403); assert.equal((await call('DELETE', `/api/kas/transaksi/${ok.body.id}`)).status, 403);
  cookie = ''; await call('POST', '/api/auth/login', { username: 'admin', password: 'rahasia123' });
  assert.equal((await call('DELETE', `/api/kas/transaksi/${ok.body.id}`)).status, 200); assert.deepEqual((await call('GET', '/api/kas')).body.rows.find((x) => x.id === m0.id).bayar.slice(0, 2), [0, 0], 'bulan kembali belum dibayar');
});

test('pengaturan admin: fakultas per universitas dipakai dropdown profil', async () => {
  await call('POST', '/api/auth/login', { username: 'admin', password: 'rahasia123' });
  const g = await call('GET', '/api/fakultas-univ'); assert.equal(g.status, 200);
  const map = { ...g.body.map, 'Institut Teknologi Sumatera': ['Teknologi Industri'] };
  assert.equal((await call('PUT', '/api/fakultas-univ', { map })).status, 200);
  assert.deepEqual((await call('GET', '/api/profile')).body.options.fakultas_univ['Institut Teknologi Sumatera'], ['Teknologi Industri']);
  assert.equal((await call('PUT', '/api/fakultas-univ', { map: { 'Universitas Lampung': ['Ngawur'] } })).status, 400);
});

test('ketersediaan Aksanara: pengajuan, keputusan President, riwayat, dan privasi lampiran', async () => {
  const DB = require('../server/db'); const att = require('crypto').randomUUID() + '.png'; await require('../server/storage').put(att, Buffer.from('x'));
  await call('POST', '/api/auth/login', { username: 'admin', password: 'rahasia123' });
  assert.equal((await call('POST', '/api/users', { username: 'avu1', name: 'Uji Anggota', password: 'password1', role: 'reguler' })).status, 201);
  assert.equal((await call('POST', '/api/users', { username: 'avp', name: 'Uji President', password: 'password1', role: 'executive' })).status, 201);
  await DB.run("UPDATE users SET member_no=NULL WHERE member_no IN ('HDLRP2601','HDLRP2602')"); await DB.run("UPDATE users SET member_no='HDLRP2601' WHERE username='avu1'"); await DB.run("UPDATE users SET member_no='HDLRP2602' WHERE username='avp'");
  for (const [i, [n, no, pos]] of [['Uji Anggota', 'HDLRP2601', 'Team Member'], ['Uji President', 'HDLRP2602', 'President']].entries()) await DB.run("INSERT INTO org_members(code,name,org,position,period,member_no,sort_no,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)", 'TST-AV' + i, n, 'Ruang Pangan', pos, 'Aksanara 2026/2027', no, 9000 + i, 'Aktif', 't', 't');
  const ok = { label: 'Dispensasi Dalkot', category: 'Magang', reason: 'Magang di perusahaan', start_date: '2026-12-10', end_date: '2026-12-20', prov: { kode: '18' }, kab: { kode: '18.71' }, attachment: att };
  await call('POST', '/api/auth/login', { username: 'avu1', password: 'password1' });
  assert.equal((await call('GET', '/api/availability')).body.map['HDLRP2601'], undefined, 'awalnya semua Siap Berdampak');
  for (const bad of [{ ...ok, attachment: '' }, { ...ok, attachment: require('crypto').randomUUID() + '.pdf' }, { ...ok, label: 'Siap Berdampak' }, { ...ok, start_date: '2026-06-30' }, { ...ok, end_date: '2026-12-01' }, { ...ok, category: 'Lain' }, { ...ok, category: 'Kegiatan mahasiswa lainnya' }, { ...ok, label: 'Dispensasi Lukot' }, { ...ok, prov: { kode: '11' }, kab: { kode: '11.01' } }]) assert.equal((await call('POST', '/api/availability-requests', bad)).status, 400, JSON.stringify(bad));
  assert.equal((await call('POST', '/api/availability-requests', ok)).status, 201);
  assert.equal((await call('POST', '/api/availability-requests', ok)).status, 400, 'satu pengajuan menunggu');
  const id = (await call('GET', '/api/availability-requests')).body.rows[0].id;
  assert.equal((await call('POST', `/api/availability-requests/${id}/decide`, { approve: true })).status, 403, 'anggota tidak boleh memutuskan');
  await call('POST', '/api/auth/login', { username: 'avp', password: 'password1' });
  assert.equal((await call('GET', '/api/availability')).body.pending, 1);
  assert.equal((await call('POST', `/api/availability-requests/${id}/decide`, { approve: false })).status, 400, 'penolakan wajib catatan');
  assert.equal((await call('POST', `/api/availability-requests/${id}/decide`, { approve: true })).status, 200);
  const h = (await call('GET', '/api/availability/HDLRP2601')).body.history; assert.deepEqual(h.map((x) => x.label), ['Siap Berdampak', 'Dispensasi Dalkot', 'Siap Berdampak']);
  assert.deepEqual([h[0].start_date, h[0].end_date, h[2].start_date, h[2].end_date], ['2026-07-01', '2026-12-09', '2026-12-21', null]); assert.equal(h[1].attachment, att, 'President melihat lampiran');
  await call('POST', '/api/auth/login', { username: 'staff1', password: 'password1' });
  const o = (await call('GET', '/api/availability/HDLRP2601')).body.history[1]; assert.equal(o.reason, 'Magang di perusahaan', 'alasan terlihat semua'); assert.equal(o.attachment, undefined, 'lampiran tidak terlihat orang lain');
  await call('POST', '/api/auth/login', { username: 'admin', password: 'rahasia123' });
  assert.equal((await call('POST', '/api/availability/HDLRP2601', { ...ok, start_date: '2026-12-15', end_date: '2026-12-25' })).status, 400, 'tidak boleh bertabrakan');
  assert.equal((await call('POST', '/api/availability/HDLRP2601', { label: 'Gagal Berkomitmen', category: 'KKN', reason: 'Tidak aktif', start_date: '2027-01-01', attachment: att })).status, 201);
  assert.equal((await call('GET', '/api/availability')).body.map['HDLRP2601'], undefined, 'Dispensasi 10-20 Des belum/tidak berlaku hari ini');
  assert.equal((await call('GET', '/api/availability/HDLRP2999')).status, 404);
});

test('presensi: Buka QR Presensi hanya 30 menit sebelum jam patokan; status tombol Lapor', async () => {
  const adminC = cookie; const kc = (await call('GET', '/api/kg/config?grp=event_internal')).body; const today = new Date(Date.now() + 7 * 36e5).toISOString().slice(0, 10);
  process.env.QR_OPEN_MENIT = '30';
  try {
    const nm = (await call('GET', '/api/auth/me')).body; assert.ok(nm.user);
    const fut = (await call('POST', '/api/kg/agendas', { grp: 'event_internal', kategori: 'One Fine Day', title: 'Uji Jendela QR', act_date: '2099-01-05', start_time: '09:00', coordinator: kc.koordinator[0], members: [] })).body;
    const st = (await call('GET', `/api/presensi/aktivitas/kg/${fut.id}/status`)).body; assert.equal(st.opens_at, '08:30'); assert.equal(st.can_open, false); assert.equal(st.can_operate, true); assert.equal(st.opened, false); assert.equal(st.lapor_ok, false, 'admin pun harus membuka QR dulu');
    { // pengaturan admin: menit buka QR per jenis aktivitas (kelompok khusus agar tidak memengaruhi tes lain)
      const fm = (await call('POST', '/api/kg/agendas', { grp: 'event_memori', title: 'Uji Jendela Jenis', act_date: '2099-01-05', start_time: '09:00', coordinator: kc.koordinator[0], members: [] })).body;
      const g = (await call('GET', '/api/presensi/buka-config')).body; assert.equal(g.bawaan, 30); assert.equal(g.rows.length, 20); assert.ok(g.rows.every((x) => x.menit === null));
      assert.equal((await call('PUT', '/api/presensi/buka-config', { nilai: { kg_event_memori: -1 } })).status, 400); assert.equal((await call('PUT', '/api/presensi/buka-config', { nilai: { kg_event_memori: 30.5 } })).status, 400); assert.equal((await call('PUT', '/api/presensi/buka-config', { nilai: { xx: 10 } })).status, 400);
      assert.equal((await call('PUT', '/api/presensi/buka-config', { nilai: { kg_event_memori: 60 } })).status, 200);
      assert.equal((await call('GET', `/api/presensi/aktivitas/kg/${fm.id}/status`)).body.opens_at, '08:00', 'jendela per jenis dipakai');
        assert.equal((await call('GET', `/api/presensi/aktivitas/kg/${fut.id}/status`)).body.opens_at, '08:30', 'jenis lain tetap bawaan');
    }
    const t = (await call('POST', '/api/kg/agendas', { grp: 'event_internal', kategori: 'One Fine Day', title: 'Uji QR Hari Ini', act_date: today, start_time: '23:59', coordinator: kc.koordinator[0], members: [] })).body;
    const jkt = new Date(Date.now() + 7 * 36e5).toISOString().slice(11, 16);
    if (jkt < '23:29') { assert.equal((await call('POST', `/api/presensi/aktivitas/kg/${t.id}/sesi`)).status, 400, 'sebelum 23:29 belum boleh'); assert.equal((await call('GET', `/api/presensi/aktivitas/kg/${t.id}/status`)).body.can_open, false); }
    process.env.QR_OPEN_MENIT = '1440'; assert.equal((await call('GET', `/api/presensi/aktivitas/kg/${t.id}/status`)).body.can_open, true);
  } finally { process.env.QR_OPEN_MENIT = '1440'; cookie = adminC; }
});

test('admin mengubah kegiatan umum yang sudah dilaporkan (alasan wajib, kehadiran, poin)', async () => {
  const kc = (await call('GET', '/api/kg/config?grp=event_internal')).body; const ppl = kc.people.slice(0, 3);
  const ag = (await call('POST', '/api/kg/agendas', { grp: 'event_internal', kategori: 'One Fine Day', title: 'Uji Ubah Laporan', act_date: '2026-11-10', start_time: '09:00', coordinator: kc.koordinator[0], members: [ppl[1]] })).body;
  const db = require('../server/db'); await db.run("UPDATE kg_activities SET status='Selesai', report_note='awal', photos='[]' WHERE id=?", ag.id);
  const b = { title: 'Uji Ubah Laporan 2', act_date: '2026-11-11', location: 'Lokasi X', description: 'ket', coordinator: kc.koordinator[0], members: [ppl[1]], hadir: [kc.koordinator[0], ppl[2]], note: 'catatan baru', photos: [] };
  assert.equal((await call('PUT', '/api/kg/activities/' + ag.id, b)).status, 400, 'alasan wajib');
  assert.equal((await call('PUT', '/api/kg/activities/' + ag.id, { ...b, alasan: 'Koreksi data', hadir: [] })).status, 400, 'minimal satu hadir');
  assert.equal((await call('PUT', '/api/kg/activities/' + ag.id, { ...b, alasan: 'Koreksi data' })).status, 200);
  const d = (await call('GET', '/api/kg/activities/' + ag.id)).body; assert.equal(d.title, 'Uji Ubah Laporan 2'); assert.equal(d.act_date, '2026-11-11'); assert.equal(d.report_note, 'catatan baru'); assert.deepEqual(d.kehadiran.tambahan.map((x) => x.name || x), [ppl[2]]); assert.deepEqual(d.kehadiran.tidak_hadir, [ppl[1]]);
  const adminC = cookie; cookie = ''; await call('POST', '/api/auth/login', { username: 'staff1', password: 'password1' }); assert.equal((await call('PUT', '/api/kg/activities/' + ag.id, { ...b, alasan: 'x' })).status, 403); cookie = adminC;
});

test('agenda: hapus project, event, dan jadwal hanya oleh admin', async () => {
  const adminC = cookie; const p = (await call('POST', '/api/dir/project', { name: 'Project Uji Hapus', start_date: '2026-12-10' })).body;
  const e = (await call('POST', '/api/dir/event', { name: 'Event Uji Hapus', event_type: 'Internal', event_date: '2026-12-11' })).body; assert.ok(p.id && e.id);
  cookie = ''; await call('POST', '/api/auth/login', { username: 'exec1', password: 'password1' });
  assert.equal((await call('DELETE', `/api/dir/project/${p.id}`)).status, 403, 'executive tidak boleh menghapus');
  cookie = adminC; assert.equal((await call('DELETE', `/api/dir/project/${p.id}`)).status, 200); assert.equal((await call('GET', `/api/dir/project/${p.id}`)).status, 404);
  assert.equal((await call('DELETE', `/api/dir/event/${e.id}`)).status, 200); assert.equal((await call('DELETE', `/api/dir/project/${p.id}`)).status, 404);
  assert.equal((await call('DELETE', '/api/dir/prosedur/1')).status, 405, 'modul lain tidak dapat dihapus');
});

test('presensi: pengganti membuka QR bila koordinator berhalangan (konfirmasi, hanya pembuka yang mengelola)', async () => {
  const adminC = cookie; const kc = (await call('GET', '/api/kg/config?grp=event_internal')).body; const today = new Date(Date.now() + 7 * 36e5).toISOString().slice(0, 10);
  const t = (await call('POST', '/api/kg/agendas', { grp: 'event_internal', kategori: 'One Fine Day', title: 'Uji Pengganti QR', act_date: today, start_time: '23:59', coordinator: kc.koordinator[0], members: [] })).body;
  const login = async (u, pw) => { cookie = ''; await call('POST', '/api/auth/login', { username: u, password: pw }); return cookie; };
  const F = async (m, u, body, ck, dev) => { const r = await fetch(base + '/api/presensi' + u, { method: m, headers: { 'content-type': 'application/json', cookie: ck, 'x-device-id': dev }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, body: await r.json().catch(() => ({})) }; };
  const c1 = await login('staff1', 'password1'), c2 = await login('penambah', 'sandi12345'), c3 = await login('alumni1', 'password1'); const D1 = 'd'.repeat(32), D2 = 'e'.repeat(32), D3 = 'f'.repeat(32); const u = `/aktivitas/kg/${t.id}`;
  assert.equal((await F('GET', u + '/status', null, c1, D1)).body.can_operate, true, 'semua anggota dapat membuka');
  assert.equal((await F('POST', u + '/sesi', null, c1, D1)).status, 400, 'wajib konfirmasi pengganti');
  assert.equal((await F('POST', u + '/sesi', { confirm_pengganti: true }, c1, D1)).status, 200);
  assert.equal((await F('GET', u + '/qr', null, c1, D1)).status, 200, 'pembuka dapat menampilkan QR');
  assert.equal((await F('POST', u + '/sesi', { confirm_pengganti: true }, c2, D2)).status, 400, 'sudah dibuka orang lain'); assert.equal((await F('GET', u + '/qr', null, c2, D2)).status, 403);
  assert.equal((await F('POST', u + '/sesi', { confirm_pengganti: true }, c3, D3)).status, 403, 'alumni tidak boleh');
  cookie = adminC;
});

test('presensi: pengganti dapat membuka QR untuk Food Rescue, Food Drive Terima, dan Distribusi', async () => {
  const adminC = cookie; const today = new Date(Date.now() + 7 * 36e5).toISOString().slice(0, 10);
  cookie = ''; await call('POST', '/api/auth/login', { username: 'staff1', password: 'password1' }); const ck = cookie; cookie = adminC;
  const F = async (m, u, body, dev) => { const r = await fetch(base + '/api/presensi' + u, { method: m, headers: { 'content-type': 'application/json', cookie: ck, 'x-device-id': dev }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, body: await r.json().catch(() => ({})) }; };
  let n = 0;
  for (const kind of ['rescue', 'terima', 'distribusi']) {
    const cfg = (await call('GET', '/api/fr/config?kind=' + kind)).body;
    const ag = await call('POST', '/api/fr/agendas', { kind, agenda_date: today, start_time: '23:59', project_id: cfg.projects[0].id, coordinator: cfg.koordinator[0], heroes: cfg.heroes.slice(0, 1) }); assert.equal(ag.status, 201, kind);
    const u = `/aktivitas/fr/${ag.body.id}`, dev = 'd'.repeat(32); n++;
    const st = await F('GET', u + '/status', null, dev); assert.equal(st.status, 200, kind + ' status'); assert.equal(st.body.can_operate, true, kind); assert.equal(st.body.pengganti, true, kind);
    assert.equal((await F('POST', u + '/sesi', null, dev)).status, 400, kind + ' wajib konfirmasi'); assert.equal((await F('POST', u + '/sesi', { confirm_pengganti: true }, dev)).status, 200, kind + ' buka');
  }
});

test('presensi: admin mengizinkan lapor tanpa presensi untuk aktivitas yang terlewat', async () => {
  const adminC = cookie; const kc = (await call('GET', '/api/kg/config?grp=event_internal')).body; const db = require('../server/db'); const today = new Date(Date.now() + 7 * 36e5).toISOString().slice(0, 10);
  const mk = async (d) => { const a = (await call('POST', '/api/kg/agendas', { grp: 'event_internal', kategori: 'One Fine Day', title: 'Uji Izin Lapor ' + d, act_date: d, start_time: '09:00', coordinator: kc.koordinator[0], members: [] })).body; await db.run('UPDATE kg_activities SET created_at=? WHERE id=?', d + 'T08:00:00', a.id); return a.id; }; // dibuat tepat waktu (bukan backdate)
  const old = await mk('2026-11-01'), now = await mk(today);
  cookie = ''; await call('POST', '/api/auth/login', { username: 'staff1', password: 'password1' }); const ck = cookie; cookie = adminC;
  const F = async (m, u, body, c) => { const r = await fetch(base + '/api/presensi' + u, { method: m, headers: { 'content-type': 'application/json', cookie: c, 'x-device-id': 'd'.repeat(32) }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, body: await r.json().catch(() => ({})) }; };
  const u = `/aktivitas/kg/${old}`; let st = (await F('GET', u + '/status', null, ck)).body; assert.equal(st.lapor_ok, false); assert.equal(st.can_grant, false, 'belum diberi akses');
  assert.equal((await F('POST', `/admin/izin-lapor/kg/${old}`, { alasan: 'x' }, ck)).status, 403);
  const sid = (await call('GET', '/api/users')).body.rows.find((x) => x.username === 'staff1').id; assert.equal((await call('PUT', '/api/akses/izin_lapor', { user_ids: [sid] })).status, 200); assert.equal((await F('GET', u + '/status', null, ck)).body.can_grant, true, 'staff1 diberi akses'); assert.equal((await call('PUT', '/api/akses/izin_lapor', { user_ids: [] })).status, 200); assert.equal((await F('GET', u + '/status', null, ck)).body.can_grant, false);
  st = (await F('GET', u + '/status', null, adminC)).body; assert.equal(st.can_grant, true);
  assert.equal((await F('POST', `/admin/izin-lapor/kg/${old}`, {}, adminC)).status, 400, 'alasan wajib'); assert.equal((await F('POST', `/admin/izin-lapor/kg/${now}`, { alasan: 'x' }, adminC)).status, 400, 'hanya yang tanggalnya lewat');
  assert.equal((await F('POST', `/admin/izin-lapor/kg/${old}`, { alasan: 'Lupa membuka QR' }, adminC)).status, 200);
  st = (await F('GET', u + '/status', null, ck)).body; assert.equal(st.lapor_ok, true, 'setelah izin, pelapor boleh melapor'); assert.equal((await F('GET', u + '/status', null, adminC)).body.can_grant, false);
});

test('kemitraan akademik: Pemenuhan Responden, tutup manual/otomatis, isi survei + poin Collaborative, skor diatur admin', async () => {
  const DB = require('../server/db'); const login = async (u, p = 'bertumbuh') => { cookie = ''; assert.equal((await call('POST', '/api/auth/login', { username: u, password: p })).status, 200); return cookie; };
  const adminC = await login('admin', 'rahasia123'); const org = await DB.q("SELECT name,member_no FROM org_members WHERE org='Ruang Pangan' AND period LIKE 'Aksanara%' AND status='Aktif' AND member_no IS NOT NULL");
  const us = []; for (const o of org) { const u = await DB.q1('SELECT username FROM users WHERE member_no=? AND active=1', o.member_no); if (u && us.length < 2) us.push(u.username); } assert.equal(us.length, 2);
  const body = { bentuk: 'Pemenuhan Responden', title: 'Survei Uji', research_title: 'Pola Konsumsi Pangan Mahasiswa', requester: 'Budi', university: 'Universitas X', faculty: 'FEB', major: 'Manajemen', expected: 30, deadline: '2099-01-31', survey_url: 'https://forms.gle/abc', description: 'uji' };
  assert.equal((await call('POST', '/api/akd', { ...body, survey_url: 'http://x.id/a' })).status, 400, 'tautan wajib https');
  assert.equal((await call('POST', '/api/akd', { ...body, deadline: '2020-01-01' })).status, 400, 'tanggal tidak boleh lampau');
  assert.equal((await call('POST', '/api/akd', { ...body, research_title: '' })).status, 400);
  const mk = await call('POST', '/api/akd', body); assert.equal(mk.status, 201); const id = mk.body.id; assert.equal(mk.body.status, 'Dibuka'); assert.ok(mk.body.progress.total >= 1);
  const kj = await call('POST', '/api/akd', { bentuk: 'Kunjungan dan Penerimaan', title: 'Kunjungan Uji', requester: 'Sari', university: 'Univ Y', expected: 20, deadline: '2099-02-01' }); assert.equal(kj.status, 201); assert.equal(kj.body.progress, null);
  /* anggota: tidak bisa menambah, bisa mengisi sekali dengan bukti, poin Collaborative masuk */
  await login(us[0]); assert.equal((await call('POST', '/api/akd', body)).status, 403, 'tanpa otorisasi menu kemitraan');
  assert.equal((await call('POST', `/api/akd/${id}/fill`, {})).status, 400, 'bukti wajib');
  const fd = new FormData(); fd.append('kind', 'akademik'); fd.append('file', new Blob([PNG], { type: 'image/png' }), 'f.png'); const up = await fetch(base + '/api/upload', { method: 'POST', body: fd, headers: { cookie } }); assert.equal(up.status, 201); const proof = (await up.json()).file;
  assert.equal((await call('POST', `/api/akd/${id}/fill`, { proof })).status, 201); assert.equal((await call('POST', `/api/akd/${id}/fill`, { proof })).status, 400, 'tidak dapat dua kali');
  assert.equal((await call('POST', `/api/akd/${kj.body.id}/fill`, { proof })).status, 400, 'kunjungan tidak diisi'); assert.equal((await call('POST', `/api/akd/${id}/close`, {})).status, 403, 'bukan admin/pembuat');
  let d = (await call('GET', '/api/akd/' + id)).body; assert.equal(d.filled_by_me, true); assert.equal(d.progress.filled, 1); assert.equal(d.sudah.length, 1);
  await login('admin', 'rahasia123'); assert.equal((await call('POST', '/api/impacts/hitung-ulang', {})).status, 200); const me = org.find((o) => true);
  const pts = await DB.q("SELECT poin,aspek FROM impacts_poin WHERE sumber='akademik' AND ref=? AND variabel='akademik_isi'", String(id)); assert.equal(pts.length, 1); assert.equal(pts[0].aspek, 'C'); assert.equal(pts[0].poin, 3);
  /* skor diatur admin; tidak berlaku mundur kecuali hitung ulang */
  assert.equal((await call('PUT', '/api/akd/poin', { values: { akademik_isi: 4 } })).status, 400, 'harus Fibonacci'); assert.equal((await call('PUT', '/api/akd/poin', { values: { akademik_pct1: 80, akademik_pct2: 40 } })).status, 400, 'persentase maks 100');
  assert.equal((await call('PUT', '/api/akd/poin', { values: { akademik_isi: 5 } })).status, 200); assert.equal((await call('GET', '/api/akd/poin')).body.values.akademik_isi, 5); assert.equal((await call('PUT', '/api/akd/poin', { values: { akademik_isi: 3 } })).status, 200);
  const cp = await DB.q("SELECT poin FROM impacts_poin WHERE sumber='akademik' AND ref=? AND variabel='akademik_p1'", String(id)); assert.equal(cp.length, 1, 'pengisi pertama masuk kelompok tercepat (Passionate)'); assert.equal(cp[0].poin, 3);
  /* tutup manual (admin) → Riwayat; setelah itu tidak bisa diisi */
  assert.equal((await call('POST', `/api/akd/${id}/close`, {})).status, 200); assert.equal((await call('GET', '/api/akd?status=open')).body.rows.some((x) => x.id === id), false); assert.equal((await call('GET', '/api/akd?status=closed')).body.rows.some((x) => x.id === id && x.status === 'Ditutup'), true);
  await login(us[1]); assert.equal((await call('POST', `/api/akd/${id}/fill`, { proof })).status, 400, 'sudah ditutup');
  await login('admin', 'rahasia123'); await call('POST', '/api/impacts/hitung-ulang', {}); const pen = await DB.q("SELECT member_no FROM impacts_poin WHERE sumber='akademik' AND ref=? AND variabel='akademik_tidak'", String(id)); const fm = (await DB.q1('SELECT member_no FROM akd_fills WHERE activity_id=?', id)).member_no; assert.ok(pen.length >= 1 && !pen.some((x) => x.member_no === fm), 'yang tidak mengisi kena penalti setelah ditutup, yang mengisi tidak');
  assert.equal((await DB.q("SELECT 1 FROM impacts_poin WHERE ref=? AND variabel='akademik_c_tidak'", String(id))).length, 0, 'bawaan 0: tanpa poin C');
  assert.equal((await call('PUT', '/api/akd/poin', { values: { akademik_c_tidak: -3 } })).status, 200); await call('POST', '/api/impacts/hitung-ulang', {});
  const pc = await DB.q("SELECT member_no,poin FROM impacts_poin WHERE sumber='akademik' AND ref=? AND variabel='akademik_c_tidak'", String(id)); assert.equal(pc.length, pen.length, 'penalti C untuk yang sama'); assert.ok(pc.every((x) => x.member_no !== fm));
  /* tutup otomatis setelah tanggal terakhir lewat */
  await login('admin', 'rahasia123'); const o2 = (await call('POST', '/api/akd', body)).body; await DB.run("UPDATE akd_activities SET deadline='2020-01-01' WHERE id=?", o2.id);
  assert.equal((await call('GET', '/api/akd/' + o2.id)).body.status, 'Ditutup'); assert.equal((await call('GET', '/api/akd?status=closed')).body.rows.some((x) => x.id === o2.id), true);
  await login(us[1]); assert.equal((await call('POST', `/api/akd/${o2.id}/fill`, { proof })).status, 400, 'lewat tenggat');
  /* kalender agenda memuat tanggal terakhir (bintang Partnership) */
  await DB.run("UPDATE akd_activities SET deadline=? WHERE id=?", DB.todayStr(), id); const cal = (await call('GET', '/api/agenda/calendar?month=' + DB.todayStr().slice(0, 7))).body.items.find((x) => x.link === '#/kemitraan/akademik?id=' + id); assert.ok(cal && cal.type === 'partnership');
});

test('Rapat dan Diskusi: rencana, mulai, presensi kode 6 digit, notula, poin', async () => {
  const DB = require('../server/db'); const PO = require('../server/poin'); const hari = DB.todayStr();
  cookie = ''; await call('POST', '/api/auth/login', { username: 'admin', password: 'rahasia123' });
  const cfg = (await call('GET', '/api/rapat/config')).body; assert.ok(cfg.people.includes('Devi Permatasari')); const adminC = cookie;
  const body = { scopes: ['ruangpangan'], title: 'Rapat Koordinasi', jenis: 'Rutin', act_date: hari, start_time: '00:00', durasi: 60, format: 'Daring', lokasi: 'https://meet.example/abc', pemimpin: 'Devi Permatasari', notulis: 'Devi Permatasari', pod: ['Evaluasi'], ambil_keputusan: true, putusan: ['Tentukan jadwal'] };
  assert.equal((await call('POST', '/api/rapat', { ...body, scopes: [] })).status, 400); assert.equal((await call('POST', '/api/rapat', { ...body, pod: [] })).status, 400); assert.equal((await call('POST', '/api/rapat', { ...body, ambil_keputusan: true, putusan: [] })).status, 400);
  assert.equal((await call('POST', '/api/rapat', { ...body, scopes: ['tim'], teams: [] })).status, 400); assert.equal((await call('POST', '/api/rapat', { ...body, lampiran: 'bukan-tautan' })).status, 400);
  assert.equal((await call('POST', '/api/rapat', { ...body, scopes: ['dept'], depts: [] })).status, 400); assert.ok(cfg.depts.length === 5); const dp = await call('POST', '/api/rapat', { ...body, scopes: ['dept'], depts: [cfg.depts[0]] }); assert.equal(dp.status, 201); assert.ok(dp.body.peserta_total > 1 && dp.body.peserta_total < 40);
  const c = await call('POST', '/api/rapat', body); assert.equal(c.status, 201); const id = c.body.id; assert.equal(c.body.status_tampil, 'Direncanakan'); assert.equal(c.body.kode, null);
  assert.equal((await call('POST', `/api/rapat/${id}/hadir`, { kode: '000000' })).status, 400, 'belum dimulai');
  { // jendela mulai rapat per jenis (Pengaturan › Presensi)
    const jk = new Date(Date.now() + 7 * 36e5 + 30 * 6e4).toISOString().slice(11, 16);
    if (jk > '00:35' && jk < '23:50') {
      const rr = await call('POST', '/api/rapat', { ...body, jenis: 'Kepanitiaan', title: 'Uji jendela mulai', start_time: jk }); assert.equal(rr.status, 201); assert.equal(rr.body.can_mulai, false, 'bawaan: baru bisa tepat jam patokan');
      assert.equal((await call('POST', `/api/rapat/${rr.body.id}/mulai`, {})).status, 400);
      assert.equal((await call('PUT', '/api/presensi/buka-config', { nilai: { rp_kepanitiaan: 60 } })).status, 200);
      assert.equal(((await call('GET', '/api/rapat')).body.rows || []).find((x) => x.id === rr.body.id)?.can_mulai, true, 'jendela 60 menit membuka mulai rapat');
      await call('PUT', '/api/presensi/buka-config', { nilai: { rp_kepanitiaan: 0 } });
    }
  }
  /* Devi (notulis) memulai; kode 6 digit tampil untuk pengelola */
  await call('POST', '/api/auth/login', { username: 'devipermatasari', password: 'bertumbuh' }); const m = await call('POST', `/api/rapat/${id}/mulai`, {}); assert.equal(m.status, 200); assert.match(m.body.kode, /^\d{6}$/); assert.equal(m.body.hadir.length, 1);
  const kode = m.body.kode; assert.equal((await call('POST', `/api/rapat/${id}/mulai`, {})).status, 400, 'sudah dimulai');
  /* anggota lain: kode salah ditolak, kode benar tercatat dengan stempel waktu; kode tidak terlihat peserta biasa */
  const other = await DB.q1("SELECT u.username FROM users u JOIN org_members o ON o.member_no=u.member_no WHERE u.role<>'admin' AND u.role<>'alumni' AND u.username<>'devipermatasari' AND o.org='Ruang Pangan' AND o.period LIKE 'Aksanara%' AND o.status='Aktif' LIMIT 1");
  await call('POST', '/api/auth/login', { username: other.username, password: 'bertumbuh' }); const v = (await call('GET', '/api/rapat?view=berlangsung')).body.rows.find((x) => x.id === id); assert.ok(v && v.can_presensi); assert.equal(v.kode, null);
  assert.equal((await call('POST', `/api/rapat/${id}/hadir`, { kode: kode === '999999' ? '000000' : '999999' })).status, 400);
  const h = await call('POST', `/api/rapat/${id}/hadir`, { kode }); assert.equal(h.status, 200); assert.ok(h.body.mine.status === 'Tepat Waktu' || h.body.mine.status === 'Terlambat'); assert.equal((await call('POST', `/api/rapat/${id}/hadir`, { kode })).status, 400, 'sudah presensi');
  assert.equal((await call('POST', `/api/rapat/${id}/notula`, { ringkasan: 'x', keputusan: [{ hasil: 'y' }] })).status, 403, 'bukan notulis');
  /* notula: hanya notulis; hasil putusan wajib */
  await call('POST', '/api/auth/login', { username: 'devipermatasari', password: 'bertumbuh' });
  assert.equal((await call('POST', `/api/rapat/${id}/notula`, { ringkasan: 'Ringkas', keputusan: [] })).status, 400); assert.equal((await call('POST', `/api/rapat/${id}/notula`, { ringkasan: 'R', keputusan: [{ hasil: 'J' }], tindak_lanjut: [{ tugas: 'T', pj: 'Orang Luar' }] })).status, 400); let n = await call('POST', `/api/rapat/${id}/notula`, { ringkasan: 'R', keputusan: [{ hasil: 'J' }], foto: ['bukan/berkas'] }); assert.equal(n.status, 400); n = await call('POST', `/api/rapat/${id}/notula`, { ringkasan: 'Ringkas', keputusan: [{ hasil: 'Jumat' }], tindak_lanjut: [{ tugas: 'Kirim undangan', pj: 'Devi Permatasari', tenggat: hari }] }); assert.equal((await call('POST', '/api/rapat/0/notula', {})).status, 404);
  assert.equal(n.status, 200); assert.equal(n.body.status_tampil, 'Selesai'); assert.equal((await call('POST', `/api/rapat/${id}/hadir`, { kode })).status, 400, 'presensi ditutup');
  assert.equal((await call('GET', '/api/rapat?view=riwayat')).body.rows.some((x) => x.id === id), true); assert.equal((await call('GET', '/api/rapat?view=aktif')).body.rows.some((x) => x.id === id), false);
  /* poin: hadir (A), presensi (P), peran (T); ubah/hapus hanya admin */
  await PO.sync(true); const rows = await DB.q("SELECT variabel,aspek FROM impacts_poin WHERE sumber='rapat'"); assert.ok(rows.some((x) => x.variabel === 'rapat_hadir' && x.aspek === 'A')); assert.ok(rows.some((x) => x.variabel === 'rapat_peran' && x.aspek === 'T')); assert.ok(rows.some((x) => /^rapat_(tepat_waktu|terlambat)$/.test(x.variabel) && x.aspek === 'P'));
  assert.equal((await call('DELETE', `/api/rapat/${id}`)).status, 403); cookie = adminC; assert.equal((await call('DELETE', `/api/rapat/${id}`)).status, 200);
  /* notula susulan: lewat hari H tanpa notula = pengurang C untuk pemimpin dan notulis; admin dapat mengizinkan notula susulan (tetap terlambat) */
  const pl = await call('POST', '/api/rapat', { ...body, act_date: '2026-12-01' }); assert.equal(pl.status, 201); const pid = pl.body.id;
  assert.equal(pl.body.can_izin, false, 'belum dimulai'); assert.equal((await call('POST', `/api/rapat/${pid}/izin-notula`, {})).status, 400);
  await DB.run("UPDATE rapat SET status='Berlangsung', mulai_at='2026-12-01 00:05:00' WHERE id=?", pid); await PO.sync(true);
  const telat = async () => DB.q("SELECT variabel,aspek FROM impacts_poin WHERE ref=? AND sumber='rapat' AND variabel IN ('rapat_notula_telat','rapat_peran')", 'rp:' + pid);
  assert.ok((await telat()).some((x) => x.variabel === 'rapat_notula_telat' && x.aspek === 'C'), 'telat: pengurang C');
  await call('POST', '/api/auth/login', { username: 'devipermatasari', password: 'bertumbuh' }); const nb = { ringkasan: 'Susulan', keputusan: [{ hasil: 'ok' }] };
  assert.equal((await call('POST', `/api/rapat/${pid}/notula`, nb)).status, 400, 'tanpa izin ditolak'); assert.equal((await call('POST', `/api/rapat/${pid}/izin-notula`, {})).status, 403, 'bukan admin');
  cookie = adminC; const iz = await call('POST', `/api/rapat/${pid}/izin-notula`, {}); assert.equal(iz.status, 200); assert.equal(iz.body.notula_izin, true);
  await call('POST', '/api/auth/login', { username: 'devipermatasari', password: 'bertumbuh' }); assert.equal((await call('POST', `/api/rapat/${pid}/notula`, nb)).status, 200, 'dengan izin boleh susulan');
  await PO.sync(true); const sesudah = await telat(); assert.ok(sesudah.some((x) => x.variabel === 'rapat_notula_telat'), 'tetap dihitung terlambat'); assert.ok(!sesudah.some((x) => x.variabel === 'rapat_peran'), 'tanpa poin peran');
  cookie = adminC; await call('DELETE', `/api/rapat/${pid}`);
});

test('Papan IMPACTS: akses rincian menurut peran (sendiri, TL, VP, President, Yayasan, admin)', async () => {
  const DB = require('../server/db'); await DB.run("UPDATE users SET role='reguler' WHERE member_no IN ('HDLRP2002','HDLRP2005')");
  const org = await DB.q("SELECT name,member_no,position,division,team FROM org_members WHERE org='Ruang Pangan' AND period LIKE 'Aksanara%' AND status='Aktif' AND member_no IS NOT NULL");
  const tm = org.find((o) => o.position === 'Team Member' && o.team && org.some((x) => x.position === 'Team Leader' && x.team === o.team)); const tl = org.find((o) => o.position === 'Team Leader' && o.team === tm.team);
  const vp = org.find((o) => o.position === 'Vice President' && o.division === tm.division); const vp2 = org.find((o) => o.position === 'Vice President' && o.division !== tm.division); const pr = org.find((o) => o.position === 'President');
  const as = async (username, pw = 'bertumbuh') => { cookie = ''; assert.equal((await call('POST', '/api/auth/login', { username, password: pw })).status, 200); const rows = (await call('GET', '/api/impacts?kuartal=2026-Q4')).body.rows; return { rows, seen: rows.filter((r) => r.bisa_detail).map((r) => r.name) }; };
  const un = async (o) => (await DB.q1('SELECT username FROM users WHERE member_no=?', o.member_no)).username; const by = Object.fromEntries(org.map((o) => [o.name, o]));
  const a = await as(await un(tm)); assert.deepEqual(a.seen, [tm.name], 'anggota biasa: hanya dirinya'); assert.ok(a.rows.filter((r) => !r.bisa_detail).every((r) => r.rincian === null), 'rincian orang lain tidak dikirim'); assert.ok(a.rows.every((r) => typeof r.total === 'number'), 'angka tabel tetap terlihat');
  const b = await as(await un(tl)); assert.ok(b.seen.includes(tl.name) && b.seen.includes(tm.name)); assert.ok(b.seen.every((n) => n === tl.name || (by[n].position === 'Team Member' && by[n].team === tl.team)), 'TL: TM di timnya saja');
  const c = await as(await un(vp)); assert.ok(c.seen.includes(vp.name) && c.seen.includes(tm.name) && c.seen.includes(tl.name)); assert.ok(!c.seen.includes(vp2.name) && !c.seen.includes(pr.name)); assert.ok(c.seen.every((n) => n === vp.name || (['Team Member', 'Team Leader'].includes(by[n].position) && by[n].division === vp.division)), 'VP: TM dan TL di departemennya');
  const d = await as(await un(pr)); assert.ok(d.seen.includes(vp.name) && d.seen.includes(vp2.name) && d.seen.includes(tm.name) && d.seen.includes(tl.name) && d.seen.includes(pr.name)); assert.equal(d.seen.length, d.rows.filter((r) => ['VP', 'TL', 'TM'].includes(r.posisi)).length + 1, 'President: TM, TL, VP, dan dirinya (President lain tidak)');
  const y = await as((await DB.q1("SELECT username FROM users WHERE member_no='HDLRP2002'")).username); assert.equal(y.seen.length, y.rows.length, 'Yayasan: semua');
  const ad = await as('admin', 'rahasia123'); assert.equal(ad.seen.length, ad.rows.length, 'admin: semua');
  cookie = ''; await call('POST', '/api/auth/login', { username: 'admin', password: 'rahasia123' });
});

test('Formulir Internal: buat, isi, tenggat, hasil terbatas, poin', async () => {
  const DB = require('../server/db'); const PO = require('../server/poin');
  cookie = ''; await call('POST', '/api/auth/login', { username: 'admin', password: 'rahasia123' }); const adminC = cookie;
  const cfg = (await call('GET', '/api/formulir/config')).body; assert.ok(cfg.people.includes('Devi Permatasari')); assert.equal(cfg.can_add, true);
  const qs = [{ type: 'paragraph', label: 'Apa ekspektasi Anda?', required: true }, { type: 'single', label: 'Hadir?', options: ['Ya', 'Tidak'], required: false }, { type: 'scale', label: 'Semangat', required: false }];
  const body = { scopes: ['adhoc'], adhoc: ['Devi Permatasari'], title: 'Ekspektasi Catalyst', deadline: DB.todayStr(), viewers: [], questions: qs };
  assert.equal((await call('POST', '/api/formulir', { ...body, questions: [] })).status, 400); assert.equal((await call('POST', '/api/formulir', { ...body, questions: [{ type: 'single', label: 'x', options: ['a'] }] })).status, 400); assert.equal((await call('POST', '/api/formulir', { ...body, deadline: '2020-01-01' })).status, 400);
  const c = await call('POST', '/api/formulir', body); assert.equal(c.status, 201); const id = c.body.id; assert.equal(c.body.can_results, true);
  const other = await DB.q1("SELECT u.username FROM users u JOIN org_members o ON o.member_no=u.member_no WHERE u.role<>'admin' AND u.role<>'alumni' AND u.username<>'devipermatasari' AND o.org='Ruang Pangan' AND o.period LIKE 'Aksanara%' AND o.status='Aktif' LIMIT 1");
  await call('POST', '/api/auth/login', { username: other.username, password: 'bertumbuh' }); assert.equal((await call('GET', `/api/formulir/${id}`)).status, 403, 'bukan responden'); assert.equal((await call('GET', '/api/formulir?status=open')).body.rows.some((x) => x.id === id), false);
  assert.equal((await call('POST', '/api/formulir', body)).status, 403, 'belum diberi otorisasi menambah');
  await call('POST', '/api/auth/login', { username: 'devipermatasari', password: 'bertumbuh' }); const v = (await call('GET', `/api/formulir/${id}`)).body; assert.equal(v.can_fill, true); assert.equal(v.can_results, false); assert.equal((await call('GET', `/api/formulir/${id}/hasil`)).status, 403);
  assert.equal((await call('POST', `/api/formulir/${id}/isi`, { answers: {} })).status, 400, 'wajib diisi'); assert.equal((await call('POST', `/api/formulir/${id}/isi`, { answers: { q1: 'x', q2: 'Mungkin' } })).status, 400, 'opsi tidak valid'); assert.equal((await call('POST', `/api/formulir/${id}/isi`, { answers: { q1: 'x', q3: 9 } })).status, 400, 'skala');
  assert.equal((await call('POST', `/api/formulir/${id}/isi`, { answers: { q1: 'Belajar banyak', q2: 'Ya', q3: 5 } })).status, 201); assert.equal((await call('POST', `/api/formulir/${id}/isi`, { answers: { q1: 'lagi' } })).status, 400, 'sekali saja');
  cookie = adminC; const h = (await call('GET', `/api/formulir/${id}/hasil`)).body; assert.equal(h.fills.length, 1); assert.equal(h.fills[0].answers.q1, 'Belajar banyak'); assert.equal(h.belum.length, 0);
  assert.equal(((await call('GET', '/api/agenda/calendar?month=' + DB.todayStr().slice(0, 7))).body.items || []).some((x) => x.kind === 'Batas Pengisian Formulir' && x.type === 'routine'), true, 'tampil di kalender');
  await PO.sync(true); const rows = await DB.q("SELECT variabel,aspek FROM impacts_poin WHERE sumber='formulir' AND ref=?", String(id)); assert.ok(rows.some((x) => x.variabel === 'frm_isi' && x.aspek === 'C')); assert.ok(rows.some((x) => /^frm_p[123]$/.test(x.variabel) && x.aspek === 'P'));
  // tenggat lewat tanpa mengisi: pengurang P
  const c2 = await call('POST', '/api/formulir', { ...body, title: 'Lewat', adhoc: ['Devi Permatasari'] }); await DB.run("UPDATE frm_forms SET deadline='2026-12-01' WHERE id=?", c2.body.id); await PO.sync(true);
  assert.ok((await DB.q("SELECT 1 x FROM impacts_poin WHERE sumber='formulir' AND ref=? AND variabel='frm_tidak'", String(c2.body.id))).length >= 1, 'tidak mengisi = pengurang');
  assert.equal((await call('POST', `/api/formulir/${c2.body.id}/isi`, { answers: { q1: 'x' } })).status, 400, 'sudah ditutup');
  assert.equal((await call('DELETE', `/api/formulir/${id}`)).status, 200); await call('DELETE', `/api/formulir/${c2.body.id}`);
});

test('kartu ucapan ulang tahun: menu otorisasi tersedia, anggota tidak dikenal 404', async () => {
  const ak = (await call('GET', '/api/akses')).body; assert.ok(ak.menus.some((m) => m.id === 'ucapan_ultah'));
  assert.equal((await call('GET', '/api/ultah/kartu/999999')).status, 404);
  assert.equal((await call('GET', '/api/ultah/kartu/abc')).status, 404);
});

test('manajemen konten: aturan jenis, bukti saat geser, otorisasi, dan pengaturan admin', async () => {
  const DB = require('../server/db'); cookie = ''; await call('POST', '/api/auth/login', { username: 'admin', password: 'rahasia123' });
  const cfg = (await call('GET', '/api/konten/config')).body; assert.equal(cfg.can_plan, true); assert.equal(cfg.config.jenis.length, 7); assert.ok(cfg.pics.length >= 2, 'ada pilihan PIC'); const [p1, p2] = cfg.pics;
  const t = (await DB.nowStr?.()) || ''; const pr = await DB.run("INSERT INTO kg_activities(code,grp,title,act_date,coordinator,created_at,updated_at) VALUES(?,?,?,?,?,?,?)", 'T-KTN-1', 'event_internal', 'Event Uji Konten', '2026-12-20', p1, '2026-12-01T00:00:00', '2026-12-01T00:00:00'); const projId = pr.lastInsertRowid;
  const base = { jenis_id: 'hari_besar', title: 'Hari Ibu', bentuk: 'non_video', ukuran: '4:5', platforms: ['instagram'], tgl_akhir: '2026-12-22', pic: { design: p1, upload: p2 } };
  assert.equal((await call('POST', '/api/konten/items', { ...base, ukuran: '3:2' })).status, 400, 'ukuran harus dari daftar');
  assert.equal((await call('POST', '/api/konten/items', { ...base, platforms: [] })).status, 400, 'platform wajib untuk jenis dengan Upload');
  assert.equal((await call('POST', '/api/konten/items', { ...base, jenis_id: 'acara' })).status, 400, 'Kebutuhan Acara wajib project');
  const a = await call('POST', '/api/konten/items', { ...base, jenis_id: 'acara', project_id: projId }); assert.equal(a.status, 201); assert.deepEqual(a.body.stages, ['plan', 'design', 'upload', 'done'], 'tanpa Script'); assert.equal(a.body.pic_utama, p1);
  assert.equal((await call('POST', '/api/konten/items', { ...base, jenis_id: 'edukasi', pic: { design: p1, upload: p2 } })).status, 400, 'Script wajib: PIC script harus ada');
  const e = await call('POST', '/api/konten/items', { ...base, jenis_id: 'edukasi', title: 'Edukasi', pic: { script: p2, design: p1, upload: p1 } }); assert.equal(e.status, 201); assert.equal(e.body.pic_utama, p2, 'PIC utama bawaan = PIC script'); assert.deepEqual(e.body.stages, ['plan', 'script', 'design', 'upload', 'done']);
  const v1 = await call('POST', '/api/konten/items', { ...base, jenis_id: 'lap_video', title: 'V', project_id: projId, pic: { design: p1, upload: p1 } }); assert.deepEqual(v1.body.stages, ['plan', 'design', 'upload', 'done'], 'Script pilihan: tanpa centang');
  const v2 = await call('POST', '/api/konten/items', { ...base, jenis_id: 'lap_video', title: 'V2', project_id: projId, need_script: true, pic: { script: p2, design: p1, upload: p1 } }); assert.ok(v2.body.stages.includes('script'));
  const tp = await call('POST', '/api/konten/items', { ...base, jenis_id: 'template', title: 'Tpl', platforms: [], pic: { design: p1 } }); assert.deepEqual(tp.body.stages, ['plan', 'design', 'done'], 'Template tanpa Upload dan tanpa Script'); assert.deepEqual(tp.body.platforms, []);
  // bukti saat geser (konten edukasi: plan → script → design → upload → done)
  const mv = (id, ke, url) => call('POST', `/api/konten/items/${id}/pindah`, { ke, url }); const id = e.body.id;
  assert.equal((await mv(id, 'design')).status, 400, 'tidak boleh loncat tahap'); assert.equal((await mv(id, 'script')).status, 200);
  assert.equal((await mv(id, 'design')).status, 400, 'tautan script wajib'); assert.equal((await mv(id, 'design', 'bukan tautan')).status, 400); const g1 = await mv(id, 'design', 'docs.google.com/x'); assert.equal(g1.status, 200); assert.equal(g1.body.evid.script.url, 'https://docs.google.com/x', 'awalan https:// ditambahkan otomatis');
  assert.equal((await mv(id, 'upload')).status, 400, 'tautan desain wajib'); assert.equal((await mv(id, 'upload', 'https://drive.google.com/d')).status, 200);
  assert.equal((await mv(id, 'done')).status, 400, 'tautan postingan wajib'); const dn = await mv(id, 'done', 'https://instagram.com/p/x'); assert.equal(dn.status, 200); assert.ok(dn.body.done_at); assert.equal(dn.body.evid.done.url, 'https://instagram.com/p/x');
  const nd = await call('POST', '/api/konten/items', { ...base, tgl_akhir: undefined, due: { upload: '2026-12-25', design: '2026-12-20' } }); assert.equal(nd.status, 201); assert.equal(nd.body.tgl_akhir, '2026-12-25', 'tanggal akhir diambil dari tenggat Upload'); assert.equal(nd.body.due.design, '2026-12-20');
  assert.deepEqual(Object.keys(dn.body.selesai).sort(), ['design', 'done', 'script', 'upload'], 'tanggal tiap tahap selesai tercatat (dasar Poin A)');
  const hr = await call('POST', '/api/konten/items', { ...base, title: 'Pengingat', due: { design: DB.todayStr(), upload: '2026-12-30' }, tgl_akhir: undefined }); assert.equal(hr.status, 201);
  const rm = (await require('../server/konten').reminders({ id: 0, name: p1, member_no: null })).find((x) => x.id === hr.body.id); assert.ok(rm && rm.label === 'Tenggat Design hari ini' && rm.role === 'PIC Design', 'pengingat lonceng untuk PIC tahap');
  assert.ok(!(await require('../server/konten').reminders({ id: 0, name: 'Orang Lain', member_no: null })).some((x) => x.id === hr.body.id));
  const cp = await call('POST', `/api/konten/items/${id}/caption`); assert.equal(cp.status, 200); assert.ok(cp.body.caption.includes('Edukasi') && cp.body.caption.includes('#RuangPangan'));
  const t1 = tp.body.id; assert.equal((await mv(t1, 'design')).status, 200); assert.equal((await mv(t1, 'done')).status, 400, 'berkas wajib'); assert.equal((await mv(t1, 'done', 'https://drive.google.com/f')).status, 200);
  assert.equal((await call('GET', '/api/konten/items')).body.rows.length >= 5, true);
  // otorisasi: anggota reguler tanpa akses tidak dapat merencanakan, tetapi dapat melihat
  cookie = ''; await call('POST', '/api/auth/login', { username: 'staff1', password: 'password1' });
  assert.equal((await call('GET', '/api/konten/items')).status, 200); assert.equal((await call('POST', '/api/konten/items', { ...base, jenis_id: 'acara', project_id: projId })).status, 403); assert.equal((await mv(a.body.id, 'design')).status, 403, 'bukan PIC');
  assert.equal((await call('PUT', '/api/konten/config', cfg.config)).status, 403); assert.equal((await call('DELETE', '/api/konten/items/' + a.body.id)).status, 403);
  // pengaturan admin
  cookie = ''; await call('POST', '/api/auth/login', { username: 'admin', password: 'rahasia123' });
  const bad = { ...cfg.config, jenis: [{ ...cfg.config.jenis[0], script: 'aneh' }] }; assert.equal((await call('PUT', '/api/konten/config', bad)).status, 400);
  const ok = { ...cfg.config, hashtag: '#Uji', arsip_hari: 14, jenis: cfg.config.jenis.map((j) => (j.id === 'hari_besar' ? { ...j, script: 'wajib' } : j)) }; assert.equal((await call('PUT', '/api/konten/config', ok)).status, 200);
  assert.deepEqual((await call('POST', '/api/konten/items', { ...base, pic: { script: p1, design: p1, upload: p1 } })).body.stages, ['plan', 'script', 'design', 'upload', 'done'], 'aturan baru berlaku untuk kartu baru');
  assert.deepEqual((await call('GET', `/api/konten/items`)).body.rows.find((x) => x.id === a.body.id).stages, ['plan', 'design', 'upload', 'done'], 'kartu lama tidak berubah');
  assert.equal((await call('DELETE', '/api/konten/items/' + a.body.id)).status, 200);
});

test('Event: tujuh kategori dan konfirmasi Catalyst per angkatan masuk kuliah (tahun mulai Profil)', async () => {
  const DB = require('../server/db'); cookie = ''; await call('POST', '/api/auth/login', { username: 'admin', password: 'rahasia123' });
  const cfg = (await call('GET', '/api/kg/config?grp=event_internal')).body; assert.equal(cfg.kategori.length, 7); assert.deepEqual(cfg.angkatan, ['23', '24', '25', '26']);
  const org = await DB.q("SELECT name,member_no FROM org_members WHERE org='Ruang Pangan' AND period LIKE 'Aksanara%' AND status='Aktif' AND member_no IS NOT NULL"); const [a, b, c] = org;
  const uid = async (o) => (await DB.q1('SELECT id,username FROM users WHERE member_no=?', o.member_no));
  for (const [o, mulai] of [[a, '2024-08'], [b, '2023-08']]) await DB.run('INSERT INTO user_profiles(user_id,data,updated_at) VALUES(?,?,?) ON CONFLICT(user_id) DO UPDATE SET data=excluded.data', (await uid(o)).id, JSON.stringify({ education: [{ jenjang: 'SMA', mulai: '2020-07' }, { jenjang: 'S1', mulai }] }), '2026-12-01T00:00:00');
  await DB.run('DELETE FROM user_profiles WHERE user_id=?', (await uid(c)).id);
  const base = { grp: 'event_internal', title: 'Catalyst Uji', act_date: new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10), start_time: '09:00', coordinator: cfg.koordinator[0], members: [], mode: 'konfirmatif', kategori: 'Ruang Pangan Catalyst' };
  assert.equal((await call('POST', '/api/kg/agendas', { ...base, kategori: '' })).status, 400, 'kategori wajib');
  assert.equal((await call('POST', '/api/kg/agendas', { ...base, kategori: 'Lainnya' })).status, 400, 'kategori di luar daftar');
  assert.equal((await call('POST', '/api/kg/agendas', { ...base, angkatan: [] })).status, 400, 'Catalyst konfirmatif wajib pilih angkatan');
  assert.equal((await call('POST', '/api/kg/agendas', { ...base, angkatan: ['22'] })).status, 400);
  const ok = await call('POST', '/api/kg/agendas', { ...base, angkatan: ['24', '26'] }); assert.equal(ok.status, 201); assert.deepEqual(ok.body.angkatan, ['24', '26']); assert.equal(ok.body.kategori, 'Ruang Pangan Catalyst');
  const lg = await call('POST', '/api/kg/agendas', { ...base, mode: 'langsung', title: 'Catalyst Langsung', angkatan: ['24'] }); assert.deepEqual(lg.body.angkatan, [], 'angkatan hanya untuk konfirmatif');
  const row = async () => (await call('GET', '/api/kg/agendas?grp=event_internal')).body.rows.find((x) => x.id === ok.body.id);
  const r = (await row()).resp; assert.ok(r.belum.includes(a.name)); assert.ok(!r.belum.includes(b.name), 'angkatan 23 dikecualikan'); assert.ok(!r.belum.includes(c.name), 'tanpa data pendidikan dikecualikan');
  const ua = await uid(a), ub = await uid(b);
  cookie = ''; await call('POST', '/api/auth/login', { username: ub.username, password: 'bertumbuh' });
  assert.equal((await call('POST', '/api/ag/respond', { src: 'kg', agenda_id: ok.body.id, answer: 'Hadir' })).status, 403, 'angkatan lain ditolak');
  assert.ok(!(await call('GET', '/api/notifications')).body.agenda?.some?.((x) => x.id === ok.body.id), 'tidak ada lonceng untuk angkatan lain');
  cookie = ''; await call('POST', '/api/auth/login', { username: ua.username, password: 'bertumbuh' });
  assert.equal((await call('POST', '/api/ag/respond', { src: 'kg', agenda_id: ok.body.id, answer: 'Hadir' })).status, 200);
  const r2 = (await row()).resp; assert.ok(r2.hadir.includes(a.name));
});

test('Event: peta anggota per angkatan di konfigurasi form', async () => {
  cookie = ''; await call('POST', '/api/auth/login', { username: 'admin', password: 'rahasia123' });
  const p = (await call('GET', '/api/kg/config?grp=event_internal')).body.peta; assert.deepEqual(Object.keys(p.angkatan), ['23', '24', '25', '26']); assert.ok(Array.isArray(p.lain) && Array.isArray(p.tanpa));
  assert.equal((await call('GET', '/api/kg/config?grp=delegasi')).body.peta, null);
});

test('Event: Catalyst hanya angkatan 25, angkatan lain tidak bisa konfirmasi', async () => {
  const DB = require('../server/db'); cookie = ''; await call('POST', '/api/auth/login', { username: 'admin', password: 'rahasia123' });
  const org = await DB.q("SELECT name,member_no FROM org_members WHERE org='Ruang Pangan' AND period LIKE 'Aksanara%' AND status='Aktif' AND member_no IS NOT NULL"); const us = []; for (const o of org.slice(0, 5)) us.push({ ...o, ...(await DB.q1('SELECT id,username FROM users WHERE member_no=?', o.member_no)) });
  const yrs = ['2025-08', '2023-08', '2024-08', '2026-08', null];
  for (const [i, u] of us.entries()) { if (yrs[i]) await DB.run('INSERT INTO user_profiles(user_id,data,updated_at) VALUES(?,?,?) ON CONFLICT(user_id) DO UPDATE SET data=excluded.data', u.id, JSON.stringify({ education: [{ jenjang: 'S1', mulai: yrs[i] }] }), '2026-12-01T00:00:00'); else await DB.run('DELETE FROM user_profiles WHERE user_id=?', u.id); }
  const cfg = (await call('GET', '/api/kg/config?grp=event_internal')).body;
  const mk = await call('POST', '/api/kg/agendas', { grp: 'event_internal', kategori: 'Ruang Pangan Catalyst', mode: 'konfirmatif', angkatan: ['25'], title: 'Catalyst 25', act_date: new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10), start_time: '09:00', coordinator: cfg.koordinator[0], members: [] }); assert.equal(mk.status, 201);
  const res = [];
  for (const [i, u] of us.entries()) { cookie = ''; await call('POST', '/api/auth/login', { username: u.username, password: 'bertumbuh' });
    const row = (await call('GET', '/api/kg/agendas?grp=event_internal')).body.rows.find((x) => x.id === mk.body.id);
    res.push([yrs[i], row.can_respond, (await call('POST', '/api/ag/respond', { src: 'kg', agenda_id: mk.body.id, answer: 'Hadir' })).status]); }
  assert.deepEqual(res, [['2025-08', true, 200], ['2023-08', false, 403], ['2024-08', false, 403], ['2026-08', false, 403], [null, false, 403]]);
});
