// سيناريوهات التدريب ومشغّلها: كل تمرين سلسلة خطوات، مع مراقبات دائمة للسلامة والسرعة والعلامات والتصادم.
import { T } from '../i18n.js';
import { SAY } from '../voice/lines.js';
import { Assessment, Records } from './assess.js';
import { MS2KN, R2D, D2R, fwd, stbd, wrapPi, bearing, segX, makeOBB, insideOBB, clamp, windVec, currentVec } from '../util.js';
import { SPEC } from '../boat/physics.js';
import { HARBOR, QUAY_X } from '../world/harbor.js';
import { SHOAL, SAFE_WATER, TRAIN_AREA } from '../world/marks.js';
import { buildQuiz } from './quiz.js';
import { S } from '../settings.js';

const kn = b => Math.hypot(b.u, b.v) * MS2KN;
const LABEL = { lifejacket: T('ارتداء سترة النجاة (J)', 'Put on the lifejacket (J)'), kill: T('توصيل حبل الإيقاف (K)', 'Attach the kill cord (K)'), engine: T('تشغيل المحرك على الحياد (E)', 'Start the engine in neutral (E)'), lights: T('أضواء الملاحة (L)', 'Navigation lights (L)'), unmoor: T('فك الحبال (U)', 'Release the lines (U)') };

