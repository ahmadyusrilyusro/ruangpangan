import { api, esc, modal, toast, busy, fmtDate, upload } from './core.js';

/* Ketersediaan anggota Aksanara: lencana di kartu, riwayat, pengajuan perubahan (anggota), keputusan (President/admin), ubah langsung (admin). */
export const AV = { st: null, async load() { this.st = await api('/availability'); } };
const CLS = { 'Siap Berdampak': 'ok', 'Dispensasi Dalkot': 'warn', 'Dispensasi Lukot': 'warn', 'Gagal Berkomitmen': 'bad' };
const PATH = { ok: '<path d="M5 12l5 5 9-10"/>', 'Dispensasi Dalkot': '<path d="M12 21s7-6 7-11a7 7 0 0 0-14 0c0 5 7 11 7 11z"/><circle cx="12" cy="10" r="2.5"/>', 'Dispensasi Lukot': '<path d="M22 2L11 13M22 2l-7 20-4-9-9-4z"/>', bad: '<path d="M6 6l12 12M18 6L6 18"/>' };
export const badge = (label) => `<span class="av av-${CLS[label] || 'ok'}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${PATH[label] || PATH[CLS[label]] || PATH.ok}</svg>${esc(label)}</span>`;
export const cardBadge = (no) => badge(AV.st?.map?.[no]?.label || 'Siap Berdampak');
const LAIN = 'Kegiatan mahasiswa lainnya';
const catTxt = (h) => (h.category === LAIN ? `${LAIN}: ${h.category_lain}` : h.category);
const range = (s, e) => `${fmtDate(s)} – ${e ? fmtDate(e) : 'sekarang'}`;
const detail = (h) => `${h.category ? `<div class="small"><b>${esc(catTxt(h))}</b> · ${esc(h.reason)}</div>` : ''}${h.prov ? `<div class="small muted">${esc(h.kab)}, ${esc(h.prov)}</div>` : ''}${h.attachment ? `<a class="small" href="/uploads/${esc(h.attachment)}" target="_blank" rel="noopener">Lihat lampiran</a>` : ''}`;
const sel = (name, items, ph) => `<select class="in" name="${name}"><option value="">${esc(ph)}</option>${items.map((i) => `<option value="${esc(i.kode ?? i)}">${esc(i.nama ?? i)}</option>`).join('')}</select>`;
const fld = (label, inner, id = '') => `<div ${id ? `data-w="${id}"` : ''} style="margin-bottom:10px"><label class="f">${esc(label)}</label>${inner}</div>`;

