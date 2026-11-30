// Verification Phase C: mutashabihat (similar verses).
// Cross-checks the curated srmdnPairs (283) for:
//  1) reference validity (both ayahs exist, in range)
//  2) normalized similarity distribution (flags very-low pairs for human review)
//  3) corroboration against a SECOND independent dataset (Waqar/Quran_Mutashabihat)
//  4) grounding of the Quranic phrases quoted in each note (must appear in the ayah)
// Low similarity / ungrounded quotes are CANDIDATES FOR REVIEW, not auto-errors.
// Run: npx tsx scripts/verify/verify-mutashabihat.ts
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { quranData } from '../../data/quran';
import { srmdnPairs, srmdnCategories } from '../../data/mutashabihat-from-srmdn';
import { mutashabihatByAyah } from '../../data/mutashabihat-from-waqar';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const ayahMap = new Map<string, string>();
for (const s of quranData) for (const a of s.ayahs) ayahMap.set(`${s.id}:${a.ayahNumber}`, a.text);

function nk(s: string): string {
  return s
    .replace(/[\u064B-\u0652\u0653-\u0655\u0670]/g, '')
    .replace(/[\u06D6-\u06DC\u06DF-\u06E8\u06E9\u06EA\u06ED]/g, '')
    .replace(/[\u0640\u200B\u00AD\uFEFF]/g, '')
    .replace(/[\u0622\u0623\u0625\u0671\u0672\u0673]/g, '\u0627')
    .replace(/\u0649/g, '\u064A')
    .replace(/[\u0621\u0654\u0655]/g, '')
    .trim();
}
function tokens(s: string): string[] { return nk(s).split(/\s+/).filter(Boolean); }
function jaccard(a: string, b: string): number {
  const A = new Set(tokens(a)), B = new Set(tokens(b));
  if (A.size === 0 || B.size === 0) return 0;
  let inter = 0; for (const t of A) if (B.has(t)) inter++;
  return inter / (A.size + B.size - inter);
}
// Shared "content" tokens (length>=3) — filters out bare conjunctions (و/ل/ب).
function sharedContent(a: string, b: string): string[] {
  const B = new Set(tokens(b));
  return [...new Set(tokens(a))].filter((t) => t.length >= 3 && B.has(t));
}

// Build unordered pair set from the independent Waqar dataset.
const waqarPairs = new Set<string>();
const key = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);
for (const [base, groups] of Object.entries(mutashabihatByAyah)) {
  for (const grp of groups) for (const m of grp) waqarPairs.add(key(base, `${m.surahId}:${m.ayahNumber}`));
}

const catIds = new Set(srmdnCategories.map((c) => c.id));
const refErrors: string[] = [];
const lowSim: Array<{ pair: string; sim: number; shared: number; category: string }> = [];
const noSharedContent: string[] = [];
const quoteFail: Array<{ pair: string; quote: string }> = [];
const quotesInNone = quoteFail; // alias for clarity below
let corroborated = 0, notCorroborated = 0;
let quotesChecked = 0, quotesFound = 0;

for (const p of srmdnPairs) {
  const t1 = ayahMap.get(p.ayah1), t2 = ayahMap.get(p.ayah2);
  if (t1 === undefined || t2 === undefined) { refErrors.push(`${p.ayah1} <=> ${p.ayah2}`); continue; }
  if (waqarPairs.has(key(p.ayah1, p.ayah2))) corroborated++; else notCorroborated++;
  const sim = jaccard(t1, t2);
  const shared = sharedContent(t1, t2);
  if (shared.length === 0) noSharedContent.push(`${p.ayah1}<=>${p.ayah2}`);
  if (sim < 0.30) lowSim.push({ pair: `${p.ayah1}<=>${p.ayah2}`, sim: Math.round(sim * 100) / 100, shared: shared.length, category: p.category });
  // quote grounding: extract Arabic-quoted phrases (straight, curly, or « » quotes)
  const quoted = [...p.noteAr.matchAll(/["\u201C\u00AB]([^"\u201D\u00BB]{4,})["\u201D\u00BB]/g)].map((m) => m[1]);
  for (const q of quoted) {
    const nq = nk(q);
    if (!nq || /[A-Za-z]/.test(q)) continue;
    quotesChecked++;
    const in1 = nk(t1).includes(nq), in2 = nk(t2).includes(nq);
    if (in1 || in2) quotesFound++;
    else quotesInNone.push({ pair: `${p.ayah1}<=>${p.ayah2}`, quote: q });
  }
}
const badCats = [...new Set(srmdnPairs.map((p) => p.category))].filter((c) => !catIds.has(c));

const out = {
  checkedAt: new Date().toISOString(),
  totalPairs: srmdnPairs.length,
  referenceErrors: refErrors.length,
  corroboratedByWaqar: corroborated,
  notCorroboratedByWaqar: notCorroborated,
  corroborationPct: Math.round((corroborated / srmdnPairs.length) * 100),
  pairsWithNoSharedContentWord: noSharedContent.length,
  lowSimilarityPairs: lowSim.length,
  quotesChecked, quotesFound, quotesNotGrounded: quoteFail.length,
  invalidCategories: badCats,
  noSharedContentSample: noSharedContent.slice(0, 15),
  lowSimSample: lowSim.slice(0, 10),
  quoteNotGroundedSample: quoteFail.slice(0, 15),
};
console.log(JSON.stringify(out, null, 2));
fs.writeFileSync(path.join(__dirname, 'mutashabihat-check.json'),
  JSON.stringify({ ...out, refErrors, noSharedContent, lowSim, quoteNotGrounded: quoteFail }, null, 2));
console.log('Wrote scripts/verify/mutashabihat-check.json');
