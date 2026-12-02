'use strict';
/* Penugasan Konfirmatif: seluruh anggota Aksanara aktif diminta menjawab Hadir / Tidak hadir (Tidak hadir wajib catatan) sebelum aktivitas.
   Dipakai oleh Kegiatan umum (src 'kg') dan Food Drive Distribusi (src 'fr'). */
const express = require('express');
const { q, q1, run, tx, onInit, nowStr, audit } = require('./db');
const { HttpError, bad, str, oneOf } = require('./logic');

onInit(() => tx(async () => {
  await run(`CREATE TABLE IF NOT EXISTS ag_responses(id SERIAL PRIMARY KEY, src TEXT NOT NULL, agenda_id INTEGER NOT NULL, name TEXT NOT NULL, answer TEXT NOT NULL CHECK(answer IN ('Hadir','Tidak hadir')), note TEXT NOT NULL DEFAULT '', answered_at TEXT NOT NULL, UNIQUE(src, agenda_id, name))`);
  await run('ALTER TABLE ag_responses ADD COLUMN IF NOT EXISTS first_answered_at TEXT'); // waktu jawaban pertama (tetap walau jawaban diubah): dasar urutan konfirmasi
  await run('UPDATE ag_responses SET first_answered_at=answered_at WHERE first_answered_at IS NULL');
}));

const TABLE = { kg: 'kg_activities', fr: 'fr_agendas' };
const aksanara = async () => (await q("SELECT DISTINCT name FROM org_members WHERE status='Aktif' AND org='Ruang Pangan' AND period LIKE 'Aksanara%' ORDER BY name")).map((x) => x.name);
async function aliases(user) { const set = new Set([user.name]); if (user.member_no) for (const r of await q('SELECT name FROM org_members WHERE member_no=?', user.member_no)) set.add(r.name); return set; }
/* urutan department seperti di halaman Struktur Organisasi */
const DEPT_ORDER = ['Governance & Strategy', 'Social Impact', 'Public Relation', 'Media & Creative', 'Talent Management'];
const aksanaraInfo = async () => { const seen = new Set(), out = []; for (const m of await q("SELECT name,position,division FROM org_members WHERE status='Aktif' AND org='Ruang Pangan' AND period LIKE 'Aksanara%' ORDER BY sort_no, id")) if (!seen.has(m.name)) { seen.add(m.name); out.push(m); } return out; };
/* kelompokkan nama menurut department (President dulu, lalu urutan struktur); urutan nama mengikuti struktur */
function groupByDept(names, info) {
  const want = new Set(names), by = new Map();
  for (const m of info) { if (!want.has(m.name)) continue; const k = m.position === 'President' ? 'President' : m.division || 'Lainnya'; if (!by.has(k)) by.set(k, []); by.get(k).push(m.name); }
  const rank = (k) => (k === 'President' ? -1 : DEPT_ORDER.indexOf(k) >= 0 ? DEPT_ORDER.indexOf(k) : k === 'Lainnya' ? 999 : 100);
  return [...by.entries()].sort((a, b) => rank(a[0]) - rank(b[0]) || a[0].localeCompare(b[0])).map(([dept, ns]) => ({ dept, names: ns }));
}
const myName = async (user) => { const al = await aliases(user); return (await aksanara()).find((n) => al.has(n)) || null; }; // nama pengguna di daftar Aksanara (null = bukan Aksanara)

