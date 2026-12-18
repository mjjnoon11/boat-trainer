// نقطة الدخول: تجميع المشهد، حلقة المحاكاة بخطوة ثابتة (50 هرتز) مع الاستيفاء، الكاميرات، الأثر المائي والرذاذ، الأحداث والتحكم.
import { T } from './i18n.js';
import * as THREE from 'three';
import Stats from 'three/addons/libs/stats.module.js';
import { S, saveSettings } from './settings.js';
import { clamp, lerp, wrapPi, fwd, stbd, D2R, R2D, windVec, currentVec } from './util.js';
import { SkySystem } from './world/sky.js';
import { Ocean } from './world/ocean.js';
import { buildHarbor } from './world/harbor.js';
import { createMarks, updateMarks } from './world/marks.js';
import { buildBoat, BOAT_DIM } from './boat/model.js';
import { BoatPhysics, SPEC } from './boat/physics.js';
import { Controls } from './input.js';
import { XRSystem } from './xr.js';
import { Snd } from './audio.js';
import { createProps, createTraffic } from './training/props.js';
import { Runner, scenarioList } from './training/scenarios.js';
import { UI } from './ui/hud.js';
import { createDynamics } from './world/dynamics.js';
import { buildLife } from './world/life.js';
import { Offline } from './offline.js';
import { advanceSpring, makeEmissionBudget } from './world/motion.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

const ua = navigator.userAgent, isQuest = /OculusBrowser|Quest/i.test(ua);
const low = S.quality === 'low' || (S.quality === 'auto' && (isQuest || /Android|iPhone|iPad/i.test(ua)));

// ---------- المشهد ----------
const canvas = document.getElementById('gl');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: !low, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, low ? 1 : 2));
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(68, innerWidth / innerHeight, .05, 30000); scene.add(camera);

const sky = new SkySystem(renderer, scene, low);
if (low) sky.sun.shadow.mapSize.set(1024, 1024);
const ocean = new Ocean(scene, sky.cubeRT.texture, low);
const harbor = buildHarbor(scene, S.region, low);
// حقل العمق للون المياه الضحلة، ومعامل الحماية: الأمواج داخل الميناء خلف كاسري الأمواج نحو 22% من الخارج
ocean.setField(harbor.depth, (x, z) => (x > -128 && x < 128 && z > -56 && z < 95 ? .22 : 1), harbor.foam);
const marks = createMarks(scene, S.region, low);
const bm = buildBoat(); scene.add(bm.group);
bm.group.rotation.order = 'YXZ';
const helmFrame = new THREE.Group(); helmFrame.rotation.order = 'YXZ'; scene.add(helmFrame);
const life = buildLife(scene, harbor.root, { low, colliders: harbor.colliders });
const props = createProps(scene);
const traffic = createTraffic(scene, harbor.colliders);
const boat = new BoatPhysics();

const app = {
  scene, camera, renderer, sky, ocean, harbor, marks, life, bm, helmFrame, props, traffic, boat, snd: Snd,
  env: { wind: [0, 0], current: [0, 0], sea: S.sea }, baseWind: [0, 0], simT: 0, appWind: 0, region: S.region,
  view: S.view || 'helm', paused: true, free: false, mobMark: null, night: false, boatView: { x: 0, z: 0, psi: 0 },
};
const world = { colliders: harbor.colliders, depth: harbor.depth };
const controls = app.controls = new Controls(canvas, onAction);
const xr = app.xr = new XRSystem(renderer, scene, camera, helmFrame, bm, controls, onAction);
// الأداة التي تنتظرها الخطوة الحالية من التمرين (تومض حولها هالة، ويلمسها المتدرب بيده في النظارة)
const GUIDE_ID = { lifejacket: 'lifejacket', kill: 'kill', engine: 'engine', lights: 'lights', unmoor: 'unmoor' };
xr.guide = () => {
  const s = runner.active && !app.paused && runner.step; if (!s) return null;
  if (s.kind === 'checklist' && s.list) { const n = s.list.find(i => !i.done); return n ? GUIDE_ID[n.key] || null : null; }
  if (s.kind === 'mob' && s.phase === 1 && !s.pressed) return 'mob';
  return null;
};
const runner = app.runner = new Runner(app);
app.scenarios = scenarioList(app);
const ui = app.ui = new UI(app);
const dyn = app.dyn = createDynamics(app);
// توهج الأضواء (Bloom) على الكمبيوتر والبروجكتر فقط؛ النظارة ترسم مباشرة
let composer = null, bloom = null;
if (!low) {
  composer = new EffectComposer(renderer); composer.addPass(new RenderPass(scene, camera));
  bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), .2, .45, .9); composer.addPass(bloom); composer.addPass(new OutputPass());
}
const hitEl = document.createElement('div'); hitEl.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:5;background:radial-gradient(ellipse at center,rgba(255,0,0,0) 45%,rgba(200,0,0,.75));opacity:0';
document.body.append(hitEl);

