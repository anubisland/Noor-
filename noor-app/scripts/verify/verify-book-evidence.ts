// Evidence mapping for causes of revelation and mutashabihat against local book texts.
// This script does NOT certify isnad or scholarly classification. It only records
// where app content can be located inside the extracted reference books.
// Run: npx tsx scripts/verify/verify-book-evidence.ts
// Override source folder: NOOR_LIBRARY_DIR="C:\\path\\to\\Noor-OCR-Sources"
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { asbabData } from '../../data/asbab-nuzul';
import { mutashabihatData } from '../../data/mutashabihat';
import { quranData } from '../../data/quran';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..', '..');

const DEFAULT_LIBRARY_DIR = process.env.NOOR_LIBRARY_DIR || path.join(repoRoot, '..', 'library', 'Noor-OCR-Sources');
const LIBRARY_DIR = [
  DEFAULT_LIBRARY_DIR,
  'C:\\Users\\melwa\\Documents\\Noor-OCR-Sources',
  path.join(repoRoot, '..', '..', 'Noor-OCR-Sources'),
].find((dir) => fs.existsSync(dir)) || DEFAULT_LIBRARY_DIR;

const FILES = {
  wahidi: 'wahidi-asbab-ocr.txt',
  karamani: 'alkaramani-mutashabihat-normalized.txt',
  mujamFihrist: 'mujam-fihrist-ocr.txt',
};

const ayahTextByRef = new Map<string, string>();
for (const surah of quranData) {
  for (const ayah of surah.ayahs) ayahTextByRef.set(`${surah.id}:${ayah.ayahNumber}`, ayah.text);
}

