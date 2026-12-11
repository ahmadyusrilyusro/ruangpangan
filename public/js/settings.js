import { ROLE, eyeify, state, api, esc, icon, fmtDT, fmtDate, opts, field, badge, empty, listPage, modal, toast, busy, can, uuid, confirmBox } from './core.js';

const HF = [['rupiah_idr', 'Estimasi rupiah diselamatkan (Rp, angka penuh)'], ['projects', 'Project dijalankan'], ['volunteers', 'Relawan bergabung'], ['partners', 'Mitra kolaborasi'], ['portions', 'Porsi dibagikan & diselamatkan'], ['people', 'Penerima manfaat (orang)'], ['kg', 'Berat makanan diselamatkan (kg)'], ['co2e', 'Emisi CO₂ dicegah (kg CO₂e)'], ['rupiah', 'Estimasi rupiah diselamatkan (juta Rp)']];

export default async function (el) {
  if (!can('admin')) { el.innerHTML = '<div class="card empty"><b>Akses terbatas</b>Pengaturan hanya untuk administrator.</div>'; return; }
  const tabs = [['users', 'Pengguna'], ['akses', 'Otorisasi Menu'], ['konten', 'Manajemen Konten'], ['profil', 'Kelengkapan Profil'], ['donasi', 'Pengaturan Donasi'], ['impacts', 'Papan IMPACTS'], ['impakt', 'Aktivitas IMPACTS'], ['presensi', 'Presensi'], ['fakultas', 'Fakultas per Universitas'], ['app', 'Aplikasi'], ['audit', 'Jejak Audit']];
  el.innerHTML = `<div class="pagehead"><div><h2>Pengaturan</h2><p>Pengguna, kelengkapan profil, pengaturan donasi, konfigurasi aplikasi, dan jejak audit.</p></div></div><div class="tabs" id="tabs">${tabs.map(([v, l], i) => `<button data-t="${v}" class="${i ? '' : 'on'}">${l}</button>`).join('')}</div><div id="tab"></div>`;
  const tab = el.querySelector('#tab'); const show = (t) => { el.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('on', b.dataset.t === t)); tab.innerHTML = ''; ({ users, akses, profil, donasi, impacts, impakt: aktivitasImpacts, presensi: (e) => import('./presensi.js').then((m) => m.adminPanel(e)), konten: (e) => import('./konten.js').then((m) => m.adminPanel(e)), fakultas, app, audit })[t](tab); };
  el.querySelector('#tabs').onclick = (e) => { const b = e.target.closest('button'); if (b) show(b.dataset.t); };
  show('users');
}

/* Otorisasi Menu: nama yang boleh MENAMBAH data per menu. Melihat: semua; mengubah/menghapus: administrator saja. */
async function akses(el) {
  el.innerHTML = '<div class="skeleton">Memuat dampak…</div>';
  const draw = async () => {
    let d; try { d = await api('/akses'); } catch (e) { el.innerHTML = `<div class="card empty"><b>Gagal memuat</b>${esc(e.message)}</div>`; return; }
    el.innerHTML = `<div class="alert info small mt">Semua pengguna dapat <b>melihat</b> menu sesuai kewenangannya. <b>Menambah</b> data hanya untuk nama yang dicantumkan di bawah (administrator selalu boleh). <b>Mengubah dan menghapus</b> hanya administrator.</div>
      <div class="card flush mt"><div class="table-wrap"><table class="t"><thead><tr><th>Menu</th><th>Boleh menambah / memakai</th><th></th></tr></thead><tbody>${d.menus.map((m) => `<tr><td><b>${esc(m.label)}</b></td><td>${m.users.length ? m.users.map((u) => `<span class="badge b-gray" style="margin:2px">${esc(u.name)}</span>`).join('') : '<span class="muted">Administrator saja</span>'}</td><td><button class="btn ghost" data-m="${m.id}">Atur</button></td></tr>`).join('')}</tbody></table></div></div>`;
    el.onclick = (e) => { const b = e.target.closest('[data-m]'); if (!b) return; const m = d.menus.find((x) => x.id === b.dataset.m); form(m, d.users); };
  };
  const form = (m, users) => {
    const sel = new Set(m.users.map((u) => u.id));
    const md = modal(`Boleh Menambah · ${m.label}`, `<div class="alert err" id="ae" hidden></div><input class="in" id="aq" placeholder="Cari nama…" autocomplete="off"><div id="al" style="max-height:340px;overflow:auto;margin-top:10px"></div><div class="small muted" id="an" style="margin-top:8px"></div>`, { size: 'wide', footer: '<button class="btn ghost" data-close>Batal</button><button class="btn" id="as">Simpan</button>' });
    const list = md.el.querySelector('#al'), cnt = () => { md.el.querySelector('#an').textContent = `${sel.size} nama dipilih`; };
    const paint = () => { const q = md.el.querySelector('#aq').value.toLowerCase(); list.innerHTML = users.filter((u) => !q || `${u.name} ${u.username}`.toLowerCase().includes(q)).map((u) => `<label style="display:flex;gap:10px;align-items:center;padding:6px 4px;cursor:pointer"><input type="checkbox" value="${u.id}" ${sel.has(u.id) ? 'checked' : ''}><span>${esc(u.name)} <span class="small muted">· ${esc(u.username)} · ${esc(ROLE[u.role] || u.role)}</span></span></label>`).join('') || '<div class="muted small">Tidak ditemukan.</div>'; cnt(); };
    md.el.querySelector('#aq').oninput = paint; list.onchange = (e) => { const id = Number(e.target.value); e.target.checked ? sel.add(id) : sel.delete(id); cnt(); }; paint();
    md.el.querySelector('#as').onclick = (x) => busy(x.target, async () => {
      const er = md.el.querySelector('#ae'); er.hidden = true;
      try { await api('/akses/' + m.id, { method: 'PUT', body: { user_ids: [...sel] } }); toast('Otorisasi tersimpan'); md.close(); draw(); } catch (z) { er.hidden = false; er.textContent = z.message; }
    });
  };
  draw();
}

