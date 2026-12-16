// ديناميكا زورق RIB بثلاث درجات حرية (اندفاع، انحراف جانبي، انعراج) مع محرك خارجي بتوجيه الدفع.
// القوى في إطار الجسم؛ ندمج السرعة في إطار الأرض، واقتران الكتلة المضافة يُحسب بالنسبة للماء.
// الدفع يتبع متجه المحرك (زاوية δ)، والمقاومة الهيدروديناميكية تحسب بالسرعة النسبية للماء (التيار)،
// والريح بالسرعة الظاهرية، مع منحنى "حدبة الانزلاق" (planing hump) لزورق سريع.
import { clamp, fwd, stbd, wrapPi, D2R, closestOnOBB } from '../util.js';

export const SPEC = {
  m: 1350, Iz: 6800, L: 6.5, B: 2.5, draft: .55,
  idle: 750, maxRpm: 5800, revMaxRpm: 3200,
  Ts: 8600, Ka: 170,          // دفع ساكن (نيوتن) ومعامل انخفاض الدفع مع السرعة
  xEngine: -3.1, maxDelta: 35 * D2R, wheelLock: 540, // دورة ونصف لكل جانب
  detent: .1,                  // منطقة الحياد في الذراع
};

const approach = (value, target, dt, tau) => value + (target - value) * -Math.expm1(-dt / tau);

const R_hull = u => { // مقاومة البدن (نيوتن). للخلف: مقاومة المؤخرة العريضة (Transom) أعلى بكثير
  const a = Math.abs(u);
  if (u < 0) return -(168 * a * a + 67 * a);
  const hump = 1150 * Math.exp(-(((a - 6.5) / 2.6) ** 2)) * clamp(a / 2, 0, 1);
  return 14 * a * a + hump + 45 * a;
};

export class BoatPhysics {
  constructor() { this.reset(0, 0, 0); }

  reset(x, z, psi) {
    Object.assign(this, { x, z, psi, u: 0, v: 0, r: 0, rpm: 0, gear: 'N', engineOn: false, killCord: false, lifejacket: false, navLights: false,
      lever: 0, wheel: 0, delta: 0, damage: 0, moored: null, neutralSince: 0, lastGear: 'N', grounded: false, contacts: 0, t: 0, prop: 0, shaftRpm: 0, thrust: 0 });
  }

  // أحداث تُجمع ليقرأها نظام التقييم والصوت
  get events() { return this._ev || (this._ev = []); }

  startEngine() {
    if (this.engineOn) { this.engineOn = false; this.events.push({ t: 'engineOff' }); return; }
    if (!this.killCord) { this.events.push({ t: 'startBlocked', why: 'kill' }); return; }
    if (Math.abs(this.lever) > SPEC.detent) { this.events.push({ t: 'startBlocked', why: 'gear' }); return; }
    this.engineOn = true; this.rpm = SPEC.idle; this.events.push({ t: 'engineOn' });
  }
  toggleKill() {
    this.killCord = !this.killCord;
    if (!this.killCord && this.engineOn) { this.engineOn = false; this.events.push({ t: 'killStop' }); }
    this.events.push({ t: 'kill', on: this.killCord });
  }

