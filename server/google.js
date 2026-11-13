'use strict';
/* Login dengan Google (OAuth 2.0 / OIDC, Authorization Code + PKCE).
   Hanya email yang SUDAH didaftarkan administrator di tabel users yang dapat masuk. */
const crypto = require('crypto');
const express = require('express');
const jwt = require('jsonwebtoken');
const { q1, audit } = require('./db');

const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const b64u = (b) => Buffer.from(b).toString('base64url');
const enabled = () => !!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);

module.exports = function googleRouter({ secret, startSession }) {
  const r = express.Router();
  const redirectUri = (req) => process.env.GOOGLE_REDIRECT_URI || `${req.protocol}://${req.get('host')}/api/auth/google/callback`;
  const cookie = (req, n) => (req.headers.cookie || '').split(';').map((s) => s.trim().split('=')).find((p) => p[0] === n)?.[1];
  const fail = (res, msg) => { res.append('Set-Cookie', 'rp_oauth=; HttpOnly; SameSite=Lax; Path=/api/auth; Max-Age=0'); res.redirect('/login?login_error=' + encodeURIComponent(msg)); };

  r.get('/auth/config', async (req, res) => res.json({ google: enabled() }));

  r.get('/auth/google', async (req, res) => {
    if (!enabled()) return fail(res, 'Login Google belum dikonfigurasi');
    const state = b64u(crypto.randomBytes(24)), verifier = b64u(crypto.randomBytes(48)), nonce = b64u(crypto.randomBytes(16));
    const token = jwt.sign({ state, verifier, nonce }, secret, { expiresIn: '10m' });
    // SameSite=Lax: dibutuhkan agar cookie ikut terkirim saat Google mengarahkan kembali (navigasi lintas-situs)
    res.append('Set-Cookie', `rp_oauth=${token}; HttpOnly; SameSite=Lax; Path=/api/auth; Max-Age=600${req.secure ? '; Secure' : ''}`);
    const p = new URLSearchParams({ client_id: process.env.GOOGLE_CLIENT_ID, redirect_uri: redirectUri(req), response_type: 'code', scope: 'openid email profile',
      state, nonce, code_challenge: b64u(crypto.createHash('sha256').update(verifier).digest()), code_challenge_method: 'S256', prompt: 'select_account' });
    res.redirect(`${AUTH_URL}?${p}`);
  });

  r.get('/auth/google/callback', async (req, res) => {
    try {
      if (!enabled()) return fail(res, 'Login Google belum dikonfigurasi');
      if (req.query.error) return fail(res, 'Login Google dibatalkan');
      let saved; try { saved = jwt.verify(cookie(req, 'rp_oauth') || '', secret); } catch { return fail(res, 'Sesi login kedaluwarsa, coba lagi'); }
      if (!req.query.code || req.query.state !== saved.state) return fail(res, 'Permintaan login tidak valid');
      const tr = await fetch(TOKEN_URL, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ code: String(req.query.code), client_id: process.env.GOOGLE_CLIENT_ID, client_secret: process.env.GOOGLE_CLIENT_SECRET, redirect_uri: redirectUri(req), grant_type: 'authorization_code', code_verifier: saved.verifier }) });
      const tok = await tr.json().catch(() => ({}));
      if (!tr.ok || !tok.id_token) return fail(res, 'Google menolak permintaan login');
      // id_token diterima langsung dari endpoint token Google via TLS → validasi klaim (OIDC Core §3.1.3.7)
      const c = JSON.parse(Buffer.from(tok.id_token.split('.')[1], 'base64url').toString());
      if (!['https://accounts.google.com', 'accounts.google.com'].includes(c.iss) || c.aud !== process.env.GOOGLE_CLIENT_ID || c.exp * 1000 < Date.now() || c.nonce !== saved.nonce) return fail(res, 'Token Google tidak valid');
      if (!c.email || c.email_verified !== true) return fail(res, 'Email Google belum terverifikasi');
      const u = await q1('SELECT * FROM users WHERE lower(email)=? AND active=1', String(c.email).toLowerCase());
      if (!u) { await audit({ username: c.email }, 'LOGIN_GOOGLE_DITOLAK', 'user', c.email, 'Email belum terdaftar', req.ip); return fail(res, `Email ${c.email} belum terdaftar. Hubungi administrator.`); }
      await audit(u, 'LOGIN_GOOGLE', 'user', u.username, null, req.ip);
      res.append('Set-Cookie', 'rp_oauth=; HttpOnly; SameSite=Lax; Path=/api/auth; Max-Age=0');
      startSession(req, res, u); res.redirect('/#/dashboard');
    } catch (e) { console.error('Google login error:', e.message); fail(res, 'Login Google gagal, coba lagi'); }
  });
  return r;
};
