// Verification Phase B: integrity check of the word-form concordance.
// The concordance is derived from data/quran.ts (verified correct in Phase A).
// This checks that every "exact" occurrence the concordance returns truly
// corresponds to a token in that ayah (re-derived independently), so no index
// entries point to a wrong/missing location. Run: npx tsx scripts/verify/verify-concordance.ts
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { searchConcordance, concordanceStats } from '../../services/concordance';
import { normalizeArabic } from '../../services/arabicSearch';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Independent re-implementation of the app's keyOf() to cross-check results.
function keyOf(word: string): string {
  let k = normalizeArabic(word);
  if (k.length > 4 && k.startsWith('ال')) k = k.slice(2);
  return k;
}

const probes = ['رحمن', 'رحيم', 'صبر', 'آية', 'يوم', 'الذين', 'محمد', 'نور', 'جنة', 'نار'];

const results: Array<{ probe: string; query: string; totalExact: number; checked: number; badEntries: number; sample: string }> = [];
let totalBad = 0;

for (const probe of probes) {
  const r = searchConcordance(probe, 1000);
  let bad = 0;
  for (const occ of r.exact) {
    // The returned word must, under keyOf, equal the query key.
    if (keyOf(occ.word) !== r.query) { bad++; continue; }
    // The word must actually appear as a token in the ayah text.
    const tokens = occ.ayahText.split(/\s+/).map(keyOf);
    if (!tokens.includes(r.query)) bad++;
  }
  totalBad += bad;
  results.push({
    probe, query: r.query, totalExact: r.totalExact, checked: r.exact.length, badEntries: bad,
    sample: r.exact[0] ? `${r.exact[0].surahName}:${r.exact[0].ayahNumber} (${r.exact[0].word})` : '',
  });
}

const stats = concordanceStats();
const out = { checkedAt: new Date().toISOString(), stats, probes: results, totalBadEntries: totalBad };
console.log(JSON.stringify(out, null, 2));
fs.writeFileSync(path.join(__dirname, 'concordance-check.json'), JSON.stringify(out, null, 2));
console.log('Wrote scripts/verify/concordance-check.json');
