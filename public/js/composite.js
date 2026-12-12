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
export const keanggotaan = composite({ base: 'keanggotaan', title: 'Direktori Keanggotaan', sub: 'Struktur Yayasan Harmoni Dampak Lestari Indonesia, struktur Ruang Pangan per kepengurusan, dan direktori alumni.',
  tabs: [{ id: 'yayasan', label: 'Yayasan Harmoni Dampak Lestari Indonesia', load: () => import('./struktur.js').then((m) => ({ default: m.yayasan })) }, { id: 'ruangpangan', label: 'Ruang Pangan', load: () => import('./struktur.js').then((m) => ({ default: m.ruangPangan })) }, { id: 'alumni', label: 'Direktori Alumni', load: () => import('./alumni.js') }, { id: 'ringkasan', label: 'Ringkasan', load: () => import('./ringkasan.js') }] });
/* Direktori Mitra: 8 jenis mitra, masing-masing satu sub-halaman (hanya kotak pencarian, tanpa filter) */
const mitraTab = (id, label, type) => ({ id, label, load: () => import('./master.js').then((m) => ({ default: m.partnersOf(type) })) });
export const mitra = composite({ base: 'mitra', title: 'Direktori Mitra', sub: 'Mitra Ruang Pangan berdasarkan jenisnya: pemerintah, jejaring, perusahaan, donatur pangan, komunitas, media, akademik, dan penerima manfaat.',
  tabs: [mitraTab('pemerintah', 'Mitra Pemerintah', 'Mitra Pemerintah'), mitraTab('asosiasi', 'Mitra Asosiasi dan Jejaring Kelembagaan', 'Mitra Asosiasi dan Jejaring Kelembagaan'), mitraTab('perusahaan', 'Mitra Perusahaan', 'Mitra Perusahaan'),
    mitraTab('donatur', 'Mitra Donatur Pangan', 'Mitra Donatur Pangan'), mitraTab('organisasi', 'Mitra Organisasi dan Komunitas', 'Mitra Organisasi dan Komunitas'), mitraTab('media', 'Mitra Media dan Publikasi', 'Mitra Media dan Publikasi'),
    mitraTab('akademik', 'Mitra Akademik dan Penelitian', 'Mitra Akademik dan Penelitian'), { id: 'penerima', label: 'Mitra Penerima Manfaat', load: () => import('./master.js').then((m) => ({ default: m.beneficiaries })) }, { id: 'lokasi', label: 'Mitra Lokasi', load: dirPage('lokasi', 'Lokasi pembagian Food Drive beserta tautan Google Maps. Terpilih di form Distribusi, tautan Maps ikut otomatis.') }] });
/* Direktori Dokumen dan Aset (grup Personalia): Dokumen, Aset, Aset Digital */
const later = (title, sub) => () => Promise.resolve({ default: soon(title, sub) });
export const dokumen = composite({ base: 'dokumen', title: 'Direktori Dokumen dan Aset', sub: 'Dokumen (SOP, perjanjian, proposal, laporan), aset fisik, dan aset digital milik Ruang Pangan.',
  tabs: [{ id: 'dokumen', label: 'Dokumen', load: dirPage('prosedur', 'Prosedur operasional (SOP), perjanjian, proposal, laporan, dan dokumen kerja lainnya.') }, { id: 'aset', label: 'Aset', load: dirPage('aset', 'Inventaris aset dan perlengkapan milik Ruang Pangan.') }, { id: 'aset_digital', label: 'Aset Digital', load: later('Aset Digital', 'Akun, domain, berkas desain, dan aset digital lain milik Ruang Pangan.') }] });
export const kebendaharaan = composite({ base: 'kebendaharaan', title: 'Direktori Kebendaharaan', sub: 'Mutasi dan uang kas anggota Yayasan dan Ruang Pangan.',
  tabs: [{ id: 'mutasi', label: 'Mutasi', load: later('Mutasi', 'Catatan mutasi keuangan.') }, { id: 'kas', label: 'Uang Kas', load: () => import('./kas.js') }] });
export const rapat = composite({ base: 'rapat', title: 'Rapat dan Diskusi', sub: 'Rencanakan rapat, presensi dengan kode 6 digit, dan tulis notula di hari yang sama.',
  tabs: [{ id: 'rapat', label: 'Rapat dan Diskusi', load: () => import('./rapat.js') }, { id: 'riwayat', label: 'Riwayat', load: () => import('./rapat.js').then((m) => ({ default: m.riwayat })) }] });
