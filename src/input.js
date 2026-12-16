// المدخلات على الكمبيوتر والبروجكتر: لوحة المفاتيح، الفأرة (النظر حول القمرة)، يد التحكم أو عجلة قيادة USB (Gamepad API).
// الذراع أحادي (تسارع + تعشيق) مع "سكتة" عند الحياد كما في أذرع المحركات الخارجية الحقيقية.
import { clamp } from './util.js';
import { SPEC } from './boat/physics.js';

const ACTION_KEYS = {
  KeyE: 'engine', KeyK: 'kill', KeyL: 'lights', KeyJ: 'lifejacket', KeyU: 'unmoor', KeyM: 'mob', KeyV: 'view',
  Escape: 'menu', KeyP: 'pause', KeyF: 'fullscreen', KeyC: 'center', Space: 'neutral', KeyI: 'instructor', KeyN: 'chart',
};

export class Controls {
  constructor(dom, onAction) {
    this.keys = {}; this.onAction = onAction;
    this.wheel = 0; this.lever = 0; this.look = { yaw: 0, pitch: -.12 };
    this.horn = false; this.hold = 0; this.gp = null; this.gpPrev = []; this.gpActive = false; this.enabled = true;
    addEventListener('keydown', e => {
      if (e.target.closest && e.target.closest('input,select,textarea,.lil-gui')) return;
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
      if (!e.repeat && ACTION_KEYS[e.code]) onAction(ACTION_KEYS[e.code]);
      if (e.code === 'KeyW' || e.code === 'ArrowUp' || e.code === 'KeyS' || e.code === 'ArrowDown') if (!this.keys[e.code]) this.hold = 0;
      this.keys[e.code] = true;
    });
    addEventListener('keyup', e => { this.keys[e.code] = false; });
    addEventListener('blur', () => { this.keys = {}; });
    // النظر بالفأرة
    let drag = null;
    dom.addEventListener('pointerdown', e => { drag = { x: e.clientX, y: e.clientY, yaw: this.look.yaw, pitch: this.look.pitch }; dom.setPointerCapture(e.pointerId); });
    dom.addEventListener('pointermove', e => { if (!drag) return; this.look.yaw = drag.yaw - (e.clientX - drag.x) * .004; this.look.pitch = clamp(drag.pitch - (e.clientY - drag.y) * .004, -1.2, .9); });
    dom.addEventListener('pointerup', () => { drag = null; });
    dom.addEventListener('dblclick', () => { this.look.yaw = 0; this.look.pitch = -.12; });
  }

  moveLever(d) {
    if (this.hold > 0) return; // سكتة الحياد: يجب رفع المفتاح ثم الضغط مجددًا لتجاوز الحياد
    const before = this.lever, after = clamp(before + d, -1, 1);
    if ((before > 0 && after < 0) || (before < 0 && after > 0) || (before !== 0 && Math.abs(after) < .004)) { this.lever = 0; this.hold = 1; this.onAction('detent'); return; }
    this.lever = after;
  }

  update(dt) {
    if (!this.enabled) return;
    const k = this.keys, fast = k.ShiftLeft || k.ShiftRight;
    const st = (k.KeyD || k.ArrowRight ? 1 : 0) - (k.KeyA || k.ArrowLeft ? 1 : 0);
    if (st) { this.wheel = clamp(this.wheel + st * (fast ? 900 : 380) * dt, -SPEC.wheelLock, SPEC.wheelLock); this.gpActive = false; }
    const th = (k.KeyW || k.ArrowUp ? 1 : 0) - (k.KeyS || k.ArrowDown ? 1 : 0);
    if (th) { this.moveLever(th * (fast ? 1.2 : .45) * dt); this.gpActive = false; } else this.hold = 0;
    if (k.KeyC) this.wheel *= Math.exp(-dt * 6);
    this.horn = !!k.KeyH;
    this.pollGamepad(dt);
  }

  pollGamepad() {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    let gp = null; for (const p of pads) if (p && p.connected && p.mapping !== 'xr-standard') { gp = p; break; }
    this.gp = gp; if (!gp) return;
    const ax = gp.axes[0] || 0, rt = gp.buttons[7] ? gp.buttons[7].value : 0, lt = gp.buttons[6] ? gp.buttons[6].value : 0;
    if (Math.abs(ax) > .08 || rt > .03 || lt > .03) this.gpActive = true;
    if (this.gpActive) {
      this.wheel = (Math.abs(ax) > .04 ? ax : 0) * SPEC.wheelLock;
      this.lever = rt > .03 ? SPEC.detent + rt * (1 - SPEC.detent) : lt > .03 ? -(SPEC.detent + lt * (1 - SPEC.detent)) : 0;
    }
    const map = { 0: 'engine', 1: 'kill', 2: 'lights', 3: 'mob', 5: 'view', 8: 'chart', 9: 'menu' };
    gp.buttons.forEach((b, i) => { if (b.pressed && !this.gpPrev[i] && map[i]) this.onAction(map[i]); this.gpPrev[i] = b.pressed; });
    if (gp.buttons[4] && gp.buttons[4].pressed) this.horn = true;
    if (gp.axes.length > 3 && (Math.abs(gp.axes[2]) > .15 || Math.abs(gp.axes[3]) > .15)) { this.look.yaw -= gp.axes[2] * .03; this.look.pitch = clamp(this.look.pitch - gp.axes[3] * .02, -1.2, .9); }
  }
}
