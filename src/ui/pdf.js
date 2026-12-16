// تصدير PDF للنتائج والسجلات بمكتبة jsPDF (github.com/parallax/jsPDF).
// تُرسم كل صفحة A4 على لوحة (canvas) بخط Cairo فيتشكّل النص العربي ويتصل صحيحًا، ثم تُضاف إلى ملف PDF.
import { T, EN, LANG } from '../i18n.js';
import { CATS } from '../training/assess.js';
import { fmtTime } from '../util.js';
import { S } from '../settings.js';

const PW = 1240, PH = 1754, M = 80; // A4 بدقة 150 نقطة/بوصة
let jspdfP = null;
function loadJsPDF() {
  if (window.jspdf) return Promise.resolve(window.jspdf);
  if (!jspdfP) jspdfP = new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = document.querySelector('script[type="importmap"]')?.textContent.includes('cdn.jsdelivr') ? 'https://cdn.jsdelivr.net/npm/jspdf@2.5.2/dist/jspdf.umd.min.js' : 'vendor/jspdf@2.5.2/dist/jspdf.umd.min.js';
    s.onload = () => res(window.jspdf); s.onerror = () => rej(new Error('jsPDF')); document.head.append(s);
  });
  return jspdfP;
}

// كاتب صفحات: يدير الموضع الرأسي والانتقال لصفحة جديدة واتجاه النص
class Pages {
  constructor(title) { this.pages = []; this.title = title; this.newPage(); }
  newPage() {
    const c = document.createElement('canvas'); c.width = PW; c.height = PH; const x = c.getContext('2d');
    x.fillStyle = '#fff'; x.fillRect(0, 0, PW, PH); x.direction = EN ? 'ltr' : 'rtl'; x.textBaseline = 'alphabetic';
    // ترويسة
    x.fillStyle = '#0b3a53'; x.fillRect(0, 0, PW, 120); x.fillStyle = '#ff6a13'; x.fillRect(0, 120, PW, 6);
    x.fillStyle = '#fff'; x.font = '700 40px Cairo, sans-serif'; this.al(x, 'start'); x.fillText(T('محاكي تدريب الزوارق السريعة', 'Fast Boat Training Simulator'), this.sx(), 72);
    x.font = '500 24px Cairo, sans-serif'; this.al(x, 'end'); x.fillText(this.title, this.ex(), 72);
    this.x = x; this.c = c; this.y = 190; this.pages.push(c);
    x.fillStyle = '#7a8790'; x.font = '400 20px Cairo, sans-serif'; this.al(x, 'center'); x.fillText(`${this.pages.length}`, PW / 2, PH - 40);
  }
  sx() { return EN ? M : PW - M; } ex() { return EN ? PW - M : M; }
  al(x, a) { x.textAlign = a === 'center' ? 'center' : (a === 'start') === EN ? 'left' : 'right'; }
  need(h) { if (this.y + h > PH - 90) this.newPage(); }
  text(s, { size = 24, weight = 400, color = '#14202a', gap = 1.5, indent = 0, align = 'start' } = {}) {
    const x = this.x; x.font = `${weight} ${size}px Cairo, sans-serif`; x.fillStyle = color; this.al(x, align);
    const maxW = PW - 2 * M - indent, words = String(s).split(' '); let line = '';
    const flush = l => { this.need(size * gap); this.x.font = `${weight} ${size}px Cairo, sans-serif`; this.x.fillStyle = color; this.al(this.x, align); this.x.fillText(l, align === 'center' ? PW / 2 : this.sx() + (EN ? indent : -indent), this.y + size); this.y += size * gap; };
    for (const w of words) { const t = line ? line + ' ' + w : w; if (x.measureText(t).width > maxW && line) { flush(line); line = w; } else line = t; }
    if (line) flush(line);
  }
  h2(s) { this.y += 14; this.need(60); this.text(s, { size: 30, weight: 700, color: '#0b3a53' }); this.x.fillStyle = '#d9e2e8'; this.x.fillRect(M, this.y, PW - 2 * M, 3); this.y += 14; }
  bar(label, value, max, valTxt, color) {
    this.need(46); const x = this.x, w = PW - 2 * M, lw = 360, bw = w - lw - 140, y = this.y;
    x.font = '500 24px Cairo, sans-serif'; x.fillStyle = '#14202a'; this.al(x, 'start'); x.fillText(label, this.sx(), y + 28);
    const bx = EN ? M + lw : PW - M - lw - bw; x.fillStyle = '#e8edf0'; x.fillRect(bx, y + 10, bw, 22);
    const f = Math.max(0, Math.min(1, value / max)) * bw; x.fillStyle = color; x.fillRect(EN ? bx : bx + bw - f, y + 10, f, 22);
    x.font = '700 24px Cairo, sans-serif'; this.al(x, 'end'); x.fillText(valTxt, this.ex(), y + 30); this.y += 46;
  }
  table(cols, rows, widths) {
    const x = this.x, rowH = 40, W = PW - 2 * M, ws = widths.map(f => f * W);
    const drawRow = (cells, head) => {
      this.need(rowH); const y = this.y; let cx = EN ? M : PW - M;
      if (head) { x.fillStyle = '#0b3a53'; x.fillRect(M, y, W, rowH); }
      cells.forEach((c, i) => {
        x.font = `${head ? 700 : 400} 19px Cairo, sans-serif`; x.fillStyle = head ? '#fff' : (c && c.color) || '#14202a'; this.al(x, 'start');
        let s = String(c && c.t != null ? c.t : c ?? ''); while (x.measureText(s).width > ws[i] - 14 && s.length > 2) s = s.slice(0, -2) + '…';
        x.fillText(s, EN ? cx + 7 : cx - 7, y + 27); cx += EN ? ws[i] : -ws[i];
      });
      if (!head) { x.fillStyle = '#e1e7eb'; x.fillRect(M, y + rowH - 1, W, 1); }
      this.y += rowH;
    };
    drawRow(cols, true); for (const r of rows) { if (this.y + rowH > PH - 90) { this.newPage(); drawRow(cols, true); } drawRow(r, false); }
  }
}

