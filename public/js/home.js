import { state, esc, icon, fmtDate, badge } from './core.js';

/* Homepage (sambutan setelah login): sapaan dan kalender agenda. */
const todayJkt = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date());
const longDate = () => new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date());
const range = (a, b) => (b && b !== a ? `${fmtDate(a)} – ${fmtDate(b)}` : fmtDate(a));
const empty = (t) => `<div class="hm-empty">${esc(t)}</div>`;

/* agenda terdekat = project (belum selesai) + event (direncanakan), diurutkan menurut tanggal */
function agendaRows(projects, events, today, fr = [], hl = '') {
  const items = [
    ...(projects || []).filter((p) => p.start_date && !['Selesai', 'Dibatalkan'].includes(p.status) && (p.end_date || p.start_date) >= today).map((p) => ({ kind: 'Project', link: '#/agenda/project', date: p.start_date, end: p.end_date, name: p.name, loc: p.location, tag: p.start_date <= today ? 'Berjalan' : p.status })),
    ...(events || []).filter((e) => e.event_date && e.status === 'Direncanakan' && (e.end_date || e.event_date) >= today).map((e) => ({ kind: 'Event', link: '#/agenda/event', date: e.event_date, end: e.end_date, name: e.name, loc: e.location, tag: e.event_type || e.status })),
    ...(fr || []).filter((g) => g.agenda_date >= today || String(g.id) === hl).map((g) => ({ kind: { rescue: 'Food Rescue', terima: 'Food Drive · Terima dan Pilah', distribusi: 'Food Drive · Distribusi' }[g.kind] || 'Food Rescue', link: { rescue: '#/foodrescue', terima: '#/terima', distribusi: '#/distribusi' }[g.kind] || '#/foodrescue', date: g.agenda_date, name: g.project_name, loc: 'Koordinator: ' + g.coordinator, tag: g.mine ? 'Anda ditugaskan' : 'Direncanakan', frId: String(g.id) })),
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
  el.innerHTML = `<div class="home">
    <section class="hm-hero rise" style="--d:0"><div class="hm-orb a"></div><div class="hm-orb b"></div>
      <div class="hm-eyebrow">${esc(longDate())}</div>
      <h2 class="hm-h1">Selamat Datang, ${esc(name)}!</h2>
      <p class="hm-sub">Siap untuk bertumbuh dan berdampak hari ini?</p></section>
    ${alumni ? '' : `<section class="card hm-card rise" style="--d:1"><div class="hm-ch"><h3>${icon('calendar')} Agenda Terdekat</h3><a href="#/agenda">Buka halaman Agenda</a></div><div id="hm-agenda"><div class="hm-empty">Memuat dampak…</div></div></section>`}
    ${alumni ? '' : `<section class="card hm-card rise" style="--d:2"><div class="hm-ch"><h3>${icon('check')} Presensi</h3></div><div class="tabs" id="ps-tabs"><button data-t="aktivitas" class="on">Aktivitas</button><button data-t="sekret">Kesekretariatan</button><button data-t="riwayat">Riwayat</button></div><div id="ps-body" class="nested"></div></section>`}</div>`;
  if (alumni) return;
  const ps = el.querySelector('#ps-body'); let tok = 0;
  const showPs = async (t) => { const my = ++tok; el.querySelectorAll('#ps-tabs button').forEach((b) => b.classList.toggle('on', b.dataset.t === t)); ps.innerHTML = '<div class="hm-empty">Memuat dampak…</div>';
    try { const m = await import('./presensi.js'); if (my !== tok) return; ps.innerHTML = ''; await (t === 'sekret' ? m.sekret : t === 'riwayat' ? m.riwayat : m.aktivitas)(ps); } catch (e) { if (my === tok) ps.innerHTML = `<div class="card empty"><b>Terjadi kesalahan</b>${esc(e.message)}</div>`; } };
  el.querySelector('#ps-tabs').onclick = (e) => { const b = e.target.closest('button'); if (b) showPs(b.dataset.t); }; showPs('aktivitas');
  const box = el.querySelector('#hm-agenda'); if (box) { box.innerHTML = ''; await (await import('./calendar.js')).calendarView(box, { hl }); el.querySelector('.hm-row.hl')?.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
}