/* tambahkan rekap jawaban ke baris aktivitas konfirmatif */
async function attach(src, rows, user) {
  const ids = rows.filter((g) => g.mode === 'konfirmatif').map((g) => g.id); if (!ids.length) return rows;
  const info = await aksanaraInfo(), all = info.map((m) => m.name), me = await myName(user);
  const rs = await q(`SELECT agenda_id,name,answer,note FROM ag_responses WHERE src=? AND agenda_id IN (${ids.map(() => '?').join(',')}) ORDER BY COALESCE(first_answered_at, answered_at), id`, src, ...ids); // urutan konfirmasi = jawaban pertama
  return rows.map((g) => { if (g.mode !== 'konfirmatif') return g; const mine = rs.filter((r) => r.agenda_id === g.id); const done = new Set(mine.map((r) => r.name));
    return { ...g, can_respond: !!me, my_response: mine.find((r) => r.name === me) || null, resp: { hadir: mine.filter((r) => r.answer === 'Hadir').map((r) => r.name), tidak: mine.filter((r) => r.answer !== 'Hadir').map((r) => ({ name: r.name, note: r.note })), belum: all.filter((n) => !done.has(n)), belum_grup: groupByDept(all.filter((n) => !done.has(n)), info) } }; });
}
/* aktivitas konfirmatif yang belum dijawab pengguna (lonceng notifikasi) */
async function pending(user) {
  const me = await myName(user); if (!me) return [];
  const kg = await q("SELECT x.id,x.grp,x.title,x.act_date FROM kg_activities x WHERE x.status='Direncanakan' AND x.mode='konfirmatif' AND NOT EXISTS(SELECT 1 FROM ag_responses r WHERE r.src='kg' AND r.agenda_id=x.id AND r.name=?) ORDER BY x.act_date", me);
  const fr = await q("SELECT g.id,g.kind,g.agenda_date act_date,p.name title FROM fr_agendas g JOIN fr_projects p ON p.id=g.project_id WHERE g.status='Direncanakan' AND g.mode='konfirmatif' AND NOT EXISTS(SELECT 1 FROM ag_responses r WHERE r.src='fr' AND r.agenda_id=g.id AND r.name=?) ORDER BY g.agenda_date", me);
  return [...kg.map((g) => ({ id: g.id, agenda_date: g.act_date, project_name: g.title, label: 'Konfirmasi kehadiran', role: 'Hadir atau tidak?', link: '#/' + g.grp })), ...fr.map((g) => ({ id: g.id, agenda_date: g.act_date, project_name: g.title, label: 'Konfirmasi kehadiran', role: 'Hadir atau tidak?', link: g.kind === 'rescue' ? '#/foodrescue' : '#/fooddrive' }))];
}

function router({ WRITE, ADMIN }) {
  const r = express.Router();
  r.post('/ag/respond', WRITE, async (req, res) => {
    const src = oneOf(str(req.body.src), ['kg', 'fr'], 'Sumber'); const answer = oneOf(str(req.body.answer), ['Hadir', 'Tidak hadir'], 'Jawaban'); const note = str(req.body.note, 500) || '';
    if (answer === 'Tidak hadir' && !note) throw bad('Isi catatan alasan tidak hadir');
    const me = await myName(req.user); if (!me) throw new HttpError(403, 'Hanya anggota Ruang Pangan (Aksanara) yang menjawab konfirmasi kehadiran');
    await tx(async () => {
      const g = await q1(`SELECT id,status,mode,${src === 'kg' ? 'act_date' : 'agenda_date'} d,start_time FROM ${TABLE[src]} WHERE id=?`, req.body.agenda_id); if (!g) throw new HttpError(404, 'Aktivitas tidak ditemukan');
      if (g.start_time && nowStr() >= `${g.d}T${g.start_time}:00`) throw bad('Konfirmasi sudah ditutup karena aktivitas telah dimulai');
      if (g.mode !== 'konfirmatif') throw bad('Aktivitas ini tidak memakai konfirmasi kehadiran'); if (g.status !== 'Direncanakan') throw bad('Aktivitas sudah dilaporkan; konfirmasi ditutup');
      const old = await q1('SELECT answer FROM ag_responses WHERE src=? AND agenda_id=? AND name=?', src, g.id, me); if (old?.answer === 'Hadir' && answer === 'Tidak hadir') throw bad('Jawaban Hadir tidak dapat diubah menjadi Tidak hadir');
      const t = nowStr(); await run('INSERT INTO ag_responses(src,agenda_id,name,answer,note,answered_at,first_answered_at) VALUES(?,?,?,?,?,?,?) ON CONFLICT(src,agenda_id,name) DO UPDATE SET answer=excluded.answer, note=excluded.note, answered_at=excluded.answered_at', src, g.id, me, answer, answer === 'Hadir' ? '' : note, t, t); // first_answered_at tidak ikut diubah
    });
    res.json({ ok: true });
  });
  /* admin menghapus jawaban konfirmasi seorang anggota (anggota dapat menjawab ulang selama konfirmasi masih dibuka) */
  r.post('/ag/respond/hapus', ADMIN, async (req, res) => {
    const src = oneOf(str(req.body.src), ['kg', 'fr'], 'Sumber'); const name = str(req.body.name, 150);
    const g = await q1(`SELECT id FROM ${TABLE[src]} WHERE id=?`, req.body.agenda_id); if (!g) throw new HttpError(404, 'Aktivitas tidak ditemukan');
    const d = await run('DELETE FROM ag_responses WHERE src=? AND agenda_id=? AND name=?', src, g.id, name); if (!d.changes) throw new HttpError(404, 'Jawaban tidak ditemukan');
    await audit(req.user, 'HAPUS', 'konfirmasi kehadiran', `${src}:${g.id}`, name, req.ip); res.json({ ok: true });
  });
  return r;
}
module.exports = { router, attach, pending, aksanaraInfo, groupByDept };
