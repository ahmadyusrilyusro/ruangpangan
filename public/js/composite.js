import { esc, destroyCharts } from './core.js';

const dirPage = (key, sub) => () => import('./directory.js').then((m) => ({ default: m.default(key, sub) }));
function composite({ base, title, sub, tabs }) {
  return async (el, { tab } = {}) => {
    el.innerHTML = `<div class="pagehead"><div><h2>${esc(title)}</h2><p>${esc(sub)}</p></div></div><div class="tabs" id="ctabs">${tabs.map((t) => `<button data-t="${t.id}">${esc(t.label)}</button>`).join('')}</div><div id="cbody" class="nested"></div>`;
    const body = el.querySelector('#cbody'); let tok = 0;
    const show = async (t, push) => {
      const my = ++tok; el.querySelectorAll('#ctabs button').forEach((b) => b.classList.toggle('on', b.dataset.t === t.id));
      if (push) history.replaceState(null, '', `#/${base}/${t.id}`);
      destroyCharts(); body.innerHTML = '<div class="skeleton">Memuat dampak…</div>';
      try { const mod = await t.load(); if (my !== tok) return; body.innerHTML = ''; await mod.default(body); }
      catch (e) { if (my === tok) body.innerHTML = `<div class="card empty"><b>Terjadi kesalahan</b>${esc(e.message)}</div>`; }
    };
    el.querySelector('#ctabs').onclick = (e) => { const b = e.target.closest('button'); if (b) show(tabs.find((t) => t.id === b.dataset.t), true); };
    await show(tabs.find((t) => t.id === tab) || tabs[0], false);
  };
}
const soon = (title, sub) => async (el) => { el.innerHTML = `<div class="pagehead"><div><h2>${esc(title)}</h2><p>${esc(sub)}</p></div></div><div class="card empty"><b>Segera hadir</b>Halaman ini sedang disiapkan.</div>`; };
export const sustainability = soon('Food Sustainability & Campaign', 'Program keberlanjutan pangan dan kampanye.');
export const struktur = composite({ base: 'struktur', title: 'Struktur Organisasi', sub: 'Struktur Yayasan Harmoni Dampak Lestari Indonesia dan struktur Ruang Pangan per kepengurusan.',
  tabs: [{ id: 'yayasan', label: 'Yayasan Harmoni Dampak Lestari Indonesia', load: () => import('./struktur.js').then((m) => ({ default: m.yayasan })) }, { id: 'ruangpangan', label: 'Ruang Pangan', load: () => import('./struktur.js').then((m) => ({ default: m.ruangPangan })) }] });
/* Direktori Mitra: 8 jenis mitra, masing-masing satu sub-halaman (hanya kotak pencarian, tanpa filter) */
const mitraTab = (id, label, type) => ({ id, label, load: () => import('./master.js').then((m) => ({ default: m.partnersOf(type) })) });
export const mitra = composite({ base: 'mitra', title: 'Direktori Mitra', sub: 'Mitra Ruang Pangan berdasarkan jenisnya: pemerintah, jejaring, perusahaan, donatur pangan, komunitas, media, akademik, dan penerima manfaat.',
  tabs: [mitraTab('pemerintah', 'Mitra Pemerintah', 'Mitra Pemerintah'), mitraTab('asosiasi', 'Mitra Asosiasi dan Jejaring Kelembagaan', 'Mitra Asosiasi dan Jejaring Kelembagaan'), mitraTab('perusahaan', 'Mitra Perusahaan', 'Mitra Perusahaan'),
    mitraTab('donatur', 'Mitra Donatur Pangan', 'Mitra Donatur Pangan'), mitraTab('organisasi', 'Mitra Organisasi dan Komunitas', 'Mitra Organisasi dan Komunitas'), mitraTab('media', 'Mitra Media dan Publikasi', 'Mitra Media dan Publikasi'),
    mitraTab('akademik', 'Mitra Akademik dan Penelitian', 'Mitra Akademik dan Penelitian'), { id: 'penerima', label: 'Mitra Penerima Manfaat', load: () => import('./master.js').then((m) => ({ default: m.beneficiaries })) }] });
/* Direktori Dokumen dan Aset: dua sub-halaman */
export const dokumen = composite({ base: 'dokumen', title: 'Direktori Dokumen dan Aset', sub: 'Dokumen (SOP, perjanjian, proposal, laporan) dan aset milik Ruang Pangan.',
  tabs: [{ id: 'dokumen', label: 'Dokumen', load: dirPage('prosedur', 'Prosedur operasional (SOP), perjanjian, proposal, laporan, dan dokumen kerja lainnya.') }, { id: 'aset', label: 'Aset', load: dirPage('aset', 'Inventaris aset dan perlengkapan milik Ruang Pangan.') }] });