// ---------- خطوات قابلة لإعادة الاستخدام ----------
const SHORT = { lifejacket: T('سترة النجاة', 'the lifejacket'), kill: T('حبل الإيقاف', 'the kill cord'), engine: T('تشغيل المحرك', 'starting the engine'), lights: T('الأضواء', 'the lights'), unmoor: T('فك الحبال', 'releasing the lines') };
// الإجراءات تُنفَّذ خطوة بخطوة: المدرّب ينطق الخطوة الحالية وتومض الهالة حول أداتها؛ تنفيذ خطوة لاحقة قبل السابقة خطأ إجرائي
const checklist = items => ({ kind: 'checklist',
  text: T('إجراءات ما قبل الإبحار — نفّذها بالترتيب', 'Pre-departure checks — do them in order'), items,
  start() { this.cur = -1; this.warned = {}; },
  update(c) {
    const b = c.boat, st = { lifejacket: b.lifejacket, kill: b.killCord, engine: b.engineOn, lights: b.navLights, unmoor: !b.moored };
    this.list = items.map(i => ({ key: i, done: st[i], label: LABEL[i] }));
    const n = items.findIndex(i => !st[i]);
    if (n >= 0) for (let j = n + 1; j < items.length; j++) {
      const k = items[j];
      if (st[k] && !this.warned[k]) {
        this.warned[k] = 1;
        // فك الحبال مبكرًا له خطؤه الخاص عند تنفيذه (runner.action)
        if (k !== 'unmoor') c.A.fault('ord' + k, `${T('خطأ في ترتيب الإجراءات: ', 'Checks out of order: ')}${SHORT[k]} ${T('قبل', 'before')} ${SHORT[items[n]]}`, 3, 'proc', { once: true });
        c.snd.warn(); c.sayParts([SAY.order, SAY['ck_' + items[n]]]); this.cur = n;
      }
    }
    if (n !== this.cur) { this.cur = n; if (n >= 0) c.queue(SAY['ck_' + items[n]]); }
    return n < 0;
  },
});
const reach = (x, z, r, text, opt = {}) => ({ kind: 'reach',
  text, x, z, r, slow: opt.slow, start(c) { c.props.showMarker(x, z, r, opt.color); },
  update(c) { const d = Math.hypot(c.boat.x - x, c.boat.z - z); this.live = `${T('المسافة إلى الهدف', 'Distance to target')} ${d.toFixed(0)} ${T('م', 'm')}`; if (d < r && (!opt.slow || kn(c.boat) < opt.slow)) { c.props.hideMarker(); return true; } },
});
const dockFinger = berth => ({ kind: 'dockFinger', berth,
  text: T('ادخل المربط المضاء بالمقدمة، توقف داخله دون اصطدام، ثم ضع الذراع على الحياد', 'Enter the lit berth bow first, stop inside without hitting anything, then put the lever in neutral'),
  start(c) { c.props.showBox(berth.x, berth.z, berth.hx, berth.hz, 0); this.hold = 0; this.box = makeOBB(berth.x, berth.z, berth.hx + .4, berth.hz - .15, 0); },
  update(c, dt) {
    const b = c.boat, [fx, fz] = fwd(b.psi);
    const inside = insideOBB(b.x + fx * 3, b.z + fz * 3, this.box) && insideOBB(b.x - fx * 3, b.z - fz * 3, this.box);
    const err = Math.abs(wrapPi(b.psi - berth.psi)) * R2D, sp = Math.hypot(b.u, b.v);
    this.live = `${inside ? T('داخل المربط', 'Inside the berth') : T('خارج المربط', 'Outside the berth')} ${T('— انحراف', '— heading error')} ${err.toFixed(0)}${T('° — السرعة', '° — speed')} ${(sp * MS2KN).toFixed(1)} ${T('عقدة', 'kn')}`;
    if (inside && err < 12 && sp < .2 && b.gear === 'N') this.hold += dt; else this.hold = 0;
    if (this.hold > 3) { c.A.note(`${T('إرساء ناجح بانحراف', 'Successful berthing, heading error')} ${err.toFixed(0)}°`); b.moored = { x: b.x, z: b.z, psi: b.psi }; c.props.hideBox(); return true; }
  },
});
const dockAlongside = h => ({ kind: 'dockAlongside', h,
  text: T('أرسِ الزورق جانبًا على الرصيف بين القاربين، موازيًا للرصيف وعلى مسافة أقل من متر، ثم الحياد', 'Berth alongside the quay between the two boats, parallel and less than a metre off, then neutral'),
  start(c) { const zc = (h.zMin + h.zMax) / 2, hz = (h.zMax - h.zMin) / 2; c.props.showBox(QUAY_X - 1.9, zc, 1.3, hz, 0); this.box = makeOBB(QUAY_X - 1.85, zc, .75, hz, 0); this.hold = 0; },
  update(c, dt) {
    const b = c.boat, [fx, fz] = fwd(b.psi);
    const inside = insideOBB(b.x + fx * 2.9, b.z + fz * 2.9, this.box) && insideOBB(b.x - fx * 2.9, b.z - fz * 2.9, this.box);
    const err = Math.min(Math.abs(wrapPi(b.psi)), Math.abs(wrapPi(b.psi - Math.PI))) * R2D, gap = QUAY_X - (b.x + 1.25), sp = Math.hypot(b.u, b.v);
    this.live = `${T('المسافة عن الرصيف', 'Distance off the quay')} ${Math.max(0, gap).toFixed(1)} ${T('م — انحراف', 'm — heading error')} ${err.toFixed(0)}${T('° — السرعة', '° — speed')} ${(sp * MS2KN).toFixed(1)} ${T('عقدة', 'kn')}`;
    if (inside && err < 10 && sp < .2 && b.gear === 'N') this.hold += dt; else this.hold = 0;
    if (this.hold > 3) { c.A.note(`${T('إرساء جانبي ناجح: مسافة', 'Successful alongside berthing: distance')} ${gap.toFixed(1)} ${T('م وانحراف', 'm, heading error')} ${err.toFixed(0)}°`); b.moored = { x: b.x, z: b.z, psi: b.psi }; c.props.hideBox(); return true; }
  },
});
const figure8 = (A, B) => ({ kind: 'figure8',
  A, B,
  text: T('نفّذ الرقم 8: دُر حول العوامة الأولى مع عقارب الساعة ثم حول الثانية عكسها، بسرعة لا تتجاوز 6 عقد', 'Figure of eight: circle the first buoy clockwise, then the second anticlockwise, at no more than 6 knots'),
  start(c) { this.b = [c.props.addBuoy(...A), c.props.addBuoy(...B)]; this.k = 0; this.acc = 0; this.prev = null; c.props.showMarker(A[0], A[1], 4, '#ffb03c'); },
  update(c) {
    const b = c.boat, C = this.k === 0 ? A : B, dx = b.x - C[0], dz = b.z - C[1], d = Math.hypot(dx, dz);
    if (d < 1.9) c.A.fault('buoyhit' + this.k, T('لمس عوامة التدريب', 'Touched a training buoy'), 4, 'control', { once: true });
    if (kn(b) > 6.5) c.A.fault('f8speed', T('سرعة زائدة في تمرين المناورة البطيئة', 'Too fast in the low-speed exercise'), 5, 'control', { once: true });
    if (d > 3 && d < 32) { const a = bearing(dx, dz); if (this.prev != null) this.acc += wrapPi(a - this.prev); this.prev = a; } else this.prev = null;
    const need = this.k === 0 ? 1 : -1;
    this.live = `${T('العوامة', 'Buoy')} ${this.k + 1}: ${Math.round(Math.max(0, this.acc * need) / (2 * Math.PI) * 100)}${T('% من الدورة', '% of the circle')} ${need > 0 ? T('(مع عقارب الساعة)', '(clockwise)') : T('(عكس عقارب الساعة)', '(anticlockwise)')}`;
    if (this.acc * need >= 2 * Math.PI) { this.k++; this.acc = 0; this.prev = null; c.snd.ok(); if (this.k === 1) { c.say(SAY.f8next); c.props.showMarker(B[0], B[1], 4, '#ffb03c'); } }
    if (this.k >= 2) { c.props.hideMarker(); return true; }
  },
});
const holdStation = (x, z, r, dur) => ({ kind: 'holdStation',
  x, z, r, dur,
  text: `${T('ثبّت الزورق داخل الدائرة', 'Hold the boat inside the circle for')} ${dur} ${T('ثانية رغم الريح والتيار (استخدم التعشيق القصير)', 'seconds despite wind and current (use short bursts of gear)')}`,
  start(c) { c.props.showMarker(x, z, r, '#ffd23c'); this.h = 0; },
  update(c, dt) { const d = Math.hypot(c.boat.x - x, c.boat.z - z); this.h = d < r ? this.h + dt : Math.max(0, this.h - dt * 2); this.live = `${T('داخل الدائرة:', 'Inside the circle:')} ${this.h.toFixed(0)} / ${dur} ${T('ث', 's')}`; if (this.h >= dur) { c.props.hideMarker(); return true; } },
});
const slalom = (x0, z0, psiDeg, n, gap) => ({ kind: 'slalom',
  text: `${T('تمرين التعرّج: مرّ بين', 'Slalom: pass between')} ${n} ${T('عوامات بالتناوب يمينًا ويسارًا بسرعة لا تقل عن 15 عقدة', 'buoys alternating right and left at no less than 15 knots')}`,
  start(c) {
    const p = psiDeg * D2R, [fx, fz] = fwd(p); this.f = [fx, fz]; this.o = [x0, z0]; this.s = []; this.i = 0;
    for (let i = 0; i < n; i++) { const s = 60 + i * gap; this.s.push(s); c.props.addBuoy(x0 + fx * s, z0 + fz * s); }
    c.props.showMarker(x0, z0, 10, '#ffb03c');
  },
  update(c) {
    const b = c.boat, [fx, fz] = this.f, [sx, sz] = [-fz, fx], dx = b.x - this.o[0], dz = b.z - this.o[1], along = dx * fx + dz * fz, lat = -(dx * sx + dz * sz);
    if (this.i < this.s.length) {
      const bx = this.o[0] + fx * this.s[this.i], bz = this.o[1] + fz * this.s[this.i];
      if (Math.hypot(b.x - bx, b.z - bz) < 1.9) c.A.fault('slhit' + this.i, T('لمس عوامة التعرّج', 'Touched a slalom buoy'), 4, 'control', { once: true });
      const side = this.i % 2 ? -1 : 1; // 1 = العوامة على يسار الزورق (الزورق يمرّ على يمينها). lat > 0 تعني أن الزورق يسار خط العوامات
      this.live = `${T('العوامة', 'Buoy')} ${this.i + 1}/${this.s.length} ${T('— مرّ وهي على', '— pass with it on your')} ${side > 0 ? T('يسارك', 'left') : T('يمينك', 'right')} — ${kn(b).toFixed(0)} ${T('عقدة', 'kn')}`;
      if (along > this.s[this.i]) {
        if (Math.sign(lat) !== -side || Math.abs(lat) > 20) c.A.fault('slside' + this.i, `${T('تجاوز العوامة', 'Passed buoy')} ${this.i + 1} ${T('من الجهة الخطأ أو بعيدًا عنها', 'on the wrong side or too wide')}`, 6, 'control');
        if (kn(b) < 15) c.A.fault('slspd' + this.i, `${T('السرعة عند العوامة', 'Speed at buoy')} ${this.i + 1} ${T('أقل من 15 عقدة', 'below 15 knots')}`, 2, 'control');
        this.i++; c.snd.click();
      }
    }
    if (this.i >= 1) c.props.hideMarker();
    return this.i >= this.s.length;
  },
});
const estop = () => ({ kind: 'estop',
  text: T('زد السرعة فوق 20 عقدة على خط مستقيم وانتظر أمر "توقف طارئ"', 'Get above 20 knots in a straight line and wait for the "emergency stop" command'), phase: 0, tA: 0, wait: 2 + Math.random() * 4,
  update(c, dt) {
    const b = c.boat, v = kn(b);
    if (this.phase === 0) { this.live = `${T('السرعة', 'Speed')} ${v.toFixed(0)} ${T('عقدة', 'kn')}`; if (v > 20) { this.tA += dt; if (this.tA > this.wait) { this.phase = 1; this.t0 = c.A.t; this.x0 = b.x; this.z0 = b.z; c.snd.alarm(); c.say(SAY.estop); this.text = T('توقف طارئ! أعد الذراع للحياد ثم استخدم الخلف بحذر حتى تتوقف', 'Emergency stop! Lever to neutral, then use astern carefully until stopped'); } } else this.tA = 0; return; }
    const t = c.A.t - this.t0;
    if (this.react == null && Math.abs(b.lever) <= SPEC.detent) { this.react = t; c.A.note(`${T('زمن الاستجابة للتوقف الطارئ', 'Emergency stop reaction time')} ${t.toFixed(2)} ${T('ث', 's')}`, t < 1.2); if (t > 1.5) c.A.fault('esreact', T('استجابة بطيئة لأمر التوقف الطارئ', 'Slow reaction to the emergency stop command'), 5, 'control'); }
    this.live = `${T('زمن', 'Time')} ${t.toFixed(1)} ${T('ث — السرعة', 's — speed')} ${v.toFixed(1)} ${T('عقدة', 'kn')}`;
    if (v < 1) { const d = Math.hypot(b.x - this.x0, b.z - this.z0); c.A.note(`${T('مسافة التوقف', 'Stopping distance')} ${d.toFixed(0)} ${T('م خلال', 'm in')} ${t.toFixed(1)} ${T('ث', 's')}`); c.A.metric('stopDist', d); if (d > 50) c.A.fault('esdist', T('مسافة توقف طويلة (المرجع أقل من 50 م من 30 عقدة)', 'Long stopping distance (reference under 50 m from 30 knots)'), 4, 'control'); c.snd.ok(); return true; }
    if (t > 25) { c.A.fault('estime', T('لم يتوقف الزورق في الوقت المطلوب', 'The boat did not stop in the required time'), 8, 'control'); return true; }
  },
});
const avoid = () => ({ kind: 'avoid',
  text: T('حافظ على سرعة فوق 15 عقدة — سيظهر عائق طافٍ فجأة، انعطف إلى الجهة المشار إليها', 'Hold above 15 knots — a floating obstacle will appear suddenly; turn to the side shown'), phase: 0, tA: 0,
  update(c, dt) {
    const b = c.boat, v = kn(b), P = c.props;
    if (this.phase === 0) {
      this.live = `${T('السرعة', 'Speed')} ${v.toFixed(0)} ${T('عقدة', 'kn')}`;
      if (v > 15) this.tA += dt; else this.tA = 0;
      if (this.tA > 2.5) {
        const [fx, fz] = fwd(b.psi), d = 80; this.side = Math.random() < .5 ? 1 : -1; this.o = [b.x + fx * d, b.z + fz * d]; this.f = [fx, fz];
        P.obstacle.position.set(this.o[0], 0, this.o[1]); P.obstacle.rotation.y = -b.psi + .4; P.obstacle.visible = true;
        P.setArrow(this.side > 0 ? T('يمين ⟵', 'Right ⟶') : T('⟶ يسار', '⟵ Left'), this.side > 0 ? '#0a8f4a' : '#c8102e'); P.arrow.visible = true; P.arrow.position.set(this.o[0], 7, this.o[1]);
        this.col = makeOBB(this.o[0], this.o[1], 1.4, 3.2, b.psi - .4, 'rock', .2); c.harbor.colliders.push(this.col);
        c.snd.alarm(); c.say(this.side > 0 ? SAY.obsR : SAY.obsL); this.phase = 1; this.minD = 1e9;
      }
      return;
    }
    const dx = this.o[0] - b.x, dz = this.o[1] - b.z, d = Math.hypot(dx, dz);
    if (d < this.minD) { this.minD = d; const [sx, sz] = stbd(b.psi); this.latAt = dx * sx + dz * sz; }
    this.live = `${T('المسافة إلى العائق', 'Distance to obstacle')} ${d.toFixed(0)} ${T('م', 'm')}`;
    const along = -(dx * this.f[0] + dz * this.f[1]);
    if (along > 15) {
      P.obstacle.visible = P.arrow.visible = false; const k = c.harbor.colliders.indexOf(this.col); if (k >= 0) c.harbor.colliders.splice(k, 1);
      if (this.minD < 4) c.A.fault('avclose', T('مسافة تجنّب غير آمنة من العائق', 'Unsafe clearance from the obstacle'), 10, 'safety');
      else if (this.minD < 7) c.A.fault('avclose2', T('تجنّب العائق بمسافة ضيقة', 'Avoided the obstacle with little clearance'), 4, 'control');
      const okSide = this.side > 0 ? this.latAt < 0 : this.latAt > 0; // الانعطاف يمينًا يجعل العائق على اليسار
      if (!okSide) c.A.fault('avside', T('الانعطاف إلى الجهة المعاكسة للأمر', 'Turned the opposite way to the command'), 6, 'control');
      c.A.note(`${T('أقرب مسافة من العائق', 'Closest distance to the obstacle')} ${this.minD.toFixed(1)} ${T('م', 'm')}`); return true;
    }
  },
});
const mob = () => ({ kind: 'mob',
  text: T('أبحر بسرعة 10–15 عقدة — كن مستعدًا لحالة سقوط شخص في البحر', 'Cruise at 10–15 knots — be ready for a person falling overboard'), phase: 0, tA: 0,
  update(c, dt) {
    const b = c.boat, v = kn(b), P = c.props;
    if (this.phase === 0) {
      this.live = `${T('السرعة', 'Speed')} ${v.toFixed(0)} ${T('عقدة', 'kn')}`;
      this.tA = v > 9 ? this.tA + dt : 0;
      if (this.tA > 4 + Math.random() * 3) {
        const [fx, fz] = fwd(b.psi), [sx, sz] = stbd(b.psi); this.side = Math.random() < .5 ? 1 : -1;
        this.p = [b.x - fx * 4 + sx * this.side * 1.6, b.z - fz * 4 + sz * this.side * 1.6];
        P.dummy.visible = true; P.dummy.position.set(this.p[0], 0, this.p[1]);
        this.t0 = c.A.t; this.phase = 1; this.hold = 0; this.pressed = false; this.kicked = false;
        c.snd.alarm(); c.say(this.side > 0 ? SAY.mobS : SAY.mobP);
        this.text = `${T('رجل في الماء جهة', 'Man overboard on the')} ${this.side > 0 ? T('الميمنة', 'starboard side') : T('الميسرة', 'port side')}${T('! اضغط MOB، أبعد المؤخرة عنه، ثم عد وانتشله من الجانب والمحرك على الحياد', '! Press MOB, swing the stern away, then come back and recover from the side with the engine in neutral')}`;
      }
      return;
    }
    const t = c.A.t - this.t0, w = c.env.wind, cu = c.env.current;
    this.p[0] += (cu[0] + w[0] * .03) * dt; this.p[1] += (cu[1] + w[1] * .03) * dt; P.dummy.position.x = this.p[0]; P.dummy.position.z = this.p[1];
    if (!this.kicked && t < 3 && Math.sign(b.wheel) === this.side && Math.abs(b.wheel) > 80) { this.kicked = true; c.A.note(T('أبعدت المؤخرة عن الشخص فورًا', 'Swung the stern away from the person immediately')); }
    if (!this.kickChecked && t >= 3) { this.kickChecked = true; if (!this.kicked) c.A.fault('mobkick', T('لم تُدر الدفة نحو جهة الشخص لإبعاد المروحة عنه', 'Did not turn the wheel towards the person to keep the propeller away'), 5, 'safety'); }
    if (!this.pressed && t > 8 && !this.mobLate) { this.mobLate = true; c.A.fault('mobbtn', T('لم يُفعَّل زر MOB في الملاح خلال 8 ثوانٍ', 'MOB button not pressed on the plotter within 8 seconds'), 6, 'proc'); }
    const [fx, fz] = fwd(b.psi), [sx, sz] = stbd(b.psi), dx = this.p[0] - b.x, dz = this.p[1] - b.z, d = Math.hypot(dx, dz);
    const s = dx * fx + dz * fz, l = dx * sx + dz * sz, ds = Math.hypot(this.p[0] - (b.x - fx * 3.2), this.p[1] - (b.z - fz * 3.2));
    if (t > 4 && ds < 4.5 && b.engineOn && b.gear !== 'N') c.A.fault('mobprop', T('المروحة معشّقة قرب الشخص في الماء — خطر إصابة بالغ', 'Propeller in gear near the person in the water — serious injury risk'), 40, 'safety', { once: true, critical: true });
    if (t > 4 && d < 15 && v > 3) c.A.fault('mobfast', T('سرعة اقتراب عالية من الشخص في الماء', 'Approach speed too high near the person in the water'), 5, 'control', { once: true });
    if (t > 240) c.A.fault('mobslow', T('تجاوز زمن الانتشال 4 دقائق', 'Recovery took longer than 4 minutes'), 8, 'time', { once: true });
    this.live = `${T('الشخص على بعد', 'Person is')} ${d.toFixed(0)} ${T('م —', 'm away —')} ${v.toFixed(1)} ${T('عقدة —', 'kn —')} ${b.gear === 'N' ? T('حياد', 'neutral') : b.gear === 'F' ? T('أمام', 'ahead') : T('خلف', 'astern')}`;
    const ok = t > 4 && s > -1.2 && s < 2.8 && Math.abs(l) > .8 && Math.abs(l) < 3 && Math.hypot(b.u, b.v) < .5 && b.gear === 'N';
    this.hold = ok ? this.hold + dt : 0;
    if (this.hold > 2) {
      const windFrom = bearing(-w[0], -w[1]), diff = Math.abs(wrapPi(b.psi - windFrom)) * R2D;
      if (Math.hypot(w[0], w[1]) > 2 && diff > 70) c.A.fault('mobwind', T('الاقتراب النهائي لم يكن مقابل الريح', 'Final approach was not into the wind'), 4, 'control'); else c.A.note(T('اقتراب نهائي صحيح مقابل الريح', 'Correct final approach into the wind'));
      c.A.note(`${T('تم انتشال الشخص خلال', 'Person recovered in')} ${t.toFixed(0)} ${T('ث', 's')}`); c.A.metric('mobTime', t); P.dummy.visible = false; c.snd.ok(); return true;
    }
  },
  action(c, name) { if (name === 'mob' && this.phase === 1 && !this.pressed) { this.pressed = true; const t = c.A.t - this.t0; c.A.note(`${T('تفعيل زر MOB بعد', 'MOB button pressed after')} ${t.toFixed(1)} ${T('ث', 's')}`, t <= 5); if (t > 5 && !this.mobLate) c.A.fault('mobbtn2', T('تأخر تفعيل زر MOB', 'MOB button pressed late'), 3, 'proc'); } },
});
const quiz = (region) => ({ kind: 'quiz',
  text: T('اختبار العلامات الملاحية والأضواء وقواعد الطريق', 'Navigation marks, lights and rules of the road quiz'), isQuiz: true,
  start(c) { this.qs = buildQuiz(region, 10); this.i = 0; this.correct = 0; this.answered = null; c.ui.quiz(this); },
  answer(c, opt) {
    if (this.answered) return; const q = this.qs[this.i], ok = opt === q.a; this.answered = { opt, ok };
    if (ok) { this.correct++; c.snd.ok(); } else { c.snd.warn(); c.A.fault('q' + this.i, `${T('إجابة خاطئة:', 'Wrong answer:')} ${q.q} ${T('— الصحيح:', '— correct:')} ${q.a}`, 0, 'nav'); }
    c.ui.quiz(this);
    setTimeout(() => { this.i++; this.answered = null; if (this.i >= this.qs.length) { c.A.metric('quizScore', this.correct / this.qs.length * 100); this.finished = true; } c.ui.quiz(this); }, ok ? 1100 : 2600);
  },
  update() { return this.finished; },
});