function toArabicOnly(s: string): string {
  return s
    .replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06DC\u06DF-\u06E4\u06E7\u06E8\u06EA-\u06ED]/g, '')
    .replace(/[\u0640\u200B\u00AD\uFEFF]/g, '')
    .replace(/[\u0622\u0623\u0625\u0627\u0671\u0672\u0673]/g, '\u0627')
    .replace(/[\u0624\u0626]/g, '\u0648')
    .replace(/[\u0626\u0621]/g, '')
    .replace(/\u0649/g, '\u064A')
    .replace(/[^0-9\u0600-\u06FF]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function shortPhrase(s: string, min = 22, max = 72): string {
  const text = toArabicOnly(s);
  if (text.length < min) return '';
  return text.slice(0, Math.min(max, text.length));
}

function parsePages(raw: string): Map<number, string> {
  const pages = new Map<number, string>();
  const marker = /<<<PAGE\s+(\d+)>>>/g;
  let match: RegExpExecArray | null;
  let lastIndex = 0;
  let currentPage = 0;
  while ((match = marker.exec(raw)) !== null) {
    if (currentPage > 0) pages.set(currentPage, toArabicOnly(raw.slice(lastIndex, match.index)));
    currentPage = Number(match[1]);
    lastIndex = marker.lastIndex;
  }
  if (currentPage > 0) pages.set(currentPage, toArabicOnly(raw.slice(lastIndex)));
  return pages;
}

class BookIndex {
  pages: Map<number, string>;
  postings = new Map<string, Set<number>>();
  pageWords = new Map<number, Set<string>>();
  commonCutoff: number;

  constructor(pages: Map<number, string>) {
    this.pages = pages;
    this.commonCutoff = Math.max(8, Math.floor(pages.size * 0.35));
    for (const [page, text] of pages.entries()) {
      const words = text.split(' ').filter((w) => w.length >= 4);
      const unique = new Set(words);
      this.pageWords.set(page, unique);
      for (const word of unique) {
        if (!this.postings.has(word)) this.postings.set(word, new Set());
        this.postings.get(word)!.add(page);
      }
    }
  }

  exactPages(needle: string): number[] {
    if (!needle || needle.length < 16) return [];
    const hits: number[] = [];
    for (const [page, text] of this.pages.entries()) {
      if (text.includes(needle)) hits.push(page);
    }
    return hits;
  }

  rankPages(query: string, limit = 8): Array<{ page: number; score: number; matched: string[] }> {
    const exact = this.exactPages(query);
    if (exact.length > 0 && exact.length <= 6) {
      return exact.map((page) => ({ page, score: 1, matched: ['exact'] }));
    }
    const allWords = Array.from(new Set(query.split(' ').filter((w) => w.length >= 4)));
    if (allWords.length === 0) return [];
    const rare = allWords
      .map((w) => ({ w, df: this.postings.get(w)?.size ?? 0 }))
      .filter((x) => x.df >= 1 && x.df <= this.commonCutoff)
      .sort((a, b) => a.df - b.df || b.w.length - a.w.length)
      .slice(0, 14)
      .map((x) => x.w);
    if (rare.length === 0) return [];

    const scored = new Map<number, { hits: number; matched: string[] }>();
    for (const word of rare) {
      const pages = this.postings.get(word);
      if (!pages) continue;
      for (const page of pages) {
        const prev = scored.get(page) || { hits: 0, matched: [] };
        prev.hits += 1;
        prev.matched.push(word);
        scored.set(page, prev);
      }
    }
    const threshold = Math.min(5, Math.max(3, Math.ceil(rare.length * 0.4)));
    return Array.from(scored.entries())
      .filter(([, x]) => x.hits >= threshold)
      .map(([page, x]) => ({
        page,
        score: Math.round((x.hits / rare.length) * 100) / 100,
        matched: x.matched.slice(0, 10),
      }))
      .sort((a, b) => b.score - a.score || b.page - a.page)
      .slice(0, limit);
  }
}

type PhraseHit = { phrase: string; pages: number[]; score: number; kind: 'exact' | 'rank' };

function bestPhraseHits(
  candidates: string[],
  book: BookIndex,
  maxCandidates = 6
): PhraseHit[] {
  const seenPhrases = new Set<string>();
  const results: PhraseHit[] = [];
  for (const raw of candidates) {
    for (const len of [96, 64, 44]) {
      const phrase = shortPhrase(raw, 22, len);
      if (!phrase || seenPhrases.has(phrase)) continue;
      seenPhrases.add(phrase);
      const ranked = book.rankPages(phrase);
      if (ranked.length > 0) {
        results.push({
          phrase,
          pages: ranked.map((x) => x.page),
          score: Math.max(...ranked.map((x) => x.score)),
          kind: ranked.some((x) => x.score === 1) ? 'exact' : 'rank',
        });
      }
      if (results.length >= maxCandidates) return results;
    }
  }
  return results;
}

function queryMatchesInBook(query: string, book: BookIndex): Array<{ page: number; score: number }> {
  return book.rankPages(query).map((x) => ({ page: x.page, score: x.score }));
}

function readBook(fileName: string): { exists: boolean; path: string; chars: number; pages: Map<number, string> } {
  const filePath = path.join(LIBRARY_DIR, fileName);
  if (!fs.existsSync(filePath)) {
    return { exists: false, path: filePath, chars: 0, pages: new Map() };
  }
  const raw = fs.readFileSync(filePath, 'utf8');
  return { exists: true, path: filePath, chars: raw.length, pages: parsePages(raw) };
}

const wahidi = readBook(FILES.wahidi);
const karamani = readBook(FILES.karamani);
const mujam = readBook(FILES.mujamFihrist);

const wahidiIndex = new BookIndex(wahidi.pages);
const karamaniIndex = new BookIndex(karamani.pages);
const mujamIndex = new BookIndex(mujam.pages);

const asbabEvidence = asbabData.map((entry, index) => {
  const ref = `${entry.surahId}:${entry.ayahs.join(',')}`;
  const citedAyahText = entry.ayahs.map((a) => ayahTextByRef.get(`${entry.surahId}:${a}`) || '').join(' ');
  const quoteCandidates = [...entry.occasions.flatMap((occ) => [...occ.matchAll(/\{([^}]{10,})\}/g)].map((m) => m[1])), citedAyahText, ...entry.occasions];
  const ayahEvidence = wahidi.exists ? bestPhraseHits([citedAyahText], wahidiIndex, 3) : [];
  const storyEvidence = wahidi.exists ? bestPhraseHits(entry.occasions, wahidiIndex, 6) : [];
  const pages = Array.from(new Set([...ayahEvidence, ...storyEvidence].flatMap((x) => x.pages))).sort((a, b) => a - b);
  const maxStoryScore = storyEvidence.length ? Math.max(...storyEvidence.map((x) => x.score)) : 0;
  const maxAnyScore = [...ayahEvidence, ...storyEvidence].length
    ? Math.max(...[...ayahEvidence, ...storyEvidence].map((x) => x.score))
    : 0;
  const exact = [...ayahEvidence, ...storyEvidence].some((x) => x.kind === 'exact');
  return {
    index,
    ref,
    ayahs: entry.ayahs,
    occasions: entry.occasions.length,
    wahidiPages: pages.slice(0, 12),
    hasWahidiStoryHit: storyEvidence.length > 0,
    hasWahidiAyahHit: ayahEvidence.length > 0,
    exactWahidiHit: exact,
    maxScore: maxAnyScore,
    maxStoryScore,
    evidenceSamples: [...ayahEvidence, ...storyEvidence].slice(0, 6),
  };
});

const mutashabihatEvidence = mutashabihatData.map((group) => {
  const groupHits = group.verses.map((verse) => {
    const ref = `${verse.surahId}:${verse.ayahNumber}`;
    const text = ayahTextByRef.get(ref) || verse.text;
    const hits = karamani.exists ? queryMatchesInBook(toArabicOnly(text), karamaniIndex) : [];
    return {
      ref,
      pages: hits.slice(0, 8).map((h) => h.page),
      count: hits.length,
      maxScore: hits.length ? Math.max(...hits.map((h) => h.score)) : 0,
    };
  });
  const totalVerseHits = groupHits.filter((h) => h.count > 0).length;
  const maxScore = groupHits.length ? Math.max(...groupHits.map((h) => h.maxScore)) : 0;
  return {
    id: group.id,
    title: group.title,
    level: group.level,
    verseCount: group.verses.length,
    versesFoundInKaramani: totalVerseHits,
    karamaniPages: Array.from(new Set(groupHits.flatMap((h) => h.pages))).sort((a, b) => a - b).slice(0, 24),
    maxScore,
  };
});

