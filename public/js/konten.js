import { api, esc, icon, field, modal, toast, busy, uuid, jakartaNow, confirmBox, can, fmtDate } from './core.js';

/* Manajemen Konten (Routine): papan kanban 5 tahap, daftar, kalender, dan pengaturan admin (adminPanel). Aturan tahap per jenis ada di Pengaturan. */
const STG = { plan: 'Plan', script: 'Script', design: 'Design', upload: 'Upload', done: 'Done' };
const BLN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
const svg = (b) => `<svg class="kt-lg" viewBox="0 0 24 24" aria-hidden="true">${b}</svg>`;
const LOGO = {
  instagram: svg('<rect x="3" y="3" width="18" height="18" rx="5" fill="none" stroke="#c13584" stroke-width="2"/><circle cx="12" cy="12" r="4" fill="none" stroke="#c13584" stroke-width="2"/><circle cx="17.2" cy="6.8" r="1.3" fill="#c13584"/>'),
  tiktok: svg('<path d="M14 3v11.2a3.2 3.2 0 1 1-3.2-3.2" fill="none" stroke="#111" stroke-width="2.3"/><path d="M14 3c.4 2.4 2 4 4.5 4.2" fill="none" stroke="#111" stroke-width="2.3"/>'),
  youtube: svg('<rect x="2" y="5" width="20" height="14" rx="4.5" fill="#d62020"/><path d="M10 9l5 3-5 3z" fill="#fff"/>'),
  linkedin: svg('<rect x="3" y="3" width="18" height="18" rx="3.5" fill="#0a66c2"/><path d="M8 10.5V16M8 7.6v.1M11.6 16v-5.5m0 2.3c0-1.4 1-2.4 2.3-2.4s2.1 1 2.1 2.4V16" stroke="#fff" stroke-width="1.8" fill="none"/>'),
};
const logos = (ps, cfg) => ps.map((p) => `<span title="${esc(cfg.platforms.find((x) => x.id === p)?.nama || p)}">${LOGO[p] || ''}</span>`).join('');
const ordP = (a) => [...a].sort((x, y) => (x.id === 'youtube') - (y.id === 'youtube'));
const S = { cfg: null, items: [], pics: [], projects: [], planner: false, admin: false, arsip: false, mon: jakartaNow().date.slice(0, 7), f: { q: '', pic: '', jenis: '', platform: '' } };
const today = () => jakartaNow().date;
const dueOf = (x) => { const s = x.status === 'plan' ? x.stages[1] : x.status; return s && s !== 'done' ? { st: s, d: x.due[s] || (s === 'upload' ? x.tgl_akhir : null) } : { st: null, d: null }; };
const late = (x) => { const d = dueOf(x).d; return !!d && d < today() && x.status !== 'done'; };

async function load() {
  const [c, i] = await Promise.all([api('/konten/config'), api('/konten/items' + (S.arsip ? '?arsip=1' : ''))]);
  Object.assign(S, { cfg: c.config, pics: c.pics, projects: c.projects, planner: c.can_plan, admin: c.can_admin, items: i.rows });
}
const visible = () => S.items.filter((x) => (!S.f.q || x.title.toLowerCase().includes(S.f.q.toLowerCase())) && (!S.f.pic || x.pic_utama === S.f.pic || Object.values(x.pic).includes(S.f.pic)) && (!S.f.jenis || x.jenis_id === S.f.jenis) && (!S.f.platform || x.platforms.includes(S.f.platform)));