// ---------- البيئة ----------
app.applyEnv = (scn) => {
  scn = scn || (runner.active ? runner.scn : null);
  const tod = (scn && scn.tod) || S.tod;
  const p = sky.apply(tod, S.fog);
  ocean.setSea(S.sea, S.windFrom, S.windKn); ocean.setLook(sky, p); harbor.scenery.setLook(sky, tod, S.fog);
  app.baseWind = windVec(S.windFrom, S.windKn);
  app.env.current = currentVec(S.curTo, S.curKn); app.env.sea = S.sea;
  app.night = tod !== 'day';
};
app.setPaused = p => { app.paused = p; controls.enabled = !p; };
let prev = { x: 0, z: 0, psi: 0 };
app.syncPrev = () => { prev = { x: boat.x, z: boat.z, psi: boat.psi }; };
app.teleported = () => { app.syncPrev(); wake.clear(); spray.clear(); snapHull = true; app.dyn?.teleported(); }; // بعد أي نقل فوري للزورق
const FREE_START = { x: 10, z: 60, psi: 0 };
app.startFree = () => {
  runner.abort(); props.clear(); app.free = true; app.mobMark = null; dyn.reset();
  boat.reset(FREE_START.x, FREE_START.z, FREE_START.psi); Object.assign(boat, { lifejacket: true, killCord: true, engineOn: true, rpm: SPEC.idle, navLights: app.night });
  controls.wheel = controls.lever = 0; app.teleported();
  traffic.start([[45, -720], [0, -520], [38, -380], [38, -290], [0, -170]], 3.6);
  app.applyEnv(); ui.resetFeed(); ui.resume(); ui.toast(T('قيادة حرة — المحرك يعمل، والذراع على الحياد', 'Free drive — engine running, lever in neutral'));
};
app.resetBoat = () => {
  const st = runner.active ? runner.scn.start : FREE_START;
  boat.x = st.x; boat.z = st.z; boat.psi = st.psi; boat.u = boat.v = boat.r = 0; controls.lever = 0; app.teleported();
};
const startScn = runner.start.bind(runner);
runner.start = scn => { app.free = false; app.mobMark = null; dyn.reset(); startScn(scn); dyn.syncBuoys(); app.teleported(); };

