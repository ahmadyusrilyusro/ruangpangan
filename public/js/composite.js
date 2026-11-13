import { esc, destroyCharts } from './core.js';

const dirPage = (key, sub) => () => import('./directory.js').then((m) => ({ default: m.default(key, sub) }));
function composite({ base, title, sub, tabs }) {
  return async (el, { tab } = {}) => {
    el.innerHTML = `<div class="pagehead"><div><h2>${esc(title)}</h2><p>${esc(sub)}</p></div></div><div class="tabs" id="ctabs">${tabs.map((t) => `<button data-t="${t.id}">${esc(t.label)}</button>`).join('')}</div><div id="cbody" class="nested"></div>`;
    const body = el.querySelector('#cbody'); let tok = 0;
    const show = async (t, push) => {
      const my = ++tok; el.querySelectorAll('#ctabs button').forEach((b) => b.classList.toggle('on', b.dataset.t === t.id));
      if (push) history.replaceState(null, '', `#/${base}/${t.id}`);
      destroyCharts(); body.innerHTML = '<div class="skeleton">Memuat…</div>';
      try { const mod = await t.load(); if (my !== tok) return; body.innerHTML = ''; await mod.default(body); }
      catch (e) { if (my === tok) body.innerHTML = `<div class="card empty"><b>Terjadi kesalahan</b>${esc(e.message)}</div>`; }
    };
    el.querySelector('#ctabs').onclick = (e) => { const b = e.target.closest('button'); if (b) show(tabs.find((t) => t.id === b.dataset.t), true); };
    await show(tabs.find((t) => t.id === tab) || tabs[0], false);
  };
}
export const terima = composite({ base: 'terima', title: 'Terima & Distribusi', sub: 'Dokumentasi penerimaan surplus dari mitra dan distribusinya ke penerima manfaat, lengkap dengan rekap dan link Google Drive.',
  tabs: [{ id: 'penerimaan', label: 'Penerimaan Surplus', load: () => import('./incoming.js') }, { id: 'distribusi', label: 'Distribusi Surplus', load: () => import('./distribution.js') }, { id: 'laporan', label: 'Rekap & Laporan', load: () => import('./reports.js') }] });
export const struktur = composite({ base: 'struktur', title: 'Struktur Organisasi', sub: 'Struktur Yayasan Harmoni Dampak Lestari Indonesia, struktur Ruang Pangan per kepengurusan, dan riwayatnya.',
  tabs: [{ id: 'yayasan', label: 'Yayasan Harmoni Dampak Lestari Indonesia', load: () => import('./struktur.js').then((m) => ({ default: m.yayasan })) }, { id: 'ruangpangan', label: 'Ruang Pangan', load: () => import('./struktur.js').then((m) => ({ default: m.ruangPangan })) }, { id: 'riwayat', label: 'Riwayat Kepengurusan', load: dirPage('kepengurusan', 'Riwayat pengurus dari periode ke periode.') }] });
export const event = composite({ base: 'event', title: 'Direktori Event', sub: 'Rekam jejak event dan jadwal kegiatan.',
  tabs: [{ id: 'event', label: 'Event', load: dirPage('event', 'Event internal, eksternal, dan kolaborasi.') }, { id: 'jadwal', label: 'Jadwal Kegiatan', load: dirPage('jadwal', 'Agenda dan penjadwalan kegiatan Ruang Pangan.') }] });
