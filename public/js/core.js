export const state = { user: null, settings: {}, C: {}, lookups: null };

/* ---------- util ---------- */
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nf = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 });
export const fmtNum = (n) => (n == null || n === '' ? '–' : nf.format(n));
export const fmtKg = (n) => (n == null ? '–' : nf.format(n) + ' kg');
export const fmtDate = (s) => (s ? `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}` : '–');
export const fmtDT = (s) => (s ? `${fmtDate(s)} ${s.slice(11, 16)}` : '–');
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
export const fmtMonth = (s) => `${MON[+s.slice(5, 7) - 1]} ${s.slice(2, 4)}`;
export const fmtDay = (s) => `${s.slice(8, 10)}/${s.slice(5, 7)}`;
export function jakartaNow() {
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(new Date()).reduce((a, x) => (a[x.type] = x.value, a), {});
  return { date: `${p.year}-${p.month}-${p.day}`, dt: `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}` };
}
export const qs = (o) => new URLSearchParams(Object.entries(o).filter(([, v]) => v !== '' && v != null && v !== false)).toString();
export const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now() + '-' + Math.random());

const ICONS = {
  hammer: '<path d="m15 12-8.373 8.373a1 1 0 1 1-3-3L12 9"/><path d="m18 15 4-4"/><path d="m21.5 11.5-1.914-1.914A2 2 0 0 1 19 8.172V7l-2.26-2.26a6 6 0 0 0-4.202-1.756L9 2.96l.92.82A6.18 6.18 0 0 1 12 8.4V10l2 2h1.172a2 2 0 0 1 1.414.586L18.5 14.5"/>',
  handshake: '<path d="m11 17 2 2a1 1 0 1 0 3-3"/><path d="m14 14 2.5 2.5a1 1 0 1 0 3-3l-3.88-3.88a3 3 0 0 0-4.24 0l-.88.88a1 1 0 1 1-3-3l2.81-2.81a5.79 5.79 0 0 1 7.06-.87l.47.28a2 2 0 0 0 1.42.25L21 4"/><path d="m21 3 1 11h-2"/><path d="M3 3 2 14l6.5 6.5a1 1 0 1 0 3-3"/><path d="M3 4h8"/>',
  wallet: '<path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1"/><path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4"/>',
  newspaper: '<path d="M15 18h-5"/><path d="M18 14h-8"/><path d="M4 22h16a2 2 0 0 0 2-2V4a2 2 0 0 0-2-2H8a2 2 0 0 0-2 2v16a2 2 0 0 1-4 0v-9a2 2 0 0 1 2-2h2"/><rect width="8" height="4" x="10" y="6" rx="1"/>',
  lock: '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
  pen: '<path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/>',
  grid: '<rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>',
  home: '<path d="M3 11l9-8 9 8"/><path d="M5 10v10h14V10"/><path d="M10 20v-6h4v6"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><polyline points="3 7 12 13 21 7"/>',
  instagram: '<rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.3" cy="6.7" r="1" fill="currentColor" stroke="none"/>',
  tiktok: '<path d="M14 3v11.2a3.7 3.7 0 1 1-3.7-3.7"/><path d="M14 3c.3 2.4 1.9 4.2 4.6 4.5"/>',
  linkedin: '<rect x="3" y="3" width="18" height="18" rx="3"/><line x1="8" y1="10.5" x2="8" y2="16.5"/><circle cx="8" cy="7.6" r=".9" fill="currentColor" stroke="none"/><path d="M12 16.5v-6m0 3c0-2 1.3-3 2.8-3 1.7 0 2.2 1.1 2.2 3v3"/>',
  upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/>',
  box: '<path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><polyline points="3.27 6.96 12 12.01 20.73 6.96"/><line x1="12" y1="22.08" x2="12" y2="12"/>',
  briefcase: '<rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/>',
  users: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
  food: '<path d="M18 8h1a4 4 0 0 1 0 8h-1"/><path d="M2 8h16v9a4 4 0 0 1-4 4H6a4 4 0 0 1-4-4V8z"/><line x1="6" y1="1" x2="6" y2="4"/><line x1="10" y1="1" x2="10" y2="4"/><line x1="14" y1="1" x2="14" y2="4"/>',
  file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/>',
  sliders: '<line x1="4" y1="21" x2="4" y2="14"/><line x1="4" y1="10" x2="4" y2="3"/><line x1="12" y1="21" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="3"/><line x1="20" y1="21" x2="20" y2="16"/><line x1="20" y1="12" x2="20" y2="3"/><line x1="1" y1="14" x2="7" y2="14"/><line x1="9" y1="8" x2="15" y2="8"/><line x1="17" y1="16" x2="23" y2="16"/>',
  bell: '<path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/>',
  menu: '<line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="18" x2="21" y2="18"/>',
  search: '<circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>',
  plus: '<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>',
  x: '<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>',
  edit: '<path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>',
  eye: '<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>',
  logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/>',
  undo: '<polyline points="1 4 1 10 7 10"/><path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10"/>',
  alert: '<path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>',
  heart: '<path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/>',
  trend: '<polyline points="23 6 13.5 15.5 8.5 10.5 1 18"/><polyline points="17 6 23 6 23 12"/>',
  check: '<polyline points="20 6 9 17 4 12"/>',
  image: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/>',
  calendar: '<rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/>',
  folder: '<path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/>',
  sitemap: '<rect x="9" y="2" width="6" height="5" rx="1"/><rect x="2" y="17" width="6" height="5" rx="1"/><rect x="16" y="17" width="6" height="5" rx="1"/><path d="M12 7v5M5 17v-5h14v5"/>',
  flag: '<path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><line x1="4" y1="22" x2="4" y2="15"/>',
  clock: '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>',
  award: '<circle cx="12" cy="8" r="7"/><polyline points="8.21 13.89 7 23 12 20 17 23 15.79 13.88"/>',
  user: '<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
  shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><polyline points="9 12 11 14 15 10"/>',
  camera: '<path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/>',
  leaf: '<path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10z"/><path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12"/>',
  megaphone: '<path d="M3 11v2a1 1 0 0 0 1 1h2l5 4V6L6 10H4a1 1 0 0 0-1 1z"/><path d="M15 9a4 4 0 0 1 0 6"/><path d="M18 6a8 8 0 0 1 0 12"/>',
  coins: '<ellipse cx="12" cy="6" rx="8" ry="3"/><path d="M4 6v6c0 1.7 3.6 3 8 3s8-1.3 8-3V6"/><path d="M4 12v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6"/>',
  external: '<path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/>',
  eyeoff: '<path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/>',
  chevleft: '<polyline points="15 18 9 12 15 6"/>',
  chevright: '<polyline points="9 18 15 12 9 6"/>',
  percent: '<line x1="19" y1="5" x2="5" y2="19"/><circle cx="6.5" cy="6.5" r="2.5"/><circle cx="17.5" cy="17.5" r="2.5"/>',
};
export const icon = (n) => `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${ICONS[n] || ''}</svg>`;
/* branding situs internal "Rangkulan" (landing page tetap memakai logo Ruang Pangan); logo dipakai persis seperti aslinya */
export const rkLogo = (s = 40) => `<img src="/img/rangkulan-logo.png" width="${s}" height="${s}" alt="Rangkulan" class="rk-logo" style="width:${s}px;height:${s}px">`;
/* mengganti favicon tab (landing = logo Ruang Pangan; situs internal = Rangkulan); tag cadangan di <head> dibuang agar tidak menimpa */
export const setFavicon = (href) => { const ls = [...document.querySelectorAll('link[rel=icon]')]; let l = ls[0]; if (!l) { l = document.createElement('link'); l.rel = 'icon'; document.head.appendChild(l); } if (l.getAttribute('href') === href && ls.length === 1) return; ls.slice(1).forEach((x) => x.remove()); ['sizes', 'type'].forEach((k) => l.removeAttribute(k)); l.setAttribute('href', href); };
export const logoSvg = (s = 40) => `<img src="/logo.png" width="${s}" height="${s}" alt="Ruang Pangan" class="logo-img" style="width:${s}px;height:${s}px">`;