// ---------- الأوامر ----------
const VIEWS = ['helm', 'chase', 'top'];
function onAction(name) {
  Snd.init();
  const t = (m, k) => ui.toast(m, k);
  switch (name) {
    case 'engine': if (!app.paused) boat.startEngine(); break;
    case 'kill': if (app.paused) return; boat.toggleKill(); t(boat.killCord ? T('حبل الإيقاف موصول بالمعصم', 'Kill cord attached to wrist') : T('حبل الإيقاف مفصول', 'Kill cord detached'), boat.killCord ? 'good' : 'bad'); break;
    case 'lights': if (app.paused) return; boat.navLights = !boat.navLights; t(boat.navLights ? T('أضواء الملاحة: تشغيل', 'Navigation lights: ON') : T('أضواء الملاحة: إطفاء', 'Navigation lights: OFF')); break;
    case 'lifejacket': if (app.paused) return; boat.lifejacket = !boat.lifejacket; t(boat.lifejacket ? T('تم ارتداء سترة النجاة', 'Lifejacket on') : T('تم خلع سترة النجاة', 'Lifejacket off'), boat.lifejacket ? 'good' : 'bad'); break;
    case 'unmoor': if (app.paused) return; if (boat.moored) { boat.moored = null; t(T('تم فك الحبال — الزورق حر', 'Lines released — boat is free'), 'good'); } else t(T('الزورق غير مربوط', 'The boat is not moored')); break;
    case 'mob': if (app.paused) return; app.mobMark = { x: boat.x, z: boat.z }; Snd.alarm(); t(T('MOB — تم تسجيل موقع السقوط في الملاح', 'MOB — position marked on the plotter'), 'bad'); break;
    case 'view': app.view = VIEWS[(VIEWS.indexOf(app.view) + 1) % VIEWS.length]; S.view = app.view; saveSettings(); t({ helm: T('كاميرا القيادة', 'Helm camera'), chase: T('كاميرا خلفية', 'Chase camera'), top: T('كاميرا علوية', 'Top camera') }[app.view]); break;
    case 'menu':
      if (ui.overlayOpen) { if (ui.mode === 'pause' || (ui.mode === 'menu' && (runner.active || app.free))) ui.resume(); else if (ui.mode !== 'menu' && ui.mode !== 'quiz') ui.menu(); }
      else ui.menu();
      break;
    // زر Y في النظارة: إيقاف مؤقت/متابعة أثناء التمرين، وفتح القائمة إن لم يكن هناك تمرين
    case 'vrpause':
      if (!ui.overlayOpen) { if (runner.active || app.free) ui.pause(true); else ui.menu(); }
      else if (ui.mode === 'pause' || (ui.mode === 'menu' && (runner.active || app.free))) ui.resume();
      return;
    case 'pause': if (ui.overlayOpen) { if (ui.mode === 'pause') ui.resume(); } else if (runner.active || app.free) ui.pause(true); break;
    case 'fullscreen': try { const p = !document.fullscreenElement ? document.documentElement.requestFullscreen?.() : document.exitFullscreen?.(); p?.catch?.(() => {}); } catch (e) { /* غير مسموح في هذا الإطار */ } break;
    case 'neutral': controls.lever = 0; Snd.click(); break;
    case 'instructor': ui.toggleGui(); break;
    case 'chart': ui.toggleChart(); break;
    case 'detent': Snd.click(); return;
    // الدخول إلى النظارة يحتفظ باختيار المتدرب: الإحاطة المفتوحة تبقى كما هي، والتمرين الجاري يظهر في لوحة الإيقاف (متابعة/إنهاء)،
    // ولا تظهر قائمة التمارين إلا إذا لم يُختر شيء بعد
    case 'xrstart': app.view = 'helm';
      if (runner.active || app.free) { if (ui.overlayOpen && ui.mode === 'menu') ui.pause(true); }
      else if (!ui.overlayOpen) ui.menu();
      ui.vrDirty = true; return;
    case 'xrend': onResize(); ui.vrDirty = true; return;
  }
  runner.action(name);
}

