import { landing } from './landing.js';
import { ROLE, ALUMNI_PAGES, eyeify, state, api, esc, icon, logoSvg, rkLogo, setFavicon, toast, modal, busy, destroyCharts, can, field, lookups } from './core.js';

const SECTIONS = [
  { title: '', items: [['home', 'Homepage', 'home'], { group: 'Presensi', icon: 'check', items: [['presensi_aktivitas', 'Aktivitas', 'calendar', null, 'Presensi – Aktivitas'], ['presensi_sekret', 'Kesekretariatan', 'home', null, 'Presensi – Kesekretariatan']] }, ['impacts', 'Papan IMPACTS', 'trend']] },
  { title: 'Berdampak', items: [
    { group: 'Project', icon: 'folder', items: [['foodrescue', 'Food Rescue', 'heart'], ['fooddrive', 'Food Drive', 'food'], ['sustainability', 'Food Sustainability & Campaign', 'award']] },
    { group: 'Partnership', icon: 'handshake', items: [['mitra', 'Direktori Mitra', 'briefcase'], ['tetamu', 'Tetamu', 'megaphone'], ['kemitraan', 'Kemitraan', 'users'], ['pendanaan', 'Pendanaan', 'coins']] }] },
  { title: 'Bertumbuh', items: [
    { group: 'Event', icon: 'calendar', items: [['event_internal', 'Ruang Pangan Event', 'calendar'], ['event_acq', 'Acquisition & Recruitment', 'users'], ['event_memori', 'Memori dan Perayaan', 'heart']] },
    ['struktur', 'Struktur Organisasi & Alumni', 'sitemap'],
    { group: 'Personalia', icon: 'briefcase', items: [['dokumen', 'Direktori Dokumen dan Aset', 'file'], ['kebendaharaan', 'Direktori Kebendaharaan', 'wallet']] },
    { group: 'Publikasi dan Dokumentasi', icon: 'newspaper', items: [['konten', 'Manajemen Konten', 'file']] }] },
];
const HIDDEN = [['agenda', 'Agenda', 'calendar'], ['profile', 'Profil', 'user'],  ['settings', 'Pengaturan', 'sliders', 'admin']]; // dibuka dari menu pengguna (kanan atas), tidak ada di sidebar
const flat = (items) => items.flatMap((i) => (i.group ? i.items : [i]));
const NAV = [...SECTIONS.flatMap((s) => flat(s.items)), ...HIDDEN];
// alamat lama / sub-halaman → [halaman, tab]
const ALIAS = { penerimaan: ['fooddrive', 'terima'], terima: ['fooddrive', 'terima'], distribusi: ['fooddrive', 'distribusi'], laporan: ['fooddrive', 'riwayat'], kelola: ['fooddrive', 'riwayat'], stok: ['fooddrive', 'stok'], makanan: ['fooddrive', 'stok'], dashboard: ['home'],
  delegasi: ['tetamu', 'delegasi'], pemateri: ['tetamu', 'pemateri'], kemitraan_aktivitas: ['kemitraan', 'aktivitas'], kemitraan_akademik: ['kemitraan', 'akademik'], kemitraan_media: ['kemitraan', 'media'], pendanaan_pengajuan: ['pendanaan', 'sponsorship'], pendanaan_program: ['pendanaan', 'program'], pendanaan_galang: ['pendanaan', 'galang'],
  sust_creative: ['sustainability', 'creative'], sust_nature: ['sustainability', 'nature'], sust_gleaning: ['sustainability', 'gleaning'], alumni: ['struktur', 'alumni'],
  jadwal: ['agenda', 'jadwal'], project: ['agenda', 'project'], event: ['agenda', 'event'], penerima: ['mitra', 'penerima'], prosedur: ['dokumen', 'dokumen'], aset: ['dokumen', 'aset'], pengaturan: ['profile'] };
