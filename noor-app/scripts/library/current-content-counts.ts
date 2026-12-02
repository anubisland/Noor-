// Counts of the current in-app reference sections.
// Run: npx tsx scripts/library/current-content-counts.ts
import { asbabData } from '../../data/asbab-nuzul';
import { mutashabihatData } from '../../data/mutashabihat';
import { mutashabihatByAyah } from '../../data/mutashabihat-from-waqar';
import { quranTopics } from '../../data/topics';
import { quranpediaTopics } from '../../data/topics-from-quranpedia';
import { concordanceStats } from '../../services/concordance';

const asbabOccasions = asbabData.reduce((sum, e) => sum + e.occasions.length, 0);
const asbabSurahs = new Set(asbabData.map((e) => e.surahId)).size;

const comprehensiveSourceAyahs = Object.keys(mutashabihatByAyah).length;
const comprehensiveGroups = Object.values(mutashabihatByAyah).reduce((sum, groups) => sum + groups.length, 0);
const comprehensivePositions = Object.values(mutashabihatByAyah).reduce(
  (sum, groups) => sum + groups.reduce((s, list) => s + list.length, 0),
  0
);
const thematicGroups = mutashabihatData.length;
const thematicVerses = mutashabihatData.reduce((sum, g) => sum + g.verses.length, 0);

const quranTopicsWithAyahs = quranTopics.filter((t: any) => t.ayahs && String(t.ayahs).length > 0).length;
const quranpediaWithAyahs = quranpediaTopics.filter((t: any) => t.ayahs && String(t.ayahs).length > 0).length;
const concordance = concordanceStats();

const out = {
  asbab: {
    entries: asbabData.length,
    surahs: asbabSurahs,
    occasions: asbabOccasions,
  },
  mutashabihat: {
    comprehensive: {
      sourceAyahsWithMuts: comprehensiveSourceAyahs,
      groups: comprehensiveGroups,
      positions: comprehensivePositions,
    },
    thematic: {
      groups: thematicGroups,
      verses: thematicVerses,
    },
  },
  topics: {
    manualQuranTopics: {
      count: quranTopics.length,
      withAyahs: quranTopicsWithAyahs,
    },
    quranpediaTopics: {
      count: quranpediaTopics.length,
      withAyahs: quranpediaWithAyahs,
    },
  },
  concordance,
};

console.log(JSON.stringify(out, null, 2));