// ---------- الأحداث الفيزيائية ----------
function handleEvents() {
  const ev = boat.events; if (!ev.length) return;
  for (const e of ev) {
    switch (e.t) {
      case 'engineOn': ui.toast(T('تم تشغيل المحرك', 'Engine started'), 'good'); Snd.tone(220, .5, 'sawtooth', .08, 600); break;
      case 'engineOff': ui.toast(T('تم إطفاء المحرك', 'Engine stopped')); break;
      case 'startBlocked': ui.toast(e.why === 'kill' ? T('وصّل حبل الإيقاف أولًا (K)', 'Attach the kill cord first (K)') : T('أعد الذراع إلى الحياد قبل التشغيل', 'Return the lever to neutral before starting'), 'bad'); Snd.warn(); break;
      case 'killStop': ui.toast(T('توقف المحرك — حبل الإيقاف مفصول', 'Engine stopped — kill cord detached'), 'bad'); Snd.alarm(); break;
      case 'shiftFault': ui.toast(T('حوّل عبر الحياد وانتظر لحظة قبل عكس الاتجاه', 'Shift through neutral and pause before reversing'), 'bad'); Snd.warn(); xr.pulseAll(.7, 150); break;
      case 'contact': dyn.onContact(e); Snd.thud(e.speed); xr.pulseAll(clamp(e.speed, .3, 1), 120 + e.speed * 100); spray.burst(e.x, e.z, Math.min(40, 6 + e.speed * 12)); if (e.speed > .5) ui.toast(`${T('تلامس بسرعة', 'Contact at')} ${e.speed.toFixed(2)} ${T('م/ث', 'm/s')}`, 'bad'); break;
      case 'ground': ui.toast(T('جنوح! المياه ضحلة', 'Grounding! Shallow water'), 'bad'); Snd.alarm(); xr.pulseAll(1, 400); dyn.shake = 1.2; dyn.flash = .6; dyn.jolt.vp -= .5; break;
      case 'slam': Snd.thud(Math.min(2, e.g * .45)); xr.pulseAll(clamp((e.g - 1) / 3, .2, 1), 90); spray.burst(e.x, e.z, Math.round(8 + e.g * 6)); break;
      case 'markHit': Snd.thud(e.speed + .3); xr.pulseAll(.6, 120); spray.burst(e.x, e.z, 10); ui.toast(`${T('اصطدام بـ', 'Collision with')}${e.name}${e.num ? T(' رقم ', ' No. ') + e.num : ''}`, 'bad'); break;
      case 'buoyHit': Snd.thud(e.speed * .6); xr.pulseAll(.35, 80); break;
      case 'personHit': Snd.alarm(); xr.pulseAll(1, 500); dyn.flash = 1; ui.toast(T('اصطدام بالشخص في الماء!', 'Collision with the person in the water!'), 'bad'); break;
      case 'leak': Snd.alarm(); ui.toast(`${T('تسرّب مياه — سلامة البدن', 'Water ingress — hull integrity')} ${Math.round(e.hull)}${T('%. خفّف السرعة وعُد إلى الميناء', '%. Reduce speed and return to harbour')}`, 'bad', 4000); break;
    }
    runner.event(e);
  }
  ev.length = 0;
}

// ---------- الأثر المائي (Wake) ----------
const wake = (() => {
  const N = 110, pts = [], pos = new Float32Array(N * 2 * 3), col = new Float32Array(N * 2 * 4).fill(1), uv = new Float32Array(N * 2 * 2), idx = [];
  for (let i = 0; i < N - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 4)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(idx);
  // خامة الأثر: رغوة كثيفة على الحافتين (موجتا كلفن) ووسط مضطرب خفيف
  const wc = document.createElement('canvas'); wc.width = 128; wc.height = 256; const wx = wc.getContext('2d'), id = wx.createImageData(128, 256);
  for (let y = 0; y < 256; y++) for (let x = 0; x < 128; x++) { const u = x / 127, e = Math.exp(-(((u - .08) / .07) ** 2)) + Math.exp(-(((u - .92) / .07) ** 2)), c = .22 * Math.exp(-(((u - .5) / .18) ** 2)), n = Math.random();
    const a = Math.min(1, (e * (.55 + .45 * n) + c * n * 1.6)) * (n > .25 ? 1 : .4), k = (y * 128 + x) * 4; id.data[k] = id.data[k + 1] = id.data[k + 2] = 255; id.data[k + 3] = a * 255; }
  wx.putImageData(id, 0, 0); const wt = new THREE.CanvasTexture(wc); wt.wrapT = THREE.RepeatWrapping;
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, map: wt, transparent: true, depthWrite: false, side: THREE.DoubleSide, color: 0xdfeef0 }));
  m.frustumCulled = false; m.renderOrder = 2; scene.add(m);
  let tAcc = 0;
  return {
    mat: m.material,
    update(dt, t, x, z, psi, sp, surge, current) {
      tAcc += dt;
      if (tAcc >= .07) {
        tAcc %= .07;
        if (sp > .4) {
          const [fx, fz] = fwd(psi), offset = surge < -.25 ? 2.7 : -3.2;
          pts.unshift({ x: x + fx * offset, z: z + fz * offset, t, s: sp });
          if (pts.length > N) pts.pop();
        }
      }
      for (const p of pts) { p.x += current[0] * dt; p.z += current[1] * dt; }
      while (pts.length && t - pts.at(-1).t >= 8) pts.pop();
      let vAcc = 0;
      for (let i = 0; i < N; i++) {
        const p = pts[Math.min(i, pts.length - 1)];
        if (!p) { col[i * 8 + 3] = col[i * 8 + 7] = 0; continue; }
        const q = pts[Math.min(i + 1, pts.length - 1)], dx = p.x - q.x, dz = p.z - q.z, L = Math.hypot(dx, dz) || 1, age = t - p.t;
        const w = 1.1 + Math.min(age, 6) * (.5 + p.s * .09), nx = -dz / L * w, nz = dx / L * w;
        const yl = ocean.height(p.x + nx, p.z + nz, t) + .05, yr = ocean.height(p.x - nx, p.z - nz, t) + .05;
        pos.set([p.x + nx, yl, p.z + nz, p.x - nx, yr, p.z - nz], i * 6);
        vAcc = i ? vAcc + L / 9 : 0; uv.set([0, vAcc, 1, vAcc], i * 4);
        const a = i >= pts.length ? 0 : clamp(p.s / 6, 0, 1) * Math.max(0, 1 - age / 8) ** 1.5 * .85 * Math.min(1, i / 3);
        col[i * 8 + 3] = col[i * 8 + 7] = a;
      }
      g.attributes.position.needsUpdate = g.attributes.color.needsUpdate = g.attributes.uv.needsUpdate = true;
    },
    clear() { pts.length = 0; tAcc = 0; },
  };
})();

