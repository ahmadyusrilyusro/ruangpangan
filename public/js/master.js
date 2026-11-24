import { state, api, esc, icon, fmtNum, fmtKg, fmtDate, fmtDT, opts, field, badge, empty, listPage, modal, toast, busy, can, canAdd, formValues, lookups, uuid } from './core.js';

const CITIES = ['Bandar Lampung', 'Metro', 'Lampung Selatan', 'Pesawaran', 'Pringsewu', 'Tanggamus', 'Lampung Tengah', 'Lampung Timur', 'Lampung Utara', 'Lampung Barat', 'Way Kanan', 'Tulang Bawang', 'Mesuji', 'Pesisir Barat', 'Tulang Bawang Barat'];
const dl = `<datalist id="cities">${CITIES.map((c) => `<option value="${c}">`).join('')}</datalist>`;

export function formModal({ title, html, values = {}, onSave, size = '' }) {
  const m = modal(title, `<form id="mf" novalidate>${dl}<div class="alert err" id="mfe" hidden></div>${html}</form>`, { size, footer: '<button class="btn ghost" data-close type="button">Batal</button><button class="btn" id="mfs">Simpan</button>' });
  const form = m.el.querySelector('#mf'); const key = uuid();
  for (const [k, v] of Object.entries(values)) { const i = form.elements[k]; if (i && v != null) { if (i.type === 'checkbox') i.checked = !!v; else i.value = v; } }
  const submit = () => busy(m.el.querySelector('#mfs'), async () => {
    const err = m.el.querySelector('#mfe'); err.hidden = true;
    const miss = [...form.querySelectorAll('[required]')].find((i) => !i.value.trim());
    if (miss) { miss.focus(); err.hidden = false; err.textContent = `${miss.closest('div').querySelector('label')?.textContent.replace('*', '').trim() || 'Kolom'} wajib diisi`; return; }
    try { await onSave(formValues(form), key); m.close(); } catch (e) { err.hidden = false; err.textContent = e.message; err.scrollIntoView({ block: 'nearest' }); }
  });
  m.el.querySelector('#mfs').onclick = submit; form.onsubmit = (e) => { e.preventDefault(); submit(); };
  return m;
}
const inp = (name, o = {}) => `<input class="in" name="${name}" type="${o.type || 'text'}" ${o.req ? 'required' : ''} ${o.list ? `list="${o.list}"` : ''} ${o.min != null ? `min="${o.min}"` : ''} ${o.step ? `step="${o.step}"` : ''} maxlength="${o.max || 200}" ${o.ph ? `placeholder="${o.ph}"` : ''}>`;
const sel = (name, list, o = {}) => `<select class="in" name="${name}" ${o.req ? 'required' : ''}>${opts(list, o.v, o.ph)}</select>`;
const area = (name) => `<textarea class="in" name="${name}" maxlength="1000"></textarea>`;
export const kv = (rows) => `<dl class="kv">${rows.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${v == null || v === '' ? '–' : v}</dd>`).join('')}</dl>`;
const actions = (id) => `<div class="acts"><button class="ib" data-act="view" title="Lihat detail" aria-label="Lihat detail">${icon('eye')}</button>${can('admin') ? `<button class="ib" data-act="edit" title="Ubah" aria-label="Ubah">${icon('edit')}</button>` : ''}</div>`;
const actionsM = (id) => `<div class="acts"><button class="ib" data-act="view" title="Lihat detail" aria-label="Lihat detail">${icon('eye')}</button>${can('admin') ? `<button class="ib" data-act="edit" title="Ubah" aria-label="Ubah">${icon('edit')}</button>` : ''}</div>`; // mitra: administrator dan executive
const head = (title, sub, btn) => `<div class="pagehead"><div><h2>${title}</h2><p>${sub}</p></div><div class="sp"></div>${btn}</div>`;

/* ---------------- Mitra ---------------- */
/* satu halaman per jenis mitra (Pemerintah, Asosiasi, Perusahaan, Donatur Pangan, Organisasi, Media, Akademik) */
export const partnersOf = (type) => async function (el) {
  const C = state.C; const subs = C.MITRA_SUBS?.[type]; const donor = type === 'Mitra Donatur Pangan'; const form = (v = {}) => `<div class="fgrid">
    ${field('Nama mitra', inp('name', { req: 1, max: 150 }), { req: 1, cls: 'full' })}${subs ? field('Sub-jenis', sel('mitra_sub', subs, { req: 1, ph: 'Pilih…' }), { req: 1 }) : ''}${donor ? field('Kategori industri', sel('industry', C.INDUSTRIES, { req: 1, ph: 'Pilih…' }), { req: 1 }) : ''}${field('Status kemitraan', sel('status', ['Aktif', 'Nonaktif']))}
    ${field('Narahubung', inp('contact_person'))}${field('Nomor telepon', inp('phone', { type: 'tel', max: 30 }))}${field('Email (opsional)', inp('email', { type: 'email', ph: 'nama@perusahaan.com' }))}${field('Tanggal mulai kemitraan', inp('start_date', { type: 'date' }))}
    ${field('Alamat lengkap', inp('address', { req: 1, max: 300 }), { req: 1, cls: 'full' })}${field('Kota/Kabupaten', inp('city', { req: 1, list: 'cities' }), { req: 1 })}${field('Logo mitra (tautan gambar https, opsional)', inp('logo_url', { type: 'url', max: 500, ph: 'https://…' }), { cls: 'full' })}
    <div class="full"><label class="chk"><input type="checkbox" name="public_display"> Tampilkan di landing page (halaman publik) sebagai mitra kolaborasi</label><div class="hint">Pastikan mitra sudah menyetujui namanya ditampilkan.</div></div>
    ${field('Catatan tambahan', area('notes'), { cls: 'full' })}</div>`;
  const edit = (r, reload) => formModal({ title: r ? `Ubah ${type}` : `Tambah ${type}`, html: form(), values: r ? r : { status: 'Aktif' }, onSave: async (v, key) => { v = { ...v, mitra_type: type }; r ? await api('/partners/' + r.id, { method: 'PUT', body: v }) : await api('/partners', { method: 'POST', body: v, key }); toast('Data mitra tersimpan'); lookups(true); reload(); } });
  const view = async (r, reload) => {
    const d = await api('/partners/' + r.id);
    const m = modal(d.name, `<div class="chips mb">${badge(d.status)}<span class="badge b-gray">${esc(d.code)}</span></div>${kv([['Jenis mitra', esc(d.mitra_type)], ...(d.mitra_sub ? [['Sub-jenis', esc(d.mitra_sub)]] : []), ...(d.industry ? [['Kategori industri', esc(d.industry)]] : []), ['Narahubung', esc(d.contact_person)], ['Telepon', esc(d.phone)], ['Email', esc(d.email)], ['Alamat', esc(d.address) + ', ' + esc(d.city)], ['Google Maps', d.maps_url ? `<a href="${esc(d.maps_url)}" target="_blank" rel="noopener noreferrer">Buka di Google Maps</a>` : ''], ['Mulai kemitraan', fmtDate(d.start_date)], ['Catatan', esc(d.notes)]])}
      ${donor || d.totals.trx ? `      <div class="grid g2 mt"><div class="card stat"><div><div class="lb">Total transaksi penerimaan</div><div class="v">${fmtNum(d.totals.trx)}</div></div></div><div class="card stat gold"><div><div class="lb">Total diselamatkan (lulus inspeksi)</div><div class="v">${fmtKg(d.totals.kg)}</div></div></div></div>
      <h3 class="mt">Riwayat Kontribusi</h3><div class="card flush"><div class="table-wrap">${d.history.length ? `<table class="t"><thead><tr><th>ID</th><th>Waktu</th><th>Makanan</th><th class="n">Jumlah</th><th class="n">Berat</th><th>Inspeksi</th></tr></thead><tbody>${d.history.map((h) => `<tr><td>${esc(h.code)}${h.status === 'Dibatalkan' ? ' ' + badge('Dibatalkan') : ''}</td><td>${fmtDT(h.received_at)}</td><td>${esc(h.food)}</td><td class="n">${fmtNum(h.qty)} ${esc(h.unit)}</td><td class="n">${h.kg != null ? fmtKg(h.kg) : '–'}</td><td>${badge(h.inspection)}</td></tr>`).join('')}</tbody></table>` : empty('Belum ada kontribusi', 'Mitra ini belum tercatat memberikan surplus.')}</div></div>` : ''}`,
      { size: 'wide', footer: `<button class="btn ghost" data-close>Tutup</button>${can('admin') ? '<button class="btn" id="ed">Ubah</button>' : ''}` });
    m.el.querySelector('#ed')?.addEventListener('click', () => { m.close(); edit(d, reload); });
  };
  el.innerHTML = head(esc(type), subs ? `Dikelompokkan menjadi ${subs.join(' dan ')}.` : 'Daftar mitra pada kategori ini.', canAdd('mitra') ? `<button class="btn" id="add">${icon('plus')} Tambah Mitra</button>` : '');
  const box = document.createElement('div'); el.append(box);
  const lp = listPage(box, { endpoint: '/partners', initial: { type }, searchPlaceholder: 'Cari nama, ID, narahubung, kota…', filters: [],
    columns: [{ label: 'ID', render: (r) => `<span class="muted nowrap">${esc(r.code)}</span>` }, { label: 'Nama Mitra', render: (r) => `<a class="lnk" data-act="view">${esc(r.name)}</a><div class="small muted">${esc(r.city)}</div>` },
      ...(subs ? [{ label: 'Sub-jenis', render: (r) => esc(r.mitra_sub) || '–' }] : []), ...(donor ? [{ label: 'Industri', render: (r) => esc(r.industry) || '–' }] : []), { label: 'Narahubung', render: (r) => `${esc(r.contact_person) || '–'}<div class="small muted">${esc(r.phone)}</div>` },
      ...(donor ? [{ label: 'Transaksi', cls: 'n', render: (r) => fmtNum(r.trx) }, { label: 'Total (kg)', cls: 'n', render: (r) => fmtNum(r.total_kg || 0) }] : []), { label: 'Status', render: (r) => badge(r.status) }, { label: '', render: actionsM }],
    empty: (f) => (f ? empty('Tidak ditemukan', 'Coba ubah kata kunci atau filter.') : empty(`Belum ada ${type}`, 'Tambahkan mitra pertama pada kategori ini.', canAdd('mitra') ? '<button class="btn" data-addb>Tambah Mitra</button>' : '')),
    onAction: (a, r, reload) => (a === 'edit' ? edit(r, reload) : view(r, reload)) });
  const add = () => edit(null, lp.reload); el.querySelector('#add')?.addEventListener('click', add); box.addEventListener('click', (e) => e.target.closest('[data-addb]') && add());
}

/* ---------------- Penerima Manfaat ---------------- */
export async function beneficiaries(el) {
  const C = state.C; const form = () => `<div class="fgrid">
    ${field('Nama penerima manfaat', inp('name', { req: 1, max: 150 }), { req: 1, cls: 'full' })}${field('Sub-jenis', sel('category', C.BEN_CATEGORIES, { req: 1, ph: 'Pilih…' }), { req: 1 })}${field('Status', sel('status', ['Aktif', 'Nonaktif']))}
    ${field('Narahubung', inp('contact_person'))}${field('Nomor telepon', inp('phone', { type: 'tel', max: 30 }))}${field('Alamat', inp('address', { req: 1, max: 300 }), { req: 1, cls: 'full' })}${field('Kota/Kabupaten', inp('city', { req: 1, list: 'cities' }), { req: 1 })}
    ${field('Tautan Google Maps (opsional)', inp('maps_url', { max: 500, ph: 'https://maps.app.goo.gl/…' }), { cls: 'full', hint: 'Terisi otomatis saat mitra ini dipilih pada Aktivitas Food Rescue / Food Drive Distribusi.' })}
    ${field('Tanggal registrasi', inp('reg_date', { type: 'date' }))}${field('Estimasi jumlah penerima manfaat', inp('est_people', { type: 'number', min: 0, req: 1 }), { req: 1, hint: 'Perkiraan jumlah individu di lembaga/komunitas ini.' })}
    ${field('Jumlah terverifikasi (opsional)', inp('verified_people', { type: 'number', min: 0 }), { hint: 'Isi bila ada data individu unik yang sudah diverifikasi.' })}${field('Catatan tambahan', area('notes'), { cls: 'full' })}</div>`;
  const edit = (r, reload) => formModal({ title: r ? 'Ubah Penerima Manfaat' : 'Tambah Penerima Manfaat', html: form(), values: r ? r : { status: 'Aktif', est_people: 0 }, onSave: async (v, key) => { r ? await api('/beneficiaries/' + r.id, { method: 'PUT', body: v }) : await api('/beneficiaries', { method: 'POST', body: v, key }); toast('Data penerima manfaat tersimpan'); lookups(true); reload(); } });
  const view = async (r, reload) => {
    const d = await api('/beneficiaries/' + r.id);
    const m = modal(d.name, `<div class="chips mb">${badge(d.status)}<span class="badge b-gray">${esc(d.code)}</span><span class="badge b-part">${esc(d.category)}</span></div>${kv([['Narahubung', esc(d.contact_person)], ['Telepon', esc(d.phone)], ['Alamat', esc(d.address) + ', ' + esc(d.city)], ['Tanggal registrasi', fmtDate(d.reg_date)], ['Estimasi penerima', fmtNum(d.est_people) + ' orang'], ['Terverifikasi', d.verified_people != null ? fmtNum(d.verified_people) + ' orang' : 'Belum diverifikasi'], ['Catatan', esc(d.notes)]])}
      <div class="grid g2 mt"><div class="card stat"><div><div class="lb">Total transaksi distribusi</div><div class="v">${fmtNum(d.totals.trx)}</div></div></div><div class="card stat gold"><div><div class="lb">Total makanan diterima</div><div class="v">${fmtKg(d.totals.kg)}</div></div></div></div>
      <h3 class="mt">Riwayat Distribusi</h3><div class="card flush"><div class="table-wrap">${d.history.length ? `<table class="t"><thead><tr><th>ID</th><th>Waktu</th><th>Makanan</th><th>Lokasi</th><th class="n">Jumlah</th><th class="n">Berat</th></tr></thead><tbody>${d.history.map((h) => `<tr><td>${esc(h.code)}${h.status === 'Dibatalkan' ? ' ' + badge('Dibatalkan') : ''}</td><td>${fmtDT(h.dist_at)}</td><td>${esc(h.food)}</td><td>${esc(h.location)}</td><td class="n">${fmtNum(h.qty)} ${esc(h.unit)}</td><td class="n">${h.kg != null ? fmtKg(h.kg) : '–'}</td></tr>`).join('')}</tbody></table>` : empty('Belum ada distribusi', 'Belum ada makanan yang disalurkan ke penerima ini.')}</div></div>`,
      { size: 'wide', footer: `<button class="btn ghost" data-close>Tutup</button>${can('admin') ? '<button class="btn" id="ed">Ubah</button>' : ''}` });
    m.el.querySelector('#ed')?.addEventListener('click', () => { m.close(); edit(d, reload); });
  };
  el.innerHTML = head('Mitra Penerima Manfaat', 'Panti Asuhan, Area Distribusi, serta Perkumpulan atau Organisasi penerima distribusi makanan.', canAdd('mitra') ? `<button class="btn" id="add">${icon('plus')} Tambah Penerima</button>` : '');
  const box = document.createElement('div'); el.append(box);
  const lp = listPage(box, { endpoint: '/beneficiaries', searchPlaceholder: 'Cari nama, ID, narahubung, kota, kategori…', filters: [],
    columns: [{ label: 'ID', render: (r) => `<span class="muted nowrap">${esc(r.code)}</span>` }, { label: 'Nama', render: (r) => `<a class="lnk" data-act="view">${esc(r.name)}</a><div class="small muted">${esc(r.city)}</div>` },
      { label: 'Sub-jenis', render: (r) => esc(r.category) }, { label: 'Narahubung', render: (r) => `${esc(r.contact_person) || '–'}<div class="small muted">${esc(r.phone)}</div>` }, { label: 'Est. Orang', cls: 'n', render: (r) => fmtNum(r.est_people) },
      { label: 'Diterima (kg)', cls: 'n', render: (r) => fmtNum(r.total_kg || 0) }, { label: 'Status', render: (r) => badge(r.status) }, { label: '', render: actionsM }],
    empty: (f) => (f ? empty('Tidak ditemukan', 'Coba ubah kata kunci atau filter.') : empty('Belum ada penerima manfaat', 'Daftarkan lembaga atau komunitas penerima pertama.', canAdd('mitra') ? '<button class="btn" data-addb>Tambah Penerima</button>' : '')),
    onAction: (a, r, reload) => (a === 'edit' ? edit(r, reload) : view(r, reload)) });
  const add = () => edit(null, lp.reload); el.querySelector('#add')?.addEventListener('click', add); box.addEventListener('click', (e) => e.target.closest('[data-addb]') && add());
}

/* ---------------- Makanan ---------------- */
export async function foods(el) {
  const C = state.C; const form = () => `<div class="fgrid">
    ${field('Nama makanan', inp('name', { req: 1, max: 150 }), { req: 1, cls: 'full' })}${field('Kategori', sel('category', C.FOOD_CATEGORIES, { req: 1, ph: 'Pilih…' }), { req: 1 })}${field('Satuan default', sel('default_unit', C.UNITS, { req: 1 }), { req: 1 })}
    ${field('Konversi berat (kg per satuan default)', inp('kg_per_unit', { type: 'number', min: 0, step: '0.001' }), { hint: 'Opsional. Mis. roti tawar 1 pcs = 0,4 kg. Kosongkan bila tidak dapat dikonversi.' })}${field('Informasi masa simpan', inp('shelf_life', { ph: 'mis. 3-5 hari' }))}
    ${field('Persyaratan penyimpanan', inp('storage', { max: 300 }), { cls: 'full' })}${field('Instruksi penanganan', inp('handling', { max: 500 }), { cls: 'full' })}${field('Catatan tambahan', area('notes'), { cls: 'full' })}</div>`;
  const edit = (r, reload) => formModal({ title: r ? 'Ubah Data Makanan' : 'Tambah Data Makanan', html: form(), values: r ? r : { default_unit: 'kg' }, onSave: async (v, key) => { r ? await api('/foods/' + r.id, { method: 'PUT', body: v }) : await api('/foods', { method: 'POST', body: v, key }); toast('Data makanan tersimpan'); lookups(true); reload(); } });
  const view = (r, reload) => { const m = modal(r.name, `<div class="chips mb"><span class="badge b-gray">${esc(r.code)}</span><span class="badge b-part">${esc(r.category)}</span></div>${kv([['Satuan default', esc(r.default_unit)], ['Konversi berat', r.kg_per_unit ? `1 ${esc(r.default_unit)} = ${fmtNum(r.kg_per_unit)} kg` : 'Tidak tersedia'], ['Penyimpanan', esc(r.storage)], ['Masa simpan', esc(r.shelf_life)], ['Penanganan', esc(r.handling)], ['Catatan', esc(r.notes)]])}`, { footer: `<button class="btn ghost" data-close>Tutup</button>${can('admin') ? '<button class="btn" id="ed">Ubah</button>' : ''}` }); m.el.querySelector('#ed')?.addEventListener('click', () => { m.close(); edit(r, reload); }); };
  el.innerHTML = head('Data Makanan', 'Master produk makanan yang diterima dan didistribusikan.', can('admin') ? `<button class="btn" id="add">${icon('plus')} Tambah Makanan</button>` : '');
  const box = document.createElement('div'); el.append(box);
  const lp = listPage(box, { endpoint: '/foods', searchPlaceholder: 'Cari nama atau ID makanan…', filters: [{ key: 'category', label: 'Kategori', options: C.FOOD_CATEGORIES }],
    columns: [{ label: 'ID', render: (r) => `<span class="muted nowrap">${esc(r.code)}</span>` }, { label: 'Nama Makanan', render: (r) => `<a class="lnk" data-act="view">${esc(r.name)}</a>` }, { label: 'Kategori', render: (r) => esc(r.category) },
      { label: 'Satuan', render: (r) => esc(r.default_unit) }, { label: 'Konversi', render: (r) => (r.kg_per_unit ? `${fmtNum(r.kg_per_unit)} kg/${esc(r.default_unit)}` : '<span class="muted">–</span>') }, { label: 'Masa Simpan', render: (r) => esc(r.shelf_life) || '–' }, { label: '', render: actions }],
    empty: (f) => (f ? empty('Tidak ditemukan', 'Coba ubah kata kunci atau filter.') : empty('Belum ada data makanan', 'Tambahkan produk makanan.', can('admin') ? '<button class="btn" data-addb>Tambah Makanan</button>' : '')),
    onAction: (a, r, reload) => (a === 'edit' ? edit(r, reload) : view(r, reload)) });
  const add = () => edit(null, lp.reload); el.querySelector('#add')?.addEventListener('click', add); box.addEventListener('click', (e) => e.target.closest('[data-addb]') && add());
}

export const partners = partnersOf('Mitra Donatur Pangan');
