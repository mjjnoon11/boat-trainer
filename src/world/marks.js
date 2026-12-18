// العلامات الملاحية وفق نظام IALA للمنطقتين A و B:
// الأشكال، الألوان، العلامات العلوية (Topmarks)، وخصائص الأضواء الليلية بتوقيتها الصحيح.
import { T } from '../i18n.js';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const COL = { R: '#c8102e', G: '#00843d', B: '#141414', Y: '#f2c200', W: '#f2f2f2', BU: '#1f4fbf', O: '#ff6a13' };
const LC = { R: '#ff2a1a', G: '#25ff6a', W: '#fffbe8', Y: '#ffd21f', BU: '#3d7bff' };

// نمط الضوء: [[المدة, اللون أو null للانطفاء], ...] ومجموع المدد = الدورة
const q = (n, tailOff) => { const a = []; for (let i = 0; i < n; i++) a.push([.3, 'W'], [i === n - 1 && tailOff ? tailOff : .7, null]); return a; };
export const PATTERNS = {
  FlR4: [[.5, 'R'], [3.5, null]], FlG4: [[.5, 'G'], [3.5, null]],
  Q: [[.3, 'W'], [.7, null]],
  Q3: q(3, 7.7),
  Q6LFl: [...q(6), [2, 'W'], [7, null]],
  Q9: q(9, 6.7),
  Fl2: [[.5, 'W'], [.5, null], [.5, 'W'], [3.5, null]],
  LFl10: [[2, 'W'], [8, null]],
  FlY5: [[.5, 'Y'], [4.5, null]],
  AlBuY: [[1, 'BU'], [.5, null], [1, 'Y'], [.5, null]],
  FlR3: [[.6, 'R'], [2.4, null]], FlG3: [[.6, 'G'], [2.4, null]],
};
export function lightAt(pat, t) {
  const per = pat.reduce((s, p) => s + p[0], 0); let x = ((t % per) + per) % per;
  for (const p of pat) { if (x < p[0]) return p[1]; x -= p[0]; }
  return null;
}

