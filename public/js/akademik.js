import { agCard, agGrid } from './agcard.js';
import { api, esc, icon, field, empty, modal, toast, busy, can, uuid, jakartaNow, photoPicker, photoUrl, confirmBox } from './core.js';

/* Kemitraan Akademik: Pemenuhan Responden (survei untuk anggota) dan Kunjungan dan Penerimaan */
const HARI = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'], BLN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
const tgl = (v) => { const d = new Date(v + 'T00:00:00Z'); return `${HARI[d.getUTCDay()]}, ${d.getUTCDate()} ${BLN[d.getUTCMonth()]} ${d.getUTCFullYear()}`; };
const kv = (rows) => `<dl class="kv">${rows.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${v == null || v === '' ? '–' : v}</dd>`).join('')}</dl>`;
const RESP = 'Pemenuhan Responden';
const link = (a) => `${location.origin}/#/kemitraan/akademik?id=${a.id}`;
const kampus = (a) => [a.university, a.faculty, a.major].filter(Boolean).join(', ');

export const narasi = (a) => `Aloha Food Heroes! 👋

Tedapat permohonan responden penelitian yang bisa kita bantu, dengan detail:
• Judul Penelitian: ${a.research_title}
• Pemohon: ${a.requester} (${kampus(a)})${a.expected ? `\n• Target responden: ${a.expected} orang` : ''}${a.duration ? `\n• Perkiraan durasi pengisian: ± ${a.duration} menit` : ''}

⏰ *Batas pengisian: ${tgl(a.deadline)}, pukul 23.59 WIB*

1️⃣ Isi survei di sini: ${a.survey_url}
2️⃣ Setelah selesai, buka kartu aktivitas di Rangkulan, klik Sudah Isi, lalu unggah tangkapan layar bukti selesai: ${link(a)}

Yang sudah mengisi mendapat poin Collaborative. Mohon kesediaan teman-teman, terima kasih! 🙏`;

async function copy(text) {
  try { await navigator.clipboard.writeText(text); toast('Narasi WhatsApp disalin'); } catch (_) { const t = document.createElement('textarea'); t.value = text; document.body.appendChild(t); t.select(); try { document.execCommand('copy'); toast('Narasi WhatsApp disalin'); } catch (e) { toast('Gagal menyalin, salin manual dari kotak teks', 'error'); } t.remove(); }
}
function narasiModal(a) {
  const m = modal('Narasi WhatsApp', `<div class="alert ok small">Aktivitas tersimpan. Salin narasi ini lalu tempel di grup WhatsApp.</div><textarea class="in" id="nw" rows="12" readonly style="margin-top:10px">${esc(narasi(a))}</textarea>`, { size: 'wide', footer: '<button class="btn ghost" data-close>Tutup</button><button class="btn" id="nc">Salin Narasi WhatsApp</button>' });
  m.el.querySelector('#nc').onclick = () => copy(m.el.querySelector('#nw').value);
}
const bar = (p) => { const pct = p.total ? Math.round((p.filled / p.total) * 100) : 0; return `<div class="small" style="margin:6px 0 4px"><b>${p.filled}</b> dari ${p.total} sudah mengisi · ${p.total - p.filled} belum (${pct}%)</div><div style="height:10px;border-radius:99px;background:var(--line,#e5e7eb);overflow:hidden" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100"><div style="height:100%;width:${pct}%;background:#2B6B5C"></div></div>`; };

