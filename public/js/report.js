import { esc, toast, rkLogo, initCounters } from './core.js';

/* Individual Report (IQR/IAR) · TAMPILAN SAJA. Data di bawah adalah contoh (mock) dengan bentuk yang sama seperti rencana API;
   rumus: skala = clamp(mentah ÷ acuan × 100, 0, 100); IQR = Σ bobot × skala; IAR = rata-rata IQR kuartal yang sudah ditutup. */
const P = [
  ['I', 'Innovative', '💡', '#C9B76D'], ['M', 'Memory', '📸', '#D98C5F'], ['P', 'Passionate', '🔥', '#C65B52'], ['A', 'Active', '⚡', '#D69A42'],
  ['C', 'Collaborative', '🤝', '#5C8F82'], ['T', 'Thriving', '🌱', '#7FA37A'], ['S', 'Social Oriented', '🍞', '#2B6B5C'],
];
const MOCK = {
  orang: { nama: 'Nadia Putri Rahma', no: 'RP-2026-0142', posisi: 'Team Member', dept: 'Social Impact', tim: 'Tim Food Rescue', periode: 'Aksanara 2026/2027' },
  bobot: { I: 10, M: 15, P: 20, A: 0, C: 15, T: 10, S: 30 }, acuan: { I: 8, M: 21, P: 34, A: 1, C: 13, T: 21, S: 55 },
  kuartal: {
    '2026-Q4': { mentah: { I: 5, M: 21, P: 21, A: 0, C: 5, T: 3, S: 34 }, tutup: true, rank: [7, 52], rankDept: [2, 5], rankTim: [1, 8], kg: 86, project: 4, mitra: 2, penerima: 120 },
    '2027-Q1': { mentah: { I: 8, M: 21, P: 21, A: 0, C: 8, T: 8, S: 34 }, tutup: true, rank: [4, 55], rankDept: [1, 5], rankTim: [1, 8], kg: 112, project: 5, mitra: 3, penerima: 156 },
    '2027-Q2': { mentah: { I: 5, M: 13, P: 34, A: 0, C: 8, T: 5, S: 34 }, tutup: true, rank: [6, 55], rankDept: [2, 5], rankTim: [1, 8], kg: 97, project: 4, mitra: 1, penerima: 134 },
    '2027-Q3': { mentah: { I: 3, M: 8, P: 13, A: 0, C: 5, T: 3, S: 21 }, tutup: false, rank: [12, 55], rankDept: [3, 5], rankTim: [2, 8], kg: 41, project: 2, mitra: 1, penerima: 58 },
  },
  dipertahankan: [['Relawan Food Rescue', '+34', 'hadir 6 kali'], ['Dokumentasi kegiatan', '+21', '7 laporan'], ['Konfirmasi tepat waktu', '+13', '9 kegiatan']],
  ditingkatkan: [['Koordinator kegiatan', '0', 'belum pernah memimpin'], ['Kemitraan baru', '+3', 'baru 1 mitra'], ['Hadir tanpa penugasan', '+2', 'bisa lebih sering']],
  dihindari: [['Terlambat hadir', '3×', '−3'], ['Tidak konfirmasi kegiatan', '1×', '−2']],
  aktivitas: [['✅', 'Hadir', '18'], ['⏰', 'Tepat waktu', '15'], ['🐌', 'Terlambat', '3'], ['🚫', 'Tidak hadir', '2'], ['🎪', 'Kepanitiaan', '3'], ['🏠', 'Piket sekret', '4'], ['🥁', 'Bondong', '2'], ['💰', 'Uang kas', 'Lunas']],
  atasan: { dari: 'Rizky Pratama, VP Social Impact', isi: 'Nadia konsisten hadir di Food Rescue dan rapi sekali soal dokumentasi. Triwulan depan coba ambil peran koordinator satu kegiatan ya, kami yakin kamu siap!' },
  yayasan: { dari: 'Perwakilan Yayasan', isi: 'Terima kasih sudah ikut menjaga pangan tetap sampai ke piring. Pertahankan semangatnya dan terus ajak teman-teman baru.' },
};
const FK = { co2: 2.483, rp: 136990, porsi: 0.25 }; // contoh: faktor dari Pengaturan, 1 porsi = 0,25 kg
const nid = (n) => new Intl.NumberFormat('id-ID').format(Math.round(n));
const dampak = (qs) => { const t = qs.reduce((a, q) => { const k = MOCK.kuartal[q]; a.project += k.project; a.mitra += k.mitra; a.penerima += k.penerima; a.kg += k.kg; return a; }, { project: 0, mitra: 0, penerima: 0, kg: 0 }); return { ...t, porsi: t.kg / FK.porsi, co2: t.kg * FK.co2, rp: t.kg * FK.rp }; };
const f1 = (n) => (Math.round(n * 10) / 10).toFixed(1).replace('.', ',');
const f2 = (n) => (Math.round(n * 100) / 100).toFixed(2).replace('.', ',');
const hitung = (q) => {
  const per = P.map(([k, nama, em, wr]) => { const m = MOCK.kuartal[q].mentah[k], sk = Math.max(0, Math.min(100, (m / MOCK.acuan[k]) * 100)), b = MOCK.bobot[k]; return { k, nama, em, wr, m, sk, b, kon: (b / 100) * sk }; });
  return { per, iqr: per.reduce((s, x) => s + x.kon, 0) };
};
const LEVEL = [[85, '🧺', 'Panen Raya', 'Lumbungmu penuh. Terima kasih sudah jadi andalan Ruang Pangan!'], [70, '🍎', 'Berbuah', 'Kerja kerasmu mulai terasa manisnya. Tinggal sedikit lagi menuju panen raya.'], [55, '🌿', 'Tumbuh Subur', 'Pertumbuhanmu mantap. Terus disiram, terus dirawat!'], [40, '🌱', 'Tunas', 'Tunasmu sudah muncul. Yuk lebih sering turun ke lapangan.'], [0, '🫘', 'Benih', 'Setiap panen bermula dari benih. Mulai dari langkah kecil ya!']];
const level = (v) => LEVEL.find(([min]) => v >= min);
const qLabel = (id) => id.replace('-', ' ');

