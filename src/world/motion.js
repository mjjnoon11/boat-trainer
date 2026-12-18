// Exact critically damped response for a target held over this render step.
import { fwd, stbd, clamp } from '../util.js';

export function advanceSpring(state, target, dt, frequency) {
  const offset = state.value - target;
  const slope = state.velocity + frequency * offset;
  const decay = Math.exp(-frequency * dt);
  state.value = target + (offset + slope * dt) * decay;
  state.velocity = (state.velocity - frequency * slope * dt) * decay;
  return state.value;
}

// تقدير وضعية الهيكل فوق سطح الماء من أربع نقاط حول البدن:
// ميلان المقدمة/المؤخرة من فرق متوسط الارتفاع أمام/خلف، والميلان الجانبي من فرق اليمين/اليسار،
// مع رفع الانزلاق (planing) وميل الريح الجانبي والميل داخل الانعطاف.
export function hullAttitude(ocean, t, x, z, psi, boat, u, wind, out) {
  const [fx, fz] = fwd(psi), [sx, sz] = stbd(psi), fl = 2.55, hw = 1.08;
  const hFL = ocean.height(x + fx * fl - sx * hw, z + fz * fl - sz * hw, t);
  const hFR = ocean.height(x + fx * fl + sx * hw, z + fz * fl + sz * hw, t);
  const hAL = ocean.height(x - fx * fl - sx * hw, z - fz * fl - sz * hw, t);
  const hAR = ocean.height(x - fx * fl + sx * hw, z - fz * fl + sz * hw, t);
  const hC = ocean.height(x, z, t);
  const trim = u > 0 ? .11 * Math.exp(-(((u - 6.8) / 3) ** 2)) + .04 * clamp((u - 9) / 7, 0, 1) : 0;
  const turn = clamp(boat.r * clamp(u, 0, 20) * .033, -.22, .22);
  const windSide = wind ? wind[0] * sx + wind[1] * sz : 0;
  const heel = clamp(windSide * .007, -.04, .04);
  out.pitch = Math.atan2(((hFL + hFR) - (hAL + hAR)) * .5, fl * 2) * .86 + trim;
  out.roll = Math.atan2(((hFR + hAR) - (hFL + hAL)) * .5, hw * 2) * .76 - turn - heel;
  out.heave = (hFL + hFR + hAL + hAR + hC * 2) / 6 + .15 * clamp((u - 7) / 8, 0, 1) - .04;
  if (boat.moored) { out.pitch *= .9; out.roll *= .9; }
  return out;
}

export function makeEmissionBudget() {
  let fraction = 0;
  return {
    take(rate, dt) {
      fraction += rate * dt;
      const whole = Math.floor(fraction);
      fraction -= whole;
      return whole;
    },
    reset() { fraction = 0; },
  };
}
