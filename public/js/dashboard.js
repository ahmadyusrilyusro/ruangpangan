import { state, api, esc, icon, fmtNum, fmtKg, fmtDate, fmtMonth, fmtDay, qs, opts, lookups, chart, destroyCharts, PALETTE, jakartaNow, empty } from './core.js';

const RANGES = [['today', 'Hari Ini'], ['week', 'Minggu Ini'], ['month', 'Bulan Ini'], ['year', 'Tahun Ini'], ['custom', 'Rentang Kustom']];
const saved = (() => { try { return JSON.parse(sessionStorage.getItem('rp_dash') || '{}'); } catch { return {}; } })();

const cum = (c) => {
  const card = (ic, v, unit, label, note = '') => `<div class="hcard"><div class="hic">${icon(ic)}</div><div class="hv">${v}</div><div class="hu">${unit}</div><div class="hl">${label}</div>${note ? `<div class="hn">${note}</div>` : ''}</div>`;
  const add = (n, u) => (n ? `+${fmtNum(n)} ${u} dari aplikasi` : '');
  return `<div class="card hist"><div class="hhead"><div><h3 style="margin:0">${esc(c.title)}</h3><div class="small muted">${esc(c.period)} · rekap resmi s.d. ${fmtDate(c.cutoff)} ditambah data transaksi aplikasi sesudahnya</div></div></div>
    <div class="hgrid"><div><div class="hgt">Output</div><div class="hrow r3">${card('file', fmtNum(c.projects.value) + (c.projects.plus ? '+' : ''), 'project', 'Project dijalankan', add(c.live.projects, 'project'))}${card('heart', fmtNum(c.volunteers.value), 'relawan', 'Relawan bergabung', 'rekap manual')}${card('briefcase', fmtNum(c.partners.value), 'mitra', 'Mitra kolaborasi', add(c.live.partners, 'mitra'))}</div></div>
    <div><div class="hgt">Outcome</div><div class="hrow r5">${card('food', fmtNum(c.portions.value), 'porsi', 'Porsi makanan dibagikan &amp; diselamatkan', add(c.live.portions, 'porsi'))}${card('users', fmtNum(c.people.value), 'orang', 'Penerima manfaat', add(c.live.people, 'orang'))}${card('box', fmtNum(c.kg.value), 'kg', 'Berat makanan diselamatkan', add(c.live.kg, 'kg'))}${card('trend', fmtNum(c.co2e.value), 'kg CO₂e', 'Emisi CO₂ dicegah', 'estimasi')}${card('percent', 'Rp' + fmtNum(c.rupiah.value), 'Juta', 'Estimasi rupiah diselamatkan', 'estimasi')}</div></div></div>
    <div class="small muted mt">Project bertambah dari Direktori Project (mulai setelah tanggal batas rekap); relawan belum dicatat per transaksi dan diperbarui manual oleh admin di Settings. CO₂e dan rupiah adalah estimasi: rekap resmi + berat kg baru × faktor konversi (${fmtNum(c.factors.co2e)} kg CO₂e/kg; Rp${fmtNum(c.factors.rupiah)}/kg) yang dapat diatur admin. Penerima manfaat dari aplikasi = total individu pada transaksi distribusi (jangkauan kumulatif, bukan individu unik).</div></div>`;
};

