// مولّد أصوات المدرّب (أداة تطوير تعمل مرة واحدة على الكمبيوتر عبر start.bat):
// يفتح المحاكي بالرابط  http://localhost:8080/?lang=ar#voicebuild  (أو lang=en)
// فيولّد كل عبارات المدرّب بصوت بشري عصبي من Piper (github.com/rhasspy/piper) داخل المتصفح:
//   - تحويل النص إلى وحدات صوتية: piper-phonemize (espeak-ng) مبني WebAssembly
//   - النموذج الصوتي: onnxruntime-web (github.com/microsoft/onnxruntime)
// ثم يحفظ المقاطع في audio/<lang>/ عبر الخادم المحلي، مع ملف manifest.json.
import { LANG, EN } from '../i18n.js';
import { collectLines, lineKey, normText } from './lines.js';
import { SPOKEN } from './tashkeel.js';

const BASE = '/tools/_build/';
const MODEL = EN ? 'en_US-joe-medium' : 'ar_JO-kareem-medium';
const OUT_RATE = 16000;

async function phonemizer() {
  const { createPiperPhonemize } = await import(BASE + 'web/piper_phonemize.mjs');
  return (text, voice) => new Promise((resolve, reject) => {
    createPiperPhonemize({
      print: d => resolve(JSON.parse(d).phoneme_ids), printErr: m => reject(new Error(m)),
      locateFile: u => BASE + 'web/' + (u.endsWith('.wasm') ? 'piper_phonemize.wasm' : u.endsWith('.data') ? 'piper_phonemize.data' : u),
    }).then(m => m.callMain(['-l', voice, '--input', JSON.stringify([{ text }]), '--espeak_data', '/espeak-ng-data']));
  });
}

function chunks(text) { // جمل قصيرة ليتنفس المتكلم بينها
  const out = []; for (const s of text.match(/[^.!?؟…]+[.!?؟…]*/g) || [text]) { const t = s.trim(); if (t) out.push(t); } return out;
}

function wav(pcm, rate) {
  const v = new DataView(new ArrayBuffer(44 + pcm.length * 2)), w = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  w(0, 'RIFF'); v.setUint32(4, 36 + pcm.length * 2, true); w(8, 'WAVE'); w(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, pcm.length * 2, true);
  for (let i = 0; i < pcm.length; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, pcm[i])) * 32767, true);
  return v.buffer;
}

async function resample(pcm, from, to) {
  const ctx = new OfflineAudioContext(1, Math.ceil(pcm.length * to / from), to), b = ctx.createBuffer(1, pcm.length, from);
  b.copyToChannel(pcm, 0); const s = ctx.createBufferSource(); s.buffer = b; s.connect(ctx.destination); s.start();
  return (await ctx.startRendering()).getChannelData(0);
}

const save = (path, body) => fetch('/__save?path=' + encodeURIComponent(path), { method: 'POST', body }).then(r => { if (!r.ok) throw new Error('save ' + path + ' ' + r.status); });

export async function buildVoices(app, onProgress = () => {}) {
  const t0 = performance.now();
  const ort = await import(BASE + 'web/ort.wasm.min.mjs');
  ort.env.wasm.wasmPaths = BASE + 'web/'; ort.env.wasm.numThreads = 1;
  const cfg = await (await fetch(BASE + MODEL + '.onnx.json')).json();
  const sess = await ort.InferenceSession.create(BASE + MODEL + '.onnx', { executionProviders: ['wasm'] });
  const phon = await phonemizer(), rate = cfg.audio.sample_rate, inf = cfg.inference;
  const lines = collectLines(app), manifest = {}, missing = [], packs = [];
  let secs = 0;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i], spoken = SPOKEN[LANG][normText(line)] || (EN ? line : (missing.push(line), line));
    const parts = [];
    for (const c of chunks(spoken)) {
      const ids = await phon(c, cfg.espeak.voice);
      const feeds = { input: new ort.Tensor('int64', BigInt64Array.from(ids.map(BigInt)), [1, ids.length]), input_lengths: new ort.Tensor('int64', BigInt64Array.from([BigInt(ids.length)])),
        scales: new ort.Tensor('float32', Float32Array.from([inf.noise_scale, inf.length_scale * (EN ? 1 : 1.06), inf.noise_w])) };
      const out = await sess.run(feeds); parts.push(out.output.data, new Float32Array(Math.round(rate * .22)));
    }
    const len = parts.reduce((s, p) => s + p.length, 0), pcm = new Float32Array(len + Math.round(rate * .05)); let o = Math.round(rate * .05);
    for (const p of parts) { pcm.set(p, o); o += p.length; }
    const peak = pcm.reduce((m, x) => Math.max(m, Math.abs(x)), 1e-6); for (let k = 0; k < pcm.length; k++) pcm[k] *= .92 / peak; // تسوية مستوى الصوت
    const out = await resample(pcm, rate, OUT_RATE), key = lineKey(line);
    const w = wav(out, OUT_RATE); packs.push([key, w]);
    await save(`audio/${LANG}/${key}.wav`, w); manifest[key] = key + '.wav'; secs += out.length / OUT_RATE;
    onProgress(i + 1, lines.length, line);
  }
  await save(`audio/${LANG}/manifest.json`, JSON.stringify(manifest));
  // ملف WAV مجمّع واحد (pack.wav + pack.json) يُحمّل بطلب واحد
  const index = {}; let off = 0; const pcms = []; for (const [k, w] of packs) { const p = new Uint8Array(w, 44); index[k] = [off, p.length]; off += p.length; pcms.push(p); }
  const all = new Uint8Array(off); let o2 = 0; for (const p of pcms) { all.set(p, o2); o2 += p.length; }
  const hdr = new Uint8Array(wav(new Float32Array(0), OUT_RATE)); const dv = new DataView(hdr.buffer); dv.setUint32(4, 36 + off, true); dv.setUint32(40, off, true);
  await save(`audio/${LANG}/pack.wav`, new Blob([hdr, all])); await save(`audio/${LANG}/pack.json`, JSON.stringify(index));
  return { lang: LANG, lines: lines.length, seconds: Math.round(secs), missingTashkeel: missing, ms: Math.round(performance.now() - t0) };
}
