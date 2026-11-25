import { api, esc, field, modal, toast, busy, jakartaNow, can, confirmBox } from './core.js';

/* status aktivitas dari tanggalnya: sebelum hari H = Rencana; hari H (dan setelahnya hingga dilaporkan) = Berlangsung; sudah dilaporkan = Selesai */
export const statusOf = (date, selesai = false) => (selesai ? 'Selesai' : date > jakartaNow().date ? 'Rencana' : 'Berlangsung');
export const statusBadge = (date, selesai = false) => { const st = statusOf(date, selesai); return `<span class="badge ${st === 'Selesai' ? 'b-ok' : st === 'Berlangsung' ? 'b-gold' : 'b-gray'}">${st}</span>`; };

/* Jenis Penugasan: kolom selalu tampil; bila hanya satu pilihan, kolom terkunci */
export const MODE_LABEL = { langsung: 'Penugasan Langsung', konfirmatif: 'Penugasan Konfirmatif' };
export const modeField = (modes, value) => field('Jenis Penugasan', `<select class="in" id="am" ${modes.length < 2 ? 'disabled' : ''}>${modes.map((m) => `<option value="${m}" ${m === (value || modes[0]) ? 'selected' : ''}>${MODE_LABEL[m]}</option>`).join('')}</select>`, { req: 1, cls: 'full', hint: modes.length < 2 ? 'Aktivitas ini hanya memakai satu jenis penugasan.' : 'Langsung: hanya yang ditugaskan. Konfirmatif: seluruh anggota Ruang Pangan (Aksanara) diharapkan hadir dan diminta menjawab Hadir atau Tidak hadir; yang tidak hadir mendapat poin minus.' });
export const modeBadge = (g) => `<span class="badge ${g.mode === 'konfirmatif' ? 'b-gold' : 'b-ok'}">${MODE_LABEL[g.mode] || MODE_LABEL.langsung}</span>`;

