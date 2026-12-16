// إعدادات المدرّب والجهاز — تُحفظ في المتصفح
import { store } from './util.js';

export const DEFAULTS = {
  trainee: '',
  region: 'A',        // نظام IALA: A (أوروبا، الخليج، أفريقيا، آسيا عدا الفلبين/كوريا/اليابان) أو B (الأمريكتان، اليابان، كوريا، الفلبين)
  tod: 'day',         // day | dusk | night
  windKn: 8, windFrom: 220,
  curKn: 0.5, curTo: 80,
  sea: 1,             // 0 هادئ، 1 خفيف، 2 متوسط، 3 مضطرب
  fog: 0,             // 0..1 ضعف الرؤية
  voice: true, sound: true,
  comfort: 0.35,      // نسبة نقل ميلان الزورق إلى رأس المتدرب في الواقع الافتراضي (0 = أفق ثابت)
  vignette: true,
  quality: 'auto',    // auto | high | low
  view: 'helm',       // helm | chase | top
  projector: false, projW: 3.6, projH: 2.0, projD: 3.0, // أبعاد شاشة البروجكتر ومسافة المتدرب بالأمتار
  showRoom: true,     // إظهار حدود غرفة 4×5 م في الواقع الافتراضي
  roomW: 4, roomL: 5,
  speedLimit: 5,      // حد السرعة داخل الميناء بالعقدة
  passMark: 75,
  vrMenuScale: 1, vrMenuDist: 1.3, // حجم قائمة النظارة وبعدها (يغيّرهما المتدرب من شريط القائمة أو بالعصا)
  lang: 'ar',         // لغة الواجهة والصوت: ar | en
};

export const S = Object.assign({}, DEFAULTS, store.get('settings', {}));
export const saveSettings = () => store.set('settings', S);
export const resetSettings = () => { const t = S.trainee; Object.assign(S, DEFAULTS, { trainee: t }); saveSettings(); };
