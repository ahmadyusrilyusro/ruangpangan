import { esc, icon, logoSvg, initCounters, setFavicon } from './core.js';
import { hero, about } from './content.js';

const PROGRAMS = [
  ['food', 'Food Rescue', 'Aksi penyelamatan makanan berlebih dari bisnis pangan', 150],
  ['box', 'Food Drive', 'Gerakan penggalangan donasi pangan dari mitra industri makanan', 12],
  ['megaphone', 'Food Creative Campaign', 'Program edukasi peningkatan kepedulian pengelolaan makanan', 4],
  ['leaf', 'Food Back to Nature', 'Inisiatif pengolahan sisa makanan agar kembali ke alam dan bernilai jual', 4],
  ['trend', 'Gleaning', 'Upaya penyelamatan makanan langsung dari hulu', 3],
];
const JOIN = [
  ['briefcase', '01', 'Mitra Donasi Pangan', 'Menjadi mitra berkelanjutan yang rutin menyalurkan makanan berlebih', ['Bisnis pangan: bakery, restoran, hotel, ritel', 'Contoh mitra: Holland Bakery']],
  ['coins', '02', 'Dukungan Program', 'Mendukung kegiatan Ruang Pangan, finansial maupun non-finansial', ['Finansial: sponsor, CSR, pendanaan kegiatan', 'Non-finansial: tempat, logistik, relawan, keahlian']],
  ['megaphone', '03', 'Mitra Publikasi', 'Membantu menyebarkan informasi dan kampanye Ruang Pangan', ['Media partner dan kolaborasi konten', 'Undangan sebagai pembicara atau pengisi acara']],
];
/* Mitra utama (urutan tampil). Untuk menambah mitra: letakkan logo di public/img/mitra/ lalu tambah satu baris di sini. */
const MITRA = [['Badan Pangan Nasional', 'bapanas.png'], ['dinas'], ['pln'], ['IBCSD (Indonesia Business Council for Sustainable Development)', 'ibcsd.png'], ['Food Cycle', 'food-cycle.png'], ['Holland Bakery', 'holland-bakery.png'],
  ['GGF', 'ggf.png'], ['Sunpride', 'sunpride.png'], ['Pepsico', 'pepsico.png'], ["Lay's", 'lays.png'], ['Nestlé', 'nestle.png'], ['Nutrifood', 'nutrifood.png'], ['Yakult', 'yakult.png'], ['Ladas', 'ladas.png'], ['Rokez', 'rokez.png'], ['Superindo', 'superindo.png'], ['Golden Tulip', 'golden-tulip.png'], ['Campaign', 'campaign.png'], ['Lampung Geh', 'lampung-geh.png']];
const mitraItem = ([name, file]) => (name === 'pln'
  ? '<li class="mq-item dinas"><img src="/img/mitra/pln.png" alt="Logo PLN"><div class="dinas-t"><span>Pembangkit Listrik Negara</span><span>Unit Pembangkitan Sebalang</span><span class="p">Provinsi Lampung</span></div></li>'
  : name === 'dinas'
  ? '<li class="mq-item dinas"><img src="/img/mitra/lampung-prov.png" alt="Lambang Provinsi Lampung"><div class="dinas-t"><span>Dinas Ketahanan Pangan</span><span>Tanaman Pangan dan Hortikultura</span><span class="p">Provinsi Lampung</span></div></li>'
  : `<li class="mq-item"><img src="/img/mitra/${file}" alt="${esc(name)}"></li>`);
/* kontak Ruang Pangan */
const MAPS_URL = 'https://maps.app.goo.gl/tsnvufd17X3v1RKb6'; // lokasi Yayasan Harmoni Dampak Lestari Indonesia
const MAPS_EMBED = 'https://www.google.com/maps?q=Yayasan+Harmoni+Dampak+Lestari+Indonesia&output=embed';
const WA_LOGO = '<img class="wa-logo" src="/img/whatsapp.png" alt="" width="24" height="24">';
const CP = { nama: 'Devi Permatasari', jabatan: 'Vice President Public Relation Ruang Pangan', tampil: '0853-6996-5896', wa: '6285369965896' };
const KONTAK = [
  ['mail', 'mail', 'Email', 'ruangpangan@gmail.com', 'mailto:ruangpangan@gmail.com'],
  ['instagram', 'instagram', 'Instagram', '@ruangpangan.id', 'https://www.instagram.com/ruangpangan.id'],
  ['tiktok', 'tiktok', 'TikTok', '@ruangpangan', 'https://www.tiktok.com/@ruangpangan'],
  ['linkedin', 'linkedin', 'LinkedIn', 'Yayasan Harmoni Dampak Lestari Indonesia', 'https://www.linkedin.com/company/83349991'],
];
const label = (t) => `<div class="lp-k">${esc(t)}</div>`;

