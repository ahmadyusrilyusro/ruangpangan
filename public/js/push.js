import { api, esc, icon, toast } from './core.js';

/* Web Push: service worker + langganan. Izin notifikasi hanya boleh diminta lewat klik pengguna. */
const b64 = (s) => { const p = '='.repeat((4 - (s.length % 4)) % 4), r = atob((s + p).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from([...r].map((c) => c.charCodeAt(0))); };
export const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
export async function registerSW() { if ('serviceWorker' in navigator) { try { return await navigator.serviceWorker.register('/sw.js'); } catch { return null; } } return null; }

export async function pushSection(box) {
  if (!box) return;
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent), standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  const head = `<h3><span class="pf-l">${icon('bell')}</span>Notifikasi</h3>`;
  if (!pushSupported()) { box.innerHTML = `${head}<p class="small muted">${ios && !standalone ? 'Di iPhone, tambahkan Rangkulan ke Layar Utama dulu (Bagikan → Tambah ke Layar Utama, iOS 16.4+), lalu buka dari ikon tersebut.' : 'Peramban ini belum mendukung notifikasi push.'}</p>`; return; }
  const reg = await registerSW(); let cfg = {}; try { cfg = await api('/push/status'); } catch { /* abaikan */ }
  const sub = reg ? await reg.pushManager.getSubscription() : null; const on = !!sub && Notification.permission === 'granted';
  box.innerHTML = `${head}<p class="small muted">Dapatkan pemberitahuan di layar HP saat Anda ditugaskan atau diminta mengonfirmasi kehadiran.</p>
    ${!cfg.configured ? '<div class="alert info small">Notifikasi push belum diaktifkan oleh administrator (kunci server belum dipasang).</div>' : Notification.permission === 'denied' ? '<div class="alert err small">Izin notifikasi diblokir. Aktifkan lewat pengaturan situs/aplikasi di perangkat Anda.</div>'
    : `<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">${on ? '<span class="badge b-ok">Notifikasi aktif di perangkat ini</span><button class="btn ghost" id="pn-off">Nonaktifkan</button><button class="btn ghost" id="pn-test">Kirim uji</button>' : '<button class="btn" id="pn-on">Aktifkan notifikasi</button>'}</div>`}`;
  const again = () => pushSection(box);
  box.querySelector('#pn-on')?.addEventListener('click', async () => {
    try {
      if ((await Notification.requestPermission()) !== 'granted') return again();
      const s = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(cfg.key) });
      await api('/push/subscribe', { method: 'POST', body: s.toJSON() }); toast('Notifikasi diaktifkan'); again();
    } catch (e) { toast(e.message || 'Gagal mengaktifkan notifikasi', 'error'); }
  });
  box.querySelector('#pn-off')?.addEventListener('click', async () => { try { await api('/push/unsubscribe', { method: 'POST', body: { endpoint: sub.endpoint } }); await sub.unsubscribe(); toast('Notifikasi dinonaktifkan'); again(); } catch (e) { toast(e.message, 'error'); } });
  box.querySelector('#pn-test')?.addEventListener('click', async () => { try { await api('/push/test', { method: 'POST' }); toast('Uji dikirim'); } catch (e) { toast(e.message, 'error'); } });
}
