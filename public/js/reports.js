import { histBlock, state, api, esc, icon, fmtNum, fmtKg, fmtDate, fmtDT, fmtMonth, qs, opts, lookups, chart, destroyCharts, PALETTE, jakartaNow, empty } from './core.js';

const TABS = [['rekap', 'Rekap Surplus & Distribusi'], ['impact', 'Dampak Food Rescue'], ['incoming', 'Penerimaan'], ['distribution', 'Distribusi'], ['inventory', 'Stok']];
const cell = (v, t) => { if (v == null || v === '') return '–'; switch (t) { case 'date': return fmtDate(v); case 'datetime': return fmtDT(v); case 'month': return fmtMonth(v); case 'kg': case 'num': return fmtNum(v); case 'pct': return fmtNum(v) + '%'; case 'link': return `<a class="btn sm ghost" href="${esc(v)}" target="_blank" rel="noopener noreferrer">Buka Drive</a>`; default: return esc(v); } };
const lkc = (s, c, i) => (c.type !== 'link' ? '' : i === s.columns.length - 1 ? 'lk lk-last' : i === s.columns.length - 2 ? 'lk lk-prev' : 'lk');
const sv = (s) => (s.type === 'kg' ? fmtNum(s.value) + ' <small>kg</small>' : s.type === 'pct' ? fmtNum(s.value) + '<small>%</small>' : fmtNum(s.value));

