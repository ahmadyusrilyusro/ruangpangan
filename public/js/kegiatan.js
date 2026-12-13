import { agCard, agGrid } from './agcard.js';
import { api, esc, icon, fmtDate, field, empty, listPage, modal, toast, busy, can, uuid, jakartaNow, photoPicker, photoUrl, confirmBox } from './core.js';
import { combo, multiPick, panitiaPick, crewText } from './foodrescue.js';
import { statusBadge, modeField, modeBadge, respBlock, respButtons, respLists, progress, handleRespond } from './konfirmasi.js';

/* Kegiatan umum (Delegasi, Kemitraan, Pendanaan, Event): tab Aktivitas (rencana + penugasan) dan Riwayat (laporan kehadiran) */
const HARI = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'], BLN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
const tgl = (v) => { const d = new Date(v + 'T00:00:00Z'); return `${HARI[d.getUTCDay()]}, ${d.getUTCDate()} ${BLN[d.getUTCMonth()]} ${d.getUTCFullYear()}`; };
const kv = (rows) => `<dl class="kv">${rows.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${v == null || v === '' ? '–' : v}</dd>`).join('')}</dl>`;

function agendaForm(grp, cfg, ag, done) {
  const key = uuid();
  const m = modal(ag ? 'Ubah Aktivitas' : 'Tambah Aktivitas', `<div class="alert err" id="ae" hidden></div><div class="fgrid">${modeField(cfg.modes, ag?.mode)}${(cfg.kategori || []).length ? field('Kategori Event', `<select class="in" id="ak"><option value="">– Pilih kategori –</option>${cfg.kategori.map((k) => `<option ${k === ag?.kategori ? 'selected' : ''}>${esc(k)}</option>`).join('')}</select>`, { req: 1, cls: 'full' }) : ''}${(cfg.kategori || []).length ? `<div class="full" id="aw" hidden><label class="lbl">Angkatan masuk kuliah yang wajib konfirmasi <span class="req">*</span></label><div style="display:flex;gap:14px;flex-wrap:wrap;margin-top:6px">${cfg.angkatan.map((a) => `<label style="display:flex;gap:6px;align-items:center"><input type="checkbox" class="aa" value="${a}" ${(ag?.angkatan || cfg.angkatan).includes(a) ? 'checked' : ''}> Angkatan ${a}</label>`).join('')}</div><div class="hint" style="margin-top:4px">Berdasarkan tahun mulai kuliah di Profil. Anggota tanpa data pendidikan dikecualikan.</div>${cfg.peta ? `<details style="margin-top:6px"><summary class="hint" style="cursor:pointer">Lihat anggota per angkatan</summary><div class="hint" style="line-height:1.6">${cfg.angkatan.map((x) => `<div><b>Angkatan ${x} (${cfg.peta.angkatan[x].length}):</b> ${esc(cfg.peta.angkatan[x].join(", ") || "–")}</div>`).join("")}<div><b>Angkatan lain (${cfg.peta.lain.length}):</b> ${esc(cfg.peta.lain.join(", ") || "–")}</div><div><b>Tanpa data, dikecualikan (${cfg.peta.tanpa.length}):</b> ${esc(cfg.peta.tanpa.join(", ") || "–")}</div></div></details>` : ""}</div>` : ''}${field('Nama Kegiatan', `<input class="in" id="at" maxlength="150" value="${esc(ag?.title || '')}">`, { req: 1, cls: 'full' })}
    ${field('Tanggal', `<input class="in" type="date" id="ad" value="${esc(ag?.act_date || jakartaNow().date)}">`, { req: 1 })}${field('Jam patokan', `<input class="in" type="time" id="aj" value="${esc(ag?.start_time || '')}">`, { req: 1, hint: 'Batas tepat waktu presensi QR. Tidak dapat diubah koordinator.' })}${field('Lokasi', `<input class="in" id="al" maxlength="150" value="${esc(ag?.location || '')}">`)}
    ${field('Keterangan', `<textarea class="in" id="an" rows="3" maxlength="1000">${esc(ag?.description || '')}</textarea>`, { cls: 'full' })}
    ${field('Koordinator', '<div id="ac"></div>', { req: 1, cls: 'full' })}<div class="full" id="ap"></div></div>`, { size: 'wide', footer: '<button class="btn ghost" data-close>Batal</button><button class="btn" id="as">Simpan Aktivitas</button>' });
  const cc = combo(m.el.querySelector('#ac'), { items: cfg.koordinator.map((n) => [n, n]), value: ag?.coordinator || '', placeholder: 'Cari nama koordinator…' });
  const aw = m.el.querySelector('#aw'); const sw = () => { if (aw) aw.hidden = !(m.el.querySelector('#ak').value === cfg.catalyst && m.el.querySelector('#am').value === 'konfirmatif'); }; if (aw) { m.el.querySelector('#ak').onchange = sw; m.el.querySelector('#am').onchange = sw; sw(); }
  const pp = panitiaPick(m.el.querySelector('#ap'), { list: cfg.people, names: ag?.members || [], jobs: ag?.jobs || {}, panitia: ag?.panitia || 'Lunik' });
  m.el.querySelector('#as').onclick = (e) => busy(e.target, async () => {
    const er = m.el.querySelector('#ae'); er.hidden = true; const g = (i) => m.el.querySelector('#' + i).value;
    const body = { grp, mode: g('am'), kategori: aw ? g('ak') : undefined, angkatan: aw && !aw.hidden ? [...aw.querySelectorAll('.aa:checked')].map((x) => x.value) : [], title: g('at'), act_date: g('ad'), start_time: g('aj'), location: g('al'), description: g('an'), coordinator: cc.get(), members: pp.get().members, panitia: pp.get().panitia, jobs: pp.get().jobs };
    try { ag ? await api('/kg/agendas/' + ag.id, { method: 'PUT', body }) : await api('/kg/agendas', { method: 'POST', body, key }); toast('Aktivitas tersimpan'); m.close(); done(); } catch (x) { er.hidden = false; er.textContent = x.message; }
  });
}

async function reportForm(el, g, confirmed, cfg, onSaved) {
  const key = uuid(); const ros = await api(`/presensi/aktivitas/kg/${g.id}/roster`).catch(() => ({ wajib: false, rows: [] })); const kunci = ros.wajib && !can('admin'); // wajib presensi: hadir otomatis dari presensi, tanpa tombol tambah (admin boleh menambah)
  const tdk = new Set((g.resp?.tidak || []).map((t) => t.name)); const asg = [...new Set([g.coordinator, ...g.members, ...(g.resp?.hadir || [])])].filter((n) => n === g.coordinator || !tdk.has(n)); const init = ros.wajib ? ros.rows.map((x) => x.name) : asg; // konfirmatif: yang menjawab Hadir ikut terisi
  el.innerHTML = `<div class="alert err" id="fe" hidden></div><div class="card"><h3>Kehadiran</h3>${kunci ? `<div id="fh">${ros.rows.length ? `<table class="t"><thead><tr><th>Nama</th><th>Jam</th><th>Status</th></tr></thead><tbody>${ros.rows.map((x) => `<tr><td>${esc(x.name)}</td><td>${esc(x.jam)}</td><td>${esc(x.status)}</td></tr>`).join('')}</tbody></table>` : '<span class="muted">Belum ada yang presensi.</span>'}</div><div class="small muted" style="margin-top:6px">Daftar hadir diambil otomatis dari presensi QR. Peserta yang tidak presensi hanya dapat ditambahkan admin (Presensi › koreksi).</div>` : `<div id="fh"></div><div class="small muted" style="margin-top:6px">${ros.wajib ? 'Admin: daftar terisi dari presensi; tambahkan atau hapus nama bila perlu.' : 'Hapus nama yang tidak hadir, lalu tambahkan nama peserta tambahan bila ada.'}</div>`}<div id="fsum" class="alert info small" style="margin-top:14px"></div></div>
    <div class="card"><h3>Laporan Kegiatan</h3>${field('Catatan', '<textarea class="in" id="fn" rows="5" maxlength="2000" placeholder="Ringkasan jalannya kegiatan, hasil, dan tindak lanjut"></textarea>', { req: 1 })}<div style="margin-top:14px">${field('Foto Kegiatan', '<div id="fp"></div>', { hint: 'Maks. 5 foto' })}</div></div>
    <div style="margin-top:14px"><button class="btn" id="fs">Simpan Laporan</button></div>`;
  const $ = (s) => el.querySelector(s); const A = new Set(asg);
  const sum = () => { const R = new Set(hp.get()); const li = (x) => (x.length ? esc(x.join(', ')) : '–'); $('#fsum').innerHTML = `<b>Ringkasan</b><br>Ditugaskan: ${li(asg)}<br>Tidak hadir: ${li(asg.filter((n) => !R.has(n)))}<br>${kunci ? 'Pengganti' : 'Tambahan'}: ${li([...R].filter((n) => !A.has(n)))}`; };
  const hp = kunci ? { get: () => init } : multiPick($('#fh'), { onChange: sum, list: cfg.people, values: init, label: 'Peserta hadir', addText: 'Tambah peserta', placeholder: 'Ketik atau pilih nama', req: true });
  sum(); const pp = photoPicker($('#fp'), { max: 5, kind: 'foodrescue' });
  $('#fs').onclick = (e) => busy(e.target, async () => {
    const er = $('#fe'); er.hidden = true; const fail = (m) => { er.hidden = false; er.textContent = m; er.scrollIntoView({ block: 'center' }); };
    if (pp.uploading()) return fail('Tunggu hingga unggahan foto selesai');
    try { await api(`/kg/agendas/${g.id}/report`, { method: 'POST', key, body: { hadir: kunci ? undefined : hp.get(), note: $('#fn').value, photos: pp.get(), confirm_joined: confirmed ? true : undefined } }); onSaved(); } catch (x) { fail(x.message); }
  });
}

/* admin: ubah kegiatan yang sudah dilaporkan (alasan wajib) */
async function editReported(a, done) {
  const cfg = await api('/kg/config?grp=' + a.grp).catch((x) => { toast(x.message, 'error'); return null; }); if (!cfg) return;
  const m = modal(`Ubah ${a.code}`, `<div class="alert err" id="ee" hidden></div><div class="fgrid">${field('Nama Kegiatan', `<input class="in" id="et" maxlength="150" value="${esc(a.title)}">`, { req: 1, cls: 'full' })}${field('Tanggal', `<input class="in" type="date" id="ed" value="${esc(a.act_date)}">`, { req: 1 })}${field('Lokasi', `<input class="in" id="el" maxlength="150" value="${esc(a.location || '')}">`)}
    ${field('Keterangan', `<textarea class="in" id="en" rows="2" maxlength="1000">${esc(a.description || '')}</textarea>`, { cls: 'full' })}${field('Koordinator', '<div id="ec"></div>', { req: 1, cls: 'full' })}<div class="full" id="ep"></div><div class="full" id="eh"></div>
    ${field('Catatan Laporan', `<textarea class="in" id="er" rows="4" maxlength="2000">${esc(a.report_note || '')}</textarea>`, { req: 1, cls: 'full' })}${field('Foto Kegiatan', '<div id="ef"></div>', { cls: 'full' })}
    ${field('Alasan perubahan', '<input class="in" id="ea" maxlength="300" placeholder="mis. Salah input kehadiran">', { req: 1, cls: 'full', hint: 'Wajib; tercatat di jejak audit. Poin Papan IMPACTS dihitung ulang.' })}</div>`, { size: 'wide', footer: '<button class="btn ghost" data-close>Batal</button><button class="btn" id="es">Simpan Perubahan</button>' });
  const cc = combo(m.el.querySelector('#ec'), { items: cfg.koordinator.map((n) => [n, n]), value: a.coordinator, placeholder: 'Cari nama koordinator…' });
  const pp = panitiaPick(m.el.querySelector('#ep'), { list: cfg.people, names: a.members || [], jobs: a.jobs || {}, panitia: a.panitia || 'Lunik' });
  const hp = multiPick(m.el.querySelector('#eh'), { list: cfg.people, values: [...a.kehadiran.hadir, ...a.kehadiran.tambahan.map((x) => x.name || x)], label: 'Peserta hadir', addText: 'Tambah peserta', placeholder: 'Ketik atau pilih nama', req: true });
  const ph = photoPicker(m.el.querySelector('#ef'), { initial: a.photos || [], max: 5, kind: 'foodrescue' });
  m.el.querySelector('#es').onclick = (e) => busy(e.target, async () => {
    const er = m.el.querySelector('#ee'); er.hidden = true; const g = (i) => m.el.querySelector('#' + i).value; if (ph.uploading()) { er.hidden = false; er.textContent = 'Tunggu hingga unggahan foto selesai'; return; }
    const c = pp.get();
    try { await api('/kg/activities/' + a.id, { method: 'PUT', body: { title: g('et'), act_date: g('ed'), location: g('el'), description: g('en'), coordinator: cc.get(), members: c.members, panitia: c.panitia, jobs: c.jobs, hadir: hp.get(), note: g('er'), photos: ph.get(), alasan: g('ea') } }); toast('Perubahan tersimpan'); m.close(); done(); } catch (x) { er.hidden = false; er.textContent = x.message; }
  });
}

function agendaDetail(g, { reload, report }) {
  const m = modal('Detail Aktivitas', `${kv([['Kegiatan', `<b>${esc(g.title)}</b>`], ['Tanggal', tgl(g.act_date)], ['Jam patokan', esc(g.start_time || '–')], ['Lokasi', esc(g.location)], ['Keterangan', esc(g.description)], ['Jenis penugasan', modeBadge(g)], ...(g.kategori ? [['Kategori', `<span class="badge b-gray">${esc(g.kategori)}</span>${g.angkatan?.length ? ` · angkatan ${g.angkatan.join(', ')}` : ''}`]] : []), ['Koordinator', esc(g.coordinator)], ['Bentuk kepanitiaan', esc(g.panitia || 'Lunik')], ['Anggota', esc(crewText(g, g.members))]])}
    ${g.mode === 'konfirmatif' && g.resp ? `<div style="margin:14px 0 6px"><b>Konfirmasi kehadiran</b></div>${progress(g.resp)}${respButtons(g)}<div style="margin-top:12px">${respLists(g.resp)}</div>` : ''}`,
    { size: 'wide', footer: '<span id="pf" style="display:contents"></span>' });
  m.el.addEventListener('click', async (e) => { if (await handleRespond(e, 'kg', () => { m.close(); reload(); })) return; });
  import('./presensi.js').then((P) => P.attachPresensi(m.el.querySelector('#pf'), { src: 'kg', id: g.id, showLapor: g.act_date <= jakartaNow().date, onReport: () => { m.close(); report(g); } })).catch(() => {});
}

export const aktivitas = (grp, label) => async (el) => {
  if (!can('admin', 'executive', 'reguler')) { el.innerHTML = '<div class="card empty"><b>Akses terbatas</b>Menu ini tidak tersedia untuk kewenangan Anda.</div>'; return; }
  const list = async () => {
    el.innerHTML = '<div class="skeleton">Memuat dampak…</div>';
    let ags, cfg; try { [ags, cfg] = await Promise.all([api('/kg/agendas?grp=' + grp), api('/kg/config?grp=' + grp)]); } catch (e) { el.innerHTML = `<div class="card empty"><b>Gagal memuat</b>${esc(e.message)}</div>`; return; }
    el.innerHTML = `<div class="toolbar"><div><b>Aktivitas ${esc(label)}</b><div class="small muted">Klik salah satu aktivitas untuk melihat detailnya.</div></div><div class="sp"></div>${ags.can_add ? `<button class="btn" id="ta">${icon('plus')} Tambah Aktivitas</button>` : ''}</div>
      ${ags.rows.length ? agGrid(ags.rows.map((g) => agCard({ id: g.id, title: esc(g.title), badges: `${g.mine ? '<span class="badge b-gray">Anda ditugaskan</span>' : ''}${statusBadge(g.act_date)}${modeBadge(g)}${g.kategori ? `<span class="badge b-gray">${esc(g.kategori)}</span>` : ''}`, date: tgl(g.act_date) + (g.start_time ? ' · pukul ' + g.start_time : ''),
        lines: [['Lokasi', g.location], ['Koordinator', g.coordinator], ['Kepanitiaan', g.panitia || 'Lunik'], ['Anggota', crewText(g, g.members)]], extra: respBlock(g), canManage: ags.can_manage }))) : `<div class="card">${empty('Belum ada aktivitas', ags.can_add ? 'Klik Tambah Aktivitas untuk menugaskan koordinator dan peserta, lalu isi laporannya.' : 'Aktivitas akan muncul di sini setelah ditambahkan oleh Massara Hannifa atau Administrator.')}</div>`}`;
    if (ags.can_add) el.querySelector('#ta').onclick = () => agendaForm(grp, cfg, null, list);
    const find = (id) => ags.rows.find((x) => String(x.id) === String(id));
    const open = (g, confirmed) => { el.innerHTML = `<div style="margin-bottom:12px"><button class="btn ghost" id="bk">← Kembali ke daftar aktivitas</button></div><div class="alert info small">Aktivitas: <b>${esc(g.title)}</b> · ${tgl(g.act_date)}</div><div id="fr"></div>`;
      el.querySelector('#bk').onclick = list; reportForm(el.querySelector('#fr'), g, confirmed, cfg, () => { toast('Laporan tersimpan'); list(); }).catch((x) => toast(x.message, 'error')); };
    el.onclick = async (e) => {
      if (await handleRespond(e, 'kg', list)) return;
      const ed = e.target.closest('[data-ed]'), rm = e.target.closest('[data-rm]'), card = e.target.closest('[data-ag]');
      if (ed) return agendaForm(grp, cfg, find(ed.dataset.ed), list);
      if (rm) { if (!(await confirmBox({ title: 'Hapus aktivitas?', message: 'Aktivitas yang belum dilaporkan akan dihapus.', confirmText: 'Hapus', danger: true }))) return; try { await api('/kg/agendas/' + rm.dataset.rm, { method: 'DELETE' }); toast('Aktivitas dihapus'); list(); } catch (x) { toast(x.message, 'error'); } return; }
      if (card) agendaDetail(find(card.dataset.ag), { reload: list, report: async (g) => { if (g.mine) return open(g, false); if (await confirmBox({ title: 'Konfirmasi keikutsertaan', message: `Anda tidak ditugaskan pada kegiatan <b>${esc(g.title)}</b>.<br>Apakah Anda memang mengikuti kegiatan ini dan akan melaporkannya?`, confirmText: 'Ya, saya mengikuti kegiatan ini' })) open(g, true); } });
    };
    el.onkeydown = (e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches?.('[data-ag]')) { e.preventDefault(); e.target.click(); } };
  };
  list();
};

function detail(id, reload) {
  const m = modal('Detail Kegiatan', '<div class="skeleton">Memuat dampak…</div>', { size: 'wide' });
  api('/kg/activities/' + id).then((a) => {
    m.body.innerHTML = `${kv([['Kode', esc(a.code)], ['Jam patokan', esc(a.start_time || '–')], ...(a.lapor_tanpa_presensi ? [['Presensi', `<span class="badge b-warn">Dilaporkan tanpa presensi</span> <span class="small muted">${esc(a.lapor_izin_alasan || '')}</span>`]] : []), ['Kegiatan', esc(a.title)], ['Tanggal', fmtDate(a.act_date)], ['Lokasi', esc(a.location)], ['Keterangan', esc(a.description)], ['Koordinator', esc(a.coordinator)], ['Hadir (sesuai tugas)', esc(a.kehadiran.hadir.join(', '))], ['Tidak hadir', esc(a.kehadiran.tidak_hadir.join(', '))], ['Tambahan', esc(a.kehadiran.tambahan.join(', '))], ['Catatan', esc(a.report_note).replace(/\n/g, '<br>')], ['Dilaporkan oleh', esc(a.reporter || '–')]])}
      <div class="thumbs" style="margin-top:12px">${a.photos.map((f) => `<a class="thumb" style="width:140px;height:105px" href="${photoUrl(f)}" target="_blank" rel="noopener"><img src="${photoUrl(f)}" alt="Foto" loading="lazy"></a>`).join('')}</div>`;
    if (can('admin')) { m.el.insertAdjacentHTML('beforeend', '<div class="mf"><button class="btn ghost" id="ed">Ubah</button><button class="btn ghost" id="jp">Ubah jam patokan</button><button class="btn danger" id="dl">Hapus</button></div>');
      m.el.querySelector('#ed').onclick = () => { m.close(); editReported(a, reload); };
      m.el.querySelector('#jp').onclick = () => import('./presensi.js').then((p) => p.ubahPatokan('kg', a.id, a.start_time, () => { m.close(); reload(); }));
      m.el.querySelector('#dl').onclick = async () => { if (!(await confirmBox({ title: 'Hapus kegiatan?', message: `Kegiatan <b>${esc(a.code)}</b> akan dihapus permanen.`, confirmText: 'Hapus', danger: true }))) return; try { await api('/kg/activities/' + id, { method: 'DELETE' }); m.close(); toast('Kegiatan dihapus'); reload(); } catch (x) { toast(x.message, 'error'); } }; }
  }).catch((x) => { m.body.innerHTML = `<div class="alert err">${esc(x.message)}</div>`; });
}
export const riwayat = (grp, label) => async (el) => {
  const cols = [{ label: 'Tanggal', render: (r) => `<span class="nowrap">${fmtDate(r.act_date)}</span>` }, { label: 'Kegiatan', render: (r) => `<b>${esc(r.title)}</b><div class="small muted">${esc(r.code)}${r.location ? ' · ' + esc(r.location) : ''}</div>` },
    ...(String(grp).includes(',') ? [{ label: 'Kategori', render: (r) => `<span class="badge b-gray">${esc(r.grp_label)}</span>` }] : []), { label: 'Koordinator', render: (r) => esc(r.coordinator) }, { label: 'Hadir', cls: 'num', render: (r) => r.hadir + ' orang' }, { label: '', render: () => `<div class="acts"><button class="ib" data-act="view" aria-label="Lihat detail">${icon('eye')}</button></div>` }];
  listPage(el, { endpoint: '/kg/activities', initial: { grp }, limit: 10, searchPlaceholder: 'Cari kegiatan, lokasi, koordinator, kode…', filters: [{ key: 'from', label: 'Dari', type: 'date' }, { key: 'to', label: 'Sampai', type: 'date' }], columns: cols,
    onAction: (a, r, reload) => detail(r.id, reload), empty: (f) => (f ? empty('Tidak ditemukan', 'Coba ubah kata kunci atau filter.') : empty('Belum ada riwayat', `Kegiatan ${label} yang sudah dilaporkan akan tampil di sini.`)) });
  el.addEventListener('click', (e) => { const tr = e.target.closest('tbody tr'); if (tr && !e.target.closest('button,a')) tr.querySelector('[data-act]')?.click(); });
};
