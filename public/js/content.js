import { state, esc, icon } from './core.js';

/* Konten bersama untuk landing page: banner capaian (hero) dan kartu Selayang Pandang */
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

