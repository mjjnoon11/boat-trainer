// الفحص الذاتي الشامل: يشغّل كل وظائف المحاكي آليًا ويعرض تقريرًا (ناجح/فاشل) قبل التدريب.
// يشمل: المكتبات والبيئة، المدخلات (لوحة المفاتيح ويد التحكم)، فيزياء الزورق، الصدمات وحساسية الأجسام،
// إكمال كل تمرين بسائق آلي، الواجهات، وجلسة واقع افتراضي كاملة على نظارة Quest 3 محاكاة بمكتبة iwer (Meta، GitHub).
import { T, EN, LANG } from './i18n.js';
import { SAY, collectLines, lineKey } from './voice/lines.js';
import * as THREE from 'three';
import { S } from './settings.js';
import { Records } from './training/assess.js';
import { markInfo, updateMarks } from './world/marks.js';
import { OCEAN_QUALITY } from './world/ocean.js';
import { hullAttitude } from './world/motion.js';
import { fwd, stbd, wrapPi, bearing, clamp, R2D, MS2KN } from './util.js';

const wait = ms => new Promise(r => setTimeout(r, ms));
const key = (code, up) => dispatchEvent(new KeyboardEvent(up ? 'keyup' : 'keydown', { code }));
const press = async code => { key(code); await wait(10); key(code, true); };

