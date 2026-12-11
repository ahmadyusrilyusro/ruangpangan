'use strict';
/* Rapat dan Diskusi (Routine). Alur: Rencana (Tambah Aktivitas) → Mulai Rapat (kode presensi 6 digit) → Notula (hanya notulis, di hari yang sama).
   Semua anggota boleh menambah rapat; ubah dan hapus: admin saja. Rapat tanpa notula tidak pernah selesai (tampil "Tidak Selesai" setelah harinya lewat). */
const express = require('express');
const crypto = require('crypto');
const { q, q1, run, tx, onInit, nextCode, nowStr, todayStr, audit } = require('./db');
const { HttpError, bad, str, req: need, oneOf, dateOnly, FILE_RE } = require('./logic');
const FR = require('./foodrescue');
const { jam } = require('./jam');

const SCOPES = { yayasan: 'Yayasan', ruangpangan: 'Ruang Pangan', executive: 'Executive', dept: 'Dept', tim: 'Tim', adhoc: 'Adhoc' };
const JENIS = ['Kepanitiaan', 'Rutin', 'Lain-lain'];
const FORMAT = ['Tatap muka', 'Daring', 'Hybrid'];
const LATE_MIN = 5; // presensi lewat 5 menit dari jam patokan = terlambat
const KODE_JAM = 3; // kode presensi kedaluwarsa otomatis 3 jam setelah rapat dimulai
const AKS = "org='Ruang Pangan' AND period LIKE 'Aksanara%' AND status='Aktif'";

onInit(() => tx(async () => {
  await run(`CREATE TABLE IF NOT EXISTS rapat(id SERIAL PRIMARY KEY, code TEXT UNIQUE NOT NULL, title TEXT NOT NULL, jenis TEXT NOT NULL, scopes TEXT NOT NULL DEFAULT '[]', teams TEXT NOT NULL DEFAULT '[]', adhoc TEXT NOT NULL DEFAULT '[]',
    act_date TEXT NOT NULL, start_time TEXT NOT NULL, durasi INTEGER NOT NULL DEFAULT 60, format TEXT NOT NULL, lokasi TEXT NOT NULL, pemimpin TEXT NOT NULL, notulis TEXT NOT NULL, pod TEXT NOT NULL DEFAULT '[]', ambil_keputusan INTEGER NOT NULL DEFAULT 0,
    putusan TEXT NOT NULL DEFAULT '[]', lampiran TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'Direncanakan', kode TEXT, mulai_at TEXT, mulai_by INTEGER, akhir_at TEXT, notula TEXT NOT NULL DEFAULT '{}', notula_by INTEGER, notula_at TEXT,
    created_by INTEGER REFERENCES users(id), created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`);
  await run("ALTER TABLE rapat ADD COLUMN IF NOT EXISTS depts TEXT NOT NULL DEFAULT '[]'");
  await run('ALTER TABLE rapat ADD COLUMN IF NOT EXISTS notula_izin INTEGER NOT NULL DEFAULT 0'); // admin mengizinkan notula disusulkan setelah hari pelaksanaan
  await run('CREATE INDEX IF NOT EXISTS ix_rapat ON rapat(act_date, status)');
  await run('CREATE TABLE IF NOT EXISTS rapat_hadir(id SERIAL PRIMARY KEY, rapat_id INTEGER NOT NULL REFERENCES rapat(id) ON DELETE CASCADE, user_id INTEGER NOT NULL REFERENCES users(id), member_no TEXT, name TEXT NOT NULL, scan_at TEXT NOT NULL, status TEXT NOT NULL, UNIQUE(rapat_id, user_id))');
}));