const dir = (key, sub) => () => import('./directory.js').then((m) => ({ default: m.default(key, sub) }));
const comp = (k) => () => import('./composite.js').then((m) => ({ default: m[k] }));
const PAGES = { home: () => import('./home.js'), foodrescue: comp('foodrescue'), fooddrive: comp('fooddrive'), sustainability: comp('sustainability'),
  mitra: comp('mitra'), tetamu: comp('tetamu'), kemitraan: comp('kemitraan'), pendanaan: comp('pendanaan'), event_internal: comp('event_internal'), event_acq: comp('event_acq'), event_memori: comp('event_memori'),
  struktur: comp('struktur'), dokumen: comp('dokumen'), kebendaharaan: comp('kebendaharaan'), konten: comp('konten'), agenda: comp('agenda'),
  profile: () => import('./profile.js'), settings: () => import('./settings.js'),
  presensi_aktivitas: () => import('./presensi.js').then((m) => ({ default: m.aktivitas })), presensi_sekret: () => import('./presensi.js').then((m) => ({ default: m.sekret })),
  impacts: () => import('./maintenance.js').then((m) => ({ default: m.maintenance('Papan IMPACTS') })) }; // dikunci sementara (maintenance); halaman asli: ./impacts.js
const app = document.getElementById('app');
const allowedPage = (id) => state.user?.role !== 'alumni' || ALUMNI_PAGES.includes(id);

async function loginView(msg = '') {
  destroyCharts(); document.title = 'Login – Rangkulan'; setFavicon('/favicon-32x32.png');
  if (location.pathname !== '/login') history.pushState(null, '', '/login' + location.hash);
  const sp = new URLSearchParams(location.search); if (sp.get('login_error')) { msg = sp.get('login_error'); history.replaceState(null, '', '/login' + location.hash); }
  const cfg = await fetch('/api/auth/config').then((r) => r.json()).catch(() => ({}));
  app.innerHTML = `<div class="login"><form class="card" id="lf" autocomplete="on"><div class="brand">${rkLogo(120)}<div><b>RANGKULAN</b><span>Bertumbuh dan Berdampak</span></div></div>
    <h2 style="font-size:18px;margin-bottom:4px">Masuk ke Rangkulan</h2><p class="muted small" style="margin:0 0 18px">Sistem Internal Yayasan Harmoni Dampak Lestari Indonesia</p>
    ${msg ? `<div class="alert err" role="alert">${esc(msg)}</div>` : ''}<div id="le" class="alert err" hidden></div>
    ${field('Username atau Nomor ID RP', '<input class="in" name="username" autocomplete="username" placeholder="mis. namalengkap atau HDLRP2005" required autofocus>', { req: true })}<div style="height:12px"></div>
    ${field('Kata sandi', '<input class="in" type="password" name="password" autocomplete="current-password" required>', { req: true })}
    <button class="btn" style="width:100%;justify-content:center;margin-top:20px">Masuk</button>
    ${cfg.google ? `<div class="or"><span>atau</span></div><a class="btn ghost gbtn" href="/api/auth/google"><svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.1C12.4 13.6 17.7 9.5 24 9.5z"/><path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.2 5.5-4.7 7.2l7.6 5.9c4.4-4.1 6.9-10.1 6.9-17.6z"/><path fill="#FBBC05" d="M10.5 28.7a14.5 14.5 0 0 1 0-9.4l-7.9-6.1a24 24 0 0 0 0 21.6l7.9-6.1z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.6-5.9c-2.1 1.4-4.9 2.3-8.3 2.3-6.3 0-11.6-4.1-13.5-9.8l-7.9 6.1C6.5 42.6 14.6 48 24 48z"/></svg> Masuk dengan Google</a><p class="small muted" style="text-align:center;margin:10px 0 0">Hanya email yang didaftarkan administrator.</p>` : ''}<p style="text-align:center;margin:18px 0 0"><a href="/" id="home" class="small">← Kembali ke beranda</a></p></form></div>`;
  document.getElementById('home').onclick = (e) => { e.preventDefault(); landingView(); };
  eyeify(app);
  const f = document.getElementById('lf');
  f.onsubmit = (e) => { e.preventDefault(); busy(f.querySelector('button:not(.pw-eye)'), async () => {
    try { await api('/auth/login', { method: 'POST', body: { username: f.username.value, password: f.password.value } }); await start(); }
    catch (er) { const x = document.getElementById('le'); x.hidden = false; x.textContent = er.message; }
  }); };
}

