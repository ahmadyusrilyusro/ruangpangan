import { state, api, esc, icon, badge, empty, can } from './core.js';
import { meta, openForm } from './directory.js';

const VP_ICON = { 'Governance & Strategy': 'shield', 'Talent Management': 'users', 'Social Impact': 'leaf', 'Public Relation': 'briefcase', 'Media and Creative': 'camera' };
const by = (rows, k) => { const m = new Map(); for (const r of rows) { const key = r[k] || ''; if (!m.has(key)) m.set(key, []); m.get(key).push(r); } return m; };
const initials = (n) => n.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
const photoSrc = (u) => { if (!u) return ''; const m = u.match(/drive\.google\.com\/(?:file\/d\/|open\?id=|uc\?(?:export=\w+&)?id=)([\w-]+)/); return m ? `https://drive.google.com/thumbnail?id=${m[1]}&sz=w300` : u; };
/* 1 kotak = 1 orang: foto profil di kiri, di kanannya nama lengkap, di bawah nama jabatan */
const pc = (r, cls = '') => `<div class="pcard ${cls}" ${can('admin') ? `data-id="${r.id}" role="button" tabindex="0"` : ''}><div class="pav" data-ini="${esc(initials(r.name))}">${r.photo_url ? `<img src="${esc(photoSrc(r.photo_url))}" alt="" loading="lazy" referrerpolicy="no-referrer">` : esc(initials(r.name))}</div><div class="pinfo"><div class="pn">${esc(r.name)}</div><div class="pj">${esc(r.position)}</div></div>${typeTag(r)}</div>`;
const typeTag = (r) => (r.member_type ? `<span class="mtype ${r.member_type === 'Anggota Tetap' ? 't1' : 't2'}" title="${esc(r.member_type)}"></span>` : '');

async function shell(el, org, buildHead, draw, afterLoad) {
  const m = (await meta()).struktur; let all = [];
  const load = async () => { all = (await api(`/dir/struktur?all=1&org=${encodeURIComponent(org)}&status=Aktif`)).rows; afterLoad?.(all); render(); };
  const render = () => { el.querySelector('#sv').innerHTML = all.length ? draw(all, el) : `<div class="card">${empty('Belum ada data struktur', can('admin') ? 'Tambahkan anggota dengan tombol "Tambah Anggota".' : 'Data akan tampil di sini.')}</div>`; };
  el.innerHTML = `<div class="toolbar">${buildHead(() => all)}<div class="sp"></div>${can('admin') ? '<button class="btn" id="addm">Tambah Anggota</button>' : ''}</div><div id="sv"></div>`;
  const periodSel = () => el.querySelector('#kp')?.value || '';
  el.querySelector('#addm')?.addEventListener('click', () => openForm('struktur', m, null, load, { org, status: 'Aktif', ...(org === 'Ruang Pangan' ? { period: periodSel() } : {}) }));
  el.addEventListener('error', (e) => { const i = e.target; if (i?.matches?.('.pav img')) i.replaceWith(document.createTextNode(i.parentElement.dataset.ini)); }, true);
  el.addEventListener('click', async (e) => { const a = e.target.closest('.pcard[data-id]'); if (!a) return; const row = (await api('/dir/struktur/' + a.dataset.id)); openForm('struktur', m, row, load); });
  el.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches?.('.pcard[data-id]')) e.target.click(); });
  return { load, render };
}

/* ---------------- Yayasan ---------------- */
export async function yayasan(el) {
  const draw = (rows) => {
    const g = by(rows, 'position'); const grp = (title, names, cls = '') => `<div class="ygroup ${cls}"><div class="yhead">${esc(title)}</div><div class="ylist">${(g.get(title) || []).map((r) => pc(r)).join('') || '<div class="muted small" style="padding:8px">–</div>'}</div></div>`;
    return `<div class="card ybox"><h3 style="text-align:center;font-size:18px;margin-bottom:4px">Yayasan Harmoni Dampak Lestari Indonesia</h3><p class="muted small" style="text-align:center;margin:0 0 18px">Struktur sebagai pedoman organisasi</p>
      <div class="yframe"><div class="yrow r2">${grp('Ketua Pembina', null)}${grp('Ketua Pengawas', null)}</div><div class="yline"></div>
        <div class="yrow r3">${grp('Sekretaris', null)}${grp('Ketua Pengurus', null, 'ypri')}${grp('Bendahara', null)}</div></div>
      <div class="yunits"><div class="yunit">Board of Committee</div><div class="yunit">Board of Committee</div><div class="yunit"><img src="/logo.png" alt="" width="34" height="34"> Ruang Pangan</div><div class="yunit"><span class="q">?</span> Unit Komunitas Lain</div></div>
      <div class="ylegend"><span><i class="mtype t1"></i> Anggota Tetap (diperbarui 5 tahun)</span><span><i class="mtype t2"></i> Anggota Luar Biasa (diperbarui 1 tahun sekali)</span></div></div>`;
  };
  const ctl = await shell(el, 'Yayasan', () => '', draw); await ctl.load();
}

/* ---------------- Ruang Pangan ---------------- */
export async function ruangPangan(el) {
  const draw = (rows) => {
    const per = el.querySelector('#kp')?.value; const list = rows.filter((r) => (r.period || '') === per);
    const pres = list.find((r) => r.position === 'President'); const vps = list.filter((r) => r.position === 'Vice President');
    const divs = [...by(list.filter((r) => r.position !== 'President'), 'division').keys()].filter(Boolean);
    const order = [...vps.map((v) => v.division), ...divs.filter((d) => !vps.some((v) => v.division === d))];
    const dept = (div) => { const vp = vps.find((v) => v.division === div); const inDiv = list.filter((r) => r.division === div && r.position !== 'Vice President');
      const teams = [...by(inDiv, 'team').entries()]; const n = Math.max(1, teams.length);
      return `<div class="dept" style="--n:${n}"><div class="dept-h"><span class="vp-ic">${icon(VP_ICON[div] || 'users')}</span><span>${esc(div)}</span></div><div class="dept-vp">${vp ? pc(vp, 'lead') : ''}</div>
        <div class="dept-teams">${teams.map(([team, mem], i) => { const lead = mem.filter((r) => r.position === 'Team Leader'); const rest = mem.filter((r) => r.position !== 'Team Leader');
          return `<div class="team"><div class="team-h"><span class="tn">${i + 1}</span><b>${esc(team || 'Tanpa tim')}</b></div><div class="tlist">${lead.map((l) => pc(l, 'lead')).join('')}${rest.map((r) => pc(r)).join('')}</div></div>`; }).join('')}</div></div>`; };
    return `<div class="card rbox"><div class="rinner"><div class="rhead"><div class="rtitle"><h3>Struktur Organisasi Ruang Pangan</h3><div class="rper">${esc(per)}</div></div>
      <div class="pres">${pres ? pc(pres, 'lead big') : '<span class="muted">–</span>'}</div></div>
      <div class="rgrid">${order.map(dept).join('')}</div></div></div>`;
  };
  const fillPeriods = (rows) => { const sel = el.querySelector('#kp'); const cur = sel.value; const ps = [...new Set(rows.map((r) => r.period).filter(Boolean))].sort().reverse(); sel.innerHTML = ps.map((p) => `<option value="${esc(p)}">${esc(p)}</option>`).join(''); if (ps.includes(cur)) sel.value = cur; };
  const ctl = await shell(el, 'Ruang Pangan', () => `<div><label class="f">Kepengurusan</label><select class="in" id="kp"></select></div>`, draw, fillPeriods);
  el.querySelector('#kp').onchange = () => ctl.render(); await ctl.load();
}
