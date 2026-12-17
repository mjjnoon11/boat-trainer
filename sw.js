// عامل الخدمة: يخزّن المحاكي كاملًا داخل المتصفح بعد أول فتح، فيعمل لاحقًا دون شبكة ودون خادم
// (على النظارة بعد فتحه مرة من رابط HTTPS موثوق، وعلى الكمبيوتر من http://localhost).
// - ملفات الكود (html/css/js/json): الشبكة أولًا مع مهلة قصيرة، ثم النسخة المخزنة — فتصل التحديثات تلقائيًا متى توفرت الشبكة.
// - المكتبات والأصوات والخامات (vendor/ و audio/): من المخزن أولًا لأنها كبيرة ونادرة التغيّر (تتجدد مع كل إصدار).
// - خط Cairo من Google Fonts: يُخزَّن عند أول فتح بوجود الإنترنت.
// القائمة والإصدار يولّدهما tools/build-dist.py — لا تعدّلهما يدويًا.
const VERSION = /*VERSION*/'v12-1-menus'/*END*/;
const FILES = /*PRECACHE*/["index.html", "manifest.webmanifest", "icons/icon-192.png", "icons/icon-512.png", "css/app.css", "src/audio.js", "src/hands.js", "src/i18n.js", "src/input.js", "src/main.js", "src/offline.js", "src/selftest.js", "src/settings.js", "src/util.js", "src/xr.js", "src/boat/model.js", "src/boat/physics.js", "src/training/assess.js", "src/training/props.js", "src/training/quiz.js", "src/training/scenarios.js", "src/ui/draw.js", "src/ui/hud.js", "src/ui/panel3d.js", "src/ui/pdf.js", "src/voice/builder.js", "src/voice/importer.js", "src/voice/lines.js", "src/voice/tashkeel.js", "src/world/dynamics.js", "src/world/harbor.js", "src/world/life.js", "src/world/marks.js", "src/world/motion.js", "src/world/ocean.js", "src/world/scenery.js", "src/world/sky.js", "vendor/iwer@2.9.2/build/iwer.module.js", "vendor/jspdf@2.5.2/dist/jspdf.umd.min.js", "vendor/lil-gui@0.19.2/dist/lil-gui.esm.min.js", "vendor/textures/hardwood2_diffuse.jpg", "vendor/textures/waternormals.jpg", "vendor/three@0.160.0/build/three.module.js", "vendor/three@0.160.0/examples/jsm/libs/motion-controllers.module.js", "vendor/three@0.160.0/examples/jsm/libs/stats.module.js", "vendor/three@0.160.0/examples/jsm/loaders/GLTFLoader.js", "vendor/three@0.160.0/examples/jsm/objects/Sky.js", "vendor/three@0.160.0/examples/jsm/postprocessing/EffectComposer.js", "vendor/three@0.160.0/examples/jsm/postprocessing/MaskPass.js", "vendor/three@0.160.0/examples/jsm/postprocessing/OutputPass.js", "vendor/three@0.160.0/examples/jsm/postprocessing/Pass.js", "vendor/three@0.160.0/examples/jsm/postprocessing/RenderPass.js", "vendor/three@0.160.0/examples/jsm/postprocessing/ShaderPass.js", "vendor/three@0.160.0/examples/jsm/postprocessing/UnrealBloomPass.js", "vendor/three@0.160.0/examples/jsm/shaders/CopyShader.js", "vendor/three@0.160.0/examples/jsm/shaders/LuminosityHighPassShader.js", "vendor/three@0.160.0/examples/jsm/shaders/OutputShader.js", "vendor/three@0.160.0/examples/jsm/utils/BufferGeometryUtils.js", "vendor/three@0.160.0/examples/jsm/webxr/XRControllerModelFactory.js", "vendor/three@0.160.0/examples/jsm/webxr/XRHandMeshModel.js", "vendor/three@0.160.0/examples/jsm/webxr/XRHandModelFactory.js", "vendor/three@0.160.0/examples/jsm/webxr/XRHandPrimitiveModel.js", "vendor/webxr-input-profiles@1.0/profilesList.json", "vendor/webxr-input-profiles@1.0/generic-hand/left.glb", "vendor/webxr-input-profiles@1.0/generic-hand/profile.json", "vendor/webxr-input-profiles@1.0/generic-hand/right.glb", "vendor/webxr-input-profiles@1.0/generic-trigger-squeeze-thumbstick/left.glb", "vendor/webxr-input-profiles@1.0/generic-trigger-squeeze-thumbstick/none.glb", "vendor/webxr-input-profiles@1.0/generic-trigger-squeeze-thumbstick/profile.json", "vendor/webxr-input-profiles@1.0/generic-trigger-squeeze-thumbstick/right.glb", "vendor/webxr-input-profiles@1.0/meta-quest-touch-plus/left.glb", "vendor/webxr-input-profiles@1.0/meta-quest-touch-plus/profile.json", "vendor/webxr-input-profiles@1.0/meta-quest-touch-plus/right.glb", "vendor/webxr-input-profiles@1.0/oculus-touch-v2/left.glb", "vendor/webxr-input-profiles@1.0/oculus-touch-v2/profile.json", "vendor/webxr-input-profiles@1.0/oculus-touch-v2/right.glb", "vendor/webxr-input-profiles@1.0/oculus-touch-v3/left.glb", "vendor/webxr-input-profiles@1.0/oculus-touch-v3/profile.json", "vendor/webxr-input-profiles@1.0/oculus-touch-v3/right.glb", "audio/ar/pack.wav", "audio/ar/pack.json", "audio/ar/manifest.json", "audio/en/pack.wav", "audio/en/pack.json", "audio/en/manifest.json"]/*END*/;
const CACHE = 'mbt-' + VERSION, FONTS = 'mbt-fonts';

