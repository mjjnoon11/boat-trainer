// واجهة المستخدم: لوحة العدادات، شريط المهمة، القوائم، الإحاطة، الاختبار، النتائج، السجلات، المرجع،
// لوحة المدرّب (lil-gui من GitHub)، ولوحات ثلاثية الأبعاد داخل النظارة.
import { T, EN, LANG } from '../i18n.js';
import GUI from 'lil-gui';
import { S, saveSettings, resetSettings } from '../settings.js';
import { MS2KN, hdgDeg, pad3, fmtTime, esc, clamp } from '../util.js';
import { SPEC } from '../boat/physics.js';
import { Records, reportText, CATS } from '../training/assess.js';
import { markInfo } from '../world/marks.js';
import { SEAS } from '../world/ocean.js';
import { drawMark, drawLight, drawChart } from './draw.js';
import { Panel3D, rr } from './panel3d.js';
import { Snd } from '../audio.js';
import { Offline } from '../offline.js';

const $ = (s, r = document) => r.querySelector(s);
const TOD_AR = { day: T('نهار', 'Day'), dusk: T('غروب', 'Dusk'), night: T('ليل', 'Night') };
const MARK_TYPES = ['port', 'starboard', 'N', 'E', 'S', 'W', 'isolated', 'safe', 'special', 'newdanger'];

export class UI {
  constructor(app) {
    Offline.on(() => { const n = document.getElementById('offNote'); if (n) n.textContent = Offline.text(); });
    this.app = app; this.mode = 'menu'; this.chartOn = true; this.lastFault = 0; this.t = 0; this.chartT = 0;
    document.body.insertAdjacentHTML('beforeend', `
<div id="hud" class="hidden">
  <div id="obj" class="panel"><div class="t"></div><div class="s"></div><div class="l"></div><ul></ul><div class="tm"></div></div>
  <div id="inst" class="panel">
    <div class="g big"><b id="iSpd">0.0</b><span>${T('السرعة (عقدة)', 'Speed (kn)')}</span></div>
    <div class="g"><b id="iRpm">0</b><span>${T('الدورات RPM', 'RPM')}</span><div class="bar"><div id="iRpmB"></div></div></div>
    <div class="g"><span>${T('التعشيق', 'Gear')}</span><div id="gear"><i>R</i><i class="n">N</i><i>F</i></div><div id="rud"><i></i></div><span>${T('زاوية المحرك', 'Engine angle')}</span></div>
    <div class="g"><span>${T('الذراع', 'Lever')}</span><div id="lvr"><i></i></div></div>
    <div class="g"><b id="iHdg">000°</b><span>${T('الاتجاه', 'Heading')}</span></div>
    <div class="g"><b id="iDep">0.0</b><span>${T('العمق (م)', 'Depth (m)')}</span></div>
    <div class="g"><b id="iWnd">0</b><span id="iWndL">${T('الريح (عقدة)', 'Wind (kn)')}</span></div>
    <div class="g"><b id="iG">1.0</b><span>${T('التسارع G', 'Vertical G')}</span></div>
  </div>
  <div id="stat" class="panel">
    <div class="chip" data-k="lifejacket"><i class="dot"></i>${T('سترة النجاة', 'Lifejacket')}<kbd>J</kbd></div>
    <div class="chip" data-k="killCord"><i class="dot"></i>${T('حبل الإيقاف', 'Kill cord')}<kbd>K</kbd></div>
    <div class="chip" data-k="engineOn"><i class="dot"></i>${T('المحرك', 'Engine')}<kbd>E</kbd></div>
    <div class="chip" data-k="navLights"><i class="dot"></i>${T('أضواء الملاحة', 'Navigation lights')}<kbd>L</kbd></div>
    <div class="chip" data-k="free"><i class="dot"></i>${T('الحبال مفكوكة', 'Lines released')}<kbd>U</kbd></div>
    <div class="chip" id="hullChip"><i class="dot"></i>${T('سلامة البدن', 'Hull integrity')} <b id="iHull">100%</b></div>
  </div>
  <div id="chartBox" class="panel"><canvas width="600" height="600"></canvas></div>
  <div id="feed"></div>
  <div id="toast" class="panel"></div>
  <div id="keys" class="panel"><kbd>W</kbd><kbd>S</kbd> ${T('الذراع &nbsp;', 'lever &nbsp;')} <kbd>A</kbd><kbd>D</kbd> ${T('الدفة &nbsp;', 'helm &nbsp;')} <kbd>Space</kbd> ${T('حياد', 'neutral')}<br><kbd>M</kbd> ${T('رجل في الماء &nbsp;', 'man overboard &nbsp;')} <kbd>H</kbd> ${T('بوق &nbsp;', 'horn &nbsp;')} <kbd>V</kbd> ${T('الكاميرا &nbsp;', 'camera &nbsp;')} <kbd>N</kbd> ${T('الخريطة', 'chart')}<br><kbd>I</kbd> ${T('لوحة المدرب &nbsp;', 'instructor panel &nbsp;')} <kbd>P</kbd> ${T('إيقاف &nbsp;', 'pause &nbsp;')} <kbd>Esc</kbd> ${T('القائمة', 'menu')}</div>
</div>
<div id="ov" class="ov"><div class="card panel" id="card"></div></div>`);
    this.hud = $('#hud'); this.ov = $('#ov'); this.card = $('#card');
    this.chartCv = $('#chartBox canvas'); this.chartCtx = this.chartCv.getContext('2d');
    this.toastEl = $('#toast'); this.feed = $('#feed');
    this.el = { spd: $('#iSpd'), rpm: $('#iRpm'), rpmB: $('#iRpmB'), hdg: $('#iHdg'), dep: $('#iDep'), wnd: $('#iWnd'), g: $('#iG'), hull: $('#iHull'), hullChip: $('#hullChip'), gear: [...document.querySelectorAll('#gear i')], rud: $('#rud i'), lvr: $('#lvr i'), chips: [...document.querySelectorAll('#stat .chip[data-k]')],
      ot: $('#obj .t'), os: $('#obj .s'), ol: $('#obj .l'), ou: $('#obj ul'), otm: $('#obj .tm') };
    // لوحات الواقع الافتراضي
    // vp: القوائم (تُفتح أمام نظر المتدرب على بعد 1.3 م، عرضها ≈ 48°)
    // vh: شاشة معلومات مثبتة على داش الزورق أمام الزجاج (المهمة، السرعة، الزمن، آخر تنبيه) — بلا أزرار؛
    //     القائمة والإيقاف المؤقت من زر ☰ على الداش (يُضغط بالإصبع) أو زر Y
    // vp: القائمة العائمة؛ يحرّكها المتدرب من شريطها العلوي (الزناد أو القبضة)، وتُكبَّر/تُصغَّر وتُقرَّب بالعصا أو بأزرار الشريط
    this.vp = new Panel3D(1.15, .8, 1150, 800); this.vp.onClick = id => this.vrClick(id); this.vp.modal = true; this.vp.movable = true;
    this.vp.onMoved = () => { this.vpMoved = true; };
    this.vp.onStick = (sx, sy, dt) => this.vrStick(sx, sy, dt);
    const dd = app.bm.dashDisplay;
    this.vh = new Panel3D(dd.w, dd.h, 1100, Math.round(1100 * dd.h / dd.w));
    Object.assign(this.vh.mesh.material, { depthTest: true, depthWrite: true }); this.vh.mesh.renderOrder = 0;
    this.vh.mesh.position.copy(dd.pos); this.vh.mesh.rotation.x = dd.rotX; app.bm.console.add(this.vh.mesh);
    app.xr.rig.add(this.vp.mesh); this.vp.mesh.visible = this.vh.mesh.visible = false;
    app.xr.panels.push(this.vp);
    // vb: لوحة التعليمات أمام الزورق فوق الزجاج الأمامي (مثبتة على الزورق، بلا أزرار): الخطوة الحالية، تأكيد إتمام الخطوة، ولافتة نهاية التمرين
    this.vb = new Panel3D(1.3, .42, 1040, 336); this.vb.mesh.position.set(0, 2.2, -1.85); this.vb.mesh.rotation.x = .12;
    this.vb.mesh.visible = false; app.helmFrame.add(this.vb.mesh); this.vbKey = ''; this.vbSi = null;
    app.xr.onRecenter = () => { this.vpMoved = false; if (this.vp.mesh.visible) this.placeMenu(); };
    this.buildGui();
    if (S.projector) document.body.classList.add('proj');
  }

  // ---------------- أدوات ----------------
  show(html) { this.ov.classList.remove('hidden'); this.card.innerHTML = html; this.card.scrollTop = 0; this.vrDirty = true; }
  hide() { this.ov.classList.add('hidden'); this.vrDirty = true; }
  on(sel, ev, fn) { this.card.querySelectorAll(sel).forEach(e => e.addEventListener(ev, fn)); }
  toast(msg, kind = '', ms = 2200) {
    const t = this.toastEl; t.textContent = msg; t.className = 'panel show ' + kind;
    this.vToast = { msg, kind, until: this.t + ms / 1000 + 1 }; // يظهر أيضًا على لوحة النظارة
    clearTimeout(this.toastT); this.toastT = setTimeout(() => t.classList.remove('show'), ms);
  }
  pushFeed(text, pts, note) {
    const d = document.createElement('div'); d.className = 'fault' + (note ? ' note' : '');
    d.innerHTML = (pts ? `<b>−${pts}</b>` : '') + esc(text); this.feed.prepend(d);
    while (this.feed.children.length > 5) this.feed.lastChild.remove();
    setTimeout(() => d.remove(), 7000);
  }
  get overlayOpen() { return !this.ov.classList.contains('hidden'); }