// ---------- الرذاذ ----------
const spray = (() => {
  const N = 500, pos = new Float32Array(N * 3).fill(-999), vel = new Float32Array(N * 3), life = new Float32Array(N);
  const c = document.createElement('canvas'); c.width = c.height = 32; const x = c.getContext('2d'), gr = x.createRadialGradient(16, 16, 0, 16, 16, 16); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = gr; x.fillRect(0, 0, 32, 32);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const pts = new THREE.Points(g, new THREE.PointsMaterial({ size: .35, map: new THREE.CanvasTexture(c), transparent: true, opacity: .75, depthWrite: false, color: 0xf2f8fa }));
  pts.frustumCulled = false; pts.renderOrder = 3; scene.add(pts);
  let k = 0; const budget = makeEmissionBudget();
  const emit = (px, py, pz, vx, vy, vz, l) => { const i = k++ % N; pos[i * 3] = px; pos[i * 3 + 1] = py; pos[i * 3 + 2] = pz; vel[i * 3] = vx; vel[i * 3 + 1] = vy; vel[i * 3 + 2] = vz; life[i] = l; };
  return {
    mat: pts.material,
    burst(px, pz, n) { for (let i = 0; i < n; i++) emit(px, .3, pz, (Math.random() - .5) * 3, 1 + Math.random() * 2.5, (Math.random() - .5) * 3, .9); },
    clear() { life.fill(0); budget.reset(); },
    update(dt, t, bx, bz, psi, u, yaw, wind) {
      if (u > 6) {
        const [fx, fz] = fwd(psi), [sx, sz] = stbd(psi), n = budget.take(Math.min(330, (u - 6) * 35 + Math.abs(yaw) * 160), dt);
        for (let i = 0; i < n; i++) { const s = Math.random() < .5 ? -1 : 1, along = .5 + Math.random() * 1.5;
          const px = bx + fx * along + sx * s * 1.25, pz = bz + fz * along + sz * s * 1.25, side = s * (1.5 + Math.random() * 2);
          emit(px, ocean.height(px, pz, t) + .15, pz, sx * side + fx * u * .35 + wind[0] * .18, .8 + Math.random() * 1.8, sz * side + fz * u * .35 + wind[1] * .18, .5 + Math.random() * .5); }
      }
      for (let i = 0; i < N; i++) {
        if (life[i] <= 0) { pos[i * 3 + 1] = -999; continue; }
        life[i] -= dt; vel[i * 3 + 1] -= 9.81 * dt;
        pos[i * 3] += vel[i * 3] * dt; pos[i * 3 + 1] += vel[i * 3 + 1] * dt; pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
        if (pos[i * 3 + 1] < -.2) life[i] = 0;
      }
      g.attributes.position.needsUpdate = true;
    },
  };
})();