function radar(per) {
  const R = 92, C = 120, act = per, n = act.length, pt = (i, r) => { const a = -Math.PI / 2 + (i * 2 * Math.PI) / n; return [C + r * Math.cos(a), C + r * Math.sin(a)]; };
  const ring = [25, 50, 75, 100].map((v) => `<polygon points="${act.map((_, i) => pt(i, (R * v) / 100).join(',')).join(' ')}" fill="none" stroke="#dfe6e0" stroke-width="1"/>`).join('');
  const axes = act.map((_, i) => `<line x1="${C}" y1="${C}" x2="${pt(i, R)[0]}" y2="${pt(i, R)[1]}" stroke="#e5e9e3"/>`).join('');
  const poly = act.map((x, i) => pt(i, (R * x.sk) / 100).join(',')).join(' ');
  const dots = act.map((x, i) => { const [px, py] = pt(i, (R * x.sk) / 100); return `<circle cx="${px}" cy="${py}" r="4.5" fill="${x.wr}" stroke="#fff" stroke-width="2"/>`; }).join('');
  const lab = act.map((x, i) => { const [px, py] = pt(i, R + 15); return `<text x="${px}" y="${py + 4}" text-anchor="middle" font-size="12" font-weight="700" fill="#2B6B5C">${x.k}</text>`; }).join('');
  return `<svg viewBox="0 0 240 240" class="rr-radar" role="img" aria-label="Bagan radar tujuh perspective">${ring}${axes}<polygon class="rr-rpoly" points="${poly}" fill="rgba(43,107,92,.22)" stroke="#2B6B5C" stroke-width="2.5" stroke-linejoin="round"/>${dots}${lab}</svg>`;
}
function ringSvg(v) { const r = 54, c = 2 * Math.PI * r; return `<svg viewBox="0 0 130 130" class="rr-ring"><circle cx="65" cy="65" r="${r}" fill="none" stroke="rgba(255,255,255,.2)" stroke-width="11"/><circle class="rr-arc" cx="65" cy="65" r="${r}" fill="none" stroke="#F6E9A8" stroke-width="11" stroke-linecap="round" stroke-dasharray="${c}" stroke-dashoffset="${c}" data-to="${c * (1 - v / 100)}" transform="rotate(-90 65 65)"/></svg>`; }

