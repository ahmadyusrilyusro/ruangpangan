import { pushSection } from './push.js';
import { ROLE, state, api, esc, icon, toast, busy, opts, eyeify, photoUrl, confirmBox, compressImage as compress, MAX_UPLOAD } from './core.js';

const get = (o, path, d = '') => path.split('.').reduce((a, k) => (a == null ? a : a[k]), o) ?? d;
const LV = ['prov', 'kab', 'kec', 'kel']; const LBL = { prov: 'Provinsi', kab: 'Kota / Kabupaten', kec: 'Kecamatan', kel: 'Kelurahan' };
const cache = new Map();
const wil = async (parent = '') => { if (!cache.has(parent)) cache.set(parent, await api('/wilayah' + (parent ? `?parent=${parent}` : ''))); return cache.get(parent); };
const f = (label, inner, cls = '', hint = '', req = false) => { if (/ \*$/.test(label)) { label = label.slice(0, -2); req = true; } return `<div class="${cls}"><label class="f">${esc(label)}${req ? ' <span class="req">*</span>' : ''}</label>${inner}${hint ? `<div class="hint">${esc(hint)}</div>` : ''}</div>`; };
const inp = (name, v, o = {}) => `<input class="in" name="${name}" value="${esc(v)}" ${o.type ? `type="${o.type}"` : ''} ${o.ph ? `placeholder="${esc(o.ph)}"` : ''} ${o.list ? `list="${o.list}"` : ''} maxlength="${o.max || 120}" ${o.mode ? `inputmode="${o.mode}"` : ''} autocomplete="off">`;

/* ----- alamat: dropdown berantai provinsi → kota/kab → kecamatan → kelurahan ----- */
const addrHtml = (id, title, a, extra = '') => `<fieldset class="addr" data-addr="${id}"><legend>${esc(title)}</legend>${extra}
  <div class="fgrid">${LV.map((lv) => f(LBL[lv] + ' *', `<select class="in" data-lv="${lv}"><option value="">Pilih ${LBL[lv].toLowerCase()}…</option></select>`)).join('')}
  ${f('Kode Pos *', `<input class="in" data-f="kode_pos" value="${esc(a?.kode_pos || '')}" inputmode="numeric" maxlength="5" placeholder="5 digit" autocomplete="off">`)}
  ${f('Alamat Lengkap *', `<textarea class="in" data-f="alamat" maxlength="300" placeholder="Nama jalan, nomor, RT/RW, patokan">${esc(a?.alamat || '')}</textarea>`, 'full')}</div></fieldset>`;
async function fillLevel(root, lv, parent, val) {
  const s = root.querySelector(`[data-lv=${lv}]`); s.disabled = true; s.innerHTML = '<option value="">Memuat…</option>';
  const list = await wil(parent); s.innerHTML = `<option value="">Pilih ${LBL[lv].toLowerCase()}…</option>` + list.map((x) => `<option value="${x.kode}">${esc(x.nama)}</option>`).join(''); s.disabled = false; if (val) s.value = val;
}
function resetFrom(root, i) { for (let j = i; j < 4; j++) { const s = root.querySelector(`[data-lv=${LV[j]}]`); if (!s) continue; s.innerHTML = `<option value="">Pilih ${LBL[LV[j]].toLowerCase()}…</option>`; s.disabled = true; } }
async function setAddr(root, a) {
  await fillLevel(root, 'prov', '', a?.prov?.kode);
  if (a?.prov?.kode) await fillLevel(root, 'kab', a.prov.kode, a.kab?.kode); else resetFrom(root, 1);
  if (a?.kab?.kode) await fillLevel(root, 'kec', a.kab.kode, a.kec?.kode); else resetFrom(root, 2);
  if (a?.kec?.kode) await fillLevel(root, 'kel', a.kec.kode, a.kel?.kode); else resetFrom(root, 3);
  root.querySelector('[data-f=kode_pos]').value = a?.kode_pos || ''; root.querySelector('[data-f=alamat]').value = a?.alamat || '';
}
function wireAddr(root, last = 3) {
  LV.slice(0, last + 1).forEach((lv, i) => root.querySelector(`[data-lv=${lv}]`).addEventListener('change', async (e) => {
    resetFrom(root, i + 1); if (e.target.value && i < last) await fillLevel(root, LV[i + 1], e.target.value);
  }));
}
/* lokasi SMA: provinsi → kota/kabupaten → kecamatan */
async function setLoc(root, a) {
  await fillLevel(root, 'prov', '', a?.prov?.kode);
  if (a?.prov?.kode) await fillLevel(root, 'kab', a.prov.kode, a.kab?.kode); else resetFrom(root, 1);
  if (a?.kab?.kode) await fillLevel(root, 'kec', a.kab.kode, a.kec?.kode); else resetFrom(root, 2);
}
const getAddr = (root) => ({ ...Object.fromEntries(LV.map((lv) => { const v = root.querySelector(`[data-lv=${lv}]`).value; return [lv, v ? { kode: v } : null]; })), kode_pos: root.querySelector('[data-f=kode_pos]').value.trim(), alamat: root.querySelector('[data-f=alamat]').value.trim() });

/* ----- foto: kompres di browser sebelum diunggah ----- */

