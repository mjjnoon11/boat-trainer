// أدوات التمرين في المشهد: علامة الهدف، إطار المربط، عوّامات التدريب البرتقالية، دمية "رجل في الماء"، عائق طافٍ، وسفينة حركة ملاحية
import * as THREE from 'three';
import { simpleBoat } from '../world/harbor.js';
import { fwd, bearing, wrapPi, makeOBB, setOBB, D2R } from '../util.js';

export function createProps(scene) {
  const root = new THREE.Group(); scene.add(root);
  // حلقة الهدف
  const ringMat = new THREE.MeshBasicMaterial({ color: '#3ce7d4', transparent: true, opacity: .7, side: THREE.DoubleSide, depthWrite: false, fog: false });
  const marker = new THREE.Group();
  const ring = new THREE.Mesh(new THREE.RingGeometry(.92, 1, 64), ringMat); ring.rotation.x = -Math.PI / 2; marker.add(ring);
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 30, 32, 1, true), new THREE.MeshBasicMaterial({ color: '#3ce7d4', transparent: true, opacity: .12, side: THREE.DoubleSide, depthWrite: false, fog: false }));
  beam.position.y = 15; marker.add(beam); marker.visible = false; root.add(marker);
  // إطار المربط
  const boxLine = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1, .6, 1)), new THREE.LineBasicMaterial({ color: '#3ce7d4' }));
  const boxFill = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: '#3ce7d4', transparent: true, opacity: .18, depthWrite: false }));
  boxFill.rotation.x = -Math.PI / 2; const berthBox = new THREE.Group(); berthBox.add(boxLine, boxFill); berthBox.visible = false; root.add(berthBox);
  // عوّامات التدريب
  const buoyGeo = new THREE.SphereGeometry(.6, 20, 14), buoyMat = new THREE.MeshStandardMaterial({ color: '#ff6a13', roughness: .4 });
  const buoys = [];
  // دمية رجل في الماء (بسترة نجاة برتقالية)
  const dummy = new THREE.Group();
  const vest = new THREE.Mesh(new THREE.TorusGeometry(.32, .16, 10, 20), new THREE.MeshStandardMaterial({ color: '#ff6a13', roughness: .5 })); vest.rotation.x = Math.PI / 2; dummy.add(vest);
  const head = new THREE.Mesh(new THREE.SphereGeometry(.14, 14, 10), new THREE.MeshStandardMaterial({ color: '#c99a7a' })); head.position.y = .28; dummy.add(head);
  const arm = new THREE.Mesh(new THREE.CapsuleGeometry(.05, .5, 4, 8), new THREE.MeshStandardMaterial({ color: '#ff6a13' })); arm.position.set(.25, .5, 0); arm.rotation.z = -.4; dummy.add(arm);
  const strobe = new THREE.Mesh(new THREE.SphereGeometry(.05, 8, 6), new THREE.MeshBasicMaterial({ color: '#fff' })); strobe.position.set(-.2, .22, 0); dummy.add(strobe);
  dummy.visible = false; root.add(dummy);
  // عائق طافٍ (حاوية)
  const obstacle = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.2, 6), new THREE.MeshStandardMaterial({ color: '#a0412a', roughness: .7 }));
  obstacle.visible = false; root.add(obstacle);
  const arrow = (() => { const c = document.createElement('canvas'); c.width = 256; c.height = 128; const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false, fog: false })); s.scale.set(10, 5, 1); s.visible = false; root.add(s); s.userData = { c, t }; return s; })();

  const P = {
    root, marker, berthBox, buoys, dummy, obstacle, arrow,
    showMarker(x, z, r = 6, color = '#3ce7d4') { marker.visible = true; marker.position.set(x, .1, z); marker.scale.set(r, 1, r); ringMat.color.set(color); beam.material.color.set(color); },
    hideMarker() { marker.visible = false; },
    showBox(x, z, hx, hz, a) { berthBox.visible = true; berthBox.position.set(x, .35, z); berthBox.scale.set(hx * 2, 1, hz * 2); berthBox.rotation.y = -a; },
    hideBox() { berthBox.visible = false; },
    addBuoy(x, z) { const m = new THREE.Mesh(buoyGeo, buoyMat); m.castShadow = true; m.position.set(x, 0, z); root.add(m); buoys.push({ m, x, z }); return buoys[buoys.length - 1]; },
    setArrow(text, color) { const { c, t } = arrow.userData, x = c.getContext('2d'); x.clearRect(0, 0, 256, 128); x.fillStyle = color; x.beginPath(); x.roundRect ? x.roundRect(0, 0, 256, 128, 20) : x.rect(0, 0, 256, 128); x.fill(); x.fillStyle = '#fff'; x.font = 'bold 84px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(text, 128, 68); t.needsUpdate = true; },
    clear() { buoys.forEach(b => root.remove(b.m)); buoys.length = 0; marker.visible = berthBox.visible = dummy.visible = obstacle.visible = arrow.visible = false; },
    update(t, ocean) {
      if (marker.visible) { ring.material.opacity = .45 + .3 * Math.sin(t * 4); marker.position.y = ocean.height(marker.position.x, marker.position.z, t) + .05; }
      for (const b of buoys) b.m.position.y = ocean.height(b.x, b.z, t) - .15;
      if (dummy.visible) { dummy.position.y = ocean.height(dummy.position.x, dummy.position.z, t) - .1; strobe.visible = (t % 1.2) < .12; arm.rotation.z = -.4 + Math.sin(t * 3) * .5; }
      if (obstacle.visible) obstacle.position.y = ocean.height(obstacle.position.x, obstacle.position.z, t) - .3;
    },
  };
  return P;
}

