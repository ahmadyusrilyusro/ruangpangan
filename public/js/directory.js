import { state, api, esc, icon, fmtNum, fmtDate, fmtDT, opts, field, badge, empty, listPage, modal, toast, can, lookups, confirmBox } from './core.js';
import { formModal, kv } from './master.js';

let META;
export const meta = async () => (META ||= await api('/dir/meta'));
const BADGE_KEYS = new Set(['status', 'activity_type', 'event_type']);
const cell = (f, r) => {
  const v = r[f.k]; if (f.k === 'code') return `<span class="muted nowrap">${esc(v)}</span>`;
  if (v == null || v === '') return '<span class="muted">–</span>';
  if (BADGE_KEYS.has(f.k)) return badge(v);
  switch (f.t) { case 'date': return `<span class="nowrap">${fmtDate(v)}</span>`; case 'datetime': return `<span class="nowrap">${fmtDT(v)}</span>`; case 'int': return fmtNum(v); case 'ref': return esc(r[f.k + '_label']);
    case 'url': return `<a href="${esc(v)}" target="_blank" rel="noopener noreferrer">Buka</a>`; default: return esc(v); }
};
const COLS = { code: ['ID', 'code', 'text'] };

async function refOptions(f, selfId) {
  if (f.ref.mod === 'partners') return (await lookups()).partners.map((p) => [p.id, p.name]);
  const d = await api(`/dir/${f.ref.mod}?all=1`); return d.rows.filter((x) => x.id !== selfId).map((x) => [x.id, x.name]);
}
export async function openForm(key, m, row, reload, defaults = {}) {
  const refs = {}; for (const f of m.fields.filter((x) => x.t === 'ref')) refs[f.k] = await refOptions(f, row?.id);
  const ctl = (f) => {
    const a = `name="${f.k}" ${f.req ? 'required' : ''}`;
    switch (f.t) {
      case 'longtext': return `<textarea class="in" ${a} maxlength="2000"></textarea>`;
      case 'enum': return `<select class="in" ${a}>${opts(f.opts, row ? row[f.k] : f.def, f.def ? null : 'Pilih…')}</select>`;
      case 'ref': return `<select class="in" ${a}>${opts(refs[f.k], row?.[f.k], '— tidak ada —')}</select>`;
      case 'date': return `<input class="in" type="date" ${a}>`; case 'datetime': return `<input class="in" type="datetime-local" ${a}>`;
      case 'int': return `<input class="in" type="number" min="0" step="1" ${a}>`; case 'email': return `<input class="in" type="email" ${a} maxlength="120">`; case 'url': return `<input class="in" type="url" placeholder="https://" ${a} maxlength="300">`;
      default: return `<input class="in" ${a} maxlength="${f.max || 200}">`;
    }
  };
  const vals = { ...defaults }; if (row) for (const f of m.fields) vals[f.k] = f.t === 'datetime' && row[f.k] ? row[f.k].slice(0, 16) : f.t === 'ref' ? row[f.k] : row[f.k];
  const html = `<div class="fgrid">${m.fields.map((f) => field(f.label, ctl(f), { req: f.req, cls: f.full ? 'full' : '', hint: f.hint })).join('')}</div>`;
  formModal({ title: row ? `Ubah ${m.singular}` : `Tambah ${m.singular}`, html, values: vals, size: 'wide',
    onSave: async (v, idem) => { row ? await api(`/dir/${key}/${row.id}`, { method: 'PUT', body: v }) : await api(`/dir/${key}`, { method: 'POST', body: v, key: idem }); toast(`${m.singular} tersimpan`); reload(); } });
}
const canDel = (key) => ['project', 'event', 'jadwal'].includes(key) && can('admin'); // hapus agenda: administrator saja
async function hapus(key, m, r, reload) {
  const nm = r[m.fields[0].k]; if (!(await confirmBox({ title: `Hapus ${m.singular.toLowerCase()}?`, message: `<b>${esc(nm)}</b> (${esc(r.code)}) akan dihapus permanen.${key === 'project' ? ' Bila berstatus Berjalan atau Selesai, capaian "Project dijalankan" ikut berkurang.' : ''}`, confirmText: 'Hapus', danger: true }))) return false;
  try { await api(`/dir/${key}/${r.id}`, { method: 'DELETE' }); toast('Data dihapus'); reload(); return true; } catch (x) { toast(x.message, 'error'); return false; }
}
async function openView(key, m, id, reload) {
  const d = await api(`/dir/${key}/${id}`);
  const rows = m.fields.map((f) => { const v = d[f.k]; let out = v == null || v === '' ? null : f.t === 'date' ? fmtDate(v) : f.t === 'datetime' ? fmtDT(v) : f.t === 'ref' ? esc(d[f.k + '_label']) : f.t === 'url' ? `<a href="${esc(v)}" target="_blank" rel="noopener noreferrer">${esc(v)}</a>` : f.t === 'int' ? fmtNum(v) : BADGE_KEYS.has(f.k) ? badge(v) : esc(v); return [f.label, out]; });
  const mm = modal(d[m.fields[0].k], `<div class="chips mb"><span class="badge b-gray">${esc(d.code)}</span></div>${kv(rows)}`, { footer: `<button class="btn ghost" data-close>Tutup</button>${canDel(key) ? '<button class="btn danger" id="dl">Hapus</button>' : ''}${m.canWrite ? '<button class="btn" id="ed">Ubah</button>' : ''}` });
  mm.el.querySelector('#ed')?.addEventListener('click', () => { mm.close(); openForm(key, m, d, reload); });
  mm.el.querySelector('#dl')?.addEventListener('click', async () => { if (await hapus(key, m, d, reload)) mm.close(); });
}