function users(el) {
  const form = (r, reload) => {
    const key = uuid();
    const m = modal(r ? `Ubah Pengguna · ${r.username}` : 'Tambah Pengguna', `<div class="alert err" id="ue" hidden></div><div class="fgrid">${field('Nama lengkap', `<input class="in" id="un" maxlength="100" value="${esc(r?.name || '')}">`, { req: 1, cls: 'full' })}
      ${r ? '' : field('Username', '<input class="in" id="uu" maxlength="40" autocomplete="off">', { req: 1, hint: 'Huruf kecil, angka, titik, strip, garis bawah' })}${field('Nomor ID Anggota', `<input class="in" id="umn" maxlength="10" placeholder="HDLRP2005" value="${esc(r?.member_no || '')}">`, { hint: 'Dari daftar resmi. Kosong = dicocokkan otomatis dari nama.' })}${field('Email Google (untuk login Google)', `<input class="in" type="email" id="ue2" maxlength="120" value="${esc(r?.email || '')}">`, { hint: 'Hanya email yang terdaftar di sini yang dapat masuk dengan Google.', cls: 'full' })}${field('Kewenangan', `<select class="in" id="ur">${opts(Object.entries(ROLE), r?.role || 'reguler')}</select>`, { req: 1, hint: 'Administrator: seluruh hak akses. Executive (President & Vice President): + menambah agenda dan mitra. Reguler: semua menu, mencatat terima dan distribusi. Alumni: hanya Homepage, Struktur Organisasi, Direktori Alumni, dan Profil.' })}
      ${field(r ? 'Reset kata sandi (opsional)' : 'Kata sandi awal', '<input class="in" type="password" id="up" autocomplete="new-password">', { hint: r ? 'Minimal 8 karakter. Pengguna wajib menggantinya saat login berikutnya.' : 'Opsional bila email diisi (akun khusus login Google). Minimal 8 karakter.' })}
      ${r ? field('Status', `<select class="in" id="ua">${opts([['1', 'Aktif'], ['0', 'Nonaktif']], r.active ? '1' : '0')}</select>`) : ''}
      ${r ? field('Label di Direktori Alumni', `<select class="in" id="udl">${opts([['', 'Otomatis'], ['Aktif', 'Aktif'], ['Alumni', 'Alumni'], ['Gagal', 'Gagal']], r.dir_label || '')}</select>`, { hint: 'Otomatis: Aktif bila tercantum di struktur Aksanara, selain itu Alumni. Pilih Gagal bila anggota tidak menuntaskan komitmen.' }) : ''}</div>`, { size: 'sm', footer: '<button class="btn ghost" data-close>Batal</button><button class="btn" id="us">Simpan</button>' });
    eyeify(m.el);
    m.el.querySelector('#us').onclick = (e) => busy(e.target, async () => {
      const er = m.el.querySelector('#ue'); er.hidden = true; const g = (i) => m.el.querySelector('#' + i)?.value.trim();
      try { r ? await api('/users/' + r.id, { method: 'PUT', body: { name: g('un'), member_no: g('umn'), email: g('ue2'), role: g('ur'), active: g('ua') === '1', dir_label: g('udl'), password: m.el.querySelector('#up').value } }) : await api('/users', { method: 'POST', key, body: { name: g('un'), member_no: g('umn'), username: g('uu'), email: g('ue2'), role: g('ur'), password: m.el.querySelector('#up').value } });
        toast('Pengguna tersimpan'); m.close(); reload(); } catch (x) { er.hidden = false; er.textContent = x.message; }
    });
  };
  const DESC = { admin: 'Akses penuh, termasuk Pengaturan dan pengelolaan pengguna.', executive: 'President & Vice President: dapat menambah agenda dan mitra.', reguler: 'Semua menu, tanpa menambah mitra/agenda; hanya melapor dan menerima.', alumni: 'Hanya Homepage, Struktur Organisasi, Direktori Alumni, dan Profil.' };
  const roleForm = (r, reload) => {
    const m = modal(`Ubah Kewenangan · ${r.name}`, `<div class="alert err" id="re" hidden></div>${field('Kewenangan', `<select class="in" id="rr">${opts(Object.entries(ROLE).map(([v, l]) => [v, l]), r.role)}</select>`, { req: 1 })}<p class="small muted" id="rd" style="margin:8px 0 0"></p>`, { size: 'sm', footer: '<button class="btn ghost" data-close>Batal</button><button class="btn" id="rs">Simpan</button>' });
    const sel = m.el.querySelector('#rr'); const dd = () => { m.el.querySelector('#rd').textContent = DESC[sel.value] || ''; }; sel.onchange = dd; dd();
    m.el.querySelector('#rs').onclick = (e) => busy(e.target, async () => {
      const er = m.el.querySelector('#re'); er.hidden = true;
      try { await api('/users/' + r.id, { method: 'PUT', body: { name: r.name, member_no: r.member_no || '', email: r.email || '', role: sel.value, active: !!r.active } }); toast('Kewenangan diperbarui'); m.close(); reload(); } catch (x) { er.hidden = false; er.textContent = x.message; }
    });
  };
  el.innerHTML = `<div class="toolbar"><div class="sp"></div><button class="btn" id="au">${icon('plus')} Tambah Pengguna</button></div><div id="ul"></div>`;
  const lp = listPage(el.querySelector('#ul'), { endpoint: '/users', search: false, limit: 100, columns: [{ label: 'Nama', render: (r) => `<div style="display:flex;align-items:center;gap:10px"><span class="avatar" style="width:34px;height:34px;flex:none;overflow:hidden">${r.photo ? `<img src="/uploads/${encodeURIComponent(r.photo)}" alt="" loading="lazy">` : esc(r.name.split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase())}</span><div><b>${esc(r.name)}</b><div class="small muted">${esc(r.username)}${r.member_no ? ' · ' + esc(r.member_no) : ''}${r.email ? ' · ' + esc(r.email) : ''}</div></div></div>` }, { label: 'Kewenangan', render: (r) => ROLE[r.role] }, { label: 'Label', render: (r) => `<span class="badge ${r.label === 'Aktif' ? 'b-ok' : r.label === 'Gagal' ? 'b-fail' : 'b-gray'}">${esc(r.label)}</span>${r.dir_label ? '' : ' <span class="small muted">otomatis</span>'}` }, { label: 'Status', render: (r) => badge(r.active ? 'Aktif' : 'Nonaktif') }, { label: 'Dibuat', render: (r) => fmtDT(r.created_at) },
    { label: '', render: () => `<div class="acts"><button class="ib" data-act="role" title="Ubah kewenangan" aria-label="Ubah kewenangan">${icon('pen')}</button><button class="ib" data-act="profile" title="Ubah profil pengguna" aria-label="Ubah profil pengguna">${icon('edit')}</button><button class="ib" data-act="edit" title="Ubah akun (nama, status, reset kata sandi)" aria-label="Ubah akun">${icon('user')}</button></div>` }],
    onAction: (a, r, reload) => (a === 'role' ? roleForm(r, reload) : a === 'profile' ? (location.hash = '#/profile/' + r.id) : form(r, reload)) });
  el.querySelector('#au').onclick = () => form(null, lp.reload);
}

