import { agCard, agGrid } from './agcard.js';
import { api, esc, icon, field, modal, toast, busy, can, uuid, jakartaNow, confirmBox, photoPicker, photoUrl } from './core.js';
import { combo, multiPick } from './foodrescue.js';

/* Rapat dan Diskusi: tab Rapat dan Diskusi (rencana, mulai, presensi kode 6 digit, notula) dan Riwayat */
const HARI = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'], BLN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
const tgl = (v) => { const d = new Date(v + 'T00:00:00Z'); return `${HARI[d.getUTCDay()]}, ${d.getUTCDate()} ${BLN[d.getUTCMonth()]} ${d.getUTCFullYear()}`; };
const kv = (rows) => `<dl class="kv">${rows.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${v == null || v === '' ? '–' : v}</dd>`).join('')}</dl>`;
const ul = (a) => (a.length ? `<ul style="margin:0;padding-left:18px">${a.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : '–');
const STB = { Direncanakan: 'b-gray', Berlangsung: 'b-warn', Selesai: 'b-ok', 'Tidak Selesai': 'b-err' };
const sBadge = (r) => `<span class="badge ${STB[r.status_tampil] || 'b-gray'}">${esc(r.status_tampil)}</span>`;
const scopeText = (r, SC) => r.scopes.map((s) => (s === 'tim' && r.teams.length ? `Tim (${r.teams.join(', ')})` : s === 'dept' && r.depts.length ? `Dept (${r.depts.join(', ')})` : s === 'executive' ? 'Executive (P+VP)' : s === 'adhoc' ? `Adhoc (${r.adhoc.length} orang)` : SC[s] || s)).join(', ');
const tautan = (v) => (/^https?:\/\//i.test(v) ? `<a href="${esc(v)}" target="_blank" rel="noopener">${esc(v)}</a>` : esc(v));

/* Narasi ajakan WhatsApp (disalin pengguna) */
function narasi(r, SC) {
  const out = ['Aloha Food Heroes! 👋', '', `Kita akan mengadakan *${r.title}* (${r.jenis}).`, '', `📅 ${tgl(r.act_date)}`, `⏰ ${r.start_time} WIB (${r.durasi} menit)`, `📍 ${r.format}: ${r.lokasi}`, `👥 Peserta: ${scopeText(r, SC)}`, '', 'Point of Discussion:', ...r.pod.map((p) => `- ${p}`)];
  if (r.ambil_keputusan) out.push('', 'Keputusan yang akan diambil:', ...r.putusan.map((p) => `- ${p}`));
  if (r.lampiran) out.push('', `📎 Lampiran atau Materi: ${r.lampiran}`);
  out.push('', 'Mohon hadir tepat waktu ya. Presensi dengan kode 6 digit dari pemimpin rapat, diisi di Rangkulan (Homepage atau menu Rapat dan Diskusi). Presensi lewat 5 menit dari jam patokan dihitung terlambat. Sampai jumpa! 🙌');
  return out.join('\n');
}
async function salin(text) {
  try { await navigator.clipboard.writeText(text); toast('Narasi disalin'); } catch (_) { const m = modal('Salin Narasi', `<textarea class="in" rows="12" readonly style="width:100%">${esc(text)}</textarea>`); m.el.querySelector('textarea').select(); }
}

/* editor baris sederhana (Point of Discussion, rencana putusan) */
function rowsEditor(el, { values = [], ph = '', max = 30, addText = 'Tambah baris' }) {
  let vals = values.length ? [...values] : [''];
  const paint = () => { el.innerHTML = `${vals.map((v, i) => `<div style="display:flex;gap:6px;margin-bottom:6px"><input class="in" data-i="${i}" maxlength="300" placeholder="${esc(ph)}" value="${esc(v)}" style="flex:1">${vals.length > 1 ? `<button type="button" class="ib" data-x="${i}" aria-label="Hapus baris">${icon('x')}</button>` : ''}</div>`).join('')}${vals.length < max ? `<button type="button" class="btn ghost" data-add>${icon('plus')} ${esc(addText)}</button>` : ''}`; };
  el.oninput = (e) => { if (e.target.dataset.i != null) vals[+e.target.dataset.i] = e.target.value; };
  el.onclick = (e) => { const x = e.target.closest('[data-x]'), a = e.target.closest('[data-add]'); if (x) { vals.splice(+x.dataset.x, 1); paint(); } else if (a) { vals.push(''); paint(); } };
  paint(); return { get: () => vals.map((v) => v.trim()).filter(Boolean) };
}

function formRapat(cfg, r, done) {
  const key = uuid(); const sel = new Set(r?.scopes || []);
  const m = modal(r ? 'Ubah Rapat' : 'Tambah Aktivitas Rapat', `<div class="alert err" id="re" hidden></div><div class="fgrid">
    ${field('Ruang Lingkup', `<div id="rs" style="display:flex;flex-wrap:wrap;gap:6px 16px">${Object.entries(cfg.scopes).map(([k, l]) => `<label style="display:flex;gap:6px;align-items:center"><input type="checkbox" value="${k}" ${sel.has(k) ? 'checked' : ''}> ${esc(l)}${{ executive: '(P+VP)', dept: '(VP+TL+TM)' }[k] ? ` <small class="muted" style="font-size:11px">${{ executive: '(P+VP)', dept: '(VP+TL+TM)' }[k]}</small>` : ''}</label>`).join('')}</div>`, { req: 1, cls: 'full', hint: 'Boleh memilih lebih dari satu. Adhoc = memilih orang tertentu tanpa batasan ruang lingkup.' })}
    <div class="full" id="rdep" hidden>${field('Pilih Department', '<div id="rdepp"></div>', { req: 1 })}</div><div class="full" id="rtim" hidden>${field('Pilih Tim', '<div id="rtimp"></div>', { req: 1 })}</div><div class="full" id="rad" hidden>${field('Peserta Adhoc', '<div id="radp"></div>', { req: 1 })}</div>
    ${field('Judul Rapat', `<input class="in" id="rt" maxlength="150" value="${esc(r?.title || '')}">`, { req: 1, cls: 'full' })}
    ${field('Jenis Rapat', `<select class="in" id="rj">${cfg.jenis.map((j) => `<option ${r?.jenis === j ? 'selected' : ''}>${esc(j)}</option>`).join('')}</select>`, { req: 1 })}
    ${field('Format', `<select class="in" id="rf">${cfg.format.map((j) => `<option ${r?.format === j ? 'selected' : ''}>${esc(j)}</option>`).join('')}</select>`, { req: 1 })}
    ${field('Tanggal', `<input class="in" type="date" id="rd" value="${esc(r?.act_date || jakartaNow().date)}">`, { req: 1 })}
    ${field('Jam patokan', `<input class="in" type="time" id="rm" value="${esc(r?.start_time || '')}">`, { req: 1, hint: `Presensi lewat ${cfg.late_min} menit dari jam ini = terlambat.` })}
    ${field('Durasi (menit)', `<input class="in" type="number" id="ru" min="5" max="720" value="${esc(r?.durasi || 60)}">`, { req: 1 })}
    ${field('Lokasi atau tautan', `<input class="in" id="rl" maxlength="300" value="${esc(r?.lokasi || '')}" placeholder="Lokasi (tatap muka) atau tautan Zoom/Meet">`, { req: 1 })}
    ${field('Pemimpin Rapat', '<div id="rp"></div>', { req: 1 })}${field('Notulis', '<div id="rn"></div>', { req: 1, hint: 'Boleh sama dengan pemimpin rapat. Hanya notulis yang dapat menulis notula.' })}
    ${field('Point of Discussion', '<div id="rpod"></div>', { req: 1, cls: 'full' })}
    <div class="full"><label style="display:flex;gap:6px;align-items:center"><input type="checkbox" id="rk" ${r?.ambil_keputusan ? 'checked' : ''}> Apakah rapat ini mengambil keputusan?</label></div>
    <div class="full" id="rput" hidden>${field('Rencana Putusan', '<div id="rputp"></div>', { req: 1, hint: 'Hal yang harus diputuskan dalam rapat.' })}</div>
    ${field('Lampiran atau Materi (tautan)', `<input class="in" id="ra" maxlength="500" value="${esc(r?.lampiran || '')}" placeholder="https://…">`, { cls: 'full' })}</div>`, { size: 'wide', footer: '<button class="btn ghost" data-close>Batal</button><button class="btn" id="rsv">Simpan Rapat</button>' });
  const $ = (s) => m.el.querySelector(s);
  const dp = multiPick($('#rdepp'), { list: cfg.depts, values: r?.depts || [], label: 'Department', addText: 'Tambah department', placeholder: 'Pilih department' });
  const tp = multiPick($('#rtimp'), { list: cfg.teams, values: r?.teams || [], label: 'Tim', addText: 'Tambah tim', placeholder: 'Pilih tim' });
  const ap = multiPick($('#radp'), { list: cfg.people, values: r?.adhoc || [], label: 'Peserta', addText: 'Tambah peserta', placeholder: 'Ketik atau pilih nama' });
  const pm = combo($('#rp'), { items: cfg.people.map((n) => [n, n]), value: r?.pemimpin || '', placeholder: 'Cari nama pemimpin…' }); const nt = combo($('#rn'), { items: cfg.people.map((n) => [n, n]), value: r?.notulis || '', placeholder: 'Cari nama notulis…' });
  const pod = rowsEditor($('#rpod'), { values: r?.pod, ph: 'Pokok bahasan', addText: 'Tambah pokok bahasan' }); const pt = rowsEditor($('#rputp'), { values: r?.putusan, ph: 'Hal yang harus diputuskan', addText: 'Tambah rencana putusan' });
  const sync = () => { const v = [...m.el.querySelectorAll('#rs input:checked')].map((i) => i.value); $('#rdep').hidden = !v.includes('dept'); $('#rtim').hidden = !v.includes('tim'); $('#rad').hidden = !v.includes('adhoc'); $('#rput').hidden = !$('#rk').checked; return v; };
  m.el.addEventListener('change', sync); sync();
  $('#rsv').onclick = (e) => busy(e.target, async () => {
    const er = $('#re'); er.hidden = true; const g = (i) => $('#' + i).value;
    const body = { scopes: sync(), depts: dp.get(), teams: tp.get(), adhoc: ap.get(), title: g('rt'), jenis: g('rj'), format: g('rf'), act_date: g('rd'), start_time: g('rm'), durasi: g('ru'), lokasi: g('rl'), pemimpin: pm.get(), notulis: nt.get(), pod: pod.get(), ambil_keputusan: $('#rk').checked, putusan: pt.get(), lampiran: g('ra') };
    try { r ? await api('/rapat/' + r.id, { method: 'PUT', body }) : await api('/rapat', { method: 'POST', body, key }); toast('Rapat tersimpan'); m.close(); done(); } catch (x) { er.hidden = false; er.textContent = x.message; }
  });
}

function formNotula(r, cfg, done) {
  const key = uuid();
  const m = modal('Notula Rapat', `<div class="alert err" id="ne" hidden></div><div class="alert info small">${r.notula_izin ? "Notula susulan diizinkan admin; tetap tercatat terlambat." : "Notula harus diisi hari ini."} Setelah disimpan, rapat berstatus Selesai dan tidak dapat diubah notulis.</div><div class="fgrid" style="margin-top:10px">
    ${field('Ringkasan Pembahasan', '<textarea class="in" id="nr" rows="6" maxlength="4000"></textarea>', { req: 1, cls: 'full' })}
    ${r.ambil_keputusan ? `<div class="full"><label class="f">Hasil Keputusan <span class="req">*</span></label>${r.putusan.map((p, i) => `<div style="margin-bottom:8px"><div class="small"><b>${i + 1}.</b> ${esc(p)}</div><textarea class="in" data-h="${i}" rows="2" maxlength="1000" placeholder="Putusan yang diambil"></textarea></div>`).join('')}</div>` : ''}
    <div class="full"><label class="f">Tindak Lanjut</label><div id="ntl"></div><button type="button" class="btn ghost" id="ntla">${icon('plus')} Tambah tindak lanjut</button></div>
    ${field('Catatan', '<textarea class="in" id="nc" rows="3" maxlength="2000"></textarea>', { cls: 'full' })}${field('Foto Rapat', '<div id="nf"></div>', { cls: 'full', hint: '1 foto, maks. 3 MB' })}</div>`, { size: 'wide', footer: '<button class="btn ghost" data-close>Batal</button><button class="btn" id="nsv">Simpan Notula</button>' });
  const $ = (s) => m.el.querySelector(s); const tl = [];
  const row = () => { const d = document.createElement('div'); d.style.cssText = 'display:grid;grid-template-columns:2fr 1fr 1fr auto;gap:6px;margin-bottom:6px'; d.innerHTML = `<input class="in" placeholder="Tugas" maxlength="300"><div></div><input class="in" type="date"><button type="button" class="ib" aria-label="Hapus">${icon('x')}</button>`; d.pj = combo(d.children[1], { items: r.peserta_names.map((n) => [n, n]), placeholder: 'Pilih penanggung jawab' }); d.querySelector('button').onclick = () => { tl.splice(tl.indexOf(d), 1); d.remove(); }; tl.push(d); $('#ntl').appendChild(d); };
  $('#ntla').onclick = row; const fp = photoPicker($('#nf'), { max: 1, kind: 'rapat', label: 'Unggah foto rapat' });
  $('#nsv').onclick = (e) => busy(e.target, async () => {
    const er = $('#ne'); er.hidden = true;
    const body = { ringkasan: $('#nr').value, keputusan: [...m.el.querySelectorAll('[data-h]')].map((t) => ({ hasil: t.value })), tindak_lanjut: tl.map((d) => { const i = d.querySelectorAll('input'); return { tugas: i[0].value, pj: d.pj.get(), tenggat: i[i.length - 1].value }; }), catatan: $('#nc').value, foto: fp.get() };
    if (fp.uploading()) { er.hidden = false; er.textContent = 'Tunggu hingga unggahan foto selesai'; return; }
    try { await api(`/rapat/${r.id}/notula`, { method: 'POST', body, key }); toast('Notula tersimpan, rapat selesai'); m.close(); done(); } catch (x) { er.hidden = false; er.textContent = x.message; }
  });
}

/* kotak input kode 6 digit; dipakai di detail rapat, Homepage, dan menu Rapat dan Diskusi */
function kodeBox(r, done) { return `<div class="card" style="margin-top:10px"><b>Presensi: ${esc(r.title)}</b><div class="small muted">Masukkan kode 6 digit dari pemimpin rapat.</div><div style="display:flex;gap:8px;margin-top:8px"><input class="in" inputmode="numeric" maxlength="6" pattern="[0-9]*" placeholder="000000" data-kode="${r.id}" style="max-width:150px;letter-spacing:4px;font-size:18px"><button class="btn" data-hadir="${r.id}">Presensi</button></div></div>`; }
function bindKode(host, done) {
  host.addEventListener('click', (e) => { const b = e.target.closest('[data-hadir]'); if (!b) return; const id = b.dataset.hadir; const inp = host.querySelector(`[data-kode="${id}"]`);
    busy(b, async () => { try { const r = await api(`/rapat/${id}/hadir`, { method: 'POST', body: { kode: inp.value } }); toast(`Presensi tercatat: ${r.mine.status} (${r.mine.jam})`); done(); } catch (x) { toast(x.message, 'err'); } }); });
}

function detail(r, cfg, done) {
  const SC = cfg.scopes; const bt = [];
  if (r.status !== 'Selesai' && !r.tidak_selesai) bt.push('<button class="btn ghost" id="dw">Salin Narasi WhatsApp</button>');
  if (r.can_mulai) bt.push('<button class="btn" id="dm">Mulai Rapat</button>'); if (r.can_akhir) bt.push('<button class="btn ghost" id="da">Akhiri Rapat</button>'); if (r.can_notula) bt.push('<button class="btn" id="dn">Isi Notula</button>'); if (r.can_izin) bt.push(r.notula_izin ? '<button class="btn ghost" id="di">Cabut Izin Notula Susulan</button>' : '<button class="btn ghost" id="di">Izinkan Notula Susulan</button>');
  const n = r.notula || {};
  const body = `${r.kode ? `<div class="alert info" style="text-align:center"><div class="small">Kode presensi (bacakan di rapat)</div><div style="font-size:34px;font-weight:700;letter-spacing:8px">${esc(r.kode)}</div><div class="small">Presensi lewat ${cfg.late_min} menit dari jam patokan = terlambat. Kedaluwarsa otomatis ${cfg.kode_jam} jam setelah dimulai.</div></div>` : ''}
    ${kv([['Status', sBadge(r)], ['Jenis', esc(r.jenis)], ['Ruang lingkup', esc(scopeText(r, SC))], ['Tanggal', esc(tgl(r.act_date))], ['Jam patokan', `${esc(r.start_time)} WIB · ${r.durasi} menit`], ['Format', esc(r.format)], ['Lokasi / tautan', tautan(r.lokasi)], ['Pemimpin rapat', esc(r.pemimpin)], ['Notulis', esc(r.notulis)], ['Point of Discussion', ul(r.pod)],
      ['Rencana putusan', r.ambil_keputusan ? ul(r.putusan) : 'Tidak mengambil keputusan'], ['Lampiran atau Materi', r.lampiran ? tautan(r.lampiran) : ''], ['Kehadiran', `${r.hadir.length} dari ${r.peserta_total} undangan`]])}
    ${r.mine ? `<div class="alert ok small">Anda sudah presensi pukul ${esc(r.mine.jam)} (${esc(r.mine.status)}).</div>` : ''}${r.can_presensi ? kodeBox(r) : ''}
    ${r.hadir.length ? `<h4 style="margin:14px 0 6px">Daftar Hadir</h4>${r.hadir.map((h) => `<div class="small">${esc(h.name)} · ${esc(h.jam)} · <span class="${h.status === 'Tepat Waktu' ? '' : 'muted'}">${esc(h.status)}</span></div>`).join('')}` : ''}
    ${r.status === 'Selesai' ? `<h4 style="margin:14px 0 6px">Notula</h4>${kv([['Ringkasan', esc(n.ringkasan || '').replace(/\n/g, '<br>')], ...(n.keputusan || []).map((k) => [`Putusan: ${k.putusan}`, esc(k.hasil)]), ['Tindak lanjut', (n.tindak_lanjut || []).length ? ul(n.tindak_lanjut.map((t) => `${t.tugas} — ${t.pj}${t.tenggat ? ` (tenggat ${t.tenggat})` : ''}`)) : ''], ['Catatan', esc(n.catatan || '')], ['Foto rapat', n.foto ? `<img src="${photoUrl(n.foto)}" alt="Foto rapat" style="max-width:100%;max-height:320px;border-radius:8px">` : '']])}` : r.tidak_selesai ? '<div class="alert err small" style="margin-top:12px">Notula tidak diisi pada hari pelaksanaan, rapat tidak selesai.</div>' : ''}`;
  const m = modal(r.title, body, { size: 'wide', footer: bt.join('') });
  const $ = (s) => m.el.querySelector(s); const reload = () => { m.close(); done(); };
  if (r.can_presensi) bindKode(m.el, reload);
  if ($('#dw')) $('#dw').onclick = () => salin(narasi(r, SC));
  if ($('#dm')) $('#dm').onclick = (e) => busy(e.target, async () => { try { await api(`/rapat/${r.id}/mulai`, { method: 'POST', key: uuid() }); toast('Rapat dimulai'); reload(); } catch (x) { toast(x.message, 'err'); } });
  if ($('#da')) $('#da').onclick = async (e) => { if (await confirmBox({ title: 'Akhiri rapat?', message: 'Kode presensi ditutup dan tidak dapat dipakai lagi.', confirmText: 'Akhiri' })) busy(e.target, async () => { try { await api(`/rapat/${r.id}/akhir`, { method: 'POST' }); reload(); } catch (x) { toast(x.message, 'err'); } }); };
  if ($('#di')) $('#di').onclick = (e) => busy(e.target, async () => { try { await api(`/rapat/${r.id}/izin-notula`, { method: 'POST', body: { izin: !r.notula_izin } }); toast(r.notula_izin ? 'Izin notula susulan dicabut' : 'Notulis kini boleh menulis notula susulan'); reload(); } catch (x) { toast(x.message, 'err'); } });
  if ($('#dn')) $('#dn').onclick = () => { m.close(); formNotula(r, cfg, done); };
}

async function render(el, view) {
  const first = !el.dataset.ready; el.dataset.ready = '1';
  if (first) el.innerHTML = '<div class="skeleton">Memuat…</div>';
  const [cfg, d] = await Promise.all([api('/rapat/config'), api('/rapat?view=' + view)]); const reload = () => render(el, view); const adm = can('admin');
  const cards = d.rows.map((r) => agCard({ id: r.id, title: esc(r.title), badges: sBadge(r), date: `${esc(tgl(r.act_date))} · ${esc(r.start_time)} WIB`, lines: [['Jenis', r.jenis], ['Format', `${r.format}: ${r.lokasi}`], ['Pemimpin / Notulis', r.pemimpin === r.notulis ? r.pemimpin : `${r.pemimpin} / ${r.notulis}`]], canManage: adm }));
  el.innerHTML = `${view === 'aktif' ? `<div class="toolbar" style="margin-bottom:12px"><button class="btn" id="rtb">${icon('plus')} Tambah Aktivitas</button></div>` : ''}${d.rows.length ? agGrid(cards) : `<div class="card empty"><b>${view === 'aktif' ? 'Belum ada rapat' : 'Belum ada riwayat rapat'}</b>${view === 'aktif' ? 'Klik Tambah Aktivitas untuk merencanakan rapat.' : 'Rapat yang selesai (atau tidak selesai) tampil di sini.'}</div>`}`;
  const ptk = d.rows.filter((r) => r.can_presensi); if (ptk.length) { const h = document.createElement('div'); h.innerHTML = ptk.map((r) => kodeBox(r)).join(''); el.prepend(h); bindKode(h, reload); }
  el.querySelector('#rtb')?.addEventListener('click', () => formRapat(cfg, null, reload));
  el.onclick = async (e) => {
    const ed = e.target.closest('[data-ed]'), rm = e.target.closest('[data-rm]'), c = e.target.closest('[data-ag]'); if (e.target.closest('[data-hadir],[data-kode]')) return;
    if (ed) return formRapat(cfg, d.rows.find((r) => r.id === +ed.dataset.ed), reload);
    if (rm) { const r = d.rows.find((x) => x.id === +rm.dataset.rm); if (await confirmBox({ title: 'Hapus rapat?', message: `"${r.title}" beserta presensi dan notulanya akan dihapus.`, confirmText: 'Hapus', danger: true })) { try { await api('/rapat/' + r.id, { method: 'DELETE' }); toast('Rapat dihapus'); reload(); } catch (x) { toast(x.message, 'err'); } } return; }
    if (c) detail(d.rows.find((r) => r.id === +c.dataset.ag), cfg, reload);
  };
}
export default (el) => render(el, 'aktif');
export const riwayat = (el) => render(el, 'riwayat');

/* kartu presensi rapat di Homepage (kartu Presensi › Aktivitas): hanya muncul bila ada rapat berlangsung yang mengundang pengguna */
export async function presensiRapat(host, onDone) {
  const d = await api('/rapat?view=berlangsung'); const rows = d.rows.filter((r) => r.can_presensi || r.mine); if (!rows.length) return;
  const box = document.createElement('div'); box.innerHTML = `<h4 style="margin:14px 0 6px">Presensi Rapat</h4>${rows.map((r) => (r.can_presensi ? kodeBox(r) : `<div class="card small" style="margin-top:10px"><b>${esc(r.title)}</b><br>Hadir ${esc(r.mine.jam)} · ${esc(r.mine.status)}</div>`)).join('')}`; host.appendChild(box); bindKode(box, onDone);
}