// ---------- تعريف التمارين ----------
export function scenarioList(app) {
  const H = app.harbor, B3 = H.berths[3], BT = H.berths[H.TARGET_BERTH];
  const atBerth = b => ({ x: b.x, z: b.z, psi: b.psi, moored: true, cold: true });
  const N = app.marks.cardinals.find(m => m.type === 'N');
  return [
    { id: 'prep', title: T('إجراءات ما قبل الإبحار والمغادرة', 'Pre-departure checks and leaving the berth'), icon: '①', time: 300, timeLimit: 300,
      brief: T('الزورق مربوط في المرسى والمحرك مطفأ. نفّذ إجراءات السلامة بالترتيب الصحيح، ثم اخرج من المربط للخلف ببطء وتوجه إلى نقطة التجمع في الحوض.', 'The boat is moored in the marina with the engine off. Carry out the safety checks in the correct order, then reverse slowly out of the berth and head to the muster point in the basin.'),
      skills: [T('ترتيب إجراءات السلامة', 'Order of safety checks'), T('حبل الإيقاف الطارئ', 'Emergency kill cord'), T('التشغيل على الحياد', 'Starting in neutral'), T('الخروج للخلف من المربط', 'Reversing out of the berth')],
      start: atBerth(B3), steps: () => [checklist(['lifejacket', 'kill', 'engine', 'unmoor']), reach(10, 40, 8, T('اخرج من المربط للخلف ببطء ثم توجه إلى الدائرة في الحوض', 'Reverse slowly out of the berth, then head to the circle in the basin'))] },
    { id: 'slow', title: T('المناورة بالسرعة المنخفضة وتثبيت الموقع', 'Low-speed manoeuvring and station keeping'), icon: '②', timeLimit: 480,
      brief: T('داخل حوض الميناء: نفّذ الرقم 8 حول عوامتين بالتعشيق والدفة، ثم ثبّت الزورق في دائرة صغيرة 20 ثانية مع تأثير الريح والتيار.', 'In the harbour basin: perform a figure of eight around two buoys using gear and helm, then hold the boat in a small circle for 20 seconds against wind and current.'),
      skills: [T('التحكم بالتعشيق القصير', 'Control with short bursts of gear'), T('نصف قطر الدوران', 'Turning radius'), T('تأثير الريح والتيار', 'Effect of wind and current'), T('تثبيت الموقع', 'Station keeping')],
      start: { x: 10, z: 70, psi: 0 }, steps: () => [figure8([-5, 20], [35, 20]), holdStation(45, 55, 4, 20)] },
    { id: 'berth', title: T('الإرساء في مربط بين أصابع المرسى', 'Berthing in a finger berth'), icon: '③', timeLimit: 300,
      brief: T('ادخل المربط المحدد بالمقدمة بين أصابع المرسى العائم. التلامس الخفيف مع المصدات مقبول (أقل من 0.35 م/ث)، والاصطدام بالقوارب الراسية خطأ جسيم.', 'Enter the marked berth bow first between the floating pontoon fingers. Light contact with the fenders is acceptable (under 0.35 m/s); hitting moored boats is a serious fault.'),
      skills: [T('الاقتراب البطيء', 'Slow approach'), T('تقدير الانجراف', 'Judging drift'), T('التوقف بالخلف', 'Stopping with astern'), T('سرعة التلامس الآمنة', 'Safe contact speed')],
      start: { x: 5, z: 40, psi: 270 * D2R }, steps: () => [dockFinger(BT)] },
    { id: 'along', title: T('الإرساء الجانبي على الرصيف بين قاربين', 'Alongside berthing on the quay between two boats'), icon: '④', timeLimit: 360,
      brief: T('أرسِ الزورق جانبًا على الرصيف الشرقي في الفراغ بين قاربين راسيين. الأسلوب المعتاد: اقتراب بزاوية 20–30° ثم إدخال المقدمة ودفع المؤخرة بالدفة والخلف.', 'Berth alongside the east quay in the gap between two moored boats. Usual technique: approach at 20–30°, put the bow in, then bring the stern in with helm and astern.'),
      skills: [T('زاوية الاقتراب', 'Approach angle'), T('التحكم بالمؤخرة بالخلف', 'Controlling the stern with astern'), T('الإرساء الموازي', 'Parallel berthing'), T('الريح العرضية', 'Crosswind')],
      start: { x: 55, z: -20, psi: 160 * D2R }, steps: () => [dockAlongside(H.ALONGSIDE)] },
    { id: 'channel', title: T('الملاحة في القناة نهارًا (خروج)', 'Daytime channel navigation (outbound)'), icon: '⑤', timeLimit: 600, channel: true, traffic: true,
      brief: `${T('اخرج من الميناء بحد سرعة', 'Leave the harbour at a speed limit of')} ${S.speedLimit} ${T('عقد، واتبع القناة المحددة بالعلامات الجانبية حتى علامة المياه الآمنة. انتبه: عند الخروج تنعكس جهة العلامات الجانبية. احذر من السفينة القادمة.', 'knots and follow the channel marked by lateral marks to the safe water mark. Note: when outbound the lateral marks are on the opposite sides. Watch for the incoming vessel.')}`,
      skills: [T('العلامات الجانبية (IALA)', 'Lateral marks (IALA)'), T('حد السرعة', 'Speed limit'), T('المرور بأمان مع سفينة قادمة', 'Passing an incoming vessel safely'), T('الوصول لعلامة المياه الآمنة', 'Reaching the safe water mark')],
      start: { x: 0, z: 20, psi: 0 }, steps: () => [reach(0, -95, 14, T('اخرج من مدخل الميناء بسرعة لا تتجاوز حد السرعة', 'Leave the harbour entrance without exceeding the speed limit')), reach(38, -335, 18, T('اتبع القناة مع انعطافها شرقًا بين العلامات الجانبية', 'Follow the channel as it bends east between the lateral marks')), reach(SAFE_WATER[0], SAFE_WATER[1] + 30, 25, T('تابع القناة حتى علامة المياه الآمنة', 'Continue along the channel to the safe water mark'))] },
    { id: 'night', title: T('الملاحة الليلية والدخول إلى الميناء', 'Night navigation and entering harbour'), icon: '⑥', timeLimit: 720, channel: true, traffic: true, tod: 'night',
      brief: T('ليلًا: شغّل أضواء الملاحة، وتعرّف على العلامات من خصائص أضوائها، وادخل الميناء عبر القناة حتى نقطة الوصول في الحوض. اتجاه الدخول هو اتجاه الترقيم.', 'At night: switch on the navigation lights, identify the marks by their light characteristics, and enter the harbour through the channel to the arrival point in the basin. Entering is the direction of buoyage.'),
      skills: [T('أضواء الملاحة', 'Navigation lights'), T('خصائص الأضواء الليلية', 'Night light characteristics'), T('الدخول باتجاه الترقيم', 'Entering in the direction of buoyage'), T('تمييز أضواء السفن', 'Recognising vessel lights')],
      start: { x: 0, z: -650, psi: 180 * D2R }, steps: () => [reach(38, -335, 18, T('شغّل أضواء الملاحة (L) وادخل القناة متتبعًا أضواء العلامات حتى منعطفها', 'Switch on the navigation lights (L) and enter the channel following the mark lights to the bend')), reach(0, -40, 14, T('تابع القناة حتى مدخل الميناء', 'Continue along the channel to the harbour entrance')), reach(10, 40, 10, T('تقدم ببطء إلى نقطة الوصول داخل الحوض', 'Proceed slowly to the arrival point in the basin'), { slow: 5 })] },
    { id: 'fast', title: T('المناورات السريعة: التعرّج والتوقف الطارئ والتجنّب', 'Fast manoeuvres: slalom, emergency stop and avoidance'), icon: '⑦', timeLimit: 480,
      brief: T('في منطقة التدريب (العلامات الصفراء الخاصة): تعرّج بين العوامات بسرعة، ثم توقف طارئ عند الأمر، ثم تجنّب عائق يظهر فجأة.', 'In the training area (yellow special marks): slalom between buoys at speed, then make an emergency stop on command, then avoid an obstacle that appears suddenly.'),
      skills: [T('التحكم بالسرعة العالية', 'High-speed control'), T('زمن الاستجابة', 'Reaction time'), T('مسافة التوقف', 'Stopping distance'), T('الانعطاف الطارئ', 'Emergency turn')],
      start: { x: -460, z: -320, psi: 0, speed: 8 }, steps: () => [slalom(-460, -320, 0, 6, 36), estop(), avoid()] },
    { id: 'mob', title: T('انتشال شخص سقط في البحر (MOB)', 'Man overboard recovery (MOB)'), icon: '⑧', timeLimit: 330,
      brief: T('سيسقط شخص في البحر دون إنذار. اضغط زر MOB (M)، أدر الدفة نحو جهته لإبعاد المروحة، عد إليه واقترب مقابل الريح ببطء، وأوقف المحرك على الحياد عند الانتشال.', 'A person will fall overboard without warning. Press MOB (M), turn the wheel towards their side to keep the propeller away, come back, approach slowly into the wind, and put the engine in neutral for the recovery.'),
      skills: [T('رد الفعل الفوري', 'Immediate reaction'), T('حماية الشخص من المروحة', 'Protecting the person from the propeller'), T('الاقتراب مقابل الريح', 'Approaching into the wind'), T('الإيقاف على الحياد', 'Neutral at recovery')],
      start: { x: -250, z: -700, psi: 90 * D2R, speed: 6 }, steps: () => [mob()] },
    { id: 'quiz', title: T('اختبار العلامات والأضواء وقواعد الطريق', 'Marks, lights and rules of the road quiz'), icon: '⑨', quiz: true,
      brief: T('10 أسئلة عشوائية: أسماء العلامات الملاحية وطريقة التعامل معها، خصائص الأضواء الليلية، أضواء السفن وقواعد منع التصادم.', '10 random questions: names of navigation marks and how to pass them, night light characteristics, vessel lights and collision regulations.'),
      skills: ['IALA A/B', T('العلامات الجهوية', 'Cardinal marks'), T('أضواء السفن', 'Vessel lights'), T('قواعد الطريق', 'Rules of the road')],
      start: { x: 0, z: -250, psi: 0 }, steps: () => [quiz(S.region)] },
    { id: 'exam', title: T('الاختبار النهائي الشامل', 'Comprehensive final exam'), icon: '★', timeLimit: 1500, channel: true, traffic: true,
      brief: T('تقييم شامل: إجراءات ما قبل الإبحار، الخروج من المربط والميناء، القناة، المرور شمال العلامة الشمالية، توقف طارئ، انتشال شخص من الماء، ثم العودة والإرساء الجانبي.', 'Full assessment: pre-departure checks, leaving the berth and harbour, the channel, passing north of the north cardinal, an emergency stop, recovering a person from the water, then returning and berthing alongside.'),
      skills: [T('كل المهارات السابقة', 'All previous skills')],
      start: atBerth(B3), steps: () => [checklist(['lifejacket', 'kill', 'engine', 'unmoor']), reach(0, -95, 14, T('اخرج من الميناء ملتزمًا بحد السرعة', 'Leave the harbour within the speed limit')),
        reach(38, -335, 18, T('اتبع القناة مع انعطافها بين العلامات الجانبية', 'Follow the channel round its bend between the lateral marks')), reach(0, -515, 16, T('تابع القناة حتى نهايتها', 'Continue to the end of the channel')), reach(15, -610, 18, T('اخرج متجاوزًا علامة المياه الآمنة (اتركها على يسارك)', 'Leave past the safe water mark (keep it on your left)')),
        reach(N.x, N.z - 65, 18, T('اتجه إلى النقطة شمال العلامة الجهوية الشمالية — المياه الآمنة في شمالها', 'Head for the point north of the north cardinal mark — safe water lies to its north')),
        estop(), mob(), reach(-25, -640, 15, T('عد إلى غرب علامة المياه الآمنة لبدء الدخول', 'Return to the west of the safe water mark to begin the approach')), reach(0, -515, 16, T('ادخل القناة باتجاه الترقيم', 'Enter the channel in the direction of buoyage')), reach(38, -335, 18, T('تابع القناة مع انعطافها', 'Follow the channel round its bend')), reach(0, -95, 16, T('تابع القناة حتى مدخل الميناء', 'Continue along the channel to the harbour entrance')), dockAlongside(H.ALONGSIDE)] },
  ];
}

