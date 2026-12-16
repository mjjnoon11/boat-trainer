// عبارات صوت المدرّب: نص العرض + أرقام النتيجة، ومفتاح كل عبارة لربطها بالمقطع المسجّل مسبقًا بصوت بشري (Piper).
import { T, EN } from '../i18n.js';

export const SAY = {
  f8next: T('ممتاز. الآن حول العوامة الثانية عكس عقارب الساعة', 'Well done. Now round the second buoy anticlockwise'),
  estop: T('توقف طارئ! توقف طارئ!', 'Emergency stop! Emergency stop!'),
  obsR: T('عائق أمامك! انعطف يمينًا', 'Obstacle ahead! Turn right'),
  obsL: T('عائق أمامك! انعطف يسارًا', 'Obstacle ahead! Turn left'),
  mobS: T('رجل في الماء! جهة الميمنة', 'Man overboard! Starboard side'),
  mobP: T('رجل في الماء! جهة الميسرة', 'Man overboard! Port side'),
  welldone: T('أحسنت.', 'Well done.'),
  over: T('انتهى التمرين.', 'Exercise over.'),
  score: T('الدرجة', 'Your score is'),
  percent: T('بالمئة.', 'percent.'),
  passed: T('ناجح.', 'Passed.'),
  failed: T('غير مجتاز.', 'Not passed.'),
};

// الأرقام 0–100 بالكلمات (النطق يتولاه المقطع المسجّل)
const AR1 = ['صفر', 'واحد', 'اثنان', 'ثلاثة', 'أربعة', 'خمسة', 'ستة', 'سبعة', 'ثمانية', 'تسعة', 'عشرة', 'أحد عشر', 'اثنا عشر', 'ثلاثة عشر', 'أربعة عشر', 'خمسة عشر', 'ستة عشر', 'سبعة عشر', 'ثمانية عشر', 'تسعة عشر'];
const AR10 = ['', '', 'عشرون', 'ثلاثون', 'أربعون', 'خمسون', 'ستون', 'سبعون', 'ثمانون', 'تسعون'];
const EN1 = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const EN10 = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
export function numWords(n) {
  n = Math.max(0, Math.min(100, Math.round(n)));
  if (n === 100) return EN ? 'one hundred' : 'مئة';
  if (n < 20) return EN ? EN1[n] : AR1[n];
  const t = n / 10 | 0, u = n % 10;
  if (EN) return EN10[t] + (u ? '-' + EN1[u] : '');
  return u ? AR1[u] + ' و' + AR10[t] : AR10[t];
}

// مفتاح العبارة: يتجاهل التشكيل والمسافات الزائدة وحالة الأحرف
export function normText(s) { return String(s).replace(/[ً-ْٰـ]/g, '').replace(/\s+/g, ' ').trim().toLowerCase(); }
export function lineKey(s) { let h = 5381; const t = normText(s); for (let i = 0; i < t.length; i++) h = ((h << 5) + h + t.charCodeAt(i)) >>> 0; return h.toString(36); }

// كل العبارات التي قد ينطقها المدرّب في هذه اللغة (لتوليد المقاطع مسبقًا)
export function collectLines(app) {
  const set = new Set();
  for (const s of app.scenarios) {
    set.add(s.title + '. ' + s.brief);
    for (const st of s.steps()) if (st.text && !st.isQuiz) set.add(st.text);
  }
  for (const v of Object.values(SAY)) set.add(v);
  for (let n = 0; n <= 100; n++) set.add(numWords(n));
  return [...set];
}