// معلومات كل نوع (بحسب المنطقة للعلامات الجانبية)
export function markInfo(type, region = 'A') {
  const A = region === 'A';
  const I = {
    port: { name: T('علامة جانبية يسرى (Port)', 'Port lateral mark'), colour: A ? T('أحمر', 'Red') : T('أخضر', 'Green'), shape: T('أسطوانية (Can)', 'Can'), top: A ? T('أسطوانة حمراء', 'Red can') : T('أسطوانة خضراء', 'Green can'), light: A ? T('أحمر — Fl R 4s', 'Red — Fl R 4s') : T('أخضر — Fl G 4s', 'Green — Fl G 4s'), pat: A ? 'FlR4' : 'FlG4',
      pass: T('عند الدخول باتجاه الميناء (اتجاه الترقيم) اتركها على يسارك، وعند الخروج على يمينك.', 'When entering harbour (direction of buoyage) keep it on your left; when leaving, on your right.') },
    starboard: { name: T('علامة جانبية يمنى (Starboard)', 'Starboard lateral mark'), colour: A ? T('أخضر', 'Green') : T('أحمر', 'Red'), shape: T('مخروطية (Cone)', 'Cone'), top: A ? T('مخروط أخضر رأسه للأعلى', 'Green cone, point up') : T('مخروط أحمر رأسه للأعلى', 'Red cone, point up'), light: A ? T('أخضر — Fl G 4s', 'Green — Fl G 4s') : T('أحمر — Fl R 4s', 'Red — Fl R 4s'), pat: A ? 'FlG4' : 'FlR4',
      pass: T('عند الدخول باتجاه الميناء اتركها على يمينك، وعند الخروج على يسارك.', 'When entering harbour keep it on your right; when leaving, on your left.') },
    N: { name: T('علامة جهوية شمالية (North Cardinal)', 'North cardinal mark'), colour: T('أسود فوق أصفر', 'Black over yellow'), shape: T('عمودية/عصوية', 'Pillar / spar'), top: T('مخروطان رأساهما للأعلى', 'Two cones, points up'), light: T('أبيض — Q (وميض سريع متواصل)', 'White — Q (continuous quick flash)'), pat: 'Q', pass: T('المياه الآمنة في شمالها — مُرّ من شمال العلامة.', 'Safe water lies to its north — pass north of the mark.') },
    E: { name: T('علامة جهوية شرقية (East Cardinal)', 'East cardinal mark'), colour: T('أسود مع حزام أصفر', 'Black with a yellow band'), shape: T('عمودية/عصوية', 'Pillar / spar'), top: T('مخروطان متقابلان بالقاعدة (معيّن)', 'Two cones base to base (diamond)'), light: T('أبيض — Q(3) 10s', 'White — Q(3) 10s'), pat: 'Q3', pass: T('المياه الآمنة في شرقها — مُرّ من شرق العلامة.', 'Safe water lies to its east — pass east of the mark.') },
    S: { name: T('علامة جهوية جنوبية (South Cardinal)', 'South cardinal mark'), colour: T('أصفر فوق أسود', 'Yellow over black'), shape: T('عمودية/عصوية', 'Pillar / spar'), top: T('مخروطان رأساهما للأسفل', 'Two cones, points down'), light: T('أبيض — Q(6)+LFl 15s', 'White — Q(6)+LFl 15s'), pat: 'Q6LFl', pass: T('المياه الآمنة في جنوبها — مُرّ من جنوب العلامة.', 'Safe water lies to its south — pass south of the mark.') },
    W: { name: T('علامة جهوية غربية (West Cardinal)', 'West cardinal mark'), colour: T('أصفر مع حزام أسود', 'Yellow with a black band'), shape: T('عمودية/عصوية', 'Pillar / spar'), top: T('مخروطان متلاقيان بالرأس (كأس)', 'Two cones point to point (wineglass)'), light: T('أبيض — Q(9) 15s', 'White — Q(9) 15s'), pat: 'Q9', pass: T('المياه الآمنة في غربها — مُرّ من غرب العلامة.', 'Safe water lies to its west — pass west of the mark.') },
    isolated: { name: T('علامة خطر معزول (Isolated Danger)', 'Isolated danger mark'), colour: T('أسود مع حزام أحمر عريض', 'Black with a broad red band'), shape: T('عمودية/عصوية', 'Pillar / spar'), top: T('كرتان سوداوان', 'Two black spheres'), light: T('أبيض — Fl(2) 5s', 'White — Fl(2) 5s'), pat: 'Fl2', pass: T('خطر صغير تحتها مباشرة والمياه صالحة حولها — ابتعد عنها بمسافة آمنة.', 'A small danger lies right beneath it with navigable water around — keep a safe distance.') },
    safe: { name: T('علامة مياه آمنة (Safe Water)', 'Safe water mark'), colour: T('خطوط عمودية حمراء وبيضاء', 'Red and white vertical stripes'), shape: T('كروية أو عمودية', 'Spherical or pillar'), top: T('كرة حمراء واحدة', 'Single red sphere'), light: T('أبيض — LFl 10s', 'White — LFl 10s'), pat: 'LFl10', pass: T('المياه صالحة حولها (منتصف القناة أو نقطة الاقتراب) — يمكن المرور من أي جانب، والمعتاد تركها على اليسار.', 'Navigable water all around (mid-channel or landfall) — may be passed either side, usually kept on the left.') },
    special: { name: T('علامة خاصة (Special Mark)', 'Special mark'), colour: T('أصفر', 'Yellow'), shape: T('اختياري', 'Optional'), top: T('علامة X صفراء', 'Yellow X'), light: T('أصفر — Fl Y 5s', 'Yellow — Fl Y 5s'), pat: 'FlY5', pass: T('تحدد منطقة أو معلمًا خاصًا (منطقة تدريب، كابلات، مزارع سمكية) — راجع الخريطة البحرية.', 'Marks a special area or feature (training area, cables, fish farms) — check the chart.') },
    newdanger: { name: T('علامة خطر جديد (Emergency Wreck)', 'New danger mark (Emergency Wreck)'), colour: T('خطوط عمودية زرقاء وصفراء', 'Blue and yellow vertical stripes'), shape: T('عمودية/عصوية', 'Pillar / spar'), top: T('صليب أصفر قائم', 'Upright yellow cross'), light: T('أزرق وأصفر بالتناوب — Al.Bu.Y 3s', 'Alternating blue and yellow — Al.Bu.Y 3s'), pat: 'AlBuY', pass: T('خطر جديد غير مثبت في الخرائط — ابتعد عنه وعامله بأقصى حذر.', 'A new danger not yet charted — keep clear and treat with extreme caution.') },
  };
  return I[type];
}

