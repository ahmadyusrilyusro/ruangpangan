'use strict';
/* Formulir Internal (Routine): pengganti Google Form untuk anggota Ruang Pangan. Pembuat menentukan ruang lingkup responden (seperti Rapat), tenggat (sampai 23.59 WIB, lalu otomatis Ditutup),
   pertanyaan, dan siapa yang boleh melihat hasil. Poin (parameter frm_*): mengisi (C), kecepatan (P), tidak mengisi sampai ditutup (P, C). */
const express = require('express');
const { q, q1, run, tx, onInit, nextCode, nowStr, todayStr, audit } = require('./db');
const { HttpError, bad, str, req: need, oneOf, dateOnly } = require('./logic');
const AKSES = require('./akses');
const PO = require('./poin');
const FR = require('./foodrescue');
const RP = require('./rapat');

const TIPE = { text: 'Jawaban singkat', paragraph: 'Paragraf', single: 'Pilihan tunggal', multi: 'Pilihan ganda (boleh lebih dari satu)', scale: 'Skala 1 sampai 5', date: 'Tanggal' };
const MAX_Q = 40;

onInit(() => tx(async () => {
  await run(`CREATE TABLE IF NOT EXISTS frm_forms(id SERIAL PRIMARY KEY, code TEXT UNIQUE NOT NULL, title TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', deadline TEXT NOT NULL,
    scopes TEXT NOT NULL DEFAULT '[]', depts TEXT NOT NULL DEFAULT '[]', teams TEXT NOT NULL DEFAULT '[]', adhoc TEXT NOT NULL DEFAULT '[]', viewers TEXT NOT NULL DEFAULT '[]', questions TEXT NOT NULL DEFAULT '[]',
    status TEXT NOT NULL DEFAULT 'Dibuka', closed_at TEXT, created_by INTEGER REFERENCES users(id), created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`);
  await run('CREATE INDEX IF NOT EXISTS ix_frm_forms ON frm_forms(status, deadline)');
  await run('CREATE TABLE IF NOT EXISTS frm_fills(id SERIAL PRIMARY KEY, form_id INTEGER NOT NULL REFERENCES frm_forms(id) ON DELETE CASCADE, user_id INTEGER NOT NULL REFERENCES users(id), member_no TEXT, name TEXT NOT NULL, answers TEXT NOT NULL DEFAULT \'{}\', created_at TEXT NOT NULL, UNIQUE(form_id, user_id))');
}));

const js = (s, d) => { try { return JSON.parse(s || ''); } catch { return d; } };
const parse = (x) => ({ ...x, scopes: js(x.scopes, []), depts: js(x.depts, []), teams: js(x.teams, []), adhoc: js(x.adhoc, []), viewers: js(x.viewers, []), questions: js(x.questions, []) });
const isOpen = (x) => x.status === 'Dibuka' && x.deadline >= todayStr(); // tutup otomatis setelah tenggat 23.59 WIB
const target = (x) => RP.pesertaOf(x); // Set nama responden menurut ruang lingkup

/* pertanyaan: id stabil q1..qn, tipe, label, wajib, opsi */
function questions(v) {
  const arr = Array.isArray(v) ? v : []; if (!arr.length) throw bad('Tambahkan minimal 1 pertanyaan'); if (arr.length > MAX_Q) throw bad(`Pertanyaan maksimal ${MAX_Q}`);
  return arr.map((x, i) => {
    const type = oneOf(str(x?.type), Object.keys(TIPE), `Tipe pertanyaan ${i + 1}`); const label = need(x?.label, `Teks pertanyaan ${i + 1}`, 300);
    const options = type === 'single' || type === 'multi' ? [...new Set((Array.isArray(x.options) ? x.options : []).map((o) => str(o, 150)).filter(Boolean))] : [];
    if ((type === 'single' || type === 'multi') && (options.length < 2 || options.length > 30)) throw bad(`Pertanyaan ${i + 1}: isi 2 sampai 30 pilihan`);
    return { id: 'q' + (i + 1), type, label, required: x.required === true, options };
  });
}
function answerOf(qs, raw) {
  const a = raw && typeof raw === 'object' ? raw : {}; const out = {};
  for (const qq of qs) {
    let v = a[qq.id]; const empty = v == null || v === '' || (Array.isArray(v) && !v.length);
    if (empty) { if (qq.required) throw bad(`Pertanyaan wajib diisi: ${qq.label}`); continue; }
    if (qq.type === 'text') v = need(v, qq.label, 300); else if (qq.type === 'paragraph') v = need(v, qq.label, 3000);
    else if (qq.type === 'single') { v = str(v, 150); if (!qq.options.includes(v)) throw bad(`Pilihan tidak valid: ${qq.label}`); }
    else if (qq.type === 'multi') { v = [...new Set((Array.isArray(v) ? v : [v]).map((o) => str(o, 150)))]; if (v.some((o) => !qq.options.includes(o))) throw bad(`Pilihan tidak valid: ${qq.label}`); }
    else if (qq.type === 'scale') { v = Number(v); if (!Number.isInteger(v) || v < 1 || v > 5) throw bad(`Skala harus 1 sampai 5: ${qq.label}`); }
    else if (qq.type === 'date') v = dateOnly(v, qq.label, true);
    out[qq.id] = v;
  }
  return out;
}