// ---------- الحلقة ----------
const STEP = 1 / 50;
let acc = 0, last = performance.now(), stats = null, firstFrame = true, snapHull = true;
const vis = { pitch: 0, roll: 0, heave: 0 }, v3 = new THREE.Vector3(), q1 = new THREE.Quaternion(), e1 = new THREE.Euler(0, 0, 0, 'YXZ'), camWP = new THREE.Vector3();
const hullSprings = { pitch: { value: 0, velocity: 0 }, roll: { value: 0, velocity: 0 }, heave: { value: 0, velocity: 0 } };
function hullResponse(axis, target, dt, frequency) {
  const state = hullSprings[axis];
  if (snapHull) { state.value = target; state.velocity = 0; }
  return advanceSpring(state, target, dt, frequency);
}
const lastLook = { nav: null, kill: null, vest: null };

function physStep(h) {
  app.syncPrev();
  boat.lever = controls.lever; boat.wheel = controls.wheel;
  const gust = 1 + .14 * Math.sin(app.simT * .31) * Math.sin(app.simT * .13 + 1) + .06 * Math.sin(app.simT * 1.7);
  app.env.wind = [app.baseWind[0] * gust, app.baseWind[1] * gust];
  app.env.sea = S.sea * ocean.shelter(boat.x, boat.z); // البحر أهدأ داخل الميناء
  boat.step(h, app.env, world);
  dyn.step(h, app.simT);
  traffic.step(h, boat.x, boat.z);
  runner.phys(prev, h);
  handleEvents();
}

