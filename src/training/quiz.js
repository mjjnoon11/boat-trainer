// اختبار العلامات الملاحية وأضواء السفن وقواعد الطريق — أسئلة متعددة الخيارات تُولّد عشوائيًا
import { T } from '../i18n.js';
import { markInfo } from '../world/marks.js';

const TYPES = ['port', 'starboard', 'N', 'E', 'S', 'W', 'isolated', 'safe', 'special', 'newdanger'];
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };
const pick = (a, n) => shuffle(a.slice()).slice(0, n);

const PASS_SHORT = region => ({
  port: T('عند الدخول إلى الميناء اتركها على يسارك', 'When entering harbour, keep it on your left'), starboard: T('عند الدخول إلى الميناء اتركها على يمينك', 'When entering harbour, keep it on your right'),
  N: T('مُرّ من شمالها', 'Pass to its north'), E: T('مُرّ من شرقها', 'Pass to its east'), S: T('مُرّ من جنوبها', 'Pass to its south'), W: T('مُرّ من غربها', 'Pass to its west'),
  isolated: T('ابتعد عنها — الخطر تحتها مباشرة', 'Keep clear — the danger is right beneath it'), safe: T('المياه آمنة حولها (منتصف القناة)', 'Safe water all around it (mid-channel)'), special: T('منطقة خاصة — راجع الخريطة', 'Special area — check the chart'), newdanger: T('خطر جديد — ابتعد بحذر شديد', 'New danger — keep well clear'),
});

const RULES = [
  { q: T('ليلًا ترى من قارب آلي آخر ضوءًا أحمر وضوءًا أبيض فوقه فقط. ماذا ترى منه؟', 'At night you see only a red light with a white light above it from another power boat. What are you seeing?'), a: T('جانبه الأيسر — يعبر من يمينك إلى يسارك', 'Its port side — it is crossing from your right to your left'), o: [T('جانبه الأيمن', 'Its starboard side'), T('مؤخرته', 'Its stern'), T('مقدمته مباشرة', 'Its bow, head-on')] },
  { q: T('ليلًا ترى الضوءين الأحمر والأخضر معًا مع الأبيض. ماذا يعني ذلك؟', 'At night you see red and green together with white. What does it mean?'), a: T('القارب قادم نحوك من الأمام مباشرة', 'The boat is coming straight at you, head-on'), o: [T('القارب يبتعد عنك', 'The boat is moving away from you'), T('القارب راسٍ', 'The boat is at anchor'), T('القارب يعبر من يمينك', 'The boat is crossing from your right')] },
  { q: T('ترى ضوءًا أبيض واحدًا فقط من قارب آلي يسير. ماذا ترى منه غالبًا؟', 'You see a single white light from a moving power boat. What are you most likely seeing?'), a: T('مؤخرته (ضوء المؤخرة)', 'Its stern (stern light)'), o: [T('جانبه الأيمن', 'Its starboard side'), T('مقدمته', 'Its bow'), T('لا شيء مما سبق', 'None of the above')] },
  { q: T('قاربان آليان في وضع تقاطع، والآخر على يمينك. ما واجبك؟', 'Two power boats are crossing and the other is on your right. What is your duty?'), a: T('أفسح له الطريق وتجنب العبور من أمامه', 'Give way and avoid crossing ahead of it'), o: [T('حافظ على سرعتك واتجاهك', 'Keep your speed and course'), T('أطلق البوق وتابع', 'Sound the horn and carry on'), T('زد سرعتك لتعبر أولًا', 'Speed up to cross first')] },
  { q: T('قاربان آليان متقابلان وجهًا لوجه. ماذا يفعل كل منهما؟', 'Two power boats meet head-on. What does each do?'), a: T('يغيّر كل منهما اتجاهه إلى الميمنة (اليمين)', 'Each alters course to starboard (right)'), o: [T('يغيّر كل منهما إلى اليسار', 'Each alters course to port (left)'), T('يتوقف كلاهما', 'Both stop'), T('الأسرع يفسح الطريق', 'The faster one gives way')] },
  { q: T('تتجاوز قاربًا أبطأ منك. من عليه إفساح الطريق؟', 'You are overtaking a slower boat. Who must keep clear?'), a: T('أنت (القارب المتجاوز) طوال عملية التجاوز', 'You (the overtaking boat) throughout the overtaking'), o: [T('القارب الأبطأ', 'The slower boat'), T('من على اليمين', 'Whoever is on the right'), T('لا أحد', 'Nobody')] },
  { q: T('لماذا يجب توصيل حبل الإيقاف الطارئ (Kill cord) قبل التشغيل؟', 'Why must the kill cord be attached before starting?'), a: T('ليتوقف المحرك فورًا إذا سقط القائد أو ابتعد عن الدفة', 'So the engine stops at once if the driver falls or leaves the helm'), o: [T('لزيادة قوة المحرك', 'To increase engine power'), T('لإضاءة لوحة القيادة', 'To light the dashboard'), T('لتثبيت عجلة القيادة', 'To lock the steering wheel')] },
  { q: T('عند سقوط شخص في البحر من جهة اليمين، ما أول إجراء بالدفة؟', 'A person falls overboard on the starboard side. What is the first helm action?'), a: T('لفّ الدفة نحو جهة الشخص لإبعاد المؤخرة والمروحة عنه', 'Turn the wheel towards the person to swing the stern and propeller away'), o: [T('لفّ الدفة بعيدًا عنه', 'Turn the wheel away from them'), T('زد السرعة فورًا', 'Speed up immediately'), T('اعكس الاتجاه مباشرة للخلف', 'Go straight into reverse')] },
  { q: T('عند الاقتراب لانتشال شخص من الماء، ما وضع المحرك في الأمتار الأخيرة؟', 'When approaching to recover a person, what should the engine be in for the last metres?'), a: T('في الحياد (أو مطفأ) لحماية الشخص من المروحة', 'Neutral (or off) to protect the person from the propeller'), o: [T('للأمام بسرعة بطيئة', 'Slow ahead'), T('للخلف', 'Astern'), T('أقصى سرعة ثم التوقف', 'Full speed, then stop')] },
  { q: T('ما الطريقة الصحيحة للتحويل من الأمام إلى الخلف؟', 'What is the correct way to shift from ahead to astern?'), a: T('التوقف لحظة في الحياد حتى تهبط الدورات ثم التعشيق للخلف', 'Pause in neutral until the revs drop, then engage astern'), o: [T('التحويل المباشر بأي سرعة', 'Shift directly at any speed'), T('إطفاء المحرك أولًا', 'Stop the engine first'), T('رفع الدورات ثم التحويل', 'Raise the revs, then shift')] },
  { q: T('في نظام IALA المنطقة A، ما لون العلامة التي تتركها على يسارك عند الدخول إلى الميناء؟', 'In IALA Region A, what colour is the mark you keep on your left when entering harbour?'), a: T('أحمر', 'Red'), o: [T('أخضر', 'Green'), T('أصفر', 'Yellow'), T('أسود وأصفر', 'Black and yellow')], region: 'A' },
  { q: T('في نظام IALA المنطقة B، ما لون العلامة التي تتركها على يسارك عند الدخول إلى الميناء؟', 'In IALA Region B, what colour is the mark you keep on your left when entering harbour?'), a: T('أخضر', 'Green'), o: [T('أحمر', 'Red'), T('أصفر', 'Yellow'), T('أسود وأحمر', 'Black and red')], region: 'B' },
  { q: T('عند الإرساء والريح تدفعك بعيدًا عن الرصيف، كيف تقترب؟', 'When berthing with the wind blowing you off the quay, how do you approach?'), a: T('بزاوية أكبر نحو الرصيف وبسرعة متحكَّم بها مع تعويض الانجراف', 'At a steeper angle to the quay, at controlled speed, allowing for drift'), o: [T('موازيًا تمامًا وببطء شديد', 'Exactly parallel and very slowly'), T('بأقصى سرعة', 'At full speed'), T('بالمؤخرة دائمًا', 'Always stern first')] },
];

