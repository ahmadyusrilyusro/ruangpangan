'use strict';
/* Registri Nomor Anggota (HDLRP….) — nomor ID bersifat "given": berasal dari daftar resmi, tidak diisi/diubah sendiri oleh anggota.
   Nama pengguna dicocokkan ke registri secara berurutan: (1) sama persis setelah normalisasi, (2) singkatan/awalan (mis. "M." = Muhammad,
   "Aprizal Anugrah P." = Aprizal Anugrah Pratama), (3) selisih ejaan kecil. Hanya hasil TUNGGAL yang dipakai; sisanya dibiarkan kosong
   agar admin menetapkannya manual di Pengaturan > Pengguna. */
const { onInit, q, run } = require('./db');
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

onInit(async () => {
  await run('CREATE TABLE IF NOT EXISTS member_registry(member_no TEXT PRIMARY KEY, name TEXT NOT NULL)');
  await run('ALTER TABLE users ADD COLUMN IF NOT EXISTS member_no TEXT');
  await run('CREATE UNIQUE INDEX IF NOT EXISTS ux_users_member_no ON users(member_no) WHERE member_no IS NOT NULL');
  for (const r of REGISTRY) await run('INSERT INTO member_registry(member_no,name) VALUES(?,?) ON CONFLICT(member_no) DO UPDATE SET name=excluded.name', r.id, r.name);
  const taken = new Set((await q('SELECT member_no FROM users WHERE member_no IS NOT NULL')).map((x) => x.member_no));
  for (const u of await q("SELECT id,name FROM users WHERE member_no IS NULL AND username<>'admin' ORDER BY id")) {
    const m = matchName(u.name); if (!m || taken.has(m.id)) continue;
    taken.add(m.id); await run('UPDATE users SET member_no=? WHERE id=?', m.id, u.id);
  }
  /* struktur organisasi ↔ akun: foto profil ditautkan lewat Nomor ID (bukan hanya kesamaan nama, karena nama di profil dapat diperbarui) */
  await run('ALTER TABLE org_members ADD COLUMN IF NOT EXISTS member_no TEXT');
  for (const o of await q('SELECT id,name FROM org_members WHERE member_no IS NULL')) { const m = matchName(o.name); if (m) await run('UPDATE org_members SET member_no=? WHERE id=?', m.id, o.id); }
});
module.exports = { matchName, norm, REGISTRY, FORMAT: /^HDLRP\d{4}$/, KP: ['Perdana', 'Bhavana', 'Naladhipa', 'Mahavira', 'Ghamakarta', 'Saivara', 'Aksanara'] };
