import { state, api, esc, icon, badge, empty, can } from './core.js';
import { meta, openForm } from './directory.js';
import { AV, cardBadge, openAvail, openQueue } from './ketersediaan.js';

const AKSARA = { 'Governance & Strategy': 'ga', 'Public Relation': 'pa', 'Talent Management': 'ta', 'Social Impact': 'sa', 'Media & Creative': 'ma' }; // aksara Lampung = huruf awal nama department
const deptIc = (div) => (AKSARA[div] ? `<span class="vp-ic aksara"><img src="/img/aksara/${AKSARA[div]}-ic.webp" alt="Aksara ${esc(div)}" width="36" height="36"></span>` : `<span class="vp-ic">${icon(VP_ICON[div] || 'users')}</span>`);
const VP_ICON = { 'Governance & Strategy': 'shield', 'Talent Management': 'users', 'Social Impact': 'leaf', 'Public Relation': 'briefcase', 'Media & Creative': 'camera', Executive: 'shield', Founders: 'award' };
const by = (rows, k) => { const m = new Map(); for (const r of rows) { const key = r[k] || ''; if (!m.has(key)) m.set(key, []); m.get(key).push(r); } return m; };
const initials = (n) => n.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
const photoSrc = (u) => { if (!u) return ''; const m = u.match(/drive\.google\.com\/(?:file\/d\/|open\?id=|uc\?(?:export=\w+&)?id=)([\w-]+)/); return m ? `https://drive.google.com/thumbnail?id=${m[1]}&sz=w300` : u; };
/* 1 kotak = 1 orang: foto profil di kiri, di kanannya nama lengkap, di bawah nama jabatan */
/* kepengurusan Aksanara: kartu menampilkan label ketersediaan dan dapat dibuka semua orang */
const isAks = (r) => !!(AV.st && r.member_no && /^aksanara/i.test(r.period || ''));
const pcAttr = (r) => `${can('admin') ? `data-id="${r.id}" ` : ''}${isAks(r) ? `data-no="${esc(r.member_no)}" ` : ''}${can('admin') || isAks(r) ? 'role="button" tabindex="0"' : ''}`;
const pc = (r, cls = '') => `<div class="pcard ${cls}" ${pcAttr(r)}><div class="pav" data-ini="${esc(initials(r.name))}">${r.profile_photo ? `<img src="/uploads/${esc(r.profile_photo)}" alt="" loading="lazy">` : r.photo_url ? `<img src="${esc(photoSrc(r.photo_url))}" alt="" loading="lazy" referrerpolicy="no-referrer">` : esc(initials(r.name))}</div><div class="pinfo"><div class="pn">${esc(r.name)}</div><div class="pj">${esc(r.position)}</div>${isAks(r) ? `<div class="pav-b">${cardBadge(r.member_no)}</div>` : ''}</div>${typeTag(r)}</div>`;
const typeTag = (r) => (r.member_type ? `<span class="mtype ${r.member_type === 'Anggota Tetap' ? 't1' : 't2'}" title="${esc(r.member_type)}"></span>` : '');

async function shell(el, org, buildHead, draw, afterLoad) {
  const m = (await meta()).struktur; let all = [];
  const load = async () => { all = (await api(`/dir/struktur?all=1&org=${encodeURIComponent(org)}&status=Aktif`)).rows; await afterLoad?.(all); render(); };
  const render = () => { el.querySelector('#sv').innerHTML = all.length ? draw(all, el) : `<div class="card">${empty('Belum ada data struktur', can('admin') ? 'Tambahkan anggota dengan tombol "Tambah Anggota".' : 'Data akan tampil di sini.')}</div>`; };
  el.innerHTML = `<div class="toolbar">${buildHead(() => all)}<div class="sp"></div>${can('admin') ? '<button class="btn" id="addm">Tambah Anggota</button>' : ''}</div><div id="sv"></div>`;
  const periodSel = () => el.querySelector('#kp')?.value || '';
  el.querySelector('#addm')?.addEventListener('click', () => openForm('struktur', m, null, load, { org, status: 'Aktif', ...(org === 'Ruang Pangan' ? { period: periodSel() } : {}) }));
  const onErr = (e) => { const i = e.target; if (i?.matches?.('.pav img')) i.replaceWith(document.createTextNode(i.parentElement.dataset.ini)); };
  const onClick = async (e) => { const a = e.target.closest('.pcard[data-id],.pcard[data-no]'); if (!a) return; if (a.dataset.no) return openAvail(a.dataset.no, { id: a.dataset.id, reload: render, edit: async () => openForm('struktur', m, await api('/dir/struktur/' + a.dataset.id), load) }); const row = (await api('/dir/struktur/' + a.dataset.id)); openForm('struktur', m, row, load); };
  const onKey = (e) => { if (e.key === 'Enter' && e.target.matches?.('.pcard[data-id],.pcard[data-no]')) e.target.click(); };
  el._off?.(); el.addEventListener('error', onErr, true); el.addEventListener('click', onClick); el.addEventListener('keydown', onKey); // elemen tab dipakai ulang: lepas pendengar lama agar kartu tidak terbuka berlapis
  el._off = () => { el.removeEventListener('error', onErr, true); el.removeEventListener('click', onClick); el.removeEventListener('keydown', onKey); };
  return { load, render };
}

