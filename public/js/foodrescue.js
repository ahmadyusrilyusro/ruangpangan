import { api, esc, icon, fmtDate, opts, field, empty, listPage, modal, toast, busy, can, lookups, uuid, jakartaNow, photoPicker, photoUrl, confirmBox } from './core.js';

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

/* ---------- form aktivitas (dipakai di tab Aktivitas dan di modal ubah oleh admin) ---------- */
async function form(el, { initial, onSaved, projects }) {
  const cfg = await api('/fr/config'); if (projects) cfg.projects = projects; const L = await lookups();
  const bens = L.beneficiaries.filter((b) => b.status === 'Aktif' || b.id === initial?.beneficiary_id);
  const key = uuid();
  const S = initial ? { date: initial.act_date, ben: initial.beneficiary_id ? String(initial.beneficiary_id) : '__lain', loc: initial.beneficiary_id ? '' : initial.location, coord: initial.coordinator, vols: new Set(initial.volunteers),
    pj: initial.projects.map((p) => ({ pid: String(p.project_id), people: String(p.people), lines: p.lines.map((l) => ({ vid: String(l.variant_id), qty: String(l.qty) })) })) }
    : { date: jakartaNow().date, ben: '', loc: '', coord: '', vols: new Set(), pj: [{ pid: '', people: '', lines: [{ vid: '', qty: '' }] }] };
  const prj = (id) => cfg.projects.find((p) => String(p.id) === String(id));
  el.innerHTML = `<div class="alert err" id="fe" hidden></div>
    <div class="card"><h3>Aktivitas</h3><div class="fgrid">${field('Hari, Tanggal', `<input class="in" type="date" id="fd" value="${esc(S.date)}"><div class="small muted" id="fdn" style="margin-top:4px"></div>`, { req: 1 })}
      ${field('Lokasi Pembagian', `<select class="in" id="fb">${opts([...bens.map((b) => [String(b.id), b.name]), ['__lain', 'Lainnya (tulis bebas)']], S.ben, 'Pilih dari Direktori Mitra Penerima Manfaat')}</select>`, { req: 1 })}
      <div class="full" id="flw" ${S.ben === '__lain' ? '' : 'hidden'}>${field('Lokasi Pembagian (Lainnya)', `<input class="in" id="fl" maxlength="150" value="${esc(S.loc)}" placeholder="mis. Panti Asuhan Mardhotillah Lampung">`, { req: 1 })}</div></div></div>
    <div id="pjs"></div><div style="margin:0 0 14px"><button type="button" class="btn ghost" id="addp">${icon('plus')} Tambah Project (jarang dipakai)</button></div>
    <div class="card"><h3>Upload Foto</h3><div class="fgrid">${field('Foto Saat Penerimaan', '<div id="ph1"></div>', { req: 1, hint: '1 foto, maks. 4,5 MB' })}${field('Foto Bersama Penerima Manfaat', '<div id="ph2"></div>', { req: 1, hint: '1 foto, maks. 4,5 MB' })}</div></div>
    <div class="card"><h3>Regu Bertugas</h3>${field('Koordinator', `<select class="in" id="fc">${opts(cfg.koordinator, S.coord, 'Pilih koordinator')}</select>`, { req: 1, hint: 'Dipilih dari Struktur Organisasi yang aktif.' })}
      <div style="margin-top:14px"><label class="f">Daftar Relawan <span class="req">*</span></label><div class="small muted" style="margin-bottom:8px">Dipilih dari Struktur Organisasi Ruang Pangan saat ini (Aksanara); boleh lebih dari satu. Terpilih: <b id="vn">0</b></div>
      <div id="fv" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:6px 14px">${cfg.relawan.map((n, i) => `<label style="display:flex;gap:8px;align-items:center;font-size:13.5px"><input type="checkbox" data-v="${i}" ${S.vols.has(n) ? 'checked' : ''}> ${esc(n)}</label>`).join('')}</div></div></div>
    <div style="margin-top:14px"><button class="btn" id="fs">${initial ? 'Simpan Perubahan' : 'Simpan & Buat Laporan'}</button></div>`;
  const $ = (s) => el.querySelector(s);
  const p1 = photoPicker($('#ph1'), { initial: initial ? [initial.photo_receive] : [], max: 1, kind: 'foodrescue', label: 'Unggah foto' }), p2 = photoPicker($('#ph2'), { initial: initial ? [initial.photo_group] : [], max: 1, kind: 'foodrescue', label: 'Unggah foto' });
  const HARI = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'], BLN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
  const dn = () => { const v = $('#fd').value; if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) { $('#fdn').textContent = ''; return; } const d = new Date(v + 'T00:00:00Z'); $('#fdn').textContent = `${HARI[d.getUTCDay()]}, ${d.getUTCDate()} ${BLN[d.getUTCMonth()]} ${d.getUTCFullYear()}`; };
  const est = (p) => { const pr = prj(p.pid); let k = 0, c = 0, r = 0, miss = false; for (const l of p.lines) { const v = pr?.variants.find((x) => String(x.id) === l.vid); const q = Number(l.qty) || 0; if (!v || !q) continue; if (!(v.kg_per_unit > 0) || !(v.rupiah_per_unit > 0)) { miss = true; continue; } k += q * v.kg_per_unit; c += q * (v.co2e_per_unit || 0); r += q * v.rupiah_per_unit; } return { k, c, r, miss }; };
  const drawEst = () => S.pj.forEach((p, i) => { const e = est(p), b = $(`[data-pj="${i}"]`); if (!b) return; b.querySelector('[data-est]').innerHTML = e.miss ? '<span class="small" style="color:var(--error)">Konversi varian belum diatur admin (Pengaturan › Pengaturan Donasi).</span>' : `<div class="fgrid c3">${field('Estimasi Berat Donasi', `<input class="in" readonly value="${kg(e.k)}">`)}${field('Estimasi Pencegahan Emisi CO₂', `<input class="in" readonly value="${co2(e.c)}">`)}${field('Estimasi Penyetaraan Rupiah', `<input class="in" readonly value="${rp(e.r)}">`)}</div>`; });
  const drawP = () => {
    $('#addp').hidden = S.pj.length >= 2;
    $('#pjs').innerHTML = S.pj.map((p, i) => { const pr = prj(p.pid); return `<div class="card" data-pj="${i}"><div style="display:flex;align-items:center;gap:10px"><h3 style="margin:0">Project Food Rescue${S.pj.length > 1 ? ' ' + (i + 1) : ''}</h3><span class="sp" style="flex:1"></span>${S.pj.length > 1 ? `<button type="button" class="btn ghost" data-rp="${i}">Hapus project</button>` : ''}</div>
      <p class="small muted" style="margin:10px 0 6px"><b>Detail Project</b></p><div class="fgrid c3">${field('Project', `<select class="in" data-f="pid">${opts(cfg.projects.map((x) => [String(x.id), x.name]), p.pid, 'Pilih project')}</select>`, { req: 1 })}${field('Donatur', `<input class="in" readonly value="${esc(pr?.donor || '')}" placeholder="Terisi otomatis">`)}${field('Bentuk Donasi', `<input class="in" readonly value="${esc(pr?.form || '')}" placeholder="Terisi otomatis">`)}</div>
      <p class="small muted" style="margin:14px 0 6px"><b>Varian Donasi</b> (bisa lebih dari satu)</p>
      ${p.lines.map((l, j) => { const v = pr?.variants.find((x) => String(x.id) === l.vid); return `<div class="fgrid" style="grid-template-columns:2fr 1fr auto;align-items:end;margin-bottom:8px" data-ln="${j}">${field(j ? '' : 'Varian Donasi', `<select class="in" data-f="vid" ${pr ? '' : 'disabled'}>${opts((pr?.variants || []).map((x) => [String(x.id), x.name]), l.vid, pr ? 'Pilih varian' : 'Pilih project dulu')}</select>`, { req: !j })}${field(j ? '' : 'Jumlah Porsi', `<div style="display:flex;gap:8px;align-items:center"><input class="in" type="number" min="0" step="any" inputmode="decimal" data-f="qty" value="${esc(l.qty)}" placeholder="40"><span class="small nowrap">${esc(v?.unit || '')}</span></div>`, { req: !j })}<div>${p.lines.length > 1 ? `<button type="button" class="ib" data-rl="${j}" aria-label="Hapus varian">×</button>` : ''}</div></div>`; }).join('')}
      <button type="button" class="btn ghost" data-al="${i}">${icon('plus')} Tambah Varian</button>
      <div class="fgrid" style="margin-top:14px">${field('Jumlah Penerima Manfaat', `<div style="display:flex;gap:8px;align-items:center"><input class="in" type="number" min="1" step="1" inputmode="numeric" data-f="people" value="${esc(p.people)}" placeholder="40"><span class="small">orang</span></div>`, { req: 1 })}</div>
      <div data-est style="margin-top:14px"></div></div>`; }).join(''); drawEst();
  };
  const upVols = () => { $('#vn').textContent = S.vols.size; };
  drawP(); dn(); upVols();
  el.addEventListener('input', (e) => { const t = e.target, b = t.closest('[data-pj]'); if (b) { const p = S.pj[+b.dataset.pj], f = t.dataset.f, ln = t.closest('[data-ln]'); if (f === 'qty') p.lines[+ln.dataset.ln].qty = t.value; else if (f === 'people') p.people = t.value; drawEst(); } if (t.id === 'fd') { S.date = t.value; dn(); } if (t.id === 'fl') S.loc = t.value; });
  el.addEventListener('change', (e) => {
    const t = e.target, b = t.closest('[data-pj]');
    if (b) { const p = S.pj[+b.dataset.pj], f = t.dataset.f; if (f === 'pid') { p.pid = t.value; const pr = prj(p.pid); p.lines = [{ vid: pr?.variants.length === 1 ? String(pr.variants[0].id) : '', qty: p.lines[0]?.qty || '' }]; drawP(); } else if (f === 'vid') { p.lines[+t.closest('[data-ln]').dataset.ln].vid = t.value; drawP(); } }
    if (t.id === 'fb') { S.ben = t.value; $('#flw').hidden = S.ben !== '__lain'; } if (t.id === 'fc') S.coord = t.value;
    if (t.dataset.v != null) { t.checked ? S.vols.add(cfg.relawan[+t.dataset.v]) : S.vols.delete(cfg.relawan[+t.dataset.v]); upVols(); }
  });
  el.addEventListener('click', (e) => {
    const g = (a) => e.target.closest(`[${a}]`);
    if (g('data-rp')) { S.pj.splice(+g('data-rp').dataset.rp, 1); drawP(); } else if (g('data-al')) { S.pj[+g('data-al').dataset.al].lines.push({ vid: '', qty: '' }); drawP(); }
    else if (g('data-rl')) { const b = e.target.closest('[data-pj]'); S.pj[+b.dataset.pj].lines.splice(+g('data-rl').dataset.rl, 1); drawP(); }
  });
  $('#addp').onclick = () => { if (S.pj.length < 2) { S.pj.push({ pid: '', people: '', lines: [{ vid: '', qty: '' }] }); drawP(); } };
  $('#fs').onclick = (e) => busy(e.target, async () => {
    const er = $('#fe'); er.hidden = true; const fail = (m) => { er.hidden = false; er.textContent = m; er.scrollIntoView({ block: 'center' }); };
    if (p1.uploading() || p2.uploading()) return fail('Tunggu hingga unggahan foto selesai');
    const body = { act_date: S.date, beneficiary_id: S.ben && S.ben !== '__lain' ? S.ben : null, location: S.ben === '__lain' ? S.loc : '', coordinator: S.coord, volunteers: [...S.vols], photo_receive: p1.get()[0] || '', photo_group: p2.get()[0] || '',
      projects: S.pj.map((p) => ({ project_id: p.pid, people: p.people, lines: p.lines.map((l) => ({ variant_id: l.vid, qty: l.qty })) })) };
    if (!S.ben) return fail('Pilih lokasi pembagian'); if (S.pj.some((p) => !p.pid)) return fail('Pilih project Food Rescue');
    try { const a = initial ? await api('/fr/activities/' + initial.id, { method: 'PUT', body }) : await api('/fr/activities', { method: 'POST', body, key }); onSaved(a); } catch (x) { fail(x.message); }
  });
}