// ---------- المشغّل ----------
export class Runner {
  constructor(app) { this.app = app; this.active = false; }
  get ctx() { const a = this.app; return { app: a, boat: a.boat, A: this.A, props: a.props, harbor: a.harbor, marks: a.marks, env: a.env, snd: a.snd, ui: a.ui, say: t => a.snd.say(t), sayParts: p => a.snd.sayParts(p), queue: t => a.snd.queue(t), t: a.simT }; }

  start(scn) {
    const a = this.app; this.scn = scn; this.A = new Assessment(scn);
    a.applyEnv(scn); a.props.clear(); a.traffic.stop();
    const st = scn.start, b = a.boat; b.reset(st.x, st.z, st.psi);
    a.controls.wheel = 0; a.controls.lever = 0;
    if (st.moored) b.moored = { x: st.x, z: st.z, psi: st.psi };
    if (!st.cold) { b.lifejacket = true; b.killCord = true; b.engineOn = true; b.rpm = SPEC.idle; b.navLights = (scn.tod || S.tod) !== 'day' && scn.id !== 'night'; }
    if (st.speed) { b.u = st.speed; a.controls.lever = .35; b.gear = 'F'; b.lastGear = 'F'; }
    if (scn.traffic) a.traffic.start([[45, -720], [0, -520], [38, -380], [38, -290], [0, -170]], 3.6);
    this.steps = scn.steps(); this.si = -1; this.active = true; this.lastContact = new Map(); this.overT = 0; this.spdN = 0; this.slamN = 0; this.slamFaultT = -99; this.trafficT = -99;
    a.ui.resetFeed(); a.snd.say(scn.title + '. ' + scn.brief);
    this.next();
  }
  next() {
    this.si++;
    if (this.si >= this.steps.length) { this.finish(true); return; }
    const s = this.steps[this.si]; if (s.start) s.start(this.ctx);
    if (this.si > 0 && !s.isQuiz) { this.app.snd.ok(); this.app.snd.say(s.text); }
  }
  get step() { return this.active ? this.steps[this.si] : null; }

