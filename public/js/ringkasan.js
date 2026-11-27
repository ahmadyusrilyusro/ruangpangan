import { api, esc } from './core.js';

/* Ringkasan Food Heroes: tiga bagian (Identitas, Pendidikan, Pekerjaan). Daftar ke bawah; lebar batang latar menyesuaikan jumlah orang. */
const UNIV = { 'Universitas Lampung': ['unila', 'UNILA'], 'Institut Teknologi Sumatera': ['itera', 'ITERA'], 'Universitas Islam Negeri Raden Intan Lampung': ['uin-ril', 'UIN RIL'], 'Politeknik Negeri Lampung': ['polinela', 'POLINELA'], 'IIB Darmajaya': ['darmajaya', 'IIB DJ'], 'Universitas Teknokrat Indonesia': ['teknokrat', 'UTI'], 'Universitas Malahayati': ['malahayati', 'UNMAL'], 'Universitas Bandar Lampung': ['ubl', 'UBL'], 'Politeknik Kesehatan Tanjung Karang': ['poltekkes', 'POLTEKKES'], 'Universitas Saburai': ['saburai', 'SABURAI'], 'Institut Pertanian Bogor': ['ipb', 'IPB'] };
const ini = (s) => s.split(/\s+/).filter((w) => /^[A-Za-z]/.test(w)).slice(0, 3).map((w) => w[0]).join('').toUpperCase() || '?';
/* Logo: berkas /img/univ/<kode>.png; bila belum ada, tampil lencana singkatan (kotak putih yang sama) */
const logo = (label) => { const u = UNIV[label] || (/pertanian bogor|^ipb$/i.test(label) ? ['ipb', 'IPB'] : [null, ini(label)]); const b = `<span class="rk-badge">${esc(u[1])}</span>`; return `<span class="rk-logo">${u[0] ? `<img src="/img/univ/${u[0]}.png" alt="" loading="lazy" onerror="this.replaceWith(Object.assign(document.createElement('span'),{className:'rk-badge',textContent:'${esc(u[1])}'}))">` : b}</span>`; };