const js = (s, d) => { try { return JSON.parse(s || ''); } catch { return d; } };
const ms = (t) => new Date(t + 'Z').getTime(); // waktu WIB disimpan sebagai teks tanpa zona; selisih tetap benar
const people = async () => (await q(`SELECT DISTINCT name FROM org_members WHERE status='Aktif' AND (org='Yayasan' OR (${AKS})) ORDER BY name`)).map((x) => x.name);
const rpNames = async () => (await q(`SELECT DISTINCT name FROM org_members WHERE ${AKS} ORDER BY name`)).map((x) => x.name);
const teams = async () => (await q(`SELECT DISTINCT team FROM org_members WHERE ${AKS} AND team IS NOT NULL AND team<>'' ORDER BY team`)).map((x) => x.team);
const depts = async () => (await q(`SELECT DISTINCT division FROM org_members WHERE ${AKS} AND division IS NOT NULL AND division<>'' AND position<>'President' ORDER BY division`)).map((x) => x.division);
const patokanOf = (r) => `${r.act_date}T${r.start_time}:00`;
/* Pengaturan admin: berapa menit sebelum jam patokan rapat boleh dimulai, per jenis (settings: presensi_buka_rp_<jenis>; bawaan 0 = tepat jam patokan). */
const RP_KUNCI = { Kepanitiaan: 'rp_kepanitiaan', Rutin: 'rp_rutin', 'Lain-lain': 'rp_lain' };
async function mulaiMenit(jenis) { const k = RP_KUNCI[jenis]; const v = k && await q1('SELECT value FROM settings WHERE key=?', 'presensi_buka_' + k); const n = v ? Number(v.value) : 0; return Number.isInteger(n) && n >= 0 ? n : 0; }
const bukaAt = (r, menit) => new Date(ms(patokanOf(r)) - menit * 60e3).toISOString().slice(0, 19);
const kodeAktif = (r) => r.status === 'Berlangsung' && !r.akhir_at && !!r.kode && ms(nowStr()) < ms(r.mulai_at) + KODE_JAM * 3600e3;
const statusHadir = (r, at) => (ms(at) <= ms(patokanOf(r)) + LATE_MIN * 60e3 ? 'Tepat Waktu' : 'Terlambat');

/* daftar nama undangan menurut ruang lingkup */
async function pesertaOf(r) {
  const s = new Set(); const add = (rows) => rows.forEach((x) => s.add(x.name)); const sc = r.scopes;
  if (sc.includes('yayasan')) add(await q("SELECT name FROM org_members WHERE org='Yayasan' AND status='Aktif'"));
  if (sc.includes('ruangpangan')) add(await q(`SELECT name FROM org_members WHERE ${AKS}`));
  else {
    if (sc.includes('executive')) add(await q(`SELECT name FROM org_members WHERE ${AKS} AND position IN ('President','Vice President')`));
    if (sc.includes('dept') && r.depts.length) add(await q(`SELECT name FROM org_members WHERE ${AKS} AND position IN ('Vice President','Team Leader','Team Member') AND division IN (${r.depts.map(() => '?').join(',')})`, ...r.depts));
    if (sc.includes('tim') && r.teams.length) add(await q(`SELECT name FROM org_members WHERE ${AKS} AND team IN (${r.teams.map(() => '?').join(',')})`, ...r.teams));
  }
  if (sc.includes('adhoc')) r.adhoc.forEach((n) => s.add(n));
  return s;
}
const parse = (x) => ({ ...x, scopes: js(x.scopes, []), teams: js(x.teams, []), depts: js(x.depts, []), adhoc: js(x.adhoc, []), pod: js(x.pod, []), putusan: js(x.putusan, []), notula: js(x.notula, {}), ambil_keputusan: !!x.ambil_keputusan });