/* ---------------- Yayasan ---------------- */
export async function yayasan(el) {
  const draw = (rows) => {
    const pos = (...ps) => ps.flatMap((p) => rows.filter((r) => r.position === p));
    const sub = (label, list) => `<div class="ysub"><div class="ysub-h">${esc(label)}</div><div class="ysub-b">${list.map((r) => pc(r)).join('') || '<div class="muted small" style="padding:6px">–</div>'}</div></div>`;
    const lead = (list) => list.map((r) => pc(r, 'lead')).join('');
    const col = (title, head, rest, extra = '') => `<div class="ycol"><div class="ycol-h">${esc(title)}</div>${lead(head)}${rest.map((r) => pc(r)).join('')}${extra}</div>`;
    return `<div class="card ybox"><div class="yinner"><div class="ytitle"><h3 style="font-size:18px;margin-bottom:4px">Yayasan Harmoni Dampak Lestari Indonesia</h3><p class="muted small" style="margin:0 0 18px">Struktur sebagai pedoman organisasi</p></div>
      <div class="yrow3">
        <div class="ycard"><div class="ycard-h">Pembina</div><div class="ycard-b">${lead(pos('Ketua Pembina'))}${sub('Anggota Pembina', pos('Anggota Pembina'))}</div></div>
        <div class="ycard"><div class="ycard-h">Pengawas</div><div class="ycard-b">${lead(pos('Ketua Pengawas'))}${sub('Anggota Pengawas', pos('Anggota Pengawas'))}</div></div>
        <div class="ycard peng"><div class="ycard-h">Pengurus</div><div class="ypc">
          ${col('Sekretaris', pos('Sekretaris'), pos('Wakil Sekretaris'))}
          ${col('Ketua Pengurus', pos('Ketua Pengurus'), pos('Wakil Ketua Pengurus'), sub('Anggota Pengurus', pos('Anggota Pengurus')))}
          ${col('Bendahara', pos('Bendahara'), pos('Wakil Bendahara'))}</div></div>
      </div>
      <div class="yunits"><div class="yunit"><img src="/logo.png" alt="" width="34" height="34"> Ruang Pangan</div><div class="yunit"><span class="q">?</span> Unit Komunitas Lain</div></div>
      <div class="ylegend"><span><i class="mtype t1"></i> Anggota Tetap (diperbarui 5 tahun)</span><span><i class="mtype t2"></i> Anggota Luar Biasa (diperbarui 1 tahun sekali)</span></div></div></div>`;
  };
  const ctl = await shell(el, 'Yayasan', () => '', draw); await ctl.load();
}