function toolbar() {
  const o = (list, v, ph) => `<option value="">${ph}</option>` + list.map(([a, b]) => `<option value="${esc(a)}" ${a === v ? 'selected' : ''}>${esc(b)}</option>`).join('');
  return `<div class="kt-bar"><input class="in" id="kq" placeholder="Cari judul konten" value="${esc(S.f.q)}"><select class="in" id="kpic">${o(S.pics.map((p) => [p, p]), S.f.pic, 'PIC: semua')}</select>
    <select class="in" id="kj">${o(S.cfg.jenis.map((j) => [j.id, j.nama]), S.f.jenis, 'Jenis: semua')}</select><select class="in" id="kpl">${o(ordP(S.cfg.platforms).map((p) => [p.id, p.nama]), S.f.platform, 'Platform: semua')}</select>
    <label class="small" style="display:flex;gap:6px;align-items:center"><input type="checkbox" id="karsip" ${S.arsip ? 'checked' : ''}> Tampilkan arsip</label>
    <span style="flex:1"></span>${S.planner ? `<button class="btn" id="kadd">${icon('plus')} Rencana konten</button>` : ''}</div>`;
}
function wire(el, redraw) {
  const on = (id, ev, fn) => { const n = el.querySelector(id); if (n) n[ev] = fn; };
  on('#kq', 'oninput', (e) => { S.f.q = e.target.value; redraw(true); });
  for (const [id, k] of [['#kpic', 'pic'], ['#kj', 'jenis'], ['#kpl', 'platform']]) on(id, 'onchange', (e) => { S.f[k] = e.target.value; redraw(); });
  on('#karsip', 'onchange', async (e) => { S.arsip = e.target.checked; await load(); redraw(); });
  on('#kadd', 'onclick', () => formKonten(null, redraw));
  el.querySelectorAll('[data-open]').forEach((n) => { n.onclick = () => detail(S.items.find((x) => x.id === +n.dataset.open), redraw); });
}
async function shell(el, mode) {
  el.innerHTML = '<div class="skeleton">Memuat…</div>'; await load();
  const redraw = (keepFocus) => {
    const q = el.querySelector('#kq'); const pos = q?.selectionStart; el.innerHTML = toolbar() + `<div id="kbody"></div>`; (mode === 'papan' ? papan : mode === 'daftar' ? daftar : kalender)(el.querySelector('#kbody'), redraw); wire(el, redraw);
    if (keepFocus) { const n = el.querySelector('#kq'); n.focus(); n.setSelectionRange(pos, pos); }
  };
  redraw();
}

/* ---------- papan ---------- */
const kartu = (x) => { const d = dueOf(x); const pr = x.project ? `<div class="kt-r">${icon('folder')} ${esc(x.project.title)}</div>` : '';
  return `<div class="kt-card" draggable="${x.can_move}" data-id="${x.id}" data-open="${x.id}"><div class="kt-top"><span class="kt-tag">${esc(x.jenis_nama)}</span><span class="kt-lgs">${logos(x.platforms, S.cfg)}</span></div>
  <div class="kt-t">${esc(x.title)}</div><div class="kt-m"><span>${x.bentuk === 'video' ? 'Video' : 'Non video'}</span><span>${esc(x.ukuran)}</span></div>
  <div class="kt-seg">${x.stages.map((s, i) => `<i class="${i <= x.stages.indexOf(x.status) ? 'on' : ''}"></i>`).join('')}</div>${pr}
  <div class="kt-r"><b>${esc(x.pic_utama)}</b> · PIC utama</div><div class="kt-r ${late(x) ? 'kt-late' : ''}">${icon('clock')} ${d.st ? `${STG[d.st]} ${fmtDate(d.d)}${late(x) ? ', terlambat' : ''}` : `Selesai ${fmtDate((x.done_at || '').slice(0, 10))}`}</div></div>`; };
