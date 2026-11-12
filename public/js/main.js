import { state, api, esc, icon, logoSvg, toast, modal, busy, destroyCharts, can, field, lookups } from './core.js';

const SECTIONS = [
  { title: 'Berdampak', items: [['dashboard', 'Dashboard Dampak', 'grid'], ['jadwal', 'Jadwal Kegiatan', 'calendar'], ['project', 'Direktori Project', 'folder'], ['mitra', 'Direktori Mitra', 'briefcase'], ['laporan', 'Lapor Dampak', 'file']],
    sub: { title: 'Operasional Pangan', items: [['penerimaan', 'Penerimaan Surplus', 'download'], ['distribusi', 'Distribusi Surplus', 'upload'], ['stok', 'Manajemen Stok', 'box'], ['penerima', 'Penerima Manfaat', 'users'], ['makanan', 'Data Makanan', 'food']] } },
  { title: 'Bertumbuh', items: [['struktur', 'Struktur Organisasi', 'sitemap'], ['event', 'Direktori Event', 'flag'], ['kepengurusan', 'Riwayat Kepengurusan', 'clock'], ['alumni', 'Direktori Alumni', 'award']] },
  { title: 'Profile & Setting', items: [['profile', 'Profile', 'user'], ['settings', 'Settings', 'sliders', 'admin']] },
];
const NAV = SECTIONS.flatMap((s) => [...s.items, ...(s.sub?.items || [])]);
const dir = (key, sub) => () => import('./directory.js').then((m) => ({ default: m.default(key, sub) }));
const PAGES = { dashboard: () => import('./dashboard.js'), penerimaan: () => import('./incoming.js'), distribusi: () => import('./distribution.js'), stok: () => import('./stock.js'),
  mitra: () => import('./master.js').then((m) => ({ default: m.partners })), penerima: () => import('./master.js').then((m) => ({ default: m.beneficiaries })), makanan: () => import('./master.js').then((m) => ({ default: m.foods })),
  laporan: () => import('./reports.js'), profile: () => import('./settings.js').then((m) => ({ default: m.profilePage })), settings: () => import('./settings.js'),
  jadwal: dir('jadwal', 'Agenda dan penjadwalan kegiatan Ruang Pangan.'), project: dir('project', 'Daftar project dan program yang dijalankan. Project baru otomatis menambah capaian di Dashboard Dampak.'),
  struktur: dir('struktur', 'Susunan pengurus dan jabatan organisasi.'), event: dir('event', 'Rekam jejak event internal, eksternal, dan kolaborasi.'),
  kepengurusan: dir('kepengurusan', 'Riwayat pengurus dari periode ke periode.'), alumni: dir('alumni', 'Data alumni pengurus dan relawan Ruang Pangan.') };
const app = document.getElementById('app');
const ROLE = { admin: 'Administrator', staff: 'Staf Operasional', viewer: 'Manajemen / Viewer' };

async function loginView(msg = '') {
  destroyCharts();
  const sp = new URLSearchParams(location.search); if (sp.get('login_error')) { msg = sp.get('login_error'); history.replaceState(null, '', location.pathname + location.hash); }
  const cfg = await fetch('/api/auth/config').then((r) => r.json()).catch(() => ({}));
  app.innerHTML = `<div class="login"><form class="card" id="lf" autocomplete="on"><div class="brand">${logoSvg(140)}<div><b>RUANG PANGAN</b><span>Food Rescue Management System</span></div></div>
    <h2 style="font-size:18px;margin-bottom:4px">Masuk</h2><p class="muted small" style="margin:0 0 18px">Sistem pencatatan operasional internal Ruang Pangan.</p>
    ${msg ? `<div class="alert err" role="alert">${esc(msg)}</div>` : ''}<div id="le" class="alert err" hidden></div>
    ${field('Username', '<input class="in" name="username" autocomplete="username" required autofocus>', { req: true })}<div style="height:12px"></div>
    ${field('Kata sandi', '<input class="in" type="password" name="password" autocomplete="current-password" required>', { req: true })}
    <button class="btn" style="width:100%;justify-content:center;margin-top:20px">Masuk</button>
    ${cfg.google ? `<div class="or"><span>atau</span></div><a class="btn ghost gbtn" href="/api/auth/google"><svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.1C12.4 13.6 17.7 9.5 24 9.5z"/><path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.2 5.5-4.7 7.2l7.6 5.9c4.4-4.1 6.9-10.1 6.9-17.6z"/><path fill="#FBBC05" d="M10.5 28.7a14.5 14.5 0 0 1 0-9.4l-7.9-6.1a24 24 0 0 0 0 21.6l7.9-6.1z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.6-5.9c-2.1 1.4-4.9 2.3-8.3 2.3-6.3 0-11.6-4.1-13.5-9.8l-7.9 6.1C6.5 42.6 14.6 48 24 48z"/></svg> Masuk dengan Google</a><p class="small muted" style="text-align:center;margin:10px 0 0">Hanya email yang didaftarkan administrator.</p>` : ''}</form></div>`;
  const f = document.getElementById('lf');
  f.onsubmit = (e) => { e.preventDefault(); busy(f.querySelector('button'), async () => {
    try { await api('/auth/login', { method: 'POST', body: { username: f.username.value, password: f.password.value } }); await start(); }
    catch (er) { const x = document.getElementById('le'); x.hidden = false; x.textContent = er.message; }
  }); };
}

