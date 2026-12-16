// الواقع الافتراضي (WebXR) لنظارة Meta Quest 3/3S:
// - المتدرب يقف عند عجلة القيادة؛ أرضية الغرفة = سطح الزورق (local-floor).
// - الإمساك الفعلي بالعجلة والذراع بزر القبضة (Grip)، أو عصا التحكم كبديل.
// - مؤشر ليزر للقوائم بالزناد، اهتزاز عند الاصطدام وعند سكتة الحياد.
// - إظهار حدود غرفة التدريب (4×5 م) وإعادة التمركز.
import * as THREE from 'three';
import { clamp, wrapPi, R2D } from './util.js';
import { SPEC } from './boat/physics.js';
import { BOAT_DIM } from './boat/model.js';
import { S } from './settings.js';
import { XRControllerModelFactory } from 'three/addons/webxr/XRControllerModelFactory.js';
import { XRHandModelFactory } from 'three/addons/webxr/XRHandModelFactory.js';
import { PosedHand } from './hands.js';

// نماذج أيدي التحكم الحقيقية (Quest Touch Plus …) من مشروع immersive-web/webxr-input-profiles على GitHub،
// محفوظة محليًا في vendor/ فتعمل دون إنترنت؛ النسخة المنشورة تقرؤها من CDN.
const ctrlFactory = new XRControllerModelFactory();
const PROFILES = document.querySelector('script[type="importmap"]')?.textContent.includes('cdn.jsdelivr')
  ? 'https://cdn.jsdelivr.net/npm/@webxr-input-profiles/assets@1.0/dist/profiles' : 'vendor/webxr-input-profiles@1.0';
ctrlFactory.path = PROFILES;
const HAND_PATH = PROFILES + '/generic-hand/';
// اسم الأمر لكل أداة ملموسة في الكونسول
const TOUCH_ACTION = { menu: 'vrpause', engine: 'engine', mob: 'mob', lights: 'lights', lifejacket: 'lifejacket', kill: 'kill', unmoor: 'unmoor' };
const v3 = new THREE.Vector3(), v4 = new THREE.Vector3(), vX = new THREE.Vector3(), vY = new THREE.Vector3(), vZ = new THREE.Vector3(), mB = new THREE.Matrix4(), q2 = new THREE.Quaternion();

const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), q1 = new THREE.Quaternion(), e1 = new THREE.Euler();

