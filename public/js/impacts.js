import { api, esc, icon, modal, empty } from './core.js';

/* Papan IMPACTS: peringkat poin keaktifan anggota Ruang Pangan (Aksanara) per kuartal. Desain HP dulu: kartu pada layar sempit, tabel pada layar lebar. */
const COLS = [['I', 'Innovative'], ['M', 'Memory'], ['P', 'Passionate'], ['A', 'Active'], ['C', 'Collaborative'], ['T', 'Thriving'], ['S', 'Social Oriented']];
const f1 = (n) => String(Math.round(n * 10) / 10).replace('.', ',');
const qLabel = (id) => id.replace('-', ' ');

function locked(el, g) { // profil belum 100%: papan tampil buram dan tidak bisa dibuka
  const fake = Array.from({ length: 10 }, (_, i) => `<div class="imp-card al-fake"><span class="imp-rank">${i + 1}</span><div class="imp-who"><b>Nama Anggota ${i + 1}</b><span class="small muted">TM · Department</span></div><b class="imp-total">000</b></div>`).join('');
  el.innerHTML = `<div class="pagehead"><div><h2>Papan IMPACTS</h2><p>Peringkat keaktifan anggota Ruang Pangan berdasarkan nilai-nilai IMPACTS.</p></div></div>
    <div class="al-lock"><div class="al-blur" aria-hidden="true"><div class="imp-cards">${fake}</div></div>
      <div class="al-gate"><div class="al-gate-card" role="alert"><div class="al-gate-ic">${icon('shield')}</div><h3>Papan IMPACTS terkunci</h3><p>Papan ini terbuka setelah profil Anda <b>lengkap 100%</b>.${g.kosong ? ` Masih ada <b>${g.kosong}</b> isian wajib yang belum terisi.` : ''}</p>
        ${g.contoh?.length ? `<ul class="al-gate-list">${g.contoh.map((x) => `<li>${esc(x)}</li>`).join('')}${g.kosong > g.contoh.length ? `<li class="muted">dan ${g.kosong - g.contoh.length} lainnya…</li>` : ''}</ul>` : ''}
        <a class="btn" href="#/profile">${icon('user')} Lengkapi Profil Sekarang</a></div></div></div>`;
}

