// وضع العمل دون شبكة: تسجيل عامل الخدمة (sw.js) ومتابعة تخزين الملفات، ورسالة حالة للقائمة الرئيسية.
import { T } from './i18n.js';

export const Offline = {
  state: 'off',   // off: غير مدعوم هنا، wait: جارٍ التجهيز، ready: جاهز، error: تعذّر
  done: 0, total: 0, version: '', listeners: new Set(),
  on(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); },
  emit() { for (const f of this.listeners) try { f(this); } catch (e) { /* */ } },

  init() {
    const h = location.hash;
    if (h.includes('selftest') || h.includes('voicebuild')) return; // لا نخزّن أثناء الفحص الآلي أو توليد الأصوات
    if (!('serviceWorker' in navigator) || !window.isSecureContext) { this.state = 'off'; this.reason = window.isSecureContext ? 'unsupported' : 'insecure'; return; }
    // صفحة يخدمها عامل الخدمة بالفعل ⇒ الملفات مخزّنة (مهم عند الفتح دون شبكة، حين لا يكتمل فحص التحديث)
    this.state = navigator.serviceWorker.controller ? 'ready' : 'wait'; this.emit();
    navigator.serviceWorker.addEventListener('message', e => {
      const m = e.data || {};
      if (m.type === 'sw-progress') { this.done = m.done; this.total = m.total; this.version = m.version; if (m.done >= m.total) this.state = 'ready'; this.emit(); }
      if (m.type === 'sw-ready') { this.state = 'ready'; this.version = m.version; this.done = this.total = m.total; this.emit(); }
    });
    navigator.serviceWorker.register('sw.js').then(reg => {
      // عامل نشط مسبقًا ولا تحديث قيد التثبيت ⇒ المحاكي مخزّن بالفعل
      const settle = () => { if (reg.active && !reg.installing && !reg.waiting) { this.state = 'ready'; this.emit(); } };
      settle(); reg.addEventListener('updatefound', () => { if (!navigator.serviceWorker.controller) this.state = 'wait'; this.emit(); const w = reg.installing; w && w.addEventListener('statechange', () => { if (w.state === 'activated') { this.state = 'ready'; this.emit(); } if (w.state === 'redundant' && !reg.active) { this.state = 'error'; this.emit(); } }); });
      // طلب تخزين دائم كي لا يمسح المتصفح الملفات عند امتلاء الذاكرة
      navigator.storage?.persist?.().catch(() => {});
    }).catch(err => { this.state = 'error'; this.reason = /SSL|certificate/i.test(String(err)) ? 'cert' : 'error'; this.err = String(err); this.emit(); });
  },

  text() {
    if (this.state === 'ready') return T('📴 جاهز للعمل دون شبكة: المحاكي مخزّن في هذا الجهاز ويفتح لاحقًا من نفس الرابط دون إنترنت أو خادم.', '📴 Ready to work offline: the simulator is stored on this device and opens later from the same link with no internet or server.');
    if (this.state === 'wait') return this.total ? T(`📥 تجهيز وضع العمل دون شبكة… ${Math.round(this.done / this.total * 100)}% — اترك الصفحة مفتوحة حتى يكتمل.`, `📥 Preparing offline mode… ${Math.round(this.done / this.total * 100)}% — keep the page open until it finishes.`) : T('📥 تجهيز وضع العمل دون شبكة…', '📥 Preparing offline mode…');
    // شهادة محلية = رابط عنوانه رقم IP (مثل https://192.168.x.x:8443 من start-vr.bat)
    if (this.state === 'error') return this.reason === 'cert' || location.protocol === 'https:' && /^\d+\.\d+\.\d+\.\d+$/.test(location.hostname)
      ? T('⚠ وضع العمل دون شبكة غير متاح على هذا الرابط (شهادة محلية). للتشغيل دون شبكة افتحه مرة من الرابط المنشور على الإنترنت.', '⚠ Offline mode is not available on this link (local certificate). To run offline, open it once from the published internet link.')
      : T('⚠ تعذّر تجهيز وضع العمل دون شبكة. سيُعاد المحاولة عند الفتح القادم.', '⚠ Offline mode could not be prepared. It will retry on the next launch.');
    return '';
  },
};