  phys(prev, dt) {
    if (!this.active) return;
    const c = this.ctx, b = this.app.boat; this.A.t += dt;
    if (!this.scn.quiz) this.monitors(c, prev, dt);
    const s = this.step; if (s && s.update(c, dt, prev)) this.next();
    if (!this.active) return;
    if (this.A.critical) this.finish(false, this.A.critical);
    else if (this.scn.timeLimit && this.A.t > this.scn.timeLimit) this.finish(false, T('انتهى الوقت المحدد للتمرين', 'The exercise time limit has expired'));
  }

  monitors(c, prev, dt) {
    const b = c.boat, A = this.A, v = kn(b), night = (this.scn.tod || S.tod) !== 'day';
    const moving = v > 1.2 && !b.moored;
    if (moving && !b.lifejacket) A.fault('lj', T('الإبحار دون ارتداء سترة النجاة', 'Underway without a lifejacket'), 10, 'safety', { once: true });
    if (moving && night && !b.navLights) A.fault('nav', T('الإبحار ليلًا دون أضواء الملاحة', 'Underway at night without navigation lights'), 10, 'safety', { once: true });
    // حد السرعة داخل الميناء
    const inH = b.x > HARBOR.x0 && b.x < HARBOR.x1 && b.z > HARBOR.z0 - 20 && b.z < HARBOR.z1;
    if (inH && v > S.speedLimit + .5) { this.overT += dt; if (this.overT > 4) { this.overT = 0; if ((this.spdN = (this.spdN || 0) + 1) <= 5) A.fault('spd' + Math.floor(A.t), `${T('تجاوز حد السرعة داخل الميناء (', 'Harbour speed limit exceeded (')}${v.toFixed(1)} ${T('عقدة)', 'kn)')}`, 2, 'nav'); } } else this.overT = Math.max(0, this.overT - dt);
    // العلامات
    if (this.scn.channel || this.scn.id === 'exam') {
      for (const p of c.marks.pairs) {
        const P = p.port, Q = p.stbd, dx = P.x - Q.x, dz = P.z - Q.z, L = Math.hypot(dx, dz), ux = dx / L * 30, uz = dz / L * 30; // المرور خارج العلامة على بعد 30 م منها
        if (segX(prev.x, prev.z, b.x, b.z, P.x, P.z, P.x + ux, P.z + uz)) A.fault('w' + P.num + Math.floor(A.t / 20), `${T('مرور من الجهة الخطأ لـ', 'Passed on the wrong side of')}${P.info.name} ${T('رقم', 'No.')} ${P.num}`, 10, 'nav');
        if (segX(prev.x, prev.z, b.x, b.z, Q.x, Q.z, Q.x - ux, Q.z - uz)) A.fault('w' + Q.num + Math.floor(A.t / 20), `${T('مرور من الجهة الخطأ لـ', 'Passed on the wrong side of')}${Q.info.name} ${T('رقم', 'No.')} ${Q.num}`, 10, 'nav');
      }
      for (const m of c.marks.cardinals) if (segX(prev.x, prev.z, b.x, b.z, m.x, m.z, SHOAL.x, SHOAL.z)) A.fault('card' + m.type + Math.floor(A.t / 20), `${T('مرور من الجهة الخطأ لـ', 'Passed on the wrong side of')}${m.info.name}`, 12, 'nav');
    }
    const iso = c.marks.isolated; if (Math.hypot(b.x - iso.x, b.z - iso.z) < 20) A.fault('iso', T('اقتراب خطير من علامة الخطر المعزول', 'Dangerous approach to the isolated danger mark'), 8, 'nav', { once: true });
    const tr = this.app.traffic;
    if (tr.active && Math.hypot(b.x - tr.x, b.z - tr.z) < 14 && A.t - this.trafficT > 40) { this.trafficT = A.t; A.fault('cpa' + Math.floor(A.t), T('مسافة غير آمنة من سفينة أخرى (أقل من 14 م بين المركزين)', 'Unsafe distance from another vessel (under 14 m between centres)'), 10, 'nav'); }
    // منطقة التدريب
    void TRAIN_AREA;
  }

