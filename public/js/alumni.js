import { api, esc, icon, modal, empty, photoUrl } from './core.js';

/* Direktori Alumni: 1 anggota = 1 kartu (ukuran sama dengan kartu Struktur Organisasi), urut nomor anggota.
   Filter: kotak pencarian, Kepengurusan Bergabung, dan Label. Klik kartu untuk melihat kartu alumni (detail). */
const initials = (n) => n.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
const tag = (s, text) => `<span class="badge ${s === 'Aktif' ? 'b-ok' : s === 'Gagal' ? 'b-fail' : 'b-gray'} al-tag">${esc(text || s)}</span>`;
const desc = () => `Seluruh anggota Ruang Pangan berdasarkan nomor anggota. Berlabel <b>Aktif</b> bila tercantum di struktur Ruang Pangan Aksanara; selebihnya (termasuk yang hanya di struktur Yayasan) berlabel <b>Alumni</b>.`;
const card = (r) => `<div class="pcard al-card${r.in_memoriam ? ' al-mem' : ''}" data-no="${esc(r.member_no)}" role="button" tabindex="0" aria-label="Lihat kartu keanggotaan ${esc(r.name)}">${r.in_memoriam ? '<img class="al-ribbon" src="/img/pita-hitam.png" alt="Pita hitam: telah berpulang" title="Turut berduka cita" width="24" height="29">' : ''}<div class="pav">${r.photo ? `<img src="${photoUrl(r.photo)}" alt="" loading="lazy">` : esc(initials(r.name))}</div>
  <div class="pinfo"><div class="pn">${esc(r.name)}</div><div class="pj">${esc(r.member_no)}</div></div>${tag(r.status)}</div>`;

function waLink(no) { const d = String(no).replace(/\D/g, ''); return d ? `https://wa.me/${d}` : ''; }
const contact = (ic, label, val, href) => `<div class="alc-row"><span class="alc-ic">${ic}</span><span class="alc-l">${esc(label)}</span>${val ? (href ? `<a class="alc-v" href="${esc(href)}" target="_blank" rel="noopener noreferrer">${esc(val)}</a>` : `<span class="alc-v">${esc(val)}</span>`) : '<span class="alc-v muted">–</span>'}</div>`;

