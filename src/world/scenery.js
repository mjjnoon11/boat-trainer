// مشهد خلفي واقعي: غيوم إجرائية بتظليل fBm تتلوّن بحسب الشمس، سلاسل جبال بتضاريس ضوضائية بدل المخروطات،
// خامات واجهات المباني (نوافذ وأسطح) مرسومة إجرائيًا مع إضاءة ليلية، منارة بضوء دوّار، ورافعات وحاويات ميناء تجاري.
import * as THREE from 'three';
import { rng, clamp } from '../util.js';

const R = rng(77);
const mat = (c, o = {}) => new THREE.MeshStandardMaterial(Object.assign({ color: c, roughness: .85 }, o));

// ضوضاء قيمة ثنائية الأبعاد للتضاريس (CPU)
function vnoise(seed) {
  const h = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453; return s - Math.floor(s); };
  const n = (x, y) => { const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g);
    return (h(i, j) * (1 - u) + h(i + 1, j) * u) * (1 - v) + (h(i, j + 1) * (1 - u) + h(i + 1, j + 1) * u) * v; };
  return (x, y, oct = 5) => { let a = .5, f = 1, s = 0; for (let o = 0; o < oct; o++) { s += a * n(x * f, y * f); a *= .5; f *= 2.03; } return s; };
}

