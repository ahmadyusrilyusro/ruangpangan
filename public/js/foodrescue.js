import { statusBadge, modeField, modeBadge, respBlock, respButtons, respLists, progress, handleRespond } from './konfirmasi.js';
import { agCard, agGrid } from './agcard.js';
import { storyEligible, storyModal } from './story.js';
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
  const m = modal('Laporan Food Rescue', `<textarea class="in" id="nr" readonly rows="22" style="font-family:inherit;line-height:1.5;white-space:pre-wrap">${esc(a.narasi)}</textarea>`, { size: 'wide', footer: `<button class="btn ghost" data-close>Tutup</button><button class="btn" id="cp">${icon('file')} Salin Narasi</button>${storyEligible(a) ? '<button class="btn" id="st">Story Instagram</button>' : ''}` });
  m.el.querySelector('#cp').onclick = () => copy(m.el.querySelector('#nr')).catch((e) => toast(e.message, 'error'));
  m.el.querySelector('#st')?.addEventListener('click', () => storyModal(a));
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
  terima: { prog: 'Food Drive – Terima dan Pilah', pg: 'Food Drive', loc: 'Lokasi Penerimaan', ph1: 'Foto Saat Penerimaan', ph2: null, impact: false, pilah: true },
  distribusi: { prog: 'Food Drive – Distribusi', pg: 'Food Drive', loc: 'Lokasi Pembagian', ph1: 'Foto Bersama Penerima Manfaat', ph2: null, impact: true },
};