  event(ev) {
    if (!this.active || this.scn.quiz) return;
    const A = this.A, b = this.app.boat;
    switch (ev.t) {
      case 'contact': {
        const key = ev.obj, last = this.lastContact.get(key) || -9; this.lastContact.set(key, A.t); if (A.t - last < 1.5) return;
        const s = ev.speed, boat = ev.kind === 'boat';
        A.metric('maxContact', Math.max(A.metrics.maxContact || 0, s));
        if (boat) { if (s > 2) A.fault('c' + A.t, `${T('اصطدام شديد بقارب (', 'Heavy collision with a boat (')}${s.toFixed(2)} ${T('م/ث)', 'm/s)')}`, 30, 'safety', { critical: true }); else A.fault('c' + A.t, `${T('اصطدام بقارب راسٍ (', 'Collision with a moored boat (')}${s.toFixed(2)} ${T('م/ث)', 'm/s)')}`, s < .4 ? 6 : 12, 'safety'); }
        else if (s <= .35) A.note(`${T('تلامس خفيف مقبول (', 'Light acceptable contact (')}${s.toFixed(2)} ${T('م/ث)', 'm/s)')}`);
        else if (s <= .8) A.fault('c' + A.t, `${T('تلامس قوي مع', 'Hard contact with')} ${ev.kind === 'rock' ? T('الصخور', 'the rocks') : T('الرصيف', 'the quay')} (${s.toFixed(2)} ${T('م/ث)', 'm/s)')}`, 5, 'control');
        else if (s <= 2.2) A.fault('c' + A.t, `${T('اصطدام بـ', 'Collision with')}${ev.kind === 'rock' ? T('الصخور', 'the rocks') : T('الرصيف', 'the quay')} (${s.toFixed(2)} ${T('م/ث)', 'm/s)')}`, 12, 'safety');
        else A.fault('c' + A.t, `${T('اصطدام عنيف (', 'Violent collision (')}${s.toFixed(2)} ${T('م/ث)', 'm/s)')}`, 30, 'safety', { critical: true });
        break;
      }
      case 'ground': A.fault('g' + Math.floor(A.t), `${T('جنوح في المياه الضحلة بسرعة', 'Grounding in shallow water at')} ${(ev.speed * MS2KN).toFixed(1)} ${T('عقدة', 'kn')}`, ev.speed > 1.5 ? 30 : 15, 'nav', { critical: ev.speed > 1.5 }); break;
      case 'shiftFault': A.fault('sf' + Math.floor(A.t), T('تحويل مباشر بين الأمام والخلف دون التوقف في الحياد', 'Direct shift between ahead and astern without pausing in neutral'), 4, 'control'); break;
      case 'shiftHighRpm': A.fault('sh' + Math.floor(A.t), T('تعشيق والمحرك على دورات مرتفعة', 'Gear engaged at high revs'), 4, 'control'); break;
      case 'startBlocked': A.fault('sb' + ev.why, ev.why === 'kill' ? T('محاولة التشغيل دون توصيل حبل الإيقاف', 'Tried to start without the kill cord attached') : T('محاولة تشغيل المحرك والذراع ليس على الحياد', 'Tried to start with the lever not in neutral'), 3, 'proc', { once: true }); break;
      case 'killStop': if (Math.hypot(b.u, b.v) > 1) A.note(T('توقف المحرك بفصل حبل الإيقاف أثناء الحركة', 'Engine stopped by pulling the kill cord while moving'), false); break;
      case 'markHit': A.fault('mk' + (ev.num || ev.name) + Math.floor(A.t / 15), `${T('اصطدام بـ', 'Collision with')}${ev.name}${ev.num ? T(' رقم ', ' No. ') + ev.num : ''} (${ev.speed.toFixed(1)} ${T('م/ث)', 'm/s)')}`, ev.speed > 1.5 ? 10 : 5, 'nav'); break;
      case 'personHit': A.fault('person', `${T('اصطدام البدن بالشخص في الماء (', 'Hull struck the person in the water (')}${ev.speed.toFixed(1)} ${T('م/ث)', 'm/s)')}`, 40, 'safety', { once: true, critical: true }); break;
      case 'leak': A.note(`${T('تسرّب مياه بعد الاصطدامات — سلامة البدن', 'Water ingress after collisions — hull integrity')} ${Math.round(ev.hull)}%`, false); break;
      case 'slam': {
        this.slamN = (this.slamN || 0) + 1; A.metric('slams', this.slamN); A.metric('maxG', Math.max(A.metrics.maxG || 1, ev.g));
        const recent = this.app.dyn.slams.length;
        if (recent >= 4 && ev.g > 2.2 && A.t - (this.slamFaultT ?? -99) > 45) { this.slamFaultT = A.t; A.fault('slam' + Math.floor(A.t), `${T('ارتطام متكرر بالأمواج (', 'Repeated wave slamming (')}${ev.g.toFixed(1)}${T('G) — السرعة غير مناسبة لحالة البحر', 'G) — speed not suited to the sea state')}`, 5, 'control'); }
        break;
      }
    }
  }