// ---------- الغيوم ----------
// الجودة المنخفضة (النظارة افتراضيًا) تقلّل طبقات الضجيج حفاظًا على زمن الإطار
function buildClouds(scene, lowQuality) {
  const octaves = lowQuality ? 4 : 7;
  const geo = new THREE.SphereGeometry(9000, 48, 16, 0, Math.PI * 2, 0, Math.PI * .5);
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.BackSide, fog: false,
    uniforms: { uTime: { value: 0 }, uSun: { value: new THREE.Vector3(0, 1, 0) }, uLit: { value: new THREE.Color(1, 1, 1) }, uShade: { value: new THREE.Color(.62, .68, .76) }, uCover: { value: .48 }, uAlpha: { value: 1 } },
    vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }`,
    fragmentShader: `uniform float uTime,uCover,uAlpha; uniform vec3 uSun,uLit,uShade; varying vec3 vDir;
      float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
      float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
      float fbm(vec2 p){float s=0.,a=.5;for(int i=0;i<${octaves};i++){s+=a*noise(p);p=p*2.07+vec2(1.7,9.2);a*=.5;}return s;}
      void main(){
        if(vDir.y<0.005) discard;
        vec2 uv = vDir.xz/(vDir.y+.12)*1.6 + vec2(uTime*.004, uTime*.0015);
        float d = fbm(uv), d2 = fbm(uv*2.3+3.1);
        float c = smoothstep(uCover, uCover+.28, d*.75+d2*.35);
        float lit = clamp(.55+.45*dot(normalize(vDir+vec3(0.,.25,0.)), uSun) + (d2-.5)*.6, 0., 1.);
        vec3 col = mix(uShade, uLit, lit);
        float h = smoothstep(.0, .18, vDir.y);       // تلاشٍ قرب الأفق
        gl_FragColor = vec4(col, c*h*uAlpha*.92);
      }`,
  });
  const mesh = new THREE.Mesh(geo, m); mesh.renderOrder = -1; mesh.frustumCulled = false; scene.add(mesh);
  return { mesh, m };
}

// ---------- جبال الأفق ----------
function buildMountains(root) {
  const n = vnoise(3), g = new THREE.Group();
  const ridge = (cx, cz, w, d, hMax, seed, colA, colB) => {
    const geo = new THREE.PlaneGeometry(w, d, 96, 40); geo.rotateX(-Math.PI / 2);
    const p = geo.attributes.position, col = new Float32Array(p.count * 3), a = new THREE.Color(colA), b = new THREE.Color(colB), c = new THREE.Color(), rock = new THREE.Color('#8b8478');
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i), ex = 1 - Math.pow(Math.abs(x) / (w / 2), 3), ez = 1 - Math.pow(Math.abs(z) / (d / 2), 2);
      const r = n((x + seed * 997) / 700, z / 700, 6), ridged = 1 - Math.abs(n((x + seed * 31) / 640, z / 640, 4) * 2 - 1);
      const y = Math.max(0, ex * ez) * hMax * (.55 * r + .6 * Math.pow(ridged, 1.6)) - 8;
      p.setY(i, y);
      c.copy(a).lerp(b, clamp(y / hMax, 0, 1)).lerp(rock, clamp((y / hMax - .55) * 2, 0, .7)); col.set([c.r, c.g, c.b], i * 3);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, flatShading: false })); m.position.set(cx, 0, cz); g.add(m);
  };
  // جزر صخرية في البحر المفتوح وسلسلة جبال خلف المدينة
  ridge(-2300, -2700, 1500, 700, 330, 1, '#6f7563', '#9a917c');
  ridge(1900, -3100, 1900, 800, 420, 2, '#6b725f', '#a19782');
  ridge(3300, -900, 900, 600, 200, 3, '#727a66', '#958d78');
  ridge(0, 2700, 9000, 1400, 650, 4, '#7d7a5c', '#a59a86');
  root.add(g);
}

// ---------- خامات الواجهات ----------
function facadeTexture(base, rows, cols, seed) {
  const r = rng(seed), c = document.createElement('canvas'); c.width = 256; c.height = 256; const x = c.getContext('2d');
  const e = document.createElement('canvas'); e.width = e.height = 256; const ex = e.getContext('2d'); ex.fillStyle = '#000'; ex.fillRect(0, 0, 256, 256);
  x.fillStyle = base; x.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 1400; i++) { x.fillStyle = `rgba(${r() < .5 ? '0,0,0' : '255,255,255'},${r() * .05})`; x.fillRect(r() * 256, r() * 256, 2 + r() * 6, 2 + r() * 6); } // اتساخ
  const cw = 256 / cols, rh = 256 / rows;
  for (let j = 0; j < rows; j++) {
    x.fillStyle = 'rgba(0,0,0,.08)'; x.fillRect(0, j * rh + rh - 3, 256, 3); // حافة الطابق
    for (let i = 0; i < cols; i++) {
      const wx = i * cw + cw * .26, wy = j * rh + rh * .28, ww = cw * .48, wh = rh * .46;
      const g = x.createLinearGradient(wx, wy, wx, wy + wh); g.addColorStop(0, '#7d93a3'); g.addColorStop(1, '#34444f');
      x.fillStyle = g; x.fillRect(wx, wy, ww, wh); x.strokeStyle = 'rgba(80,80,80,.35)'; x.lineWidth = 1; x.strokeRect(wx, wy, ww, wh);
      if (r() < .45) { ex.fillStyle = ['#ffd49a', '#ffe7c2', '#fff1d8', '#cfe3ff'][Math.floor(r() * 4)]; ex.fillRect(wx, wy, ww, wh); }
      if (r() < .18) { x.fillStyle = '#d9d9d9'; x.fillRect(wx + ww * .1, wy + wh + 2, ww * .5, rh * .1); } // مكيّف
    }
  }
  const t = new THREE.CanvasTexture(c), te = new THREE.CanvasTexture(e);
  for (const k of [t, te]) { k.colorSpace = THREE.SRGBColorSpace; k.anisotropy = 4; }
  return { map: t, emissiveMap: te };
}

export function styleBuilding(mesh, w, h, d, i) {
  const bases = ['#e9dfcc', '#d9c8a8', '#efe9df', '#cdbb9c', '#c4ccd0', '#e3d3bd', '#b9a993'];
  const floors = Math.max(2, Math.round(h / 3.2)), cols = Math.max(2, Math.round(Math.max(w, d) / 3.4));
  const tx = facadeTexture(bases[i % bases.length], 8, 6, 100 + i);
  const side = new THREE.MeshStandardMaterial({ map: tx.map, emissiveMap: tx.emissiveMap, emissive: '#ffffff', emissiveIntensity: 0, roughness: .8 });
  for (const t of [tx.map, tx.emissiveMap]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(cols / 6, floors / 8); }
  const roof = mat('#8e8a83', { roughness: .95 });
  mesh.material = [side, side, roof, roof, side, side];
  return side;
}

// ---------- المنارة ----------
function buildLighthouse(root, x, z) {
  const g = new THREE.Group(); g.position.set(x, 1.5, z); root.add(g);
  const stripes = document.createElement('canvas'); stripes.width = 8; stripes.height = 64; const sx = stripes.getContext('2d');
  for (let i = 0; i < 4; i++) { sx.fillStyle = i % 2 ? '#c8102e' : '#f4f4f4'; sx.fillRect(0, i * 16, 8, 16); }
  const st = new THREE.CanvasTexture(stripes); st.colorSpace = THREE.SRGBColorSpace;
  const tower = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 2.6, 18, 24), mat('#ffffff', { map: st, roughness: .6 })); tower.position.y = 9; tower.castShadow = true; g.add(tower);
  const gal = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.4, .3, 24), mat('#333')); gal.position.y = 18.2; g.add(gal);
  const lampM = new THREE.MeshBasicMaterial({ color: '#fff6c8' }), lamp = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, 1.8, 16), lampM); lamp.position.y = 19.3; g.add(lamp);
  const cap = new THREE.Mesh(new THREE.ConeGeometry(1.6, 1.6, 16), mat('#2b2b2b', { metalness: .4 })); cap.position.y = 21; g.add(cap);
  // شعاع دوّار
  const beamGeo = new THREE.ConeGeometry(9, 220, 24, 1, true); beamGeo.translate(0, -110, 0); beamGeo.rotateZ(Math.PI / 2);
  const beamM = new THREE.MeshBasicMaterial({ color: '#fff3c0', transparent: true, opacity: .01, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
  const beam = new THREE.Group(); beam.position.y = 19.3; g.add(beam);
  for (const s of [1, -1]) { const b = new THREE.Mesh(beamGeo, beamM); b.rotation.y = s > 0 ? 0 : Math.PI; beam.add(b); }
  beam.visible = false;
  return { beam, lampM };
}

// ---------- ميناء تجاري: رافعات وحاويات ----------
function buildPort(root, x0, z0) {
  const cols = ['#b23a2a', '#1f5d8c', '#e0a21b', '#2f7d4a', '#7a7f86', '#d9d6cf', '#5b3f8c'];
  const box = new THREE.BoxGeometry(6.1, 2.6, 2.44), n = 140, im = new THREE.InstancedMesh(box, mat('#ffffff', { roughness: .7, metalness: .2 }), n), o = new THREE.Object3D(), c = new THREE.Color();
  let k = 0;
  for (let row = 0; row < 7; row++) for (let col = 0; col < 5 && k < n; col++) {
    const stack = 1 + Math.floor(R() * 4);
    for (let s = 0; s < stack && k < n; s++, k++) { o.position.set(x0 + col * 6.6, 2.6 + s * 2.6, z0 + row * 2.9); o.rotation.set(0, 0, 0); o.updateMatrix(); im.setMatrixAt(k, o.matrix); im.setColorAt(k, c.set(cols[Math.floor(R() * cols.length)])); }
  }
  im.count = k; im.castShadow = im.receiveShadow = true; root.add(im);
  const steel = mat('#d8b21f', { metalness: .5, roughness: .5 });
  for (const cx of [x0 - 18, x0 + 50]) {
    const g = new THREE.Group(); g.position.set(cx, 1.2, z0 - 6); root.add(g);
    for (const [lx, lz] of [[-6, -5], [6, -5], [-6, 5], [6, 5]]) { const leg = new THREE.Mesh(new THREE.BoxGeometry(.9, 34, .9), steel); leg.position.set(lx, 17, lz); leg.castShadow = true; g.add(leg); }
    const beamM = new THREE.Mesh(new THREE.BoxGeometry(2.2, 2.4, 70), steel); beamM.position.set(0, 35, -12); beamM.castShadow = true; g.add(beamM);
    const house = new THREE.Mesh(new THREE.BoxGeometry(5, 4, 6), mat('#f2f2f2')); house.position.set(0, 32, 4); g.add(house);
    for (const lz of [-5, 5]) { const cross = new THREE.Mesh(new THREE.BoxGeometry(13, .8, .8), steel); cross.position.set(0, 12, lz); g.add(cross); }
  }
}

export function buildScenery(scene, root, lowQuality = false) {
  const clouds = buildClouds(scene, lowQuality);
  buildMountains(root);
  const lh = buildLighthouse(root, 136, -54);
  buildPort(root, 175, 120);
  return {
    clouds, quality: lowQuality ? 'low' : 'high',
    setLook(sky, tod, fogAmt) {
      const u = clouds.m.uniforms; u.uSun.value.copy(sky.sunDir);
      // شعاع المنارة أوضح في الضباب وأرقّ في الهواء الصافي
      lh.beam.children.forEach(b => { if (b.material) b.material.opacity = .007 + fogAmt * .04; });
      if (tod === 'night') { u.uLit.value.set('#2a3242'); u.uShade.value.set('#0b0f17'); u.uAlpha.value = .55; u.uCover.value = .59; }
      else if (tod === 'dusk') { u.uLit.value.set('#ffb48a'); u.uShade.value.set('#6a5a6e'); u.uAlpha.value = 1; u.uCover.value = .55; }
      else { u.uLit.value.set('#ffffff'); u.uShade.value.set('#b4c1cf'); u.uAlpha.value = .92; u.uCover.value = .6; } // سماء صافية بسحب ركامية متفرقة
      u.uCover.value -= fogAmt * .25; // ضباب ⇐ سماء ملبّدة
    },
    update(t, night, camPos) {
      clouds.m.uniforms.uTime.value = t; clouds.mesh.position.set(camPos.x, 0, camPos.z);
      lh.beam.visible = night; lh.beam.rotation.y = t * 0.9; lh.lampM.color.set(night ? '#fff6c8' : '#9aa0a0');
    },
  };
}
