// استيراد صوت المدرّب البشري (أداة تطوير، عبر الخادم المحلي tools/serve.py):
// يفتح المحاكي بالرابط  http://localhost:8780/?lang=ar#voiceimport  (أو lang=en)
// يقرأ tools/_voice/<lang>/index.json  { "مفتاح العبارة": "ملف.mp3", ... } — تسجيلات بشرية (ElevenLabs أو غيرها)
// ثم: فك الترميز، قص الصمت في الطرفين، تسوية المستوى، تحويل إلى 24 kHz أحادي،
// وحفظ ملف مجمّع واحد audio/<lang>/pack.wav + pack.json يعمل دون إنترنت.
import { LANG } from '../i18n.js';
import { collectLines, lineKey } from './lines.js';

const RATE = 24000, SRC = `/tools/_voice/${LANG}/`;

function wavHeader(bytes) {
  const v = new DataView(new ArrayBuffer(44)), w = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  w(0, 'RIFF'); v.setUint32(4, 36 + bytes, true); w(8, 'WAVE'); w(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, RATE, true); v.setUint32(28, RATE * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, bytes, true);
  return v.buffer;
}

async function toMono24k(ab) {
  const tmp = new OfflineAudioContext(1, 1, RATE), dec = await tmp.decodeAudioData(ab);
  const ctx = new OfflineAudioContext(1, Math.ceil(dec.duration * RATE), RATE), s = ctx.createBufferSource();
  s.buffer = dec; s.connect(ctx.destination); s.start();
  return (await ctx.startRendering()).getChannelData(0);
}

function tidy(pcm) {
  // قص الصمت: عتبة نسبية من القمة، مع هامش 60 ms قبل الكلام و 120 ms بعده
  let peak = 1e-6; for (const x of pcm) peak = Math.max(peak, Math.abs(x));
  const th = peak * .02; let a = 0, b = pcm.length - 1;
  while (a < b && Math.abs(pcm[a]) < th) a++; while (b > a && Math.abs(pcm[b]) < th) b--;
  a = Math.max(0, a - RATE * .06 | 0); b = Math.min(pcm.length, b + RATE * .12 | 0);
  const out = pcm.slice(a, b), g = .89 / peak, fade = Math.min(out.length >> 2, RATE * .01 | 0);
  for (let i = 0; i < out.length; i++) out[i] *= g * Math.min(1, i / fade, (out.length - 1 - i) / fade);
  return out;
}

const save = (path, body) => fetch('/__save?path=' + encodeURIComponent(path), { method: 'POST', body }).then(r => { if (!r.ok) throw new Error('save ' + path + ' ' + r.status); });

export async function importVoices(app, onProgress = () => {}) {
  const index = await (await fetch(SRC + 'index.json', { cache: 'no-cache' })).json();
  const lines = collectLines(app), missing = lines.filter(l => !index[lineKey(l)]);
  if (missing.length) throw new Error('missing recordings: ' + missing.join(' | '));
  const pack = {}, parts = []; let off = 0, secs = 0;
  for (let i = 0; i < lines.length; i++) {
    const k = lineKey(lines[i]); if (pack[k]) continue;
    const pcm = tidy(await toMono24k(await (await fetch(SRC + index[k])).arrayBuffer()));
    const b = new Int16Array(pcm.length); for (let j = 0; j < pcm.length; j++) b[j] = Math.max(-1, Math.min(1, pcm[j])) * 32767;
    const u8 = new Uint8Array(b.buffer); pack[k] = [off, u8.length]; off += u8.length; parts.push(u8); secs += pcm.length / RATE;
    onProgress(i + 1, lines.length, lines[i]);
  }
  await save(`audio/${LANG}/pack.wav`, new Blob([wavHeader(off), ...parts]));
  await save(`audio/${LANG}/pack.json`, JSON.stringify(pack));
  const manifest = {}; for (const k in pack) manifest[k] = 'pack.wav'; await save(`audio/${LANG}/manifest.json`, JSON.stringify(manifest));
  return { lang: LANG, lines: Object.keys(pack).length, seconds: Math.round(secs), bytes: off };
}
