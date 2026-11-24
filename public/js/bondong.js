import { api, esc, icon, field, empty, modal, toast, busy, can, uuid, photoPicker, photoUrl, confirmBox, fmtDate } from './core.js';
import { multiPick } from './foodrescue.js';

/* Bondong (Bonding, Dong): kolase galeri pertemuan fisik anggota Ruang Pangan. Satu foto selfie, daftar yang hadir, diverifikasi admin. */
const BADGE = { Menunggu: 'b-gold', Terverifikasi: 'b-ok', Ditolak: 'b-err' };
const ol = (items) => `<ol class="rl-ol">${items.map((x) => `<li>${esc(x)}</li>`).join('')}</ol>`;

export default async function (el) {
  const isAdmin = can('admin'); let st = '';
  const load = async () => {
    el.innerHTML = '<div class="skeleton">Memuat…</div>';
    let d, cfg; try { [d, cfg] = await Promise.all([api('/bondong' + (st ? '?status=' + st : '')), api('/bondong/config')]); } catch (e) { el.innerHTML = `<div class="card empty"><b>Gagal memuat</b>${esc(e.message)}</div>`; return; }
    el.innerHTML = `<div class="toolbar"><div><b>Bondong</b><div class="small muted">Bonding, Dong: kumpulan pertemuan langsung antar anggota Ruang Pangan. Yang hadir mendapat poin setelah diverifikasi admin.</div></div><div class="sp"></div>
      ${isAdmin ? `<div><select class="in" id="bs" aria-label="Status"><option value="">Semua status</option>${['Menunggu', 'Terverifikasi', 'Ditolak'].map((s) => `<option value="${s}" ${s === st ? 'selected' : ''}>${s === 'Menunggu' ? `Menunggu verifikasi (${d.menunggu})` : s}</option>`).join('')}</select></div>` : ''}
      <button class="btn" id="ba">${icon('plus')} Tambah Bondong</button></div>
      ${d.rows.length ? `<div class="bd-grid">${d.rows.map((x) => `<figure class="bd-item" data-id="${x.id}" tabindex="0" role="button"><img src="${photoUrl(x.photo)}" alt="Bondong di ${esc(x.lokasi)}" loading="lazy"><figcaption><b>${esc(x.lokasi)}</b><span>${fmtDate(x.tgl)} · ${x.hadir.length} orang</span></figcaption>${x.status !== 'Terverifikasi' ? `<span class="badge ${BADGE[x.status]} bd-st">${x.status}</span>` : ''}</figure>`).join('')}</div>` : `<div class="card">${empty('Belum ada Bondong', 'Klik Tambah Bondong untuk mengunggah foto pertemuan Anda bersama teman-teman Ruang Pangan.')}</div>`}`;
    el.querySelector('#ba').onclick = () => form(cfg, load);
    const bs = el.querySelector('#bs'); if (bs) bs.onchange = () => { st = bs.value; load(); };
    const open = (t) => { const x = d.rows.find((r) => String(r.id) === t.dataset.id); if (x) detail(x, load); };
    el.querySelector('.bd-grid')?.addEventListener('click', (e) => { const t = e.target.closest('.bd-item'); if (t) open(t); });
    el.querySelector('.bd-grid')?.addEventListener('keydown', (e) => { if (e.key === 'Enter') { const t = e.target.closest('.bd-item'); if (t) open(t); } });
  };
  load();
}