  // ---------------- القائمة الرئيسية ----------------
  menu() {
    const a = this.app; this.mode = 'menu'; a.setPaused(true);
    const recs = Records.all().filter(r => r.name === (S.trainee || T('متدرب', 'Trainee')));
    const best = id => { const rs = recs.filter(r => r.scenario === id); if (!rs.length) return T('لم يُنفّذ بعد', 'Not done yet'); const b = rs.reduce((m, r) => r.score > m.score ? r : m); return `${T('أفضل درجة:', 'Best score:')} <b class="${b.pass ? '' : 'f'}">${b.score}%</b> ${T('— محاولات:', '— attempts:')} ${rs.length}`; };
    const resume = a.runner.active || a.free;
    this.show(`
<div class="row" style="justify-content:space-between;align-items:flex-start">
  <div><h1>${T('محاكي تدريب', 'Training Simulator for')} <em>${T('الزوارق السريعة', 'Fast Boats')}</em></h1><p class="sub">${T('قيادة الزوارق الصغيرة والسريعة • الأرصفة والمراسي • العلامات الملاحية IALA • المناورات السريعة • اختبار الأداء', 'Driving small and fast boats • Piers and marinas • IALA navigation marks • Fast manoeuvres • Performance testing')}</p></div>
  <div class="row">${resume ? T('<button class="btn p" id="bResume">متابعة ▶</button>', '<button class="btn p" id="bResume">Resume ▶</button>') : ''}<button class="btn vr hidden" id="bVR">${T('🥽 دخول الواقع الافتراضي', '🥽 Enter virtual reality')}</button></div>
</div>
<div class="form" style="margin-bottom:6px">
  <label>اللغة / Language<select id="fLang"><option value="ar">العربية</option><option value="en">English</option></select></label>
  <label>${T('اسم المتدرب', 'Trainee name')}<input id="fName" value="${esc(S.trainee)}${T('" placeholder="اكتب اسمك"', '" placeholder="Type your name"')}></label>
  <label>${T('نظام العلامات', 'Buoyage system')}<select id="fRegion"><option value="A">${T('IALA المنطقة A (أوروبا، أفريقيا، الشرق الأوسط، آسيا)', 'IALA Region A (Europe, Africa, Middle East, Asia)')}</option><option value="B">${T('IALA المنطقة B (الأمريكيتان، اليابان، كوريا، الفلبين)', 'IALA Region B (Americas, Japan, Korea, Philippines)')}</option></select></label>
  <label>${T('وقت اليوم', 'Time of day')}<select id="fTod"><option value="day">${T('نهار', 'Day')}</option><option value="dusk">${T('غروب', 'Dusk')}</option><option value="night">${T('ليل', 'Night')}</option></select></label>
  <label>${T('حالة البحر', 'Sea state')}<select id="fSea">${SEAS.map((s, i) => `<option value="${i}">${s.name}</option>`).join('')}</select></label>
</div>
<p class="sub" id="vrNote" style="font-size:.85em"></p>
<p class="sub" id="offNote" style="font-size:.85em">${esc(Offline.text())}</p>
<h2>${T('التمارين', 'Exercises')}</h2>
<div class="grid">
  ${a.scenarios.map(s => `<button class="scn" data-id="${s.id}"><span class="ic">${s.icon}</span><h3>${esc(s.title)}</h3><p>${esc(s.brief)}</p><div class="best">${best(s.id)}</div></button>`).join('')}
  <button class="scn" data-id="free"><span class="ic">∞</span><h3>${T('قيادة حرة', 'Free drive')}</h3><p>${T('إبحار حر دون تقييم للتعرف على الزورق والميناء والقناة والعلامات. المحرك يعمل والحبال مفكوكة.', 'Free sailing without assessment to get to know the boat, harbour, channel and marks. Engine running and lines released.')}</p><div class="best">${T('بلا تقييم', 'No assessment')}</div></button>
</div>
<div class="row" style="margin-top:16px">
  <button class="btn" id="bRef">${T('📘 مرجع العلامات الملاحية', '📘 Navigation marks reference')}</button><button class="btn" id="bHelp">${T('🎮 أدوات التحكم', '🎮 Controls')}</button><button class="btn" id="bRec">${T('📊 سجل المتدربين', '📊 Trainee records')}</button><button class="btn" id="bSet">${T('⚙ الإعدادات', '⚙ Settings')}</button><button class="btn" id="bTest">${T('🔧 الفحص الذاتي للنظام', '🔧 System self-test')}</button>
</div>
<details id="dSet"><summary>${T('إعدادات البيئة والعرض', 'Environment and display settings')}</summary>
<div class="form" style="margin-top:12px">
  <label>${T('سرعة الريح (عقدة)', 'Wind speed (kn)')}<input type="number" id="sWindKn" min="0" max="35" value="${S.windKn}"></label>
  <label>${T('اتجاه الريح (من، درجة)', 'Wind direction (from, degrees)')}<input type="number" id="sWindFrom" min="0" max="359" value="${S.windFrom}"></label>
  <label>${T('سرعة التيار (عقدة)', 'Current speed (kn)')}<input type="number" id="sCurKn" min="0" max="4" step=".1" value="${S.curKn}"></label>
  <label>${T('اتجاه التيار (نحو، درجة)', 'Current direction (towards, degrees)')}<input type="number" id="sCurTo" min="0" max="359" value="${S.curTo}"></label>
  <label>${T('الضباب (0–1)', 'Fog (0–1)')}<input type="number" id="sFog" min="0" max="1" step=".1" value="${S.fog}"></label>
  <label>${T('حد السرعة في الميناء (عقدة)', 'Harbour speed limit (kn)')}<input type="number" id="sSpeedLimit" min="3" max="10" value="${S.speedLimit}"></label>
  <label>${T('درجة النجاح %', 'Pass mark %')}<input type="number" id="sPassMark" min="50" max="100" value="${S.passMark}"></label>
  <label>${T('جودة الرسومات', 'Graphics quality')}<select id="sQuality"><option value="auto">${T('تلقائي', 'Automatic')}</option><option value="high">${T('عالية (كمبيوتر)', 'High (PC)')}</option><option value="low">${T('منخفضة (نظارة/جهاز ضعيف)', 'Low (headset / weak device)')}</option></select></label>
  <label class="ck"><input type="checkbox" id="sVoice" ${S.voice ? 'checked' : ''}>${T('صوت المدرّب (قراءة التعليمات)', 'Instructor voice (reads instructions)')}</label>
  <label class="ck"><input type="checkbox" id="sSound" ${S.sound ? 'checked' : ''}>${T('أصوات المحرك والبيئة', 'Engine and environment sounds')}</label>
</div>
<h2>${T('وضع البروجكتر (غرفة التدريب)', 'Projector mode (training room)')}</h2>
<div class="form">
  <label class="ck"><input type="checkbox" id="sProjector" ${S.projector ? 'checked' : ''}>${T('تفعيل وضع البروجكتر (زاوية رؤية مطابقة للشاشة)', 'Enable projector mode (field of view matched to the screen)')}</label>
  <label>${T('عرض الصورة على الجدار (م)', 'Image width on the wall (m)')}<input type="number" id="sProjW" step=".1" value="${S.projW}"></label>
  <label>${T('ارتفاع الصورة (م)', 'Image height (m)')}<input type="number" id="sProjH" step=".1" value="${S.projH}"></label>
  <label>${T('بعد المتدرب عن الشاشة (م)', 'Trainee distance from screen (m)')}<input type="number" id="sProjD" step=".1" value="${S.projD}"></label>
</div>
<h2>${T('الواقع الافتراضي (Meta Quest 3 / 3S)', 'Virtual reality (Meta Quest 3 / 3S)')}</h2>
<div class="form">
  <label>${T('تخفيف ميلان الزورق للراحة (0–1)', 'Reduce boat tilt for comfort (0–1)')}<input type="number" id="sComfort" min="0" max="1" step=".05" value="${S.comfort}"></label>
  <label class="ck"><input type="checkbox" id="sVignette" ${S.vignette ? 'checked' : ''}>${T('تضييق الرؤية عند الدوران السريع', 'Narrow the view during fast turns')}</label>
  <label class="ck"><input type="checkbox" id="sShowRoom" ${S.showRoom ? 'checked' : ''}>${T('إظهار حدود الغرفة على السطح', 'Show room boundary on deck')}</label>
  <label>${T('عرض الغرفة (م)', 'Room width (m)')}<input type="number" id="sRoomW" step=".5" value="${S.roomW}"></label>
  <label>${T('طول الغرفة (م)', 'Room length (m)')}<input type="number" id="sRoomL" step=".5" value="${S.roomL}"></label>
</div>
<div class="row" style="margin-top:12px"><button class="btn" id="bReset">${T('استعادة الإعدادات الافتراضية', 'Restore default settings')}</button></div>
</details>`);
    $('#fRegion').value = S.region; $('#fTod').value = S.tod; $('#fSea').value = S.sea; $('#sQuality').value = S.quality;
    $('#fLang').value = LANG;
    $('#fLang').addEventListener('change', e => { S.lang = e.target.value; saveSettings(); this.switchLang(); });
    $('#fName').addEventListener('change', e => { S.trainee = e.target.value.trim(); saveSettings(); });
    $('#fRegion').addEventListener('change', e => { S.region = e.target.value; saveSettings(); this.toast(T('جارٍ إعادة بناء العلامات للمنطقة ', 'Rebuilding marks for Region ') + S.region); setTimeout(() => location.reload(), 600); });
    $('#fTod').addEventListener('change', e => { S.tod = e.target.value; saveSettings(); a.applyEnv(); });
    $('#fSea').addEventListener('change', e => { S.sea = +e.target.value; saveSettings(); a.applyEnv(); });
    const num = ['WindKn', 'WindFrom', 'CurKn', 'CurTo', 'Fog', 'SpeedLimit', 'PassMark', 'ProjW', 'ProjH', 'ProjD', 'Comfort', 'RoomW', 'RoomL'];
    for (const k of num) $('#s' + k).addEventListener('change', e => { const key = k[0].toLowerCase() + k.slice(1); S[key] = +e.target.value; saveSettings(); a.applyEnv(); a.xr.drawRoom(); });
    for (const k of ['Voice', 'Sound', 'Projector', 'Vignette', 'ShowRoom']) $('#s' + k).addEventListener('change', e => { const key = k[0].toLowerCase() + k.slice(1); S[key] = e.target.checked; saveSettings(); if (k === 'Sound') Snd.mute(!S.sound); if (k === 'Projector') { document.body.classList.toggle('proj', S.projector); a.onResize(); } });
    $('#sQuality').addEventListener('change', e => { S.quality = e.target.value; saveSettings(); this.toast(T('تُطبّق الجودة بعد إعادة التحميل', 'Quality is applied after reloading')); });
    $('#bReset').onclick = () => { resetSettings(); location.reload(); };
    this.on('.scn', 'click', e => { Snd.init(); const id = e.currentTarget.dataset.id; if (id === 'free') a.startFree(); else this.brief(a.scenarios.find(s => s.id === id), true); });
    if ($('#bResume')) $('#bResume').onclick = () => this.resume();
    $('#bTest').onclick = () => this.selfTest(); $('#bRef').onclick = () => this.reference(); $('#bHelp').onclick = () => this.help(); $('#bRec').onclick = () => this.records(); $('#bSet').onclick = () => { $('#dSet').open = true; $('#dSet').scrollIntoView({ behavior: 'smooth' }); };
    a.xr.supported().then(ok => {
      const b = $('#bVR'), n = $('#vrNote'); if (!b) return;
      if (ok) { b.classList.remove('hidden'); b.onclick = () => { Snd.init(); a.xr.enter().catch(err => this.toast(T('تعذر بدء جلسة الواقع الافتراضي: ', 'Could not start the VR session: ') + err.message, 'bad', 4000)); }; n.textContent = T('النظارة متصلة: اختر التمرين هنا ثم اضغط «ادخل النظارة بهذا التمرين» في شاشة الإحاطة، أو ادخل الآن واختره من داخل النظارة.', 'Headset connected: choose the exercise here then press “Enter the headset with this exercise” on the briefing, or enter now and choose inside the headset.'); }
      else n.textContent = window.isSecureContext ? T('الواقع الافتراضي غير متاح في هذا المتصفح. افتح الرابط من متصفح Meta Quest.', 'Virtual reality is not available in this browser. Open the link in the Meta Quest browser.') : T('للواقع الافتراضي يجب فتح المحاكي عبر HTTPS (مثل GitHub Pages) أو localhost — راجع ملف README.', 'VR requires opening the simulator over HTTPS (e.g. GitHub Pages) or localhost — see README.');
    });
  }
  // تغيير اللغة: يُعاد تحميل المحاكي بالواجهة والصوت الجديدين
  switchLang() { const u = new URL(location.href); u.searchParams.delete('lang'); location.replace(u.toString()); }
  resume() { this.hide(); this.mode = 'run'; this.app.setPaused(false); }
  // زر الدخول إلى النظارة في أي شاشة: يظهر فقط إذا كانت النظارة متاحة، والشاشة المفتوحة تنتقل معه إلى داخل النظارة
  bindVR(sel) {
    const a = this.app;
    a.xr.supported().then(ok => { const b = $(sel); if (!b || !ok) return; b.classList.remove('hidden');
      b.onclick = () => { Snd.init(); a.xr.enter().catch(err => this.toast(T('تعذر بدء جلسة الواقع الافتراضي: ', 'Could not start the VR session: ') + err.message, 'bad', 4000)); }; });
  }
  // إنهاء التمرين الجاري وتقييمه (أو إنهاء القيادة الحرة) — متاح من لوحة الإيقاف على الكمبيوتر وداخل النظارة
  endRun() {
    const a = this.app; Snd.init();
    if (a.runner.active) a.runner.finish(false, T('أنهاه المتدرب', 'Ended by the trainee'));
    else if (a.free) { a.free = false; a.mobMark = null; a.traffic.stop(); this.menu(); }
    else this.menu();
  }
  // إعادة التمرين الحالي من بدايته (أو القيادة الحرة)
  restart() {
    const a = this.app, scn = a.runner.active ? a.runner.scn : this.mode === 'results' && this.lastResult ? a.scenarios.find(s => s.id === this.lastResult.scenario) : null;
    Snd.init();
    if (scn) { a.runner.abort(); this.resetFeed(); this.resume(); a.runner.start(scn); this.toast(T('إعادة التمرين من البداية', 'Exercise restarted'), 'good'); }
    else { a.startFree(); }
  }

