// Verification Phase A: verify data/quran.ts against TWO independent providers of
// the Tanzil Uthmani text. An ayah is "confirmed" if it matches EITHER provider at
// the letter level after orthographic normalization; only ayahs matching NEITHER
// are real anomalies requiring human review.
// Providers: api.quran.com (text_uthmani) + api.alquran.cloud (quran-uthmani).
// Run: npx tsx scripts/verify/verify-quran.ts
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { quranData } from '../../data/quran';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CACHE_DIR = path.join(__dirname, 'cache');
const cacheFile = (n: string) => path.join(CACHE_DIR, n + '.json');

function stripMarks(s: string): string {
  return s
    .replace(/[\u064B-\u0652\u0653-\u0655\u0670]/g, '')
    .replace(/[\u06D6-\u06DC\u06DF-\u06E8\u06E9\u06EA\u06ED]/g, '')
    .replace(/[\u0640\u200B\u00AD\uFEFF]/g, '')
    .trim();
}
function letterKey(s: string): string {
  return stripMarks(s)
    .replace(/[\u0622\u0623\u0625\u0671\u0672\u0673]/g, '\u0627')
    .replace(/\u0649/g, '\u064A')
    .replace(/[\u0621\u0654\u0655]/g, '');
}
// Strip a prepended 4-word Basmala (alquran.cloud puts it on the first ayah).
function stripBismillah(text: string): string {
  const toks = text.replace(/^[\uFEFF\s]+/, '').split(/\s+/);
  if (toks.length > 4 && letterKey(toks[0]).includes('بسم')) return toks.slice(4).join(' ');
  return text.trim();
}

async function fetchAlquran(): Promise<Record<string, string>> {
  const f = cacheFile('canonical-alquran-uthmani');
  if (fs.existsSync(f)) return JSON.parse(fs.readFileSync(f, 'utf8'));
  const res = await fetch('https://api.alquran.cloud/v1/quran/quran-uthmani');
  if (!res.ok) throw new Error('alquran.cloud ' + res.status);
  const json = await res.json();
  const map: Record<string, string> = {};
  for (const s of json.data.surahs) for (const a of s.ayahs) map[`${s.number}:${a.numberInSurah}`] = a.text;
  fs.mkdirSync(CACHE_DIR, { recursive: true });
  fs.writeFileSync(f, JSON.stringify(map));
  return map;
}
async function fetchQurancom(): Promise<Record<string, string>> {
  const f = cacheFile('canonical-qurancom-uthmani');
  if (fs.existsSync(f)) return JSON.parse(fs.readFileSync(f, 'utf8'));
  const map: Record<string, string> = {};
  for (let s = 1; s <= 114; s++) {
    const res = await fetch(`https://api.quran.com/api/v4/verses/by_chapter/${s}?fields=text_uthmani&per_page=5000`);
    if (!res.ok) throw new Error(`quran.com surah ${s}: ${res.status}`);
    const j = await res.json();
    for (const v of j.verses) map[`${s}:${v.verse_number}`] = v.text_uthmani;
  }
  fs.mkdirSync(CACHE_DIR, { recursive: true });
  fs.writeFileSync(f, JSON.stringify(map));
  return map;
}

(async () => {
  const alquran = await fetchAlquran();
  const qcom = await fetchQurancom();
  let appAyahs = 0, both = 0, one = 0;
  const anomalies: Array<{ k: string; app: string; aq: string; qc: string }> = [];
  const alquranOnlyDiff: string[] = [];
  const qurancomOnlyDiff: string[] = [];

  for (const surah of quranData) {
    for (const ayah of surah.ayahs) {
      appAyahs++;
      const k = `${surah.id}:${ayah.ayahNumber}`;
      const firstNonFatiha = ayah.ayahNumber === 1 && surah.id !== 1 && surah.id !== 9;
      const appK = letterKey(ayah.text);
      const aqRaw = alquran[k] ?? '';
      const qcRaw = qcom[k] ?? '';
      const aqK = letterKey(firstNonFatiha ? stripBismillah(aqRaw) : aqRaw);
      const qcK = letterKey(firstNonFatiha ? stripBismillah(qcRaw) : qcRaw);
      const mApp_aq = appK === aqK;
      const mApp_qc = appK === qcK;
      if (mApp_aq && mApp_qc) both++;
      else if (mApp_aq || mApp_qc) {
        one++;
        if (!mApp_aq) alquranOnlyDiff.push(k);   // provider alquran diverges from app+quran.com
        if (!mApp_qc) qurancomOnlyDiff.push(k);  // provider quran.com diverges from app+alquran
      } else {
        anomalies.push({ k, app: ayah.text, aq: aqRaw, qc: qcRaw });
      }
    }
  }
  const summary = {
    checkedAt: new Date().toISOString(),
    providers: ['api.quran.com text_uthmani', 'api.alquran.cloud quran-uthmani'],
    appAyahs, appSurahs: quranData.length,
    matchesBothProviders: both,
    matchesOneProvider: one,
    anomalies_matchNeither: anomalies.length,
    alquranProviderOnlyDiffs: alquranOnlyDiff.length,
    qurancomProviderOnlyDiffs: qurancomOnlyDiff.length,
  };
  console.log(JSON.stringify(summary, null, 2));
  console.log('alquran-only provider diffs (first 15):', alquranOnlyDiff.slice(0, 15));
  console.log('quran.com-only provider diffs (first 15):', qurancomOnlyDiff.slice(0, 15));
  if (anomalies.length) {
    console.log('ANOMALIES matching NEITHER provider:');
    for (const m of anomalies.slice(0, 30)) console.log(' ', m.k, '\n   app:', m.app, '\n   aq:', m.aq, '\n   qc:', m.qc);
  }
  fs.writeFileSync(path.join(__dirname, 'quran-mismatches.json'),
    JSON.stringify({ summary, anomalies, alquranOnlyDiff, qurancomOnlyDiff }, null, 2));
  console.log('Wrote scripts/verify/quran-mismatches.json');
})();
