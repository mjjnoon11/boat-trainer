// تأثير الصدمات وحساسية الأجسام:
// 1) الصدمات: ارتجاج القمرة واهتزاز الكاميرا وومضة حمراء، وضرر تراكمي في البدن يزيد المقاومة،
//    وتسرّب مياه إذا تجاوز الضرر حدًا.
// 2) الارتطام بالأمواج (Slamming) في البحر المتوسط والمضطرب: يُقاس تسارع المقدمة الرأسي (G).
// 3) أجسام تتجاوب: العلامات الملاحية وعوّامات التدريب تُدفع وتميل ثم تعود بسلسلة المرساة.
//    والقوارب الراسية تتأرجح مع أمواج الأثر (Wake) وعند الاصطدام بها.
//    والشخص في الماء يُدفع ويُحتسب الاصطدام به خطأً حرجًا.
import { T } from '../i18n.js';
import { clamp, fwd, stbd } from '../util.js';

const KIND_DMG = { rock: 1.7, wall: 1.25, boat: 1, pontoon: .55 };

export function createDynamics(app) {
  const { boat, ocean, harbor, marks, props } = app;
  const D = {
    hull: 100, damage: 0, shake: 0, jolt: { p: 0, r: 0, vp: 0, vr: 0 }, flash: 0,
    g: 1, gMax: 1, slams: [], lastSlam: -9, bowPrev: null, bowRate: 0, leakWarned: false,
    floaters: [], moored: harbor.moored.map(m => ({ ...m, roll: 0, vr: 0, pitch: 0, vp: 0, dz: 0, vz: 0 })),
  };
  // كل علامة ملاحية جسم طافٍ مربوط بسلسلة إلى مرساته
  for (const m of marks.list) D.floaters.push({ kind: 'mark', ref: m, ax: m.x, az: m.z, ox: 0, oz: 0, vx: 0, vz: 0, tx: 0, tz: 0, vtx: 0, vtz: 0, r: .95, mass: 450, chain: 3.5, hitT: -9 });
  D.syncBuoys = () => {
    D.floaters = D.floaters.filter(f => f.kind !== 'buoy');
    for (const b of props.buoys) D.floaters.push({ kind: 'buoy', ref: b, ax: b.x, az: b.z, ox: 0, oz: 0, vx: 0, vz: 0, tx: 0, tz: 0, vtx: 0, vtz: 0, r: .62, mass: 60, chain: 2.5, hitT: -9 });
  };
  D.teleported = () => { D.bowPrev = null; D.bowRate = 0; };
  D.reset = () => { D.teleported(); D.hull = 100; D.damage = 0; boat.damage = 0; D.gMax = 1; D.slams = []; D.leakWarned = false; D.shake = D.flash = 0; D.syncBuoys(); };

  // ---------- عند تلامس البدن بجسم ثابت ----------
  D.onContact = (e) => {
    const s = e.speed, k = KIND_DMG[e.kind] || 1;
    const dmg = Math.max(0, s - .35) ** 2 * 9 * k;
    if (dmg > 0) { D.damage += dmg; D.hull = Math.max(0, 100 - D.damage); boat.damage = clamp(D.damage / 100, 0, 1); }
    D.shake = Math.min(1.2, D.shake + s * .35);
    if (s > .7) D.flash = Math.min(1, D.flash + s * .3);
    // دفعة ميلان بحسب موضع التلامس من مركز الزورق
    const [fx, fz] = fwd(boat.psi), [sx, sz] = stbd(boat.psi), dx = e.x - boat.x, dz = e.z - boat.z;
    const lon = dx * fx + dz * fz, lat = dx * sx + dz * sz;
    D.jolt.vr += -Math.sign(lat) * s * .55; D.jolt.vp += (lon > 0 ? -1 : 1) * s * .35;
    // القارب الراسي المصدوم يتأرجح
    if (e.kind === 'boat') { const m = nearest(D.moored, e.x, e.z); if (m && Math.hypot(m.x - e.x, m.z - e.z) < 6) { m.vr += s * .5 * Math.sign(lat || 1); m.vp += s * .2; } }
    if (D.hull < 60 && !D.leakWarned) { D.leakWarned = true; boat.events.push({ t: 'leak', hull: D.hull }); }
  };

  // ---------- خطوة فيزيائية (50 هرتز) ----------
  D.step = (h, t) => {
    if (D.floaters.length - marks.list.length !== props.buoys.length) D.syncBuoys(); // عوّامات أضافها التمرين
    const [fx, fz] = fwd(boat.psi), u = boat.u;
    // الارتطام بالأمواج: معدل تغير ارتفاع الماء تحت المقدمة وتسارعه
    const bh = ocean.height(boat.x + fx * 2.6, boat.z + fz * 2.6, t);
    if (D.bowPrev != null) {
      const rate = (bh - D.bowPrev) / h, acc = (rate - D.bowRate) / h; D.bowRate = rate;
      const planing = clamp((u - 6) / 6, 0, 1), gNow = 1 + Math.min(3, Math.abs(acc) / 9.81) * planing;
      D.g += (gNow - D.g) * Math.min(1, h * 6); D.gMax = Math.max(D.gMax, D.g);
      if (planing > .3 && rate > 1.1 * (1 + .25 * (2 - Math.min(2, ocean.state))) && t - D.lastSlam > .6) {
        const g = 1 + rate * planing * 1.15; D.lastSlam = t; D.slams.push(t); D.g = Math.max(D.g, g); D.gMax = Math.max(D.gMax, g);
        D.jolt.vp += rate * .09 * planing; D.shake = Math.min(1.2, D.shake + rate * .18);
        boat.u *= 1 - .025 * rate * planing; // فقد سرعة عند الارتطام
        boat.events.push({ t: 'slam', g, x: boat.x + fx * 2.6, z: boat.z + fz * 2.6 });
      }
    }
    D.bowPrev = bh;
    D.slams = D.slams.filter(s => t - s < 30);
    // الأجسام الطافية: اصطدام بدوائر البدن، ثم سلسلة المرساة ومقاومة الماء
    const pts = boat.hullPoints(), [bvx, bvz] = boat.earthVel();
    for (const f of D.floaters) {
      const px = f.ax + f.ox, pz = f.az + f.oz;
      if (Math.abs(px - boat.x) < 9 && Math.abs(pz - boat.z) < 9) {
        for (const [sOff, rad] of pts) {
          const cx = boat.x + fx * sOff, cz = boat.z + fz * sOff, dx = px - cx, dz = pz - cz, d = Math.hypot(dx, dz), min = rad + f.r;
          if (d >= min || d < 1e-4) continue;
          const nx = dx / d, nz = dz / d, pen = min - d;
          const vn = (bvx - f.vx) * nx + (bvz - f.vz) * nz;
          f.ox += nx * pen; f.oz += nz * pen;
          if (vn > 0) {
            const j = (1.3 * vn) / (1 / f.mass + 1 / 1350);
            f.vx += j * nx / f.mass; f.vz += j * nz / f.mass;
            boat.setEarthVel(bvx - j * nx / 1350 * .6, bvz - j * nz / 1350 * .6);
            f.vtx += -nz * vn * .9; f.vtz += nx * vn * .9;
            if (vn > .15 && t - f.hitT > 2) { f.hitT = t; boat.events.push({ t: f.kind === 'mark' ? 'markHit' : 'buoyHit', speed: vn, name: f.kind === 'mark' ? f.ref.info.name : T('عوامة تدريب', 'Training buoy'), num: f.ref.num, x: px, z: pz }); D.shake = Math.min(1.2, D.shake + vn * .12); }
          }
        }
      }
      // سلسلة المرساة (نابض غير خطي بعد طول الارتخاء) + مقاومة الماء + انجراف بالتيار
      const off = Math.hypot(f.ox, f.oz), kk = off > f.chain ? 900 : 60;
      f.vx += (-f.ox * kk / f.mass - f.vx * 1.6 + app.env.current[0] * .2) * h; f.vz += (-f.oz * kk / f.mass - f.vz * 1.6 + app.env.current[1] * .2) * h;
      f.ox += f.vx * h; f.oz += f.vz * h;
      f.vtx += (-f.tx * 14 - f.vtx * 2.2) * h; f.vtz += (-f.tz * 14 - f.vtz * 2.2) * h; f.tx += f.vtx * h; f.tz += f.vtz * h;
    }
    // الشخص في الماء: يُدفع بعيدًا، وأي اصطدام بالبدن خطأ حرج
    const dm = props.dummy;
    if (dm.visible) {
      for (const [sOff, rad] of pts) {
        const cx = boat.x + fx * sOff, cz = boat.z + fz * sOff, dx = dm.position.x - cx, dz = dm.position.z - cz, d = Math.hypot(dx, dz);
        if (d < rad + .35) { const sp = Math.hypot(bvx, bvz); if (sp > .45 && t - (D.mobHitT || -9) > 3) { D.mobHitT = t; boat.events.push({ t: 'personHit', speed: sp }); } const n = (rad + .35 - d) / (d || 1); dm.position.x += dx * n; dm.position.z += dz * n; }
      }
    }
    // القوارب الراسية: إثارة من أثر زورقنا وسفينة الحركة الملاحية حسب السرعة والمسافة
    const srcs = [[boat.x, boat.z, Math.hypot(boat.u, boat.v)]]; if (app.traffic.active) srcs.push([app.traffic.x, app.traffic.z, app.traffic.sp]);
    for (const m of D.moored) {
      let ex = 0; for (const [x, z, sp] of srcs) { const d = Math.hypot(x - m.x, z - m.z); if (sp > 1.5 && d < 70) ex += (sp - 1.5) * Math.exp(-d / 22) * .012; }
      m.vr += (-m.roll * 9 - m.vr * .9) * h + ex * Math.sin(t * 2.6 + m.z) * h * 6;
      m.vp += (-m.pitch * 12 - m.vp * 1.1) * h + ex * Math.cos(t * 2.1 + m.z) * h * 3;
      m.vz += (-m.dz * 6 - m.vz * 1.5) * h + ex * Math.sin(t * 1.9 + m.x) * h;
      m.roll += m.vr * h; m.pitch += m.vp * h; m.dz += m.vz * h;
    }
    // ارتجاج القمرة: نابض مخمّد
    const J = D.jolt; J.vp += (-J.p * 60 - J.vp * 7) * h; J.vr += (-J.r * 45 - J.vr * 5) * h; J.p += J.vp * h; J.r += J.vr * h;
  };

  // ---------- تحديث المرئيات كل إطار ----------
  D.frame = (dt, t) => {
    for (const f of D.floaters) {
      if (f.kind === 'mark') { const m = f.ref; m.root.position.x = f.ax + f.ox; m.root.position.z = f.az + f.oz; m.tilt.rotation.x += f.tz * .6; m.tilt.rotation.z += -f.tx * .6; }
      else { const b = f.ref.m; b.position.x = f.ax + f.ox; b.position.z = f.az + f.oz; b.rotation.x = f.tz * .5; b.rotation.z = -f.tx * .5; }
    }
    for (const m of D.moored) {
      const ry = m.mesh.rotation.y, fxv = -Math.sin(ry), fzv = -Math.cos(ry), rxv = Math.cos(ry), rzv = -Math.sin(ry);
      const zz = m.z + m.dz, h = ocean.height(m.x, zz, t);
      const hf = ocean.height(m.x + fxv * 1.6, zz + fzv * 1.6, t), hr = ocean.height(m.x + rxv * 1.2, zz + rzv * 1.2, t);
      m.mesh.position.y = h * .9; m.mesh.position.z = zz;
      m.mesh.rotation.order = 'YXZ'; m.mesh.rotation.z = m.roll + (hr - h) * .5; m.mesh.rotation.x = m.pitch + (hf - h) * .38;
    }
    D.shake *= Math.exp(-dt * 3.2); D.flash *= Math.exp(-dt * 2.5);
  };
  D.syncBuoys();
  return D;
}

function nearest(list, x, z) { let b = null, bd = 1e9; for (const m of list) { const d = Math.hypot(m.x - x, m.z - z); if (d < bd) { bd = d; b = m; } } return b; }