export default async function (el) {
  const L = await lookups(); const f = { range: 'month', from: '', to: '', partner: '', category: '', beneficiary: '', ...saved };
  el.innerHTML = `<div class="pagehead"><div><h2>Ringkasan Operasional</h2><p id="per" class="muted"></p></div></div>
    <div class="toolbar"><div class="seg" id="rg">${RANGES.map(([v, l]) => `<button data-r="${v}">${l}</button>`).join('')}</div>
      <div id="cust" hidden style="display:flex;gap:8px;align-items:flex-end"><div><label class="f">Dari</label><input type="date" class="in" id="df"></div><div><label class="f">Sampai</label><input type="date" class="in" id="dt"></div></div></div><div class="toolbar">
      <div><label class="f">Mitra</label><select class="in" id="fp">${opts(L.partners.map((p) => [p.id, p.name]), f.partner, 'Semua mitra')}</select></div>
      <div><label class="f">Kategori makanan</label><select class="in" id="fc">${opts(state.C.FOOD_CATEGORIES, f.category, 'Semua kategori')}</select></div>
      <div><label class="f">Penerima manfaat</label><select class="in" id="fb">${opts(L.beneficiaries.map((p) => [p.id, p.name]), f.beneficiary, 'Semua penerima')}</select></div>
      <button class="btn ghost" id="reset">Atur ulang</button></div>
    <div id="out"></div>`;
  const $ = (s) => el.querySelector(s); const out = $('#out');
  const sync = () => { $('#rg').querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.r === f.range)); $('#cust').hidden = f.range !== 'custom'; $('#cust').style.display = f.range === 'custom' ? 'flex' : 'none'; $('#df').value = f.from; $('#dt').value = f.to; };
  const persist = () => { try { sessionStorage.setItem('rp_dash', JSON.stringify(f)); } catch { /* */ } };
  $('#rg').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; f.range = b.dataset.r; if (f.range === 'custom' && !f.from) { f.from = f.to = jakartaNow().date; } sync(); persist(); load(); };
  $('#df').onchange = (e) => { f.from = e.target.value; if (f.to && f.to < f.from) f.to = f.from; sync(); persist(); load(); };
  $('#dt').onchange = (e) => { f.to = e.target.value; if (f.from && f.to < f.from) f.from = f.to; sync(); persist(); load(); };
  $('#fp').onchange = (e) => { f.partner = e.target.value; persist(); load(); }; $('#fc').onchange = (e) => { f.category = e.target.value; persist(); load(); }; $('#fb').onchange = (e) => { f.beneficiary = e.target.value; persist(); load(); };
  $('#reset').onclick = () => { Object.assign(f, { range: 'month', from: '', to: '', partner: '', category: '', beneficiary: '' }); $('#fp').value = $('#fc').value = $('#fb').value = ''; sync(); persist(); load(); };
  sync();

  let tok = 0;
  async function load() {
    const my = ++tok; if (f.range === 'custom' && (!f.from || !f.to)) return;
    out.style.opacity = .5;
    try {
      const d = await api('/dashboard?' + qs(f)); if (my !== tok) return; destroyCharts(); draw(d); $('#per').textContent = `Periode ${fmtDate(d.period.from)} – ${fmtDate(d.period.to)} · stok ditampilkan per hari ini`;
    } catch (e) { out.innerHTML = `<div class="card empty"><b>Gagal memuat dashboard</b>${esc(e.message)}</div>`; }
    out.style.opacity = 1;
  }
  function draw(d) {
    const k = d.kpi;
    const S = (cls, ic, label, val, sub = '') => `<div class="card stat ${cls}"><div class="si">${icon(ic)}</div><div><div class="lb">${label}</div><div class="v">${val}</div>${sub ? `<div class="sub">${sub}</div>` : ''}</div></div>`;
    const kg = (n) => `${fmtNum(n)} <small>kg</small>`;
    out.innerHTML = cum(d.cumulative) + `<h3 style="margin:22px 0 12px;font-size:15px">Operasional pada periode terpilih</h3><div class="grid g4">
      ${S('', 'download', 'Total Makanan Diselamatkan', kg(k.rescued_kg), 'Lulus inspeksi, pada periode')}
      ${S('sec', 'upload', 'Total Makanan Didistribusikan', kg(k.distributed_kg), `Tingkat pemenuhan ${fmtNum(k.fulfillment)}%`)}
      ${S('gold', 'box', 'Persediaan Tersedia', kg(k.inventory_kg), `${fmtNum(k.inventory_batches)} batch siap distribusi`)}
      ${S(k.near_exp_batches ? 'warn' : '', 'alert', 'Makanan Hampir Kedaluwarsa', `${fmtNum(k.near_exp_batches)} <small>batch</small>`, k.near_exp_kg ? fmtKg(k.near_exp_kg) : 'Tidak ada yang mendesak')}
      ${S('', 'trend', 'Transaksi Penerimaan', fmtNum(k.incoming_trx))}${S('sec', 'trend', 'Transaksi Distribusi', fmtNum(k.dist_trx))}
      ${S('', 'briefcase', 'Mitra Aktif', fmtNum(k.active_partners))}${S('gold', 'heart', 'Penerima Manfaat Aktif', fmtNum(k.beneficiaries))}</div>
    ${d.notes.incoming_no_kg || d.notes.dist_no_kg ? `<div class="alert info mt small" style="margin-bottom:0">Catatan data: ${fmtNum(d.notes.incoming_no_kg)} item penerimaan dan ${fmtNum(d.notes.dist_no_kg)} baris distribusi belum memiliki konversi berat (kg) sehingga tidak masuk total kilogram. Isi berat bersih untuk hasil yang akurat.</div>` : ''}
    <div class="grid g2 mt"><div class="card"><h3>Tren Makanan Masuk (kg per ${d.period.granularity})</h3><div class="chart-box"><canvas id="c1"></canvas></div></div>
      <div class="card"><h3>Tren Distribusi Makanan (kg per ${d.period.granularity})</h3><div class="chart-box"><canvas id="c2"></canvas></div></div>
      <div class="card"><h3>Perbandingan Masuk vs Keluar (kg)</h3><div class="chart-box"><canvas id="c3"></canvas></div></div>
      <div class="card"><h3>Komposisi Kategori Makanan (kg)</h3><div class="chart-box" id="b4"><canvas id="c4"></canvas></div></div>
      <div class="card"><h3>Distribusi per Kategori Penerima (kg)</h3><div class="chart-box" id="b5"><canvas id="c5"></canvas></div></div>
      <div class="card"><h3>Kontribusi Mitra (kg, 10 teratas)</h3><div class="chart-box" id="b6"><canvas id="c6"></canvas></div></div></div>`;
    const lab = d.trend.labels.map((l) => (l.length === 7 ? fmtMonth(l) : fmtDay(l)));
    const grid = { y: { beginAtZero: true, ticks: { callback: (v) => fmtNum(v) }, grid: { color: '#EEF1EC' } }, x: { grid: { display: false } } };
    const tip = { callbacks: { label: (c) => ` ${c.dataset.label ? c.dataset.label + ': ' : ''}${fmtNum(c.parsed.y ?? c.parsed.x ?? c.parsed)} kg` } };
    chart($('#c1'), { type: 'bar', data: { labels: lab, datasets: [{ label: 'Masuk', data: d.trend.incoming, backgroundColor: '#2B6B5C', borderRadius: 4 }] }, options: { plugins: { legend: { display: false }, tooltip: tip }, scales: grid } });
    chart($('#c2'), { type: 'line', data: { labels: lab, datasets: [{ label: 'Distribusi', data: d.trend.distributed, borderColor: '#7FA37A', backgroundColor: 'rgba(127,163,122,.18)', fill: true, tension: .3, pointRadius: 3 }] }, options: { plugins: { legend: { display: false }, tooltip: tip }, scales: grid } });
    chart($('#c3'), { type: 'bar', data: { labels: lab, datasets: [{ label: 'Masuk', data: d.trend.incoming, backgroundColor: '#2B6B5C', borderRadius: 4 }, { label: 'Keluar', data: d.trend.distributed, backgroundColor: '#7FA37A', borderRadius: 4 }] }, options: { plugins: { legend: { position: 'bottom' }, tooltip: tip }, scales: grid } });
    const pie = (id, rows) => { if (!rows.some((r) => r.kg > 0)) { $('#b' + id.slice(2)).innerHTML = empty('Belum ada data', 'Tidak ada data berat pada periode ini.'); return; }
      chart($(id), { type: 'doughnut', data: { labels: rows.map((r) => r.label), datasets: [{ data: rows.map((r) => r.kg), backgroundColor: PALETTE, borderWidth: 2, borderColor: '#fff' }] }, options: { cutout: '58%', plugins: { legend: { position: 'right', labels: { boxWidth: 12, font: { size: 11 } } }, tooltip: { callbacks: { label: (c) => ` ${c.label}: ${fmtNum(c.parsed)} kg` } } } } }); };
    pie('#c4', d.categories);
    if (!d.by_beneficiary_category.some((r) => r.kg > 0)) $('#b5').innerHTML = empty('Belum ada distribusi', 'Catat distribusi untuk melihat sebaran penerima.');
    else chart($('#c5'), { type: 'bar', data: { labels: d.by_beneficiary_category.map((r) => r.label), datasets: [{ data: d.by_beneficiary_category.map((r) => r.kg), backgroundColor: '#7FA37A', borderRadius: 4 }] }, options: { indexAxis: 'y', plugins: { legend: { display: false }, tooltip: { callbacks: { label: (c) => ` ${fmtNum(c.parsed.x)} kg` } } }, scales: { x: { beginAtZero: true, grid: { color: '#EEF1EC' } }, y: { grid: { display: false } } } } });
    if (!d.by_partner.some((r) => r.kg > 0)) $('#b6').innerHTML = empty('Belum ada penerimaan', 'Catat penerimaan surplus dari mitra.');
    else chart($('#c6'), { type: 'bar', data: { labels: d.by_partner.map((r) => r.label), datasets: [{ data: d.by_partner.map((r) => r.kg), backgroundColor: '#C9B76D', borderRadius: 4 }] }, options: { indexAxis: 'y', plugins: { legend: { display: false }, tooltip: { callbacks: { label: (c) => ` ${fmtNum(c.parsed.x)} kg` } } }, scales: { x: { beginAtZero: true, grid: { color: '#EEF1EC' } }, y: { grid: { display: false } } } } });
  }
  load();
}