// ---------- بناء المجسمات ----------
const M = c => new THREE.MeshStandardMaterial({ color: c, roughness: .55, metalness: .05 });
let glowTex;
function glowTexture() {
  if (glowTex) return glowTex;
  const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d');
  const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(.18, 'rgba(255,255,255,.85)'); g.addColorStop(.45, 'rgba(255,255,255,.18)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  glowTex = new THREE.CanvasTexture(c); return glowTex;
}
function stripeTex(a, b, n = 8) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 16; const x = c.getContext('2d');
  for (let i = 0; i < n; i++) { x.fillStyle = i % 2 ? b : a; x.fillRect(i * 256 / n, 0, 256 / n, 16); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
const cone = (r, h, c, down) => { const m = new THREE.Mesh(new THREE.ConeGeometry(r, h, 18), M(c)); if (down) m.rotation.x = Math.PI; return m; };
const ball = (r, c) => new THREE.Mesh(new THREE.SphereGeometry(r, 18, 12), M(c));

// تفاصيل العوامات (جودة عالية): طوق العوامة، شريط عاكس للعلامات الجانبية، عاكس رادار وقاعدة الفانوس
const detailMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .55, metalness: .2 });
function colored(geo, hex) {
  const c = new THREE.Color(hex), n = geo.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  geo.setAttribute('color', new THREE.BufferAttribute(a, 3)); return geo;
}
function markDetail(type, lampY) {
  const parts = [];
  const collarR = type === 'port' ? .81 : type === 'starboard' ? .96 : type === 'newdanger' ? .56 : 1.14;
  parts.push(colored(new THREE.CylinderGeometry(collarR, collarR + .06, .18, 20, 1, true).translate(0, .02, 0), '#252b30'));
  if (type === 'port' || type === 'starboard') {
    const r = type === 'port' ? .78 : .415, y = type === 'port' ? 1.1 : 1.28;
    parts.push(colored(new THREE.CylinderGeometry(r, r + (type === 'starboard' ? .025 : 0), .16, 20, 1, true).translate(0, y, 0), '#eef2f3'));
  }
  // عاكس رادار من صفيحتين متعامدتين على عمود خفيف
  const reflectY = lampY - 1.3;
  const plate1 = colored(new THREE.BoxGeometry(.36, .36, .025).translate(0, reflectY, 0), '#929ba2');
  const plate2 = colored(new THREE.BoxGeometry(.36, .36, .025).rotateY(Math.PI / 2).translate(0, reflectY, 0), '#929ba2');
  parts.push(plate1, plate2);
  parts.push(colored(new THREE.CylinderGeometry(.15, .17, .07, 16).translate(0, lampY - .2, 0), '#30363c'));
  return new THREE.Mesh(mergeGeometries(parts), detailMaterial);
}

