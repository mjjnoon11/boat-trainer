// رسومات ثنائية الأبعاد: العلامات الملاحية (للاختبار والمرجع) والخريطة الملاحية (الشاشة الجانبية وشاشة الملاح في الزورق)
import { markInfo, lightAt, PATTERNS, CHANNEL, SHOAL, ROCK, TRAIN_AREA } from '../world/marks.js';
import { HARBOR, QUAY_X } from '../world/harbor.js';
import { fwd, stbd } from '../util.js';

const C = { R: '#c8102e', G: '#00843d', B: '#151515', Y: '#f2c200', W: '#f4f4f4', BU: '#1f4fbf' };
const LC = { R: '#ff3b2b', G: '#36ff7a', W: '#fffbe8', Y: '#ffd21f', BU: '#4d8bff' };

function cone(x, cx, cy, s, up, col) { x.fillStyle = col; x.beginPath(); if (up) { x.moveTo(cx, cy - s); x.lineTo(cx + s * .8, cy + s * .4); x.lineTo(cx - s * .8, cy + s * .4); } else { x.moveTo(cx, cy + s); x.lineTo(cx + s * .8, cy - s * .4); x.lineTo(cx - s * .8, cy - s * .4); } x.closePath(); x.fill(); }

// يرسم العلامة في مستطيل (w×h) — مجسم العوامة، العلامة العلوية، وخط الماء
export function drawMark(x, type, region, w, h, opt = {}) {
  const A = region === 'A', k = w / 100, cx = w / 2, wl = h * .86;
  x.save(); x.clearRect(0, 0, w, h);
  if (opt.bg !== false) { x.fillStyle = '#0b2233'; x.fillRect(0, 0, w, h); }
  x.fillStyle = '#123a52'; x.fillRect(0, wl, w, h - wl);
  const bodyTop = h * .42, bw = 34 * k;
  const bands = (list) => { const n = list.length, hh = (wl - bodyTop) / n; list.forEach((c, i) => { x.fillStyle = C[c]; x.fillRect(cx - bw / 2, bodyTop + i * hh, bw, hh + .5); }); };
  const stripes = (a, b, n = 6) => { for (let i = 0; i < n; i++) { x.fillStyle = C[i % 2 ? b : a]; x.fillRect(cx - bw / 2 + i * bw / n, bodyTop, bw / n + .5, wl - bodyTop); } };
  const pole = (top) => { x.fillStyle = '#555'; x.fillRect(cx - 2 * k, top, 4 * k, bodyTop - top); };
  const ty = h * .2, s = 9 * k;
  switch (type) {
    case 'port': { const c = A ? 'R' : 'G'; x.fillStyle = C[c]; x.fillRect(cx - bw / 2, bodyTop + 6 * k, bw, wl - bodyTop - 6 * k); pole(ty + s); x.fillRect(cx - s * .7, ty, s * 1.4, s * 1.6); break; }
    case 'starboard': { const c = A ? 'G' : 'R'; x.fillStyle = C[c]; x.beginPath(); x.moveTo(cx, bodyTop - 4 * k); x.lineTo(cx + bw * .62, wl); x.lineTo(cx - bw * .62, wl); x.closePath(); x.fill(); pole(ty + s); cone(x, cx, ty + s * .6, s, true, C[c]); break; }
    case 'N': bands(['B', 'Y']); pole(ty); cone(x, cx, ty - s * .2, s, true, C.B); cone(x, cx, ty + s * 1.6, s, true, C.B); break;
    case 'S': bands(['Y', 'B']); pole(ty); cone(x, cx, ty + s * .2, s, false, C.B); cone(x, cx, ty + s * 2, s, false, C.B); break;
    case 'E': bands(['B', 'Y', 'B']); pole(ty); cone(x, cx, ty - s * .1, s, true, C.B); cone(x, cx, ty + s * 1.9, s, false, C.B); break;
    case 'W': bands(['Y', 'B', 'Y']); pole(ty); cone(x, cx, ty + s * .3, s, false, C.B); cone(x, cx, ty + s * 1.5, s, true, C.B); break;
    case 'isolated': bands(['B', 'R', 'B']); pole(ty); x.fillStyle = C.B; x.beginPath(); x.arc(cx, ty, s * .7, 0, 7); x.arc(cx, ty + s * 1.7, s * .7, 0, 7); x.fill(); break;
    case 'safe': stripes('R', 'W'); pole(ty); x.fillStyle = C.R; x.beginPath(); x.arc(cx, ty + s * .6, s * .8, 0, 7); x.fill(); break;
    case 'special': bands(['Y']); pole(ty); x.strokeStyle = C.Y; x.lineWidth = 4 * k; x.beginPath(); x.moveTo(cx - s, ty - s * .2); x.lineTo(cx + s, ty + s * 1.6); x.moveTo(cx + s, ty - s * .2); x.lineTo(cx - s, ty + s * 1.6); x.stroke(); break;
    case 'newdanger': stripes('BU', 'Y'); pole(ty); x.fillStyle = C.Y; x.fillRect(cx - 2.5 * k, ty - s * .5, 5 * k, s * 2.4); x.fillRect(cx - s, ty + s * .3, s * 2, 5 * k); break;
  }
  x.strokeStyle = 'rgba(0,0,0,.35)'; x.lineWidth = 1; x.strokeRect(cx - bw / 2, bodyTop, bw, wl - bodyTop);
  x.restore();
}