/* satu progress bar untuk tiga informasi: hadir (hijau), tidak hadir (merah), belum menjawab (abu-abu) */
export function progress(r) {
  const n = r.hadir.length + r.tidak.length + r.belum.length || 1; const pc = (x) => Math.round((x / n) * 100);
  const seg = (x, c, l) => (x ? `<span style="width:${(x / n) * 100}%;background:${c}" title="${l}: ${x}"></span>` : '');
  const leg = (c, l, x) => `<span style="display:inline-flex;align-items:center;gap:5px"><i style="width:10px;height:10px;border-radius:50%;background:${c};display:inline-block"></i>${l} <b>${pc(x)}%</b> (${x})</span>`;
  return `<div role="img" aria-label="Hadir ${pc(r.hadir.length)}%, tidak hadir ${pc(r.tidak.length)}%, belum menjawab ${pc(r.belum.length)}%"><div style="display:flex;height:12px;border-radius:99px;overflow:hidden;background:#e5e7eb">${seg(r.hadir.length, '#2B6B5C', 'Hadir')}${seg(r.tidak.length, '#d64545', 'Tidak hadir')}${seg(r.belum.length, '#b8bec6', 'Belum menjawab')}</div>
    <div class="small" style="display:flex;gap:6px 14px;flex-wrap:wrap;margin-top:6px">${leg('#2B6B5C', 'Hadir', r.hadir.length)}${leg('#d64545', 'Tidak hadir', r.tidak.length)}${leg('#b8bec6', 'Belum menjawab', r.belum.length)}</div></div>`;
}
/* tombol jawaban: Hadir selalu hijau penuh (mengajak hadir) */
export const respButtons = (g) => {
  if (!g.can_respond) return ''; const my = g.my_response;
  if (my?.answer === 'Hadir') return '<div class="small" style="margin:10px 0 0"><span class="badge b-ok">✓ Anda menjawab Hadir</span></div>'; // Hadir terkunci: tidak bisa diubah ke Tidak hadir
  const hadir = `<button type="button" class="btn" style="background:#2B6B5C;color:#fff;font-weight:600" data-ans="Hadir" data-id="${g.id}">Hadir</button>`;
  return `<div class="small" style="margin:10px 0 8px">${my ? `Jawaban Anda: <b>Tidak hadir</b>${my.note ? ' – ' + esc(my.note) : ''}. Berubah pikiran? Anda masih bisa memilih Hadir.` : '<b>Konfirmasi kehadiran Anda:</b>'}</div><div style="display:flex;gap:8px;flex-wrap:wrap">${hadir}${my ? '' : `<button type="button" class="btn ghost" data-ans="Tidak hadir" data-id="${g.id}">Tidak hadir</button>`}</div>${my ? '' : '<div class="small muted" style="margin-top:6px">Setelah memilih Hadir, jawaban tidak dapat diubah.</div>'}`;
};
/* daftar nama per jawaban (untuk detail): menurun dengan nomor; hadir dan tidak hadir menurut urutan konfirmasi; belum menjawab per department menurut urutan struktur */
const ol = (items) => `<ol class="rl-ol">${items.map((x) => `<li>${x}</li>`).join('')}</ol>`;
export const respLists = (r) => {
  const grup = r.belum_grup || (r.belum.length ? [{ dept: '', names: r.belum }] : []);
  return `<div class="rl"><div class="rl-h">Hadir (${r.hadir.length})</div>${r.hadir.length ? ol(r.hadir.map(esc)) : '<div class="muted">–</div>'}
    <div class="rl-h">Tidak hadir (${r.tidak.length})</div>${r.tidak.length ? ol(r.tidak.map((t) => `${esc(t.name)}${t.note ? ` <span class="muted">– ${esc(t.note)}</span>` : ''}`)) : '<div class="muted">–</div>'}
    <div class="rl-h">Belum menjawab (${r.belum.length})</div>${grup.length ? grup.map((g) => `${g.dept ? `<div class="rl-d">${esc(g.dept)}</div>` : ''}${ol(g.names.map(esc))}`).join('') : '<div class="muted">–</div>'}</div>`;
};
/* blok ringkas di kartu */
const respCache = new Map();
export function respBlock(g) {
  if (g.mode !== 'konfirmatif' || !g.resp) return '';
  respCache.set(String(g.id), g.resp);
  return `<div style="margin-top:10px;padding-top:10px;border-top:1px solid var(--line,#e5e7eb)">${progress(g.resp)}${respButtons(g)}${can('admin') ? `<button type="button" class="btn ghost" style="margin-top:8px" data-manage="${g.id}">Kelola jawaban</button>` : ''}</div>`;
}
/* tangani klik tombol Hadir / Tidak hadir; true bila klik ditangani */
/* admin: lihat dan hapus jawaban konfirmasi per anggota */
function manage(id, src, reload) {
  const r = respCache.get(String(id)); if (!r) return;
  const rows = [...r.hadir.map((n) => ({ name: n, ans: 'Hadir', note: '' })), ...r.tidak.map((t) => ({ name: t.name, ans: 'Tidak hadir', note: t.note }))];
  const m = modal('Kelola jawaban konfirmasi', rows.length ? `<div class="small muted" style="margin-bottom:8px">Menghapus jawaban membuat anggota tersebut kembali berstatus belum menjawab dan dapat menjawab ulang.</div>${rows.map((x, i) => `<div style="display:flex;gap:8px;align-items:center;padding:6px 0;border-bottom:1px solid var(--border)"><div style="flex:1"><b>${esc(x.name)}</b> <span class="badge ${x.ans === 'Hadir' ? 'b-ok' : 'b-err'}">${x.ans}</span>${x.note ? `<div class="small muted">${esc(x.note)}</div>` : ''}</div><button class="btn ghost" data-del="${i}">Hapus</button></div>`).join('')}` : '<p class="muted">Belum ada jawaban.</p>', { size: 'sm' });
  m.el.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-del]'); if (!b) return; const x = rows[+b.dataset.del];
    if (!(await confirmBox({ title: 'Hapus jawaban?', message: `Jawaban <b>${esc(x.ans)}</b> milik <b>${esc(x.name)}</b> akan dihapus.`, confirmText: 'Hapus', danger: true }))) return;
    try { await api('/ag/respond/hapus', { method: 'POST', body: { src, agenda_id: id, name: x.name } }); toast('Jawaban dihapus'); m.close(); reload(); } catch (er) { toast(er.message, 'error'); }
  });
}
export async function handleRespond(e, src, reload) {
  const mg = e.target.closest('[data-manage]'); if (mg) { manage(mg.dataset.manage, src, reload); return true; }
  const b = e.target.closest('[data-ans]'); if (!b) return false;
  const id = b.dataset.id, answer = b.dataset.ans;
  const send = async (note) => { try { await api('/ag/respond', { method: 'POST', body: { src, agenda_id: id, answer, note } }); toast('Jawaban tersimpan'); reload(); return true; } catch (x) { toast(x.message, 'error'); return false; } };
  if (answer === 'Hadir') { await send(''); return true; }
  const m = modal('Tidak hadir', `<div class="alert err" id="re" hidden></div>${field('Catatan (alasan tidak hadir)', '<textarea class="in" id="rn" rows="3" maxlength="500"></textarea>', { req: 1 })}`, { footer: '<button class="btn ghost" data-close>Batal</button><button class="btn" id="rs">Kirim</button>' });
  m.el.querySelector('#rs').onclick = (ev) => busy(ev.target, async () => { const n = m.el.querySelector('#rn').value.trim(); if (!n) { const er = m.el.querySelector('#re'); er.hidden = false; er.textContent = 'Isi catatan alasan tidak hadir'; return; } if (await send(n)) m.close(); });
  return true;
}