export const formulir = composite({ base: 'formulir', title: 'Formulir Internal', sub: 'Formulir pengganti Google Form untuk anggota Ruang Pangan: isi sebelum tenggat, dapat poin Collaborative dan kecepatan.',
  tabs: [{ id: 'formulir', label: 'Formulir', load: () => import('./formulir.js') }, { id: 'riwayat', label: 'Riwayat', load: () => import('./formulir.js').then((m) => ({ default: m.riwayat })) }] });
export const konten = composite({ base: 'konten', title: 'Manajemen Konten', sub: 'Rencanakan konten Ruang Pangan dari Plan sampai Done: PIC, tenggat, bukti tiap tahap, dan caption.',
  tabs: [{ id: 'papan', label: 'Papan', load: () => import('./konten.js') }, { id: 'daftar', label: 'Daftar', load: () => import('./konten.js').then((m) => ({ default: m.daftarTab })) }, { id: 'kalender', label: 'Kalender', load: () => import('./konten.js').then((m) => ({ default: m.kalenderTab })) }] });
/* Agenda: project, event, dan jadwal kegiatan. Tidak ada di sidebar; dibuka dari Homepage. */
export const agenda = composite({ base: 'agenda', title: 'Agenda', sub: 'Project, event, dan jadwal kegiatan Ruang Pangan.',
  tabs: [{ id: 'kalender', label: 'Kalender', load: () => import('./calendar.js') }, { id: 'project', label: 'Project', load: dirPage('project', 'Daftar project dan program yang dijalankan. Project yang berjalan atau selesai otomatis menambah capaian di Dashboard.') }, { id: 'event', label: 'Event', load: dirPage('event', 'Event internal, eksternal, dan kolaborasi.') }, { id: 'jadwal', label: 'Jadwal Kegiatan', load: dirPage('jadwal', 'Penjadwalan kegiatan Ruang Pangan.') }] });
/* Food Rescue dan Food Drive: Aktivitas dan Riwayat */
const fr = (kind) => ({ aktivitas: () => import('./foodrescue.js').then((m) => ({ default: m.aktivitas(kind) })), riwayat: () => import('./foodrescue.js').then((m) => ({ default: m.riwayat(kind) })) });
const frTabs = (kind) => [{ id: 'aktivitas', label: 'Aktivitas', load: fr(kind).aktivitas }, { id: 'riwayat', label: 'Riwayat', load: fr(kind).riwayat }];
export const foodrescue = composite({ base: 'foodrescue', title: 'Food Rescue', sub: 'Terima donasi dan langsung dibagikan ke penerima manfaat pada hari yang sama. Satu laporan per aktivitas.', tabs: frTabs('rescue') });
/* Food Drive: Terima dan Pilah, Manajemen Stok, Distribusi, lalu Riwayat (gabungan laporan Terima dan Distribusi) */
const driveHistory = async (el) => { el.innerHTML = '<h3 style="margin:0 0 8px">Riwayat Terima dan Pilah</h3><div id="h1"></div><h3 style="margin:22px 0 8px">Riwayat Distribusi</h3><div id="h2"></div>'; const m = await import('./foodrescue.js'); await Promise.all([m.riwayat('terima')(el.querySelector('#h1')), m.riwayat('distribusi')(el.querySelector('#h2'))]); };
export const fooddrive = composite({ base: 'fooddrive', title: 'Food Drive', sub: 'Laporan penerimaan donasi pangan, stok, dan distribusi ke penerima manfaat. Stok = donasi diterima dikurangi yang didistribusikan.',
  tabs: [{ id: 'terima', label: 'Terima dan Pilah', load: fr('terima').aktivitas }, { id: 'stok', label: 'Manajemen Stok', load: () => import('./foodrescue.js').then((m) => ({ default: m.stok })) }, { id: 'distribusi', label: 'Distribusi', load: fr('distribusi').aktivitas }, { id: 'riwayat', label: 'Riwayat', load: () => Promise.resolve({ default: driveHistory }) }] });

