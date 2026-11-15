import { state, api, esc, icon, toast, busy, opts, eyeify, photoUrl, confirmBox, compressImage as compress, MAX_UPLOAD } from './core.js';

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
  ['Jenis kelamin', !!v.i.jenis_kelamin], ['Agama', !!v.i.agama], ['Tempat lahir', !!v.i.tempat_lahir], ['Tanggal lahir', !!v.i.tanggal_lahir], ['WhatsApp', !!v.i.whatsapp], ['Angkatan awal', !!v.i.angkatan_awal], ['Angkatan aktif', !!v.i.angkatan_aktif],
  ['Organisasi', !!v.p.organisasi], ['Department', !!v.p.department], ['Team', !!v.p.team || !v.p.needTeam], ['Posisi', !!v.p.posisi],
  ['Pendidikan', v.e.length > 0 && v.e.every((x) => !!(x.mulai && (x.saat_ini || x.selesai)) && (x.jenjang === 'SMA' ? !!(x.nama_sma && x.kec) : !!(x.jenjang && x.universitas && x.fakultas && x.jurusan && x.prodi)))],
  ['Alamat KTP', !!(v.ktp.kel && v.ktp.alamat)], ['Alamat domisili', !!(v.same ? v.ktp.kel && v.ktp.alamat : v.dom.kel && v.dom.alamat)],
  ['Email', !!v.s.email], ['LinkedIn', !!v.s.linkedin], ['Instagram', !!v.s.instagram],
  ['Kontak darurat', !!(v.em.nama && v.em.hubungan && v.em.whatsapp)], ['Hobi', v.hobi.length > 0], ['Kendaraan pribadi', !!v.it.kendaraan],['Karir impian', !!v.it.karir], ['Kalimat motivasi', !!v.it.motivasi],
];

