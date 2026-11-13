import { initCounters, state, esc, icon, lookups, chart, destroyCharts, PALETTE, fmtNum, jakartaNow, fmtDate } from './core.js';

const RANGES = [['today', 'Hari Ini'], ['week', 'Minggu Ini'], ['month', 'Bulan Ini'], ['year', 'Tahun Ini'], ['custom', 'Rentang Kustom']];
const PROGRAMS = ['Food Rescue', 'Food Drive', 'Food Creative Campaign', 'Food Back to Nature', 'Gleaning'];
const saved = (() => { try { return JSON.parse(sessionStorage.getItem('rp_home') || '{}'); } catch { return {}; } })();

/* DATA ILUSTRASI (dummy) — belum terhubung ke data transaksi */
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt'];
const DUMMY = {
  incoming: [210, 245, 190, 320, 280, 350, 300, 410, 380, 440], distributed: [180, 220, 170, 290, 255, 320, 280, 380, 350, 405],
  categories: [['Makanan Siap Santap', 1500], ['Roti dan Kue', 870], ['Buah-buahan', 560], ['Sayuran', 400], ['Makanan Kemasan', 360], ['Camilan', 160], ['Minuman', 120]],
  beneficiaries: [['Masyarakat Prasejahtera', 1250], ['Panti Asuhan', 820], ['Lembaga Sosial', 640], ['Shelter', 380], ['Organisasi Masyarakat', 310], ['Masyarakat Umum', 240]],
  partners: [['Mitra A', 940], ['Mitra B', 780], ['Mitra C', 620], ['Mitra D', 510], ['Mitra E', 430], ['Mitra F', 360], ['Mitra G', 290], ['Mitra H', 210]],
};

export function hero(h = state.settings || {}) { const stat = (ic, v, unit, label) => `<div class="hs"><span class="hs-ic">${icon(ic)}</span><div class="hs-v">${esc(v)}</div><div class="hs-u">${esc(unit)}</div><div class="hs-l">${esc(label)}</div></div>`;
  return `<section class="hero" aria-label="${esc(h.hist_title)}"><div class="hero-in">
    <div class="hero-top"><h2>${esc(h.hist_title || 'Dampak Ruang Pangan dalam 6 Tahun')}</h2><p>${esc(h.hist_period || '')}</p></div>
    <div class="hero-main"><div class="hero-v">Rp<span class="count" data-count="${esc(h.hist_rupiah_idr || '')}">${esc(h.hist_rupiah_idr || '')}</span></div><div class="hero-l">estimasi rupiah diselamatkan</div></div>
    <div class="hero-stats">${stat('file', h.hist_projects, 'project', 'Project dijalankan')}${stat('heart', h.hist_volunteers, 'relawan', 'Relawan bergabung')}${stat('briefcase', h.hist_partners, 'mitra', 'Mitra kolaborasi')}${stat('food', h.hist_portions, 'porsi', 'Porsi dibagikan & diselamatkan')}${stat('users', h.hist_people, 'orang', 'Penerima manfaat')}${stat('box', h.hist_kg, 'kg', 'Berat makanan diselamatkan')}${stat('trend', h.hist_co2e, 'kg CO₂e', 'Emisi CO₂ dicegah')}</div>
  </div></section>`;
}

