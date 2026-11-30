export type { TafsirEntry } from './types';
export { muyassarTafsir } from './muyassar';
export { jalalaynTafsir } from './jalalayn';
export { baghawiTafsir } from './baghawi';

import { muyassarTafsir } from './muyassar';
import { jalalaynTafsir } from './jalalayn';
import { baghawiTafsir } from './baghawi';
import type { TafsirEntry } from './types';

// Offline (bundled) tafsirs only. The larger tafsirs (Sa3di, Waseet, Ibn Kathir,
// Tabari, Qurtubi) are loaded at runtime via services/tafsirRemote.ts.
const tafsirSources: Record<string, TafsirEntry[]> = {
  'muyassar': muyassarTafsir,
  'jalalayn': jalalaynTafsir,
  'baghawi': baghawiTafsir,
};

export function getTafsirForAyah(
  surahId: number,
  ayahNumber: number,
  source: string
): string | undefined {
  const tafsirData = tafsirSources[source];
  if (!tafsirData) return undefined;

  const exact = tafsirData.find(
    (e) => e.surahId === surahId && e.ayahNumber === ayahNumber
  );
  if (exact && exact.text && exact.text.trim()) {
    return exact.text;
  }
  return undefined;
}