async function start() {
  try { const me = await api('/auth/me'); Object.assign(state, { user: me.user, settings: me.settings, C: me.constants }); }
  catch { return loginView(); }
  layout(); route();
  if (state.user.must_change_password) forcePassword();
}
function forcePassword() {
  const m = modal('Ganti Kata Sandi', `<div class="alert warn">Demi keamanan, ganti kata sandi bawaan sebelum melanjutkan.</div><div id="pe" class="alert err" hidden></div><div class="fgrid">${field('Kata sandi saat ini', '<input class="in" type="password" id="p0" autocomplete="current-password">', { cls: 'full' })}${field('Kata sandi baru (min. 8 karakter)', '<input class="in" type="password" id="p1" autocomplete="new-password">', { cls: 'full' })}${field('Ulangi kata sandi baru', '<input class="in" type="password" id="p2" autocomplete="new-password">', { cls: 'full' })}</div>`,
    { size: 'sm', dismiss: false, footer: '<button class="btn" id="psave">Simpan</button>' });
  m.el.querySelector('#psave').onclick = (e) => busy(e.target, async () => {
    const er = m.el.querySelector('#pe'); er.hidden = true;
    const [a, b, c] = ['p0', 'p1', 'p2'].map((i) => m.el.querySelector('#' + i).value);
    try { if (b !== c) throw new Error('Konfirmasi kata sandi tidak sama'); await api('/auth/password', { method: 'POST', body: { current: a, next: b } }); state.user.must_change_password = false; m.close(); toast('Kata sandi berhasil diganti'); }
    catch (x) { er.hidden = false; er.textContent = x.message; }
  });
}

