'use strict';
/* Web Push (VAPID). Kunci di env: VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT (mailto:… atau https://…). Tanpa kunci, pengiriman dilewati tanpa error. */
const express = require('express');
const webpush = require('web-push');
const { q, q1, run, tx, onInit, nowStr } = require('./db');
const { bad, str } = require('./logic');

onInit(() => tx(async () => { await run('CREATE TABLE IF NOT EXISTS push_subs(id SERIAL PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, endpoint TEXT UNIQUE NOT NULL, p256dh TEXT NOT NULL, auth TEXT NOT NULL, created_at TEXT NOT NULL)'); }));
const PUB = () => process.env.VAPID_PUBLIC_KEY, PRIV = () => process.env.VAPID_PRIVATE_KEY, configured = () => !!(PUB() && PRIV());
let ready = false;
const init = () => { if (!ready && configured()) { webpush.setVapidDetails(process.env.VAPID_SUBJECT || 'mailto:admin@example.org', PUB(), PRIV()); ready = true; } return ready; };

async function sendToUsers(userIds, payload) {
  if (!userIds.length || !init()) return { sent: 0 };
  const subs = await q(`SELECT id,endpoint,p256dh,auth FROM push_subs WHERE user_id IN (${userIds.map(() => '?').join(',')})`, ...userIds); const body = JSON.stringify(payload); let sent = 0;
  await Promise.allSettled(subs.map(async (s) => {
    try { await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, body, { TTL: 86400, timeout: 8000 }); sent++; }
    catch (e) { if (e.statusCode === 404 || e.statusCode === 410) await run('DELETE FROM push_subs WHERE id=?', s.id).catch(() => {}); }
  }));
  return { sent };
}
/* semua akun yang tertaut ke anggota Ruang Pangan (Aksanara) aktif: lewat Nomor ID di Struktur Organisasi atau nama akun yang sama */
async function aksanaraUserIds() {
  const rows = await q("SELECT DISTINCT u.id FROM users u WHERE u.role<>'alumni' AND (u.member_no IN (SELECT member_no FROM org_members WHERE status='Aktif' AND org='Ruang Pangan' AND period LIKE 'Aksanara%' AND member_no IS NOT NULL) OR u.name IN (SELECT name FROM org_members WHERE status='Aktif' AND org='Ruang Pangan' AND period LIKE 'Aksanara%'))");
  return rows.map((x) => x.id);
}
const notifyAksanara = async (payload) => { try { return await sendToUsers(await aksanaraUserIds(), payload); } catch { return { sent: 0 }; } }; // kegagalan push tidak boleh menggagalkan penyimpanan aktivitas

function router() {
  const r = express.Router();
  r.get('/push/status', (req, res) => res.json({ configured: configured(), key: PUB() || null }));
  r.post('/push/subscribe', async (req, res) => {
    const ep = str(req.body.endpoint, 600), k = req.body.keys || {}; if (!/^https:\/\//.test(ep || '') || !str(k.p256dh, 200) || !str(k.auth, 100)) throw bad('Langganan tidak valid');
    await run('INSERT INTO push_subs(user_id,endpoint,p256dh,auth,created_at) VALUES(?,?,?,?,?) ON CONFLICT(endpoint) DO UPDATE SET user_id=excluded.user_id, p256dh=excluded.p256dh, auth=excluded.auth', req.user.id, ep, k.p256dh, k.auth, nowStr()); res.status(201).json({ ok: true });
  });
  r.post('/push/unsubscribe', async (req, res) => { await run('DELETE FROM push_subs WHERE endpoint=? AND user_id=?', str(req.body.endpoint, 600) || '', req.user.id); res.json({ ok: true }); });
  r.post('/push/test', async (req, res) => { if (!configured()) throw bad('Kunci push belum dipasang'); res.json(await sendToUsers([req.user.id], { title: 'Rangkulan', body: 'Notifikasi berhasil diaktifkan.', url: '/', tag: 'uji' })); });
  return r;
}
module.exports = { router, notifyAksanara, sendToUsers };