export function buildQuiz(region, n = 10) {
  const P = PASS_SHORT(region), names = Object.fromEntries(TYPES.map(t => [t, markInfo(t, region).name]));
  const qs = [];
  for (const t of pick(TYPES, 4)) { const wrong = pick(TYPES.filter(x => x !== t), 3); qs.push({ kind: 'mark', type: t, q: T('ما اسم هذه العلامة؟', 'What is this mark called?'), a: names[t], o: wrong.map(w => names[w]) }); }
  for (const t of pick(TYPES, 2)) { const wrong = pick(TYPES.filter(x => x !== t && P[x] !== P[t]), 3); qs.push({ kind: 'mark', type: t, q: T('كيف تتعامل مع هذه العلامة؟', 'How do you deal with this mark?'), a: P[t], o: wrong.map(w => P[w]) }); }
  for (const t of pick(['N', 'E', 'S', 'W', 'isolated', 'safe', 'port', 'starboard'], 2)) {
    const pool = ['N', 'E', 'S', 'W', 'isolated', 'safe', 'special'].filter(x => x !== t);
    qs.push({ kind: 'light', type: t, q: T('ترى هذا الضوء ليلًا. ما العلامة؟', 'You see this light at night. Which mark is it?'), a: names[t], o: pick(pool, 3).map(w => names[w]) });
  }
  for (const r of pick(RULES.filter(r => !r.region || r.region === region), n - qs.length)) qs.push({ kind: 'text', q: r.q, a: r.a, o: r.o.slice() });
  return shuffle(qs).slice(0, n).map(q => ({ ...q, options: shuffle([q.a, ...q.o]) }));
}