function layout() {
  const u = state.user; const ini = u.name.split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase();
  app.innerHTML = `<div class="shell"><aside class="sidebar" id="sb"><div class="brand">${logoSvg(46)}<div><b>RUANG PANGAN</b><span>Food Rescue Management</span></div></div>
    <nav class="nav" aria-label="Navigasi utama">${SECTIONS.map((sec) => { const link = ([id, l, ic, role]) => (role && role !== u.role ? '' : `<a href="#/${id}" data-nav="${id}">${icon(ic)}<span>${l}</span></a>`); return `<div class="nav-sec">${esc(sec.title)}</div>${sec.items.map(link).join('')}${sec.sub ? `<div class="nav-sub">${esc(sec.sub.title)}</div>${sec.sub.items.map(link).join('')}` : ''}`; }).join('')}</nav>
    <div class="side-foot">Rescue Food. Reduce Waste. Share Goodness.</div></aside><div class="scrim" id="scrim"></div>
    <div class="main"><header class="topbar"><button class="iconbtn burger" id="burger" aria-label="Menu">${icon('menu')}</button><h1 id="title"></h1>
      <div class="menu-wrap"><button class="iconbtn" id="bell" aria-label="Notifikasi">${icon('bell')}<span class="dot" id="bellc" hidden></span></button><div class="menu" id="bellm" style="min-width:300px"></div></div>
      <div class="menu-wrap"><button class="userchip" id="uc"><span class="avatar">${esc(ini)}</span><span class="who"><b>${esc(u.name)}</b><span>${ROLE[u.role]}</span></span></button>
        <div class="menu" id="um"><div class="mh">${esc(u.username)} · ${ROLE[u.role]}</div><a href="#/profile">${icon('user')} Profile</a><button class="mi" id="lo">${icon('logout')} Keluar</button></div></div></header>
      <main class="content" id="view" tabindex="-1"></main></div></div>`;
  const sb = document.getElementById('sb'), sc = document.getElementById('scrim');
  const tog = (o) => { sb.classList.toggle('open', o); sc.classList.toggle('open', o); };
  document.getElementById('burger').onclick = () => tog(true); sc.onclick = () => tog(false); sb.onclick = (e) => e.target.closest('a') && tog(false);
  const menus = ['bell:bellm', 'uc:um']; menus.forEach((p) => { const [b, m] = p.split(':'); document.getElementById(b).onclick = (e) => { e.stopPropagation(); menus.forEach((q) => document.getElementById(q.split(':')[1]).classList.toggle('open', q === p && !document.getElementById(m).classList.contains('open'))); }; });
  document.addEventListener('click', () => menus.forEach((q) => document.getElementById(q.split(':')[1])?.classList.remove('open')));
  document.getElementById('lo').onclick = async () => { await api('/auth/logout', { method: 'POST' }).catch(() => {}); state.user = null; state.lookups = null; loginView(); };
}

async function notifs() {
  try {
    const n = await api('/notifications'); const c = n.expiring.length + n.held.length; const dot = document.getElementById('bellc'); if (!dot) return;
    dot.hidden = !c; dot.textContent = c > 99 ? '99+' : c;
    const f = (s) => `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}`; const today = new Date().toISOString().slice(0, 10);
    document.getElementById('bellm').innerHTML = `<div class="mh">Notifikasi</div>` + (c ? n.expiring.map((x) => `<a href="#/stok"><span style="color:${x.exp_date < today ? 'var(--error)' : 'var(--warn)'}">${icon('alert')}</span><span><b class="small">${esc(x.food_name)}</b><br><span class="small muted">${x.exp_date < today ? 'Kedaluwarsa' : 'Hampir kedaluwarsa'} ${f(x.exp_date)} · ${esc(x.code)}</span></span></a>`).join('') + n.held.map((x) => `<a href="#/stok"><span style="color:var(--warn)">${icon('alert')}</span><span><b class="small">${esc(x.food_name)}</b><br><span class="small muted">Ditahan / belum disetujui · ${esc(x.code)}</span></span></a>`).join('') : '<div class="small muted" style="padding:14px">Tidak ada notifikasi.</div>');
  } catch { /* abaikan */ }
}

let navToken = 0;
async function route() {
  if (!state.user) return;
  let id = (location.hash.replace(/^#\//, '').split(/[/?]/)[0]) || 'dashboard'; if (id === 'pengaturan') id = 'profile'; let def = NAV.find((n) => n[0] === id) || NAV[0]; if (def[3] && def[3] !== state.user.role) def = NAV[0];
  document.querySelectorAll('[data-nav]').forEach((a) => a.classList.toggle('active', a.dataset.nav === def[0]));
  document.getElementById('title').textContent = def[1]; document.title = `${def[1]} – Ruang Pangan`;
  const view = document.getElementById('view'); const tok = ++navToken; destroyCharts();
  view.innerHTML = '<div class="skeleton">Memuat…</div>';
  try { await lookups(true); const mod = await PAGES[def[0]](); if (tok !== navToken) return; view.innerHTML = ''; await mod.default(view); }
  catch (e) { if (tok === navToken) view.innerHTML = `<div class="card empty"><b>Terjadi kesalahan</b>${esc(e.message)}</div>`; }
  notifs();
}
window.addEventListener('hashchange', route);
window.addEventListener('unauth', () => { if (state.user) { state.user = null; loginView('Sesi Anda berakhir. Silakan masuk kembali.'); } });
start();
