// Concordance of Quran words (فهرس ألفاظ القرآن) built from the app's own Uthmani
// text. Inspired by the value of Muhammad Fu'ad Abd al-Baqi's "المعجم المفهرس
// لألفاظ القرآن الكريم": look up a word and list every place it occurs.
//
// Scope/honesty note: this is a WORD-FORM concordance (exact word and "word
// contains…" substring), normalized for tashkeel and hamza forms. It is NOT a
// root/lemma concordance — true root-based lookup needs a morphological dataset
// (e.g. Quranic Arabic Corpus) that this app does not currently ship.

import { quranData } from '../data/quran';
import { surahsMetadata } from '../data/metadata';
import { normalizeArabic } from './arabicSearch';

// A light key normalization for concordance matching: normalize tashkeel +
// hamza (via normalizeArabic), then drop the definite article "ال" from both
// the indexed words and the query, so "رحمن" matches "الرحمن".
function keyOf(word: string): string {
  let k = normalizeArabic(word);
  if (k.length > 4 && k.startsWith('ال')) k = k.slice(2);
  return k;
}

export interface WordOccurrence {
  surahId: number;
  surahName: string;
  ayahNumber: number;
  page: number;
  // The exact word as it appears (with original diacritics).
  word: string;
  // The full ayah text (fetched lazily so the index stays light).
  ayahText: string;
}

// normalized token -> occurrences (word kept, ayah text resolved on read)
type Index = Map<string, Array<{ surahId: number; ayahNumber: number; page: number; word: string }>>;

let indexCache: Index | null = null;

function buildIndex(): Index {
  const map: Index = new Map();
  for (const surah of quranData) {
    for (const ayah of surah.ayahs) {
      const tokens = ayah.text.split(/\s+/);
      for (const tok of tokens) {
        const key = keyOf(tok);
        if (!key) continue;
        const arr = map.get(key);
        const entry = { surahId: surah.id, ayahNumber: ayah.ayahNumber, page: ayah.page, word: tok };
        if (arr) arr.push(entry);
        else map.set(key, [entry]);
      }
    }
  }
  indexCache = map;
  return map;
}

function getIndex(): Index {
  return indexCache ?? buildIndex();
}

function ayahTextOf(surahId: number, ayahNumber: number): string {
  const surah = quranData.find((s) => s.id === surahId);
  const ayah = surah?.ayahs.find((a) => a.ayahNumber === ayahNumber);
  return ayah?.text ?? '';
}

function surahNameOf(surahId: number): string {
  return surahsMetadata.find((s) => s.id === surahId)?.name ?? `سورة ${surahId}`;
}

// Resolve stored entries into full occurrences, de-duplicating per ayah and
// keeping one matched token instance per ayah.
function toOccurrences(
  entries: Array<{ surahId: number; ayahNumber: number; page: number; word: string }>
): WordOccurrence[] {
  const seen = new Set<string>();
  const out: WordOccurrence[] = [];
  for (const e of entries) {
    const k = `${e.surahId}:${e.ayahNumber}`;
    if (seen.has(k)) continue;
    seen.add(k);
    out.push({
      surahId: e.surahId,
      surahName: surahNameOf(e.surahId),
      ayahNumber: e.ayahNumber,
      page: e.page,
      word: e.word,
      ayahText: ayahTextOf(e.surahId, e.ayahNumber),
    });
  }
  return out;
}

export interface WordResult {
  // The word itself (normalized key matched).
  query: string;
  // Occurrences where a word equals the query (sliced to the requested limit).
  exact: WordOccurrence[];
  // Total distinct ayahs with an exact match, regardless of the limit.
  totalExact: number;
  // Distinct words that contain the query as a part (sorted by frequency desc).
  relatedWords: Array<{ word: string; count: number }>;
}

// Look up a word: exact occurrences + related words that contain it.
export function searchConcordance(rawQuery: string, limit = 200): WordResult {
  const q = keyOf(rawQuery.trim());
  if (!q) return { query: '', exact: [], totalExact: 0, relatedWords: [] };

  const idx = getIndex();
  const exactFull = toOccurrences(idx.get(q) ?? []);
  const exact = exactFull.slice(0, limit);

  const relatedWords: Array<{ word: string; count: number }> = [];
  for (const [word, entries] of idx) {
    if (word !== q && word.includes(q)) {
      relatedWords.push({ word, count: entries.length });
    }
  }
  relatedWords.sort((a, b) => b.count - a.count);

  return {
    query: q,
    exact,
    totalExact: exactFull.length,
    relatedWords: relatedWords.slice(0, 40),
  };
}

// Total distinct word count (useful for an "about the concordance" line).
export function concordanceStats(): { distinctWords: number } {
  return { distinctWords: getIndex().size };
}

// Most-frequent word forms, computed from the SAME index the search uses, so
// the counts here always agree with `searchConcordance`. The displayed form is
// the most common surface form seen for that normalized key.
let topCache: Array<{ word: string; count: number }> | null = null;

function mostFrequentSurface(
  entries: Array<{ word: string }>
): string {
  const counts = new Map<string, number>();
  let best = entries[0].word;
  let bestN = 0;
  for (const e of entries) {
    const n = (counts.get(e.word) ?? 0) + 1;
    counts.set(e.word, n);
    if (n > bestN) { bestN = n; best = e.word; }
  }
  return best;
}

export function topFrequentWords(limit = 60): Array<{ word: string; count: number }> {
  if (!topCache) {
    const all: Array<{ word: string; count: number }> = [];
    for (const entries of getIndex().values()) {
      if (!entries.length) continue;
      all.push({ word: mostFrequentSurface(entries), count: entries.length });
    }
    const arabicOrder = new Intl.Collator('ar').compare;
    all.sort((a, b) => b.count - a.count || arabicOrder(a.word, b.word));
    topCache = all;
  }
  return topCache.slice(0, limit);
}