export async function aktivitas(el) {
  if (!can('admin', 'executive', 'reguler')) { el.innerHTML = '<div class="card empty"><b>Akses terbatas</b>Menu ini tidak tersedia untuk kewenangan Anda.</div>'; return; }
  const draw = () => { el.innerHTML = '<div id="fr"></div>'; form(el.querySelector('#fr'), { onSaved: (a) => { toast('Aktivitas Food Rescue tersimpan'); narasiModal(a); draw(); } }).catch((e) => { el.innerHTML = `<div class="card empty"><b>Gagal memuat</b>${esc(e.message)}</div>`; }); };
  draw();
}

/* ---------- riwayat ---------- */
function detail(id, reload) {
  const m = modal('Detail Food Rescue', '<div class="skeleton">Memuat dampak…</div>', { size: 'wide' });
  api('/fr/activities/' + id).then((a) => {
    m.body.innerHTML = `${kv([['Kode', esc(a.code)], ['Tanggal', fmtDate(a.act_date)], ['Lokasi pembagian', esc(a.location)], ['Koordinator', esc(a.coordinator)], ['Dicatat oleh', esc(a.created_by_name || '–')]])}
      ${a.projects.map((p, i) => `<div class="card" style="margin:12px 0;padding:14px"><b>${esc(p.project_name)}</b><div class="small muted" style="margin-bottom:8px">${esc(p.donor)} · ${esc(p.form)}</div>${kv([['Varian', p.lines.map((l) => `${esc(l.variant_name)}: ${dec(l.qty)} ${esc(l.unit)}`).join('<br>')], ['Penerima manfaat', dot(p.people) + ' orang'], ['Estimasi berat', kg(p.kg)], ['Estimasi emisi CO₂ dicegah', co2(p.co2e)], ['Estimasi rupiah', rp(p.rupiah)]])}</div>`).join('')}
      <div class="small muted" style="margin:0 0 4px">Foto saat penerimaan · Foto bersama penerima manfaat</div><div class="thumbs" style="margin-bottom:12px">${[a.photo_receive, a.photo_group].map((f) => `<a class="thumb" style="width:140px;height:105px" href="${photoUrl(f)}" target="_blank" rel="noopener"><img src="${photoUrl(f)}" alt="Foto" loading="lazy"></a>`).join('')}</div>
      <label class="f">Narasi laporan WhatsApp</label><textarea class="in" id="nr" readonly rows="16" style="font-family:inherit;line-height:1.5">${esc(a.narasi)}</textarea>`;
    m.el.insertAdjacentHTML('beforeend', `<div class="mf">${can('admin') ? '<button class="btn danger" id="dl">Hapus</button><button class="btn ghost" id="ed">Ubah</button>' : ''}<span style="flex:1"></span><button class="btn" id="cp">Salin Narasi</button></div>`);
    m.el.querySelector('#cp').onclick = () => copy(m.el.querySelector('#nr')).catch((e) => toast(e.message, 'error'));
    if (can('admin')) {
      m.el.querySelector('#ed').onclick = async () => { m.close(); const all = await api('/fr/projects'); const em = modal(`Ubah ${a.code}`, '<div id="ef"></div>', { size: 'wide' }); form(em.el.querySelector('#ef'), { initial: a, projects: all.projects, onSaved: () => { em.close(); toast('Perubahan tersimpan'); reload(); } }); };
      m.el.querySelector('#dl').onclick = async () => { if (!(await confirmBox({ title: 'Hapus aktivitas?', message: `Aktivitas <b>${esc(a.code)}</b> (${esc(a.location)}) akan dihapus permanen.`, confirmText: 'Hapus', danger: true }))) return; try { await api('/fr/activities/' + id, { method: 'DELETE' }); m.close(); toast('Aktivitas dihapus'); reload(); } catch (x) { toast(x.message, 'error'); } };
    }
  }).catch((x) => { m.body.innerHTML = `<div class="alert err">${esc(x.message)}</div>`; });
}
export async function riwayat(el) {
  listPage(el, { endpoint: '/fr/activities', limit: 10, searchPlaceholder: 'Cari lokasi, project, koordinator, kode…',
    filters: [{ key: 'from', label: 'Dari', type: 'date' }, { key: 'to', label: 'Sampai', type: 'date' }],
    columns: [{ label: 'Tanggal', render: (r) => `<span class="nowrap">${fmtDate(r.act_date)}</span>` }, { label: 'Lokasi', render: (r) => `<b>${esc(r.location)}</b><div class="small muted">${esc(r.code)}</div>` }, { label: 'Project', render: (r) => esc(r.projects) },
      { label: 'Penerima', cls: 'num', render: (r) => dot(r.people) + ' orang' }, { label: 'Berat', cls: 'num', render: (r) => kg(r.kg) }, { label: 'Rupiah', cls: 'num', render: (r) => rp(r.rupiah) }, { label: 'Koordinator', render: (r) => esc(r.coordinator) },
      { label: '', render: () => `<div class="acts"><button class="ib" data-act="view" title="Lihat detail" aria-label="Lihat detail">${icon('eye')}</button></div>` }],
    onAction: (a, r, reload) => detail(r.id, reload),
    empty: (f) => (f ? empty('Tidak ditemukan', 'Coba ubah kata kunci atau filter.') : empty('Belum ada riwayat', 'Aktivitas Food Rescue yang dicatat akan tampil di sini.')) });
  el.addEventListener('click', (e) => { const tr = e.target.closest('tbody tr'); if (tr && !e.target.closest('button,a')) tr.querySelector('[data-act]')?.click(); });
}