// سفينة حركة ملاحية تتبع مسارًا ذهابًا وإيابًا مع أضواء ملاحة بقطاعاتها الصحيحة (COLREG)
export function createTraffic(scene, colliders) {
  const mesh = simpleBoat(12, 4, '#2c4a6b', 'work'); scene.add(mesh); mesh.visible = false;
  const col = makeOBB(0, 0, 2, 6, 0, 'boat', .3);
  const glowTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, '#fff'); g.addColorStop(.35, 'rgba(255,255,255,.5)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
  const L = (c, x, y, z) => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: c, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false })); s.position.set(x, y, z); s.scale.set(2.2, 2.2, 1); mesh.add(s); return s; };
  const lights = { mast: L('#fffbe8', 0, 7.2, -1), port: L('#ff2a1a', -1.9, 3.2, -1.5), stbd: L('#25ff6a', 1.9, 3.2, -1.5), stern: L('#fffbe8', 0, 2.6, 5.9) };
  const T = { mesh, col, active: false, x: 0, z: 0, psi: 0, sp: 3.6, path: [], i: 0, dir: 1,
    start(path, sp = 3.6) { this.path = path; this.i = 1; this.dir = 1; [this.x, this.z] = path[0]; this.psi = bearing(path[1][0] - this.x, path[1][1] - this.z); this.sp = sp; this.cruise = sp; this.active = true; mesh.visible = true; if (!colliders.includes(col)) colliders.push(col); },
    stop() { this.active = false; mesh.visible = false; const k = colliders.indexOf(col); if (k >= 0) colliders.splice(k, 1); },
    step(dt, bx = 1e9, bz = 1e9) {
      if (!this.active) return;
      const [tx, tz] = this.path[this.i], d = Math.hypot(tx - this.x, tz - this.z);
      if (d < 15) { if (this.i + this.dir >= this.path.length || this.i + this.dir < 0) this.dir *= -1; this.i += this.dir; }
      // تلتزم السفينة بالجانب الأيمن من القناة (COLREG القاعدة 9)
      const w0 = bearing(tx - this.x, tz - this.z), ox = Math.cos(w0) * 9, oz = Math.sin(w0) * 9;
      // تفادي الزورق: إذا كان أمامها وقريبًا تنعطف يمينًا وتخفف السرعة (COLREG القاعدتان 8 و14)
      const db = Math.hypot(bx - this.x, bz - this.z), rb = wrapPi(bearing(bx - this.x, bz - this.z) - this.psi), risk = db < 45 && Math.abs(rb) < .9;
      const want = (d > 25 ? bearing(tx + ox - this.x, tz + oz - this.z) : w0) + (risk ? .6 : 0), e = wrapPi(want - this.psi);
      const spT = risk ? 1.6 : this.cruise || this.sp; if (!this.cruise) this.cruise = this.sp; this.sp += (spT - this.sp) * Math.min(1, dt * .4);
      this.psi = wrapPi(this.psi + Math.max(-.15 * dt, Math.min(.15 * dt, e)));
      const [fx, fz] = fwd(this.psi); this.x += fx * this.sp * dt; this.z += fz * this.sp * dt;
      setOBB(col, this.x, this.z, this.psi); // المحور الطويل للصندوق (hz) يوازي اتجاه السفينة
    },
    frame(t, ocean, night, obsX, obsZ) {
      if (!this.active) return;
      mesh.position.set(this.x, ocean.height(this.x, this.z, t) - .1, this.z); mesh.rotation.y = -this.psi;
      // قطاعات الأضواء: جانبية 112.5° لكل جهة، الصاري 225° أمامي، المؤخرة 135° خلفي
      const rel = wrapPi(bearing(obsX - this.x, obsZ - this.z) - this.psi) / D2R;
      lights.mast.visible = night && Math.abs(rel) <= 112.5;
      lights.stbd.visible = night && rel >= 0 && rel <= 112.5;
      lights.port.visible = night && rel <= 0 && rel >= -112.5;
      lights.stern.visible = night && Math.abs(rel) > 112.5;
    },
  };
  return T;
}
