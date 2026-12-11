import { agCard, agGrid } from './agcard.js';
import { api, esc, icon, field, modal, toast, busy, uuid, jakartaNow, confirmBox } from './core.js';
import { multiPick } from './foodrescue.js';

/* Formulir Internal (Routine): buat formulir, isi sebelum tenggat, lihat hasil (pembuat, admin, dan pelihat yang dipilih) */
const HARI = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'], BLN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
const tgl = (v) => { const d = new Date(v + 'T00:00:00Z'); return `${HARI[d.getUTCDay()]}, ${d.getUTCDate()} ${BLN[d.getUTCMonth()]} ${d.getUTCFullYear()}`; };
const kv = (rows) => `<dl class="kv">${rows.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${v == null || v === '' ? '–' : v}</dd>`).join('')}</dl>`;
const STB = { Dibuka: 'b-warn', Ditutup: 'b-gray' };
const badge = (f) => `<span class="badge ${STB[f.status] || 'b-gray'}">${esc(f.status)}</span>`;
const scopeText = (f, SC) => f.scopes.map((s) => (s === 'tim' && f.teams.length ? `Tim (${f.teams.join(', ')})` : s === 'dept' && f.depts.length ? `Dept (${f.depts.join(', ')})` : s === 'adhoc' ? `Adhoc (${f.adhoc.length} orang)` : SC[s] || s)).join(', ');
const val = (v) => (Array.isArray(v) ? v.join(', ') : v == null ? '' : String(v));

/* ---------- pembuat pertanyaan ---------- */
function builder(el, tipe) {
  const qs = [{ type: 'text', label: '', required: false, options: [] }];
  const paint = () => {
    el.innerHTML = `${qs.map((x, i) => `<div class="card" style="padding:10px;margin-bottom:8px" data-q="${i}"><div style="display:flex;gap:6px;margin-bottom:6px"><input class="in" data-f="label" maxlength="300" placeholder="Pertanyaan ${i + 1}" value="${esc(x.label)}" style="flex:1"><select class="in" data-f="type" style="max-width:230px">${Object.entries(tipe).map(([k, l]) => `<option value="${k}" ${x.type === k ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>${qs.length > 1 ? `<button type="button" class="ib" data-x="${i}" aria-label="Hapus pertanyaan">${icon('x')}</button>` : ''}</div>
      ${x.type === 'single' || x.type === 'multi' ? `<textarea class="in" data-f="options" rows="3" placeholder="Satu pilihan per baris (minimal 2)">${esc(x.options.join('\n'))}</textarea>` : ''}
      <label class="small" style="display:flex;gap:6px;align-items:center;margin-top:6px"><input type="checkbox" data-f="required" ${x.required ? 'checked' : ''}> Wajib diisi</label></div>`).join('')}<button type="button" class="btn ghost" data-add>${icon('plus')} Tambah pertanyaan</button>`;
  };
  el.oninput = (e) => { const b = e.target.closest('[data-q]'); if (!b) return; const x = qs[+b.dataset.q], f = e.target.dataset.f; if (f === 'label') x.label = e.target.value; else if (f === 'options') x.options = e.target.value.split('\n'); };
  el.onchange = (e) => { const b = e.target.closest('[data-q]'); if (!b) return; const x = qs[+b.dataset.q], f = e.target.dataset.f; if (f === 'type') { x.type = e.target.value; paint(); } else if (f === 'required') x.required = e.target.checked; };
  el.onclick = (e) => { const d = e.target.closest('[data-x]'); if (d) { qs.splice(+d.dataset.x, 1); paint(); } else if (e.target.closest('[data-add]') && qs.length < 40) { qs.push({ type: 'text', label: '', required: false, options: [] }); paint(); } };
  paint(); return { get: () => qs.map((x) => ({ ...x, label: x.label.trim(), options: x.options.map((o) => o.trim()).filter(Boolean) })) };
}

function formBuat(cfg, done) {
  const key = uuid(); const sel = new Set(['ruangpangan']);
  const m = modal('Buat Formulir', `<div class="alert err" id="fe" hidden></div><div class="fgrid">
    ${field('Ruang Lingkup Responden', `<div id="fs" style="display:flex;flex-wrap:wrap;gap:6px 16px">${Object.entries(cfg.scopes).map(([k, l]) => `<label style="display:flex;gap:6px;align-items:center"><input type="checkbox" value="${k}" ${sel.has(k) ? 'checked' : ''}> ${esc(l)}</label>`).join('')}</div>`, { req: 1, cls: 'full' })}
    <div class="full" id="fdep" hidden>${field('Pilih Department', '<div id="fdepp"></div>', { req: 1 })}</div><div class="full" id="ftim" hidden>${field('Pilih Tim', '<div id="ftimp"></div>', { req: 1 })}</div><div class="full" id="fad" hidden>${field('Peserta Adhoc', '<div id="fadp"></div>', { req: 1 })}</div>
    ${field('Judul Formulir', '<input class="in" id="ft" maxlength="150" placeholder="Contoh: Ekspektasi di Ruang Pangan Catalyst">', { req: 1, cls: 'full' })}
    ${field('Deskripsi', '<textarea class="in" id="fd" rows="3" maxlength="2000" placeholder="Tujuan dan petunjuk pengisian"></textarea>', { cls: 'full' })}
    ${field('Tenggat Pengisian', `<input class="in" type="date" id="fl" value="${esc(jakartaNow().date)}">`, { req: 1, hint: 'Sampai pukul 23.59 WIB, lalu formulir otomatis ditutup.' })}
    ${field('Yang Dapat Melihat Hasil', '<div id="fvp"></div>', { cls: 'full', hint: 'Pembuat dan admin selalu dapat melihat. Bawaan: President dan Ahyarudin.' })}
    ${field('Pertanyaan', '<div id="fq"></div>', { req: 1, cls: 'full' })}</div>`, { size: 'wide', footer: '<button class="btn ghost" data-close>Batal</button><button class="btn" id="fsv">Simpan Formulir</button>' });
  const $ = (s) => m.el.querySelector(s);
  const dp = multiPick($('#fdepp'), { list: cfg.depts, values: [], label: 'Department', addText: 'Tambah department', placeholder: 'Pilih department' });
  const tp = multiPick($('#ftimp'), { list: cfg.teams, values: [], label: 'Tim', addText: 'Tambah tim', placeholder: 'Pilih tim' });
  const ap = multiPick($('#fadp'), { list: cfg.people, values: [], label: 'Peserta', addText: 'Tambah peserta', placeholder: 'Ketik atau pilih nama' });
  const vp = multiPick($('#fvp'), { list: cfg.people, values: cfg.default_viewers, label: 'Pelihat', addText: 'Tambah pelihat hasil', placeholder: 'Ketik atau pilih nama' }); const qb = builder($('#fq'), cfg.tipe);
  const sync = () => { const v = [...m.el.querySelectorAll('#fs input:checked')].map((i) => i.value); $('#fdep').hidden = !v.includes('dept'); $('#ftim').hidden = !v.includes('tim'); $('#fad').hidden = !v.includes('adhoc'); return v; }; m.el.addEventListener('change', sync); sync();
  $('#fsv').onclick = (e) => busy(e.target, async () => {
    const er = $('#fe'); er.hidden = true;
    try { await api('/formulir', { method: 'POST', key, body: { scopes: sync(), depts: dp.get(), teams: tp.get(), adhoc: ap.get(), title: $('#ft').value, description: $('#fd').value, deadline: $('#fl').value, viewers: vp.get(), questions: qb.get() } }); toast('Formulir dibuat'); m.close(); done(); }
    catch (x) { er.textContent = x.message; er.hidden = false; er.scrollIntoView({ block: 'nearest' }); }
  });
}

/* ---------- mengisi ---------- */
function formIsi(f, done) {
  const key = uuid();
  const inp = (q) => { const n = `a_${q.id}`; const w = (h) => `<div class="full" data-qid="${q.id}">${field(q.label, h, { req: q.required, cls: '' })}</div>`;
    if (q.type === 'text') return w(`<input class="in" name="${n}" maxlength="300">`); if (q.type === 'paragraph') return w(`<textarea class="in" name="${n}" rows="4" maxlength="3000"></textarea>`); if (q.type === 'date') return w(`<input class="in" type="date" name="${n}">`);
    if (q.type === 'scale') return w(`<div style="display:flex;gap:14px">${[1, 2, 3, 4, 5].map((i) => `<label style="display:flex;gap:4px;align-items:center"><input type="radio" name="${n}" value="${i}"> ${i}</label>`).join('')}</div><div class="hint">1 = paling rendah, 5 = paling tinggi</div>`);
    return w(q.options.map((o) => `<label style="display:flex;gap:6px;align-items:center;margin-bottom:4px"><input type="${q.type === 'multi' ? 'checkbox' : 'radio'}" name="${n}" value="${esc(o)}"> ${esc(o)}</label>`).join('')); };
  const m = modal(f.title, `<div class="alert err" id="ie" hidden></div>${f.description ? `<p style="white-space:pre-wrap">${esc(f.description)}</p>` : ''}<div class="alert info small">Isi sebelum ${esc(tgl(f.deadline))} pukul 23.59 WIB. Jawaban tidak dapat diubah setelah dikirim.</div><div class="fgrid">${f.questions.map(inp).join('')}</div>`, { size: 'wide', footer: '<button class="btn ghost" data-close>Batal</button><button class="btn" id="isv">Kirim Jawaban</button>' });
  m.el.querySelector('#isv').onclick = (e) => busy(e.target, async () => {
    const answers = {}; for (const q of f.questions) { const els = [...m.el.querySelectorAll(`[name="a_${q.id}"]`)]; if (q.type === 'multi') answers[q.id] = els.filter((x) => x.checked).map((x) => x.value); else if (q.type === 'single' || q.type === 'scale') answers[q.id] = els.find((x) => x.checked)?.value || ''; else answers[q.id] = els[0]?.value || ''; }
    const er = m.el.querySelector('#ie'); er.hidden = true;
    try { await api(`/formulir/${f.id}/isi`, { method: 'POST', key, body: { answers } }); toast('Terima kasih, jawaban Anda tercatat'); m.close(); done(); } catch (x) { er.textContent = x.message; er.hidden = false; er.scrollIntoView({ block: 'nearest' }); }
  });
}

/* ---------- hasil ---------- */
const csv = (h) => { const cell = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`; const rows = [['Nama', 'Waktu', ...h.questions.map((q) => q.label)], ...h.fills.map((x) => [x.name, x.at, ...h.questions.map((q) => val(x.answers[q.id]))]), ...h.belum.map((n) => [n, 'Belum mengisi'])]; return '﻿' + rows.map((r) => r.map(cell).join(',')).join('\r\n'); };
function ringkas(q, fills) {
  const vs = fills.map((x) => x.answers[q.id]).filter((v) => v != null && v !== '' && !(Array.isArray(v) && !v.length)); if (!vs.length) return '<span class="muted">Belum ada jawaban</span>';
  if (q.type === 'single' || q.type === 'multi' || q.type === 'scale') { const keys = q.type === 'scale' ? ['1', '2', '3', '4', '5'] : q.options; const c = Object.fromEntries(keys.map((k) => [k, 0])); vs.flat().forEach((v) => { c[String(v)] = (c[String(v)] || 0) + 1; });
    const avg = q.type === 'scale' ? ` · rata-rata ${(vs.reduce((s, v) => s + Number(v), 0) / vs.length).toFixed(1)}` : ''; return `<div class="small">${vs.length} jawaban${avg}</div>${keys.map((k) => `<div class="small">${esc(k)}: <b>${c[k]}</b></div>`).join('')}`; }
  return `<ul style="margin:0;padding-left:18px">${vs.map((v) => `<li class="small" style="white-space:pre-wrap">${esc(val(v))}</li>`).join('')}</ul>`;
}
async function hasil(f) {
  const h = await api(`/formulir/${f.id}/hasil`);
  const m = modal(`Hasil: ${f.title}`, `<div class="small muted" style="margin-bottom:8px">${h.fills.length} sudah mengisi · ${h.belum.length} belum</div>
    <h4 style="margin:10px 0 6px">Ringkasan per pertanyaan</h4>${h.questions.map((q) => `<div style="margin-bottom:10px"><b>${esc(q.label)}</b>${ringkas(q, h.fills)}</div>`).join('')}
    <h4 style="margin:14px 0 6px">Jawaban per orang</h4>${h.fills.length ? h.fills.map((x) => `<details style="margin-bottom:6px"><summary><b>${esc(x.name)}</b> <span class="small muted">${esc(String(x.at).slice(0, 16))}</span></summary>${kv(h.questions.map((q) => [q.label, esc(val(x.answers[q.id])).replace(/\n/g, '<br>')]))}</details>`).join('') : '<div class="muted small">Belum ada yang mengisi</div>'}
    <h4 style="margin:14px 0 6px">Belum mengisi</h4><div class="small">${h.belum.length ? esc(h.belum.join(', ')) : 'Semua sudah mengisi'}</div>`, { size: 'wide', footer: '<button class="btn ghost" data-close>Tutup</button><button class="btn" id="hc">Unduh CSV</button>' });
  m.el.querySelector('#hc').onclick = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv(h)], { type: 'text/csv;charset=utf-8' })); a.download = `formulir-${f.id}.csv`; a.click(); URL.revokeObjectURL(a.href); };
}

function detail(f, cfg, done) {
  const bt = []; if (f.can_fill) bt.push('<button class="btn" id="fi">Isi Formulir</button>'); if (f.can_results) bt.push('<button class="btn ghost" id="fh">Lihat Hasil</button>'); if (f.can_close) bt.push('<button class="btn ghost" id="fc">Tutup Formulir</button>'); if (f.can_delete) bt.push('<button class="btn ghost" id="fx">Hapus</button>');
  const m = modal(f.title, `${kv([['Status', badge(f)], ['Tenggat', `${esc(tgl(f.deadline))}, 23.59 WIB`], ['Responden', esc(scopeText(f, cfg.scopes))], ['Jumlah pertanyaan', f.questions.length], ['Progres', f.progress.filled == null ? `${f.progress.total} responden` : `${f.progress.filled} dari ${f.progress.total} sudah mengisi`], ['Deskripsi', esc(f.description || '').replace(/\n/g, '<br>')]])}
    ${f.filled_by_me ? `<div class="alert ok small">Anda sudah mengisi formulir ini (${esc(String(f.filled_at).slice(0, 16))}).</div>` : f.can_fill ? '' : f.status === 'Dibuka' ? '' : '<div class="alert info small">Formulir sudah ditutup.</div>'}
    ${f.can_fill ? `<div class="alert info small">Poin: mengisi +${cfg.poin.isi} (Collaborative); lebih cepat mengisi mendapat poin kecepatan (+${cfg.poin.p1}/+${cfg.poin.p2}/+${cfg.poin.p3}); tidak mengisi sampai ditutup ${cfg.poin.tidak}.</div>` : ''}`, { size: 'wide', footer: bt.join('') });
  const $ = (s) => m.el.querySelector(s); const reload = () => { m.close(); done(); };
  if ($('#fi')) $('#fi').onclick = () => { m.close(); formIsi(f, done); };
  if ($('#fh')) $('#fh').onclick = () => hasil(f).catch((x) => toast(x.message, 'err'));
  if ($('#fc')) $('#fc').onclick = async (e) => { if (await confirmBox({ title: 'Tutup formulir?', message: 'Formulir tidak dapat diisi lagi. Yang belum mengisi terkena poin pengurang.', confirmText: 'Tutup' })) busy(e.target, async () => { try { await api(`/formulir/${f.id}/close`, { method: 'POST' }); reload(); } catch (x) { toast(x.message, 'err'); } }); };
  if ($('#fx')) $('#fx').onclick = async (e) => { if (await confirmBox({ title: 'Hapus formulir?', message: `"${f.title}" beserta seluruh jawabannya akan dihapus.`, confirmText: 'Hapus', danger: true })) busy(e.target, async () => { try { await api('/formulir/' + f.id, { method: 'DELETE' }); toast('Formulir dihapus'); reload(); } catch (x) { toast(x.message, 'err'); } }); };
}

async function render(el, status) {
  const first = !el.dataset.ready; el.dataset.ready = '1'; if (first) el.innerHTML = '<div class="skeleton">Memuat…</div>';
  const [cfg, d] = await Promise.all([api('/formulir/config'), api('/formulir?status=' + status)]); const reload = () => render(el, status);
  const cards = d.rows.map((f) => agCard({ id: f.id, title: esc(f.title), badges: f.filled_by_me ? '<span class="badge b-ok">Sudah isi</span>' : badge(f), date: `Tenggat ${esc(tgl(f.deadline))}`, lines: [['Responden', scopeText(f, cfg.scopes)], ['Pertanyaan', String(f.questions.length)], ['Progres', f.progress.filled == null ? `${f.progress.total} responden` : `${f.progress.filled}/${f.progress.total} mengisi`]] }));
  el.innerHTML = `${status === 'open' && cfg.can_add ? `<div class="toolbar" style="margin-bottom:12px"><button class="btn" id="ftb">${icon('plus')} Buat Formulir</button></div>` : ''}${d.rows.length ? agGrid(cards) : `<div class="card empty"><b>${status === 'open' ? 'Belum ada formulir yang dibuka' : 'Belum ada riwayat formulir'}</b></div>`}`;
  el.querySelector('#ftb')?.addEventListener('click', () => formBuat(cfg, reload));
  el.onclick = (e) => { const c = e.target.closest('[data-ag]'); if (c) detail(d.rows.find((f) => f.id === +c.dataset.ag), cfg, reload); };
  const id = first && status === 'open' ? +(location.hash.match(/[?&]id=(\d+)/)?.[1] || 0) : 0; if (id) { const f = d.rows.find((x) => x.id === id) || await api('/formulir/' + id).catch(() => null); if (f) detail(f, cfg, reload); }
}
export default (el) => render(el, 'open');
export const riwayat = (el) => render(el, 'closed');