/* Agenda: project, event, dan jadwal kegiatan. Tidak ada di sidebar; dibuka dari Homepage. */
export const agenda = composite({ base: 'agenda', title: 'Agenda', sub: 'Project, event, dan jadwal kegiatan Ruang Pangan.',
  tabs: [{ id: 'kalender', label: 'Kalender', load: () => import('./calendar.js') }, { id: 'project', label: 'Project', load: dirPage('project', 'Daftar project dan program yang dijalankan. Project yang berjalan atau selesai otomatis menambah capaian di Dashboard.') }, { id: 'event', label: 'Event', load: dirPage('event', 'Event internal, eksternal, dan kolaborasi.') }, { id: 'jadwal', label: 'Jadwal Kegiatan', load: dirPage('jadwal', 'Penjadwalan kegiatan Ruang Pangan.') }] });
/* Food Rescue dan Food Drive (Terima, Distribusi): masing-masing dua halaman, Aktivitas dan Riwayat */
const fr = (kind) => ({ aktivitas: () => import('./foodrescue.js').then((m) => ({ default: m.aktivitas(kind) })), riwayat: () => import('./foodrescue.js').then((m) => ({ default: m.riwayat(kind) })) });
const frTabs = (kind) => [{ id: 'aktivitas', label: 'Aktivitas', load: fr(kind).aktivitas }, { id: 'riwayat', label: 'Riwayat', load: fr(kind).riwayat }];
export const foodrescue = composite({ base: 'foodrescue', title: 'Food Rescue', sub: 'Terima donasi dan langsung dibagikan ke penerima manfaat pada hari yang sama. Satu laporan per aktivitas.', tabs: frTabs('rescue') });
export const terima = composite({ base: 'terima', title: 'Food Drive – Terima', sub: 'Laporan penerimaan donasi pangan dari donatur. Hasilnya menjadi stok di Manajemen Stok.', tabs: frTabs('terima') });
export const distribusi = composite({ base: 'distribusi', title: 'Food Drive – Distribusi', sub: 'Laporan pembagian donasi dari stok ke penerima manfaat. Varian donasi mengikuti Manajemen Stok.', tabs: frTabs('distribusi') });
export const kelola = soon('Food Drive – Kelola', 'Pengelolaan donasi (opsional) sebelum didistribusikan.');

/* Kegiatan umum: Delegasi & Pemateri, Kemitraan, Pendanaan, Event. Masing-masing dua tab: Aktivitas dan Riwayat */
const kg = (base, title, sub) => composite({ base, title, sub, tabs: [{ id: 'aktivitas', label: 'Aktivitas', load: () => import('./kegiatan.js').then((m) => ({ default: m.aktivitas(base, title) })) }, { id: 'riwayat', label: 'Riwayat', load: () => import('./kegiatan.js').then((m) => ({ default: m.riwayat(base, title) })) }] });
export const delegasi = kg('delegasi', 'Delegasi & Pemateri', 'Penugasan delegasi dan pemateri Ruang Pangan pada acara pihak lain. Satu laporan per aktivitas.');
export const kemitraan_aktivitas = kg('kemitraan_aktivitas', 'Kemitraan – Aktivitas', 'Aktivitas bersama mitra. Satu laporan per aktivitas.');
export const kemitraan_akademik = kg('kemitraan_akademik', 'Kemitraan – Akademik dan Penelitian', 'Kegiatan kemitraan dengan perguruan tinggi dan lembaga penelitian.');
export const kemitraan_media = kg('kemitraan_media', 'Kemitraan – Media', 'Kegiatan kemitraan dengan media dan publikasi.');
export const pendanaan_pengajuan = kg('pendanaan_pengajuan', 'Pendanaan – Pengajuan Kerjasama', 'Aktivitas pengajuan kerjasama pendanaan.');
export const pendanaan_program = kg('pendanaan_program', 'Pendanaan – Program Pendanaan dan Inkubasi', 'Aktivitas program pendanaan dan inkubasi.');
export const pendanaan_galang = kg('pendanaan_galang', 'Pendanaan – Penggalangan Dana', 'Aktivitas penggalangan dana.');
export const event_internal = kg('event_internal', 'Ruang Pangan Event', 'Kegiatan internal untuk mempererat kebersamaan (bukan program dampak): Open Recruitment, Welcoming Party, One Fine Day, Farewell Party, dan lainnya.');
