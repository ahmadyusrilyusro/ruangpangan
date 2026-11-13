'use strict';
/* Entry serverless Vercel. Database: Postgres (DATABASE_URL); foto: Vercel Blob (BLOB_READ_WRITE_TOKEN).
   DATA_DIR hanya dipakai untuk berkas sementara (kunci JWT bila JWT_SECRET tidak diatur). */
process.env.DATA_DIR = process.env.DATA_DIR || '/tmp/ruangpangan';
const app = require('../server/index.js');
if (process.env.DEMO_SEED === '1') require('../server/db').ready().then(() => require('../server/seed-demo.js')()).catch((e) => console.error('Seed demo gagal:', e.message));
module.exports = app;
