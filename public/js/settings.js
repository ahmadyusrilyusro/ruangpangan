import { eyeify, state, api, esc, icon, fmtDT, fmtDate, opts, field, badge, empty, listPage, modal, toast, busy, can, uuid } from './core.js';

const HF = [['rupiah_idr', 'Estimasi rupiah diselamatkan (Rp, angka penuh)'], ['projects', 'Project dijalankan'], ['volunteers', 'Relawan bergabung'], ['partners', 'Mitra kolaborasi'], ['portions', 'Porsi dibagikan & diselamatkan'], ['people', 'Penerima manfaat (orang)'], ['kg', 'Berat makanan diselamatkan (kg)'], ['co2e', 'Emisi CO₂ dicegah (kg CO₂e)'], ['rupiah', 'Estimasi rupiah diselamatkan (juta Rp)']];
const ROLE = { admin: 'Administrator', staff: 'Staf Operasional', viewer: 'Manajemen / Viewer' };

export function profilePage(el) {
  el.innerHTML = `<div class="pagehead"><div><h2>Profil</h2><p>Informasi akun dan kata sandi Anda.</p></div></div><div id="tab"></div>`; profil(el.querySelector('#tab'));
}
export default async function (el) {
  if (!can('admin')) { el.innerHTML = '<div class="card empty"><b>Akses terbatas</b>Pengaturan hanya untuk administrator.</div>'; return; }
  const tabs = [['users', 'Pengguna'], ['app', 'Aplikasi'], ['audit', 'Jejak Audit']];
  el.innerHTML = `<div class="pagehead"><div><h2>Pengaturan</h2><p>Pengguna, konfigurasi aplikasi, dan jejak audit.</p></div></div><div class="tabs" id="tabs">${tabs.map(([v, l], i) => `<button data-t="${v}" class="${i ? '' : 'on'}">${l}</button>`).join('')}</div><div id="tab"></div>`;
  const tab = el.querySelector('#tab'); const show = (t) => { el.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('on', b.dataset.t === t)); tab.innerHTML = ''; ({ users, app, audit })[t](tab); };
  el.querySelector('#tabs').onclick = (e) => { const b = e.target.closest('button'); if (b) show(b.dataset.t); };
  show('users');
}

function profil(el) {
  const u = state.user;
  el.innerHTML = `<div class="grid g2"><div class="card"><h3>Informasi Akun</h3><dl class="kv"><dt>Nama</dt><dd>${esc(u.name)}</dd><dt>Username</dt><dd>${esc(u.username)}</dd><dt>Peran</dt><dd>${ROLE[u.role]}</dd></dl>
    <div class="alert info small mt" style="margin-bottom:0">${u.role === 'admin' ? 'Akses penuh ke semua modul, pengguna, dan pengaturan.' : u.role === 'staff' ? 'Dapat mencatat penerimaan & distribusi serta melihat stok, mitra, dan penerima manfaat.' : 'Hanya dapat melihat dashboard, data operasional, dan laporan.'}</div></div>
    <div class="card"><h3>Ganti Kata Sandi</h3><div class="alert err" id="pe" hidden></div><div class="fgrid">${field('Kata sandi saat ini', '<input class="in" type="password" id="p0" autocomplete="current-password">', { cls: 'full' })}${field('Kata sandi baru (min. 8 karakter)', '<input class="in" type="password" id="p1" autocomplete="new-password">', { cls: 'full' })}${field('Ulangi kata sandi baru', '<input class="in" type="password" id="p2" autocomplete="new-password">', { cls: 'full' })}</div>
    <button class="btn mt" id="ps">Simpan Kata Sandi</button></div></div>`;
  eyeify(el);
  el.querySelector('#ps').onclick = (e) => busy(e.target, async () => {
    const er = el.querySelector('#pe'); er.hidden = true; const [a, b, c] = ['p0', 'p1', 'p2'].map((i) => el.querySelector('#' + i).value);
    try { if (b !== c) throw new Error('Konfirmasi kata sandi tidak sama'); await api('/auth/password', { method: 'POST', body: { current: a, next: b } }); toast('Kata sandi berhasil diganti'); ['p0', 'p1', 'p2'].forEach((i) => (el.querySelector('#' + i).value = '')); }
    catch (x) { er.hidden = false; er.textContent = x.message; }
  });
}