  step(dt, env, world) {
    this.t += dt;
    const S = SPEC;
    // ----- المحرك والتعشيق -----
    const lv = this.lever, a = Math.abs(lv);
    const gear = !this.engineOn ? 'N' : lv > S.detent ? 'F' : lv < -S.detent ? 'R' : 'N';
    if (gear !== this.gear) {
      if (gear === 'N') this.neutralSince = this.t;
      else {
        const dwell = this.t - this.neutralSince;
        if (this.gear !== 'N' || (this.lastGear !== 'N' && this.lastGear !== gear && dwell < .6)) this.events.push({ t: 'shiftFault', rpm: this.rpm }); // تحويل مباشر أو توقف قصير في الحياد
        if (this.rpm > 1300) this.events.push({ t: 'shiftHighRpm', rpm: this.rpm });
        this.lastGear = gear;
      }
      this.gear = gear;
    }
    const lim = gear === 'R' ? S.revMaxRpm : S.maxRpm;
    const target = !this.engineOn ? 0 : gear === 'N' ? S.idle : S.idle + clamp((a - S.detent) / (1 - S.detent), 0, 1) * (lim - S.idle);
    this.rpm = approach(this.rpm, target, dt, target > this.rpm ? .55 : .35);
    // سرعة عمود المروحة المكافئة لدورات المحرك، بإشارة اتجاه الدوران. الحياد يفصل الدفع ولا يوقف الدوران لحظيًا.
    const shaftTarget = gear === 'F' ? this.rpm : gear === 'R' ? -Math.min(this.rpm, S.revMaxRpm) : 0;
    this.shaftRpm = approach(this.shaftRpm, shaftTarget, dt, gear === 'N' ? .12 : .22);
    // ----- التوجيه -----
    this.delta = clamp(this.wheel / S.wheelLock, -1, 1) * S.maxDelta;
    // ----- السرعات النسبية -----
    const [fx, fz] = fwd(this.psi), [sx, sz] = stbd(this.psi);
    const [cx, cz] = env.current;
    const ur = this.u - (cx * fx + cz * fz), vr = this.v - (cx * sx + cz * sz);
    // الدفع
    const n = this.shaftRpm / S.maxRpm;
    let T = 0;
    if (gear === 'F' && n > 0) T = Math.max(-300, S.Ts * n * n - S.Ka * n * ur);
    else if (gear === 'R' && n < 0) { const nr = -this.shaftRpm / S.revMaxRpm; T = -(S.Ts * .4 * nr * nr + 60 * nr * Math.max(ur, 0)); }
    this.thrust = T;
    const XT = T * Math.cos(this.delta), YT = -T * Math.sin(this.delta), NT = YT * S.xEngine;
    // البدن
    const au = Math.abs(ur);
    const XH = -R_hull(ur) * (1 + this.damage * .9); // البدن المتضرر يحمل ماءً ويقاوم أكثر
    const YH = -(260 * vr + 950 * vr * Math.abs(vr) + 150 * au * vr);
    const NH = -(700 + 1050 * au) * this.r - 9000 * this.r * Math.abs(this.r) - 60 * au * vr;
    // الريح (قوة وعزم يدير المقدمة بعيدًا عن الريح)
    const [wx, wz] = env.wind;
    const Vx = this.u * fx + this.v * sx, Vz = this.u * fz + this.v * sz;
    const awx = wx - Vx, awz = wz - Vz, uw = awx * fx + awz * fz, vw = awx * sx + awz * sz;
    const XW = .5 * 1.225 * .7 * 2.4 * uw * Math.abs(uw), YW = .5 * 1.225 * 1.0 * 4.6 * vw * Math.abs(vw), NW = YW * .45;
    // اضطراب الأمواج
    const sea2 = env.sea ** 2, wn = Math.sin(this.t * .9) * Math.sin(this.t * .37 + 1);
    const XS = -sea2 * 30 * ur * (1 + Math.sin(this.t * 1.7)) * .5;
    const NS = sea2 * 120 * wn * (1 + au * .05), YS = sea2 * 90 * Math.sin(this.t * .63);
    // التكامل
    const mx = S.m * 1.05, my = S.m * 1.6;
    const X = XT + XH + XW + XS, Y = YT + YH + YW + YS, N = NT + NH + NW + NS;
    // دوران المحاور لا يغير السرعة الأرضية؛ اقتران الكتلة المضافة يعتمد على جريان الماء حول البدن.
    const ax = (X + (my - mx) * vr * this.r) / mx;
    const ay = (Y + (my - mx) * ur * this.r) / my;
    let vx = Vx + (ax * fx + ay * sx) * dt, vz = Vz + (ax * fz + ay * sz) * dt;
    this.r += (N / S.Iz) * dt;
    // التصاق بالمربط (الحبال مربوطة)
    if (this.moored) {
      const m = this.moored, k = 1 - Math.exp(-dt * 3);
      this.x += (m.x - this.x) * k; this.z += (m.z - this.z) * k; this.psi += wrapPi(m.psi - this.psi) * k;
      vx *= .8; vz *= .8; this.r *= .8;
    }
    // الموضع
    this.x += vx * dt; this.z += vz * dt; this.psi = wrapPi(this.psi + this.r * dt);
    this.setEarthVel(vx, vz);
    this.prop += n * dt * 40;
    this.collide(world, dt);
    this.ground(world, dt);
  }

