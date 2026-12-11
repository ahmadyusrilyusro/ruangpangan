import { photoUrl } from './core.js';
import { tgl, load } from './story.js';

/* Kartu ucapan ulang tahun (1125×2000), digambar di browser (canvas) dari template + nama panggilan, departemen, tanggal, dan foto seremoni profil. */
const UKURAN = 31.8; // ukuran huruf departemen dan tanggal sama (mengecil otomatis bila tidak muat)
export async function makeKartu({ nama, dept, tanggal, photo }, { photoSrc } = {}) {
  await Promise.all(['700 30px Poppins', '400 40px Anaktoria'].map((f) => document.fonts.load(f)));
  const [tpl, img] = await Promise.all([load('/img/kartu-ulang-tahun.webp'), load(photoSrc || photoUrl(photo))]);
  const c = document.createElement('canvas'); c.width = 1125; c.height = 2000; const x = c.getContext('2d'); x.drawImage(tpl, 0, 0, 1125, 2000);
  // foto seremoni di bingkai kertas; ditempatkan agak ke atas supaya wajah tidak terpotong
  const [px, py, pw, ph] = [207, 767, 698, 833]; x.save(); x.beginPath(); x.rect(px, py, pw, ph); x.clip();
  const s = Math.max(pw / img.width, ph / img.height), w = img.width * s, h = img.height * s; x.drawImage(img, px + (pw - w) / 2, py + (ph - h) * 0.2, w, h); x.restore();
  const fit = (t, maxW, sz, wt, min = 18, fam = 'Poppins') => { while (sz > min) { x.font = `${wt} ${sz}px ${fam}`; if (x.measureText(t).width <= maxW) break; sz -= 1; } x.font = `${wt} ${sz}px ${fam}`; return sz; };
  const miring = (t, X, Y, maxW, sz, align) => { x.save(); x.fillStyle = '#316C4D'; x.textAlign = align; x.textBaseline = 'alphabetic'; x.translate(X, Y); x.transform(1, 0, -0.2, 1, 0, 0); fit(t, maxW, sz, 700); x.fillText(t, 0, 0); x.restore(); }; // Poppins miring (italic semu)
  miring(dept || '', 886, 611, 390, UKURAN, 'right');
  miring(tgl(tanggal), 208, 1636, 680, UKURAN, 'left');
  // "Wish you all the best, <nama>!⭐": satu kalimat, satu font (Anaktoria). Ukuran awal menyamai tulisan kalimat di desain (lebar "Wish you all the best," ≈ 356 px); mengecil otomatis bila nama panjang.
  x.save(); x.fillStyle = '#2B6B5C'; x.textAlign = 'left'; x.textBaseline = 'alphabetic'; x.font = '400 100px Anaktoria'; const awal = Math.round((100 * 356) / x.measureText('Wish you all the best,').width);
  const kal = `Wish you all the best, ${nama || ''}!`, sz = fit(kal, 640, awal, 400, 24, 'Anaktoria'); x.fillText(kal, 208, 716); const e = 208 + x.measureText(kal).width; x.restore();
  const R = Math.round(sz * 0.55), sx = e + 12 + R, sy = 716 - Math.round(sz * 0.3); x.save(); x.fillStyle = '#F5B82E'; x.strokeStyle = '#E39A12'; x.lineWidth = 2; x.beginPath();
  for (let i = 0; i < 10; i++) { const r = i % 2 ? R * 0.45 : R, a = -Math.PI / 2 + (i * Math.PI) / 5; x[i ? 'lineTo' : 'moveTo'](sx + r * Math.cos(a), sy + r * Math.sin(a)); } x.closePath(); x.fill(); x.stroke(); x.restore();
  return new Promise((ok) => c.toBlob(ok, 'image/png'));
}