export const about = () => `<section class="about card" aria-label="Selayang Pandang Ruang Pangan"><div class="about-h">Selayang Pandang Ruang Pangan</div><div class="about-grid">
  <div class="about-l"><h3>Organisasi Sosial Pangan</h3><p>Sejak September 2020, Ruang Pangan hadir sebagai jawaban pemberdayaan yang berkelanjutan melalui strategi inovatif dalam penanganan sampah makanan, pendistribusian makanan berlebih, dan peningkatan kepedulian masyarakat terkait pengelolaan makanan.</p><div class="about-rule"></div><p class="about-tag"><b>Menuju Lampung</b> tanpa sampah makanan dan tanpa kelaparan</p></div>
  <div class="about-r"><div class="about-k">Latar belakang</div>
    <p>Indonesia menghasilkan <b>23–48 juta ton sampah makanan setiap tahun</b>, atau sekitar <b>115–184 kg per kapita per tahun</b>. Di sisi lain, pangan belum terdistribusi dengan merata.</p>
    <p>Termasuk di Lampung, ada dua masalah yang kami jawab: <b>pemborosan makanan</b> dan <b>distribusi pangan yang tidak merata</b>. Ruang Pangan menyelamatkan makanan berlebih dari mitra dan menyalurkannya kepada mereka yang membutuhkan.</p>
    <div class="about-src">Sumber data sampah makanan: Bappenas 2021</div>
    <div class="about-sdg"><span>Sejalan dengan SDGs</span><div class="sdg-row"><img class="sdg-logo" src="/img/sdg-logo.png" alt="Logo SDGs (Sustainable Development Goals)" loading="lazy"><img src="/img/sdg-2.png" alt="SDG 2: Zero Hunger" loading="lazy"><img src="/img/sdg-12.png" alt="SDG 12: Responsible Consumption and Production" loading="lazy"><img src="/img/sdg-13.png" alt="SDG 13: Climate Action" loading="lazy"><img src="/img/sdg-17.png" alt="SDG 17: Partnerships for the Goals" loading="lazy"></div></div></div></div></section>`;

