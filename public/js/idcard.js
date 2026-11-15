import { api, esc, icon, toast, photoUrl } from './core.js';

/* ID Card Digital: dibuat di <canvas> sehingga dapat diunduh sebagai gambar PNG ke perangkat pengguna. */
const W = 1600, H = 1000;
const C = { g1: '#2B6B5C', g2: '#1D5546', sage: '#7FA37A', gold: '#C9B76D', cream: '#F7F8F5', ink: '#26352F' };

const loadImg = (src) => new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = src; });
function rr(x, px, py, w, h, r) { x.beginPath(); x.moveTo(px + r, py); x.arcTo(px + w, py, px + w, py + h, r); x.arcTo(px + w, py + h, px, py + h, r); x.arcTo(px, py + h, px, py, r); x.arcTo(px, py, px + w, py, r); x.closePath(); }
const star = (x, cx, cy, r, fill, rot = 0) => { x.save(); x.translate(cx, cy); x.rotate(rot); x.fillStyle = fill; x.beginPath(); for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4; const rad = i % 2 ? r * 0.28 : r; x.lineTo(Math.cos(a) * rad, Math.sin(a) * rad); } x.closePath(); x.fill(); x.restore(); };
const heart = (x, cx, cy, s, fill) => { x.save(); x.translate(cx, cy); x.fillStyle = fill; x.beginPath(); x.moveTo(0, s * 0.35); x.bezierCurveTo(-s, -s * 0.3, -s * 0.5, -s, 0, -s * 0.45); x.bezierCurveTo(s * 0.5, -s, s, -s * 0.3, 0, s * 0.35); x.fill(); x.restore(); };
const leaf = (x, cx, cy, s, rot, fill) => { x.save(); x.translate(cx, cy); x.rotate(rot); x.fillStyle = fill; x.beginPath(); x.moveTo(0, -s); x.bezierCurveTo(s * 0.9, -s * 0.5, s * 0.9, s * 0.5, 0, s); x.bezierCurveTo(-s * 0.9, s * 0.5, -s * 0.9, -s * 0.5, 0, -s); x.fill(); x.strokeStyle = 'rgba(255,255,255,.55)'; x.lineWidth = 3; x.beginPath(); x.moveTo(0, -s * 0.8); x.lineTo(0, s * 0.8); x.stroke(); x.restore(); };
function fit(x, text, maxW, size, weight, min = 40) { let s = size; do { x.font = `${weight} ${s}px Poppins, sans-serif`; if (x.measureText(text).width <= maxW) break; s -= 2; } while (s > min); return s; }
function wrap(x, text, maxW) { const out = []; let line = ''; for (const w of String(text).split(/\s+/)) { const t = line ? line + ' ' + w : w; if (x.measureText(t).width > maxW && line) { out.push(line); line = w; } else line = t; } if (line) out.push(line); return out; }

