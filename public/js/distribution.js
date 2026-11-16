import { driveLink } from './incoming.js';
import { state, api, esc, icon, fmtNum, fmtKg, fmtDate, fmtDT, opts, field, badge, empty, listPage, modal, toast, busy, can, formValues, lookups, uuid, jakartaNow, photoPicker, gallery, confirmBox } from './core.js';

const kv = (rows) => `<dl class="kv">${rows.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${v == null || v === '' ? '–' : v}</dd>`).join('')}</dl>`;

export default async function (el) {
  const C = state.C; const L = await lookups();
  el.innerHTML = `<div class="pagehead"><div><h2>Distribusi Surplus</h2><p>Pencatatan penyaluran makanan ke penerima manfaat. Stok berkurang otomatis per batch (rekomendasi FEFO).</p></div><div class="sp"></div>${can('admin', 'executive', 'reguler') ? `<button class="btn sec" id="add">${icon('plus')} Catat Distribusi</button>` : ''}</div>`;
  const box = document.createElement('div'); el.append(box);
  const lp = listPage(box, { endpoint: '/distributions', export: '/distributions/export', searchPlaceholder: 'Cari ID, penerima, lokasi, petugas…',
    filters: [{ key: 'from', label: 'Dari tanggal', type: 'date' }, { key: 'to', label: 'Sampai', type: 'date' }, { key: 'beneficiary', label: 'Penerima', options: L.beneficiaries.map((p) => [p.id, p.name]) }, { key: 'method', label: 'Metode', options: C.METHODS }, { key: 'status', label: 'Status', options: ['Selesai', 'Dibatalkan'] }],
    columns: [{ label: 'ID Transaksi', render: (r) => `<a class="lnk nowrap" data-act="view">${esc(r.code)}</a>` }, { label: 'Waktu', render: (r) => `<span class="nowrap">${fmtDT(r.dist_at)}</span>` }, { label: 'Penerima', render: (r) => `${esc(r.beneficiary)}<div class="small muted">${esc(r.location)}</div>` },
      { label: 'Makanan', render: (r) => `<div class="clip" title="${esc(r.foods)}">${esc(r.foods)}</div><div class="small muted">${r.item_count} baris batch</div>` }, { label: 'Berat', cls: 'n', render: (r) => (r.kg != null ? fmtKg(r.kg) : '–') },
      { label: 'Individu', cls: 'n', render: (r) => fmtNum(r.people_count) }, { label: 'Status', render: (r) => badge(r.status) }, { label: 'Dokumentasi', render: (r) => driveLink(r.drive_url) },
      { label: '', render: (r) => `<div class="acts"><button class="ib" data-act="view" aria-label="Lihat" title="Lihat">${icon('eye')}</button>${can('admin', 'executive', 'reguler') && r.status === 'Selesai' ? `<button class="ib" data-act="edit" aria-label="Ubah" title="Ubah">${icon('edit')}</button>` : ''}</div>` }],
    empty: (f) => (f ? empty('Tidak ditemukan', 'Coba ubah kata kunci atau filter.') : empty('Belum ada distribusi', 'Catat distribusi makanan pertama ke penerima manfaat.', can('admin', 'executive', 'reguler') ? '<button class="btn sec" data-addb>Catat Distribusi</button>' : '')),
    onAction: (a, r, reload) => (a === 'edit' ? openForm(r.id, reload) : openView(r.id, reload)) });
  const add = () => openForm(null, lp.reload); el.querySelector('#add')?.addEventListener('click', add); box.addEventListener('click', (e) => e.target.closest('[data-addb]') && add());
}

async function openView(id, reload) {
  const d = await api('/distributions/' + id);
  const m = modal(`Distribusi ${d.code}`, `${d.status === 'Dibatalkan' ? `<div class="alert err">Dibatalkan (stok dikembalikan): ${esc(d.void_reason)}</div>` : ''}${kv([['Waktu distribusi', fmtDT(d.dist_at)], ['Penerima manfaat', `${esc(d.beneficiary_name)} <span class="badge b-part">${esc(d.beneficiary_category)}</span>`], ['Lokasi', esc(d.location)], ['Metode', esc(d.method)], ['Jumlah individu', fmtNum(d.people_count)], ['Jumlah porsi', d.portions != null ? fmtNum(d.portions) : null], ['Petugas', esc(d.staff)], ['Dicatat oleh', esc(d.created_by_name)], ['Status', badge(d.status)], ['Catatan', esc(d.notes)], ['Dokumentasi (Google Drive)', driveLink(d.drive_url)], ['Foto lama (server)', d.photos.length ? gallery(d.photos) : null], ['Bukti terima lama', d.receipt.length ? gallery(d.receipt) : null]])}
    <h3 class="mt">Item &amp; Penelusuran Batch</h3><div class="card flush"><div class="table-wrap"><table class="t"><thead><tr><th>Makanan</th><th>Batch asal</th><th>Mitra sumber</th><th>Penerimaan</th><th>Kedaluwarsa</th><th class="n">Jumlah</th><th class="n">Berat</th></tr></thead><tbody>${d.items.map((i) => `<tr><td>${esc(i.food_name)}<div class="small muted">${esc(i.category)}</div></td><td>${esc(i.batch_code)}</td><td>${esc(i.partner_name)}</td><td>${esc(i.incoming_code)}</td><td>${fmtDate(i.exp_date)}</td><td class="n">${fmtNum(i.qty)} ${esc(i.unit)}</td><td class="n">${i.weight_kg != null ? fmtKg(i.weight_kg) : '–'}</td></tr>`).join('')}</tbody></table></div></div>`,
    { size: 'wide', footer: `<button class="btn ghost" data-close>Tutup</button>${d.status === 'Selesai' && can('admin') ? `<button class="btn danger" id="vd">${icon('undo')} Batalkan (Pembalikan Stok)</button>` : ''}${d.status === 'Selesai' && can('admin', 'executive', 'reguler') ? '<button class="btn" id="ed">Ubah Data</button>' : ''}` });
  m.el.querySelector('#ed')?.addEventListener('click', () => { m.close(); openForm(id, reload); });
  m.el.querySelector('#vd')?.addEventListener('click', async () => {
    const why = await confirmBox({ title: 'Batalkan distribusi?', message: `Distribusi <b>${esc(d.code)}</b> akan dibatalkan dan seluruh stok dikembalikan ke batch asal. Riwayat dan jejak audit tetap tersimpan. Untuk koreksi isi, buat distribusi baru setelah pembatalan.`, danger: true, confirmText: 'Batalkan distribusi', reasonLabel: 'Alasan pembatalan' });
    if (!why) return; try { await api(`/distributions/${id}/cancel`, { method: 'POST', body: { reason: why } }); toast('Distribusi dibatalkan, stok dipulihkan'); m.close(); reload(); } catch (e) { toast(e.message, 'error'); }
  });
}

async function openForm(id, reload) {
  const C = state.C; const L = await lookups(); const edit = !!id; const cur = edit ? await api('/distributions/' + id) : null; const key = uuid(); const now = jakartaNow();
  const avail = edit ? [] : (await api('/stock/available')).rows; const rk = {}; avail.forEach((b) => { rk[b.food_id] = (rk[b.food_id] || 0) + 1; b.fefo_rank = rk[b.food_id]; }); const byId = Object.fromEntries(avail.map((b) => [b.id, b]));
  const foodsWithStock = [...new Map(avail.map((b) => [b.food_name, b.food_name])).keys()].sort();
  const benOpts = L.beneficiaries.filter((b) => b.status === 'Aktif' || b.id === cur?.beneficiary_id);
  const m = modal(edit ? `Ubah Data Distribusi ${cur.code}` : 'Catat Distribusi Surplus', `<form id="f" novalidate><div class="alert err" id="fe" hidden></div>
    <div class="fgrid">${field('Waktu distribusi', `<input class="in" type="datetime-local" name="dist_at" required value="${(cur?.dist_at || now.dt).slice(0, 16)}" max="${now.dt}">`, { req: 1 })}
      ${field('Penerima manfaat', `<select class="in" name="beneficiary_id" required>${opts(benOpts.map((b) => [b.id, `${b.name} (${b.category})`]), cur?.beneficiary_id, 'Pilih penerima…')}</select>`, { req: 1 })}
      ${field('Lokasi distribusi', `<input class="in" name="location" required maxlength="200" value="${esc(cur?.location || '')}">`, { req: 1 })}${field('Metode distribusi', `<select class="in" name="method" required>${opts(C.METHODS, cur?.method)}</select>`, { req: 1 })}
      ${field('Jumlah individu penerima', `<input class="in" type="number" min="0" name="people_count" required value="${cur?.people_count ?? ''}">`, { req: 1, hint: 'Jumlah orang yang menerima pada distribusi ini.' })}
      ${field('Jumlah porsi (opsional)', `<input class="in" type="number" min="0" name="portions" value="${cur?.portions ?? ''}">`, { hint: 'Porsi makanan yang dibagikan; dipakai pada capaian kumulatif dashboard.' })}
      ${field('Petugas penanggung jawab', `<input class="in" name="staff" list="stf" required maxlength="100" value="${esc(cur?.staff || state.user.name)}"><datalist id="stf">${L.staff.map((s) => `<option value="${esc(s)}">`).join('')}</datalist>`, { req: 1 })}
      <div class="full">${field('Catatan', `<input class="in" name="notes" maxlength="1000" value="${esc(cur?.notes || '')}">`)}</div>
      ${field('Link folder Google Drive (dokumentasi foto & bukti terima)', `<input class="in" type="url" name="drive_url" maxlength="500" placeholder="https://drive.google.com/drive/folders/…" value="${esc(cur?.drive_url || '')}">`, { cls: 'full', hint: 'Tempel link folder Drive dokumentasi distribusi ini. Pastikan folder dapat diakses tim yang berwenang.' })}</div>
    <h3 class="mt mb">Makanan yang Didistribusikan</h3>
    ${edit ? `<div class="alert info small">Isi batch tidak dapat diubah di sini agar stok tetap akurat. Untuk koreksi isi, batalkan transaksi (pembalikan) lalu catat ulang.</div><div class="card flush"><div class="table-wrap"><table class="t"><thead><tr><th>Makanan</th><th>Batch</th><th class="n">Jumlah</th></tr></thead><tbody>${cur.items.map((i) => `<tr><td>${esc(i.food_name)}</td><td>${esc(i.batch_code)}</td><td class="n">${fmtNum(i.qty)} ${esc(i.unit)}</td></tr>`).join('')}</tbody></table></div></div>` : `
    ${avail.length ? `<div class="fefo"><b class="small">Rekomendasi FEFO (First Expired, First Out)</b><div class="small muted" style="margin-bottom:8px">Pilih makanan dan jumlah; sistem mengalokasikan dari batch dengan tanggal kedaluwarsa terdekat.</div>
      <div class="fgrid c3" style="align-items:end"><div><label class="f">Makanan</label><select class="in" id="ff">${opts(foodsWithStock, '', 'Pilih makanan…')}</select></div><div><label class="f">Jumlah dibutuhkan</label><input class="in" type="number" min="0" step="any" id="fq"></div><div><button type="button" class="btn" id="fgo">Alokasikan (FEFO)</button></div></div></div>
      <div id="lines"></div><button type="button" class="btn ghost" id="addl">${icon('plus')} Pilih Batch Manual</button><div class="mt small muted" id="tot"></div>` : empty('Tidak ada stok tersedia', 'Belum ada batch yang lulus inspeksi dan masih berlaku. Catat penerimaan surplus terlebih dahulu.')}`}</form>`,
    { size: 'wide', footer: `<button class="btn ghost" data-close type="button">Batal</button><button class="btn sec" id="save" ${!edit && !avail.length ? 'disabled' : ''}>Simpan Distribusi</button>` });
  const form = m.el.querySelector('#f'); const pp = { get: () => cur?.photos || [], uploading: () => false }; const pr = { get: () => cur?.receipt || [], uploading: () => false };
  if (!edit) form.elements.beneficiary_id.addEventListener('change', (e) => { const b = L.beneficiaries.find((x) => String(x.id) === e.target.value); if (b && !form.elements.people_count.value) form.elements.people_count.value = b.est_people; });
  const lines = m.el.querySelector('#lines');
  const label = (b) => `${b.code} • ${b.food_name} • sisa ${fmtNum(b.remaining)} ${b.unit} • exp ${b.exp_date ? fmtDate(b.exp_date) : 'n/a'}${b.fefo_rank === 1 ? '' : ''}`;
  const total = () => { const t = m.el.querySelector('#tot'); if (!t) return; let kg = 0, unk = 0; lines.querySelectorAll('[data-line]').forEach((l) => { const b = byId[l.querySelector('[name=batch_id]').value]; const q = +l.querySelector('[name=qty]').value; if (b && q) { if (b.kg_per_unit) kg += q * b.kg_per_unit; else { const w = +l.querySelector('[name=weight_kg]')?.value; if (w) kg += w; else unk++; } } }); t.textContent = `Total berat terdistribusi: ${fmtNum(kg)} kg${unk ? ` · ${unk} baris tanpa konversi berat` : ''}`; };
  const addLine = (batchId = '', qty = '') => {
    const div = document.createElement('div'); div.className = 'line'; div.dataset.line = '';
    div.innerHTML = `<button type="button" class="ib rm" data-rm aria-label="Hapus baris">${icon('x')}</button><div class="fgrid c3"><div class="full">${field('Batch (urut FEFO)', `<select class="in" name="batch_id" required>${opts(avail.map((b) => [b.id, `${b.fefo_rank === 1 ? '★ FEFO' : '#' + b.fefo_rank} • ${label(b)}`]), batchId, 'Pilih batch…')}</select>`, { req: 1 })}</div>
      ${field('Jumlah', `<input class="in" type="number" min="0" step="any" name="qty" required value="${qty}">`, { req: 1, hint: '\u00a0' })}<div data-w></div><div class="small muted" data-i style="align-self:end"></div></div>`;
    lines.append(div); upd(div); return div;
  };
  const upd = (div) => { const b = byId[div.querySelector('[name=batch_id]').value]; const q = div.querySelector('[name=qty]'); const w = div.querySelector('[data-w]'); const i = div.querySelector('[data-i]');
    if (!b) { i.textContent = ''; w.innerHTML = ''; return; }
    q.max = b.remaining; q.parentElement.querySelector('.hint').textContent = `Maks. ${fmtNum(b.remaining)} ${b.unit}`; i.textContent = b.kg_per_unit ? `≈ ${fmtNum((+q.value || 0) * b.kg_per_unit)} kg` : '';
    if (!b.kg_per_unit && !w.firstChild) w.innerHTML = field('Berat (kg, opsional)', '<input class="in" type="number" min="0" step="any" name="weight_kg">', { hint: 'Tidak ada konversi kg untuk batch ini' }); if (b.kg_per_unit) w.innerHTML = ''; };
  lines?.addEventListener('change', (e) => { const l = e.target.closest('[data-line]'); if (l) { upd(l); total(); } });
  lines?.addEventListener('input', (e) => { const l = e.target.closest('[data-line]'); if (l) { upd(l); total(); } });
  lines?.addEventListener('click', (e) => { if (e.target.closest('[data-rm]')) { e.target.closest('[data-line]').remove(); total(); } });
  m.el.querySelector('#addl')?.addEventListener('click', () => addLine());
  m.el.querySelector('#fgo')?.addEventListener('click', () => {
    const food = m.el.querySelector('#ff').value; let need = +m.el.querySelector('#fq').value; const err = m.el.querySelector('#fe'); err.hidden = true;
    if (!food || !(need > 0)) { err.hidden = false; err.textContent = 'Pilih makanan dan isi jumlah yang dibutuhkan'; return; }
    const used = {}; lines.querySelectorAll('[data-line]').forEach((l) => { const v = l.querySelector('[name=batch_id]').value; if (v) used[v] = (used[v] || 0) + (+l.querySelector('[name=qty]').value || 0); });
    for (const b of avail.filter((x) => x.food_name === food)) { if (need <= 0) break; const free = Math.round((b.remaining - (used[b.id] || 0)) * 1000) / 1000; if (free <= 0) continue; const take = Math.min(free, need); addLine(b.id, take); need = Math.round((need - take) * 1000) / 1000; }
    if (need > 0) { err.hidden = false; err.textContent = `Stok ${food} tidak mencukupi; kekurangan ${fmtNum(need)}. Baris yang tersedia sudah dialokasikan.`; }
    m.el.querySelector('#fq').value = ''; total();
  });
  m.el.querySelector('#save').onclick = (ev) => busy(ev.target, async () => {
    const err = m.el.querySelector('#fe'); err.hidden = true;
    const bad = [...form.querySelectorAll('[required]')].find((i) => !i.value.trim());
    if (bad) { bad.focus(); err.hidden = false; err.textContent = 'Lengkapi semua kolom wajib (bertanda *)'; return; }
    if (pp.uploading() || pr.uploading()) { err.hidden = false; err.textContent = 'Tunggu hingga unggahan selesai'; return; }
    const body = {}; ['dist_at', 'beneficiary_id', 'location', 'method', 'people_count', 'portions', 'staff', 'drive_url', 'notes'].forEach((k) => (body[k] = form.elements[k].value)); body.photos = pp.get(); body.receipt = pr.get();
    if (!edit) { body.items = [...lines.querySelectorAll('[data-line]')].map((l) => formValues(l)); if (!body.items.length) { err.hidden = false; err.textContent = 'Tambahkan minimal satu batch makanan'; return; } }
    try { const r = edit ? await api('/distributions/' + id, { method: 'PUT', body }) : await api('/distributions', { method: 'POST', body, key }); toast(`Distribusi ${r.code} tersimpan`); m.close(); reload(); }
    catch (e) { err.hidden = false; err.textContent = e.message; err.scrollIntoView({ block: 'nearest' }); }
  });
}