function tree(el, m, key) {
  el.innerHTML = '<div class="skeleton">Memuat bagan…</div>';
  const draw = async () => {
    const { rows } = await api(`/dir/${key}?all=1`);
    if (!rows.length) { el.innerHTML = `<div class="card">${empty('Belum ada struktur', 'Tambahkan anggota dan atasan langsungnya untuk membentuk bagan.')}</div>`; return; }
    const kids = {}; rows.forEach((r) => (kids[r.parent_id || 0] ||= []).push(r));
    const node = (r, depth = 0) => `<li><div class="tnode ${r.status === 'Nonaktif' ? 'off' : ''}" ${m.canWrite ? `data-id="${r.id}"` : ''}><b>${esc(r.name)}</b><span>${esc(r.position)}</span>${r.division ? `<em>${esc(r.division)}</em>` : ''}${r.status === 'Nonaktif' ? badge('Nonaktif') : ''}</div>${kids[r.id] && depth < 12 ? `<ul>${kids[r.id].map((c) => node(c, depth + 1)).join('')}</ul>` : ''}</li>`;
    const ids = new Set(rows.map((r) => r.id)); const roots = rows.filter((r) => !r.parent_id || !ids.has(r.parent_id));
    el.innerHTML = `<div class="card"><ul class="orgtree">${roots.map((r) => node(r)).join('')}</ul></div>`;
  };
  draw().catch((e) => (el.innerHTML = `<div class="card empty"><b>Gagal memuat</b>${esc(e.message)}</div>`));
  el.onclick = async (e) => { const n = e.target.closest('[data-id]'); if (n) openView(key, m, n.dataset.id, draw); };
  return draw;
}

export default (key, subtitle) => async (el) => {
  const m = (await meta())[key]; const initial = {}; const filters = [];
  for (const f of m.filters || []) {
    const def = m.fields.find((x) => x.k === f.k);
    const options = def.t === 'enum' ? def.opts : await api(`/dir/${key}/distinct/${f.k}`);
    filters.push({ key: f.k, label: def.label, options });
  }
  if (m.when) { filters.unshift({ key: 'when', label: 'Waktu', options: [['upcoming', 'Mendatang'], ['past', 'Sudah lewat']] }); initial.when = 'upcoming'; }
  el.innerHTML = `<div class="pagehead"><div><h2>${esc(m.label)}</h2><p>${esc(subtitle)}</p></div><div class="sp"></div>${m.canAdd ?? m.canWrite ? `<button class="btn" id="add">${icon('plus')} Tambah ${esc(m.singular)}</button>` : ''}</div>
    ${m.tree ? '<div class="tabs" id="tt"><button class="on" data-t="l">Daftar</button><button data-t="t">Bagan</button></div>' : ''}<div id="lv"></div><div id="tv" hidden></div>`;
  const lv = el.querySelector('#lv'), tv = el.querySelector('#tv'); let redraw = null;
  const lp = listPage(lv, { endpoint: `/dir/${key}`, initial, searchPlaceholder: 'Cari…', filters,
    columns: [...m.list.map((k) => { const f = m.fields.find((x) => x.k === k) || { k, t: 'text', label: 'ID' }; return { label: k === 'code' ? 'ID' : f.label, cls: f.t === 'int' ? 'n' : '', render: (r) => (k === m.list[1] ? `<a class="lnk" data-act="view">${cell(f, r)}</a>` : cell(f, r)) }; }),
      { label: '', render: () => `<div class="acts"><button class="ib" data-act="view" aria-label="Lihat" title="Lihat">${icon('eye')}</button>${m.canWrite ? `<button class="ib" data-act="edit" aria-label="Ubah" title="Ubah">${icon('edit')}</button>` : ''}${canDel(key) ? `<button class="ib" data-act="del" aria-label="Hapus" title="Hapus">${icon('x')}</button>` : ''}</div>` }],
    empty: (f) => (f ? empty('Tidak ditemukan', 'Coba ubah kata kunci atau filter.') : empty(`Belum ada data ${m.label.toLowerCase()}`, (m.canAdd ?? m.canWrite) ? 'Mulai dengan menambahkan data pertama.' : 'Data akan tampil di sini.', (m.canAdd ?? m.canWrite) ? `<button class="btn" data-addb>Tambah ${esc(m.singular)}</button>` : '')),
    onAction: (a, r, reload) => (a === 'edit' ? openForm(key, m, r, reload) : a === 'del' ? hapus(key, m, r, reload) : openView(key, m, r.id, reload)) });
  const add = () => openForm(key, m, null, () => { lp.reload(); redraw?.(); });
  el.querySelector('#add')?.addEventListener('click', add); lv.addEventListener('click', (e) => e.target.closest('[data-addb]') && add());
  el.querySelector('#tt')?.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; el.querySelectorAll('#tt button').forEach((x) => x.classList.toggle('on', x === b)); const t = b.dataset.t === 't'; lv.hidden = t; tv.hidden = !t; if (t) redraw = tree(tv, m, key); });
};