/* formulir: mode 'request' (anggota, lampiran wajib) atau 'admin' (ubah langsung) */
async function openForm(mode, no, done) {
  const provs = await api('/wilayah'); const adm = mode === 'admin';
  const m = modal(adm ? 'Ubah Ketersediaan' : 'Ajukan Ubah Ketersediaan', `<form id="avf"><div class="alert err" id="ave" hidden></div>
    ${fld('Label *', sel('label', ['Dispensasi Dalkot', 'Dispensasi Lukot', 'Gagal Berkomitmen'], 'Pilih label…'))}
    ${fld('Kategori alasan *', sel('category', AV.st.cats, 'Pilih kategori…'))}${fld('Kegiatan mahasiswa lainnya (isi sendiri) *', '<input class="in" name="category_lain" maxlength="100">', 'lain')}
    ${fld('Penjelasan alasan *', '<textarea class="in" name="reason" maxlength="500" rows="3"></textarea>')}
    ${fld('Mulai berlaku *', `<input class="in" type="date" name="start_date" min="${AV.st.start}">`)}${fld('Berlaku sampai *', '<input class="in" type="date" name="end_date">', 'end')}
    <div data-w="loc"><div class="small muted" style="margin-bottom:6px">Dalkot = Bandar Lampung dan sekitarnya (Provinsi Lampung). Lukot = luar Bandar Lampung.</div>${fld('Provinsi tempat menjalankan *', sel('prov', provs, 'Pilih provinsi…'))}${fld('Kota/Kabupaten tempat menjalankan *', sel('kab', [], 'Pilih kota/kabupaten…'))}</div>
    ${fld('Lampiran * (1 foto, maks 3 MB)', '<input class="in" type="file" name="file" accept="image/*">')}</form>`,
  { footer: `<button class="btn ghost" data-close>Batal</button><button class="btn" id="avs">${adm ? 'Simpan' : 'Kirim Pengajuan'}</button>` });
  const f = m.el.querySelector('#avf'); const g = (n) => f.elements[n]; const w = (id) => f.querySelector(`[data-w=${id}]`);
  const view = () => { w('lain').hidden = g('category').value !== LAIN; const gagal = g('label').value === 'Gagal Berkomitmen'; w('end').hidden = gagal; w('loc').hidden = gagal; };
  g('label').onchange = g('category').onchange = view; view();
  g('prov').onchange = async () => { g('kab').innerHTML = '<option value="">Pilih kota/kabupaten…</option>'; if (g('prov').value) for (const k of await api('/wilayah?parent=' + g('prov').value)) g('kab').insertAdjacentHTML('beforeend', `<option value="${esc(k.kode)}">${esc(k.nama)}</option>`); };
  m.el.querySelector('#avs').onclick = (ev) => busy(ev.target, async () => {
    const er = m.el.querySelector('#ave'); er.hidden = true;
    try {
      let attachment = ''; const file = g('file').files[0]; if (!file) throw new Error('Lampiran foto wajib diunggah'); if (!/^image\//.test(file.type) && !/\.(jpe?g|png|webp|hei[cf])$/i.test(file.name)) throw new Error('Lampiran harus berupa foto'); if (file.size > 3 * 1024 * 1024) throw new Error('Ukuran foto maksimal 3 MB'); attachment = await upload(file, 'photo');
      const body = { label: g('label').value, category: g('category').value, category_lain: g('category_lain').value, reason: g('reason').value, start_date: g('start_date').value, end_date: g('end_date').value || null, prov: { kode: g('prov').value }, kab: { kode: g('kab').value }, attachment };
      await api(adm ? '/availability/' + no : '/availability-requests', { method: 'POST', body }); toast(adm ? 'Ketersediaan tersimpan' : 'Pengajuan terkirim'); m.close(); done();
    } catch (z) { er.hidden = false; er.textContent = z.message; }
  });
}

/* kartu anggota: riwayat ketersediaan pada kepengurusan ini */
export async function openAvail(no, { id, reload, edit } = {}) {
  const d = await api('/availability/' + encodeURIComponent(no)); const mine = AV.st?.me === no;
  const cur = d.history.find((h) => h.start_date <= d.today && (!h.end_date || h.end_date >= d.today));
  const reqs = mine ? (await api('/availability-requests')).rows.slice(0, 3) : [];
  const m = modal(d.name, `<div style="margin-bottom:10px">${cur ? badge(cur.label) : ''}</div>
    ${d.pending ? `<div class="alert" style="margin-bottom:10px">Pengajuan menunggu keputusan President: <b>${esc(d.pending.label)}</b></div>` : ''}
    <h4 style="margin:6px 0">Riwayat Ketersediaan · Aksanara</h4><ul class="av-list">${[...d.history].reverse().map((h) => `<li class="av-it"><div class="av-h">${badge(h.label)}<span class="small muted">${range(h.start_date, h.end_date)}${h === cur ? ' · saat ini' : ''}</span></div>${detail(h)}${d.is_admin && h.id ? `<button class="btn ghost sm" data-del="${h.id}">Hapus</button>` : ''}</li>`).join('')}</ul>
    ${reqs.length ? `<h4 style="margin:12px 0 6px">Pengajuan saya</h4>${reqs.map((x) => `<div class="small" style="margin-bottom:4px">${esc(x.label)} · ${range(x.start_date, x.end_date)} · <b>${esc(x.status)}</b>${x.decision_note ? ` · ${esc(x.decision_note)}` : ''}</div>`).join('')}` : ''}`,
  { footer: `<button class="btn ghost" data-close>Tutup</button>${d.can_request ? '<button class="btn" id="avr">Ajukan Ubah Ketersediaan</button>' : ''}${d.is_admin ? '<button class="btn ghost" id="ava">Ubah Ketersediaan</button>' : ''}${d.is_admin && id ? '<button class="btn ghost" id="avm">Ubah Anggota</button>' : ''}` });
  const after = async () => { await AV.load(); reload?.(); };
  m.el.querySelector('#avr')?.addEventListener('click', () => { m.close(); openForm('request', no, after); });
  m.el.querySelector('#ava')?.addEventListener('click', () => { m.close(); openForm('admin', no, after); });
  m.el.querySelector('#avm')?.addEventListener('click', () => { m.close(); edit?.(); });
  m.el.addEventListener('click', async (e) => { const b = e.target.closest('[data-del]'); if (!b || !confirm('Hapus periode ini dari riwayat?')) return; await api('/availability-entry/' + b.dataset.del, { method: 'DELETE' }); toast('Periode dihapus'); m.close(); await after(); });
}

/* antrean pengajuan (President dan admin) */
export async function openQueue(reload) {
  const rows = (await api('/availability-requests')).rows;
  const item = (x) => `<div class="card" style="padding:12px;margin-bottom:10px" data-r="${x.id}"><div class="av-h"><b>${esc(x.name)}</b> ${badge(x.label)}<span class="small muted">${esc(x.status)}</span></div><div class="small muted">${range(x.start_date, x.end_date)}</div>${detail(x)}
    ${x.status === 'Menunggu' ? `<input class="in" data-note placeholder="Catatan (wajib bila menolak)" maxlength="300" style="margin:8px 0"><button class="btn sm" data-ok>Setujui</button> <button class="btn ghost sm" data-no>Tolak</button>` : `<div class="small muted">${esc(x.decided_by)}${x.decision_note ? ' · ' + esc(x.decision_note) : ''}</div>`}</div>`;
  const m = modal('Pengajuan Ketersediaan', rows.length ? rows.map(item).join('') : '<div class="muted">Belum ada pengajuan.</div>', { footer: '<button class="btn ghost" data-close>Tutup</button>' });
  m.el.addEventListener('click', (e) => { const b = e.target.closest('[data-ok],[data-no]'); if (!b) return; const c = b.closest('[data-r]'); busy(b, async () => {
    try { await api(`/availability-requests/${c.dataset.r}/decide`, { method: 'POST', body: { approve: b.hasAttribute('data-ok'), note: c.querySelector('[data-note]').value } }); toast('Keputusan tersimpan'); m.close(); await AV.load(); reload?.(); } catch (z) { toast(z.message, 'err'); }
  }); });
}