async function save(pages, name) {
  await document.fonts?.ready;
  const { jsPDF } = await loadJsPDF();
  const doc = new jsPDF({ unit: 'mm', format: 'a4', compress: true });
  pages.forEach((c, i) => { if (i) doc.addPage(); doc.addImage(c.toDataURL('image/jpeg', .9), 'JPEG', 0, 0, 210, 297); });
  doc.setProperties({ title: name, creator: 'Fast Boat Training Simulator' });
  const blob = doc.output('blob');
  try { const u = URL.createObjectURL(blob), a = document.createElement('a'); a.href = u; a.download = name + '.pdf'; document.body.append(a); a.click(); a.remove(); if (window.top !== window) { try { window.open(u, '_blank'); } catch (e) { /* */ } } setTimeout(() => URL.revokeObjectURL(u), 60000); } catch (e) { /* التنزيل غير مسموح في هذا الإطار */ }
  return blob;
}

const safe = s => String(s).replace(/[\\/:*?"<>|]+/g, '-').slice(0, 60);

// تقرير تمرين واحد
export function buildResultPages(r) {
  const P = new Pages(T('تقرير تمرين', 'Exercise report'));
  P.text(r.title, { size: 38, weight: 800, color: '#0b3a53' });
  P.text(`${T('المتدرب:', 'Trainee:')} ${r.name}    ${T('التاريخ:', 'Date:')} ${r.date}`, { size: 24, color: '#4a5964' });
  P.y += 10; P.need(140); const x = P.x, cx = EN ? PW - M - 70 : M + 70, cy = P.y + 60;
  x.lineWidth = 14; x.strokeStyle = '#e8edf0'; x.beginPath(); x.arc(cx, cy, 58, 0, Math.PI * 2); x.stroke();
  x.strokeStyle = r.pass ? '#1f9d55' : '#d0342c'; x.beginPath(); x.arc(cx, cy, 58, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * r.score / 100); x.stroke();
  x.fillStyle = '#14202a'; x.font = '800 40px Cairo, sans-serif'; x.textAlign = 'center'; x.fillText(r.score + '%', cx, cy + 14);
  x.font = '800 40px Cairo, sans-serif'; x.fillStyle = r.pass ? '#1f9d55' : '#d0342c'; P.al(x, 'start'); x.fillText(r.pass ? T('ناجح', 'PASSED') : T('غير مجتاز', 'NOT PASSED'), P.sx(), cy - 4);
  x.font = '400 22px Cairo, sans-serif'; x.fillStyle = '#4a5964'; x.fillText(`${T('الزمن', 'Time')} ${fmtTime(r.time)} — ${T('حد النجاح', 'Pass mark')} ${S.passMark}%`, P.sx(), cy + 34);
  P.y += 140;
  if (r.critical) P.text(`${T('خطأ حرج:', 'Critical fault:')} ${r.critical}`, { size: 26, weight: 700, color: '#d0342c' });
  P.h2(T('الخصم حسب المحور', 'Deductions by area'));
  for (const k in CATS) P.bar(CATS[k], r.cats[k] || 0, 40, r.cats[k] ? '−' + r.cats[k] : '✔', r.cats[k] ? '#d0342c' : '#1f9d55');
  const m = r.metrics || {}, mt = [];
  if (m.stopDist != null) mt.push(`${T('مسافة التوقف الطارئ:', 'Emergency stopping distance:')} ${m.stopDist.toFixed(0)} ${T('م', 'm')}`);
  if (m.mobTime != null) mt.push(`${T('زمن انتشال الشخص:', 'Person recovery time:')} ${m.mobTime.toFixed(0)} ${T('ث', 's')}`);
  if (m.maxContact != null) mt.push(`${T('أعلى سرعة تلامس:', 'Highest contact speed:')} ${m.maxContact.toFixed(2)} ${T('م/ث', 'm/s')}`);
  if (m.quizScore != null) mt.push(`${T('نسبة الإجابات الصحيحة:', 'Correct answers:')} ${m.quizScore.toFixed(0)}%`);
  if (m.hull != null) mt.push(`${T('سلامة البدن في النهاية:', 'Hull integrity at the end:')} ${Math.round(m.hull)}%`);
  if (m.maxG != null && m.maxG > 1.3) mt.push(`${T('أعلى تسارع رأسي:', 'Peak vertical acceleration:')} ${m.maxG.toFixed(1)}G`);
  if (mt.length) { P.h2(T('قياسات الأداء', 'Performance measurements')); mt.forEach(s => P.text('• ' + s)); }
  P.h2(`${T('الأخطاء', 'Faults')} (${r.faults.length})`);
  if (!r.faults.length) P.text(T('لا توجد أخطاء', 'No faults'), { color: '#1f9d55', weight: 700 });
  else P.table([T('الوقت', 'Time'), T('الخطأ', 'Fault'), T('المحور', 'Area'), T('الخصم', 'Points')], r.faults.map(f => [fmtTime(f.t), f.text, CATS[f.cat] || '', { t: '−' + f.pts, color: '#d0342c' }]), [.12, .56, .2, .12]);
  if (r.notes.length) { P.h2(T('ملاحظات المدرّب', 'Instructor notes')); r.notes.forEach(n => P.text(`[${fmtTime(n.t)}] ${n.text}`, { color: n.good ? '#1f9d55' : '#14202a' })); }
  if (r.env) { P.h2(T('الظروف', 'Conditions')); P.text(`IALA ${r.env.region} — ${r.env.tod} — ${T('ريح', 'wind')} ${r.env.wind} — ${T('تيار', 'current')} ${r.env.current}`); }
  P.y += 50; P.need(120); P.text(T('توقيع المدرّب: ____________________        التاريخ: ____________', 'Instructor signature: ____________________        Date: ____________'), { size: 24, color: '#4a5964' });
  return P.pages;
}
export const exportResultPDF = r => save(buildResultPages(r), safe(`${r.name}-${r.title}`));

// سجل المتدربين (كله أو لمتدرب واحد)
export function buildRecordsPages(rows, who) {
  const P = new Pages(T('سجل المتدربين', 'Trainee records'));
  P.text(who ? `${T('المتدرب:', 'Trainee:')} ${who}` : T('كل المتدربين', 'All trainees'), { size: 34, weight: 800, color: '#0b3a53' });
  const pass = rows.filter(r => r.pass).length, avg = rows.length ? Math.round(rows.reduce((s, r) => s + r.score, 0) / rows.length) : 0;
  P.text(`${T('عدد المحاولات', 'Attempts')} ${rows.length} — ${T('الناجحة', 'passed')} ${pass} — ${T('متوسط الدرجة', 'average score')} ${avg}% — ${new Date().toLocaleString(LANG)}`, { size: 22, color: '#4a5964' });
  // أفضل درجة لكل تمرين
  const best = {}; rows.forEach(r => { if (!best[r.title] || r.score > best[r.title]) best[r.title] = r.score; });
  if (Object.keys(best).length) { P.h2(T('أفضل درجة لكل تمرين', 'Best score per exercise')); for (const k in best) P.bar(k, best[k], 100, best[k] + '%', best[k] >= S.passMark ? '#1f9d55' : '#d0342c'); }
  P.h2(T('المحاولات', 'Attempts'));
  P.table([T('التاريخ', 'Date'), T('المتدرب', 'Trainee'), T('التمرين', 'Exercise'), T('الدرجة', 'Score'), T('الزمن', 'Time'), T('الأخطاء', 'Faults')],
    rows.map(r => [r.date, r.name, r.title, { t: r.score + '%', color: r.pass ? '#1f9d55' : '#d0342c' }, fmtTime(r.time), r.faults.length + (r.critical ? ' !' : '')]), [.22, .16, .34, .1, .1, .08]);
  return P.pages;
}
export const exportRecordsPDF = (rows, who) => save(buildRecordsPages(rows, who), safe(T('سجل-المتدربين', 'trainee-records') + (who ? '-' + who : '')));
export { LANG as PDF_LANG };
