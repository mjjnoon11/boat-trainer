// المحيط: شبكة شعاعية كثيفة قرب الكاميرا ومتناثرة بعيدًا + أمواج اتجاهية بحسب حالة البحر والريح
// دالة الارتفاع في JavaScript مطابقة للـ shader ليطفو الزورق والعوّامات بدقة.
// الواقعية: خامة تموجات waternormals من مستودع three.js، ولون المياه الضحلة من خريطة الأعماق،
// ورغوة تكسّر الأمواج عند الصخور والشاطئ، وهدوء الأمواج داخل الميناء خلف كاسري الأمواج (shelter).
import { T } from '../i18n.js';
import * as THREE from 'three';
import { D2R } from '../util.js';

export const SEAS = [
  { name: T('هادئ', 'Calm'),   amp: [.04, .025, .015, .01, .006], len: [26, 16, 9, 5.5, 3.4], dir: [0, 25, -30, 55, -60] },
  { name: T('خفيف', 'Slight'),   amp: [.16, .1, .06, .035, .018], len: [36, 22, 13, 7, 4.2],  dir: [0, 22, -28, 50, -55] },
  { name: T('متوسط', 'Moderate'),  amp: [.42, .26, .14, .07, .035], len: [52, 31, 18, 9.5, 5.5], dir: [0, 18, -24, 45, -50] },
  { name: T('مضطرب', 'Rough'),  amp: [.85, .5, .26, .12, .05],  len: [75, 44, 25, 13, 7],    dir: [0, 15, -22, 40, -45] },
];

const NOISE = `
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}`;