/* Ikon garis putih (24x24) di dalam lingkaran berwarna */
const C = (x, y, r) => `<circle cx="${x}" cy="${y}" r="${r}"/>`;
const IC = {
  'Laki-Laki': `${C(10, 14, 5)}<path d="M14 10l7-7M15 3h6v6"/>`, Perempuan: `${C(12, 9, 5)}<path d="M12 14v8M9 18h6"/>`,
  Islam: '<path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5z"/>', 'Kristen Protestan': '<path d="M12 3v18M6 9h12"/>', Katolik: `<path d="M12 2v20M5 8h14"/>${C(12, 8, 2.5)}`,
  Hindu: '<text x="12" y="18" text-anchor="middle" font-size="16" fill="#fff" stroke="none">ॐ</text>', Buddha: `${C(12, 12, 8)}${C(12, 12, 2)}<path d="M12 4v16M4 12h16M6.3 6.3l11.4 11.4M17.7 6.3L6.3 17.7"/>`, Konghucu: `${C(12, 12, 9)}<path d="M12 3a4.5 4.5 0 0 1 0 9 4.5 4.5 0 0 0 0 9"/>${C(12, 7.5, 1)}`,
  Membaca: '<path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2zM22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/>', Menulis: '<path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
  Memasak: '<path d="M4 11h16v3a6 6 0 0 1-6 6h-4a6 6 0 0 1-6-6zM9 4v3M12 3v4M15 4v3"/>', Fotografi: `<path d="M4 8h3l2-3h6l2 3h3v11H4z"/>${C(12, 13.5, 3.5)}`, Videografi: '<rect x="2" y="6" width="13" height="12" rx="2"/><path d="M15 10l7-4v12l-7-4"/>',
  'Desain Grafis': `<path d="M12 3a9 9 0 1 0 0 18c1.5 0 2-1 1.5-2s0-2 1.5-2h2a4 4 0 0 0 4-4c0-5-4-10-9-10z"/>${C(7.5, 11, 1)}${C(10, 7, 1)}${C(15, 7.5, 1)}`, Musik: `<path d="M9 18V5l12-2v13"/>${C(6, 18, 3)}${C(18, 16, 3)}`,
  Menyanyi: '<rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 10a7 7 0 0 0 14 0M12 17v4"/>', Olahraga: `${C(12, 12, 9)}<path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>`, Traveling: '<path d="M22 2L11 13M22 2l-7 20-4-9-9-4z"/>',
  Berkebun: '<path d="M12 21v-8M12 13c0-4-3-6-7-6 0 4 3 6 7 6zM12 11c0-3 2-5 6-5 0 3-2 5-6 5z"/>', 'Menonton Film': '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 4v16M17 4v16M3 9h4M3 15h4M17 9h4M17 15h4"/>',
  'Bermain Game': `<rect x="2" y="7" width="20" height="11" rx="5"/><path d="M7 10.5v4M5 12.5h4"/>${C(16, 11, 0.8)}${C(18.5, 14, 0.8)}`, 'Berbicara di Depan Umum': '<path d="M3 10v4h4l7 4V6L7 10zM17 9a4 4 0 0 1 0 6"/>',
  'Kegiatan Sosial': '<path d="M12 20s-8-5-8-11a4.5 4.5 0 0 1 8-2.5A4.5 4.5 0 0 1 20 9c0 6-8 11-8 11z"/>', 'Kerajinan Tangan': `${C(6, 6, 3)}${C(6, 18, 3)}<path d="M8.5 8l11 11M8.5 16L19.5 5"/>`, Lainnya: `${C(6, 12, 1.5)}${C(12, 12, 1.5)}${C(18, 12, 1.5)}`,
  _coins: '<ellipse cx="12" cy="6" rx="7" ry="3"/><path d="M5 6v6c0 1.7 3 3 7 3s7-1.3 7-3V6M5 12v6c0 1.7 3 3 7 3s7-1.3 7-3v-6"/>', _users: `${C(9, 8, 3.5)}<path d="M2 20a7 7 0 0 1 14 0M16 4.5a3.5 3.5 0 0 1 0 7M18 20a7 7 0 0 0-3-5.7"/>`,
  _flask: '<path d="M9 3h6M10 3v6L4 19a1.5 1.5 0 0 0 1.3 2h13.4A1.5 1.5 0 0 0 20 19l-6-10V3M7.5 15h9"/>', _gear: `${C(12, 12, 3)}<path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9L7 7M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"/>`,
  _infra: '<path d="M4 21V8l8-5 8 5v13M9 21v-6h6v6M2 21h20"/>', _monitor: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>', _cap: '<path d="M2 9l10-5 10 5-10 5zM6 11v5c0 1.5 3 3 6 3s6-1.5 6-3v-5"/>',
  _scale: '<path d="M12 3v18M6 21h12M5 7h14M5 7l-3 7a3 3 0 0 0 6 0zM19 7l-3 7a3 3 0 0 0 6 0z"/>', _health: '<path d="M9 3h6v6h6v6h-6v6H9v-6H3V9h6z"/>', _wrench: '<path d="M14.5 6a4 4 0 0 0-5 5L3 17.5 6.5 21l6.5-6.5a4 4 0 0 0 5-5L15 12l-3-3z"/>',
  _kota: `<path d="M12 21s7-6 7-11a7 7 0 0 0-14 0c0 5 7 11 7 11z"/>${C(12, 10, 2.5)}`, _none: `${C(12, 8, 4)}<path d="M4 21a8 8 0 0 1 16 0"/>`,
};
const FAKI = { Pertanian: 'Berkebun', 'Ekonomi dan Bisnis': '_coins', 'Ekonomi dan Bisnis Islam': '_coins', 'Ilmu Sosial dan Ilmu Politik': '_users', 'Matematika dan Ilmu Pengetahuan Alam': '_flask', 'Teknologi Industri': '_gear', 'Teknologi Infrastruktur dan Kewilayahan': '_infra', 'Teknologi Informasi dan Ilmu Komputer': '_monitor', 'Keguruan dan Ilmu Pendidikan': '_cap', Hukum: '_scale', 'Ilmu Kesehatan': '_health', Teknik: '_wrench', Lainnya: 'Lainnya' };
/* jurusan: ikon mengikuti bidangnya (kata kunci) */
const JURI = [[/hukum/i, '_scale'], [/pendidikan|guru/i, '_cap'], [/farmasi|kesehatan|kedokteran|gizi/i, '_health'], [/agribisnis|pertanian|tanaman|pangan|agro|peternakan|perkebunan/i, 'Berkebun'], [/akuntansi|manajemen|ekonomi|bisnis|keuangan|perbankan/i, '_coins'], [/biologi|fisika|kimia|matematika|statistika/i, '_flask'], [/komunikasi|sosiologi|publik|politik|sosial|psikologi|negara/i, '_users'], [/informatika|komputer|informasi|sistem/i, '_monitor'], [/teknik|mesin|elektro|sipil|lingkungan/i, '_wrench'], [/industri/i, '_gear']];
const ic = (key, label) => { const p = label === 'Belum diisi' ? IC._none : IC[key === 'fakultas' ? FAKI[label] : key === 'jurusan' ? (JURI.find(([re]) => re.test(label)) || [0, 'Membaca'])[1] : label] || (key === 'kota' ? IC._kota : null); return p ? `<span class="rk-ic"><svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg></span>` : ''; };

