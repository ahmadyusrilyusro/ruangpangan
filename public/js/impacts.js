import { api, esc, icon, modal, empty } from './core.js';

/* Papan IMPACTS: peringkat poin keaktifan anggota Ruang Pangan (Aksanara) per kuartal. Desain HP dulu: kartu pada layar sempit, tabel pada layar lebar. */
const COLS = [['I', 'Innovative'], ['M', 'Memory'], ['P', 'Passionate'], ['A', 'Active'], ['C', 'Collaborative'], ['T', 'Thriving'], ['S', 'Social Oriented']];
const heat = (v, lo, hi) => { if (!v) return ''; const a = v > 0 ? (hi > 0 ? Math.min(1, v / hi) : 0) : (lo < 0 ? Math.min(1, v / lo) : 0); return v > 0 ? `background:rgba(43,107,92,${(0.08 + a * 0.47).toFixed(2)})` : `background:rgba(179,38,30,${(0.08 + a * 0.47).toFixed(2)});color:#6B1410`; };
const f1 = (n) => String(Math.round(n * 10) / 10).replace('.', ',');
const qLabel = (id) => id.replace('-', ' ');

export default async function (el) {
  el.innerHTML = '<div class="pagehead"><div><h2>Papan IMPACTS</h2></div></div><div class="skeleton">Memuat dampak…</div>';
  const st = { q: '', dept: '', pos: '', kuartal: '', sort: 'total', dir: -1 }; let data = null;
  el.innerHTML = `<div class="pagehead"><div><h2>Papan IMPACTS</h2><p>Peringkat poin keaktifan anggota Ruang Pangan berdasarkan nilai <b>I</b>nnovative · <b>M</b>emory · <b>P</b>assionate · <b>A</b>ctive · <b>C</b>ollaborative · <b>T</b>hriving · <b>S</b>ocial Oriented. Poin bertambah otomatis setiap ada laporan kegiatan.</p></div></div>
    <div id="imp-me"></div>
    <div class="toolbar imp-tools"><div class="search">${icon('search')}<input class="in" id="imp-q" placeholder="Cari nama…" aria-label="Cari nama"></div>
      <div><select class="in" id="imp-d" aria-label="Departemen"></select></div><div><select class="in" id="imp-k" aria-label="Kuartal"></select></div>
      <div><select class="in" id="imp-p" aria-label="Posisi"><option value="">Semua posisi</option><option value="TM">Team Member</option><option value="TL">Team Leader</option><option value="EX">Executive</option></select></div></div>
    <div id="imp-body"><div class="skeleton">Memuat dampak…</div></div>
    <p class="small muted" style="margin-top:10px">Kolom bertanda – (Innovative, Memory, Thriving) belum dihitung karena datanya belum tersedia di Rangkulan. Peringkat mengikuti Total; poin yang sama berbagi peringkat.</p>`;
  const $ = (s) => el.querySelector(s);
  const cell = (r, c) => (data.belum_tersedia.includes(c) ? '<span class="muted" title="Belum tersedia">–</span>' : f1(r[c]));
  const draw = () => {
    const rows = data.rows.filter((r) => (!st.dept || r.departemen === st.dept) && (!st.pos || (st.pos === 'EX' ? ['VP', 'P'].includes(r.posisi) : r.posisi === st.pos)) && (!st.q || r.name.toLowerCase().includes(st.q.toLowerCase())))
      .sort((a, b) => st.dir * ((st.sort === 'total' ? a.total - b.total : a[st.sort] - b[st.sort]) || 0) || a.rank - b.rank);
    if (!rows.length) { $('#imp-body').innerHTML = `<div class="card">${empty('Tidak ditemukan', 'Coba ubah kata kunci atau filter.')}</div>`; return; }
    const sc = {}; for (const c of [...COLS.map(([x]) => x), 'total']) { const v = data.rows.map((r) => r[c]); sc[c] = { hi: Math.max(0, ...v), lo: Math.min(0, ...v) }; } // skala warna per kolom dari seluruh anggota
    const hs = (r, c) => heat(r[c], sc[c].lo, sc[c].hi);
    const rk = (r) => `<span class="imp-rank r${r.rank <= 3 ? r.rank : ''}">${r.rank}</span>`;
    $('#imp-body').innerHTML = `<div class="imp-cards">${rows.map((r, i) => `<div class="imp-card${r.me ? ' me' : ''}" ${r.bisa_detail ? `data-i="${data.rows.indexOf(r)}" tabindex="0" role="button"` : ''}>${rk(r)}<div class="imp-who"><b>${esc(r.name)}</b><span class="small muted">No ${i + 1} · ${esc(r.posisi)}${r.departemen ? ' · ' + esc(r.departemen) : ''}</span></div><b class="imp-total">${f1(r.total)}</b>
        <div class="imp-mini">${COLS.map(([c]) => `<span style="${hs(r, c)}"><i>${c}</i>${cell(r, c)}</span>`).join('')}</div></div>`).join('')}</div>
      <div class="card flush imp-tbl"><div class="table-wrap"><table class="t"><thead><tr><th>No</th><th>Peringkat</th><th>Nama</th><th>Posisi</th>${COLS.map(([c, n]) => `<th class="num imp-h" data-s="${c}" title="${n}">${c}</th>`).join('')}<th class="num imp-h" data-s="total">Total</th></tr></thead><tbody>${rows.map((r, i) => `<tr class="${r.me ? 'me' : ''}" ${r.bisa_detail ? `data-i="${data.rows.indexOf(r)}" style="cursor:pointer" title="Lihat rincian"` : ''}><td>${i + 1}</td><td>${rk(r)}</td><td><b>${esc(r.name)}</b>${r.bisa_detail ? ` <span class="muted" title="Rincian dapat dibuka">${icon('eye')}</span>` : ''}${r.departemen ? `<div class="small muted">${esc(r.departemen)}</div>` : ''}</td><td>${esc(r.posisi)}</td>${COLS.map(([c]) => `<td class="num" style="${hs(r, c)}">${cell(r, c)}</td>`).join('')}<td class="num"><b>${f1(r.total)}</b></td></tr>`).join('')}</tbody></table></div></div>`;
  };
  const drawMe = () => { const m = data.me; $('#imp-me').innerHTML = m ? `<div class="imp-meCard"><div><div class="small">Peringkat Anda · ${esc(qLabel(data.kuartal))}</div><div class="imp-meRank">#${m.rank}</div></div><div style="text-align:right"><div class="small">Total poin</div><div class="imp-meRank">${f1(m.total)}</div></div></div>` : ''; };
  const load = async () => {
    $('#imp-body').innerHTML = '<div class="skeleton">Memuat dampak…</div>';
    try { data = await api('/impacts' + (st.kuartal ? '?kuartal=' + st.kuartal : '')); } catch (e) { $('#imp-body').innerHTML = `<div class="card empty"><b>Gagal memuat</b>${esc(e.message)}</div>`; return; }
    st.kuartal = data.kuartal; $('#imp-k').innerHTML = data.kuartal_list.map((k) => `<option value="${k}" ${k === st.kuartal ? 'selected' : ''}>Kuartal ${esc(qLabel(k))}</option>`).join('');
    $('#imp-d').innerHTML = `<option value="">Semua departemen</option>${data.departemen.map((d) => `<option ${d === st.dept ? 'selected' : ''}>${esc(d)}</option>`).join('')}`;
    drawMe(); draw(); { const u = el.querySelector('#imp-up') || el.querySelector('#imp-me').insertAdjacentElement('afterend', Object.assign(document.createElement('div'), { id: 'imp-up', className: 'small muted' })); u.textContent = data.diperbarui ? `Diperbarui pukul ${data.diperbarui.slice(11, 16)} WIB (${data.diperbarui.slice(8, 10)}/${data.diperbarui.slice(5, 7)}/${data.diperbarui.slice(0, 4)}) · Skor Active (Task) menyusul, bernilai 0 untuk sementara.` : ''; }
  };
  $('#imp-q').oninput = (e) => { st.q = e.target.value.trim(); if (data) draw(); };
  $('#imp-d').onchange = (e) => { st.dept = e.target.value; draw(); };
  $('#imp-k').onchange = (e) => { st.kuartal = e.target.value; load(); };
  $('#imp-p').onchange = (e) => { st.pos = e.target.value; draw(); };
  const detail = (r) => {
    if (!r || !r.rincian) return;
    const by = {}; for (const x of r.rincian) (by[x.aspek] ||= []).push(x);
    modal(`${r.name} · #${r.rank}`, `<div class="small muted" style="margin-bottom:8px">${esc(r.posisi)}${r.departemen ? ' · ' + esc(r.departemen) : ''} · Kuartal ${esc(qLabel(data.kuartal))}</div>
      <div class="imp-mini" style="margin-bottom:12px">${COLS.map(([c, n]) => `<span title="${n}"><i>${c}</i>${cell(r, c)}</span>`).join('')}</div>
      ${Object.keys(by).length ? COLS.filter(([c]) => by[c]).map(([c, n]) => `<div style="margin-bottom:10px"><b>${n}</b><div class="small">${by[c].map((x) => `<div style="display:flex;justify-content:space-between;gap:10px;padding:3px 0;border-bottom:1px solid var(--border)"><span>${esc(x.label)} <span class="muted">(${x.ket ? esc(x.ket) : `${f1(x.jumlah)} × ${f1(x.poin)}`})</span></span><b>${f1(x.subtotal)}</b></div>`).join('')}</div></div>`).join('') : '<p class="muted">Belum ada poin pada kuartal ini.</p>'}
      <div style="display:flex;justify-content:space-between;font-size:16px;margin-top:6px"><b>Total</b><b>${f1(r.total)}</b></div>`, { size: 'sm' });
  };
  el.addEventListener('click', (e) => {
    const h = e.target.closest('.imp-h'); if (h) { const s = h.dataset.s; if (st.sort === s) st.dir = -st.dir; else { st.sort = s; st.dir = -1; } draw(); return; }
    const t = e.target.closest('[data-i]'); if (t) detail(data.rows[+t.dataset.i]);
  });
  el.addEventListener('keydown', (e) => { if (e.key === 'Enter') { const t = e.target.closest('.imp-card[data-i]'); if (t) detail(data.rows[+t.dataset.i]); } });
  load();
}