function form(cfg, a, done) {
  const key = uuid(); let bentuk = a?.bentuk || cfg.bentuk[0];
  const m = modal(a ? 'Ubah Aktivitas Akademik' : 'Tambah Aktivitas Akademik', `<div class="alert err" id="ae" hidden></div><div class="fgrid">
    ${field('Bentuk Kemitraan Akademik', `<select class="in" id="kb" ${a ? 'disabled' : ''}>${cfg.bentuk.map((b) => `<option ${b === bentuk ? 'selected' : ''}>${esc(b)}</option>`).join('')}</select>`, { req: 1, cls: 'full' })}
    ${field('Judul Aktivitas', `<input class="in" id="kt" maxlength="150" value="${esc(a?.title || '')}">`, { req: 1, cls: 'full' })}
    <div class="full" data-r="1">${field('Judul Penelitian', `<textarea class="in" id="kr" rows="2" maxlength="250">${esc(a?.research_title || '')}</textarea>`, { req: 1 })}</div>
    ${field('Nama Pemohon', `<input class="in" id="kp" maxlength="120" value="${esc(a?.requester || '')}">`, { req: 1 })}${field('Universitas', `<input class="in" id="ku" maxlength="120" value="${esc(a?.university || '')}">`, { req: 1 })}
    ${field('Fakultas', `<input class="in" id="kf" maxlength="120" value="${esc(a?.faculty || '')}">`)}${field('Jurusan', `<input class="in" id="kj" maxlength="120" value="${esc(a?.major || '')}">`)}
    ${field('Ekspektasi Jumlah Responden', `<input class="in" type="number" min="0" id="ke" value="${a?.expected || ''}">`, { cls: '' })}
    <div data-r="1">${field('Durasi Pengisian (menit)', `<input class="in" type="number" min="0" max="600" id="kx" placeholder="mis. 10" value="${a?.duration || ''}">`, { hint: 'Perkiraan waktu yang dibutuhkan untuk mengisi.' })}</div>
    ${field('Tanggal Survei Terakhir', `<input class="in" type="date" id="kd" min="${jakartaNow().date}" value="${esc(a?.deadline || '')}">`, { req: 1, hint: 'Aktivitas ditutup otomatis setelah tanggal ini pukul 23.59 WIB.' })}
    <div class="full" data-r="1">${field('Tautan Formulir Survei', `<input class="in" type="url" id="kl" maxlength="500" placeholder="https://" value="${esc(a?.survey_url || '')}">`, { req: 1 })}</div>
    ${field('Keterangan', `<textarea class="in" id="kn" rows="3" maxlength="1000">${esc(a?.description || '')}</textarea>`, { cls: 'full' })}</div>`, { size: 'wide', footer: '<button class="btn ghost" data-close>Batal</button><button class="btn" id="ks">Simpan</button>' });
  const $ = (s) => m.el.querySelector(s);
  const sync = () => { bentuk = $('#kb').value; const r = bentuk === cfg.bentuk[0]; m.el.querySelectorAll('[data-r]').forEach((e) => { e.hidden = !r; });
    const set = (id, t) => { const l = $(id)?.closest('div')?.querySelector('label.f'); if (l) l.firstChild.textContent = t; }; set('#ke', r ? 'Ekspektasi Jumlah Responden' : 'Jumlah Peserta'); set('#kd', r ? 'Tanggal Survei Terakhir' : 'Tanggal Kunjungan'); };
  $('#kb').onchange = sync; sync();
  $('#ks').onclick = (e) => busy(e.target, async () => {
    const er = $('#ae'); er.hidden = true; const v = (i) => $(i).value;
    const body = { bentuk, title: v('#kt'), research_title: v('#kr'), requester: v('#kp'), university: v('#ku'), faculty: v('#kf'), major: v('#kj'), expected: v('#ke'), duration: v('#kx'), deadline: v('#kd'), survey_url: v('#kl'), description: v('#kn') };
    try { const out = a ? await api('/akd/' + a.id, { method: 'PUT', body }) : await api('/akd', { method: 'POST', body, key }); toast('Aktivitas tersimpan'); m.close(); done(); if (!a && out.bentuk === cfg.bentuk[0]) narasiModal(out); } catch (x) { er.hidden = false; er.textContent = x.message; }
  });
}

function fillModal(a, done) {
  const key = uuid();
  const m = modal('Sudah Isi Survei', `<div class="alert err" id="fe" hidden></div><div class="small muted" style="margin-bottom:8px">Lampirkan tangkapan layar halaman selesai pengisian survei <b>${esc(a.research_title)}</b>.</div><div id="fp"></div>`, { footer: '<button class="btn ghost" data-close>Batal</button><button class="btn" id="fs">Kirim</button>' });
  const pp = photoPicker(m.el.querySelector('#fp'), { max: 1, kind: 'akademik', label: 'Unggah tangkapan layar' });
  m.el.querySelector('#fs').onclick = (e) => busy(e.target, async () => {
    const er = m.el.querySelector('#fe'); er.hidden = true; const fail = (t) => { er.hidden = false; er.textContent = t; };
    if (pp.uploading()) return fail('Tunggu hingga unggahan selesai'); if (!pp.get().length) return fail('Lampirkan tangkapan layar bukti selesai mengisi');
    try { await api(`/akd/${a.id}/fill`, { method: 'POST', key, body: { proof: pp.get()[0] } }); toast('Terima kasih, poin Collaborative Anda tercatat'); m.close(); done(); } catch (x) { fail(x.message); }
  });
}