/* ---------- api ---------- */
export async function api(url, { method = 'GET', body, key } = {}) {
  const headers = {}; if (body !== undefined) headers['Content-Type'] = 'application/json'; if (key) headers['X-Idempotency-Key'] = key;
  let r;
  try { r = await fetch('/api' + url, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined, credentials: 'same-origin' }); }
  catch { throw new Error('Tidak dapat terhubung ke server. Periksa koneksi Anda.'); }
  const data = await r.json().catch(() => ({}));
  if (r.status === 401 && !url.startsWith('/auth/login')) { window.dispatchEvent(new Event('unauth')); throw new Error(data.error || 'Sesi berakhir'); }
  if (!r.ok) throw new Error(data.error || 'Terjadi kesalahan');
  return data;
}
export const MAX_UPLOAD = 5 * 1024 * 1024; // batas per foto (sebelum dikompres)
/* kompres di browser agar unggahan kecil (batas body fungsi serverless ±4,5 MB); server tetap mengompres ulang menjadi WebP */
const isHeic = (f) => /^image\/hei[cf]/i.test(f.type || '') || /\.hei[cf]$/i.test(f.name || '');
let heicLib;
async function heicToJpeg(file) { // HEIC/HEIF tidak didukung semua browser: konversi ke JPEG (pustaka dimuat saat dibutuhkan)
  if (!window.heic2any) await (heicLib || (heicLib = new Promise((ok, no) => { const s = document.createElement('script'); s.src = '/vendor/heic2any.min.js'; s.onload = ok; s.onerror = () => no(new Error('Gagal memuat pengonversi HEIC')); document.head.append(s); })));
  const out = await window.heic2any({ blob: file, toType: 'image/jpeg', quality: 0.86 });
  return Array.isArray(out) ? out[0] : out;
}
const decode = (blob) => new Promise((ok, no) => { const url = URL.createObjectURL(blob); const i = new Image(); i.onload = () => { URL.revokeObjectURL(url); ok(i); }; i.onerror = () => { URL.revokeObjectURL(url); no(new Error('Berkas bukan gambar yang valid')); }; i.src = url; });
export async function compressImage(file, max = 1600) {
  let img;
  if (isHeic(file)) { try { img = await decode(file); } catch (_) { img = await decode(await heicToJpeg(file).catch(() => { throw new Error('Foto HEIC tidak dapat diproses; coba ekspor sebagai JPG'); })); } }
  else { try { img = await decode(file); } catch (e) { img = await decode(await heicToJpeg(file).catch(() => { throw e; })); } } // jaga-jaga: HEIC dengan tipe/ekstensi keliru
  const k = Math.min(1, max / Math.max(img.width, img.height)); const cv = document.createElement('canvas'); cv.width = Math.round(img.width * k); cv.height = Math.round(img.height * k);
  const x = cv.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, cv.width, cv.height); x.drawImage(img, 0, 0, cv.width, cv.height);
  return await new Promise((ok) => cv.toBlob(ok, 'image/jpeg', 0.86));
}
export async function upload(file, kind = 'photo') {
  const lim = kind === 'foodrescue' ? 4.5 * 1024 * 1024 : kind === 'akademik' || kind === 'rapat' ? 3 * 1024 * 1024 : MAX_UPLOAD; if (file.size > lim) throw new Error(kind === 'foodrescue' ? 'Ukuran foto maksimal 4,5 MB' : kind === 'akademik' || kind === 'rapat' ? 'Ukuran foto maksimal 3 MB' : 'Ukuran berkas maksimal 5 MB');
  if (/^image\/(jpeg|png|webp|hei[cf])/i.test(file.type) || /\.(jpe?g|png|webp|hei[cf])$/i.test(file.name || '')) { try { file = await compressImage(file); } catch (_) { /* biarkan server yang menolak */ } }
  const fd = new FormData(); fd.append('kind', kind); fd.append('file', file, /\.hei[cf]$/i.test(file.name || '') ? 'foto.jpg' : (file.name || 'foto.jpg'));
  const r = await fetch('/api/upload', { method: 'POST', body: fd, credentials: 'same-origin' });
  const d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d.error || 'Unggah gagal'); return d.file;
}
export async function lookups(force) { if (!state.lookups || force) state.lookups = await api('/lookups'); return state.lookups; }
/* kewenangan pengguna */
export const ROLE = { admin: 'Administrator', executive: 'Executive', reguler: 'Reguler', alumni: 'Alumni' };
export const ALUMNI_PAGES = ['home', 'keanggotaan', 'profile']; // satu-satunya menu untuk kewenangan Alumni
export const can = (...roles) => roles.includes(state.user?.role);
export const canAdd = (menu) => state.user?.role === 'admin' || (state.addMenus || []).includes(menu); // otorisasi menu: nama yang boleh menambah data (diatur admin)

