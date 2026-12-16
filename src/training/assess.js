// محرّك التقييم: أخطاء مصنفة بنقاط خصم، أخطاء حرجة توقف التمرين، تقرير نهائي، وسجل المتدربين
import { store, fmtTime } from '../util.js';
import { S } from '../settings.js';
import { T, LANG } from '../i18n.js';

export const CATS = { safety: T('السلامة', 'Safety'), control: T('التحكم والمناورة', 'Control and manoeuvring'), nav: T('الملاحة والعلامات', 'Navigation and marks'), proc: T('الإجراءات', 'Procedures'), time: T('الزمن', 'Time') };

export class Assessment {
  constructor(scn) {
    this.scn = scn; this.t = 0; this.faults = []; this.notes = []; this.once = new Set();
    this.cat = Object.fromEntries(Object.keys(CATS).map(k => [k, 0]));
    this.critical = null; this.completed = false; this.ended = false; this.metrics = {};
  }
  fault(code, text, pts, cat, opt = {}) {
    if (opt.once && this.once.has(code)) return false;
    this.once.add(code);
    this.faults.push({ t: this.t, code, text, pts, cat });
    this.cat[cat] = (this.cat[cat] || 0) + pts;
    if (opt.critical) this.critical = text;
    return true;
  }
  note(text, good = true) { this.notes.push({ t: this.t, text, good }); }
  metric(k, v) { this.metrics[k] = v; }
  get penalty() { return this.faults.reduce((s, f) => s + f.pts, 0); }
  score() {
    if (this.scn.quiz) return Math.round(this.metrics.quizScore || 0);
    let s = 100 - this.penalty;
    if (this.scn.timeLimit && this.t > this.scn.timeLimit * .6) s -= Math.min(15, Math.round((this.t - this.scn.timeLimit * .6) / (this.scn.timeLimit * .4) * 15));
    if (!this.completed) s = Math.min(s, 40);
    if (this.critical) s = Math.min(s, 30);
    return Math.max(0, Math.round(s));
  }
  passed() { return this.completed && !this.critical && this.score() >= S.passMark; }
  report() {
    const sc = this.score();
    return {
      id: Date.now(), name: S.trainee || T('متدرب', 'Trainee'), scenario: this.scn.id, title: this.scn.title, date: new Date().toLocaleString(LANG), lang: LANG,
      score: sc, pass: this.passed(), completed: this.completed, critical: this.critical, time: this.t,
      cats: { ...this.cat }, faults: this.faults.map(f => ({ ...f })), notes: this.notes.slice(), metrics: { ...this.metrics },
      env: { region: S.region, tod: S.tod, wind: S.windKn + T(' kn من ', ' kn from ') + S.windFrom + '°', current: S.curKn + T(' kn نحو ', ' kn towards ') + S.curTo + '°', sea: S.sea },
    };
  }
}

export const Records = {
  all() { return store.get('records', []); },
  add(r) { const a = this.all(); a.unshift(r); store.set('records', a.slice(0, 400)); },
  clear() { store.set('records', []); },
  csv() {
    const rows = [T(['التاريخ', 'المتدرب', 'التمرين', 'الدرجة', 'النتيجة', 'الزمن', 'خطأ حرج', 'عدد الأخطاء', 'السلامة', 'التحكم', 'الملاحة', 'الإجراءات', 'المنطقة', 'الإضاءة', 'الريح', 'التيار'],
      ['Date', 'Trainee', 'Exercise', 'Score', 'Result', 'Time', 'Critical fault', 'Faults', 'Safety', 'Control', 'Navigation', 'Procedures', 'Region', 'Light', 'Wind', 'Current'])];
    for (const r of this.all()) rows.push([r.date, r.name, r.title, r.score, r.pass ? T('ناجح', 'Passed') : T('غير مجتاز', 'Not passed'), fmtTime(r.time), r.critical || '', r.faults.length,
      r.cats.safety, r.cats.control, r.cats.nav, r.cats.proc, r.env.region, r.env.tod, r.env.wind, r.env.current]);
    return '﻿' + rows.map(r => r.map(c => '"' + String(c).replace(/"/g, '""') + '"').join(',')).join('\n');
  },
};

// نص تقرير قابل للنسخ
export function reportText(r) {
  const L = [T(`تقرير تمرين: ${r.title}`, `Exercise report: ${r.title}`), T(`المتدرب: ${r.name} — ${r.date}`, `Trainee: ${r.name} — ${r.date}`),
    T(`الدرجة: ${r.score}% — ${r.pass ? 'ناجح' : 'غير مجتاز'} (حد النجاح ${S.passMark}%)`, `Score: ${r.score}% — ${r.pass ? 'Passed' : 'Not passed'} (pass mark ${S.passMark}%)`),
    T(`الزمن: ${fmtTime(r.time)}`, `Time: ${fmtTime(r.time)}`)];
  if (r.critical) L.push(T(`خطأ حرج: ${r.critical}`, `Critical fault: ${r.critical}`));
  L.push('', T('الخصم حسب المحور:', 'Deductions by area:')); for (const k in CATS) if (r.cats[k]) L.push(`- ${CATS[k]}: −${r.cats[k]}`);
  L.push('', T('الأخطاء:', 'Faults:')); if (!r.faults.length) L.push(T('- لا توجد', '- None')); r.faults.forEach(f => L.push(`- [${fmtTime(f.t)}] ${f.text} (−${f.pts})`));
  if (r.notes.length) { L.push('', T('ملاحظات:', 'Notes:')); r.notes.forEach(n => L.push(`- [${fmtTime(n.t)}] ${n.text}`)); }
  L.push('', T(`الظروف: نظام IALA ${r.env.region}، ${r.env.tod}، ريح ${r.env.wind}، تيار ${r.env.current}`, `Conditions: IALA ${r.env.region}, ${r.env.tod}, wind ${r.env.wind}, current ${r.env.current}`));
  return L.join('\n');
}
