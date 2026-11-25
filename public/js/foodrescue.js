import { statusBadge, modeField, modeBadge, respBlock, respButtons, respLists, progress, handleRespond } from './konfirmasi.js';
import { agCard, agGrid } from './agcard.js';
import { state, api, esc, icon, fmtDate, opts, field, empty, listPage, modal, toast, busy, can, lookups, uuid, jakartaNow, photoPicker, photoUrl, confirmBox } from './core.js';

const kv = (rows) => `<dl class="kv">${rows.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${v == null || v === '' ? '–' : v}</dd>`).join('')}</dl>`;
const dot = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
const dec = (n) => { const [a, b] = String(Math.round(n * 100) / 100).split('.'); return dot(a) + (b ? ',' + b : ''); };
const rp = (n) => 'Rp' + dot(n), kg = (n) => dec(n) + ' kg', co2 = (n) => dec(n) + ' kg CO₂e';

/* salin narasi ke clipboard (cadangan: pilih teks + execCommand untuk browser/konteks tanpa Clipboard API) */
async function copy(ta) {
  try { await navigator.clipboard.writeText(ta.value); } catch { ta.select(); if (!document.execCommand('copy')) throw new Error('Gagal menyalin; salin manual dari kotak teks'); }
  toast('Narasi laporan disalin. Tempel ke WhatsApp.');
}
export function narasiModal(a) {
  const m = modal('Laporan Food Rescue', `<textarea class="in" id="nr" readonly rows="22" style="font-family:inherit;line-height:1.5;white-space:pre-wrap">${esc(a.narasi)}</textarea>`, { size: 'wide', footer: `<button class="btn ghost" data-close>Tutup</button><button class="btn" id="cp">${icon('file')} Salin Narasi</button>` });
  m.el.querySelector('#cp').onclick = () => copy(m.el.querySelector('#nr')).catch((e) => toast(e.message, 'error'));
  return m;
}

/* kotak pilih dengan pencarian: ketik untuk menyaring (mengandung kata, bukan awalan); klik atau Enter untuk memilih.
   items = [[nilai, label], ...]; pinned = pilihan yang selalu tampil di bawah (mis. "Lainnya") */
const norm = (t) => String(t).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
export function combo(el, { items, pinned = [], value = '', placeholder = 'Cari atau pilih…', onChange }) {
  const all = [...items, ...pinned]; let val = value ? String(value) : ''; let shown = [], hi = -1;
  const lab = (v) => (all.find((x) => String(x[0]) === String(v)) || ['', ''])[1];
  el.classList.add('cb'); el.innerHTML = `<input class="in" autocomplete="off" role="combobox" aria-expanded="false" placeholder="${esc(placeholder)}" value="${esc(lab(val))}"><div class="cb-list" role="listbox" hidden></div>`;
  const inp = el.querySelector('input'), list = el.querySelector('.cb-list');
  const mark = (t, n) => { const k = n ? norm(t).indexOf(n) : -1; return k < 0 || norm(t).length !== t.length ? esc(t) : `${esc(t.slice(0, k))}<b>${esc(t.slice(k, k + n.length))}</b>${esc(t.slice(k + n.length))}`; };
  const open = (q) => {
    const n = norm(q.trim()); const hit = items.filter((x) => !n || norm(x[1]).includes(n)); shown = [...hit, ...pinned]; hi = n && hit.length ? 0 : -1;
    list.innerHTML = (n && !hit.length ? '<div class="cb-empty">Tidak ditemukan</div>' : '') + shown.map((x, k) => `<div role="option" data-k="${k}" class="${k === hi ? 'on' : ''}">${mark(x[1], n)}</div>`).join('');
    list.hidden = false; inp.setAttribute('aria-expanded', 'true');
  };
  const close = () => { list.hidden = true; inp.setAttribute('aria-expanded', 'false'); };
  const pick = (k) => { const x = shown[k]; if (!x) return; val = String(x[0]); inp.value = x[1]; close(); onChange?.(val); };
  const move = (d) => { if (list.hidden) open(inp.value); if (!shown.length) return; hi = (hi + d + shown.length) % shown.length; list.querySelectorAll('[data-k]').forEach((o) => o.classList.toggle('on', +o.dataset.k === hi)); list.querySelector(`[data-k="${hi}"]`)?.scrollIntoView({ block: 'nearest' }); };
  inp.addEventListener('focus', () => { inp.select(); open(''); });
  inp.addEventListener('input', () => { if (!inp.value.trim() && val) { val = ''; onChange?.(''); } open(inp.value); });
  inp.addEventListener('keydown', (e) => { if (e.key === 'ArrowDown') { e.preventDefault(); move(1); } else if (e.key === 'ArrowUp') { e.preventDefault(); move(-1); } else if (e.key === 'Enter') { if (!list.hidden && hi >= 0) { e.preventDefault(); pick(hi); } } else if (e.key === 'Escape') close(); });
  inp.addEventListener('blur', () => { close(); inp.value = lab(val); }); // teks yang tidak dipilih dari daftar dikembalikan
  list.addEventListener('mousedown', (e) => { const o = e.target.closest('[data-k]'); if (o) { e.preventDefault(); pick(+o.dataset.k); } });
  return { get: () => val, input: inp };
}

/* pilih nama satu per satu (dengan pencarian); tombol hijau menambah baris */
export function multiPick(el, { list, values = [], label, addText, placeholder, req = false, onChange }) {
  let vals = values.length ? [...values] : ['']; const items = list.map((n) => [n, n]);
  const draw = (focus) => {
    el.innerHTML = `<label class="f">${esc(label)}${req ? ' <span class="req">*</span>' : ''}</label>${vals.map((v, i) => `<div style="display:flex;gap:8px;margin-bottom:8px;max-width:520px"><div style="flex:1" data-c="${i}"></div><button type="button" class="ib" data-x="${i}" aria-label="Hapus">×</button></div>`).join('')}<button type="button" class="btn" data-add>${icon('plus')} ${esc(addText)}</button>`;
    const cs = vals.map((v, i) => combo(el.querySelector(`[data-c="${i}"]`), { items, value: v, placeholder, onChange: (x) => { vals[i] = x; onChange?.(); } }));
    if (focus) cs[cs.length - 1].input.focus();
  };
  el.addEventListener('click', (e) => {
    if (e.target.closest('[data-add]')) { vals.push(''); draw(true); }
    const x = e.target.closest('[data-x]'); if (x) { vals.splice(+x.dataset.x, 1); if (!vals.length) vals = ['']; draw(); onChange?.(); }
  });
  draw();
  return { get: () => [...new Set(vals.filter(Boolean))], invalid: () => [] };
}

/* bentuk kepanitiaan: Lunik = koordinator + anggota; Balak = tiap anggota punya spesifik tugas (batas orang per tugas) */
export const JOBS = [['Sekretaris dan Bendahara', 1], ['Moderator dan Acara', 3], ['Relasi dan Kerjasama', 2], ['Perlengkapan', 3], ['Desain dan Dokumentasi', 1]];
export function panitiaPick(el, { list, names = [], jobs = {}, panitia = 'Lunik', label = 'Anggota', addText = 'Tambah Anggota' }) {
  let form = panitia === 'Balak' ? 'Balak' : 'Lunik'; let rows = names.length ? names.map((n) => ({ n, j: jobs[n] || '' })) : [{ n: '', j: '' }]; const items = list.map((n) => [n, n]);
  const draw = (focus) => {
    const bal = form === 'Balak';
    el.innerHTML = field('Bentuk Kepanitiaan', `<select class="in" data-pf>${opts([['Lunik', 'Lunik – koordinator dan anggota'], ['Balak', 'Balak – anggota dengan spesifik tugas']], form)}</select>`, { req: 1 })
      + `<div style="margin-top:12px"><label class="f">${bal ? 'Spesifik Tugas dan Pilih anggota (ketik)' : esc(label)} <span class="req">*</span></label>${rows.map((r, i) => `<div style="display:flex;gap:8px;margin-bottom:8px;max-width:640px;flex-wrap:wrap">${bal ? `<select class="in" data-j="${i}" style="flex:1;min-width:200px"><option value="">Spesifik Tugas…</option>${JOBS.map(([j, mx]) => `<option value="${esc(j)}" ${r.j === j ? 'selected' : ''}>${esc(j)} (maks ${mx})</option>`).join('')}</select>` : ''}<div style="flex:1;min-width:200px" data-c="${i}"></div><button type="button" class="ib" data-x="${i}" aria-label="Hapus">×</button></div>`).join('')}<button type="button" class="btn ghost" data-add>${icon('plus')} ${esc(addText)}</button></div>`;
    const cs = rows.map((r, i) => combo(el.querySelector(`[data-c="${i}"]`), { items, value: r.n, placeholder: bal ? 'Pilih anggota (ketik)' : 'Ketik atau pilih nama', onChange: (v) => { rows[i].n = v; } }));
    if (focus) cs[cs.length - 1].input.focus();
  };
  el.addEventListener('change', (e) => { if (e.target.matches('[data-pf]')) { form = e.target.value; draw(); } else if (e.target.dataset.j != null) rows[+e.target.dataset.j].j = e.target.value; });
  el.addEventListener('click', (e) => { if (e.target.closest('[data-add]')) { rows.push({ n: '', j: '' }); draw(true); } const x = e.target.closest('[data-x]'); if (x) { rows.splice(+x.dataset.x, 1); if (!rows.length) rows = [{ n: '', j: '' }]; draw(); } });
  draw();
  return { get: () => { const ok = rows.filter((r) => r.n); const seen = new Set(); const u = ok.filter((r) => !seen.has(r.n) && seen.add(r.n)); return { panitia: form, members: u.map((r) => r.n), jobs: form === 'Balak' ? Object.fromEntries(u.map((r) => [r.n, r.j])) : {} }; }, invalid: () => [] };
}
export const crewText = (g, names) => (g.panitia === 'Balak' ? names.map((n) => `${n} (${g.jobs?.[n] || '–'})`) : names).join(', ');

/* tiga jenis laporan: rescue (Food Rescue), terima dan distribusi (Food Drive) */
const KM = {
  rescue: { prog: 'Food Rescue', pg: 'Food Rescue', loc: 'Lokasi Pembagian', ph1: 'Foto Saat Penerimaan', ph2: 'Foto Bersama Penerima Manfaat', impact: true },
  terima: { prog: 'Food Drive – Terima', pg: 'Food Drive', loc: 'Lokasi Penerimaan', ph1: 'Foto Saat Penerimaan', ph2: null, impact: false },
  distribusi: { prog: 'Food Drive – Distribusi', pg: 'Food Drive', loc: 'Lokasi Pembagian', ph1: 'Foto Bersama Penerima Manfaat', ph2: null, impact: true },
};

/* ---------- form aktivitas (dipakai di tab Aktivitas dan di modal ubah oleh admin) ---------- */
async function form(el, { kind = 'rescue', initial, agenda, confirmed, onSaved, projects }) {
  const K = KM[kind]; const cfg = await api('/fr/config?kind=' + kind); if (projects) cfg.projects = projects; const L = await lookups();
  const bens = L.beneficiaries.filter((b) => b.status === 'Aktif' || b.id === initial?.beneficiary_id);
  const key = uuid();
  const availUnits = (v) => (v?.units || []).filter((u) => kind !== 'distribusi' || u.stock > 0); // Distribusi: hanya satuan yang masih ada stoknya
  const availVars = (pr) => (pr?.variants || []).filter((v) => availUnits(v).length);
  const autoLine = (pr, qty = '') => { const vs = availVars(pr); const v = vs.length === 1 ? vs[0] : null; return { vid: v ? String(v.id) : '', unit: v ? availUnits(v)[0].unit : '', qty }; };
  const S = initial ? { date: initial.act_date, ben: initial.beneficiary_id ? String(initial.beneficiary_id) : '__lain', loc: initial.beneficiary_id ? '' : initial.location, coord: initial.coordinator,
    pj: initial.projects.map((p) => ({ pid: String(p.project_id), people: String(p.people), lines: p.lines.map((l) => ({ vid: String(l.variant_id), unit: l.unit, qty: String(l.qty) })) })) }
    : { date: agenda.agenda_date, ben: kind === 'terima' ? '__lain' : agenda.beneficiary_id ? String(agenda.beneficiary_id) : '', loc: '', coord: agenda.coordinator, pj: [{ pid: String(agenda.project_id), people: '', lines: [autoLine(cfg.projects.find((x) => x.id === agenda.project_id))] }] };
  let heroes0 = initial ? initial.volunteers : agenda.heroes;
  if (confirmed && cfg.heroes.includes(state.user.name) && !heroes0.includes(state.user.name) && S.coord !== state.user.name) heroes0 = [...heroes0, state.user.name]; // pelapor di luar penugasan: namanya ikut dicatat
  const prj = (id) => cfg.projects.find((p) => String(p.id) === String(id));
  const pcsHint = (v, l) => { const u = v?.units.find((x) => x.unit === l.unit); return u?.pcs_per_unit > 0 && u.unit !== 'pcs' ? `<div class="small muted" style="margin-top:4px" data-pcs>1 ${esc(u.unit)} = ${dec(u.pcs_per_unit)} pcs${Number(l.qty) > 0 ? ` · ${dec(Number(l.qty) * u.pcs_per_unit)} pcs` : ''}</div>` : ''; };
  el.innerHTML = `<div class="alert err" id="fe" hidden></div>
    <div class="card"><h3>Aktivitas</h3><div class="fgrid">${field('Hari, Tanggal', `<input class="in" type="date" id="fd" value="${esc(S.date)}"><div class="small muted" id="fdn" style="margin-top:4px"></div>`, { req: 1 })}
      ${kind === 'terima' ? field(K.loc, `<input class="in" id="fl" maxlength="150" value="${esc(S.loc)}" placeholder="mis. Kantor atau gudang Ruang Pangan">`, { req: 1, cls: 'full' }) : `${field(K.loc, '<div id="fb"></div>', { req: 1 })}
      <div class="full" id="flw" ${S.ben === '__lain' ? '' : 'hidden'}>${field(K.loc + ' (Lainnya)', `<input class="in" id="fl" maxlength="150" value="${esc(S.loc)}" placeholder="mis. Panti Asuhan Mardhotillah Lampung">`, { req: 1 })}</div>`}</div></div>
    <div id="pjs"></div><div style="margin:0 0 14px"><button type="button" class="btn" id="addp">${icon('plus')} Tambah Project</button></div>
    <div class="card"><h3>Upload Foto</h3><div class="fgrid">${field(K.ph1, '<div id="ph1"></div>', { req: 1, hint: '1 foto, maks. 4,5 MB' })}${K.ph2 ? field(K.ph2, '<div id="ph2"></div>', { req: 1, hint: '1 foto, maks. 4,5 MB' }) : ''}</div></div>
    <div class="card"><h3>Kolaborator</h3><div id="fk"></div></div>
    <div class="card"><h3>Regu Bertugas</h3>${field('Koordinator', '<div id="fc"></div>', { req: 1 })} <div style="margin-top:14px" id="fh"></div><div class="small muted" style="margin-top:6px">Hapus nama yang tidak hadir, lalu tambahkan nama pengganti bila ada.</div><div id="fsum" class="alert info small" style="margin-top:14px"></div></div>
    <div style="margin-top:14px"><button class="btn" id="fs">${initial ? 'Simpan Perubahan' : 'Simpan & Buat Laporan'}</button></div>`;
  const $ = (s) => el.querySelector(s);
  if (kind !== 'terima') combo($('#fb'), { items: bens.map((b) => [String(b.id), b.name]), pinned: [['__lain', 'Lainnya (tulis bebas)']], value: S.ben, placeholder: 'Cari mitra penerima manfaat…', onChange: (v) => { S.ben = v; $('#flw').hidden = S.ben !== '__lain'; } });
  combo($('#fc'), { items: cfg.koordinator.map((n) => [n, n]), value: S.coord, placeholder: 'Cari nama koordinator…', onChange: (v) => { S.coord = v; sum(); } });
  const asg = initial ? initial.penugasan : { koordinator: agenda.coordinator, heroes: agenda.heroes };
  const sum = () => { // ringkasan penugasan awal vs yang hadir (dicatat otomatis)
    const A = new Set([asg.koordinator, ...asg.heroes]), R = new Set([S.coord, ...hp.get()].filter(Boolean)); const li = (x) => (x.length ? esc(x.join(', ')) : '–');
    $('#fsum').innerHTML = `<b>Kehadiran regu</b><br>Ditugaskan: ${li([...A])}<br>Tidak hadir: ${li([...A].filter((n) => !R.has(n)))}<br>Pengganti / tambahan: ${li([...R].filter((n) => !A.has(n)))}`;
  };
  const hp = multiPick($('#fh'), { onChange: () => sum(), list: cfg.heroes, values: heroes0, label: 'Food Heroes', addText: 'Tambah Food Heroes', placeholder: 'Ketik atau pilih nama', req: true });
  const kp = multiPick($('#fk'), { list: cfg.kolaborator, values: initial ? initial.collab : [], label: 'Kolaborator (Mitra Organisasi dan Komunitas)', addText: 'Tambah Kolaborator', placeholder: 'Ketik atau pilih nama mitra' });
  sum();
  const p1 = photoPicker($('#ph1'), { initial: initial ? [initial.photo_receive] : [], max: 1, kind: 'foodrescue', label: 'Unggah foto' }), p2 = K.ph2 ? photoPicker($('#ph2'), { initial: initial && initial.photo_group ? [initial.photo_group] : [], max: 1, kind: 'foodrescue', label: 'Unggah foto' }) : null;
  const HARI = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'], BLN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
  const dn = () => { const v = $('#fd').value; if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) { $('#fdn').textContent = ''; return; } const d = new Date(v + 'T00:00:00Z'); $('#fdn').textContent = `${HARI[d.getUTCDay()]}, ${d.getUTCDate()} ${BLN[d.getUTCMonth()]} ${d.getUTCFullYear()}`; };
  const est = (p) => { const pr = prj(p.pid); let k = 0, c = 0, r = 0, miss = false; for (const l of p.lines) { const v = pr?.variants.find((x) => String(x.id) === l.vid); const u = v?.units.find((x) => x.unit === l.unit); const q = Number(l.qty) || 0; if (!u || !q) continue; if (!(u.kg_per_unit > 0) || !(u.rupiah_per_unit > 0)) { miss = true; continue; } k += q * u.kg_per_unit; c += q * (u.co2e_per_unit || 0); r += q * u.rupiah_per_unit; } return { k, c, r, miss }; };
  const drawEst = () => S.pj.forEach((p, i) => { const e = est(p), b = $(`[data-pj="${i}"]`); if (!b || !b.querySelector('[data-est]')) return; b.querySelector('[data-est]').innerHTML = e.miss ? '<span class="small" style="color:var(--error)">Konversi varian belum diatur admin (Pengaturan › Pengaturan Donasi).</span>' : `<div class="fgrid c3">${field('Estimasi Berat Donasi', `<input class="in" readonly value="${kg(e.k)}">`)}${field('Estimasi Pencegahan Emisi CO₂', `<input class="in" readonly value="${co2(e.c)}">`)}${field('Estimasi Penyetaraan Rupiah', `<input class="in" readonly value="${rp(e.r)}">`)}</div>`; });
  const drawP = () => {
    $('#addp').hidden = S.pj.length >= 2;
    $('#pjs').innerHTML = S.pj.map((p, i) => { const pr = prj(p.pid); return `<div class="card" data-pj="${i}"><div style="display:flex;align-items:center;gap:10px"><h3 style="margin:0">Project ${K.pg}${S.pj.length > 1 ? ' ' + (i + 1) : ''}</h3><span class="sp" style="flex:1"></span>${S.pj.length > 1 ? `<button type="button" class="btn ghost" data-rp="${i}">Hapus project</button>` : ''}</div>
      <p class="small muted" style="margin:10px 0 6px"><b>Detail Project</b></p><div class="fgrid c3">${field('Project', `<select class="in" data-f="pid">${opts(cfg.projects.map((x) => [String(x.id), x.name]), p.pid, 'Pilih project')}</select>`, { req: 1 })}${field('Donatur', `<input class="in" readonly value="${esc(pr?.donor || '')}" placeholder="Terisi otomatis">`)}${field('Bentuk Donasi', `<input class="in" readonly value="${esc(pr?.form || '')}" placeholder="Terisi otomatis">`)}</div>
      <p class="small muted" style="margin:14px 0 6px"><b>Varian Donasi</b></p>
      ${p.lines.map((l, j) => { const v = pr?.variants.find((x) => String(x.id) === l.vid); return `<div class="fgrid" style="grid-template-columns:2fr 1.2fr 1fr auto;align-items:end;margin-bottom:8px" data-ln="${j}">${field(j ? '' : 'Varian Donasi', `<select class="in" data-f="vid" ${pr ? '' : 'disabled'}>${opts(((pr?.variants || []).filter((x) => availUnits(x).length || String(x.id) === l.vid)).map((x) => [String(x.id), x.name]), l.vid, pr ? 'Pilih varian' : 'Pilih project dulu')}</select>`, { req: !j })}${field(j ? '' : 'Satuan', `<select class="in" data-f="unit" ${v ? '' : 'disabled'}>${opts((v?.units || []).filter((u) => availUnits(v).includes(u) || u.unit === l.unit).map((u) => [u.unit, kind === 'distribusi' ? `${u.unit} (stok ${dec(u.stock)})` : u.unit]), l.unit, v ? null : 'Pilih varian dulu')}</select>`, { req: !j })}${field(j ? '' : 'Jumlah Porsi', `<input class="in" type="number" min="0" step="any" inputmode="decimal" data-f="qty" value="${esc(l.qty)}" placeholder="40">${pcsHint(v, l)}`, { req: !j })}<div>${p.lines.length > 1 ? `<button type="button" class="ib" data-rl="${j}" aria-label="Hapus varian">×</button>` : ''}</div></div>`; }).join('')}
      <button type="button" class="btn ghost" data-al="${i}">${icon('plus')} Tambah Varian</button>
      ${K.impact ? `<div class="fgrid" style="margin-top:14px">${field('Jumlah Penerima Manfaat', `<div style="display:flex;gap:8px;align-items:center"><input class="in" type="number" min="1" step="1" inputmode="numeric" data-f="people" value="${esc(p.people)}" placeholder="40"><span class="small">orang</span></div>`, { req: 1 })}</div>
      <div data-est style="margin-top:14px"></div>` : ''}</div>`; }).join(''); drawEst();
  };
  drawP(); dn();
  el.addEventListener('input', (e) => { const t = e.target, b = t.closest('[data-pj]'); if (b) { const p = S.pj[+b.dataset.pj], f = t.dataset.f, ln = t.closest('[data-ln]'); if (f === 'qty') { const L1 = p.lines[+ln.dataset.ln]; L1.qty = t.value; const h = ln.querySelector('[data-pcs]'); if (h) h.outerHTML = pcsHint(prj(p.pid)?.variants.find((x) => String(x.id) === L1.vid), L1); } else if (f === 'people') p.people = t.value; drawEst(); } if (t.id === 'fd') { S.date = t.value; dn(); } if (t.id === 'fl') S.loc = t.value; });
  el.addEventListener('change', (e) => {
    const t = e.target, b = t.closest('[data-pj]');
    if (b) { const p = S.pj[+b.dataset.pj], f = t.dataset.f; if (f === 'pid') { p.pid = t.value; const pr = prj(p.pid); p.lines = [autoLine(pr, p.lines[0]?.qty || '')]; drawP(); } else if (f === 'vid') { const ln = p.lines[+t.closest('[data-ln]').dataset.ln]; ln.vid = t.value; ln.unit = availUnits(prj(p.pid)?.variants.find((x) => String(x.id) === t.value))[0]?.unit || ''; drawP(); } else if (f === 'unit') { p.lines[+t.closest('[data-ln]').dataset.ln].unit = t.value; drawP(); } }
  });
  el.addEventListener('click', (e) => {
    const g = (a) => e.target.closest(`[${a}]`);
    if (g('data-rp')) { S.pj.splice(+g('data-rp').dataset.rp, 1); drawP(); } else if (g('data-al')) { S.pj[+g('data-al').dataset.al].lines.push({ vid: '', unit: '', qty: '' }); drawP(); }
    else if (g('data-rl')) { const b = e.target.closest('[data-pj]'); S.pj[+b.dataset.pj].lines.splice(+g('data-rl').dataset.rl, 1); drawP(); }
  });
  $('#addp').onclick = () => { if (S.pj.length < 2) { S.pj.push({ pid: '', people: '', lines: [{ vid: '', unit: '', qty: '' }] }); drawP(); } };
  $('#fs').onclick = (e) => busy(e.target, async () => {
    const er = $('#fe'); er.hidden = true; const fail = (m) => { er.hidden = false; er.textContent = m; er.scrollIntoView({ block: 'center' }); };
    if (p1.uploading() || p2?.uploading()) return fail('Tunggu hingga unggahan foto selesai');
    const body = { act_date: S.date, beneficiary_id: S.ben && S.ben !== '__lain' ? S.ben : null, location: S.ben === '__lain' ? S.loc : '', coordinator: S.coord, volunteers: hp.get(), collab: kp.get(), agenda_id: agenda?.id, confirm_joined: confirmed ? true : undefined, photo_receive: p1.get()[0] || '', photo_group: p2 ? p2.get()[0] || '' : '',
      projects: S.pj.map((p) => ({ project_id: p.pid, people: K.impact ? p.people : 0, lines: p.lines.map((l) => ({ variant_id: l.vid, unit: l.unit, qty: l.qty })) })) };
    if (hp.invalid().length) return fail(`Food Heroes tidak ada dalam daftar: ${hp.invalid().join(', ')}`); if (kp.invalid().length) return fail(`Kolaborator tidak ada dalam daftar mitra: ${kp.invalid().join(', ')}`);
    if (kind === 'terima' ? !S.loc.trim() : !S.ben) return fail(kind === 'terima' ? 'Isi lokasi penerimaan' : 'Pilih lokasi pembagian'); if (S.pj.some((p) => !p.pid)) return fail(`Pilih project ${K.pg}`);
    if (kind === 'distribusi' && !initial) for (const p of S.pj) for (const l of p.lines) { const v = prj(p.pid)?.variants.find((x) => String(x.id) === l.vid); const u = v?.units.find((x) => x.unit === l.unit); if (u && Number(l.qty) > u.stock) return fail(`Jumlah ${v.name} melebihi stok (${dec(u.stock)} ${u.unit})`); }
    try { const a = initial ? await api('/fr/activities/' + initial.id, { method: 'PUT', body }) : await api('/fr/activities', { method: 'POST', body, key }); onSaved(a); } catch (x) { fail(x.message); }
  });
}

const tglPanjang = (v) => { const d = new Date(v + 'T00:00:00Z'); return `${['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'][d.getUTCDay()]}, ${d.getUTCDate()} ${['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'][d.getUTCMonth()]} ${d.getUTCFullYear()}`; };

/* form tambah/ubah agenda: tanggal, project, koordinator, dan Food Heroes yang ditugaskan */
function agendaForm(cfg, ag, done, kind = 'rescue') {
  const key = uuid();
  const m = modal(ag ? 'Ubah Aktivitas' : 'Tambah Aktivitas', `<div class="alert err" id="ae" hidden></div><div class="fgrid">${modeField(kind === 'distribusi' ? ['langsung', 'konfirmatif'] : ['langsung'], ag?.mode)}${field('Tanggal', `<input class="in" type="date" id="at" value="${esc(ag?.agenda_date || jakartaNow().date)}">`, { req: 1 })}${field('Jam patokan', `<input class="in" type="time" id="aj" value="${esc(ag?.start_time || '')}">`, { req: 1, hint: 'Batas tepat waktu presensi QR. Tidak dapat diubah koordinator.' })}
    ${field('Project', `<select class="in" id="ap">${opts(cfg.projects.map((p) => [String(p.id), p.name]), ag ? String(ag.project_id) : '', 'Pilih project')}</select>`, { req: 1 })}
    ${kind === 'terima' ? '' : `${field('Mitra Penerima Manfaat', '<div id="ab"></div>', { cls: 'full', hint: 'Lokasi pembagian. Daftar dari Direktori Mitra → Mitra Penerima Manfaat.' })}${field('Tautan Google Maps', `<input class="in" id="amap" maxlength="500" inputmode="url" placeholder="https://maps.app.goo.gl/…" value="${esc(ag?.maps_url || '')}">`, { cls: 'full', hint: 'Terisi otomatis dari data mitra bila sudah ada. Bila mitra belum punya tautan, tautan yang Anda isi di sini ikut disimpan ke data mitra.' })}`}
    ${field('Koordinator', '<div id="ac"></div>', { req: 1, cls: 'full' })}<div class="full" id="ah"></div></div>`, { size: 'wide', footer: '<button class="btn ghost" data-close>Batal</button><button class="btn" id="as">Simpan Aktivitas</button>' });
  let ben = ag?.beneficiary_id ? String(ag.beneficiary_id) : '';
  if (kind !== 'terima') combo(m.el.querySelector('#ab'), { items: (cfg.beneficiaries || []).map((b) => [String(b.id), b.name + (b.city ? ' · ' + b.city : '')]), value: ben, placeholder: 'Cari mitra penerima manfaat…', onChange: (v) => { ben = v; const x = (cfg.beneficiaries || []).find((b) => String(b.id) === v); m.el.querySelector('#amap').value = x?.maps_url || ''; } });
  const cc = combo(m.el.querySelector('#ac'), { items: cfg.koordinator.map((n) => [n, n]), value: ag?.coordinator || '', placeholder: 'Cari nama koordinator…' });
  const hp = panitiaPick(m.el.querySelector('#ah'), { list: cfg.heroes, names: ag?.heroes || [], jobs: ag?.jobs || {}, panitia: ag?.panitia || 'Lunik' });
  m.el.querySelector('#as').onclick = (e) => busy(e.target, async () => {
    const er = m.el.querySelector('#ae'); er.hidden = true; const g = (i) => m.el.querySelector('#' + i).value;
        const body = { kind, mode: g('am'), agenda_date: g('at'), start_time: g('aj'), project_id: g('ap'), coordinator: cc.get(), heroes: hp.get().members, panitia: hp.get().panitia, jobs: hp.get().jobs, ...(kind === 'terima' ? {} : { beneficiary_id: ben || null, maps_url: g('amap').trim() }) };
    try { ag ? await api('/fr/agendas/' + ag.id, { method: 'PUT', body }) : await api('/fr/agendas', { method: 'POST', body, key }); toast('Aktivitas tersimpan'); m.close(); done(); } catch (x) { er.hidden = false; er.textContent = x.message; }
  });
}

/* jendela detail aktivitas: data aktivitas + (bila konfirmatif) progres dan daftar konfirmasi bernomor */
function agendaDetail(g, { reload, report }) {
  const m = modal('Detail Aktivitas', `${kv([['Project', `<b>${esc(g.emoji)} ${esc(g.project_name)}</b>`], ['Tanggal', tglPanjang(g.agenda_date)], ['Jam patokan', esc(g.start_time || '–')], ['Status', statusBadge(g.agenda_date)], ['Jenis penugasan', modeBadge(g)], ['Koordinator', esc(g.coordinator)], ['Bentuk kepanitiaan', esc(g.panitia || 'Lunik')], ['Anggota', esc(crewText(g, g.heroes))], ...(g.kind === 'terima' ? [] : [['Mitra penerima manfaat', esc(g.beneficiary_name)], ['Google Maps', g.maps_link ? `<a href="${esc(g.maps_link)}" target="_blank" rel="noopener noreferrer">Buka di Google Maps</a>` : '']])])}
    ${g.mode === 'konfirmatif' && g.resp ? `<div style="margin:14px 0 6px"><b>Konfirmasi kehadiran</b></div>${progress(g.resp)}${respButtons(g)}<div style="margin-top:12px">${respLists(g.resp)}</div>` : ''}`,
    { size: 'wide', footer: `${g.agenda_date <= jakartaNow().date ? '<button class="btn" id="lp" style="background:#2B6B5C;color:#fff;font-weight:600">Lapor Aktivitas</button>' : ''}<button class="btn ghost" data-close>Tutup</button>` }); // tombol lapor hanya saat status Berlangsung (Rencana belum)
  m.el.addEventListener('click', async (e) => { if (await handleRespond(e, 'fr', () => { m.close(); reload(); })) return; });
  m.el.querySelector('#lp')?.addEventListener('click', () => { m.close(); report(g); });
}

export const aktivitas = (kind = 'rescue') => async (el) => {
  const K = KM[kind];
  if (!can('admin', 'executive', 'reguler')) { el.innerHTML = '<div class="card empty"><b>Akses terbatas</b>Menu ini tidak tersedia untuk kewenangan Anda.</div>'; return; }
  const list = async () => {
    el.innerHTML = '<div class="skeleton">Memuat dampak…</div>';
    let ags, cfg; try { [ags, cfg] = await Promise.all([api('/fr/agendas?kind=' + kind), api('/fr/config?kind=' + kind)]); } catch (e) { el.innerHTML = `<div class="card empty"><b>Gagal memuat</b>${esc(e.message)}</div>`; return; }
    el.innerHTML = `<div class="toolbar"><div><b>Aktivitas ${esc(K.prog)}</b><div class="small muted">Klik salah satu aktivitas untuk melihat detail dan mengisi laporannya.</div></div><div class="sp"></div>${ags.can_add ? `<button class="btn" id="ta">${icon('plus')} Tambah Aktivitas</button>` : ''}</div>
      ${ags.rows.length ? agGrid(ags.rows.map((g) => agCard({ id: g.id, title: `${esc(g.emoji)} ${esc(g.project_name)}`, badges: `${g.mine ? '<span class="badge b-gray">Anda ditugaskan</span>' : ''}${statusBadge(g.agenda_date)}${modeBadge(g)}`, date: tglPanjang(g.agenda_date) + (g.start_time ? ' · pukul ' + g.start_time : ''),
        lines: [[kind === 'terima' ? 'Lokasi' : 'Mitra penerima', kind === 'terima' ? '' : g.beneficiary_name], ['Koordinator', g.coordinator], ['Kepanitiaan', g.panitia || 'Lunik'], ['Anggota', crewText(g, g.heroes)]], extra: respBlock(g), canManage: ags.can_manage }))) : `<div class="card">${empty('Belum ada aktivitas', ags.can_add ? 'Klik Tambah Aktivitas untuk menugaskan koordinator dan Food Heroes, lalu isi laporannya.' : 'Aktivitas akan muncul di sini setelah ditambahkan oleh Massara Hannifa atau Administrator.')}</div>`}`;
    if (ags.can_add) el.querySelector('#ta').onclick = () => agendaForm(cfg, null, list, kind);
    const open = (g, confirmed = false) => { el.innerHTML = `<div style="margin-bottom:12px"><button class="btn ghost" id="bk">← Kembali ke daftar aktivitas</button></div><div class="alert info small">Aktivitas: <b>${esc(g.project_name)}</b> · ${tglPanjang(g.agenda_date)}</div><div id="fr"></div>`;
      el.querySelector('#bk').onclick = list;
      form(el.querySelector('#fr'), { kind, agenda: g, confirmed, onSaved: (a) => { toast(`Aktivitas ${K.prog} tersimpan`); narasiModal(a); list(); } }).catch((e) => { el.querySelector('#fr').innerHTML = `<div class="card empty"><b>Gagal memuat</b>${esc(e.message)}</div>`; }); };
    const find = (id) => ags.rows.find((x) => String(x.id) === String(id));
    const report = async (g) => {
      if (g.need_confirm) { // pelapor di luar penugasan wajib konfirmasi ikut serta
        const ok = await confirmBox({ title: 'Konfirmasi keikutsertaan', message: `Anda tidak ditugaskan pada aktivitas <b>${esc(g.project_name)}</b> (${tglPanjang(g.agenda_date)}).<br>Apakah Anda memang mengikuti project ini dan akan melaporkannya?`, confirmText: 'Ya, saya mengikuti project ini' });
        if (!ok) return;
        return open(g, true);
      }
      open(g);
    };
    el.onclick = async (e) => {
      if (await handleRespond(e, 'fr', list)) return;
      const ed = e.target.closest('[data-ed]'), rm = e.target.closest('[data-rm]'), card = e.target.closest('[data-ag]');
      if (ed) return agendaForm(cfg, find(ed.dataset.ed), list, kind);
      if (rm) { if (!(await confirmBox({ title: 'Hapus aktivitas?', message: 'Aktivitas yang belum dilaporkan akan dihapus.', confirmText: 'Hapus', danger: true }))) return; try { await api('/fr/agendas/' + rm.dataset.rm, { method: 'DELETE' }); toast('Aktivitas dihapus'); list(); } catch (x) { toast(x.message, 'error'); } return; }
      if (card) agendaDetail(find(card.dataset.ag), { reload: list, report });
    };
    el.onkeydown = (e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches?.('[data-ag]')) { e.preventDefault(); e.target.click(); } };
  };
  list();
};

/* ---------- riwayat ---------- */
function detail(id, reload, kind = 'rescue') {
  const K = KM[kind];
  const m = modal(`Detail ${K.prog}`, '<div class="skeleton">Memuat dampak…</div>', { size: 'wide' });
  api('/fr/activities/' + id).then((a) => {
    m.body.innerHTML = `${kv([['Kode', esc(a.code)], ['Tanggal', fmtDate(a.act_date)], [K.loc, esc(a.location)], ['Koordinator', esc(a.coordinator)], ['Food Heroes', esc(a.volunteers.join(', '))], ['Penugasan awal', esc([a.penugasan.koordinator + ' (koordinator)', ...a.penugasan.heroes].join(', '))], ['Tidak hadir', esc(a.kehadiran.tidak_hadir.join(', '))], ['Pengganti / tambahan', esc(a.kehadiran.pengganti.join(', '))], ['Kolaborator', esc(a.collab.join(', '))], ['Dicatat oleh', esc(a.created_by_name || '–')]])}
      ${a.projects.map((p, i) => `<div class="card" style="margin:12px 0;padding:14px"><b>${esc(p.project_name)}</b><div class="small muted" style="margin-bottom:8px">${esc(p.donor)} · ${esc(p.form)}</div>${kv([['Varian', p.lines.map((l) => `${esc(l.variant_name)}: ${dec(l.qty)} ${esc(l.unit)}`).join('<br>')], ...(K.impact ? [['Penerima manfaat', dot(p.people) + ' orang'], ['Estimasi berat', kg(p.kg)], ['Estimasi emisi CO₂ dicegah', co2(p.co2e)], ['Estimasi rupiah', rp(p.rupiah)]] : [])])}</div>`).join('')}
      <div class="small muted" style="margin:0 0 4px">${esc([K.ph1, K.ph2].filter(Boolean).join(' · '))}</div><div class="thumbs" style="margin-bottom:12px">${[a.photo_receive, a.photo_group].filter(Boolean).map((f) => `<a class="thumb" style="width:140px;height:105px" href="${photoUrl(f)}" target="_blank" rel="noopener"><img src="${photoUrl(f)}" alt="Foto" loading="lazy"></a>`).join('')}</div>
      <label class="f">Narasi laporan WhatsApp</label><textarea class="in" id="nr" readonly rows="16" style="font-family:inherit;line-height:1.5">${esc(a.narasi)}</textarea>`;
    m.el.insertAdjacentHTML('beforeend', `<div class="mf">${can('admin') ? '<button class="btn danger" id="dl">Hapus</button><button class="btn ghost" id="ed">Ubah</button>' : ''}<span style="flex:1"></span><button class="btn" id="cp">Salin Narasi</button></div>`);
    m.el.querySelector('#cp').onclick = () => copy(m.el.querySelector('#nr')).catch((e) => toast(e.message, 'error'));
    if (can('admin')) {
      m.el.querySelector('#ed').onclick = async () => { m.close(); const all = await api('/fr/projects?kind=' + kind); const em = modal(`Ubah ${a.code}`, '<div id="ef"></div>', { size: 'wide' }); form(em.el.querySelector('#ef'), { kind, initial: a, projects: all.projects, onSaved: () => { em.close(); toast('Perubahan tersimpan'); reload(); } }); };
      m.el.querySelector('#dl').onclick = async () => { if (!(await confirmBox({ title: 'Hapus aktivitas?', message: `Aktivitas <b>${esc(a.code)}</b> (${esc(a.location)}) akan dihapus permanen.`, confirmText: 'Hapus', danger: true }))) return; try { await api('/fr/activities/' + id, { method: 'DELETE' }); m.close(); toast('Aktivitas dihapus'); reload(); } catch (x) { toast(x.message, 'error'); } };
    }
  }).catch((x) => { m.body.innerHTML = `<div class="alert err">${esc(x.message)}</div>`; });
}
export const riwayat = (kind = 'rescue') => async (el) => {
  const K = KM[kind];
  const cols = [{ label: 'Tanggal', render: (r) => `<span class="nowrap">${fmtDate(r.act_date)}</span>` }, { label: K.loc.replace('Lokasi ', 'Lokasi '), render: (r) => `<b>${esc(r.location)}</b><div class="small muted">${esc(r.code)}</div>` }, { label: 'Project', render: (r) => esc(r.projects) },
    ...(K.impact ? [{ label: 'Penerima', cls: 'num', render: (r) => dot(r.people) + ' orang' }, { label: 'Berat', cls: 'num', render: (r) => kg(r.kg) }, { label: 'Rupiah', cls: 'num', render: (r) => rp(r.rupiah) }] : [{ label: 'Donasi diterima', render: (r) => esc(r.porsi) }]),
    { label: 'Koordinator', render: (r) => esc(r.coordinator) }, { label: '', render: () => `<div class="acts"><button class="ib" data-act="view" title="Lihat detail" aria-label="Lihat detail">${icon('eye')}</button></div>` }];
  listPage(el, { endpoint: '/fr/activities', initial: { kind }, limit: 10, searchPlaceholder: 'Cari lokasi, project, koordinator, kode…',
    filters: [{ key: 'from', label: 'Dari', type: 'date' }, { key: 'to', label: 'Sampai', type: 'date' }], columns: cols,
    onAction: (a, r, reload) => detail(r.id, reload, kind),
    empty: (f) => (f ? empty('Tidak ditemukan', 'Coba ubah kata kunci atau filter.') : empty('Belum ada riwayat', `Aktivitas ${K.prog} yang dicatat akan tampil di sini.`)) });
  el.addEventListener('click', (e) => { const tr = e.target.closest('tbody tr'); if (tr && !e.target.closest('button,a')) tr.querySelector('[data-act]')?.click(); });
};

/* ---------- Manajemen Stok Food Drive: donasi diterima (laporan Terima) − didistribusikan (laporan Distribusi) ---------- */
export async function stok(el) {
  el.innerHTML = '<div class="pagehead"><div><h2>Manajemen Stok</h2><p>Stok donasi Food Drive: total yang diterima Ruang Pangan berdasarkan laporan Terima, dikurangi yang sudah didistribusikan. Hanya donasi yang masih ada stoknya yang ditampilkan.</p></div></div><div id="sk"><div class="skeleton">Memuat dampak…</div></div>';
  const box = el.querySelector('#sk'); let d; try { d = await api('/fd/stok'); } catch (e) { box.innerHTML = `<div class="card empty"><b>Gagal memuat</b>${esc(e.message)}</div>`; return; }
  const vs = d.projects.flatMap((p) => p.variants); const rows = vs.flatMap((v) => v.units);
  const stat = (l, v) => `<div class="card" style="padding:14px 16px;margin:0"><div class="small muted">${l}</div><div style="font-size:22px;font-weight:600;color:#2B6B5C">${v}</div></div>`;
  box.innerHTML = d.projects.length ? `<div class="grid g4" style="margin-bottom:14px">${stat('Project dengan stok', d.projects.length)}${stat('Varian dengan stok', vs.length)}${stat('Estimasi berat stok', kg(rows.reduce((s2, u) => s2 + (u.kg || 0), 0)))}</div>
    ${d.projects.map((p) => `<div class="card" style="margin-bottom:14px"><h3 style="margin:0 0 4px">${esc(p.emoji)} ${esc(p.name)}</h3><p class="small muted" style="margin:0 0 10px">Donatur: <b>${esc(p.donor)}</b> · Bentuk donasi: <b>${esc(p.form)}</b></p>
      <div class="table-wrap"><table class="t"><thead><tr><th>Varian</th><th>Satuan</th><th class="num">Diterima</th><th class="num">Didistribusikan</th><th class="num">Sisa stok</th><th class="num">Estimasi berat</th><th>Terakhir diterima</th></tr></thead><tbody>${p.variants.map((v) => v.units.map((u, i) => `<tr>${i ? '' : `<td rowspan="${v.units.length}"><b>${esc(v.name)}</b></td>`}<td>${esc(u.unit)}</td><td class="num">${dec(u.in)}</td><td class="num">${dec(u.out)}</td><td class="num"><span class="badge b-ok">${dec(u.stock)} ${esc(u.unit)}</span></td><td class="num">${u.kg == null ? '–' : kg(u.kg)}</td><td>${u.last_in ? fmtDate(u.last_in) : '–'}</td></tr>`).join('')).join('')}</tbody></table></div></div>`).join('')}`
    : `<div class="card">${empty('Belum ada stok', 'Stok terbentuk otomatis dari laporan Terima. Donasi yang sudah habis didistribusikan tidak ditampilkan.')}</div>`;
}