/* ---------- form aktivitas (dipakai di tab Aktivitas dan di modal ubah oleh admin) ---------- */
async function form(el, { kind = 'rescue', initial, agenda, confirmed, onSaved, projects }) {
  const K = KM[kind]; const cfg = await api('/fr/config?kind=' + kind); if (projects) cfg.projects = projects; const L = await lookups();
  const bens = L.beneficiaries.filter((b) => b.status === 'Aktif' || b.id === initial?.beneficiary_id);
  const key = uuid();
  const ros = agenda && !initial ? await api(`/presensi/aktivitas/fr/${agenda.id}/roster`).catch(() => ({ wajib: false, rows: [] })) : { wajib: false, rows: [] }; const kunci = ros.wajib && state.user.role !== 'admin'; // wajib presensi: regu hadir otomatis dari presensi, tanpa tombol tambah (admin boleh menambah)
  const GN = { layak: 'Layak Konsumsi', tidak: 'Tidak Layak Konsumsi' };
  const stk = (u, g) => (g === 'tidak' ? u.stock_tidak : u.stock_layak) || 0;
  const gr = (v) => v?.grades || ['layak', 'tidak']; // Food Back to Nature: hanya Tidak Layak Konsumsi
  const availUnits = (v, g) => (v?.units || []).filter((u) => kind !== 'distribusi' || (g ? gr(v).includes(g) && stk(u, g) > 0 : gr(v).some((x) => stk(u, x) > 0))); // Distribusi: hanya satuan/kondisi yang masih ada stoknya
  const availVars = (pr) => (pr?.variants || []).filter((v) => availUnits(v).length);
  const firstGrade = (v) => gr(v).find((g) => availUnits(v, g).length) || gr(v)[0];
  const newLine = (v, qty = '') => ({ vid: v ? String(v.id) : '', grade: v ? firstGrade(v) : 'layak', unit: v ? availUnits(v, firstGrade(v))[0].unit : '', qty, lay: '', tdk: '', dl: '', dt: '' });
  const autoLine = (pr, qty = '') => { const vs = availVars(pr); return newLine(vs.length === 1 ? vs[0] : null, qty); };
  const S = initial ? { date: initial.act_date, ben: initial.beneficiary_id ? String(initial.beneficiary_id) : '__lain', loc: initial.beneficiary_id ? '' : initial.location, coord: initial.coordinator,
    pj: initial.projects.map((p) => ({ pid: String(p.project_id), people: String(p.people), lines: p.lines.map((l) => ({ vid: String(l.variant_id), unit: l.unit, qty: String(l.qty), grade: l.grade || 'layak', lay: String(l.qty_layak ?? l.qty), tdk: String(l.qty_tidak ?? 0), dl: l.deadline_layak || '', dt: l.deadline_tidak || '' })) })) }
    : { date: agenda.agenda_date, ben: kind === 'terima' ? '__lain' : agenda.beneficiary_id ? String(agenda.beneficiary_id) : '', loc: '', coord: agenda.coordinator, pj: [{ pid: String(agenda.project_id), people: '', lines: [autoLine(cfg.projects.find((x) => x.id === agenda.project_id))] }] };
  if (kind === 'distribusi') { const o = initial || agenda; Object.assign(S, initial // Lokasi Pembagian (Mitra Lokasi / Lainnya) dan Penerima Manfaat (Direktori / Lainnya) dipisah
    ? { lok: o.location_id ? String(o.location_id) : '__lain', loc: o.location_id ? '' : o.location, maps: o.location_id ? '' : o.maps_url || '', ben: o.beneficiary_id ? String(o.beneficiary_id) : o.ben_text ? '__lain' : '', benText: o.ben_text || '' }
    : { lok: o.location_id ? String(o.location_id) : o.location_text ? '__lain' : '', loc: o.location_text || '', maps: o.location_text ? o.maps_url || '' : '', ben: o.beneficiary_id ? String(o.beneficiary_id) : o.ben_text ? '__lain' : '', benText: o.ben_text || '' }); }
  let heroes0 = initial ? initial.volunteers : agenda.heroes;
  if (confirmed && cfg.heroes.includes(state.user.name) && !heroes0.includes(state.user.name) && S.coord !== state.user.name) heroes0 = [...heroes0, state.user.name]; // pelapor di luar penugasan: namanya ikut dicatat
  const prj = (id) => cfg.projects.find((p) => String(p.id) === String(id));
  const pcsHint = (v, l) => { const u = v?.units.find((x) => x.unit === l.unit); return u?.pcs_per_unit > 0 && u.unit !== 'pcs' ? `<div class="small muted" style="margin-top:4px" data-pcs>1 ${esc(u.unit)} = ${dec(u.pcs_per_unit)} pcs${Number(l.qty) > 0 ? ` · ${dec(Number(l.qty) * u.pcs_per_unit)} pcs` : ''}</div>` : ''; };
  el.innerHTML = `<div class="alert err" id="fe" hidden></div>
    <div class="card"><h3>Aktivitas</h3><div class="fgrid">${field('Hari, Tanggal', `<input class="in" type="date" id="fd" value="${esc(S.date)}"><div class="small muted" id="fdn" style="margin-top:4px"></div>`, { req: 1 })}
      ${kind === 'distribusi' ? `${field('Lokasi Pembagian', '<div id="fb"></div>', { req: 1 })}<div class="full" id="flw" ${S.lok === '__lain' ? '' : 'hidden'}>${field('Lokasi Pembagian (Lainnya, isian singkat)', `<input class="in" id="fl" maxlength="150" value="${esc(S.loc)}" placeholder="mis. Aula RW 05 Way Halim">`, { req: 1 })}${field('Tautan Google Maps', `<input class="in" id="fm" maxlength="500" inputmode="url" placeholder="https://maps.app.goo.gl/…" value="${esc(S.maps)}">`, { hint: 'Opsional.' })}</div><div class="small muted full" id="fmx"></div>
      ${field('Penerima Manfaat', '<div id="fp"></div>', { req: 1 })}<div class="full" id="fpw" ${S.ben === '__lain' ? '' : 'hidden'}>${field('Penerima Manfaat (Lainnya)', `<input class="in" id="fpt" maxlength="150" value="${esc(S.benText)}" placeholder="mis. Warga RT 03 Kampung Baru">`, { req: 1 })}</div>` : kind === 'terima' ? field(K.loc, `<input class="in" id="fl" maxlength="150" value="${esc(S.loc)}" placeholder="Kesekretariatan Ruang Pangan">`, { req: 1, cls: 'full' }) : `${field(K.loc, '<div id="fb"></div>', { req: 1 })}
      <div class="full" id="flw" ${S.ben === '__lain' ? '' : 'hidden'}>${field(K.loc + ' (Lainnya)', `<input class="in" id="fl" maxlength="150" value="${esc(S.loc)}" placeholder="mis. Panti Asuhan Mardhotillah Lampung">`, { req: 1 })}</div>`}</div></div>
    <div id="pjs"></div><div style="margin:0 0 14px"><button type="button" class="btn" id="addp">${icon('plus')} Tambah Project</button></div>
    <div class="card"><h3>Upload Foto</h3><div class="fgrid">${field(K.ph1, '<div id="ph1"></div>', { req: 1, hint: '1 foto, maks. 4,5 MB' })}${K.ph2 ? field(K.ph2, '<div id="ph2"></div>', { req: 1, hint: '1 foto, maks. 4,5 MB' }) : ''}</div></div>
    <div class="card"><h3>Kolaborator</h3><div id="fk"></div></div>
    <div class="card"><h3>Regu Bertugas</h3>${kunci ? `<div id="fh">${ros.rows.length ? `<table class="t"><thead><tr><th>Nama</th><th>Jam</th><th>Status</th></tr></thead><tbody>${ros.rows.map((x) => `<tr><td>${esc(x.name)}</td><td>${esc(x.jam)}</td><td>${esc(x.status)}</td></tr>`).join('')}</tbody></table>` : '<span class="muted">Belum ada yang presensi.</span>'}</div><div class="small muted" style="margin-top:6px">Daftar hadir dan koordinator diambil otomatis dari presensi QR. Peserta yang tidak presensi hanya dapat ditambahkan admin.</div>` : `${field('Koordinator', '<div id="fc"></div>', { req: 1 })} <div style="margin-top:14px" id="fh"></div><div class="small muted" style="margin-top:6px">${ros.wajib ? 'Admin: daftar terisi sesuai penugasan; sesuaikan dengan presensi bila perlu.' : 'Hapus nama yang tidak hadir, lalu tambahkan nama pengganti bila ada.'}</div>`}<div id="fsum" class="alert info small" style="margin-top:14px"></div></div>
    ${initial ? `<div class="card"><h3>Perubahan</h3>${field('Alasan perubahan', '<input class="in" id="fal" maxlength="300" placeholder="mis. Salah input jumlah porsi">', { req: 1, hint: 'Wajib; tercatat di jejak audit.' })}</div>` : ''}
    <div style="margin-top:14px"><button class="btn" id="fs">${initial ? 'Simpan Perubahan' : 'Simpan & Buat Laporan'}</button></div>`;
  const $ = (s) => el.querySelector(s);
  if (kind === 'distribusi') {
    const mx = () => { const x = (cfg.locations || []).find((l) => String(l.id) === S.lok); $('#fmx').innerHTML = x?.maps_url ? `Google Maps: <a href="${esc(x.maps_url)}" target="_blank" rel="noopener noreferrer">${esc(x.maps_url)}</a>` : S.lok && S.lok !== '__lain' ? 'Lokasi ini belum punya tautan Google Maps.' : ''; };
    combo($('#fb'), { items: (cfg.locations || []).map((l) => [String(l.id), l.name + (l.city ? ' · ' + l.city : '')]), pinned: [['__lain', 'Lainnya (tulis singkat)']], value: S.lok, placeholder: 'Cari lokasi pembagian…', onChange: (v) => { S.lok = v; $('#flw').hidden = v !== '__lain'; mx(); } }); mx();
    combo($('#fp'), { items: bens.map((b) => [String(b.id), b.name]), pinned: [['__lain', 'Lainnya (tulis bebas)']], value: S.ben, placeholder: 'Cari penerima manfaat…', onChange: (v) => { S.ben = v; $('#fpw').hidden = v !== '__lain'; } });
  } else if (kind !== 'terima') combo($('#fb'), { items: bens.map((b) => [String(b.id), b.name]), pinned: [['__lain', 'Lainnya (tulis bebas)']], value: S.ben, placeholder: 'Cari mitra penerima manfaat…', onChange: (v) => { S.ben = v; $('#flw').hidden = S.ben !== '__lain'; } });
  if (!kunci) combo($('#fc'), { items: cfg.koordinator.map((n) => [n, n]), value: S.coord, placeholder: 'Cari nama koordinator…', onChange: (v) => { S.coord = v; sum(); } });
  const asg = initial ? initial.penugasan : { koordinator: agenda.coordinator, heroes: agenda.heroes };
  const sum = () => { // ringkasan penugasan awal vs yang hadir (dicatat otomatis)
    const A = new Set([asg.koordinator, ...asg.heroes]), R = new Set((kunci ? ros.rows.map((x) => x.name) : [S.coord, ...hp.get()]).filter(Boolean)); const li = (x) => (x.length ? esc(x.join(', ')) : '–');
    $('#fsum').innerHTML = `<b>Kehadiran regu</b><br>Ditugaskan: ${li([...A])}<br>Tidak hadir: ${li([...A].filter((n) => !R.has(n)))}<br>Pengganti / tambahan: ${li([...R].filter((n) => !A.has(n)))}`;
  };
  const hp = kunci ? { get: () => [], invalid: () => [] } : multiPick($('#fh'), { onChange: () => sum(), list: cfg.heroes, values: heroes0, label: 'Food Heroes', addText: 'Tambah Food Heroes', placeholder: 'Ketik atau pilih nama', req: true });
  const kp = multiPick($('#fk'), { list: cfg.kolaborator, values: initial ? initial.collab : [], label: 'Kolaborator (Mitra Organisasi dan Komunitas)', addText: 'Tambah Kolaborator', placeholder: 'Ketik atau pilih nama mitra' });
  sum();
  const p1 = photoPicker($('#ph1'), { initial: initial ? [initial.photo_receive] : [], max: 1, kind: 'foodrescue', label: 'Unggah foto' }), p2 = K.ph2 ? photoPicker($('#ph2'), { initial: initial && initial.photo_group ? [initial.photo_group] : [], max: 1, kind: 'foodrescue', label: 'Unggah foto' }) : null;
  const HARI = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'], BLN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
  const dn = () => { const v = $('#fd').value; if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) { $('#fdn').textContent = ''; return; } const d = new Date(v + 'T00:00:00Z'); $('#fdn').textContent = `${HARI[d.getUTCDay()]}, ${d.getUTCDate()} ${BLN[d.getUTCMonth()]} ${d.getUTCFullYear()}`; };
  const est = (p) => { const pr = prj(p.pid); let k = 0, c = 0, r = 0, miss = false; for (const l of p.lines) { const v = pr?.variants.find((x) => String(x.id) === l.vid); const u = v?.units.find((x) => x.unit === l.unit); const q = Number(l.qty) || 0; if (!u || !q) continue; if (!(u.kg_per_unit > 0) || !(u.rupiah_per_unit > 0)) { miss = true; continue; } k += q * u.kg_per_unit; c += q * (u.co2e_per_unit || 0); r += q * u.rupiah_per_unit; } return { k, c, r, miss }; };
  const drawEst = () => S.pj.forEach((p, i) => { const e = est(p), b = $(`[data-pj="${i}"]`); if (!b || !b.querySelector('[data-est]')) return; b.querySelector('[data-est]').innerHTML = e.miss ? '<span class="small" style="color:var(--error)">Konversi varian belum diatur admin (Pengaturan › Pengaturan Donasi).</span>' : `<div class="fgrid c3">${field('Estimasi Berat Donasi', `<input class="in" readonly value="${kg(e.k)}">`)}${field('Estimasi Pencegahan Emisi CO₂', `<input class="in" readonly value="${co2(e.c)}">`)}${field('Estimasi Penyetaraan Rupiah', `<input class="in" readonly value="${rp(e.r)}">`)}</div>`; });
  /* Pilah: tiap varian dari bagian Terima langsung dipisah Layak / Tidak Layak Konsumsi, lengkap dengan tenggat distribusi */
  const pilahHtml = (p, pr) => `<div style="margin-top:18px;padding-top:14px;border-top:1px solid var(--line,#e5e7eb)"><h3 style="margin:0 0 4px;font-size:15px">Pilah</h3><p class="small muted" style="margin:0 0 10px">Pisahkan setiap varian yang diterima menjadi Layak dan Tidak Layak Konsumsi (jumlah keduanya harus sama dengan jumlah diterima), lalu isi tenggat terakhir distribusi.</p>
    ${p.lines.map((l, j) => { const v = pr?.variants.find((x) => String(x.id) === l.vid); return `<div class="card" style="padding:12px;margin:0 0 8px" data-ln="${j}"><div style="margin-bottom:8px"><b>${v ? esc(v.name) : '<span class="muted">Pilih varian di bagian Terima</span>'}</b>${l.unit ? ` · ${esc(l.unit)}` : ''} · Diterima: <b data-pq>${Number(l.qty) > 0 ? dec(Number(l.qty)) : '–'}</b> <span class="small" data-pr></span></div>
      <div class="fgrid c4">${field('Layak Konsumsi', `<input class="in" type="number" min="0" step="any" inputmode="decimal" data-f="lay" value="${esc(l.lay)}" placeholder="0">`, { req: 1 })}${field('Tenggat Distribusi (Layak)', `<input class="in" type="date" data-f="dl" value="${esc(l.dl)}" min="${esc(S.date)}">`, { req: 1 })}${field('Tidak Layak Konsumsi', `<input class="in" type="number" min="0" step="any" inputmode="decimal" data-f="tdk" value="${esc(l.tdk)}" placeholder="0">`, { req: 1 })}${field('Tenggat Distribusi (Tidak Layak)', `<input class="in" type="date" data-f="dt" value="${esc(l.dt)}" min="${esc(S.date)}">`, { req: 1 })}</div></div>`; }).join('')}</div>`;
  const refreshPilah = (b, p) => b.querySelectorAll('[data-ln]').forEach((row) => { const l = p.lines[+row.dataset.ln]; const q = row.querySelector('[data-pq]'); if (!q || !l) return; q.textContent = Number(l.qty) > 0 ? dec(Number(l.qty)) : '–'; const left = (Number(l.qty) || 0) - (Number(l.lay) || 0) - (Number(l.tdk) || 0); const r = row.querySelector('[data-pr]'); r.textContent = Math.abs(left) < 0.0005 ? '✓ sudah dipilah semua' : left > 0 ? `Belum dipilah: ${dec(left)}` : `Kelebihan: ${dec(-left)}`; r.style.color = Math.abs(left) < 0.0005 ? 'var(--ok,#2B6B5C)' : 'var(--error)'; });
  const drawP = () => {
    $('#addp').hidden = S.pj.length >= 2;
    $('#pjs').innerHTML = S.pj.map((p, i) => { const pr = prj(p.pid); return `<div class="card" data-pj="${i}"><div style="display:flex;align-items:center;gap:10px"><h3 style="margin:0">Project ${K.pg}${S.pj.length > 1 ? ' ' + (i + 1) : ''}</h3><span class="sp" style="flex:1"></span>${S.pj.length > 1 ? `<button type="button" class="btn ghost" data-rp="${i}">Hapus project</button>` : ''}</div>
      <p class="small muted" style="margin:10px 0 6px"><b>Detail Project</b></p><div class="fgrid c3">${field('Project', `<select class="in" data-f="pid">${opts(cfg.projects.map((x) => [String(x.id), x.name]), p.pid, 'Pilih project')}</select>`, { req: 1 })}${field('Donatur', `<input class="in" readonly value="${esc(pr?.donor || '')}" placeholder="Terisi otomatis">`)}${field('Bentuk Donasi', `<input class="in" readonly value="${esc(pr?.form || '')}" placeholder="Terisi otomatis">`)}</div>
      <p class="small muted" style="margin:14px 0 6px"><b>Varian Donasi</b></p>
      ${K.pilah ? '<h3 style="margin:0 0 6px;font-size:15px">Terima</h3>' : ''}${p.lines.map((l, j) => { const v = pr?.variants.find((x) => String(x.id) === l.vid); return `<div class="fgrid" style="grid-template-columns:${kind === 'distribusi' ? '2fr 1.4fr 1.2fr 1fr auto' : '2fr 1.2fr 1fr auto'};align-items:end;margin-bottom:8px" data-ln="${j}">${field(j ? '' : 'Varian Donasi', `<select class="in" data-f="vid" ${pr ? '' : 'disabled'}>${opts(((pr?.variants || []).filter((x) => availUnits(x).length || String(x.id) === l.vid)).map((x) => [String(x.id), x.name]), l.vid, pr ? 'Pilih varian' : 'Pilih project dulu')}</select>`, { req: !j })}${kind === 'distribusi' ? field(j ? '' : 'Kondisi', `<select class="in" data-f="grade" ${v ? '' : 'disabled'}>${opts(['layak', 'tidak'].filter((g) => !v || availUnits(v, g).length || g === l.grade).map((g) => [g, GN[g]]), l.grade, null)}</select>`, { req: !j }) : ''}${field(j ? '' : 'Satuan', `<select class="in" data-f="unit" ${v ? '' : 'disabled'}>${opts((v?.units || []).filter((u) => availUnits(v, kind === 'distribusi' ? l.grade : null).includes(u) || u.unit === l.unit).map((u) => [u.unit, kind === 'distribusi' ? `${u.unit} (stok ${dec(stk(u, l.grade))})` : u.unit]), l.unit, v ? null : 'Pilih varian dulu')}</select>`, { req: !j })}${field(j ? '' : 'Jumlah Porsi', `<input class="in" type="number" min="0" step="any" inputmode="decimal" data-f="qty" value="${esc(l.qty)}" placeholder="40">${pcsHint(v, l)}`, { req: !j })}<div>${p.lines.length > 1 ? `<button type="button" class="ib" data-rl="${j}" aria-label="Hapus varian">×</button>` : ''}</div></div>`; }).join('')}
      <button type="button" class="btn ghost" data-al="${i}">${icon('plus')} Tambah Varian</button>
      ${K.pilah ? pilahHtml(p, pr) : ''}
      ${K.impact ? `<div class="fgrid" style="margin-top:14px">${field('Jumlah Penerima Manfaat', `<div style="display:flex;gap:8px;align-items:center"><input class="in" type="number" min="1" step="1" inputmode="numeric" data-f="people" value="${esc(p.people)}" placeholder="40"><span class="small">orang</span></div>`, { req: 1 })}</div>
      <div data-est style="margin-top:14px"></div>` : ''}</div>`; }).join(''); drawEst(); if (K.pilah) S.pj.forEach((p, i) => { const b = $(`[data-pj="${i}"]`); if (b) refreshPilah(b, p); });
  };
  drawP(); dn();
  el.addEventListener('input', (e) => { const t = e.target, b = t.closest('[data-pj]'); if (b) { const p = S.pj[+b.dataset.pj], f = t.dataset.f, ln = t.closest('[data-ln]'); if (f === 'qty') { const L1 = p.lines[+ln.dataset.ln]; L1.qty = t.value; const h = ln.querySelector('[data-pcs]'); if (h) h.outerHTML = pcsHint(prj(p.pid)?.variants.find((x) => String(x.id) === L1.vid), L1); } else if (f === 'people') p.people = t.value; else if (['lay', 'tdk', 'dl', 'dt'].includes(f)) p.lines[+ln.dataset.ln][f] = t.value; drawEst(); if (K.pilah) refreshPilah(b, p); } if (t.id === 'fd') { S.date = t.value; dn(); } if (t.id === 'fl') S.loc = t.value; if (t.id === 'fm') S.maps = t.value; if (t.id === 'fpt') S.benText = t.value; });
  el.addEventListener('change', (e) => {
    const t = e.target, b = t.closest('[data-pj]');
    if (b) { const p = S.pj[+b.dataset.pj], f = t.dataset.f; if (f === 'pid') { p.pid = t.value; const pr = prj(p.pid); p.lines = [autoLine(pr, p.lines[0]?.qty || '')]; drawP(); } else if (f === 'vid') { const ln = p.lines[+t.closest('[data-ln]').dataset.ln]; const v = prj(p.pid)?.variants.find((x) => String(x.id) === t.value); ln.vid = t.value; ln.grade = v ? firstGrade(v) : 'layak'; ln.unit = v ? availUnits(v, kind === 'distribusi' ? ln.grade : null)[0]?.unit || '' : ''; drawP(); } else if (f === 'grade') { const ln = p.lines[+t.closest('[data-ln]').dataset.ln]; const v = prj(p.pid)?.variants.find((x) => String(x.id) === ln.vid); ln.grade = t.value; ln.unit = availUnits(v, ln.grade)[0]?.unit || ''; drawP(); } else if (f === 'unit') { p.lines[+t.closest('[data-ln]').dataset.ln].unit = t.value; drawP(); } }
  });
  el.addEventListener('click', (e) => {
    const g = (a) => e.target.closest(`[${a}]`);
    if (g('data-rp')) { S.pj.splice(+g('data-rp').dataset.rp, 1); drawP(); } else if (g('data-al')) { S.pj[+g('data-al').dataset.al].lines.push(newLine(null)); drawP(); }
    else if (g('data-rl')) { const b = e.target.closest('[data-pj]'); S.pj[+b.dataset.pj].lines.splice(+g('data-rl').dataset.rl, 1); drawP(); }
  });
  $('#addp').onclick = () => { if (S.pj.length < 2) { S.pj.push({ pid: '', people: '', lines: [newLine(null)] }); drawP(); } };
  $('#fs').onclick = (e) => busy(e.target, async () => {
    const er = $('#fe'); er.hidden = true; const fail = (m) => { er.hidden = false; er.textContent = m; er.scrollIntoView({ block: 'center' }); };
    if (p1.uploading() || p2?.uploading()) return fail('Tunggu hingga unggahan foto selesai');
    const body = { alasan: initial ? ($('#fal')?.value || '').trim() : undefined, act_date: S.date, beneficiary_id: S.ben && S.ben !== '__lain' ? S.ben : null, location: kind === 'distribusi' ? (S.lok === '__lain' ? S.loc : '') : S.ben === '__lain' ? S.loc : '', ...(kind === 'distribusi' ? { location_id: S.lok && S.lok !== '__lain' ? S.lok : null, maps_url: S.lok === '__lain' ? S.maps.trim() : '', ben_text: S.ben === '__lain' ? S.benText : '' } : {}), coordinator: kunci ? undefined : S.coord, volunteers: kunci ? undefined : hp.get(), collab: kp.get(), agenda_id: agenda?.id, confirm_joined: confirmed ? true : undefined, photo_receive: p1.get()[0] || '', photo_group: p2 ? p2.get()[0] || '' : '',
      projects: S.pj.map((p) => ({ project_id: p.pid, people: K.impact ? p.people : 0, lines: p.lines.map((l) => ({ variant_id: l.vid, unit: l.unit, qty: l.qty, grade: l.grade, qty_layak: l.lay, qty_tidak: l.tdk, deadline_layak: l.dl, deadline_tidak: l.dt })) })) };
    if (hp.invalid().length) return fail(`Food Heroes tidak ada dalam daftar: ${hp.invalid().join(', ')}`); if (kp.invalid().length) return fail(`Kolaborator tidak ada dalam daftar mitra: ${kp.invalid().join(', ')}`);
    if (kind === 'distribusi') { if (!S.lok || (S.lok === '__lain' && !S.loc.trim())) return fail('Pilih lokasi pembagian (atau isi Lainnya)'); if (!S.ben || (S.ben === '__lain' && !S.benText.trim())) return fail('Pilih penerima manfaat (atau isi Lainnya)'); } else if (kind === 'terima' ? !S.loc.trim() : !S.ben) return fail(kind === 'terima' ? 'Isi lokasi penerimaan' : 'Pilih lokasi pembagian'); if (S.pj.some((p) => !p.pid)) return fail(`Pilih project ${K.pg}`);
    if (kind === 'distribusi' && !initial) for (const p of S.pj) for (const l of p.lines) { const v = prj(p.pid)?.variants.find((x) => String(x.id) === l.vid); const u = v?.units.find((x) => x.unit === l.unit); if (u && Number(l.qty) > stk(u, l.grade)) return fail(`Jumlah ${v.name} (${GN[l.grade]}) melebihi stok (${dec(stk(u, l.grade))} ${u.unit})`); }
    if (K.pilah) for (const p of S.pj) for (const l of p.lines) { const v = prj(p.pid)?.variants.find((x) => String(x.id) === l.vid); const nm = v ? `${v.name} (${l.unit})` : 'varian'; if (l.lay === '' || l.tdk === '') return fail(`Pilah ${nm}: isi jumlah Layak dan Tidak Layak Konsumsi (isi 0 bila tidak ada)`); if (Math.abs((Number(l.qty) || 0) - Number(l.lay) - Number(l.tdk)) > 0.0005) return fail(`Pilah ${nm}: Layak (${dec(Number(l.lay))}) + Tidak Layak (${dec(Number(l.tdk))}) harus sama dengan jumlah diterima (${dec(Number(l.qty) || 0)})`); if (Number(l.lay) > 0 && !l.dl) return fail(`Pilah ${nm}: isi tenggat distribusi Layak Konsumsi`); if (Number(l.tdk) > 0 && !l.dt) return fail(`Pilah ${nm}: isi tenggat distribusi Tidak Layak Konsumsi`); }
    try { const a = initial ? await api('/fr/activities/' + initial.id, { method: 'PUT', body }) : await api('/fr/activities', { method: 'POST', body, key }); onSaved(a); } catch (x) { fail(x.message); }
  });
}

