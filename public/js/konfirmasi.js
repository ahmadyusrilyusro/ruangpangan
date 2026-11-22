import { api, esc, field, modal, toast, busy } from './core.js';

/* Jenis Penugasan: kolom selalu tampil; bila hanya satu pilihan, kolom terkunci */
export const MODE_LABEL = { langsung: 'Penugasan Langsung', konfirmatif: 'Penugasan Konfirmatif' };
export const modeField = (modes, value) => field('Jenis Penugasan', `<select class="in" id="am" ${modes.length < 2 ? 'disabled' : ''}>${modes.map((m) => `<option value="${m}" ${m === (value || modes[0]) ? 'selected' : ''}>${MODE_LABEL[m]}</option>`).join('')}</select>`, { req: 1, cls: 'full', hint: modes.length < 2 ? 'Aktivitas ini hanya memakai satu jenis penugasan.' : 'Konfirmatif: seluruh anggota Ruang Pangan (Aksanara) diminta menjawab Hadir atau Tidak hadir.' });
export const modeBadge = (g) => `<span class="badge ${g.mode === 'konfirmatif' ? 'b-gold' : 'b-ok'}">${MODE_LABEL[g.mode] || MODE_LABEL.langsung}</span>`;

/* blok konfirmasi di kartu aktivitas: jawaban saya, tombol, dan rekap */
export function respBlock(g) {
  if (g.mode !== 'konfirmatif' || !g.resp) return '';
  const my = g.my_response; const r = g.resp;
  return `<div class="small" style="margin-top:10px;padding-top:10px;border-top:1px solid var(--line,#e5e7eb)" data-resp="${g.id}">
    ${g.can_respond ? `<div style="margin-bottom:8px">${my ? `Jawaban Anda: <b>${esc(my.answer)}</b>${my.note ? ' – ' + esc(my.note) : ''}` : '<b>Konfirmasi kehadiran Anda:</b>'}</div><div style="display:flex;gap:8px;flex-wrap:wrap"><button type="button" class="btn ${my?.answer === 'Hadir' ? '' : 'ghost'}" data-ans="Hadir" data-id="${g.id}">Hadir</button><button type="button" class="btn ${my?.answer === 'Tidak hadir' ? 'danger' : 'ghost'}" data-ans="Tidak hadir" data-id="${g.id}">Tidak hadir</button></div>` : ''}
    <div class="muted" style="margin-top:8px">Hadir ${r.hadir.length} · Tidak hadir ${r.tidak.length} · Belum menjawab ${r.belum.length}</div>
    ${r.tidak.length ? `<div class="muted">Tidak hadir: ${esc(r.tidak.map((t) => `${t.name} (${t.note})`).join('; '))}</div>` : ''}${r.belum.length ? `<div class="muted">Belum: ${esc(r.belum.join(', '))}</div>` : ''}</div>`;
}
/* tangani klik tombol Hadir / Tidak hadir; true bila klik ditangani */
export async function handleRespond(e, src, reload) {
  const b = e.target.closest('[data-ans]'); if (!b) return false;
  const id = b.dataset.id, answer = b.dataset.ans;
  const send = async (note) => { try { await api('/ag/respond', { method: 'POST', body: { src, agenda_id: id, answer, note } }); toast('Jawaban tersimpan'); reload(); return true; } catch (x) { toast(x.message, 'error'); return false; } };
  if (answer === 'Hadir') { await send(''); return true; }
  const m = modal('Tidak hadir', `<div class="alert err" id="re" hidden></div>${field('Catatan (alasan tidak hadir)', '<textarea class="in" id="rn" rows="3" maxlength="500"></textarea>', { req: 1 })}`, { footer: '<button class="btn ghost" data-close>Batal</button><button class="btn" id="rs">Kirim</button>' });
  m.el.querySelector('#rs').onclick = (ev) => busy(ev.target, async () => { const n = m.el.querySelector('#rn').value.trim(); if (!n) { const er = m.el.querySelector('#re'); er.hidden = false; er.textContent = 'Isi catatan alasan tidak hadir'; return; } if (await send(n)) m.close(); });
  return true;
}
