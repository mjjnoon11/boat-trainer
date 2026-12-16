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
  // نهاية التمرين: لا تُذكر الدرجة صوتيًا، تُعرض على الشاشة فقط
  end: T('انتهى التمرين. نتيجتك معروضة على الشاشة.', 'Exercise over. Your result is on the screen.'),
  // إجراءات ما قبل الإبحار خطوة بخطوة
  ck_lifejacket: T('الخطوة الأولى: ارتدِ سترة النجاة.', 'Step one: put on your lifejacket.'),
  ck_kill: T('الخطوة الثانية: صِل حبل الإيقاف الطارئ بمعصمك.', 'Step two: attach the kill cord to your wrist.'),
  ck_engine: T('الخطوة الثالثة: تأكد أن الذراع على الحياد، ثم شغّل المحرك.', 'Step three: check the lever is in neutral, then start the engine.'),
  ck_unmoor: T('الخطوة الرابعة: فك حبال الرسو.', 'Step four: release the mooring lines.'),
  ck_lights: T('شغّل أضواء الملاحة.', 'Switch on the navigation lights.'),
  order: T('انتبه للترتيب.', 'Mind the order.'),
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
  for (const [k, v] of Object.entries(SAY)) if (!['score', 'percent', 'passed', 'failed', 'welldone', 'over'].includes(k)) set.add(v);
  return [...set];
}