export default async function (el) {
  const L = await lookups(); const f = { range: 'year', from: '', to: '', program: '', partner: '', beneficiary: '', ...saved };
  el.innerHTML = `${hero()}${about()}
    <div class="card mt filters"><div class="toolbar" style="margin:0">
      <div><label class="f">Periode waktu</label><div class="seg" id="rg">${RANGES.map(([v, l]) => `<button data-r="${v}">${l}</button>`).join('')}</div></div>
      <div id="cust" style="display:none;gap:8px;align-items:flex-end"><div><label class="f">Dari</label><input type="date" class="in" id="df"></div><div><label class="f">Sampai</label><input type="date" class="in" id="dt"></div></div>
      <div><label class="f">Program</label><select class="in" id="fg"><option value="">Semua program</option>${PROGRAMS.map((p) => `<option>${esc(p)}</option>`).join('')}</select></div>
      <div><label class="f">Mitra</label><select class="in" id="fp"><option value="">Semua mitra</option>${L.partners.map((p) => `<option value="${p.id}">${esc(p.name)}</option>`).join('')}</select></div>
      <div><label class="f">Penerima manfaat</label><select class="in" id="fb"><option value="">Semua penerima</option>${L.beneficiaries.map((p) => `<option value="${p.id}">${esc(p.name)}</option>`).join('')}</select></div>
      <button class="btn ghost" id="reset">Atur ulang</button></div></div>
    <div class="alert info small mt" style="margin-bottom:0">Grafik di bawah masih <b>data ilustrasi (dummy)</b>. Filter akan memengaruhi grafik setelah data transaksi dan program tersedia dan terhubung.</div>
    <div class="grid g2 mt">
      <div class="card"><h3>Tren Makanan Masuk (kg per bulan)</h3><div class="chart-box"><canvas id="c1"></canvas></div></div>
      <div class="card"><h3>Tren Distribusi Makanan (kg per bulan)</h3><div class="chart-box"><canvas id="c2"></canvas></div></div>
      <div class="card"><h3>Perbandingan Masuk vs Keluar (kg)</h3><div class="chart-box"><canvas id="c3"></canvas></div></div>
      <div class="card"><h3>Komposisi Kategori Makanan (kg)</h3><div class="chart-box"><canvas id="c4"></canvas></div></div>
      <div class="card"><h3>Distribusi per Kategori Penerima (kg)</h3><div class="chart-box"><canvas id="c5"></canvas></div></div>
      <div class="card"><h3>Kontribusi Mitra (kg)</h3><div class="chart-box"><canvas id="c6"></canvas></div></div></div>`;
  initCounters(el);
  const $ = (s) => el.querySelector(s);
  const persist = () => { try { sessionStorage.setItem('rp_home', JSON.stringify(f)); } catch { /* */ } };
  const sync = () => { $('#rg').querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.r === f.range)); $('#cust').style.display = f.range === 'custom' ? 'flex' : 'none'; $('#df').value = f.from; $('#dt').value = f.to; $('#fg').value = f.program; $('#fp').value = f.partner; $('#fb').value = f.beneficiary; };
  $('#rg').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; f.range = b.dataset.r; if (f.range === 'custom' && !f.from) f.from = f.to = jakartaNow().date; sync(); persist(); };
  $('#df').onchange = (e) => { f.from = e.target.value; if (f.to && f.to < f.from) f.to = f.from; sync(); persist(); }; $('#dt').onchange = (e) => { f.to = e.target.value; if (f.from && f.to < f.from) f.from = f.to; sync(); persist(); };
  $('#fg').onchange = (e) => { f.program = e.target.value; persist(); }; $('#fp').onchange = (e) => { f.partner = e.target.value; persist(); }; $('#fb').onchange = (e) => { f.beneficiary = e.target.value; persist(); };
  $('#reset').onclick = () => { Object.assign(f, { range: 'year', from: '', to: '', program: '', partner: '', beneficiary: '' }); sync(); persist(); };
  sync();

  destroyCharts();
  const grid = { y: { beginAtZero: true, ticks: { callback: (v) => fmtNum(v) }, grid: { color: '#EEF1EC' } }, x: { grid: { display: false } } };
  const tip = { callbacks: { label: (c) => ` ${c.dataset.label ? c.dataset.label + ': ' : ''}${fmtNum(c.parsed.y ?? c.parsed.x ?? c.parsed)} kg` } };
  chart($('#c1'), { type: 'bar', data: { labels: MONTHS, datasets: [{ label: 'Masuk', data: DUMMY.incoming, backgroundColor: '#2B6B5C', borderRadius: 4 }] }, options: { plugins: { legend: { display: false }, tooltip: tip }, scales: grid } });
  chart($('#c2'), { type: 'line', data: { labels: MONTHS, datasets: [{ label: 'Distribusi', data: DUMMY.distributed, borderColor: '#7FA37A', backgroundColor: 'rgba(127,163,122,.18)', fill: true, tension: .3, pointRadius: 3 }] }, options: { plugins: { legend: { display: false }, tooltip: tip }, scales: grid } });
  chart($('#c3'), { type: 'bar', data: { labels: MONTHS, datasets: [{ label: 'Masuk', data: DUMMY.incoming, backgroundColor: '#2B6B5C', borderRadius: 4 }, { label: 'Keluar', data: DUMMY.distributed, backgroundColor: '#7FA37A', borderRadius: 4 }] }, options: { plugins: { legend: { position: 'bottom' }, tooltip: tip }, scales: grid } });
  chart($('#c4'), { type: 'doughnut', data: { labels: DUMMY.categories.map((x) => x[0]), datasets: [{ data: DUMMY.categories.map((x) => x[1]), backgroundColor: PALETTE, borderWidth: 2, borderColor: '#fff' }] }, options: { cutout: '58%', plugins: { legend: { position: 'right', labels: { boxWidth: 12, font: { size: 11 } } }, tooltip: { callbacks: { label: (c) => ` ${c.label}: ${fmtNum(c.parsed)} kg` } } } } });
  const hbar = (id, rows, color) => chart($(id), { type: 'bar', data: { labels: rows.map((x) => x[0]), datasets: [{ data: rows.map((x) => x[1]), backgroundColor: color, borderRadius: 4 }] }, options: { indexAxis: 'y', plugins: { legend: { display: false }, tooltip: { callbacks: { label: (c) => ` ${fmtNum(c.parsed.x)} kg` } } }, scales: { x: { beginAtZero: true, grid: { color: '#EEF1EC' } }, y: { grid: { display: false } } } } });
  hbar('#c5', DUMMY.beneficiaries, '#7FA37A'); hbar('#c6', DUMMY.partners, '#C9B76D');
}
