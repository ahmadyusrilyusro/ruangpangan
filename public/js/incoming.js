import { state, api, esc, icon, fmtNum, fmtKg, fmtDate, fmtDT, opts, field, badge, empty, listPage, modal, toast, busy, can, formValues, lookups, uuid, jakartaNow, photoPicker, gallery, confirmBox } from './core.js';

export const driveLink = (u) => (u ? `<a class="btn sm ghost nowrap" href="${esc(u)}" target="_blank" rel="noopener noreferrer">${icon('image')} Drive</a>` : '<span class="muted small">Belum ada</span>');
const kv = (rows) => `<dl class="kv">${rows.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${v == null || v === '' ? '–' : v}</dd>`).join('')}</dl>`;

export default async function (el) {
  const C = state.C;
  el.innerHTML = `<div class="pagehead"><div><h2>Penerimaan Surplus</h2><p>Pencatatan makanan surplus dari mitra. Setiap penerimaan yang lulus inspeksi otomatis membentuk batch stok.</p></div><div class="sp"></div>${can('admin', 'executive', 'reguler') ? `<button class="btn" id="add">${icon('plus')} Catat Penerimaan</button>` : ''}</div>`;
  const box = document.createElement('div'); el.append(box);
  const L = await lookups();
  const lp = listPage(box, { endpoint: '/incoming', export: '/incoming/export', searchPlaceholder: 'Cari ID, mitra, makanan, petugas…',
    filters: [{ key: 'from', label: 'Dari tanggal', type: 'date' }, { key: 'to', label: 'Sampai', type: 'date' }, { key: 'partner', label: 'Mitra', options: L.partners.map((p) => [p.id, p.name]) },
      { key: 'category', label: 'Kategori', options: C.FOOD_CATEGORIES }, { key: 'inspection', label: 'Inspeksi', options: C.INSPECTIONS }, { key: 'status', label: 'Status', options: ['Selesai', 'Dibatalkan'] }],
    columns: [{ label: 'ID Transaksi', render: (r) => `<a class="lnk nowrap" data-act="view">${esc(r.code)}</a>` }, { label: 'Waktu', render: (r) => `<span class="nowrap">${fmtDT(r.received_at)}</span>` }, { label: 'Mitra', render: (r) => esc(r.partner) },
      { label: 'Makanan', render: (r) => `<div class="clip" title="${esc(r.foods)}">${esc(r.foods)}</div><div class="small muted">${r.item_count} item</div>` },
      { label: 'Berat Lulus', cls: 'n', render: (r) => (r.kg != null ? fmtKg(r.kg) : '–') }, { label: 'Inspeksi', render: (r) => (r.inspections || '').split(',').map(badge).join(' ') },
      { label: 'Status', render: (r) => badge(r.status) }, { label: 'Dokumentasi', render: (r) => driveLink(r.drive_url) }, { label: '', render: (r) => `<div class="acts"><button class="ib" data-act="view" aria-label="Lihat" title="Lihat">${icon('eye')}</button>${can('admin', 'executive', 'reguler') && r.status === 'Selesai' ? `<button class="ib" data-act="edit" aria-label="Ubah" title="Ubah">${icon('edit')}</button>` : ''}</div>` }],
    empty: (f) => (f ? empty('Tidak ditemukan', 'Coba ubah kata kunci atau filter.') : empty('Belum ada penerimaan', 'Catat surplus makanan pertama yang diterima dari mitra.', can('admin', 'executive', 'reguler') ? '<button class="btn" data-addb>Catat Penerimaan</button>' : '')),
    onAction: (a, r, reload) => (a === 'edit' ? openForm(r.id, reload) : openView(r.id, reload)) });
  const add = () => openForm(null, lp.reload); el.querySelector('#add')?.addEventListener('click', add); box.addEventListener('click', (e) => e.target.closest('[data-addb]') && add());
}

async function openView(id, reload) {
  const d = await api('/incoming/' + id);
  const m = modal(`Penerimaan ${d.code}`, `${d.status === 'Dibatalkan' ? `<div class="alert err">Dibatalkan: ${esc(d.void_reason)}</div>` : ''}${kv([['Waktu penerimaan', fmtDT(d.received_at)], ['Mitra', esc(d.partner_name)], ['Petugas penerima', esc(d.staff)], ['Dicatat oleh', esc(d.created_by_name)], ['Status', badge(d.status)], ['Catatan', esc(d.notes)], ['Dokumentasi (Google Drive)', driveLink(d.drive_url)], ['Foto lama (server)', d.photos.length ? gallery(d.photos) : null]])}
    <h3 class="mt">Item Makanan</h3><div class="card flush"><div class="table-wrap"><table class="t"><thead><tr><th>Makanan</th><th class="n">Jumlah</th><th class="n">Berat</th><th>Kedaluwarsa</th><th>Kondisi</th><th>Inspeksi</th><th>Batch</th><th class="n">Sisa</th></tr></thead><tbody>${d.items.map((i) => `<tr><td>${esc(i.food_name)}<div class="small muted">${esc(i.category)}${i.notes ? ' · ' + esc(i.notes) : ''}</div></td><td class="n">${fmtNum(i.qty)} ${esc(i.unit)}</td><td class="n">${i.net_kg != null ? fmtKg(i.net_kg) : '–'}</td><td>${fmtDate(i.exp_date)}</td><td>${esc(i.condition)}</td><td>${badge(i.inspection)}</td><td>${esc(i.batch_code)}<div>${badge(i.batch_status)}</div></td><td class="n">${fmtNum(i.remaining)} ${esc(i.unit)}</td></tr>`).join('')}</tbody></table></div></div>`,
    { size: 'wide', footer: `<button class="btn ghost" data-close>Tutup</button>${d.status === 'Selesai' && can('admin') ? `<button class="btn danger" id="vd">${icon('undo')} Batalkan</button>` : ''}${d.status === 'Selesai' && can('admin', 'executive', 'reguler') ? '<button class="btn" id="ed">Ubah</button>' : ''}` });
  m.el.querySelector('#ed')?.addEventListener('click', () => { m.close(); openForm(id, reload); });
  m.el.querySelector('#vd')?.addEventListener('click', async () => {
    const why = await confirmBox({ title: 'Batalkan penerimaan?', message: `Penerimaan <b>${esc(d.code)}</b> akan dibatalkan dan batch stoknya ditiadakan. Riwayat tetap tersimpan.`, danger: true, confirmText: 'Batalkan penerimaan', reasonLabel: 'Alasan pembatalan' });
    if (!why) return; try { await api(`/incoming/${id}/void`, { method: 'POST', body: { reason: why } }); toast('Penerimaan dibatalkan'); m.close(); reload(); } catch (e) { toast(e.message, 'error'); }
  });
}

async function openForm(id, reload) {
  const C = state.C; const L = await lookups(); const edit = !!id; const cur = edit ? await api('/incoming/' + id) : null; const key = uuid(); const now = jakartaNow();
  const foodById = Object.fromEntries(L.foods.map((f) => [f.id, f]));
  const itemHtml = (it = {}, n) => { const locked = it.id && (it.distributed_qty + it.adjusted_qty > 0.0005);
    return `<div class="line" data-item ${it.id ? `data-id="${it.id}"` : ''}>${!edit ? `<button type="button" class="ib rm" data-rm title="Hapus item" aria-label="Hapus item">${icon('x')}</button>` : ''}<h4>Item #<span data-n>${n}</span>${it.batch_code ? ` · ${esc(it.batch_code)}` : ''}</h4>
      ${locked ? `<div class="alert warn small">Batch ini sudah didistribusikan/disesuaikan; jumlah, satuan, berat, dan jenis makanan dikunci.</div>` : ''}
      <div class="fgrid c4">${field('Makanan', `<select class="in" name="food_id" required ${locked ? 'disabled' : ''}>${opts(L.foods.map((f) => [f.id, `${f.name}`]), it.food_id, 'Pilih makanan…')}</select>`, { req: 1, cls: '' })}
      ${field('Jumlah diterima', `<input class="in" name="qty" type="number" min="0" step="any" required value="${it.qty ?? ''}" ${locked ? 'disabled' : ''}>`, { req: 1 })}
      ${field('Satuan asli', `<select class="in" name="unit" ${locked ? 'disabled' : ''}>${opts(C.UNITS, it.unit || 'kg')}</select>`, { req: 1 })}
      ${field('Berat bersih (kg)', `<input class="in" name="net_kg" type="number" min="0" step="any" value="${it.net_kg ?? ''}" ${locked ? 'disabled' : ''}>`, { hint: 'Opsional' })}
      ${field('Tanggal produksi', `<input class="in" name="prod_date" type="date" value="${it.prod_date || ''}">`)}${field('Kedaluwarsa / batas aman konsumsi', `<input class="in" name="exp_date" type="date" value="${it.exp_date || ''}">`)}
      ${field('Kondisi makanan', `<select class="in" name="condition">${opts(C.CONDITIONS, it.condition || 'Baik')}</select>`, { req: 1 })}${field('Status inspeksi keamanan pangan', `<select class="in" name="inspection">${opts(C.INSPECTIONS, it.inspection || 'Lulus')}</select>`, { req: 1 })}
      ${field('Catatan item', `<input class="in" name="notes" maxlength="500" value="${esc(it.notes || '')}">`, { cls: 'full' })}</div>
      <div class="hint" data-hint></div></div>`; };
  const staffOpts = L.staff.map((s) => `<option value="${esc(s)}">`).join('');
  const m = modal(edit ? `Ubah Penerimaan ${cur.code}` : 'Catat Penerimaan Surplus', `<form id="f" novalidate><div class="alert err" id="fe" hidden></div>
    <div class="fgrid">${field('Waktu penerimaan', `<input class="in" type="datetime-local" name="received_at" required value="${(cur?.received_at || now.dt).slice(0, 16)}" max="${now.dt}">`, { req: 1 })}
      ${field('Mitra penyedia', `<select class="in" name="partner_id" required>${opts(L.partners.filter((p) => p.status === 'Aktif' || p.id === cur?.partner_id).map((p) => [p.id, p.name]), cur?.partner_id, 'Pilih mitra…')}</select>`, { req: 1 })}
      ${field('Petugas penerima', `<input class="in" name="staff" list="stf" required maxlength="100" value="${esc(cur?.staff || state.user.name)}"><datalist id="stf">${staffOpts}</datalist>`, { req: 1 })}
      ${field('Catatan', `<input class="in" name="notes" maxlength="1000" value="${esc(cur?.notes || '')}">`)}
      ${field('Link folder Google Drive (dokumentasi foto)', `<input class="in" type="url" name="drive_url" maxlength="500" placeholder="https://drive.google.com/drive/folders/…" value="${esc(cur?.drive_url || '')}">`, { cls: 'full', hint: 'Tempel link folder Drive dokumentasi penerimaan ini. Pastikan folder dapat diakses tim yang berwenang.' })}</div>
    <h3 class="mt mb">Item Makanan</h3><div id="items"></div>${!edit ? `<button type="button" class="btn ghost" id="addi">${icon('plus')} Tambah Item</button>` : ''}
    <div class="alert info small mt" style="margin-bottom:0">Item dengan status inspeksi <b>Menunggu</b> atau <b>Tidak Lulus</b> tidak masuk stok tersedia dan ditahan sampai disetujui.</div></form>`,
    { size: 'wide', footer: '<button class="btn ghost" data-close type="button">Batal</button><button class="btn" id="save">Simpan Penerimaan</button>' });
  const pp = { get: () => cur?.photos || [], uploading: () => false };
  const items = m.el.querySelector('#items'); const form = m.el.querySelector('#f');
  const renumber = () => items.querySelectorAll('[data-n]').forEach((s, i) => (s.textContent = i + 1));
  const hint = (line) => { const f = foodById[line.querySelector('[name=food_id]').value]; const h = line.querySelector('[data-hint]'); if (!f) { h.textContent = ''; return; }
    const unit = line.querySelector('[name=unit]').value; const qty = +line.querySelector('[name=qty]').value; const net = line.querySelector('[name=net_kg]').value;
    const conv = unit === 'kg' ? 1 : unit === 'gram' ? 0.001 : f.default_unit === unit ? f.kg_per_unit : null;
    h.textContent = net ? '' : conv ? `Berat bersih dihitung otomatis${qty ? `: ≈ ${fmtNum(qty * conv)} kg` : ''}.` : 'Tidak ada konversi berat untuk satuan ini; isi berat bersih (kg) agar masuk total kilogram.'; };
  const addItem = (it = {}) => { items.insertAdjacentHTML('beforeend', itemHtml(it, items.children.length + 1)); hint(items.lastElementChild); };
  if (edit) cur.items.forEach(addItem); else addItem({});
  m.el.querySelector('#addi')?.addEventListener('click', () => addItem({}));
  items.addEventListener('click', (e) => { if (e.target.closest('[data-rm]')) { if (items.children.length > 1) { e.target.closest('[data-item]').remove(); renumber(); } else toast('Minimal satu item', 'warn'); } });
  items.addEventListener('change', (e) => { const line = e.target.closest('[data-item]'); if (!line) return; if (e.target.name === 'food_id') { const f = foodById[e.target.value]; if (f && !line.dataset.id) line.querySelector('[name=unit]').value = f.default_unit; } hint(line); });
  items.addEventListener('input', (e) => { const line = e.target.closest('[data-item]'); if (line) hint(line); });
  m.el.querySelector('#save').onclick = (ev) => busy(ev.target, async () => {
    const err = m.el.querySelector('#fe'); err.hidden = true;
    const bad = [...form.querySelectorAll('[required]')].find((i) => !i.disabled && !i.value.trim());
    if (bad) { bad.focus(); err.hidden = false; err.textContent = 'Lengkapi semua kolom wajib (bertanda *)'; return; }
    if (pp.uploading()) { err.hidden = false; err.textContent = 'Tunggu hingga unggahan foto selesai'; return; }
    const head = {}; ['received_at', 'partner_id', 'staff', 'drive_url', 'notes'].forEach((k) => (head[k] = form.elements[k].value));
    const body = { ...head, photos: pp.get(), items: [...items.children].map((line) => { const v = formValues(line); const o = { ...v }; if (line.dataset.id) o.id = line.dataset.id; if (line.querySelector('[name=food_id]').disabled) { const c = cur.items.find((x) => String(x.id) === line.dataset.id); Object.assign(o, { food_id: c.food_id, qty: c.qty, unit: c.unit, net_kg: c.net_kg }); } return o; }) };
    try { const r = edit ? await api('/incoming/' + id, { method: 'PUT', body }) : await api('/incoming', { method: 'POST', body, key }); toast(`Penerimaan ${r.code} tersimpan`); m.close(); reload(); }
    catch (e) { err.hidden = false; err.textContent = e.message; err.scrollIntoView({ block: 'nearest' }); }
  });
}
