import { state, api, esc, icon, fmtDate, badge } from './core.js';

/* Homepage (sambutan setelah login): sapaan, ringkasan project & event terdekat, dan pintasan menu utama. */
const CTA = [
  ['terima', 'Terima & Distribusi', 'Catat surplus pangan masuk dan distribusi ke penerima manfaat.', 'download'],
  ['stok', 'Manajemen Stok', 'Pantau persediaan, batch, dan masa kedaluwarsa pangan.', 'box'],
  ['project', 'Direktori Project', 'Lihat dan kelola project serta program yang berjalan.', 'folder'],
  ['event', 'Direktori Event', 'Jadwal dan dokumentasi event Ruang Pangan.', 'flag'],
  ['profile', 'Profil', 'Lengkapi data diri dan foto profil Anda.', 'user'],
];
const todayJkt = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date());
const longDate = () => new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date());
const range = (a, b) => (b && b !== a ? `${fmtDate(a)} – ${fmtDate(b)}` : fmtDate(a));
const empty = (t) => `<div class="hm-empty">${esc(t)}</div>`;

function projectRows(list, today) {
  const rows = list.filter((p) => !['Selesai', 'Dibatalkan'].includes(p.status) && (p.end_date || p.start_date || '9999') >= today && p.start_date)
    .sort((a, b) => a.start_date.localeCompare(b.start_date)).slice(0, 4);
  if (!rows.length) return empty('Belum ada project yang akan atau sedang berjalan.');
  return rows.map((p) => `<a class="hm-row" href="#/project"><div class="hm-date"><b>${esc(p.start_date.slice(8, 10))}</b><span>${esc(new Date(p.start_date + 'T12:00:00').toLocaleDateString('id-ID', { month: 'short' }))}</span></div>
    <div class="hm-info"><div class="hm-t">${esc(p.name)}</div><div class="hm-s">${esc(range(p.start_date, p.end_date))}${p.location ? ' · ' + esc(p.location) : ''}</div></div>${badge(p.start_date <= today ? 'Berjalan' : p.status)}</a>`).join('');
}
function eventRows(list, today) {
  const rows = list.filter((e) => e.status === 'Direncanakan' && (e.end_date || e.event_date || '') >= today && e.event_date)
    .sort((a, b) => a.event_date.localeCompare(b.event_date)).slice(0, 4);
  if (!rows.length) return empty('Belum ada event yang direncanakan.');
  return rows.map((e) => `<a class="hm-row" href="#/event"><div class="hm-date"><b>${esc(e.event_date.slice(8, 10))}</b><span>${esc(new Date(e.event_date + 'T12:00:00').toLocaleDateString('id-ID', { month: 'short' }))}</span></div>
    <div class="hm-info"><div class="hm-t">${esc(e.name)}</div><div class="hm-s">${esc(range(e.event_date, e.end_date))}${e.location ? ' · ' + esc(e.location) : ''}</div></div>${badge(e.event_type || e.status)}</a>`).join('');
}

export default async function (el) {
  const name = (state.user?.name || '').trim() || 'Rekan'; const today = todayJkt();
  el.innerHTML = `<div class="home">
    <section class="hm-hero rise" style="--d:0"><div class="hm-orb a"></div><div class="hm-orb b"></div>
      <div class="hm-eyebrow">${esc(longDate())}</div>
      <h2 class="hm-h1">Selamat Datang, ${esc(name)}!</h2>
      <p class="hm-sub">Siap untuk bertumbuh dan berdampak hari ini?</p></section>
    <div class="hm-cols">
      <section class="card hm-card rise" style="--d:1"><div class="hm-ch"><h3>${icon('folder')} Project Terdekat</h3><a href="#/project">Lihat semua</a></div><div id="hm-prj"><div class="hm-empty">Memuat dampak…</div></div></section>
      <section class="card hm-card rise" style="--d:2"><div class="hm-ch"><h3>${icon('flag')} Event Terdekat</h3><a href="#/event">Lihat semua</a></div><div id="hm-evt"><div class="hm-empty">Memuat dampak…</div></div></section>
    </div>
    <h3 class="hm-h3 rise" style="--d:3">Akses Cepat</h3>
    <div class="hm-cta">${CTA.map(([id, t, d, ic], i) => `<a class="hm-cta-c rise" style="--d:${4 + i}" href="#/${id}"><span class="hm-ico">${icon(ic)}</span><span class="hm-ct"><b>${esc(t)}</b><span>${esc(d)}</span></span><span class="hm-go">${icon('chevright')}</span></a>`).join('')}</div></div>`;
  const [prj, evt] = await Promise.all([api('/dir/project?all=1').then((r) => r.rows).catch(() => null), api('/dir/event?all=1').then((r) => r.rows).catch(() => null)]);
  const set = (id, rows, fn) => { const box = el.querySelector(id); if (box) box.innerHTML = rows ? fn(rows, today) : empty('Data belum dapat dimuat. Coba muat ulang halaman.'); };
  set('#hm-prj', prj, projectRows); set('#hm-evt', evt, eventRows);
}
