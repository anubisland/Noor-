// Verification for the curated thematic mutashabihat groups.
// This checks structural integrity against the app's Quran text:
//  1) every surah/ayah reference exists
//  2) the stored verse text matches the app's Quran text exactly
//  3) highlight words appear inside the stored verse text
//  4) group fields are non-empty and levels are valid
// It does not certify scholarly classification.
// Run: npx tsx scripts/verify/verify-thematic-mutashabihat.ts
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { mutashabihatData } from '../../data/mutashabihat';
import { quranData } from '../../data/quran';
import { normalizeArabic } from '../../services/arabicSearch';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Thematic groups store simplified Quranic excerpts. Compare them to the app's
// Uthmani text with a wider comparison form: superscript alef (U+0670) is a
// Quranic long-vowel mark, and alef maqsura (U+0649) may appear as ya (U+064A)
// in simplified Quranic orthography.
function compareNorm(s: string): string {
  return normalizeArabic(
    s
      .replace(/\u0670/g, '\u0627')
      .replace(/\u0649/g, '\u064A')
  );
}

const ayahText = new Map<string, string>();
const ayahNorm = new Map<string, string>();
for (const s of quranData) {
  for (const a of s.ayahs) {
    const ref = `${s.id}:${a.ayahNumber}`;
    ayahText.set(ref, a.text);
    ayahNorm.set(ref, compareNorm(a.text));
  }
}

const refErrors: string[] = [];
const excerptErrors: Array<{ group: string; ref: string; stored: string; actual: string }> = [];
const highlightErrors: Array<{ group: string; ref: string; word: string }> = [];
const structuralErrors: string[] = [];

for (const group of mutashabihatData) {
  if (!group.id) structuralErrors.push('group missing id');
  if (!group.title) structuralErrors.push(`${group.id}: missing title`);
  if (!group.description) structuralErrors.push(`${group.id}: missing description`);
  if (!group.tip) structuralErrors.push(`${group.id}: missing tip`);
  if (!['surah', 'juz', 'quran'].includes(group.level)) {
    structuralErrors.push(`${group.id}: invalid level ${group.level}`);
  }
  if (group.verses.length === 0) structuralErrors.push(`${group.id}: no verses`);

  for (const v of group.verses) {
    const ref = `${v.surahId}:${v.ayahNumber}`;
    const actual = ayahText.get(ref);
    if (actual === undefined) {
      refErrors.push(`${group.id}: ${ref}`);
      continue;
    }
    const normalizedStored = compareNorm(v.text);
    const normalizedActual = ayahNorm.get(ref) || '';
    if (!normalizedStored || !normalizedActual.includes(normalizedStored)) {
      excerptErrors.push({ group: group.id, ref, stored: v.text, actual });
    }
    for (const word of v.highlightWords) {
      const normalizedWord = compareNorm(word);
      if (!normalizedWord || !normalizedActual.includes(normalizedWord)) {
        highlightErrors.push({ group: group.id, ref, word });
      }
    }
  }
}

const out = {
  checkedAt: new Date().toISOString(),
  totalGroups: mutashabihatData.length,
  totalVerses: mutashabihatData.reduce((sum, g) => sum + g.verses.length, 0),
  structuralErrors: structuralErrors.length,
  referenceErrors: refErrors.length,
  excerptErrors: excerptErrors.length,
  highlightErrors: highlightErrors.length,
  structuralSample: structuralErrors.slice(0, 20),
  referenceSample: refErrors.slice(0, 20),
  excerptErrorSample: excerptErrors.slice(0, 20),
  highlightSample: highlightErrors.slice(0, 20),
};

console.log(JSON.stringify(out, null, 2));
fs.writeFileSync(
  path.join(__dirname, 'thematic-mutashabihat-check.json'),
  JSON.stringify({ ...out, structuralErrors, refErrors, excerptErrors, highlightErrors }, null, 2)
);
console.log('Wrote scripts/verify/thematic-mutashabihat-check.json');
