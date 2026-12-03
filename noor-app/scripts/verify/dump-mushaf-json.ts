import { writeFileSync } from 'fs';
import { quranData } from '../../data/quran';

// Dump Mushaf text (exact app source) to JSON for offline verification.
type Row = { surahId: number; ayah: number; juz: number; norm: string };

function norm(s: string): string {
  return s
    .split(/\s+/)
    .filter(Boolean)
    .join(' ')
    .replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06DC\u06DF-\u06E8\u06EA-\u06ED\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[ءؤئ]/g, '');
}

const rows: Row[] = [];
for (const s of quranData) {
  for (const ay of s.ayahs) {
    rows.push({ surahId: s.id, ayah: ay.ayahNumber, juz: ay.juz, norm: norm(ay.text) });
  }
}
writeFileSync('C:/Users/melwa/AppData/Local/Temp/halo-opencode/mushaf.json', JSON.stringify(rows), 'utf-8');
console.log('rows', rows.length);
