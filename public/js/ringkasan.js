import { api, esc } from './core.js';

/* Ringkasan Food Heroes: daftar deskriptif ke bawah; lebar batang latar menyesuaikan jumlah orang (tidak perlu presisi). */
const UNIV = { 'Universitas Lampung': ['unila', 'UNILA'], 'Institut Teknologi Sumatera': ['itera', 'ITERA'], 'Universitas Islam Negeri Raden Intan Lampung': ['uin-ril', 'UIN RIL'], 'Politeknik Negeri Lampung': ['polinela', 'POLINELA'], 'IIB Darmajaya': ['darmajaya', 'IIB DJ'], 'Universitas Teknokrat Indonesia': ['teknokrat', 'UTI'], 'Universitas Malahayati': ['malahayati', 'UNMAL'], 'Universitas Bandar Lampung': ['ubl', 'UBL'], 'Politeknik Kesehatan Tanjung Karang': ['poltekkes', 'POLTEKKES'], 'Universitas Saburai': ['saburai', 'SABURAI'] };
const ini = (s) => s.split(/\s+/).filter((w) => /^[A-Za-z]/.test(w)).slice(0, 3).map((w) => w[0]).join('').toUpperCase() || '?';
/* Logo: taruh berkas /img/univ/<kode>.png; bila belum ada, tampil lencana singkatan */
const logo = (label) => { const u = UNIV[label] || [null, ini(label)]; const badge = `<span class="rk-badge">${esc(u[1])}</span>`; return `<span class="rk-logo">${u[0] ? `<img src="/img/univ/${u[0]}.png" alt="" loading="lazy" onerror="this.replaceWith(Object.assign(document.createElement('span'),{className:'rk-badge',textContent:'${esc(u[1])}'}))">` : badge}</span>`; };
const rows = (items, withLogo) => { const max = Math.max(1, ...items.map((i) => i.n)); return items.map((i) => `<div class="rk-row${i.label === 'Belum diisi' ? ' rk-none' : ''}"><span class="rk-bar" style="width:${Math.max(4, Math.round((i.n / max) * 100))}%"></span>${withLogo && i.label !== 'Belum diisi' ? logo(i.label) : ''}<span class="rk-l">${esc(i.label)}</span><b class="rk-n">${i.n} orang</b></div>`).join(''); };
function gender(items) {
  const L = items.find((i) => i.label === 'Laki-Laki') || { n: 0 }, P = items.find((i) => i.label === 'Perempuan') || { n: 0 }, B = items.find((i) => i.label === 'Belum diisi'); const t = Math.max(1, L.n + P.n);
  return `<div class="rk-gen"><div class="rk-gl" style="flex:${L.n || 0.0001}"><b>${L.n}</b> Laki-Laki</div><div class="rk-gp" style="flex:${P.n || 0.0001}"><b>${P.n}</b> Perempuan</div></div>${B ? `<div class="small muted">${B.n} orang belum mengisi</div>` : ''}<div class="small muted">${Math.round((L.n / t) * 100)}% : ${Math.round((P.n / t) * 100)}%</div>`;
}

export default async function (el) {
  const st = { period: '', jenjang: 'sarjana' };
  el.innerHTML = '<div class="toolbar"><div><label class="f">Kepengurusan</label><select class="in" id="rk-p"><option value="">Semua Kepengurusan</option></select></div><div><label class="f">Pendidikan</label><select class="in" id="rk-j"><option value="sarjana">Diploma dan Sarjana</option><option value="magister">Magister</option></select></div><div class="sp"></div><div class="small muted" id="rk-n"></div></div><div class="rk-grid" id="rk-g"></div>';
  const sel = el.querySelector('#rk-p'), g = el.querySelector('#rk-g');
  const load = async () => {
    const d = await api('/alumni-ringkasan?jenjang=' + st.jenjang + (st.period ? '&period=' + encodeURIComponent(st.period) : ''));
    if (sel.options.length === 1) sel.insertAdjacentHTML('beforeend', d.periods.map((p) => `<option value="${esc(p)}">${esc(p)}</option>`).join(''));
    el.querySelector('#rk-n').textContent = `${d.total} Food Heroes`;
    const sec = (s) => `<section class="card rk-card${s.key === 'gender' ? ' rk-full' : ''}"><h3>${esc(s.title)}</h3>${s.key === 'gender' ? gender(s.items) : `<div class="rk-list">${rows(s.items, s.key === 'univ')}</div>`}</section>`;
    g.innerHTML = d.total ? d.sections.map(sec).join('') : '<div class="card empty"><b>Belum ada data</b></div>';
  };
  sel.onchange = () => { st.period = sel.value; load().catch(() => {}); };
  el.querySelector('#rk-j').onchange = (e) => { st.jenjang = e.target.value; load().catch(() => {}); };
  await load();
}