/* ---------- toast, modal ---------- */
export function toast(msg, type = 'ok') {
  const el = document.createElement('div'); el.className = 'toast ' + (type === 'ok' ? '' : type); el.setAttribute('role', 'status');
  el.innerHTML = `<b>${type === 'error' ? 'Gagal' : type === 'warn' ? 'Perhatian' : 'Berhasil'}</b><div class="small">${esc(msg)}</div>`;
  document.getElementById('toasts').append(el); setTimeout(() => el.remove(), type === 'error' ? 6500 : 3800);
}
export function modal(title, body, { size = '', footer = '', onClose, dismiss = true } = {}) {
  const d = document.createElement('dialog'); d.className = size;
  d.innerHTML = `<div class="mh2"><h3>${esc(title)}</h3>${dismiss ? `<button class="iconbtn" data-close aria-label="Tutup">${icon('x')}</button>` : ''}</div><div class="mb2">${body}</div>${footer ? `<div class="mf">${footer}</div>` : ''}`;
  document.body.append(d);
  const close = () => { d.close(); };
  d.addEventListener('click', (e) => { if (e.target.closest('[data-close]')) close(); });
  if (!dismiss) d.addEventListener('cancel', (e) => e.preventDefault());
  d.addEventListener('close', () => { d.remove(); onClose?.(); });
  d.showModal(); return { el: d, close, body: d.querySelector('.mb2') };
}
export function confirmBox({ title, message, confirmText = 'Ya, lanjutkan', danger = false, reasonLabel = '' }) {
  return new Promise((resolve) => {
    let result = null;
    const m = modal(title, `<p style="margin:0 0 ${reasonLabel ? 12 : 0}px">${message}</p>${reasonLabel ? `<label class="f">${esc(reasonLabel)} <span class="req">*</span></label><textarea class="in" id="cb-reason" maxlength="500"></textarea><div class="alert err" id="cb-err" hidden style="margin:10px 0 0"></div>` : ''}`, { size: 'sm',
      footer: `<button class="btn ghost" data-close>Batal</button><button class="btn ${danger ? 'danger' : ''}" id="cb-ok">${esc(confirmText)}</button>`, onClose: () => resolve(result) });
    m.el.querySelector('#cb-ok').onclick = () => {
      if (reasonLabel) { const v = m.el.querySelector('#cb-reason').value.trim(); if (!v) { const e = m.el.querySelector('#cb-err'); e.hidden = false; e.textContent = reasonLabel + ' wajib diisi'; return; } result = v; } else result = true; m.close();
    };
  });
}
/* kunci tombol saat proses → cegah submit ganda */
export async function busy(btn, fn) {
  if (btn.disabled) return; btn.disabled = true; btn.classList.add('loading');
  try { return await fn(); } finally { btn.disabled = false; btn.classList.remove('loading'); }
}

