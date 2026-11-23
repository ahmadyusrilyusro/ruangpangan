import { api, esc, jakartaNow } from './core.js';
import { statusBadge } from './konfirmasi.js';
const todayJkt = () => jakartaNow().date;

/* Kalender bulanan (seperti kalender di perangkat): tanda bulat di tanggal yang punya aktivitas; ketuk tanggal untuk melihat daftarnya.
   Sumber: /agenda/calendar (kegiatan umum + Food Rescue/Drive) + Project dan Event lama (/dir/*). */
const BLN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'], HR = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];
const pad = (n) => String(n).padStart(2, '0'), ym = (y, m) => `${y}-${pad(m + 1)}`;
const longDay = (d) => new Date(d + 'T12:00:00').toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

export async function calendarView(el, { hl = '' } = {}) {
  const today = todayJkt(); let sel = today, y = +today.slice(0, 4), m = +today.slice(5, 7) - 1; const cache = new Map();
  const old = {}; await Promise.all([['project', 'start_date', 'end_date'], ['event', 'event_date', 'end_date']].map(async ([k, s, e]) => { old[k] = await api(`/dir/${k}?all=1`).then((r) => r.rows.filter((x) => x[s] && !(k === 'project' && x.status === 'Dibatalkan')).map((x) => ({ date: x[s], end: x[e] || x[s], kind: k === 'project' ? 'Project' : 'Event', name: x.name, loc: x.location, tag: x.status, link: '#/agenda/' + k }))).catch(() => []); }));
  const monthItems = async (yy, mm) => {
    const key = ym(yy, mm); if (!cache.has(key)) { const d = await api('/agenda/calendar?month=' + key).catch(() => ({ items: [] })); const first = `${key}-01`, last = `${key}-31`; const out = [...d.items];
      for (const o of [...old.project, ...old.event]) { if (o.end < first || o.date > last) continue; const from = o.date < first ? first : o.date, to = o.end > last ? last : o.end; for (let t = new Date(from + 'T12:00:00'), n = 0; n < 31; t.setDate(t.getDate() + 1), n++) { const ds = t.toISOString().slice(0, 10); if (ds > to) break; out.push({ ...o, date: ds }); } }
      cache.set(key, out); }
    return cache.get(key);
  };
  if (hl) { const g = await api('/fr/agendas?kind=all').then((r) => r.rows.find((x) => String(x.id) === hl)).catch(() => null); if (g) { sel = g.agenda_date; y = +sel.slice(0, 4); m = +sel.slice(5, 7) - 1; } }
  el.innerHTML = '<div class="cal"><div class="cal-h"><button type="button" class="ib" data-nav="-1" aria-label="Bulan sebelumnya">‹</button><b class="cal-t" data-t></b><button type="button" class="ib" data-nav="1" aria-label="Bulan berikutnya">›</button><button type="button" class="btn ghost cal-today" data-today>Hari ini</button></div><div class="cal-g" data-g></div><div class="cal-l" data-l></div></div>';
  const $ = (s) => el.querySelector(s);
  async function draw() {
    $('[data-t]').textContent = `${BLN[m]} ${y}`; const items = await monthItems(y, m); const by = {}; for (const it of items) (by[it.date] ||= []).push(it);
    const first = new Date(y, m, 1), lead = (first.getDay() + 6) % 7, days = new Date(y, m + 1, 0).getDate(); let h = HR.map((d) => `<div class="cal-w">${d}</div>`).join('') + '<div></div>'.repeat(lead);
    for (let d = 1; d <= days; d++) { const ds = `${ym(y, m)}-${pad(d)}`, n = (by[ds] || []).length; h += `<button type="button" class="cal-d${ds === today ? ' today' : ''}${ds === sel ? ' sel' : ''}" data-d="${ds}" aria-label="${d} ${BLN[m]}${n ? `, ${n} aktivitas` : ''}"><span>${d}</span><i class="cal-dots">${'<u></u>'.repeat(Math.min(n, 3))}</i></button>`; }
    $('[data-g]').innerHTML = h; list(by);
  }
  function list(by) {
    const its = by[sel] || []; $('[data-l]').innerHTML = `<div class="cal-lh">${esc(longDay(sel))}</div>` + (its.length ? its.map((x) => `<a class="hm-row${x.frId && x.frId === hl ? ' hl' : ''}" href="${x.link}"><div class="hm-info"><div class="hm-t" style="white-space:normal">${esc(x.name)}</div><div class="hm-s">${esc(x.loc || '')}</div></div><span class="badge b-gray hm-kind">${esc(x.kind)}</span>${x.tag === 'Direncanakan' ? statusBadge(x.date) : `<span class="badge ${x.tag === 'Selesai' ? 'b-ok' : 'b-gold'}">${esc(x.tag || '')}</span>`}</a>`).join('') : '<div class="hm-empty" style="border:0;padding:8px 0 14px">Tidak ada aktivitas pada tanggal ini.</div>');
  }
  el.addEventListener('click', (e) => {
    const n = e.target.closest('[data-nav]'), d = e.target.closest('[data-d]');
    if (n) { m += +n.dataset.nav; if (m < 0) { m = 11; y--; } if (m > 11) { m = 0; y++; } draw(); }
    else if (e.target.closest('[data-today]')) { y = +today.slice(0, 4); m = +today.slice(5, 7) - 1; sel = today; draw(); }
    else if (d) { sel = d.dataset.d; el.querySelectorAll('.cal-d').forEach((b) => b.classList.toggle('sel', b === d)); monthItems(y, m).then((its) => { const by = {}; for (const it of its) (by[it.date] ||= []).push(it); list(by); }); }
  });
  await draw();
}
export default (el) => calendarView(el);