function papan(el, redraw) {
  const rows = visible();
  el.innerHTML = `<div class="kt-board">${Object.keys(STG).map((s, i) => { const l = rows.filter((x) => x.status === s); return `<div class="kt-col" data-s="${s}"><div class="kt-ch"><span>${i + 1}. ${STG[s]}</span><span class="kt-n">${l.length}</span></div>${l.map(kartu).join('') || '<div class="kt-empty">Kosong</div>'}</div>`; }).join('')}</div>
    <p class="small muted">Seret kartu ke kolom berikutnya. Setiap kali maju, tautan bukti wajib diisi (script, desain, atau postingan). Tahap yang tidak dipakai jenisnya dilewati.</p>`;
  let drag = null;
  el.querySelectorAll('.kt-card').forEach((c) => { c.ondragstart = () => { drag = +c.dataset.id; }; });
  el.querySelectorAll('.kt-col').forEach((c) => { c.ondragover = (e) => e.preventDefault(); c.ondrop = (e) => { e.preventDefault(); const it = S.items.find((x) => x.id === drag); if (it) geser(it, c.dataset.s, redraw); }; });
}
const buktiOf = (x, ke) => (ke === 'design' ? (x.stages.includes('script') ? ['script', 'Tautan script'] : null) : ke === 'upload' ? ['design', 'Tautan desain'] : ke === 'done' ? ['done', x.stages.includes('upload') ? 'Tautan postingan' : 'Tautan berkas (Drive)'] : null);
async function kirim(x, ke, url, redraw) { try { await api(`/konten/items/${x.id}/pindah`, { method: 'POST', body: { ke, url }, key: uuid() }); toast('Kartu dipindahkan'); await load(); redraw(); return true; } catch (e) { toast(e.message, 'err'); return false; } }
function geser(x, ke, redraw) {
  if (!x.stages.includes(ke)) return toast('Tahap itu dilewati untuk jenis konten ini', 'err'); const from = x.stages.indexOf(x.status), to = x.stages.indexOf(ke); if (to === from) return;
  const b = to > from ? buktiOf(x, ke) : null; if (!b) return kirim(x, ke, '', redraw);
  const m = modal(`Pindah ke ${STG[ke]}`, `<div class="alert err" id="ke" hidden></div><p class="small">${esc(x.title)}. ${esc(b[1])} wajib diisi lebih dulu.</p>${field(b[1], `<input class="in" id="ku" placeholder="Tempel tautan, mis. docs.google.com/…" value="${esc(x.evid[b[0]]?.url || '')}">`, { req: 1 })}`,
    { footer: '<button class="btn ghost" data-close>Batal</button><button class="btn" id="kok">Simpan dan pindah</button>' });
  m.el.querySelector('#kok').onclick = (e) => busy(e.currentTarget, async () => { const ok = await kirim(x, ke, m.el.querySelector('#ku').value, redraw); if (ok) m.close(); });
}

/* ---------- daftar ---------- */
function daftar(el) {
  const rows = visible().sort((a, b) => (a.tgl_akhir < b.tgl_akhir ? -1 : 1));
  el.innerHTML = `<div class="card" style="overflow:auto"><table class="tbl"><thead><tr><th>Judul dan jenis</th><th>Platform</th><th>Ukuran</th><th>PIC utama</th><th>Tahap</th><th>Tenggat berikut</th><th>Project</th></tr></thead><tbody>${rows.map((x) => { const d = dueOf(x);
    return `<tr data-open="${x.id}" style="cursor:pointer"><td><b>${esc(x.title)}</b><div class="small muted">${esc(x.jenis_nama)}</div></td><td>${logos(x.platforms, S.cfg) || '–'}</td><td>${esc(x.ukuran)}</td><td>${esc(x.pic_utama)}</td><td><span class="kt-st kt-st-${x.status}">${STG[x.status]}</span></td><td class="${late(x) ? 'kt-late' : ''}">${d.st ? `${STG[d.st]} ${fmtDate(d.d)}` : fmtDate((x.done_at || '').slice(0, 10))}</td><td>${esc(x.project?.title || '–')}</td></tr>`; }).join('') || '<tr><td colspan="7" class="muted">Belum ada konten.</td></tr>'}</tbody></table></div>`;
}

/* ---------- kalender ---------- */
function kalender(el, redraw) {
  const [y, m] = S.mon.split('-').map(Number); const first = new Date(Date.UTC(y, m - 1, 1)); const lead = (first.getUTCDay() + 6) % 7; const days = new Date(Date.UTC(y, m, 0)).getUTCDate(); const ev = {};
  for (const x of visible()) { for (const s of x.stages) { if (s === 'plan') continue; const d = s === 'done' ? (x.done_at || '').slice(0, 10) : x.due[s] || (s === 'upload' ? x.tgl_akhir : ''); if (d && d.startsWith(S.mon)) (ev[d] ||= []).push({ s, x }); } }
  const cells = [...Array(lead).fill(null), ...Array.from({ length: days }, (_, i) => `${S.mon}-${String(i + 1).padStart(2, '0')}`)];
  el.innerHTML = `<div class="kt-calh"><button class="btn ghost" id="kp">Sebelumnya</button><b>${BLN[m - 1]} ${y}</b><button class="btn ghost" id="kn">Berikutnya</button><span class="small muted">Setiap penanda adalah tenggat satu tahap.</span></div>
    <div class="kt-cal">${['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'].map((h) => `<div class="kt-dh">${h}</div>`).join('')}${cells.map((d) => (d ? `<div class="kt-cell ${d === today() ? 'now' : ''}"><div class="kt-dn">${+d.slice(8)}</div>${(ev[d] || []).map(({ s, x }) => `<div class="kt-ev kt-st-${s}" data-open="${x.id}" title="${esc(x.title)}">${STG[s]}: ${esc(x.title)}</div>`).join('')}</div>` : '<div class="kt-cell off"></div>')).join('')}</div>`;
  const go = (n) => { const d = new Date(Date.UTC(y, m - 1 + n, 1)); S.mon = d.toISOString().slice(0, 7); redraw(); }; el.querySelector('#kp').onclick = () => go(-1); el.querySelector('#kn').onclick = () => go(1);
}

