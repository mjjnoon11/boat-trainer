// السماء الفيزيائية (Sky.js من three.js على GitHub) + الشمس + القمر + النجوم + الإضاءة البيئية
import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { D2R, lerp } from '../util.js';

// أوقات اليوم: النهار، الغروب/الشروق المنخفض، الفجر الداخلي، والليل. الواجهة تعرض حاليًا نهار/غروب/ليل.
const TOD = {
  day:   { elev: 52, az: 205, turb: 2.9, ray: .89, mie: .003, g: .76, exp: .51, sun: 3.4, sunC: '#fff3e2', hemi: 1.0,  fog: '#a9c0d3', amb: 1.0, moonElev: -18, moonAz: 110, moonI: 0,   moonFade: 0,   moonC: '#dfe8ff', stars: 0,   cloudCover: .58, cloudOpacity: .88, sunDisc: .55, sunPower: 1 },
  dusk:  { elev: 1.7,  az: 274, turb: 8.0, ray: 2.8, mie: .005, g: .82, exp: .45, sun: 2.35, sunC: '#ffa15c', hemi: .42,  fog: '#c48d76', amb: .44, moonElev: 17,  moonAz: 78,  moonI: .06, moonFade: .32,  moonC: '#d8e3ff', stars: .1,  cloudCover: .54, cloudOpacity: .86, sunDisc: .08, sunPower: .45 },
  dawn:  { elev: 4.0,  az: 86,  turb: 8.0, ray: 2.6, mie: .005, g: .80, exp: .46, sun: 2.1,  sunC: '#ffad7a', hemi: .44,  fog: '#bf9e9c', amb: .42, moonElev: 12,  moonAz: 255, moonI: .04, moonFade: .16,  moonC: '#d9e2ff', stars: .12, cloudCover: .56, cloudOpacity: .86, sunDisc: .12, sunPower: .55 },
  night: { elev: -28, az: 274,  turb: 2,   ray: .38, mie: .002, g: .70, exp: .95,  sun: 0,    sunC: '#ffffff', hemi: .04,  fog: '#0a1221', amb: .035,moonElev: 26,  moonAz: 68,  moonI: .50, moonFade: 1,    moonC: '#dce7ff', stars: 1,    cloudCover: .44, cloudOpacity: .68, sunDisc: .55, sunPower: 1 },
};