function frame(now) {
  const dt = Math.min(.1, Math.max(0, (now - last) / 1000)); last = now;
  app.simT += dt; app.frameN = (app.frameN || 0) + 1;
  controls.update(dt);
  if (!app.paused) {
    acc = Math.min(acc + dt, .25); // حد أعلى لمنع "دوامة الموت" بعد توقف المتصفح
    while (acc >= STEP) { physStep(STEP); acc -= STEP; }
  } else acc = 0;
  const a = app.paused ? 1 : acc / STEP, t = app.simT;
  // الاستيفاء بين آخر حالتين (مع معالجة التفاف الزاوية)
  const ix = lerp(prev.x, boat.x, a), iz = lerp(prev.z, boat.z, a), ipsi = prev.psi + wrapPi(boat.psi - prev.psi) * a;
  app.boatView = { x: ix, z: iz, psi: ipsi };
  // حركة البدن: أمواج + ميلان الانزلاق + الميلان في الانعطاف
  const [fx, fz] = fwd(ipsi), [sx, sz] = stbd(ipsi);
  const hc = ocean.height(ix, iz, t), hb = ocean.height(ix + fx * 2.6, iz + fz * 2.6, t), hs = ocean.height(ix - fx * 2.6, iz - fz * 2.6, t);
  const hp = ocean.height(ix - sx * 1.1, iz - sz * 1.1, t), hr = ocean.height(ix + sx * 1.1, iz + sz * 1.1, t);
  const [vx, vz] = boat.earthVel(), [cx, cz] = app.env.current;
  const waterSpeed = boat.moored ? 0 : Math.hypot(vx - cx, vz - cz);
  const u = boat.moored ? 0 : (vx - cx) * fx + (vz - cz) * fz;
  const trim = u > 0 ? .1 * Math.exp(-(((u - 6.5) / 3) ** 2)) + .035 * clamp((u - 8) / 6, 0, 1) : 0;
  const tp = Math.atan2(hb - hs, 5.2) * .85 + trim, tr = Math.atan2(hr - hp, 2.2) * .7 - clamp(boat.r * clamp(u, 0, 20) * .03, -.2, .2);
  vis.pitch = hullResponse('pitch', tp, dt, 10);
  vis.roll = hullResponse('roll', tr, dt, 9);
  vis.heave = hullResponse('heave', (hc * 2 + hb + hs + hp + hr) / 6 + .14 * clamp((u - 7) / 8, 0, 1) - .04, dt, 12);
  snapHull = false;
  const k = xr.active ? 1 - S.comfort : 1;
  bm.group.position.set(ix, vis.heave, iz); bm.group.rotation.set((vis.pitch + dyn.jolt.p) * k, -ipsi, (vis.roll + dyn.jolt.r) * k);
  helmFrame.position.copy(bm.group.position); helmFrame.rotation.copy(bm.group.rotation); helmFrame.updateMatrixWorld();
  // أجزاء الزورق
  bm.wheel.rotation.z = -controls.wheel * D2R; bm.lever.rotation.x = -controls.lever * .7;
  bm.engine.rotation.y = boat.delta; bm.prop.rotation.z = boat.prop;
  if (lastLook.nav !== boat.navLights) { lastLook.nav = boat.navLights; bm.nav.port.material.color.set(boat.navLights ? '#ff2a1a' : '#333'); bm.nav.stbd.material.color.set(boat.navLights ? '#25ff6a' : '#333'); bm.nav.mast.material.color.set(boat.navLights ? '#fffbe8' : '#333'); }
  if (lastLook.kill !== boat.killCord) { lastLook.kill = boat.killCord; bm.killMat.color.set(boat.killCord ? '#e0201c' : '#5a5a5a'); bm.kill.position.y = boat.killCord ? .99 : .93; }
  // أدوات الكونسول: السترة تختفي عند ارتدائها، حبل الرسو يظهر والزورق مربوط، مفتاح الأضواء ومؤشره، إضاءة زر المحرك
  bm.vest.visible = !boat.lifejacket; bm.cleat.visible = !!boat.moored;
  { const lt = bm.touch.find(x => x.id === 'lights'); lt.cap.rotation.x = boat.navLights ? -.5 : .5; lt.led.material.color.set(boat.navLights ? '#38ff7a' : '#333');
    bm.touch.find(x => x.id === 'engine').cap.material.emissiveIntensity = boat.engineOn ? .9 : .12; }
  xr.updateGuide(performance.now() / 1000);
  if (lastLook.vest !== boat.lifejacket) { lastLook.vest = boat.lifejacket; bm.vestMat.color.set(boat.lifejacket ? '#ff6a13' : '#2d3440'); }
  bm.avatar.visible = !xr.active && app.view !== 'helm';
  // الكاميرا (خارج النظارة)
  if (!xr.active) {
    const fov = S.projector ? 2 * Math.atan(S.projH / 2 / S.projD) * R2D : app.view === 'helm' ? 70 : 58;
    if (Math.abs(camera.fov - fov) > .01) { camera.fov = fov; camera.updateProjectionMatrix(); }
    if (app.view === 'helm') {
      camera.position.copy(helmFrame.localToWorld(v3.set(0, BOAT_DIM.deckY + 1.62, BOAT_DIM.helm.z + .1)));
      e1.set(controls.look.pitch, controls.look.yaw, 0); camera.quaternion.copy(helmFrame.quaternion).multiply(q1.setFromEuler(e1));
    } else if (app.view === 'chase') {
      const des = v3.set(ix - fx * 14, vis.heave + 4.6, iz - fz * 14);
      camera.position.lerp(des, firstFrame || camera.position.distanceTo(des) > 40 ? 1 : 1 - Math.exp(-dt * 3)); camera.lookAt(ix + fx * 4, vis.heave + 1, iz + fz * 4);
    } else { camera.position.set(ix, 85, iz); camera.rotation.set(-Math.PI / 2, 0, 0, 'XYZ'); }
    // اهتزاز الكاميرا عند الصدمات والارتطام بالأمواج (خارج النظارة فقط لتجنب الدوار)
    if (dyn.shake > .01 && app.view !== 'top') { const a = dyn.shake * dyn.shake; camera.position.x += (Math.random() - .5) * a * .09; camera.position.y += (Math.random() - .5) * a * .09; camera.rotateZ((Math.random() - .5) * a * .03); camera.rotateX((Math.random() - .5) * a * .02); }
  }
  hitEl.style.opacity = xr.active ? 0 : dyn.flash.toFixed(3);
  // العالم
  camera.getWorldPosition(camWP);
  ocean.update(t, camWP, ix, iz, ipsi, app.paused ? 0 : waterSpeed); sky.follow(app.boatView, camWP, t);
  harbor.update(t, app.night); harbor.scenery.update(t, app.night, camWP); updateMarks(marks.list, t, ocean, app.night);
  life.update(t, dt, app.env.wind, app.night, ocean);
  props.update(t, ocean); dyn.frame(dt, t); traffic.frame(t, ocean, app.night, ix, iz);
  wake.mat.color.setRGB(.87, .93, .94).multiplyScalar(Math.max(.07, sky.amb)); // الأثر يتبع إضاءة المشهد
  spray.mat.color.setRGB(.95, .97, .98).multiplyScalar(Math.max(.1, sky.amb));
  wake.update(dt, t, ix, iz, ipsi, app.paused ? 0 : waterSpeed, u, app.env.current);
  spray.update(dt, t, ix, iz, ipsi, app.paused ? 0 : u, boat.r, app.env.wind);
  // الصوت والواجهة
  app.appWind = Math.hypot(app.env.wind[0] - vx, app.env.wind[1] - vz) * 1.943844;
  // xr.update قبل الصوت: البوق يُضغط في النظارة باللمس أو بالعصا (hornVR) ويُسمع في الإطار نفسه
  xr.update(dt, boat);
  Snd.update(boat, app.appWind, (controls.horn || controls.hornVR) && !app.paused, { waterSpeed, sea: S.sea * ocean.shelter(ix, iz) });
  ui.update(dt);
  if (composer && !renderer.xr.isPresenting) { bloom.strength = app.night ? .85 : .16; bloom.threshold = app.night ? .5 : .92; composer.render(); }
  else renderer.render(scene, camera);
  if (stats) stats.update();
  if (firstFrame) { firstFrame = false; document.getElementById('loading')?.remove(); }
}

