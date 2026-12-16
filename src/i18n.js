// اللغة: العربية (افتراضي) أو الإنجليزية — T('نص عربي', 'English text') يعيد النص بلغة الواجهة الحالية.
import { S } from './settings.js';

const q = new URLSearchParams(location.search).get('lang');
export const LANG = q === 'en' || q === 'ar' ? q : (S.lang === 'en' ? 'en' : 'ar');
export const EN = LANG === 'en';
export const T = (ar, en) => (EN ? en : ar);
document.documentElement.lang = LANG;
document.documentElement.dir = EN ? 'ltr' : 'rtl';
document.title = EN ? 'Fast Boat Training Simulator' : 'محاكي تدريب الزوارق السريعة';