function landingView() { destroyCharts(); if (location.pathname !== '/' || location.hash) history.pushState(null, '', '/'); return landing(app, { onLogin: () => loginView() }); }
function entry() { // belum login: '/' = landing publik, '/login' = kotak login; alamat aplikasi (#/...) → login
  if (location.pathname === '/login' || location.search.includes('login_error') || /^#\/[a-z]/.test(location.hash)) return loginView();
  return landingView();
}

async function start() {
  try { const me = await api('/auth/me'); Object.assign(state, { addMenus: me.add_menus || [], user: me.user, settings: me.settings, C: me.constants, lock: me.profile_lock || null }); }
  catch { return entry(); }
  if (location.pathname !== '/') history.replaceState(null, '', '/' + (location.hash || '#/home'));
  layout(); route(); api('/profile').then((p) => { setAvatar(p.photos.formal); setWho(p.title); }).catch(() => setWho(''));
  if (state.user.must_change_password) forcePassword();
}
function forcePassword() {
  const m = modal('Ganti Kata Sandi', `<div class="alert warn">Demi keamanan, ganti kata sandi bawaan sebelum melanjutkan.</div><div id="pe" class="alert err" hidden></div><div class="fgrid">${field('Kata sandi saat ini', '<input class="in" type="password" id="p0" autocomplete="current-password">', { cls: 'full' })}${field('Kata sandi baru (min. 8 karakter)', '<input class="in" type="password" id="p1" autocomplete="new-password">', { cls: 'full' })}${field('Ulangi kata sandi baru', '<input class="in" type="password" id="p2" autocomplete="new-password">', { cls: 'full' })}</div>`,
    { size: 'sm', dismiss: false, footer: '<button class="btn" id="psave">Simpan</button>' });
  eyeify(m.el);
  m.el.querySelector('#psave').onclick = (e) => busy(e.target, async () => {
    const er = m.el.querySelector('#pe'); er.hidden = true;
    const [a, b, c] = ['p0', 'p1', 'p2'].map((i) => m.el.querySelector('#' + i).value);
    try { if (b !== c) throw new Error('Konfirmasi kata sandi tidak sama'); await api('/auth/password', { method: 'POST', body: { current: a, next: b } }); state.user.must_change_password = false; m.close(); toast('Kata sandi berhasil diganti'); }
    catch (x) { er.hidden = false; er.textContent = x.message; }
  });
}

function layout() {
  const u = state.user; const ini = u.name.split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase();
  app.innerHTML = `<div class="shell"><aside class="sidebar" id="sb"><div class="brand">${rkLogo(46)}<div><b>RANGKULAN</b><span>Bertumbuh dan Berdampak</span></div></div>
    <nav class="nav" aria-label="Navigasi utama">${state.lock ? `<a href="#/profile" data-nav="profile">${icon('user')}<span>Lengkapi Profil</span></a>` : SECTIONS.map((sec) => { const link = ([id, l, ic, role]) => ((role && role !== u.role) || !allowedPage(id) ? '' : `<a href="#/${id}" data-nav="${id}">${icon(ic)}<span>${l}</span></a>`); const items = sec.items.map((i) => (i.group ? (() => { const kids = i.items.map(link).join(''); return kids ? `<button type="button" class="nav-grp" data-grp="${esc(i.group)}" aria-expanded="true">${icon(i.icon)}<span>${esc(i.group)}</span><i class="caret"></i></button><div class="nav-kids" data-kids="${esc(i.group)}">${kids}</div>` : ''; })() : link(i))).join(''); if (!items) return ''; return `${sec.title ? `<div class="nav-sec">${esc(sec.title)}</div>` : ''}${items}${sec.sub ? `<div class="nav-sub">${esc(sec.sub.title)}</div>${sec.sub.items.map(link).join('')}` : ''}`; }).join('')}</nav>
    <div class="side-foot">Yayasan Harmoni Dampak Lestari Indonesia</div></aside><div class="scrim" id="scrim"></div>
    <div class="main"><header class="topbar"><button class="iconbtn burger" id="burger" aria-label="Menu">${icon('menu')}</button><h1 id="title"></h1>
      <div class="menu-wrap" ${u.role === 'alumni' || state.lock ? 'hidden' : ''}><button class="iconbtn" id="bell" aria-label="Notifikasi">${icon('bell')}<span class="dot" id="bellc" hidden></span></button><div class="menu" id="bellm" style="min-width:300px"></div></div>
      <div class="menu-wrap"><button class="userchip" id="uc"><span class="avatar" id="av">${esc(ini)}</span><span class="who"><b>${esc(u.name)}</b><span id="who-t">&nbsp;</span></span></button>
        <div class="menu" id="um"><div class="mh" id="mh">${esc(u.username)}</div><a href="#/profile">${icon('user')} Profil</a>${u.role === 'admin' ? `<a href="#/settings">${icon('sliders')} Pengaturan</a>` : ''}<button class="mi" id="lo">${icon('logout')} Keluar</button></div></div></header>
      <main class="content" id="view" tabindex="-1"></main></div></div>`;
  const grpSet = (b, open) => { b.setAttribute('aria-expanded', open); b.nextElementSibling.hidden = !open; };
  const store = (() => { try { return JSON.parse(localStorage.getItem('rp-nav-closed') || '[]'); } catch { return []; } })();
  document.querySelectorAll('.nav-grp').forEach((b) => { grpSet(b, !store.includes(b.dataset.grp)); b.onclick = () => { const o = b.getAttribute('aria-expanded') !== 'true'; grpSet(b, o); const c = [...document.querySelectorAll('.nav-grp')].filter((x) => x.getAttribute('aria-expanded') !== 'true').map((x) => x.dataset.grp); try { localStorage.setItem('rp-nav-closed', JSON.stringify(c)); } catch { /* abaikan */ } }; });
  const sb = document.getElementById('sb'), sc = document.getElementById('scrim');
  const tog = (o) => { sb.classList.toggle('open', o); sc.classList.toggle('open', o); };
  document.getElementById('burger').onclick = () => tog(true); sc.onclick = () => tog(false); sb.onclick = (e) => e.target.closest('a') && tog(false);
  const menus = ['bell:bellm', 'uc:um']; menus.forEach((p) => { const [b, m] = p.split(':'); document.getElementById(b).onclick = (e) => { e.stopPropagation(); menus.forEach((q) => document.getElementById(q.split(':')[1]).classList.toggle('open', q === p && !document.getElementById(m).classList.contains('open'))); }; });
  document.addEventListener('click', () => menus.forEach((q) => document.getElementById(q.split(':')[1])?.classList.remove('open')));
  document.getElementById('lo').onclick = async () => { await api('/auth/logout', { method: 'POST' }).catch(() => {}); state.user = null; state.lookups = null; landingView(); };
}

async function notifs() {
  if (state.user?.role === 'alumni' || state.lock) return;
  try {
    const n = await api('/notifications'); const ag = n.agenda || []; const c = ag.length + n.expiring.length + n.held.length; const dot = document.getElementById('bellc'); if (!dot) return;
    dot.hidden = !c; dot.textContent = c > 99 ? '99+' : c;
    const f = (s) => `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}`; const today = new Date().toISOString().slice(0, 10);
    document.getElementById('bellm').innerHTML = `<div class="mh">Notifikasi</div>` + (c ? ag.map((x) => `<a href="${x.link || `#/home/fr-${x.id}`}"><span style="color:var(--primary,#2B6B5C)">${icon('calendar')}</span><span><b class="small">${esc(x.label || 'Anda ditugaskan')}: ${esc(x.project_name)}</b><br><span class="small muted">${f(x.agenda_date)} · ${x.label ? '' : 'sebagai '}${esc(x.role)}</span></span></a>`).join('') + n.expiring.map((x) => `<a href="#/stok"><span style="color:${x.exp_date < today ? 'var(--error)' : 'var(--warn)'}">${icon('alert')}</span><span><b class="small">${esc(x.food_name)}</b><br><span class="small muted">${x.exp_date < today ? 'Kedaluwarsa' : 'Hampir kedaluwarsa'} ${f(x.exp_date)} · ${esc(x.code)}</span></span></a>`).join('') + n.held.map((x) => `<a href="#/stok"><span style="color:var(--warn)">${icon('alert')}</span><span><b class="small">${esc(x.food_name)}</b><br><span class="small muted">Ditahan / belum disetujui · ${esc(x.code)}</span></span></a>`).join('') : '<div class="small muted" style="padding:14px">Tidak ada notifikasi.</div>');
  } catch { /* abaikan */ }
}

/* foto profil formal sebagai avatar di pojok kanan atas */
/* posisi (mis. "Ketua Dewan Pengurus", "Team Leader") ditampilkan di chip pengguna; bila belum ada, tampil peran akun */
function setWho(title) { const t = document.getElementById('who-t'); if (!t || !state.user) return; t.textContent = title || ROLE[state.user.role]; const m = document.getElementById('mh'); if (m) m.textContent = `${state.user.username} · ${title || ROLE[state.user.role]}`; }
window.addEventListener('rp-title', (e) => setWho(e.detail));
function setAvatar(f) { const a = document.getElementById('av'); if (!a || !state.user) return; const ini = state.user.name.split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase(); a.innerHTML = f ? `<img src="/uploads/${f}" alt="">` : esc(ini); }
window.addEventListener('rp-avatar', (e) => setAvatar(e.detail));

const lockBanner = () => `<div class="alert warn" id="lock-banner" role="alert"><b>Lengkapi profil Anda hingga 100% untuk membuka menu lain.</b> ${state.lock.kosong ? `Masih ada <b>${state.lock.kosong}</b> isian wajib yang belum terisi${state.lock.contoh?.length ? ` (mis. ${state.lock.contoh.map(esc).join(', ')})` : ''}.` : ''}</div>`;
/* profil/foto diubah: cek ulang kunci; bila sudah 100%, seluruh menu terbuka */
window.addEventListener('rp-profile-changed', async () => {
  if (!state.lock) return;
  try { const me = await api('/auth/me'); state.lock = me.profile_lock || null; } catch { return; }
  if (state.lock) { const b = document.getElementById('lock-banner'); if (b) b.outerHTML = lockBanner(); return; }
  toast('Profil lengkap 100%. Semua menu sudah terbuka.'); layout(); history.replaceState(null, '', '/#/home'); route();
  api('/profile').then((p) => { setAvatar(p.photos.formal); setWho(p.title); }).catch(() => setWho(''));
});
let navToken = 0;
async function route() {
  if (!state.user) return;
  const seg = location.hash.replace(/^#\//, '').split(/[/?]/); let id = seg[0] || 'home'; let tab = seg[1] || null; if (ALIAS[id]) { [id, tab = tab] = ALIAS[id]; } let def = NAV.find((n) => n[0] === id) || NAV[0]; if ((def[3] && def[3] !== state.user.role) || !allowedPage(def[0])) def = NAV[0];
  if (state.lock && def[0] !== 'profile') { def = NAV.find((n) => n[0] === 'profile'); id = 'profile'; tab = null; if (location.hash !== '#/profile') history.replaceState(null, '', '/#/profile'); } // kunci profil: hanya halaman Profil
  document.querySelectorAll('[data-nav]').forEach((a) => a.classList.toggle('active', a.dataset.nav === def[0]));
  document.querySelectorAll('.nav-kids a.active').forEach((a) => { const b = a.closest('.nav-kids').previousElementSibling; b.setAttribute('aria-expanded', 'true'); a.closest('.nav-kids').hidden = false; });
  const pageTitle = def[4] || def[1]; document.getElementById('title').textContent = pageTitle; document.title = `${pageTitle} – Rangkulan`; setFavicon('/favicon-32x32.png');
  const view = document.getElementById('view'); view.classList.toggle('wide', id === 'struktur' && (tab || 'yayasan') !== 'alumni'); const tok = ++navToken; destroyCharts();
  view.innerHTML = '<div class="skeleton">Memuat dampak…</div>';
  try { if (!state.lock) await lookups(true); const mod = await PAGES[def[0]](); if (tok !== navToken) return; view.innerHTML = ''; await mod.default(view, { tab }); if (state.lock) view.insertAdjacentHTML('afterbegin', lockBanner()); }
  catch (e) { if (tok === navToken) view.innerHTML = `<div class="card empty"><b>Terjadi kesalahan</b>${esc(e.message)}</div>`; }
  notifs();
}
window.addEventListener('hashchange', () => (state.user ? route() : entry()));
window.addEventListener('popstate', () => { if (!state.user) entry(); });
window.addEventListener('unauth', () => { if (state.user) { state.user = null; loginView('Sesi Anda berakhir. Silakan masuk kembali.'); } });
start();
