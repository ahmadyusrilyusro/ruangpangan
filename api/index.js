'use strict';
/* Entry serverless Vercel. DEMO: disk Vercel bersifat sementara (/tmp), data tidak permanen. */
process.env.DATA_DIR = process.env.DATA_DIR || '/tmp/ruangpangan';
const app = require('../server/index.js');
if (process.env.DEMO_SEED === '1') { try { require('../server/seed-demo.js')(); } catch (e) { console.error('Seed demo gagal:', e.message); } }
module.exports = app;
