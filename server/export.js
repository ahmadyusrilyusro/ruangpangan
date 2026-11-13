'use strict';
const path = require('path');
const PDFDocument = require('pdfkit');
const ExcelJS = require('exceljs');
const { nowStr, getSettings } = require('./db');

const GREEN = '#2B6B5C', GREEN2 = '#7FA37A', GOLD = '#C9B76D', TEXT = '#26352F', MUTED = '#718078', BORDER = '#E5E9E3', BG = '#F7F8F5';
const nf = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 });
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const fDate = (s) => (s ? `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}` : '');
const fDateTime = (s) => (s ? `${fDate(s)} ${s.slice(11, 16)}` : '');
const fMonth = (s) => (s ? `${MONTHS[+s.slice(5, 7) - 1]} ${s.slice(0, 4)}` : '');
function fmt(v, type, plain = false) {
  if (v == null || v === '') return '';
  switch (type) {
    case 'date': return fDate(v);
    case 'datetime': return fDateTime(v);
    case 'month': return fMonth(v);
    case 'kg': case 'num': return plain ? v : nf.format(v);
    case 'pct': return plain ? v : nf.format(v) + '%';
    default: return String(v);
  }
}
const isNum = (c) => c.type === 'kg' || c.type === 'num' || c.type === 'pct';
const sumVal = (s) => (s.type === 'kg' ? nf.format(s.value) + ' kg' : fmt(s.value, s.type));
const safe = (v) => { const s = String(v ?? ''); return /^[=+\-@\t\r]/.test(s) && isNaN(Number(s)) ? "'" + s : s; };
const periodText = (doc) => (doc.period ? `Periode: ${fDate(doc.period[0])} – ${fDate(doc.period[1])}` : '');