async function openCard(no) {
  const d = await api('/alumni/' + encodeURIComponent(no)); const k = d.kontak; const v = (x) => (x ? esc(x) : '<span class="muted">–</span>'); const list = (a) => (a && a.length ? `<ul class="alc-list">${a.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : '<span class="muted">–</span>');
  modal('Kartu Keanggotaan Ruang Pangan', `<div class="alc"><div class="alc-top${d.in_memoriam ? ' alc-mem' : ''}">${d.in_memoriam ? '<img class="alc-ribbon" src="/img/pita-hitam.png" alt="Pita hitam: telah berpulang" title="Turut berduka cita" width="44" height="53">' : ''}<div class="alc-photo">${d.photo ? `<img src="${photoUrl(d.photo)}" alt="Foto ${esc(d.name)}">` : `<span>${esc(initials(d.name))}</span>`}</div>
      <div class="alc-id"><div class="alc-name">${esc(d.name)}</div><div class="alc-no">${esc(d.member_no)}</div>${tag(d.status, d.keterangan)}</div></div>
    <dl class="alc-kv"><dt>Nomor ID RP</dt><dd>${esc(d.member_no)}</dd><dt>Kepengurusan Awal Bergabung</dt><dd>${v(d.angkatan)}</dd><dt>Peran Ruang Pangan Terakhir</dt><dd>${v(d.peran_rp)}</dd>
      <dt>Riwayat Pendidikan</dt><dd>${list(d.pendidikan)}</dd><dt>Riwayat Pencapaian</dt><dd>${list(d.pencapaian)}</dd><dt>Riwayat Pekerjaan</dt><dd>${list(d.pekerjaan)}</dd></dl>
    <div class="alc-h">Kontak</div>${contact(icon('mail'), 'Email', k.email, k.email ? 'mailto:' + k.email : '')}${contact(icon('linkedin'), 'LinkedIn', k.linkedin ? k.linkedin.replace(/^https?:\/\/(www\.)?/, '') : '', /^https:\/\//.test(k.linkedin) ? k.linkedin : '')}
    ${contact(icon('instagram'), 'Instagram', k.instagram ? '@' + k.instagram : '', k.instagram ? 'https://www.instagram.com/' + encodeURIComponent(k.instagram) : '')}${contact('<img src="/img/whatsapp.png" alt="" width="20" height="20">', 'No WhatsApp', k.whatsapp, waLink(k.whatsapp))}
    ${d.motivasi ? `<p class="alc-quote">“${esc(d.motivasi)}”</p>` : ''}
    ${d.profil_terisi ? '' : '<p class="small muted" style="margin:14px 0 0">Anggota ini belum melengkapi profil di Rangkulan, sehingga detail belum tersedia.</p>'}</div>`, { footer: '<button class="btn" data-close>Tutup</button>' });
}

/* pengguna yang profilnya belum 100%: direktori tampil buram (tanpa data asli), tidak bisa diklik, tetap bisa di-scroll */
function locked(el, g) {
  const fake = Array.from({ length: 48 }, (_, i) => `<div class="pcard al-card al-fake"><div class="pav">RP</div><div class="pinfo"><div class="pn">Nama Anggota ${i + 1}</div><div class="pj">HDLRP0000</div></div><span class="badge b-gray al-tag">Alumni</span></div>`).join('');
  el.innerHTML = `<div class="pagehead"><div><h2>Direktori Alumni</h2><p>Seluruh anggota Ruang Pangan berdasarkan nomor anggota.</p></div></div>
    <div class="al-lock"><div class="al-blur" aria-hidden="true"><div class="toolbar"><div class="search">${icon('search')}<input class="in" placeholder="Cari nama atau nomor anggota…" tabindex="-1" disabled></div><div><label class="f">Kepengurusan Bergabung</label><select class="in" tabindex="-1" disabled><option>Semua</option></select></div></div><div class="al-grid">${fake}</div></div>
      <div class="al-gate"><div class="al-gate-card" role="alert"><div class="al-gate-ic">${icon('shield')}</div><h3>Direktori Alumni terkunci</h3><p>Direktori ini terbuka setelah profil Anda <b>lengkap 100%</b>.${g.kosong ? ` Masih ada <b>${g.kosong}</b> isian wajib yang belum terisi.` : ''}</p>
        ${g.contoh?.length ? `<ul class="al-gate-list">${g.contoh.map((x) => `<li>${esc(x)}</li>`).join('')}${g.kosong > g.contoh.length ? `<li class="muted">dan ${g.kosong - g.contoh.length} lainnya…</li>` : ''}</ul>` : ''}
        <a class="btn" href="#/profile">${icon('user')} Lengkapi Profil Sekarang</a></div></div></div>`;
}

export default async function (el) {
  el.innerHTML = '<div class="pagehead"><div><h2>Direktori Alumni</h2></div></div><div class="skeleton">Memuat dampak…</div>';
  const g = await api('/alumni/akses'); if (g.locked) return locked(el, g);
  const data = await api('/alumni'); const st = { q: '', angkatan: '', label: '' };
  el.innerHTML = `<div class="pagehead"><div><h2>Direktori Alumni</h2><p>${desc()}</p></div></div>
    <div class="toolbar"><div class="search" style="min-width:280px">${icon('search')}<input class="in" id="al-q" placeholder="Cari nama atau nomor anggota…" autocomplete="off"></div>
      <div><label class="f">Kepengurusan Bergabung</label><select class="in" id="al-a"><option value="">Semua</option>${data.angkatan.map((a) => `<option value="${esc(a)}">${esc(a)}</option>`).join('')}</select></div>
      <div><label class="f">Label</label><select class="in" id="al-l"><option value="">Semua</option>${['Aktif', 'Alumni', 'Gagal'].map((l) => `<option value="${l}">${l}</option>`).join('')}</select></div><div class="sp"></div><div class="small muted" id="al-n"></div></div>
    <div class="al-grid" id="al-g"></div>`;
  const grid = el.querySelector('#al-g');
  const draw = () => {
    const q = st.q.toLowerCase(); const rows = data.rows.filter((r) => (!st.angkatan || r.angkatan === st.angkatan) && (!st.label || r.status === st.label) && (!q || `${r.name} ${r.member_no}`.toLowerCase().includes(q)));
    grid.innerHTML = rows.length ? rows.map(card).join('') : `<div class="card" style="grid-column:1/-1">${empty('Tidak ditemukan', 'Coba ubah kata kunci atau filter.')}</div>`;
    el.querySelector('#al-n').textContent = `${rows.length} dari ${data.total} anggota · ${data.aktif} aktif`;
  };
  el.querySelector('#al-q').oninput = (e) => { st.q = e.target.value; draw(); }; el.querySelector('#al-a').onchange = (e) => { st.angkatan = e.target.value; draw(); }; el.querySelector('#al-l').onchange = (e) => { st.label = e.target.value; draw(); };
  const open = (t) => { const c = t.closest('[data-no]'); if (c) openCard(c.dataset.no).catch(() => {}); };
  grid.addEventListener('click', (e) => open(e.target)); grid.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(e.target); } });
  draw();
}