export default async function (el) {
  const d = await api('/profile'); const O = d.options; const P = d.profile || {}; const D = d.defaults; const photos = { ...d.photos };
  const val = (path, dflt = '') => get(P, path, dflt) || dflt;
  const peran0 = P.peran || { organisasi: D.organisasi, department: D.department, team: D.team, posisi: D.posisi };
  const orgLabel = (o) => (O.organisasi.find((x) => x.value === o) || {}).label || '';
  const ini = (d.account.name || '?').split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase();
  const photoCard = (kind, title, hint) => `<div class="card pf-photo" data-kind="${kind}"><h3>${esc(title.replace(/ \*$/, ''))}${/ \*$/.test(title) ? ' <span class="req" style="color:var(--error)">*</span>' : ''}</h3><div class="pf-prev" data-prev>${photos[kind] ? `<img src="${photoUrl(photos[kind])}" alt="${esc(title)}">` : `<div class="pf-empty">${icon('image')}<span>Belum ada foto</span></div>`}</div>
    <div class="small muted" style="margin:8px 0 12px">${esc(hint)}</div><div class="acts" style="justify-content:flex-start"><label class="btn ghost sm" style="cursor:pointer">${icon('upload')} Unggah foto<input type="file" accept="image/jpeg,image/png,image/webp" hidden data-file></label><button type="button" class="btn ghost sm" data-del ${photos[kind] ? '' : 'hidden'}>Hapus</button></div></div>`;
  const sec = (title, body) => `<section class="card pf-sec"><h3>${esc(title)}</h3>${body}</section>`;

  el.innerHTML = `<div class="pagehead"><div><h2>Profil</h2><p>Lengkapi profil Anda. Foto formal dipakai sebagai foto profil, dan foto seremoni dipakai untuk keperluan ucapan. Isian bertanda <span style="color:var(--error)">*</span> wajib diisi; TikTok dan riwayat pekerjaan boleh diisi nanti. Setelah kelengkapan 100%, tombol Bagikan akan membuka ID Card Digital Anda.</p></div></div>
  <div class="card pf-top"><div class="pf-avatar" id="pf-av">${photos.formal ? `<img src="${photoUrl(photos.formal)}" alt="">` : esc(ini)}</div>
    <div class="pf-who"><div class="pf-name" id="pf-name">${esc(d.account.name)}</div><div class="muted small" id="pf-sub">${esc(d.title || ({ admin: 'Administrator', staff: 'Staf Operasional', viewer: 'Manajemen / Viewer' }[d.account.role]))}</div></div>
    <div class="pf-prog"><div class="small muted">Kelengkapan profil</div><div class="pf-bar"><i id="pf-bar"></i></div><div class="small" id="pf-pct"></div><button type="button" class="btn sm" id="pf-share" hidden style="margin-top:10px">${icon('upload')} Bagikan ID Card</button></div></div>
  <div class="grid g2 pf-photos">${photoCard('formal', 'Foto Formal *', 'Dipakai sebagai foto profil. Disarankan rasio 4:5, wajah terlihat jelas.')}${photoCard('ceremony', 'Foto Seremoni *', 'Dipakai untuk keperluan ucapan (ulang tahun, penghargaan, dan sejenisnya).')}</div>
  <form id="pf" novalidate><div class="alert err" id="pf-err" hidden></div>
  ${sec('Identitas', `<div class="fgrid">${f('Nama Lengkap *', inp('full_name', val('full_name', '') || d.account.name, { max: 100 }))}
    ${f('Jenis Kelamin', `<div class="chips pf-jk">${O.jenis_kelamin.map((k) => `<label class="chip-c"><input type="radio" name="identity.jenis_kelamin" value="${k}" ${val('identity.jenis_kelamin') === k ? 'checked' : ''}><span>${k}</span></label>`).join('')}</div>`, '', '', true)}
    ${f('Agama *', `<select class="in" name="identity.agama">${opts(O.agama, val('identity.agama'), 'Pilih agama…')}</select>`)}
    ${f('Nomor WhatsApp *', inp('identity.whatsapp', val('identity.whatsapp'), { type: 'tel', ph: '0812xxxxxxxx', max: 20 }), '', 'Format Indonesia, mis. 0812 3456 7890')}
    ${f('Tempat Lahir', inp('identity.tempat_lahir', val('identity.tempat_lahir'), { max: 100, ph: 'Kota/kabupaten tempat lahir' }), '', '', true)}
    ${f('Tanggal Lahir', `<input class="in" type="date" name="identity.tanggal_lahir" value="${esc(val('identity.tanggal_lahir'))}" min="1930-01-01" max="${new Date().toISOString().slice(0, 10)}">`, '', '', true)}</div>`)}
  ${sec('Peran', `<div class="fgrid">${f('Nomor ID', `<input class="in" value="${esc(d.account.member_no || '')}" placeholder="Belum terdaftar" readonly aria-readonly="true">`, '', d.account.member_no ? 'Ditetapkan pengurus, tidak dapat diubah.' : 'Nomor ID belum ditetapkan. Hubungi admin.')}
    ${f('Angkatan Awal Bergabung *', `<select class="in" name="identity.angkatan_awal">${opts(O.angkatan, val('identity.angkatan_awal'), 'Pilih angkatan…')}</select>`)}
    ${f('Angkatan Saat Ini Aktif *', `<select class="in" name="identity.angkatan_aktif">${opts(O.angkatan, val('identity.angkatan_aktif') || D.angkatan_aktif, 'Pilih angkatan…')}</select>`)}
    ${f('Organisasi *', `<select class="in" name="peran.organisasi">${opts(O.organisasi.map((x) => [x.value, x.label]), peran0.organisasi, 'Pilih organisasi…')}</select>`)}
    ${f('Department *', '<select class="in" name="peran.department"></select>', '', 'Dulunya disebut Divisi')}
    ${f('Posisi *', '<select class="in" name="peran.posisi"></select>')}
    <div id="pf-team-w">${f('Team (Nama Tim) *', '<select class="in" name="peran.team"></select>')}</div></div>`)}
  ${sec('Pendidikan', `<div id="pf-edus"></div><button type="button" class="btn ghost sm" id="pf-edu-add" style="margin-top:12px">${icon('plus')} Tambah pendidikan</button>`)}
  ${sec('Pekerjaan', `<p class="small muted" id="pf-jobs-empty" style="margin:0 0 10px">Belum ada riwayat pekerjaan. Bagian ini boleh dikosongkan.</p><div id="pf-jobs"></div><button type="button" class="btn ghost sm" id="pf-job-add" style="margin-top:12px">${icon('plus')} Tambah pekerjaan</button>`)}
  ${sec('Alamat', `${addrHtml('ktp', 'Alamat Asal atau Sesuai dengan KTP', val('address.ktp', null))}
    ${addrHtml('dom', 'Alamat Domisili', val('address.domisili', null), `<label class="chk" style="margin:0 0 12px"><input type="checkbox" id="pf-same" ${get(P, 'address.same_as_ktp', false) ? 'checked' : ''}> Sama dengan alamat KTP</label>`)}`)}
  ${sec('Social Media', `<div class="fgrid">${f('Email *', inp('social.email', val('social.email'), { type: 'email', max: 120 }))}${f('LinkedIn *', inp('social.linkedin', val('social.linkedin'), { ph: 'https://www.linkedin.com/in/namaanda', max: 250 }))}
    ${f('Instagram *', inp('social.instagram', val('social.instagram') ? '@' + val('social.instagram') : '', { ph: '@namaanda', max: 80 }))}${f('TikTok', inp('social.tiktok', val('social.tiktok') ? '@' + val('social.tiktok') : '', { ph: '@namaanda', max: 80 }))}</div>`)}
  ${sec('Kontak Darurat', `<div class="fgrid">${f('Nama Kontak *', inp('emergency.nama', val('emergency.nama'), { max: 100 }))}${f('Hubungan *', `<select class="in" name="emergency.hubungan">${opts(O.hubungan, val('emergency.hubungan'), 'Pilih hubungan…')}</select>`)}${f('Nomor WhatsApp *', inp('emergency.whatsapp', val('emergency.whatsapp'), { type: 'tel', ph: '0812xxxxxxxx', max: 20 }))}</div>`)}
  ${sec('Minat', `<label class="f">Hobi <span class="req">*</span></label><div class="chips pf-hobi">${O.hobi.map((h) => `<label class="chip-c"><input type="checkbox" value="${esc(h)}" ${(P.interests?.hobi || []).includes(h) ? 'checked' : ''}><span>${esc(h)}</span></label>`).join('')}</div>
    <div id="pf-hobi-lain" style="margin-top:12px" ${(P.interests?.hobi || []).includes('Lainnya') ? '' : 'hidden'}>${f('Hobi Lainnya (isi sendiri) *', inp('interests.hobi_lain', val('interests.hobi_lain'), { max: 100, ph: 'Tulis hobi Anda' }))}</div>
    <div class="fgrid" style="margin-top:16px">${f('Apakah Memiliki Kendaraan Pribadi? *', `<div class="chips pf-kend">${O.kendaraan.map((k) => `<label class="chip-c"><input type="radio" name="interests.kendaraan" value="${k}" ${val('interests.kendaraan') === k ? 'checked' : ''}><span>${k}</span></label>`).join('')}</div>`, 'full')}${f('Karir Impian *', inp('interests.karir_impian', val('interests.karir_impian'), { max: 100 }))}${f('Kalimat Motivasi *', `<textarea class="in" name="interests.motivasi" maxlength="200" placeholder="Maksimal 200 karakter">${esc(val('interests.motivasi'))}</textarea>`, 'full')}</div>`)}
  <div class="pf-save"><span class="small muted" id="pf-saved">${d.updated_at ? 'Terakhir disimpan ' + esc(d.updated_at.slice(8, 10) + '/' + d.updated_at.slice(5, 7) + '/' + d.updated_at.slice(0, 4) + ' ' + d.updated_at.slice(11, 16)) : 'Belum pernah disimpan'}</span><button class="btn" id="pf-ok" type="submit">Simpan Profil</button></div></form>
  <section class="card pf-sec" style="margin-top:20px"><h3><span class="pf-l">${icon('shield')}</span>Keamanan: Ganti Kata Sandi</h3><div class="alert err" id="pw-err" hidden></div><div class="fgrid">${f('Kata sandi saat ini', '<input class="in" type="password" id="cp0" autocomplete="current-password">', 'full')}${f('Kata sandi baru (min. 8 karakter)', '<input class="in" type="password" id="cp1" autocomplete="new-password">', 'full')}${f('Ulangi kata sandi baru', '<input class="in" type="password" id="cp2" autocomplete="new-password">', 'full')}</div><button class="btn mt" id="pw-ok" type="button">Simpan Kata Sandi</button></section>`;

  const form = el.querySelector('#pf'); const ktp = form.querySelector('[data-addr=ktp]'), dom = form.querySelector('[data-addr=dom]'); const same = form.querySelector('#pf-same');
  /* Peran: pilihan department/team/posisi mengikuti organisasi */
  const pOrg = form.querySelector('[name="peran.organisasi"]'), pDept = form.querySelector('[name="peran.department"]'), pTeam = form.querySelector('[name="peran.team"]'), pPos = form.querySelector('[name="peran.posisi"]'), teamW = form.querySelector('#pf-team-w');
  const peranSync = (cur = {}) => {
    const org = pOrg.value; const depts = org ? O.departments[org] : []; const dept = depts.includes(cur.department ?? pDept.value) ? (cur.department ?? pDept.value) : '';
    pDept.innerHTML = opts(depts, dept, org ? 'Pilih department…' : 'Pilih organisasi dulu…'); pDept.disabled = !org;
    const pos = org === 'Ruang Pangan' ? (dept ? O.posisi_rp[dept === 'Executive' ? 'Executive' : 'Lainnya'] : []) : org ? O.posisi[org] : [];
    const p0 = pos.includes(cur.posisi ?? pPos.value) ? (cur.posisi ?? pPos.value) : ''; pPos.innerHTML = opts(pos, p0, !org ? 'Pilih organisasi dulu…' : pos.length ? 'Pilih posisi…' : 'Pilih department dulu…'); pPos.disabled = !pos.length;
    const teams = org === 'Ruang Pangan' && dept && p0 && p0 !== 'Vice President' ? O.teams[dept] : []; teamW.hidden = !teams.length;
    const team = teams.includes(cur.team ?? pTeam.value) ? (cur.team ?? pTeam.value) : ''; pTeam.innerHTML = opts(teams, team, 'Pilih team…');
  };
  peranSync(peran0);
  pPos.addEventListener('change', () => peranSync({ department: pDept.value, posisi: pPos.value }));
  pOrg.addEventListener('change', () => peranSync({ department: '', team: '', posisi: '' })); pDept.addEventListener('change', () => peranSync({ department: pDept.value, team: '', posisi: '' }));
  form.querySelector('.pf-hobi').addEventListener('change', () => { form.querySelector('#pf-hobi-lain').hidden = !form.querySelector('.pf-hobi input[value="Lainnya"]').checked; });
  wireAddr(ktp); wireAddr(dom);
  const lock = (on) => dom.querySelectorAll('select,input,textarea').forEach((x) => (x.disabled = on));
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
  const eduHtml = (e) => `<div class="edu" data-edu><div class="edu-h"><b data-n></b><button type="button" class="btn ghost sm" data-edel>Hapus</button></div><div class="fgrid">
    ${f('Jenjang Pendidikan *', `<select class="in" data-f="jenjang">${opts(O.jenjang, e.jenjang, 'Pilih jenjang…')}</select>`, 'full')}
    <div class="full fgrid" data-kuliah>${f('Universitas *', `<select class="in" data-f="universitas">${opts(O.universitas, e.universitas, 'Pilih universitas…')}</select>`, 'full')}
      <div class="full" data-lain ${e.universitas === 'Lainnya' ? '' : 'hidden'}>${f('Nama Universitas (Lainnya) *', `<input class="in" data-f="universitas_lain" value="${esc(e.universitas_lain || '')}" maxlength="120" autocomplete="off">`)}</div>
      ${f('Fakultas *', `<input class="in" data-f="fakultas" value="${esc(e.fakultas || '')}" maxlength="100" autocomplete="off">`)}${f('Jurusan *', `<input class="in" data-f="jurusan" value="${esc(e.jurusan || '')}" maxlength="100" autocomplete="off">`)}${f('Program Studi *', `<input class="in" data-f="prodi" value="${esc(e.prodi || '')}" maxlength="100" autocomplete="off">`, 'full')}</div>
    <div class="full fgrid" data-sma>${f('Nama SMA *', `<input class="in" data-f="nama_sma" value="${esc(e.nama_sma || '')}" maxlength="150" autocomplete="off">`, 'full')}
      ${['prov', 'kab', 'kec'].map((lv) => f(LBL[lv] + ' *', `<select class="in" data-lv="${lv}"><option value="">Pilih ${LBL[lv].toLowerCase()}…</option></select>`)).join('')}</div>
    ${f('Tanggal Mulai *', ymSel('mulai', e.mulai))}<div data-eselesai ${e.saat_ini ? 'hidden' : ''}>${f('Tanggal Selesai *', ymSel('selesai', e.selesai, YEARS_F))}</div>
    <div class="full"><label class="chk" style="margin:0"><input type="checkbox" data-f="saat_ini" ${e.saat_ini ? 'checked' : ''}> Pendidikan saat ini</label></div></div></div>`;
  const eduView = (box) => { const j = box.querySelector('[data-f=jenjang]').value; box.querySelector('[data-kuliah]').hidden = !j || j === 'SMA'; box.querySelector('[data-sma]').hidden = j !== 'SMA'; };
  const eduNum = () => { const all = eduBox.querySelectorAll('[data-edu]'); all.forEach((b, i) => { b.querySelector('[data-n]').textContent = `Pendidikan ${i + 1}`; b.querySelector('[data-edel]').hidden = all.length < 2; }); };
  async function addEdu(e = {}) {
    const wrap = document.createElement('div'); wrap.innerHTML = eduHtml(e); const box = wrap.firstElementChild; eduBox.appendChild(box);
    const sma = box.querySelector('[data-sma]'); wireAddr(sma, 2); eduView(box); eduNum();
    box.querySelector('[data-f=jenjang]').addEventListener('change', () => { eduView(box); progress(); });
    box.querySelector('[data-f=saat_ini]').addEventListener('change', (ev) => { box.querySelector('[data-eselesai]').hidden = ev.target.checked; if (ev.target.checked) box.querySelectorAll('[data-eselesai] select').forEach((x) => (x.value = '')); progress(); });
    box.querySelector('[data-f=universitas]').addEventListener('change', (ev) => { box.querySelector('[data-lain]').hidden = ev.target.value !== 'Lainnya'; });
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
  form.querySelector('#pf-job-add').addEventListener('click', async () => { if (jobBox.children.length >= 10) return toast('Maksimal 10 riwayat pekerjaan', 'error'); await addJob({}); });
  const readJobs = () => [...jobBox.querySelectorAll('[data-job]')].map((b) => { const v = (k) => b.querySelector(`[data-f=${k}]`)?.value.trim() ?? ''; const lv = (k) => { const x = b.querySelector(`[data-loc] [data-lv=${k}]`)?.value; return x ? { kode: x } : null; };
    const dt = (c) => (v(c + '-y') && v(c + '-m') ? `${v(c + '-y')}-${v(c + '-m')}` : ''); const part = (c) => !!v(c + '-y') !== !!v(c + '-m'); const masih = b.querySelector('[data-f=masih]').checked;
    return { jabatan: v('jabatan'), perusahaan: v('perusahaan'), tipe: v('tipe'), mulai: dt('mulai'), masih, selesai: masih ? '' : dt('selesai'), prov: lv('prov'), kab: lv('kab'), kec: lv('kec'), _partial: part('mulai') || (!masih && part('selesai')) }; });
  form.querySelector('#pf-edu-add').addEventListener('click', async () => { if (eduBox.children.length >= 6) return toast('Maksimal 6 riwayat pendidikan', 'error'); await addEdu({}); progress(); });

  const collect = () => {
    const g = (n) => form.querySelector(`[name="${n}"]`)?.value.trim() ?? '';
    return { full_name: g('full_name'), identity: { jenis_kelamin: form.querySelector('[name="identity.jenis_kelamin"]:checked')?.value || '', agama: g('identity.agama'), tempat_lahir: g('identity.tempat_lahir'), tanggal_lahir: g('identity.tanggal_lahir'), whatsapp: g('identity.whatsapp'), angkatan_awal: g('identity.angkatan_awal'), angkatan_aktif: g('identity.angkatan_aktif') },
      peran: { organisasi: g('peran.organisasi'), department: g('peran.department'), team: teamW.hidden ? '' : g('peran.team'), posisi: g('peran.posisi') },
      jobs: readJobs().map(({ _partial, ...j }) => j),
      education: [...eduBox.querySelectorAll('[data-edu]')].map((b) => { const v = (k) => b.querySelector(`[data-f=${k}]`)?.value.trim() ?? ''; const lv = (k) => { const x = b.querySelector(`[data-sma] [data-lv=${k}]`)?.value; return x ? { kode: x } : null; };
        const dt = (c) => (v(c + '-y') && v(c + '-m') ? `${v(c + '-y')}-${v(c + '-m')}` : ''); const saat = b.querySelector('[data-f=saat_ini]').checked; const per = { mulai: dt('mulai'), saat_ini: saat, selesai: saat ? '' : dt('selesai') };
        return v('jenjang') === 'SMA' ? { jenjang: 'SMA', nama_sma: v('nama_sma'), prov: lv('prov'), kab: lv('kab'), kec: lv('kec'), ...per } : { jenjang: v('jenjang'), universitas: v('universitas'), universitas_lain: v('universitas_lain'), fakultas: v('fakultas'), jurusan: v('jurusan'), prodi: v('prodi'), ...per }; }),
      address: { ktp: getAddr(ktp), same_as_ktp: same.checked, domisili: same.checked ? null : getAddr(dom) },
      social: { email: g('social.email'), linkedin: g('social.linkedin'), instagram: g('social.instagram'), tiktok: g('social.tiktok') }, emergency: { nama: g('emergency.nama'), hubungan: g('emergency.hubungan'), whatsapp: g('emergency.whatsapp') },
      interests: { hobi: [...form.querySelectorAll('.pf-hobi input:checked')].map((x) => x.value), hobi_lain: g('interests.hobi_lain'), kendaraan: form.querySelector('[name="interests.kendaraan"]:checked')?.value || '', karir_impian: g('interests.karir_impian'), motivasi: g('interests.motivasi') } };
  };
  const progress = () => {
    const c = collect(); const addrDone = (a) => !!(a.kel && a.alamat);
    const items = SECTIONS_DONE({ photos, i: c.identity, p: { ...c.peran, needTeam: c.peran.organisasi === 'Ruang Pangan' && !!c.peran.posisi && c.peran.department !== 'Executive' && c.peran.posisi !== 'Vice President' }, e: c.education, ktp: { kel: c.address.ktp.kel, alamat: c.address.ktp.alamat }, dom: { kel: c.address.domisili?.kel, alamat: c.address.domisili?.alamat }, same: c.address.same_as_ktp, jobs: c.jobs, s: c.social, em: c.emergency, hobi: c.interests.hobi, it: { karir: c.interests.karir_impian, motivasi: c.interests.motivasi, kendaraan: c.interests.kendaraan } });
    void addrDone; const n = items.filter((x) => x[1]).length, pct = Math.round((n / items.length) * 100);
    el.querySelector('#pf-share').hidden = pct < 100; el.querySelector('#pf-bar').style.width = pct + '%'; el.querySelector('#pf-pct').textContent = `${pct}% (${n} dari ${items.length} bagian terisi)`;
  };
  form.addEventListener('input', progress); form.addEventListener('change', progress); progress();

  el.querySelector('#pf-share').onclick = (ev) => busy(ev.currentTarget || ev.target, async () => { // simpan dulu agar kartu memakai data terbaru, lalu buka ID Card
    const err = el.querySelector('#pf-err'); err.hidden = true;
    try { await api('/profile', { method: 'PUT', body: collect() }); location.hash = '#/idcard';
      // tab yang dibuka sebelum pembaruan aplikasi masih memuat navigasi lama (tidak mengenal /idcard) → muat ulang agar memakai versi terbaru
      setTimeout(() => { if (location.hash === '#/idcard' && document.getElementById('title')?.textContent !== 'ID Card Digital') location.reload(); }, 800); } catch (x) { err.hidden = false; err.textContent = x.message; err.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
  });
  form.onsubmit = (e) => { e.preventDefault(); busy(el.querySelector('#pf-ok'), async () => {
    const err = el.querySelector('#pf-err'); err.hidden = true;
    try { if (readJobs().some((j) => j._partial)) throw new Error('Tanggal pekerjaan: pilih bulan dan tahun sekaligus (atau kosongkan keduanya)'); const r = await api('/profile', { method: 'PUT', body: collect() }); state.user.name = r.account.name; window.dispatchEvent(new CustomEvent('rp-title', { detail: r.title })); el.querySelector('#pf-sub').textContent = r.title || ({ admin: 'Administrator', staff: 'Staf Operasional', viewer: 'Manajemen / Viewer' }[r.account.role]); const nm = document.querySelector('#uc .who b'); if (nm) nm.textContent = r.account.name; el.querySelector('#pf-name').textContent = r.account.name;
      el.querySelector('#pf-saved').textContent = 'Tersimpan ' + new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' }); toast('Profil tersimpan'); }
    catch (x) { err.hidden = false; err.textContent = x.message; err.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
  }); };

  /* foto */
  el.querySelectorAll('.pf-photo').forEach((card) => {
    const kind = card.dataset.kind; const prev = card.querySelector('[data-prev]'); const del = card.querySelector('[data-del]');
    const show = () => { prev.innerHTML = photos[kind] ? `<img src="${photoUrl(photos[kind])}?t=${Date.now()}" alt="">` : `<div class="pf-empty">${icon('image')}<span>Belum ada foto</span></div>`; del.hidden = !photos[kind];
      if (kind === 'formal') { el.querySelector('#pf-av').innerHTML = photos.formal ? `<img src="${photoUrl(photos.formal)}?t=${Date.now()}" alt="">` : esc(ini); window.dispatchEvent(new CustomEvent('rp-avatar', { detail: photos.formal })); } progress(); };
    card.querySelector('[data-file]').addEventListener('change', async (e) => {
      const file = e.target.files[0]; e.target.value = ''; if (!file) return;
      if (file.size > MAX_UPLOAD) return toast('Ukuran foto maksimal 5 MB', 'error');
      prev.style.opacity = .5;
      try { const blob = await compress(file, kind === 'formal' ? 900 : 1400); const fd = new FormData(); fd.append('file', blob, 'foto.jpg');
        const r = await fetch(`/api/profile/photo/${kind}`, { method: 'POST', body: fd, credentials: 'same-origin' }); const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'Unggah gagal');
        photos[kind] = j.file; show(); toast('Foto tersimpan'); } catch (x) { toast(x.message, 'error'); }
      prev.style.opacity = 1;
    });
    del.addEventListener('click', async () => { const ok = await confirmBox({ title: 'Hapus foto?', message: 'Foto ini akan dihapus dari profil Anda.', danger: true, confirmText: 'Hapus' }); if (!ok) return; try { await api(`/profile/photo/${kind}`, { method: 'DELETE' }); photos[kind] = null; show(); toast('Foto dihapus'); } catch (x) { toast(x.message, 'error'); } });
  });

  /* ganti kata sandi */
  eyeify(el);
  el.querySelector('#pw-ok').onclick = (ev) => busy(ev.target, async () => {
    const er = el.querySelector('#pw-err'); er.hidden = true; const [a, b, c] = ['cp0', 'cp1', 'cp2'].map((i) => el.querySelector('#' + i).value);
    try { if (b !== c) throw new Error('Konfirmasi kata sandi tidak sama'); await api('/auth/password', { method: 'POST', body: { current: a, next: b } }); toast('Kata sandi berhasil diganti'); ['cp0', 'cp1', 'cp2'].forEach((i) => (el.querySelector('#' + i).value = '')); }
    catch (x) { er.hidden = false; er.textContent = x.message; }
  });
}