/* Fakultas apa saja yang tersedia pada tiap universitas (menjadi pilihan dropdown Fakultas di Profil) */
async function fakultas(el) {
  const d = await api('/fakultas-univ');
  el.innerHTML = `<div class="card" style="max-width:900px"><h3>Fakultas per Universitas</h3><p class="small muted" style="margin:0 0 12px">Centang fakultas yang ada di tiap universitas. Pilihan ini muncul di dropdown Fakultas pada Profil. Opsi "Lainnya" selalu tersedia.</p><div class="alert err" id="fe" hidden></div>
    ${d.universitas.map((u) => `<div style="margin-bottom:14px" data-u="${esc(u)}"><b>${esc(u)}</b><div style="display:flex;flex-wrap:wrap;gap:6px 16px;margin-top:6px">${d.fakultas.map((f) => `<label class="chk" style="margin:0"><input type="checkbox" value="${esc(f)}" ${(d.map[u] || []).includes(f) ? 'checked' : ''}> ${esc(f)}</label>`).join('')}</div></div>`).join('')}
    <button class="btn" id="fs">Simpan</button></div>`;
  el.querySelector('#fs').onclick = async (ev) => { const map = {}; el.querySelectorAll('[data-u]').forEach((b) => { map[b.dataset.u] = [...b.querySelectorAll('input:checked')].map((i) => i.value); }); const er = el.querySelector('#fe'); er.hidden = true;
    try { await busy(ev.target, () => api('/fakultas-univ', { method: 'PUT', body: { map } })); toast('Pengaturan fakultas tersimpan'); } catch (z) { er.hidden = false; er.textContent = z.message; } };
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

/* pemantauan kelengkapan profil: siapa yang sudah lengkap, belum lengkap, dan belum mulai */
async function profil(el) {
  el.innerHTML = '<div class="skeleton">Memuat dampak…</div>';
  let data; try { data = await api('/profile-progress'); } catch (e) { el.innerHTML = `<div class="card empty"><b>Gagal memuat</b>${esc(e.message)}</div>`; return; }
  const S = data.summary; const st = { status: '', q: '', so: '' }; const KP = ['Perdana', 'Bhavana', 'Naladhipa', 'Mahavira', 'Ghamakarta', 'Saivara', 'Aksanara'];
  const pill = (s) => `<span class="badge ${s === 'Lengkap' ? 'b-ok' : s === 'Belum lengkap' ? 'b-gold' : 'b-warn'}">${esc(s)}</span>`;
  el.innerHTML = `<div class="grid g4" style="margin-bottom:14px">${[['Total pengguna', S.total, ''], ['Lengkap', S.lengkap, 'ok'], ['Belum lengkap', S.belum_lengkap, 'gold'], ['Belum mulai', S.belum_mulai, 'warn']].map(([l, v, c]) => `<div class="card" style="padding:14px 16px"><div class="small muted">${l}</div><div style="font-size:26px;font-weight:700">${v}</div>${S.total && l !== 'Total pengguna' ? `<div class="small muted">${Math.round((v / S.total) * 100)}%</div>` : ''}</div>`).join('')}</div>
    <div class="toolbar"><div class="search">${icon('search')}<input class="in" id="pp-q" placeholder="Cari nama, username, atau posisi…"></div>
      <div><select class="in" id="pp-s">${opts(['Belum mulai', 'Belum lengkap', 'Lengkap'], '', 'Semua status')}</select></div>
      <div><select class="in" id="pp-so" title="Nama yang tercantum di Struktur Organisasi Ruang Pangan pada kepengurusan tersebut">${opts(KP, '', 'Semua Struktur Organisasi')}</select></div><div class="sp"></div>
      <span class="small muted" id="pp-n"></span><a class="btn ghost" id="pp-x" href="#">${icon('download')} Excel</a><a class="btn ghost" id="pp-c" href="#">${icon('download')} CSV</a></div>
    <div class="card" style="padding:0;overflow:auto"><table class="t"><thead><tr><th>Nama</th><th>Posisi</th><th>Status</th><th>Wajib kosong</th><th>Yang belum diisi</th><th>Terakhir diubah</th></tr></thead><tbody id="pp-b"></tbody></table></div>
    <p class="small muted" style="margin-top:10px">Wajib kosong = jumlah isian wajib yang belum terisi. Pekerjaan dan TikTok bersifat opsional dan tidak dihitung.</p>`;
  let draw = () => {
    const q = st.q.toLowerCase(); const rows = data.rows.filter((r) => (!st.status || r.status === st.status) && (!st.so || (r.so || []).includes(st.so)) && (!q || `${r.name} ${r.username} ${r.title} ${r.member_no}`.toLowerCase().includes(q)));
    el.querySelector('#pp-b').innerHTML = rows.length ? rows.map((r) => `<tr><td><b>${esc(r.name)}</b><div class="small muted">${esc(r.username)}${r.member_no ? ' · ' + esc(r.member_no) : ''}</div></td><td>${esc(r.title || '–')}</td><td>${pill(r.status)}</td><td>${r.kosong || '–'}</td>
      <td class="small">${r.missing.length ? esc(r.missing.slice(0, 3).join(', ')) + (r.missing.length > 3 ? ` <span class="muted" title="${esc(r.missing.join(', '))}">+${r.missing.length - 3} lainnya</span>` : '') : '<span class="muted">Semua terisi</span>'}</td><td class="small nowrap">${r.updated_at ? fmtDT(r.updated_at) : '–'}</td></tr>`).join('') : '<tr><td colspan="6" class="muted" style="padding:20px;text-align:center">Tidak ada data.</td></tr>';
  };
  const links = () => { const qs = (f) => `/api/profile-progress/export?format=${f}${st.so ? '&so=' + encodeURIComponent(st.so) : ''}`; el.querySelector('#pp-x').href = qs('xlsx'); el.querySelector('#pp-c').href = qs('csv'); };
  const draw0 = draw; draw = () => { draw0(); links(); const k = data.rows.filter((r) => (!st.status || r.status === st.status) && (!st.so || (r.so || []).includes(st.so)) && (!st.q || `${r.name} ${r.username} ${r.title} ${r.member_no}`.toLowerCase().includes(st.q.toLowerCase()))).length; el.querySelector('#pp-n').textContent = `${k} pengguna`; };
  el.querySelector('#pp-so').onchange = (e) => { st.so = e.target.value; draw(); };
  el.querySelector('#pp-q').oninput = (e) => { st.q = e.target.value; draw(); }; el.querySelector('#pp-s').onchange = (e) => { st.status = e.target.value; draw(); }; draw();
}

/* Pengaturan Donasi: project → donatur, bentuk donasi, varian; tiap varian bisa punya beberapa satuan (pcs, box, …) dengan berat/rupiah/emisi per satuan */
async function donasi(el) {
  el.innerHTML = '<div class="skeleton">Memuat dampak…</div>';
  let data; try { data = await api('/fr/projects'); } catch (e) { el.innerHTML = `<div class="card empty"><b>Gagal memuat</b>${esc(e.message)}</div>`; return; }
  const projects = data.projects.filter((p) => !p.deleted).map((p) => ({ ...p, variants: p.variants.filter((v) => v.active).map((v) => ({ ...v, units: v.units.filter((u) => u.active) })) }));
  const n = (v) => (v == null ? '<span class="muted">belum diatur</span>' : String(v).replace('.', ','));
  const rpf = (v) => (v == null ? n(null) : 'Rp' + String(Math.round(v)).replace(/\B(?=(\d{3})+(?!\d))/g, '.'));
  const num = (v) => (v == null || v === '' ? null : v);
  const unitRow = (u = {}) => `<div class="fgrid" style="grid-template-columns:1fr 1fr 1.2fr 1.2fr 1.2fr auto;align-items:end;margin-bottom:6px" data-u><select class="in" data-k="unit">${opts(data.units, u.unit || 'pcs')}</select><input class="in" data-k="kg_per_unit" type="number" min="0" step="any" placeholder="kg/satuan" value="${u.kg_per_unit ?? ''}"><input class="in" data-k="rupiah_per_unit" type="number" min="0" step="any" placeholder="Rp/satuan" value="${u.rupiah_per_unit ?? ''}"><input class="in" data-k="co2e_per_unit" type="number" min="0" step="any" placeholder="kg CO₂e/satuan" value="${u.co2e_per_unit ?? ''}"><input class="in" data-k="pcs_per_unit" type="number" min="0" step="any" placeholder="isi (pcs)" title="Berapa pcs dalam 1 satuan ini (mis. 1 box = 12 pcs). Kosongkan untuk satuan pcs." value="${u.pcs_per_unit ?? ''}"><button type="button" class="ib" data-ru aria-label="Hapus satuan">×</button></div>`;
  const varBlock = (v = {}) => `<div class="card" style="padding:12px;margin-bottom:10px" data-v="${esc(v.id || '')}"><div style="display:flex;gap:8px;align-items:center;margin-bottom:8px"><input class="in" data-k="name" maxlength="80" placeholder="Nama varian (mis. Nanas HC10)" value="${esc(v.name || '')}" style="flex:1"><button type="button" class="btn danger" data-rv>Hapus varian</button></div>
    <div class="small muted fgrid" style="grid-template-columns:1fr 1fr 1.2fr 1.2fr 1.2fr auto;margin-bottom:4px"><span>Satuan</span><span>Berat (kg)</span><span>Rupiah</span><span>Emisi (kg CO₂e)</span><span>Isi per satuan (pcs)</span><span style="width:28px"></span></div><div data-us>${(v.units && v.units.length ? v.units : [{}]).map(unitRow).join('')}</div><button type="button" class="btn ghost" data-au>${icon('plus')} Tambah satuan</button></div>`;
  const form = (p) => {
    const key = uuid();
    const m = modal(p ? `Ubah Project · ${p.name}` : 'Tambah Project Donasi', `<div class="alert err" id="de" hidden></div><div class="fgrid">${field('Nama project', `<input class="in" id="dn" maxlength="120" value="${esc(p?.name || '')}" placeholder="mis. Bread Rescue x Holland Bakery">`, { req: 1, cls: 'full' })}${field('Donatur', `<input class="in" id="dd" maxlength="120" value="${esc(p?.donor || '')}">`, { req: 1 })}${field('Bentuk donasi', `<input class="in" id="df" maxlength="60" value="${esc(p?.form || '')}" placeholder="Roti / Buah / Nasi Kotak">`, { req: 1 })}
      ${field('Program', `<select class="in" id="dg">${opts([['rescue', 'Food Rescue'], ['drive', 'Food Drive']], p?.program || 'rescue')}</select>`, { hint: 'Food Drive: dipakai di Terima dan Distribusi.' })}${field('Emoji laporan', `<input class="in" id="de2" maxlength="8" value="${esc(p?.emoji || '🍽️')}">`, { hint: 'Tampil di judul narasi WhatsApp.' })}${field('Status', `<select class="in" id="da">${opts([['1', 'Aktif'], ['0', 'Nonaktif']], p ? String(p.active) : '1')}</select>`, { hint: 'Nonaktif: tidak muncul di form Aktivitas.' })}</div>
      <h3 class="mt">Varian Donasi</h3><p class="small muted" style="margin:0 0 8px">Satu varian bisa punya beberapa satuan (mis. Nanas: pcs dan box), masing-masing dengan berat, rupiah, dan emisi karbon per satuan. Perubahan hanya berlaku untuk aktivitas baru; riwayat tidak berubah. Varian atau satuan yang stoknya masih ada tidak dapat dihapus.</p>
      <div id="dv">${(p?.variants?.length ? p.variants : [{}]).map(varBlock).join('')}</div><button type="button" class="btn" id="dav">${icon('plus')} Tambah Varian</button>`, { size: 'wide', footer: '<button class="btn ghost" data-close>Batal</button><button class="btn" id="ds">Simpan</button>' });
    const dv = m.el.querySelector('#dv'); m.el.querySelector('#dav').onclick = () => dv.insertAdjacentHTML('beforeend', varBlock({}));
    dv.onclick = (e) => {
      const blk = e.target.closest('[data-v]'); if (!blk) return;
      if (e.target.closest('[data-au]')) blk.querySelector('[data-us]').insertAdjacentHTML('beforeend', unitRow({}));
      else if (e.target.closest('[data-ru]')) { if (blk.querySelectorAll('[data-u]').length > 1) e.target.closest('[data-u]').remove(); else toast('Varian minimal punya satu satuan', 'warn'); }
      else if (e.target.closest('[data-rv]')) { if (dv.children.length > 1) blk.remove(); else toast('Project minimal punya satu varian', 'warn'); }
    };
    m.el.querySelector('#ds').onclick = (e) => busy(e.target, async () => {
      const er = m.el.querySelector('#de'); er.hidden = true; const g = (i) => m.el.querySelector('#' + i).value.trim();
      const variants = [...dv.children].map((b) => ({ id: b.dataset.v || null, name: b.querySelector('[data-k=name]').value.trim(), units: [...b.querySelectorAll('[data-u]')].map((r) => { const f = (k) => r.querySelector(`[data-k=${k}]`).value.trim(); return { unit: f('unit'), kg_per_unit: num(f('kg_per_unit')), rupiah_per_unit: num(f('rupiah_per_unit')), co2e_per_unit: num(f('co2e_per_unit')), pcs_per_unit: f('unit') === 'pcs' ? null : num(f('pcs_per_unit')) }; }) }));
      const body = { name: g('dn'), donor: g('dd'), form: g('df'), emoji: g('de2'), program: g('dg'), active: g('da') === '1', variants };
      try { p ? await api('/fr/projects/' + p.id, { method: 'PUT', body }) : await api('/fr/projects', { method: 'POST', body, key }); toast('Pengaturan donasi tersimpan'); m.close(); donasi(el); } catch (x) { er.hidden = false; er.textContent = x.message; }
    });
  };
  el.innerHTML = `<div class="toolbar"><div class="sp"></div><button class="btn" id="dp">${icon('plus')} Tambah Project</button></div>
    <div class="alert info small" style="margin-bottom:14px">Isi berat, rupiah, dan emisi karbon per satuan untuk setiap varian. Satuan yang konversinya belum diatur tidak dapat dipakai di form Aktivitas Food Rescue dan Distribusi.</div>
    ${projects.length ? projects.map((p) => `<div class="card" style="margin-bottom:14px"><div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap"><h3 style="margin:0">${esc(p.emoji)} ${esc(p.name)}</h3><span class="badge b-part">${p.program === 'drive' ? 'Food Drive' : 'Food Rescue'}</span><span class="badge ${p.active ? 'b-ok' : 'b-gray'}">${p.active ? 'Aktif' : 'Nonaktif'}</span><span style="flex:1"></span><button class="btn ghost" data-e="${p.id}">${icon('pen')} Ubah</button><button class="btn danger" data-dp="${p.id}">Hapus project</button></div>
      <p class="small muted" style="margin:6px 0 10px">Donatur: <b>${esc(p.donor)}</b> · Bentuk donasi: <b>${esc(p.form)}</b></p>
      <div class="table-wrap"><table class="t"><thead><tr><th>Varian</th><th>Satuan</th><th>Berat/satuan (kg)</th><th>Rupiah/satuan</th><th>Emisi/satuan (kg CO₂e)</th><th>Isi (pcs)</th><th></th></tr></thead><tbody>${p.variants.map((v) => v.units.map((u, i) => `<tr>${i ? '' : `<td rowspan="${v.units.length}"><b>${esc(v.name)}</b></td>`}<td>${esc(u.unit)}</td><td>${n(u.kg_per_unit)}</td><td>${rpf(u.rupiah_per_unit)}</td><td>${n(u.co2e_per_unit)}</td><td>${u.pcs_per_unit > 0 && u.unit !== 'pcs' ? `1 ${esc(u.unit)} = ${n(u.pcs_per_unit)} pcs` : '<span class="muted">–</span>'}</td>${i ? '' : `<td rowspan="${v.units.length}" style="text-align:right"><button class="btn ghost" data-dv="${v.id}">Hapus varian</button></td>`}</tr>`).join('')).join('')}</tbody></table></div></div>`).join('') : empty('Belum ada project', 'Tambahkan project donasi Food Rescue atau Food Drive.')}`;
  el.querySelector('#dp').onclick = () => form(null);
  const del = async (title, message, url) => { if (!(await confirmBox({ title, message, confirmText: 'Hapus', danger: true }))) return; try { await api(url, { method: 'DELETE' }); toast('Berhasil dihapus'); donasi(el); } catch (x) { toast(x.message, 'error'); } };
  el.onclick = (e) => {
    const b = e.target.closest('[data-e],[data-dp],[data-dv]'); if (!b) return;
    if (b.dataset.e) form(projects.find((x) => String(x.id) === b.dataset.e));
    else if (b.dataset.dp) { const p = projects.find((x) => String(x.id) === b.dataset.dp); del('Hapus project?', `Project <b>${esc(p.name)}</b> beserta variannya akan dihapus dari pengaturan. Riwayat laporan tetap tersimpan.`, '/fr/projects/' + p.id); }
    else { const v = projects.flatMap((x) => x.variants).find((x) => String(x.id) === b.dataset.dv); del('Hapus varian?', `Varian <b>${esc(v.name)}</b> akan dihapus dari pengaturan. Riwayat laporan tetap tersimpan.`, '/fr/variants/' + v.id); }
  };
}

/* Pengaturan Papan IMPACTS: poin per variabel (pembobotan tercermin dari besarnya poin). Nilai bawaan = rencana awal. */
async function impacts(el) {
  el.innerHTML = '<div class="skeleton">Memuat dampak…</div>';
  let d, k, pk; try { [d, k] = await Promise.all([api('/impacts/settings'), api('/impacts/koreksi')]); pk = (await api('/akd/poin').catch(() => ({ values: {} }))).values; } catch (e) { el.innerHTML = `<div class="card empty"><b>Gagal memuat</b>${esc(e.message)}</div>`; return; }
  const PF = [['akademik_isi', 'Collaborative: mengisi survei'], ['akademik_c_tidak', 'Collaborative: tidak mengisi sampai hari H (tenggat/ditutup)'], ['akademik_p1', 'Passionate: kelompok tercepat'], ['akademik_p2', 'Passionate: kelompok tengah'], ['akademik_p3', 'Passionate: kelompok terakhir'], ['akademik_tidak', 'Passionate: tidak mengisi sampai ditutup'], ['akademik_pct1', '% anggota kelompok tercepat'], ['akademik_pct2', '% anggota kelompok tengah (sisanya terakhir)']];
  const ctl = (v) => (v.tipe === 'fib' ? `<select class="in" data-k="${v.key}" style="max-width:110px">${d.fib.map((n) => `<option value="${n}" ${n === v.value ? 'selected' : ''}>${n > 0 ? '+' : ''}${n}</option>`).join('')}</select>` : `<input class="in" data-k="${v.key}" type="number" step="${v.tipe === 'rate' ? '0.1' : '1'}" value="${v.value}" style="max-width:110px">`);
  el.innerHTML = `<div class="alert info small" style="margin-bottom:14px">Semua variabel penilaian IMPACTS diatur di sini. Poin memakai bilangan <b>Fibonacci</b> (angka negatif = pengurang). Poin yang sudah tercatat <b>tidak berubah</b> saat parameter diubah; perubahan berlaku untuk kejadian berikutnya. Untuk menerapkannya ke kuartal tertentu, pakai <b>Hitung ulang</b>. Peringkat terakhir dihitung: ${d.diperbarui ? esc(fmtDT(d.diperbarui)) : '–'}.</div>
    ${d.groups.map((g) => `<div class="card" style="margin-bottom:14px"><h3 style="margin:0 0 10px">${g.aspek} · ${esc(g.nama)}</h3>${g.items.length ? g.items.map((v) => `<div style="display:grid;grid-template-columns:1fr auto;gap:10px;align-items:center;padding:6px 0;border-bottom:1px solid var(--border)"><div>${esc(v.label)}<div class="small muted">${esc(v.unit)} · bawaan ${v.def}</div></div>${ctl(v)}</div>`).join('') : '<p class="muted" style="margin:0">Modul Task belum tersedia: skor Active bernilai 0 untuk semua anggota.</p>'}</div>`).join('')}
    <div class="alert err" id="ie" hidden></div>
    <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center"><button class="btn" id="is">Simpan Parameter</button><button class="btn ghost" id="ir">Kembalikan ke bawaan</button><span style="flex:1"></span>
      <select class="in" id="hk" style="width:auto"><option value="">Semua kuartal</option>${d.kuartal_list.map((x) => `<option value="${x}">${esc(x.replace('-', ' '))}</option>`).join('')}</select><button class="btn ghost" id="hu">Hitung ulang</button></div>
    <div class="card" style="margin-top:18px"><b>Skor Survei Kemitraan Akademik</b><div class="small muted" style="margin:4px 0 10px">Poin tiap anggota yang menandai sudah mengisi (Collaborative) dan kecepatan lapor (Passionate, baseline 60 anggota, urutan klik Sudah Isi). Poin berupa bilangan Fibonacci (boleh negatif untuk penalti). Poin yang sudah tercatat tidak berubah; gunakan Hitung ulang di Papan IMPACTS untuk menerapkannya ke riwayat.</div><div class="fgrid">${PF.map(([k, l]) => field(l, `<input class="in" type="number" data-pk="${k}" value="${pk[k] ?? ''}">`)).join('')}</div><div style="margin-top:10px"><button class="btn" id="pks">Simpan Skor</button></div></div>
    <div class="card" style="margin-top:18px"><h3 style="margin:0 0 6px">Koreksi poin manual</h3><div class="small muted" style="margin-bottom:10px">Menambah atau mengurangi poin seorang anggota dengan alasan tertulis. Tercatat di jejak audit dan dapat dibatalkan.</div><div class="alert err" id="ke" hidden></div>
      <div class="fgrid">${field('Kuartal', `<select class="in" id="kk">${k.kuartal_list.map((x) => `<option value="${x}">${esc(x.replace('-', ' '))}</option>`).join('')}</select>`)}${field('Anggota', `<select class="in" id="ka"><option value="">Pilih anggota…</option>${k.anggota.map((m) => `<option value="${esc(m.member_no)}">${esc(m.name)}</option>`).join('')}</select>`)}
      ${field('Perspective', `<select class="in" id="kp">${Object.entries(k.aspek).map(([a, n]) => `<option value="${a}">${a} · ${esc(n)}</option>`).join('')}</select>`)}${field('Poin (+/−)', '<input class="in" id="kn" type="number" step="1" placeholder="mis. 5 atau -3">')}${field('Alasan', '<input class="in" id="kr" maxlength="300">', { cls: 'full' })}</div>
      <div style="margin-top:12px"><button class="btn" id="kb">Tambah Koreksi</button></div>
      ${k.rows.length ? `<div class="table-wrap" style="margin-top:12px"><table class="t"><thead><tr><th>Kuartal</th><th>Anggota</th><th>Perspective</th><th class="num">Poin</th><th>Alasan</th><th></th></tr></thead><tbody>${k.rows.map((x) => `<tr ${x.dibatalkan ? 'style="opacity:.5;text-decoration:line-through"' : ''}><td>${esc(x.kuartal)}</td><td>${esc(x.name)}</td><td>${esc(x.aspek)}</td><td class="num">${x.poin > 0 ? '+' : ''}${x.poin}</td><td>${esc(x.catatan)}</td><td>${x.dibatalkan ? '' : `<button class="ib" data-bk="${x.id}" aria-label="Batalkan">${icon('x')}</button>`}</td></tr>`).join('')}</tbody></table></div>` : ''}</div>`;
  el.querySelector('#pks').onclick = (e) => busy(e.target, async () => { try { await api('/akd/poin', { method: 'PUT', body: { values: Object.fromEntries([...el.querySelectorAll('[data-pk]')].map((i) => [i.dataset.pk, i.value])) } }); toast('Skor tersimpan'); } catch (x) { toast(x.message, 'error'); } });
  const inputs = () => [...el.querySelectorAll('[data-k]')]; const def = Object.fromEntries(d.groups.flatMap((g) => g.items.map((v) => [v.key, v.def])));
  el.querySelector('#ir').onclick = () => inputs().forEach((i) => { i.value = def[i.dataset.k]; });
  el.querySelector('#is').onclick = (e) => busy(e.target, async () => { const er = el.querySelector('#ie'); er.hidden = true; try { await api('/impacts/settings', { method: 'PUT', body: { values: Object.fromEntries(inputs().map((i) => [i.dataset.k, i.value.trim()])) } }); toast('Parameter Papan IMPACTS tersimpan'); } catch (x) { er.hidden = false; er.textContent = x.message; } });
  el.querySelector('#hu').onclick = async (e) => { const kq = el.querySelector('#hk').value; if (!(await confirmBox({ title: 'Hitung ulang?', message: `Poin otomatis ${kq ? 'kuartal ' + esc(kq.replace('-', ' ')) : 'semua kuartal'} dihitung ulang dengan parameter terbaru. Koreksi manual tidak berubah.`, confirmText: 'Hitung ulang' }))) return; busy(e.target, async () => { try { await api('/impacts/hitung-ulang', { method: 'POST', body: { kuartal: kq } }); toast('Perhitungan selesai'); impacts(el); } catch (x) { toast(x.message, 'error'); } }); };
  el.querySelector('#kb').onclick = (e) => busy(e.target, async () => { const er = el.querySelector('#ke'); er.hidden = true; const g = (i) => el.querySelector('#' + i).value; try { await api('/impacts/koreksi', { method: 'POST', body: { kuartal: g('kk'), member_no: g('ka'), aspek: g('kp'), poin: Number(g('kn')), alasan: g('kr') } }); toast('Koreksi tercatat'); impacts(el); } catch (x) { er.hidden = false; er.textContent = x.message; } });
  el.querySelectorAll('[data-bk]').forEach((b) => { b.onclick = async () => { if (!(await confirmBox({ title: 'Batalkan koreksi?', message: 'Poin koreksi ini tidak lagi dihitung.', confirmText: 'Batalkan', danger: true }))) return; try { await api('/impacts/koreksi/' + b.dataset.bk, { method: 'DELETE' }); toast('Koreksi dibatalkan'); impacts(el); } catch (x) { toast(x.message, 'error'); } }; });
}

/* daftar aktivitas yang sudah dilaporkan dan masuk hitungan IMPACTS; admin dapat mengecualikan satu per satu */
async function aktivitasImpacts(el) {
  let kq = ''; const load = async () => {
    let d; try { d = await api('/impacts/aktivitas' + (kq ? '?kuartal=' + kq : '')); } catch (e) { el.innerHTML = `<div class="card empty"><b>Gagal memuat</b>${esc(e.message)}</div>`; return; }
    const hit = d.rows.filter((x) => x.dihitung && x.periode).length;
    el.innerHTML = `<div class="alert info small" style="margin-bottom:12px">Semua aktivitas yang sudah <b>dilaporkan</b> dinilai, baik ada presensi maupun tidak. Presensi hanya memengaruhi skor presensi (ketepatan waktu dan terlapor hadir tetapi tidak presensi). Nonaktifkan <b>Dihitung</b> untuk mengecualikan satu aktivitas (misalnya data uji). Aktivitas sebelum Kuartal 4 2026 tidak dihitung.</div>
      <div class="toolbar"><div><b>${hit}</b> dari ${d.rows.length} aktivitas dihitung</div><div class="sp"></div><div><select class="in" id="ak" aria-label="Kuartal"><option value="">Semua kuartal</option>${d.kuartal_list.map((x) => `<option value="${x}" ${x === kq ? 'selected' : ''}>${esc(x.replace('-', ' '))}</option>`).join('')}</select></div></div>
      ${d.rows.length ? `<div class="card flush"><div class="table-wrap"><table class="t"><thead><tr><th>Tanggal</th><th>Aktivitas</th><th>Jenis</th><th>Perspective</th><th class="num">Hadir</th><th>Presensi</th><th>Belum presensi</th><th class="num">Poin</th><th>Dihitung</th><th></th></tr></thead><tbody>${d.rows.map((x) => `<tr ${x.dihitung && x.periode ? '' : 'style="opacity:.55"'}><td class="nowrap">${fmtDate(x.date)}</td><td><b>${esc(x.title)}</b><div class="small muted">${esc(x.code)} · ${esc(x.kuartal.replace('-', ' '))}</div></td><td>${esc(x.jenis)}</td><td>${esc(x.aspek)}</td><td class="num">${x.hadir}</td><td>${x.presensi == null ? '<span class="muted small">Tanpa presensi</span>' : `${x.presensi} scan`}</td><td>${x.belum_presensi ? `<span class="badge b-err">${x.belum_presensi} orang</span>` : '<span class="muted small">–</span>'}</td><td class="num">${x.poin}</td>
        <td>${x.periode ? `<label style="display:inline-flex;gap:6px;align-items:center;cursor:pointer"><input type="checkbox" data-a="${x.src}:${x.id}" ${x.dihitung ? 'checked' : ''}> ${x.dihitung ? 'Ya' : 'Tidak'}</label>` : '<span class="small muted">Sebelum periode</span>'}</td><td><button class="btn ghost" data-kp="${x.src}:${x.id}" style="padding:4px 10px">Presensi</button></td></tr>`).join('')}</tbody></table></div></div>` : `<div class="card">${empty('Belum ada aktivitas yang dilaporkan', 'Aktivitas muncul di sini setelah laporannya disimpan.')}</div>`}`;
    el.querySelectorAll('[data-kp]').forEach((b) => { b.onclick = () => { const [src, id] = b.dataset.kp.split(':'); import('./presensi.js').then((m) => m.kelolaPresensi(src, id, load)); }; });
    el.querySelector('#ak').onchange = (e) => { kq = e.target.value; load(); };
    el.querySelectorAll('[data-a]').forEach((c) => { c.onchange = async () => { const [src, id] = c.dataset.a.split(':'); try { await api(`/impacts/aktivitas/${src}/${id}`, { method: 'PUT', body: { dihitung: c.checked } }); toast(c.checked ? 'Aktivitas dihitung' : 'Aktivitas dikecualikan'); load(); } catch (x) { c.checked = !c.checked; toast(x.message, 'error'); } }; });
  };
  el.innerHTML = '<div class="skeleton">Memuat…</div>'; await load();
}
