import { api, esc, jakartaNow } from './core.js';
import { statusBadge } from './konfirmasi.js';

/* penanda per jenis: project = bulat hijau, partnership = bintang emas, event = hati merah, ulang tahun = kue pink, routine = toa coklat */
const SVG = (c, d, w = 12) => `<svg viewBox="0 0 24 24" width="${w}" height="${w}" fill="${c}" aria-hidden="true"><path d="${d}"/></svg>`;
const MARK = {
  project: ['Project', SVG('#2B6B5C', 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z')],
  partnership: ['Partnership', SVG('#E0A800', 'M12 2.5l2.95 6.2 6.8.9-5 4.7 1.25 6.7L12 17.7 5.99 21l1.25-6.7-5-4.7 6.8-.9z')],
  event: ['Event', SVG('#E02F3F', 'M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z')],
  birthday: ['Ulang tahun', SVG('#EC5FA6', 'M12 2c.8 1.1 1.5 1.9 1.5 2.8a1.5 1.5 0 0 1-3 0C10.5 3.9 11.2 3.1 12 2zM11 7h2v2h5a2 2 0 0 1 2 2v2.6c-.9.5-1.4 1-2.2 1s-1.3-.6-2.3-.6-1.6.6-2.5.6-1.4-.6-2.5-.6-1.6.6-2.5.6-1.3-.6-2.3-.6S5 14.1 4 13.6V11a2 2 0 0 1 2-2h5V7zM4 15.5c.9.5 1.5 1 2.4 1s1.4-.6 2.5-.6 1.6.6 2.5.6 1.4-.6 2.5-.6 1.6.6 2.5.6 1.4-.6 2.4-1V20a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-4.5z')],
  routine: ['Routine', SVG('#8B5A2B', 'M18 11v2h4v-2h-4zm-2 6.61c.96.71 2.21 1.65 3.2 2.39.4-.53.8-1.07 1.2-1.6-.99-.74-2.24-1.68-3.2-2.4-.4.54-.8 1.08-1.2 1.61zM20.4 5.6c-.4-.53-.8-1.07-1.2-1.6-.99.74-2.24 1.68-3.2 2.4.4.53.8 1.07 1.2 1.6.96-.72 2.21-1.65 3.2-2.4zM4 9c-1.1 0-2 .9-2 2v2c0 1.1.9 2 2 2h1v4h2v-4h1l5 3V6L8 9H4zm11.5 3c0-1.33-.58-2.53-1.5-3.35v6.69c.92-.81 1.5-2.01 1.5-3.34z')],
};
const ORDER = ['project', 'partnership', 'event', 'routine', 'birthday'];
function confetti(host) { const c = document.createElement('div'); c.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:9999;overflow:hidden'; c.innerHTML = Array.from({ length: 36 }, (_, i) => `<i style="position:absolute;left:${Math.random() * 100}%;top:-5%;font-style:normal;font-size:${16 + Math.random() * 14}px;animation:cf ${1.8 + Math.random() * 1.4}s ease-in forwards;animation-delay:${Math.random() * .4}s">${['🎉', '🎂', '🎈', '✨', '💖'][i % 5]}</i>`).join(''); if (!document.getElementById('cfk')) { const st = document.createElement('style'); st.id = 'cfk'; st.textContent = '@keyframes cf{to{transform:translateY(110vh) rotate(540deg);opacity:.2}}'; document.head.appendChild(st); } document.body.appendChild(c); setTimeout(() => c.remove(), 3600); }
const todayJkt = () => jakartaNow().date;

/* Kalender bulanan (seperti kalender di perangkat): tanda bulat di tanggal yang punya aktivitas; ketuk tanggal untuk melihat daftarnya.
   Sumber: /agenda/calendar (kegiatan umum + Food Rescue/Drive) + Project dan Event lama (/dir/*). */
const BLN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'], HR = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];
const pad = (n) => String(n).padStart(2, '0'), ym = (y, m) => `${y}-${pad(m + 1)}`;
const longDay = (d) => new Date(d + 'T12:00:00').toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

export async function calendarView(el, { hl = '' } = {}) {
  const today = todayJkt(); let sel = today, y = +today.slice(0, 4), m = +today.slice(5, 7) - 1; const cache = new Map();
  const old = {}; await Promise.all([['project', 'start_date', 'end_date'], ['event', 'event_date', 'end_date']].map(async ([k, s, e]) => { old[k] = await api(`/dir/${k}?all=1`).then((r) => r.rows.filter((x) => x[s] && !(k === 'project' && x.status === 'Dibatalkan')).map((x) => ({ date: x[s], end: x[e] || x[s], kind: k === 'project' ? 'Project' : 'Event', name: x.name, loc: x.location, tag: x.status, link: '#/agenda/' + k, type: k === 'project' ? 'project' : 'event' }))).catch(() => []); }));
  const monthItems = async (yy, mm) => {
    const key = ym(yy, mm); if (!cache.has(key)) { const d = await api('/agenda/calendar?month=' + key).catch(() => ({ items: [] })); const first = `${key}-01`, last = `${key}-31`; const out = [...d.items];
      for (const o of [...old.project, ...old.event]) { if (o.end < first || o.date > last) continue; const from = o.date < first ? first : o.date, to = o.end > last ? last : o.end; for (let t = new Date(from + 'T12:00:00'), n = 0; n < 31; t.setDate(t.getDate() + 1), n++) { const ds = t.toISOString().slice(0, 10); if (ds > to) break; out.push({ ...o, date: ds }); } }
      cache.set(key, out); }
    return cache.get(key);
  };
  if (hl) { const g = await api('/fr/agendas?kind=all').then((r) => r.rows.find((x) => String(x.id) === hl)).catch(() => null); if (g) { sel = g.agenda_date; y = +sel.slice(0, 4); m = +sel.slice(5, 7) - 1; } }
  el.innerHTML = '<div class="cal"><div class="cal-h"><button type="button" class="ib" data-nav="-1" aria-label="Bulan sebelumnya">‹</button><b class="cal-t" data-t></b><button type="button" class="ib" data-nav="1" aria-label="Bulan berikutnya">›</button><button type="button" class="btn ghost cal-today" data-today>Hari ini</button></div><div class="cal-g" data-g></div><div class="cal-leg small" data-leg></div><div class="cal-l" data-l></div></div>';
  const $ = (s) => el.querySelector(s);
  async function draw() {
    $('[data-t]').textContent = `${BLN[m]} ${y}`; const items = await monthItems(y, m); const by = {}; for (const it of items) (by[it.date] ||= []).push(it);
    const first = new Date(y, m, 1), lead = (first.getDay() + 6) % 7, days = new Date(y, m + 1, 0).getDate(); let h = HR.map((d) => `<div class="cal-w">${d}</div>`).join('') + '<div></div>'.repeat(lead);
    for (let d = 1; d <= days; d++) { const ds = `${ym(y, m)}-${pad(d)}`, n = (by[ds] || []).length; h += `<button type="button" class="cal-d${ds === today ? ' today' : ''}${ds === sel ? ' sel' : ''}" data-d="${ds}" aria-label="${d} ${BLN[m]}${n ? `, ${n} aktivitas` : ''}"><span>${d}</span><i class="cal-dots">${ORDER.map((t) => MARK[t][1].repeat((by[ds] || []).filter((x) => x.type === t).length)).join('')}</i></button>`; }
    $('[data-g]').innerHTML = h + ''; $('[data-leg]').innerHTML = ORDER.map((t) => `<span>${MARK[t][1]} ${MARK[t][0]}</span>`).join(''); list(by);
  }
  function list(by) {
    const its = by[sel] || []; $('[data-l]').innerHTML = `<div class="cal-lh">${esc(longDay(sel))}</div>` + (its.length ? its.map((x) => (x.type === 'birthday' ? birthdayRow(x) : `<a class="hm-row${x.frId && x.frId === hl ? ' hl' : ''}" href="${x.link}"><div class="hm-info"><div class="hm-t" style="white-space:normal;display:flex;gap:6px;align-items:center"><span style="flex:none;display:inline-flex">${(MARK[x.type] || MARK.project)[1].replace('width="12" height="12"', 'width="16" height="16"')}</span>${esc(x.name)}</div>${x.coord ? `<div class="hm-s" style="white-space:normal">Koordinator: ${esc(x.coord)}${x.division ? ' – ' + esc(x.division) : ''}</div>` : ''}${x.loc ? `<div class="hm-s" style="white-space:normal">${esc(x.loc)}</div>` : ''}</div><span class="badge b-gray hm-kind">${esc(x.kind)}</span>${x.tag === 'Direncanakan' ? statusBadge(x.date) : `<span class="badge ${x.tag === 'Selesai' ? 'b-ok' : 'b-gold'}">${esc(x.tag || '')}</span>`}</a>`)).join('') : '<div class="hm-empty" style="border:0;padding:8px 0 14px">Tidak ada aktivitas pada tanggal ini.</div>');
  }
  /* seperti like di Instagram: belum merayakan = tombol Rayakan; sudah = 🎉 (jumlah) berwarna, ketuk lagi untuk membatalkan */
  const clap = (x, mine) => `<button type="button" ${mine ? `data-unwish="${x.userId}" aria-pressed="true" aria-label="Batalkan perayaan"` : 'disabled'} style="border:1px solid ${mine ? '#EC5FA6' : '#d9dde3'};background:${mine ? '#fde7f2' : '#f6f7f9'};color:inherit;border-radius:99px;padding:6px 12px;font:inherit;font-size:14px;cursor:${mine ? 'pointer' : 'default'}"><span aria-hidden="true">🎉</span> <b>${x.count}</b></button>`;
  const birthdayRow = (x) => {
    const hariH = x.date === today; let act = '';
    if (x.self) act = x.count ? clap(x, false) : '<span class="small muted">Selamat ulang tahun! 🎉</span>';
    else if (x.wished) act = clap(x, true);
    else act = (hariH ? `<button type="button" class="btn" style="background:#EC5FA6;color:#fff;font-weight:600" data-celebrate="${x.userId}">Rayakan 🎉</button>` : '<span class="small muted">Rayakan di hari H</span>') + (x.count ? clap(x, false) : '');
    if (x.kartu) act += `<button type="button" class="ib" data-kartu="${x.userId}" title="Lihat poster ucapan" aria-label="Lihat poster ucapan ulang tahun ${esc(x.name)}"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg></button>`;
    return `<div class="hm-row"><div class="hm-info"><div class="hm-t" style="white-space:normal">${MARK.birthday[1].replace('width="12" height="12"', 'width="16" height="16"')} Ulang tahun ${esc(x.name)}</div><div class="hm-s" style="white-space:normal">${esc([x.full, x.division].filter(Boolean).join(' – '))}</div></div><span style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;justify-content:flex-end">${act}</span></div>`;
  };
  el.addEventListener('click', async (e) => {
    const ub = e.target.closest('[data-unwish]'); if (ub) { ub.disabled = true; try { await api('/ultah/rayakan/' + ub.dataset.unwish, { method: 'DELETE' }); cache.clear(); await draw(); } catch (x) { ub.disabled = false; (await import('./core.js')).toast(x.message, 'error'); } return; }
    const kb = e.target.closest('[data-kartu]'); if (kb) { kb.disabled = true; // ikon mata: semua orang melihat poster (popup); tombol unduh hanya untuk yang berhak (server: unduh)
      try { const core = await import('./core.js'); const d = await api('/ultah/kartu/' + kb.dataset.kartu); const m = core.modal('Poster Ucapan Ulang Tahun', '<div style="text-align:center"><div class="skeleton">Membuat poster…</div></div>', { size: 'wide', footer: `<button class="btn ghost" data-close>Tutup</button>${d.unduh ? '<a class="btn" id="kd" hidden>Unduh Poster</a>' : ''}` });
        try { const blob = await (await import('./kartu-ultah.js')).makeKartu(d); const u = URL.createObjectURL(blob); m.body.innerHTML = `<div style="text-align:center"><img src="${u}" alt="Poster ucapan ulang tahun ${esc(d.nama)}" style="max-width:100%;max-height:68vh;border-radius:12px"></div>`; const a = m.el.querySelector('#kd'); if (a) { a.href = u; a.download = `ulang-tahun-${d.nama.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'anggota'}.png`; a.hidden = false; } m.el.addEventListener('close', () => URL.revokeObjectURL(u)); } catch (x) { m.body.innerHTML = `<div class="alert err">${esc(x.message)}</div>`; }
      } catch (x) { (await import('./core.js')).toast(x.message, 'error'); } kb.disabled = false; return; }
    const cb = e.target.closest('[data-celebrate]'); if (cb) { cb.disabled = true; try { await api('/ultah/rayakan', { method: 'POST', body: { user_id: cb.dataset.celebrate } }); confetti(); cache.clear(); await draw(); } catch (x) { cb.disabled = false; (await import('./core.js')).toast(x.message, 'error'); } return; }
    const n = e.target.closest('[data-nav]'), d = e.target.closest('[data-d]');
    if (n) { m += +n.dataset.nav; if (m < 0) { m = 11; y--; } if (m > 11) { m = 0; y++; } draw(); }
    else if (e.target.closest('[data-today]')) { y = +today.slice(0, 4); m = +today.slice(5, 7) - 1; sel = today; draw(); }
    else if (d) { sel = d.dataset.d; el.querySelectorAll('.cal-d').forEach((b) => b.classList.toggle('sel', b === d)); monthItems(y, m).then((its) => { const by = {}; for (const it of its) (by[it.date] ||= []).push(it); list(by); }); }
  });
  await draw();
}
export default (el) => calendarView(el);