async function draw(cv, d) {
  await Promise.all(['400', '600', '700', '800'].map((w) => document.fonts.load(`${w} 40px Poppins`).catch(() => {})));
  const [photo, logo] = await Promise.all([loadImg(photoUrl(d.photo)), loadImg('/logo.png')]);
  const x = cv.getContext('2d'); cv.width = W; cv.height = H;
  // latar
  x.save(); rr(x, 0, 0, W, H, 56); x.clip();
  const bg = x.createLinearGradient(0, 0, W, H); bg.addColorStop(0, C.g1); bg.addColorStop(1, C.g2); x.fillStyle = bg; x.fillRect(0, 0, W, H);
  const orb = (cx, cy, r, c0) => { const g = x.createRadialGradient(cx, cy, 0, cx, cy, r); g.addColorStop(0, c0); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(cx - r, cy - r, r * 2, r * 2); };
  orb(1400, 120, 420, 'rgba(201,183,109,.40)'); orb(260, 860, 460, 'rgba(127,163,122,.45)'); orb(900, 520, 320, 'rgba(255,255,255,.07)');
  // pola titik ceria
  x.fillStyle = 'rgba(255,255,255,.10)'; for (let r = 0; r < 12; r++) for (let c = 0; c < 22; c++) { if ((r + c) % 2) continue; x.beginPath(); x.arc(40 + c * 76, 60 + r * 76, 5, 0, 7); x.fill(); }
  // hiasan semangat
  star(x, 1480, 200, 46, C.gold, 0.3); star(x, 1370, 90, 22, '#fff', 0.1); star(x, 760, 190, 20, C.gold, 0.5); star(x, 1520, 620, 28, '#fff', 0.2); star(x, 90, 520, 24, C.gold, 0.4);
  heart(x, 1330, 640, 34, '#FF9FB0'); heart(x, 660, 330, 22, '#FFC8D2'); heart(x, 120, 300, 20, '#FF9FB0');
  leaf(x, 1420, 790, 40, -0.6, C.sage); leaf(x, 1440, 440, 34, 0.7, C.sage); leaf(x, 80, 760, 38, 0.5, '#9CC096');
  x.strokeStyle = 'rgba(255,255,255,.35)'; x.lineWidth = 6; x.lineCap = 'round'; x.beginPath(); x.moveTo(1180, 120); x.quadraticCurveTo(1230, 70, 1280, 120); x.quadraticCurveTo(1330, 170, 1380, 120); x.stroke(); // garis gelombang
  // pita bawah (krem) dengan tepi bergelombang
  const by = H - 150; x.fillStyle = C.cream; x.beginPath(); x.moveTo(0, by + 30); for (let i = 0; i <= 16; i++) x.quadraticCurveTo((i + 0.5) * (W / 16), by - (i % 2 ? 0 : 36) , (i + 1) * (W / 16), by + 30); x.lineTo(W, H); x.lineTo(0, H); x.closePath(); x.fill();
  x.fillStyle = C.g1; x.font = '600 40px Poppins, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('Yayasan Harmoni Dampak Lestari Indonesia', W / 2, H - 62);
  x.fillStyle = C.gold; x.fillRect(W / 2 - 60, H - 108, 120, 6);
  x.restore();
  x.textAlign = 'left'; x.textBaseline = 'alphabetic';
  // logo Ruang Pangan (kiri atas)
  x.save(); x.shadowColor = 'rgba(0,0,0,.25)'; x.shadowBlur = 24; x.shadowOffsetY = 8; x.fillStyle = '#fff'; rr(x, 56, 52, 130, 130, 30); x.fill(); x.restore();
  if (logo) { const k = Math.min(106 / logo.width, 106 / logo.height); x.drawImage(logo, 56 + (130 - logo.width * k) / 2, 52 + (130 - logo.height * k) / 2, logo.width * k, logo.height * k); }
  x.fillStyle = '#fff'; x.font = '800 40px Poppins, sans-serif'; x.fillText('RUANG PANGAN', 208, 112); x.fillStyle = 'rgba(255,255,255,.85)'; x.font = '500 25px Poppins, sans-serif'; x.fillText('Bertumbuh dan Berdampak', 208, 154);
  // foto profil (kiri)
  const cx = 330, cy = 560, R = 205;
  x.save(); x.strokeStyle = C.gold; x.lineWidth = 8; x.setLineDash([2, 22]); x.lineCap = 'round'; x.beginPath(); x.arc(cx, cy, R + 38, 0, 7); x.stroke(); x.restore();
  x.save(); x.shadowColor = 'rgba(0,0,0,.35)'; x.shadowBlur = 30; x.shadowOffsetY = 12; x.fillStyle = '#fff'; x.beginPath(); x.arc(cx, cy, R + 14, 0, 7); x.fill(); x.restore();
  x.save(); x.beginPath(); x.arc(cx, cy, R, 0, 7); x.clip(); x.fillStyle = '#E8F0ED'; x.fillRect(cx - R, cy - R, R * 2, R * 2);
  if (photo) { const k = Math.max((R * 2) / photo.width, (R * 2) / photo.height); const w = photo.width * k, h = photo.height * k; x.drawImage(photo, cx - w / 2, cy - h / 2 - (h > R * 2 ? Math.min((h - R * 2) * 0.12, 30) : 0), w, h); }
  x.restore(); star(x, cx + R - 10, cy - R + 20, 34, C.gold, 0.2); star(x, cx - R - 20, cy + R - 30, 22, '#fff', 0.4);
  // teks (kanan)
  const tx = 640, tw = W - tx - 90; x.fillStyle = '#fff';
  const ns = fit(x, d.name, tw, 76, 800, 44); x.font = `800 ${ns}px Poppins, sans-serif`; const nl = wrap(x, d.name, tw).slice(0, 2); let y = 300; for (const l of nl) { x.fillText(l, tx, y); y += ns * 1.15; }
  y += 6;
  // Nomor ID
  const idTxt = d.member_no || '-'; x.font = '700 36px Poppins, sans-serif'; const iw = x.measureText(idTxt).width + 150; x.fillStyle = C.gold; rr(x, tx, y, iw, 66, 33); x.fill();
  x.fillStyle = C.ink; x.font = '600 26px Poppins, sans-serif'; x.fillText('ID', tx + 28, y + 43); x.font = '700 36px Poppins, sans-serif'; x.fillText(idTxt, tx + 84, y + 46); y += 66 + 52;
  // Posisi + rincian
  const ps = fit(x, d.posisi, tw - 70, 44, 700, 30); x.font = `700 ${ps}px Poppins, sans-serif`; const pw = x.measureText(d.posisi).width + 70; x.fillStyle = '#fff'; rr(x, tx, y, pw, ps + 34, (ps + 34) / 2); x.fill(); x.fillStyle = C.g1; x.fillText(d.posisi, tx + 35, y + ps + 7); y += ps + 34 + 40;
  x.fillStyle = 'rgba(255,255,255,.95)'; x.font = '600 36px Poppins, sans-serif';
  for (const r of d.rincian) for (const l of wrap(x, r, tw)) { x.fillText(l, tx, y); y += 50; }
  return cv;
}

export default async function (el) {
  el.innerHTML = '<div class="pagehead"><div><h2>ID Card Digital</h2><p>Kartu identitas digital Anda. Unduh sebagai gambar untuk dibagikan.</p></div></div><div id="ic-box"><div class="skeleton">Memuat dampak…</div></div>';
  const box = el.querySelector('#ic-box');
  let d; try { d = await api('/idcard'); } catch (e) { box.innerHTML = `<div class="card empty"><b>ID Card belum tersedia</b>${esc(e.message)}<div class="mt"><a class="btn" href="#/profile">Lengkapi Profil</a></div></div>`; return; }
  box.innerHTML = `<div class="ic-wrap"><canvas id="ic-cv" class="ic-cv" aria-label="ID Card Digital ${esc(d.name)}"></canvas></div>
    <div class="acts ic-acts"><a class="btn ghost" href="#/profile">${icon('chevleft')} Kembali ke Profil</a><button class="btn" id="ic-dl">${icon('download')} Unduh ID Card</button></div>`;
  const cv = el.querySelector('#ic-cv'); await draw(cv, d);
  el.querySelector('#ic-dl').onclick = () => cv.toBlob((blob) => {
    if (!blob) return toast('Gagal membuat gambar', 'error');
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `ID-Card-${(d.member_no || 'Rangkulan')}-${d.name.replace(/[^A-Za-z0-9]+/g, '-')}.png`; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); toast('ID Card diunduh');
  }, 'image/png');
}