  earthVel() { const [fx, fz] = fwd(this.psi), [sx, sz] = stbd(this.psi); return [this.u * fx + this.v * sx, this.u * fz + this.v * sz]; }
  setEarthVel(vx, vz) { const [fx, fz] = fwd(this.psi), [sx, sz] = stbd(this.psi); this.u = vx * fx + vz * fz; this.v = vx * sx + vz * sz; }
  // نقاط هيكل الزورق (دوائر على طول الخط المركزي): [المسافة للأمام، نصف القطر]
  hullPoints() { return [[2.85, .45], [1.9, .95], [.6, 1.3], [-.8, 1.32], [-2.3, 1.3], [-2.95, 1.25]]; }

  collide(world, dt) {
    const [fx, fz] = fwd(this.psi), I = SPEC.Iz, m = SPEC.m;
    for (const [s, rad] of this.hullPoints()) {
      const px = this.x + fx * s, pz = this.z + fz * s;
      for (const o of world.colliders) {
        if (Math.abs(px - o.x) > o.hx + o.hz + 3 || Math.abs(pz - o.z) > o.hx + o.hz + 3) continue;
        const [qx, qz] = closestOnOBB(px, pz, o);
        let dx = px - qx, dz = pz - qz, d = Math.hypot(dx, dz);
        if (d >= rad) continue;
        if (d < 1e-4) { dx = px - o.x; dz = pz - o.z; d = Math.hypot(dx, dz) || 1; }
        const nx = dx / d, nz = dz / d, pen = rad - d;
        this.x += nx * pen; this.z += nz * pen;
        // سرعة نقطة التلامس
        const rx = qx - this.x, rz = qz - this.z;
        let [vx, vz] = this.earthVel();
        const cvx = vx - this.r * rz, cvz = vz + this.r * rx; // ω × r في المستوى (r موجبة مع عقارب الساعة)
        const vn = cvx * nx + cvz * nz;
        if (vn < 0) {
          const rn = rx * nz - rz * nx, j = -(1 + o.e) * vn / (1 / m + rn * rn / I);
          vx += j * nx / m; vz += j * nz / m; this.r += j * rn / I;
          // احتكاك مماسي
          const tx = -nz, tz = nx, vt = vx * tx + vz * tz; vx -= vt * tx * .15; vz -= vt * tz * .15;
          this.setEarthVel(vx, vz);
          if (-vn > .08) this.events.push({ t: 'contact', speed: -vn, kind: o.kind, x: qx, z: qz, obj: o });
        }
      }
    }
  }

  ground(world, dt) {
    const [fx, fz] = fwd(this.psi);
    let g = false;
    for (const s of [2.4, 0, -2.6]) if (world.depth(this.x + fx * s, this.z + fz * s) < SPEC.draft) g = true;
    if (g) {
      const sp = Math.hypot(this.u, this.v);
      if (!this.grounded && sp > .3) this.events.push({ t: 'ground', speed: sp });
      this.u *= Math.exp(-dt * 4); this.v *= Math.exp(-dt * 4); this.r *= Math.exp(-dt * 4);
    }
    this.grounded = g;
  }
}
