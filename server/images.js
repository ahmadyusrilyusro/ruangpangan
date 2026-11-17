'use strict';
/* Kompresi gambar di server: semua foto yang diunggah diperkecil (dimensi maks.) dan disimpan sebagai WebP
   agar hemat penyimpanan. Berlaku walaupun klien tidak mengompres. PDF dibiarkan apa adanya. */
let sharpLib; const sharp = (...a) => (sharpLib || (sharpLib = require('sharp')))(...a); // dimuat saat dipakai: kegagalan modul tidak menjatuhkan seluruh API

const MAX_BYTES = 5 * 1024 * 1024; // batas per berkas yang diunggah (sebelum dikompres)
const sniff = (b) => (b[0] === 0xff && b[1] === 0xd8 ? 'jpg' : b.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) ? 'png' : b.slice(0, 4).toString() === 'RIFF' && b.slice(8, 12).toString() === 'WEBP' ? 'webp' : b.slice(4, 8).toString() === 'ftyp' && /^(hei|mif1|msf1)/.test(b.slice(8, 12).toString()) ? 'heic' : b.slice(0, 3).toString() === 'GIF' ? 'gif' : b.slice(0, 4).toString() === '%PDF' ? 'pdf' : null);

/* → { buffer, ext } ; gambar selalu menjadi .webp (putar sesuai EXIF, metadata dibuang, sisi terpanjang <= maxDim) */
async function compress(buffer, ext, maxDim = 1600) {
  if (ext === 'pdf') return { buffer, ext };
  try {
    const out = await sharp(buffer, { animated: ext === 'gif', limitInputPixels: 80e6 }).rotate()
      .resize({ width: maxDim, height: maxDim, fit: 'inside', withoutEnlargement: true }).webp({ quality: 78, effort: 4 }).toBuffer();
    return { buffer: out.length < buffer.length || ext !== 'webp' ? out : buffer, ext: 'webp' };
  } catch (_) { const e = new Error('Gambar tidak dapat diproses; pastikan berkas adalah foto yang valid'); e.status = 400; throw e; }
}
module.exports = { compress, sniff, MAX_BYTES };