async function view(r, user, al, hadirAll) {
  const mb = r.status === 'Direncanakan' ? await mulaiMenit(r.jenis) : 0;
  const peserta = await pesertaOf(r); const hadir = hadirAll.filter((h) => h.rapat_id === r.id);
  const isPeserta = [...al].some((n) => peserta.has(n)); const isNotulis = al.has(r.notulis); const isPemimpin = al.has(r.pemimpin);
  const kelola = user.role === 'admin' || r.created_by === user.id || isNotulis || isPemimpin; // boleh memulai dan mengakhiri rapat
  const today = todayStr(); const now = nowStr(); const aktif = kodeAktif(r); const mine = hadir.find((h) => h.user_id === user.id);
  const tidakSelesai = r.status !== 'Selesai' && r.act_date < today;
  const { kode, mulai_by, notula_by, ...rest } = r;
  return { ...rest, peserta_total: peserta.size, peserta_names: [...peserta, r.pemimpin, r.notulis].filter((n, i, a) => a.indexOf(n) === i).sort(), hadir: hadir.map((h) => ({ name: h.name, status: h.status, jam: h.scan_at.slice(11, 16) })), mine: mine ? { status: mine.status, jam: mine.scan_at.slice(11, 16) } : null,
    status_tampil: tidakSelesai ? 'Tidak Selesai' : r.status, tidak_selesai: tidakSelesai, is_peserta: isPeserta || isNotulis || isPemimpin, is_notulis: isNotulis,
    kode: kelola && aktif ? r.kode : null, kode_aktif: aktif,
    can_mulai: kelola && r.status === 'Direncanakan' && r.act_date === today && now >= bukaAt(r, mb), can_akhir: kelola && aktif, can_notula: isNotulis && r.status === 'Berlangsung' && (r.act_date === today || (!!r.notula_izin && r.act_date < today)), notula_izin: !!r.notula_izin, can_izin: user.role === 'admin' && r.status === 'Berlangsung' && !!r.mulai_at && r.act_date < today,
    can_presensi: aktif && !mine && (isPeserta || isNotulis || isPemimpin) };
}

const fails = new Map(); // percobaan kode salah per pengguna: maks. 5 per menit
function throttle(uid) { const n = Date.now(); const f = (fails.get(uid) || []).filter((t) => n - t < 60e3); if (f.length >= 5) throw new HttpError(429, 'Terlalu banyak kode salah. Coba lagi satu menit lagi.'); return f; }