const tglPanjang = (v) => { const d = new Date(v + 'T00:00:00Z'); return `${['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'][d.getUTCDay()]}, ${d.getUTCDate()} ${['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'][d.getUTCMonth()]} ${d.getUTCFullYear()}`; };

/* form tambah/ubah agenda: tanggal, project, koordinator, dan Food Heroes yang ditugaskan */
function agendaForm(cfg, ag, done, kind = 'rescue') {
  const key = uuid();
  const m = modal(ag ? 'Ubah Aktivitas' : 'Tambah Aktivitas', `<div class="alert err" id="ae" hidden></div><div class="fgrid">${modeField(['langsung', 'konfirmatif'], ag?.mode)}${field('Tanggal', `<input class="in" type="date" id="at" value="${esc(ag?.agenda_date || jakartaNow().date)}">`, { req: 1 })}${field('Jam patokan', `<input class="in" type="time" id="aj" value="${esc(ag?.start_time || '')}">`, { req: 1, hint: 'Batas tepat waktu presensi QR. Tidak dapat diubah koordinator.' })}
    ${field('Project', `<select class="in" id="ap">${opts(cfg.projects.map((p) => [String(p.id), p.name]), ag ? String(ag.project_id) : '', 'Pilih project')}</select>`, { req: 1 })}
    ${kind === 'distribusi' ? `${field('Lokasi Pembagian', '<div id="al"></div>', { cls: 'full' })}<div class="full" id="alw" ${ag?.location_text ? '' : 'hidden'}>${field('Lokasi Pembagian (Lainnya, isian singkat)', `<input class="in" id="alt" maxlength="150" value="${esc(ag?.location_text || '')}">`)}${field('Tautan Google Maps', `<input class="in" id="amap" maxlength="500" inputmode="url" placeholder="https://maps.app.goo.gl/…" value="${esc(ag?.location_text ? ag?.maps_url || '' : '')}">`, { hint: 'Opsional.' })}</div><div class="small muted full" id="alx"></div>
    ${field('Penerima Manfaat', '<div id="ab"></div>', { cls: 'full', hint: 'Daftar dari Direktori Mitra → Mitra Penerima Manfaat.' })}<div class="full" id="abw" ${ag?.ben_text ? '' : 'hidden'}>${field('Penerima Manfaat (Lainnya)', `<input class="in" id="abt" maxlength="150" value="${esc(ag?.ben_text || '')}">`)}</div>` : kind === 'terima' ? '' : `${field('Mitra Penerima Manfaat', '<div id="ab"></div>', { cls: 'full', hint: 'Lokasi pembagian. Daftar dari Direktori Mitra → Mitra Penerima Manfaat.' })}${field('Tautan Google Maps', `<input class="in" id="amap" maxlength="500" inputmode="url" placeholder="https://maps.app.goo.gl/…" value="${esc(ag?.maps_url || '')}">`, { cls: 'full', hint: 'Terisi otomatis dari data mitra bila sudah ada. Bila mitra belum punya tautan, tautan yang Anda isi di sini ikut disimpan ke data mitra.' })}`}
    ${field('Koordinator', '<div id="ac"></div>', { req: 1, cls: 'full' })}<div class="full" id="ah"></div></div>`, { size: 'wide', footer: '<button class="btn ghost" data-close>Batal</button><button class="btn" id="as">Simpan Aktivitas</button>' });
  let ben = ag?.beneficiary_id ? String(ag.beneficiary_id) : ag?.ben_text ? '__lain' : ''; let lok = ag?.location_id ? String(ag.location_id) : ag?.location_text ? '__lain' : '';
  if (kind === 'distribusi') {
    const lx = () => { const x = (cfg.locations || []).find((l) => String(l.id) === lok); m.el.querySelector('#alx').innerHTML = x?.maps_url ? `Google Maps: <a href="${esc(x.maps_url)}" target="_blank" rel="noopener noreferrer">${esc(x.maps_url)}</a>` : lok && lok !== '__lain' ? 'Lokasi ini belum punya tautan Google Maps.' : ''; };
    combo(m.el.querySelector('#al'), { items: (cfg.locations || []).map((l) => [String(l.id), l.name + (l.city ? ' · ' + l.city : '')]), pinned: [['__lain', 'Lainnya (tulis singkat)']], value: lok, placeholder: 'Cari lokasi pembagian…', onChange: (v) => { lok = v; m.el.querySelector('#alw').hidden = v !== '__lain'; lx(); } }); lx();
    combo(m.el.querySelector('#ab'), { items: (cfg.beneficiaries || []).map((b) => [String(b.id), b.name + (b.city ? ' · ' + b.city : '')]), pinned: [['__lain', 'Lainnya (tulis bebas)']], value: ben, placeholder: 'Cari penerima manfaat…', onChange: (v) => { ben = v; m.el.querySelector('#abw').hidden = v !== '__lain'; } });
  } else if (kind !== 'terima') combo(m.el.querySelector('#ab'), { items: (cfg.beneficiaries || []).map((b) => [String(b.id), b.name + (b.city ? ' · ' + b.city : '')]), value: ben, placeholder: 'Cari mitra penerima manfaat…', onChange: (v) => { ben = v; const x = (cfg.beneficiaries || []).find((b) => String(b.id) === v); m.el.querySelector('#amap').value = x?.maps_url || ''; } });
  const cc = combo(m.el.querySelector('#ac'), { items: cfg.koordinator.map((n) => [n, n]), value: ag?.coordinator || '', placeholder: 'Cari nama koordinator…' });
  const hp = panitiaPick(m.el.querySelector('#ah'), { list: cfg.heroes, names: ag?.heroes || [], jobs: ag?.jobs || {}, panitia: ag?.panitia || 'Lunik' });
  m.el.querySelector('#as').onclick = (e) => busy(e.target, async () => {
    const er = m.el.querySelector('#ae'); er.hidden = true; const g = (i) => m.el.querySelector('#' + i).value;
        const body = { kind, mode: g('am'), agenda_date: g('at'), start_time: g('aj'), project_id: g('ap'), coordinator: cc.get(), heroes: hp.get().members, panitia: hp.get().panitia, jobs: hp.get().jobs, ...(kind === 'terima' ? {} : kind === 'distribusi' ? { location_id: lok && lok !== '__lain' ? lok : null, location_text: lok === '__lain' ? g('alt').trim() : '', maps_url: lok === '__lain' ? g('amap').trim() : '', beneficiary_id: ben && ben !== '__lain' ? ben : null, ben_text: ben === '__lain' ? g('abt').trim() : '' } : { beneficiary_id: ben || null, maps_url: g('amap').trim() }) };
    try { ag ? await api('/fr/agendas/' + ag.id, { method: 'PUT', body }) : await api('/fr/agendas', { method: 'POST', body, key }); toast('Aktivitas tersimpan'); m.close(); done(); } catch (x) { er.hidden = false; er.textContent = x.message; }
  });
}

