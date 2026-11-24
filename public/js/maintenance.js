import { esc, icon } from './core.js';

/* Halaman dikunci sementara: tampilan kerangka diburamkan dengan tulisan "Sedang maintenance" dan ikon palu.
   Data asli tidak dimuat sama sekali; yang tampak hanya kerangka dekoratif. */
export const maintenance = (title) => async (el) => {
  const rows = Array.from({ length: 7 }, (_, i) => `<div class="mt-row"><span class="mt-n">${i + 1}</span><span class="mt-bar" style="width:${70 - i * 6}%"></span><span class="mt-v"></span></div>`).join('');
  el.innerHTML = `<div class="pagehead"><div><h2>${esc(title)}</h2></div></div>
    <div class="mt-wrap"><div class="mt-blur" aria-hidden="true"><div class="mt-card"><div class="mt-top"><span class="mt-bar" style="width:30%"></span><span class="mt-bar" style="width:18%"></span></div>${rows}</div></div>
      <div class="mt-over" role="status"><div class="mt-box"><span class="mt-ico">${icon('hammer')}</span><b>Sedang maintenance</b><span>Halaman ${esc(title)} sedang disiapkan dan akan dibuka kembali segera.</span></div></div></div>`;
};
