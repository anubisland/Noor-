import fs from 'fs';
import path from 'path';

const p = path.join(process.cwd(), 'scripts/verify/book-evidence-check.json');
const data = JSON.parse(fs.readFileSync(p, 'utf8'));

console.log('ASBAB sample:');
for (const e of (data.asbabEvidence || []).filter((x: any) => x.wahidiPages.length).slice(0, 8)) {
  console.log(`- ${e.ref}: pages ${e.wahidiPages.slice(0,5).join(', ')} samplePhrase=${e.evidenceSamples?.[0]?.phrase?.slice(0,80)}`);
}

console.log('\nMUTASHABIHAT sample:');
for (const g of (data.mutashabihatEvidence || []).filter((x: any) => x.versesFoundInKaramani > 0).slice(0, 8)) {
  console.log(`- ${g.id}: ${g.versesFoundInKaramani}/${g.verseCount} karamaniPages=${g.karamaniPages.slice(0,6).join(', ')}`);
}

console.log('\nLOW ASBAB count:');
console.log(data.summary.asbab);
console.log('\nLOW MUT count:');
console.log(data.summary.mutashabihat);