const rows = (key, items) => { const max = Math.max(1, ...items.map((i) => i.n)); return items.map((i) => `<div class="rk-row${i.label === 'Belum diisi' ? ' rk-none' : ''}"><span class="rk-bar" style="width:${Math.max(4, Math.round((i.n / max) * 100))}%"></span>${key === 'univ' ? (i.label === 'Belum diisi' ? '' : logo(i.label)) : ic(key, i.label)}<span class="rk-l">${esc(i.label)}</span><b class="rk-n">${i.n} orang</b></div>`).join(''); };
function gender(items) {
  const L = items.find((i) => i.label === 'Laki-Laki') || { n: 0 }, P = items.find((i) => i.label === 'Perempuan') || { n: 0 }, B = items.find((i) => i.label === 'Belum diisi'); const t = Math.max(1, L.n + P.n);
  return `<div class="rk-gen"><div class="rk-gl" style="flex:${L.n || 0.0001}">${ic('gender', 'Laki-Laki')}<b>${L.n}</b> Laki-Laki</div><div class="rk-gp" style="flex:${P.n || 0.0001}"><b>${P.n}</b> Perempuan${ic('gender', 'Perempuan')}</div></div>${B ? `<div class="small muted">${B.n} orang belum mengisi</div>` : ''}<div class="small muted">${Math.round((L.n / t) * 100)}% : ${Math.round((P.n / t) * 100)}%</div>`;
}
const SECTIONS = [['identitas', 'Identitas', ['gender', 'agama', 'minat', 'kota']], ['pendidikan', 'Pendidikan', ['univ', 'fakultas', 'jurusan']], ['pekerjaan', 'Pekerjaan', ['perusahaan', 'posisi']]];

export default async function (el) {
  const st = { period: '', jenjang: 'sarjana' };
  el.innerHTML = '<div class="toolbar"><div><label class="f">Kepengurusan</label><select class="in" id="rk-p"><option value="">Semua Kepengurusan</option></select></div><div class="sp"></div><div class="small muted" id="rk-n"></div></div><div id="rk-b"></div>';
  const sel = el.querySelector('#rk-p'), body = el.querySelector('#rk-b'); let data = null;
  const sec = (s) => `<section class="card rk-card${s.key === 'gender' ? ' rk-full' : ''}"><h3>${esc(s.title)}</h3>${s.key === 'gender' ? gender(s.items) : `<div class="rk-list">${rows(s.key, s.items)}</div>`}</section>`;
  const draw = () => {
    el.querySelector('#rk-n').textContent = `${data.total} Food Heroes`;
    body.innerHTML = data.total ? SECTIONS.map(([id, title, keys]) => `<div class="rk-sh"><h2>${title}</h2>${id === 'pendidikan' ? `<select class="in" id="rk-j" aria-label="Jenjang pendidikan"><option value="sarjana"${st.jenjang === 'sarjana' ? ' selected' : ''}>Diploma dan Sarjana</option><option value="magister"${st.jenjang === 'magister' ? ' selected' : ''}>Magister</option></select>` : ''}</div><div class="rk-grid">${keys.map((k) => data.sections.find((x) => x.key === k)).filter(Boolean).map(sec).join('')}</div>`).join('') : '<div class="card empty"><b>Belum ada data</b></div>';
    const j = body.querySelector('#rk-j'); if (j) j.onchange = (e) => { st.jenjang = e.target.value; load().catch(() => {}); };
  };
  const load = async () => {
    data = await api('/alumni-ringkasan?jenjang=' + st.jenjang + (st.period ? '&period=' + encodeURIComponent(st.period) : ''));
    if (sel.options.length === 1) sel.insertAdjacentHTML('beforeend', data.periods.map((p) => `<option value="${esc(p)}">${esc(p)}</option>`).join(''));
    draw();
  };
  sel.onchange = () => { st.period = sel.value; load().catch(() => {}); };
  await load();
}