const asbabWithAnyWahidi = asbabEvidence.filter((x) => x.wahidiPages.length > 0).length;
const asbabWithStoryWahidi = asbabEvidence.filter((x) => x.hasWahidiStoryHit).length;
const mutashabihatGroupsFound = mutashabihatEvidence.filter((x) => x.versesFoundInKaramani > 0).length;

const summary = {
  checkedAt: new Date().toISOString(),
  libraryDir: LIBRARY_DIR,
  books: {
    wahidi: { exists: wahidi.exists, path: wahidi.path, chars: wahidi.chars, pages: wahidi.pages.size },
    karamani: { exists: karamani.exists, path: karamani.path, chars: karamani.chars, pages: karamani.pages.size },
    mujamFihrist: { exists: mujam.exists, path: mujam.path, chars: mujam.chars, pages: mujam.pages.size },
  },
  asbab: {
    totalEntries: asbabData.length,
    entriesWithAnyWahidiPage: asbabWithAnyWahidi,
    entriesWithStoryPhraseHit: asbabWithStoryWahidi,
    coveragePercent: Math.round((asbabWithAnyWahidi / Math.max(1, asbabData.length)) * 1000) / 10,
  },
  mutashabihat: {
    totalThematicGroups: mutashabihatData.length,
    groupsWithKaramaniVerseHits: mutashabihatGroupsFound,
    coveragePercent: Math.round((mutashabihatGroupsFound / Math.max(1, mutashabihatData.length)) * 1000) / 10,
  },
};

fs.writeFileSync(
  path.join(__dirname, 'book-evidence-check.json'),
  JSON.stringify({ summary, asbabEvidence, mutashabihatEvidence }, null, 2)
);

function asbabConfidence(entry: typeof asbabEvidence[number]): 'high' | 'medium' | 'none' {
  if (entry.exactWahidiHit) return 'high';
  if (entry.hasWahidiStoryHit && entry.maxStoryScore >= 0.5) return 'medium';
  if (entry.wahidiPages.length > 0) return 'medium';
  return 'none';
}

function mutashabihatConfidence(group: typeof mutashabihatEvidence[number]): 'high' | 'medium' | 'none' {
  if (group.maxScore >= 0.8 && group.versesFoundInKaramani >= Math.max(2, Math.floor(group.verseCount / 3))) return 'high';
  if (group.maxScore >= 0.45 || group.versesFoundInKaramani > 0) return 'medium';
  return 'none';
}

const asbabMapLines = asbabEvidence
  .filter((entry) => asbabConfidence(entry) !== 'none')
  .map((entry) => `  ${entry.index}: { pages: [${entry.wahidiPages.slice(0, 10).join(', ')}], confidence: '${asbabConfidence(entry)}' }`);

const mutashabihatMapLines = mutashabihatEvidence
  .filter((group) => mutashabihatConfidence(group) !== 'none')
  .map((group) => `  '${group.id}': { pages: [${group.karamaniPages.slice(0, 12).join(', ')}], confidence: '${mutashabihatConfidence(group)}' }`);

fs.writeFileSync(
  path.join(repoRoot, 'data', 'asbab-book-evidence.ts'),
  `// Generated by scripts/verify/verify-book-evidence.ts.
// Conservative text-evidence map: page numbers are in the locally extracted OCR text
// of «أسباب النزول» للواحدي, not proof of isnad.

export type BookEvidenceLevel = 'high' | 'medium' | 'none';

export interface WahidiTextEvidence {
  pages: number[];
  confidence: Exclude<BookEvidenceLevel, 'none'>;
}

export const asbabWahidiEvidence: Record<number, WahidiTextEvidence> = {
${asbabMapLines.join(',\n')}
};
`
);

fs.writeFileSync(
  path.join(repoRoot, 'data', 'mutashabihat-book-evidence.ts'),
  `// Generated by scripts/verify/verify-book-evidence.ts.
// Conservative text-evidence map: page numbers are in the locally extracted text
// of «البرهان في توجيه متشابه القرآن» للكرماني, not a scholarly certification.

export type BookEvidenceLevel = 'high' | 'medium' | 'none';

export interface KaramaniTextEvidence {
  pages: number[];
  confidence: Exclude<BookEvidenceLevel, 'none'>;
}

export const mutashabihatKaramaniEvidence: Record<string, KaramaniTextEvidence> = {
${mutashabihatMapLines.join(',\n')}
};
`
);

console.log(JSON.stringify(summary, null, 2));
console.log('Wrote scripts/verify/book-evidence-check.json');
console.log('Wrote data/asbab-book-evidence.ts and data/mutashabihat-book-evidence.ts');