function users(el) {
  const form = (r, reload) => {
    const key = uuid();
    const m = modal(r ? `Ubah Pengguna · ${r.username}` : 'Tambah Pengguna', `<div class="alert err" id="ue" hidden></div><div class="fgrid">${field('Nama lengkap', `<input class="in" id="un" maxlength="100" value="${esc(r?.name || '')}">`, { req: 1, cls: 'full' })}
      ${r ? '' : field('Username', '<input class="in" id="uu" maxlength="40" autocomplete="off">', { req: 1, hint: 'Huruf kecil, angka, titik, strip, garis bawah' })}${field('Email Google (untuk login Google)', `<input class="in" type="email" id="ue2" maxlength="120" value="${esc(r?.email || '')}">`, { hint: 'Hanya email yang terdaftar di sini yang dapat masuk dengan Google.', cls: 'full' })}${field('Peran', `<select class="in" id="ur">${opts(Object.entries(ROLE), r?.role || 'staff')}</select>`, { req: 1 })}
      ${field(r ? 'Reset kata sandi (opsional)' : 'Kata sandi awal', '<input class="in" type="password" id="up" autocomplete="new-password">', { hint: r ? 'Minimal 8 karakter. Pengguna wajib menggantinya saat login berikutnya.' : 'Opsional bila email diisi (akun khusus login Google). Minimal 8 karakter.' })}
      ${r ? field('Status', `<select class="in" id="ua">${opts([['1', 'Aktif'], ['0', 'Nonaktif']], r.active ? '1' : '0')}</select>`) : ''}</div>`, { size: 'sm', footer: '<button class="btn ghost" data-close>Batal</button><button class="btn" id="us">Simpan</button>' });
    eyeify(m.el);
    m.el.querySelector('#us').onclick = (e) => busy(e.target, async () => {
      const er = m.el.querySelector('#ue'); er.hidden = true; const g = (i) => m.el.querySelector('#' + i)?.value.trim();
      try { r ? await api('/users/' + r.id, { method: 'PUT', body: { name: g('un'), email: g('ue2'), role: g('ur'), active: g('ua') === '1', password: m.el.querySelector('#up').value } }) : await api('/users', { method: 'POST', key, body: { name: g('un'), username: g('uu'), email: g('ue2'), role: g('ur'), password: m.el.querySelector('#up').value } });
        toast('Pengguna tersimpan'); m.close(); reload(); } catch (x) { er.hidden = false; er.textContent = x.message; }
    });
  };
  el.innerHTML = `<div class="toolbar"><div class="sp"></div><button class="btn" id="au">${icon('plus')} Tambah Pengguna</button></div><div id="ul"></div>`;
  const lp = listPage(el.querySelector('#ul'), { endpoint: '/users', search: false, limit: 100, columns: [{ label: 'Nama', render: (r) => `<b>${esc(r.name)}</b><div class="small muted">${esc(r.username)}${r.email ? ' · ' + esc(r.email) : ''}</div>` }, { label: 'Peran', render: (r) => ROLE[r.role] }, { label: 'Status', render: (r) => badge(r.active ? 'Aktif' : 'Nonaktif') }, { label: 'Dibuat', render: (r) => fmtDT(r.created_at) },
    { label: '', render: () => `<div class="acts"><button class="ib" data-act="edit" aria-label="Ubah">${icon('edit')}</button></div>` }], onAction: (a, r, reload) => form(r, reload) });
  el.querySelector('#au').onclick = () => form(null, lp.reload);
}

