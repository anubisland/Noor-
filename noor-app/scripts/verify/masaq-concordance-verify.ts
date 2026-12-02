// Dev verification (not shipped): compare the app's concordance top-frequency
// counts against the MASAQ morphology corpus (word-level, deduped by word id).
// Run: npx tsx scripts/verify/masaq-concordance-verify.ts
import fs from 'fs';
import { topFrequentWords } from '../../services/concordance';
import { normalizeArabic } from '../../services/arabicSearch';

function keyOf(word: string): string {
  let k = normalizeArabic(word);
  if (k.length > 4 && k.startsWith('ال')) k = k.slice(2);
  return k;
}

const CSV = 'C:/Users/melwa/Documents/Noor-Quran-Books-Reference/concordance/MASAQ.csv';
const text = fs.readFileSync(CSV, 'utf8');
const lines = text.split(/\r?\n/);
const header = lines[0].split(',');
const iSura = header.indexOf('Sura_No');
const iVerse = header.indexOf('Verse_No');
const iWordNo = header.indexOf('Word_No');
const iWD = header.indexOf('Without_Diacritics');

const masaq = new Map<string, number>();
const seenWord = new Set<string>();
let wordRows = 0;
for (let i = 1; i < lines.length; i++) {
  const line = lines[i];
  if (!line) continue;
  const cols = line.split(','); // front columns are comma-free
  const wid = cols[iSura] + ':' + cols[iVerse] + ':' + cols[iWordNo];
  if (seenWord.has(wid)) continue;
  seenWord.add(wid);
  wordRows++;
  const wd = cols[iWD] ?? '';
  const k = keyOf(wd);
  if (!k) continue;
  masaq.set(k, (masaq.get(k) ?? 0) + 1);
}

const appTop = topFrequentWords(25);
console.log(`MASAQ distinct word rows: ${wordRows}; app distinct keys counted.`);
console.log('word | app | masaq | delta');
let exact = 0;
let within = 0;
for (const t of appTop) {
  const k = keyOf(t.word);
  const m = masaq.get(k) ?? 0;
  const d = t.count - m;
  if (d === 0) exact++;
  else if (Math.abs(d) <= 2) within++;
  console.log(`${t.word} | ${t.count} | ${m} | ${d >= 0 ? '+' : ''}${d}`);
}
console.log(`\nOf top ${appTop.length}: exact ${exact}, within±2 ${within}.`);
