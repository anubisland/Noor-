// On-demand (runtime) tafsir loader. The 5 large tafsirs are NOT bundled (they
// exceed the JS bundle string limit); instead their per-surah gzipped JSON is
// fetched from the hosted app origin when the user opens that surah + tafsir.
// Requires an internet connection. Falls back to clear states, never blank-as-loaded.
// Named import: pako's ESM build (pako.mjs, used by the bundler) has NO default
// export, so `import pako from 'pako'` yields an object without .ungzip at runtime.
import { ungzip } from 'pako';
import { Platform } from 'react-native';
import { BASE_PATH } from '../constants/basePath';

export const OFFLINE_TAFSIR_IDS = ['muyassar', 'jalalayn', 'baghawi'] as const;
export const ONDEMAND_TAFSIR_IDS = ['sa3di', 'waseet', 'ibn-kathir', 'tabari', 'qurtubi'] as const;

// Hosted alongside the app (public/tafsir). Web fetches same-origin so it works
// wherever the PWA is deployed; native apps use the noor-quran.elwazir.org copy.
const TAFSIR_BASE = Platform.OS === 'web'
  ? `${BASE_PATH}/tafsir/`
  : 'https://noor-quran.elwazir.org/tafsir/';
const FETCH_TIMEOUT_MS = 20000;

export function isOnDemandSource(id: string): boolean {
  return (ONDEMAND_TAFSIR_IDS as readonly string[]).includes(id);
}

// In-memory cache: "source:surahId" -> Map(ayahNumber -> text)
const cache = new Map<string, Map<number, string>>();
// In-flight de-dupe so concurrent callers share one fetch.
const inflight = new Map<string, Promise<Map<number, string>>>();

async function loadSurah(source: string, surahId: number): Promise<Map<number, string>> {
  const key = `${source}:${surahId}`;
  const cached = cache.get(key);
  if (cached) return cached;
  const existing = inflight.get(key);
  if (existing) return existing;

  const url = `${TAFSIR_BASE}${source}-${surahId}.json.gz`;
  const p = (async () => {
    // AbortController + timeout so a stalled connection surfaces as an error
    // (and the inflight entry is cleared) instead of hanging on 'loading'.
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
    try {
      const res = await fetch(url, { signal: controller.signal });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const buf = await res.arrayBuffer();
      // pako v3: `toText:true` decodes gzipped UTF-8 JSON to a string.
      // (The old `to:'string'` option is removed in pako 3 and yields garbage.)
      const json = ungzip(new Uint8Array(buf), { toText: true });
      const parsed = JSON.parse(json);
      if (!Array.isArray(parsed)) throw new Error('malformed tafsir payload');
      const map = new Map<number, string>();
      for (const e of parsed as Array<{ n?: unknown; t?: unknown }>) {
        if (e && typeof e.n === 'number' && typeof e.t === 'string') map.set(e.n, e.t);
      }
      cache.set(key, map);
      inflight.delete(key);
      return map;
    } finally {
      clearTimeout(timer);
    }
  })();

  p.catch(() => inflight.delete(key));
  inflight.set(key, p);
  return p;
}

// Returns the cached map for a surah if already loaded, without triggering a fetch.
export function getCachedRemoteSurahTafsir(
  source: string,
  surahId: number
): Map<number, string> | undefined {
  return cache.get(`${source}:${surahId}`);
}

// Downloads (or returns cached) tafsir map (ayahNumber -> text) for an entire surah.
export async function loadRemoteSurahTafsir(
  source: string,
  surahId: number
): Promise<Map<number, string>> {
  return loadSurah(source, surahId);
}

// Returns the tafsir text for a specific ayah from an on-demand source, downloading
// the surah's file on first use. Returns null when the file loaded but has no entry
// for this ayah (a distinct "not available" state, never a silent blank). Throws on
// network/parse failure so the caller can show a connection error.
export async function getRemoteTafsirText(
  source: string,
  surahId: number,
  ayahNumber: number
): Promise<string | null> {
  const map = await loadSurah(source, surahId);
  if (!map.has(ayahNumber)) return null;
  return map.get(ayahNumber) ?? '';
}