/* ---------- detail ---------- */
function detail(x, redraw) {
  const ev = Object.entries(x.evid).map(([k, v]) => `<dt>Bukti ${esc(STG[k === 'script' ? 'script' : k] || k)}</dt><dd><a href="${esc(v.url)}" target="_blank" rel="noopener">${esc(v.url)}</a><div class="small muted">${esc(v.by)}, ${fmtDate(v.at.slice(0, 10))}</div></dd>`).join('');
  const m = modal(x.title, `<dl class="kv"><dt>Jenis</dt><dd>${esc(x.jenis_nama)}</dd><dt>Bentuk dan ukuran</dt><dd>${x.bentuk === 'video' ? 'Video' : 'Non video'}, ${esc(x.ukuran)}</dd><dt>Platform</dt><dd>${logos(x.platforms, S.cfg) || '–'}</dd><dt>Project</dt><dd>${esc(x.project?.title || '–')}</dd>
    <dt>PIC utama</dt><dd>${esc(x.pic_utama)}</dd>${x.stages.filter((s) => ['script', 'design', 'upload'].includes(s)).map((s) => `<dt>${STG[s]}</dt><dd>${esc(x.pic[s])}, tenggat ${fmtDate(x.due[s] || x.tgl_akhir)}</dd>`).join('')}<dt>Tahap</dt><dd>${STG[x.status]}</dd><dt>Brief</dt><dd>${esc(x.brief) || '–'}</dd>${ev}</dl>
    ${x.can_move && x.stages.includes('upload') || x.can_edit ? `<div class="f"><div style="display:flex;justify-content:space-between;align-items:center"><label class="f">Caption</label><button class="btn ghost" id="kcg">${icon('pen')} Buat caption</button></div><textarea class="in" id="kcap" rows="6" maxlength="4000">${esc(x.caption)}</textarea><div class="small muted">Disusun dari templat jenis dan hashtag baku (tanpa AI). Bisa diedit lalu disimpan.</div></div>` : ''}`,
    { size: 'wide', footer: `${x.can_delete ? '<button class="btn ghost" id="kdel" style="margin-right:auto">Hapus</button>' : ''}${x.can_edit && x.status !== 'done' ? '<button class="btn ghost" id="ked">Ubah</button>' : ''}${x.can_move ? '<button class="btn ghost" id="kcs">Simpan caption</button>' : ''}${x.can_move && x.status !== 'done' ? '<button class="btn" id="kgo">Pindah ke tahap berikut</button>' : ''}<button class="btn ghost" data-close>Tutup</button>` });
  const $ = (s) => m.el.querySelector(s);
  if ($('#kcg')) $('#kcg').onclick = (e) => busy(e.currentTarget, async () => { try { $('#kcap').value = (await api(`/konten/items/${x.id}/caption`, { method: 'POST' })).caption; } catch (z) { toast(z.message, 'err'); } });
  if ($('#kcs')) $('#kcs').onclick = (e) => busy(e.currentTarget, async () => { try { await api(`/konten/items/${x.id}/caption`, { method: 'PUT', body: { caption: $('#kcap')?.value || '' } }); toast('Caption tersimpan'); await load(); redraw(); } catch (z) { toast(z.message, 'err'); } });
  if ($('#ked')) $('#ked').onclick = () => { m.close(); formKonten(x, redraw); };
  if ($('#kgo')) $('#kgo').onclick = () => { m.close(); geser(x, x.stages[x.stages.indexOf(x.status) + 1], redraw); };
  if ($('#kdel')) $('#kdel').onclick = async () => { if (await confirmBox({ title: 'Hapus konten', message: `Hapus "${x.title}"?`, danger: true })) { await api('/konten/items/' + x.id, { method: 'DELETE' }); m.close(); await load(); redraw(); } };
}