// طبقة السحب على قبة السماء؛ تتشارك مع كيوب-ماب الانعكاس كي يرى الماء والزجاج السماء نفسها.
const MARINE_CLOUDS = `
  uniform float cloudLight;
  uniform vec3 cloudSun;
  uniform float cloudCover;
  uniform float cloudOpacity;
  uniform float cloudTime;
  uniform vec3 moonDir;
  uniform vec3 moonColor;
  uniform float moonVisible;
  uniform vec3 hazeColor;
  uniform float hazeAmount;
  uniform float sunDisc;
  float cloudHash(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * .1031);
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
  }
  float cloudNoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3. - 2. * f);
    return mix(mix(cloudHash(i), cloudHash(i + vec2(1,0)), f.x),
               mix(cloudHash(i + vec2(0,1)), cloudHash(i + 1.), f.x), f.y);
  }
  vec3 marineClouds(vec3 skyColor, vec3 dir, vec3 sunDir, vec3 moon, vec3 moonTint, float moonVis) {
    if (cloudLight <= 0. || dir.y <= .025) return skyColor;
    vec2 p = dir.xz / (dir.y + .16) * vec2(2.3, 3.7) + vec2(13., 7.) + vec2(cloudTime * .002, cloudTime * .0007);
    float bank = cloudNoise(p) * .58 + cloudNoise(p * 2.07 + 11.) * .28 + cloudNoise(p * 4.31 + 19.) * .14;
    #if HIGH_SKY
      bank = bank * .94 + cloudNoise(p * 8.63 + 23.) * .06;
    #endif
    float cover = smoothstep(cloudCover, cloudCover + .24, bank) * smoothstep(.025, .23, dir.y);
    float lit = smoothstep(.43, .77, bank) * .65 + .35;
    float towardSun = .72 + .28 * max(dot(dir, sunDir), 0.);
    vec3 cloudColor = mix(vec3(.6, .67, .78), 1.45 * cloudSun, lit * towardSun) * cloudLight;
    skyColor = mix(skyColor, cloudColor, cover * cloudOpacity);
    #if HIGH_SKY
      // طبقة سحب رقيقة أعلى فوق الركام: توحي بسماء طبقات بدل كتلة واحدة
      vec2 p2 = dir.xz / (dir.y + .12) * vec2(1.15, 2.85) + vec2(4., 9.) + vec2(cloudTime * .004, 0.);
      float high = cloudNoise(p2) * .64 + cloudNoise(p2 * 2.1 + 7.) * .36;
      float cirrus = smoothstep(cloudCover + .16, cloudCover + .42, high) * smoothstep(.03, .28, dir.y) * .28;
      skyColor = mix(skyColor, mix(cloudColor, skyColor, .35), cirrus);
    #endif
    return skyColor;
  }
  vec3 addMoon(vec3 skyColor, vec3 dir) {
    if (moonVisible <= .001) return skyColor;
    float md = dot(dir, moonDir);
    if (md <= 0.) return skyColor;
    // قرص القمر وحافته: أوسع قليلًا من الحقيقة ليُرى بوضوح في عدسة النظارة
    float disc = smoothstep(.99958, .99984, md);
    vec3 right = normalize(cross(moonDir, vec3(0., 1., 0.)) + vec3(.0001));
    vec3 up = cross(right, moonDir);
    vec2 mp = vec2(dot(dir, right), dot(dir, up));
    float maria = cloudNoise(mp * 26. + 4.1) * .6 + cloudNoise(mp * 58. - 1.7) * .4;
    vec3 rock = mix(vec3(.45, .51, .61), vec3(.95, .97, 1.), maria * .55 + .45);
    rock *= mix(.82, 1., smoothstep(.99984, .99995, md));
    skyColor = mix(skyColor, rock * moonColor, disc * moonVisible * .95);
    float halo = pow(max(md, 0.), 380.) * .14 + pow(max(md, 0.), 38.) * .022;
    return skyColor + moonColor * halo * moonVisible;
  }
  vec3 marineAtmosphere(vec3 color, vec3 dir, vec3 sunDir, vec3 moon, vec3 moonTint, float moonVis) {
    color = addMoon(color, dir);
    color = marineClouds(color, dir, sunDir, moon, moonTint, moonVis);
    float hz = 1. - smoothstep(0., .17, dir.y);
    return mix(color, hazeColor, hz * hazeAmount);
  }
`;