async function detail(id, cfg, reload) {
  let a; try { a = await api('/akd/' + id); } catch (x) { toast(x.message, 'error'); return; }
  const resp = a.bentuk === RESP;
  const rows = resp ? [['Bentuk', esc(a.bentuk)], ['Judul Aktivitas', `<b>${esc(a.title)}</b>`], ['Judul Penelitian', esc(a.research_title)], ['Nama Pemohon', esc(a.requester)], ['Universitas', esc(a.university)], ['Fakultas', esc(a.faculty)], ['Jurusan', esc(a.major)], ['Ekspektasi responden', a.expected ? a.expected + ' orang' : ''], ['Perkiraan durasi pengisian', a.duration ? '± ' + a.duration + ' menit' : ''], ['Tanggal Survei Terakhir', `${tgl(a.deadline)}, 23.59 WIB`], ['Formulir Survei', `<a href="${esc(a.survey_url)}" target="_blank" rel="noopener noreferrer">${esc(a.survey_url)}</a>`], ['Keterangan', esc(a.description)]]
    : [['Bentuk', esc(a.bentuk)], ['Judul Aktivitas', `<b>${esc(a.title)}</b>`], ['Nama Pemohon', esc(a.requester)], ['Universitas', esc(a.university)], ['Fakultas', esc(a.faculty)], ['Jurusan', esc(a.major)], ['Jumlah peserta', a.expected ? a.expected + ' orang' : ''], ['Tanggal Kunjungan', tgl(a.deadline)], ['Keterangan', esc(a.description)]];
  const lists = resp ? `<div style="margin:14px 0 6px"><b>Progres pengisian</b></div>${bar(a.progress)}
    <div style="margin-top:12px"><b class="small">Sudah mengisi (${a.sudah.length})</b><div style="margin-top:4px">${a.sudah.length ? `<ol class="rl-ol">${a.sudah.map((s) => `<li>${esc(s.name)}${s.proof ? ` · <a href="${photoUrl(s.proof)}" target="_blank" rel="noopener">bukti</a>` : ''}</li>`).join('')}</ol>` : '<span class="muted small">Belum ada</span>'}</div></div>
    <div style="margin-top:10px"><b class="small">Belum mengisi (${a.belum.length})</b><div style="margin-top:4px">${a.belum_grup.map((g) => `<div class="rl-d">${esc(g.dept)}</div><ol class="rl-ol">${g.names.map((n) => `<li>${esc(n)}</li>`).join('')}</ol>`).join('') || '<span class="muted small">Semua sudah mengisi</span>'}</div></div>` : '';
  const m = modal(`Detail Aktivitas · ${esc(a.status)}`, `${kv(rows)}${a.closed_manual ? '<div class="small muted">Ditutup manual.</div>' : ''}${lists}`,
    { size: 'wide', footer: `${resp && a.is_creator ? '<button class="btn ghost" id="dw">Salin Narasi WhatsApp</button>' : ''}${a.can_edit ? '<button class="btn ghost" id="de">Ubah</button>' : ''}${a.can_delete ? '<button class="btn danger" id="dd">Hapus</button>' : ''}${a.can_close ? '<button class="btn ghost" id="dc">Tutup Aktivitas</button>' : ''}${resp && a.can_fill ? `<a class="btn ghost" href="${esc(a.survey_url)}" target="_blank" rel="noopener noreferrer">Buka Survei</a><button class="btn" id="df">Sudah Isi</button>` : ''}${resp && a.filled_by_me ? '<span class="badge b-ok">Anda sudah mengisi</span>' : ''}` });
  const $ = (s) => m.el.querySelector(s);
  if ($('#dw')) $('#dw').onclick = () => copy(narasi(a)); if ($('#df')) $('#df').onclick = () => { m.close(); fillModal(a, reload); }; if ($('#de')) $('#de').onclick = () => { m.close(); form(cfg, a, reload); };
  if ($('#dc')) $('#dc').onclick = async () => { if (!(await confirmBox({ title: 'Tutup aktivitas?', message: 'Aktivitas dipindah ke Riwayat dan anggota tidak dapat mengisi lagi.', confirmText: 'Tutup Aktivitas' }))) return; try { await api(`/akd/${a.id}/close`, { method: 'POST', body: {} }); toast('Aktivitas ditutup'); m.close(); reload(); } catch (x) { toast(x.message, 'error'); } };
  if ($('#dd')) $('#dd').onclick = async () => { if (!(await confirmBox({ title: 'Hapus aktivitas?', message: 'Aktivitas dan data pengisiannya dihapus permanen; poinnya ikut dibatalkan.', confirmText: 'Hapus', danger: true }))) return; try { await api('/akd/' + a.id, { method: 'DELETE' }); toast('Aktivitas dihapus'); m.close(); reload(); } catch (x) { toast(x.message, 'error'); } };
}