const post = async msg => { for (const c of await self.clients.matchAll({ includeUncontrolled: true })) c.postMessage(msg); };

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    let done = 0;
    const one = async f => {
      if (await cache.match(f)) { done++; return; }
      for (let a = 0; a < 3; a++) {
        try { const r = await fetch(f, { cache: 'no-cache' }); if (r.ok) { await cache.put(f, r); done++; post({ type: 'sw-progress', done, total: FILES.length, version: VERSION }); return; } } catch (err) { /* إعادة المحاولة */ }
      }
      throw new Error('precache failed: ' + f);
    };
    // أربعة تنزيلات متوازية
    const q = FILES.slice(); await Promise.all([0, 1, 2, 3].map(async () => { while (q.length) await one(q.shift()); }));
    post({ type: 'sw-progress', done: FILES.length, total: FILES.length, version: VERSION });
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('mbt-') && k !== CACHE && k !== FONTS) await caches.delete(k);
    await self.clients.claim();
    post({ type: 'sw-ready', version: VERSION, total: FILES.length });
  })());
});

const BIG = /\/(vendor|audio)\//;
function withTimeout(p, ms) { return new Promise((res, rej) => { const t = setTimeout(() => rej(new Error('timeout')), ms); p.then(v => { clearTimeout(t); res(v); }, er => { clearTimeout(t); rej(er); }); }); }

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (/fonts\.(googleapis|gstatic)\.com$/.test(url.hostname)) {
    e.respondWith((async () => {
      const c = await caches.open(FONTS), hit = await c.match(req);
      const net = fetch(req).then(r => { if (r.ok || r.type === 'opaque') c.put(req, r.clone()); return r; }).catch(() => hit);
      return hit || net;
    })());
    return;
  }
  if (url.origin !== location.origin || url.pathname.startsWith('/__')) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    // الصفحة نفسها تُطلب بمعاملات مثل ?lang=en و#selftest — نطابقها مع index.html المخزنة
    const key = req.mode === 'navigate' ? new URL('./index.html', self.registration.scope).href : req;
    const cached = () => cache.match(key, { ignoreSearch: true }).then(r => r || caches.match(key, { ignoreSearch: true }));
    if (BIG.test(url.pathname) && req.headers.get('range') == null) {
      const hit = await cached(); if (hit) return hit;
      const r = await fetch(req); if (r.ok && r.status === 200) cache.put(req, r.clone()); return r;
    }
    try {
      const r = await withTimeout(fetch(req), 3500);
      if (r.ok && r.status === 200 && !req.headers.get('range')) cache.put(key, r.clone());
      return r;
    } catch (err) {
      const hit = await cached(); if (hit) return hit;
      throw err;
    }
  })());
});