const SECTIONS_DONE = (v) => [
  ['Foto formal', !!v.photos.formal], ['Foto seremoni', !!v.photos.ceremony],
  ['Nama panggilan', !!v.i.nama_panggilan], ['Jenis kelamin', !!v.i.jenis_kelamin], ['Agama', !!v.i.agama], ['Tempat lahir', !!v.i.tempat_lahir], ['Tanggal lahir', !!v.i.tanggal_lahir], ['WhatsApp', !!v.i.whatsapp], ['Kepengurusan awal', !!v.i.kepengurusan_awal], ['Kepengurusan aktif', !!v.i.kepengurusan_aktif],
  ['Organisasi lain', v.orgAda === 'tidak' || (v.orgAda === 'ya' && v.orgs.length > 0 && v.orgs.every((o) => !!(o.nama && o.posisi && o.mulai && (o.masih || o.selesai))))],
  ['Peran di setiap kepengurusan', v.kneed.length > 0 && v.kneed.every((n) => { const e = v.k.find((x) => x.nama === n) || {}; const lama = ['Perdana', 'Bhavana', 'Naladhipa', 'Mahavira', 'Ghamakarta', 'Saivara'].includes(n); const needTeam = e.organisasi === 'Ruang Pangan' && !!e.department && !!e.posisi && !(lama ? ['Department Head', 'Vice Department Head'].includes(e.posisi) : e.posisi === 'Vice President') && e.department !== 'Executive'; return !!(e.organisasi && e.department && e.posisi && (e.team || !needTeam)); })],
  ['Pendidikan', v.e.length > 0 && v.e.every((x) => !!(x.mulai && (x.saat_ini || x.selesai)) && (x.jenjang === 'SMA' ? !!(x.nama_sma && x.kec) : !!(x.jenjang && x.universitas && x.fakultas && (x.fakultas !== 'Lainnya' || x.fakultas_lain) && x.jurusan && x.prodi)))],
  ['Alamat KTP', !!(v.ktp.kel && v.ktp.alamat)], ['Alamat domisili', !!(v.same ? v.ktp.kel && v.ktp.alamat : v.dom.kel && v.dom.alamat)],
  ['Email', !!v.s.email], ['LinkedIn', !!v.s.linkedin], ['Instagram', !!v.s.instagram],
  ['Kontak darurat', !!(v.em.nama && v.em.hubungan && v.em.whatsapp)], ['Hobi', v.hobi.length > 0], ['Kendaraan pribadi', !!v.it.kendaraan],['Karir impian', !!v.it.karir], ['Kalimat motivasi', !!v.it.motivasi],
];

