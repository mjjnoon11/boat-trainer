// يدا المتدرب داخل النظارة بدل عصي التحكم.
// النموذج: generic-hand من مشروع immersive-web/webxr-input-profiles على GitHub (يد مكسوّة بهيكل 25 مفصلًا
// بنفس تسمية مفاصل WebXR Hand Input). نحرك الأصابع بأنفسنا (حركية أمامية) من حالة أزرار يد التحكم:
//   الزناد ← السبابة، القبضة ← الوسطى والبنصر والخنصر، لمس الأزرار/العصا ← الإبهام.
// عند الإمساك بالعجلة أو الذراع تنتقل اليد المرئية لتلتف حول الحافة أو المقبض وتتحرك معها.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const F = ['index', 'middle', 'ring', 'pinky'];
const CHAINS = { thumb: ['thumb-metacarpal', 'thumb-phalanx-proximal', 'thumb-phalanx-distal', 'thumb-tip'] };
for (const f of F) CHAINS[f] = ['metacarpal', 'phalanx-proximal', 'phalanx-intermediate', 'phalanx-distal', 'tip'].map(j => `${f}-finger-${j}`);
// زوايا الانثناء (راديان) عند الانثناء الكامل لكل مفصل في السلسلة
const FLEX = { thumb: [.3, .5, .8, 0], index: [0, 1.4, 1.65, 1.0, 0], middle: [0, 1.45, 1.65, 1.0, 0], ring: [0, 1.5, 1.6, 1.0, 0], pinky: [0, 1.55, 1.55, 1.0, 0] };
// في إطار كل مفصل (WebXR): ‎-Z نحو طرف الإصبع، ‎+Y ظهر اليد ⇒ الانثناء نحو الكف دوران سالب حول X
const SIGN = -1;
// إطار مساحة القبضة (gripSpace) في WebXR: ‎-Z على طول المقبض نحو الإبهام، ‎+X ظهر اليد اليمنى (‎-X لليسرى)،
// ‎+Y على امتداد الذراع. نحاذي معصم النموذج عليه بحيث يقع المقبض داخل الأصابع المنثنية.
function gripAlign(handed) {
  const s = handed === 'left' ? -1 : 1, m = new THREE.Matrix4();
  m.makeBasis(new THREE.Vector3(0, 0, s), new THREE.Vector3(s, 0, 0), new THREE.Vector3(0, 1, 0));
  m.setPosition(.03 * s, .085, 0);
  return m;
}

const m1 = new THREE.Matrix4(), m2 = new THREE.Matrix4(), rx = new THREE.Matrix4(), vA = new THREE.Vector3();

export class PosedHand {
  constructor(path, handed, parent, color = '#c99a7a') {
    this.handed = handed; this.ready = false; this.curl = { thumb: .2, index: .1, middle: .2, ring: .2, pinky: .2 };
    this.root = new THREE.Group(); this.root.visible = false; parent.add(this.root);
    this.inner = new THREE.Group(); this.inner.matrixAutoUpdate = false; this.root.add(this.inner);
    // تُرسم اليد بعد اللوحات العائمة (التي لا تكتب العمق) فتظهر أمامها، مع بقاء اختبار العمق مع الزورق
    this.mat = new THREE.MeshStandardMaterial({ color, roughness: .62, metalness: 0, transparent: true, opacity: 1, depthWrite: true });
    new GLTFLoader().load(path + handed + '.glb', g => this.init(g.scene), undefined, () => { this.failed = true; });
  }
  init(scene) {
    this.bones = {}; this.bind = {};
    scene.traverse(o => {
      if (o.isBone || /finger|thumb|wrist/.test(o.name)) { this.bones[o.name] = o; this.bind[o.name] = new THREE.Matrix4().compose(o.position, o.quaternion, o.scale); }
      if (o.isSkinnedMesh) { o.material = this.mat; o.frustumCulled = false; o.castShadow = true; o.renderOrder = 1001; }
    });
    if (!this.bones.wrist) { this.failed = true; return; }
    this.rest = {}; // المصفوفة المحلية لكل مفصل نسبة إلى المفصل السابق في وضع الراحة
    for (const [f, ch] of Object.entries(CHAINS)) this.rest[f] = ch.map((n, k) => k ? m1.copy(this.bind[ch[k - 1]]).invert().multiply(this.bind[n]).clone() : this.bind[n].clone());
    this.inner.matrix.copy(gripAlign(this.handed)).multiply(m2.copy(this.bind.wrist).invert());
    this.inner.add(scene); this.ready = true; this.pose(this.curl);
  }
  // curl: {thumb, index, middle, ring, pinky} من 0 (مفرودة) إلى 1 (منثنية كليًا)
  pose(curl) {
    Object.assign(this.curl, curl); if (!this.ready) return;
    for (const [f, ch] of Object.entries(CHAINS)) {
      const c = this.curl[f], fl = FLEX[f]; let P = null;
      ch.forEach((n, k) => {
        P = k ? m1.copy(P).multiply(this.rest[f][k]) : m1.copy(this.rest[f][0]);
        if (fl[k]) P.multiply(rx.makeRotationX(SIGN * fl[k] * c));
        P = P.clone(); P.decompose(this.bones[n].position, this.bones[n].quaternion, this.bones[n].scale);
      });
    }
  }
  // يضع اليد بإطار قبضة (موضع + اتجاه) في إحداثيات الأب
  place(pos, quat) { this.root.position.copy(pos); this.root.quaternion.copy(quat); }
  tip(name = 'index-finger-tip', out = vA) { return this.ready ? this.bones[name].getWorldPosition(out) : this.root.getWorldPosition(out); }
}
