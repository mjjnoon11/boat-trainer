// الميناء التدريبي: كاسرا الأمواج، رصيف الواجهة، المرسى العائم بأصابعه، رصيف الإرساء الجانبي،
// القوارب الراسية، اليابسة والمباني، أضواء رأسي كاسري الأمواج، وخريطة الأعماق.
import * as THREE from 'three';
import { makeOBB, rng, clamp } from '../util.js';
import { T } from '../i18n.js';
import { CHANNEL, SHOAL, ROCK, PATTERNS, lightAt } from './marks.js';
import { buildScenery, styleBuilding } from './scenery.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// جدار رصيف خرساني: كتل بفواصل، وحزام مبتل داكن بطحالب عند خط الماء وبقع ملح فوقه
function quayWallMaterial(len, h, below) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 256; const x = c.getContext('2d'), r = rng(len * 7 + h);
  x.fillStyle = '#bdb7ab'; x.fillRect(0, 0, 512, 256);
  for (let i = 0; i < 2500; i++) { x.fillStyle = `rgba(${r() < .5 ? '60,55,50' : '255,255,250'},${r() * .07})`; x.fillRect(r() * 512, r() * 256, 1 + r() * 4, 1 + r() * 4); }
  x.strokeStyle = 'rgba(70,65,58,.45)'; x.lineWidth = 2;
  for (let y = 0; y < 256; y += 64) { x.beginPath(); x.moveTo(0, y); x.lineTo(512, y); x.stroke(); for (let k = 0; k < 4; k++) { const bx = k * 128 + ((y / 64) % 2) * 64; x.beginPath(); x.moveTo(bx, y); x.lineTo(bx, y + 64); x.stroke(); } }
  const wl = 256 * (1 - below / h); // خط الماء على الخامة (v من الأعلى)
  const top = wl - 70, g = x.createLinearGradient(0, top, 0, 256); // نحو 0.9 م فوق الماء يبدأ الحزام المبتل
  g.addColorStop(0, 'rgba(90,88,74,0)'); g.addColorStop(.18, 'rgba(70,72,58,.55)'); g.addColorStop(.32, 'rgba(44,56,40,.88)'); g.addColorStop(1, 'rgba(20,30,24,.97)');
  x.fillStyle = g; x.fillRect(0, top, 512, 256);
  for (let i = 0; i < 260; i++) { x.fillStyle = `rgba(30,48,30,${.2 + r() * .3})`; const sx = r() * 512; x.fillRect(sx, top + 20 + r() * 40, 1 + r() * 2, 8 + r() * 26); } // سيلان الطحالب
  for (let i = 0; i < 90; i++) { x.fillStyle = `rgba(240,240,232,${.05 + r() * .08})`; x.fillRect(r() * 512, wl - 60 + r() * 30, 3 + r() * 20, 1 + r() * 3); } // ترسّب ملح
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.repeat.set(Math.max(1, Math.round(len / 10)), 1); t.anisotropy = 4;
  return new THREE.MeshStandardMaterial({ map: t, roughness: .9 });
}
// مادة الجدار للأوجه الجانبية، وخرسانة عادية للسطح والأسفل (ترتيب أوجه BoxGeometry: +x,-x,+y,-y,+z,-z)
function wallMats(lenX, lenZ, h, below, top) {
  const mx = quayWallMaterial(lenX, h, below), mz = lenZ === lenX ? mx : quayWallMaterial(lenZ, h, below);
  return [mz, mz, top, top, mx, mx];
}

