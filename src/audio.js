// الصوت: محرك خارجي رباعي الأشواط مُركّب بـ WebAudio، الماء، الريح، البوق، الإنذارات، وصوت المدرّب (تحويل النص إلى كلام بالعربية)
import { S } from './settings.js';
import { clamp } from './util.js';
import { EN, LANG } from './i18n.js';
import { lineKey } from './voice/lines.js';

// قص مقطع PCM من ملف WAV المجمّع وإضافة ترويسة WAV له (أحادي، 16 بت، بمعدل العيّنات المكتوب في ترويسة الملف المجمّع)
function wavSlice(buf, off, len) {
  const u8 = new Uint8Array(buf); let p = 12, data = 44, rate = 16000;
  while (p + 8 < u8.length) { const id = String.fromCharCode(u8[p], u8[p + 1], u8[p + 2], u8[p + 3]), sz = new DataView(buf).getUint32(p + 4, true); if (id === 'fmt ') rate = new DataView(buf).getUint32(p + 12, true); if (id === 'data') { data = p + 8; break; } p += 8 + sz; }
  const out = new ArrayBuffer(44 + len), v = new DataView(out), w = (o, s) => { for (let i = 0; i < 4; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  w(0, 'RIFF'); v.setUint32(4, 36 + len, true); w(8, 'WAVE'); w(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, len, true);
  new Uint8Array(out, 44).set(u8.subarray(data + off, data + off + len)); return out;
}

const bounded = (value, max) => Number.isFinite(value) ? clamp(value, 0, max) : 0;

// Band-limited exhaust and valve pulses. Phase offsets group the harmonics
// into a sharp attack followed by a longer tail, rather than a square-wave buzz.
function pulse(c, harmonics, skew) {
  const re = new Float32Array(harmonics.length + 1), im = new Float32Array(re.length);
  for (let i = 1; i < re.length; i++) {
    const phase = -skew * Math.atan(i * .7);
    re[i] = harmonics[i - 1] * Math.cos(phase);
    im[i] = harmonics[i - 1] * Math.sin(phase);
  }
  const o = c.createOscillator();
  o.setPeriodicWave(c.createPeriodicWave(re, im));
  return o;
}

function filter(c, type, frequency, q = .707) {
  const node = c.createBiquadFilter();
  node.type = type; node.frequency.value = frequency; node.Q.value = q;
  return node;
}

function gain(c, value, output) {
  const node = c.createGain();
  node.gain.value = value; node.connect(output);
  return node;
}

function engineVoice(c, output) {
  const bus = gain(c, 0, output);
  const exhaust = pulse(c, [1, .64, .44, .31, .21, .16, .11, .08], 2.2);
  const throat = filter(c, 'lowpass', 290);
  const body = gain(c, .52, bus);
  const crank = c.createOscillator(); crank.type = 'triangle';
  const mounts = gain(c, .065, bus);
  const valves = pulse(c, [.07, .10, .23, .45, .58, .64, .41, .26, .17, .1], 1.25);
  const casing = filter(c, 'bandpass', 650, .65);
  const clatter = gain(c, .09, bus);
  const accent = c.createOscillator();
  const uneven = gain(c, .054, body.gain);
  exhaust.connect(throat); throat.connect(body);
  crank.connect(mounts);
  valves.connect(casing); casing.connect(clatter);
  // One subtle cylinder-balance cycle per two crank revolutions.
  accent.connect(uneven);
  exhaust.frequency.value = valves.frequency.value = 25;
  crank.frequency.value = 12.5; accent.frequency.value = 6.25;
  [exhaust, crank, valves, accent].forEach(node => node.start());
  return { bus, exhaust, throat, body, crank, valves, casing, clatter, accent, uneven };
}

function noiseBuffer(c, channels, seconds) {
  const buffer = c.createBuffer(channels, c.sampleRate * seconds, c.sampleRate);
  for (let ch = 0; ch < channels; ch++) {
    const samples = buffer.getChannelData(ch);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
  }
  return buffer;
}

function noiseLoop(c, buffer, output, offset = 0) {
  const source = c.createBufferSource();
  source.buffer = buffer; source.loop = true; source.connect(output); source.start(0, offset);
}

function filteredNoise(c, buffer, type, hz, q, output, offset) {
  const fl = filter(c, type, hz, q), g = gain(c, 0, output);
  noiseLoop(c, buffer, fl, offset); fl.connect(g);
  return { fl, g };
}

function propellerVoice(c, buffer, output) {
  const bus = gain(c, 0, output);
  const blades = pulse(c, [1, .39, .18, .07], 1.65);
  const transom = filter(c, 'lowpass', 380, .65);
  const vibration = gain(c, .4, bus);
  blades.connect(transom); transom.connect(vibration);
  const wash = filteredNoise(c, buffer, 'bandpass', 840, .55, bus, .87);
  const churn = gain(c, 0, wash.g.gain);
  blades.connect(churn);
  blades.frequency.value = 18.75; blades.start();
  return { bus, blades, vibration, wash, churn };
}

// Two different rates avoid a single obvious repeating swell or gust.
function motion(c, param, slow, fast) {
  const depth = gain(c, 0, param);
  for (const [frequency, weight] of [[slow, .7], [fast, .3]]) {
    const oscillator = c.createOscillator(); oscillator.frequency.value = frequency;
    oscillator.connect(gain(c, weight, depth)); oscillator.start();
  }
  return depth.gain;
}

function ambientVoices(c, output) {
  // Wind and water carry independent noise. Water has separate port/starboard
  // texture; engine, horn and wind are centered with no listener dependency.
  const w = noiseBuffer(c, 2, 4);
  const swell = gain(c, 1, output), ripple = gain(c, 1, output);
  const lap = filteredNoise(c, w, 'bandpass', 220, .72, swell, 1.3);
  const spray = filteredNoise(c, w, 'bandpass', 1000, .58, ripple);
  const swellDepth = motion(c, swell.gain, .26, .67);
  const rippleDepth = motion(c, ripple.gain, .36, 1.21);

  const gust = gain(c, 1, output);
  const windCut = filter(c, 'highpass', 75), windTilt = filter(c, 'lowpass', 430, .62);
  const windLevel = gain(c, 0, gust);
  noiseLoop(c, noiseBuffer(c, 1, 4), windCut); windCut.connect(windTilt); windTilt.connect(windLevel);
  const gustDepth = motion(c, gust.gain, .37, .71);
  return { lap, spray, swellDepth, rippleDepth, windLevel, windTilt, gustDepth };
}

export const Snd = {
  ctx: null,
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    const c = this.ctx = new AC();
    this.master = c.createGain(); this.master.gain.value = S.sound ? .9 : 0;
    // مسار صوت المدرّب مستقل عن كتم أصوات المحرك، ومسار البيئة يُخفَض أثناء الكلام
    this.voiceG = c.createGain(); this.voiceG.gain.value = 1.15; this.voiceG.connect(c.destination);
    this.duckG = c.createGain(); this.duckG.connect(this.master);
    // أصوات المحاكاة (المحرك والمروحة والبحر والريح) تمر عبر simG: تُكتم عند أي إيقاف مؤقت أو قائمة أو نهاية تمرين وتعود عند المتابعة
    this.simG = c.createGain(); this.simG.connect(this.duckG);
    const comp = c.createDynamicsCompressor(); this.master.connect(comp); comp.connect(c.destination);
    this.nb = noiseBuffer(c, 1, 2);
    this.engine = engineVoice(c, this.simG);
    this.propeller = propellerVoice(c, this.nb, this.simG);
    this.ambient = ambientVoices(c, this.simG);
    this.intake = filteredNoise(c, this.nb, 'bandpass', 1800, 1.2, this.engine.bus, 1.41);
    const ho = c.createOscillator(), ho2 = c.createOscillator(), hg = c.createGain(); ho.type = ho2.type = 'sawtooth'; ho.frequency.value = 330; ho2.frequency.value = 415; hg.gain.value = 0;
    const hf = c.createBiquadFilter(); hf.type = 'lowpass'; hf.frequency.value = 1800; ho.connect(hf); ho2.connect(hf); hf.connect(hg); hg.connect(this.master); ho.start(); ho2.start(); this.hornG = hg;
  },
  set(p, v, tc = .06) { if (this.ctx) p.setTargetAtTime(v, this.ctx.currentTime, tc); },
  mute(on) { S.sound = !on; if (this.master) this.set(this.master.gain, on ? 0 : .9, .05); },
  // appWind stays in knots. Optional environment: waterSpeed (m/s through water), sea (0–3), paused (mutes the simulation sounds).
  update(b, appWind, horn, environment = undefined) {
    if (!this.ctx) return;
    const quiet = !!environment?.paused; this.set(this.simG.gain, quiet ? 0 : 1, quiet ? .06 : .25);
    const rpm = bounded(b.rpm, 6500), rev = bounded(rpm / 5800, 1), on = b.engineOn ? 1 : 0;
    const firing = Math.max(16, rpm / 30), load = bounded(Math.abs(b.thrust) / 6000, 1);
    const e = this.engine;
    this.set(e.exhaust.frequency, firing); this.set(e.valves.frequency, firing);
    this.set(e.crank.frequency, firing * .5); this.set(e.accent.frequency, firing * .25);
    this.set(e.throat.frequency, 235 + rpm * .185 + load * 360);
    this.set(e.body.gain, .47 + load * .21);
    this.set(e.casing.frequency, 460 + rpm * .18);
    this.set(e.clatter.gain, .08 + rev * .08 + load * .04);
    this.set(e.uneven.gain, .026 + .05 * (1 - rev));
    this.set(e.bus.gain, on * (.24 + rev * .25 + load * .09), on ? .11 : .09);
    this.set(this.intake.g.gain, on * rev * .06); this.set(this.intake.fl.frequency, 900 + rpm * .34);
    const p = this.propeller;
    const engaged = b.gear == null ? load > 0 : b.gear === 'F' || b.gear === 'R';
    const reverse = b.gear === 'R' || (b.gear == null && b.thrust < 0);
    // Three blades on a nominal 2:1 reduction; unlike engine firing this stops in neutral.
    this.set(p.blades.frequency, Math.max(12, rpm * 3 / 120));
    this.set(p.bus.gain, on && engaged ? (.05 + .11 * rev + .14 * load) : 0, .13);
    const turbulence = load * (.4 + .6 * rev) * (reverse ? 1.35 : 1);
    this.set(p.vibration.gain, reverse ? .36 : .4);
    this.set(p.wash.fl.frequency, 550 + rpm * .15 + turbulence * 420);
    this.set(p.wash.g.gain, .08 + turbulence * .56);
    this.set(p.churn.gain, turbulence * .28);
    const speed = bounded(Number.isFinite(environment?.waterSpeed) ? environment.waterSpeed : Math.hypot(b.u, b.v), 24);
    const sea = bounded(environment?.sea ?? S.sea, 3) / 3;
    const glide = bounded(speed / 18, 1), wind = bounded(appWind, 28), breeze = wind / 28;
    const a = this.ambient;
    this.set(a.lap.g.gain, .022 + sea * .12 + glide * .057, .26);
    this.set(a.lap.fl.frequency, 200 + sea * 130 + speed * 21, .24);
    this.set(a.swellDepth, .13 + sea * .42, .35);
    this.set(a.spray.g.gain, .006 + sea * .044 + glide ** 1.25 * .19, .22);
    this.set(a.spray.fl.frequency, 850 + speed * 65 + sea * 260, .22);
    this.set(a.rippleDepth, .18 + sea * .18 + glide * .12, .3);
    this.set(a.windLevel.gain, breeze ** 1.18 * .26, .31);
    this.set(a.windTilt.frequency, 330 + wind * 66, .27);
    this.set(a.gustDepth, .19 + breeze * .25, .4);
    this.set(this.hornG.gain, horn ? .22 : 0, .02);
  },
  tone(f, d, type = 'sine', v = .2, f2, delay = 0) {
    if (!this.ctx) return; const c = this.ctx, t = c.currentTime + delay, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + d);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + .01); g.gain.exponentialRampToValueAtTime(.001, t + d);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + d + .05);
  },
  thud(p) { if (!this.ctx) return; const c = this.ctx, t = c.currentTime, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.nb; f.type = 'lowpass'; f.frequency.value = 260 + p * 300; g.gain.setValueAtTime(clamp(p / 2, .15, .9), t); g.gain.exponentialRampToValueAtTime(.001, t + .45);
    s.connect(f); f.connect(g); g.connect(this.master); s.start(t, Math.random()); s.stop(t + .5); this.tone(60, .3, 'sine', clamp(p / 3, .1, .5), 35); },
  click() { this.tone(1400, .04, 'square', .06); },
  ok() { this.tone(880, .15, 'sine', .15); this.tone(1320, .25, 'sine', .13, 0, .1); },
  warn() { this.tone(520, .18, 'square', .1); this.tone(390, .25, 'square', .1, 0, .2); },
  alarm() { for (let i = 0; i < 3; i++) this.tone(980, .14, 'square', .12, 0, i * .22); },
  done() { [523, 659, 784, 1046].forEach((f, i) => this.tone(f, .4, 'triangle', .14, 0, i * .12)); },
  // ---------- صوت المدرّب ----------
  // 1) مقاطع مسجّلة مسبقًا بصوت بشري عصبي (Piper من GitHub) في audio/<lang>/ — تعمل دون إنترنت وفي النظارة.
  // 2) إن لم يوجد مقطع للعبارة: أفضل صوت بشري في النظام (أصوات Microsoft Natural/Neural أو Google) عبر speechSynthesis.
  voiceMap: null, voiceBufs: new Map(), voiceSeq: 0, voiceSrc: null, lastSpoken: '',
  // يُفضَّل ملف WAV واحد مجمّع لكل لغة (pack.wav + فهرس pack.json) — طلب واحد ثم قص كل مقطع؛ وإلا ملفات منفصلة حسب manifest.json
  async loadVoices() {
    this.voiceMap = {};
    try { const r = await fetch(`audio/${LANG}/pack.json`, { cache: 'no-cache' }); if (r.ok) { this.pack = await r.json(); for (const k in this.pack) this.voiceMap[k] = true; } } catch (e) { /* */ }
    if (!this.pack) try { const r = await fetch(`audio/${LANG}/manifest.json`, { cache: 'no-cache' }); if (r.ok) this.voiceMap = await r.json(); } catch (e) { /* */ }
    return Object.keys(this.voiceMap).length;
  },
  async clip(text) {
    const k = lineKey(text); if (!this.voiceMap || !this.voiceMap[k] || !this.ctx) return null;
    if (this.voiceBufs.has(k)) return this.voiceBufs.get(k);
    try {
      let ab;
      if (this.pack) { this.packBin = this.packBin || fetch(`audio/${LANG}/pack.wav`).then(r => r.arrayBuffer()); const [o, n] = this.pack[k]; ab = wavSlice(await this.packBin, o, n); }
      else ab = await (await fetch(`audio/${LANG}/${this.voiceMap[k]}`)).arrayBuffer();
      const buf = await this.ctx.decodeAudioData(ab); this.voiceBufs.set(k, buf); return buf;
    } catch (e) { return null; }
  },
  stopVoice() { this.voiceSeq++; this.speaking = false; this.voiceQ = []; try { this.voiceSrc && this.voiceSrc.stop(); } catch (e) { /* */ } this.voiceSrc = null; try { window.speechSynthesis && speechSynthesis.cancel(); } catch (e) { /* */ } },
  say(text) { return this.sayParts([text]); },
  // عبارة تنتظر انتهاء كلام المدرّب الحالي بدل أن تقطعه (مثل أول خطوة بعد شرح التمرين)
  queue(text) { if (!S.voice) return; if (!this.speaking) return this.say(text); (this.voiceQ = this.voiceQ || []).push(text); },
  voiceDone(seq) { if (seq !== this.voiceSeq) return; this.speaking = false; const q = this.voiceQ; if (q && q.length) { const t = q.shift(); this.sayParts([t], true); } },
  // ينطق عدة عبارات متتالية؛ keepQ يُبقي العبارات المنتظرة
  async sayParts(parts, keepQ) {
    if (!S.voice) return;
    const q = this.voiceQ; this.stopVoice(); if (keepQ) this.voiceQ = q; const seq = this.voiceSeq; this.lastSpoken = parts.join(' '); this.speaking = true;
    if (!this.voiceMap) await this.loadVoices();
    const bufs = []; for (const p of parts) { const b = await this.clip(p); if (!b) { bufs.length = 0; break; } bufs.push(b); }
    if (seq !== this.voiceSeq) return;
    if (bufs.length) { this.lastMode = 'clip'; this.voiceDuck(true); for (const b of bufs) { if (seq !== this.voiceSeq) return; await this.playBuf(b); } if (seq === this.voiceSeq) { this.voiceDuck(false); this.voiceDone(seq); } return; }
    this.lastMode = 'tts'; this.tts(parts.join(' '), () => this.voiceDone(seq));
  },
  playBuf(buf) {
    return new Promise(res => {
      const s = this.ctx.createBufferSource(); s.buffer = buf; s.connect(this.voiceG); s.onended = res; this.voiceSrc = s; s.start();
    });
  },
  // خفض صوت المحرك أثناء كلام المدرّب ليكون واضحًا
  voiceDuck(on) { if (this.duckG) this.set(this.duckG.gain, on ? .45 : 1, .15); },
  tts(text, onEnd0) {
    // onEnd مرة واحدة فقط، مع مهلة احتياطية إن لم يُطلق المتصفح حدث النهاية
    let fired = false; const onEnd = onEnd0 && (() => { if (!fired) { fired = true; onEnd0(); } });
    if (onEnd) setTimeout(onEnd, 1500 + text.length * 110);
    if (!window.speechSynthesis) return;
    try {
      const lang = EN ? 'en' : 'ar', vs = speechSynthesis.getVoices().filter(v => v.lang && v.lang.toLowerCase().startsWith(lang));
      const v = vs.find(v => /natural|neural|online/i.test(v.name)) || vs.find(v => /google/i.test(v.name)) || vs[0];
      const u = new SpeechSynthesisUtterance(text); u.lang = v ? v.lang : (EN ? 'en-US' : 'ar-SA'); if (v) u.voice = v; u.rate = EN ? 1 : .95;
      if (onEnd) { u.onend = onEnd; u.onerror = onEnd; }
      speechSynthesis.speak(u);
    } catch (e) { if (onEnd) onEnd(); /* القراءة الصوتية غير متاحة */ }
  },

};