  action(name) {
    if (!this.active) return;
    const b = this.app.boat, A = this.A;
    if (name === 'unmoor' && !this.scn.quiz) {
      if (!b.engineOn) A.fault('um1', T('فك الحبال قبل تشغيل المحرك', 'Released the lines before starting the engine'), 6, 'proc', { once: true });
      if (!b.lifejacket) A.fault('um2', T('فك الحبال قبل ارتداء سترة النجاة', 'Released the lines before putting on the lifejacket'), 6, 'safety', { once: true });
    }
    const s = this.step; if (s && s.action) s.action(this.ctx, name);
  }

  finish(ok, reason) {
    if (!this.active) return;
    this.active = false; this.A.completed = ok; this.A.ended = true;
    if (reason) this.A.note(T('سبب الإنهاء: ', 'Reason for ending: ') + reason, false);
    const dyn = this.app.dyn; if (dyn) { this.A.metric('hull', dyn.hull); this.A.metric('maxG', Math.max(this.A.metrics.maxG || 1, dyn.gMax)); }
    const r = this.A.report(); Records.add(r);
    this.app.props.hideMarker(); this.app.props.hideBox();
    if (r.pass) this.app.snd.done(); else this.app.snd.warn();
    this.app.snd.say(SAY.end); // الدرجة تُعرض على الشاشة فقط ولا تُنطق
    this.app.ui.results(r);
  }
  abort() { if (this.active) { this.active = false; this.app.props.clear(); this.app.traffic.stop(); } }
}