/* ---------- komponen ---------- */
const BADGE = { 'Aktif': 'b-ok', 'Nonaktif': 'b-gray', 'Selesai': 'b-ok', 'Dibatalkan': 'b-err', 'Tersedia': 'b-ok', 'Terdistribusi Sebagian': 'b-part', 'Hampir Kedaluwarsa': 'b-warn', 'Kedaluwarsa': 'b-err',
  'Habis Terdistribusi': 'b-gray', 'Ditahan / Belum Disetujui': 'b-gold', 'Perencanaan': 'b-gold', 'Draft': 'b-gold', 'Berlaku': 'b-ok', 'Direvisi': 'b-warn', 'Berjalan': 'b-part', 'Ditunda': 'b-warn', 'Direncanakan': 'b-gold', 'Berlangsung': 'b-part', 'Internal': 'b-gray', 'Eksternal': 'b-part', 'Publik': 'b-ok', 'Kolaborasi': 'b-gold', 'Lulus': 'b-ok', 'Menunggu': 'b-gold', 'Tidak Lulus': 'b-err' };
export const badge = (s) => `<span class="badge ${BADGE[s] || 'b-gray'}">${esc(s)}</span>`;
export const opts = (list, sel, ph) => (ph != null ? `<option value="">${esc(ph)}</option>` : '') + list.map((o) => { const [v, l] = Array.isArray(o) ? o : [o, o]; return `<option value="${esc(v)}"${String(v) === String(sel) ? ' selected' : ''}>${esc(l)}</option>`; }).join('');
export const field = (label, inner, { req = false, cls = '', hint = '' } = {}) => `<div class="${cls}"><label class="f">${esc(label)}${req ? ' <span class="req">*</span>' : ''}</label>${inner}${hint ? `<div class="hint">${esc(hint)}</div>` : ''}</div>`;
export const empty = (title, text, action = '') => `<div class="empty"><div style="opacity:.5;margin-bottom:8px">${icon('box')}</div><b>${esc(title)}</b>${esc(text)}${action ? `<div class="mt">${action}</div>` : ''}</div>`;
export function formValues(root) {
  const o = {};
  root.querySelectorAll('[name]').forEach((el) => { if (el.disabled && el.type !== 'hidden') return; o[el.name] = el.type === 'checkbox' ? el.checked : el.value.trim(); });
  return o;
}
export const photoUrl = (f) => '/uploads/' + encodeURIComponent(f);
export const gallery = (files) => (files?.length ? `<div class="thumbs">${files.map((f) => (f.endsWith('.pdf') ? `<a class="thumb" href="${photoUrl(f)}" target="_blank" rel="noopener">PDF</a>` : `<a class="thumb" href="${photoUrl(f)}" target="_blank" rel="noopener"><img src="${photoUrl(f)}" alt="Dokumentasi" loading="lazy"></a>`)).join('')}</div>` : '<span class="muted">Tidak ada</span>');

