// Builds the متشابهات (parallel-verses) index directly from the app's Mushaf text.
// Method: every identical phrase of >= 4 words that appears in 2..12 verses defines
// one group (those verses). Nested/duplicate phrases are collapsed to the longest.
// This is tight (no transitive blow-up), verifiable from مصحف المدينة, with no OCR
// and no third-party pair lists. The scholarly "توجيه" can later be layered on top.

import { quranData, getAyah } from '../data/quran';
import { surahsMetadata } from '../data/metadata';
import { compareGroup, MutashabihType, TYPE_LABELS, Ref } from './mutashabihatDiff';

const MIN_WORDS = 4;
const MAX_REFS = 12;

export type MutashabihGroup = {
  id: string;
  phrase: string; // normalized shared phrase (debug/label); UI renders raw via compareGroup
  words: number; // phrase length in words
  refs: Ref[];
  surahIds: number[];
  juzs: number[];
  order: number;
};

const surahName = (id: number): string => surahsMetadata.find((s) => s.id === id)?.name ?? `سورة ${id}`;

function verseTokens(text: string): string[] {
  return text
    .split(/\s+/)
    .filter((x) => x.length > 0 && /[؀-ۿ]/.test(x))
    .map((x) =>
      x
        .replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06DC\u06DF-\u06E8\u06EA-\u06ED\u0640]/g, '')
        .replace(/[أإآٱ]/g, 'ا')
        .replace(/ى/g, 'ي')
        .replace(/ة/g, 'ه')
    );
}

let _groups: MutashabihGroup[] | null = null;
let _bySurah: Map<number, MutashabihGroup[]> | null = null;
let _byJuz: Map<number, MutashabihGroup[]> | null = null;

function build(): void {
  const order: string[] = []; // verse key by global order
  const meta = new Map<string, { ref: Ref; juz: number }>();
  const gram = new Map<string, Set<string>>();
  for (const s of quranData) {
    for (const ay of s.ayahs) {
      const key = `${s.id}:${ay.ayahNumber}`;
      order.push(key);
      meta.set(key, { ref: { surahId: s.id, ayahNumber: ay.ayahNumber }, juz: ay.juz });
      const toks = verseTokens(ay.text);
      const seen = new Set<string>();
      for (let i = 0; i + MIN_WORDS <= toks.length; i++) {
        const g = toks.slice(i, i + MIN_WORDS).join(' ');
        if (seen.has(g)) continue;
        seen.add(g);
        (gram.get(g) || gram.set(g, new Set()).get(g)!).add(key);
      }
    }
  }
  const orderIdx = new Map<string, number>();
  order.forEach((k, i) => orderIdx.set(k, i));

  // Collapse to the longest phrase per identical set of verses.
  const bestPerRefSet = new Map<string, { phrase: string; words: number; keys: string[] }>();
  for (const [g, keys] of gram) {
    if (keys.size < 2 || keys.size > MAX_REFS) continue;
    const sorted = [...keys].sort((a, b) => orderIdx.get(a)! - orderIdx.get(b)!);
    const setKey = sorted.join('~');
    const words = g.split(' ').length;
    const prev = bestPerRefSet.get(setKey);
    if (!prev || words > prev.words) bestPerRefSet.set(setKey, { phrase: g, words, keys: sorted });
  }

  const groups: MutashabihGroup[] = [];
  for (const v of bestPerRefSet.values()) {
    const refs = v.keys.map((k) => meta.get(k)!.ref);
    const surahIds = [...new Set(refs.map((r) => r.surahId))];
    const juzs = [...new Set(v.keys.map((k) => meta.get(k)!.juz))];
    groups.push({
      id: `g:${v.keys[0]}|${v.words}`,
      phrase: v.phrase,
      words: v.words,
      refs,
      surahIds,
      juzs,
      order: orderIdx.get(v.keys[0])!,
    });
  }
  groups.sort((a, b) => b.refs.length - a.refs.length || b.words - a.words || a.order - b.order);

  _groups = groups;
  _bySurah = new Map();
  _byJuz = new Map();
  for (const g of groups) {
    for (const sid of g.surahIds) (_bySurah.get(sid) || _bySurah.set(sid, []).get(sid)!).push(g);
    for (const jz of g.juzs) (_byJuz.get(jz) || _byJuz.set(jz, []).get(jz)!).push(g);
  }
}

export function getGroups(): MutashabihGroup[] {
  if (!_groups) build();
  return _groups!;
}
export function groupsBySurah(sid: number): MutashabihGroup[] {
  getGroups();
  return _bySurah!.get(sid) || [];
}
export function groupsByJuz(jz: number): MutashabihGroup[] {
  getGroups();
  return _byJuz!.get(jz) || [];
}

const typeCache = new Map<string, MutashabihType>();
export function groupType(g: MutashabihGroup): MutashabihType {
  if (typeCache.has(g.id)) return typeCache.get(g.id)!;
  const t = compareGroup(g.refs)?.type ?? 'similar';
  typeCache.set(g.id, t);
  return t;
}
export function groupsByType(t: MutashabihType): MutashabihGroup[] {
  return getGroups().filter((g) => groupType(g) === t);
}

export { TYPE_LABELS, surahName };
export type { Ref, MutashabihType };
export { getAyah };
