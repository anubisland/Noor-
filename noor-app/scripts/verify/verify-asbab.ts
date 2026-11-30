// Verification Phase D: asbab al-nuzul.
// Deterministic checks (NOT authenticity of narrations — that is a scholar's domain):
//  1) every surahId/ayah reference is valid and within the surah's ayah range
//  2) any Quranic text quoted inside { } or ﴿ ﴾ in the narrative is grounded in the
//     cited ayah(s) (or at least the cited surah) after normalization.
// Ungrounded quotes are CANDIDATES FOR REVIEW (may be paraphrase or misquote).
// Run: npx tsx scripts/verify/verify-asbab.ts
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { quranData } from '../../data/quran';
import { surahsMetadata } from '../../data/metadata';
import { asbabData } from '../../data/asbab-nuzul';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const versesCount = new Map<number, number>();
for (const m of surahsMetadata) versesCount.set(m.id, m.versesCount);
const ayahText = new Map<string, string>();
const surahNorm = new Map<number, string>(); // whole-surah normalized text for loose grounding
for (const s of quranData) {
  const parts: string[] = [];
  for (const a of s.ayahs) { ayahText.set(`${s.id}:${a.ayahNumber}`, a.text); parts.push(a.text); }
  surahNorm.set(s.id, nk(parts.join(' ')));
}
function nk(s: string): string {
  return s
    .replace(/[\u064B-\u0652\u0653-\u0655\u0670]/g, '')
    .replace(/[\u06D6-\u06DC\u06DF-\u06E8\u06E9\u06EA\u06ED]/g, '')
    .replace(/[\u0640\u200B\u00AD\uFEFF]/g, '')
    .replace(/[\u0622\u0623\u0625\u0671\u0672\u0673]/g, '\u0627')
    .replace(/\u0649/g, '\u064A')
    .replace(/[\u0621\u0654\u0655]/g, '')
    .replace(/[{}()\u066B\u066C\u066A\u066D\u066E\u066F\u06F0-\u06F9]/g, '') // braces + ayah-number marks
    .replace(/\s+/g, ' ').trim();
}

const refErrors: string[] = [];
const badSurah: number[] = [];
const quoteFail: Array<{ ref: string; quote: string }> = [];
let quotesChecked = 0, quotesFound = 0;
let totalOccasions = 0;

for (const e of asbabData) {
  const vc = versesCount.get(e.surahId);
  if (!vc) { badSurah.push(e.surahId); continue; }
  for (const a of e.ayahs) {
    if (a < 1 || a > vc) refErrors.push(`${e.surahId}:${a} (range 1..${vc})`);
  }
  const surahN = surahNorm.get(e.surahId) || '';
  const citedNorm = e.ayahs.map((a) => nk(ayahText.get(`${e.surahId}:${a}`) || '')).join(' ');
  for (const occ of e.occasions) {
    totalOccasions++;
    // Quranic quotes are wrapped in { } or ﴿ ﴾.
    const quoted = [...occ.matchAll(/[\u007B\uFE5B\uFF5B\u066D]([^\u007D\uFE5E\uFF5D]{8,})[\u007D\uFE5D\uFF5D]/g)].map((m) => m[0]);
    const quoted2 = [...occ.matchAll(/\{([^}]{8,})\}/g)].map((m) => m[1]);
    for (const raw of [...quoted, ...quoted2]) {
      const nq = nk(raw).trim();
      if (!nq || /[A-Za-z]/.test(raw)) continue;
      quotesChecked++;
      if (citedNorm.includes(nq) || surahN.includes(nq)) quotesFound++;
      else quoteFail.push({ ref: `${e.surahId}:${e.ayahs.join(',')}`, quote: nq.slice(0, 60) });
    }
  }
}

const out = {
  checkedAt: new Date().toISOString(),
  entries: asbabData.length,
  surahsCovered: new Set(asbabData.map((e) => e.surahId)).size,
  totalOccasions,
  invalidSurahs: badSurah.length,
  invalidAyahRefs: refErrors.length,
  quotesChecked, quotesFound, quotesNotGrounded: quoteFail.length,
  invalidAyahRefsSample: refErrors.slice(0, 20),
  quoteNotGroundedSample: quoteFail.slice(0, 15),
};
console.log(JSON.stringify(out, null, 2));
fs.writeFileSync(path.join(__dirname, 'asbab-check.json'),
  JSON.stringify({ ...out, refErrors, quoteNotGrounded: quoteFail }, null, 2));
console.log('Wrote scripts/verify/asbab-check.json');