// سعفة نخلة: شريط مقوّس يتدلّى طرفه، بلونين من القاعدة للطرف
function palmCrown() {
  const parts = [], n = 9;
  for (let i = 0; i < n; i++) {
    const g = new THREE.PlaneGeometry(.9, 3.4, 1, 7); g.translate(0, 1.7, 0);
    const p = g.attributes.position, col = new Float32Array(p.count * 3), base = new THREE.Color('#5f7d34'), tip = new THREE.Color('#9aa34a'), c = new THREE.Color();
    for (let k = 0; k < p.count; k++) {
      const y = Math.max(0, p.getY(k)), u = y / 3.4, w = Math.sin(Math.PI * Math.min(1, u * 1.15)) * (1 - u * .35);
      p.setX(k, p.getX(k) * w); p.setZ(k, -Math.pow(u, 1.7) * 1.9 + Math.abs(p.getX(k)) * .35); p.setY(k, y * .92);
      c.copy(base).lerp(tip, u); col.set([c.r, c.g, c.b], k * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.rotateX(-Math.PI / 2 + .55 + (i % 3) * .12); g.rotateY(i / n * Math.PI * 2 + (i % 2) * .2);
    parts.push(g);
  }
  const m = mergeGeometries(parts); m.computeVertexNormals(); return m;
}

export const HARBOR = { x0: -130, x1: 130, z0: -62, z1: 90 };
export const QUAY_X = 100; // واجهة رصيف الإرساء الجانبي
const R = rng(11);
const mat = (c, o = {}) => new THREE.MeshStandardMaterial(Object.assign({ color: c, roughness: .85 }, o));

// قارب بسيط للقوارب الراسية وحركة الملاحة
export function simpleBoat(len, beam, color, kind = 'motor') {
  const g = new THREE.Group(), h = new THREE.Shape(), L = len / 2, B = beam / 2;
  h.moveTo(-B, L); h.lineTo(B, L); h.quadraticCurveTo(B * 1.05, -L * .2, B * .55, -L * .8); h.quadraticCurveTo(0, -L * 1.05, -B * .55, -L * .8); h.quadraticCurveTo(-B * 1.05, -L * .2, -B, L);
  const geo = new THREE.ExtrudeGeometry(h, { depth: beam * .5, bevelEnabled: false, curveSegments: 10 });
  geo.rotateX(Math.PI / 2);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) { if (p.getY(i) < -beam * .25) p.setX(i, p.getX(i) * .3); if (p.getZ(i) < -L * .5) p.setY(i, p.getY(i) + (-p.getZ(i) - L * .5) * .15); }
  geo.computeVertexNormals();
  const hull = new THREE.Mesh(geo, mat(color, { roughness: .4 })); hull.position.y = beam * .32; hull.castShadow = true; g.add(hull);
  const deck = new THREE.Mesh(new THREE.BoxGeometry(beam * .82, .08, len * .8), mat('#d9d4c8')); deck.position.y = beam * .3; g.add(deck);
  if (kind === 'motor') { const c = new THREE.Mesh(new THREE.BoxGeometry(beam * .7, beam * .45, len * .32), mat('#f2f2f0', { roughness: .4 })); c.position.set(0, beam * .52, len * .02); c.castShadow = true; g.add(c);
    const w = new THREE.Mesh(new THREE.BoxGeometry(beam * .72, beam * .14, len * .25), mat('#1d2a33', { roughness: .1, metalness: .4 })); w.position.set(0, beam * .6, len * .02); g.add(w); }
  else if (kind === 'sail') { const m = new THREE.Mesh(new THREE.CylinderGeometry(.06, .08, len * 1.3, 6), mat('#cfcfcf', { metalness: .6 })); m.position.set(0, len * .65, -len * .1); g.add(m);
    const c = new THREE.Mesh(new THREE.BoxGeometry(beam * .6, beam * .3, len * .28), mat('#f4f4f4')); c.position.set(0, beam * .45, len * .05); g.add(c);
    // الحمّالة (Boom) مع غطاء الشراع المطوي، وأسلاك التثبيت الأمامية والخلفية
    const boom = new THREE.Mesh(new THREE.CylinderGeometry(.05, .05, len * .42, 6), m.material); boom.rotation.x = Math.PI / 2; boom.position.set(0, beam * .3 + 1.1, len * .1); g.add(boom);
    const cover = new THREE.Mesh(new THREE.CapsuleGeometry(.14, len * .34, 3, 8), mat('#1e4f7a')); cover.rotation.x = Math.PI / 2; cover.position.set(0, beam * .3 + 1.25, len * .1); g.add(cover);
    const top = new THREE.Vector3(0, len * 1.3, -len * .1), wireM = new THREE.LineBasicMaterial({ color: '#9aa0a6' });
    for (const end of [new THREE.Vector3(0, beam * .3, -len * .5), new THREE.Vector3(0, beam * .3, len * .48), new THREE.Vector3(beam * .48, beam * .3, -len * .1), new THREE.Vector3(-beam * .48, beam * .3, -len * .1)])
      g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([top, end]), wireM)); }
  else if (kind === 'work') { const c = new THREE.Mesh(new THREE.BoxGeometry(beam * .8, beam * .7, len * .3), mat('#e9e4d4')); c.position.set(0, beam * .7, -len * .1); c.castShadow = true; g.add(c);
    const m = new THREE.Mesh(new THREE.CylinderGeometry(.08, .08, beam * 1.8, 6), mat('#999')); m.position.set(0, beam * 1.6, -len * .05); g.add(m); }
  return g;
}