export default async function (el) {
  el.innerHTML = '<div class="pagehead"><div><h2>Papan IMPACTS</h2></div></div><div class="skeleton">Memuat dampak…</div>';
  const g = await api('/impacts/akses'); if (g.locked) return locked(el, g);
  const st = { q: '', dept: '', kuartal: '', sort: 'total', dir: -1 }; let data = null;
  el.innerHTML = `<div class="pagehead"><div><h2>Papan IMPACTS</h2><p>Peringkat poin keaktifan anggota Ruang Pangan berdasarkan nilai <b>I</b>nnovative · <b>M</b>emory · <b>P</b>assionate · <b>A</b>ctive · <b>C</b>ollaborative · <b>T</b>hriving · <b>S</b>ocial Oriented. Poin bertambah otomatis setiap ada laporan kegiatan.</p></div></div>
    <div id="imp-me"></div>
    <div class="toolbar imp-tools"><div class="search">${icon('search')}<input class="in" id="imp-q" placeholder="Cari nama…" aria-label="Cari nama"></div>
      <div><select class="in" id="imp-d" aria-label="Departemen"></select></div><div><select class="in" id="imp-k" aria-label="Kuartal"></select></div>
      <div><select class="in" id="imp-s" aria-label="Urutkan"><option value="total">Urutkan: Total</option>${COLS.map(([c, n]) => `<option value="${c}">Urutkan: ${n}</option>`).join('')}</select></div></div>
    <div id="imp-body"><div class="skeleton">Memuat dampak…</div></div>
    <p class="small muted" style="margin-top:10px">Kolom bertanda – (Innovative, Memory, Thriving) belum dihitung karena datanya belum tersedia di Rangkulan. Peringkat mengikuti Total; poin yang sama berbagi peringkat.</p>`;
  const $ = (s) => el.querySelector(s);
  const cell = (r, c) => (data.belum_tersedia.includes(c) ? '<span class="muted" title="Belum tersedia">–</span>' : f1(r[c]));
  const draw = () => {
    const rows = data.rows.filter((r) => (!st.dept || r.departemen === st.dept) && (!st.q || r.name.toLowerCase().includes(st.q.toLowerCase())))
      .sort((a, b) => st.dir * ((st.sort === 'total' ? a.total - b.total : a[st.sort] - b[st.sort]) || 0) || a.rank - b.rank);
    if (!rows.length) { $('#imp-body').innerHTML = `<div class="card">${empty('Tidak ditemukan', 'Coba ubah kata kunci atau filter.')}</div>`; return; }
    const rk = (r) => `<span class="imp-rank r${r.rank <= 3 ? r.rank : ''}">${r.rank}</span>`;
    $('#imp-body').innerHTML = `<div class="imp-cards">${rows.map((r, i) => `<div class="imp-card${r.me ? ' me' : ''}" data-i="${data.rows.indexOf(r)}" tabindex="0" role="button">${rk(r)}<div class="imp-who"><b>${esc(r.name)}</b><span class="small muted">${esc(r.posisi)}${r.departemen ? ' · ' + esc(r.departemen) : ''}</span></div><b class="imp-total">${f1(r.total)}</b>
        <div class="imp-mini">${COLS.map(([c]) => `<span><i>${c}</i>${cell(r, c)}</span>`).join('')}</div></div>`).join('')}</div>
      <div class="card flush imp-tbl"><div class="table-wrap"><table class="t"><thead><tr><th>Peringkat</th><th>Nama</th><th>Posisi</th>${COLS.map(([c, n]) => `<th class="num imp-h" data-s="${c}" title="${n}">${c}</th>`).join('')}<th class="num imp-h" data-s="total">Total</th></tr></thead><tbody>${rows.map((r) => `<tr class="${r.me ? 'me' : ''}" data-i="${data.rows.indexOf(r)}" style="cursor:pointer"><td>${rk(r)}</td><td><b>${esc(r.name)}</b>${r.departemen ? `<div class="small muted">${esc(r.departemen)}</div>` : ''}</td><td>${esc(r.posisi)}</td>${COLS.map(([c]) => `<td class="num">${cell(r, c)}</td>`).join('')}<td class="num"><b>${f1(r.total)}</b></td></tr>`).join('')}</tbody></table></div></div>`;
  };
  const drawMe = () => { const m = data.me; $('#imp-me').innerHTML = m ? `<div class="imp-meCard"><div><div class="small">Peringkat Anda · ${esc(qLabel(data.kuartal))}</div><div class="imp-meRank">#${m.rank}</div></div><div style="text-align:right"><div class="small">Total poin</div><div class="imp-meRank">${f1(m.total)}</div></div></div>` : ''; };
  const load = async () => {
    $('#imp-body').innerHTML = '<div class="skeleton">Memuat dampak…</div>';
    try { data = await api('/impacts' + (st.kuartal ? '?kuartal=' + st.kuartal : '')); } catch (e) { $('#imp-body').innerHTML = `<div class="card empty"><b>Gagal memuat</b>${esc(e.message)}</div>`; return; }
    st.kuartal = data.kuartal; $('#imp-k').innerHTML = data.kuartal_list.map((k) => `<option value="${k}" ${k === st.kuartal ? 'selected' : ''}>Kuartal ${esc(qLabel(k))}</option>`).join('');
    $('#imp-d').innerHTML = `<option value="">Semua departemen</option>${data.departemen.map((d) => `<option ${d === st.dept ? 'selected' : ''}>${esc(d)}</option>`).join('')}`;
    drawMe(); draw();
  };
  $('#imp-q').oninput = (e) => { st.q = e.target.value.trim(); if (data) draw(); };
  $('#imp-d').onchange = (e) => { st.dept = e.target.value; draw(); };
  $('#imp-k').onchange = (e) => { st.kuartal = e.target.value; load(); };
  $('#imp-s').onchange = (e) => { st.sort = e.target.value; st.dir = -1; draw(); };
  const detail = (r) => {
    const by = {}; for (const x of r.rincian) (by[x.aspek] ||= []).push(x);
    modal(`${r.name} · #${r.rank}`, `<div class="small muted" style="margin-bottom:8px">${esc(r.posisi)}${r.departemen ? ' · ' + esc(r.departemen) : ''} · Kuartal ${esc(qLabel(data.kuartal))}</div>
      <div class="imp-mini" style="margin-bottom:12px">${COLS.map(([c, n]) => `<span title="${n}"><i>${c}</i>${cell(r, c)}</span>`).join('')}</div>
      ${Object.keys(by).length ? COLS.filter(([c]) => by[c]).map(([c, n]) => `<div style="margin-bottom:10px"><b>${n}</b><div class="small">${by[c].map((x) => `<div style="display:flex;justify-content:space-between;gap:10px;padding:3px 0;border-bottom:1px solid var(--border)"><span>${esc(x.label)} <span class="muted">(${f1(x.jumlah)} × ${f1(x.poin)})</span></span><b>${f1(x.subtotal)}</b></div>`).join('')}</div></div>`).join('') : '<p class="muted">Belum ada poin pada kuartal ini.</p>'}
      <div style="display:flex;justify-content:space-between;font-size:16px;margin-top:6px"><b>Total</b><b>${f1(r.total)}</b></div>`, { size: 'sm' });
  };
  el.addEventListener('click', (e) => {
    const h = e.target.closest('.imp-h'); if (h) { const s = h.dataset.s; if (st.sort === s) st.dir = -st.dir; else { st.sort = s; st.dir = -1; } $('#imp-s').value = s; draw(); return; }
    const t = e.target.closest('[data-i]'); if (t) detail(data.rows[+t.dataset.i]);
  });
  el.addEventListener('keydown', (e) => { if (e.key === 'Enter') { const t = e.target.closest('.imp-card[data-i]'); if (t) detail(data.rows[+t.dataset.i]); } });
  load();
}
