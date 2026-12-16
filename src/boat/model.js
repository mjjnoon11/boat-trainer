// نموذج زورق تدريب مطاطي صلب (RIB) طول 6.5 م: بدن V عميق، أنابيب، كونسول توجيه،
// عجلة قيادة، ذراع وقود/تعشيق أحادي، شاشة ملاحة، محرك خارجي يدور مع التوجيه، أضواء ملاحة.
// المحاور المحلية: الأمام = ‎-z، الميمنة = ‎+x، الأعلى = ‎+y. سطح الماء الساكن عند y = 0.
import * as THREE from 'three';

export const BOAT_DIM = { L: 6.5, B: 2.5, deckY: .32, helm: new THREE.Vector3(0, .32, 1.05) };

export function buildBoat() {
  const g = new THREE.Group(), body = new THREE.Group(); g.add(body);
  const M = (c, o = {}) => new THREE.MeshStandardMaterial(Object.assign({ color: c, roughness: .5, metalness: .05 }, o));
  const add = (geo, m, x = 0, y = 0, z = 0, parent = body) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = true; o.receiveShadow = true; parent.add(o); return o; };

  // البدن (ألياف زجاجية بيضاء) بمقطع V
  const plan = [[-1.12, 3.25], [1.12, 3.25], [1.22, 1.2], [1.18, -.6], [.95, -2.1], [.5, -2.95], [0, -3.3], [-.5, -2.95], [-.95, -2.1], [-1.18, -.6], [-1.22, 1.2]];
  const sh = new THREE.Shape(); sh.moveTo(plan[0][0], plan[0][1]); plan.slice(1).forEach(p => sh.lineTo(p[0], p[1])); sh.closePath();
  const hg = new THREE.ExtrudeGeometry(sh, { depth: .85, bevelEnabled: false });
  hg.rotateX(Math.PI / 2);
  { const p = hg.attributes.position;
    for (let i = 0; i < p.count; i++) { const y = p.getY(i), z = p.getZ(i); if (y < -.4) p.setX(i, p.getX(i) * .12); if (z < -1.5) p.setY(i, y + (-z - 1.5) * (y < -.4 ? .32 : .12)); }
    hg.computeVertexNormals(); }
  add(hg, M('#f4f4f1', { roughness: .35 }), 0, .32, 0);
  add(new THREE.BoxGeometry(2.2, .05, .02), M('#c84a1c'), 0, -.05, 3.26); // خط مائي
  // الأنابيب المطاطية
  const tp = [[-1.25, 3.2], [-1.38, 1.6], [-1.36, -.4], [-1.15, -2.0], [-.65, -3.05], [0, -3.38], [.65, -3.05], [1.15, -2.0], [1.36, -.4], [1.38, 1.6], [1.25, 3.2]];
  const tc = new THREE.CatmullRomCurve3(tp.map(([x, z]) => new THREE.Vector3(x, .52 + Math.max(0, -z - 1.6) * .12, z)));
  add(new THREE.TubeGeometry(tc, 90, .27, 16, false), M('#2b3036', { roughness: .8 }));
  add(new THREE.TubeGeometry(tc, 90, .05, 6, false), M('#ff6a13'), 0, .14, 0).scale.set(1.02, 1, 1.01);
  for (const s of [-1, 1]) add(new THREE.SphereGeometry(.27, 16, 12), M('#2b3036', { roughness: .8 }), 1.25 * s, .52, 3.2);
  // السطح
  const dsh = new THREE.Shape(); const ins = plan.map(([x, z]) => [x * .86, z * .9 + .2]); dsh.moveTo(ins[0][0], ins[0][1]); ins.slice(1).forEach(p => dsh.lineTo(p[0], p[1]));
  const dg = new THREE.ShapeGeometry(dsh); dg.rotateX(Math.PI / 2);
  const deck = add(dg, M('#8e959c', { roughness: .95, side: THREE.DoubleSide }), 0, .33, 0);
  deck.castShadow = false;
  // الكونسول
  const console_ = new THREE.Group(); console_.position.set(0, .32, .15); body.add(console_);
  add(new THREE.BoxGeometry(.95, .95, .75), M('#eeeeea', { roughness: .35 }), 0, .475, 0, console_);
  const dash = add(new THREE.BoxGeometry(.95, .06, .62), M('#20252b', { roughness: .6 }), 0, 1.0, .05, console_); dash.rotation.x = .42;
  // الزجاج الأمامي منخفض كما في زوارق RIB: حافته العليا ≈ 1.30 م فوق السطح، أي تحت خط نظر المتدرب الواقف
  // (عين ≈ 1.6 م) فيرى البحر فوقه مباشرة؛ الإطار داكن رفيع حتى لا يظهر كشريط فاتح في مجال الرؤية.
  const ws = add(new THREE.BoxGeometry(1.0, .3, .015), M('#9fc2cc', { transparent: true, opacity: .16, roughness: .05, metalness: .2, depthWrite: false }), 0, 1.15, -.27, console_); ws.rotation.x = -.45; ws.castShadow = false;
  add(new THREE.BoxGeometry(1.02, .014, .014), M('#2a2f35', { metalness: .6, roughness: .4 }), 0, 1.29, -.33, console_);
  // حاجز ممسك فوق الكونسول وعمود الضوء الكلّي
  add(new THREE.CylinderGeometry(.025, .025, 2.0, 8), M('#c8ccd0', { metalness: .85, roughness: .25 }), 0, 1.3, 3.0);
  // شاشة الملاحة (Chartplotter)
  const scr = document.createElement('canvas'); scr.width = 640; scr.height = 400;
  const scrTex = new THREE.CanvasTexture(scr); scrTex.colorSpace = THREE.SRGBColorSpace;
  // شاشتا الداش جنبًا إلى جنب فوق العجلة وتحت حافة الزجاج: الملاح (GPS) يسارًا، ومعلومات القيادة يمينًا.
  // من عين المتدرب الواقف (1.6 م) تقعان بين 21° و33° تحت الأفق، والعجلة تبدأ من 37°، فلا تحجبهما.
  const SCR = { y: 1.165, z: .05, tilt: -.35, w: .4, h: .25, x: .215 };
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(SCR.w, SCR.h), new THREE.MeshBasicMaterial({ map: scrTex, toneMapped: false }));
  screen.position.set(-SCR.x, SCR.y, SCR.z); screen.rotation.x = SCR.tilt; console_.add(screen);
  // حاضنة الشاشتين (إطار داكن ومظلة صغيرة تقلل الانعكاس)
  { const pod = add(new THREE.BoxGeometry(SCR.x * 2 + SCR.w + .05, SCR.h + .04, .04), M('#111418', { roughness: .5 }), 0, SCR.y, SCR.z - .025, console_); pod.rotation.x = SCR.tilt; pod.castShadow = false;
    const hood = add(new THREE.BoxGeometry(SCR.x * 2 + SCR.w + .05, .012, .07), M('#111418', { roughness: .6 }), 0, SCR.y + SCR.h / 2 * Math.cos(SCR.tilt) + .006, SCR.z + .02, console_); hood.rotation.x = SCR.tilt;
    add(new THREE.BoxGeometry(.5, .06, .06), M('#111418'), 0, SCR.y - SCR.h / 2 - .02, SCR.z - .01, console_); }
  // عجلة القيادة
  const wheelPivot = new THREE.Group(); wheelPivot.position.set(.0, 1.0, .4); wheelPivot.rotation.x = -.62; console_.add(wheelPivot);
  const wheel = new THREE.Group(); wheelPivot.add(wheel); wheel.position.z = .03;
  const wm = M('#15181c', { roughness: .45 });
  add(new THREE.TorusGeometry(.18, .022, 10, 40), wm, 0, 0, 0, wheel);
  for (let i = 0; i < 3; i++) { const s = add(new THREE.BoxGeometry(.018, .18, .012), M('#9aa1a8', { metalness: .8, roughness: .3 }), 0, 0, 0, wheel); s.rotation.z = i * 2.094; s.position.set(Math.sin(i * 2.094) * .09, -Math.cos(i * 2.094) * .09, 0); s.rotation.z = -i * 2.094; }
  add(new THREE.CylinderGeometry(.035, .035, .04, 16), M('#9aa1a8', { metalness: .8 }), 0, 0, 0, wheel).rotation.x = Math.PI / 2;
  add(new THREE.SphereGeometry(.03, 10, 8), M('#ff6a13'), 0, .18, .01, wheel); // مؤشر أعلى العجلة
  // ذراع التحكم (Binnacle) على جانب الميمنة
  const lvBase = add(new THREE.BoxGeometry(.14, .12, .2), M('#1a1d21'), .34, 1.02, .22, console_);
  const lever = new THREE.Group(); lever.position.set(.34, 1.08, .22); console_.add(lever);
  add(new THREE.CylinderGeometry(.014, .014, .26, 8), M('#b9bec4', { metalness: .85, roughness: .25 }), 0, .13, 0, lever);
  add(new THREE.BoxGeometry(.11, .045, .05), M('#16191c'), 0, .27, 0, lever);
  // حبل الإيقاف الطارئ (Kill cord)
  const killMat = M('#e0201c', { emissive: '#000000' });
  const kill = add(new THREE.TorusGeometry(.035, .01, 8, 16), killMat, .2, .99, .38, console_);
  // ---- أدوات التحكم التي تلمسها يد المتدرب داخل النظارة (وتعمل أيضًا بالأزرار ولوحة المفاتيح) ----
  // لوحة مفاتيح على الوجه الخلفي للكونسول يسار العجلة: تشغيل/إيقاف المحرك، MOB، أضواء الملاحة، البوق
  const touch = [];
  const label = (txt, col) => { const c = document.createElement('canvas'); c.width = 128; c.height = 40; const x = c.getContext('2d'); x.fillStyle = col || '#d9e2e8'; x.font = '700 22px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(txt, 64, 21); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return new THREE.Mesh(new THREE.PlaneGeometry(.085, .027), new THREE.MeshBasicMaterial({ map: t, transparent: true })); };
  add(new THREE.BoxGeometry(.27, .26, .012), M('#1b1f24', { roughness: .7 }), -.335, .8, .381, console_).castShadow = false;
  const pushBtn = (id, x, y, col, txt, kind) => {
    const g2 = new THREE.Group(); g2.position.set(x, y, .388); console_.add(g2);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(.03, .006, 8, 24), M('#aab2b9', { metalness: .85, roughness: .25 })); g2.add(ring);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(.025, .025, .016, 24), M(col, { roughness: .35, emissive: col, emissiveIntensity: .15 }));
    cap.rotation.x = Math.PI / 2; cap.position.z = .006; g2.add(cap);
    const lb = label(txt); lb.position.set(0, -.048, .001); g2.add(lb);
    touch.push({ id, obj: g2, cap, r: .045, kind }); return g2;
  };
  pushBtn('engine', -.4, .87, '#20b35a', 'ENGINE', 'press');
  pushBtn('mob', -.27, .87, '#e0201c', 'MOB', 'press');
  pushBtn('horn', -.27, .745, '#c9ced3', 'HORN', 'hold');
  // مفتاح الأضواء: ذراع صغير يقلب للأعلى/الأسفل مع مؤشر ضوئي
  { const g2 = new THREE.Group(); g2.position.set(-.4, .745, .388); console_.add(g2);
    add(new THREE.BoxGeometry(.05, .05, .008), M('#3a4048'), 0, 0, 0, g2);
    const tog = add(new THREE.BoxGeometry(.012, .034, .012), M('#d0d4d8', { metalness: .7, roughness: .3 }), 0, 0, .012, g2); tog.geometry.translate(0, .014, 0);
    const led = new THREE.Mesh(new THREE.SphereGeometry(.006, 8, 6), new THREE.MeshBasicMaterial({ color: '#333' })); led.position.set(.019, .019, .006); g2.add(led);
    const lb = label('NAV LIGHTS'); lb.position.set(0, -.048, .001); g2.add(lb);
    touch.push({ id: 'lights', obj: g2, cap: tog, led, r: .045, kind: 'toggle' }); }
  // زر القائمة على سطح الداش يسار شاشة الملاح (أيقونة ☰ بحلقة مضيئة): يُضغط بالإصبع فيفتح لوحة الإيقاف المؤقت
  { const g2 = new THREE.Group(); g2.position.set(-.385, .034, .2); g2.rotation.x = -Math.PI / 2; dash.add(g2);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(.036, .007, 8, 28), new THREE.MeshBasicMaterial({ color: '#3ce7d4' })); g2.add(ring);
    const ic = document.createElement('canvas'); ic.width = ic.height = 128; const ix = ic.getContext('2d');
    ix.fillStyle = '#0d2a33'; ix.beginPath(); ix.arc(64, 64, 64, 0, 7); ix.fill(); ix.fillStyle = '#fff';
    for (const y of [40, 60, 80]) ix.fillRect(34, y - 5, 60, 10); ix.font = '700 18px sans-serif'; ix.textAlign = 'center'; ix.fillText('MENU', 64, 112);
    const it = new THREE.CanvasTexture(ic); it.colorSpace = THREE.SRGBColorSpace;
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(.031, .031, .014, 28), [M('#0d2a33'), new THREE.MeshBasicMaterial({ map: it }), M('#0d2a33')]);
    cap.rotation.x = Math.PI / 2; cap.position.z = .006; g2.add(cap);
    touch.push({ id: 'menu', obj: g2, cap, ring, r: .05, kind: 'press' }); }
  // شاشة معلومات القيادة: يمين الملاح في الحاضنة نفسها (تُرسم عليها لوحة النظارة vh)
  const dashDisplay = { pos: new THREE.Vector3(SCR.x, SCR.y, SCR.z + .001), rotX: SCR.tilt, w: SCR.w, h: SCR.h };

  // سترة النجاة معلّقة على خطّاف يسار الكونسول، وجهها نحو السائق (تختفي عند ارتدائها)
  add(new THREE.CylinderGeometry(.008, .008, .2, 6), M('#9aa1a8', { metalness: .8, roughness: .3 }), -.56, .9, .42, console_).rotation.z = Math.PI / 2;
  const vest = new THREE.Group(); vest.position.set(-.66, .66, .43); console_.add(vest);
  { const vm = M('#ff7a10', { roughness: .75 }), sm = M('#e9eef0', { roughness: .3, metalness: .4 }), bm2 = M('#1d232a', { roughness: .8 });
    add(new THREE.BoxGeometry(.13, .4, .07), vm, -.075, 0, 0, vest); add(new THREE.BoxGeometry(.13, .4, .07), vm, .075, 0, 0, vest); // نصفا السترة
    add(new THREE.BoxGeometry(.31, .025, .075), sm, 0, .08, 0, vest); add(new THREE.BoxGeometry(.31, .025, .075), sm, 0, -.06, 0, vest); // أشرطة عاكسة
    add(new THREE.BoxGeometry(.3, .03, .078), bm2, 0, -.15, 0, vest); // حزام
    add(new THREE.TorusGeometry(.05, .012, 6, 20, Math.PI), vm, 0, .2, 0, vest); } // ياقة
  touch.push({ id: 'lifejacket', obj: vest, r: .16, kind: 'press', grab: true });
  // حبل الإيقاف (موجود بالأعلى) يُلمس لتوصيله/فصله
  touch.push({ id: 'kill', obj: kill, r: .05, kind: 'press' });
  // مربط حبل الرسو على الأنبوب الأيمن بجوار الدفة: لمسه يفك الحبال (يظهر فقط والزورق مربوط)
  const cleat = new THREE.Group(); cleat.position.set(1.12, .8, .95); body.add(cleat);
  { const cm = M('#c8ccd0', { metalness: .85, roughness: .25 }); add(new THREE.BoxGeometry(.04, .025, .16), cm, 0, 0, 0, cleat);
    const rope = add(new THREE.TorusGeometry(.045, .012, 8, 20), M('#e8d9b0', { roughness: .9 }), 0, .02, 0, cleat); rope.rotation.x = Math.PI / 2;
    add(new THREE.CylinderGeometry(.012, .012, .5, 6), M('#e8d9b0', { roughness: .9 }), .2, .0, 0, cleat).rotation.z = Math.PI / 2.3; }
  touch.push({ id: 'unmoor', obj: cleat, r: .1, kind: 'press', grab: true });

  // مقعد/مسند خلفي
  add(new THREE.BoxGeometry(1.0, .55, .55), M('#e8e8e4'), 0, .6, 1.75);
  add(new THREE.BoxGeometry(1.0, .12, .58), M('#2c3238', { roughness: .9 }), 0, .93, 1.75);
  add(new THREE.BoxGeometry(1.0, .5, .1), M('#2c3238', { roughness: .9 }), 0, 1.25, 2.0);
  // مقعد أمامي
  add(new THREE.BoxGeometry(.9, .45, .7), M('#e8e8e4'), 0, .55, -1.35);
  add(new THREE.BoxGeometry(.9, .1, .72), M('#2c3238', { roughness: .9 }), 0, .82, -1.35);
  // المحرك الخارجي
  const engine = new THREE.Group(); engine.position.set(0, .35, 3.35); body.add(engine);
  add(new THREE.BoxGeometry(.18, .5, .25), M('#2a2d31'), 0, 0, -.1, body).position.set(0, .3, 3.3);
  add(new THREE.BoxGeometry(.52, .62, .78), M('#1c1f23', { roughness: .35, metalness: .2 }), 0, .45, .3, engine);
  add(new THREE.BoxGeometry(.53, .06, .79), M('#f4f4f2'), 0, .38, .3, engine);
  add(new THREE.BoxGeometry(.16, 1.05, .32), M('#2a2d31'), 0, -.35, .35, engine);
  add(new THREE.BoxGeometry(.4, .04, .5), M('#2a2d31'), 0, -.62, .35, engine);
  const prop = new THREE.Group(); prop.position.set(0, -.78, .58); engine.add(prop);
  for (let i = 0; i < 3; i++) { const b = add(new THREE.BoxGeometry(.04, .2, .06), M('#9aa1a8', { metalness: .9, roughness: .3 }), 0, .1, 0, prop); b.geometry.translate(0, 0, 0); b.rotation.z = i * 2.094; b.position.set(Math.sin(i * 2.094) * .1, Math.cos(i * 2.094) * .1, 0); }
  // أضواء الملاحة: يسار أحمر، يمين أخضر، ضوء أبيض كلي الاتجاهات
  const navMat = c => new THREE.MeshBasicMaterial({ color: c });
  const navOff = '#333';
  const navPort = add(new THREE.SphereGeometry(.035, 8, 6), navMat(navOff), -.49, .92, -.18, console_);
  const navStbd = add(new THREE.SphereGeometry(.035, 8, 6), navMat(navOff), .49, .92, -.18, console_);
  const navMast = add(new THREE.SphereGeometry(.05, 8, 6), navMat(navOff), 0, 2.33, 3.0);
  // حجاب مياه (يمنع ظهور الماء داخل البدن)
  const mask = new THREE.Mesh(new THREE.BoxGeometry(2.1, 1.2, 6.0), new THREE.MeshBasicMaterial({ colorWrite: false }));
  mask.position.set(0, -.28, .1); mask.renderOrder = -1; body.add(mask);
  // شخصية المتدرب (تظهر في الكاميرات الخارجية فقط)
  const avatar = new THREE.Group(); avatar.position.set(0, .32, 1.05); body.add(avatar);
  const vestMat = M('#2d3440');
  add(new THREE.CapsuleGeometry(.2, .55, 4, 10), vestMat, 0, 1.15, 0, avatar);
  add(new THREE.SphereGeometry(.13, 14, 10), M('#c99a7a'), 0, 1.68, 0, avatar);
  add(new THREE.CylinderGeometry(.08, .07, .75, 8), M('#26303b'), -.1, .4, 0, avatar);
  add(new THREE.CylinderGeometry(.08, .07, .75, 8), M('#26303b'), .1, .4, 0, avatar);

  return { group: g, body, wheel, lever, engine, prop, screen: { canvas: scr, tex: scrTex, mesh: screen }, killMat, kill, nav: { port: navPort, stbd: navStbd, mast: navMast }, avatar, vestMat, console: console_, wheelPivot, touch, vest, cleat, dashDisplay };
}
