import { api, esc, field, modal, toast, busy, empty, opts } from './core.js';

/* Penilaian Innovative (perspective I): diisi per kuartal oleh atasan. Nilai langsung angka Fibonacci per variabel + satu catatan di akhir. */
export default async function (el) {
  el.innerHTML = '<div class="skeleton">Memuat…</div>'; let kuartal = '';
  const load = async () => {
    let d; try { d = await api('/impacts/penilaian' + (kuartal ? '?kuartal=' + kuartal : '')); } catch (e) { el.innerHTML = `<div class="card empty"><b>Gagal memuat</b>${esc(e.message)}</div>`; return; }
    kuartal = d.kuartal;
    if (!d.can_assess) { el.innerHTML = `<div class="card">${empty('Anda tidak memiliki tugas penilaian', 'Penilaian Innovative diisi per kuartal: Vice President (departemennya) dan President menilai Team Member dan Team Leader; perwakilan Yayasan menilai Vice President dan President.')}</div>`; return; }
    const done = d.rows.filter((x) => x.dinilai).length; const total = (x) => d.vars.reduce((s, v) => s + (x.nilai?.[v.key] ?? 0), 0);
    el.innerHTML = `<div class="toolbar"><div><b>Penilaian Innovative</b><div class="small muted">Peran Anda: ${esc(d.peran || '–')}. Nilai ${esc(d.vars.map((v) => v.label).join(', '))}. Belum dinilai dihitung ${d.default} per variabel.</div></div><div class="sp"></div>
      <div><select class="in" id="pk" aria-label="Kuartal">${d.kuartal_list.map((k) => `<option value="${k}" ${k === kuartal ? 'selected' : ''}>Kuartal ${esc(k.replace('-', ' '))}</option>`).join('')}</select></div></div>
      <div class="small muted" style="margin-bottom:10px">${done} dari ${d.rows.length} anggota sudah dinilai.</div>
      <div class="card flush"><div class="table-wrap"><table class="t"><thead><tr><th>Nama</th><th>Posisi</th><th>Status</th><th class="num">Nilai</th><th></th></tr></thead><tbody>${d.rows.map((x, i) => `<tr><td><b>${esc(x.name)}</b></td><td>${esc(x.position)}${x.division ? `<div class="small muted">${esc(x.division)}${x.team ? ' · ' + esc(x.team) : ''}</div>` : ''}</td>
        <td>${x.dinilai ? `<span class="badge b-ok">Dinilai</span><div class="small muted">oleh ${esc(x.penilai)}</div>` : '<span class="badge b-gray">Belum dinilai</span>'}</td><td class="num">${x.dinilai ? total(x) : '–'}</td>
        <td>${x.bisa_ubah ? `<button class="btn ${x.dinilai ? 'ghost' : ''}" data-i="${i}">${x.dinilai ? 'Ubah' : 'Nilai'}</button>` : '<span class="small muted">Terkunci</span>'}</td></tr>`).join('')}</tbody></table></div></div>`;
    el.querySelector('#pk').onchange = (e) => { kuartal = e.target.value; load(); };
    el.querySelector('tbody').onclick = (e) => { const b = e.target.closest('[data-i]'); if (b) form(d, d.rows[+b.dataset.i]); };
  };
  const form = (d, x) => {
    const m = modal(`Penilaian · ${x.name}`, `<div class="alert err" id="pe" hidden></div><div class="small muted" style="margin-bottom:8px">${esc(x.position)}${x.division ? ' · ' + esc(x.division) : ''} · Kuartal ${esc(kuartal.replace('-', ' '))}</div>
      <div class="fgrid">${d.vars.map((v) => field(v.label, `<select class="in" data-v="${v.key}">${opts(d.skala.map((n) => [n, String(n)]), x.nilai?.[v.key] ?? d.default)}</select>`, { req: 1 })).join('')}
      ${field('Catatan', `<textarea class="in" id="pn" rows="3" maxlength="1000" placeholder="Alasan atau gambaran singkat penilaian (opsional)">${esc(x.catatan)}</textarea>`, { cls: 'full' })}</div>`,
      { footer: '<button class="btn ghost" data-close>Batal</button><button class="btn" id="ps">Simpan Penilaian</button>' });
    m.el.querySelector('#ps').onclick = (e) => busy(e.target, async () => {
      const er = m.el.querySelector('#pe'); er.hidden = true; const nilai = {}; m.el.querySelectorAll('[data-v]').forEach((s) => { nilai[s.dataset.v] = s.value; });
      try { await api('/impacts/penilaian', { method: 'PUT', body: { kuartal, name: x.name, nilai, catatan: m.el.querySelector('#pn').value } }); toast('Penilaian tersimpan'); m.close(); load(); } catch (z) { er.hidden = false; er.textContent = z.message; }
    });
  };
  load();
}