export class SkySystem {
  constructor(renderer, scene, lowQuality = false) {
    this.r = renderer; this.scene = scene; this.low = !!lowQuality; this.quality = this.low ? 'low' : 'high';
    this.sky = new Sky(); this.sky.scale.setScalar(45000); scene.add(this.sky);
    const mat = this.sky.material;
    mat.defines = Object.assign({}, mat.defines, { HIGH_SKY: this.low ? 0 : 1 });
    mat.uniforms.cloudLight = { value: 1 };
    mat.uniforms.cloudSun = { value: new THREE.Color() };
    mat.uniforms.cloudCover = { value: .56 };
    mat.uniforms.cloudOpacity = { value: .88 };
    mat.uniforms.cloudTime = { value: 0 };
    mat.uniforms.moonDir = { value: new THREE.Vector3(0, 1, 0) };
    mat.uniforms.moonColor = { value: new THREE.Color('#dce7ff') };
    mat.uniforms.moonVisible = { value: 0 };
    mat.uniforms.hazeColor = { value: new THREE.Color('#a9c0d3') };
    mat.uniforms.hazeAmount = { value: .08 };
    mat.uniforms.sunDisc = { value: .55 };
    mat.uniforms.sunPower = { value: 1 };
    mat.vertexShader = mat.vertexShader
      .replace('varying float vSunE;', 'varying float vSunE;\n\t\tuniform float sunPower;')
      .replace('vSunE = sunIntensity( dot( vSunDirection, up ) );', 'vSunE = sunIntensity( dot( vSunDirection, up ) ) * sunPower;');
    mat.fragmentShader = mat.fragmentShader.replace('void main() {', `${MARINE_CLOUDS}\nvoid main() {`)
      .replace('L0 += ( vSunE * 19000.0 * Fex ) * sundisk;', 'L0 += ( vSunE * 19000.0 * Fex ) * sundisk * sunDisc;')
      .replace('vec4( retColor, 1.0 )', 'vec4( marineAtmosphere(retColor, direction, vSunDirection, moonDir, moonColor, moonVisible), 1.0 )');
    this.envScene = new THREE.Scene();
    const s2 = new Sky(); s2.material = this.sky.material; s2.scale.setScalar(45000); this.envScene.add(s2);
    this.cubeRT = new THREE.WebGLCubeRenderTarget(128, { type: THREE.HalfFloatType });
    this.cubeCam = new THREE.CubeCamera(1, 60000, this.cubeRT);
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.sunDir = new THREE.Vector3(0, 1, 0);
    this.moonDir = new THREE.Vector3(0, 1, 0);
    this.glintDir = new THREE.Vector3(0, 1, 0);
    this.glintColor = new THREE.Color(1, 1, 1);
    this.glintStrength = 1;
    this.sun = new THREE.DirectionalLight(0xffffff, 3);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(this.low ? 1024 : 2048, this.low ? 1024 : 2048);
    Object.assign(this.sun.shadow.camera, { left: -22, right: 22, top: 22, bottom: -22, near: 1, far: 400 });
    this.sun.shadow.bias = -0.0004; this.sun.shadow.normalBias = 0.03;
    this.hemi = new THREE.HemisphereLight(0xcfe3ff, 0x4d463a, 1);
    this.moon = new THREE.DirectionalLight(0x9fb4ff, 0);
    this.moon.position.set(-300, 400, 200);
    if (!this.low) {
      this.moon.castShadow = true;
      this.moon.shadow.mapSize.set(1024, 1024);
      Object.assign(this.moon.shadow.camera, { left: -26, right: 26, top: 26, bottom: -26, near: 1, far: 420 });
      this.moon.shadow.bias = -0.0005; this.moon.shadow.normalBias = 0.035;
    }
    scene.add(this.sun, this.sun.target, this.hemi, this.moon, this.moon.target);
    // نجوم: كثافة أعلى وإضاءة متلألئة في الجودة العالية، مع شريط خفيف لمجرّة التبانة
    const n = this.low ? 1400 : 3800, p = new Float32Array(n * 3), sz = new Float32Array(n), tone = new Float32Array(n), ph = new Float32Array(n);
    this.features = { stars: n, cloudOctaves: this.low ? 4 : 7, highClouds: !this.low, moon: true, moonShadow: !this.low, twinkle: true };
    const bandN = new THREE.Vector3(.36, .58, .73).normalize();
    const bu = new THREE.Vector3().crossVectors(bandN, new THREE.Vector3(0, 1, 0)).normalize();
    const bv = new THREE.Vector3().crossVectors(bandN, bu).normalize();
    const bandCount = this.low ? 0 : Math.floor(n * .30);
    for (let i = 0; i < n; i++) {
      let x, y, z;
      if (i < bandCount) {
        let tries = 0;
        do {
          const a = Math.random() * Math.PI * 2, w = Math.random() * 2 - 1;
          const off = w * .06 + (Math.random() - .5) * .02;
          x = bu.x * Math.cos(a) + bv.x * Math.sin(a) + bandN.x * off;
          y = bu.y * Math.cos(a) + bv.y * Math.sin(a) + bandN.y * off;
          z = bu.z * Math.cos(a) + bv.z * Math.sin(a) + bandN.z * off;
          tries++;
        } while (y < .035 && tries < 4);
        const l = Math.hypot(x, y, z) || 1; x /= l; y = Math.max(.035, y / l); z /= l;
        const l2 = Math.hypot(x, y, z); x /= l2; y /= l2; z /= l2;
      } else {
        y = Math.random() * .95 + .03;
        const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.max(0, 1 - y * y));
        x = Math.cos(a) * r; z = Math.sin(a) * r;
      }
      p[i * 3] = x * 20000; p[i * 3 + 1] = y * 20000; p[i * 3 + 2] = z * 20000;
      sz[i] = (this.low ? 1.1 : .9) + Math.random() * (this.low ? 1.5 : 2.5);
      tone[i] = Math.random();
      ph[i] = Math.random() * 6.283;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    g.setAttribute('aSize', new THREE.BufferAttribute(sz, 1));
    g.setAttribute('aTone', new THREE.BufferAttribute(tone, 1));
    g.setAttribute('aPhase', new THREE.BufferAttribute(ph, 1));
    this.starMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, toneMapped: false,
      uniforms: { uTime: { value: 0 }, uPixel: { value: Math.min(2, renderer.getPixelRatio()) }, uOpacity: { value: 1 }, cloudCover: { value: .56 }, cloudTime: { value: 0 }, cloudOpacity: { value: .88 } },
      vertexShader: `attribute float aSize,aTone,aPhase;uniform float uTime,uPixel;varying float vTw,vTone;varying vec3 vStarDir;
        void main(){vStarDir=normalize(position);vec4 mv=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*mv;float tw=.78+.22*sin(uTime*(.55+aPhase*.3)+aPhase*17.);gl_PointSize=aSize*uPixel*(.85+.15*tw);vTw=tw;vTone=aTone;}`,
      fragmentShader: `uniform float uOpacity,cloudCover,cloudTime,cloudOpacity;varying float vTw,vTone;varying vec3 vStarDir;
        float starHash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
        float starNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(starHash(i),starHash(i+vec2(1,0)),f.x),mix(starHash(i+vec2(0,1)),starHash(i+1.),f.x),f.y);}
        void main(){float d=length(gl_PointCoord-.5);if(d>.5)discard;float a=smoothstep(.5,.04,d);vec3 c=mix(vec3(.80,.89,1.),vec3(1.,.87,.70),vTone);
        vec2 cp=vStarDir.xz/(vStarDir.y+.16)*vec2(2.3,3.7)+vec2(13.,7.)+vec2(cloudTime*.002,cloudTime*.0007);
        float bank=starNoise(cp)*.58+starNoise(cp*2.07+11.)*.28+starNoise(cp*4.31+19.)*.14;
        float cov=smoothstep(cloudCover,cloudCover+.24,bank)*smoothstep(.025,.23,vStarDir.y);
        float fade=1.-cov*cloudOpacity;
        gl_FragColor=vec4(c*vTw*1.35,a*vTw*uOpacity*fade);}`,
    });
    this.stars = new THREE.Points(g, this.starMat);
    this.stars.renderOrder = -2; // قبل طبقة السحب الشفافة (‎-1) كي تحجبها السحب لا العكس
    this.stars.visible = false; scene.add(this.stars);
    scene.fog = new THREE.Fog(0xa9c0d3, 200, 6000);
    this.amb = 1;
  }

  apply(tod, fogAmt = 0) {
    const p = TOD[tod] || TOD.day;
    this.tod = tod; this.amb = p.amb;
    const haze = Math.max(0, Math.min(1, fogAmt));
    const phi = (90 - p.elev) * D2R, theta = Math.PI - p.az * D2R;
    this.sunDir.setFromSphericalCoords(1, phi, theta);
    const mphi = (90 - p.moonElev) * D2R, mtheta = Math.PI - p.moonAz * D2R;
    this.moonDir.setFromSphericalCoords(1, mphi, mtheta);
    const u = this.sky.material.uniforms;
    u.turbidity.value = p.turb + haze * 3.0; u.rayleigh.value = p.ray * (1 - haze * .35); u.mieCoefficient.value = p.mie * (1 + haze * 5); u.mieDirectionalG.value = p.g;
    u.sunPosition.value.copy(this.sunDir);
    u.cloudLight.value = (p.sun > 0 ? p.amb : .18) * (1 - haze * .35);
    u.cloudSun.value.set(p.sunC);
    u.cloudCover.value = Math.max(.28, Math.min(.86, p.cloudCover - haze * .24));
    u.cloudOpacity.value = Math.min(1, p.cloudOpacity + haze * .10);
    this.starMat.uniforms.cloudCover.value = u.cloudCover.value;
    this.starMat.uniforms.cloudOpacity.value = u.cloudOpacity.value;
    u.moonDir.value.copy(this.moonDir);
    u.moonColor.value.set(p.moonC);
    u.moonVisible.value = Math.max(0, p.moonFade * (1 - haze * .75));
    u.hazeColor.value.set(p.fog);
    u.hazeAmount.value = .02 + haze * .58;
    u.sunDisc.value = p.sunDisc;
    u.sunPower.value = p.sunPower;
    this.sun.intensity = p.sun * (1 - haze * .55); this.sun.color.set(p.sunC); this.sun.castShadow = p.sun > 0;
    this.hemi.intensity = p.hemi * (1 - haze * .35);
    this.moon.intensity = p.moonI * (1 - haze * .75); this.moon.color.set(p.moonC);
    this.moon.castShadow = !this.low && tod === 'night' && p.moonI > .1;
    this.stars.visible = p.stars > .05;
    this.starMat.uniforms.uOpacity.value = p.stars * (1 - haze * .8);
    this.r.toneMappingExposure = p.exp * (1 - haze * .12);
    this.fogColor = new THREE.Color(p.fog).lerp(new THREE.Color('#cbd5dc'), haze * .35);
    this.scene.fog.color.copy(this.fogColor);
    this.scene.fog.far = lerp(7000, 160, fogAmt); this.scene.fog.near = lerp(250, 8, fogAmt);
    // اتجاه اللمعان على الماء: الشمس نهارًا/غروبًا، والقمر ليلًا
    if (p.sun > 0) { this.glintDir.copy(this.sunDir); this.glintColor.set(p.sunC); this.glintStrength = p.sunPower; }
    else { this.glintDir.copy(this.moonDir); this.glintColor.set(p.moonC); this.glintStrength = Math.max(.28, p.moonI * .9); }
    this.cubeCam.update(this.r, this.envScene);
    if (this.envTex) this.envTex.dispose();
    this.envTex = this.pmrem.fromCubemap(this.cubeRT.texture).texture;
    this.scene.environment = this.envTex;
    this.scene.environmentIntensity = tod === 'night' ? .25 : 1; // يُتجاهل في الإصدارات الأقدم
    return p;
  }

  follow(target, camPos, t = 0) {
    this.sun.position.set(target.x + this.sunDir.x * 150, Math.max(10, this.sunDir.y * 150), target.z + this.sunDir.z * 150);
    this.sun.target.position.set(target.x, 0, target.z);
    this.moon.position.set(target.x + this.moonDir.x * 150, Math.max(8, this.moonDir.y * 150), target.z + this.moonDir.z * 150);
    this.moon.target.position.set(target.x, 0, target.z);
    this.stars.position.copy(camPos);
    this.sky.material.uniforms.cloudTime.value = t;
    this.starMat.uniforms.uTime.value = t;
    this.starMat.uniforms.cloudTime.value = t;
  }
}