/* pemilih foto/berkas — kembalikan {get(), pending()} */
export function photoPicker(el, { initial = [], max = 5, kind = 'photo', label = 'Unggah foto' } = {}) {
  let files = [...initial]; let uploading = 0;
  const accept = kind === 'receipt' ? 'image/*,.heic,.heif,application/pdf' : 'image/*,.heic,.heif';
  /* tanpa atribut capture: di HP muncul pilihan galeri/berkas/kamera dari sistem */
  const multi = max > 1 ? 'multiple' : '';
  el.innerHTML = `<div class="thumbs"></div><div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px"><label class="drop" style="margin:0;flex:1;min-width:180px">${icon('image')} <span>${esc(label)} (maks. ${max}, ${kind === 'foodrescue' ? '4,5' : kind === 'akademik' || kind === 'rapat' ? '3' : kind === 'kas' ? '2,5' : '5'} MB)</span><input type="file" data-gal accept="${accept}" hidden ${multi}></label></div><div class="small" style="color:var(--error)" data-err></div>`;
  const list = el.querySelector('.thumbs'), err = el.querySelector('[data-err]');
  const draw = () => { list.innerHTML = files.map((f, i) => `<div class="thumb">${f.endsWith('.pdf') ? 'PDF' : `<img src="${photoUrl(f)}" alt="">`}<button type="button" data-i="${i}" aria-label="Hapus">×</button></div>`).join('') + (uploading ? '<div class="thumb">…</div>' : ''); };
  list.addEventListener('click', (e) => { const b = e.target.closest('button[data-i]'); if (b) { files.splice(+b.dataset.i, 1); draw(); } });
  el.querySelectorAll('input[type=file]').forEach((inp) => inp.addEventListener('change', async () => {
    err.textContent = '';
    for (const f of [...inp.files]) {
      if (max === 1) files = []; // satu foto: memilih foto baru menggantikan yang lama
      else if (files.length + uploading >= max) { err.textContent = `Maksimal ${max} berkas`; break; }
      uploading++; draw();
      try { files.push(await upload(f, kind)); } catch (e) { err.textContent = e.message; }
      uploading--; draw();
    }
    inp.value = '';
  }));
  draw(); return { get: () => files, uploading: () => uploading > 0 };
}