// ضوء العلامة ليلًا بحسب خاصيته في اللحظة t
export function drawLight(x, type, region, w, h, t) {
  const info = markInfo(type, region), c = lightAt(PATTERNS[info.pat], t);
  x.fillStyle = '#02060c'; x.fillRect(0, 0, w, h);
  x.fillStyle = '#0a1a2a'; x.fillRect(0, h * .78, w, h * .22);
  for (let i = 0; i < 40; i++) { x.fillStyle = 'rgba(255,255,255,.5)'; x.fillRect((i * 97) % w, (i * 53) % (h * .7), 1.5, 1.5); }
  if (c) {
    const g = x.createRadialGradient(w / 2, h * .45, 0, w / 2, h * .45, w * .42);
    g.addColorStop(0, '#fff'); g.addColorStop(.12, LC[c]); g.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = g; x.fillRect(0, 0, w, h);
    x.fillStyle = LC[c]; x.globalAlpha = .35; x.fillRect(w / 2 - 3, h * .78, 6, h * .2); x.globalAlpha = 1;
  }
}

// الخريطة الملاحية (شمال لأعلى)، المركز = الزورق، المدى بالأمتار لنصف العرض
export function drawChart(x, W, H, app, range = 220, compact = false) {
  const b = app.boatView || app.boat, sc = (Math.min(W, H) / 2) / range, ox = W / 2 - b.x * sc, oz = H / 2 - b.z * sc;
  const P = (wx, wz) => [ox + wx * sc, oz + wz * sc];
  x.save();
  x.fillStyle = '#0e3550'; x.fillRect(0, 0, W, H);
  // أعماق تقريبية: كلما ضحلت المياه فتح اللون
  const step = Math.max(6, Math.round(14 / Math.max(.3, sc)));
  const cell = Math.max(4, W / 70);
  for (let py = 0; py < H; py += cell) for (let px = 0; px < W; px += cell) {
    const d = app.harbor.depth((px - ox) / sc, (py - oz) / sc);
    if (d < 0) x.fillStyle = '#c9b98f'; else if (d < 1.2) x.fillStyle = '#7fc0c9'; else if (d < 3) x.fillStyle = '#3d8aa6'; else if (d < 8) x.fillStyle = '#1d5f82'; else continue;
    x.fillRect(px, py, cell + .5, cell + .5);
  }
  void step;
  // كاسرا الأمواج والأرصفة
  x.strokeStyle = '#8b8b80'; x.lineWidth = Math.max(2, 7 * sc); x.lineJoin = 'round';
  for (const s of [-1, 1]) { x.beginPath(); x.moveTo(...P(s * 130, 92)); x.lineTo(...P(s * 130, -48)); x.lineTo(...P(s * 26, -62)); x.stroke(); }
  x.strokeStyle = '#b8a77a'; x.lineWidth = Math.max(1.5, 2.4 * sc);
  x.beginPath(); x.moveTo(...P(-62, 6)); x.lineTo(...P(-62, 90)); for (let k = 0; k < 16; k++) { x.moveTo(...P(-61, 10 + 5 * k)); x.lineTo(...P(-53, 10 + 5 * k)); } x.stroke();
  x.fillStyle = '#9a9a92'; const [qx, qz] = P(QUAY_X, 8); x.fillRect(qx, qz, 10 * sc, 82 * sc);
  // القوارب الراسية
  x.fillStyle = '#d9d4c8'; for (const m of app.harbor.moored) { const [mx, mz] = P(m.x, m.z); x.beginPath(); x.arc(mx, mz, Math.max(1.5, 1.4 * sc), 0, 7); x.fill(); }
  // منطقة التدريب
  x.setLineDash([6, 5]); x.strokeStyle = '#f2c200'; x.lineWidth = 1.5;
  const [a0, b0] = P(TRAIN_AREA.x0, TRAIN_AREA.z0); x.strokeRect(a0, b0, (TRAIN_AREA.x1 - TRAIN_AREA.x0) * sc, (TRAIN_AREA.z1 - TRAIN_AREA.z0) * sc);
  // مسار القناة الموصى به
  x.strokeStyle = 'rgba(255,255,255,.35)'; x.beginPath(); CHANNEL.forEach(([cx, cz], i) => i ? x.lineTo(...P(cx, cz)) : x.moveTo(...P(cx, cz))); x.stroke(); x.setLineDash([]);
  // المياه الضحلة والصخرة
  x.strokeStyle = '#ffd21f'; x.lineWidth = 1; x.beginPath(); x.arc(...P(SHOAL.x, SHOAL.z), SHOAL.r * sc, 0, 7); x.stroke();
  x.fillStyle = '#ff5a3c'; x.beginPath(); x.arc(...P(ROCK.x, ROCK.z), Math.max(2.5, 3 * sc), 0, 7); x.fill();
  // العلامات
  const MC = { port: app.region === 'A' ? '#ff3b2b' : '#36ff7a', starboard: app.region === 'A' ? '#36ff7a' : '#ff3b2b', N: '#ffd21f', E: '#ffd21f', S: '#ffd21f', W: '#ffd21f', isolated: '#ff7a7a', safe: '#fff', special: '#f2c200', newdanger: '#4d8bff' };
  const r = Math.max(2.5, 2 * sc);
  for (const m of app.marks.list) {
    const [mx, mz] = P(m.x, m.z); if (mx < -10 || mz < -10 || mx > W + 10 || mz > H + 10) continue;
    x.fillStyle = MC[m.type] || '#fff'; x.beginPath();
    if (m.type === 'starboard') { x.moveTo(mx, mz - r * 1.3); x.lineTo(mx + r, mz + r); x.lineTo(mx - r, mz + r); } else if (m.type === 'port') x.rect(mx - r, mz - r, r * 2, r * 2); else x.arc(mx, mz, r, 0, 7);
    x.fill();
    if (!compact && m.num && sc > .5) { x.fillStyle = '#e9f3f6'; x.font = '600 11px Cairo,sans-serif'; x.textAlign = 'center'; x.fillText(m.num, mx, mz - r - 4); }
  }
  // الهدف الحالي
  const mk = app.props.marker; if (mk.visible) { const [tx, tz] = P(mk.position.x, mk.position.z); x.strokeStyle = '#3ce7d4'; x.lineWidth = 2; x.beginPath(); x.arc(tx, tz, Math.max(5, mk.scale.x * sc), 0, 7); x.stroke(); x.setLineDash([4, 4]); x.beginPath(); x.moveTo(W / 2, H / 2); x.lineTo(tx, tz); x.stroke(); x.setLineDash([]); }
  // حركة الملاحة
  const tr = app.traffic; if (tr.active) { const [tx, tz] = P(tr.x, tr.z), [fx, fz] = fwd(tr.psi); x.fillStyle = '#ffb03c'; x.beginPath(); x.moveTo(tx + fx * 9, tz + fz * 9); x.lineTo(tx - fz * 5 - fx * 5, tz + fx * 5 - fz * 5); x.lineTo(tx + fz * 5 - fx * 5, tz - fx * 5 - fz * 5); x.fill(); }
  // MOB
  if (app.mobMark) { const [mx, mz] = P(app.mobMark.x, app.mobMark.z); x.strokeStyle = '#ff4d4d'; x.lineWidth = 2; x.beginPath(); x.moveTo(mx - 7, mz - 7); x.lineTo(mx + 7, mz + 7); x.moveTo(mx + 7, mz - 7); x.lineTo(mx - 7, mz + 7); x.stroke(); x.fillStyle = '#ff4d4d'; x.font = '700 12px sans-serif'; x.textAlign = 'center'; x.fillText('MOB', mx, mz - 10); }
  // الزورق + متجه السرعة (60 ث)
  const [fx, fz] = fwd(b.psi), [sx, sz] = stbd(b.psi), cx = W / 2, cz = H / 2, L = Math.max(9, 3.3 * sc), B = Math.max(5, 1.25 * sc);
  const [vx, vz] = app.boat.earthVel(); x.strokeStyle = '#3ce7d4'; x.lineWidth = 2; x.beginPath(); x.moveTo(cx, cz); x.lineTo(cx + vx * 60 * sc, cz + vz * 60 * sc); x.stroke();
  x.fillStyle = '#ff6a13'; x.strokeStyle = '#fff'; x.lineWidth = 1.5; x.beginPath();
  x.moveTo(cx + fx * L, cz + fz * L); x.lineTo(cx - fx * L * .7 + sx * B, cz - fz * L * .7 + sz * B); x.lineTo(cx - fx * L * .7 - sx * B, cz - fz * L * .7 - sz * B); x.closePath(); x.fill(); x.stroke();
  // البوصلة ومقياس المسافة
  x.fillStyle = '#fff'; x.font = '800 14px sans-serif'; x.textAlign = 'center'; x.fillText('N', W - 16, 20); x.beginPath(); x.moveTo(W - 16, 26); x.lineTo(W - 21, 38); x.lineTo(W - 11, 38); x.fill();
  const bar = range >= 400 ? 100 : 50; x.strokeStyle = '#fff'; x.lineWidth = 2; x.beginPath(); x.moveTo(10, H - 12); x.lineTo(10 + bar * sc, H - 12); x.stroke(); x.font = '600 11px sans-serif'; x.textAlign = 'left'; x.fillText(bar + ' m', 12, H - 18);
  x.restore();
  void HARBOR;
}
