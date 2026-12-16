// لوحة ثلاثية الأبعاد مرسومة على Canvas — تُستخدم داخل نظارة الواقع الافتراضي (قوائم، تعليمات، نتائج، اختبارات)
import * as THREE from 'three';
import { EN } from '../i18n.js';
// الإحداثيات تُكتب من اليمين (عربي)؛ في الإنجليزية تنعكس أفقيًا تلقائيًا

export class Panel3D {
  constructor(wM, hM, wPx = 1024, hPx = Math.round(1024 * hM / wM)) {
    this.c = document.createElement('canvas'); this.c.width = wPx; this.c.height = hPx;
    this.x = this.c.getContext('2d'); this.W = wPx; this.H = hPx;
    this.tex = new THREE.CanvasTexture(this.c); this.tex.colorSpace = THREE.SRGBColorSpace;
    // تُرسم اللوحة فوق كل شيء (بلا اختبار عمق) حتى لا يحجبها الزجاج الأمامي أو الكونسول أو المتدرب نفسه
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(wM, hM), new THREE.MeshBasicMaterial({ map: this.tex, transparent: true, toneMapped: false, depthTest: false, depthWrite: false }));
    this.mesh.userData.panel = this; this.mesh.renderOrder = 1000; this.wM = wM; this.hM = hM;
    this.tex.anisotropy = 8; this.tex.generateMipmaps = true; this.tex.minFilter = THREE.LinearMipmapLinearFilter;
    this.buttons = []; this.hover = null; this.oy = 0; // oy: إزاحة المحتوى تحت شريط العنوان
  }
  begin(bg = 'rgba(8,20,30,.88)') {
    const x = this.x; x.clearRect(0, 0, this.W, this.H); this.buttons = []; this.oy = 0;
    x.fillStyle = bg; rr(x, 0, 0, this.W, this.H, 28); x.fill();
    x.direction = EN ? 'ltr' : 'rtl'; x.textAlign = EN ? 'left' : 'right'; x.textBaseline = 'middle';
    return x;
  }
  text(s, xR, y, size = 30, color = '#fff', weight = 700, align = 'right') {
    if (EN) { xR = this.W - xR; align = align === 'right' ? 'left' : align === 'left' ? 'right' : align; }
    const x = this.x; x.font = `${weight} ${size}px Cairo, sans-serif`; x.fillStyle = color; x.textAlign = align; x.fillText(s, xR, y + this.oy);
  }
  wrap(s, xR, y, maxW, size = 28, color = '#e8eef2', lh = 1.45) {
    if (EN) xR = this.W - xR;
    const x = this.x; x.font = `500 ${size}px Cairo, sans-serif`; x.fillStyle = color; x.textAlign = EN ? 'left' : 'right';
    const words = String(s).split(' '); let line = '', yy = y + this.oy;
    for (const w of words) { const t = line ? line + ' ' + w : w; if (x.measureText(t).width > maxW && line) { x.fillText(line, xR, yy); line = w; yy += size * lh; } else line = t; }
    if (line) x.fillText(line, xR, yy); return yy + size * lh - this.oy;
  }
  button(id, label, x0, y0, w, h, opt = {}) {
    if (EN) x0 = this.W - x0 - w; y0 += this.oy;
    const x = this.x, hov = this.hover === id;
    x.fillStyle = opt.primary ? (hov ? '#ff8440' : '#ff6a13') : opt.on ? '#2aa8a0' : (hov ? 'rgba(255,255,255,.28)' : 'rgba(255,255,255,.12)');
    rr(x, x0, y0, w, h, 16); x.fill();
    x.font = `700 ${opt.size || 30}px Cairo, sans-serif`; x.fillStyle = '#fff'; x.textAlign = 'center'; x.fillText(label, x0 + w / 2, y0 + h / 2 + 2);
    this.buttons.push({ id, x0, y0, w, h });
  }
  // منطقة تفاعل غير مرسومة (مثل مقبض السحب)؛ تُضاف بعد الأزرار حتى تكون الأزرار أولى بالإصابة
  area(id, x0, y0, w, h) { this.buttons.push({ id, x0, y0, w, h }); }
  end() { this.tex.needsUpdate = true; }
  hit(uv) {
    const px = uv.x * this.W, py = (1 - uv.y) * this.H;
    for (const b of this.buttons) if (px >= b.x0 && px <= b.x0 + b.w && py >= b.y0 && py <= b.y0 + b.h) return b.id;
    return null;
  }
}
export function rr(x, a, b, w, h, r) { x.beginPath(); x.moveTo(a + r, b); x.arcTo(a + w, b, a + w, b + h, r); x.arcTo(a + w, b + h, a, b + h, r); x.arcTo(a, b + h, a, b, r); x.arcTo(a, b, a + w, b, r); x.closePath(); }
