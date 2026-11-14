'use strict';
/* Penyimpanan berkas unggahan.
   - BLOB_READ_WRITE_TOKEN ada  → Vercel Blob (privat; dilayani lewat server sehingga tetap wajib login)
   - tidak ada                  → disk lokal UPLOAD_DIR (pengembangan/uji)
   Basis data hanya menyimpan nama berkas (uuid.ext), sama di kedua mode. */
const fs = require('fs');
const path = require('path');
const { Readable } = require('stream');
const { UPLOAD_DIR } = require('./db');

const MIME = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', pdf: 'application/pdf' };
const BLOB = !!process.env.BLOB_READ_WRITE_TOKEN;
const blob = () => require('@vercel/blob');
const key = (name) => 'uploads/' + name;

async function put(name, buffer) {
  if (BLOB) { await blob().put(key(name), buffer, { access: 'private', contentType: MIME[name.split('.').pop()] || 'application/octet-stream', addRandomSuffix: false, allowOverwrite: false }); return; }
  await fs.promises.writeFile(path.join(UPLOAD_DIR, name), buffer);
}
async function remove(name) {
  try { if (BLOB) await blob().del(key(name)); else await fs.promises.rm(path.join(UPLOAD_DIR, name), { force: true }); } catch (_) { /* abaikan */ }
}
async function exists(name) {
  if (BLOB) { try { await blob().head(key(name)); return true; } catch (_) { return false; } }
  return fs.existsSync(path.join(UPLOAD_DIR, name));
}
/* mengalirkan berkas ke respons; false bila tidak ada */
async function send(res, name) {
  const type = MIME[name.split('.').pop()] || 'application/octet-stream';
  const hdr = { 'Cache-Control': 'private, max-age=3600', 'Content-Disposition': 'inline', 'Content-Type': type };
  if (BLOB) {
    let r; try { r = await blob().get(key(name), { access: 'private' }); } catch (_) { return false; }
    if (!r || r.statusCode !== 200 || !r.stream) return false;
    res.set(hdr); Readable.fromWeb(r.stream).pipe(res); return true;
  }
  const f = path.join(UPLOAD_DIR, name); if (!fs.existsSync(f)) return false;
  res.set(hdr); fs.createReadStream(f).pipe(res); return true;
}
module.exports = { put, remove, send, exists, BLOB };