app.toggleStats = () => { if (stats) { stats.dom.remove(); stats = null; } else { stats = new Stats(); stats.dom.style.cssText = 'position:fixed;top:0;right:0;z-index:30'; document.body.append(stats.dom); } };
function onResize() { if (renderer.xr.isPresenting) return; renderer.setSize(innerWidth, innerHeight); composer?.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); }
app.onResize = onResize;
addEventListener('resize', onResize);
document.addEventListener('visibilitychange', () => { if (document.hidden && (runner.active || app.free) && !ui.overlayOpen && !xr.active) ui.pause(true); });

// البداية: الزورق مربوط في المرسى، ثم القائمة
app.applyEnv();
const b3 = harbor.berths[3]; boat.reset(b3.x, b3.z, b3.psi); boat.moored = { x: b3.x, z: b3.z, psi: b3.psi }; app.syncPrev();
ui.menu();
renderer.setAnimationLoop(frame);
Offline.init(); app.offline = Offline;
if (location.hash === '#selftest') setTimeout(() => ui.selfTest(), 800);
// أداة توليد أصوات المدرّب (للمطوّر فقط، عبر الخادم المحلي)
if (location.hash === '#voicebuild') setTimeout(async () => {
  const box = document.createElement('div'); box.className = 'ov'; box.style.zIndex = 60; box.innerHTML = '<div class="card panel"><h1>Piper voice build</h1><p id="vbP">…</p></div>'; document.body.append(box);
  try { const { buildVoices } = await import('./voice/builder.js'); window.__voicebuild = await buildVoices(app, (i, n, l) => { box.querySelector('#vbP').textContent = `${i}/${n} — ${l}`; }); box.querySelector('#vbP').textContent = JSON.stringify(window.__voicebuild); }
  catch (e) { window.__voicebuild = { error: e.message }; box.querySelector('#vbP').textContent = 'Error: ' + e.message; console.error(e); }
}, 800);
// استيراد التسجيلات البشرية من tools/_voice/<lang>/ إلى ملف الصوت المجمّع (للمطوّر فقط)
if (location.hash === '#voiceimport') setTimeout(async () => {
  try { const { importVoices } = await import('./voice/importer.js'); window.__voiceimport = await importVoices(app, (i, n) => { document.title = `voice ${i}/${n}`; }); }
  catch (e) { window.__voiceimport = { error: e.message }; console.error(e); }
}, 800);
// قائمة العبارات المنطوقة (لكتابة التشكيل)
app.voiceLines = async () => (await import('./voice/lines.js')).collectLines(app);
// للفحص والاختبار الآلي من وحدة التحكم: تشغيل المحاكاة sec ثانية دون انتظار الإطارات
app.debugStep = (sec) => { for (let i = 0; i < sec / STEP; i++) { controls.update(STEP); app.simT += STEP; physStep(STEP); } };
window.__app = app;