/* ---------- tabel daftar generik ---------- */
export function listPage(el, cfg) {
  const st = { page: 1, limit: cfg.limit || 10, ...(cfg.initial || {}) }; let rows = []; let timer;
  const fil = (cfg.filters || []).map((f) => {
    if (f.type === 'date') return `<div><label class="f">${esc(f.label)}</label><input class="in" type="date" data-k="${f.key}" value="${esc(st[f.key] || '')}"></div>`;
    return `<div><label class="f">${esc(f.label)}</label><select class="in" data-k="${f.key}">${opts(f.options, st[f.key], 'Semua')}</select></div>`;
  }).join('');
  el.innerHTML = `<div class="toolbar">${cfg.search === false ? '' : `<div class="search">${icon('search')}<input class="in" data-k="q" placeholder="${esc(cfg.searchPlaceholder || 'Cari…')}" value="${esc(st.q || '')}"></div>`}${fil}<div class="sp"></div>
    ${cfg.export ? `<div class="menu-wrap"><button class="btn ghost" data-exp>${icon('download')} Ekspor</button><div class="menu" data-expmenu></div></div>` : ''}${cfg.toolbar || ''}</div>
    <div class="card flush"><div class="table-wrap" data-tw><div class="skeleton">Memuat data…</div></div><div data-pg></div></div>`;
  const tw = el.querySelector('[data-tw]'), pg = el.querySelector('[data-pg]');
  const filterQs = () => { const { page, limit, ...rest } = st; return qs(rest); };
  const expMenu = () => { const m = el.querySelector('[data-expmenu]'); if (!m || !cfg.export) return; m.innerHTML = [['xlsx', 'Excel (.xlsx)'], ['pdf', 'PDF (.pdf)'], ['csv', 'CSV (.csv)']].map(([f, l]) => `<a href="/api${cfg.export}?${filterQs()}&format=${f}" download>${icon('file')} ${l}</a>`).join(''); };
  async function load() {
    tw.style.opacity = .6;
    try {
      const d = await api(`${cfg.endpoint}?${qs({ ...st })}`); rows = d.rows; cfg.onData?.(d);
      if (!rows.length) tw.innerHTML = cfg.empty ? cfg.empty(!!(st.q || cfg.filters?.some((f) => st[f.key]))) : empty('Belum ada data', 'Data akan tampil di sini.');
      else tw.innerHTML = `<table class="t"><thead><tr>${cfg.columns.map((c) => `<th class="${c.cls || ''}">${esc(c.label)}</th>`).join('')}</tr></thead><tbody>${rows.map((r, i) => `<tr data-i="${i}">${cfg.columns.map((c) => `<td class="${c.cls || ''}">${c.render(r, d)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
      const from = (d.page - 1) * d.limit + 1, to = Math.min(d.total, d.page * d.limit);
      pg.innerHTML = d.total ? `<div class="pager"><span>Menampilkan ${fmtNum(from)}–${fmtNum(to)} dari ${fmtNum(d.total)}</span><span class="sp"></span><button data-p="${d.page - 1}" ${d.page <= 1 ? 'disabled' : ''}>‹ Sebelumnya</button><span>Hal. ${d.page}/${d.pages}</span><button data-p="${d.page + 1}" ${d.page >= d.pages ? 'disabled' : ''}>Berikutnya ›</button></div>` : '';
    } catch (e) { tw.innerHTML = `<div class="empty"><b>Gagal memuat data</b>${esc(e.message)}</div>`; }
    tw.style.opacity = 1; expMenu();
  }
  el.addEventListener('input', (e) => { const k = e.target.dataset?.k; if (k !== 'q') return; clearTimeout(timer); timer = setTimeout(() => { st.q = e.target.value.trim(); st.page = 1; load(); }, 300); });
  el.addEventListener('change', (e) => { const k = e.target.dataset?.k; if (!k || k === 'q') return; st[k] = e.target.value; st.page = 1; load(); });
  el.addEventListener('click', (e) => {
    const p = e.target.closest('[data-p]'); if (p && !p.disabled) { st.page = +p.dataset.p; load(); return; }
    if (e.target.closest('[data-exp]')) { el.querySelector('[data-expmenu]').classList.toggle('open'); return; }
    const a = e.target.closest('[data-act]'); if (a) { const tr = a.closest('tr'); cfg.onAction?.(a.dataset.act, rows[+tr.dataset.i], load, e); }
  });
  document.addEventListener('click', (e) => { if (!e.target.closest('.menu-wrap')) el.querySelector('[data-expmenu]')?.classList.remove('open'); });
  load(); return { reload: load, state: st };
}

/* ---------- grafik ---------- */
export const PALETTE = ['#2B6B5C', '#7FA37A', '#C9B76D', '#5C8F82', '#A9C4A5', '#E0D4A0', '#1F4F44', '#B5BFB9'];
const charts = [];
export function destroyCharts() { while (charts.length) charts.pop().destroy(); }
export function chart(canvas, config) {
  if (!window.Chart) return null;
  Chart.defaults.font.family = 'Poppins, sans-serif'; Chart.defaults.color = '#718078'; Chart.defaults.borderColor = '#E5E9E3';
  const c = new Chart(canvas, { ...config, options: { responsive: true, maintainAspectRatio: false, ...config.options } }); charts.push(c); return c;
}

/* Capaian historis resmi (rekap manual, dari Pengaturan) */
export function histBlock() {
  const h = state.settings || {}; const card = (ic, v, unit, label) => `<div class="hcard"><div class="hic">${icon(ic)}</div><div class="hv">${esc(v)}</div><div class="hu">${esc(unit)}</div><div class="hl">${esc(label)}</div></div>`;
  return `<div class="card hist"><div class="hhead"><div><h3 style="margin:0">${esc(h.hist_title || 'Capaian Ruang Pangan')}</h3><div class="small muted">${esc(h.hist_period || '')} · rekap resmi organisasi (diinput manual, terpisah dari data transaksi aplikasi)</div></div></div>
    <div class="hgrid"><div><div class="hgt">Output</div><div class="hrow r3">${card('file', h.hist_projects, 'project', 'Project dijalankan')}${card('heart', h.hist_volunteers, 'relawan', 'Relawan bergabung')}${card('briefcase', h.hist_partners, 'mitra', 'Mitra kolaborasi')}</div></div>
    <div><div class="hgt">Outcome</div><div class="hrow r5">${card('food', h.hist_portions, 'porsi', 'Porsi makanan dibagikan & diselamatkan')}${card('users', h.hist_people, 'orang', 'Penerima manfaat')}${card('box', h.hist_kg, 'kg', 'Berat makanan diselamatkan')}${card('trend', h.hist_co2e, 'kg CO₂e', 'Emisi CO₂ dicegah')}${card('percent', 'Rp' + h.hist_rupiah, 'Juta', 'Estimasi rupiah diselamatkan')}</div></div></div></div>`;
}

/* animasi menghitung (count-up) untuk angka bertanda .count[data-count="542.935.000"]; berjalan setiap halaman dimuat */
export function initCounters(root = document, { duration = 1650 } = {}) {
  const nf = new Intl.NumberFormat('id-ID'); const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  root.querySelectorAll('.count[data-count]').forEach((el) => {
    const target = el.dataset.count; const n = parseInt(target.replace(/\D/g, ''), 10); el.textContent = target; if (!n || reduce) return;
    // ukur lebar setelah font termuat agar tidak ada celah; kunci lebar selama animasi lalu lepaskan
    (document.fonts?.ready || Promise.resolve()).then(() => {
      if (!el.isConnected) return;
      el.style.display = 'inline-block'; el.style.minWidth = el.getBoundingClientRect().width + 'px';
      const t0 = performance.now();
      const step = (t) => { const p = Math.min(1, (t - t0) / duration); const e = 1 - Math.pow(1 - p, 4); el.textContent = p < 1 ? nf.format(Math.round(n * e)) : target;
        if (p < 1) requestAnimationFrame(step); else { el.style.minWidth = ''; el.style.display = ''; } };
      el.textContent = nf.format(0); requestAnimationFrame(step);
    });
  });
}

/* ikon mata pada kolom kata sandi: klik untuk menampilkan / menyembunyikan */
export function eyeify(root = document) {
  root.querySelectorAll('input[type="password"]').forEach((inp) => {
    if (inp.dataset.eye) return; inp.dataset.eye = '1';
    const wrap = document.createElement('span'); wrap.className = 'pw'; inp.parentNode.insertBefore(wrap, inp); wrap.appendChild(inp);
    const b = document.createElement('button'); b.type = 'button'; b.className = 'pw-eye'; b.setAttribute('aria-label', 'Tampilkan kata sandi'); b.setAttribute('aria-pressed', 'false'); b.title = 'Tampilkan kata sandi'; b.innerHTML = icon('eye');
    b.addEventListener('click', () => { const show = inp.type === 'password'; inp.type = show ? 'text' : 'password'; b.innerHTML = icon(show ? 'eyeoff' : 'eye'); const t = show ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'; b.setAttribute('aria-label', t); b.title = t; b.setAttribute('aria-pressed', String(show)); inp.focus(); });
    wrap.appendChild(b);
  });
}