function topmark(type, region) {
  const g = new THREE.Group(), A = region === 'A', B = COL.B;
  const add = (m, y) => { m.position.y = y; g.add(m); return m; };
  switch (type) {
    case 'port': add(new THREE.Mesh(new THREE.CylinderGeometry(.24, .24, .48, 18), M(A ? COL.R : COL.G)), .3); break;
    case 'starboard': add(cone(.3, .5, A ? COL.G : COL.R), .3); break;
    case 'N': add(cone(.28, .45, B), .25); add(cone(.28, .45, B), .8); break;
    case 'S': add(cone(.28, .45, B, true), .25); add(cone(.28, .45, B, true), .8); break;
    case 'E': add(cone(.28, .45, B, true), .25); add(cone(.28, .45, B), .72); break;
    case 'W': add(cone(.28, .45, B), .25); add(cone(.28, .45, B, true), .72); break;
    case 'isolated': add(ball(.22, B), .24); add(ball(.22, B), .72); break;
    case 'safe': add(ball(.28, COL.R), .3); break;
    case 'special': { const a = add(new THREE.Mesh(new THREE.BoxGeometry(.1, .7, .1), M(COL.Y)), .4), b = add(a.clone(), .4); a.rotation.z = .785; b.rotation.z = -.785; break; }
    case 'newdanger': { add(new THREE.Mesh(new THREE.BoxGeometry(.1, .7, .1), M(COL.Y)), .4); add(new THREE.Mesh(new THREE.BoxGeometry(.55, .1, .1), M(COL.Y)), .45); break; }
  }
  return g;
}

function body(type, region) {
  const g = new THREE.Group(), A = region === 'A';
  const band = (cols, r0, r1, y0, h) => { // أشرطة أفقية من الأسفل للأعلى
    const n = cols.length;
    cols.forEach((c, i) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(r0 + (r1 - r0) * (i + 1) / n, r0 + (r1 - r0) * i / n, h / n, 20), M(c)); m.position.y = y0 + h / n * (i + .5); m.castShadow = true; g.add(m); });
  };
  let topY;
  if (type === 'port') { const m = new THREE.Mesh(new THREE.CylinderGeometry(.75, .75, 1.9, 22), M(A ? COL.R : COL.G)); m.position.y = .75; m.castShadow = true; g.add(m); topY = 1.7; }
  else if (type === 'starboard') { const m = new THREE.Mesh(new THREE.CylinderGeometry(.12, .9, 2.2, 22), M(A ? COL.G : COL.R)); m.position.y = .9; m.castShadow = true; g.add(m); topY = 2.0; }
  else {
    const map = { N: ['Y', 'B'], S: ['B', 'Y'], E: ['B', 'Y', 'B'], W: ['Y', 'B', 'Y'], isolated: ['B', 'R', 'B'], special: ['Y'] }[type];
    const base = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.1, .7, 24), M(COL[(map || ['W'])[0]])); base.position.y = .1; g.add(base);
    if (map) band(map.map(k => COL[k]), .5, .38, .45, 2.4);
    else { // خطوط عمودية
      const tex = type === 'safe' ? stripeTex(COL.R, COL.W) : stripeTex(COL.BU, COL.Y);
      const m = new THREE.Mesh(new THREE.CylinderGeometry(.38, .5, 2.4, 24), new THREE.MeshStandardMaterial({ map: tex, roughness: .55 })); m.position.y = 1.65; m.castShadow = true; g.add(m);
      base.material = new THREE.MeshStandardMaterial({ map: tex, roughness: .55 });
    }
    topY = 2.85;
  }
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(.04, .04, .9, 6), M('#555')); mast.position.y = topY + .45; g.add(mast);
  const tm = topmark(type, region); tm.position.y = topY + .55; g.add(tm);
  return { g, lampY: topY + 1.55 };
}

export function makeMark(type, region, opts = {}) {
  const info = markInfo(type, region), root = new THREE.Group(), tilt = new THREE.Group(); root.add(tilt);
  const { g, lampY } = body(type, region); tilt.add(g);
  const lampMat = new THREE.MeshBasicMaterial({ color: '#333' });
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(.13, 10, 8), lampMat); lamp.position.y = lampY; tilt.add(lamp);
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: '#fff', blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false }));
  glow.scale.set(opts.low ? 5 : 6, opts.low ? 5 : 6, 1); glow.position.y = lampY; glow.visible = false; tilt.add(glow);
  if (!opts.low) tilt.add(markDetail(type, lampY));
  return { type, info, root, tilt, lamp, lampMat, glow, pattern: PATTERNS[opts.pattern || info.pat], phase: opts.phase ?? Math.random() * 5, x: 0, z: 0, num: opts.num };
}

