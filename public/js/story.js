import { modal, toast, photoUrl, esc } from './core.js';

/* Story Instagram (1125×2000): template + data laporan, digambar di browser (canvas) dan dapat diunduh.
   Template baru = satu gambar 1125×2000 di public/img + satu entri di TEMPLATES (posisi sama bila rancangannya sama).
   kind = jenis laporan; grade = kondisi donasi yang dihitung di story (Food Drive Distribusi: layak / tidak layak konsumsi, dilaporkan terpisah); photo = kolom foto bersama penerima manfaat (Food Drive Distribusi hanya punya photo_receive); judul = true bila judul "Apresiasi kepada:" harus dicetak di atas template lama. */
const TEMPLATES = [
  { project: 'Bread Rescue x Holland Bakery', kind: 'rescue', grade: 'layak', photo: 'photo_group', img: '/img/story-bread-rescue.webp', judul: true, rp: { x: 557, y: 1346, size: 88, align: 'center', prefix: 'Rp', maxW: 900 }, names: { x: 80, w: 950 } },
  { project: 'Fruit Drive x Sunpride', kind: 'distribusi', grade: 'layak', photo: 'photo_receive', img: '/img/story-fruit-drive.webp', judul: false, rp: { x: 557, y: 1346, size: 88, align: 'center', prefix: 'Rp', maxW: 900 }, names: { x: 103, w: 920 } },
  { project: 'Food Back to Nature x Sunpride', kind: 'distribusi', grade: 'tidak', photo: 'photo_receive', img: '/img/story-food-back-to-nature.webp', judul: false, rp: { x: 557, y: 1346, size: 88, align: 'center', prefix: 'Rp', maxW: 900 }, names: { x: 103, w: 920 } },
];
const templateOf = (a) => Array.isArray(a.projects) ? TEMPLATES.find((t) => a.kind === t.kind && !!a[t.photo] && a.projects.some((p) => p.project_name === t.project)) : undefined;
export const storyEligible = (a) => !!templateOf(a);
const dot = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
const dec = (n) => { const [x, y] = String(Math.round(n * 100) / 100).split('.'); return dot(x) + (y ? ',' + y : ''); };
const HARI = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'], BLN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
export const tgl = (v) => { const d = new Date(v + 'T00:00:00Z'); return `${HARI[d.getUTCDay()]}, ${d.getUTCDate()} ${BLN[d.getUTCMonth()]} ${d.getUTCFullYear()}`; };
export const load = (src) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('Gagal memuat gambar template atau foto')); i.src = src; });

