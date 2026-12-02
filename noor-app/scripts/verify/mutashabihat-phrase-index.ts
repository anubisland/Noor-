import { quranData } from '../../data/quran';
import { normWord } from '../../services/mutashabihatDiff';

const tokenize = (t: string) =>
  t.split(/\s+/).filter((x) => x.length > 0 && /[؀-ۿ]/.test(x)).map((x) => normWord(x));

type Ref = { s: number; a: number };
const NG = 4;
const gram = new Map<string, Set<string>>();
const refText = new Map<string, string>();
const refSurah = new Map<string, number>();

for (const s of quranData) {
  for (const ay of s.ayahs) {
    const key = `${s.id}:${ay.ayahNumber}`;
    refText.set(key, ay.text);
    refSurah.set(key, s.id);
    const toks = tokenize(ay.text);
    for (let i = 0; i + NG <= toks.length; i++) {
      const g = toks.slice(i, i + NG).join(' ');
      const set = gram.get(g) || new Set<string>();
      set.add(key);
      gram.set(g, set);
    }
  }
}

// Verses that share at least one >=NG identical normalized phrase.
const shared = new Map<string, Set<string>>();
for (const [g, refs] of gram) {
  if (refs.size >= 2) {
    const arr = [...refs];
    for (let i = 0; i < arr.length; i++)
      for (let j = i + 1; j < arr.length; j++) {
        const k = arr[i] < arr[j] ? `${arr[i]}~${arr[j]}` : `${arr[j]}~${arr[i]}`;
        (shared.get(k) || shared.set(k, new Set()).get(k)!).add(g);
      }
  }
}

const pairs = [...shared.entries()].sort((a, b) => b[1].size - a[1].size);
console.log(`عدد الآيات المفهرسة: ${refText.size}`);
console.log(`عدد الأزواج المتشاركة في عبارة ≥ ${NG} كلمات: ${pairs.length}`);
console.log('\nأقوى ١٢ زوجًا (بعدد العبارات المشتركة):');
for (const [k, gs] of pairs.slice(0, 12)) {
  const [x, y] = k.split('~');
  console.log(`  ${x} ↔ ${y}  (عبارات مشتركة=${gs.size})`);
}

// The case the user flagged: what does البقرة:5 truly match?
const b5 = '2:5';
const matches = pairs.filter(([k]) => k.split('~').includes(b5)).map(([k]) => k.split('~').find((r) => r !== b5));
console.log(`\nالبقرة:٥ تشارك عبارة طويلة مع: ${matches.length ? [...new Set(matches)].join(', ') : 'لا شيء بحد ${NG}'}`);
