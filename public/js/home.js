import { state, api, esc, icon, fmtDate, badge, ALUMNI_PAGES } from './core.js';

/* Homepage (sambutan setelah login): sapaan, ringkasan project & event terdekat, dan pintasan menu utama. */
const CTA = [
  ['terima', 'Food Drive', 'Laporkan penerimaan donasi, pantau stok, dan distribusikan ke penerima manfaat.', 'download'],
  ['stok', 'Manajemen Stok', 'Pantau persediaan, batch, dan masa kedaluwarsa pangan.', 'box'],
  ['agenda', 'Agenda', 'Seluruh project, event, dan jadwal kegiatan Ruang Pangan.', 'calendar'],
  ['profile', 'Profil', 'Lengkapi data diri dan foto profil Anda.', 'user'],
];
const todayJkt = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date());
const longDate = () => new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date());
const range = (a, b) => (b && b !== a ? `${fmtDate(a)} – ${fmtDate(b)}` : fmtDate(a));
const empty = (t) => `<div class="hm-empty">${esc(t)}</div>`;

/* agenda terdekat = project (belum selesai) + event (direncanakan), diurutkan menurut tanggal */
function agendaRows(projects, events, today, fr = [], hl = '') {
  const items = [
    ...(projects || []).filter((p) => p.start_date && !['Selesai', 'Dibatalkan'].includes(p.status) && (p.end_date || p.start_date) >= today).map((p) => ({ kind: 'Project', link: '#/agenda/project', date: p.start_date, end: p.end_date, name: p.name, loc: p.location, tag: p.start_date <= today ? 'Berjalan' : p.status })),
    ...(events || []).filter((e) => e.event_date && e.status === 'Direncanakan' && (e.end_date || e.event_date) >= today).map((e) => ({ kind: 'Event', link: '#/agenda/event', date: e.event_date, end: e.end_date, name: e.name, loc: e.location, tag: e.event_type || e.status })),
    ...(fr || []).filter((g) => g.agenda_date >= today || String(g.id) === hl).map((g) => ({ kind: { rescue: 'Food Rescue', terima: 'Food Drive · Terima', distribusi: 'Food Drive · Distribusi' }[g.kind] || 'Food Rescue', link: { rescue: '#/foodrescue', terima: '#/terima', distribusi: '#/distribusi' }[g.kind] || '#/foodrescue', date: g.agenda_date, name: g.project_name, loc: 'Koordinator: ' + g.coordinator, tag: g.mine ? 'Anda ditugaskan' : 'Direncanakan', frId: String(g.id) })),
  ].sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name));
  const top = items.slice(0, 6); const pin = hl && items.find((x) => x.frId === hl); if (pin && !top.includes(pin)) top.push(pin); // aktivitas dari notifikasi selalu tampil
  items.length = 0; items.push(...top);
  if (!items.length) return empty('Belum ada agenda mendatang. Admin dapat menambahkannya di halaman Agenda.');
  return items.map((x) => `<a class="hm-row${x.frId && x.frId === hl ? ' hl' : ''}" ${x.frId ? `data-fr="${x.frId}" ` : ''}href="${x.link}"><div class="hm-date"><b>${esc(x.date.slice(8, 10))}</b><span>${esc(new Date(x.date + 'T12:00:00').toLocaleDateString('id-ID', { month: 'short' }))}</span></div>
    <div class="hm-info"><div class="hm-t">${esc(x.name)}</div><div class="hm-s">${esc(range(x.date, x.end))}${x.loc ? ' · ' + esc(x.loc) : ''}</div></div><span class="badge b-gray hm-kind">${x.kind}</span>${badge(x.tag)}</a>`).join('');
}

export default async function (el, { tab } = {}) {
  const hl = /^fr-\d+$/.test(tab || '') ? tab.slice(3) : '';
  const name = (state.user?.name || '').trim() || 'Rekan'; const today = todayJkt(); const alumni = state.user?.role === 'alumni'; // kewenangan Alumni: tanpa agenda; pintasan hanya ke menu yang terbuka
  const cta = alumni ? [['alumni', 'Direktori Alumni', 'Temukan dan terhubung dengan sesama anggota Ruang Pangan.', 'award'], ['struktur', 'Struktur Organisasi', 'Lihat struktur Yayasan dan Ruang Pangan per kepengurusan.', 'sitemap'], ['profile', 'Profil', 'Lengkapi data diri dan foto profil Anda.', 'user']].filter((x) => ALUMNI_PAGES.includes(x[0])) : CTA;
  el.innerHTML = `<div class="home">
    <section class="hm-hero rise" style="--d:0"><div class="hm-orb a"></div><div class="hm-orb b"></div>
      <div class="hm-eyebrow">${esc(longDate())}</div>
      <h2 class="hm-h1">Selamat Datang, ${esc(name)}!</h2>
      <p class="hm-sub">Siap untuk bertumbuh dan berdampak hari ini?</p></section>
    ${alumni ? '' : `<section class="card hm-card rise" style="--d:1"><div class="hm-ch"><h3>${icon('calendar')} Agenda Terdekat</h3><a href="#/agenda">Lihat semua agenda</a></div><div id="hm-agenda"><div class="hm-empty">Memuat dampak…</div></div></section>`}
    <h3 class="hm-h3 rise" style="--d:2">Akses Cepat</h3>
    <div class="hm-cta">${cta.map(([id, t, d, ic], i) => `<a class="hm-cta-c rise" style="--d:${3 + i}" href="#/${id}"><span class="hm-ico">${icon(ic)}</span><span class="hm-ct"><b>${esc(t)}</b><span>${esc(d)}</span></span><span class="hm-go">${icon('chevright')}</span></a>`).join('')}</div></div>`;
  if (alumni) return;
  const [prj, evt, fr] = await Promise.all([api('/dir/project?all=1').then((r) => r.rows).catch(() => null), api('/dir/event?all=1').then((r) => r.rows).catch(() => null), api('/fr/agendas?kind=all').then((r) => r.rows).catch(() => [])]);
  const box = el.querySelector('#hm-agenda'); if (box) box.innerHTML = prj === null && evt === null ? empty('Data belum dapat dimuat. Coba muat ulang halaman.') : agendaRows(prj, evt, today, fr, hl);
  el.querySelector('.hm-row.hl')?.scrollIntoView({ block: 'center', behavior: 'smooth' });
}