export default async function (el, { tab } = {}) {
  /* administrator dapat membuka profil pengguna lain lewat #/profile/ID (dari Pengaturan › Pengguna) */
  const uid = state.user.role === 'admin' && /^\d+$/.test(tab || '') && Number(tab) !== state.user.id ? Number(tab) : 0; const Q = uid ? `?uid=${uid}` : '';
  const d = await api('/profile' + Q); const O = d.options; const P = d.profile || {}; const D = d.defaults; const photos = { ...d.photos };
  const val = (path, dflt = '') => get(P, path, dflt) || dflt;
  const kepSaved = new Map((P.kepengurusan || []).map((e) => [e.nama, e])); // nilai peran per kepengurusan (dipertahankan saat rentang berubah)
  const orgLabel = (o) => (O.organisasi.find((x) => x.value === o) || {}).label || '';
  const ini = (d.account.name || '?').split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase();
  const photoCard = (kind, title, hint) => `<div class="card pf-photo" data-kind="${kind}"><h3>${esc(title.replace(/ \*$/, ''))}${/ \*$/.test(title) ? ' <span class="req" style="color:var(--error)">*</span>' : ''}</h3><div class="pf-prev" data-prev>${photos[kind] ? `<img src="${photoUrl(photos[kind])}" alt="${esc(title)}">` : `<div class="pf-empty">${icon('image')}<span>Belum ada foto</span></div>`}</div>
    <div class="small muted" style="margin:8px 0 12px">${esc(hint)}</div><div class="acts" style="justify-content:flex-start"><label class="btn ghost sm" style="cursor:pointer">${icon('upload')} Unggah foto<input type="file" accept="image/*,.heic,.heif" hidden data-file></label><button type="button" class="btn ghost sm" data-del ${photos[kind] ? '' : 'hidden'}>Hapus</button></div></div>`;
  const sec = (title, body) => `<section class="card pf-sec"><h3>${esc(title)}</h3>${body}</section>`;

  el.innerHTML = `${uid ? `<div class="alert info" style="margin-bottom:14px">Anda (administrator) sedang mengubah profil <b>${esc(d.account.name)}</b> (${esc(d.account.username)}). <a href="#/settings">← Kembali ke Pengaturan</a></div>` : ''}<div class="pagehead"><div><h2>Profil</h2><p>Lengkapi profil Anda. Foto formal dipakai sebagai foto profil, dan foto seremoni dipakai untuk keperluan ucapan. Isian bertanda <span style="color:var(--error)">*</span> wajib diisi; TikTok dan riwayat pekerjaan boleh diisi nanti.</p></div></div>
  <div class="card pf-top"><div class="pf-avatar" id="pf-av">${photos.formal ? `<img src="${photoUrl(photos.formal)}" alt="">` : esc(ini)}</div>
    <div class="pf-who"><div class="pf-name" id="pf-name">${esc(d.account.name)}</div><div class="muted small" id="pf-sub">${esc(d.title || ROLE[d.account.role])}</div></div>
    <div class="pf-prog"><div class="small muted">Kelengkapan profil</div><div class="pf-bar"><i id="pf-bar"></i></div><div class="small" id="pf-pct"></div></div></div>
  <div class="grid g2 pf-photos">${photoCard('formal', 'Foto Formal *', 'Dipakai sebagai foto profil. Disarankan rasio 4:5, wajah terlihat jelas.')}${photoCard('ceremony', 'Foto Seremoni *', 'Dipakai untuk keperluan ucapan (ulang tahun, penghargaan, dan sejenisnya).')}</div>
  <form id="pf" novalidate><div class="alert err" id="pf-err" hidden></div>
  ${sec('Identitas', `<div class="fgrid">${f('Nama Lengkap *', inp('full_name', val('full_name', '') || d.account.name, { max: 100 }))}${f('Nama Panggilan *', inp('identity.nama_panggilan', val('identity.nama_panggilan'), { max: 50, ph: 'Nama yang biasa dipanggil' }))}${f('Nomor ID', `<input class="in" value="${esc(d.account.member_no || '')}" placeholder="Belum terdaftar" readonly aria-readonly="true">`, '', d.account.member_no ? 'Ditetapkan pengurus, tidak dapat diubah.' : 'Nomor ID belum ditetapkan. Hubungi admin.')}
    ${f('Nomor WhatsApp *', inp('identity.whatsapp', val('identity.whatsapp'), { type: 'tel', ph: '0812xxxxxxxx', max: 20 }), '', 'Format Indonesia, mis. 0812 3456 7890')}
    ${f('Agama *', `<select class="in" name="identity.agama">${opts(O.agama, val('identity.agama'), 'Pilih agama…')}</select>`)}
    ${f('Jenis Kelamin', `<div class="chips pf-jk">${O.jenis_kelamin.map((k) => `<label class="chip-c"><input type="radio" name="identity.jenis_kelamin" value="${k}" ${val('identity.jenis_kelamin') === k ? 'checked' : ''}><span>${k}</span></label>`).join('')}</div>`, '', '', true)}
    ${f('Tempat Lahir', inp('identity.tempat_lahir', val('identity.tempat_lahir'), { max: 100, ph: 'Kota/kabupaten tempat lahir' }), '', '', true)}
    ${f('Tanggal Lahir', `<input class="in" type="date" name="identity.tanggal_lahir" value="${esc(val('identity.tanggal_lahir'))}" min="1930-01-01" max="${new Date().toISOString().slice(0, 10)}">`, '', '', true)}
    ${f('Kepengurusan Awal Bergabung *', `<select class="in" name="identity.kepengurusan_awal">${opts(O.kepengurusan, val('identity.kepengurusan_awal'), 'Pilih kepengurusan…')}</select>`)}
    ${f('Kepengurusan Saat Ini Aktif / Terakhir *', `<select class="in" name="identity.kepengurusan_aktif">${opts(O.kepengurusan, val('identity.kepengurusan_aktif') || D.kepengurusan_aktif, 'Pilih kepengurusan…')}</select>`)}</div>`)}
  ${sec('Peran', `<p class="small muted" id="pf-kep-hint" style="margin:0 0 10px"></p><div id="pf-kep"></div>`)}
  ${sec('Pendidikan', `<div id="pf-edus"></div><button type="button" class="btn ghost sm" id="pf-edu-add" style="margin-top:12px">${icon('plus')} Tambah pendidikan</button>`)}
  ${sec('Organisasi Lain', `<label class="f">Apakah memiliki organisasi lain (selain Ruang Pangan)? <span class="req">*</span></label><div class="chips pf-orgq">${[['ya', 'Ya'], ['tidak', 'Tidak']].map(([v, l]) => `<label class="chip-c"><input type="radio" name="orgs_ada" value="${v}" ${(P.orgs_ada || '') === v ? 'checked' : ''}><span>${l}</span></label>`).join('')}</div>
    <div id="pf-orgs-wrap" hidden style="margin-top:14px"><div id="pf-orgs"></div><button type="button" class="btn ghost sm" id="pf-org-add" style="margin-top:12px">${icon('plus')} Tambah Organisasi</button></div>`)}
  ${sec('Pekerjaan', `<p class="small muted" id="pf-jobs-empty" style="margin:0 0 10px">Belum ada riwayat pekerjaan. Bagian ini boleh dikosongkan.</p><div id="pf-jobs"></div><button type="button" class="btn ghost sm" id="pf-job-add" style="margin-top:12px">${icon('plus')} Tambah pekerjaan</button>`)}
  ${sec('Pencapaian dan Penghargaan', `<p class="small muted" id="pf-ach-empty" style="margin:0 0 10px">Belum ada pencapaian atau penghargaan. Bagian ini boleh dikosongkan (maksimal 5).</p><div id="pf-ach"></div><button type="button" class="btn ghost sm" id="pf-ach-add" style="margin-top:12px">${icon('plus')} Tambah Pencapaian</button>`)}
  ${sec('Alamat', `${addrHtml('ktp', 'Alamat Asal atau Sesuai dengan KTP', val('address.ktp', null))}
    ${addrHtml('dom', 'Alamat Domisili', val('address.domisili', null), `<label class="chk" style="margin:0 0 12px"><input type="checkbox" id="pf-same" ${get(P, 'address.same_as_ktp', false) ? 'checked' : ''}> Sama dengan alamat KTP</label>`)}`)}
  ${sec('Social Media', `<div class="fgrid">${f('Email *', inp('social.email', val('social.email'), { type: 'email', max: 120 }))}${f('LinkedIn *', inp('social.linkedin', val('social.linkedin'), { ph: 'https://www.linkedin.com/in/namaanda', max: 250 }))}
    ${f('Instagram *', inp('social.instagram', val('social.instagram') ? '@' + val('social.instagram') : '', { ph: '@namaanda', max: 80 }))}${f('TikTok', inp('social.tiktok', val('social.tiktok') ? '@' + val('social.tiktok') : '', { ph: '@namaanda', max: 80 }))}</div>`)}
  ${sec('Kontak Darurat', `<div class="fgrid">${f('Nama Kontak *', inp('emergency.nama', val('emergency.nama'), { max: 100 }))}${f('Hubungan *', `<select class="in" name="emergency.hubungan">${opts(O.hubungan, val('emergency.hubungan'), 'Pilih hubungan…')}</select>`)}${f('Nomor WhatsApp *', inp('emergency.whatsapp', val('emergency.whatsapp'), { type: 'tel', ph: '0812xxxxxxxx', max: 20 }))}</div>`)}
  ${sec('Minat', `<label class="f">Hobi <span class="req">*</span></label><div class="chips pf-hobi">${O.hobi.map((h) => `<label class="chip-c"><input type="checkbox" value="${esc(h)}" ${(P.interests?.hobi || []).includes(h) ? 'checked' : ''}><span>${esc(h)}</span></label>`).join('')}</div>
    <div id="pf-hobi-lain" style="margin-top:12px" ${(P.interests?.hobi || []).includes('Lainnya') ? '' : 'hidden'}>${f('Hobi Lainnya (isi sendiri) *', inp('interests.hobi_lain', val('interests.hobi_lain'), { max: 100, ph: 'Tulis hobi Anda' }))}</div>
    <div class="fgrid" style="margin-top:16px">${f('Apakah Memiliki Kendaraan Pribadi? *', `<div class="chips pf-kend">${O.kendaraan.map((k) => `<label class="chip-c"><input type="radio" name="interests.kendaraan" value="${k}" ${val('interests.kendaraan') === k ? 'checked' : ''}><span>${k}</span></label>`).join('')}</div>`, 'full')}${f('Karir Impian *', inp('interests.karir_impian', val('interests.karir_impian'), { max: 100 }))}${f('Kalimat Motivasi *', `<textarea class="in" name="interests.motivasi" maxlength="200" placeholder="Maksimal 200 karakter">${esc(val('interests.motivasi'))}</textarea>`, 'full')}</div>`)}
  <div class="pf-save"><span class="small muted" id="pf-saved">${d.updated_at ? 'Terakhir disimpan ' + esc(d.updated_at.slice(8, 10) + '/' + d.updated_at.slice(5, 7) + '/' + d.updated_at.slice(0, 4) + ' ' + d.updated_at.slice(11, 16)) : 'Belum pernah disimpan'}</span><button class="btn ghost" id="pf-draft" type="button">Simpan Sementara</button><button class="btn" id="pf-ok" type="submit" disabled title="Tersedia setelah semua isian wajib terisi (100%)">Simpan Profil</button></div></form>
  ${uid ? '' : '<section class="card pf-sec" id="pushsec" style="margin-top:20px"></section>'}
  <section class="card pf-sec" style="margin-top:20px"><h3><span class="pf-l">${icon('shield')}</span>Keamanan: Ganti Kata Sandi</h3><div class="alert err" id="pw-err" hidden></div><div class="fgrid">${f('Kata sandi saat ini', '<input class="in" type="password" id="cp0" autocomplete="current-password">', 'full')}${f('Kata sandi baru (min. 8 karakter)', '<input class="in" type="password" id="cp1" autocomplete="new-password">', 'full')}${f('Ulangi kata sandi baru', '<input class="in" type="password" id="cp2" autocomplete="new-password">', 'full')}</div><button class="btn mt" id="pw-ok" type="button">Simpan Kata Sandi</button></section>`;

  const form = el.querySelector('#pf'); const ktp = form.querySelector('[data-addr=ktp]'), dom = form.querySelector('[data-addr=dom]'); const same = form.querySelector('#pf-same');
  /* Peran per kepengurusan: satu subsection untuk tiap kepengurusan dari "awal bergabung" sampai "saat ini aktif" (urut Perdana → Aksanara) */
  const kAwal = form.querySelector('[name="identity.kepengurusan_awal"]'), kAktif = form.querySelector('[name="identity.kepengurusan_aktif"]'), kepBox = form.querySelector('#pf-kep'), kepHint = form.querySelector('#pf-kep-hint');
  const KP = O.kepengurusan;
  const kpRange = () => (KP.includes(kAwal.value) && KP.includes(kAktif.value) && KP.indexOf(kAwal.value) <= KP.indexOf(kAktif.value) ? KP.slice(KP.indexOf(kAwal.value), KP.indexOf(kAktif.value) + 1) : []);
  const kepHtml = (nama) => `<div class="edu" data-kep="${esc(nama)}"><div class="edu-h"><b>Kepengurusan ${esc(nama)}</b></div><div class="fgrid">
    ${f('Organisasi *', `<select class="in" data-p="organisasi">${opts(O.organisasi.map((x) => [x.value, x.label]), '', 'Pilih organisasi…')}</select>`)}
    ${f('Department *', '<select class="in" data-p="department"></select>', '', 'Dulunya disebut Divisi')}
    ${f('Posisi *', '<select class="in" data-p="posisi"></select>')}
    <div data-team-w>${f('Team (Nama Tim) *', '<select class="in" data-p="team"></select>')}</div></div></div>`;
  const readKep = (box) => { const g = (k) => box.querySelector(`[data-p=${k}]`)?.value || ''; return { nama: box.dataset.kep, organisasi: g('organisasi'), department: g('department'), posisi: g('posisi'), team: box.querySelector('[data-team-w]').hidden ? '' : g('team') }; };
  function syncKep(box, cur = {}) { // pilihan department/posisi/team mengikuti organisasi (aturan awal)
    const sel = (k) => box.querySelector(`[data-p=${k}]`); const org = sel('organisasi').value; const depts = org ? O.departments[org] : [];
    const dept = depts.includes(cur.department ?? sel('department').value) ? (cur.department ?? sel('department').value) : '';
    sel('department').innerHTML = opts(depts, dept, org ? 'Pilih department…' : 'Pilih organisasi dulu…'); sel('department').disabled = !org;
    const lama = O.kepengurusan.indexOf(box.dataset.kep) <= O.kepengurusan.indexOf(O.kepengurusan_lama_sd); // Perdana s.d. Saivara
    const pos = org === 'Ruang Pangan' ? (dept ? (lama ? O.posisi_rp_lama : O.posisi_rp)[dept === 'Executive' ? 'Executive' : 'Lainnya'] : []) : org ? O.posisi[org] : [];
    const p0 = pos.includes(cur.posisi ?? sel('posisi').value) ? (cur.posisi ?? sel('posisi').value) : ''; sel('posisi').innerHTML = opts(pos, p0, !org ? 'Pilih organisasi dulu…' : pos.length ? 'Pilih posisi…' : 'Pilih department dulu…'); sel('posisi').disabled = !pos.length;
    const teams = org === 'Ruang Pangan' && dept && p0 && !(lama ? ['Department Head', 'Vice Department Head'].includes(p0) : p0 === 'Vice President') ? O.teams[dept] : []; box.querySelector('[data-team-w]').hidden = !teams.length;
    const team = teams.includes(cur.team ?? sel('team').value) ? (cur.team ?? sel('team').value) : ''; sel('team').innerHTML = opts(teams, team, 'Pilih team…');
  }
  function addKep(nama) {
    const w = document.createElement('div'); w.innerHTML = kepHtml(nama); const box = w.firstElementChild; const cur = kepSaved.get(nama) || {};
    box.querySelector('[data-p=organisasi]').value = cur.organisasi || ''; syncKep(box, cur);
    box.querySelector('[data-p=organisasi]').addEventListener('change', () => syncKep(box, { department: '', team: '', posisi: '' }));
    box.querySelector('[data-p=department]').addEventListener('change', (e) => syncKep(box, { department: e.target.value, team: '', posisi: '' }));
    box.querySelector('[data-p=posisi]').addEventListener('change', (e) => syncKep(box, { posisi: e.target.value }));
    return box;
  }
  function renderKep() {
    kepBox.querySelectorAll('[data-kep]').forEach((b) => kepSaved.set(b.dataset.kep, readKep(b))); // simpan isian sebelum rentang berubah
    const range = kpRange(); const bad = kAwal.value && kAktif.value && !range.length;
    kepHint.textContent = bad ? 'Kepengurusan saat ini aktif tidak boleh sebelum kepengurusan awal bergabung.' : range.length ? `Isi peran Anda pada setiap kepengurusan dari ${range[0]} sampai ${range[range.length - 1]} (${range.length} kepengurusan).` : 'Pilih Kepengurusan Awal Bergabung dan Kepengurusan Saat Ini Aktif pada bagian Identitas terlebih dahulu.';
    kepHint.style.color = bad ? 'var(--error)' : '';
    [...kepBox.children].forEach((b) => { if (!range.includes(b.dataset.kep)) b.remove(); });
    range.forEach((nm, i) => { let b = [...kepBox.children].find((x) => x.dataset.kep === nm); if (!b) b = addKep(nm); if (kepBox.children[i] !== b) kepBox.insertBefore(b, kepBox.children[i] || null); });
  }
  if (!kepSaved.size && P.identity === undefined && D.organisasi && D.kepengurusan_aktif) kepSaved.set(D.kepengurusan_aktif, { organisasi: D.organisasi, department: D.department, team: D.team, posisi: D.posisi }); // isian awal dari data struktur organisasi
  kAwal.addEventListener('change', renderKep); kAktif.addEventListener('change', renderKep); renderKep();
  form.querySelector('.pf-hobi').addEventListener('change', () => { form.querySelector('#pf-hobi-lain').hidden = !form.querySelector('.pf-hobi input[value="Lainnya"]').checked; });
  wireAddr(ktp); wireAddr(dom);
  const lock = (on) => dom.querySelectorAll('select,input,textarea').forEach((x) => { if (x !== same) x.disabled = on; }); // kotak "Sama dengan alamat KTP" ada di dalam blok domisili: jangan ikut dikunci agar bisa di-uncheck
  const sync = async () => { if (!same.checked) return; await setAddr(dom, getAddr(ktp)); lock(true); };
  await setAddr(ktp, val('address.ktp', null)); await setAddr(dom, val('address.domisili', null)); if (same.checked) await sync();
  same.addEventListener('change', async () => { if (same.checked) await sync(); else lock(false); progress(); });
  ktp.addEventListener('change', () => { setTimeout(sync, 0); }); ktp.addEventListener('input', () => sync());
  const BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
  const thisYear = new Date().getFullYear(); const YEARS = Array.from({ length: thisYear - 1969 }, (_, i) => String(thisYear - i));
  const monthOpts = (sel) => opts(BULAN.map((n, i) => [String(i + 1).padStart(2, '0'), n]), sel, 'Bulan'); const YEARS_F = Array.from({ length: thisYear + 9 - 1969 }, (_, i) => String(thisYear + 8 - i)); const yearOpts = (sel, list = YEARS) => opts(list, sel, 'Tahun');
  const ymSel = (cls, v, list = YEARS) => { const [y, m] = (v || '').split('-'); return `<div class="ymrow"><select class="in" data-f="${cls}-m">${monthOpts(m)}</select><select class="in" data-f="${cls}-y">${yearOpts(y, list)}</select></div>`; };
  /* riwayat pendidikan: daftar entri, tombol + untuk menambah */
  const eduBox = form.querySelector('#pf-edus');
  /* daftar fakultas mengikuti kampus; isian tersimpan selalu tetap muncul; "Lainnya" selalu tersedia */
  const facOf = (u, cur) => { const l = (O.fakultas_univ && O.fakultas_univ[u]) || O.fakultas || []; return [...new Set([...l, ...(cur && cur !== 'Lainnya' && (O.fakultas || []).includes(cur) ? [cur] : []), 'Lainnya'])]; };
  const eduHtml = (e) => `<div class="edu" data-edu><div class="edu-h"><b data-n></b><button type="button" class="btn ghost sm" data-edel>Hapus</button></div><div class="fgrid">
    ${f('Jenjang Pendidikan *', `<select class="in" data-f="jenjang">${opts(O.jenjang, e.jenjang, 'Pilih jenjang…')}</select>`, 'full')}
    <div class="full fgrid" data-kuliah>${f('Universitas *', `<select class="in" data-f="universitas">${opts(O.universitas, e.universitas, 'Pilih universitas…')}</select>`, 'full')}
      <div class="full" data-lain ${e.universitas === 'Lainnya' ? '' : 'hidden'}>${f('Nama Universitas (Lainnya) *', `<input class="in" data-f="universitas_lain" value="${esc(e.universitas_lain || '')}" maxlength="120" autocomplete="off">`)}</div>
      ${f('Fakultas *', `<select class="in" data-f="fakultas">${opts(facOf(e.universitas, e.fakultas), e.fakultas, 'Pilih fakultas…')}</select>`)}<div data-flain ${e.fakultas === 'Lainnya' ? '' : 'hidden'}>${f('Nama Fakultas (Lainnya) *', `<input class="in" data-f="fakultas_lain" value="${esc(e.fakultas_lain || '')}" maxlength="100" autocomplete="off">`)}</div>${f('Jurusan *', `<input class="in" list="dl-jur" data-f="jurusan" value="${esc(e.jurusan || '')}" maxlength="100" autocomplete="off">`)}${f('Program Studi *', `<input class="in" data-f="prodi" value="${esc(e.prodi || '')}" maxlength="100" autocomplete="off">`, 'full')}</div>
    <div class="full fgrid" data-sma>${f('Nama SMA *', `<input class="in" data-f="nama_sma" value="${esc(e.nama_sma || '')}" maxlength="150" autocomplete="off">`, 'full')}
      ${['prov', 'kab', 'kec'].map((lv) => f(LBL[lv] + ' *', `<select class="in" data-lv="${lv}"><option value="">Pilih ${LBL[lv].toLowerCase()}…</option></select>`)).join('')}</div>
    ${f('Tanggal Mulai *', ymSel('mulai', e.mulai))}<div data-eselesai ${e.saat_ini ? 'hidden' : ''}>${f('Tanggal Selesai *', ymSel('selesai', e.selesai, YEARS_F))}</div>
    <div class="full"><label class="chk" style="margin:0"><input type="checkbox" data-f="saat_ini" ${e.saat_ini ? 'checked' : ''}> Pendidikan saat ini</label></div></div></div>`;
  const eduView = (box) => { const j = box.querySelector('[data-f=jenjang]').value; box.querySelector('[data-kuliah]').hidden = !j || j === 'SMA'; box.querySelector('[data-sma]').hidden = j !== 'SMA'; };
  const eduNum = () => { const all = eduBox.querySelectorAll('[data-edu]'); all.forEach((b, i) => { b.querySelector('[data-n]').textContent = `Pendidikan ${i + 1}`; b.querySelector('[data-edel]').hidden = all.length < 2; }); };
  async function addEdu(e = {}) {
    if (!document.getElementById('dl-jur')) document.body.insertAdjacentHTML('beforeend', `<datalist id="dl-jur">${(O.jurusan || []).map((x) => `<option value="${esc(x)}"></option>`).join('')}</datalist>`);
    const wrap = document.createElement('div'); wrap.innerHTML = eduHtml(e); const box = wrap.firstElementChild; eduBox.appendChild(box);
    const sma = box.querySelector('[data-sma]'); wireAddr(sma, 2); eduView(box); eduNum();
    box.querySelector('[data-f=jenjang]').addEventListener('change', () => { eduView(box); progress(); });
    box.querySelector('[data-f=saat_ini]').addEventListener('change', (ev) => { box.querySelector('[data-eselesai]').hidden = ev.target.checked; if (ev.target.checked) box.querySelectorAll('[data-eselesai] select').forEach((x) => (x.value = '')); progress(); });
    const fSel = box.querySelector('[data-f=fakultas]');
    box.querySelector('[data-f=universitas]').addEventListener('change', (ev) => { box.querySelector('[data-lain]').hidden = ev.target.value !== 'Lainnya'; const cur = fSel.value; fSel.innerHTML = opts(facOf(ev.target.value, ''), '', 'Pilih fakultas…'); fSel.value = [...fSel.options].some((o) => o.value === cur) ? cur : ''; box.querySelector('[data-flain]').hidden = fSel.value !== 'Lainnya'; progress(); });
    fSel.addEventListener('change', () => { box.querySelector('[data-flain]').hidden = fSel.value !== 'Lainnya'; progress(); });
    box.querySelector('[data-edel]').addEventListener('click', () => { box.remove(); eduNum(); progress(); });
    await setLoc(sma, e.jenjang === 'SMA' ? e : null);
  }
  const edu0 = Array.isArray(P.education) ? P.education : (P.education && P.education.jenjang ? [P.education] : []);
  for (const e of edu0.length ? edu0 : [{}]) await addEdu(e);

  /* riwayat pekerjaan (opsional): daftar entri, tombol + untuk menambah */
  const jobBox = form.querySelector('#pf-jobs');
  const jobHtml = (e) => `<div class="edu" data-job><div class="edu-h"><b data-n></b><button type="button" class="btn ghost sm" data-jdel>Hapus</button></div><div class="fgrid">
    ${f('Jabatan / Posisi', `<input class="in" data-f="jabatan" value="${esc(e.jabatan || '')}" maxlength="100" placeholder="Contoh: UI/UX Designer, Staf Administrasi" autocomplete="off">`)}
    ${f('Nama Perusahaan / Instansi', `<input class="in" data-f="perusahaan" value="${esc(e.perusahaan || '')}" maxlength="150" autocomplete="off">`)}
    ${f('Tipe Pekerjaan', `<select class="in" data-f="tipe">${opts(O.tipe_kerja, e.tipe, 'Pilih tipe pekerjaan…')}</select>`, 'full')}
    ${f('Tanggal Mulai', ymSel('mulai', e.mulai))}
    <div data-selesai ${e.masih ? 'hidden' : ''}>${f('Tanggal Selesai', ymSel('selesai', e.selesai))}</div>
    <div class="full"><label class="chk" style="margin:0"><input type="checkbox" data-f="masih" ${e.masih ? 'checked' : ''}> Masih bekerja di sini</label></div>
    <div class="full fgrid" data-loc><div class="full"><label class="f" style="font-weight:600">Lokasi Perusahaan</label></div>${['prov', 'kab', 'kec'].map((lv) => f(LBL[lv], `<select class="in" data-lv="${lv}"><option value="">Pilih ${LBL[lv].toLowerCase()}…</option></select>`)).join('')}</div></div></div>`;
  const jobNum = () => { const all = jobBox.querySelectorAll('[data-job]'); all.forEach((b, i) => { b.querySelector('[data-n]').textContent = `Pekerjaan ${i + 1}`; }); form.querySelector('#pf-jobs-empty').hidden = all.length > 0; };
  async function addJob(e = {}) {
    const wrap = document.createElement('div'); wrap.innerHTML = jobHtml(e); const box = wrap.firstElementChild; jobBox.appendChild(box);
    const loc = box.querySelector('[data-loc]'); wireAddr(loc, 2); jobNum();
    box.querySelector('[data-f=masih]').addEventListener('change', (ev) => { box.querySelector('[data-selesai]').hidden = ev.target.checked; if (ev.target.checked) box.querySelectorAll('[data-f^=selesai]').forEach((x) => (x.value = '')); });
    box.querySelector('[data-jdel]').addEventListener('click', () => { box.remove(); jobNum(); });
    await setLoc(loc, e);
  }
  for (const e of Array.isArray(P.jobs) ? P.jobs : []) await addJob(e);
  form.querySelector('#pf-job-add').addEventListener('click', async () => { if (jobBox.children.length >= 5) return toast('Maksimal 5 riwayat pekerjaan', 'error'); await addJob({}); });
  const readJobs = () => [...jobBox.querySelectorAll('[data-job]')].map((b) => { const v = (k) => b.querySelector(`[data-f=${k}]`)?.value.trim() ?? ''; const lv = (k) => { const x = b.querySelector(`[data-loc] [data-lv=${k}]`)?.value; return x ? { kode: x } : null; };
    const dt = (c) => (v(c + '-y') && v(c + '-m') ? `${v(c + '-y')}-${v(c + '-m')}` : ''); const part = (c) => !!v(c + '-y') !== !!v(c + '-m'); const masih = b.querySelector('[data-f=masih]').checked;
    return { jabatan: v('jabatan'), perusahaan: v('perusahaan'), tipe: v('tipe'), mulai: dt('mulai'), masih, selesai: masih ? '' : dt('selesai'), prov: lv('prov'), kab: lv('kab'), kec: lv('kec'), _partial: part('mulai') || (!masih && part('selesai')) }; });
  const orgBox = form.querySelector('#pf-orgs');
  const orgHtml = (e) => `<div class="edu" data-org><div class="edu-h"><b data-n></b><button type="button" class="btn ghost sm" data-odel>Hapus</button></div><div class="fgrid">
    ${f('Nama Organisasi', `<input class="in" data-f="nama" value="${esc(e.nama || '')}" maxlength="150" autocomplete="off">`)}
    ${f('Posisi', `<input class="in" data-f="posisi" value="${esc(e.posisi || '')}" maxlength="100" autocomplete="off">`)}
    ${f('Tanggal Mulai', ymSel('mulai', e.mulai))}
    <div data-selesai ${e.masih ? 'hidden' : ''}>${f('Tanggal Selesai', ymSel('selesai', e.selesai))}</div>
    <div class="full"><label class="chk" style="margin:0"><input type="checkbox" data-f="masih" ${e.masih ? 'checked' : ''}> Masih aktif</label></div></div></div>`;
  const orgNum = () => { const all = orgBox.querySelectorAll('[data-org]'); all.forEach((b, i) => { b.querySelector('[data-n]').textContent = `Organisasi ${i + 1}`; }); form.querySelector('#pf-org-add').hidden = all.length >= 5; };
  const addOrg = (e = {}) => {
    const wrap = document.createElement('div'); wrap.innerHTML = orgHtml(e); const box = wrap.firstElementChild; orgBox.appendChild(box); orgNum();
    box.querySelector('[data-f=masih]').addEventListener('change', (ev) => { box.querySelector('[data-selesai]').hidden = ev.target.checked; if (ev.target.checked) box.querySelectorAll('[data-f^=selesai]').forEach((x) => (x.value = '')); });
    box.querySelector('[data-odel]').addEventListener('click', () => { box.remove(); orgNum(); });
  };
  for (const e of Array.isArray(P.orgs) ? P.orgs : []) addOrg(e);
  const orgAda = () => form.querySelector('[name=orgs_ada]:checked')?.value || '';
  const syncOrgs = () => { const ya = orgAda() === 'ya'; form.querySelector('#pf-orgs-wrap').hidden = !ya; if (ya && !orgBox.children.length) addOrg({}); };
  form.querySelectorAll('[name=orgs_ada]').forEach((r) => r.addEventListener('change', () => { syncOrgs(); progress(); })); syncOrgs();
  form.querySelector('#pf-org-add').addEventListener('click', () => { if (orgBox.children.length >= 5) return toast('Maksimal 5 organisasi lain', 'error'); addOrg({}); progress(); });
  const readOrgs = () => [...orgBox.querySelectorAll('[data-org]')].map((b) => { const v = (k) => b.querySelector(`[data-f=${k}]`)?.value.trim() ?? '';
    const dt = (c) => (v(c + '-y') && v(c + '-m') ? `${v(c + '-y')}-${v(c + '-m')}` : ''); const part = (c) => !!v(c + '-y') !== !!v(c + '-m'); const masih = b.querySelector('[data-f=masih]').checked;
    return { nama: v('nama'), posisi: v('posisi'), mulai: dt('mulai'), masih, selesai: masih ? '' : dt('selesai'), _partial: part('mulai') || (!masih && part('selesai')) }; });
  const achBox = form.querySelector('#pf-ach');
  const achYears = Array.from({ length: new Date().getFullYear() - 1969 }, (_, i) => String(new Date().getFullYear() - i));
  const achHtml = (e) => `<div class="edu" data-ach><div class="edu-h"><b data-n></b><button type="button" class="btn ghost sm" data-adel>Hapus</button></div><div class="fgrid">
    ${f('Detail', `<input class="in" data-f="detail" value="${esc(e.detail || '')}" maxlength="200" placeholder="Contoh: Juara 1 Lomba Karya Tulis Ilmiah Tingkat Provinsi" autocomplete="off">`)}
    ${f('Tahun', `<select class="in" data-f="tahun">${opts(achYears, e.tahun, 'Pilih tahun…')}</select>`)}</div></div>`;
  const achNum = () => { const all = achBox.querySelectorAll('[data-ach]'); all.forEach((b, i) => { b.querySelector('[data-n]').textContent = `Pencapaian ${i + 1}`; }); form.querySelector('#pf-ach-empty').hidden = all.length > 0; form.querySelector('#pf-ach-add').hidden = all.length >= 5; };
  const addAch = (e = {}) => {
    const wrap = document.createElement('div'); wrap.innerHTML = achHtml(e); const box = wrap.firstElementChild; achBox.appendChild(box); achNum();
    box.querySelector('[data-adel]').addEventListener('click', () => { box.remove(); achNum(); });
  };
  for (const e of Array.isArray(P.achievements) ? P.achievements : []) addAch(e);
  form.querySelector('#pf-ach-add').addEventListener('click', () => { if (achBox.children.length >= 5) return toast('Maksimal 5 pencapaian dan penghargaan', 'error'); addAch({}); });
  const readAch = () => [...achBox.querySelectorAll('[data-ach]')].map((b) => ({ detail: b.querySelector('[data-f=detail]').value.trim(), tahun: b.querySelector('[data-f=tahun]').value }));
  form.querySelector('#pf-edu-add').addEventListener('click', async () => { if (eduBox.children.length >= 5) return toast('Maksimal 5 riwayat pendidikan', 'error'); await addEdu({}); progress(); });

  const collect = () => {
    const g = (n) => form.querySelector(`[name="${n}"]`)?.value.trim() ?? '';
    return { full_name: g('full_name'), identity: { nama_panggilan: g('identity.nama_panggilan'), jenis_kelamin: form.querySelector('[name="identity.jenis_kelamin"]:checked')?.value || '', agama: g('identity.agama'), tempat_lahir: g('identity.tempat_lahir'), tanggal_lahir: g('identity.tanggal_lahir'), whatsapp: g('identity.whatsapp'), kepengurusan_awal: g('identity.kepengurusan_awal'), kepengurusan_aktif: g('identity.kepengurusan_aktif') },
      kepengurusan: [...kepBox.querySelectorAll('[data-kep]')].map(readKep),
      jobs: readJobs().map(({ _partial, ...j }) => j),
      orgs_ada: orgAda(), orgs: orgAda() === 'ya' ? readOrgs().map(({ _partial, ...j }) => j) : [],
      achievements: readAch(),
      education: [...eduBox.querySelectorAll('[data-edu]')].map((b) => { const v = (k) => b.querySelector(`[data-f=${k}]`)?.value.trim() ?? ''; const lv = (k) => { const x = b.querySelector(`[data-sma] [data-lv=${k}]`)?.value; return x ? { kode: x } : null; };
        const dt = (c) => (v(c + '-y') && v(c + '-m') ? `${v(c + '-y')}-${v(c + '-m')}` : ''); const saat = b.querySelector('[data-f=saat_ini]').checked; const per = { mulai: dt('mulai'), saat_ini: saat, selesai: saat ? '' : dt('selesai') };
        return v('jenjang') === 'SMA' ? { jenjang: 'SMA', nama_sma: v('nama_sma'), prov: lv('prov'), kab: lv('kab'), kec: lv('kec'), ...per } : { jenjang: v('jenjang'), universitas: v('universitas'), universitas_lain: v('universitas_lain'), fakultas: v('fakultas'), fakultas_lain: v('fakultas_lain'), jurusan: v('jurusan'), prodi: v('prodi'), ...per }; }),
      address: { ktp: getAddr(ktp), same_as_ktp: same.checked, domisili: same.checked ? null : getAddr(dom) },
      social: { email: g('social.email'), linkedin: g('social.linkedin'), instagram: g('social.instagram'), tiktok: g('social.tiktok') }, emergency: { nama: g('emergency.nama'), hubungan: g('emergency.hubungan'), whatsapp: g('emergency.whatsapp') },
      interests: { hobi: [...form.querySelectorAll('.pf-hobi input:checked')].map((x) => x.value), hobi_lain: g('interests.hobi_lain'), kendaraan: form.querySelector('[name="interests.kendaraan"]:checked')?.value || '', karir_impian: g('interests.karir_impian'), motivasi: g('interests.motivasi') } };
  };
  const progress = () => {
    const c = collect(); const addrDone = (a) => !!(a.kel && a.alamat);
    const items = SECTIONS_DONE({ orgAda: c.orgs_ada, orgs: c.orgs, photos, i: c.identity, k: c.kepengurusan, kneed: kpRange(), e: c.education, ktp: { kel: c.address.ktp.kel, alamat: c.address.ktp.alamat }, dom: { kel: c.address.domisili?.kel, alamat: c.address.domisili?.alamat }, same: c.address.same_as_ktp, jobs: c.jobs, s: c.social, em: c.emergency, hobi: c.interests.hobi, it: { karir: c.interests.karir_impian, motivasi: c.interests.motivasi, kendaraan: c.interests.kendaraan } });
    void addrDone; const n = items.filter((x) => x[1]).length, pct = Math.round((n / items.length) * 100);
    el.querySelector('#pf-bar').style.width = pct + '%'; el.querySelector('#pf-pct').textContent = `${pct}% (${n} dari ${items.length} bagian terisi)`;
    el.querySelector('#pf-ok').disabled = pct < 100;
  };
  form.addEventListener('input', progress); form.addEventListener('change', progress); progress();

  const save = (btn, draft) => busy(btn, async () => {
    const err = el.querySelector('#pf-err'); err.hidden = true;
    try { if (orgAda() === 'ya' && readOrgs().some((j) => j._partial)) throw new Error('Tanggal organisasi: pilih bulan dan tahun sekaligus (atau kosongkan keduanya)'); if (readJobs().some((j) => j._partial)) throw new Error('Tanggal pekerjaan: pilih bulan dan tahun sekaligus (atau kosongkan keduanya)'); const r = await api('/profile' + Q, { method: 'PUT', body: { ...collect(), draft } }); if (!uid) { state.user.name = r.account.name; window.dispatchEvent(new CustomEvent('rp-title', { detail: r.title })); } el.querySelector('#pf-sub').textContent = r.title || ROLE[r.account.role]; const nm = uid ? null : document.querySelector('#uc .who b'); if (nm) nm.textContent = r.account.name; el.querySelector('#pf-name').textContent = r.account.name;
      el.querySelector('#pf-saved').textContent = 'Tersimpan ' + new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' }); toast(draft ? 'Progres tersimpan. Lengkapi sisanya lalu tekan Simpan Profil.' : 'Profil tersimpan'); if (!uid) window.dispatchEvent(new Event('rp-profile-changed')); }
    catch (x) { err.hidden = false; err.textContent = x.message; err.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
  });
  form.onsubmit = (e) => { e.preventDefault(); save(el.querySelector('#pf-ok'), false); };
  el.querySelector('#pf-draft').addEventListener('click', () => save(el.querySelector('#pf-draft'), true));


  /* foto */
  el.querySelectorAll('.pf-photo').forEach((card) => {
    const kind = card.dataset.kind; const prev = card.querySelector('[data-prev]'); const del = card.querySelector('[data-del]');
    const show = () => { prev.innerHTML = photos[kind] ? `<img src="${photoUrl(photos[kind])}?t=${Date.now()}" alt="">` : `<div class="pf-empty">${icon('image')}<span>Belum ada foto</span></div>`; del.hidden = !photos[kind];
      if (kind === 'formal') { el.querySelector('#pf-av').innerHTML = photos.formal ? `<img src="${photoUrl(photos.formal)}?t=${Date.now()}" alt="">` : esc(ini); if (!uid) window.dispatchEvent(new CustomEvent('rp-avatar', { detail: photos.formal })); } progress(); };
    card.querySelector('[data-file]').addEventListener('change', async (e) => {
      const file = e.target.files[0]; e.target.value = ''; if (!file) return;
      if (file.size > MAX_UPLOAD) return toast('Ukuran foto maksimal 5 MB', 'error');
      prev.style.opacity = .5;
      try { const blob = await compress(file, kind === 'formal' ? 900 : 1400); const fd = new FormData(); fd.append('file', blob, 'foto.jpg');
        const r = await fetch(`/api/profile/photo/${kind}${Q}`, { method: 'POST', body: fd, credentials: 'same-origin' }); const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'Unggah gagal');
        photos[kind] = j.file; show(); toast('Foto tersimpan'); if (!uid) window.dispatchEvent(new Event('rp-profile-changed')); } catch (x) { toast(x.message, 'error'); }
      prev.style.opacity = 1;
    });
    del.addEventListener('click', async () => { const ok = await confirmBox({ title: 'Hapus foto?', message: 'Foto ini akan dihapus dari profil Anda.', danger: true, confirmText: 'Hapus' }); if (!ok) return; try { await api(`/profile/photo/${kind}${Q}`, { method: 'DELETE' }); photos[kind] = null; show(); toast('Foto dihapus'); if (!uid) window.dispatchEvent(new Event('rp-profile-changed')); } catch (x) { toast(x.message, 'error'); } });
  });

  if (!uid) pushSection(el.querySelector('#pushsec'));
  /* ganti kata sandi */
  eyeify(el);
  el.querySelector('#pw-ok').onclick = (ev) => busy(ev.target, async () => {
    const er = el.querySelector('#pw-err'); er.hidden = true; const [a, b, c] = ['cp0', 'cp1', 'cp2'].map((i) => el.querySelector('#' + i).value);
    try { if (b !== c) throw new Error('Konfirmasi kata sandi tidak sama'); await api('/auth/password', { method: 'POST', body: { current: a, next: b } }); toast('Kata sandi berhasil diganti'); ['cp0', 'cp1', 'cp2'].forEach((i) => (el.querySelector('#' + i).value = '')); }
    catch (x) { er.hidden = false; er.textContent = x.message; }
  });
}