async function app(el) {
  const s = await api('/settings');
  el.innerHTML = `<div class="card" style="max-width:720px"><h3>Konfigurasi Aplikasi</h3><div class="alert err" id="se" hidden></div><div class="fgrid">${field('Nama organisasi', `<input class="in" id="s1" maxlength="80" value="${esc(s.org_name)}">`, { req: 1 })}${field('Lokasi organisasi', `<input class="in" id="s2" maxlength="80" value="${esc(s.org_city)}">`)}
    ${field('Batas "Hampir Kedaluwarsa" (hari)', `<input class="in" type="number" min="1" max="60" id="s3" value="${esc(s.near_exp_days)}">`, { req: 1, hint: 'Batch dengan kedaluwarsa dalam N hari ditandai peringatan.' })}${field('Slogan pada laporan', `<input class="in" id="s4" maxlength="120" value="${esc(s.report_footer)}">`)}</div>
    <h3 class="mt">Capaian Historis Resmi</h3><p class="small muted" style="margin:0 0 12px">Rekap resmi organisasi sampai tanggal batas; Dashboard menampilkan rekap ini ditambah transaksi aplikasi sesudahnya. Isi angka persis seperti ingin ditampilkan (mis. 1.390, 542,9, 2000+).</p>
    <div class="fgrid">${field('Judul', `<input class="in" id="h_title" maxlength="80" value="${esc(s.hist_title)}">`)}${field('Periode', `<input class="in" id="h_period" maxlength="80" value="${esc(s.hist_period)}">`)}
    ${field('Rekap berlaku sampai tanggal', `<input class="in" type="date" id="h_cutoff" value="${esc(s.hist_cutoff)}">`, { hint: 'Transaksi aplikasi SETELAH tanggal ini ditambahkan ke capaian kumulatif.' })}
    ${field('Faktor emisi (kg CO₂e per kg makanan)', `<input class="in" id="f_co2e" value="${esc(s.factor_co2e)}">`, { hint: 'Estimasi; nilai awal dari rasio rekap historis. Ganti dengan metodologi resmi bila ada.' })}${field('Faktor nilai rupiah (Rp per kg makanan)', `<input class="in" id="f_rupiah" value="${esc(s.factor_rupiah)}">`, { hint: 'Estimasi; nilai awal dari rasio rekap historis.' })}
    ${HF.map(([k, l]) => field(l, `<input class="in" id="h_${k}" maxlength="14" value="${esc(s['hist_' + k])}">`)).join('')}</div>
    <div class="alert info small mt">Zona waktu: Asia/Jakarta (WIB) · Format tanggal DD/MM/YYYY · Satuan agregasi: kilogram. Aplikasi tidak menghitung CO₂e atau rupiah dari transaksi (belum ada metodologi konversi terdokumentasi); angka tersebut hanya tampil dari rekap historis di atas.</div>
    <button class="btn" id="ss">Simpan Pengaturan</button></div>`;
  el.querySelector('#ss').onclick = (e) => busy(e.target, async () => {
    const er = el.querySelector('#se'); er.hidden = true; const g = (i) => el.querySelector('#' + i).value.trim();
    try { state.settings = await api('/settings', { method: 'PUT', body: { org_name: g('s1'), org_city: g('s2'), near_exp_days: g('s3'), report_footer: g('s4'), hist_title: g('h_title'), hist_cutoff: g('h_cutoff'), factor_co2e: g('f_co2e'), factor_rupiah: g('f_rupiah'), hist_period: g('h_period'), ...Object.fromEntries(HF.map(([k]) => ['hist_' + k, g('h_' + k)])) } }); toast('Pengaturan tersimpan'); } catch (x) { er.hidden = false; er.textContent = x.message; }
  });
}

async function audit(el) {
  let meta = { entities: [], actions: [] }; try { meta = await api('/audit?limit=1'); } catch { /* */ }
  listPage(el, { endpoint: '/audit', limit: 20, searchPlaceholder: 'Cari pengguna, ID, rincian…',
    filters: [{ key: 'action', label: 'Aksi', options: meta.actions }, { key: 'entity', label: 'Objek', options: meta.entities }, { key: 'from', label: 'Dari', type: 'date' }, { key: 'to', label: 'Sampai', type: 'date' }],
    columns: [{ label: 'Waktu', render: (r) => `<span class="nowrap">${fmtDT(r.created_at)}</span>` }, { label: 'Pengguna', render: (r) => esc(r.username) || '–' }, { label: 'Aksi', render: (r) => `<span class="badge ${/BATAL|GAGAL|PENYESUAIAN/.test(r.action) ? 'b-warn' : 'b-part'}">${esc(r.action)}</span>` },
      { label: 'Objek', render: (r) => esc(r.entity) }, { label: 'ID', render: (r) => esc(r.entity_id) }, { label: 'Rincian', render: (r) => `<div class="clip" style="max-width:320px" title="${esc(r.detail)}">${esc(r.detail)}</div>` }, { label: 'IP', render: (r) => `<span class="muted small">${esc(r.ip)}</span>` }],
    empty: () => empty('Belum ada aktivitas', 'Aktivitas pengguna akan tercatat di sini.') });
}