/* jendela detail aktivitas: data aktivitas + (bila konfirmatif) progres dan daftar konfirmasi bernomor */
function agendaDetail(g, { reload, report }) {
  const m = modal('Detail Aktivitas', `${kv([['Project', `<b>${esc(g.emoji)} ${esc(g.project_name)}</b>`], ['Tanggal', tglPanjang(g.agenda_date)], ['Jam patokan', esc(g.start_time || '–')], ['Status', statusBadge(g.agenda_date)], ['Jenis penugasan', modeBadge(g)], ['Koordinator', esc(g.coordinator)], ['Bentuk kepanitiaan', esc(g.panitia || 'Lunik')], ['Anggota', esc(crewText(g, g.heroes))], ...(g.kind === 'terima' ? [] : [...(g.kind === 'distribusi' ? [['Lokasi pembagian', esc(g.lokasi)], ['Penerima manfaat', esc(g.penerima)]] : [['Mitra penerima manfaat', esc(g.beneficiary_name)]]), ['Google Maps', g.maps_link ? `<a href="${esc(g.maps_link)}" target="_blank" rel="noopener noreferrer">Buka di Google Maps</a>` : '']])])}
    ${g.mode === 'konfirmatif' && g.resp ? `<div style="margin:14px 0 6px"><b>Konfirmasi kehadiran</b></div>${progress(g.resp)}${respButtons(g)}<div style="margin-top:12px">${respLists(g.resp)}</div>` : ''}`,
    { size: 'wide', footer: '<span id="pf" style="display:contents"></span>' }); // tombol lapor hanya saat status Berlangsung (Rencana belum)
  m.el.addEventListener('click', async (e) => { if (await handleRespond(e, 'fr', () => { m.close(); reload(); })) return; });
  import('./presensi.js').then((P) => P.attachPresensi(m.el.querySelector('#pf'), { src: 'fr', id: g.id, showLapor: g.agenda_date <= jakartaNow().date, onReport: () => { m.close(); report(g); } })).catch(() => {});
}