export default async function (el) {
  const L = await lookups(); const y = jakartaNow().date.slice(0, 4);
  const f = { type: 'rekap', from: `${y}-01-01`, to: jakartaNow().date, partner: '', category: '', beneficiary: '' };
  el.innerHTML = `<div class="pagehead"><div><h2>Lapor Dampak</h2><p>Ringkasan operasional dan dampak sosial dengan periode yang konsisten.</p></div></div>
    <div class="tabs" id="tabs">${TABS.map(([v, l]) => `<button data-t="${v}">${l}</button>`).join('')}</div>
    <div class="toolbar"><div><label class="f">Dari tanggal</label><input type="date" class="in" id="rf" value="${f.from}"></div><div><label class="f">Sampai</label><input type="date" class="in" id="rt" value="${f.to}"></div>
      <div><label class="f">Mitra</label><select class="in" id="rp">${opts(L.partners.map((p) => [p.id, p.name]), '', 'Semua mitra')}</select></div>
      <div><label class="f">Kategori makanan</label><select class="in" id="rc">${opts(state.C.FOOD_CATEGORIES, '', 'Semua kategori')}</select></div>
      <div id="rbw"><label class="f">Penerima manfaat</label><select class="in" id="rb">${opts(L.beneficiaries.map((p) => [p.id, p.name]), '', 'Semua penerima')}</select></div>
      <div class="sp"></div><div class="menu-wrap"><button class="btn" id="exp">${icon('download')} Ekspor Laporan</button><div class="menu" id="expm"></div></div></div>
    <div id="out"></div>`;
  const $ = (s) => el.querySelector(s); const out = $('#out'); let tok = 0;
  const sync = () => { $('#tabs').querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.t === f.type)); $('#rbw').hidden = f.type !== 'distribution' && f.type !== 'rekap';
    $('#expm').innerHTML = [['xlsx', 'Excel (.xlsx)'], ['pdf', 'PDF (.pdf)'], ['csv', 'CSV (.csv)']].map(([x, l]) => `<a href="/api/reports/${f.type}/export?${qs({ ...filt(), format: x })}" download>${icon('file')} ${l}</a>`).join(''); };
  const filt = () => ({ from: f.from, to: f.to, partner: f.partner, category: f.category, beneficiary: f.type === 'distribution' || f.type === 'rekap' ? f.beneficiary : '' });
  $('#tabs').onclick = (e) => { const b = e.target.closest('button'); if (b) { f.type = b.dataset.t; sync(); load(); } };
  const bind = (id, k) => ($(id).onchange = (e) => { f[k] = e.target.value; if (f.from && f.to && f.to < f.from) { if (k === 'from') f.to = f.from; else f.from = f.to; $('#rf').value = f.from; $('#rt').value = f.to; } sync(); load(); });
  bind('#rf', 'from'); bind('#rt', 'to'); bind('#rp', 'partner'); bind('#rc', 'category'); bind('#rb', 'beneficiary');
  $('#exp').onclick = (e) => { e.stopPropagation(); $('#expm').classList.toggle('open'); }; document.addEventListener('click', () => $('#expm')?.classList.remove('open'));
  async function load() {
    const my = ++tok; out.style.opacity = .5;
    try { const r = await api(`/reports/${f.type}?${qs(filt())}`); if (my !== tok) return; destroyCharts(); draw(r); }
    catch (e) { out.innerHTML = `<div class="card empty"><b>Gagal memuat laporan</b>${esc(e.message)}</div>`; }
    out.style.opacity = 1;
  }
  function draw(r) {
    const head = `<div class="card mb" style="border-left:4px solid var(--primary)"><div style="display:flex;gap:12px;align-items:center;flex-wrap:wrap"><div><h3 style="font-size:16px;margin:0;color:var(--primary)">${esc(r.title)}</h3><div class="small muted">Periode ${fmtDate(r.period[0])} – ${fmtDate(r.period[1])} · ${esc(state.settings.org_name)}</div></div></div></div>`;
    const sum = `<div class="grid g3 mb">${r.summary.map((s) => `<div class="card stat ${s.accent ? 'gold' : ''}"><div><div class="lb">${esc(s.label)}</div><div class="v">${sv(s)}</div></div></div>`).join('')}</div>`;
    const notes = r.notes?.length ? `<div class="alert info small mb">${r.notes.map((n) => `<div style="margin:2px 0">• ${esc(n)}</div>`).join('')}</div>` : '';
    const secs = r.sections.map((s, i) => { const show = s.rows.slice(0, 200); const hasChart = s.chart && s.rows.some((x) => x[s.chart.value] > 0);
      return `<div class="card mb"><h3>${esc(s.title)}</h3>${hasChart ? `<div class="chart-box" style="height:${s.chart.type === 'doughnut' ? 260 : Math.min(420, 120 + Math.min(s.rows.length, 12) * 26)}px;margin-bottom:14px"><canvas id="rc${i}"></canvas></div>` : ''}
        ${s.rows.length ? `<div class="table-wrap"><table class="t"><thead><tr>${s.columns.map((c, ci) => `<th class="${['kg', 'num', 'pct'].includes(c.type) ? 'n' : ''} ${lkc(s, c, ci)}">${esc(c.label)}</th>`).join('')}</tr></thead><tbody>${show.map((x) => `<tr>${s.columns.map((c, ci) => `<td class="${['kg', 'num', 'pct'].includes(c.type) ? 'n' : ''} ${lkc(s, c, ci)}">${cell(x[c.key], c.type)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>${s.rows.length > 200 ? `<div class="small muted mt">Menampilkan 200 dari ${fmtNum(s.rows.length)} baris. Ekspor untuk data lengkap.</div>` : ''}` : empty('Tidak ada data', 'Tidak ada data pada periode atau filter ini.')}</div>`; }).join('');
    out.innerHTML = head + (f.type === 'impact' ? `<div class="mb">${histBlock()}</div>` : '') + sum + notes + secs;
    r.sections.forEach((s, i) => { const cv = out.querySelector('#rc' + i); if (!cv) return; const rows = s.rows.slice(0, 12); const lab = rows.map((x) => (s.chart.label === 'name' && /^\d{4}-\d{2}$/.test(x.name) ? fmtMonth(x.name) : x[s.chart.label])); const data = rows.map((x) => x[s.chart.value]);
      const tt = { callbacks: { label: (c) => ` ${fmtNum(c.parsed.y ?? c.parsed.x ?? c.parsed)} kg` } };
      if (s.chart.type === 'doughnut') chart(cv, { type: 'doughnut', data: { labels: lab, datasets: [{ data, backgroundColor: PALETTE, borderColor: '#fff', borderWidth: 2 }] }, options: { cutout: '58%', plugins: { legend: { position: 'right', labels: { boxWidth: 12, font: { size: 11 } } }, tooltip: tt } } });
      else if (s.chart.type === 'line') chart(cv, { type: 'line', data: { labels: lab, datasets: [{ data, borderColor: f.type === 'distribution' ? '#7FA37A' : '#2B6B5C', backgroundColor: f.type === 'distribution' ? 'rgba(127,163,122,.18)' : 'rgba(43,107,92,.12)', fill: true, tension: .3 }] }, options: { plugins: { legend: { display: false }, tooltip: tt }, scales: { y: { beginAtZero: true, grid: { color: '#EEF1EC' } }, x: { grid: { display: false } } } } });
      else chart(cv, { type: 'bar', data: { labels: lab, datasets: [{ data, backgroundColor: f.type === 'distribution' ? '#7FA37A' : f.type === 'impact' ? '#C9B76D' : '#2B6B5C', borderRadius: 4 }] }, options: { indexAxis: 'y', plugins: { legend: { display: false }, tooltip: tt }, scales: { x: { beginAtZero: true, grid: { color: '#EEF1EC' } }, y: { grid: { display: false } } } } }); });
  }
  sync(); load();
}