export class XRSystem {
  constructor(renderer, scene, camera, helmFrame, bm, ctl, onAction) {
    Object.assign(this, { r: renderer, scene, camera, helmFrame, bm, ctl, onAction, active: false, panels: [] });
    renderer.xr.enabled = true;
    renderer.xr.setReferenceSpaceType('local-floor');
    this.rig = new THREE.Group(); helmFrame.add(this.rig);
    this.ray = new THREE.Raycaster();
    // اليدان المرسومتان (تتحركان من يدي التحكم)، ونموذجا اليد الحقيقية عند تتبع اليدين دون يدي تحكم
    this.posed = { left: new PosedHand(HAND_PATH, 'left', this.rig), right: new PosedHand(HAND_PATH, 'right', this.rig) };
    const hf = new XRHandModelFactory(); hf.setPath(HAND_PATH);
    this.hands = [0, 1].map(i => this.makeHand(i, hf));
    // حبل الإيقاف المطاطي الأحمر من مفتاحه إلى معصم اليد اليسرى
    this.cord = new THREE.Line(new THREE.BufferGeometry().setFromPoints(Array.from({ length: 24 }, () => new THREE.Vector3())), new THREE.LineBasicMaterial({ color: '#e0201c' }));
    this.cord.frustumCulled = false; this.cord.visible = false; this.rig.add(this.cord);
    // هالة تومض حول الأداة التي تطلبها الخطوة الحالية من التمرين
    this.halo = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), new THREE.MeshBasicMaterial({ color: '#3ce7d4', transparent: true, opacity: .3, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.halo.visible = false; this.halo.renderOrder = 998; scene.add(this.halo);
    this.touchCool = {};
    this.room = new THREE.Group(); this.rig.add(this.room); this.drawRoom();
    // حلقة تضييق مجال الرؤية لتقليل دوار الحركة
    this.vig = new THREE.Mesh(new THREE.RingGeometry(.11, .6, 48), new THREE.ShaderMaterial({
      transparent: true, depthTest: false, depthWrite: false, uniforms: { uO: { value: 0 } },
      vertexShader: 'varying vec2 vP;void main(){vP=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: 'uniform float uO;varying vec2 vP;void main(){float r=length(vP);gl_FragColor=vec4(0.,0.,0.,smoothstep(.12,.24,r)*uO);}',
    }));
    this.vig.position.z = -.12; this.vig.renderOrder = 999; this.vig.visible = false;
    renderer.xr.addEventListener('sessionstart', () => {
      this.active = true; this.rig.add(camera); camera.add(this.vig); this.vig.visible = true;
      if (renderer.xr.setFoveation) renderer.xr.setFoveation(1);
      this.tryBounds(); this.pendingRecenter = 3; onAction('xrstart'); // إعادة التمركز بعد أن ترسم النظارة أول إطاراتها (وضعية الرأس صحيحة)
    });
    renderer.xr.addEventListener('sessionend', () => { this.active = false; this.cord.visible = false; this.posed.left.root.visible = this.posed.right.root.visible = false; this.room.visible = false; this.vig.visible = false; camera.remove(this.vig); scene.add(camera); onAction('xrend'); });
  }

  async supported() { try { return !!(navigator.xr && await navigator.xr.isSessionSupported('immersive-vr')); } catch (e) { return false; } }
  async enter() {
    const s = await navigator.xr.requestSession('immersive-vr', { optionalFeatures: ['local-floor', 'bounded-floor', 'hand-tracking', 'layers'] });
    await this.r.xr.setSession(s);
  }
  exit() { const s = this.r.xr.getSession(); if (s) s.end(); }

  makeHand(i, hf) {
    const c = this.r.xr.getController(i), g = this.r.xr.getControllerGrip(i), th = this.r.xr.getHand(i);
    this.rig.add(c, g, th); th.add(hf.createHandModel(th, 'mesh'));
    // شكل بديل بسيط حتى يكتمل تحميل نموذج اليد الحقيقي (أو إذا تعذّر)
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(.025, .09, 4, 10), new THREE.MeshStandardMaterial({ color: '#2c3138', roughness: .5 }));
    body.rotation.x = Math.PI / 2; g.add(body);
    const model = ctrlFactory.createControllerModel(g); g.add(model);
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 0, -1)]),
      new THREE.LineBasicMaterial({ color: '#7ff', transparent: true, opacity: .85, depthTest: false }));
    line.renderOrder = 1001; line.scale.z = 2.5; line.visible = false; c.add(line);
    // نقطة المؤشر حيث يصيب الليزر اللوحة
    const dot = new THREE.Mesh(new THREE.SphereGeometry(.009, 12, 8), new THREE.MeshBasicMaterial({ color: '#fff', depthTest: false }));
    dot.renderOrder = 1002; dot.visible = false; this.rig.add(dot);
    const h = { c, g, th, line, dot, body, model, src: null, hand: '', squeeze: false, grab: null, prevA: 0, prev: [], stickHold: false, hit: null, hov: null, touching: {}, fist: false };
    c.addEventListener('connected', e => { h.src = e.data; h.hand = e.data.handedness; });
    c.addEventListener('disconnected', () => { h.src = null; });
    // القبضة على قائمة قابلة للتحريك تسحبها؛ وإلا تمسك العجلة أو الذراع
    c.addEventListener('squeezestart', () => { h.squeeze = true; if (h.hit && h.hit.panel.movable) this.startDrag(h); else this.tryGrab(h); });
    c.addEventListener('squeezeend', () => { h.squeeze = false; h.grab = null; this.endDrag(h); });
    c.addEventListener('selectend', () => this.endDrag(h));
    th.addEventListener('connected', e => { h.tracked = !!e.data.hand; });
    c.addEventListener('selectstart', () => { if (h.hit) { const p = h.hit.panel, id = p.hit(h.hit.uv); if (id === '_drag') this.startDrag(h); else if (id && p.onClick) { this.pulse(h, .4, 30); p.onClick(id); } } });
    return h;
  }
  // سحب لوحة: النقطة المصابة تبقى تحت الليزر على البعد نفسه، واللوحة تلتفت نحو الرأس وتبقى قائمة
  startDrag(h) {
    if (!h.hit || !h.hit.point) return; const m = h.hit.panel.mesh;
    h.drag = { panel: h.hit.panel, d: h.hit.distance, off: m.worldToLocal(h.hit.point.clone()) }; this.pulse(h, .5, 30);
  }
  endDrag(h) { if (h.drag) { const p = h.drag.panel; h.drag = null; if (p.onMoved) p.onMoved(); this.pulse(h, .3, 20); } }
  dragUpdate(h, dt) {
    const g = h.drag, m = g.panel.mesh, gp = h.src && h.src.gamepad;
    if (!m.visible) { h.drag = null; return; }
    if (gp) { const sy = gp.axes[3] || 0; if (Math.abs(sy) > .2) g.d = clamp(g.d - sy * .9 * dt, .45, 3); }
    h.c.updateMatrixWorld(); const o = v3.setFromMatrixPosition(h.c.matrixWorld), dir = v4.set(0, 0, -1).applyQuaternion(h.c.getWorldQuaternion(q2));
    const P = vX.copy(o).addScaledVector(dir, g.d), head = this.camera.getWorldPosition(vY);
    m.position.copy(this.rig.worldToLocal(vZ.copy(P)));
    m.lookAt(head); m.updateMatrixWorld(true);
    const w = m.localToWorld(v2.copy(g.off)); P.multiplyScalar(2).sub(w);
    m.position.copy(this.rig.worldToLocal(P)); m.position.y = Math.max(.6, m.position.y); m.lookAt(head);
  }
  pulse(h, s, ms) { const a = h.src && h.src.gamepad && h.src.gamepad.hapticActuators; if (a && a[0]) try { a[0].pulse(s, ms); } catch (e) { /* غير مدعوم */ } }
  pulseAll(s, ms) { this.hands.forEach(h => this.pulse(h, s, ms)); }

  wheelAngle(p) { const l = this.bm.wheel.parent.worldToLocal(v2.copy(p)); return Math.atan2(l.y, l.x); }
  leverValue(p) { const l = this.bm.lever.parent.worldToLocal(v2.copy(p)).sub(this.bm.lever.position); return clamp(Math.atan2(-l.z, l.y) / .7, -1, 1); }
  // نقطة الإمساك: مركز قبضة يد التحكم، أو وسط الكف عند تتبع اليدين
  grabPoint(h, out) {
    const j = h.src && h.src.hand && h.th.joints && h.th.joints['middle-finger-phalanx-proximal'];
    return j ? j.getWorldPosition(out) : h.g.getWorldPosition(out);
  }
  tryGrab(h) {
    const p = this.grabPoint(h, v1);
    if (p.distanceTo(this.bm.wheel.getWorldPosition(v2)) < .3) {
      h.grab = 'wheel'; h.prevA = this.wheelAngle(p);
      const l = this.bm.wheel.worldToLocal(v2.copy(p)); h.rimA = Math.atan2(l.y, l.x); // موضع اليد على حافة العجلة (يدور معها)
      this.pulse(h, .3, 40); return;
    }
    if (p.distanceTo(this.bm.lever.localToWorld(v2.set(0, .27, 0))) < .16) { h.grab = 'lever'; this.pulse(h, .3, 40); return; }
    // الإمساك بسترة النجاة أو بحبل الرسو يعادل لمسهما
    for (const t of this.bm.touch) if (t.grab && t.obj.visible && p.distanceTo(t.obj.getWorldPosition(v2)) < t.r + .05) { this.fireTouch(h, t); return; }
  }

  // ضغط أداة في الكونسول (زر، مفتاح، حبل الإيقاف، السترة، حبل الرسو)
  fireTouch(h, t) {
    const now = performance.now(); if (now - (this.touchCool[t.id] || 0) < 700) return; this.touchCool[t.id] = now;
    this.pulse(h, .55, 45); if (t.cap) t.pressT = .16;
    if (TOUCH_ACTION[t.id]) this.onAction(TOUCH_ACTION[t.id]);
  }

  // إطار القبضة الظاهري لليد المرسومة: على حافة العجلة أو مقبض الذراع أثناء الإمساك، وإلا إطار يد التحكم
  handFrame(h, pos, quat) {
    const rigQ = this.rig.getWorldQuaternion(q2).invert();
    if (h.grab === 'wheel' || h.grab === 'lever') {
      const W = h.grab === 'wheel' ? this.bm.wheel : this.bm.lever;
      W.updateMatrixWorld();
      if (h.grab === 'wheel') { const a = h.rimA; v3.set(Math.cos(a) * .18, Math.sin(a) * .18, 0); vZ.set(-Math.sin(a), Math.cos(a), 0); }
      else { v3.set(0, .27, 0); vZ.set(1, 0, 0); }
      pos.copy(this.rig.worldToLocal(W.localToWorld(v3)));
      vZ.transformDirection(W.matrixWorld).applyQuaternion(rigQ);
      // اتجاه المقبض بإشارة توافق يد التحكم، ومحور ظهر اليد أقرب ما يكون لوضع يد المتدرب الحقيقية
      vX.set(1, 0, 0).applyQuaternion(h.g.quaternion); v4.set(0, 0, 1).applyQuaternion(h.g.quaternion);
      if (vZ.dot(v4) < 0) vZ.negate();
      vX.addScaledVector(vZ, -vX.dot(vZ)).normalize(); vY.crossVectors(vZ, vX);
      quat.setFromRotationMatrix(mB.makeBasis(vX, vY, vZ));
    } else { pos.copy(h.g.position); quat.copy(h.g.quaternion); }
  }

  // تحديث اليدين: الوضع، انثناء الأصابع، اللمس، وحبل الإيقاف
  updateHands(dt) {
    const k = Math.min(1, dt * 18);
    for (const h of this.hands) {
      const P = this.posed[h.hand], tracked = !!(h.src && h.src.hand);
      if (!P) continue;
      const show = !!h.src && !tracked && P.ready;
      // يد التحكم الحقيقية تظهر فقط إذا تعذّر تحميل نموذج اليد؛ والشكل البسيط حتى يكتمل التحميل
      P.root.visible = show; h.model.visible = !!P.failed && !tracked;
      h.body.visible = !!h.src && !tracked && !P.ready && !(P.failed && h.model.motionController);
      if (!show && !tracked) continue;
      let tip;
      if (show) {
        const gp = h.src.gamepad, b = i => (gp && gp.buttons[i]) || { value: 0, touched: false, pressed: false };
        let tgt;
        if (h.grab === 'wheel') tgt = { thumb: .75, index: .82, middle: .88, ring: .88, pinky: .88 };
        else if (h.grab === 'lever') tgt = { thumb: .7, index: .72, middle: .8, ring: .85, pinky: .85 };
        else {
          const tr = b(0), sq = b(1), thumbOn = b(3).touched || b(4).touched || b(5).touched || (gp && gp.buttons[6] && gp.buttons[6].touched);
          const others = .12 + .82 * sq.value;
          tgt = { index: tr.touched || tr.value > .05 ? .3 + .65 * tr.value : 0, middle: others, ring: others + .03, pinky: others + .05, thumb: thumbOn || sq.value > .5 ? .55 : .12 };
        }
        const cur = P.curl, nx = {}; for (const f in tgt) nx[f] = cur[f] + (tgt[f] - cur[f]) * k; P.pose(nx);
        this.handFrame(h, v1, q1); P.place(v1, q1); P.root.updateMatrixWorld(true);
        tip = P.tip('index-finger-tip', v3);
      } else {
        const j = h.th.joints && h.th.joints['index-finger-tip']; if (!j) continue;
        tip = j.getWorldPosition(v3);
        // تتبع اليدين: قبضة الكف قرب العجلة أو الذراع = إمساك
        const w = h.th.joints['wrist'], mt = h.th.joints['middle-finger-tip'], rt = h.th.joints['ring-finger-tip'];
        if (w && mt && rt) {
          const d = (w.position.distanceTo(mt.position) + w.position.distanceTo(rt.position)) / 2;
          if (!h.fist && d < .095) { h.fist = true; h.squeeze = true; this.tryGrab(h); }
          else if (h.fist && d > .12) { h.fist = false; h.squeeze = false; h.grab = null; }
        }
      }
      // اللمس بطرف السبابة (لا أثناء الإمساك)
      if (h.grab) continue;
      for (const t of this.bm.touch) {
        if (!t.obj || !t.obj.visible || !t.obj.parent) continue;
        const d = tip.distanceTo(t.obj.getWorldPosition(v4)), was = h.touching[t.id];
        if (!was && d < t.r * (t.kind === 'hold' ? .95 : .75)) { h.touching[t.id] = true; if (t.kind === 'hold') this.pulse(h, .3, 30); else this.fireTouch(h, t); }
        else if (was && d > t.r * 1.3) h.touching[t.id] = false;
        if (h.touching[t.id] && t.kind === 'hold') { this.ctl.hornVR = true; t.pressT = .1; }
      }
    }
    // حركة غطاء الزر عند ضغطه
    for (const t of this.bm.touch) if (t.cap) { t.pressT = Math.max(0, (t.pressT || 0) - dt); t.cap.position.z = (t.id === 'lights' ? .012 : .006) - (t.pressT > 0 ? .006 : 0); }
    // حبل الإيقاف موصول بمعصم اليد اليسرى (اليمنى إن لم توجد)
    const L = this.posed.left.root.visible ? this.posed.left : this.posed.right.root.visible ? this.posed.right : null;
    const kc = this.bm.touch.find(t => t.id === 'kill');
    this.cord.visible = !!(L && this.boatRef && this.boatRef.killCord && kc);
    if (this.cord.visible) {
      const a = this.rig.worldToLocal(kc.obj.getWorldPosition(v1)), b2 = this.rig.worldToLocal(L.root.getWorldPosition(v2).clone()), pa = this.cord.geometry.attributes.position;
      for (let i = 0; i < pa.count; i++) { const u = i / (pa.count - 1), sag = Math.sin(u * Math.PI) * (.12 + .06 * Math.max(0, .6 - a.distanceTo(b2))); pa.setXYZ(i, a.x + (b2.x - a.x) * u + Math.sin(u * 40) * .006, a.y + (b2.y - a.y) * u - sag, a.z + (b2.z - a.z) * u + Math.cos(u * 40) * .006); }
      pa.needsUpdate = true;
    }
  }

  // الهالة حول الأداة المطلوبة في الخطوة الحالية (guide يعيد معرّف الأداة أو null)
  updateGuide(t) {
    const id = this.guide ? this.guide() : null, it = id && this.bm.touch.find(x => x.id === id);
    this.halo.visible = !!(it && it.obj && it.obj.visible);
    if (this.halo.visible) { it.obj.getWorldPosition(this.halo.position); this.halo.scale.setScalar(Math.max(.05, it.r * .9) * (1 + .12 * Math.sin(t * 6))); this.halo.material.opacity = .18 + .14 * (.5 + .5 * Math.sin(t * 6)); }
  }

  recenter() {
    // يجعل رأس المتدرب الحالي عند موقع الدفّة متجهًا نحو مقدمة الزورق
    const p = this.camera.position.clone(); e1.setFromQuaternion(this.camera.quaternion, 'YXZ');
    const yaw = e1.y; this.rig.rotation.set(0, -yaw, 0);
    const rp = p.clone().setY(0).applyAxisAngle(new THREE.Vector3(0, 1, 0), -yaw);
    this.rig.position.set(BOAT_DIM.helm.x - rp.x, BOAT_DIM.deckY, BOAT_DIM.helm.z - rp.z);
    if (this.onRecenter) this.onRecenter();
  }

  // يضع لوحة أمام رأس المتدرب في اتجاه نظره الأفقي: dist متر أمامه، و dy متر فوق/تحت مستوى العين، ووجهها نحو العين.
  // اللوحات أبناء لحامل النظارة (إطار الزورق)، فتبقى ثابتة مع الزورق ولا تتأرجح مع الرأس.
  placeInFront(mesh, dist, dy) {
    if (mesh.parent !== this.rig) this.rig.add(mesh);
    const hp = this.camera.position; e1.setFromQuaternion(this.camera.quaternion, 'YXZ');
    const yaw = e1.y;
    mesh.position.set(hp.x - Math.sin(yaw) * dist, Math.max(.9, hp.y + dy), hp.z - Math.cos(yaw) * dist);
    this.rig.updateMatrixWorld(true);
    mesh.lookAt(this.rig.localToWorld(v1.copy(hp)));
  }

  async tryBounds() {
    try {
      const s = this.r.xr.getSession(), ref = await s.requestReferenceSpace('bounded-floor');
      if (ref.boundsGeometry && ref.boundsGeometry.length > 2) this.drawRoom(ref.boundsGeometry.map(p => [p.x, p.z]));
    } catch (e) { /* النظارة لم توفر حدودًا — نرسم المستطيل الافتراضي */ }
  }
  drawRoom(poly) {
    this.room.clear();
    const w = S.roomW / 2, l = S.roomL / 2;
    poly = poly || [[-w, -l], [w, -l], [w, l], [-w, l]];
    const pts = poly.map(([x, z]) => new THREE.Vector3(x, .01, z)); pts.push(pts[0].clone());
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineDashedMaterial({ color: '#3ce7d4', dashSize: .15, gapSize: .1, transparent: true, opacity: .7 }));
    line.computeLineDistances(); this.room.add(line); this.room.visible = S.showRoom && this.active; // حدود الغرفة داخل النظارة فقط
  }

  unhover(hit) { if (hit && hit.panel.hover && !this.hands.some(o => o.hit && o.hit.panel === hit.panel)) { hit.panel.hover = null; hit.panel.dirty = true; } }

  update(dt, boat) {
    this.boatRef = boat; this.ctl.hornVR = false;
    if (!this.active) return;
    if (this.pendingRecenter && this.r.xr.isPresenting && --this.pendingRecenter === 0) this.recenter();
    let wheelGrab = false, leverGrab = false; const menuOpen = this.panels.some(p => p.modal && p.mesh.visible);
    for (const h of this.hands) {
      if (h.grab === 'wheel') { wheelGrab = true; const a = this.wheelAngle(this.grabPoint(h, v1)); this.ctl.wheel = clamp(this.ctl.wheel - wrapPi(a - h.prevA) * R2D, -SPEC.wheelLock, SPEC.wheelLock); h.prevA = a; }
      if (h.grab === 'lever') {
        leverGrab = true; let nv = this.leverValue(this.grabPoint(h, v1));
        if (Math.abs(nv) < SPEC.detent * .6) nv = 0;
        if ((this.ctl.lever === 0) !== (nv === 0)) this.pulse(h, .6, 25);
        this.ctl.lever = nv; this.ctl.gpActive = false;
      }
      if (h.drag) this.dragUpdate(h, dt);
      const gp = h.src && h.src.gamepad; if (!gp) continue;
      const sx = gp.axes[2] || 0, sy = gp.axes[3] || 0;
      // العصا أثناء السحب أو التأشير على القائمة تحرّكها ولا تقود الزورق
      if (h.drag) continue;
      // ما دامت قائمة مفتوحة لا تقود العصا الزورق؛ وإن كانت تؤشر على القائمة تقرّبها وتكبّرها
      if (menuOpen) { if (h.hit && h.hit.panel.onStick && (Math.abs(sx) > .2 || Math.abs(sy) > .2)) h.hit.panel.onStick(sx, sy, dt); continue; }
      if (h.hand === 'left' && !wheelGrab && Math.abs(sx) > .15) this.ctl.wheel = clamp(this.ctl.wheel + sx * 380 * dt, -SPEC.wheelLock, SPEC.wheelLock);
      if (h.hand === 'right' && !leverGrab) {
        if (Math.abs(sy) > .25) { if (!h.stickHold) { const b = this.ctl.lever; this.ctl.hold = 0; this.ctl.moveLever(-sy * .5 * dt); if (b !== 0 && this.ctl.lever === 0) { h.stickHold = true; this.pulse(h, .6, 25); } } }
        else h.stickHold = false;
      }
      const map = h.hand === 'right' ? { 4: 'engine', 5: 'kill' } : { 4: 'lights', 5: 'vrpause', 3: 'recenter' };
      gp.buttons.forEach((b, i) => { if (b.pressed && !h.prev[i] && map[i]) map[i] === 'recenter' ? this.recenter() : this.onAction(map[i]); h.prev[i] = b.pressed; });
      if (h.hand === 'right' && gp.buttons[3] && gp.buttons[3].pressed) this.ctl.hornVR = true; // الضغط على العصا اليمنى = البوق
    }
    // مؤشر الليزر على اللوحات
    // الخط يظهر عند فتح قائمة، أو عند توجيه اليد نحو لوحة القيادة؛ ولا يظهر ما دامت اليد ممسكة بالعجلة أو الذراع
    const vis = this.panels.filter(p => p.mesh.visible && p.mesh.parent), modal = vis.some(p => p.modal);
    for (const h of this.hands) {
      const prevHit = h.hit; h.hit = null; h.line.scale.z = 2.5; h.dot.visible = false;
      if (!h.src || !vis.length || h.grab) { h.line.visible = false; this.unhover(prevHit); continue; }
      h.c.updateMatrixWorld(); this.ray.ray.origin.setFromMatrixPosition(h.c.matrixWorld);
      this.ray.ray.direction.set(0, 0, -1).applyQuaternion(h.c.getWorldQuaternion(q1));
      const hit = this.ray.intersectObjects(vis.map(p => p.mesh), false)[0];
      h.line.visible = modal || !!hit;
      if (hit) {
        h.hit = { panel: hit.object.userData.panel, uv: hit.uv, point: hit.point.clone(), distance: hit.distance }; h.line.scale.z = hit.distance;
        h.dot.visible = true; h.dot.position.copy(this.rig.worldToLocal(v1.copy(hit.point)));
        const p = h.hit.panel, id = p.hit(hit.uv);
        if (id !== p.hover) { p.hover = id; p.dirty = true; if (id) this.pulse(h, .12, 12); }
        if (prevHit && prevHit.panel !== p) this.unhover(prevHit);
      } else this.unhover(prevHit);
    }
    this.updateHands(dt);
    // تضييق الرؤية أثناء الدوران السريع
    const o = S.vignette ? clamp((Math.abs(boat.r) - .12) * 1.6 + (Math.abs(boat.u) > 12 ? .1 : 0), 0, .75) : 0;
    this.vig.material.uniforms.uO.value += (o - this.vig.material.uniforms.uO.value) * Math.min(1, dt * 5);
    this.room.visible = S.showRoom;
  }
}
