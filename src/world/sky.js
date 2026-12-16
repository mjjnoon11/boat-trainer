// السماء الفيزيائية (Sky.js من three.js على GitHub) + الشمس + القمر + النجوم + الإضاءة البيئية
import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { D2R, lerp } from '../util.js';

const TOD = {
  day:   { elev: 52,  az: 200, turb: 3, ray: .9, mie: .0025, g: .76, exp: .52, sun: 3.4, sunC: '#fff3e2', hemi: 1.0, fog: '#a9c0d3', amb: 1.0 },
  dusk:  { elev: 3.2, az: 262, turb: 9, ray: 2.8, mie: .007, g: .82, exp: .6,  sun: 2.0, sunC: '#ffad6e', hemi: .5,  fog: '#c58f78', amb: .55 },
  night: { elev: -14, az: 262, turb: 2, ray: .5,  mie: .003, g: .7,  exp: 1.0, sun: 0,   sunC: '#ffffff', hemi: .06, fog: '#070c16', amb: .06 },
};

// A world-direction cloud layer on the skydome, so the visible sky and the
// cubemap see the same cloud banks. A bounded projection softens the horizon.
const MARINE_CLOUDS = `
  uniform float cloudLight;
  uniform vec3 cloudSun;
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
  vec3 marineClouds(vec3 skyColor, vec3 dir, vec3 sunDir) {
    if (cloudLight <= 0. || dir.y <= .025) return skyColor;
    vec2 p = dir.xz / (dir.y + .16) * vec2(2.3, 3.7) + vec2(13., 7.);
    float bank = cloudNoise(p) * .58 + cloudNoise(p * 2.07 + 11.) * .28
                                     + cloudNoise(p * 4.31 + 19.) * .14;
    float cover = smoothstep(.5, .74, bank) * smoothstep(.025, .23, dir.y);
    float lit = smoothstep(.43, .77, bank) * .65 + .35;
    float towardSun = .72 + .28 * max(dot(dir, sunDir), 0.);
    vec3 cloudColor = mix(vec3(.6, .67, .78), 1.45 * cloudSun, lit * towardSun) * cloudLight;
    return mix(skyColor, cloudColor, cover * .88);
  }
`;

export class SkySystem {
  constructor(renderer, scene) {
    this.r = renderer; this.scene = scene;
    this.sky = new Sky(); this.sky.scale.setScalar(45000); scene.add(this.sky);
    const mat = this.sky.material;
    mat.uniforms.cloudLight = { value: 1 };
    mat.uniforms.cloudSun = { value: new THREE.Color() };
    mat.fragmentShader = mat.fragmentShader.replace('void main() {', `${MARINE_CLOUDS}\nvoid main() {`)
      .replace('vec4( retColor, 1.0 )', 'vec4( marineClouds(retColor, direction, vSunDirection), 1.0 )');
    this.envScene = new THREE.Scene();
    const s2 = new Sky(); s2.material = this.sky.material; s2.scale.setScalar(45000); this.envScene.add(s2);
    this.cubeRT = new THREE.WebGLCubeRenderTarget(128, { type: THREE.HalfFloatType });
    this.cubeCam = new THREE.CubeCamera(1, 60000, this.cubeRT);
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.sunDir = new THREE.Vector3(0, 1, 0);
    this.sun = new THREE.DirectionalLight(0xffffff, 3);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    Object.assign(this.sun.shadow.camera, { left: -22, right: 22, top: 22, bottom: -22, near: 1, far: 400 });
    this.sun.shadow.bias = -0.0004; this.sun.shadow.normalBias = 0.03;
    this.hemi = new THREE.HemisphereLight(0xcfe3ff, 0x4d463a, 1);
    this.moon = new THREE.DirectionalLight(0x9fb4ff, 0);
    this.moon.position.set(-300, 400, 200);
    scene.add(this.sun, this.sun.target, this.hemi, this.moon);
    // نجوم
    const n = 1800, p = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const u = Math.random(), v = Math.random() * .95 + .02, th = u * Math.PI * 2, ph = Math.acos(v);
      p[i * 3] = Math.sin(ph) * Math.cos(th) * 20000; p[i * 3 + 1] = Math.cos(ph) * 20000; p[i * 3 + 2] = Math.sin(ph) * Math.sin(th) * 20000;
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    this.stars = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffffff, size: 2.2, sizeAttenuation: false, fog: false, transparent: true, opacity: .85, depthWrite: false }));
    this.stars.visible = false; scene.add(this.stars);
    scene.fog = new THREE.Fog(0xa9c0d3, 200, 6000);
    this.amb = 1;
  }

  apply(tod, fogAmt = 0) {
    const p = TOD[tod] || TOD.day;
    this.tod = tod; this.amb = p.amb;
    const phi = (90 - p.elev) * D2R, theta = Math.PI - p.az * D2R;
    this.sunDir.setFromSphericalCoords(1, phi, theta);
    const u = this.sky.material.uniforms;
    u.turbidity.value = p.turb; u.rayleigh.value = p.ray; u.mieCoefficient.value = p.mie; u.mieDirectionalG.value = p.g;
    u.sunPosition.value.copy(this.sunDir);
    u.cloudLight.value = p.sun > 0 ? p.amb : 0;
    u.cloudSun.value.set(p.sunC);
    this.sun.intensity = p.sun; this.sun.color.set(p.sunC); this.sun.castShadow = p.sun > 0;
    this.hemi.intensity = p.hemi;
    this.moon.intensity = tod === 'night' ? .35 : 0;
    this.stars.visible = tod === 'night';
    this.r.toneMappingExposure = p.exp;
    this.fogColor = new THREE.Color(p.fog);
    this.scene.fog.color.copy(this.fogColor);
    this.scene.fog.far = lerp(7000, 160, fogAmt); this.scene.fog.near = lerp(250, 8, fogAmt);
    this.cubeCam.update(this.r, this.envScene);
    if (this.envTex) this.envTex.dispose();
    this.envTex = this.pmrem.fromCubemap(this.cubeRT.texture).texture;
    this.scene.environment = this.envTex;
    this.scene.environmentIntensity = tod === 'night' ? .25 : 1; // يُتجاهل في الإصدارات الأقدم
    return p;
  }

  follow(target, camPos) {
    this.sun.position.set(target.x + this.sunDir.x * 150, Math.max(10, this.sunDir.y * 150), target.z + this.sunDir.z * 150);
    this.sun.target.position.set(target.x, 0, target.z);
    this.stars.position.copy(camPos);
  }
}