export const aktivitas = (kind = 'rescue') => async (el) => {
  const K = KM[kind];
  if (!can('admin', 'executive', 'reguler')) { el.innerHTML = '<div class="card empty"><b>Akses terbatas</b>Menu ini tidak tersedia untuk kewenangan Anda.</div>'; return; }
  const list = async () => {
    el.innerHTML = '<div class="skeleton">Memuat dampak…</div>';
    let ags, cfg; try { [ags, cfg] = await Promise.all([api('/fr/agendas?kind=' + kind), api('/fr/config?kind=' + kind)]); } catch (e) { el.innerHTML = `<div class="card empty"><b>Gagal memuat</b>${esc(e.message)}</div>`; return; }
    el.innerHTML = `<div class="toolbar"><div><b>Aktivitas ${esc(K.prog)}</b><div class="small muted">Klik salah satu aktivitas untuk melihat detail dan mengisi laporannya.</div></div><div class="sp"></div>${ags.can_add ? `<button class="btn" id="ta">${icon('plus')} Tambah Aktivitas</button>` : ''}</div>
      ${ags.rows.length ? agGrid(ags.rows.map((g) => agCard({ id: g.id, title: `${esc(g.emoji)} ${esc(g.project_name)}`, badges: `${g.mine ? '<span class="badge b-gray">Anda ditugaskan</span>' : ''}${statusBadge(g.agenda_date)}${modeBadge(g)}`, date: tglPanjang(g.agenda_date) + (g.start_time ? ' · pukul ' + g.start_time : ''),
        lines: [...(kind === 'distribusi' ? [['Lokasi', g.lokasi], ['Penerima manfaat', g.penerima]] : [[kind === 'terima' ? 'Lokasi' : 'Mitra penerima', kind === 'terima' ? '' : g.beneficiary_name]]), ['Koordinator', g.coordinator], ['Kepanitiaan', g.panitia || 'Lunik'], ['Anggota', crewText(g, g.heroes)]], extra: respBlock(g), canManage: ags.can_manage }))) : `<div class="card">${empty('Belum ada aktivitas', ags.can_add ? 'Klik Tambah Aktivitas untuk menugaskan koordinator dan Food Heroes, lalu isi laporannya.' : 'Aktivitas akan muncul di sini setelah ditambahkan oleh Massara Hannifa atau Administrator.')}</div>`}`;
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
    m.body.innerHTML = `${kv([['Kode', esc(a.code)], ['Jam patokan', esc(a.start_time || '–')], ...(a.tanpa_presensi ? [['Presensi', `<span class="badge b-warn">Dilaporkan tanpa presensi</span> <span class="small muted">${esc(a.tanpa_presensi)}</span>`]] : []), ['Tanggal', fmtDate(a.act_date)], [K.loc, esc(a.location)], ...(kind === 'distribusi' ? [['Google Maps', a.maps_url ? `<a href="${esc(a.maps_url)}" target="_blank" rel="noopener noreferrer">Buka di Google Maps</a>` : ''], ['Penerima manfaat', esc(a.penerima || '')]] : []), ['Koordinator', esc(a.coordinator)], ['Food Heroes', esc(a.volunteers.join(', '))], ['Penugasan awal', esc([a.penugasan.koordinator + ' (koordinator)', ...a.penugasan.heroes].join(', '))], ['Tidak hadir', esc(a.kehadiran.tidak_hadir.join(', '))], ['Pengganti / tambahan', esc(a.kehadiran.pengganti.join(', '))], ['Kolaborator', esc(a.collab.join(', '))], ['Dicatat oleh', esc(a.created_by_name || '–')]])}
      ${a.projects.map((p, i) => `<div class="card" style="margin:12px 0;padding:14px"><b>${esc(p.project_name)}</b><div class="small muted" style="margin-bottom:8px">${esc(p.donor)} · ${esc(p.form)}</div>${kv([['Varian', p.lines.map((l) => `${esc(l.variant_name)}: ${dec(l.qty)} ${esc(l.unit)}${kind === 'terima' ? `<div class="small muted">Layak Konsumsi ${dec(l.qty_layak ?? l.qty)}${l.deadline_layak ? ' (tenggat ' + fmtDate(l.deadline_layak) + ')' : ''} · Tidak Layak ${dec(l.qty_tidak || 0)}${l.deadline_tidak ? ' (tenggat ' + fmtDate(l.deadline_tidak) + ')' : ''}</div>` : kind === 'distribusi' ? ' · ' + (l.grade === 'tidak' ? 'Tidak Layak Konsumsi' : 'Layak Konsumsi') : ''}`).join('<br>')], ...(K.impact ? [['Penerima manfaat', dot(p.people) + ' orang'], ['Estimasi berat', kg(p.kg)], ['Estimasi emisi CO₂ dicegah', co2(p.co2e)], ['Estimasi rupiah', rp(p.rupiah)]] : [])])}</div>`).join('')}
      <div class="small muted" style="margin:0 0 4px">${esc([K.ph1, K.ph2].filter(Boolean).join(' · '))}</div><div class="thumbs" style="margin-bottom:12px">${[a.photo_receive, a.photo_group].filter(Boolean).map((f) => `<a class="thumb" style="width:140px;height:105px" href="${photoUrl(f)}" target="_blank" rel="noopener"><img src="${photoUrl(f)}" alt="Foto" loading="lazy"></a>`).join('')}</div>
      <label class="f">Narasi laporan WhatsApp</label><textarea class="in" id="nr" readonly rows="16" style="font-family:inherit;line-height:1.5">${esc(a.narasi)}</textarea>`;
    m.el.insertAdjacentHTML('beforeend', `<div class="mf">${can('admin') ? '<button class="btn ghost" id="ed">Ubah</button><button class="btn ghost" id="jp">Ubah jam patokan</button><button class="btn danger" id="dl">Hapus</button>' : ''}<span style="flex:1"></span>${storyEligible(a) ? '<button class="btn ghost" id="st">Story Instagram</button>' : ''}<button class="btn" id="cp">Salin Narasi</button></div>`);
    m.el.querySelector('#st')?.addEventListener('click', () => storyModal(a));
    m.el.querySelector('#cp').onclick = () => copy(m.el.querySelector('#nr')).catch((e) => toast(e.message, 'error'));
    if (can('admin')) {
      m.el.querySelector('#jp').onclick = () => (a.agenda_id ? import('./presensi.js').then((p) => p.ubahPatokan('fr', a.agenda_id, a.start_time, () => { m.close(); reload(); })) : toast('Aktivitas ini tidak terhubung ke agenda', 'error'));
      m.el.querySelector('#ed').onclick = async () => { m.close(); const all = await api('/fr/projects?kind=' + kind); const em = modal(`Ubah ${a.code}`, '<div id="ef"></div>', { size: 'wide' }); form(em.el.querySelector('#ef'), { kind, initial: a, projects: all.projects, onSaved: () => { em.close(); toast('Perubahan tersimpan'); reload(); } }); };
      m.el.querySelector('#dl').onclick = async () => { if (!(await confirmBox({ title: 'Hapus aktivitas?', message: `Aktivitas <b>${esc(a.code)}</b> (${esc(a.location)}) akan dihapus permanen.`, confirmText: 'Hapus', danger: true }))) return; try { await api('/fr/activities/' + id, { method: 'DELETE' }); m.close(); toast('Aktivitas dihapus'); reload(); } catch (x) { toast(x.message, 'error'); } };
    }
  }).catch((x) => { m.body.innerHTML = `<div class="alert err">${esc(x.message)}</div>`; });
}
export const riwayat = (kind = 'rescue') => async (el) => {
  const K = KM[kind];
  const cols = [{ label: 'Tanggal', render: (r) => `<span class="nowrap">${fmtDate(r.act_date)}</span>` }, { label: K.loc.replace('Lokasi ', 'Lokasi '), render: (r) => `<b>${esc(r.location)}</b><div class="small muted">${esc(r.code)}${kind === 'distribusi' && r.penerima ? ' · Penerima: ' + esc(r.penerima) : ''}</div>` }, { label: 'Project', render: (r) => esc(r.projects) },
    ...(kind === 'distribusi' ? [{ label: 'Layak Konsumsi', render: (r) => esc(r.porsi_layak || '–') }, { label: 'Tidak Layak Konsumsi', render: (r) => esc(r.porsi_tidak || '–') }] : []), ...(K.impact ? [{ label: 'Penerima', cls: 'num', render: (r) => dot(r.people) + ' orang' }, { label: 'Berat', cls: 'num', render: (r) => kg(r.kg) }, { label: 'Rupiah', cls: 'num', render: (r) => rp(r.rupiah) }] : [{ label: 'Donasi diterima', render: (r) => esc(r.porsi) }, { label: 'Layak Konsumsi', render: (r) => esc(r.terima_layak || '–') }, { label: 'Tidak Layak Konsumsi', render: (r) => esc(r.terima_tidak || '–') }]),
    { label: 'Koordinator', render: (r) => esc(r.coordinator) }, { label: '', render: () => `<div class="acts"><button class="ib" data-act="view" title="Lihat detail" aria-label="Lihat detail">${icon('eye')}</button></div>` }];
  listPage(el, { endpoint: '/fr/activities', initial: { kind }, limit: 10, searchPlaceholder: 'Cari lokasi, project, koordinator, kode…',
    filters: [{ key: 'from', label: 'Dari', type: 'date' }, { key: 'to', label: 'Sampai', type: 'date' }], columns: cols,
    onAction: (a, r, reload) => detail(r.id, reload, kind),
    empty: (f) => (f ? empty('Tidak ditemukan', 'Coba ubah kata kunci atau filter.') : empty('Belum ada riwayat', `Aktivitas ${K.prog} yang dicatat akan tampil di sini.`)) });
  el.addEventListener('click', (e) => { const tr = e.target.closest('tbody tr'); if (tr && !e.target.closest('button,a')) tr.querySelector('[data-act]')?.click(); });
};

