// Generate grounded mutashabihat pairs from the Waqar enumeration, with an
// auto-derived difference note computed from the (verified) Quran text itself.
// Preview mode first (no write) to inspect note quality. Run: npx tsx scripts/generate-mutashabihat-waqar-pairs.mjs
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { quranData } from '../data/quran';
import { mutashabihatByAyah } from '../data/mutashabihat-from-waqar';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const out = path.join(__dirname, '../data/mutashabihat-waqar-pairs.ts');

const ayahText = new Map<string, string>();
for (const s of quranData) for (const a of s.ayahs) ayahText.set(`${s.id}:${a.ayahNumber}`, a.text);

// Normalized token stream (keep word order), for diffing.
function toks(s: string): string[] {
  return s
    .replace(/[\u064B-\u0652\u0653-\u0655\u0670]/g, '')
    .replace(/[\u06D6-\u06DC\u06DF-\u06E8\u06E9\u06EA\u06ED]/g, '')
    .replace(/[\u0640\u200B\u00AD\uFEFF]/g, '')
    .trim().split(/\s+/).filter(Boolean);
}

// Build unique unordered pairs.
const seen = new Set<string>();
const pairs: { ayah1: string; ayah2: string }[] = [];
for (const [base, groups] of Object.entries(mutashabihatByAyah)) {
  if (!ayahText.has(base)) continue;
  for (const grp of groups) for (const m of grp) {
    const other = `${m.surahId}:${m.ayahNumber}`;
    if (!ayahText.has(other)) continue;
    const k = base < other ? `${base}|${other}` : `${other}|${base}`;
    if (seen.has(k)) continue; seen.add(k);
    pairs.push({ ayah1: base < other ? base : other, ayah2: base < other ? other : base });
  }
}

// Sort by surah then ayah of ayah1.
const asNum = (k: string) => { const [s, a] = k.split(':').map(Number); return s * 10000 + a; };
pairs.sort((x, y) => asNum(x.ayah1) - asNum(y.ayah1) || asNum(x.ayah2) - asNum(y.ayah2));

function makeNote(ayah1: string, ayah2: string): string {
  // Longest common word-sequence (shared phrase), mapped back to ayah1's original tokens.
  const orig1 = ayahText.get(ayah1)!.trim().split(/\s+/);
  const n1 = toks(ayah1), n2 = toks(ayah2);
  const a = n1.length, b = n2.length;
  let best = 0, bestEndI = 0;
  const dp = new Array(b + 1).fill(0);
  for (let i = 1; i <= a; i++) {
    let prev = 0;
    for (let j = 1; j <= b; j++) {
      const tmp = dp[j];
      if (n1[i - 1] === n2[j - 1]) { dp[j] = prev + 1; if (dp[j] > best) { best = dp[j]; bestEndI = i; } }
      else dp[j] = 0;
      prev = tmp;
    }
  }
  if (best >= 2) {
    const phrase = orig1.slice(bestEndI - best, bestEndI).join(' ');
    return `العبارة المشتركة بين الآيتين: «${phrase}».`;
  }
  return `يتشابهان في السياق/الموضوع — راجع الآيتين كاملتَين.`;
}

console.log('unique pairs from Waqar:', pairs.length);
for (const p of pairs.slice(0, 8)) {
  console.log(`\n${p.ayah1} <=> ${p.ayah2}`);
  console.log('  ', makeNote(p.ayah1, p.ayah2));
}
console.log('\n(preview only — pass --write to emit data/mutashabihat-waqar-pairs.ts)');

if (process.argv.includes('--write')) {
  const rows = pairs.map((p) => ({ ...p, noteAr: makeNote(p.ayah1, p.ayah2) }));
  const body = rows.map((r) =>
    `  { ayah1: '${r.ayah1}', ayah2: '${r.ayah2}', noteAr: ${JSON.stringify(r.noteAr)} }`
  ).join(',\n');
  const file = `// AUTO-GENERATED from Waqar144/Quran_Mutashabihat_Data via scripts/generate-mutashabihat-waqar-pairs.mjs
// Grounded difference notes are derived from the app's verified Uthmani text.
export interface WaqarPair { ayah1: string; ayah2: string; noteAr: string; }
export const waqarPairs: WaqarPair[] = [
${body}
];
`;
  fs.writeFileSync(out, file);
  console.log('WROTE', out, 'rows:', rows.length);
}