function form(cfg, done) {
  const key = uuid();
  const m = modal('Tambah Bondong', `<div class="alert err" id="be" hidden></div><div class="fgrid">${field('Tanggal bertemu', `<input class="in" type="date" id="bt" min="${cfg.min_date}" max="${cfg.today}" value="${cfg.today}">`, { req: 1, hint: 'Maksimal 7 hari ke belakang.' })}${field('Nama lokasi', '<input class="in" id="bl" maxlength="150" placeholder="mis. Kafe Kopi Kita, Way Halim">', { req: 1 })}
    ${field('Foto selfie', '<div id="bp"></div>', { req: 1, cls: 'full', hint: 'Satu foto selfie, usahakan semua yang hadir masuk dalam frame. Admin memverifikasi lewat foto ini.' })}
    <div class="full" id="bh"></div></div>`, { size: 'wide', footer: '<button class="btn ghost" data-close>Batal</button><button class="btn" id="bsend">Kirim untuk Verifikasi</button>' });
  const pp = photoPicker(m.el.querySelector('#bp'), { max: 1, label: 'Unggah foto selfie' });
  const hp = multiPick(m.el.querySelector('#bh'), { list: cfg.people.filter((n) => n !== cfg.me), values: [], label: cfg.me ? `Anggota yang hadir (selain Anda, ${cfg.me})` : 'Anggota yang hadir', addText: 'Tambah Anggota', placeholder: 'Ketik atau pilih nama' });
  m.el.querySelector('#bsend').onclick = (e) => busy(e.target, async () => {
    const er = m.el.querySelector('#be'); er.hidden = true; const fail = (t) => { er.hidden = false; er.textContent = t; };
    if (pp.uploading?.()) return fail('Tunggu hingga unggahan foto selesai');
    try { await api('/bondong', { method: 'POST', key, body: { tgl: m.el.querySelector('#bt').value, lokasi: m.el.querySelector('#bl').value, photo: pp.get()[0] || '', hadir: hp.get() } }); toast('Bondong terkirim. Menunggu verifikasi admin.'); m.close(); done(); } catch (x) { fail(x.message); }
  });
}

function detail(x, reload) {
  const m = modal(x.lokasi, `<img class="bd-big" src="${photoUrl(x.photo)}" alt="Foto Bondong"><div class="small muted" style="margin:8px 0">${esc(x.code)} · ${fmtDate(x.tgl)} · dicatat oleh ${esc(x.creator)} · <span class="badge ${BADGE[x.status]}">${x.status}</span></div>
    ${x.status === 'Ditolak' && x.alasan ? `<div class="alert err small">Ditolak: ${esc(x.alasan)}</div>` : ''}<div class="rl-h">Yang hadir (${x.hadir.length})</div>${ol(x.hadir)}`, { size: 'wide',
    footer: `${can('admin') && x.status !== 'Terverifikasi' ? '<button class="btn" id="bv" style="background:#2B6B5C;color:#fff">Setujui</button>' : ''}${can('admin') && x.status !== 'Ditolak' ? '<button class="btn ghost" id="bx">Tolak</button>' : ''}${x.can_delete ? '<button class="btn danger" id="bd">Hapus</button>' : ''}<span style="flex:1"></span><button class="btn ghost" data-close>Tutup</button>` });
  const act = async (fn, msg) => { try { await fn(); toast(msg); m.close(); reload(); } catch (e) { toast(e.message, 'error'); } };
  m.el.querySelector('#bv')?.addEventListener('click', () => act(() => api(`/bondong/${x.id}/verifikasi`, { method: 'POST', body: { aksi: 'setuju' } }), 'Bondong diverifikasi'));
  m.el.querySelector('#bx')?.addEventListener('click', async () => { const why = await confirmBox({ title: 'Tolak Bondong?', message: 'Pembuat akan melihat alasan penolakan.', confirmText: 'Tolak', danger: true, reasonLabel: 'Alasan penolakan' }); if (why) act(() => api(`/bondong/${x.id}/verifikasi`, { method: 'POST', body: { aksi: 'tolak', alasan: why } }), 'Bondong ditolak'); });
  m.el.querySelector('#bd')?.addEventListener('click', async () => { if (await confirmBox({ title: 'Hapus Bondong?', message: 'Foto dan daftar hadir akan dihapus.', confirmText: 'Hapus', danger: true })) act(() => api('/bondong/' + x.id, { method: 'DELETE' }), 'Bondong dihapus'); });
}