function radialGeometry(rings, segs, r0, growth) {
  const pos = [], idx = [];
  for (let i = 0; i <= rings; i++) {
    const r = i === 0 ? 0 : r0 * Math.pow(growth, i - 1);
    for (let j = 0; j < segs; j++) { const a = j / segs * Math.PI * 2; pos.push(Math.cos(a) * r, 0, Math.sin(a) * r); }
  }
  for (let i = 0; i < rings; i++) for (let j = 0; j < segs; j++) {
    const a = i * segs + j, b = i * segs + (j + 1) % segs, c = a + segs, d = b + segs;
    idx.push(a, b, c, b, d, c); // اتجاه الوجوه للأعلى
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
  return g;
}

// حدود حقل العمق/الحماية (م)
const FX0 = -900, FX1 = 700, FZ0 = -1000, FZ1 = 200, FN = 4; // دقة 4 م

export class Ocean {
  constructor(scene, envCube, lowQuality) {
    this.W = []; // [dx,dz,k,A,omega,phase]
    this.U = {
      uT: { value: 0 }, uEnv: { value: envCube }, uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uSunCol: { value: new THREE.Color(1, 1, 1) },
      uDeep: { value: new THREE.Color('#05293d') }, uScat: { value: new THREE.Color('#13707c') }, uFog: { value: new THREE.Color('#a9c0d3') },
      uFogN: { value: 250 }, uFogF: { value: 7000 }, uAmb: { value: 1 }, uFoamTh: { value: 1 }, uFoam: { value: 0 }, uWind: { value: new THREE.Vector2(1, 0) },
      uWa: { value: Array.from({ length: 5 }, () => new THREE.Vector4()) }, uWb: { value: Array.from({ length: 5 }, () => new THREE.Vector4()) },
      uNrm: { value: null }, uHasN: { value: 0 }, uField: { value: null }, uFieldB: { value: new THREE.Vector4(FX0, FZ0, FX1 - FX0, FZ1 - FZ0) }, uHasF: { value: 0 },
    };
    new THREE.TextureLoader().load('vendor/textures/waternormals.jpg', t => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; this.U.uNrm.value = t; this.U.uHasN.value = 1; });
    const geo = lowQuality ? radialGeometry(120, 96, .7, 1.075) : radialGeometry(170, 160, .45, 1.06);
    const mat = new THREE.ShaderMaterial({
      uniforms: this.U,
      vertexShader: `uniform float uT,uHasF;uniform vec4 uWa[5];uniform vec4 uWb[5];uniform sampler2D uField;uniform vec4 uFieldB;varying vec3 vW;varying vec3 vN;varying vec2 vCrest;varying vec2 vF;
      void main(){vec3 p=(modelMatrix*vec4(position,1.)).xyz;float h=0.,dx=0.,dz=0.,bend=0.;
      vec2 fuv=(p.xz-uFieldB.xy)/uFieldB.zw;vec2 f=vec2(1.,1.);if(uHasF>.5&&fuv.x>0.&&fuv.y>0.&&fuv.x<1.&&fuv.y<1.)f=texture2D(uField,fuv).rg;
      for(int i=0;i<5;i++){
        vec4 a=uWa[i];float ph=a.z*(a.x*p.x+a.y*p.z)-uWb[i].x*uT+uWb[i].y;
        float wave=a.w*sin(ph);h+=wave;bend+=wave*a.z*a.z;
        float c=a.w*a.z*cos(ph);dx+=c*a.x;dz+=c*a.y;
      }
      h*=f.g;dx*=f.g;dz*=f.g;vF=f;
      p.y=h;vW=p;vN=normalize(vec3(-dx,1.,-dz));vCrest=vec2(h,bend*f.g);gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`,
      fragmentShader: `uniform samplerCube uEnv;uniform sampler2D uNrm;uniform vec3 uSunDir,uSunCol,uDeep,uScat,uFog;uniform float uT,uFogN,uFogF,uAmb,uFoamTh,uFoam,uHasN;uniform vec2 uWind;
      varying vec3 vW;varying vec3 vN;varying vec2 vCrest;varying vec2 vF;${NOISE}
      float rp(vec2 p){return noise(p)*.55+noise(p*2.13+3.1)*.3+noise(p*4.7+7.7)*.15;}
      void main(){vec2 w=uWind*uT;float d=length(cameraPosition-vW);float fade=1.-smoothstep(40.,500.,d);
      vec2 q2=vW.xz*.11-w*.3;float s0=noise(q2),sx=noise(q2+vec2(.1,0.)),sz=noise(q2+vec2(0.,.1));
      vec3 det;
      if(uHasN>.5){
        vec2 a=texture2D(uNrm,vW.xz*.045+w*.05).rg*2.-1.;
        vec2 b=texture2D(uNrm,vW.xz*.13-w.yx*.08).rg*2.-1.;
        vec2 c=texture2D(uNrm,vW.xz*.011+w*.012).rg*2.-1.;
        vec2 capillary=(a+b*.7)*(.42*fade)+c*(.25*min(1.,fade*4.));
        det=vec3(capillary.x,0.,capillary.y)*mix(.38,1.,vF.g); // داخل الميناء المحمي سطح أنعم يعكس أكثر
      }else{
        vec2 q=vW.xz*.55+w*.9;float e=.08;
        float r0=rp(q),rx=rp(q+vec2(e,0.)),rz=rp(q+vec2(0.,e));
        det=vec3(r0-rx,0.,r0-rz)*1.3*fade;
      }
      vec3 n=normalize(vN+det+vec3(s0-sx,0.,s0-sz)*.9*(1.-uHasN*.6)*mix(.35,1.,vF.g));
      vec3 v=normalize(cameraPosition-vW);float ndv=clamp(dot(n,v),0.,1.);float F=.0204+.9796*pow(1.-ndv,5.);
      vec3 r=reflect(-v,n);
      // Below-horizon rays meet other waves, not the mirrored upper sky.
      float skyVis=smoothstep(-.12,.055,r.y);
      vec3 refl=textureCube(uEnv,vec3(r.x,max(r.y,.001),r.z)).rgb;
      float crest=clamp(vCrest.x/(uFoamTh*1.6)+.5,0.,1.);
      float dep=vF.r*25.;float sh=1.-smoothstep(.4,6.,dep);sh*=sh;
      vec3 body=(uDeep+uScat*(.25+.6*crest)*(.5+.5*max(uSunDir.y,0.)))*uAmb;
      body=mix(body,vec3(.13,.46,.44)*uAmb*(.6+.4*max(uSunDir.y,0.)),sh*.8);
      body=mix(body,vec3(.55,.62,.5)*uAmb,(1.-smoothstep(.2,1.4,dep))*.55);
      vec3 col=mix(body,refl,F*mix(.26,1.,skyVis));
      float sd=max(dot(r,uSunDir),0.);
      float glitter=(pow(sd,600.)*14.+pow(sd,70.)*.35)*smoothstep(0.,.035,r.y);
      col+=uSunCol*glitter*F*step(0.,uSunDir.y);
      // Positive -laplacian isolates sharp crests, not tall, rounded swell.
      float breaking=smoothstep(.037,.085,vCrest.y)*smoothstep(.24,.59,vCrest.x/uFoamTh);
      float foam=0.;
      if(uFoam>0.&&breaking>0.&&d<650.){
        vec2 drift=vW.xz-w*1.65;
        float grain=fade>0.?mix(.5,noise(drift*2.1-4.7),fade):.5;
        float patches=noise(drift*.65+7.1)*.72+grain*.28;
        foam=breaking*smoothstep(.31,.68,patches)*uFoam*(1.-smoothstep(160.,650.,d));
      }
      if(dep<1.1){
        float surf=(1.-smoothstep(.15,1.1,dep))*smoothstep(.3,.75,noise(vW.xz*.9+vec2(uT*.4,-uT*.25)))*(.35+.65*(.5+.5*sin(uT*1.3+dep*4.)));
        foam=max(foam,surf*.85);
      }
      col=mix(col,vec3(.85,.88,.9)*max(uAmb,.08),foam);
      col=mix(col,uFog,clamp((d-uFogN)/(uFogF-uFogN),0.,1.));
      gl_FragColor=vec4(col,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }`,
    });
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
    scene.add(this.mesh);
  }

  setSea(state, windFromDeg, windKn) {
    const s = SEAS[state] || SEAS[1], toward = (windFromDeg + 180) * D2R;
    this.W = s.amp.map((A, i) => {
      const a = toward + s.dir[i] * D2R, k = 2 * Math.PI / s.len[i];
      return [Math.sin(a), -Math.cos(a), k, A, Math.sqrt(9.81 * k), i * 1.7 + 0.3];
    });
    this.W.forEach((w, i) => { this.U.uWa.value[i].set(w[0], w[1], w[2], w[3]); this.U.uWb.value[i].set(w[4], w[5], 0, 0); });
    this.ampSum = s.amp.reduce((a, b) => a + b, 0);
    this.U.uFoamTh.value = this.ampSum * .55;
    this.U.uFoam.value = state >= 2 ? (state === 3 ? .9 : .5) : (windKn > 14 ? .25 : 0);
    const f = Math.min(windKn, 25) / 25 * .6 + .15;
    this.U.uWind.value.set(Math.sin(toward) * f, -Math.cos(toward) * f);
    this.state = state;
  }

  // حقل العمق (R) ومعامل حماية الأمواج (G): داخل الميناء تنخفض الأمواج إلى نحو الربع
  setField(depthFn, shelterFn) {
    const W = Math.round((FX1 - FX0) / FN), H = Math.round((FZ1 - FZ0) / FN), d = new Uint8Array(W * H * 4), g = new Float32Array(W * H);
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const x = FX0 + (i + .5) * FN, z = FZ0 + (j + .5) * FN; g[j * W + i] = shelterFn(x, z); }
    // تنعيم معامل الحماية (انتقال تدريجي عند المدخل)
    const b = new Float32Array(W * H), r = 4;
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { let s = 0, n = 0; for (let v = -r; v <= r; v++) for (let u = -r; u <= r; u++) { const ii = i + u, jj = j + v; if (ii >= 0 && jj >= 0 && ii < W && jj < H) { s += g[jj * W + ii]; n++; } } b[j * W + i] = s / n; }
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      const x = FX0 + (i + .5) * FN, z = FZ0 + (j + .5) * FN, k = (j * W + i) * 4, dep = depthFn(x, z);
      d[k] = Math.round(Math.max(0, Math.min(25, dep < 0 ? 0 : dep)) / 25 * 255); d[k + 1] = Math.round(b[j * W + i] * 255); d[k + 2] = 0; d[k + 3] = 255;
    }
    const tex = new THREE.DataTexture(d, W, H, THREE.RGBAFormat); tex.magFilter = tex.minFilter = THREE.LinearFilter; tex.needsUpdate = true;
    this.U.uField.value = tex; this.U.uHasF.value = 1; this.field = { d, W, H };
  }
  // معامل الحماية عند نقطة — استيفاء ثنائي مطابق لعيّنة الـ GPU
  shelter(x, z) {
    const F = this.field; if (!F) return 1;
    const u = (x - FX0) / FN - .5, v = (z - FZ0) / FN - .5; if (u < 0 || v < 0 || u >= F.W - 1 || v >= F.H - 1) return 1;
    const i = u | 0, j = v | 0, fu = u - i, fv = v - j, at = (a, b) => F.d[(b * F.W + a) * 4 + 1] / 255;
    return (at(i, j) * (1 - fu) + at(i + 1, j) * fu) * (1 - fv) + (at(i, j + 1) * (1 - fu) + at(i + 1, j + 1) * fu) * fv;
  }
  // ارتفاع سطح الماء عند نقطة (مطابق للـ shader)
  height(x, z, t) {
    let h = 0;
    for (const w of this.W) h += w[3] * Math.sin(w[2] * (w[0] * x + w[1] * z) - w[4] * t + w[5]);
    return h * this.shelter(x, z);
  }

  setLook(sky, p) {
    this.U.uSunDir.value.copy(sky.sunDir); this.U.uSunCol.value.set(p.sunC).multiplyScalar(p.sun > 0 ? 1 : 0);
    this.U.uFog.value.copy(sky.fogColor); this.U.uFogN.value = sky.scene.fog.near; this.U.uFogF.value = sky.scene.fog.far;
    this.U.uAmb.value = p.amb; this.U.uEnv.value = sky.cubeRT.texture;
  }

  update(t, camPos) {
    this.U.uT.value = t;
    this.mesh.position.set(Math.round(camPos.x), 0, Math.round(camPos.z));
  }
}
