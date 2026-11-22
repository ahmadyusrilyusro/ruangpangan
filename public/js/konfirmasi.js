import { api, esc, field, modal, toast, busy } from './core.js';

/* Jenis Penugasan: kolom selalu tampil; bila hanya satu pilihan, kolom terkunci */
export const MODE_LABEL = { langsung: 'Penugasan Langsung', konfirmatif: 'Penugasan Konfirmatif' };
export const modeField = (modes, value) => field('Jenis Penugasan', `<select class="in" id="am" ${modes.length < 2 ? 'disabled' : ''}>${modes.map((m) => `<option value="${m}" ${m === (value || modes[0]) ? 'selected' : ''}>${MODE_LABEL[m]}</option>`).join('')}</select>`, { req: 1, cls: 'full', hint: modes.length < 2 ? 'Aktivitas ini hanya memakai satu jenis penugasan.' : 'Konfirmatif: seluruh anggota Ruang Pangan (Aksanara) diminta menjawab Hadir atau Tidak hadir.' });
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
export const respButtons = (g) => (g.can_respond ? `<div class="small" style="margin:10px 0 8px">${g.my_response ? `Jawaban Anda: <b>${esc(g.my_response.answer)}</b>${g.my_response.note ? ' – ' + esc(g.my_response.note) : ''}` : '<b>Konfirmasi kehadiran Anda:</b>'}</div><div style="display:flex;gap:8px;flex-wrap:wrap"><button type="button" class="btn" style="background:#2B6B5C;color:#fff;font-weight:600;${g.my_response?.answer === 'Hadir' ? 'box-shadow:0 0 0 3px #b7dccf' : ''}" data-ans="Hadir" data-id="${g.id}">${g.my_response?.answer === 'Hadir' ? '✓ ' : ''}Hadir</button><button type="button" class="btn ${g.my_response?.answer === 'Tidak hadir' ? 'danger' : 'ghost'}" data-ans="Tidak hadir" data-id="${g.id}">Tidak hadir</button></div>` : '');
/* daftar nama per jawaban (untuk detail) */
export const respLists = (r) => `<dl class="kv"><dt>Hadir (${r.hadir.length})</dt><dd>${r.hadir.length ? esc(r.hadir.join(', ')) : '–'}</dd><dt>Tidak hadir (${r.tidak.length})</dt><dd>${r.tidak.length ? r.tidak.map((t) => `${esc(t.name)} <span class="muted">– ${esc(t.note)}</span>`).join('<br>') : '–'}</dd><dt>Belum menjawab (${r.belum.length})</dt><dd>${r.belum.length ? esc(r.belum.join(', ')) : '–'}</dd></dl>`;
/* blok ringkas di kartu */
export function respBlock(g) {
  if (g.mode !== 'konfirmatif' || !g.resp) return '';
  return `<div style="margin-top:10px;padding-top:10px;border-top:1px solid var(--line,#e5e7eb)">${progress(g.resp)}${respButtons(g)}</div>`;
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
