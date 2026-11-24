'use strict';
/* Penilaian Innovative (perspective I): subjektif, diisi per kuartal oleh atasan.
   Penilai: Vice President departemen yang sama dan President menilai Team Member dan Team Leader; perwakilan Yayasan (hanya satu orang per penilaian)
   menilai Vice President dan President. Nilai tiap variabel langsung angka Fibonacci (0, 1, 2, 3, 5, 8); belum dinilai = 3 per variabel (dipakai saat skor dihitung). */
const express = require('express');
const { q, q1, run, tx, onInit, nowStr, audit } = require('./db');
const { HttpError, bad, str } = require('./logic');
const { aliases } = require('./foodrescue');
const { quarterList } = require('./impacts');

const VARS = [['diskusi', 'Aktif Berdiskusi'], ['inisiatif', 'Inisiatif dan Adaptif'], ['kreatif', 'Kreatif dan Solutif'], ['empati', 'Empati'], ['terbuka', 'Terbuka terhadap Masukan']];
const SKALA = [0, 1, 2, 3, 5, 8];
const DEFAULT = 3; // bila belum dinilai
const YAYASAN = ['Ahyarudin', 'Ahmad Yusril']; // perwakilan Yayasan penilai VP dan President (salah satu saja)
const norm = (n) => String(n || '').toLowerCase().replace(/\s+/g, ' ').trim();

onInit(() => tx(async () => {
  await run(`CREATE TABLE IF NOT EXISTS impacts_innovative(id SERIAL PRIMARY KEY, kuartal TEXT NOT NULL, assessee TEXT NOT NULL, assessee_no TEXT, penilai_id INTEGER NOT NULL REFERENCES users(id), penilai_name TEXT NOT NULL,
    v_diskusi INTEGER NOT NULL, v_inisiatif INTEGER NOT NULL, v_kreatif INTEGER NOT NULL, v_empati INTEGER NOT NULL, v_terbuka INTEGER NOT NULL, catatan TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL, updated_at TEXT NOT NULL, UNIQUE(kuartal, assessee))`);
}));

async function aksanara() { const seen = new Set(), out = []; for (const m of await q("SELECT name,member_no,position,division,team FROM org_members WHERE status='Aktif' AND org='Ruang Pangan' AND period LIKE 'Aksanara%' ORDER BY sort_no, id")) if (!seen.has(m.name)) { seen.add(m.name); out.push(m); } return out; }
/* siapa saja yang boleh dinilai oleh pengguna ini */
async function scope(user) {
  const rows = await aksanara();
  if (user.role === 'admin') return { all: true, rows, role: 'Administrator' };
  const al = await aliases(user); const alN = new Set([...al].map(norm));
  const RANK = { President: 4, 'Vice President': 3, 'Team Leader': 2, 'Team Member': 1 };
  const self = (r) => al.has(r.name) || (user.member_no && r.member_no === user.member_no);
  const me = rows.filter(self).sort((a, b) => (RANK[b.position] || 0) - (RANK[a.position] || 0))[0]; // jabatan tertinggi yang dimiliki pengguna
  const yayasan = YAYASAN.some((n) => alN.has(norm(n)));
  const ok = (a) => !self(a) && (['Team Member', 'Team Leader'].includes(a.position) ? !!me && (me.position === 'President' || (me.position === 'Vice President' && me.division === a.division)) : ['Vice President', 'President'].includes(a.position) ? yayasan : false);
  return { all: false, rows: rows.filter(ok), role: yayasan ? 'Perwakilan Yayasan' : me?.position || '' };
}

module.exports = function innovativeRouter() {
  const r = express.Router();
  const kuartalOf = (v) => { const list = quarterList(); const k = str(v); return list.includes(k) ? k : list[0]; };
  r.get('/impacts/penilaian', async (req, res) => {
    if (req.user.role === 'alumni') throw new HttpError(403, 'Tidak tersedia untuk kewenangan Alumni');
    const kuartal = kuartalOf(req.query.kuartal); const sc = await scope(req.user);
    const saved = new Map((await q('SELECT * FROM impacts_innovative WHERE kuartal=?', kuartal)).map((x) => [x.assessee, x]));
    const rows = sc.rows.map((a) => { const s = saved.get(a.name); const mine = !!s && (s.penilai_id === req.user.id || req.user.role === 'admin');
      return { name: a.name, member_no: a.member_no, position: a.position, division: a.division || '', team: a.team || '', dinilai: !!s, penilai: s?.penilai_name || null, bisa_ubah: !s || mine,
        nilai: s ? Object.fromEntries(VARS.map(([k]) => [k, s['v_' + k]])) : null, catatan: s?.catatan || '' }; });
    res.json({ kuartal, kuartal_list: quarterList(), can_assess: sc.rows.length > 0, peran: sc.role, vars: VARS.map(([key, label]) => ({ key, label })), skala: SKALA, default: DEFAULT, rows });
  });
  r.put('/impacts/penilaian', async (req, res) => {
    if (req.user.role === 'alumni') throw new HttpError(403, 'Tidak tersedia untuk kewenangan Alumni');
    const kuartal = kuartalOf(req.body.kuartal); if (str(req.body.kuartal) !== kuartal) throw bad('Kuartal tidak valid');
    const sc = await scope(req.user); const a = sc.rows.find((x) => x.name === str(req.body.name, 150)); if (!a) throw new HttpError(403, 'Anda tidak berwenang menilai anggota ini');
    const n = req.body.nilai || {}; const v = {};
    for (const [k, label] of VARS) { const x = Number(n[k]); if (n[k] === '' || n[k] == null || !SKALA.includes(x)) throw bad(`Nilai "${label}" harus salah satu dari ${SKALA.join(', ')}`); v[k] = x; }
    const catatan = str(req.body.catatan, 1000) || ''; const t = nowStr();
    await tx(async () => {
      const cur = await q1('SELECT * FROM impacts_innovative WHERE kuartal=? AND assessee=?', kuartal, a.name);
      if (cur && cur.penilai_id !== req.user.id && req.user.role !== 'admin') throw new HttpError(403, `Anggota ini sudah dinilai oleh ${cur.penilai_name} pada kuartal ${kuartal}`);
      if (cur) await run('UPDATE impacts_innovative SET v_diskusi=?,v_inisiatif=?,v_kreatif=?,v_empati=?,v_terbuka=?,catatan=?,updated_at=? WHERE id=?', v.diskusi, v.inisiatif, v.kreatif, v.empati, v.terbuka, catatan, t, cur.id);
      else await run('INSERT INTO impacts_innovative(kuartal,assessee,assessee_no,penilai_id,penilai_name,v_diskusi,v_inisiatif,v_kreatif,v_empati,v_terbuka,catatan,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)', kuartal, a.name, a.member_no || null, req.user.id, req.user.name, v.diskusi, v.inisiatif, v.kreatif, v.empati, v.terbuka, catatan, t, t);
    });
    await audit(req.user, 'PENILAIAN_INNOVATIVE', 'papan impacts', `${kuartal} · ${a.name}`, v, req.ip); res.json({ ok: true });
  });
  return r;
};
module.exports.VARS = VARS; module.exports.SKALA = SKALA; module.exports.DEFAULT = DEFAULT;
