import { esc, icon, fmtDate, empty, field, modal, toast, busy, can, uuid, state, confirmBox, opts } from './core.js';
import { multiPick } from './foodrescue.js';

/* Presensi: Kesekretariatan (GPS + geser-tahan) dan Aktivitas (QR berganti 8 detik, pindai dengan kamera).
   Satu HP = satu akun dan satu akun = satu HP: ID perangkat disimpan di cookie (server) dan localStorage (cadangan), dikirim lewat header X-Device-Id. */
const HARI = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'], BLN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
const tgl = (v) => { const d = new Date(v + 'T00:00:00Z'); return `${HARI[d.getUTCDay()]}, ${d.getUTCDate()} ${BLN[d.getUTCMonth()]} ${d.getUTCFullYear()}`; };
const store = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* abaikan */ } } };

async function papi(url, { method = 'GET', body, key } = {}) {
  const headers = {}; const dev = store.get('rp-dev'); if (dev) headers['X-Device-Id'] = dev;
  if (body !== undefined) headers['Content-Type'] = 'application/json'; if (key) headers['X-Idempotency-Key'] = key;
  let r; try { r = await fetch('/api/presensi' + url, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined, credentials: 'same-origin' }); } catch { throw new Error('Tidak dapat terhubung ke server. Periksa koneksi Anda.'); }
  const data = await r.json().catch(() => ({}));
  if (r.status === 401) { window.dispatchEvent(new Event('unauth')); throw new Error(data.error || 'Sesi berakhir'); }
  if (!r.ok) throw new Error(data.error || 'Terjadi kesalahan');
  if (data.device_id) store.set('rp-dev', data.device_id);
  return data;
}
const libs = {};
const loadLib = (src) => libs[src] || (libs[src] = new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => { delete libs[src]; no(new Error('Gagal memuat pustaka. Periksa koneksi Anda.')); }; document.head.append(s); }));
const head = (title, sub) => `<div class="pagehead"><div><h2>${esc(title)}</h2><p>${esc(sub)}</p></div></div>`;
const receipt = (rows) => `<dl class="kv">${rows.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${v == null || v === '' ? '–' : esc(v)}</dd>`).join('')}</dl>`;

/* ================= Kesekretariatan ================= */
const getPos = () => new Promise((ok, no) => (navigator.geolocation ? navigator.geolocation.getCurrentPosition(ok, no, { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }) : no({ code: 0 })));
const gpsMsg = (e) => (e?.code === 1 ? 'Izin lokasi ditolak. Nyalakan GPS dan izinkan akses lokasi untuk Rangkulan di pengaturan browser.' : e?.code === 0 ? 'Perangkat ini tidak mendukung GPS.' : 'Lokasi belum ditemukan. Nyalakan GPS, pastikan sinyal baik, lalu coba lagi.');

/* geser kiri → kanan lalu tahan ±1 detik */
function holdSlider(root, { text, onDone }) {
  root.innerHTML = `<div class="slide off" id="sl" role="button" aria-label="${esc(text)}"><div class="slide-fill"></div><div class="slide-txt">${esc(text)}</div><div class="slide-knob" id="sk">${icon('chevright')}</div></div>`;
  const sl = root.querySelector('#sl'), kn = root.querySelector('#sk'), fill = root.querySelector('.slide-fill'); let sx = 0, max = 0, down = false, timer = null, done = false;
  const set = (x) => { kn.style.transform = `translateX(${x}px)`; fill.style.width = x + kn.offsetWidth / 2 + 'px'; };
  const reset = () => { clearTimeout(timer); timer = null; sl.classList.remove('holding'); kn.style.transition = fill.style.transition = 'all .25s'; set(0); setTimeout(() => { kn.style.transition = fill.style.transition = ''; }, 260); };
  kn.onpointerdown = (e) => { if (done || sl.classList.contains('off')) return; down = true; sx = e.clientX; max = sl.clientWidth - kn.offsetWidth - 4; kn.setPointerCapture(e.pointerId); e.preventDefault(); };
  kn.onpointermove = (e) => {
    if (!down) return; const x = Math.max(0, Math.min(max, e.clientX - sx)); set(x);
    if (x >= max - 2) { if (!timer) { sl.classList.add('holding'); timer = setTimeout(async () => { done = true; down = false; sl.classList.remove('holding'); sl.classList.add('ok'); try { await onDone(); } catch { done = false; sl.classList.remove('ok'); reset(); } }, 1000); } }
    else if (timer) { clearTimeout(timer); timer = null; sl.classList.remove('holding'); }
  };
  const up = () => { if (!down) return; down = false; if (!done) reset(); };
  kn.onpointerup = up; kn.onpointercancel = up; kn.oncontextmenu = (e) => e.preventDefault();
  return { enable: (on) => sl.classList.toggle('off', !on), reset: () => { done = false; sl.classList.remove('ok'); reset(); } };
}

export async function sekret(el) {
  el.innerHTML = head('Presensi – Kesekretariatan', 'Catat kunjungan Anda ke sekretariat. Satu kali per hari, harus berada di sekitar lokasi Yayasan dengan GPS menyala.') + '<div class="skeleton">Memuat…</div>';
  const d = await papi('/sekret');
  const done = (r) => `<div class="card" style="text-align:center"><div style="color:var(--primary);margin-bottom:6px">${icon('check')}</div><h3 style="font-size:16px">Presensi sekretariat tercatat</h3>${receipt([['Tanggal', tgl(r.tgl)], ['Jam', r.jam], ['Nama Food Hero', r.nama || state.user.name], ['RP ID', r.member_no || state.user.member_no], ['Tujuan ke sekret', r.tujuan]])}</div>`;
  const riwayat = d.riwayat.length ? `<div class="card flush"><div class="table-wrap"><table class="t"><thead><tr><th>Tanggal</th><th>Jam</th><th>Tujuan</th><th>Jarak</th></tr></thead><tbody>${d.riwayat.map((x) => `<tr><td>${fmtDate(x.tgl)}</td><td>${esc(x.jam)}</td><td>${esc(x.tujuan)}</td><td>${x.jarak_m == null ? '–' : x.jarak_m >= 1000 ? (x.jarak_m / 1000).toFixed(1) + ' km' : x.jarak_m + ' m'}</td></tr>`).join('')}</tbody></table></div></div>` : '<div class="card empty"><b>Belum ada riwayat</b>Kunjungan Anda ke sekretariat akan tampil di sini.</div>';
  el.innerHTML = head('Presensi – Kesekretariatan', 'Catat kunjungan Anda ke sekretariat. Satu kali per hari, harus berada di sekitar lokasi Yayasan dengan GPS menyala.') + `<div class="presensi-wrap"><div id="pform"></div><h3 style="font-size:14px;margin:22px 0 10px">Riwayat saya</h3>${riwayat}</div>${d.can_all ? '<div id="pall" style="margin-top:26px"></div>' : ''}`;
  const box = el.querySelector('#pform');
  if (d.hari_ini) box.innerHTML = done({ ...d.hari_ini, nama: state.user.name, member_no: state.user.member_no });
  else if (!d.configured) box.innerHTML = '<div class="alert warn">Lokasi sekretariat belum diatur. Minta administrator mengisinya di Pengaturan › Presensi.</div>';
  else {
    const key = uuid();
    box.innerHTML = `<div class="card"><div class="alert err" id="pe" hidden></div>${field('Tujuan kehadiran di sekret', '<input class="in" id="pt" maxlength="120" placeholder="mis. Rapat tim Social Impact" autocomplete="off">', { req: 1, hint: 'Isian singkat.' })}
      <div class="gps" id="pg"><span class="small muted">Mencari lokasi…</span></div><div id="ps" style="margin-top:16px"></div></div>`;
    const $ = (s) => box.querySelector(s); let ready = false;
    const sl = holdSlider($('#ps'), { text: 'Geser ke kanan dan tahan untuk presensi', onDone: async () => {
      $('#pe').hidden = true;
      try {
        const p = await getPos(); const r = await papi('/sekret', { method: 'POST', key, body: { tujuan: $('#pt').value, lat: p.coords.latitude, lng: p.coords.longitude, akurasi: p.coords.accuracy } });
        box.innerHTML = done(r); toast('Presensi sekretariat tercatat'); sekret(el);
      } catch (e) { const x = $('#pe'); x.hidden = false; x.textContent = e.code ? gpsMsg(e) : e.message; throw e; }
    } });
    const upd = () => sl.enable(ready && $('#pt').value.trim().length >= 3); $('#pt').oninput = upd;
    const locate = async () => {
      $('#pg').innerHTML = '<span class="small muted">Mencari lokasi…</span>'; ready = false; upd();
      try { const p = await getPos(); ready = true; $('#pg').innerHTML = `<span class="small" style="color:var(--primary)">${icon('check')} GPS aktif · akurasi ±${Math.round(p.coords.accuracy)} m</span>`; }
      catch (e) { $('#pg').innerHTML = `<div class="alert warn" style="margin:0">${esc(gpsMsg(e))}</div><button class="btn ghost" id="pr" style="margin-top:8px">Coba lagi</button>`; $('#pr').onclick = locate; }
      upd();
    };
    locate();
  }
  if (d.can_all) rekapSekret(el.querySelector('#pall'));
}
async function rekapSekret(el) {
  el.innerHTML = '<h3 style="font-size:14px;margin:0 0 10px">Rekap kunjungan sekretariat</h3><div class="toolbar"><div>' + field('Dari', '<input class="in" type="date" id="rf">') + '</div><div>' + field('Sampai', '<input class="in" type="date" id="rt">') + '</div></div><div id="rl"></div>';
  const load = async () => {
    const f = el.querySelector('#rf').value, t = el.querySelector('#rt').value; const r = await papi('/sekret/semua' + (f && t ? `?from=${f}&to=${t}` : ''));
    el.querySelector('#rf').value = r.from; el.querySelector('#rt').value = r.to;
    el.querySelector('#rl').innerHTML = r.rows.length ? `<div class="card flush"><div class="table-wrap"><table class="t"><thead><tr><th>Tanggal</th><th>Jam</th><th>Nama</th><th>RP ID</th><th>Tujuan</th></tr></thead><tbody>${r.rows.map((x) => `<tr><td>${fmtDate(x.tgl)}</td><td>${esc(x.jam)}</td><td>${esc(x.name)}</td><td>${esc(x.member_no || '–')}</td><td>${esc(x.tujuan)}</td></tr>`).join('')}</tbody></table></div></div><p class="small muted">${r.rows.length} kunjungan.</p>` : '<div class="card empty"><b>Tidak ada kunjungan</b>Pada rentang tanggal ini.</div>';
  };
  el.querySelector('#rf').onchange = el.querySelector('#rt').onchange = load; await load();
}

/* ================= Aktivitas ================= */
export async function aktivitas(el) {
  const sub = 'Koordinator menampilkan QR (berganti tiap 8 detik); anggota memilih aktivitas lalu memindai QR dengan kamera.';
  el.innerHTML = head('Presensi – Aktivitas', sub) + '<div class="skeleton">Memuat…</div>';
  const d = await papi('/aktivitas'); const reload = () => aktivitas(el);
  const card = (a) => `<div class="card pa-card"><div style="display:flex;gap:8px;align-items:flex-start;flex-wrap:wrap"><div style="flex:1;min-width:200px"><b>${esc(a.title)}</b><div class="small muted">${esc(a.label)} · ${esc(a.code)}</div><div class="small">${tgl(a.date)}${a.start ? ' · patokan ' + esc(a.start) : ''}${a.hari_ini ? ' · <b style="color:var(--primary)">Hari ini</b>' : ''}</div><div class="small muted">Koordinator: ${esc(a.coordinator)}</div></div><div class="pa-act">
      ${a.mine ? `<span class="badge ${a.mine.status === 'Tepat Waktu' ? 'b-ok' : 'b-warn'}">Hadir ${esc(a.mine.jam)} · ${esc(a.mine.status)}</span>` : ''}
      ${!a.hari_ini ? '<span class="small muted">Presensi dibuka pada hari pelaksanaan</span>' : ''}
      ${a.hari_ini && (a.can_operate || a.can_run || !a.sesi) ? `<button class="btn" data-op="${a.src}:${a.id}">${icon('eye')} ${a.sesi && a.mine ? 'Tampilkan QR' : 'Buka QR'}</button>` : ''}
      ${a.hari_ini && !a.mine && !a.can_operate && !a.can_run && a.sesi?.status === 'Buka' ? `<button class="btn" data-sc="${a.src}:${a.id}">${icon('camera')} Presensi</button>` : ''}
      ${a.hari_ini && !a.mine && !a.can_operate && !a.can_run && a.sesi && a.sesi.status !== 'Buka' ? '<span class="small muted">Presensi sudah ditutup</span>' : ''}
      ${a.sesi ? `<span class="small muted">${a.sesi.hadir} hadir · patokan ${esc(a.sesi.patokan)}</span>` : ''}</div></div></div>`;
  el.innerHTML = head('Presensi – Aktivitas', sub) + (d.rows.length ? `<div class="pa-list">${d.rows.map(card).join('')}</div>` : '<div class="card empty"><b>Belum ada aktivitas</b>Aktivitas yang direncanakan dalam 2 minggu ke depan tampil di sini. Aktivitas ditambahkan lewat menu Food Rescue, Food Drive, Delegasi, Kemitraan, Pendanaan, atau Event.</div>');
  const find = (v) => d.rows.find((a) => `${a.src}:${a.id}` === v);
  try { await (await import('./rapat.js')).presensiRapat(el, reload); } catch (_) { /* rapat tidak wajib tampil */ }
  el.onclick = (e) => { const b = e.target.closest('[data-op],[data-sc]'); if (!b) return; if (b.dataset.op) operatorScreen(find(b.dataset.op), reload); else scanScreen(find(b.dataset.sc), reload); };
}

/* ---- layar koordinator: membuka QR = presensi koordinator; QR berganti 8 detik ---- */
function operatorScreen(a, onDone) {
  let alive = true, timer = null, tick = null, gen = 0;
  const m = modal(a.title, '<div id="ob"></div>', { size: 'wide', onClose: () => { alive = false; clearTimeout(timer); clearInterval(tick); onDone(); } });
  const ob = m.el.querySelector('#ob'); const base = `/aktivitas/${a.src}/${a.id}`;
  const setup = () => {
    ob.innerHTML = `<div class="alert err" id="oe" hidden></div><p class="small muted" style="margin-top:0">${esc(a.label)} · ${esc(a.code)} · ${tgl(a.date)}</p>
      <dl class="kv"><dt>Jam patokan</dt><dd><b>${a.start ? esc(a.start) : '–'}</b> (ditetapkan saat aktivitas dibuat)</dd></dl>
      ${a.pengganti ? '<div class="alert warn small"><b>Pengingat:</b> Anda bukan koordinator aktivitas ini. Lanjutkan hanya bila koordinator berhalangan hadir; Anda yang tercatat membuka presensi.</div>' : ''}
      ${a.start ? '<div class="alert info small">Dengan membuka QR, kehadiran Anda tercatat <b>sekarang</b>: <b>Tepat Waktu</b> bila sampai jam patokan, <b>Terlambat</b> bila sesudahnya. QR tetap dapat dibuka walau sudah lewat jam patokan, dan peserta yang memindai sesudah jam patokan berstatus Terlambat.</div>' : '<div class="alert warn">Jam patokan aktivitas belum diisi. Minta admin atau pembuat aktivitas mengisinya lewat Ubah aktivitas.</div>'}
      <div style="margin-top:16px"><button class="btn" id="og" ${a.start ? '' : 'disabled'}>${a.pengganti ? 'Ya, koordinator berhalangan. Buka QR dan catat kehadiran saya' : 'Buka QR dan catat kehadiran saya'}</button></div>`;
    ob.querySelector('#og').onclick = (e) => busy(e.target, async () => {
      const er = ob.querySelector('#oe'); er.hidden = true;
      try { const r = await papi(base + '/sesi', { method: 'POST', key: uuid(), body: a.pengganti ? { confirm_pengganti: true } : undefined }); if (r.hadir) toast(`Kehadiran Anda tercatat pukul ${r.hadir.jam} (${r.hadir.status})`); show(); } catch (x) { er.hidden = false; er.textContent = x.message; }
    });
  };
  const show = async () => {
    await loadLib('/vendor/qrcode.js');
    ob.innerHTML = `<div class="qr-wrap"><div class="qr-box"><img id="qi" alt="QR presensi" width="300" height="300"><div class="qr-off" id="qo" hidden>Presensi ditutup</div></div><div class="qr-bar"><i id="qb"></i></div><div class="small muted" id="qm" style="text-align:center">Memuat…</div></div>
      <div class="qr-acts"><button class="btn ghost" id="qc">Tutup presensi</button></div>
      <h3 style="font-size:14px;margin:18px 0 8px">Sudah hadir <span id="qn" class="badge b-gray">0</span></h3><div id="ql" class="small"></div>`;
    const $ = (s) => ob.querySelector(s); let st = null;
    const draw = (data) => {
      st = data; const open = data.status === 'Buka';
      if (data.token) { const q = qrcode(0, 'M'); q.addData(data.token); q.make(); $('#qi').src = q.createDataURL(6, 4); }
      $('#qi').style.opacity = open ? 1 : .15; $('#qo').hidden = open; $('#qc').textContent = open ? 'Tutup presensi' : 'Buka kembali';
      $('#qm').textContent = open ? `Tepat waktu sampai ${data.patokan} · ${data.code}` : `${data.code} · ditutup`; $('#qn').textContent = data.hadir.length;
      $('#ql').innerHTML = data.hadir.length ? data.hadir.map((h) => `<div style="display:flex;gap:8px;padding:4px 0;border-bottom:1px solid var(--border)"><span style="flex:1">${esc(h.name)} <span class="muted">${esc(h.member_no || '')}</span></span><span>${esc(h.jam)}</span><span class="badge ${h.status === 'Tepat Waktu' ? 'b-ok' : 'b-warn'}">${esc(h.status)}</span></div>`).join('') : '<span class="muted">Belum ada yang presensi.</span>';
      clearInterval(tick); const end = Date.now() + data.ms_next; const bar = $('#qb'); tick = setInterval(() => { if (bar) bar.style.width = Math.max(0, ((end - Date.now()) / 8000) * 100) + '%'; }, 120);
    };
    const g = ++gen;
    const poll = async () => {
      if (!alive || g !== gen) return; let wait = 2500;
      try { const data = await papi(base + '/qr'); if (!alive || g !== gen) return; draw(data); wait = data.status === 'Buka' ? data.ms_next + 120 : 4000; } catch (x) { if (alive && g === gen) $('#qm').textContent = x.message; }
      if (alive && g === gen) timer = setTimeout(poll, wait);
    };
    poll();
    $('#qc').onclick = (e) => busy(e.target, async () => { try { await papi(base + '/tutup', { method: 'POST', body: { buka: st?.status !== 'Buka' } }); clearTimeout(timer); poll(); } catch (x) { toast(x.message, 'error'); } });
  };
  if (a.sesi && a.mine) show().catch((x) => { ob.innerHTML = `<div class="alert err">${esc(x.message)}</div>`; }); else setup();
}

/* ---- layar anggota: kamera otomatis terbuka, pindai QR ---- */
async function scanScreen(a, onDone) {
  let stream = null, alive = true, busyScan = false, raf = 0;
  const stop = () => { alive = false; cancelAnimationFrame(raf); stream?.getTracks().forEach((t) => t.stop()); };
  const m = modal(`Presensi · ${a.title}`, '<div id="sb"></div>', { size: 'sm', onClose: () => { stop(); onDone(); } });
  const sb = m.el.querySelector('#sb');
  const fail = (msg, retry = true) => { sb.innerHTML = `<div class="alert err">${esc(msg)}</div>${retry ? '<button class="btn" id="sr">Pindai lagi</button>' : ''}`; sb.querySelector('#sr')?.addEventListener('click', start); };
  const start = async () => {
    alive = true; busyScan = false;
    sb.innerHTML = '<div class="scan-box"><video id="sv" playsinline muted></video><div class="scan-frame"></div></div><p class="small muted" style="text-align:center;margin:10px 0 0">Arahkan kamera ke QR yang tampil di HP koordinator.</p>';
    try {
      await loadLib('/vendor/jsQR.js');
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('Kamera tidak didukung di browser ini. Buka Rangkulan lewat Chrome atau Safari.');
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 } }, audio: false });
    } catch (e) { return fail(e.name === 'NotAllowedError' ? 'Izin kamera ditolak. Izinkan akses kamera untuk Rangkulan di pengaturan browser, lalu coba lagi.' : e.message || 'Kamera tidak dapat dibuka.'); }
    const v = sb.querySelector('#sv'); v.srcObject = stream; await v.play().catch(() => {});
    const cv = document.createElement('canvas'), cx = cv.getContext('2d', { willReadFrequently: true }); let last = 0;
    const loop = async (t) => {
      if (!alive) return; raf = requestAnimationFrame(loop);
      if (busyScan || t - last < 120 || v.readyState < 2 || !v.videoWidth) return; last = t;
      const w = Math.min(640, v.videoWidth), h = Math.round((w * v.videoHeight) / v.videoWidth); cv.width = w; cv.height = h; cx.drawImage(v, 0, 0, w, h);
      const code = window.jsQR(cx.getImageData(0, 0, w, h).data, w, h, { inversionAttempts: 'dontInvert' });
      if (!code || !/^RP1\./.test(code.data)) return;
      busyScan = true; stop(); sb.innerHTML = '<div class="skeleton">Memproses presensi…</div>';
      try {
        const r = await papi('/scan', { method: 'POST', body: { token: code.data } });
        sb.innerHTML = `<div style="text-align:center"><div style="color:var(--primary)">${icon('check')}</div><h3 style="font-size:16px;margin:6px 0">Presensi berhasil</h3><div style="font-size:34px;font-weight:600;margin:6px 0">${esc(r.jam)}</div><span class="badge ${r.status === 'Tepat Waktu' ? 'b-ok' : 'b-warn'}">${esc(r.status)}</span>${receipt([['Aktivitas', r.title], ['Nama', r.nama], ['RP ID', r.member_no]])}<button class="btn" data-close>Selesai</button></div>`;
        toast(`Presensi ${r.jam} (${r.status})`);
      } catch (x) { fail(x.message); }
    };
    raf = requestAnimationFrame(loop);
  };
  start();
}

/* ================= Admin: Pengaturan › Presensi ================= */
export async function adminPanel(el) {
  if (!can('admin')) { el.innerHTML = '<div class="card empty"><b>Akses terbatas</b></div>'; return; }
  el.innerHTML = '<div class="skeleton">Memuat…</div>';
  const [cfg, acts, dev, bk] = await Promise.all([papi('/config'), papi('/admin/aktivitas'), papi('/admin/devices'), papi('/buka-config')]);
  el.innerHTML = `<div class="card"><h3>Lokasi sekretariat</h3><p class="small muted" style="margin-top:0">Titik pusat presensi Kesekretariatan. Ambil koordinat dari Google Maps (klik kanan pada titik Yayasan, lalu salin angka lintang dan bujur), atau berdiri di sekret dan pakai tombol lokasi saya.</p><div class="alert err" id="ce" hidden></div>
    <div class="fgrid">${field('Lintang (lat)', `<input class="in" id="cl" inputmode="decimal" value="${cfg.configured ? cfg.lat : ''}" placeholder="mis. -5.4295">`, { req: 1 })}${field('Bujur (lng)', `<input class="in" id="cn" inputmode="decimal" value="${cfg.configured ? cfg.lng : ''}" placeholder="mis. 105.2610">`, { req: 1 })}${field('Radius toleransi (meter)', `<input class="in" id="cr" type="number" min="50" max="50000" value="${cfg.radius_m}">`, { req: 1, hint: '2000 m = 2 km.' })}</div>
    <div style="margin-top:14px;display:flex;gap:8px;flex-wrap:wrap"><button class="btn" id="cs">Simpan lokasi</button><button class="btn ghost" id="cg">${icon('flag')} Pakai lokasi saya sekarang</button>${cfg.configured ? `<a class="btn ghost" target="_blank" rel="noopener" href="https://www.google.com/maps?q=${cfg.lat},${cfg.lng}">${icon('external')} Cek di Google Maps</a>` : ''}</div></div>
    <div class="card" style="margin-top:16px"><h3>Kapan QR presensi boleh dibuka</h3><p class="small muted" style="margin-top:0">Per jenis aktivitas: QR (Routine: tombol Mulai Rapat) dapat dibuka pada hari pelaksanaan, mulai sekian menit sebelum jam patokan. Bawaan ${bk.bawaan} menit; Routine 0 menit (tepat jam patokan). Isi 0 bila hanya boleh dibuka tepat jam patokan.</p><div class="alert err" id="be" hidden></div>${[...new Set(bk.rows.map((x) => x.rumpun))].map((g) => `<h4 style="margin:12px 0 6px">${esc(g)}</h4><div class="fgrid">${bk.rows.filter((x) => x.rumpun === g).map((x) => field(x.label, `<input class="in" type="number" min="0" max="720" step="1" data-bk="${esc(x.kunci)}" value="${x.menit ?? x.bawaan}">`, { hint: 'menit sebelum jam patokan' })).join('')}</div>`).join('')}<div style="margin-top:14px"><button class="btn" id="bs">Simpan jendela presensi</button></div></div>
    <div class="card" style="margin-top:16px"><h3>Pemegang QR per aktivitas</h3><p class="small muted" style="margin-top:0">Selain koordinator, Vice President department koordinator, dan admin, Anda dapat menambah nama lain yang boleh menampilkan QR untuk satu aktivitas.</p>${acts.rows.length ? `<div class="table-wrap"><table class="t"><thead><tr><th>Aktivitas</th><th>Tanggal</th><th>Koordinator</th><th>Pemegang QR tambahan</th><th></th></tr></thead><tbody>${acts.rows.map((a) => `<tr><td><b>${esc(a.title)}</b><div class="small muted">${esc(a.label)} · ${esc(a.code)}</div></td><td>${fmtDate(a.date)}</td><td>${esc(a.coordinator)}</td><td>${a.operators.length ? esc(a.operators.join(', ')) : '–'}</td><td><button class="ib" data-op="${a.src}:${a.id}" aria-label="Atur pemegang QR">${icon('pen')}</button></td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">Tidak ada aktivitas terbuka.</p>'}</div>
    <div class="card" style="margin-top:16px"><h3>Perangkat terdaftar (satu akun = satu HP)</h3><p class="small muted" style="margin-top:0">Setiap akun hanya boleh punya satu HP (browser) terdaftar, dan satu HP hanya untuk satu akun. Terdaftar otomatis saat presensi pertama. Lepaskan bila anggota berganti HP atau browser, atau HP berpindah tangan secara sah.</p>${dev.rows.length ? `<div class="table-wrap"><table class="t"><thead><tr><th>Anggota</th><th>RP ID</th><th>Kode</th><th>IP terakhir</th><th>Terakhir dipakai</th><th></th></tr></thead><tbody>${dev.rows.map((x) => `<tr><td>${esc(x.name)}</td><td>${esc(x.member_no || '–')}</td><td>${esc(x.kode)}</td><td>${esc(x.ip || '–')}</td><td>${fmtDate(x.last_at)} ${esc(x.last_at.slice(11, 16))}</td><td><button class="ib" data-dv="${x.id}" aria-label="Lepas perangkat">${icon('x')}</button></td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">Belum ada perangkat terdaftar.</p>'}</div>`;
  const $ = (s) => el.querySelector(s); const again = () => adminPanel(el);
  $('#cs').onclick = (e) => busy(e.target, async () => { const er = $('#ce'); er.hidden = true; try { await papi('/config', { method: 'PUT', body: { lat: $('#cl').value.replace(',', '.'), lng: $('#cn').value.replace(',', '.'), radius_m: $('#cr').value } }); toast('Lokasi sekretariat tersimpan'); again(); } catch (x) { er.hidden = false; er.textContent = x.message; } });
  $('#bs').onclick = (e) => busy(e.target, async () => { const er = $('#be'); er.hidden = true; const nilai = {}; el.querySelectorAll('[data-bk]').forEach((i) => { nilai[i.dataset.bk] = i.value; }); try { await papi('/buka-config', { method: 'PUT', body: { nilai } }); toast('Jendela presensi tersimpan'); again(); } catch (x) { er.hidden = false; er.textContent = x.message; } });
  $('#cg').onclick = (e) => busy(e.target, async () => { try { const p = await getPos(); $('#cl').value = p.coords.latitude.toFixed(6); $('#cn').value = p.coords.longitude.toFixed(6); toast(`Lokasi terisi (akurasi ±${Math.round(p.coords.accuracy)} m). Klik Simpan.`, 'warn'); } catch (x) { toast(gpsMsg(x), 'error'); } });
  el.onclick = async (e) => {
    const o = e.target.closest('[data-op]'), v = e.target.closest('[data-dv]');
    if (o) { const a = acts.rows.find((r) => `${r.src}:${r.id}` === o.dataset.op); const m = modal(`Pemegang QR · ${a.title}`, '<div class="alert err" id="oe" hidden></div><div id="op"></div>', { footer: '<button class="btn ghost" data-close>Batal</button><button class="btn" id="os">Simpan</button>' });
      const pk = multiPick(m.el.querySelector('#op'), { list: acts.people, values: a.operators, label: 'Nama tambahan', addText: 'Tambah Nama', placeholder: 'Ketik atau pilih nama' });
      m.el.querySelector('#os').onclick = (ev) => busy(ev.target, async () => { try { await papi(`/admin/operators/${a.src}/${a.id}`, { method: 'PUT', body: { names: pk.get() } }); toast('Pemegang QR tersimpan'); m.close(); again(); } catch (x) { const er = m.el.querySelector('#oe'); er.hidden = false; er.textContent = x.message; } }); }
    if (v) busy(v, async () => { try { await papi('/admin/devices/' + v.dataset.dv, { method: 'DELETE' }); toast('Perangkat dilepas'); again(); } catch (x) { toast(x.message, 'error'); } });
  };
}

/* Riwayat presensi: aktivitas dan kesekretariatan milik semua orang, dalam satu halaman (dapat dilihat semua anggota) */
export async function riwayat(el) {
  const st = { from: '', to: '', q: '' }; let acts = []; const t = (v) => (v ? esc(String(v).slice(11, 16)) : '–');
  el.innerHTML = `<div class="toolbar"><div class="search">${icon('search')}<input class="in" id="rq" placeholder="Cari nama, aktivitas, atau tujuan…" autocomplete="off"></div><div><label class="f">Dari</label><input class="in" type="date" id="rf"></div><div><label class="f">Sampai</label><input class="in" type="date" id="rt"></div></div><div id="rb"><div class="skeleton">Memuat…</div></div>`;
  const load = async () => {
    const qs = new URLSearchParams(Object.entries(st).filter(([, v]) => v)).toString();
    try {
      const d = await papi('/riwayat' + (qs ? '?' + qs : '')); el.querySelector('#rf').value = d.from; el.querySelector('#rt').value = d.to;
      const tbl = (h, rows, ttl, none) => `<h3 style="font-size:14px;margin:18px 0 8px">${ttl} <span class="muted small">(${rows.length})</span></h3>` + (rows.length ? `<div class="card flush"><div class="table-wrap"><table class="t"><thead><tr>${h.map((x) => `<th>${x}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div></div>` : `<div class="card">${empty('Belum ada riwayat', none)}</div>`);
      acts = d.aktivitas;
      el.querySelector('#rb').innerHTML = tbl(['Tanggal', 'Aktivitas', 'Hadir', ''], d.aktivitas.map((x, i) => `<tr data-i="${i}" style="cursor:pointer"><td>${fmtDate(x.act_date)}</td><td><b>${esc(x.title)}</b><div class="small muted">${esc(x.act_code || '')}</div></td><td>${x.hadir} orang</td><td><div class="acts"><button class="ib" data-i="${i}" aria-label="Lihat detail kehadiran" title="Lihat detail">${icon('eye')}</button>${can('admin') ? `<button class="ib" data-da="${i}" aria-label="Hapus riwayat" title="Hapus">${icon('x')}</button>` : ''}</div></td></tr>`), 'Presensi Aktivitas', 'Presensi aktivitas pada rentang ini akan tampil di sini.')
      + tbl(['Tanggal', 'Nama', 'Jam', 'Tujuan', ''], d.sekret.map((x) => `<tr><td>${fmtDate(x.tgl)}</td><td>${esc(x.name)}</td><td>${esc(x.jam)}</td><td>${esc(x.tujuan)}</td><td>${can('admin') ? `<button class="ib" data-ds="${esc(x.code)}" aria-label="Hapus riwayat" title="Hapus">${icon('x')}</button>` : ''}</td></tr>`), 'Presensi Kesekretariatan', 'Presensi sekretariat pada rentang ini akan tampil di sini.');
    } catch (e) { el.querySelector('#rb').innerHTML = `<div class="card empty"><b>Gagal memuat</b>${esc(e.message)}</div>`; }
  };
  let tm; el.querySelector('#rq').oninput = (e) => { st.q = e.target.value.trim(); clearTimeout(tm); tm = setTimeout(load, 300); };
  el.querySelector('#rf').onchange = (e) => { st.from = e.target.value; load(); }; el.querySelector('#rt').onchange = (e) => { st.to = e.target.value; load(); };
  el.querySelector('#rb').addEventListener('click', async (e) => { const bd = e.target.closest('[data-da],[data-ds]'); if (!bd) return; e.stopImmediatePropagation(); const x = bd.dataset.da != null ? acts[+bd.dataset.da] : null;
    const why = await confirmBox({ title: 'Hapus riwayat presensi?', message: x ? `Seluruh presensi <b>${esc(x.title)}</b> (${x.hadir} orang) dihapus.` : 'Presensi kesekretariatan ini dihapus.', confirmText: 'Hapus', danger: true, reasonLabel: 'Alasan penghapusan' }); if (!why) return;
    try { await papi(x ? `/admin/riwayat/${x.src}/${x.act_id}` : `/admin/riwayat/sekret/${encodeURIComponent(bd.dataset.ds)}`, { method: 'DELETE', body: { alasan: why } }); toast('Riwayat presensi dihapus'); load(); } catch (er) { toast(er.message, 'error'); } }, true);
  el.querySelector('#rb').addEventListener('click', (e) => { const r = e.target.closest('[data-i]'); const x = r && acts[+r.dataset.i]; if (!x) return;
    modal(x.title, `<p class="small muted" style="margin:0 0 10px">${fmtDate(x.act_date)} · ${esc(x.act_code || '')} · ${x.hadir} orang hadir</p><div class="table-wrap"><table class="t"><thead><tr><th>Nama</th><th>Jam</th><th>Status</th></tr></thead><tbody>${x.orang.map((o) => `<tr><td>${esc(o.name)}</td><td>${t(o.scan_at)}</td><td>${esc(o.status || '')}</td></tr>`).join('')}</tbody></table></div>`, { size: 'wide', footer: `${can('admin') && x.src ? '<button class="btn ghost" id="rk">Kelola presensi</button>' : ''}<span style="flex:1"></span><button class="btn" data-close>Tutup</button>` }).el.querySelector('#rk')?.addEventListener('click', () => kelolaPresensi(x.src, x.act_id, load)); });
  await load();
}

/* Admin: koreksi presensi aktivitas (ubah status, tambah anggota, hapus). Alasan wajib; jam tercatat otomatis (Tepat Waktu = jam patokan, Terlambat = jam patokan + 1 menit). */
export async function kelolaPresensi(src, id, onDone) {
  let onlyBelum = false;
  const m = modal('Kelola Presensi Aktivitas', '<div class="skeleton">Memuat…</div>', { size: 'wide', onClose: () => onDone?.() });
  const draw = async () => {
    let d; try { d = await papi(`/admin/koreksi/${src}/${id}`); } catch (e) { m.body.innerHTML = `<div class="alert err">${esc(e.message)}</div>`; return; }
    const ST = ['Tepat Waktu', 'Terlambat'];
    const bd = (d.banding || []).filter((x) => !onlyBelum || !x.presensi);
    const bandingHtml = `<h3 style="font-size:14px;margin:6px 0 6px">Seharusnya presensi <span class="muted small">(${d.mode === 'konfirmatif' ? 'penugasan konfirmatif: menjawab Hadir' : 'penugasan langsung: ditunjuk di kartu'}, dan terlapor hadir)</span></h3>
      <label style="display:inline-flex;gap:6px;align-items:center;margin-bottom:6px;cursor:pointer"><input type="checkbox" id="kh" ${onlyBelum ? 'checked' : ''}> Hanya yang belum presensi (<b style="color:#B3261E">${d.belum}</b>)</label>
      ${bd.length ? `<div class="table-wrap"><table class="t"><thead><tr><th>Nama</th><th>Sumber</th><th>Laporan</th><th>Presensi</th><th></th></tr></thead><tbody>${bd.map((x) => `<tr ${x.presensi ? '' : 'style="background:#FDECEA"'}><td><b>${esc(x.name)}</b></td><td class="small">${esc(x.sumber.join(', '))}</td><td>${x.laporan ? esc(x.laporan) : '<span class="muted">–</span>'}</td><td>${x.presensi ? `${esc(x.presensi.status)} <span class="muted small">${esc(x.presensi.jam)}</span>` : '<b style="color:#B3261E">Belum presensi</b>'}</td><td>${!x.presensi && x.akun ? `<button class="btn ghost" data-tb="${esc(x.member_no)}" style="padding:3px 10px">Tambah</button>` : ''}</td></tr>`).join('')}</tbody></table></div>` : '<p class="muted small">Tidak ada data penugasan atau konfirmasi pada aktivitas ini.</p>'}
      <h3 style="font-size:14px;margin:16px 0 6px">Presensi tercatat</h3>`;
    m.body.innerHTML = `<div class="small muted" style="margin-bottom:8px"><b>${esc(d.act.title)}</b> · ${esc(d.act.code)} · ${fmtDate(d.act.date)} · jam patokan <b>${esc(d.act.start || '–')}</b> <button class="btn ghost" id="kjp" style="padding:2px 10px">${d.act.start ? 'Ubah' : 'Isi'} jam patokan</button>${d.sesi ? '' : ' · belum ada sesi presensi (dibuat otomatis saat menambah)'}</div>
      ${bandingHtml}
      ${d.rows.length ? `<div class="table-wrap"><table class="t"><thead><tr><th>Nama</th><th>Jam</th><th>Status</th><th></th></tr></thead><tbody>${d.rows.map((x) => `<tr><td>${esc(x.name)}${x.via === 'admin' ? ' <span class="badge b-gray">oleh admin</span>' : ''}</td><td>${esc(x.jam)}</td><td><select class="in" data-st="${x.id}" style="width:auto">${opts(ST, x.status)}</select></td><td><button class="ib" data-del="${x.id}" aria-label="Hapus presensi" title="Hapus presensi">${icon('x')}</button></td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">Belum ada presensi tercatat.</p>'}
      <h3 style="font-size:14px;margin:16px 0 8px">Tambah presensi</h3><div class="alert err" id="ke" hidden></div>
      <div class="fgrid">${field('Anggota', `<select class="in" id="ka"><option value="">Pilih anggota…</option>${d.anggota.map((a) => `<option value="${esc(a.member_no)}">${esc(a.name)}</option>`).join('')}</select>`)}${field('Status', `<select class="in" id="ks">${opts(ST, 'Tepat Waktu')}</select>`)}${field('Alasan', '<input class="in" id="kr" maxlength="300" placeholder="mis. aktivitas dicatat backdate, tidak sempat scan">', { cls: 'full', req: 1 })}</div>
      <div style="margin-top:10px"><button class="btn" id="kb" ${d.act.start ? '' : 'disabled'}>Tambah Presensi</button>${d.act.start ? '' : ' <span class="small muted">Jam patokan aktivitas belum diisi.</span>'}</div>`;
    const reload = () => { toast('Presensi dikoreksi'); draw(); };
    m.body.querySelector('#kjp').onclick = () => ubahPatokan(src, id, d.act.start, draw);
    m.body.querySelector('#kh').onchange = (e) => { onlyBelum = e.target.checked; draw(); };
    m.body.querySelectorAll('[data-tb]').forEach((b) => { b.onclick = () => { m.body.querySelector('#ka').value = b.dataset.tb; const r = m.body.querySelector('#kr'); r.scrollIntoView({ block: 'center', behavior: 'smooth' }); r.focus(); }; });
    m.body.querySelectorAll('[data-st]').forEach((sel) => { const old = sel.value; sel.onchange = async () => { const why = await confirmBox({ title: 'Ubah status presensi?', message: `Status menjadi <b>${esc(sel.value)}</b>.`, confirmText: 'Ubah', reasonLabel: 'Alasan koreksi' }); if (!why) { sel.value = old; return; } try { await papi(`/admin/koreksi/${src}/${id}/${sel.dataset.st}`, { method: 'PUT', body: { status: sel.value, alasan: why } }); reload(); } catch (e) { toast(e.message, 'error'); sel.value = old; } }; });
    m.body.querySelectorAll('[data-del]').forEach((b) => { b.onclick = async () => { const why = await confirmBox({ title: 'Hapus presensi?', message: 'Presensi anggota ini dihapus dari aktivitas.', confirmText: 'Hapus', danger: true, reasonLabel: 'Alasan koreksi' }); if (!why) return; try { await papi(`/admin/koreksi/${src}/${id}/${b.dataset.del}`, { method: 'DELETE', body: { alasan: why } }); reload(); } catch (e) { toast(e.message, 'error'); } }; });
    m.body.querySelector('#kb').onclick = (e) => busy(e.target, async () => { const er = m.body.querySelector('#ke'); er.hidden = true; try { await papi(`/admin/koreksi/${src}/${id}`, { method: 'POST', body: { member_no: m.body.querySelector('#ka').value, status: m.body.querySelector('#ks').value, alasan: m.body.querySelector('#kr').value } }); reload(); } catch (x) { er.hidden = false; er.textContent = x.message; } });
  };
  draw();
}

/* Admin: isi atau ubah jam patokan aktivitas (alasan wajib). Opsi menilai ulang status presensi hasil QR terhadap jam baru. */
export function ubahPatokan(src, id, awal, onDone) {
  const m = modal(awal ? 'Ubah Jam Patokan' : 'Isi Jam Patokan', `<div class="alert err" id="je" hidden></div><div class="fgrid">${field('Jam patokan', `<input class="in" type="time" id="jt" value="${esc(awal || '')}">`, { req: 1, hint: 'Batas tepat waktu presensi QR dan penutupan konfirmasi.' })}${field('Alasan', '<input class="in" id="ja" maxlength="300">', { req: 1 })}
    <label class="full" style="display:flex;gap:8px;align-items:flex-start;cursor:pointer"><input type="checkbox" id="jh" style="margin-top:3px"> <span>Hitung ulang status presensi (hasil scan QR) dengan jam patokan baru. Presensi yang dikoreksi admin tidak ikut diubah.</span></label></div>`, { size: 'sm', footer: '<button class="btn ghost" data-close>Batal</button><button class="btn" id="js">Simpan</button>' });
  m.el.querySelector('#js').onclick = (e) => busy(e.target, async () => { const er = m.el.querySelector('#je'); er.hidden = true;
    try { const r = await papi(`/admin/patokan/${src}/${id}`, { method: 'PUT', body: { start_time: m.el.querySelector('#jt').value, alasan: m.el.querySelector('#ja').value, hitung_ulang: m.el.querySelector('#jh').checked } }); toast(`Jam patokan tersimpan${m.el.querySelector('#jh').checked ? ` (${r.diubah} status presensi berubah)` : ''}`); m.close(); onDone?.(); } catch (x) { er.hidden = false; er.textContent = x.message; } });
}

/* Tombol di jendela detail aktivitas: Buka QR Presensi (hijau; hanya koordinator, VP, admin; dibuka 30 menit sebelum jam patokan) dan Lapor Aktivitas (abu-abu sampai presensi) */
export async function attachPresensi(host, { src, id, showLapor, onReport }) {
  const G = 'background:#2B6B5C;color:#fff;font-weight:600', GR = 'background:#c9cfcc;color:#fff;cursor:not-allowed';
  const draw = async () => {
    let s = null; try { s = await papi(`/aktivitas/${src}/${id}/status`); } catch { /* tampil abu-abu */ }
    const qr = s?.can_operate ? `<button class="btn ${s.opened && s.can_open ? 'ghost' : ''}" id="pq" ${s.can_open ? '' : 'disabled'} style="${s.can_open && !s.opened ? G : s.can_open ? '' : GR}">${icon('eye')} ${s.opened ? 'Tampilkan QR Presensi' : 'Buka QR Presensi'}</button>` : '';
    const note = !s ? '' : s.can_operate && !s.start ? 'Jam patokan belum diisi. Hubungi admin yang berhak mengubah jam patokan.' : s.can_operate && !s.can_open && !s.opened ? `QR dibuka pukul ${s.opens_at} (30 menit sebelum jam patokan ${s.start}).` : '';
    const ok = !!s?.lapor_ok; const grant = s?.can_grant ? `<button class="btn ghost" id="pg">Izinkan lapor tanpa presensi</button>` : '';
    host.innerHTML = `${note ? `<span class="small muted" style="flex:1;min-width:160px">${esc(note)}</span>` : ''}${grant}${qr}${showLapor ? `<button class="btn" id="lp" ${ok ? '' : 'disabled'} style="${ok ? G : GR}" ${ok ? '' : 'title="Presensi dulu sebelum melapor"'}>Lapor Aktivitas</button>` : ''}`;
    host.querySelector('#pg')?.addEventListener('click', () => izinLapor(src, id, draw));
    host.querySelector('#pq')?.addEventListener('click', () => operatorScreen({ ...s }, draw));
    host.querySelector('#lp')?.addEventListener('click', () => { if (ok) onReport(); });
  };
  await draw();
}

/* admin: izinkan lapor tanpa presensi untuk aktivitas yang terlewat (alasan wajib, tercatat di jejak audit) */
function izinLapor(src, id, onDone) {
  const m = modal('Izinkan Lapor Tanpa Presensi', `<div class="alert err" id="ie" hidden></div><p class="small muted" style="margin-top:0">Untuk aktivitas yang tanggalnya sudah lewat dan QR-nya tidak pernah dibuka. Laporannya akan ditandai "Dilaporkan tanpa presensi".</p>${field('Alasan', '<input class="in" id="ia" maxlength="300" placeholder="mis. Lupa membuka QR, aktivitas sudah berjalan">', { req: 1 })}`, { footer: '<button class="btn ghost" data-close>Batal</button><button class="btn" id="is">Izinkan</button>' });
  m.el.querySelector('#is').onclick = (e) => busy(e.target, async () => { const er = m.el.querySelector('#ie'); er.hidden = true; try { await papi(`/admin/izin-lapor/${src}/${id}`, { method: 'POST', body: { alasan: m.el.querySelector('#ia').value } }); toast('Izin lapor tanpa presensi tersimpan'); m.close(); onDone(); } catch (x) { er.hidden = false; er.textContent = x.message; } });
}