const cards = (rows) => agGrid(rows.map((a) => agCard({ id: a.id, title: esc(a.title), badges: `<span class="badge ${a.status === 'Dibuka' ? 'b-ok' : 'b-gray'}">${a.status}</span><span class="badge b-gray">${esc(a.bentuk)}</span>${a.filled_by_me ? '<span class="badge b-ok">Anda sudah mengisi</span>' : a.can_fill ? '<span class="badge b-warn">Menunggu isian Anda</span>' : ''}`,
  date: (a.bentuk === RESP ? 'Batas pengisian: ' : 'Kunjungan: ') + tgl(a.deadline), lines: [['Pemohon', `${a.requester} · ${a.university}`], ...(a.duration ? [['Durasi', `± ${a.duration} menit`]] : []), ...(a.research_title ? [['Penelitian', a.research_title]] : [])], extra: a.progress ? bar(a.progress) : '' })));

async function page(el, closed) {
  el.innerHTML = '<div class="skeleton">Memuat…</div>';
  let cfg, d; try { [cfg, d] = await Promise.all([api('/akd/config'), api('/akd?status=' + (closed ? 'closed' : 'open'))]); } catch (e) { el.innerHTML = `<div class="card empty"><b>Gagal memuat</b>${esc(e.message)}</div>`; return; }
  const reload = () => page(el, closed);
  el.innerHTML = `<div class="toolbar"><div><b>${closed ? 'Riwayat Kemitraan Akademik' : 'Aktivitas Kemitraan Akademik'}</b><div class="small muted">${closed ? 'Aktivitas yang sudah ditutup (manual atau melewati tanggal terakhir).' : 'Klik kartu untuk melihat detail dan mengisi survei.'}</div></div><div class="sp"></div>${!closed && cfg.can_add ? `<button class="btn" id="ta">${icon('plus')} Tambah Aktivitas</button>` : ''}</div>
    ${d.rows.length ? cards(d.rows) : `<div class="card">${empty(closed ? 'Belum ada riwayat' : 'Belum ada aktivitas', closed ? 'Aktivitas yang ditutup akan tampil di sini.' : 'Klik Tambah Aktivitas untuk membuat permohonan akademik.')}</div>`}`;
  if (el.querySelector('#ta')) el.querySelector('#ta').onclick = () => form(cfg, null, reload);
  el.onclick = (e) => { const c = e.target.closest('[data-ag]'); if (c) detail(c.dataset.ag, cfg, reload); };
  el.onkeydown = (e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches?.('[data-ag]')) { e.preventDefault(); e.target.click(); } };
  const want = (location.hash.match(/[?&]id=(\d+)/) || [])[1]; if (want && !closed && !el.dataset.opened) { el.dataset.opened = '1'; detail(want, cfg, reload); }
}
export const aktivitas = async (el) => {
  if (!can('admin', 'executive', 'reguler')) { el.innerHTML = '<div class="card empty"><b>Akses terbatas</b>Menu ini tidak tersedia untuk kewenangan Anda.</div>'; return; }
  return page(el, false);
};
export const riwayat = (el) => page(el, true);
