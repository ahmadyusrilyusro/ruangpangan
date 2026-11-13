import { state, api, esc, icon, fmtNum, fmtKg, fmtDate, fmtDT, opts, field, badge, empty, listPage, modal, toast, busy, can, lookups, uuid } from './core.js';

const MOVE = { MASUK: ['Masuk', 'b-ok'], KELUAR: ['Keluar', 'b-part'], PEMBALIKAN: ['Pembalikan', 'b-gold'], PENYESUAIAN: ['Penyesuaian', 'b-err'], KOREKSI: ['Koreksi', 'b-gold'], TAHAN: ['Ditahan', 'b-gray'], BATAL: ['Pembatalan', 'b-err'] };
const mvBadge = (t) => `<span class="badge ${(MOVE[t] || ['', 'b-gray'])[1]}">${(MOVE[t] || [t])[0]}</span>`;
const kv = (rows) => `<dl class="kv">${rows.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${v == null || v === '' ? '–' : v}</dd>`).join('')}</dl>`;

export default async function (el, { tab: initial } = {}) {
  const C = state.C; const L = await lookups();
  el.innerHTML = `<div class="pagehead"><div><h2>Manajemen Stok</h2><p>Persediaan dilacak per batch dengan prioritas FEFO. Stok bertambah dari penerimaan dan berkurang dari distribusi.</p></div></div>
    <div class="tabs"><button class="on" data-t="b">Stok per Batch</button><button data-t="m">Riwayat Pergerakan</button><button data-t="f">Data Makanan</button></div><div id="tab"></div>`;
  const tab = el.querySelector('#tab'); let cur = 'b';
  const show = (t) => { cur = t; el.querySelectorAll('.tabs button').forEach((b) => b.classList.toggle('on', b.dataset.t === t)); tab.innerHTML = ''; tab.classList.toggle('nested', t === 'f'); if (t === 'b') batches(tab, C, L); else if (t === 'm') moves(tab); else import('./master.js').then((m) => m.foods(tab)); };
  el.querySelector('.tabs').onclick = (e) => { const b = e.target.closest('button'); if (b && b.dataset.t !== cur) show(b.dataset.t); };
  show(initial === 'makanan' ? 'f' : initial === 'riwayat' ? 'm' : 'b');
}

function batches(el, C, L) {
  let fefo = null;
  const lp = listPage(el, { endpoint: '/stock', export: '/stock/export', limit: 15, searchPlaceholder: 'Cari batch, makanan, mitra…', initial: { hide_done: '1' },
    filters: [{ key: 'category', label: 'Kategori', options: C.FOOD_CATEGORIES }, { key: 'partner', label: 'Mitra', options: L.partners.map((p) => [p.id, p.name]) }, { key: 'status', label: 'Status', options: C.STATUSES }, { key: 'hide_done', label: 'Tampilan', options: [['1', 'Hanya yang masih ada sisa'], ['0', 'Semua termasuk habis']] }],
    onData: (d) => { fefo = d.fefo_first; },
    columns: [{ label: 'Batch', render: (r) => `<a class="lnk nowrap" data-act="view">${esc(r.code)}</a>${r.id === fefo ? '<div><span class="badge b-gold" title="Prioritas distribusi berikutnya (FEFO)">FEFO #1</span></div>' : ''}` },
      { label: 'Makanan', render: (r) => `${esc(r.food_name)}<div class="small muted">${esc(r.category)}</div>` }, { label: 'Mitra', render: (r) => esc(r.partner_name) }, { label: 'Diterima', render: (r) => fmtDate(r.received_at) },
      { label: 'Kedaluwarsa', render: (r) => (r.exp_date ? fmtDate(r.exp_date) : '–') }, { label: 'Awal', cls: 'n', render: (r) => fmtNum(r.initial_qty) }, { label: 'Terdistribusi', cls: 'n', render: (r) => fmtNum(r.distributed_qty) },
      { label: 'Sisa', cls: 'n', render: (r) => `<b>${fmtNum(r.remaining)}</b> ${esc(r.unit)}${r.remaining_kg != null && r.unit !== 'kg' ? `<div class="small muted">${fmtKg(r.remaining_kg)}</div>` : ''}` }, { label: 'Status', render: (r) => badge(r.status) },
      { label: '', render: () => `<div class="acts"><button class="ib" data-act="view" aria-label="Detail" title="Detail">${icon('eye')}</button></div>` }],
    empty: (f) => (f ? empty('Tidak ditemukan', 'Coba ubah kata kunci atau filter.') : empty('Belum ada stok', 'Stok terbentuk otomatis saat penerimaan surplus dicatat.', '<a class="btn" href="#/penerimaan">Catat Penerimaan</a>')),
    onAction: (a, r, reload) => detail(r.id, reload) });
  void lp;
}

async function detail(id, reload) {
  const d = await api('/stock/' + id);
  const m = modal(`Batch ${d.code}`, `<div class="chips mb">${badge(d.status)}<span class="badge b-gray">${esc(d.category)}</span></div>${kv([['Makanan', esc(d.food_name)], ['Mitra sumber', esc(d.partner_name)], ['Penerimaan', `${esc(d.incoming_code)} · ${fmtDT(d.received_at)}`], ['Kedaluwarsa', d.exp_date ? fmtDate(d.exp_date) : 'Tidak ada'], ['Jumlah awal', `${fmtNum(d.initial_qty)} ${esc(d.unit)}`], ['Terdistribusi', `${fmtNum(d.distributed_qty)} ${esc(d.unit)}`], ['Disesuaikan / hilang', `${fmtNum(d.adjusted_qty)} ${esc(d.unit)}`], ['Sisa', `<b>${fmtNum(d.remaining)} ${esc(d.unit)}</b>${d.remaining_kg != null ? ' (' + fmtKg(d.remaining_kg) + ')' : ''}`]])}
    <h3 class="mt">Riwayat Pergerakan Stok</h3><div class="card flush"><div class="table-wrap"><table class="t"><thead><tr><th>Waktu</th><th>Jenis</th><th class="n">Jumlah</th><th>Keterangan</th><th>Oleh</th></tr></thead><tbody>${d.movements.map((x) => `<tr><td class="nowrap">${fmtDT(x.created_at)}</td><td>${mvBadge(x.type)}</td><td class="n">${x.qty > 0 ? '+' : ''}${fmtNum(x.qty)} ${esc(d.unit)}</td><td>${esc(x.note)}</td><td>${esc(x.username)}</td></tr>`).join('')}</tbody></table></div></div>
    <h3 class="mt">Distribusi dari Batch Ini</h3>${d.distributions.length ? `<div class="card flush"><div class="table-wrap"><table class="t"><thead><tr><th>ID</th><th>Waktu</th><th>Penerima</th><th class="n">Jumlah</th></tr></thead><tbody>${d.distributions.map((x) => `<tr><td>${esc(x.code)} ${x.status === 'Dibatalkan' ? badge('Dibatalkan') : ''}</td><td>${fmtDT(x.dist_at)}</td><td>${esc(x.beneficiary)}</td><td class="n">${fmtNum(x.qty)} ${esc(x.unit)}</td></tr>`).join('')}</tbody></table></div></div>` : '<p class="muted small">Belum pernah didistribusikan.</p>'}
    ${d.adjustments.length ? `<h3 class="mt">Penyesuaian Stok</h3><div class="card flush"><div class="table-wrap"><table class="t"><thead><tr><th>Waktu</th><th>Jenis</th><th class="n">Jumlah</th><th>Alasan</th><th>Oleh</th></tr></thead><tbody>${d.adjustments.map((x) => `<tr><td>${fmtDT(x.created_at)}</td><td>${esc(x.type)}</td><td class="n">${fmtNum(x.qty)} ${esc(d.unit)}</td><td>${esc(x.reason)}</td><td>${esc(x.username)}</td></tr>`).join('')}</tbody></table></div></div>` : ''}`,
    { size: 'wide', footer: `<button class="btn ghost" data-close>Tutup</button>${can('admin') && d.remaining > 0.0005 ? `<button class="btn" id="adj">Penyesuaian Stok</button>` : ''}` });
  m.el.querySelector('#adj')?.addEventListener('click', () => { m.close(); adjust(d, reload); });
}
function adjust(d, reload) {
  const key = uuid();
  const m = modal(`Penyesuaian Stok · ${d.code}`, `<div class="alert info small">Penyesuaian mengurangi sisa stok (mis. kedaluwarsa, rusak, hilang). Tindakan dicatat permanen dengan alasan dan nama Anda. Sisa saat ini: <b>${fmtNum(d.remaining)} ${esc(d.unit)}</b>.</div><div class="alert err" id="ae" hidden></div>
    <div class="fgrid">${field('Jenis penyesuaian', `<select class="in" id="at">${opts(state.C.ADJ_TYPES, d.status === 'Kedaluwarsa' ? 'Kedaluwarsa' : '')}</select>`, { req: 1 })}${field(`Jumlah (${d.unit})`, `<input class="in" id="aq" type="number" min="0" step="any" max="${d.remaining}">`, { req: 1, hint: `Maksimal ${fmtNum(d.remaining)}` })}
    ${field('Alasan (wajib)', '<textarea class="in" id="ar" maxlength="500"></textarea>', { req: 1, cls: 'full' })}</div>`, { size: 'sm', footer: '<button class="btn ghost" data-close>Batal</button><button class="btn danger" id="as">Simpan Penyesuaian</button>' });
  m.el.querySelector('#as').onclick = (e) => busy(e.target, async () => {
    const er = m.el.querySelector('#ae'); er.hidden = true; const q = +m.el.querySelector('#aq').value; const r = m.el.querySelector('#ar').value.trim();
    if (!(q > 0)) { er.hidden = false; er.textContent = 'Jumlah harus lebih dari 0'; return; } if (!r) { er.hidden = false; er.textContent = 'Alasan wajib diisi'; return; }
    try { await api(`/stock/${d.id}/adjust`, { method: 'POST', key, body: { type: m.el.querySelector('#at').value, qty: q, reason: r } }); toast('Penyesuaian stok tersimpan'); m.close(); reload(); } catch (x) { er.hidden = false; er.textContent = x.message; }
  });
}
function moves(el) {
  listPage(el, { endpoint: '/movements', limit: 15, searchPlaceholder: 'Cari batch atau makanan…',
    filters: [{ key: 'type', label: 'Jenis', options: Object.entries(MOVE).map(([k, v]) => [k, v[0]]) }, { key: 'from', label: 'Dari tanggal', type: 'date' }, { key: 'to', label: 'Sampai', type: 'date' }],
    columns: [{ label: 'Waktu', render: (r) => `<span class="nowrap">${fmtDT(r.created_at)}</span>` }, { label: 'Batch', render: (r) => esc(r.batch_code) }, { label: 'Makanan', render: (r) => esc(r.food_name) }, { label: 'Jenis', render: (r) => mvBadge(r.type) },
      { label: 'Jumlah', cls: 'n', render: (r) => `${r.qty > 0 ? '+' : ''}${fmtNum(r.qty)} ${esc(r.unit)}` }, { label: 'Keterangan', render: (r) => esc(r.note) }, { label: 'Oleh', render: (r) => esc(r.username) }],
    empty: () => empty('Belum ada pergerakan stok', 'Pergerakan tercatat otomatis dari penerimaan, distribusi, dan penyesuaian.') });
}