/* ---------- Manajemen Stok Food Drive: donasi diterima (laporan Terima) − didistribusikan (laporan Distribusi) ---------- */
export async function stok(el) {
  el.innerHTML = '<div class="pagehead"><div><h2>Manajemen Stok</h2><p>Stok donasi Food Drive hasil Terima dan Pilah, dikurangi yang sudah didistribusikan. Terbagi dua: Layak Konsumsi dan Tidak Layak Konsumsi. Hanya donasi yang masih ada stoknya yang ditampilkan.</p></div></div><div id="sk"><div class="skeleton">Memuat dampak…</div></div>';
  const box = el.querySelector('#sk'); let d; try { d = await api('/fd/stok'); } catch (e) { box.innerHTML = `<div class="card empty"><b>Gagal memuat</b>${esc(e.message)}</div>`; return; }
  const stat = (l, v) => `<div class="card" style="padding:14px 16px;margin:0"><div class="small muted">${l}</div><div style="font-size:22px;font-weight:600;color:#2B6B5C">${v}</div></div>`;
  const tenggat = (u) => (!u.deadline ? '<span class="muted">–</span>' : `${fmtDate(u.deadline)}<div><span class="badge ${u.expired ? 'b-err' : u.days_left <= 1 ? 'b-gold' : 'b-ok'}">${u.expired ? `Lewat tenggat ${-u.days_left} hari` : u.days_left === 0 ? 'Hari ini' : `Sisa ${u.days_left} hari`}</span></div>`);
  const sect = (title, ps, empt, grade) => { const vs = ps.flatMap((p) => p.variants); const rows = vs.flatMap((v) => v.units);
    return `<h3 style="margin:18px 0 8px">${title}</h3>` + (ps.length ? `<div class="grid g4" style="margin-bottom:14px">${stat('Project dengan stok', ps.length)}${stat('Varian dengan stok', vs.length)}${stat('Estimasi berat stok', kg(rows.reduce((s2, u) => s2 + (u.kg || 0), 0)))}</div>
    ${ps.map((p) => `<div class="card" style="margin-bottom:14px"><h3 style="margin:0 0 4px">${esc(p.emoji)} ${esc(p.name)}</h3><p class="small muted" style="margin:0 0 10px">Donatur: <b>${esc(p.donor)}</b> · Bentuk donasi: <b>${esc(p.form)}</b></p>
      <div class="table-wrap"><table class="t"><thead><tr><th>Varian</th><th>Satuan</th><th class="num">Diterima</th><th class="num">Didistribusikan</th><th class="num">Sisa stok</th><th class="num">Estimasi berat</th><th>Tenggat distribusi terdekat</th><th>Terakhir diterima</th>${grade && d.can_grade ? '<th></th>' : ''}</tr></thead><tbody>${p.variants.map((v) => v.units.map((u, i) => `<tr>${i ? '' : `<td rowspan="${v.units.length}"><b>${esc(v.name)}</b></td>`}<td>${esc(u.unit)}</td><td class="num">${dec(u.in)}</td><td class="num">${dec(u.out)}</td><td class="num"><span class="badge b-ok">${dec(u.stock)} ${esc(u.unit)}</span></td><td class="num">${u.kg == null ? '–' : kg(u.kg)}</td><td>${tenggat(u)}</td><td>${u.last_in ? fmtDate(u.last_in) : '–'}</td>${grade && d.can_grade ? `<td><button class="btn ghost" data-kd="${v.id}|${esc(u.unit)}|${u.stock}" data-kn="${esc(v.name)}">Perbarui Kondisi</button></td>` : ''}</tr>`).join('')).join('')}</tbody></table></div></div>`).join('')}` : `<div class="card">${empty(empt, 'Stok terbentuk otomatis dari laporan Terima dan Pilah. Donasi yang sudah habis didistribusikan tidak ditampilkan.')}</div>`); };
  const hist = d.changes.length ? `<h3 style="margin:18px 0 8px">Riwayat Perubahan Kondisi</h3><div class="card"><div class="table-wrap"><table class="t"><thead><tr><th>Waktu</th><th>Varian</th><th class="num">Jumlah</th><th>Perubahan</th><th>Tenggat baru</th><th>Alasan</th><th>Oleh</th></tr></thead><tbody>${d.changes.map((c) => `<tr><td class="nowrap">${fmtDate(c.created_at.slice(0, 10))}</td><td>${esc(c.variant_name)}</td><td class="num">${dec(c.qty)} ${esc(c.unit)}</td><td>Layak → Tidak Layak</td><td>${fmtDate(c.deadline)}</td><td>${esc(c.reason)}</td><td>${esc(c.by_name || '–')}</td></tr>`).join('')}</tbody></table></div></div>` : '';
  box.innerHTML = sect('Layak Konsumsi', d.layak, 'Belum ada stok layak konsumsi', true) + sect('Tidak Layak Konsumsi', d.tidak, 'Belum ada stok tidak layak konsumsi') + hist;
  box.onclick = (e) => { const b = e.target.closest('[data-kd]'); if (!b) return; const [vid, unit, left] = b.dataset.kd.split('|'); kondisiModal({ vid, unit, left: Number(left), name: b.dataset.kn }, () => stok(el)); };
}
/* Perbarui Kondisi: pindahkan sebagian stok Layak Konsumsi menjadi Tidak Layak Konsumsi (satu arah) */
function kondisiModal(r, done) {
  const key = uuid(); const today = jakartaNow().date;
  const m = modal(`Perbarui Kondisi · ${r.name} (${r.unit})`, `<div class="alert info small">Stok Layak Konsumsi saat ini: <b>${dec(r.left)} ${esc(r.unit)}</b>. Jumlah yang dipilih berpindah ke Tidak Layak Konsumsi dan <b>tidak dapat dikembalikan</b>. Tindakan dicatat permanen dengan alasan dan nama Anda.</div><div class="alert err" id="ke" hidden></div>
    <div class="fgrid">${field(`Jumlah dipindah (${r.unit})`, `<input class="in" id="kq" type="number" min="0" step="any" max="${r.left}">`, { req: 1, hint: `Maksimal ${dec(r.left)}` })}${field('Tenggat distribusi baru', `<input class="in" id="kt" type="date" min="${today}">`, { req: 1 })}${field('Alasan (wajib)', '<textarea class="in" id="kr" maxlength="500" placeholder="mis. Roti berjamur sebagian"></textarea>', { req: 1, cls: 'full' })}</div>`,
    { size: 'sm', footer: '<button class="btn ghost" data-close>Batal</button><button class="btn danger" id="ks">Perbarui Kondisi</button>' });
  m.el.querySelector('#ks').onclick = (e) => busy(e.target, async () => {
    const er = m.el.querySelector('#ke'); er.hidden = true; const fail = (t) => { er.hidden = false; er.textContent = t; }; const q = Number(m.el.querySelector('#kq').value), dl = m.el.querySelector('#kt').value, why = m.el.querySelector('#kr').value.trim();
    if (!(q > 0)) return fail('Jumlah harus lebih dari 0'); if (q > r.left + 0.0005) return fail(`Jumlah melebihi stok Layak Konsumsi (${dec(r.left)})`); if (!dl) return fail('Tenggat distribusi baru wajib diisi'); if (!why) return fail('Alasan wajib diisi');
    try { await api('/fd/kondisi', { method: 'POST', key, body: { variant_id: r.vid, unit: r.unit, qty: q, deadline: dl, reason: why } }); toast('Kondisi stok diperbarui'); m.close(); done(); } catch (x) { fail(x.message); }
  });
}
