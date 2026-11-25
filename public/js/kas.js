import { api, esc, icon, field, empty, modal, toast, busy, uuid, photoPicker, photoUrl, confirmBox, fmtDate } from './core.js';
import { combo } from './foodrescue.js';

/* Uang Kas (Direktori Kebendaharaan): tabel seperti Excel, filter organisasi/departemen/tim, Tambah Transaksi, dan riwayat pembayaran di bawahnya. */
const rp = (n) => 'Rp' + String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
const pct = (x) => Math.round(x * 100) + '%';

export default async function (el) {
  const st = { org: '', divisi: '', team: '', q: '' }; let data = null; let page = 1;
  const qs = () => new URLSearchParams(Object.entries(st).filter(([, v]) => v)).toString();
  const draw = () => {
    const d = data; const cols = d.bulan.length; const opsi = d.opsi;
    const orgs = [...new Set(opsi.map((o) => o.org))]; const divs = [...new Set(opsi.filter((o) => !st.org || o.org === st.org).map((o) => o.divisi))]; const teams = [...new Set(opsi.filter((o) => (!st.org || o.org === st.org) && (!st.divisi || o.divisi === st.divisi) && o.team).map((o) => o.team))];
    const sel = (id, label, list, v) => `<div><select class="in" id="${id}" aria-label="${label}"><option value="">${label}</option>${list.map((x) => `<option ${x === v ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select></div>`;
    el.innerHTML = `<div class="toolbar"><div><b>Uang Kas</b><div class="small muted">Iuran per bulan, 9 bulan (Okt 2026 – Juni 2027). Batas bayar tiap bulan tanggal ${d.jatuh_tempo_tgl}. Pembayaran harus penuh sesuai nominal.</div></div><div class="sp"></div>${d.can_add ? `<button class="btn" id="kt">${icon('plus')} Tambah Transaksi</button>` : ''}</div>
      <div class="toolbar"><div class="search">${icon('search')}<input class="in" id="kq" placeholder="Cari nama…" value="${esc(st.q)}" aria-label="Cari nama"></div>${sel('ko', 'Semua organisasi', orgs, st.org)}${sel('kd', 'Semua departemen', divs, st.divisi)}${sel('kn', 'Semua tim', teams, st.team)}</div>
      <div class="kas-sum"><div class="card"><div class="small muted">Total Uang Yang Diterima</div><b>${rp(d.total.terkumpul)}</b></div><div class="card"><div class="small muted">Total Orang</div><b>${d.rows.length}</b></div><div class="card"><div class="small muted">Progress Penerimaan</div><b>${pct(d.total.nominal ? d.total.terkumpul / (d.total.nominal * 9) : 0)}</b><div class="kas-bar" style="margin-top:6px"><i style="width:${Math.min(100, d.total.nominal ? (d.total.terkumpul / (d.total.nominal * 9)) * 100 : 0)}%"></i></div></div></div>
      <div class="card flush kas-wrap"><div class="table-wrap"><table class="t kas-t"><thead>
        <tr><th rowspan="2">No</th><th rowspan="2" class="kas-nm">Nama</th><th rowspan="2" class="num">Nominal / Bulan</th>${d.kuartal.map((k) => `<th colspan="${k.sampai - k.dari}" class="kas-q">${esc(k.nama)} (${esc(k.label)})</th>`).join('')}<th rowspan="2" class="num">Total</th><th rowspan="2" class="num">Progres</th></tr>
        <tr>${d.bulan.map((b) => `<th class="num">${esc(b.label)}</th>`).join('')}</tr></thead><tbody>${d.rows.length ? d.rows.map((x) => `<tr><td>${x.no}</td><td class="kas-nm"><b>${esc(x.name)}</b><div class="small muted">${esc(x.member_no || '–')}</div></td>
          <td class="num">${rp(x.nominal)}${d.is_admin ? ` <button class="ib" data-nom="${x.id}" aria-label="Ubah nominal" title="Ubah nominal">${icon('pen')}</button>` : ''}</td>${x.bayar.map((v) => `<td class="num ${v ? 'kas-ok' : 'kas-no'}">${v ? rp(v) : '–'}</td>`).join('')}<td class="num"><b>${rp(x.total)}</b></td><td class="num"><div class="kas-bar"><i style="width:${Math.min(100, x.progres * 100)}%"></i></div>${pct(x.progres)}</td></tr>`).join('') : `<tr><td colspan="${cols + 5}">${empty('Tidak ada anggota', 'Ubah filter atau kata kunci.')}</td></tr>`}</tbody>
        <tfoot><tr><td colspan="3"><b>Total terkumpul</b></td>${d.per_bulan.map((p) => `<td class="num"><b>${p.jumlah ? rp(p.jumlah) : '–'}</b></td>`).join('')}<td class="num"><b>${rp(d.total.terkumpul)}</b></td><td></td></tr>
          <tr><td colspan="3">Progres per bulan (anggota yang sudah bayar)</td>${d.per_bulan.map((p) => `<td class="num">${pct(p.progres)}</td>`).join('')}<td colspan="2"></td></tr></tfoot></table></div></div>
      <div id="krs" style="margin-top:22px"></div><h3 style="font-size:15px;margin:22px 0 10px">Riwayat Pembayaran</h3><div id="kr"></div>`;
    el.querySelector('#ko').onchange = (e) => { st.org = e.target.value; st.divisi = ''; st.team = ''; load(); };
    el.querySelector('#kd').onchange = (e) => { st.divisi = e.target.value; st.team = ''; load(); };
    el.querySelector('#kn').onchange = (e) => { st.team = e.target.value; load(); };
    let tm; el.querySelector('#kq').oninput = (e) => { st.q = e.target.value.trim(); clearTimeout(tm); tm = setTimeout(async () => { const pos = e.target.selectionStart; await load(); const i = el.querySelector('#kq'); i.focus(); i.setSelectionRange(pos, pos); }, 350); };
    el.querySelector('#kt')?.addEventListener('click', () => form(load));
    el.querySelectorAll('[data-nom]').forEach((b) => { b.onclick = () => nominalForm(d.rows.find((x) => String(x.id) === b.dataset.nom), load); });
    page = 1; riwayat(); ringkasan(el.querySelector('#krs'));
  };
  const riwayat = async () => {
    const box = el.querySelector('#kr'); box.innerHTML = '<div class="skeleton">Memuat…</div>';
    let r; try { r = await api('/kas/riwayat?' + new URLSearchParams({ ...Object.fromEntries(Object.entries(st).filter(([, v]) => v)), page, limit: 5 })); } catch (e) { box.innerHTML = `<div class="card empty"><b>Gagal memuat</b>${esc(e.message)}</div>`; return; }
    if (!r.rows.length) { box.innerHTML = `<div class="card">${empty('Belum ada pembayaran', 'Riwayat pembayaran akan tampil di sini.')}</div>`; return; }
    box.innerHTML = `<div class="card flush"><div class="table-wrap"><table class="t"><thead><tr><th>Tanggal</th><th>Kode</th><th>Anggota</th><th>Bulan</th><th class="num">Bln</th><th class="num">Total</th><th>Bukti</th><th>Dicatat oleh</th><th></th></tr></thead><tbody>${r.rows.map((x) => `<tr><td class="nowrap">${fmtDate(x.tgl)}</td><td>${esc(x.code)}</td><td><b>${esc(x.name)}</b><div class="small muted">${esc(x.divisi)}</div></td><td>${esc(x.bulan)}</td><td class="num">${x.jumlah_bulan}</td><td class="num">${rp(x.total)}</td>
      <td>${x.bukti ? `<a class="thumb" style="width:44px;height:44px" href="${photoUrl(x.bukti)}" target="_blank" rel="noopener"><img src="${photoUrl(x.bukti)}" alt="Bukti" loading="lazy"></a>` : '<span class="small muted">–</span>'}</td><td class="small">${esc(x.creator)}</td>
      <td>${x.can_delete ? `<button class="ib" data-del="${x.id}" aria-label="Hapus transaksi" title="Hapus transaksi">${icon('x')}</button>` : ''}</td></tr>`).join('')}</tbody></table></div></div>
      <div class="kas-pg"><button class="btn ghost" id="kpv" ${r.page <= 1 ? 'disabled' : ''}>‹ Sebelumnya</button><span class="small muted">Halaman ${r.page} dari ${r.pages} · ${r.total} transaksi</span><button class="btn ghost" id="knx" ${r.page >= r.pages ? 'disabled' : ''}>Berikutnya ›</button></div>`;
    box.querySelector('#kpv').onclick = () => { page--; riwayat(); }; box.querySelector('#knx').onclick = () => { page++; riwayat(); };
    box.querySelectorAll('[data-del]').forEach((b) => { b.onclick = async () => { if (!(await confirmBox({ title: 'Hapus transaksi?', message: 'Bulan yang dibayar lewat transaksi ini kembali berstatus belum dibayar.', confirmText: 'Hapus', danger: true }))) return; try { await api('/kas/transaksi/' + b.dataset.del, { method: 'DELETE' }); toast('Transaksi dihapus'); load(); } catch (e) { toast(e.message, 'error'); } }; });
  };
  const load = async () => { try { data = await api('/kas?' + qs()); } catch (e) { el.innerHTML = `<div class="card empty"><b>Gagal memuat</b>${esc(e.message)}</div>`; return; } draw(); };
  el.innerHTML = '<div class="skeleton">Memuat…</div>'; await load();
}

/* floating card: Tambah Transaksi */
async function form(done) {
  let list; try { list = (await api('/kas/anggota')).rows; } catch (e) { toast(e.message, 'error'); return; }
  const key = uuid(); let cur = null;
  const m = modal('Tambah Transaksi Uang Kas', `<div class="alert err" id="ke" hidden></div><div class="fgrid">${field('Pilih anggota', '<div id="ka"></div>', { req: 1, cls: 'full' })}
    ${field('Nominal uang kas per bulan', '<input class="in" id="knm" readonly value="–" aria-readonly="true">', { hint: 'Terkunci. Hanya admin yang dapat mengubah nominal.' })}${field('Jumlah bulan pembayaran', '<select class="in" id="kb" disabled><option value="">Pilih anggota dulu</option></select>', { req: 1 })}
    ${field('Jumlah yang dibayarkan', '<input class="in" id="kj" readonly value="–" aria-readonly="true">', { hint: 'Nominal × jumlah bulan. Pembayaran harus penuh.' })}<div class="full small muted" id="kl"></div>
    ${field('Bukti pembayaran (foto)', '<div id="kp"></div>', { req: 1, cls: 'full', hint: 'Foto saja, maksimal 2,5 MB.' })}</div>`, { size: 'wide', footer: '<button class="btn ghost" data-close>Batal</button><button class="btn" id="ks">Simpan</button>' });
  const $ = (s) => m.el.querySelector(s);
  const refresh = () => { const n = Number($('#kb').value) || 0; $('#kj').value = cur && n ? rp(cur.nominal * n) : '–'; $('#kl').textContent = cur && n ? `Bulan yang terisi: ${cur.belum_label.slice(0, n).join(', ')}` : ''; };
  combo($('#ka'), { items: list.map((x) => [x.id, `${x.name} · ${x.divisi}`]), placeholder: 'Cari nama anggota…', onChange: (v) => {
    cur = list.find((x) => String(x.id) === String(v)) || null; $('#knm').value = cur ? rp(cur.nominal) : '–'; const sisa = cur ? cur.belum.length : 0; const kb = $('#kb');
    kb.disabled = !sisa; kb.innerHTML = sisa ? Array.from({ length: sisa }, (_, i) => `<option value="${i + 1}">${i + 1} bulan</option>`).join('') : `<option value="">${cur ? 'Sudah lunas 9 bulan' : 'Pilih anggota dulu'}</option>`; refresh(); } });
  $('#kb').onchange = refresh;
  const pp = photoPicker($('#kp'), { max: 1, kind: 'kas', label: 'Unggah bukti pembayaran' });
  $('#ks').onclick = (e) => busy(e.target, async () => {
    const er = $('#ke'); er.hidden = true; const fail = (t) => { er.hidden = false; er.textContent = t; };
    if (!cur) return fail('Pilih anggota terlebih dulu'); if (pp.uploading?.()) return fail('Tunggu hingga unggahan foto selesai');
    try { const r = await api('/kas/transaksi', { method: 'POST', key, body: { member_id: cur.id, jumlah_bulan: Number($('#kb').value), bukti: pp.get()[0] || '' } }); toast(`${r.nama}: ${r.bulan} (${rp(r.total)}) tercatat`); m.close(); done(); } catch (x) { fail(x.message); }
  });
}
function nominalForm(x, done) {
  const m = modal(`Nominal · ${x.name}`, `<div class="alert err" id="ne" hidden></div>${field('Nominal uang kas per bulan (Rp)', `<input class="in" id="nv" type="number" min="0" step="1000" value="${x.nominal}">`, { req: 1, hint: 'Hanya berlaku untuk pembayaran berikutnya.' })}`, { size: 'sm', footer: '<button class="btn ghost" data-close>Batal</button><button class="btn" id="ns">Simpan</button>' });
  m.el.querySelector('#ns').onclick = (e) => busy(e.target, async () => { try { await api(`/kas/anggota/${x.id}/nominal`, { method: 'PUT', body: { nominal: Number(m.el.querySelector('#nv').value) } }); toast('Nominal tersimpan'); m.close(); done(); } catch (z) { const er = m.el.querySelector('#ne'); er.hidden = false; er.textContent = z.message; } });
}

/* tab Ringkasan: rekap per departemen dan per bulan (otomatis) */
export async function ringkasan(el) {
  let d; try { d = await api('/kas/ringkasan'); } catch (e) { el.innerHTML = `<div class="card empty"><b>Gagal memuat</b>${esc(e.message)}</div>`; return; }
  el.innerHTML = `<h3 style="font-size:15px;margin:0 0 4px">Ringkasan Kas</h3><div class="small muted" style="margin-bottom:10px">Rekapitulasi otomatis dari data Uang Kas (seluruh anggota).</div><h3 style="font-size:13px;margin:0 0 8px">Per departemen</h3>
    <div class="card flush"><div class="table-wrap"><table class="t"><thead><tr><th>No</th><th>Departemen</th><th class="num">Jumlah Anggota</th><th class="num">Anggota Sudah Bayar</th><th class="num">Iuran Bulanan Departemen</th><th class="num">Total Kas Terkumpul</th><th class="num">Rata-rata Progres</th></tr></thead><tbody>${d.divisi.map((x, i) => `<tr><td>${i + 1}</td><td><b>${esc(x.divisi)}</b></td><td class="num">${x.anggota}</td><td class="num">${x.sudah_bayar}</td><td class="num">${rp(x.iuran)}</td><td class="num">${rp(x.terkumpul)}</td><td class="num">${pct(x.progres)}</td></tr>`).join('')}</tbody>
      <tfoot><tr><td colspan="2"><b>Total</b></td><td class="num"><b>${d.total.anggota}</b></td><td></td><td class="num"><b>${rp(d.total.iuran)}</b></td><td class="num"><b>${rp(d.total.terkumpul)}</b></td><td></td></tr></tfoot></table></div></div>
    <h3 style="font-size:13px;margin:18px 0 8px">Per bulan</h3><div class="card flush"><div class="table-wrap"><table class="t"><thead><tr><th>Bulan</th><th>Kuartal</th><th class="num">Pemasukan Terkumpul</th><th class="num">Jumlah Anggota Bayar</th></tr></thead><tbody>${d.bulan.map((x) => `<tr><td>${esc(x.label)}</td><td>${esc(x.kuartal)}</td><td class="num">${rp(x.pemasukan)}</td><td class="num">${x.anggota}</td></tr>`).join('')}</tbody></table></div></div>`;
}