/* ---------------- Ruang Pangan ---------------- */
/* Daftar kepengurusan Ruang Pangan (urut dari yang pertama hingga yang berjalan). Data anggota dikaitkan lewat kolom "Kepengurusan / periode" yang diawali nama ini, mis. "Aksanara 2026/2027". */
export const KEPENGURUSAN = ['Perdana', 'Bhavana', 'Naladhipa', 'Mahavira', 'Ghamakarta', 'Saivara', 'Aksanara'];
export async function ruangPangan(el) {
  const draw = (rows) => {
    const per = el.querySelector('#kp')?.value; const list = rows.filter((r) => (r.period || '').toLowerCase().startsWith((per || '').toLowerCase()));
    if (!list.length) return `<div class="card">${empty(`Belum ada data kepengurusan ${per}`, can('admin') ? `Klik "Tambah Anggota" lalu isi kolom Kepengurusan / periode dengan "${per}" (mis. ${per} 2025/2026).` : 'Data akan tampil di sini.')}</div>`;
    const perLabel = list.find((r) => r.position === 'President')?.period || list[0].period || per;
    const pres = list.find((r) => r.position === 'President'); const vps = list.filter((r) => r.position === 'Vice President');
    const divs = [...by(list.filter((r) => r.position !== 'President'), 'division').keys()].filter(Boolean).filter((d) => d !== 'Founders');
    const DEPT_ORDER = ['Governance & Strategy', 'Social Impact', 'Public Relation', 'Media & Creative', 'Talent Management']; // urutan seragam kiri → kanan untuk semua kepengurusan
    const order = [...vps.map((v) => v.division), ...divs.filter((d) => !vps.some((v) => v.division === d))].filter((d) => d !== 'Executive').sort((a, b) => (DEPT_ORDER.indexOf(a) + 1 || 99) - (DEPT_ORDER.indexOf(b) + 1 || 99));
    const EXEC_ORDER = ['General Secretary 1', 'Vice President Internal', 'General Treasurer 1', 'General Secretary 2', 'Vice President External', 'General Treasurer 2', 'General Secretary', 'General Treasurer'];
    const EXEC_ORDER2 = ['General Secretary 1', 'Vice President Internal', 'Vice President', 'General Treasurer 1', 'General Secretary 2', 'Vice President External', 'General Treasurer 2', 'General Secretary', 'General Treasurer']; // 3 kolom: baris 1 = GS I · VP Internal · GT I; baris 2 = GS II · VP External · GT II
    const exec = list.filter((r) => r.division === 'Executive').sort((a, b) => (EXEC_ORDER2.indexOf(a.position) + 1 || 99) - (EXEC_ORDER2.indexOf(b.position) + 1 || 99)); // Perdana–Saivara: Executive satu baris di bawah President
    const HEAD = ['Vice President', 'Department Head', 'Vice Department Head', 'Koordinator']; // Aksanara: Vice President; Perdana: Koordinator; Perdana–Saivara: Department Head
    const founders = list.filter((r) => r.division === 'Founders'); // Perdana: Founder dan Co Founder menggantikan President
    const dept = (div) => { const vp = vps.find((v) => v.division === div) || list.find((r) => r.division === div && ['Department Head', 'Koordinator'].includes(r.position)); const vice = list.find((r) => r.division === div && r.position === 'Vice Department Head'); const inDiv = list.filter((r) => r.division === div && !HEAD.includes(r.position));
      const teams = [...by(inDiv, 'team').entries()]; const n = Math.max(1, teams.length);
      return `<div class="dept" style="--n:${n}"><div class="dept-h">${deptIc(div)}<span>${esc(div)}</span></div><div class="dept-vp">${vp ? pc(vp, 'lead') : ''}${vice ? pc(vice, 'lead') : ''}</div>
        <div class="dept-teams">${teams.map(([team, mem], i) => { const lead = mem.filter((r) => r.position === 'Team Leader'); const rest = mem.filter((r) => r.position !== 'Team Leader');
          return `<div class="team">${team ? `<div class="team-h"><span class="tn">${i + 1}</span><b>${esc(team)}</b></div>` : ''}<div class="tlist">${lead.map((l) => pc(l, 'lead')).join('')}${rest.map((r) => pc(r)).join('')}</div></div>`; }).join('')}</div></div>`; };
    return `<div class="card rbox"><div class="rinner"><div class="rhead"><div class="rtitle"><h3>Struktur Organisasi Ruang Pangan</h3><div class="rper">${esc(perLabel)}</div></div>
      ${pres || !founders.length ? `<div class="pres">${pres ? pc(pres, 'lead big') : '<span class="muted">–</span>'}</div>` : ''}</div>
      ${founders.length ? `<div class="rexec rfounders"><div class="dept-h">${deptIc('Founders')}<span>Founders</span></div><div class="rexec-b">${founders.map((r) => pc(r, 'lead')).join('')}</div></div>` : ''}
      ${exec.length ? `<div class="rexec rexec-wide"><div class="dept-h">${deptIc('Executive')}<span>Executive</span></div><div class="rexec-b" style="--c:${exec.length === 4 ? 2 : Math.min(3, exec.length)}">${exec.map((r) => pc(r, 'lead')).reduce((a, c, i) => a + (exec.length === 5 && i === 4 ? '<div class="rexec-ph" aria-hidden="true"></div>' : '') + c, '')}</div></div>` : ''}
      <div class="rgrid">${order.map(dept).join('')}</div></div></div>`;
  };
  const fillPeriods = async (rows) => { // periode di data yang tidak diawali nama kepengurusan mana pun tetap bisa dipilih
    const sel = el.querySelector('#kp'); const cur = sel.value; const extra = [...new Set(rows.map((r) => r.period).filter(Boolean))].filter((p) => !KEPENGURUSAN.some((k) => p.toLowerCase().startsWith(k.toLowerCase())));
    sel.innerHTML = [...KEPENGURUSAN, ...extra].map((k) => `<option value="${esc(k)}">${esc(k)}</option>`).join(''); sel.value = cur && [...sel.options].some((o) => o.value === cur) ? cur : KEPENGURUSAN[KEPENGURUSAN.length - 1];
    if (!AV.st) await AV.load().catch(() => {}); // label ketersediaan Aksanara
  };
  const ctl = await shell(el, 'Ruang Pangan', () => `<div><label class="f">Kepengurusan</label><select class="in" id="kp">${KEPENGURUSAN.map((k, i) => `<option value="${k}"${i === KEPENGURUSAN.length - 1 ? ' selected' : ''}>${k}</option>`).join('')}</select></div>`, draw, fillPeriods);
  el.querySelector('#kp').onchange = () => ctl.render(); await ctl.load();
  if (AV.st?.can_decide) { el.querySelector('.toolbar .sp').insertAdjacentHTML('afterend', `<button class="btn ghost" id="avq">Pengajuan Ketersediaan${AV.st.pending ? ` (${AV.st.pending})` : ''}</button>`); el.querySelector('#avq').onclick = () => openQueue(async () => { await ctl.load(); }); }
}