export async function runSelfTest(app, opt = {}) {
  const R = [], b = app.boat, c = app.controls, ui = app.ui, D = app.dyn;
  let group = '';
  const ok = (name, cond, info = '') => { R.push({ group, name, ok: !!cond, info: String(info) }); opt.onProgress?.(R.length, name); return !!cond; };
  const step = s => app.debugStep(s);
  const kn = () => Math.hypot(b.u, b.v) * MS2KN;
  const saved = { ...S }; const savedRec = Records.all(); let savedLS = null; try { savedLS = localStorage.getItem('mbt.settings'); } catch (e) { /* */ }
  const calm = () => { S.windKn = 0; S.curKn = 0; S.sea = 1; S.fog = 0; S.tod = 'day'; app.applyEnv(); };
  const place = (x, z, psi, u = 0) => { b.x = x; b.z = z; b.psi = psi; b.u = u; b.v = 0; b.r = 0; app.teleported(); };
  const guard = async (name, fn) => { try { await fn(); } catch (e) { ok(name + T(' (استثناء)', ' (exception)'), false, e.message); console.error(e); } };

  // ================= 1. المكتبات والبيئة =================
  const only = opt.only;
  group = T('المكتبات والبيئة', 'Libraries and environment');
  if (!only) await guard('env', async () => {
    ok(T('three.js r160 محمّلة', 'three.js r160 loaded'), THREE.REVISION === '160', 'r' + THREE.REVISION);
    ok(T('لوحة المدرّب lil-gui', 'Instructor panel lil-gui'), !!ui.gui && ui.gui.controllersRecursive().length >= 10, ui.gui?.controllersRecursive().length + T(' عنصر تحكم', ' controls'));
    for (let i = 0; i < 40 && !app.ocean.U.uHasN.value; i++) await wait(100);
    ok(T('خامة تموجات الماء (waternormals)', 'Water ripple texture (waternormals)'), app.ocean.U.uHasN.value === 1);
    ok(T('خريطة الأعماق وحماية الميناء', 'Depth map and harbour shelter'), app.ocean.U.uHasF.value === 1 && Math.abs(app.ocean.shelter(0, 40) - .22) < .03 && app.ocean.shelter(0, -400) > .98, `${T('داخل', 'inside')} ${app.ocean.shelter(0, 40).toFixed(2)} ${T('/ خارج', '/ outside')} ${app.ocean.shelter(0, -400).toFixed(2)}`);
    ok(T('الأمواج داخل الميناء أهدأ', 'Waves are calmer inside the harbour'), (() => { let i = 0, o = 0; for (let t = 0; t < 20; t += .5) { i = Math.max(i, Math.abs(app.ocean.height(0, 40, t))); o = Math.max(o, Math.abs(app.ocean.height(0, -400, t))); } return i < o * .4; })());
    ok(T('العلامات الملاحية', 'Navigation marks'), app.marks.list.length >= 20 && app.marks.pairs.length >= 6, app.marks.list.length + T(' علامة', ' marks'));
    ok(T('ألوان IALA A/B صحيحة', 'IALA A/B colours correct'), markInfo('port', 'A').colour === T('أحمر', 'Red') && markInfo('port', 'B').colour === T('أخضر', 'Green') && markInfo('starboard', 'A').colour === T('أخضر', 'Green'));
    ok(T('المشهد: غيوم وجبال ومنارة وميناء تجاري', 'Scenery: clouds, mountains, lighthouse, container port'), !!app.harbor.scenery && app.harbor.scenery.clouds.mesh.parent === app.scene);
    ok(T('الميناء: مصادمات ومرابط', 'Harbour: colliders and berths'), app.harbor.colliders.length > 30 && app.harbor.berths.length === 15, app.harbor.colliders.length + T(' مصادم', ' colliders'));
    const gl = app.renderer.getContext();
    for (const tod of ['day', 'dusk', 'night']) { S.tod = tod; app.applyEnv(); for (const sea of [0, 3]) { app.ocean.setSea(sea, 220, 10); app.renderer.render(app.scene, app.camera); } ok(T('العرض: ', 'Rendering: ') + { day: T('نهار', 'day'), dusk: T('غروب', 'dusk'), night: T('ليل', 'night') }[tod] + T(' + كل حالات البحر', ' + all sea states'), gl.getError() === 0); }
    ok(T('أضواء العلامات ليلًا تومض بخصائصها', 'Mark lights flash with their characteristics at night'), (() => { let on = 0, off = 0; for (let t = 0; t < 10; t += .1) { updateMarks(app.marks.list, t, app.ocean, true); const n = app.marks.list.filter(m => m.glow.visible).length; if (n) on++; if (n < app.marks.list.length) off++; } updateMarks(app.marks.list, 0, app.ocean, false); return on > 5 && off > 5 && app.marks.list.every(m => !m.glow.visible); })());
    const t0 = performance.now(); for (let i = 0; i < 5; i++) { app.renderer.render(app.scene, app.camera); } gl.finish(); const ms = (performance.now() - t0) / 5;
    ok(T('زمن رسم الإطار', 'Frame render time'), ms < 40, ms.toFixed(1) + T(' مللي ثانية', ' ms'));
    // ---- جودة البيئة: يتحقق الاختبار من الوضعين العالي والمنخفض عبر تشغيل الاختبار مرة لكل جودة ----
    const envQ = app.ocean.quality, envHigh = envQ === 'high';
    ok(T('أوضاع جودة البيئة (عالية/منخفضة)', 'Environment quality modes (high/low)'),
      OCEAN_QUALITY.high.waves === 7 && OCEAN_QUALITY.low.waves === 5 && app.ocean.W.length === OCEAN_QUALITY[envQ].waves &&
      app.sky.quality === envQ && app.harbor.quality === envQ && app.marks.quality === envQ && app.life.quality === envQ && app.harbor.scenery.quality === envQ &&
      app.sky.features.stars === (envHigh ? 3800 : 1400) && app.sky.features.cloudOctaves === (envHigh ? 7 : 4) &&
      app.sky.features.highClouds === envHigh && app.sky.features.moonShadow === envHigh,
      `${envQ} — ${app.ocean.W.length} ${T('موجة', 'waves')}، ${app.sky.features.stars} ${T('نجمة', 'stars')}`);
    ok(T('خصائص الماء حسب الجودة', 'Water features follow the selected quality'),
      app.ocean.features.extraNormal === envHigh && app.ocean.features.roughReflection === envHigh &&
      app.ocean.features.subsurface === envHigh && app.ocean.features.windStreaks === envHigh &&
      app.ocean.features.wakeFoam && app.ocean.features.coastalFoam &&
      app.ocean.U.uHasN.value === 1 && app.harbor.foam(-130, 0) > .25,
      `${envQ} — ${T('رغوة ساحل', 'coastal foam')} ${app.harbor.foam(-130, 0).toFixed(2)}`);
    const ub = app.ocean.U.uBoat.value, ud = app.ocean.U.uBoatDir.value;
    app.ocean.update(0, app.camera.position, 12, -34, Math.PI / 2, 7);
    const wakeTest = Math.abs(ub.x - 12) < .001 && Math.abs(ub.y + 34) < .001 && ub.w > .5 && Math.abs(ub.z - 7) < .001 &&
      Math.abs(ud.x - 1) < .01 && Math.abs(ud.y) < .01 && app.ocean.U.uWake.value > 0;
    app.ocean.update(0, app.camera.position);
    ok(T('رغوة المقدمة/المؤخرة تتبع الزورق', 'Bow and stern wake follows the boat'), wakeTest, `${app.ocean.U.uWake.value.toFixed(2)}`);
    const hd = app.harbor.details.children.length;
    ok(T('تفاصيل الميناء حسب الجودة', 'Harbour detail follows the selected quality'), envHigh ? hd >= 8 : hd === 0, `${hd} ${T('عنصر', 'items')}`);
    const markDetail = app.marks.list.every(m => envHigh ? m.tilt.children.length >= 4 : m.tilt.children.length === 3);
    ok(T('تفاصيل العوامات حسب الجودة', 'Buoy detail follows the selected quality'), markDetail, `${app.marks.list[0].tilt.children.length} ${T('أجزاء', 'parts')}`);
    ok(T('حياة الميناء: نوارس ويخوت راسية', 'Harbour life: gulls and anchored yachts'),
      app.life.anchored.length === 3 && app.life.gulls.birds.length === (envHigh ? 22 : 9),
      `${app.life.gulls.birds.length} ${T('نورس', 'gulls')}، ${app.life.anchored.length} ${T('يخت', 'yachts')}`);
    S.fog = 0; S.tod = 'night'; app.applyEnv();
    const moonU = app.sky.sky.material.uniforms;
    ok(T('سماء الليل: قمر ونجوم وانعكاس وظل', 'Night sky: moon, stars, reflection and shadow'),
      app.sky.stars.visible && moonU.moonVisible.value > .5 && app.sky.moonDir.y > .2 &&
      app.ocean.U.uSunDir.value.dot(app.sky.moonDir) > .99 && (envHigh ? app.sky.moon.castShadow : !app.sky.moon.castShadow),
      `${T('القمر', 'moon')} ${(moonU.moonVisible.value * 100).toFixed(0)}% — ${T('النجوم', 'stars')} ${app.sky.features.stars}`);
    const flat = { height: () => 0 }, hullBoat = { r: 0, moored: false }, a1 = {}, a0 = {};
    hullAttitude(flat, 0, 0, 0, 0, hullBoat, 10, [4, 0], a1);
    hullAttitude(flat, 0, 0, 0, 0, hullBoat, 0, [0, 0], a0);
    ok(T('حركة الهيكل تتجاوب مع الموج والسرعة والريح', 'Hull motion responds to waves, speed and wind'),
      a1.pitch > a0.pitch && a1.roll < a0.roll && a1.heave > a0.heave,
      `${T('ميل', 'pitch')} ${(a1.pitch * R2D).toFixed(1)}° — ${T('جانبي', 'roll')} ${(a1.roll * R2D).toFixed(1)}° — ${T('ارتفاع', 'heave')} ${a1.heave.toFixed(2)} ${T('م', 'm')}`);
    calm();
  });

  // ================= 2. المدخلات =================
  group = T('المدخلات', 'Inputs');
  if (!only) await guard('input', async () => {
    app.startFree(); calm(); b.engineOn = false; b.killCord = false; b.lifejacket = false; b.navLights = false;
    await press('KeyE'); ok(T('منع التشغيل دون حبل الإيقاف', 'Start blocked without kill cord'), !b.engineOn);
    await press('KeyK'); ok(T('K حبل الإيقاف', 'K kill cord'), b.killCord);
    c.lever = .5; step(.05); await press('KeyE'); ok(T('منع التشغيل والذراع معشّق', 'Start blocked with lever in gear'), !b.engineOn); c.lever = 0; step(.05);
    await press('KeyE'); ok(T('E تشغيل المحرك على الحياد', 'E start engine in neutral'), b.engineOn);
    await press('KeyJ'); ok(T('J سترة النجاة', 'J lifejacket'), b.lifejacket);
    await press('KeyL'); ok(T('L أضواء الملاحة', 'L navigation lights'), b.navLights);
    b.moored = { x: b.x, z: b.z, psi: b.psi }; await press('KeyU'); ok(T('U فك الحبال', 'U release lines'), !b.moored);
    await press('KeyM'); ok(T('M تسجيل موقع رجل في الماء', 'M mark man overboard position'), !!app.mobMark); app.mobMark = null;
    const v0 = app.view; await press('KeyV'); ok(T('V تبديل الكاميرا', 'V change camera'), app.view !== v0); app.view = 'chase';
    const ch = ui.chartOn; await press('KeyN'); ok(T('N الخريطة', 'N chart'), ui.chartOn !== ch); await press('KeyN');
    await press('KeyI'); ok(T('I لوحة المدرّب', 'I instructor panel'), !ui.gui._hidden); await press('KeyI');
    c.lever = 0; key('KeyW'); step(1); key('KeyW', true); ok(T('W الذراع للأمام', 'W lever forward'), c.lever > .3, c.lever.toFixed(2));
    key('KeyS'); step(2); ok(T('سكتة الحياد توقف الذراع', 'Neutral detent stops the lever'), c.lever === 0); key('KeyS', true); key('KeyS'); step(.5); key('KeyS', true); ok(T('S للخلف بعد الحياد', 'S astern after neutral'), c.lever < 0, c.lever.toFixed(2));
    await press('Space'); ok(T('Space حياد فوري', 'Space instant neutral'), c.lever === 0);
    key('KeyD'); step(.5); key('KeyD', true); ok(T('D الدفة يمينًا', 'D wheel to starboard'), c.wheel > 100, c.wheel.toFixed(0) + '°');
    key('KeyC'); step(1.5); key('KeyC', true); ok(T('C إعادة الدفة للمنتصف', 'C centre the wheel'), Math.abs(c.wheel) < 5);
    key('KeyH'); step(.1); ok(T('H البوق', 'H horn'), c.horn); key('KeyH', true); step(.1);
    // يد تحكم وهمية
    const orig = navigator.getGamepads; const btn = v => ({ pressed: v > .5, value: v });
    const pad = { connected: true, mapping: 'standard', axes: [.5, 0, 0, 0], buttons: Array.from({ length: 16 }, () => btn(0)) }; pad.buttons[7] = btn(.6);
    navigator.getGamepads = () => [pad]; c.update(.02);
    ok(T('يد التحكم: الدفة والذراع', 'Gamepad: wheel and lever'), Math.abs(c.wheel - 270) < 1 && c.lever > .5, `${T('دفة', 'wheel')} ${c.wheel.toFixed(0)} ${T('ذراع', 'lever')} ${c.lever.toFixed(2)}`);
    pad.buttons[2] = btn(1); const nl = b.navLights; c.update(.02); ok(T('يد التحكم: زر الأضواء', 'Gamepad: lights button'), b.navLights !== nl);
    navigator.getGamepads = orig; c.gpActive = false; c.wheel = 0; c.lever = 0;
    await press('KeyP'); ok(T('P إيقاف مؤقت', 'P pause'), app.paused && ui.mode === 'pause'); await press('KeyP'); ok(T('P متابعة', 'P resume'), !app.paused);
    await press('Escape'); ok(T('Esc القائمة', 'Esc menu'), ui.mode === 'menu'); await press('Escape'); ok(T('Esc عودة للقيادة', 'Esc back to driving'), ui.mode === 'run');
  });

  // ================= 3. فيزياء الزورق =================
  group = T('فيزياء الزورق', 'Boat physics');
  if (!only) await guard('physics', async () => {
    app.startFree(); calm(); place(-460, -700, 0); c.lever = 1; step(4); const k4 = kn(); step(14); const top = kn();
    ok(T('الوصول إلى الانزلاق', 'Getting on the plane'), k4 > 15, k4.toFixed(1) + T(' عقدة بعد 4 ث', ' kn after 4 s')); ok(T('السرعة القصوى 30–40 عقدة', 'Top speed 30–40 kn'), top > 30 && top < 40, top.toFixed(1) + T(' عقدة', ' kn'));
    const x0 = b.x, z0 = b.z; c.lever = 0; step(.7); c.lever = -1; let t = 0; while (b.u > .5 && t < 30) { step(.05); t += .05; } c.lever = 0;
    const sd = Math.hypot(b.x - x0, b.z - z0); ok(T('التوقف الطارئ بالخلف أقل من 50 م', 'Emergency stop astern under 50 m'), sd < 50, sd.toFixed(0) + T(' م في ', ' m in ') + t.toFixed(1) + T(' ث', ' s'));
    c.lever = -1; step(10); ok(T('الرجوع للخلف', 'Going astern'), b.u < -2, (b.u * MS2KN).toFixed(1) + T(' عقدة', ' kn')); c.lever = 0; step(5);
    c.lever = .35; c.wheel = 540; step(25); const r = Math.abs(b.r), d = 2 * Math.hypot(b.u, b.v) / r; ok(T('قطر الدوران بالسرعة البطيئة', 'Low-speed turning diameter'), d > 8 && d < 22, d.toFixed(1) + T(' م', ' m'));
    c.wheel = 0; c.lever = 1; step(10); c.wheel = 540; step(6); ok(T('انعطاف حاد بسرعة: معدل انعراج واقعي', 'Hard turn at speed: realistic yaw rate'), Math.abs(b.r) * R2D < 60 && Math.abs(b.r) * R2D > 15, (Math.abs(b.r) * R2D).toFixed(0) + T('°/ث', '°/s'));
    c.wheel = 0; c.lever = 0; step(15);
    const evs = []; const evf = e => evs.push(e.t); const old = app.runner.event.bind(app.runner); app.runner.event = e => { evf(e); old(e); };
    app.runner.active = false; c.lever = .6; step(1); c.lever = -.6; step(.5); ok(T('اكتشاف التعشيق المباشر دون حياد', 'Detects direct shift without neutral'), evs.includes('shiftFault')); c.lever = 0; step(3);
    b.toggleKill(); step(.1); ok(T('فصل حبل الإيقاف يوقف المحرك', 'Pulling the kill cord stops the engine'), !b.engineOn); b.toggleKill(); c.lever = 0; b.startEngine();
    S.curKn = 2; S.curTo = 90; app.applyEnv(); place(-460, -700, 0); step(20); ok(T('الانجراف مع التيار', 'Drift with the current'), b.x - (-460) > 15, (b.x + 460).toFixed(1) + T(' م شرقًا', ' m east')); calm();
    S.windKn = 25; S.windFrom = 270; app.applyEnv(); place(-460, -700, 0); step(20); ok(T('الانجراف مع الريح', 'Drift with the wind'), b.x + 460 > 3, (b.x + 460).toFixed(1) + T(' م', ' m')); calm();
    const B3 = app.harbor.berths[3]; place(B3.x, B3.z, B3.psi); b.moored = { x: B3.x, z: B3.z, psi: B3.psi }; S.windKn = 25; app.applyEnv(); step(15); ok(T('الحبال تثبّت الزورق في المربط', 'Lines hold the boat in the berth'), Math.hypot(b.x - B3.x, b.z - B3.z) < .5); b.moored = null; calm();
    app.runner.event = old;
  });

  // ================= 4. الصدمات وحساسية الأجسام =================
  group = T('الصدمات وحساسية الأجسام', 'Impacts and responsive objects');
  if (!only) await guard('impact', async () => {
    const evs = []; const old = app.runner.event.bind(app.runner); app.runner.event = e => { evs.push(e); old(e); };
    app.startFree(); calm(); D.reset(); place(94, 65, Math.PI / 2, 1.2); let sh = 0, fl = 0, jo = 0; for (let i = 0; i < 200; i++) { step(.02); sh = Math.max(sh, D.shake); fl = Math.max(fl, D.flash); jo = Math.max(jo, Math.abs(D.jolt.p) + Math.abs(D.jolt.r)); }
    ok(T('تلامس متوسط بالرصيف: ضرر خفيف', 'Medium contact with the quay: light damage'), D.hull < 100 && D.hull > 85, T('سلامة البدن ', 'Hull integrity ') + D.hull.toFixed(0) + '%');
    ok(T('ارتجاج القمرة واهتزاز الكاميرا', 'Cockpit jolt and camera shake'), sh > .2 && jo > .02, `${T('اهتزاز', 'shake')} ${sh.toFixed(2)} ${T('ارتجاج', 'jolt')} ${(jo * R2D).toFixed(1)}°`);
    ok(T('ومضة الصدمة', 'Impact flash'), fl > .2);
    D.reset(); evs.length = 0; place(94, 65, Math.PI / 2, 3); step(4); ok(T('اصطدام عنيف: ضرر كبير وتسرّب', 'Violent collision: heavy damage and leak'), D.hull < 60 && evs.some(e => e.t === 'leak'), T('سلامة البدن ', 'Hull integrity ') + D.hull.toFixed(0) + '%');
    c.lever = 1; place(-460, -700, 0); step(15); const vDam = kn(); D.reset(); b.damage = 0; place(-460, -700, 0); step(15); ok(T('البدن المتضرر أبطأ', 'Damaged hull is slower'), vDam < kn() - 1, vDam.toFixed(1) + T(' مقابل ', ' vs ') + kn().toFixed(1) + T(' عقدة', ' kn')); c.lever = 0; step(5);
    const m = app.marks.pairs[3].port, f = D.floaters.find(x => x.ref === m); evs.length = 0; place(m.x, m.z - 12, Math.PI, 3); step(5);
    ok(T('دفع العلامة الملاحية عند الاصطدام', 'Navigation mark pushed on impact'), Math.hypot(f.ox, f.oz) > .5 && evs.some(e => e.t === 'markHit'), T('إزاحة ', 'Offset ') + Math.hypot(f.ox, f.oz).toFixed(2) + T(' م', ' m'));
    place(-400, -700, 0); step(30); ok(T('العلامة تعود بسلسلة المرساة', 'Mark returns on its mooring chain'), Math.hypot(f.ox, f.oz) < .4);
    D.reset(); place(-40, 25, Math.PI, 0); for (const mm of D.moored) { mm.roll = mm.vr = 0; } c.lever = .9; place(-42, -10, Math.PI, 8); step(5); c.lever = 0;
    ok(T('القوارب الراسية تتأرجح مع أمواج الأثر', 'Moored boats rock in the wake'), Math.max(...D.moored.map(q => Math.abs(q.roll))) > .02, Math.max(...D.moored.map(q => Math.abs(q.roll * R2D))).toFixed(1) + '°');
    app.ocean.setSea(3, 220, 20); D.reset(); evs.length = 0; place(-300, -700, .7); c.lever = 1; step(20);
    const sl = evs.filter(e => e.t === 'slam').length; ok(T('الارتطام بالأمواج في بحر مضطرب', 'Wave slamming in rough sea'), sl >= 2 && D.gMax > 1.8, sl + T(' ارتطام، أعلى ', ' slams, peak ') + D.gMax.toFixed(1) + 'G');
    app.ocean.setSea(0, 220, 2); D.reset(); evs.length = 0; place(-300, -700, .7); step(15); ok(T('لا ارتطام في البحر الهادئ', 'No slamming in calm sea'), !evs.some(e => e.t === 'slam'));
    c.lever = 0; step(5); calm();
    evs.length = 0; place(140, -300, Math.PI / 2, 6); step(8); ok(T('الجنوح على المياه الضحلة', 'Grounding on shallow water'), evs.some(e => e.t === 'ground'));
    app.runner.event = old;
  });

  // ================= 5. التمارين بسائق آلي =================
  group = T('التمارين (إكمال آلي)', 'Exercises (automatic completion)');
  const autopilot = async (st) => {
    const H = () => (Math.abs(b.x) < 135 && b.z > -100 && b.z < 92);
    switch (st.kind) {
      case 'checklist': c.lever = 0; await press('KeyJ'); await press('KeyK'); await press('KeyE'); await press('KeyU'); step(.2); return;
      case 'reach': {
        if (app.night && !b.navLights) await press('KeyL');
        if (b.x < -45 && b.z > 5) { c.wheel = 0; c.lever = -.35; let t = 0; while (b.x < -43 && t < 40) { step(.1); t += .1; } c.lever = 0; step(2); }
        let t = 0; const si = app.runner.si;
        while (app.runner.active && app.runner.si === si && t < 400) {
          // يلتزم بالجانب الأيمن من القناة ويخفف السرعة قرب السفن الأخرى
          let d = Math.hypot(st.x - b.x, st.z - b.z), w0 = bearing(st.x - b.x, st.z - b.z), off = 0;
          const tr = app.traffic; const near0 = tr.active && Math.hypot(tr.x - b.x, tr.z - b.z) < 80; off = !H() && (near0 ? 13 : d > 40 ? 9 : 0); const near = tr.active && Math.hypot(tr.x - b.x, tr.z - b.z) < 60, ahead = near && Math.abs(wrapPi(bearing(tr.x - b.x, tr.z - b.z) - b.psi)) < 1.1 && Math.hypot(tr.x - b.x, tr.z - b.z) < 45;
          const want = bearing(st.x + Math.cos(w0) * off - b.x, st.z + Math.sin(w0) * off - b.z) + (ahead ? .7 : 0), e = wrapPi(want - b.psi); // تفادٍ إلى اليمين
          const tgt = st.slow && d < 40 ? 2.5 : H() ? 3.5 : near ? 7 : d < 30 ? 6 : 15;
          c.wheel = clamp(e * R2D * 14, -540, 540);
          c.lever = clamp(c.lever + (tgt - kn()) * .015, .12, 1); if (kn() > tgt + 1) c.lever = .12; if (Math.abs(e) > 1.4 && kn() > 6) c.lever = .12;
          step(.1); t += .1;
        }
        c.wheel = 0; return;
      }
      case 'dockFinger': { const B = st.berth; c.lever = 0; c.wheel = 0; place(B.x + .3, B.z, B.psi); for (let i = 0; i < 10 && app.runner.si === app.runner.steps.indexOf(st); i++) { b.u = b.v = b.r = 0; step(.5); } return; }
      case 'dockAlongside': { const h = st.h; c.lever = 0; c.wheel = 0; place(100 - 1.25 - .45, (h.zMin + h.zMax) / 2, 0); for (let i = 0; i < 12 && app.runner.steps[app.runner.si] === st; i++) { b.u = b.v = b.r = 0; b.x = 100 - 1.25 - .45; b.psi = 0; step(.5); } return; }
      case 'figure8': {
        c.lever = 0; for (const [k, C] of [[0, st.A], [1, st.B]]) { const dir = k === 0 ? 1 : -1; for (let a = 0; a <= Math.PI * 2.15; a += .05) { const ang = Math.PI + dir * a; const x = C[0] + Math.sin(ang) * 10, z = C[1] - Math.cos(ang) * 10; b.x = x; b.z = z; b.psi = ang + dir * Math.PI / 2; b.u = 2; b.v = b.r = 0; app.syncPrev(); step(.05); } }
        return;
      }
      case 'holdStation': { c.lever = 0; for (let i = 0; i < 50 && app.runner.steps[app.runner.si] === st; i++) { place(st.x, st.z, b.psi); step(.5); } return; }
      case 'slalom': {
        for (let i = 0; i < st.s.length; i++) { const side = i % 2 ? -1 : 1, [fx, fz] = st.f, sx = -fz, sz = fx; // يمين خط العوامات
          const bx = st.o[0] + fx * st.s[i], bz = st.o[1] + fz * st.s[i]; place(bx - fx * 6 + sx * side * 6, bz - fz * 6 + sz * side * 6, bearing(fx, fz), 9.5); c.lever = .8; step(1.3); }
        return;
      }
      case 'estop': { c.wheel = 0; c.lever = 1; let t = 0; while (st.phase === 0 && t < 30) { step(.1); t += .1; } step(.4); c.lever = 0; step(1.1); c.lever = -1; t = 0; while (app.runner.steps[app.runner.si] === st && t < 30) { step(.1); t += .1; } c.lever = 0; step(1.2); return; }
      case 'avoid': { c.wheel = 0; c.lever = .9; let t = 0; while (st.phase === 0 && t < 30) { step(.1); t += .1; } c.wheel = st.side * 320; step(2.2); c.wheel = -st.side * 200; step(1.5); c.wheel = 0; t = 0; while (app.runner.steps[app.runner.si] === st && t < 30) { step(.1); t += .1; } return; }
      case 'mob': {
        c.wheel = 0; c.lever = .55; let t = 0; while (st.phase === 0 && t < 40) { step(.1); t += .1; }
        await press('KeyM'); c.wheel = st.side * 400; step(2); c.wheel = 0; c.lever = 0; step(6);
        const w = app.env.wind, psi = Math.hypot(w[0], w[1]) > .5 ? bearing(-w[0], -w[1]) : b.psi, [sx, sz] = stbd(psi);
        place(st.p[0] - sx * 1.8, st.p[1] - sz * 1.8, psi); t = 0; while (app.runner.steps[app.runner.si] === st && t < 10) { b.u = b.v = b.r = 0; step(.25); t += .25; }
        return;
      }
      case 'quiz': { for (let i = 0; i < 12 && !st.finished; i++) { const q = st.qs[st.i]; const btn = [...document.querySelectorAll('.opt')].find(x => x.textContent === q.a); btn?.click(); await wait(1300); step(.05); } return; }
    }
  };
  for (const scn of app.scenarios) {
    if (only && scn.id !== only) continue;
    await guard(scn.id, async () => {
      calm(); ui.brief(scn, true); document.querySelector('#bGo')?.click(); await wait(20);
      let guardN = 0;
      while (app.runner.active && guardN++ < 30) { const st = app.runner.step, si = app.runner.si; await autopilot(st); if (app.runner.active && app.runner.si === si && app.runner.step === st) { step(1); if (st.kind !== 'quiz' && st.kind !== 'reach') break; } }
      const r = ui.lastResult, fresh = r && r.scenario === scn.id && Date.now() - r.id < 600000;
      ok(scn.icon + ' ' + scn.title, fresh && r.completed && r.pass && !r.critical, fresh ? `${r.score}%${r.faults.length ? ' — ' + r.faults.map(f => f.text).slice(0, 3).join(T('؛ ', '; ')) : ''}` : T('لم يكتمل: ', 'Not completed: ') + (app.runner.step?.text || '') + ' ' + (app.runner.step?.live || ''));
      if (app.runner.active) app.runner.abort();
      c.lever = 0; c.wheel = 0;
    });
    await wait(30);
  }
  // اختبارات التقييم السلبية
  if (!only) await guard('neg', async () => {
    const mobS = app.scenarios.find(s => s.id === 'mob'); calm(); ui.brief(mobS, true); document.querySelector('#bGo')?.click();
    c.lever = .55; let t = 0; while (app.runner.step?.phase === 0 && t < 40) { step(.1); t += .1; } const st = app.runner.step;
    const [fx, fz] = fwd(b.psi); place(st.p[0] - fx * 8, st.p[1] - fz * 8, b.psi, 2); c.lever = .3; step(5); c.lever = 0;
    ok(T('خطأ حرج: الاصطدام بالشخص في الماء', 'Critical fault: hitting the person in the water'), ui.lastResult?.scenario === 'mob' && !!ui.lastResult.critical, ui.lastResult?.critical || ''); if (app.runner.active) app.runner.abort();
    const ch = app.scenarios.find(s => s.id === 'channel'); calm(); ui.brief(ch, true); document.querySelector('#bGo')?.click();
    place(0, 20, 0); c.lever = .6; step(12); c.lever = 0; place(0, -250, 0, 6); c.lever = .5; step(20); c.lever = 0;
    const A = app.runner.A; ok(T('رصد تجاوز السرعة في الميناء', 'Detects harbour speeding'), A.faults.some(f => f.code.startsWith('spd'))); ok(T('رصد المرور من الجهة الخطأ للعلامات', 'Detects passing marks on the wrong side'), A.faults.some(f => f.code.startsWith('w')));
    app.runner.abort();
  });

  // ================= 6. الواجهات =================
  // ================= الصوت واللغة =================
  group = T('صوت المدرّب واللغة', 'Instructor voice and language');
  if (!only) await guard('voice', async () => {
    const Snd = app.snd; Snd.init();
    ok(T('اتجاه الصفحة يطابق اللغة', 'Page direction matches the language'), document.documentElement.dir === (EN ? 'ltr' : 'rtl'), LANG + ' / ' + document.documentElement.dir);
    ui.menu(); const h1 = document.querySelector('#card h1').textContent;
    ok(T('نصوص الواجهة بلغة المتدرب', 'Interface text in the trainee language'), EN ? !/[\u0600-\u06FF]/.test(h1) : /[\u0600-\u06FF]/.test(h1), h1);
    const n = await Snd.loadVoices(), lines = collectLines(app), have = lines.filter(l => Snd.voiceMap[lineKey(l)]).length;
    ok(T('مقاطع الصوت البشري لكل العبارات', 'Human voice clips for every phrase'), n > 0 && have === lines.length, `${have} / ${lines.length}`);
    const buf = await Snd.clip(SAY.estop); ok(T('تحميل مقطع صوتي وفك ترميزه', 'Load and decode a voice clip'), !!buf && buf.duration > .8, buf ? buf.duration.toFixed(2) + ' s' : '');
    const v0 = S.voice; S.voice = true; Snd.lastMode = ''; const pr = Snd.sayParts([SAY.order, SAY.ck_kill]); for (let i = 0; i < 60 && !Snd.lastMode; i++) await wait(50); Snd.stopVoice(); await pr;
    ok(T('تشغيل صوت المدرّب المسجّل', 'Playing the recorded instructor voice'), Snd.lastMode === 'clip', Snd.lastMode);
    // إجراءات ما قبل الإبحار خطوة بخطوة: الخطوة الأولى تُنطق بعد شرح التمرين دون أن تقطعه
    const R0 = app.runner; R0.start(app.scenarios.find(x => x.id === 'prep')); ui.resume(); app.debugStep(.1); await wait(300);
    ok(T('الخطوة الأولى تنتظر انتهاء شرح التمرين', 'Step one waits for the briefing to finish'), Snd.speaking && (Snd.voiceQ || []).includes(SAY.ck_lifejacket) && R0.step.cur === 0, (Snd.voiceQ || []).length + '');
    app.controls.onAction('kill'); app.debugStep(.1); await wait(50);
    ok(T('خطوة قبل أوانها: خطأ ترتيب وتنبيه صوتي بالخطوة الصحيحة', 'Step done early: order fault and a spoken prompt for the right step'), R0.A.faults.some(f => f.code === 'ordkill') && Snd.lastSpoken === SAY.order + ' ' + SAY.ck_lifejacket && R0.step.cur === 0, R0.A.faults.map(f => f.code).join(',') + ' | ' + Snd.lastSpoken);
    app.controls.onAction('lifejacket'); app.debugStep(.1); await wait(50);
    ok(T('بعد السترة ينتقل التمرين إلى تشغيل المحرك', 'After the vest the exercise moves on to the engine'), R0.step.cur === 2 && R0.si === 0, 'cur ' + R0.step.cur);
    app.controls.onAction('engine'); app.debugStep(.1); app.controls.onAction('unmoor'); app.debugStep(.1);
    ok(T('اكتمال الإجراءات الأربعة ينقل إلى الخطوة التالية', 'All four checks done moves on to the next step'), R0.si === 1, 'si ' + R0.si);
    R0.finish(true, 'selftest'); await wait(100);
    ok(T('نهاية التمرين: لا تُنطق الدرجة (تُعرض فقط)', 'End of exercise: the score is shown, not spoken'), Snd.lastSpoken === SAY.end && !/\d/.test(SAY.end) && ui.mode === 'results', Snd.lastSpoken);
    Snd.stopVoice(); S.voice = v0; ui.menu();
  });

  group = T('الواجهات والسجلات', 'Interfaces and records');
  if (!only) await guard('ui', async () => {
    ui.menu(); ok(T('القائمة: بطاقات التمارين', 'Menu: exercise cards'), document.querySelectorAll('.scn').length === app.scenarios.length + 1);
    ui.reference(); ok(T('مرجع العلامات (10 رسومات)', 'Marks reference (10 drawings)'), document.querySelectorAll('.ref canvas').length === 10);
    ui.help(); ok(T('صفحة أدوات التحكم', 'Controls page'), document.querySelectorAll('table tr').length > 10);
    ui.records(); ok(T('سجل المتدربين يعرض نتائج الفحص', 'Trainee records show the test results'), document.querySelectorAll('#recBody tr').length >= app.scenarios.length);
    const csv = Records.csv(); ok(T('تصدير CSV', 'CSV export'), csv.split('\n').length > 5 && csv.includes(T('المتدرب', 'Trainee')));
    { const pdf = await import('./ui/pdf.js'), recs = Records.all(); const pr = pdf.buildResultPages(recs[0]), pa = pdf.buildRecordsPages(recs, '');
      ok(T('تقرير PDF للتمرين', 'Exercise PDF report'), pr.length >= 1 && pr[0].width === 1240, pr.length + T(' صفحة', ' page(s)'));
      ok(T('تقرير PDF للسجل', 'Records PDF report'), pa.length >= 1, pa.length + T(' صفحة', ' page(s)'));
      const s0 = document.createElement('script'); if (!window.jspdf) { s0.src = 'vendor/jspdf@2.5.2/dist/jspdf.umd.min.js'; document.head.append(s0); await new Promise(r => { s0.onload = r; s0.onerror = r; }); }
      let sz = 0; try { const d = new window.jspdf.jsPDF({ unit: 'mm', format: 'a4' }); d.addImage(pr[0].toDataURL('image/jpeg', .8), 'JPEG', 0, 0, 210, 297); sz = d.output('blob').size; } catch (e) { /* */ }
      ok(T('مكتبة jsPDF تُنشئ الملف', 'jsPDF builds the file'), sz > 20000, Math.round(sz / 1024) + ' KB'); }
    ui.drawConsole(10); ok(T('شاشة الملاح في القمرة', 'Plotter screen in the cockpit'), app.bm.screen.tex.version > 0);
    for (const mode of ['menu', 'brief', 'results']) { ui.mode = mode; ui.briefScn = app.scenarios[0]; ui.vrRender(); ok(T('لوحة النظارة: ', 'Headset panel: ') + mode, ui.vp.buttons.length >= 2, ui.vp.buttons.length + T(' زر', ' buttons')); }
    ui.menu();
  });

  // ================= 7. الواقع الافتراضي (Quest 3 محاكاة) =================
  group = T('الواقع الافتراضي (Meta Quest 3 محاكاة)', 'Virtual reality (emulated Meta Quest 3)');
  if (opt.xr !== false && !only) await guard('xr', async () => {
    const { XRDevice, metaQuest3 } = await import('iwer');
    const dev = new XRDevice(metaQuest3); dev.installRuntime({ forceInstall: true });
    ok(T('تثبيت محاكي النظارة iwer', 'Install the iwer headset emulator'), !!navigator.xr);
    ok(T('النظارة مدعومة', 'Headset supported'), await app.xr.supported());
    const frames = async n => { const f0 = app.frameN; for (let i = 0; i < 200 && app.frameN < f0 + n; i++) await wait(50); };
    app.startFree(); await app.xr.enter(); for (let i = 0; i < 100 && !app.xr.active; i++) await wait(50);
    ok(T('بدء جلسة immersive-vr', 'Start immersive-vr session'), app.xr.active); await wait(800); await frames(3);
    // موضع رأس المتدرب في إطار الزورق = موضع الحامل + وضعية الرأس من النظارة
    const head = app.camera.position.clone().applyQuaternion(app.xr.rig.quaternion).add(app.xr.rig.position), dh = Math.hypot(head.x, head.z - 1.05);
    ok(T('المتدرب عند الدفة بعد إعادة التمركز', 'Trainee at the helm after recentring'), dh < .3 && head.y > 1.2, `${T('بعد', 'offset')} ${dh.toFixed(2)} ${T('م، ارتفاع العين', 'm, eye height')} ${head.y.toFixed(2)} ${T('م', 'm')}`);
    const rig = app.xr.rig, toRig = v => rig.worldToLocal(v.clone()), R = dev.controllers.right, L = dev.controllers.left;
    const hand = h => app.xr.hands.find(x => x.hand === h);
    for (let i = 0; i < 60 && !(hand('right') && hand('left')); i++) await wait(100);
    ok(T('يدا التحكم متصلتان', 'Both controllers connected'), !!hand('right') && !!hand('left'));
    // الإمساك بالعجلة وتدويرها
    const wp = a => toRig(app.bm.wheel.parent.localToWorld(new THREE.Vector3(Math.cos(a) * .18, Math.sin(a) * .18, 0)));
    let p = wp(Math.PI / 2); R.position.set(p.x, p.y, p.z); await frames(2); R.updateButtonValue('squeeze', 1); await frames(3);
    ok(T('الإمساك بعجلة القيادة (Grip)', 'Grab the steering wheel (Grip)'), hand('right').grab === 'wheel', hand('right').grab || T('لا شيء', 'nothing'));
    const w0 = c.wheel; for (let a = Math.PI / 2; a >= -.01; a -= Math.PI / 12) { p = wp(a); R.position.set(p.x, p.y, p.z); await frames(1); }
    ok(T('تدوير العجلة باليد', 'Turn the wheel by hand'), c.wheel - w0 > 60, (c.wheel - w0).toFixed(0) + '°'); R.updateButtonValue('squeeze', 0); await frames(2);
    // الإمساك بالذراع
    const lp = z => toRig(app.bm.lever.parent.localToWorld(app.bm.lever.position.clone().add(new THREE.Vector3(0, .27, z))));
    p = lp(0); R.position.set(p.x, p.y, p.z); await frames(2); R.updateButtonValue('squeeze', 1); await frames(3);
    ok(T('الإمساك بذراع المحرك', 'Grab the throttle lever'), hand('right').grab === 'lever', hand('right').grab || T('لا شيء', 'nothing'));
    p = lp(-.14); R.position.set(p.x, p.y, p.z); await frames(3); ok(T('دفع الذراع للأمام باليد', 'Push the lever forward by hand'), c.lever > .2, c.lever.toFixed(2));
    p = lp(0); R.position.set(p.x, p.y, p.z); await frames(3); R.updateButtonValue('squeeze', 0); await frames(2); c.lever = 0; c.wheel = 0;
    // الأزرار والعصي
    const eng = b.engineOn; R.updateButtonValue('a-button', 1); await frames(2); R.updateButtonValue('a-button', 0); await frames(2); ok(T('زر A: المحرك', 'A button: engine'), b.engineOn !== eng);
    const kc = b.killCord; R.updateButtonValue('b-button', 1); await frames(2); R.updateButtonValue('b-button', 0); await frames(2); ok(T('زر B: حبل الإيقاف', 'B button: kill cord'), b.killCord !== kc);
    const nl = b.navLights; L.updateButtonValue('x-button', 1); await frames(2); L.updateButtonValue('x-button', 0); await frames(2); ok(T('زر X: الأضواء', 'X button: lights'), b.navLights !== nl);
    L.updateAxes('thumbstick', 1, 0); await frames(4); L.updateAxes('thumbstick', 0, 0); await frames(1); ok(T('العصا اليسرى: الدفة', 'Left stick: steering'), c.wheel > 5, c.wheel.toFixed(0) + '°'); c.wheel = 0;
    // ---- اليدان: نموذج اليد بدل العصا، الالتفاف حول العجلة والذراع، اللمس بالسبابة، وإرشاد الخطوة ----
    const PH = app.xr.posed;
    for (let i = 0; i < 60 && !(PH.right.ready && PH.left.ready); i++) await wait(100);
    await frames(2);
    ok(T('يدا المتدرب ظاهرتان بدل عصي التحكم', 'Trainee hands shown instead of controller sticks'), PH.right.ready && PH.right.root.visible && PH.left.root.visible && !hand('right').model.visible);
    R.updateButtonValue('squeeze', 1); await frames(3); const fistC = PH.right.curl.middle; R.updateButtonValue('squeeze', 0);
    R.updateButtonValue('trigger', 0); await frames(6);
    ok(T('الأصابع تنثني بزر القبضة والسبابة تشير', 'Fingers curl with the grip button; index points'), fistC > .5 && PH.right.curl.index < .15, `${fistC.toFixed(2)} / ${PH.right.curl.index.toFixed(2)}`);
    p = wp(Math.PI * .2); R.position.set(p.x, p.y, p.z); await frames(2); R.updateButtonValue('squeeze', 1); await frames(4);
    const rim = rig.localToWorld(PH.right.root.position.clone()), rimD = Math.abs(app.bm.wheel.worldToLocal(rim.clone()).length() - .18);
    ok(T('اليد تلتف حول حافة العجلة', 'Hand wraps around the wheel rim'), hand('right').grab === 'wheel' && rimD < .02 && PH.right.curl.middle > .6, rimD.toFixed(3) + ' ' + T('م', 'm'));
    R.updateButtonValue('squeeze', 0); await frames(2);
    p = lp(0); R.position.set(p.x, p.y, p.z); await frames(2); R.updateButtonValue('squeeze', 1); await frames(4);
    const knob = app.bm.lever.localToWorld(new THREE.Vector3(0, .27, 0)), knD = rig.localToWorld(PH.right.root.position.clone()).distanceTo(knob);
    ok(T('اليد تمسك مقبض الذراع', 'Hand holds the throttle knob'), hand('right').grab === 'lever' && knD < .02, knD.toFixed(3) + ' ' + T('م', 'm'));
    R.updateButtonValue('squeeze', 0); await frames(2); c.lever = 0;
    // الضغط بطرف السبابة: يحرك اليد حتى يلمس طرف السبابة الأداة، ثم يبعدها
    const press = async id => {
      const t = app.bm.touch.find(x => x.id === id), tg = toRig(t.obj.getWorldPosition(new THREE.Vector3()));
      R.quaternion.set(0, 0, 0, 1); R.position.set(tg.x, tg.y + .05, tg.z + .3); await frames(3);
      const tip = toRig(PH.right.tip('index-finger-tip', new THREE.Vector3()).clone()), off = new THREE.Vector3(R.position.x, R.position.y, R.position.z).sub(tip);
      const e = tg.clone().add(off); R.position.set(e.x, e.y, e.z + .03); await frames(2); R.position.set(e.x, e.y, e.z); await frames(3);
      R.position.set(e.x, e.y + .05, e.z + .3); await frames(2); await wait(750);
    };
    const kc0 = b.killCord; await press('kill');
    ok(T('لمس حبل الإيقاف بالسبابة', 'Touch the kill cord with the index finger'), b.killCord !== kc0);
    if (!b.killCord) await press('kill');
    await frames(2); ok(T('حبل الإيقاف يظهر موصولًا بالمعصم', 'Kill cord drawn to the wrist'), b.killCord && app.xr.cord.visible);
    const en0 = b.engineOn; await press('engine');
    ok(T('زر تشغيل المحرك بالسبابة', 'Engine button pressed with the index finger'), b.engineOn !== en0);
    if (!b.engineOn) await press('engine');
    const nl0 = b.navLights; await press('lights'); ok(T('مفتاح الأضواء باللمس', 'Lights switch by touch'), b.navLights !== nl0);
    // الإرشاد: في إجراءات ما قبل الإبحار تومض الهالة حول الأداة التالية، ويُنفّذ الإجراء بيد المتدرب
    app.runner.start(app.scenarios.find(x => x.id === 'prep')); ui.resume(); await frames(4);
    const g0 = app.xr.guide(); ok(T('الهالة تشير إلى سترة النجاة أولًا', 'Highlight points to the lifejacket first'), g0 === 'lifejacket' && app.xr.halo.visible, g0 || '—');
    const vp0 = toRig(app.bm.vest.getWorldPosition(new THREE.Vector3())); R.position.set(vp0.x, vp0.y, vp0.z + .05); await frames(2); R.updateButtonValue('squeeze', 1); await frames(3); R.updateButtonValue('squeeze', 0); await frames(4);
    ok(T('الإمساك بالسترة يلبسها وتنتقل الهالة للخطوة التالية', 'Grabbing the vest puts it on; highlight moves to the next item'), b.lifejacket && !app.bm.vest.visible && app.xr.guide() === 'kill', app.xr.guide() || '—');
    await press('kill'); await frames(3);
    ok(T('تتابع الخطوات: بعد حبل الإيقاف تشير الهالة إلى زر المحرك', 'Steps in order: after the kill cord the highlight shows the engine button'), b.killCord && app.xr.guide() === 'engine', app.xr.guide() || '—');
    await press('engine'); await frames(3);
    ok(T('بعد تشغيل المحرك تشير الهالة إلى حبل الرسو', 'After starting the engine the highlight shows the mooring line'), b.engineOn && app.xr.guide() === 'unmoor', app.xr.guide() || '—');
    const cl0 = toRig(app.bm.cleat.getWorldPosition(new THREE.Vector3())); R.position.set(cl0.x, cl0.y, cl0.z + .03); await frames(2); R.updateButtonValue('squeeze', 1); await frames(3); R.updateButtonValue('squeeze', 0); await frames(4); R.position.set(0, 1.1, -.2); await frames(2);
    ok(T('الإمساك بحبل الرسو يفكه وتكتمل الإجراءات', 'Grabbing the mooring line releases it and completes the checks'), !b.moored && app.runner.si === 1, 'si ' + app.runner.si);
    // البوق: إبقاء السبابة على زر HORN يُطلق الصوت ما دام الإصبع عليه
    { const t = app.bm.touch.find(x => x.id === 'horn'), tg = toRig(t.obj.getWorldPosition(new THREE.Vector3()));
      R.quaternion.set(0, 0, 0, 1); R.position.set(tg.x, tg.y + .05, tg.z + .3); await frames(3);
      const tip = toRig(PH.right.tip('index-finger-tip', new THREE.Vector3()).clone()), e = tg.clone().add(new THREE.Vector3(R.position.x, R.position.y, R.position.z).sub(tip));
      R.position.set(e.x, e.y, e.z); await frames(4); const on = c.hornVR; await frames(4); const on2 = c.hornVR;
      R.position.set(e.x, e.y + .05, e.z + .3); await frames(3);
      ok(T('زر البوق باللمس يعمل ما دام الإصبع عليه', 'Horn button sounds while the finger stays on it'), on && on2 && !c.hornVR, `${on} ${on2} ${c.hornVR}`);
      const hg = app.snd.hornG; ok(T('صوت البوق يصل إلى مخرج الصوت', 'Horn sound reaches the audio output'), !!hg); }
    app.runner.abort(); app.startFree(); await frames(3);
    // تتبع اليدين دون يدي التحكم (Quest يتعرف على اليدين): قبضة الكف قرب العجلة = إمساك
    if (dev.hands && 'primaryInputMode' in dev) {
      dev.primaryInputMode = 'hand'; await frames(4);
      for (let i = 0; i < 40 && !(hand('right') && hand('right').src && hand('right').src.hand); i++) await wait(100);
      const HR = dev.hands.right; await wait(600); await frames(3);
      ok(T('تتبع اليدين: نموذج اليد الحقيقية بدل اليد المرسومة', 'Hand tracking: real hand model replaces the posed hand'), !!(hand('right') && hand('right').src && hand('right').src.hand) && !PH.right.root.visible);
      HR.poseId = 'open'; p = wp(Math.PI * .2); HR.position.set(p.x, p.y, p.z); await frames(4); HR.poseId = 'fist'; await frames(6);
      ok(T('تتبع اليدين: قبضة الكف تمسك العجلة', 'Hand tracking: closing the fist grabs the wheel'), hand('right').grab === 'wheel', hand('right').grab || T('لا شيء', 'nothing'));
      HR.poseId = 'open'; await frames(6); ok(T('تتبع اليدين: فتح الكف يترك العجلة', 'Hand tracking: opening the hand releases the wheel'), !hand('right').grab);
      dev.primaryInputMode = 'controller'; await frames(4); for (let i = 0; i < 40 && !(hand('right') && hand('right').src && !hand('right').src.hand); i++) await wait(100); await frames(3);
    }
    // الرؤية من موقع الدفة: الزجاج الأمامي وإطاره تحت خط النظر
    const wsTop = Math.max(...app.bm.console.children.filter(m => m.geometry && m.geometry.type === 'BoxGeometry' && m.material.transparent).map(m => { m.geometry.computeBoundingBox(); return toRig(m.localToWorld(new THREE.Vector3(0, m.geometry.boundingBox.max.y, 0))).y; }));
    ok(T('الزجاج الأمامي لا يحجب رؤية السائق', 'Windshield does not block the driver view'), wsTop < app.camera.position.y - .2, `${T('أعلاه', 'top')} ${wsTop.toFixed(2)} ${T('م، العين', 'm, eye')} ${app.camera.position.y.toFixed(2)} ${T('م', 'm')}`);
    // تصويب الليزر على زر في لوحة ثم النقر بالزناد
    const aim = async (panel, id) => {
      panel.dirty = true; ui.vrDirty = true; ui.vrUpdate(0); app.scene.updateMatrixWorld(true);
      const bt = panel.buttons.find(x => x.id === id); if (!bt) return false;
      const tgt = panel.mesh.localToWorld(new THREE.Vector3(((bt.x0 + bt.w / 2) / panel.W - .5) * panel.wM, (.5 - (bt.y0 + bt.h / 2) / panel.H) * panel.hM, 0));
      const nrm = new THREE.Vector3(0, 0, 1).applyQuaternion(panel.mesh.getWorldQuaternion(new THREE.Quaternion())), eye = tgt.clone().add(nrm.multiplyScalar(.45));
      const qW = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(eye, tgt, new THREE.Vector3(0, 1, 0)));
      const qL = rig.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(qW), eL = toRig(eye);
      R.position.set(eL.x, eL.y, eL.z); R.quaternion.set(qL.x, qL.y, qL.z, qL.w); await frames(3);
      return hand('right').hit && panel.hit(hand('right').hit.uv) === id;
    };
    const click = async () => { R.updateButtonValue('trigger', 1); await frames(2); R.updateButtonValue('trigger', 0); await frames(3); };
    // شاشة المعلومات مثبتة على الداش (لا تطفو أمام السائق)، وزر القائمة ☰ على الداش يُضغط بالإصبع
    await frames(2); const vhW = ui.vh.mesh.getWorldPosition(new THREE.Vector3());
    ok(T('شاشة المعلومات مثبتة على داش الزورق', 'Info screen fixed on the boat dashboard'), ui.vh.mesh.visible && ui.vh.mesh.parent === app.bm.console && toRig(vhW).y < app.camera.position.y - .3, `${T('تحت العين بـ', 'below the eye by')} ${(app.camera.position.y - toRig(vhW).y).toFixed(2)} ${T('م', 'm')}`);
    await press('menu');
    ok(T('زر ☰ في الداش يوقف المحاكاة ويفتح لوحة الإيقاف', 'Dash ☰ button pauses and opens the pause panel'), ui.mode === 'pause' && app.paused && ui.vp.mesh.visible);
    // اللوحة أمام نظر المتدرب، وتُرسم فوق مجسمات الزورق
    const vpL = toRig(ui.vp.mesh.getWorldPosition(new THREE.Vector3())), dv = vpL.distanceTo(app.camera.position);
    ok(T('القائمة أمام نظر المتدرب ولا يحجبها الزورق', 'Menu in front of the trainee and never hidden by the boat'), dv > 1 && dv < 1.6 && ui.vp.mesh.material.depthTest === false, dv.toFixed(2) + ' ' + T('م', 'm'));
    // تحريك القائمة: سحب الشريط بالزناد، التكبير، التقريب بالعصا، الاحتفاظ بالمكان، ثم الإحضار أمام المتدرب
    { const S0 = { sc: S.vrMenuScale, d: S.vrMenuDist }, vpP = () => ui.vp.mesh.position.clone(), p0 = vpP();
      ok(T('الليزر يصيب شريط سحب القائمة', 'Laser hits the menu drag bar'), await aim(ui.vp, '_drag'));
      R.updateButtonValue('trigger', 1); await frames(3); const dragOn = !!hand('right').drag;
      R.position.set(R.position.x + .3, R.position.y + .08, R.position.z); await frames(4);
      R.updateButtonValue('trigger', 0); await frames(3);
      const p1 = vpP(), mv = p1.distanceTo(p0);
      ok(T('سحب الشريط بالزناد يحرّك القائمة', 'Trigger-drag on the bar moves the menu'), dragOn && mv > .2 && !hand('right').drag, mv.toFixed(2) + ' ' + T('م', 'm'));
      const toHead = app.camera.position.clone().sub(p1).normalize(), nz = new THREE.Vector3(0, 0, 1).applyQuaternion(ui.vp.mesh.quaternion);
      ok(T('القائمة تبقى مواجهة للمتدرب بعد السحب', 'Menu keeps facing the trainee after dragging'), nz.dot(toHead) > .97, nz.dot(toHead).toFixed(3));
      const sc0 = ui.vp.mesh.scale.x; ok(T('زر + في الشريط', '+ button on the bar'), await aim(ui.vp, 'vm:+')); await click();
      ok(T('زر + يكبّر القائمة', '+ button enlarges the menu'), ui.vp.mesh.scale.x > sc0 + .05, `${sc0.toFixed(2)} → ${ui.vp.mesh.scale.x.toFixed(2)}`);
      await aim(ui.vp, '_drag'); const lev = app.controls.lever, dh0 = vpP().distanceTo(app.camera.position);
      R.updateAxes('thumbstick', 0, -1); for (let i = 0; i < 12; i++) await frames(2); R.updateAxes('thumbstick', 0, 0); await frames(2);
      const dh1 = vpP().distanceTo(app.camera.position);
      ok(T('العصا وهي تؤشر على القائمة تقرّبها ولا تحرك ذراع المحرك', 'Stick while pointing at the menu brings it closer, lever untouched'), dh1 < dh0 - .1 && app.controls.lever === lev, `${dh0.toFixed(2)} → ${dh1.toFixed(2)} ${T('م', 'm')}`);
      const pk = vpP();
      ui.resume(); await frames(3); L.updateButtonValue('y-button', 1); await frames(2); L.updateButtonValue('y-button', 0); await frames(3);
      ok(T('القائمة تُفتح حيث تركها المتدرب', 'Menu reopens where the trainee left it'), ui.mode === 'pause' && vpP().distanceTo(pk) < .01);
      ok(T('زر ⌂ في الشريط', '⌂ button on the bar'), await aim(ui.vp, 'vm:home')); await click();
      const dh2 = vpP().distanceTo(app.camera.position);
      ok(T('زر ⌂ يعيد القائمة أمام نظر المتدرب', '⌂ button brings the menu back in front'), Math.abs(dh2 - S.vrMenuDist) < .12, dh2.toFixed(2) + ' ' + T('م', 'm'));
      S.vrMenuScale = S0.sc; S.vrMenuDist = S0.d; ui.placeMenu(); }
    ok(T('زر المتابعة في لوحة الإيقاف', 'Resume button on the pause panel'), await aim(ui.vp, 'resume')); await click();
    ok(T('المتابعة تُكمل القيادة', 'Resume continues driving'), ui.mode === 'run' && !app.paused);
    // زر Y: إيقاف مؤقت ثم القائمة الرئيسية بالليزر
    L.updateButtonValue('y-button', 1); await frames(2); L.updateButtonValue('y-button', 0); await frames(3);
    ok(T('زر Y: إيقاف مؤقت داخل النظارة', 'Y button: pause inside the headset'), ui.mode === 'pause' && ui.vp.mesh.visible);
    ok(T('الليزر يصيب زر القائمة الرئيسية', 'Laser hits the main-menu button'), await aim(ui.vp, 'menu')); await click();
    ok(T('القائمة الرئيسية داخل النظارة', 'Main menu inside the headset'), ui.mode === 'menu' && ui.vp.mesh.visible);
    ok(T('مؤشر الليزر يصيب زر اللوحة', 'Laser pointer hits the panel button'), await aim(ui.vp, 's:prep'));
    await click();
    ok(T('النقر بالزناد يفتح الإحاطة', 'Trigger click opens the briefing'), ui.mode === 'brief');
    // بدء التمرين ثم إعادته من لوحة القيادة
    ok(T('زر بدء التمرين', 'Start-exercise button'), await aim(ui.vp, 'go')); await click(); await frames(3);
    const scn0 = app.runner.scn && app.runner.scn.id; app.runner.A.t = 30;
    await press('menu'); ok(T('الليزر يصيب زر الإعادة في لوحة الإيقاف', 'Laser hits the restart button on the pause panel'), ui.mode === 'pause' && await aim(ui.vp, 'restart')); await click();
    ok(T('زر الإعادة يبدأ التمرين من جديد', 'Restart button starts the exercise over'), app.runner.active && app.runner.scn.id === scn0 && app.runner.A.t < 5 && ui.mode === 'run');
    // إنهاء التمرين من لوحة الإيقاف داخل النظارة
    await press('menu'); ok(T('زر إنهاء التمرين في لوحة الإيقاف', 'End-exercise button on the pause panel'), ui.mode === 'pause' && await aim(ui.vp, 'end')); await click(); await frames(3);
    ok(T('الإنهاء يقيّم التمرين ويعرض النتيجة', 'Ending assesses the exercise and shows the result'), !app.runner.active && ui.mode === 'results');
    // اختيار تمرين آخر من القائمة أثناء تمرين جارٍ يبدأ التمرين الجديد (لا يعود القديم)
    await aim(ui.vp, 'menu'); await click(); await aim(ui.vp, 's:prep'); await click(); await aim(ui.vp, 'go'); await click(); await frames(3);
    await press('menu'); await aim(ui.vp, 'menu'); await click(); await aim(ui.vp, 's:slow'); await click();
    ok(T('زر بدء التمرين المختار', 'Start button of the chosen exercise'), ui.mode === 'brief' && await aim(ui.vp, 'go')); await click(); await frames(3);
    ok(T('التمرين الجديد يبدأ بدل القديم', 'The new exercise starts instead of the old one'), app.runner.active && app.runner.scn.id === 'slow' && ui.mode === 'run', app.runner.scn && app.runner.scn.id);
    app.runner.abort();
    let fails = 0; try { app.xr.pulseAll(.5, 50); } catch (e) { fails++; } ok(T('الاهتزاز (Haptics)', 'Haptics'), fails === 0);
    ok(T('حدود الغرفة 4×5 م مرسومة', '4×5 m room boundary drawn'), app.xr.room.children.length > 0);
    app.xr.exit(); for (let i = 0; i < 60 && app.xr.active; i++) await wait(50); ok(T('إنهاء الجلسة', 'End session'), !app.xr.active);
    try { dev.uninstallRuntime(); } catch (e) { /* */ }
  });

  // استعادة الإعدادات والسجل
  Object.assign(S, saved); try { if (savedLS == null) localStorage.removeItem('mbt.settings'); else localStorage.setItem('mbt.settings', savedLS); } catch (e) { /* */ } // الفحص لا يغيّر إعدادات المدرّب المحفوظة
  Records.clear(); for (const r of savedRec.reverse()) Records.add(r); app.applyEnv(); c.lever = c.wheel = 0;
  if (app.runner.active) app.runner.abort();
  return R;
}