export async function makeStory(a, { photoSrc } = {}) {
  const tp = templateOf(a); if (!tp) throw new Error('Laporan ini tidak punya template story');
  await Promise.all(['400 30px Poppins', '500 30px Poppins', '700 30px Poppins'].map((f) => document.fonts.load(f)));
  const [tpl, photo] = await Promise.all([load(tp.img), load(photoSrc || photoUrl(a[tp.photo]))]);
  const c = document.createElement('canvas'); c.width = 1125; c.height = 2000; const x = c.getContext('2d'); x.drawImage(tpl, 0, 0, 1125, 2000);
  // foto bersama penerima manfaat di bingkai (tidak menutupi kaki maskot)
  const [px, py, pw, ph] = [118, 642, 876, 468]; x.save(); x.beginPath(); x.moveTo(px, 678); x.lineTo(334, 678); x.lineTo(334, py); x.lineTo(px + pw, py); x.lineTo(px + pw, py + ph); x.lineTo(px, py + ph); x.closePath(); x.clip();
  const s = Math.max(pw / photo.width, ph / photo.height), w = photo.width * s, h = photo.height * s; x.drawImage(photo, px + (pw - w) / 2, py + (ph - h) / 2, w, h); x.restore();
  const font = (wt, sz) => `${wt} ${sz}px Poppins`;
  const fit = (t, maxW, sz, wt, min = 18) => { while (sz > min) { x.font = font(wt, sz); if (x.measureText(t).width <= maxW) break; sz -= 1; } x.font = font(wt, sz); return sz; };
  const white = (t, X, Y, maxW, sz, wt, align = 'left') => { x.save(); x.fillStyle = '#fff'; x.shadowColor = 'rgba(0,0,0,.35)'; x.shadowBlur = 8; x.shadowOffsetY = 2; x.textAlign = align; x.textBaseline = 'alphabetic'; fit(t, maxW, sz, wt); x.fillText(t, X, Y); x.restore(); };
  white(tgl(a.act_date), 110, 1176, 900, 40, 700); white(a.location || '', 110, 1228, 900, 42, 400);
  const T0 = a.totals || { people: 0, kg: 0, co2e: 0, rupiah: 0 };
  // Food Drive Distribusi: story hanya menghitung donasi sesuai kondisi template (layak atau tidak layak konsumsi): porsi, berat, CO2e, rupiah dari barisnya; penerima manfaat tetap.
  const lines = a.projects.flatMap((p) => p.lines).filter((l) => (l.grade || 'layak') === tp.grade), sum = (k) => lines.reduce((n, l) => n + (Number(l[k]) || 0), 0);
  const T = a.kind === 'distribusi' ? { people: T0.people, kg: sum('kg'), co2e: sum('co2e'), rupiah: sum('rupiah') } : T0;
  white(tp.rp.prefix + dot(T.rupiah), tp.rp.x, tp.rp.y, tp.rp.maxW, tp.rp.size, 700, tp.rp.align);
  const porsi = lines.reduce((n, l) => n + l.qty * (l.unit !== 'pcs' && l.pcs_per_unit > 0 ? l.pcs_per_unit : 1), 0);
  [[214, dec(porsi)], [444, dot(T.people)], [674, dec(T.kg) + ' kg'], [904, dec(T.co2e) + ' kg']].forEach(([cx, t]) => white(t, cx, 1548, 190, 44, 700, 'center'));
  // Apresiasi kepada: koordinator (pertama) lalu anggota, huruf mengecil bila banyak.
  // Judul lama "Sincerely Thank You:" menyatu di gambar template, jadi kotak judulnya ditimpa putih lalu judul baru dicetak.
  if (tp.judul) { x.fillStyle = '#fff'; x.fillRect(66, 1698, 982, 54);
    x.save(); x.fillStyle = '#316C4D'; x.shadowColor = 'rgba(0,0,0,.25)'; x.shadowBlur = 3; x.shadowOffsetY = 2; x.textBaseline = 'alphabetic'; x.font = font(700, 36); x.fillText('Apresiasi kepada:', 80, 1730); x.restore(); }
  const names = [...new Set([a.coordinator, ...(a.volunteers || [])].filter(Boolean))]; const txt = names.length ? names.join(', ') : '-';
  x.fillStyle = '#2B6B5C'; x.textBaseline = 'top'; const box = { x: tp.names.x, y: 1756, w: tp.names.w, h: 78 };
  for (let sz = 32; sz >= 16; sz -= 2) { x.font = font(500, sz); const words = txt.split(' '); const lines = []; let cur = ''; for (const wd of words) { const t = cur ? cur + ' ' + wd : wd; if (x.measureText(t).width > box.w && cur) { lines.push(cur); cur = wd; } else cur = t; } lines.push(cur);
    if (lines.length * sz * 1.3 <= box.h || sz === 16) { lines.forEach((l, i) => x.fillText(l, box.x, box.y + i * sz * 1.3)); break; } }
  return new Promise((ok) => c.toBlob(ok, 'image/png'));
}

export function storyModal(a) {
  const m = modal('Story Instagram', '<div id="sb" style="text-align:center"><div class="skeleton">Membuat gambar…</div></div>', { size: 'wide', footer: `<button class="btn ghost" data-close>Tutup</button><a class="btn" id="sd" download="story-${esc(a.code || 'food-rescue')}.png" hidden>Unduh Gambar</a>` });
  makeStory(a).then((blob) => { const u = URL.createObjectURL(blob); m.el.querySelector('#sb').innerHTML = `<img src="${u}" alt="Story Instagram" style="max-width:100%;max-height:68vh;border-radius:12px"><div class="small muted" style="margin-top:6px">1125 × 2000 px · format PNG</div>`; const d = m.el.querySelector('#sd'); d.href = u; d.hidden = false; })
    .catch((e) => { m.el.querySelector('#sb').innerHTML = `<div class="alert err">${esc(e.message)}</div>`; toast(e.message, 'error'); });
}