  // ---------------- الإحاطة قبل التمرين ----------------
  brief(scn, fromMenu) {
    const a = this.app; this.mode = 'brief'; this.briefScn = scn; this.briefFromMenu = !!fromMenu; a.setPaused(true);
    if (!fromMenu) { this.show(this.briefHtml(scn, true)); this.on('#bGo', 'click', () => this.resume()); this.on('#bMenu', 'click', () => { a.runner.abort(); this.menu(); }); this.bindVR('#bVR2'); return; }
    this.show(this.briefHtml(scn, false)); this.bindVR('#bVR2');
    this.on('#bGo', 'click', () => { Snd.init(); this.resume(); a.runner.start(scn); });
    this.on('#bMenu', 'click', () => this.menu());
  }
  briefHtml(scn, running) {
    return `<h1>${scn.icon} ${esc(scn.title)}</h1>
<p class="sub">${T('المتدرب:', 'Trainee:')} ${esc(S.trainee || T('متدرب', 'Trainee'))} ${T('— نظام IALA', '— IALA')} ${S.region} — ${TOD_AR[scn.tod || S.tod]} ${T('— ريح', '— wind')} ${S.windKn} ${T('عقدة من', 'kn from')} ${S.windFrom}${T('° — تيار', '° — current')} ${S.curKn} ${T('عقدة نحو', 'kn towards')} ${S.curTo}${T('° — بحر', '° — sea')} ${SEAS[S.sea].name}</p>
<div class="cols"><div><h2>${T('المهمة', 'Task')}</h2><p class="brieftext">${esc(scn.brief)}</p><h2>${T('المهارات المقيّمة', 'Assessed skills')}</h2><div class="tags">${scn.skills.map(s => `<span>${esc(s)}</span>`).join('')}</div>
${scn.timeLimit ? `<p class="sub" style="margin-top:12px">${T('الزمن المحدد:', 'Time limit:')} ${fmtTime(scn.timeLimit)} ${T('— حد النجاح', '— pass mark')} ${S.passMark}%</p>` : ''}</div>
<div><h2>${T('معايير التقييم', 'Assessment criteria')}</h2><ul class="list"><li>${T('السلامة: سترة النجاة، حبل الإيقاف، سرعة التلامس، المسافة من الآخرين.', 'Safety: lifejacket, kill cord, contact speed, distance from others.')}</li><li>${T('التحكم: التعشيق عبر الحياد، دقة المناورة، تجنب العوائق.', 'Control: shifting through neutral, manoeuvring accuracy, avoiding obstacles.')}</li><li>${T('الملاحة: الجهة الصحيحة للعلامات، حد السرعة، تجنب الضحل.', 'Navigation: correct side of marks, speed limit, avoiding shallows.')}</li><li>${T('الإجراءات: الترتيب الصحيح للخطوات.', 'Procedures: correct order of steps.')}</li><li>${T('الخطأ الحرج (اصطدام عنيف، جنوح سريع، المروحة قرب شخص) ينهي التمرين.', 'A critical fault (violent collision, fast grounding, propeller near a person) ends the exercise.')}</li></ul>
<h2>${T('التحكم السريع', 'Quick controls')}</h2><p class="sub"><kbd>W</kbd>/<kbd>S</kbd> ${T('الذراع (يتوقف عند الحياد — اضغط مرة أخرى للتعشيق) —', 'lever (stops at neutral — press again to engage) —')} <kbd>A</kbd>/<kbd>D</kbd> ${T('عجلة القيادة —', 'steering wheel —')} <kbd>E</kbd> ${T('المحرك —', 'engine —')} <kbd>K</kbd> ${T('حبل الإيقاف —', 'kill cord —')} <kbd>J</kbd> ${T('سترة النجاة —', 'lifejacket —')} <kbd>U</kbd> ${T('فك الحبال —', 'release lines —')} <kbd>L</kbd> ${T('الأضواء —', 'lights —')} <kbd>M</kbd> ${T('رجل في الماء', 'man overboard')}</p></div></div>
<div class="row" style="margin-top:16px"><button class="btn p" id="bGo">${running ? T('متابعة', 'Resume') : T('ابدأ التمرين', 'Start exercise')}</button><button class="btn" id="bMenu">${running ? T('إنهاء والعودة للقائمة', 'End and return to menu') : T('رجوع', 'Back')}</button><button class="btn vr hidden" id="bVR2">${running ? T('🥽 متابعة داخل النظارة', '🥽 Continue in the headset') : T('🥽 ادخل النظارة بهذا التمرين', '🥽 Enter the headset with this exercise')}</button></div>`;
  }

  // ---------------- اختبار العلامات ----------------
  quiz(step) {
    this.mode = 'quiz'; this.qStep = step; this.app.setPaused(false);
    if (step.finished) return;
    const q = step.qs[step.i], an = step.answered;
    this.show(`<div class="row" style="justify-content:space-between"><h1>${T('اختبار العلامات والأضواء وقواعد الطريق', 'Navigation marks, lights and rules of the road quiz')}</h1><span class="prog">${T('السؤال', 'Question')} ${step.i + 1} ${T('من', 'of')} ${step.qs.length} ${T('— الصحيح:', '— correct:')} ${step.correct}</span></div>
<div class="q-wrap"><canvas id="qCv" width="260" height="320" ${q.kind === 'text' ? 'class="hidden"' : ''}></canvas><div><h2 style="font-size:1.35em;color:#fff">${esc(q.q)}</h2>
<div class="opts">${q.options.map((o, i) => `<button class="opt ${an ? (o === q.a ? 'ok' : o === an.opt ? 'no' : '') : ''}" data-i="${i}">${esc(o)}</button>`).join('')}</div>
${an && !an.ok ? `<p class="sub" style="margin-top:12px">${T('الإجابة الصحيحة:', 'Correct answer:')} <b style="color:var(--ok)">${esc(q.a)}</b></p>` : ''}</div></div>
<div class="row" style="margin-top:14px"><button class="btn" id="bQuit">${T('إنهاء الاختبار', 'End quiz')}</button></div>`);
    this.on('.opt', 'click', e => step.answer(this.app.runner.ctx, q.options[+e.currentTarget.dataset.i]));
    this.on('#bQuit', 'click', () => { this.app.runner.finish(false, T('إنهاء الاختبار قبل اكتماله', 'Quiz ended before completion')); });
    const cv = $('#qCv'); this.qCtx = cv && cv.getContext('2d'); this.qKind = q.kind; this.qType = q.type;
    if (q.kind === 'mark') drawMark(this.qCtx, q.type, S.region, 260, 320);
  }

