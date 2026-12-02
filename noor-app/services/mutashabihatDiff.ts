// Compares mutashabihat (parallel) verses and computes the word-level difference
// between them, derived ONLY from the app's own Mushaf text (quran.ts). No OCR,
// no external text. The diff highlight is exact; the type label is a first-pass,
// text-derived hint that the verified scholarly edition (ملاك التأويل/الغرناطي)
// will later confirm/refine. Author names are never used here.

import { getAyah } from '../data/quran';

export type Ref = { surahId: number; ayahNumber: number };

export type Token = { raw: string; norm: string; changed: boolean };

export type MutashabihType =
  | 'identical' // تطابق تام
  | 'addition' // زيادة / نقص
  | 'reorder' // تقديم وتأخير
  | 'substitution' // إبدال كلمة
  | 'ending' // اختلاف فواصل
  | 'similar'; // تقارب لفظي

export type ComparedVerse = {
  surahId: number;
  ayahNumber: number;
  juz: number;
  tokens: Token[];
};

export type Comparison = { verses: ComparedVerse[]; type: MutashabihType };

const TASHKEEL = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06DC\u06DF-\u06E8\u06EA-\u06ED\u0640]/g;

// Normalizes a word for COMPARISON only (never shown to the user).
export function normWord(w: string): string {
  return w
    .replace(TASHKEEL, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه');
}

function tokenize(raw: string): { raw: string; norm: string }[] {
  return raw
    .replace(/\u06DD\u0667?\s*/g, ' ') // end-of-ayah markers
    .split(/\s+/)
    .filter((t) => t.length > 0 && /[؀-ۿ]/.test(t)) // drop pure waqf/digit tokens
    .map((t) => ({ raw: t, norm: normWord(t) }));
}

// Longest common subsequence of `tokens` against the `ref` token norms.
// Returns a Set of indices (in the verse) that are part of the common subsequence.
function lcsCommonIndices(ref: string[], tokens: string[]): Set<number> {
  const n = ref.length;
  const m = tokens.length;
  const dp: number[][] = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      dp[i][j] = ref[i] === tokens[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }
  const common = new Set<number>();
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (ref[i] === tokens[j]) {
      common.add(j);
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      i++;
    } else {
      j++;
    }
  }
  return common;
}

function multisetNorm(words: string[]): string {
  return [...words].sort().join('\u0001');
}

function classify(versesTokenNorms: string[][]): MutashabihType {
  const [ref, ...others] = versesTokenNorms;
  if (others.length === 0) return 'identical';
  const allSame = others.every((t) => multisetNorm(t) === multisetNorm(ref) && t.length === ref.length);
  if (allSame) return 'identical';

  const changedPer = others.map((t) => {
    const common = lcsCommonIndices(ref, t);
    const refCommon = lcsCommonIndices(t, ref);
    const changedHere = t.filter((_, j) => !common.has(j));
    const changedRef = ref.filter((_, k) => !refCommon.has(k));
    return { changedHere, changedRef };
  });

  // Only near-identical verses get a specific subtype; looser phrase-sharers are
  // honestly labelled "تقارب لفظي" (they share a phrase but differ elsewhere).
  const tight = changedPer.every((c) => c.changedHere.length + c.changedRef.length <= 3);
  if (!tight) return 'similar';

  const hasEmptyChanged = changedPer.some((c) => c.changedHere.length === 0);
  const hasExtraOnOther = changedPer.some((c) => c.changedHere.length > 0 && c.changedRef.length === 0);
  const hasExtraOnRef = changedPer.some((c) => c.changedRef.length > 0 && c.changedHere.length === 0);

  if (hasEmptyChanged && (hasExtraOnOther || hasExtraOnRef)) return 'addition';

  // Same changed multiset but reordered
  const sameMultisetReorder = changedPer.every(
    (c) => multisetNorm(c.changedHere) === multisetNorm(c.changedRef) && c.changedHere.length > 0 &&
      c.changedHere.join('\u0001') !== c.changedRef.join('\u0001')
  );
  if (sameMultisetReorder) return 'reorder';

  // Detect ending-only differences (a single trailing token differs)
  const endingOnly = changedPer.every((c) => c.changedHere.length === 1 && c.changedRef.length === 1);
  if (endingOnly) return 'ending';

  const anySubstitution = changedPer.some(
    (c) => c.changedHere.length > 0 && c.changedRef.length > 0
  );
  if (anySubstitution) return 'substitution';

  return 'similar';
}

export function compareGroup(refs: Ref[]): Comparison | null {
  const verses: ComparedVerse[] = [];
  for (const r of refs) {
    const ayah = getAyah(r.surahId, r.ayahNumber);
    if (!ayah) return null;
    const t = tokenize(ayah.text);
    verses.push({
      surahId: r.surahId,
      ayahNumber: r.ayahNumber,
      juz: ayah.juz,
      tokens: t.map((x) => ({ raw: x.raw, norm: x.norm, changed: false })),
    });
  }
  const norms = verses.map((v) => v.tokens.map((t) => t.norm));
  const ref = norms[0];
  // Mark each non-reference verse's tokens that fall outside the common subsequence.
  // Also track which reference tokens are shared by EVERY other verse.
  const refShared = new Array(ref.length).fill(true);
  for (let vi = 1; vi < verses.length; vi++) {
    const common = lcsCommonIndices(ref, norms[vi]);
    verses[vi].tokens = verses[vi].tokens.map((t, j) => ({ ...t, changed: !common.has(j) }));
    const matchedRef = lcsCommonIndices(norms[vi], ref);
    for (let i = 0; i < ref.length; i++) if (!matchedRef.has(i)) refShared[i] = false;
  }
  // Highlight reference tokens that are NOT common to all verses.
  if (verses.length > 1) {
    verses[0].tokens = verses[0].tokens.map((t, i) => ({ ...t, changed: !refShared[i] }));
  }
  return { verses, type: classify(norms) };
}

export const TYPE_LABELS: Record<MutashabihType, string> = {
  identical: 'تطابق تام',
  addition: 'زيادة ونقص',
  reorder: 'تقديم وتأخير',
  substitution: 'إبدال كلمة',
  ending: 'اختلاف فواصل',
  similar: 'تقارب لفظي',
};