/* Papan Departemen dan Papan Tim: rata-rata skor per anggota. Departemen: VP dihitung di departemennya, President tidak punya departemen.
   Tim: VP dan President masuk "Tim Executive". Klik satu baris untuk melihat daftar anggotanya. */
const grupBoard = (kind) => async (el) => {
  let kuartal = '';
  const load = async () => {
    let d; try { d = await api('/impacts' + (kuartal ? '?kuartal=' + kuartal : '')); } catch (e) { el.innerHTML = `<div class="card empty"><b>Gagal memuat</b>${esc(e.message)}</div>`; return; }
    kuartal = d.kuartal; const key = (r) => (kind === 'departemen' ? (r.posisi === 'P' ? null : r.departemen || null) : (r.posisi === 'VP' || r.posisi === 'P' ? 'Tim Executive' : r.tim || 'Tanpa tim'));
    const g = new Map(); for (const r of d.rows) { const k = key(r); if (!k) continue; if (!g.has(k)) g.set(k, { nama: k, anggota: [] }); g.get(k).anggota.push(r); }
    const list = [...g.values()].map((x) => { const n = x.anggota.length; const sum = (c) => x.anggota.reduce((s, r) => s + r[c], 0); const avg = {}; for (const [c] of COLS) avg[c] = sum(c) / n; return { ...x, n, avg, total: sum('total'), rata: sum('total') / n }; }).sort((a, b) => b.rata - a.rata || a.nama.localeCompare(b.nama, 'id'));
    let rank = 0, prev = null; list.forEach((x, i) => { const v = Math.round(x.rata * 10); if (v !== prev) { rank = i + 1; prev = v; } x.rank = rank; });
    const judul = kind === 'departemen' ? 'Departemen' : 'Tim'; const hv = (v, all) => heat(v, Math.min(0, ...all), Math.max(0, ...all));
    el.innerHTML = `<div class="toolbar"><div><b>Papan ${judul}</b><div class="small muted">Peringkat memakai <b>rata-rata skor per anggota</b>. ${kind === 'departemen' ? 'Vice President dihitung di departemennya; President tidak punya departemen.' : 'Vice President dan President masuk Tim Executive.'} Klik satu baris untuk melihat anggotanya.</div></div><div class="sp"></div>
      <div><select class="in" id="gk" aria-label="Kuartal">${d.kuartal_list.map((k) => `<option value="${k}" ${k === kuartal ? 'selected' : ''}>Kuartal ${esc(qLabel(k))}</option>`).join('')}</select></div></div>
      ${list.length ? `<div class="card flush"><div class="table-wrap"><table class="t imp-grp"><thead><tr><th>No</th><th>Peringkat</th><th>${judul}</th><th class="num">Anggota</th>${COLS.map(([c, n]) => `<th class="num" title="${n}">${c}</th>`).join('')}<th class="num">Rata-rata</th><th class="num">Total</th></tr></thead><tbody>${list.map((x, i) => `<tr data-g="${i}" style="cursor:pointer"><td>${i + 1}</td><td><span class="imp-rank r${x.rank <= 3 ? x.rank : ''}">${x.rank}</span></td><td><b>${esc(x.nama)}</b></td><td class="num">${x.n}</td>${COLS.map(([c]) => `<td class="num" style="${hv(x.avg[c], list.map((y) => y.avg[c]))}">${f1(x.avg[c])}</td>`).join('')}<td class="num"><b>${f1(x.rata)}</b></td><td class="num">${f1(x.total)}</td></tr>`).join('')}</tbody></table></div></div>
      <p class="small muted" style="margin-top:10px">Kolom I M P A C T S menampilkan rata-rata per anggota. Total adalah jumlah skor seluruh anggota.</p>` : `<div class="card">${empty('Belum ada data', 'Skor akan tampil setelah ada aktivitas yang dihitung.')}</div>`}`;
    el.querySelector('#gk').onchange = (e) => { kuartal = e.target.value; load(); };
    el.querySelector('tbody')?.addEventListener('click', (e) => { const tr = e.target.closest('[data-g]'); if (!tr) return; const x = list[+tr.dataset.g]; const an = [...x.anggota].sort((a, b) => b.total - a.total || a.name.localeCompare(b.name, 'id'));
      modal(`${x.nama} · #${x.rank}`, `<div class="small muted" style="margin-bottom:8px">${x.n} anggota · rata-rata ${f1(x.rata)} · total ${f1(x.total)} · Kuartal ${esc(qLabel(d.kuartal))}</div><div class="table-wrap"><table class="t"><thead><tr><th>#</th><th>Nama</th><th>Posisi</th>${COLS.map(([c, n]) => `<th class="num" title="${n}">${c}</th>`).join('')}<th class="num">Total</th></tr></thead><tbody>${an.map((r, i) => `<tr><td>${i + 1}</td><td><b>${esc(r.name)}</b>${r.me ? ' <span class="badge b-ok">Anda</span>' : ''}</td><td>${esc(r.posisi)}</td>${COLS.map(([c]) => `<td class="num">${f1(r[c])}</td>`).join('')}<td class="num"><b>${f1(r.total)}</b></td></tr>`).join('')}</tbody></table></div>`, { size: 'wide', footer: '<button class="btn" data-close>Tutup</button>' }); });
  };
  el.innerHTML = '<div class="skeleton">Memuat…</div>'; await load();
};
export const departemen = grupBoard('departemen');
export const tim = grupBoard('tim');
