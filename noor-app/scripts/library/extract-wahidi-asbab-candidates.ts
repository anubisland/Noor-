// Extract candidate asbab-nuzul sections from the local OCR text of al-Wahidi.
// Output is a REVIEW artifact first; it is not added to production until manually reviewed.
// Run: npx tsx scripts/library/extract-wahidi-asbab-candidates.ts
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { quranData } from '../../data/quran';
import { asbabData } from '../../data/asbab-nuzul';
import { surahsMetadata } from '../../data/metadata';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..', '..');

const LIBRARY_DIR = [
  process.env.NOOR_LIBRARY_DIR,
  'C:\\Users\\melwa\\Documents\\Noor-OCR-Sources',
  path.join(repoRoot, '..', 'library', 'Noor-OCR-Sources'),
].filter(Boolean).find((dir) => fs.existsSync(dir as string)) as string;

const WAHIDI_FILE = path.join(LIBRARY_DIR, 'wahidi-asbab-ocr.txt');
const raw = fs.readFileSync(WAHIDI_FILE, 'utf8');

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

const surahName = new Map<number, string>();
for (const s of surahsMetadata) surahName.set(s.id, s.name);

type AyahDoc = { ref: string; surahId: number; ayahNumber: number; text: string; words: Set<string> };
const ayahDocs: AyahDoc[] = [];
const df = new Map<string, number>();
for (const surah of quranData) {
  for (const ayah of surah.ayahs) {
    const words = new Set(toArabicOnly(ayah.text).split(' ').filter((w) => w.length >= 4));
    for (const w of words) df.set(w, (df.get(w) || 0) + 1);
    ayahDocs.push({ ref: `${surah.id}:${ayah.ayahNumber}`, surahId: surah.id, ayahNumber: ayah.ayahNumber, text: ayah.text, words });
  }
}

function rankAyahs(query: string, limit = 5) {
  const words = Array.from(new Set(toArabicOnly(query).split(' ').filter((w) => w.length >= 4)));
  const rare = words.map((w) => ({ w, df: df.get(w) || 9999 })).filter((x) => x.df > 0).sort((a, b) => a.df - b.df).slice(0, 18);
  if (rare.length === 0) return [];
  const scored = new Map<string, { hits: number; rare: string[] }>();
  for (const w of rare) {
    for (const doc of ayahDocs) {
      if (!doc.words.has(w.w)) continue;
      const prev = scored.get(doc.ref) || { hits: 0, rare: [] };
      prev.hits += 1;
      prev.rare.push(w.w);
      scored.set(doc.ref, prev);
    }
  }
  const threshold = Math.min(6, Math.max(3, Math.ceil(rare.length * 0.4)));
  return Array.from(scored.entries())
    .filter(([, x]) => x.hits >= threshold)
    .map(([ref, x]) => {
      const doc = ayahDocs.find((d) => d.ref === ref)!;
      return {
        ref,
        surahId: doc.surahId,
        ayahNumber: doc.ayahNumber,
        surahName: surahName.get(doc.surahId) || `سورة ${doc.surahId}`,
        score: Math.round((x.hits / rare.length) * 100) / 100,
        matched: x.rare.slice(0, 8),
      };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

const rawEntries: Array<{ page: number; title: string; quote: string; story: string }> = [];
const pageMarker = /<<<PAGE\s+(\d+)>>>/g;
let pageMatch: RegExpExecArray | null;
let pageStart = 0;
let currentPage = 0;
const pages: { page: number; start: number; end: number }[] = [];
while ((pageMatch = pageMarker.exec(raw)) !== null) {
  if (currentPage) pages.push({ page: currentPage, start: pageStart, end: pageMatch.index });
  currentPage = Number(pageMatch[1]);
  pageStart = pageMarker.lastIndex;
}
if (currentPage) pages.push({ page: currentPage, start: pageStart, end: raw.length });

const headingRe = /قوله\s+ت[ع]?ال[يى]?/g;
for (const page of pages) {
  const text = raw.slice(page.start, page.end);
  headingRe.lastIndex = 0;
  let h: RegExpExecArray | null;
  const starts: number[] = [];
  while ((h = headingRe.exec(text)) !== null) starts.push(h.index);
  for (let i = 0; i < starts.length; i++) {
    const headingStart = starts[i];
    const headingEnd = starts[i + 1] ?? text.length;
    const chunk = text.slice(headingStart, headingEnd);
    const firstLine = chunk.split('\n').slice(0, 6).join('\n');
    const story = chunk.split('\n').slice(1).join('\n').replace(/\s+/g, ' ').trim();
    const quote = firstLine.replace(/.*قوله\s+ت[ع]?ال[يى]?[:\s]?/, '').slice(0, 260);
    if (quote.length > 12) rawEntries.push({ page: page.page, title: firstLine.slice(0, 120), quote, story: story.slice(0, 1400) });
  }
}

const existingAyahs = new Set<string>();
for (const entry of asbabData) {
  for (const a of entry.ayahs) existingAyahs.add(`${entry.surahId}:${a}`);
}

const candidates = rawEntries.map((e) => {
  const ranked = rankAyahs(`${e.quote} ${e.story.slice(0, 120)}`, 3);
  const best = ranked[0];
  return {
    page: e.page,
    title: e.title,
    quote: e.quote,
    storyLength: e.story.length,
    story: e.story,
    bestRef: best?.ref || null,
    surahId: best?.surahId || null,
    ayahNumber: best?.ayahNumber || null,
    surahName: best?.surahName || null,
    score: best?.score || 0,
    isExistingAyah: best ? existingAyahs.has(best.ref) : false,
    ranked: ranked.map((r) => r.ref),
  };
});

const highConfidenceMissing = candidates
  .filter((c) => c.bestRef && c.score >= 0.7 && !c.isExistingAyah && c.storyLength >= 180)
  .sort((a, b) => b.score - a.score || a.page - b.page);

const summary = {
  libraryDir: LIBRARY_DIR,
  rawHeadings: rawEntries.length,
  candidatesWithAyah: candidates.filter((c) => c.bestRef).length,
  existingAyahMatches: candidates.filter((c) => c.isExistingAyah).length,
  highConfidenceMissing: highConfidenceMissing.length,
  scoreBreakdown: {
    '>=0.85': candidates.filter((c) => c.bestRef && c.score >= 0.85).length,
    '0.7-0.84': candidates.filter((c) => c.bestRef && c.score >= 0.7 && c.score < 0.85).length,
    '0.55-0.69': candidates.filter((c) => c.bestRef && c.score >= 0.55 && c.score < 0.7).length,
  },
};

fs.writeFileSync(
  path.join(__dirname, 'wahidi-asbab-candidates.json'),
  JSON.stringify({
    summary,
    highConfidenceMissing,
    allRankedCandidates: candidates
      .filter((c) => c.bestRef)
      .sort((a, b) => b.score - a.score || a.page - b.page)
      .slice(0, 300),
    samplesWithoutAyah: candidates.filter((c) => !c.bestRef).slice(0, 30),
  }, null, 2)
);
console.log(JSON.stringify(summary, null, 2));
console.log('Wrote scripts/library/wahidi-asbab-candidates.json');
