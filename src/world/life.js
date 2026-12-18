// حياة المشهد: أعلام وكُمّ ريح تتبع الريح الفعلية في المحاكاة (اتجاهًا وشدة) ليتعلم المتدرب قراءة الريح بعينه،
// طيور نورس تحلّق فوق الميناء، وسفن بعيدة تعبر الأفق. كلها خفيفة على معالج النظارة (Instancing وتحديث قليل الرؤوس).
import * as THREE from 'three';
import { rng, clamp, makeOBB } from '../util.js';
import { simpleBoat } from './harbor.js';

const R = rng(303);
const KN = 1.943844;
const QUAY_SOCK = { x: 104, z: 90 };
const mat = (c, o = {}) => new THREE.MeshStandardMaterial(Object.assign({ color: c, roughness: .8 }, o));

function flagTexture(kind) {
  const c = document.createElement('canvas'); c.width = 192; c.height = 128; const x = c.getContext('2d');
  if (kind === 'harbor') { // علم الميناء: أزرق وأبيض مع مرساة
    x.fillStyle = '#0d3b7a'; x.fillRect(0, 0, 192, 128); x.fillStyle = '#fff'; x.fillRect(0, 50, 192, 28);
    x.strokeStyle = '#fff'; x.lineWidth = 7; x.beginPath(); x.arc(96, 64, 26, .15 * Math.PI, .85 * Math.PI); x.stroke(); x.fillStyle = '#0d3b7a'; x.fillRect(91, 30, 10, 52);
  } else if (kind === 'red') { x.fillStyle = '#c8102e'; x.fillRect(0, 0, 192, 128); x.fillStyle = '#fff'; x.fillRect(0, 0, 60, 128); }
  else { x.fillStyle = '#00843d'; x.fillRect(0, 0, 192, 128); x.fillStyle = '#fff'; x.fillRect(0, 43, 192, 42); x.fillStyle = '#111'; x.fillRect(0, 86, 192, 42); x.fillStyle = '#c8102e'; x.fillRect(0, 0, 54, 128); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

// ---------- الأعلام ----------
function buildFlag(root, x, z, h, kind) {
  const g = new THREE.Group(); g.position.set(x, 0, z); root.add(g);
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(.05, .08, h, 8), mat('#e8e8e8', { metalness: .6, roughness: .35 })); pole.position.y = h / 2; pole.castShadow = true; g.add(pole);
  const ball = new THREE.Mesh(new THREE.SphereGeometry(.09, 8, 6), mat('#d4af37', { metalness: .8, roughness: .3 })); ball.position.y = h + .05; g.add(ball);
  const W = 1.8, H = 1.2, geo = new THREE.PlaneGeometry(W, H, 14, 3); geo.translate(W / 2, 0, 0);
  const cloth = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: flagTexture(kind), side: THREE.DoubleSide, roughness: .9 }));
  const yaw = new THREE.Group(); yaw.position.y = h - H / 2 - .05; g.add(yaw); yaw.add(cloth);
  return { yaw, cloth, base: Float32Array.from(geo.attributes.position.array), W, ph: R() * 6 };
}

// ---------- كُمّ الريح (Windsock) ----------
function buildSock(root, x, y, z) {
  const g = new THREE.Group(); g.position.set(x, y, z); root.add(g);
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(.06, .08, 6, 8), mat('#d9d9d9', { metalness: .5 })); pole.position.y = 3; g.add(pole);
  const c = document.createElement('canvas'); c.width = 128; c.height = 8; const cx = c.getContext('2d');
  for (let i = 0; i < 5; i++) { cx.fillStyle = i % 2 ? '#ffffff' : '#ff5a12'; cx.fillRect(i * 25.6, 0, 25.6, 8); }
  const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace;
  const geo = new THREE.CylinderGeometry(.18, .38, 2.2, 14, 6, true); geo.rotateZ(Math.PI / 2); geo.translate(1.1, 0, 0); // يمتد على +X من الحلقة
  { const uv = geo.attributes.uv, p = geo.attributes.position; for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getX(i) / 2.2, uv.getX(i)); }
  const sock = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: tx, side: THREE.DoubleSide, roughness: .9 }));
  const yaw = new THREE.Group(); yaw.position.y = 6; g.add(yaw);
  const tilt = new THREE.Group(); yaw.add(tilt); tilt.add(sock);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(.38, .025, 6, 16), mat('#888', { metalness: .6 })); ring.rotation.y = Math.PI / 2; yaw.add(ring);
  return { yaw, tilt, sock, ph: R() * 6 };
}