/* ---------- CSV ---------- */
function toCSV(doc) {
  const esc = (v) => { const s = safe(v); return /[",\n\r;]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  const lines = [[doc.title], [periodText(doc)], [`Dibuat: ${fDateTime(nowStr())} WIB`], []];
  for (const s of doc.summary || []) lines.push([s.label, fmt(s.value, s.type, true)]);
  for (const sec of doc.sections) {
    lines.push([], [sec.title], sec.columns.map((c) => c.label));
    for (const r of sec.rows) lines.push(sec.columns.map((c) => (c.type === 'kg' || c.type === 'num' || c.type === 'pct') ? (r[c.key] ?? '') : fmt(r[c.key], c.type)));
  }
  return '﻿' + lines.map((l) => l.map(esc).join(',')).join('\r\n');
}

/* ---------- XLSX ---------- */
async function toXLSX(doc) {
  const wb = new ExcelJS.Workbook(); const s = await getSettings();
  wb.creator = s.org_name; wb.created = new Date();
  const hdr = (row, fill = GREEN) => row.eachCell((c) => { c.font = { name: 'Poppins', bold: true, color: { argb: 'FFFFFFFF' }, size: 10 }; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF' + fill.slice(1) } }; c.alignment = { vertical: 'middle', wrapText: true }; });
  const ws = wb.addWorksheet('Ringkasan', { views: [{ showGridLines: false }] });
  ws.columns = [{ width: 58 }, { width: 28 }];
  ws.addRow([s.org_name.toUpperCase() + ' — Bertumbuh dan Berdampak']); hdr(ws.lastRow); ws.mergeCells('A1:B1'); ws.lastRow.height = 26;
  const t = ws.addRow([doc.title]); t.font = { name: 'Poppins', bold: true, size: 14, color: { argb: 'FF' + GREEN.slice(1) } };
  ws.addRow([periodText(doc)]).font = { name: 'Poppins', size: 10, color: { argb: 'FF' + MUTED.slice(1) } };
  ws.addRow([`Dibuat: ${fDateTime(nowStr())} WIB`]).font = { name: 'Poppins', size: 10, color: { argb: 'FF' + MUTED.slice(1) } };
  ws.addRow([]);
  for (const x of doc.summary || []) { const r = ws.addRow([x.label, x.type === 'kg' || x.type === 'num' || x.type === 'pct' ? x.value : fmt(x.value, x.type)]); r.font = { name: 'Poppins', size: 10 }; r.getCell(2).numFmt = x.type === 'pct' ? '0.00"%"' : '#,##0.00'; r.getCell(2).alignment = { horizontal: 'right' }; }
  for (const n of doc.notes || []) { ws.addRow([]); const r = ws.addRow([n]); ws.mergeCells(`A${r.number}:B${r.number}`); r.alignment = { wrapText: true, vertical: 'top' }; r.height = 32; r.font = { name: 'Poppins', size: 9, italic: true, color: { argb: 'FF' + MUTED.slice(1) } }; }
  ws.addRow([]); ws.addRow([s.report_footer]).font = { name: 'Poppins', size: 9, italic: true, color: { argb: 'FF' + GREEN.slice(1) } };
  const used = new Set(['Ringkasan']);
  for (const sec of doc.sections) {
    let name = sec.title.replace(/[\\/?*[\]:]/g, '').slice(0, 28) || 'Data'; let i = 2; const base = name;
    while (used.has(name)) name = base.slice(0, 26) + ' ' + i++; used.add(name);
    const w = wb.addWorksheet(name, { views: [{ state: 'frozen', ySplit: 1 }] });
    w.columns = sec.columns.map((c) => ({ header: c.label, key: c.key, width: Math.min(40, Math.max(12, c.label.length + 4, ...sec.rows.slice(0, 200).map((r) => String(fmt(r[c.key], c.type) ?? '').length + 2))) }));
    hdr(w.getRow(1)); w.getRow(1).height = 22;
    for (const r of sec.rows) {
      const row = w.addRow(sec.columns.map((c) => (c.type === 'kg' || c.type === 'num' || c.type === 'pct') ? (r[c.key] ?? null) : safe(fmt(r[c.key], c.type))));
      row.font = { name: 'Poppins', size: 10 };
      sec.columns.forEach((c, k) => { if (c.type === 'link' && r[c.key]) { const cl = row.getCell(k + 1); cl.value = { text: 'Buka folder Drive', hyperlink: String(r[c.key]) }; cl.font = { name: 'Poppins', size: 10, color: { argb: 'FF2B6B5C' }, underline: true }; } });
      sec.columns.forEach((c, k) => { if (c.type === 'kg') row.getCell(k + 1).numFmt = '#,##0.00'; else if (c.type === 'num') row.getCell(k + 1).numFmt = '#,##0.##'; else if (c.type === 'pct') row.getCell(k + 1).numFmt = '0.00"%"'; });
    }
    if (sec.rows.length) w.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: sec.columns.length } };
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}

/* ---------- PDF ---------- */
const F = (n) => path.join(__dirname, 'fonts', `poppins-latin-${n}-normal.woff`);
const LOGO = path.join(__dirname, 'assets', 'logo.png');
function logo(d, x, y, size) {
  d.roundedRect(x, y, size, size, 6).fill('#FFFFFF'); d.image(LOGO, x + 2, y + 2, { width: size - 4 });
}
async function toPDF(doc) {
  const s = await getSettings();
  const pdf = new PDFDocument({ size: 'A4', layout: 'landscape', margin: 36, bufferPages: true, info: { Title: doc.title, Author: s.org_name } });
  pdf.registerFont('R', F(400)); pdf.registerFont('M', F(500)); pdf.registerFont('S', F(600)); pdf.registerFont('B', F(700));
  const chunks = []; pdf.on('data', (c) => chunks.push(c));
  const done = new Promise((r) => pdf.on('end', () => r(Buffer.concat(chunks))));
  const W = pdf.page.width, M = 36, CW = W - M * 2, bottom = () => pdf.page.height - 48;
  const header = () => {
    pdf.rect(0, 0, W, 64).fill(GREEN); logo(pdf, M, 12, 40);
    pdf.fillColor('#fff').font('B').fontSize(15).text(s.org_name.toUpperCase(), M + 52, 15, { lineBreak: false });
    pdf.font('R').fontSize(8.5).text('Bertumbuh dan Berdampak', M + 52, 35, { lineBreak: false });
    pdf.fillColor(GOLD).font('M').fontSize(8.5).text(s.report_footer, W - M - 300, 28, { width: 300, align: 'right', lineBreak: false });
    pdf.y = 80;
  };
  header();
  pdf.fillColor(GREEN).font('B').fontSize(17).text(doc.title, M, pdf.y);
  pdf.fillColor(MUTED).font('R').fontSize(9).text(`${periodText(doc)}${doc.period ? '   |   ' : ''}Dibuat: ${fDateTime(nowStr())} WIB`, M, pdf.y + 2);
  pdf.moveDown(0.8);
  if (doc.summary?.length) {
    const cols = 3, gap = 10, cw = (CW - gap * (cols - 1)) / cols, ch = 46; let i = 0; const y0 = pdf.y;
    for (const x of doc.summary) {
      const row = Math.floor(i / cols), cx = M + (i % cols) * (cw + gap), cy = y0 + row * (ch + gap);
      if (cy + ch > bottom()) break;
      pdf.roundedRect(cx, cy, cw, ch, 4).fill(x.accent ? '#F5F0DC' : BG);
      pdf.rect(cx, cy, 3, ch).fill(x.accent ? GOLD : GREEN);
      pdf.fillColor(MUTED).font('R').fontSize(7.5).text(x.label, cx + 11, cy + 7, { width: cw - 16, height: 12, ellipsis: true, lineBreak: false });
      pdf.fillColor(TEXT).font('B').fontSize(13).text(sumVal(x), cx + 11, cy + 22, { width: cw - 16, lineBreak: false });
      i++;
    }
    pdf.y = y0 + Math.ceil(i / cols) * (ch + gap) + 4;
  }
  for (const n of doc.notes || []) { pdf.fillColor(MUTED).font('R').fontSize(7.5).text('• ' + n, M, pdf.y, { width: CW }); pdf.moveDown(0.2); }
  for (const sec of doc.sections) {
    if (pdf.y + 70 > bottom()) { pdf.addPage(); header(); }
    pdf.moveDown(0.6); pdf.fillColor(GREEN).font('S').fontSize(11).text(sec.title, M, pdf.y); pdf.moveDown(0.3);
    const cols = sec.columns; const raw = cols.map((c) => c.type === 'link' ? 12 : Math.min(40, Math.max(c.label.length, ...sec.rows.slice(0, 80).map((r) => String(fmt(r[c.key], c.type) ?? '').length), 6)));
    const tot = raw.reduce((a, b) => a + b, 0); const widths = raw.map((w) => (w / tot) * CW);
    const drawHead = () => {
      const y = pdf.y; pdf.rect(M, y, CW, 20).fill(GREEN); let x = M;
      cols.forEach((c, k) => { pdf.fillColor('#fff').font('S').fontSize(7.5).text(c.label, x + 4, y + 6, { width: widths[k] - 8, height: 12, lineBreak: false, ellipsis: true, align: ['kg', 'num', 'pct'].includes(c.type) ? 'right' : 'left' }); x += widths[k]; });
      pdf.y = y + 20;
    };
    drawHead();
    if (!sec.rows.length) { pdf.fillColor(MUTED).font('R').fontSize(8.5).text('Tidak ada data pada periode / filter ini.', M + 4, pdf.y + 6); pdf.moveDown(1); continue; }
    sec.rows.forEach((r, ri) => {
      pdf.font('R').fontSize(8);
      const cells = cols.map((c, k) => (c.type === 'link' ? (r[c.key] ? 'Buka Drive' : '') : fmt(r[c.key], c.type)));
      const h = Math.max(18, ...cells.map((t, k) => pdf.heightOfString(t, { width: widths[k] - 8 }) + 8));
      if (pdf.y + h > bottom()) { pdf.addPage(); header(); drawHead(); }
      const y = pdf.y; if (ri % 2) pdf.rect(M, y, CW, h).fill(BG);
      let x = M; cols.forEach((c, k) => { const lk = c.type === 'link' && r[c.key]; pdf.fillColor(lk ? GREEN : TEXT).font('R').fontSize(8).text(cells[k], x + 4, y + 5, { width: widths[k] - 8, height: h - 6, align: ['kg', 'num', 'pct'].includes(c.type) ? 'right' : 'left', ...(lk ? { link: String(r[c.key]), underline: true } : {}) }); x += widths[k]; });
      pdf.moveTo(M, y + h).lineTo(M + CW, y + h).lineWidth(0.4).stroke(BORDER); pdf.y = y + h;
    });
  }
  const range = pdf.bufferedPageRange();
  for (let i = 0; i < range.count; i++) {
    pdf.switchToPage(i); pdf.fillColor(MUTED).font('R').fontSize(7.5);
    pdf.text(`${s.org_name} • ${s.org_city}`, M, pdf.page.height - 30, { lineBreak: false });
    pdf.text(`Halaman ${i + 1} dari ${range.count}`, W - M - 120, pdf.page.height - 30, { width: 120, align: 'right', lineBreak: false });
  }
  pdf.end(); return done;
}

async function sendDoc(res, doc, format, base) {
  const stamp = nowStr().slice(0, 10);
  const name = `${base}-${stamp}`;
  if (format === 'csv') { res.type('text/csv; charset=utf-8').attachment(name + '.csv').send(toCSV(doc)); }
  else if (format === 'xlsx') { res.type('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet').attachment(name + '.xlsx').send(await toXLSX(doc)); }
  else if (format === 'pdf') { res.type('application/pdf').attachment(name + '.pdf').send(await toPDF(doc)); }
  else res.status(400).json({ error: 'Format ekspor tidak didukung' });
}
module.exports = { sendDoc, fmt };