  // ---------------- النتائج ----------------
  results(r) {
    this.mode = 'results'; this.lastResult = r; this.app.setPaused(true);
    this.vEnd = { pass: r.pass, score: r.score, title: r.title, until: this.t + 12 }; if (this.app.xr.active) this.app.xr.pulseAll(.8, 300);
    const cats = Object.keys(CATS).map(k => `<div class="catbar"><span>${CATS[k]}</span><div class="bar"><div style="width:${clamp(r.cats[k] * 2.5, 0, 100)}%"></div></div><b>${r.cats[k] ? '−' + r.cats[k] : '✔'}</b></div>`).join('');
    const m = r.metrics, mt = [];
    if (m.stopDist != null) mt.push(`${T('مسافة التوقف الطارئ:', 'Emergency stopping distance:')} ${m.stopDist.toFixed(0)} ${T('م', 'm')}`);
    if (m.mobTime != null) mt.push(`${T('زمن انتشال الشخص:', 'Person recovery time:')} ${m.mobTime.toFixed(0)} ${T('ث', 's')}`);
    if (m.maxContact != null) mt.push(`${T('أعلى سرعة تلامس:', 'Highest contact speed:')} ${m.maxContact.toFixed(2)} ${T('م/ث', 'm/s')}`);
    if (m.quizScore != null) mt.push(`${T('نسبة الإجابات الصحيحة:', 'Correct answers:')} ${m.quizScore.toFixed(0)}%`);
    if (m.hull != null && !m.quizScore) mt.push(`${T('سلامة البدن في النهاية:', 'Hull integrity at the end:')} ${Math.round(m.hull)}%`);
    if (m.maxG != null && m.maxG > 1.3) mt.push(`${T('أعلى تسارع رأسي:', 'Peak vertical acceleration:')} ${m.maxG.toFixed(1)}G${m.slams ? T(' — ارتطامات بالأمواج: ', ' — wave slams: ') + m.slams : ''}`);
    this.show(`<div class="res-head"><div class="ring" style="--v:${r.score};--c:${r.pass ? 'var(--ok)' : 'var(--bad)'}"><div>${r.score}</div></div>
<div><h1>${esc(r.title)}</h1><div class="verdict ${r.pass ? 'ok' : 'bad'}">${r.pass ? T('ناجح ✔', 'Passed ✔') : T('غير مجتاز', 'Not passed')}</div><p class="sub">${esc(r.name)} — ${esc(r.date)} ${T('— الزمن', '— time')} ${fmtTime(r.time)} ${T('— حد النجاح', '— pass mark')} ${S.passMark}%</p>
${r.critical ? `<p style="color:var(--bad);font-weight:800">${T('خطأ حرج:', 'Critical fault:')} ${esc(r.critical)}</p>` : ''}</div></div>
<div class="cols"><div><h2>${T('الخصم حسب المحور', 'Deductions by area')}</h2>${cats}${mt.length ? `<h2>${T('قياسات الأداء', 'Performance measurements')}</h2><ul class="list">${mt.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}</div>
<div><h2>${T('الأخطاء (', 'Faults (')}${r.faults.length})</h2><ul class="list">${r.faults.length ? r.faults.map(f => `<li>[${fmtTime(f.t)}] ${esc(f.text)}${f.pts ? ` <b style="color:var(--bad)">−${f.pts}</b>` : ''}</li>`).join('') : T('<li class="good">لا توجد أخطاء</li>', '<li class="good">No faults</li>')}</ul>
${r.notes.length ? `<h2>${T('ملاحظات المدرّب', 'Instructor notes')}</h2><ul class="list">${r.notes.map(n => `<li class="${n.good ? 'good' : ''}">[${fmtTime(n.t)}] ${esc(n.text)}</li>`).join('')}</ul>` : ''}</div></div>
<div class="row" style="margin-top:16px"><button class="btn p" id="bRetry">${T('إعادة التمرين', 'Retry exercise')}</button><button class="btn" id="bMenu">${T('القائمة الرئيسية', 'Main menu')}</button><button class="btn" id="bCopy">${T('نسخ التقرير', 'Copy report')}</button><button class="btn" id="bPdf">${T('تصدير PDF', 'Export PDF')}</button><button class="btn" id="bRec">${T('سجل المتدربين', 'Trainee records')}</button></div>`);
    this.on('#bRetry', 'click', () => { const s = this.app.scenarios.find(s => s.id === r.scenario); this.brief(s, true); });
    this.on('#bMenu', 'click', () => this.menu());
    this.on('#bRec', 'click', () => this.records());
    this.on('#bCopy', 'click', () => this.copy(reportText(r)));
    this.on('#bPdf', 'click', () => this.pdf(() => import('./pdf.js').then(m => m.exportResultPDF(r))));
  }
  // تصدير PDF مع إشعار؛ في الإطار المعزول (رابط المعاينة) قد يمنع المتصفح التنزيل
  async pdf(fn) { this.toast(T('جارٍ إنشاء ملف PDF…', 'Creating PDF…')); try { const b = await fn(); this.toast(T(`تم إنشاء PDF (${Math.round(b.size / 1024)} ك.ب) — راجع مجلد التنزيلات`, `PDF created (${Math.round(b.size / 1024)} KB) — check your downloads`), 'good', 3500); } catch (e) { this.toast(T('تعذر إنشاء PDF: ', 'Could not create PDF: ') + e.message, 'bad', 4000); } }
  copy(text) { (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject()).then(() => this.toast(T('تم النسخ', 'Copied'), 'good'), () => { const t = document.createElement('textarea'); t.value = text; document.body.append(t); t.select(); document.execCommand('copy'); t.remove(); this.toast(T('تم النسخ', 'Copied'), 'good'); }); }

  // ---------------- السجلات ----------------
  records() {
    this.mode = 'records'; const all = Records.all();
    const names = [...new Set(all.map(r => r.name))];
    const render = (who) => {
      const rows = all.filter(r => !who || r.name === who);
      $('#recBody').innerHTML = rows.map(r => `<tr><td>${esc(r.date)}</td><td>${esc(r.name)}</td><td>${esc(r.title)}</td><td><b style="color:${r.pass ? 'var(--ok)' : 'var(--bad)'}">${r.score}%</b></td><td>${fmtTime(r.time)}</td><td>${r.faults.length}</td><td>${esc(r.critical || '')}</td></tr>`).join('') || T('<tr><td colspan="7">لا توجد سجلات</td></tr>', '<tr><td colspan="7">No records</td></tr>');
      const p = rows.filter(r => r.pass).length; $('#recSum').textContent = rows.length ? `${T('عدد المحاولات', 'Attempts')} ${rows.length} ${T('— الناجحة', '— passed')} ${p} ${T('— متوسط الدرجة', '— average score')} ${Math.round(rows.reduce((s, r) => s + r.score, 0) / rows.length)}%` : '';
    };
    this.show(`<h1>${T('سجل المتدربين', 'Trainee records')}</h1><p class="sub">${T('تُحفظ السجلات محليًا في هذا الجهاز. صدّرها كملف CSV لفتحها في Excel.', 'Records are stored locally on this device. Export them as a CSV file to open in Excel.')}</p>
<div class="row"><select id="recWho" class="btn"><option value="">${T('كل المتدربين', 'All trainees')}</option>${names.map(n => `<option>${esc(n)}</option>`).join('')}</select>
<button class="btn" id="bPdfR">${T('تصدير PDF', 'Export PDF')}</button><button class="btn" id="bCsv">${T('تصدير CSV', 'Export CSV')}</button><button class="btn" id="bCsvC">${T('نسخ CSV', 'Copy CSV')}</button><button class="btn" id="bClr">${T('مسح السجل', 'Clear records')}</button><button class="btn p" id="bMenu">${T('رجوع', 'Back')}</button><span class="sub" id="recSum"></span></div>
<div style="overflow:auto;margin-top:12px"><table><thead><tr><th>${T('التاريخ', 'Date')}</th><th>${T('المتدرب', 'Trainee')}</th><th>${T('التمرين', 'Exercise')}</th><th>${T('الدرجة', 'Score')}</th><th>${T('الزمن', 'Time')}</th><th>${T('الأخطاء', 'Faults')}</th><th>${T('خطأ حرج', 'Critical fault')}</th></tr></thead><tbody id="recBody"></tbody></table></div>`);
    render('');
    $('#recWho').onchange = e => render(e.target.value);
    $('#bCsv').onclick = () => { const b = new Blob([Records.csv()], { type: 'text/csv;charset=utf-8' }), u = URL.createObjectURL(b), l = document.createElement('a'); l.href = u; l.download = 'boat-trainer-records.csv'; l.click(); setTimeout(() => URL.revokeObjectURL(u), 2000); };
    $('#bCsvC').onclick = () => this.copy(Records.csv());
    $('#bPdfR').onclick = () => { const who = $('#recWho').value; this.pdf(() => import('./pdf.js').then(m => m.exportRecordsPDF(all.filter(r => !who || r.name === who), who))); };
    $('#bClr').onclick = e => { const b = e.currentTarget; if (b.dataset.sure) { Records.clear(); this.records(); this.toast(T('تم مسح السجل', 'Records cleared')); } else { b.dataset.sure = 1; b.textContent = T('اضغط مجددًا للتأكيد — الحذف نهائي', 'Press again to confirm — deletion is permanent'); b.style.background = 'var(--bad)'; } };
    $('#bMenu').onclick = () => this.menu();
  }

  // ---------------- مرجع العلامات ----------------
  reference() {
    this.mode = 'ref';
    this.show(`<h1>${T('مرجع العلامات الملاحية — IALA المنطقة', 'Navigation marks reference — IALA Region')} ${S.region}</h1><p class="sub">${T('اتجاه الترقيم في هذا المحاكي: من البحر نحو الميناء. الأرقام الفردية للعلامات اليمنى والزوجية لليسرى.', 'Direction of buoyage in this simulator: from sea towards the harbour. Odd numbers for starboard marks, even numbers for port marks.')}</p>
<div class="ref">${MARK_TYPES.map(t => { const i = markInfo(t, S.region); return `<div class="m"><canvas width="120" height="180" data-t="${t}"></canvas><div><b>${esc(i.name)}</b>${T('اللون:', 'Colour:')} ${esc(i.colour)}<br>${T('الشكل:', 'Shape:')} ${esc(i.shape)}<br>${T('العلامة العلوية:', 'Topmark:')} ${esc(i.top)}<br>${T('الضوء:', 'Light:')} ${esc(i.light)}<br><span style="color:var(--cy)">${esc(i.pass)}</span></div></div>`; }).join('')}</div>
<h2>${T('أضواء السفن (قواعد منع التصادم COLREG)', 'Vessel lights (collision regulations, COLREG)')}</h2><ul class="list"><li>${T('أحمر = الجانب الأيسر (Port)، أخضر = الجانب الأيمن (Starboard)، كل منهما يغطي 112.5° من المقدمة.', 'Red = port side, green = starboard side, each covering 112.5° from ahead.')}</li><li>${T('ضوء الصاري الأبيض يغطي 225° أمامي، وضوء المؤخرة الأبيض 135° خلفي.', 'The white masthead light covers 225° ahead and the white stern light 135° astern.')}</li><li>${T('إذا رأيت الأحمر والأخضر معًا فالسفينة قادمة نحوك مباشرة: غيّر اتجاهك إلى اليمين.', 'If you see red and green together the vessel is coming straight at you: alter course to starboard.')}</li><li>${T('القارب الذي يرى الآخر على يمينه في التقاطع عليه إفساح الطريق.', 'In a crossing situation, the boat that has the other on its right must give way.')}</li></ul>
<div class="row" style="margin-top:14px"><button class="btn p" id="bMenu">${T('رجوع', 'Back')}</button></div>`);
    this.card.querySelectorAll('canvas[data-t]').forEach(c => drawMark(c.getContext("2d"), c.dataset.t, S.region, 120, 180));
    this.on('#bMenu', 'click', () => this.menu());
  }

  help() {
    this.mode = 'help';
    this.show(`<h1>${T('أدوات التحكم', 'Controls')}</h1><div class="cols"><div><h2>${T('لوحة المفاتيح (كمبيوتر / بروجكتر)', 'Keyboard (PC / projector)')}</h2><table>
<tr><td><kbd>W</kbd> <kbd>S</kbd> ${T('أو الأسهم', 'or the arrows')}</td><td>${T('ذراع التحكم: للأمام/للخلف. يتوقف عند الحياد؛ ارفع ثم اضغط مجددًا لتعشيق الاتجاه المعاكس.', 'Throttle lever: ahead / astern. It stops at neutral; release and press again to engage the opposite direction.')} <kbd>Shift</kbd> ${T('للحركة السريعة.', 'for fast movement.')}</td></tr>
<tr><td><kbd>A</kbd> <kbd>D</kbd></td><td>${T('عجلة القيادة (دورة ونصف لكل جهة).', 'Steering wheel (one and a half turns each way).')} <kbd>C</kbd> ${T('إعادة العجلة للمنتصف', 'Centre the wheel')}</td></tr>
<tr><td><kbd>Space</kbd></td><td>${T('الذراع إلى الحياد فورًا', 'Lever to neutral immediately')}</td></tr>
<tr><td><kbd>E</kbd> / <kbd>K</kbd> / <kbd>J</kbd></td><td>${T('تشغيل وإطفاء المحرك / حبل الإيقاف / سترة النجاة', 'Start/stop engine / kill cord / lifejacket')}</td></tr>
<tr><td><kbd>U</kbd> / <kbd>L</kbd> / <kbd>H</kbd></td><td>${T('فك الحبال / أضواء الملاحة / البوق', 'Release lines / navigation lights / horn')}</td></tr>
<tr><td><kbd>M</kbd></td><td>${T('زر رجل في الماء (MOB) في الملاح', 'Man overboard (MOB) button on the plotter')}</td></tr>
<tr><td><kbd>V</kbd> / <kbd>N</kbd></td><td>${T('الكاميرا: القيادة ← خلفية ← علوية / إظهار الخريطة', 'Camera: helm → chase → top / show chart')}</td></tr>
<tr><td>${T('سحب الفأرة', 'Mouse drag')}</td><td>${T('النظر حول القمرة (نقر مزدوج لإعادة النظر للأمام)', 'Look around the cockpit (double-click to look ahead again)')}</td></tr>
<tr><td><kbd>I</kbd> / <kbd>P</kbd> / <kbd>F</kbd></td><td>${T('لوحة المدرب / إيقاف مؤقت / ملء الشاشة', 'Instructor panel / pause / full screen')}</td></tr></table>
<h2>${T('يد تحكم أو عجلة قيادة USB', 'Gamepad or USB steering wheel')}</h2><p class="sub">${T('العصا اليسرى أو العجلة = الدفة، RT = أمام، LT = خلف، A تشغيل، B حبل الإيقاف، X أضواء، Y رجل في الماء، LB بوق، RB الكاميرا.', 'Left stick or wheel = steering, RT = ahead, LT = astern, A start, B kill cord, X lights, Y man overboard, LB horn, RB camera.')}</p></div>
<div><h2>${T('نظارة Meta Quest 3 / 3S', 'Meta Quest 3 / 3S headset')}</h2><table>
<tr><td>${T('زر القبضة (Grip)', 'Grip button')}</td><td>${T('أمسك عجلة القيادة وأدرها بيدك، أو أمسك ذراع التحكم وادفعه للأمام/الخلف (تهتز اليد عند سكتة الحياد).', 'Grab the steering wheel and turn it by hand, or grab the throttle lever and push it ahead/astern (the controller vibrates at the neutral detent).')}</td></tr>
<tr><td>${T('العصا اليسرى', 'Left stick')}</td><td>${T('الدفة (بديل)، والضغط عليها = إعادة التمركز عند الدفة', 'Steering (alternative); pressing it = recentre at the helm')}</td></tr>
<tr><td>${T('العصا اليمنى للأعلى/للأسفل', 'Right stick up/down')}</td><td>${T('الذراع (بديل) — يتوقف عند الحياد', 'Lever (alternative) — stops at neutral')}</td></tr>
<tr><td>${T('A / B (اليمنى)', 'A / B (right)')}</td><td>${T('المحرك / حبل الإيقاف', 'Engine / kill cord')}</td></tr>
<tr><td>${T('X / Y (اليسرى)', 'X / Y (left)')}</td><td>${T('الأضواء / إيقاف مؤقت (يفتح لوحة المتابعة والإعادة والخروج)', 'Lights / pause (resume, restart, exit)')}</td></tr>
<tr><td>${T('الزناد', 'Trigger')}</td><td>${T('الضغط على أزرار اللوحات بالليزر', 'Click panel buttons with the laser')}</td></tr>
<tr><td>${T('الضغط على العصا اليمنى', 'Pressing the right stick')}</td><td>${T('البوق', 'Horn')}</td></tr></table>
<p class="sub">${T('قف في منتصف الغرفة (4×5 م) قبل الدخول. الخط المتقطع على السطح يمثل حدود الغرفة. استخدم إعادة التمركز إذا تحركت عن موقع الدفة.', 'Stand in the middle of the room (4×5 m) before entering. The dashed line on the deck marks the room boundary. Recentre if you move away from the helm.')}</p></div></div>
<div class="row" style="margin-top:14px"><button class="btn p" id="bMenu">${T('رجوع', 'Back')}</button></div>`);
    this.on('#bMenu', 'click', () => this.menu());
  }

  pause(on) {
    if (on) { this.mode = 'pause'; this.app.setPaused(true); this.show(`<h1>${T('إيقاف مؤقت', 'Paused')}</h1><div class="row"><button class="btn p" id="bGo">${T('متابعة', 'Resume')}</button><button class="btn" id="bRestart">${T('إعادة التمرين', 'Restart')}</button><button class="btn" id="bBrief">${T('عرض المهمة', 'Show task')}</button><button class="btn" id="bEnd">${this.app.runner.active ? T('⏹ إنهاء التمرين وتقييمه', '⏹ End and assess') : T('⏹ إنهاء القيادة الحرة', '⏹ End free drive')}</button><button class="btn" id="bMenu">${T('القائمة', 'Menu')}</button><button class="btn vr hidden" id="bVR2">${T('🥽 متابعة داخل النظارة', '🥽 Continue in the headset')}</button></div>`);
      this.on('#bGo', 'click', () => this.resume()); this.on('#bRestart', 'click', () => this.restart()); this.on('#bMenu', 'click', () => this.menu()); this.on('#bBrief', 'click', () => this.app.runner.scn && this.brief(this.app.runner.scn, false)); this.on('#bEnd', 'click', () => this.endRun()); this.bindVR('#bVR2'); }
    else this.resume();
  }

  // ---------------- لوحة المدرّب ----------------
  buildGui() {
    const a = this.app, g = this.gui = new GUI({ title: T('لوحة المدرّب (I)', 'Instructor panel (I)') }); g.hide();
    const env = g.addFolder(T('البيئة', 'Environment'));
    const upd = () => { saveSettings(); a.applyEnv(); };
    env.add(S, 'windKn', 0, 35, 1).name(T('الريح (عقدة)', 'Wind (kn)')).onFinishChange(upd);
    env.add(S, 'windFrom', 0, 359, 1).name(T('الريح من (°)', 'Wind from (°)')).onFinishChange(upd);
    env.add(S, 'curKn', 0, 4, .1).name(T('التيار (عقدة)', 'Current (kn)')).onFinishChange(upd);
    env.add(S, 'curTo', 0, 359, 1).name(T('التيار نحو (°)', 'Current towards (°)')).onFinishChange(upd);
    env.add(S, 'sea', { [T('هادئ', 'Calm')]: 0, [T('خفيف', 'Slight')]: 1, [T('متوسط', 'Moderate')]: 2, [T('مضطرب', 'Rough')]: 3 }).name(T('حالة البحر', 'Sea state')).onChange(upd);
    env.add(S, 'fog', 0, 1, .05).name(T('الضباب', 'Fog')).onFinishChange(upd);
    env.add(S, 'tod', { [T('نهار', 'Day')]: 'day', [T('غروب', 'Dusk')]: 'dusk', [T('ليل', 'Night')]: 'night' }).name(T('الوقت', 'Time')).onChange(upd);
    const tr = g.addFolder(T('التدريب', 'Training'));
    tr.add(S, 'speedLimit', 3, 10, 1).name(T('حد السرعة', 'Speed limit')).onFinishChange(saveSettings);
    tr.add(S, 'passMark', 50, 100, 1).name(T('حد النجاح %', 'Pass mark %')).onFinishChange(saveSettings);
    const act = {
      end: () => a.runner.active && a.runner.finish(false, T('أنهاه المدرّب', 'Ended by the instructor')),
      reset: () => a.resetBoat(),
      fix: () => { const b = a.boat; b.u = b.v = b.r = 0; },
      stats: () => a.toggleStats(),
    };
    tr.add(act, 'end').name(T('إنهاء التمرين وتقييمه', 'End and assess the exercise'));
    tr.add(act, 'reset').name(T('إعادة الزورق لنقطة البداية', 'Return the boat to the start point'));
    tr.add(act, 'fix').name(T('إيقاف حركة الزورق', 'Stop the boat\'s motion'));
    const d = g.addFolder(T('العرض', 'Display'));
    d.add(S, 'comfort', 0, 1, .05).name(T('راحة الواقع الافتراضي', 'VR comfort')).onFinishChange(saveSettings);
    d.add(S, 'projector').name(T('وضع البروجكتر', 'Projector mode')).onChange(() => { saveSettings(); document.body.classList.toggle('proj', S.projector); a.onResize(); });
    d.add(S, 'projD', 1, 8, .1).name(T('بعد المتدرب (م)', 'Trainee distance (m)')).onFinishChange(() => { saveSettings(); a.onResize(); });
    d.add(act, 'stats').name(T('عداد الأداء FPS', 'Performance meter FPS'));
    d.close();
  }
  toggleGui() { this.gui._hidden ? this.gui.show() : this.gui.hide(); }

  // ---------------- التحديث في كل إطار ----------------
  update(dt) {
    const a = this.app, b = a.boat; this.t += dt;
    const xr = a.xr.active; document.body.classList.toggle('xr', xr);
    this.hud.classList.toggle('hidden', this.overlayOpen && !xr);
    // رسوم اختبار الأضواء
    if (this.mode === 'quiz' && this.qKind === 'light' && this.qCtx) drawLight(this.qCtx, this.qType, S.region, 260, 320, this.t);
    const sp = Math.hypot(b.u, b.v) * MS2KN;
    // عناصر لوحة العدادات (≈ 15 مرة في الثانية)
    this.hudT = (this.hudT || 0) + dt;
    if (this.hudT > .066) {
      this.hudT = 0; const E = this.el;
      E.spd.textContent = sp.toFixed(1); E.rpm.textContent = Math.round(b.rpm / 10) * 10; E.rpmB.style.width = (b.rpm / SPEC.maxRpm * 100) + '%';
      E.hdg.textContent = pad3(hdgDeg(b.psi)) + '°';
      const dep = a.harbor.depth(b.x, b.z); E.dep.textContent = dep < 0 ? '—' : dep.toFixed(1); E.dep.style.color = dep < 1.5 ? 'var(--bad)' : '';
      E.wnd.textContent = a.appWind.toFixed(0);
      const dy = a.dyn; if (dy) { E.g.textContent = dy.g.toFixed(1); E.g.style.color = dy.g > 2.5 ? 'var(--bad)' : dy.g > 1.6 ? 'var(--warn)' : ''; E.hull.textContent = Math.round(dy.hull) + '%'; E.hullChip.classList.toggle('on', dy.hull >= 60); }
      E.gear.forEach(g => g.classList.toggle('on', g.textContent === b.gear));
      E.rud.style.left = `calc(50% - 3px + ${(b.delta / SPEC.maxDelta) * 50}%)`;
      E.lvr.style.top = `calc(50% - 5px - ${b.lever * 38}px)`;
      const st = { lifejacket: b.lifejacket, killCord: b.killCord, engineOn: b.engineOn, navLights: b.navLights, free: !b.moored };
      E.chips.forEach(c => c.classList.toggle('on', !!st[c.dataset.k]));
      // شريط المهمة
      const r = a.runner, s = r.step;
      if (r.active && s) {
        E.ot.textContent = r.scn.title + (r.steps.length > 1 ? ` ${T('— الخطوة', '— step')} ${r.si + 1}/${r.steps.length}` : '');
        E.os.textContent = s.text || ''; E.ol.textContent = s.live || '';
        E.ou.innerHTML = s.list ? s.list.map((i, n) => `<li class="${i.done ? 'd' : n === s.cur ? 'c' : ''}">${esc(i.label)}</li>`).join('') : '';
        const rem = r.scn.timeLimit ? r.scn.timeLimit - r.A.t : null;
        E.otm.innerHTML = `${fmtTime(r.A.t)}<small>${rem != null ? T('متبقٍ ', 'Remaining ') + fmtTime(Math.max(0, rem)) : ''}</small><small style="color:${r.A.penalty ? 'var(--bad)' : 'var(--ok)'}">${r.A.penalty ? '−' + r.A.penalty : T('بلا أخطاء', 'No faults')}</small>`;
        // الأخطاء الجديدة
        if (r.A.faults.length > this.lastFault) { for (const f of r.A.faults.slice(this.lastFault)) { this.pushFeed(f.text, f.pts); if (f.pts >= 4) Snd.warn(); a.xr.pulseAll(.5, 120); } this.lastFault = r.A.faults.length; }
        if (r.A.notes.length > (this.lastNote || 0)) { for (const n of r.A.notes.slice(this.lastNote || 0)) this.pushFeed(n.text, 0, n.good); this.lastNote = r.A.notes.length; }
      } else {
        E.ot.textContent = a.free ? T('قيادة حرة', 'Free drive') : ''; E.os.textContent = a.free ? T('أبحر بحرية — القناة شمالًا، والعلامات الجهوية شرقها، ومنطقة التدريب في الشمال الغربي.', 'Sail freely — the channel lies north, the cardinal marks east of it, and the training area to the north-west.') : ''; E.ol.textContent = ''; E.ou.innerHTML = ''; E.otm.textContent = '';
      }
    }
    // الخرائط
    this.chartT += dt;
    if (this.chartT > .2) {
      this.chartT = 0;
      if (this.chartOn && !this.overlayOpen) drawChart(this.chartCtx, 600, 600, a, sp > 12 ? 450 : 220);
      this.drawConsole(sp);
      this.vrUpdate(sp);
    }
  }

  toggleChart() { this.chartOn = !this.chartOn; $('#chartBox').classList.toggle('hidden', !this.chartOn); }

  // شاشة الملاح على لوحة الزورق
  drawConsole(sp) {
    const a = this.app, b = a.boat, sc = a.bm.screen, x = sc.canvas.getContext('2d'), W = sc.canvas.width, H = sc.canvas.height;
    drawChart(x, H, H, a, sp > 12 ? 420 : 160, true);
    x.fillStyle = '#081420'; x.fillRect(H, 0, W - H, H);
    const rows = [['SOG', sp.toFixed(1) + ' kn'], ['HDG', pad3(hdgDeg(b.psi)) + '°'], ['DEPTH', (Math.max(0, a.harbor.depth(b.x, b.z))).toFixed(1) + ' m'], ['RPM', Math.round(b.rpm)], ['GEAR', b.gear]];
    x.textAlign = 'left'; rows.forEach(([k, v], i) => { x.fillStyle = '#7fb4c2'; x.font = '600 20px sans-serif'; x.fillText(k, H + 14, 36 + i * 74); x.fillStyle = '#fff'; x.font = '800 38px Consolas,monospace'; x.fillText(v, H + 14, 74 + i * 74); });
    if (a.mobMark) { x.fillStyle = (this.t % 1 < .5) ? '#ff2d2d' : '#7a0000'; x.fillRect(H, H - 40, W - H, 40); x.fillStyle = '#fff'; x.font = '800 24px sans-serif'; x.fillText('MOB ' + Math.hypot(a.mobMark.x - b.x, a.mobMark.z - b.z).toFixed(0) + ' m', H + 14, H - 12); }
    sc.tex.needsUpdate = true;
  }

  // ---------------- لوحات النظارة ----------------
  vrUpdate(sp) {
    const a = this.app; if (!a.xr.active) { this.vp.mesh.visible = this.vh.mesh.visible = this.vb.mesh.visible = false; return; }
    this.vrBanner();
    const open = this.overlayOpen;
    // عند فتح قائمة: توضع أمام نظر المتدرب أينما كان ينظر
    if (open && !this.vp.mesh.visible) { if (!this.vpMoved || !this.vp.mesh.parent) this.placeMenu(); this.vrDirty = true; }
    this.vp.mesh.visible = open; this.vh.mesh.visible = true; // الشاشة جزء من الداش وتبقى ظاهرة
    if (open && (this.vrDirty || this.vp.dirty || this.mode === 'quiz')) { this.vrDirty = this.vp.dirty = false; this.vrRender(); }
    if (this.vh.mesh.visible) {
      // شاشة معلومات القيادة في الداش (يمين الملاح): شريط علوي، السرعة والتعشيق يسارًا، المهمة يمينًا، والتنبيه أسفل
      const p = this.vh, r = a.runner, s = r.step, W = p.W, H = p.H, x = p.begin('rgba(4,12,18,1)');
      const run = r.active || a.free;
      x.fillStyle = 'rgba(60,231,212,.14)'; x.fillRect(0, 0, W, 96); x.fillStyle = '#3ce7d4'; x.fillRect(0, 94, W, 4);
      p.text(r.active ? r.scn.title : a.free ? T('قيادة حرة', 'Free drive') : T('الزورق جاهز', 'Boat ready'), W - 28, 50, 40, '#fff', 800);
      if (r.active) p.text(fmtTime(r.A.t) + (r.A.penalty ? '  −' + r.A.penalty : ''), 28, 50, 40, r.A.penalty ? '#ff6b6b' : '#2fd27a', 800, 'left');
      // عمود السرعة
      x.fillStyle = 'rgba(255,255,255,.06)'; rr(x, EN ? W - 344 : 16, 116, 328, 344, 20); x.fill();
      p.text(sp.toFixed(1), 180, 230, 130, '#fff', 800, 'center'); p.text(T('عقدة', 'knots'), 180, 318, 32, '#9fc3cc', 600, 'center');
      p.text(a.boat.gear, 180, 392, 46, '#ffb03c', 900, 'center'); p.text('\u200E' + Math.round(a.boat.rpm) + ' rpm', 180, 440, 28, '#ffcf8a', 600, 'center');
      // المهمة الحالية
      if (s) {
        if (r.steps.length > 1) p.text(`${T('الخطوة', 'Step')} ${r.si + 1} / ${r.steps.length}`, W - 28, 140, 28, '#3ce7d4', 700);
        const y = p.wrap(s.text || '', W - 28, 192, 680, 33);
        const live = s.live || (s.list && s.list[s.cur] ? '▸ ' + s.list[s.cur].label : '');
        if (live) p.wrap(live, W - 28, Math.max(y + 8, 370), 680, 32, '#ffd27a');
      } else p.wrap(run ? '' : T('اختر تمرينًا من القائمة لبدء التدريب.', 'Choose an exercise from the menu to start training.'), W - 28, 200, 680, 33);
      // آخر تنبيه، أو تلميح زر القائمة
      const tq = this.vToast;
      if (tq && this.t < tq.until) { x.fillStyle = tq.kind === 'bad' ? 'rgba(200,40,40,.95)' : tq.kind === 'good' ? 'rgba(30,140,90,.95)' : 'rgba(255,255,255,.2)'; rr(x, 16, 486, W - 32, 110, 18); x.fill(); p.wrap(tq.msg, W - 44, 526, W - 88, 34, '#fff'); }
      else p.text(T('☰ زر MENU على الداش (أو Y): إيقاف مؤقت، إعادة، خروج', '☰ Dash MENU button (or Y): pause, restart, exit'), W / 2, 540, 28, '#6f8f99', 600, 'center');
      x.fillStyle = 'rgba(255,255,255,.08)'; x.fillRect(0, H - 60, W, 60);
      p.text(`${T('الرياح', 'Wind')} \u200E${S.windKn} kn\u200F  •  ${T('التيار', 'Current')} \u200E${S.curKn} kn\u200F  •  IALA ${S.region}`, W / 2, H - 30, 26, '#9fc3cc', 600, 'center');
      p.end();
    }
  }
  // لوحة التعليمات في البحر: تظهر أثناء التمرين فوق مقدمة الزورق، وتعلن إتمام كل خطوة ونهاية التمرين
  vrBanner() {
    const a = this.app, r = a.runner, s = r.step, p = this.vb;
    if (r.active) this.vEnd = null; // تمرين جديد يلغي لافتة النهاية السابقة
    if (r.active && s) { if (this.vbSi != null && r.si > this.vbSi) { this.vStepOk = this.t + 2.5; a.xr.pulseAll(.4, 120); } this.vbSi = r.si; } else this.vbSi = null;
    const end = this.vEnd && this.t < this.vEnd.until, ok = this.vStepOk && this.t < this.vStepOk;
    const show = end || (r.active && s && !this.overlayOpen);
    p.mesh.visible = !!show; if (!show) { this.vbKey = ''; return; }
    const live = end ? '' : (s.live || (s.list && s.list[s.cur] ? '▸ ' + s.list[s.cur].label : ''));
    const key = end ? 'end' + this.vEnd.score : [r.si, ok ? 1 : 0, s.text, live].join('|');
    if (key === this.vbKey) return; this.vbKey = key;
    const W = p.W, H = p.H;
    if (end) {
      const e = this.vEnd, x = p.begin(e.pass ? 'rgba(14,96,62,.94)' : 'rgba(130,28,28,.94)');
      p.text('🏁 ' + T('انتهى التمرين', 'Exercise finished'), W / 2, 70, 58, '#fff', 900, 'center');
      p.text((e.pass ? T('ناجح', 'Passed') : T('غير مجتاز', 'Not passed')) + '  \u200E' + e.score + '%', W / 2, 160, 64, e.pass ? '#bfffdc' : '#ffd0d0', 900, 'center');
      p.text(T('النتيجة الكاملة في القائمة أمامك', 'Full results are on the menu in front of you'), W / 2, 260, 30, '#f2f2f2', 600, 'center');
      x.fillStyle = 'rgba(255,255,255,.25)'; x.fillRect(0, H - 10, W, 10); p.end(); return;
    }
    const x = p.begin('rgba(4,14,22,.86)');
    x.fillStyle = ok ? 'rgba(30,150,95,.95)' : 'rgba(60,231,212,.16)'; rr(x, 0, 0, W, 64, 28); x.fill(); x.fillRect(0, 32, W, 32);
    if (ok) p.text('✔ ' + T('أحسنت — الخطوة التالية', 'Well done — next step'), W / 2, 34, 30, '#fff', 800, 'center');
    else p.text(r.scn.icon + ' ' + r.scn.title + (r.steps.length > 1 ? `  •  ${T('الخطوة', 'Step')} ${r.si + 1}/${r.steps.length}` : ''), W - 30, 34, 26, '#3ce7d4', 700);
    const y = p.wrap(s.text || '', W - 30, 104, W - 60, 33, '#ffffff');
    if (live) p.wrap(live, W - 30, Math.max(y + 4, 250), W - 60, 30, '#ffd27a');
    p.end();
  }
  // القائمة أمام نظر المتدرب بالبعد والحجم المحفوظين
  placeMenu() { const m = this.vp.mesh; m.scale.setScalar(S.vrMenuScale); this.app.xr.placeInFront(m, S.vrMenuDist, -.08); }
  // العصا أثناء التأشير على القائمة: أعلى/أسفل = تقريب/إبعاد، يمين/يسار = تكبير/تصغير
  vrStick(sx, sy, dt) {
    const m = this.vp.mesh, hp = this.app.camera.position;
    if (Math.abs(sy) > .2) {
      const d = m.position.clone().sub(hp), len = d.length(), nl = clamp(len + sy * .9 * dt, .55, 3);
      m.position.copy(hp).addScaledVector(d.normalize(), nl); S.vrMenuDist = +nl.toFixed(2); this.vpMoved = true;
    }
    if (Math.abs(sx) > .2) { S.vrMenuScale = +clamp(S.vrMenuScale + sx * .6 * dt, .6, 1.6).toFixed(3); m.scale.setScalar(S.vrMenuScale); this.vrDirty = true; }
    clearTimeout(this.stickSave); this.stickSave = setTimeout(saveSettings, 600);
  }
  // شريط العنوان: مقبض السحب وأزرار الحجم والإحضار
  vrHeader(p) {
    const x = p.x, W = p.W, hov = p.hover === '_drag';
    x.fillStyle = hov ? 'rgba(60,231,212,.32)' : 'rgba(60,231,212,.16)'; rr(x, 0, 0, W, 80, 28); x.fill(); x.fillRect(0, 40, W, 40);
    x.fillStyle = '#3ce7d4'; x.fillRect(0, 78, W, 3);
    x.fillStyle = 'rgba(255,255,255,.7)'; const gx = W / 2 - 30; for (let i = 0; i < 6; i++) for (let j = 0; j < 2; j++) { x.beginPath(); x.arc(gx + i * 12, 33 + j * 14, 3.5, 0, 7); x.fill(); }
    p.text(T('✥ اسحب من هنا لتحريك القائمة', '✥ Drag here to move the menu'), W - 30, 41, 25, '#e8fffb', 700);
    p.button('vm:home', T('⌂ أمامي', '⌂ In front'), 20, 12, 150, 56, { size: 24 });
    p.button('vm:-', '−', 180, 12, 64, 56, { size: 34 }); p.button('vm:+', '+', 252, 12, 64, 56, { size: 34 });
    p.text('\u200E' + Math.round(S.vrMenuScale * 100) + '%', 330, 41, 22, '#9fc3cc', 600, 'left');
    p.oy = 80;
  }
  vrRender() {
    const p = this.vp, a = this.app; p.begin('rgba(8,20,30,.94)'); this.vrHeader(p);
    const W = p.W, R = W - 40;
    if (this.mode === 'menu' || this.mode === 'records' || this.mode === 'help' || this.mode === 'ref') {
      p.text(T('محاكي تدريب الزوارق السريعة', 'Fast Boat Training Simulator'), R, 50, 44, '#fff', 900);
      p.text(`${T('المتدرب:', 'Trainee:')} ${S.trainee || T('متدرب', 'Trainee')} — IALA ${S.region} — ${TOD_AR[S.tod]}`, R, 100, 26, '#9fc3cc', 600);
      const list = [...a.scenarios, { id: 'free', title: T('قيادة حرة', 'Free drive'), icon: '∞' }];
      // 11 زرًا في ستة صفوف تنتهي قبل سطر التلميح وأزرار الأسفل (لا تداخل)
      list.forEach((s, i) => { const col = i % 2, row = i / 2 | 0; p.button('s:' + s.id, `${s.icon}  ${s.title}`, col ? 40 : W / 2 + 10, 122 + row * 78, W / 2 - 50, 66, { size: 25 }); });
      p.text(T('الزناد: اختيار  •  القبضة: إمساك العجلة والذراع  •  زر Y: إيقاف مؤقت  •  ضغط العصا اليسرى: إعادة التمركز', 'Trigger: select  •  Grip: hold wheel/lever  •  Y: pause  •  Left stick press: recentre'), W / 2, 606, 21, '#9fc3cc', 600, 'center');
      p.button('tod', T('الوقت: ', 'Time: ') + TOD_AR[S.tod], 40, 645, 240, 60, { size: 24 }); p.button('sea', T('البحر: ', 'Sea: ') + SEAS[S.sea].name, 290, 645, 240, 60, { size: 24 });
      p.button('exit', T('خروج من النظارة', 'Exit headset'), 540, 645, 250, 60, { size: 24 });
      if (a.runner.active || a.free) p.button('resume', T('متابعة ▶', 'Resume ▶'), W - 340, 645, 300, 60, { primary: true, size: 26 });
    } else if (this.mode === 'pause') {
      const s = a.runner.active ? a.runner.scn : null, st = a.runner.step;
      p.text('⏸ ' + T('إيقاف مؤقت', 'Paused'), R, 55, 44, '#fff', 900);
      p.text(s ? s.icon + ' ' + s.title : T('قيادة حرة', 'Free drive'), R, 115, 30, '#3ce7d4', 800);
      if (st && st.text) p.wrap(st.text, R, 170, W - 80, 27, '#e8eef2');
      if (s) p.text(`${T('الزمن', 'Time')} ${fmtTime(a.runner.A.t)}   ${a.runner.A.penalty ? '−' + a.runner.A.penalty : T('بلا أخطاء', 'No faults')}`, R, 290, 26, a.runner.A.penalty ? '#ff8a8a' : '#2fd27a', 700);
      const bw = (W - 100) / 2;
      p.button('resume', T('▶ متابعة', '▶ Resume'), W - 40 - bw, 320, bw, 84, { primary: true, size: 32 });
      p.button('restart', T('↺ إعادة التمرين من البداية', '↺ Restart from the beginning'), 40, 320, bw, 84, { size: 28 });
      p.button('end', s ? T('⏹ إنهاء التمرين وتقييمه', '⏹ End and assess') : T('⏹ إنهاء القيادة الحرة', '⏹ End free drive'), W - 40 - bw, 418, bw, 78, { size: 28 });
      if (s) p.button('task', T('عرض المهمة', 'Show task'), 40, 418, bw, 78, { size: 28 });
      p.button('menu', T('☰ القائمة الرئيسية', '☰ Main menu'), W - 40 - bw, 510, bw, 78, { size: 28 });
      p.button('recenter', T('إعادة التمركز عند الدفة', 'Recentre at the helm'), 40, 510, bw, 78, { size: 26 });
      p.button('exit', T('خروج من النظارة', 'Exit headset'), 40, 602, bw, 78, { size: 28 });
    } else if (this.mode === 'brief') {
      const s = this.briefScn || a.runner.scn;
      p.text(s ? s.icon + ' ' + s.title : T('إيقاف مؤقت', 'Paused'), R, 55, 40, '#fff', 900);
      if (s) { let y = p.wrap(s.brief, R, 130, W - 80, 30); p.wrap(T('المهارات: ', 'Skills: ') + s.skills.join(' • '), R, y + 10, W - 80, 25, '#3ce7d4'); }
      const run = !this.briefFromMenu && a.runner.active;
      p.button('go', run ? T('متابعة', 'Resume') : T('ابدأ التمرين', 'Start exercise'), W - 340, 620, 300, 70, { primary: true });
      if (run) p.button('quit', T('إنهاء والعودة للقائمة', 'End and return to menu'), 40, 620, 360, 70, { size: 26 });
      else p.button('menu', T('رجوع للقائمة', 'Back to menu'), 40, 620, 260, 70);
    } else if (this.mode === 'quiz' && this.qStep && !this.qStep.finished) {
      const st = this.qStep, q = st.qs[st.i], an = st.answered;
      p.text(`${T('السؤال', 'Question')} ${st.i + 1}/${st.qs.length}`, R, 40, 26, '#9fc3cc', 600);
      let x0 = 40;
      if (q.kind !== 'text') { const c = document.createElement('canvas'); c.width = 200; c.height = 250; const cx = c.getContext('2d'); q.kind === 'mark' ? drawMark(cx, q.type, S.region, 200, 250) : drawLight(cx, q.type, S.region, 200, 250, this.t); p.x.drawImage(c, EN ? W - 240 : 40, 80 + p.oy); x0 = 260; }
      const y = p.wrap(q.q, R, 100, W - x0 - 60, 32);
      q.options.forEach((o, i) => { const ok = an && o === q.a, no = an && o === an.opt && !an.ok; p.button('q:' + i, o, x0, Math.max(y, 340) + i * 88 - 120 + 60, W - x0 - 40, 76, { size: 24, on: ok, primary: no }); });
      p.button('qend', T('إنهاء الاختبار', 'End quiz'), 40, 652, 260, 60, { size: 24 });
    } else if (this.mode === 'results' && this.lastResult) {
      const r = this.lastResult;
      p.text(r.title, R, 50, 36, '#fff', 900);
      p.text(r.score + '%', 60, 140, 110, r.pass ? '#2fd27a' : '#ff5a5a', 900, 'left');
      p.text(r.pass ? T('ناجح', 'Passed') : T('غير مجتاز', 'Not passed'), R, 120, 44, r.pass ? '#2fd27a' : '#ff5a5a', 900);
      if (r.critical) p.text(T('خطأ حرج: ', 'Critical fault: ') + r.critical, R, 175, 24, '#ff7070', 700);
      r.faults.slice(0, 8).forEach((f, i) => p.text(`• ${f.text}${f.pts ? '  (−' + f.pts + ')' : ''}`, R, 230 + i * 44, 24, '#e8eef2', 500));
      p.button('retry', T('إعادة التمرين', 'Retry exercise'), W - 340, 620, 300, 70, { primary: true }); p.button('menu', T('القائمة', 'Menu'), 40, 620, 260, 70);
      p.button('exit', T('خروج من النظارة', 'Exit headset'), 320, 620, 260, 70, { size: 26 });
    }
    p.area('_drag', 0, 0, W, 80); // بعد كل الأزرار: الشريط كله مقبض ما عدا أزراره
    p.end();
  }
  vrClick(id) {
    const a = this.app; Snd.click();
    if (id.startsWith('s:')) { const k = id.slice(2); if (k === 'free') a.startFree(); else this.brief(a.scenarios.find(s => s.id === k), true); }
    else if (id.startsWith('q:')) { const q = this.qStep.qs[this.qStep.i]; this.qStep.answer(a.runner.ctx, q.options[+id.slice(2)]); }
    // «ابدأ التمرين» من إحاطة اختيرت من القائمة يبدأ التمرين المختار دائمًا، وينهي أي تمرين قديم ما زال يعمل في الخلفية
    else if (id === 'go') { const st = this.mode === 'brief' && this.briefFromMenu && this.briefScn; this.resume(); if (st) { if (a.runner.active) a.runner.abort(); a.runner.start(this.briefScn); } }
    else if (id === 'end') this.endRun();
    else if (id === 'quit') { a.runner.abort(); this.menu(); }
    else if (id === 'qend') { if (a.runner.active) a.runner.finish(false, T('إنهاء الاختبار قبل اكتماله', 'Quiz ended before completion')); }
    else if (id === 'sea') { S.sea = (S.sea + 1) % SEAS.length; saveSettings(); a.applyEnv(); }
    else if (id === 'resume') this.resume();
    else if (id === 'pause') this.pause(true);
    else if (id === 'restart') this.restart();
    else if (id === 'task') { if (a.runner.scn) this.brief(a.runner.scn, false); }
    else if (id === 'recenter') { a.xr.recenter(); this.resume(); }
    else if (id === 'menu') { if (this.mode === 'brief' && !a.runner.active) a.runner.abort(); this.menu(); }
    else if (id === 'retry') this.brief(a.scenarios.find(s => s.id === this.lastResult.scenario), true);
    else if (id === 'tod') { S.tod = { day: 'dusk', dusk: 'night', night: 'day' }[S.tod]; saveSettings(); a.applyEnv(); }
    else if (id === 'exit') a.xr.exit();
    else if (id === 'vm:home') { this.vpMoved = false; this.placeMenu(); }
    else if (id === 'vm:+' || id === 'vm:-') { S.vrMenuScale = +clamp(S.vrMenuScale + (id === 'vm:+' ? .1 : -.1), .6, 1.6).toFixed(2); this.vp.mesh.scale.setScalar(S.vrMenuScale); saveSettings(); }
    this.vrDirty = true;
  }
  // ---------------- الفحص الذاتي ----------------
  async selfTest() {
    if (this.testing) return; this.testing = true; Snd.init();
    const ov = document.createElement('div'); ov.className = 'ov'; ov.style.zIndex = 40;
    ov.innerHTML = `<div class="card panel"><h1>${T('الفحص الذاتي للنظام', 'System self-test')}</h1><p class="sub">${T('يشغّل المحاكي كل وظائفه آليًا: المكتبات، المدخلات، الفيزياء، الصدمات، كل التمارين بسائق آلي، الواجهات، وجلسة واقع افتراضي على نظارة Quest 3 محاكاة. يستغرق دقيقة إلى ثلاث دقائق.', 'The simulator runs all its functions automatically: libraries, inputs, physics, impacts, every exercise with an autopilot, interfaces, and a VR session on an emulated Quest 3 headset. Takes one to three minutes.')}</p><p id="tProg" style="font-size:1.2em">${T('جارٍ التحضير…', 'Preparing…')}</p></div>`;
    document.body.append(ov);
    const voice = S.voice; let ls = null; try { ls = localStorage.getItem('mbt.settings'); } catch (e) { /* */ } S.voice = false;
    let res = [];
    try { const { runSelfTest } = await import('../selftest.js'); res = await runSelfTest(this.app, { onProgress: (n, name) => { $('#tProg', ov).textContent = `${n} — ${name}`; } }); }
    catch (e) { res.push({ group: T('عام', 'General'), name: T('تشغيل الفحص', 'Running the test'), ok: false, info: e.message }); }
    S.voice = voice; try { if (ls == null) localStorage.removeItem('mbt.settings'); else localStorage.setItem('mbt.settings', ls); } catch (e) { /* */ } this.testing = false; this.app.setPaused(true);
    const pass = res.filter(r => r.ok).length, groups = [...new Set(res.map(r => r.group))];
    this.lastTest = res;
    ov.querySelector('.card').innerHTML = `<h1>${T('نتيجة الفحص الذاتي:', 'Self-test result:')} <span style="color:${pass === res.length ? 'var(--ok)' : 'var(--bad)'}">${pass} / ${res.length}</span></h1>
<p class="sub">${pass === res.length ? T('كل الوظائف تعمل.', 'All functions work.') : T('بعض الوظائف فشلت — التفاصيل أدناه.', 'Some functions failed — details below.')} ${new Date().toLocaleString(LANG)}</p>
${groups.map(g => `<h2>${esc(g)}</h2><table>${res.filter(r => r.group === g).map(r => `<tr><td style="width:28px;color:${r.ok ? 'var(--ok)' : 'var(--bad)'};font-weight:900">${r.ok ? '✔' : '✘'}</td><td>${esc(r.name)}</td><td class="sub" style="margin:0">${esc(r.info)}</td></tr>`).join('')}</table>`).join('')}
<div class="row" style="margin-top:14px"><button class="btn p" id="tClose">${T('إغلاق', 'Close')}</button><button class="btn" id="tCopy">${T('نسخ التقرير', 'Copy report')}</button></div>`;
    ov.querySelector('#tClose').onclick = () => { ov.remove(); this.menu(); };
    ov.querySelector('#tCopy').onclick = () => this.copy(res.map(r => `${r.ok ? '✔' : '✘'} [${r.group}] ${r.name} ${r.info}`).join('\n'));
    window.__selftest = res;
  }
  resetFeed() { this.lastFault = 0; this.lastNote = 0; this.feed.innerHTML = ''; }
}