module.exports = function rapatRouter({ ADMIN, idem }) {
  const r = express.Router();
  const listOf = (v, label, min, max, len = 300) => { const out = (Array.isArray(v) ? v : []).map((x) => str(x, len)).filter(Boolean); if (out.length < min) throw bad(`Isi minimal ${min} ${label}`); if (out.length > max) throw bad(`${label} maksimal ${max}`); return out; };
  const pickIn = (v, ok, label, min) => { const out = [...new Set((Array.isArray(v) ? v : []).map((x) => str(x, 150)).filter(Boolean))]; if (out.length < min) throw bad(`Pilih minimal ${min} ${label}`); for (const n of out) if (!ok.includes(n)) throw bad(`${label} "${n}" tidak ada dalam daftar`); return out; };
  async function input(b, admin) {
    const ppl = await people(); const scopes = pickIn(b.scopes, Object.keys(SCOPES), 'ruang lingkup', 1); const date = dateOnly(b.act_date, 'Tanggal', true);
    if (!admin && date < todayStr()) throw bad('Tanggal rapat tidak boleh sebelum hari ini');
    const ambil = b.ambil_keputusan === true; const durasi = Math.round(Number(b.durasi));
    if (!Number.isFinite(durasi) || durasi < 5 || durasi > 720) throw bad('Durasi harus 5 sampai 720 menit');
    const lampiran = str(b.lampiran, 500) || ''; if (lampiran && !/^https?:\/\//i.test(lampiran)) throw bad('Lampiran atau Materi harus berupa tautan (diawali http:// atau https://)');
    return { title: need(b.title, 'Judul rapat', 150), jenis: oneOf(str(b.jenis), JENIS, 'Jenis rapat'), scopes, depts: scopes.includes('dept') ? pickIn(b.depts, await depts(), 'department', 1) : [], teams: scopes.includes('tim') ? pickIn(b.teams, await teams(), 'tim', 1) : [], adhoc: scopes.includes('adhoc') ? pickIn(b.adhoc, ppl, 'peserta Adhoc', 1) : [],
      date, start: jam(b.start_time, true), durasi, format: oneOf(str(b.format), FORMAT, 'Format'), lokasi: need(b.lokasi, 'Lokasi atau tautan', 300), pemimpin: oneOf(str(b.pemimpin), ppl, 'Pemimpin rapat'), notulis: oneOf(str(b.notulis), ppl, 'Notulis'),
      pod: listOf(b.pod, 'Point of Discussion', 1, 30), ambil, putusan: ambil ? listOf(b.putusan, 'rencana putusan', 1, 30) : [], lampiran };
  }
  const load = async (id) => { const x = await q1('SELECT * FROM rapat WHERE id=?', Number(id)); if (!x) throw new HttpError(404, 'Rapat tidak ditemukan'); return parse(x); };
  const one = async (id, user) => { const x = await load(id); return view(x, user, await FR.aliases(user), await q('SELECT * FROM rapat_hadir WHERE rapat_id=?', x.id)); };

  r.get('/rapat/config', async (req, res) => res.json({ people: await people(), rp: await rpNames(), teams: await teams(), depts: await depts(), scopes: SCOPES, jenis: JENIS, format: FORMAT, late_min: LATE_MIN, kode_jam: KODE_JAM }));
  r.get('/rapat', async (req, res) => {
    const v = ['aktif', 'riwayat', 'berlangsung'].includes(req.query.view) ? req.query.view : 'aktif'; const today = todayStr();
    const where = v === 'riwayat' ? "status='Selesai' OR act_date<?" : v === 'berlangsung' ? "status='Berlangsung' AND act_date=?" : "status<>'Selesai' AND act_date>=?";
    const rows = (await q(`SELECT * FROM rapat WHERE ${where} ORDER BY act_date ${v === 'riwayat' ? 'DESC' : 'ASC'}, start_time ${v === 'riwayat' ? 'DESC' : 'ASC'}, id LIMIT 300`, ...(v === 'riwayat' ? [today] : [today]))).map(parse);
    const hadir = rows.length ? await q(`SELECT * FROM rapat_hadir WHERE rapat_id IN (${rows.map(() => '?').join(',')}) ORDER BY scan_at`, ...rows.map((x) => x.id)) : []; const al = await FR.aliases(req.user);
    let out = []; for (const x of rows) out.push(await view(x, req.user, al, hadir));
    if (v === 'berlangsung') out = out.filter((x) => x.can_presensi || x.mine);
    res.json({ rows: out });
  });
  r.post('/rapat', idem, async (req, res) => {
    const d = await input(req.body, req.user.role === 'admin'); const t = nowStr();
    const id = await tx(async () => (await run('INSERT INTO rapat(code,title,jenis,scopes,teams,depts,adhoc,act_date,start_time,durasi,format,lokasi,pemimpin,notulis,pod,ambil_keputusan,putusan,lampiran,created_by,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
      await nextCode('RPT', d.date.slice(0, 4)), d.title, d.jenis, JSON.stringify(d.scopes), JSON.stringify(d.teams), JSON.stringify(d.depts), JSON.stringify(d.adhoc), d.date, d.start, d.durasi, d.format, d.lokasi, d.pemimpin, d.notulis, JSON.stringify(d.pod), d.ambil ? 1 : 0, JSON.stringify(d.putusan), d.lampiran, req.user.id, t, t)).lastInsertRowid);
    await audit(req.user, 'TAMBAH', 'rapat', id, d.title, req.ip); res.status(201).json(await one(id, req.user));
  });
  r.put('/rapat/:id', ADMIN, async (req, res) => {
    const cur = await load(req.params.id); const d = await input(req.body, true);
    await run('UPDATE rapat SET title=?,jenis=?,scopes=?,teams=?,depts=?,adhoc=?,act_date=?,start_time=?,durasi=?,format=?,lokasi=?,pemimpin=?,notulis=?,pod=?,ambil_keputusan=?,putusan=?,lampiran=?,updated_at=? WHERE id=?',
      d.title, d.jenis, JSON.stringify(d.scopes), JSON.stringify(d.teams), JSON.stringify(d.depts), JSON.stringify(d.adhoc), d.date, d.start, d.durasi, d.format, d.lokasi, d.pemimpin, d.notulis, JSON.stringify(d.pod), d.ambil ? 1 : 0, JSON.stringify(d.putusan), d.lampiran, nowStr(), cur.id);
    await audit(req.user, 'UBAH', 'rapat', cur.id, d.title, req.ip); res.json(await one(cur.id, req.user));
  });
  r.delete('/rapat/:id', ADMIN, async (req, res) => { const cur = await load(req.params.id); await run('DELETE FROM rapat WHERE id=?', cur.id); await audit(req.user, 'HAPUS', 'rapat', cur.id, cur.title, req.ip); res.json({ ok: true }); });

  r.post('/rapat/:id/mulai', idem, async (req, res) => {
    const x = await load(req.params.id); const v = await view(x, req.user, await FR.aliases(req.user), []);
    if (!v.can_mulai) throw bad(x.status !== 'Direncanakan' ? 'Rapat sudah dimulai' : x.act_date !== todayStr() ? 'Rapat hanya dapat dimulai pada hari pelaksanaan' : nowStr() < bukaAt(x, await mulaiMenit(x.jenis)) ? `Rapat dapat dimulai mulai pukul ${bukaAt(x, await mulaiMenit(x.jenis)).slice(11, 16)} (jam patokan ${x.start_time})` : 'Hanya pembuat kartu, pemimpin rapat, atau notulis yang dapat memulai rapat');
    const kode = String(crypto.randomInt(0, 1000000)).padStart(6, '0'); const t = nowStr();
    await tx(async () => { await run("UPDATE rapat SET status='Berlangsung', kode=?, mulai_at=?, mulai_by=?, updated_at=? WHERE id=?", kode, t, req.user.id, t, x.id);
      await run('INSERT INTO rapat_hadir(rapat_id,user_id,member_no,name,scan_at,status) VALUES(?,?,?,?,?,?) ON CONFLICT DO NOTHING', x.id, req.user.id, req.user.member_no || null, req.user.name, t, statusHadir(x, t)); }); // pemulai otomatis tercatat hadir
    await audit(req.user, 'MULAI', 'rapat', x.id, x.title, req.ip); res.json(await one(x.id, req.user));
  });
  r.post('/rapat/:id/akhir', async (req, res) => {
    const x = await load(req.params.id); const v = await view(x, req.user, await FR.aliases(req.user), []); if (!v.can_akhir) throw bad('Rapat tidak sedang berlangsung atau Anda tidak berwenang mengakhirinya');
    await run('UPDATE rapat SET akhir_at=?, updated_at=? WHERE id=?', nowStr(), nowStr(), x.id); res.json(await one(x.id, req.user));
  });
  r.post('/rapat/:id/hadir', async (req, res) => {
    const f = throttle(req.user.id); const x = await load(req.params.id); const al = await FR.aliases(req.user);
    if (!kodeAktif(x)) throw bad(x.status === 'Direncanakan' ? 'Rapat belum dimulai' : 'Presensi rapat sudah ditutup');
    const v = await view(x, req.user, al, await q('SELECT * FROM rapat_hadir WHERE rapat_id=?', x.id)); if (!v.is_peserta) throw new HttpError(403, 'Anda tidak termasuk undangan rapat ini'); if (v.mine) throw bad('Anda sudah presensi');
    if (String(req.body.kode || '').trim() !== x.kode) { f.push(Date.now()); fails.set(req.user.id, f); throw bad('Kode presensi salah'); }
    const t = nowStr(); await run('INSERT INTO rapat_hadir(rapat_id,user_id,member_no,name,scan_at,status) VALUES(?,?,?,?,?,?) ON CONFLICT DO NOTHING', x.id, req.user.id, req.user.member_no || null, req.user.name, t, statusHadir(x, t));
    res.json(await one(x.id, req.user));
  });
  r.post('/rapat/:id/izin-notula', ADMIN, async (req, res) => {
    const x = await load(req.params.id); const on = req.body?.izin !== false;
    if (x.status !== 'Berlangsung' || !x.mulai_at || x.act_date >= todayStr()) throw bad('Izin notula susulan hanya untuk rapat yang sudah dimulai, belum bernotula, dan harinya sudah lewat');
    await run('UPDATE rapat SET notula_izin=?, updated_at=? WHERE id=?', on ? 1 : 0, nowStr(), x.id); await audit(req.user, on ? 'IZIN_NOTULA' : 'CABUT_IZIN_NOTULA', 'rapat', x.id, x.title, req.ip); res.json(await one(x.id, req.user));
  });
  r.post('/rapat/:id/notula', idem, async (req, res) => {
    const x = await load(req.params.id); const al = await FR.aliases(req.user);
    if (!al.has(x.notulis)) throw new HttpError(403, 'Notula hanya dapat ditulis oleh notulis rapat ini'); if (x.status === 'Selesai') throw bad('Notula sudah diisi');
    if (x.status !== 'Berlangsung') throw bad('Mulai rapat terlebih dahulu sebelum mengisi notula'); if (x.act_date !== todayStr() && !(x.notula_izin && x.act_date < todayStr())) throw bad('Notula harus diisi pada hari pelaksanaan rapat (atau minta admin mengizinkan notula susulan)');
    const b = req.body; const keputusan = x.ambil_keputusan ? x.putusan.map((p, i) => ({ putusan: p, hasil: need((b.keputusan || [])[i]?.hasil, `Hasil putusan ${i + 1}`, 1000) })) : [];
    const tl = (Array.isArray(b.tindak_lanjut) ? b.tindak_lanjut : []).map((t) => ({ tugas: str(t?.tugas, 300), pj: str(t?.pj, 150), tenggat: str(t?.tenggat, 10) })).filter((t) => t.tugas || t.pj).slice(0, 30);
    const rp = (await view(x, req.user, al, [])).peserta_names; for (const t of tl) { if (!t.tugas || !t.pj) throw bad('Setiap tindak lanjut harus punya tugas dan penanggung jawab'); if (!rp.includes(t.pj)) throw bad(`Penanggung jawab "${t.pj}" harus peserta rapat ini (sesuai ruang lingkup)`); if (t.tenggat) dateOnly(t.tenggat, 'Tenggat', false); }
    const notula = { ringkasan: need(b.ringkasan, 'Ringkasan pembahasan', 4000), keputusan, tindak_lanjut: tl, catatan: str(b.catatan, 2000) || '', foto: Array.isArray(b.foto) && b.foto[0] ? str(b.foto[0], 100) : '' }; if (notula.foto && !FILE_RE.test(notula.foto)) throw bad('Foto rapat tidak valid'); const t = nowStr();
    await run("UPDATE rapat SET status='Selesai', notula=?, notula_by=?, notula_at=?, akhir_at=COALESCE(akhir_at, ?), updated_at=? WHERE id=?", JSON.stringify(notula), req.user.id, t, t, t, x.id);
    await audit(req.user, 'NOTULA', 'rapat', x.id, x.title, req.ip); res.json(await one(x.id, req.user));
  });
  return r;
};
module.exports.LATE_MIN = LATE_MIN;
module.exports.pesertaOf = pesertaOf; module.exports.SCOPES = SCOPES; module.exports.teams = teams; module.exports.depts = depts;
