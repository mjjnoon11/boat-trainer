// أدوات رياضية وملاحية مشتركة
// نظام الإحداثيات: x = شرق، z = جنوب (الشمال = ‎-z)، y = أعلى.
// الاتجاه (heading) بالراديان ملاحيًا: 0 = شمال، π/2 = شرق، ويزداد مع عقارب الساعة.
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const wrapPi = a => Math.atan2(Math.sin(a), Math.cos(a));
export const D2R = Math.PI / 180, R2D = 180 / Math.PI, MS2KN = 1.943844, KN2MS = 1 / 1.943844;
export const fwd = psi => [Math.sin(psi), -Math.cos(psi)];
export const stbd = psi => [Math.cos(psi), Math.sin(psi)];
export const bearing = (dx, dz) => Math.atan2(dx, -dz);
export const hdgDeg = psi => ((psi * R2D) % 360 + 360) % 360;
export const pad3 = n => String(Math.round(n) % 360).padStart(3, '0');
export const fmtTime = s => { if (s == null || !isFinite(s)) return '—'; const m = Math.floor(s / 60), r = s - m * 60; return m + ':' + (r < 10 ? '0' : '') + r.toFixed(1); };
export const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const store = {
  get(k, d) { try { const v = localStorage.getItem('mbt.' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem('mbt.' + k, JSON.stringify(v)); } catch (e) { /* التخزين غير متاح */ } },
};

export function rng(seed) {
  return () => { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// تقاطع قطعتين مستقيمتين ab و cd
export function segX(ax, az, bx, bz, cx, cz, dx, dz) {
  const r1x = bx - ax, r1z = bz - az, r2x = dx - cx, r2z = dz - cz, den = r1x * r2z - r1z * r2x;
  if (Math.abs(den) < 1e-9) return false;
  const t = ((cx - ax) * r2z - (cz - az) * r2x) / den, u = ((cx - ax) * r1z - (cz - az) * r1x) / den;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1;
}

// صندوق موجّه (OBB): مركز x,z ونصف أبعاد hx (على محور الزاوية a) و hz
export function makeOBB(x, z, hx, hz, a = 0, kind = 'wall', e = 0.2) {
  return { x, z, hx, hz, a, c: Math.cos(a), s: Math.sin(a), kind, e };
}
export function setOBB(o, x, z, a) { o.x = x; o.z = z; o.a = a; o.c = Math.cos(a); o.s = Math.sin(a); }
export function closestOnOBB(px, pz, o) {
  const dx = px - o.x, dz = pz - o.z;
  const lu = clamp(dx * o.c + dz * o.s, -o.hx, o.hx), lv = clamp(-dx * o.s + dz * o.c, -o.hz, o.hz);
  return [o.x + lu * o.c - lv * o.s, o.z + lu * o.s + lv * o.c];
}
export function insideOBB(px, pz, o, margin = 0) {
  const dx = px - o.x, dz = pz - o.z;
  return Math.abs(dx * o.c + dz * o.s) <= o.hx + margin && Math.abs(-dx * o.s + dz * o.c) <= o.hz + margin;
}

// تحويل وصف الريح/التيار إلى متجه سرعة (م/ث)
export const windVec = (fromDeg, kn) => { const f = fwd(fromDeg * D2R); return [-f[0] * kn * KN2MS, -f[1] * kn * KN2MS]; };
export const currentVec = (toDeg, kn) => { const f = fwd(toDeg * D2R); return [f[0] * kn * KN2MS, f[1] * kn * KN2MS]; };