/* Kegiatan umum (Food Sustainability, Tetamu, Kemitraan, Pendanaan, Event): tiap kategori punya tab Aktivitas; tab Riwayat menggabungkan seluruh kategori pada halaman itu */
const kgTab = (id, label, grp) => ({ id, label, load: () => import('./kegiatan.js').then((m) => ({ default: m.aktivitas(grp, label) })) });
const kgHist = (label, grps) => ({ id: 'riwayat', label: 'Riwayat', load: () => import('./kegiatan.js').then((m) => ({ default: m.riwayat(grps.join(','), label) })) });
const kgPage = (base, title, sub, cats) => composite({ base, title, sub, tabs: [...cats.map(([id, l, g]) => kgTab(id, l, g)), kgHist(title, cats.map((c) => c[2]))] });
export const sustainability = kgPage('sustainability', 'Food Sustainability & Campaign', 'Program keberlanjutan pangan dan kampanye: Food Creative Campaign, Food Back to Nature, dan Gleaning.', [['creative', 'Food Creative Campaign', 'sust_creative'], ['nature', 'Food Back to Nature', 'sust_nature'], ['gleaning', 'Gleaning', 'sust_gleaning']]);
export const tetamu = kgPage('tetamu', 'Tetamu', 'Penugasan delegasi dan pemateri Ruang Pangan pada acara pihak lain. Satu laporan per aktivitas.', [['delegasi', 'Delegasi', 'delegasi'], ['pemateri', 'Pemateri', 'pemateri']]);
/* Kemitraan: tab Akademik memakai form dan alur sendiri (survei responden); Riwayat menambahkan aktivitas akademik yang sudah ditutup */
const kemHist = async (el) => { el.innerHTML = '<div id="h1"></div><h3 style="margin:22px 0 8px">Riwayat Kemitraan Akademik</h3><div id="h2"></div>'; const [k, a] = await Promise.all([import('./kegiatan.js'), import('./akademik.js')]); await Promise.all([k.riwayat('kemitraan_aktivitas,kemitraan_akademik,kemitraan_media', 'Kemitraan')(el.querySelector('#h1')), a.riwayat(el.querySelector('#h2'))]); };
export const kemitraan = composite({ base: 'kemitraan', title: 'Kemitraan', sub: 'Aktivitas kemitraan bersama mitra, kampus dan lembaga penelitian, serta media.',
  tabs: [kgTab('aktivitas', 'Kemitraan Aktivitas', 'kemitraan_aktivitas'), { id: 'akademik', label: 'Kemitraan Akademik', load: () => import('./akademik.js').then((m) => ({ default: m.aktivitas })) }, kgTab('media', 'Kemitraan Media', 'kemitraan_media'), { id: 'riwayat', label: 'Riwayat', load: () => Promise.resolve({ default: kemHist }) }] });
export const pendanaan = kgPage('pendanaan', 'Pendanaan', 'Pengajuan sponsorship, program pendanaan dan inkubasi, serta penggalangan dana.', [['sponsorship', 'Pengajuan Sponsorship', 'pendanaan_pengajuan'], ['program', 'Program Pendanaan & Inkubasi', 'pendanaan_program'], ['galang', 'Penggalangan Dana', 'pendanaan_galang']]);
const kg = (base, title, sub) => composite({ base, title, sub, tabs: [kgTab('aktivitas', 'Aktivitas', base), { id: 'riwayat', label: 'Riwayat', load: () => import('./kegiatan.js').then((m) => ({ default: m.riwayat(base, title) })) }] });
export const event_internal = kgPage('event_internal', 'Ruang Pangan Event', 'Kegiatan internal untuk mempererat kebersamaan (bukan program dampak): Welcoming Party, One Fine Day, Farewell Party, dan lainnya, serta kegiatan perekrutan dan penjaringan anggota baru (Acquisition dan Recruitment).', [['aktivitas', 'Event', 'event_internal'], ['acq', 'Acquisition dan Recruitment', 'event_acq']]);
export const event_memori = composite({ base: 'event_memori', title: 'Memori dan Perayaan', sub: 'Kegiatan kenangan dan perayaan bersama Ruang Pangan, serta galeri Bondong (Bonding, Dong).',
  tabs: [kgTab('aktivitas', 'Aktivitas', 'event_memori'), { id: 'riwayat', label: 'Riwayat', load: () => import('./kegiatan.js').then((m) => ({ default: m.riwayat('event_memori', 'Memori dan Perayaan') })) }, { id: 'bondong', label: 'Bondong', load: () => import('./bondong.js') }] });
/* Papan IMPACTS: Peringkat (terbuka untuk anggota) dan Penilaian Innovative (I) */
export const impacts = composite({ base: 'impacts', title: 'Papan IMPACTS', sub: 'Peringkat keaktifan anggota Ruang Pangan berdasarkan nilai IMPACTS: individu, departemen, dan tim.',
  tabs: [{ id: 'individu', label: 'Individu', load: () => import('./impacts.js') }, { id: 'departemen', label: 'Departemen', load: () => import('./impacts.js').then((m) => ({ default: m.departemen })) }, { id: 'tim', label: 'Tim', load: () => import('./impacts.js').then((m) => ({ default: m.tim })) }, { id: 'penilaian', label: 'Penilaian Innovative', load: () => import('./innovative.js') }, { id: 'report', label: 'Individual Report', load: () => import('./report.js') }] });