// ---------- النوارس ----------
function buildGulls(root, n) {
  const wing = new THREE.BufferGeometry();
  // جناح منحنٍ قليلًا: من الكتف (0) إلى الطرف (+X)
  wing.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, .18, 0, 0, -.12, .55, .03, -.05, .55, .03, -.05, 0, 0, .18, .55, .03, .1, .55, .03, .1, .55, .03, -.05, .95, -.02, -.12], 3));
  wing.computeVertexNormals();
  const body = new THREE.CapsuleGeometry(.07, .32, 3, 6); body.rotateX(Math.PI / 2);
  const wm = new THREE.MeshStandardMaterial({ color: '#f4f4f2', side: THREE.DoubleSide, roughness: .9 }), bmat = mat('#ececea');
  const wingL = wing.clone(); wingL.scale(-1, 1, 1);
  const L = new THREE.InstancedMesh(wingL, wm, n), Rw = new THREE.InstancedMesh(wing, wm, n), B = new THREE.InstancedMesh(body, bmat, n);
  for (const m of [L, Rw, B]) { m.frustumCulled = false; root.add(m); }
  const birds = Array.from({ length: n }, (_, i) => ({ cx: -60 + R() * 220, cz: -40 + R() * 150, r: 18 + R() * 40, y: 12 + R() * 26, w: (.16 + R() * .12) * (R() < .5 ? -1 : 1), a: R() * 6.28, fl: 5 + R() * 2, ph: R() * 6.28, s: .9 + R() * .35 }));
  return { L, Rw, B, birds };
}

// ---------- سفن بعيدة ----------
function buildShip(len) {
  const g = new THREE.Group();
  const hull = new THREE.Mesh(new THREE.BoxGeometry(len * .16, len * .1, len), mat('#2b3a4a', { roughness: .6 })); hull.position.y = len * .03; g.add(hull);
  const bow = new THREE.Mesh(new THREE.ConeGeometry(len * .08, len * .14, 4, 1), hull.material); bow.rotation.set(-Math.PI / 2, 0, Math.PI / 4); bow.scale.set(1, 1, .62); bow.position.set(0, len * .03, -len * .56); g.add(bow);
  const boot = new THREE.Mesh(new THREE.BoxGeometry(len * .161, len * .025, len * 1.001), mat('#8a2a22')); boot.position.y = -len * .005; g.add(boot);
  const house = new THREE.Mesh(new THREE.BoxGeometry(len * .14, len * .12, len * .1), mat('#f0f0ec')); house.position.set(0, len * .14, len * .38); g.add(house);
  const funnel = new THREE.Mesh(new THREE.CylinderGeometry(len * .02, len * .024, len * .07, 10), mat('#c8102e')); funnel.position.set(0, len * .23, len * .43); g.add(funnel);
  const cols = ['#b23a2a', '#1f5d8c', '#e0a21b', '#2f7d4a', '#d9d6cf'];
  for (let i = 0; i < 9; i++) { const c = new THREE.Mesh(new THREE.BoxGeometry(len * .14, len * .05 * (1 + (i % 3) * .5), len * .07), mat(cols[i % 5])); c.position.set(0, len * (.1 + .0125 * (i % 3)), -len * .3 + i * len * .075); g.add(c); }
  return g;
}

