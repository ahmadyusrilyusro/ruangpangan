'use strict';
/* Jam patokan aktivitas (JJ:MM, WIB) dan syarat presensi sebelum membuat laporan. Modul kecil tanpa ketergantungan ke modul lain agar tidak melingkar. */
const { q, q1 } = require('./db');
const { HttpError, bad, str } = require('./logic');
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const jam = (v, required = true) => { const s = str(v, 5); if (!s) { if (required) throw bad('Isi jam patokan aktivitas (format JJ:MM)'); return null; } if (!TIME_RE.test(s)) throw bad('Jam patokan tidak valid (format JJ:MM)'); return s; };
/* pelapor wajib sudah presensi pada aktivitas itu (koordinator: sudah membuka QR). Admin dikecualikan. */
async function reportOk(user, src, actId) { // true bila boleh melapor: QR sudah dibuka (admin) / pelapor sudah presensi; aktivitas lama atau backdate dikecualikan
  const a = src === 'kg' ? await q1('SELECT start_time, act_date, created_at, lapor_tanpa_presensi FROM kg_activities WHERE id=?', Number(actId)) : await q1('SELECT start_time, agenda_date act_date, created_at, lapor_tanpa_presensi FROM fr_agendas WHERE id=?', Number(actId));
  if (a && a.lapor_tanpa_presensi) return true; // admin memberi izin lapor tanpa presensi (aktivitas yang terlewat)
  if (!a || !a.start_time || String(a.created_at).slice(0, 10) > a.act_date) return true; // aktivitas lama (tanpa jam patokan) atau dibuat backdate: laporan tanpa syarat presensi
  if (user.role === 'admin') return !!(await q1('SELECT 1 x FROM presensi_sesi WHERE src=? AND act_id=?', src, Number(actId))); // admin: cukup QR sudah dibuka
  return !!(await q1('SELECT 1 x FROM presensi_sesi s JOIN presensi_aktivitas p ON p.sesi_id=s.id WHERE s.src=? AND s.act_id=? AND p.user_id=?', src, Number(actId), user.id));
}
async function assertPresensi(user, src, actId) {
  if (!(await reportOk(user, src, actId))) throw new HttpError(400, 'Presensi dulu sebelum membuat laporan. Koordinator membuka QR di detail aktivitas (Buka QR Presensi), anggota lain memindai QR tersebut. Jika koordinator batal hadir, laporan dapat dibuat orang lain setelah presensi dan konfirmasi keikutsertaan.');
}
/* Daftar hadir laporan = orang yang berhasil presensi (QR). Berlaku bila aktivitas wajib presensi: ada jam patokan, bukan backdate, tanpa izin lapor tanpa presensi, dan bukan Memori dan Perayaan.
   Di luar itu laporan tetap isian manual. Admin boleh menambah orang di luar presensi. */
const normNama = (n) => String(n || '').toLowerCase().replace(/\s+/g, ' ').trim();
async function presensiRoster(src, actId) {
  const id = Number(actId);
  const a = src === 'kg' ? await q1('SELECT start_time, act_date, created_at, lapor_tanpa_presensi, grp FROM kg_activities WHERE id=?', id) : await q1('SELECT start_time, agenda_date act_date, created_at, lapor_tanpa_presensi, NULL AS grp FROM fr_agendas WHERE id=?', id);
  const wajib = !!a && !!a.start_time && !a.lapor_tanpa_presensi && String(a.created_at).slice(0, 10) <= a.act_date && a.grp !== 'event_memori';
  if (!wajib) return { wajib: false, rows: [], names: [] };
  const rows = await q('SELECT p.name,p.member_no,p.status,p.scan_at FROM presensi_sesi s JOIN presensi_aktivitas p ON p.sesi_id=s.id WHERE s.src=? AND s.act_id=? ORDER BY p.scan_at,p.id', src, id);
  const nm = new Map(); // member_no → nama di Struktur Organisasi (Aksanara aktif diutamakan), agar sama dengan nama penugasan
  for (const o of await q('SELECT member_no,name,org,period,status FROM org_members WHERE member_no IS NOT NULL')) { const pri = o.org === 'Ruang Pangan' && String(o.period || '').startsWith('Aksanara') && o.status === 'Aktif' ? 2 : o.status === 'Aktif' ? 1 : 0; const c = nm.get(o.member_no); if (!c || pri > c.pri) nm.set(o.member_no, { name: o.name, pri }); }
  const out = rows.map((r) => ({ name: (r.member_no && nm.get(r.member_no)?.name) || r.name, status: r.status, jam: r.scan_at.slice(11, 16) }));
  return { wajib: true, rows: out, names: [...new Set(out.map((x) => x.name))] };
}
/* nama hadir untuk laporan non-admin pada aktivitas wajib presensi; nama kiriman klien di luar presensi ditolak */
function hadirPresensi(ros, kirim) {
  const set = new Set(ros.names.map(normNama)); const luar = (Array.isArray(kirim) ? kirim : []).map((n) => String(n || '')).filter((n) => n && !set.has(normNama(n)));
  if (luar.length) throw bad(`Peserta di luar presensi tidak dapat ditambahkan: ${luar.join(', ')}. Hanya admin yang dapat menambahkan peserta yang tidak presensi.`);
  if (!ros.names.length) throw bad('Belum ada peserta yang tercatat presensi pada aktivitas ini.');
  return ros.names;
}
const openBefore = () => Number(process.env.QR_OPEN_MENIT) || 30; // QR presensi baru dapat dibuka 30 menit sebelum jam patokan (QR_OPEN_MENIT hanya untuk tes)
const opensAt = (start, menit) => { const [h, m] = start.split(':').map(Number); const t = Math.max(0, h * 60 + m - (Number.isInteger(menit) ? menit : openBefore())); return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`; };
module.exports = { jam, assertPresensi, reportOk, opensAt, TIME_RE, presensiRoster, hadirPresensi };