function trend(qs, aktif) {
  const items = qs.map((q) => { const t = MOCK.kuartal[q].tutup; const h = hitung(q).iqr; return { q, t, h }; });
  return `<div class="rr-trend">${items.map((x) => `<div class="rr-tcol${x.q === aktif ? ' on' : ''}${x.t ? '' : ' draft'}"><div class="rr-tval">${x.t ? f2(x.h) : '…'}</div><div class="rr-tbar"><i style="--h:${x.t ? x.h : Math.min(x.h, 100)}%"></i><span class="rr-tem">${x.t ? level(x.h)[1] : '⏳'}</span></div><div class="rr-tq">${esc(qLabel(x.q))}</div><div class="rr-ts">${x.t ? 'ditutup' : 'sementara'}</div></div>`).join('')}</div>`;
}

export default async function (el) {
  const qs = Object.keys(MOCK.kuartal), tutup = qs.filter((q) => MOCK.kuartal[q].tutup);
  const st = { mode: 'IQR', q: qs[0] };
  el.innerHTML = `<div class="rr-demo">🧪 <b>Contoh tampilan.</b> Data di halaman ini masih data contoh; perhitungan, catatan, dan unduh PDF akan dihubungkan setelah rancangan disetujui.</div>
    <div class="toolbar rr-tools"><div class="rr-seg" id="rr-mode"><button data-m="IQR" class="on">IQR · Kuartalan</button><button data-m="IAR">IAR · Tahunan</button></div>
      <select class="in" id="rr-q" aria-label="Kuartal">${qs.map((q) => `<option value="${q}">Kuartal ${esc(qLabel(q))}${MOCK.kuartal[q].tutup ? '' : ' (sementara)'}</option>`).join('')}</select>
      <button class="btn rr-pdf" id="rr-pdf">⬇ Unduh PDF</button></div>
    <div id="rr-body"></div>`;
  const body = el.querySelector('#rr-body');
  const draw = () => {
    const o = MOCK.orang, annual = st.mode === 'IAR', cur = MOCK.kuartal[st.q];
    const iar = tutup.reduce((s, q) => s + hitung(q).iqr, 0) / tutup.length;
    const hs = tutup.map(hitung), h = annual ? { iqr: iar, per: hs[0].per.map((x, i) => { const r = (f) => hs.reduce((t, y) => t + y.per[i][f], 0) / hs.length; return { ...x, m: r('m'), sk: r('sk'), kon: r('kon') }; }) } : hitung(st.q);
    const skor = annual ? iar : h.iqr, lv = level(skor), sementara = annual ? tutup.length < 4 : !cur.tutup;
    const aktif = h.per.filter((x) => x.b > 0), sorted = [...aktif].sort((a, b) => b.sk - a.sk), top = sorted.slice(0, 2), low = sorted.slice(-2).reverse();
    const jars = h.per.map((x, i) => `<div class="rr-jar${x.b ? '' : ' off'}" style="--c:${x.wr};--d:${i * 90}ms" title="${esc(x.nama)}">
        <div class="rr-jt">${x.b ? f1(x.sk) : '–'}</div><div class="rr-lid"></div><div class="rr-glass"><div class="rr-fill" data-h="${x.b ? x.sk : 0}"></div><span class="rr-jem">${x.em}</span></div>
        <b class="rr-jk">${x.k}</b><span class="rr-jn">${esc(x.nama)}</span><span class="rr-jb">${x.b ? `bobot ${x.b}% → <b>${f2(x.kon)}</b>` : 'belum dihitung'}</span></div>`).join('');
    body.innerHTML = `
    <section class="rr-hero"><div class="rr-hbg" aria-hidden="true">🌾🥬🍅🥕🌽🍞</div>
      <div class="rr-hl"><div class="rr-brand">${rkLogo(34)}<span>Rapor Panen Ruang Pangan</span></div>
        <h2 class="rr-name">${esc(o.nama)}</h2><div class="rr-meta"><span>ID ${esc(o.no)}</span><span>${esc(o.posisi)}</span><span>${esc(o.dept)}</span><span>${esc(o.tim)}</span></div>
        <div class="rr-per">${annual ? `Tahun kepengurusan ${esc(o.periode)}` : `Kuartal ${esc(qLabel(st.q))} · ${esc(o.periode)}`}${sementara ? ' <em class="rr-tag">Sementara</em>' : ''}</div>
        <div class="rr-chips"><span>🏅 Peringkat <b>#${cur.rank[0]}</b> dari ${cur.rank[1]}</span><span>🏢 Departemen <b>#${cur.rankDept[0]}</b>/${cur.rankDept[1]}</span><span>👥 Tim <b>#${cur.rankTim[0]}</b>/${cur.rankTim[1]}</span></div></div>
      <div class="rr-hr"><div class="rr-ringw">${ringSvg(skor)}<div class="rr-ringc"><small>${annual ? 'IAR' : 'IQR'}</small><b>${f2(skor)}</b><small>dari 100</small></div></div>
        <div class="rr-lvl"><span class="rr-lem">${lv[1]}</span><div><b>${lv[2]}</b><small>${esc(lv[3])}</small></div></div></div></section>

    ${(() => { const d = dampak(annual ? tutup : [st.q]), T = (e, n, u, l, c, pre = '') => `<div class="rr-dt" style="--c:${c}"><span class="rr-de">${e}</span><div class="rr-dn">${pre ? `<small>${pre}</small>` : ''}<b class="count" data-count="${nid(n)}">${nid(n)}</b>${u ? `<small>${u}</small>` : ''}</div><div class="rr-dl">${l}</div></div>`; return `<section class="rr-dampak"><div class="rr-dh"><h3>👣 Jejak Dampak</h3><p class="small">${annual ? 'Sepanjang tahun kepengurusan' : 'Selama kuartal ini'}, kamu ikut menghadirkan:</p></div><div class="rr-dg">
      ${T('🍞', d.project, 'project', 'Project diikuti', '#2B6B5C')}${T('🤝', d.mitra, 'mitra', 'Partnership dijalin', '#5C8F82')}${T('🍱', d.porsi, 'porsi', 'Porsi diselamatkan', '#D98C5F')}${T('🧑‍🤝‍🧑', d.penerima, 'orang', 'Penerima manfaat', '#C9B76D')}
      ${T('⚖️', d.kg, 'kg', 'Berat donasi pangan', '#7FA37A')}${T('🌍', d.co2, 'kg CO₂e', `Emisi dicegah · setara ± ${nid(d.co2 / 21)} pohon/tahun`, '#3E8E7E')}${T('💰', d.rp, '', 'Nilai pangan diselamatkan', '#B8923A', 'Rp')}</div>
      <p class="rr-dn2">Hitungan kontribusi dari kegiatan yang kamu hadiri; emisi dan rupiah memakai faktor konversi Ruang Pangan (estimasi).</p></section>`; })()}
    ${annual ? `<section class="card rr-sec"><h3>🌤️ Pertumbuhan sepanjang tahun</h3><p class="small muted">IAR = rata-rata IQR kuartal yang sudah ditutup (${tutup.length} dari 4): ${tutup.map((q) => f2(hitung(q).iqr)).join(' + ')} ÷ ${tutup.length} = <b>${f2(iar)}</b>.</p>${trend(qs, '')}</section>` : ''}
    <section class="card rr-sec"><h3>🫙 Toples panen per perspective</h3><p class="small muted">Makin penuh toples, makin tinggi skor 0–100 (dibanding skor acuan). Skor akhir = jumlah bobot × skor tiap toples.</p>
      <div class="rr-jars">${jars}</div>
      <div class="rr-sum"><span>Σ kontribusi</span><b>${f2(h.iqr)}</b></div></section>
    <div class="rr-two"><section class="card rr-sec"><h3>🕸️ Peta kekuatan</h3>${radar(h.per)}</section>
      <section class="card rr-sec"><h3>📋 Rincian skor</h3><div class="table-wrap"><table class="t rr-t"><thead><tr><th>Perspective</th><th class="num">Mentah</th><th class="num">Skor 0–100</th><th class="num">Bobot</th><th class="num">Kontribusi</th></tr></thead><tbody>${h.per.map((x) => `<tr class="${x.b ? '' : 'muted'}"><td><b style="color:${x.wr}">${x.k}</b> ${esc(x.nama)}</td><td class="num">${x.b ? f1(x.m) : '–'}</td><td class="num">${x.b ? f1(x.sk) : '–'}</td><td class="num">${x.b}%</td><td class="num"><b>${x.b ? f2(x.kon) : '–'}</b></td></tr>`).join('')}</tbody><tfoot><tr><td colspan="3"><b>Total</b></td><td class="num"><b>100%</b></td><td class="num"><b>${f2(h.iqr)}</b></td></tr></tfoot></table></div></section></div>
    <div class="rr-three">
      <section class="rr-box keep"><h3>🌳 Terus Dirawat</h3><small>Yang sudah subur, pertahankan!</small>${top.map((x) => `<div class="rr-it"><span>${x.em}</span><div><b>${esc(x.nama)}</b><small>skor ${f1(x.sk)}</small></div></div>`).join('')}<hr>${MOCK.dipertahankan.map(([a, p, k]) => `<div class="rr-var"><span>${esc(a)}<small>${esc(k)}</small></span><b>${esc(p)}</b></div>`).join('')}</section>
      <section class="rr-box grow"><h3>💧 Perlu Disiram</h3><small>Ladang yang masih haus perhatian.</small>${low.map((x) => `<div class="rr-it"><span>${x.em}</span><div><b>${esc(x.nama)}</b><small>skor ${f1(x.sk)}</small></div></div>`).join('')}<hr>${MOCK.ditingkatkan.map(([a, p, k]) => `<div class="rr-var"><span>${esc(a)}<small>${esc(k)}</small></span><b>${esc(p)}</b></div>`).join('')}</section>
      <section class="rr-box bug"><h3>🐛 Awas Hama</h3><small>Variabel pengurang poin.</small>${MOCK.dihindari.map(([a, n, p]) => `<div class="rr-var"><span>${esc(a)}<small>${esc(n)} kejadian</small></span><b class="neg">${esc(p)}</b></div>`).join('')}<div class="rr-var tot"><span>Total pengurang</span><b class="neg">−5</b></div><p class="small muted" style="margin:10px 0 0">Hama bisa diusir: hadir tepat waktu dan konfirmasi sebelum kegiatan. 💪</p></section></div>
    <section class="card rr-sec"><h3>🧑‍🌾 Jejak aktivitas</h3><div class="rr-act">${MOCK.aktivitas.map(([e, l, v]) => `<div><span>${e}</span><b>${esc(v)}</b><small>${esc(l)}</small></div>`).join('')}</div></section>
    <div class="rr-two"><section class="rr-note a"><div class="rr-pin">📌</div><h3>Catatan Atasan</h3><p>“${esc(MOCK.atasan.isi)}”</p><small>— ${esc(MOCK.atasan.dari)}</small></section>
      <section class="rr-note b"><div class="rr-pin">📌</div><h3>Catatan Yayasan</h3><p>“${esc(MOCK.yayasan.isi)}”</p><small>— ${esc(MOCK.yayasan.dari)}</small></section></div>
    ${annual ? '' : `<section class="card rr-sec"><h3>🌤️ Pertumbuhan antar kuartal</h3>${trend(qs, st.q)}</section>`}
    <p class="rr-foot">Dibuat dengan 💚 oleh Rangkulan · Ruang Pangan · Yayasan Harmoni Dampak Lestari Indonesia</p>`;
    initCounters(body, { duration: 1400 });
    requestAnimationFrame(() => requestAnimationFrame(() => { body.querySelectorAll('.rr-fill').forEach((f) => { f.style.height = f.dataset.h + '%'; }); body.querySelectorAll('.rr-arc').forEach((a) => { a.style.strokeDashoffset = a.dataset.to; }); body.querySelectorAll('.rr-tbar i').forEach((i) => i.classList.add('go')); }));
  };
  el.querySelector('#rr-mode').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; st.mode = b.dataset.m; el.querySelectorAll('#rr-mode button').forEach((x) => x.classList.toggle('on', x === b)); el.querySelector('#rr-q').style.display = st.mode === 'IAR' ? 'none' : ''; draw(); };
  el.querySelector('#rr-q').onchange = (e) => { st.q = e.target.value; draw(); };
  el.querySelector('#rr-pdf').onclick = () => toast('Unduh PDF akan aktif setelah rancangan disetujui.', 'warn');
  draw();
}