// ---------- مخطط العلامات في منطقة التدريب ----------
export const CHANNEL = [[0, -78], [0, -150], [38, -290], [38, -380], [0, -520]]; // من الميناء إلى البحر
export const SAFE_WATER = [0, -585];
export const SHOAL = { x: 165, z: -300, r: 38 };
export const ROCK = { x: -115, z: -235, r: 7 };
export const TRAIN_AREA = { x0: -580, x1: -340, z0: -580, z1: -310 };

export function createMarks(scene, region, lowQuality = false) {
  const list = [], pairs = [], group = new THREE.Group(); scene.add(group);
  const base = { low: lowQuality };
  const place = (m, x, z) => { m.x = x; m.z = z; m.root.position.set(x, 0, z); group.add(m.root); list.push(m); return m; };
  // نقاط على مسار القناة كل 70 م
  const pts = []; let acc = 0;
  for (let i = 0; i < CHANNEL.length - 1; i++) {
    const [ax, az] = CHANNEL[i], [bx, bz] = CHANNEL[i + 1], L = Math.hypot(bx - ax, bz - az);
    while (acc <= L) { const t = acc / L; pts.push({ x: ax + (bx - ax) * t, z: az + (bz - az) * t, ox: (bx - ax) / L, oz: (bz - az) / L }); acc += 70; }
    acc -= L;
  }
  pts.reverse(); // من البحر نحو الميناء (اتجاه الترقيم)
  pts.forEach((p, k) => {
    const fx = -p.ox, fz = -p.oz, px = fz, pz = -fx, hw = 22; // اتجاه الترقيم نحو الميناء، والمتجه نحو اليسار
    const pm = place(makeMark('port', region, { ...base, num: 2 * k + 2 }), p.x + px * hw, p.z + pz * hw);
    const sm = place(makeMark('starboard', region, { ...base, num: 2 * k + 1 }), p.x - px * hw, p.z - pz * hw);
    pairs.push({ port: pm, stbd: sm, cx: p.x, cz: p.z, fx, fz, num: k + 1 });
  });
  const safe = place(makeMark('safe', region, base), SAFE_WATER[0], SAFE_WATER[1]);
  const card = { N: [0, -62], S: [0, 62], E: [62, 0], W: [-62, 0] }, cardinals = [];
  for (const k in card) cardinals.push(place(makeMark(k, region, base), SHOAL.x + card[k][0], SHOAL.z + card[k][1]));
  const isolated = place(makeMark('isolated', region, base), ROCK.x, ROCK.z);
  const A = TRAIN_AREA, special = [];
  for (const [x, z] of [[A.x0, A.z0], [A.x1, A.z0], [A.x0, A.z1], [A.x1, A.z1], [(A.x0 + A.x1) / 2, A.z1]]) special.push(place(makeMark('special', region, base), x, z));
  return { list, pairs, safe, cardinals, isolated, special, group, quality: lowQuality ? 'low' : 'high' };
}

export function updateMarks(list, t, ocean, night) {
  for (const m of list) {
    const h = ocean.height(m.x, m.z, t), hx = ocean.height(m.x + 1, m.z, t), hz = ocean.height(m.x, m.z + 1, t);
    m.root.position.y = h - .35;
    m.root.rotation.y = Math.sin(t * .07 + m.phase) * .10 + Math.sin(t * .023 + m.phase * 2) * .06;
    m.tilt.rotation.z = (hx - h) * 1.2; m.tilt.rotation.x = -(hz - h) * 1.2;
    const c = night ? lightAt(m.pattern, t + m.phase) : null;
    m.glow.visible = !!c;
    if (c) { m.lampMat.color.set(LC[c]); m.glow.material.color.set(LC[c]); } else m.lampMat.color.set('#333');
  }
}
