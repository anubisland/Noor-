// Shared Arabic text normalization for search.
// Purpose: let a query match the Quran text regardless of diacritics (tashkeel)
// and hamza forms — e.g. "ءامن"/"آمن"/"امن" all match, "يؤتون"/"ياتون" differ only
// where the hamza is, and the search ignores that difference.

// Tashkeel and Quranic annotation marks to drop.
const TASHKEEL = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06DC\u06DF-\u06E4\u06E7\u06E8\u06EA-\u06ED]/g;

// Hamza-family letters mapped to their bare base letter so a search can ignore
// whether the hamza (or its seat) is present or not.
const HAMZA_MAP: Record<string, string> = {
  'أ': 'ا', // أ
  'إ': 'ا', // إ
  'آ': 'ا', // آ
  'ٱ': 'ا', // ٱ (alef wasla)
  'ٲ': 'ا', // ٲ
  'ٳ': 'ا', // ٳ
  'ٵ': 'ا', // ٵ
  'ؤ': 'و', // ؤ
  'ئ': 'ي', // ئ
  'ٶ': 'و', // ٶ
  'ٸ': 'ي', // ٸ
  'ء': '', // ء (standalone hamza: dropped)
};

// Full normalization used to compare a query against target text.
export function normalizeArabic(text: string): string {
  return normalizeWithMap(text).normalized;
}

// Same normalization, but also returns a map from each normalized character
// back to its index in the ORIGINAL string. Callers use the map to highlight a
// match in the untouched original text (where tashkeel is still present).
export function normalizeWithMap(text: string): { normalized: string; map: number[] } {
  let normalized = '';
  const map: number[] = [];
  let lastWasSpace = true; // trim leading spaces
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (TASHKEEL.test(ch)) {
      TASHKEEL.lastIndex = 0;
      continue; // drop diacritics, no map entry
    }
    // Drop tatweel (kashida U+0640) and zero-width joiner U+200D — they are
    // presentation marks, not letters, and would break substring matching.
    if (ch === '\u0640' || ch === '\u200D') {
      continue;
    }
    if (/\s/.test(ch)) {
      if (!lastWasSpace) {
        normalized += ' ';
        map.push(i);
        lastWasSpace = true;
      }
      continue;
    }
    TASHKEEL.lastIndex = 0;
    const mapped = HAMZA_MAP[ch] ?? ch;
    if (mapped === '') {
      // standalone hamza removed: contributes nothing
      continue;
    }
    normalized += mapped;
    map.push(i);
    lastWasSpace = false;
  }
  // trim trailing space
  if (normalized.endsWith(' ')) {
    normalized = normalized.slice(0, -1);
    map.pop();
  }
  return { normalized, map };
}

// Find all occurrence ranges of a normalized query inside a normalized text,
// returned as [startInclusive, endExclusive) ranges over the ORIGINAL string
// (via the map), so the caller can slice the untouched text for highlighting.
export function findOriginalRanges(
  normalized: string,
  map: number[],
  normalizedQuery: string
): Array<[number, number]> {
  const ranges: Array<[number, number]> = [];
  if (!normalizedQuery) return ranges;
  let from = 0;
  while (from <= normalized.length - normalizedQuery.length) {
    const at = normalized.indexOf(normalizedQuery, from);
    if (at === -1) break;
    const startOrig = map[at];
    const endOrig = map[at + normalizedQuery.length - 1] + 1;
    ranges.push([startOrig, endOrig]);
    from = at + normalizedQuery.length;
  }
  return ranges;
}