module.exports = function formulirRouter({ WRITE, ADMIN, idem }) {
  const r = express.Router(); const ADD = AKSES.ADD('formulir');
  const pickIn = (v, ok, label, min) => { const out = [...new Set((Array.isArray(v) ? v : []).map((x) => str(x, 150)).filter(Boolean))]; if (out.length < min) throw bad(`Pilih minimal ${min} ${label}`); for (const n of out) if (!ok.includes(n)) throw bad(`${label} "${n}" tidak ada dalam daftar`); return out; };
  const ctx = async (user) => { const al = await FR.aliases(user); return { al, user }; };
  const match = (set, al) => [...set].find((n) => al.has(n)) || null;
  async function access(x, c) { // peran pengguna pada formulir
    const peserta = await target(x); const me = match(peserta, c.al); const admin = c.user.role === 'admin'; const creator = x.created_by === c.user.id; const viewer = x.viewers.some((n) => c.al.has(n));
    return { peserta, me, admin, creator, results: admin || creator || viewer, visible: admin || creator || viewer || !!me };
  }
  const view = async (x, c, ac) => {
    const open = isOpen(x); const fills = await q('SELECT user_id,name,created_at FROM frm_fills WHERE form_id=? ORDER BY created_at,id', x.id); const mine = fills.find((f) => f.user_id === c.user.id);
    const names = new Set(fills.map((f) => f.name)); const total = ac.peserta.size; const filled = [...ac.peserta].filter((n) => names.has(n)).length;
    return { id: x.id, code: x.code, title: x.title, description: x.description, deadline: x.deadline, status: open ? 'Dibuka' : 'Ditutup', closed_manual: x.status === 'Ditutup', scopes: x.scopes, depts: x.depts, teams: x.teams, adhoc: x.adhoc, viewers: x.viewers,
      questions: x.questions, can_fill: open && !!ac.me && !mine, filled_by_me: !!mine, filled_at: mine?.created_at || null, can_close: open && (ac.admin || ac.creator), can_delete: ac.admin, can_results: ac.results, is_creator: ac.creator, progress: { total, filled: ac.results ? filled : null }, created_by: x.created_by };
  };
  const load = async (id) => { if (!/^\d+$/.test(String(id))) throw new HttpError(404, 'Formulir tidak ditemukan'); const x = await q1('SELECT * FROM frm_forms WHERE id=?', Number(id)); if (!x) throw new HttpError(404, 'Formulir tidak ditemukan'); return parse(x); };

  r.get('/formulir/config', async (req, res) => {
    const people = await q("SELECT DISTINCT name FROM org_members WHERE status='Aktif' AND (org='Yayasan' OR (org='Ruang Pangan' AND period LIKE 'Aksanara%')) ORDER BY name"); const names = people.map((p) => p.name);
    const pres = (await q("SELECT DISTINCT name FROM org_members WHERE status='Aktif' AND position='President'")).map((p) => p.name); const ahy = names.filter((n) => /ahyarudin/i.test(n));
    res.json({ people: names, teams: await RP.teams(), depts: await RP.depts(), scopes: RP.SCOPES, tipe: TIPE, can_add: await AKSES.canAdd(req.user, 'formulir'), default_viewers: [...new Set([...pres, ...ahy])], poin: await formPoin() });
  });
  const formPoin = async () => { const p = await PO.params(); return { isi: p.frm_isi, p1: p.frm_p1, p2: p.frm_p2, p3: p.frm_p3, tidak: p.frm_tidak }; };

  r.get('/formulir', async (req, res) => {
    const closed = req.query.status === 'closed'; const c = await ctx(req.user); const out = [];
    for (const x of (await q('SELECT * FROM frm_forms ORDER BY deadline DESC, id DESC')).map(parse)) { if (isOpen(x) === closed) continue; const ac = await access(x, c); if (ac.visible) out.push(await view(x, c, ac)); }
    if (!closed) out.reverse(); res.json({ rows: out });
  });
  r.get('/formulir/:id', async (req, res) => { const x = await load(req.params.id); const c = await ctx(req.user); const ac = await access(x, c); if (!ac.visible) throw new HttpError(403, 'Formulir ini tidak ditujukan untuk Anda'); res.json(await view(x, c, ac)); });

  r.post('/formulir', ADD, idem, async (req, res) => {
    const b = req.body; const c = await ctx(req.user); const ppl = (await q("SELECT DISTINCT name FROM org_members WHERE status='Aktif' AND (org='Yayasan' OR (org='Ruang Pangan' AND period LIKE 'Aksanara%'))")).map((p) => p.name);
    const scopes = pickIn(b.scopes, Object.keys(RP.SCOPES), 'ruang lingkup', 1); const deadline = dateOnly(b.deadline, 'Tenggat pengisian', true); if (deadline < todayStr()) throw bad('Tenggat pengisian tidak boleh sebelum hari ini');
    const d = { title: need(b.title, 'Judul formulir', 150), description: str(b.description, 2000) || '', scopes, depts: scopes.includes('dept') ? pickIn(b.depts, await RP.depts(), 'department', 1) : [], teams: scopes.includes('tim') ? pickIn(b.teams, await RP.teams(), 'tim', 1) : [],
      adhoc: scopes.includes('adhoc') ? pickIn(b.adhoc, ppl, 'peserta Adhoc', 1) : [], viewers: pickIn(b.viewers || [], ppl, 'pelihat hasil', 0), questions: questions(b.questions) }; const t = nowStr();
    const id = await tx(async () => (await run('INSERT INTO frm_forms(code,title,description,deadline,scopes,depts,teams,adhoc,viewers,questions,created_by,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)', await nextCode('FRM', todayStr().slice(0, 4)), d.title, d.description, deadline,
      JSON.stringify(d.scopes), JSON.stringify(d.depts), JSON.stringify(d.teams), JSON.stringify(d.adhoc), JSON.stringify(d.viewers), JSON.stringify(d.questions), req.user.id, t, t)).lastInsertRowid);
    await audit(req.user, 'TAMBAH', 'formulir internal', id, d.title, req.ip); const x = await load(id); res.status(201).json(await view(x, c, await access(x, c)));
  });
  r.post('/formulir/:id/close', WRITE, async (req, res) => {
    const x = await load(req.params.id); const c = await ctx(req.user); const ac = await access(x, c); if (!(ac.admin || ac.creator)) throw new HttpError(403, 'Hanya pembuat atau admin yang dapat menutup formulir'); if (!isOpen(x)) throw bad('Formulir sudah ditutup');
    await run("UPDATE frm_forms SET status='Ditutup', closed_at=?, updated_at=? WHERE id=?", nowStr(), nowStr(), x.id); await audit(req.user, 'TUTUP', 'formulir internal', x.id, x.title, req.ip); await PO.sync(true).catch(() => {}); res.json(await view(await load(x.id), c, ac));
  });
  r.post('/formulir/:id/isi', WRITE, idem, async (req, res) => {
    const c = await ctx(req.user);
    await tx(async () => {
      const x = await load(req.params.id); if (!isOpen(x)) throw bad('Formulir sudah ditutup'); const ac = await access(x, c); if (!ac.me) throw new HttpError(403, 'Formulir ini tidak ditujukan untuk Anda');
      if (await q1('SELECT 1 x FROM frm_fills WHERE form_id=? AND user_id=?', x.id, req.user.id)) throw bad('Anda sudah mengisi formulir ini'); const ans = answerOf(x.questions, req.body.answers);
      await run('INSERT INTO frm_fills(form_id,user_id,member_no,name,answers,created_at) VALUES(?,?,?,?,?,?)', x.id, req.user.id, req.user.member_no || null, ac.me, JSON.stringify(ans), nowStr());
    });
    await audit(req.user, 'ISI', 'formulir internal', req.params.id, null, req.ip); await PO.sync(true).catch(() => {}); res.status(201).json({ ok: true });
  });
  r.get('/formulir/:id/hasil', async (req, res) => {
    const x = await load(req.params.id); const ac = await access(x, await ctx(req.user)); if (!ac.results) throw new HttpError(403, 'Anda tidak diberi akses melihat hasil formulir ini');
    const fills = (await q('SELECT name,answers,created_at FROM frm_fills WHERE form_id=? ORDER BY created_at,id', x.id)).map((f) => ({ name: f.name, at: f.created_at, answers: js(f.answers, {}) })); const done = new Set(fills.map((f) => f.name));
    res.json({ id: x.id, title: x.title, questions: x.questions, fills, belum: [...ac.peserta].filter((n) => !done.has(n)).sort() });
  });
  r.delete('/formulir/:id', ADMIN, async (req, res) => { const x = await load(req.params.id); await run('DELETE FROM frm_forms WHERE id=?', x.id); await audit(req.user, 'HAPUS', 'formulir internal', x.id, x.title, req.ip); await PO.sync(true).catch(() => {}); res.json({ ok: true }); });
  return r;
};

/* item kalender (bulan a..b): tenggat pengisian; hanya formulir yang boleh dilihat pengguna */
module.exports.calendar = async (a, b, user) => {
  const out = []; const c = { al: await FR.aliases(user), user };
  for (const x of (await q('SELECT * FROM frm_forms WHERE deadline>=? AND deadline<=? ORDER BY deadline,id', a, b)).map(parse)) {
    const peserta = await target(x); if (user.role !== 'admin' && x.created_by !== user.id && !x.viewers.some((n) => c.al.has(n)) && ![...peserta].some((n) => c.al.has(n))) continue;
    out.push({ type: 'routine', date: x.deadline, kind: 'Batas Pengisian Formulir', name: x.title, loc: '', coord: '', division: '', tag: isOpen(x) ? 'Dibuka' : 'Ditutup', link: '#/formulir?id=' + x.id });
  }
  return out;
};
module.exports.target = target;