export async function landing(app, { onLogin }) {
  const d = await fetch('/api/public/landing').then((r) => (r.ok ? r.json() : null)).catch(() => null);
  const h = d?.hist || {}; const partners = d?.partners || [];
  document.title = 'Ruang Pangan – Bertumbuh dan Berdampak'; setFavicon('/favicon.png');
  const chips = partners.length ? partners.map((p) => `<div class="lp-chip" title="${esc(p.name)}">${p.logo_url ? `<img src="${esc(p.logo_url)}" alt="${esc(p.name)}" loading="lazy" referrerpolicy="no-referrer">` : ''}<span>${esc(p.name)}</span></div>`).join('') : '';
  app.innerHTML = `<div class="lp">
    <header class="lp-nav"><div class="lp-nav-in"><a class="lp-brand" href="/" data-top aria-label="Ruang Pangan">${logoSvg(44)}</a>
      <nav class="lp-links" aria-label="Menu utama"><a href="#selayang" data-go="selayang">Selayang Pandang</a><a href="#program" data-go="program">Program</a><a href="#jadi-mitra" data-go="jadi-mitra">Menjadi Mitra</a><a href="#publikasi" data-go="publikasi">Publikasi dan Penelitian</a><a href="#donasi" data-go="donasi">Berdampak untuk Sesama</a><a href="#hubungi" data-go="hubungi">Hubungi Kami</a></nav>
      <a class="btn lp-login" href="/login" data-login>Login</a></div></header>

    <section id="dampak" class="lp-sec lp-first"><div class="lp-w"><div class="lp-lead"><h1><span>Ruang Pangan</span><span class="lp-h1b">Yayasan Harmoni Dampak Lestari Indonesia</span></h1></div>${hero(h)}</div></section>

    <section id="selayang" class="lp-sec"><div class="lp-w">${about()}</div></section>

    <section id="program" class="lp-sec alt"><div class="lp-w">${label('Program Ruang Pangan')}<h2>Rencana Ruang Pangan dalam Satu Tahun Kedepan</h2>
      <div class="lp-progs">${PROGRAMS.map(([ic, t, dsc, n]) => `<article class="lp-prog"><div class="lp-ico">${icon(ic)}</div><h3>${esc(t)}</h3><p>${esc(dsc)}</p><div class="lp-num">${n}</div><div class="lp-numl">Kegiatan<br>dalam setahun</div><div class="lp-bar"></div></article>`).join('')}</div></div></section>

    <section id="jadi-mitra" class="lp-sec alt"><div class="lp-w">${label('Menjadi Mitra')}<h2>Mari Menjadi Bagian Dampak Bersama</h2><p class="lp-sub">Dalam meneruskan dampak berkelanjutan, Ruang Pangan membutuhkan dukungan demi manfaat yang lebih luas:</p>
      <div class="lp-mitra"><div class="lp-mnum"><div class="lp-bignum">${esc(h.hist_partners || '')}</div><div class="lp-bigl">mitra kolaborasi</div></div>
        <div class="lp-mtext"><p>Ruang Pangan bekerja sama dengan bisnis pangan seperti bakery, restoran, hotel, dan ritel untuk menyalurkan makanan berlebih secara rutin kepada penerima manfaat, contohnya Holland Bakery.</p>${chips ? `<div class="lp-chips">${chips}</div>` : ''}</div></div>
      <div class="lp-join">${JOIN.map(([ic, no, t, dsc, li]) => `<article class="lp-card"><div class="lp-cardtop"><span class="lp-ico">${icon(ic)}</span><span class="lp-no">${no}</span></div><h3>${esc(t)}</h3><p>${esc(dsc)}</p><div class="lp-bar"></div><ul>${li.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></article>`).join('')}</div>
      <div class="lp-wa"><p>Tertarik berkolaborasi atau punya pertanyaan? Hubungi kami langsung.</p><button class="btn lp-wabtn" type="button" id="wa-open">${WA_LOGO} Hubungi melalui WhatsApp</button></div></div></section>

    <section id="mitra-utama" class="lp-sec"><div class="lp-w"><div class="lp-mqhead"><div><h2>Mitra Utama Ruang Pangan</h2></div></div></div>
      <div class="mq-wrap"><button class="mq-btn prev" id="mq-prev" type="button" aria-label="Lihat logo sebelumnya">${icon('chevleft')}</button><button class="mq-btn next" id="mq-next" type="button" aria-label="Percepat pergerakan logo">${icon('chevright')}</button>
      <div class="mq" id="mq" aria-label="Logo mitra utama Ruang Pangan"><div class="mq-track"><ul class="mq-list" id="mq-list">${MITRA.map(mitraItem).join('')}</ul></div></div></div></section>

    <section id="publikasi" class="lp-sec alt"><div class="lp-w">${label('Publikasi dan Penelitian')}<h2>Berbagi pengetahuan untuk dampak yang lebih luas</h2>
      <div class="lp-pub"><article class="lp-card"><div class="lp-cardtop"><span class="lp-ico">${icon('file')}</span><span class="lp-tag">Terbuka untuk kolaborasi</span></div><h3>Publikasi</h3><p>Liputan media, artikel, dan konten kampanye tentang gerakan Ruang Pangan akan dikumpulkan di sini.</p><div class="lp-bar"></div></article>
        <article class="lp-card"><div class="lp-cardtop"><span class="lp-ico">${icon('trend')}</span><span class="lp-tag">Terbuka untuk kolaborasi</span></div><h3>Penelitian</h3><p>Ruang Pangan terbuka bekerja sama dengan akademisi dan lembaga riset untuk mengkaji pengelolaan sampah makanan dan distribusi pangan di Lampung.</p><div class="lp-bar"></div></article></div></div></section>

    <section id="donasi" class="lp-sec"><div class="lp-w">${label('Berdampak untuk Sesama')}
      <div class="lp-don"><div class="lp-dtext"><div class="lp-dk">Donasi Langsung</div><h2>Setiap rupiah membantu menyelamatkan lebih banyak makanan</h2><p>Donasi disalurkan untuk operasional penyelamatan dan distribusi pangan.</p></div>
        <div class="lp-dcard"><div class="lp-kb">Kitabisa</div><p>Galang dana daring melalui halaman kampanye kami di Kitabisa.</p><a class="btn" href="https://kitabisa.com/campaign/berdampakuntuksesama" target="_blank" rel="noopener noreferrer">Donasi lewat Kitabisa ${icon('external')}</a><div class="lp-url">kitabisa.com/campaign/berdampakuntuksesama</div></div>
        <div class="lp-dcard qr"><img src="/img/qris-ruang-pangan.png" alt="QRIS Ruang Pangan" width="190" height="190"><div><div class="lp-qt">QRIS</div><b>Ruang Pangan</b><p>Scan untuk donasi</p></div></div></div></div></section>

    <section id="hubungi" class="lp-sec alt"><div class="lp-w">${label('Hubungi Kami')}<h2>Kunjungi dan hubungi Ruang Pangan</h2>
      <div class="lp-contact"><div class="lp-map"><iframe title="Lokasi Ruang Pangan di Google Maps" src="${MAPS_EMBED}" loading="lazy" referrerpolicy="no-referrer-when-downgrade" allowfullscreen></iframe><a class="lp-maplink" href="${MAPS_URL}" target="_blank" rel="noopener noreferrer">Buka di Google Maps ${icon('external')}</a></div>
        <div class="lp-cl"><ul class="lp-clist">${KONTAK.map(([cls, ic, nm, val, href]) => `<li><a class="lp-citem" href="${href}" ${href.startsWith('http') ? 'target="_blank" rel="noopener noreferrer"' : ''}><span class="lp-cic ${cls}">${icon(ic)}</span><span class="lp-ctx"><span>${esc(nm)}</span><b>${esc(val)}</b></span><span class="lp-cgo">${icon('chevright')}</span></a></li>`).join('')}</ul></div></div></div></section>

    <footer class="lp-foot"><div class="lp-w lp-foot-in"><div class="lp-fb">${logoSvg(44)}<div><div>Ruang Pangan Lampung</div><b>Yayasan Harmoni Dampak Lestari Indonesia</b></div></div><div class="lp-ft">Bertumbuh dan Berdampak</div></div></footer></div>`;

  initCounters(app);
  { // marquee mitra: digerakkan lewat JS agar bisa mundur (tombol kiri) dan dipercepat (tombol kanan)
    const list = app.querySelector('#mq-list'); const track = list.parentNode; const mq = app.querySelector('#mq');
    const clone = list.cloneNode(true); clone.removeAttribute('id'); clone.setAttribute('aria-hidden', 'true'); track.appendChild(clone);
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) { app.querySelectorAll('.mq-btn').forEach((b) => (b.hidden = true)); return; }
    const BASE = 50, BACK = 340; // px per detik; jarak mundur per klik
    let x = 0, W = list.getBoundingClientRect().width, boost = 1, back = 0, hover = false, visible = true, last = performance.now();
    new ResizeObserver(() => { W = list.getBoundingClientRect().width; }).observe(list);
    new IntersectionObserver((e) => { visible = e[0].isIntersecting; }, { threshold: 0 }).observe(mq);
    mq.addEventListener('mouseenter', () => { hover = true; }); mq.addEventListener('mouseleave', () => { hover = false; }); // tombol berada di luar .mq: menyorot tombol tidak menjeda
    app.querySelector('#mq-prev').addEventListener('click', () => { back = Math.min(back + BACK, BACK * 4); });
    app.querySelector('#mq-next').addEventListener('click', () => { boost = Math.min(boost + 7, 20); });
    const tick = (t) => {
      const dt = Math.min(0.05, (t - last) / 1000); last = t;
      if (!app.contains(mq)) return; // halaman sudah diganti (mis. menuju login)
      if (visible) {
        if (!hover) x -= BASE * boost * dt;
        boost = 1 + (boost - 1) * Math.exp(-dt * 1.8); if (boost < 1.02) boost = 1;
        if (back > 0.5) { const step = back * Math.min(1, dt * 8); x += step; back -= step; }
        if (W > 0) { while (x <= -W) x += W; while (x > 0) x -= W; }
        track.style.transform = `translate3d(${x.toFixed(2)}px,0,0)`;
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }
  { // kartu kontak WhatsApp (modal)
    const open = () => {
      const o = document.createElement('div'); o.className = 'lp-modal'; o.setAttribute('role', 'dialog'); o.setAttribute('aria-modal', 'true'); o.setAttribute('aria-label', 'Kontak WhatsApp');
      o.innerHTML = `<div class="lp-mcard"><button class="lp-mx" type="button" aria-label="Tutup">${icon('x')}</button><div class="lp-mwa"><img src="/img/whatsapp.png" alt="WhatsApp" width="72" height="72"></div><div class="lp-mk">Kontak WhatsApp</div><h3>${esc(CP.nama)}</h3><div class="lp-mj">${esc(CP.jabatan)}</div>
        <div class="lp-mnr"><span>Nomor WhatsApp</span><b>${esc(CP.tampil)}</b></div><a class="btn lp-mgo" href="https://wa.me/${CP.wa}?text=${encodeURIComponent('Halo Kak Devi, saya tertarik menjadi mitra Ruang Pangan.')}" target="_blank" rel="noopener noreferrer">${WA_LOGO} Chat sekarang</a></div>`;
      const close = () => { o.remove(); document.removeEventListener('keydown', esc_); btn?.focus(); };
      const esc_ = (e) => { if (e.key === 'Escape') close(); };
      o.addEventListener('click', (e) => { if (e.target === o || e.target.closest('.lp-mx')) close(); });
      document.addEventListener('keydown', esc_); document.body.appendChild(o); o.querySelector('.lp-mx').focus();
    };
    const btn = app.querySelector('#wa-open'); btn?.addEventListener('click', open);
  }
  const go = (id) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  app.querySelector('.lp').addEventListener('click', (e) => {
    const g = e.target.closest('[data-go]'); if (g) { e.preventDefault(); go(g.dataset.go); return; }
    if (e.target.closest('[data-top]')) { e.preventDefault(); window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
    const l = e.target.closest('[data-login]'); if (l) { e.preventDefault(); onLogin(); }
  });
}
