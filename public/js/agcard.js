import { esc, icon } from './core.js';

/* Kartu aktivitas seragam (Food Rescue, Food Drive, dan kegiatan umum): baris tetap, klik kartu = detail, tombol Laporan di kaki kartu.
   lines = tepat tiga baris ringkas [label, nilai]; extra = blok tambahan (mis. progres konfirmasi). */
export const agCard = ({ id, title, badges = '', date, lines = [], extra = '', canReport = true, canManage = false }) => `<div class="agc" data-ag="${id}" tabindex="0" role="button" aria-label="Lihat detail ${esc(title)}">
  <div class="agc-h"><b class="agc-t">${title}</b><span class="agc-b">${badges}</span></div>
  <div class="agc-d">${date}</div>
  <div class="agc-m">${lines.map(([k, v]) => `<div class="small muted agc-l"><span>${esc(k)}:</span> ${v ? esc(v) : '–'}</div>`).join('')}</div>${extra ? `<div class="agc-x">${extra}</div>` : ''}
  <div class="agc-f">${canReport ? `<button type="button" class="btn agc-lp" data-lp="${id}">${icon('file')} Laporan</button>` : '<span></span>'}<span class="sp"></span>${canManage ? `<button type="button" class="ib" data-ed="${id}" title="Ubah aktivitas" aria-label="Ubah aktivitas">${icon('pen')}</button><button type="button" class="ib" data-rm="${id}" title="Hapus aktivitas" aria-label="Hapus aktivitas">${icon('x')}</button>` : ''}</div></div>`;
export const agGrid = (cards) => `<div class="agc-grid">${cards.join('')}</div>`;