export function buildHarbor(scene, region, lowQuality = false) {
  const colliders = [], lights = [], foamSegs = [], breakwaterRuns = [], root = new THREE.Group(); scene.add(root);
  const quality = lowQuality ? 'low' : 'high';
  const concrete = mat('#bdb7ab'), rockM = mat('#ffffff', { vertexColors: true, roughness: .95, flatShading: true }), woodM = mat('#c9a27a'), floatM = mat('#d9d9d2'), fenderM = mat('#1b2f55', { roughness: .5 });
  // خشب أرضية المرسى (خامة hardwood2 من مستودع three.js)
  new THREE.TextureLoader().load('vendor/textures/hardwood2_diffuse.jpg', t => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1, 6); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; woodM.map = t; woodM.needsUpdate = true; });
  const box = (w, h, d, m, x, y, z, ry = 0) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); b.rotation.y = ry; b.castShadow = b.receiveShadow = true; root.add(b); return b; };

  // اليابسة: ساحل مستقيم جنوب الميناء مع شاطئ منحدر وتلال بعيدة
  const lg = new THREE.PlaneGeometry(9000, 3200, 180, 80); lg.rotateX(-Math.PI / 2); lg.translate(0, 0, 80 + 1600);
  { const p = lg.attributes.position, col = new Float32Array(p.count * 3), c = new THREE.Color(), sand = new THREE.Color('#d8c49a'), grass = new THREE.Color('#8a8c55'), hill = new THREE.Color('#9a7f66');
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i);
      let y = clamp((z - 84) / 12, 0, 1) * 1.9 - .6;
      if (Math.abs(x) < 135 && z > 85) y = 1.3;
      y += Math.max(0, z - 450) * .04 * (.6 + .4 * Math.sin(x * .004) * Math.cos(z * .006)) + Math.max(0, z - 900) * .05;
      p.setY(i, y);
      c.copy(sand).lerp(grass, clamp((z - 140) / 200, 0, 1)).lerp(hill, clamp((y - 20) / 60, 0, 1)); col.set([c.r, c.g, c.b], i * 3);
    }
    lg.setAttribute('color', new THREE.BufferAttribute(col, 3)); lg.computeVertexNormals(); }
  const land = new THREE.Mesh(lg, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 })); land.receiveShadow = true; root.add(land);

  // رصيف الواجهة الجنوبي
  box(262, 3.4, 8, wallMats(262, 8, 3.4, 2.1, concrete), 0, -.4, 94.5); colliders.push(makeOBB(0, 95, 131, 5, 0, 'wall', .15));
  // كاسرا الأمواج (صخور)
  const rockGeo = new THREE.IcosahedronGeometry(1, 1), rocks = [];
  { const p = rockGeo.attributes.position, v = new THREE.Vector3(), col = new Float32Array(p.count * 3), a = new THREE.Color('#6b665f'), b = new THREE.Color('#a39b8e'), c = new THREE.Color();
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const k = 1 + .22 * Math.sin(v.x * 4.1 + v.y * 2.3) * Math.cos(v.z * 3.7 - v.x * 1.3) + .1 * Math.sin(v.y * 9.7 + v.z * 7.1); v.multiplyScalar(k); v.y *= v.y < 0 ? .7 : 1; p.setXYZ(i, v.x, v.y, v.z);
      c.copy(a).lerp(b, clamp(.5 + v.y * .35 + (k - 1) * 1.5, 0, 1)); col.set([c.r, c.g, c.b], i * 3); }
    rockGeo.setAttribute('color', new THREE.BufferAttribute(col, 3)); rockGeo.computeVertexNormals(); }
  // كاسر أمواج حقيقي: نواة مغطاة بطبقات حجارة حماية متدرجة على المنحدرين (قدم، وسط، قمة)، وطريق خرساني على القمة.
  // الحجارة قرب سطح الماء أغمق ومخضرة (رطوبة وطحالب)، والعليا فاتحة جافة.
  const rockCol = [];
  const breakwater = (ax, az, bx, bz) => {
    const L = Math.hypot(bx - ax, bz - az), a = Math.atan2(bz - az, bx - ax), cx = (ax + bx) / 2, cz = (az + bz) / 2;
    const nx = -Math.sin(a), nz = Math.cos(a), tx = Math.cos(a), tz = Math.sin(a);
    box(L + 6, 3.4, 5.2, mat('#77726a'), cx, -.2, cz, -a); // النواة (تحت الحجارة)
    box(L + 4, .5, 3.2, mat('#b4ada0', { roughness: .9 }), cx, 2.35, cz, -a); // الطريق الخرساني على القمة
    // [بعد عن المحور، ارتفاع المركز، الحجم، التباعد]
    const rows = [[5.3, -.1, 1.75, 2.5], [3.4, 1.25, 1.2, 1.8], [2.3, 1.9, .85, 1.5]];
    for (const side of [-1, 1]) for (const [off, y, sz, step] of rows) for (let s = -2; s < L + 2; s += step * (.85 + R() * .3)) {
      const w = off + (R() - .5) * .9, k = sz * (.75 + R() * .5), yy = y + (R() - .5) * .5;
      rocks.push([ax + tx * s + nx * side * w, az + tz * s + nz * side * w, k, yy]);
      const wet = clamp(1 - (yy + k * .4) / 1.6, 0, 1), c = new THREE.Color().setHSL(.08 + R() * .03, .08 + R() * .06, .82 + R() * .14);
      c.lerp(new THREE.Color('#56624a'), wet * .7); rockCol.push(c);
    }
    colliders.push(makeOBB(cx, cz, L / 2 + 3, 6.5, a, 'rock', .1));
    foamSegs.push({ ax, az, bx, bz, hw: 12 }); // نطاق تكسّر الأمواج حول جسم الكاسر
    breakwaterRuns.push({ ax, az, bx, bz, cx, cz, a, L, nx, nz, tx, tz });
  };
  breakwater(-130, 92, -130, -48); breakwater(-130, -48, -26, -62);
  breakwater(130, 92, 130, -48); breakwater(130, -48, 26, -62);
  // شريط الرغوة عند خط الشاطئ أمام المدينة
  foamSegs.push({ ax: -600, az: 86.5, bx: 600, bz: 86.5, hw: 6 });
  { const im = new THREE.InstancedMesh(rockGeo, rockM, rocks.length), o = new THREE.Object3D();
    rocks.forEach((r, i) => { o.position.set(r[0], r[3], r[1]); o.scale.set(r[2] * (1 + R() * .4), r[2] * (.65 + R() * .3), r[2] * (1 + R() * .4)); o.rotation.set(R() * 3, R() * 3, R() * 3); o.updateMatrix(); im.setMatrixAt(i, o.matrix); im.setColorAt(i, rockCol[i]); });
    im.castShadow = im.receiveShadow = true; root.add(im); }
  // أضواء رأسي كاسري الأمواج: عند الدخول (اتجاه جنوب) اليسار = الشرق
  const A = region === 'A';
  for (const [x, z, isPort] of [[26, -62, true], [-26, -62, false]]) {
    const red = isPort === A, t = new THREE.Group(); t.position.set(x, 2.5, z); root.add(t);
    const tw = new THREE.Mesh(new THREE.CylinderGeometry(.9, 1.2, 7, 16), mat('#f2f2f2')); tw.position.y = 3.5; tw.castShadow = true; t.add(tw);
    const bd = new THREE.Mesh(new THREE.CylinderGeometry(.95, 1.0, 1.6, 16), mat(red ? '#c8102e' : '#00843d')); bd.position.y = 5.2; t.add(bd);
    const lampMat = new THREE.MeshBasicMaterial({ color: '#444' }), lamp = new THREE.Mesh(new THREE.SphereGeometry(.4, 12, 8), lampMat); lamp.position.y = 7.4; t.add(lamp);
    lights.push({ lampMat, pos: new THREE.Vector3(x, 9.9, z), pat: PATTERNS[red ? 'FlR3' : 'FlG3'], col: red ? '#ff2a1a' : '#25ff6a', phase: x > 0 ? 0 : 1.3 });
    colliders.push(makeOBB(x, z, 2, 2, 0, 'rock', .1));
  }
  // لافتة حد السرعة
  { const c = document.createElement('canvas'); c.width = 512; c.height = 256; const x = c.getContext('2d');
    x.fillStyle = '#fff'; x.fillRect(0, 0, 512, 256); x.strokeStyle = '#c8102e'; x.lineWidth = 22; x.strokeRect(11, 11, 490, 234);
    x.fillStyle = '#111'; x.textAlign = 'center'; x.font = 'bold 120px sans-serif'; x.fillText('5 KN', 256, 140); x.font = 'bold 44px Cairo, sans-serif'; x.fillText(T('حد السرعة داخل الميناء', 'HARBOUR SPEED LIMIT'), 256, 210);
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    for (const sx of [-34, 34]) { const s = new THREE.Mesh(new THREE.PlaneGeometry(4, 2), new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide })); s.position.set(sx, 5.4, -58); root.add(s); box(.2, 3.6, .2, mat('#777'), sx, 2.4, -58); } }

  // المرسى العائم: ممشى رئيسي وأصابع شرقية
  const PX = -62, fingers = [], berths = [];
  box(2.4, .5, 84, woodM, PX, .45, 48); colliders.push(makeOBB(PX, 48, 1.3, 42, 0, 'pontoon', .3));
  for (let k = 0; k <= 15; k++) {
    const z = 10 + k * 5; fingers.push(z);
    box(8, .45, .6, woodM, PX + 1.2 + 4, .42, z); colliders.push(makeOBB(PX + 5.2, z, 4, .32, 0, 'pontoon', .3));
    box(8, .3, .5, floatM, PX + 5.2, .1, z);
    for (const fz of [-.33, .33]) { const f = new THREE.Mesh(new THREE.CylinderGeometry(.12, .12, .5, 8), fenderM); f.position.set(PX + 7.5, .2, z + fz); root.add(f); }
  }
  // مرابط بين الأصابع؛ القارب يدخل بمقدّمته نحو الغرب
  const boatColors = ['#f4f4f2', '#e9edf2', '#1e3a5f', '#f2f0e6', '#7a1f2b', '#e6e1d3', '#2d4a3a'];
  const kinds = ['motor', 'sail', 'motor', 'motor', 'sail'];
  const TARGET_BERTH = 7, moored = [];
  for (let k = 0; k < 15; k++) {
    const z = 12.5 + k * 5, x = -55.9;
    const b = { k, x, z, psi: 1.5 * Math.PI, hx: 4.1, hz: 2.1, occupied: k !== TARGET_BERTH && k !== 3 && k !== 11 };
    berths.push(b);
    if (b.occupied) { const L = 6 + R() * 1.6, kind = kinds[k % 5], m = simpleBoat(L, 2.3, boatColors[k % 7], kind); m.position.set(x + .4, 0, z); m.rotation.y = -b.psi; root.add(m); moored.push({ mesh: m, x: x + .4, z }); colliders.push(makeOBB(x + .4, z, L / 2, 1.15, 0, 'boat', .35)); }
  }
  // رصيف الإرساء الجانبي (الشرقي)
  box(10, 3.4, 82, wallMats(10, 82, 3.4, 2.1, concrete), QUAY_X + 5, -.4, 49); colliders.push(makeOBB(QUAY_X + 5, 49, 5, 41, 0, 'wall', .15));
  for (let z = 12; z < 88; z += 4) { const f = new THREE.Mesh(new THREE.CylinderGeometry(.2, .2, .9, 10), fenderM); f.rotation.x = Math.PI / 2; f.position.set(QUAY_X - .2, .7, z); root.add(f);
    const bol = new THREE.Mesh(new THREE.CylinderGeometry(.18, .22, .5, 10), mat('#2b2b2b')); bol.position.set(QUAY_X + 1, 1.6, z + 2); root.add(bol); }
  const along = [];
  for (const [z, L, c] of [[23, 7.2, '#f3f3f1'], [48.5, 7.6, '#c9d6df']]) {
    const m = simpleBoat(L, 2.5, c, 'work'); m.position.set(QUAY_X - 1.6, 0, z); root.add(m); moored.push({ mesh: m, x: QUAY_X - 1.6, z });
    colliders.push(makeOBB(QUAY_X - 1.6, z, 1.25, L / 2, 0, 'boat', .35)); along.push({ z, L });
  }
  const ALONGSIDE = { x: QUAY_X, zMin: along[0].z + along[0].L / 2 + .5, zMax: along[1].z - along[1].L / 2 - .5 };

  // مبانٍ، نخيل، أعمدة إنارة
  const facades = [], roofs = [];
  for (let i = 0; i < 34; i++) {
    const w = 10 + R() * 18, d = 10 + R() * 14, h = 5 + R() * 16 + (i % 7 === 3 ? 22 : 0), x = -230 + i * 14 + R() * 6, z = 118 + R() * 60;
    if (Math.abs(x) < 140 && z < 112) continue;
    if (x > 160 && x < 215) continue; // مكان الميناء التجاري
    facades.push(styleBuilding(box(w, h, d, null, x, h / 2 + 1.2, z), w, h, d, i));
    roofs.push({ x, z, w, h, d, i });
  }
  // صف ثانٍ أبعد يعطي عمق المدينة
  for (let i = 0; i < 26; i++) { const w = 14 + R() * 20, d = 14 + R() * 14, h = 12 + R() * 34, x = -320 + i * 26 + R() * 8, z = 200 + R() * 70;
    facades.push(styleBuilding(box(w, h, d, null, x, h / 2 + 1.2, z), w, h, d, i + 40));
    roofs.push({ x, z, w, h, d, i: i + 40 }); }
  box(8, 22, 8, mat('#f0ede6'), 115, 12, 112); box(11, 4, 11, mat('#2a3440', { metalness: .3, roughness: .2 }), 115, 25, 112); // برج المراقبة
  // نخيل: جذع حلقي مائل قليلًا وتاج من تسع سعفات متدلية (بدل المخروط)
  { const tg = new THREE.CylinderGeometry(.2, .3, 7, 7, 8); tg.translate(0, 3.5, 0);
    { const p = tg.attributes.position; for (let k = 0; k < p.count; k++) { const y = p.getY(k), ring = 1 + .07 * Math.max(0, Math.sin(y * 9)); p.setX(k, p.getX(k) * ring + Math.pow(y / 7, 2) * .5); p.setZ(k, p.getZ(k) * ring); } tg.computeVertexNormals(); }
    const trunk = new THREE.InstancedMesh(tg, mat('#8d7558', { roughness: 1 }), 40), crown = palmCrown();
    const leaf = new THREE.InstancedMesh(crown, new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: .85 }), 40), o = new THREE.Object3D();
    for (let i = 0; i < 40; i++) { const x = -125 + i * 6.4, z = 101 + (i % 2) * 3, s = .85 + R() * .35, ry = R() * 6.28;
      o.position.set(x, 1.2, z); o.rotation.set(0, ry, 0); o.scale.set(1, s, 1); o.updateMatrix(); trunk.setMatrixAt(i, o.matrix);
      o.position.set(x + Math.cos(-ry) * .5, 1.2 + 7 * s, z + Math.sin(-ry) * .5); o.scale.setScalar(.9 + R() * .25); o.rotation.set(0, R() * 6.28, 0); o.updateMatrix(); leaf.setMatrixAt(i, o.matrix); }
    trunk.castShadow = leaf.castShadow = true; root.add(trunk, leaf); }
  // حبال رسو القوارب الراسية إلى المرسى العائم وإلى الرصيف (حبل مترهّل بين مربطين)
  { const segs = [], rope = (a, b, sag) => { const mid = a.clone().lerp(b, .5); mid.y -= sag; const cv = new THREE.QuadraticBezierCurve3(a, mid, b); segs.push(new THREE.TubeGeometry(cv, 8, .022, 4, false)); };
    for (const m of moored) {
      if (Math.abs(m.x - (QUAY_X - 1.6)) < .1) { for (const s of [-1, 1]) rope(new THREE.Vector3(m.x + .9, .95, m.z + s * 3.2), new THREE.Vector3(QUAY_X + 1, 1.75, m.z + s * 5), .45); continue; }
      for (const s of [-1, 1]) rope(new THREE.Vector3(m.x - 2.6, .95, m.z + s * .55), new THREE.Vector3(PX + 1.2, .72, m.z + s * 2.3), .35); // مقدمة القارب إلى الممشى
      rope(new THREE.Vector3(m.x + 2.2, .9, m.z - .9), new THREE.Vector3(PX + 7.5, .7, m.z - 2.5), .3); // المؤخرة إلى الإصبع
    }
    const rg = new THREE.Mesh(mergeGeometries(segs), mat('#e9e2cf', { roughness: 1 })); rg.castShadow = true; root.add(rg); }
  // أطواق نجاة على قوائم بطول الرصيف الأمامي ورصيف الإرساء
  { const c = document.createElement('canvas'); c.width = 64; c.height = 8; const x = c.getContext('2d'); for (let i = 0; i < 8; i++) { x.fillStyle = i % 2 ? '#f4f4f4' : '#e8401c'; x.fillRect(i * 8, 0, 8, 8); }
    const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace;
    const ringM = new THREE.MeshStandardMaterial({ map: tx, roughness: .6 }), ringG = new THREE.TorusGeometry(.33, .09, 8, 20);
    const spots = [[-95, 91.2, 0], [-35, 91.2, 0], [25, 91.2, 0], [85, 91.2, 0], [QUAY_X + .9, 40, Math.PI / 2], [QUAY_X + .9, 75, Math.PI / 2]];
    for (const [x0, z0, ry] of spots) { const post = box(.12, 1.3, .12, mat('#d8d4c8'), x0, 1.95, z0); post.rotation.y = ry;
      const rgm = new THREE.Mesh(ringG, ringM); rgm.position.set(x0 + Math.sin(ry) * -.1, 2.05, z0 + Math.cos(ry) * -.1); rgm.rotation.y = ry; root.add(rgm); } }
  const lampPosts = [];
  for (let x = -120; x <= 120; x += 30) { box(.2, 7, .2, mat('#666'), x, 4.5, 92.5); lampPosts.push(new THREE.Vector3(x, 8.2, 92.5)); }
  for (let z = 15; z <= 85; z += 20) { box(.2, 7, .2, mat('#666'), QUAY_X + 2, 4.5, z); lampPosts.push(new THREE.Vector3(QUAY_X + 2, 8.2, z)); }

  // الجبال والغيوم والمنارة والميناء التجاري
  const scenery = buildScenery(scene, root, lowQuality);

  // توهج الأضواء ليلًا
  const glowTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, '#fff'); g.addColorStop(.3, 'rgba(255,255,255,.5)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
  const mkGlow = (pos, col, s) => { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: col, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false })); sp.position.copy(pos); sp.scale.set(s, s, 1); sp.visible = false; root.add(sp); return sp; };
  lights.forEach(l => { l.glow = mkGlow(l.pos.clone().setY(9.9), l.col, 9); });
  const postGlows = lampPosts.map(p => mkGlow(p, '#ffd59a', 5));

  // تفاصيل عالية الجودة: حواجز الأرصفة والمرسى، لافتات الإصبع، أجهزة المرسى، أسطح المباني، سياجات الكواسر والرادار
  const details = new THREE.Group(); details.name = 'harbor-details'; root.add(details);
  let radar = null;
  if (!lowQuality) {
    const R2 = rng(211);
    const makeInst = (geo, material, items, setup, cast = false, receive = false) => {
      const im = new THREE.InstancedMesh(geo, material, items.length), o = new THREE.Object3D();
      items.forEach((it, i) => { setup(o, it, i); o.updateMatrix(); im.setMatrixAt(i, o.matrix); if (it.color) im.setColorAt(i, new THREE.Color(it.color)); });
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
      im.castShadow = cast; im.receiveShadow = receive; details.add(im); return im;
    };
    const metal = mat('#69737b', { metalness: .55, roughness: .42 });
    const darkM = mat('#2a3036', { metalness: .35, roughness: .55 });
    const whiteM = mat('#e8ecef', { roughness: .5 });
    // حلقات رباط على الرصيفين
    const bollardGeo = mergeGeometries([
      new THREE.CylinderGeometry(.16, .2, .55, 10).translate(0, .28, 0),
      new THREE.CylinderGeometry(.27, .18, .12, 10).translate(0, .62, 0),
      new THREE.CylinderGeometry(.12, .12, .05, 10).translate(0, .71, 0),
    ]);
    const bollards = [];
    for (let x = -122; x <= 122; x += 12) bollards.push({ x, z: 91.3, y: 1.3 });
    for (let z = 14; z <= 84; z += 8) bollards.push({ x: QUAY_X + 1.25, z, y: 1.3 });
    makeInst(bollardGeo, darkM, bollards, (o, it) => { o.position.set(it.x, it.y, it.z); o.rotation.set(0, 0, 0); o.scale.setScalar(1); });
    // إطارات مطاطية على واجهة الرصيف الجنوبي
    const tyres = [];
    for (let x = -123; x <= 123; x += 8.5) tyres.push({ x, z: 90.38, y: .58 });
    makeInst(new THREE.TorusGeometry(.34, .10, 8, 16), mat('#121619', { roughness: .92 }), tyres, (o, it) => { o.position.set(it.x, it.y, it.z); o.rotation.set(0, 0, 0); o.scale.setScalar(1); });
    // سلالم صعود من الماء إلى الرصيف
    const ladderRails = [], ladderRungs = [];
    for (const x of [-83, -18, 47, 92]) {
      ladderRails.push({ x: x - .22, z: 90.44, y: .68 }, { x: x + .22, z: 90.44, y: .68 });
      for (const y of [.18, .42, .66, .9, 1.14]) ladderRungs.push({ x, z: 90.44, y });
    }
    makeInst(new THREE.BoxGeometry(.04, 1.24, .05), metal, ladderRails, (o, it) => { o.position.set(it.x, it.y, it.z); o.rotation.set(0, 0, 0); o.scale.setScalar(1); });
    makeInst(new THREE.BoxGeometry(.44, .035, .05), metal, ladderRungs, (o, it) => { o.position.set(it.x, it.y, it.z); o.rotation.set(0, 0, 0); o.scale.setScalar(1); });
    // أجهزة خدمة المرسى على الممشى الرئيسي
    const pedestals = [];
    for (let z = 14; z <= 84; z += 10) pedestals.push({ x: PX + .72, z });
    makeInst(new THREE.BoxGeometry(.24, .62, .2).translate(0, .31, 0), whiteM, pedestals, (o, it) => { o.position.set(it.x, .7, it.z); o.rotation.set(0, 0, 0); o.scale.setScalar(1); });
    makeInst(new THREE.BoxGeometry(.28, .1, .24).translate(0, .67, 0), mat('#2b6f9e', { roughness: .4 }), pedestals, (o, it) => { o.position.set(it.x, .7, it.z); o.rotation.set(0, 0, 0); o.scale.setScalar(1); });
    // أعمدة تعريف نهايات الأصابع: برتقالية/بيضاء لتمييز مربط المرسى لا للعلامات الملاحية
    const fingerEnds = [];
    for (let k = 0; k <= 15; k++) fingerEnds.push({ x: PX + 9.45, z: 10 + k * 5, y: .7, color: k % 2 ? '#f0a11f' : '#f2f2ee' });
    makeInst(new THREE.CylinderGeometry(.07, .1, .55, 8).translate(0, .275, 0), mat('#ffffff', { roughness: .5 }), fingerEnds, (o, it) => { o.position.set(it.x, it.y, it.z); o.rotation.set(0, 0, 0); o.scale.setScalar(1); });
    // إنارة منخفضة فوق المرسى لإبراز الممشى والأصابع ليلًا
    const lampPoles = [], lampHeads = [];
    for (const z of [18, 34, 50, 66, 82]) { lampPoles.push({ x: PX - .8, z }); lampHeads.push({ x: PX - .8, z }); }
    makeInst(new THREE.CylinderGeometry(.035, .055, 3.2, 8).translate(0, 1.6, 0), metal, lampPoles, (o, it) => { o.position.set(it.x, .7, it.z); o.rotation.set(0, 0, 0); o.scale.setScalar(1); });
    makeInst(new THREE.SphereGeometry(.15, 10, 8), mat('#fff0bd', { emissive: '#ffd185', emissiveIntensity: .55, roughness: .3 }), lampHeads, (o, it) => { o.position.set(it.x, 4.0, it.z); o.rotation.set(0, 0, 0); o.scale.setScalar(1); });
    for (const p of lampHeads) postGlows.push(mkGlow(new THREE.Vector3(p.x, 4.0, p.z), '#ffd59a', 3.2));
    // تجهيزات أسطح المباني: خزانات مياه ووحدات تكييف وهوائيات
    const tanks = [], acs = [], antennas = [];
    roofs.forEach((r, i) => {
      const top = r.h + 1.2;
      if (i % 3 === 0) tanks.push({ x: r.x + (R2() - .5) * r.w * .35, z: r.z + (R2() - .5) * r.d * .35, y: top });
      if (i % 2 === 0) acs.push({ x: r.x + (R2() - .5) * r.w * .45, z: r.z + (R2() - .5) * r.d * .4, y: top, color: R2() < .25 ? '#c8c7c1' : '#9aa2a8' });
      if (r.h > 24 && antennas.length < 9) antennas.push({ x: r.x, z: r.z, y: top });
    });
    makeInst(new THREE.CylinderGeometry(.82, .82, 1.6, 12).translate(0, .8, 0), mat('#d6d2c6', { roughness: .6, metalness: .15 }), tanks, (o, it) => { o.position.set(it.x, it.y, it.z); o.rotation.set(0, 0, 0); o.scale.setScalar(1); });
    makeInst(new THREE.BoxGeometry(1.2, .55, .7).translate(0, .275, 0), mat('#ffffff', { roughness: .65 }), acs, (o, it) => { o.position.set(it.x, it.y, it.z); o.rotation.set(0, R2() * 6.283, 0); o.scale.setScalar(1); });
    makeInst(new THREE.CylinderGeometry(.035, .05, 2.6, 6).translate(0, 1.3, 0), metal, antennas, (o, it) => { o.position.set(it.x, it.y, it.z); o.rotation.set(0, 0, 0); o.scale.setScalar(1); });
    // سياجات خفيفة وحواجز على طريق الكاسر
    const railPosts = [];
    for (const s of breakwaterRuns) {
      const n = Math.max(2, Math.round(s.L / 4));
      for (let i = 0; i <= n; i++) {
        const u = i / n, px = s.ax + (s.bx - s.ax) * u, pz = s.az + (s.bz - s.az) * u;
        for (const side of [-1, 1]) railPosts.push({ x: px + s.nx * side * 1.45, z: pz + s.nz * side * 1.45, y: 2.6 });
      }
      for (const side of [-1, 1]) {
        const m = new THREE.Mesh(new THREE.BoxGeometry(s.L, .055, .055), metal);
        m.position.set(s.cx + s.nx * side * 1.45, 3.62, s.cz + s.nz * side * 1.45); m.rotation.y = -s.a; details.add(m);
      }
    }
    makeInst(new THREE.BoxGeometry(.08, 1.05, .08).translate(0, .525, 0), metal, railPosts, (o, it) => { o.position.set(it.x, it.y, it.z); o.rotation.set(0, 0, 0); o.scale.setScalar(1); });
    // رادار دوار على برج المراقبة
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(.05, .07, 3.2, 8), metal);
    mast.position.set(115, 28.6, 112); details.add(mast);
    radar = new THREE.Group(); radar.position.set(115, 29.7, 112);
    const radarBar = new THREE.Mesh(new THREE.BoxGeometry(2.6, .15, .28), mat('#d7dce0', { metalness: .55, roughness: .38 })); radar.add(radarBar);
    details.add(radar);
  }

  // خريطة الأعماق (متر) — قيمة سالبة = يابسة
  const segD = (x, z, ax, az, bx, bz) => { const dx = bx - ax, dz = bz - az, t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0, 1); return Math.hypot(x - ax - dx * t, z - az - dz * t); };
  function depth(x, z) {
    if (z > 88) return -1;
    let d;
    if (x > HARBOR.x0 && x < HARBOR.x1 && z > HARBOR.z0) d = 4.5;
    else d = Math.min(24, (90 - z) * .09);
    let cd = 1e9; for (let i = 0; i < CHANNEL.length - 1; i++) cd = Math.min(cd, segD(x, z, ...CHANNEL[i], ...CHANNEL[i + 1]));
    if (cd < 32) d = Math.max(d, 8);
    const s = Math.hypot(x - SHOAL.x, z - SHOAL.z) / (SHOAL.r * 1.5); if (s < 1) d = Math.min(d, .35 + 9 * s * s);
    const r = Math.hypot(x - ROCK.x, z - ROCK.z) / 22; if (r < 1) d = Math.min(d, .15 + 8 * r * r);
    return d;
  }

  // كمية رغوة الساحل/الكواسر عند نقطة (0..1) — تُكتب في القناة B لحقل المحيط
  function foam(x, z) {
    if (z > 88) return 0;
    let f = 0;
    for (const s of foamSegs) {
      const d = segD(x, z, s.ax, s.az, s.bx, s.bz);
      if (d >= s.hw) continue;
      const t = clamp(1 - d / s.hw, 0, 1);
      f = Math.max(f, t * t * (3 - 2 * t));
    }
    return f;
  }

  function update(t, night) {
    for (const l of lights) { const c = night ? lightAt(l.pat, t + l.phase) : null; l.lampMat.color.set(c ? l.col : '#444'); l.glow.visible = !!c; }
    if (radar) radar.rotation.y = t * .85;
    postGlows.forEach(g => g.visible = night); facades.forEach(m => m.emissiveIntensity = night ? .7 : 0);
  }
  return { root, colliders, depth, foam, berths, TARGET_BERTH, ALONGSIDE, moored, update, scenery, details, quality };
}
