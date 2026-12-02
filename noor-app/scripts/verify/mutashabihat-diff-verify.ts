import { compareGroup, TYPE_LABELS } from '../../services/mutashabihatDiff';

const groups: [string, [number, number][]][] = [
  ['البقرة:٥ ↔ لقمان:٥', [[2, 5], [31, 5]]],
  ['القمر:١٧ ↔ القمر:٤٠', [[54, 17], [54, 40]]],
  ['البقرة:٢ ↔ النمل:٢ ↔ لقمان:٣', [[2, 2], [27, 2], [31, 3]]],
  ['البقرة:١٥٢ ↔ الرعد:٢٨', [[2, 152], [13, 28]]],
];

for (const [name, refs] of groups) {
  const c = compareGroup(refs.map(([s, a]) => ({ surahId: s, ayahNumber: a })));
  if (!c) { console.log(name, '-> null (ayah not found)'); continue; }
  console.log(`\n== ${name} | النوع: ${TYPE_LABELS[c.type]}`);
  for (const v of c.verses) {
    const changed = v.tokens.filter((t) => t.changed).map((t) => t.raw);
    console.log(`  ${v.surahId}:${v.ayahNumber}  الفروق: [${changed.join(' | ') || '—'}]`);
  }
}