export function buildLife(scene, root, opts = {}) {
  const low = !!opts.low;
  const flags = [
    buildFlag(root, 115 - 4.5, 104, 11, 'harbor'), buildFlag(root, 115 + 4.5, 104, 11, 'green'),
    buildFlag(root, 103, 30, 8, 'red'), buildFlag(root, 103, 70, 8, 'harbor'),
    buildFlag(root, -66, 93, 8, 'green'), buildFlag(root, -10, 96, 9, 'harbor'),
  ];
  // كُمّ الريح على رأس كاسر الأمواج الشرقي قرب المدخل وعلى رصيف الإرساء الجانبي: يقرؤه المتدرب قبل الاقتراب
  const socks = [buildSock(root, 34, 2.6, -60), buildSock(root, QUAY_SOCK.x, 1.3, QUAY_SOCK.z)];
  const gulls = buildGulls(root, low ? 9 : 22);
  // سفن تجارية وعبّارة وقارب شراعي تعبر الأفق خارج منطقة التدريب
  const ships = [
    { m: buildShip(140), a: [-3200, -2300], b: [3400, -2600], v: 5.5 },
    { m: buildShip(95), a: [3600, -1500], b: [-3600, -1750], v: 6.5 },
    { m: simpleBoat(14, 4.2, '#f4f4f2', 'motor'), a: [-1800, -1100], b: [1600, -900], v: 8 },
    { m: simpleBoat(10, 3.2, '#f2f0e6', 'sail'), a: [-900, -700], b: [-400, -1400], v: 2.6 },
  ];
  const glowM = new THREE.SpriteMaterial({ color: '#fff4d8', blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false });
  for (const s of ships) {
    root.add(s.m); s.L = Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]); s.t0 = R() * s.L; s.psi = Math.atan2(s.b[0] - s.a[0], -(s.b[1] - s.a[1]));
    const box = new THREE.Box3().setFromObject(s.m), sp = new THREE.Sprite(glowM); sp.scale.setScalar(Math.max(6, (box.max.y - box.min.y) * .8)); sp.position.y = box.max.y + 1; sp.visible = false; s.m.add(sp); s.light = sp;
  }
  // يخوت راسية خارج منطقة التدريب: حياة بحرية بسيطة وأجسام تصطدم بها فعليًا
  const anchored = [];
  const anchors = [
    { x: 250, z: -190, psi: -.55, len: 9.5, color: '#f2f0e6' },
    { x: -215, z: -220, psi: 2.15, len: 11.2, color: '#f0eee6' },
    { x: 310, z: -610, psi: -.30, len: 12.5, color: '#e9e4d8' },
  ];
  for (const a of anchors) {
    const m = simpleBoat(a.len, 3.0, a.color, 'sail');
    m.position.set(a.x, 0, a.z); m.rotation.order = 'YXZ'; m.rotation.y = -a.psi; root.add(m);
    const sp = new THREE.Sprite(glowM); sp.scale.setScalar(1.0); sp.position.y = a.len * 1.34; sp.visible = false; m.add(sp);
    anchored.push({ m, light: sp, x: a.x, z: a.z, psi: a.psi, ph: R() * 6 });
    if (opts.colliders) opts.colliders.push(makeOBB(a.x, a.z, 1.5, a.len / 2, a.psi, 'boat', .3));
  }
  const _q = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, 'YXZ'), _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1);
  let frameN = 0;

  return {
    flags, socks, gulls, ships,
    // wind: متجه سرعة الهواء [x,z] م/ث (الاتجاه الذي تهب نحوه)
    update(t, dt, wind, night, ocean) {
      frameN++;
      const ws = Math.hypot(wind[0], wind[1]), kn = ws * KN, dirYaw = Math.atan2(-wind[1], wind[0]); // دوران حول Y يجعل +X محليًا باتجاه الريح
      const lift = clamp(kn / 15, 0, 1); // 0 = متدلٍّ، 1 = أفقي تمامًا
      // الأعلام: تحديث الرؤوس كل إطارين على النظارة
      if (!low || frameN % 2 === 0) for (const f of flags) {
        f.yaw.rotation.y = dirYaw + Math.sin(t * .7 + f.ph) * .12 * (1 - lift * .5);
        const p = f.cloth.geometry.attributes.position, b = f.base, amp = .05 + .22 * lift, k = 3.2, sp = 4 + kn * .45, droop = (1 - lift) * 1.15;
        for (let i = 0; i < p.count; i++) {
          const x0 = b[i * 3], y0 = b[i * 3 + 1], u = x0 / f.W;
          const wave = Math.sin(x0 * k - t * sp + f.ph) * amp * u + Math.sin(x0 * k * 2.1 - t * sp * 1.7 + y0 * 2) * amp * .35 * u;
          // دون ريح يتدلّى القماش نحو الأسفل بمحاذاة السارية
          const ang = droop * u * 1.25; p.setXYZ(i, x0 * Math.cos(ang), y0 - x0 * Math.sin(ang), wave);
        }
        p.needsUpdate = true; f.cloth.geometry.computeVertexNormals();
      }
      for (const s of socks) {
        s.yaw.rotation.y = dirYaw + Math.sin(t * 1.1 + s.ph) * .08 * (.4 + lift);
        s.tilt.rotation.z = -(1 - lift) * 1.35 + Math.sin(t * 2.3 + s.ph) * .05 * lift; // يرتفع الكُمّ مع اشتداد الريح
      }
      // النوارس: نهارًا فقط
      const G = gulls; G.L.visible = G.Rw.visible = G.B.visible = !night;
      if (!night) {
        G.birds.forEach((b, i) => {
          b.a += b.w * dt; const x = b.cx + Math.cos(b.a) * b.r, z = b.cz + Math.sin(b.a) * b.r, y = b.y + Math.sin(t * .4 + b.ph) * 2.5;
          const heading = Math.atan2(Math.sin(b.a) * b.w, -Math.cos(b.a) * b.w); // مماس الدائرة (المقدمة على -Z)
          const glide = Math.sin(t * .23 + b.ph) > .1; // فترات انزلاق دون رفرفة
          const flap = glide ? .12 : Math.sin(t * b.fl + b.ph) * .55, bank = -Math.sign(b.w) * .35;
          _p.set(x, y, z); _s.setScalar(b.s);
          _e.set(0, heading, bank); _q.setFromEuler(_e); _m.compose(_p, _q, _s); G.B.setMatrixAt(i, _m);
          _e.set(0, heading, bank + flap); _q.setFromEuler(_e); _m.compose(_p, _q, _s); G.Rw.setMatrixAt(i, _m);
          _e.set(0, heading, bank - flap); _q.setFromEuler(_e); _m.compose(_p, _q, _s); G.L.setMatrixAt(i, _m);
        });
        G.L.instanceMatrix.needsUpdate = G.Rw.instanceMatrix.needsUpdate = G.B.instanceMatrix.needsUpdate = true;
      }
      for (const s of ships) {
        const d = (s.t0 + t * s.v) % (2 * s.L), fwd = d < s.L, k = (fwd ? d : 2 * s.L - d) / s.L;
        const x = s.a[0] + (s.b[0] - s.a[0]) * k, z = s.a[1] + (s.b[1] - s.a[1]) * k;
        s.m.position.set(x, ocean ? ocean.height(x, z, t) * .4 : 0, z); s.m.rotation.y = -(s.psi + (fwd ? 0 : Math.PI));
        s.light.visible = night;
      }
      // اليخوت الراسية: طفو وميل مع الموج، وضوء مرسى ليلًا
      for (const s of anchored) {
        if (!ocean) { s.light.visible = night; continue; }
        const fxv = -Math.sin(s.psi), fzv = -Math.cos(s.psi), rxv = Math.cos(s.psi), rzv = -Math.sin(s.psi);
        const h = ocean.height(s.x, s.z, t);
        const hf = ocean.height(s.x + fxv * 2.3, s.z + fzv * 2.3, t), hb = ocean.height(s.x - fxv * 2.3, s.z - fzv * 2.3, t);
        const hr = ocean.height(s.x + rxv * 1.2, s.z + rzv * 1.2, t), hl = ocean.height(s.x - rxv * 1.2, s.z - rzv * 1.2, t);
        s.m.position.set(s.x, h - .08, s.z);
        s.m.rotation.y = -s.psi + Math.sin(t * .08 + s.ph) * .028;
        s.m.rotation.x = (hf - hb) * .3 + Math.sin(t * .9 + s.ph) * .006;
        s.m.rotation.z = (hr - hl) * .45 + Math.sin(t * .7 + s.ph) * .008;
        s.light.visible = night;
      }
    },
    anchored,
    quality: low ? 'low' : 'high',
  };
}