/* ---------- formulir rencana ---------- */
const addDays = (d, n) => { const t = new Date(d + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
function formKonten(x, redraw) {
  const cfg = S.cfg; const key = uuid(); const cur = x || { jenis_id: cfg.jenis[0].id, bentuk: 'non_video', ukuran: cfg.ukuran.find((u) => u.aktif)?.id, platforms: [], pic: {}, due: {}, tgl_akhir: addDays(today(), 14), stages: [] };
  const pickPic = (id, v) => `<select class="in" id="${id}"><option value="">Pilih PIC</option>${S.pics.map((p) => `<option ${p === v ? 'selected' : ''}>${esc(p)}</option>`).join('')}</select>`;
  const m = modal(x ? 'Ubah Rencana Konten' : 'Rencana Konten', `<div class="alert err" id="ke" hidden></div><div class="fgrid">
    ${field('Jenis konten', `<select class="in" id="kjn" ${x ? 'disabled' : ''}>${cfg.jenis.map((j) => `<option value="${j.id}" ${j.id === cur.jenis_id ? 'selected' : ''}>${esc(j.nama)}</option>`).join('')}</select>`, { req: 1 })}
    ${field('Judul konten', `<input class="in" id="kt" maxlength="150" value="${esc(cur.title || '')}">`, { req: 1 })}
    ${field('Bentuk', `<div class="kt-opt">${[['video', 'Video'], ['non_video', 'Non video']].map(([v, l]) => `<label><input type="radio" name="kb" value="${v}" ${cur.bentuk === v ? 'checked' : ''}> ${l}</label>`).join('')}</div>`, { req: 1 })}
    ${field('Ukuran', `<div class="kt-opt">${cfg.ukuran.filter((u) => u.aktif || u.id === cur.ukuran).map((u) => `<label><input type="radio" name="ku" value="${esc(u.id)}" ${cur.ukuran === u.id ? 'checked' : ''}> ${esc(u.nama)}</label>`).join('')}</div>`, { req: 1 })}
    <div class="full" id="kplw">${field('Platform upload', `<div class="kt-opt">${ordP(cfg.platforms).filter((p) => p.aktif || cur.platforms.includes(p.id)).map((p) => `<label><input type="checkbox" name="kp" value="${p.id}" ${cur.platforms.includes(p.id) ? 'checked' : ''}> ${LOGO[p.id] || ''} ${esc(p.nama)}</label>`).join('')}</div>`, { req: 1 })}</div>
    <div class="full" id="kprw"></div>
    <div id="ksw"><label class="kt-opt"><input type="checkbox" id="kns" ${cur.stages.includes('script') ? 'checked' : ''}> Perlu script</label></div>
    ${field('PIC utama', pickPic('kpu', cur.pic_utama), { req: 1, hint: 'Bawaan: PIC script (atau PIC design bila tanpa script).' })}
    ${field('Arahan/brief', `<textarea class="in" id="kbr" rows="3" maxlength="3000">${esc(cur.brief || '')}</textarea>`, { cls: 'full' })}<div class="full kt-tahap" id="kst"></div></div>`,
    { size: 'wide', footer: `<button class="btn ghost" data-close>Batal</button><button class="btn" id="ksv">${x ? 'Simpan perubahan' : 'Simpan ke Plan'}</button>` });
  const $ = (s) => m.el.querySelector(s); const J = () => cfg.jenis.find((j) => j.id === $('#kjn').value); let touched = {};
  const paint = () => { const j = J(); const ns = j.script === 'wajib' || (j.script === 'pilihan' && $('#kns').checked);
    $('#kplw').hidden = !j.upload; $('#ksw').hidden = j.script !== 'pilihan';
    $('#kprw').innerHTML = j.project === 'none' ? '' : field(`Project terkait${j.project === 'wajib' ? '' : ' (opsional)'}`, `<select class="in" id="kpr"><option value="">${j.project === 'wajib' ? 'Pilih kartu project' : 'Tidak ada'}</option>${S.projects.map((p) => `<option value="${p.id}" ${cur.project_id === p.id ? 'selected' : ''}>${esc(p.title)} (${esc(p.act_date)})</option>`).join('')}</select>`, { req: j.project === 'wajib', hint: j.project === 'wajib' ? 'Buat kartu project lebih dulu di menu kegiatan terkait.' : '' });
    const rows = [...(ns ? ['script'] : []), 'design', ...(j.upload ? ['upload'] : [])]; const last = j.upload ? 'upload' : 'design'; const base = touched[last] ?? cur.due[last] ?? cur.tgl_akhir;
    const off = (o) => addDays(base, -(o === 'script' ? j.off_script : j.off_design)); const dv = (s) => touched[s] ?? cur.due[s] ?? (s === last ? base : off(s));
    $('#kst').innerHTML = `<div class="kt-sg"><b>Tahap</b><b>PIC tahap</b><b>Tenggat</b>${rows.map((s) => `<span>${STG[s]}</span>${pickPic('kp_' + s, cur.pic[s])}<input class="in" type="date" id="kdu_${s}" value="${esc(dv(s))}">`).join('')}</div><div class="small">Tenggat Script dan Design terisi otomatis dari tenggat ${j.upload ? 'Upload' : 'Design'} dan bisa diubah. Done tanpa PIC sendiri: kartu masuk Done saat ${j.upload ? 'tautan postingan' : 'tautan berkas'} diisi.</div>`;
    m.el.querySelectorAll('[id^=kdu_]').forEach((n) => { n.onchange = () => { const s = n.id.slice(4); touched[s] = n.value; if (s === last) for (const o of rows) if (o !== last && touched[o] == null) m.el.querySelector('#kdu_' + o).value = addDays(n.value, -(o === 'script' ? j.off_script : j.off_design)); }; });
    m.el.querySelectorAll('[id^=kp_]').forEach((n) => { n.onchange = () => { if (!$('#kpu').value || $('#kpu').dataset.auto) { const p = $('#kp_script')?.value || $('#kp_design')?.value; $('#kpu').value = p || ''; $('#kpu').dataset.auto = 1; } }; }); };
  $('#kjn').onchange = () => { touched = {}; paint(); }; $('#kns').onchange = paint; paint();
  $('#ksv').onclick = (e) => busy(e.currentTarget, async () => {
    const j = J(); const er = $('#ke'); er.hidden = true; const g = (n) => [...m.el.querySelectorAll(`[name=${n}]:checked`)].map((i) => i.value); const pic = {}, due = {};
    for (const s of ['script', 'design', 'upload']) if ($('#kp_' + s)) { pic[s] = $('#kp_' + s).value; if ($('#kdu_' + s)) due[s] = $('#kdu_' + s).value; }
    const body = { jenis_id: j.id, title: $('#kt').value, bentuk: g('kb')[0], ukuran: g('ku')[0], platforms: j.upload ? g('kp') : [], project_id: $('#kpr')?.value || null, need_script: !!$('#kp_script'), pic, due, pic_utama: $('#kpu').value, brief: $('#kbr').value };
    try { await api(x ? '/konten/items/' + x.id : '/konten/items', { method: x ? 'PUT' : 'POST', body, key }); m.close(); toast('Rencana konten tersimpan'); await load(); redraw(); } catch (z) { er.hidden = false; er.textContent = z.message; }
  });
}

/* ---------- pengaturan admin ---------- */
export async function adminPanel(el) {
  const c = (await api('/konten/config')).config; const J = c.jenis.map((j) => ({ ...j })), P = c.platforms.map((p) => ({ ...p })), U = c.ukuran.map((u) => ({ ...u }));
  const sel = (arr, v) => arr.map(([a, b]) => `<option value="${a}" ${a === v ? 'selected' : ''}>${b}</option>`).join('');
  const draw = () => { el.innerHTML = `<div class="card"><h3>Manajemen Konten</h3><p class="small muted">Berlaku untuk kartu baru. Kartu lama tetap memakai aturan saat dibuat. Merencanakan: admin, VP dan Team Leader Media &amp; Creative, serta nama di Otorisasi Menu (menu Manajemen Konten).</p>
    <h4>Jenis konten dan aturan tahap</h4>${J.map((j, i) => `<div class="kt-set" data-j="${i}"><div class="kt-sr"><input class="in" data-f="nama" value="${esc(j.nama)}" placeholder="Nama jenis"><button class="btn ghost" data-del="${i}">Hapus</button></div>
      <div class="kt-sr"><label>Script <select class="in" data-f="script">${sel([['skip', 'Dilewati'], ['wajib', 'Wajib'], ['pilihan', 'Pilihan per kartu']], j.script)}</select></label><label>Upload <select class="in" data-f="upload">${sel([['1', 'Ya'], ['0', 'Dilewati']], j.upload ? '1' : '0')}</select></label>
      <label>Project <select class="in" data-f="project">${sel([['none', 'Tidak dipakai'], ['opsional', 'Opsional'], ['wajib', 'Wajib']], j.project)}</select></label>
      <label>Script H- <input class="in" type="number" min="0" max="60" data-f="off_script" value="${j.off_script}" style="width:70px"></label><label>Design H- <input class="in" type="number" min="0" max="60" data-f="off_design" value="${j.off_design}" style="width:70px"></label></div>
      <textarea class="in" data-f="caption" rows="2" placeholder="Templat caption: {judul}, {platform}, {project}">${esc(j.caption)}</textarea></div>`).join('')}<button class="btn ghost" id="kaj">${icon('plus')} Tambah jenis</button>
    <h4>Platform upload</h4><div class="kt-opt">${P.map((p, i) => [p, i]).sort(([x], [y]) => (x.id === 'youtube') - (y.id === 'youtube')).map(([p, i]) => `<label><input type="checkbox" data-p="${i}" ${p.aktif ? 'checked' : ''}> ${LOGO[p.id] || ''} ${esc(p.nama)}</label>`).join('')}</div>
    <h4>Ukuran</h4><div class="kt-opt">${U.map((u, i) => `<label><input type="checkbox" data-u="${i}" ${u.aktif ? 'checked' : ''}> ${esc(u.nama)}</label>`).join('')}</div>
    <h4>Caption dan arsip</h4><div class="fgrid">${field('Hashtag baku', `<input class="in" id="kh" maxlength="300" value="${esc(c.hashtag)}">`)}${field('Penutup caption', `<input class="in" id="kpn" maxlength="300" value="${esc(c.penutup)}">`)}${field('Sembunyikan kartu Done setelah (hari)', `<input class="in" type="number" min="7" max="365" id="kar" value="${c.arsip_hari}">`)}</div>
    <div class="alert err" id="kse" hidden></div><div style="margin-top:12px"><button class="btn" id="kss">Simpan pengaturan</button></div></div>`;
    el.querySelectorAll('[data-j]').forEach((b) => { const j = J[+b.dataset.j]; b.querySelectorAll('[data-f]').forEach((n) => { n.onchange = n.oninput = () => { const f = n.dataset.f; j[f] = f === 'upload' ? n.value === '1' : ['off_script', 'off_design'].includes(f) ? Number(n.value) : n.value; }; }); });
    el.querySelectorAll('[data-del]').forEach((b) => { b.onclick = () => { if (J.length > 1) { J.splice(+b.dataset.del, 1); draw(); } }; });
    el.querySelectorAll('[data-p]').forEach((b) => { b.onchange = () => { P[+b.dataset.p].aktif = b.checked; }; }); el.querySelectorAll('[data-u]').forEach((b) => { b.onchange = () => { U[+b.dataset.u].aktif = b.checked; }; });
    el.querySelector('#kaj').onclick = () => { J.push({ id: '', nama: '', script: 'skip', upload: true, project: 'none', off_script: 8, off_design: 4, caption: '' }); draw(); };
    el.querySelector('#kss').onclick = (e) => busy(e.currentTarget, async () => { const er = el.querySelector('#kse'); er.hidden = true; try { await api('/konten/config', { method: 'PUT', body: { jenis: J, platforms: P, ukuran: U, hashtag: el.querySelector('#kh').value, penutup: el.querySelector('#kpn').value, arsip_hari: Number(el.querySelector('#kar').value) } }); toast('Pengaturan tersimpan'); } catch (z) { er.hidden = false; er.textContent = z.message; } }); };
  draw();
}

export default (el) => shell(el, 'papan');
export const daftarTab = (el) => shell(el, 'daftar');
export const kalenderTab = (el) => shell(el, 'kalender');
