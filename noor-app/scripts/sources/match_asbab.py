"""Match every occasion in data/asbab-nuzul.ts against the classical books.

Sources (fetched beforehand):
  - scripts/sources/wahidi.json            «أسباب النزول» للواحدي (altafsir.com) — fetch_wahidi.py
  - scripts/sources/cache/suyuti/lubab.txt «لباب النقول» للسيوطي (OpenITI)
  - scripts/verify/cache/canonical-qurancom-uthmani.json  Mushaf text, to locate Suyuti's ayahs

Method: Arabic is normalised (no diacritics, unified alef/ya/ta-marbuta), then the share of
the occasion's word 3-grams that also occur in a book passage is the match score.
A match only counts for the same surah; the passage's ayahs are compared with the entry's.

Output: scripts/sources/asbab-match.json and a summary on stdout.
Usage:  python -I scripts/sources/match_asbab.py
"""
import json
import pathlib
import re

APP = pathlib.Path(__file__).resolve().parents[2]
SRC = APP / "scripts" / "sources"
STRONG, PARTIAL = 0.5, 0.25

_DIACRITICS = re.compile(r"[ؐ-ًؚ-ٰٟۖ-ۭـ]")


def normalize(text: str) -> str:
    text = _DIACRITICS.sub("", text)
    text = re.sub("[إأآٱا]", "ا", text)
    text = text.replace("ى", "ي").replace("ی", "ي").replace("ة", "ه").replace("ک", "ك")
    text = re.sub("[ؤئ]", "ء", text)
    text = re.sub(r"[^ء-ي\s]", " ", text)
    return re.sub(r"\s+", " ", text).strip()


def grams(text: str, n: int = 3) -> set[tuple[str, ...]]:
    words = normalize(text).split()
    return {tuple(words[i:i + n]) for i in range(len(words) - n + 1)}


def score(needle: set, haystack: set) -> float:
    return len(needle & haystack) / len(needle) if needle else 0.0


# ---------- loaders ----------

def load_app_entries() -> list[dict]:
    ts = (APP / "data" / "asbab-nuzul.ts").read_text(encoding="utf-8")
    ts = ts.split("export const asbabBySurah", 1)[0]  # second export is the same entries re-indexed
    entries = []
    pattern = re.compile(r"\{ surahId: (\d+), ayahs: \[([\d,\s]*)\], occasions: \[(.*?)\] \},?\n", re.S)
    for idx, m in enumerate(pattern.finditer(ts)):
        occasions = [s.replace("\\'", "'") for s in re.findall(r"'((?:[^'\\]|\\.)*)'", m.group(3))]
        entries.append({"index": idx, "surah": int(m.group(1)),
                        "ayahs": [int(a) for a in m.group(2).split(",") if a.strip()],
                        "occasions": occasions})
    return entries


def load_quran() -> dict[int, list[tuple[int, str]]]:
    raw = json.loads((APP / "scripts" / "verify" / "cache" / "canonical-qurancom-uthmani.json").read_text(encoding="utf-8"))
    by_surah: dict[int, list[tuple[int, str]]] = {}
    for key, text in raw.items():
        s, a = map(int, key.split(":"))
        by_surah.setdefault(s, []).append((a, normalize(text)))
    for s in by_surah:
        by_surah[s].sort()
    return by_surah


def load_wahidi() -> list[dict]:
    return json.loads((SRC / "wahidi.json").read_text(encoding="utf-8"))


def load_surah_names() -> list[str]:
    """Normalised surah names in Mushaf order, without the word «سورة»."""
    ts = (APP / "data" / "metadata.ts").read_text(encoding="utf-8")
    names = [normalize(n) for n in re.findall(r"name: '([^']+)'", ts)]
    return [re.sub(r"^سوره\s+", "", n) for n in names][:114]


def load_suyuti(quran: dict) -> list[dict]:
    """Split «لباب النقول» into per-surah passages and tag each passage with its ayahs.

    Surah headings in this edition often sit mid-line («... سورة الكوثر ك أخرج ...»), so
    the book is cut at «سورة <name>» searched in Mushaf order. A surah whose heading is
    not found is merged into the previous block. Within a surah, passages are cut at
    «قوله تعالى»; a passage's ayahs are those whose word 4-grams occur in it.
    """
    raw = (SRC / "cache" / "suyuti" / "lubab.txt").read_text(encoding="utf-8")
    body = raw.split("#META#Header#End#", 1)[-1]
    body = re.sub(r"PageV\d+P\d+|ms\d+", " ", body)
    text = normalize(body.replace("~~", " ").replace("#", " "))
    starts, pos = {}, 0
    for surah, name in enumerate(load_surah_names(), start=1):
        for heading in ["سوره " + name] + [f"سوره {a} " for a in SUYUTI_ALIASES.get(surah, [])]:
            found = text.find(heading, pos)
            if found != -1:
                starts[surah], pos = found, found
                break
    order = sorted(starts.items(), key=lambda kv: kv[1])
    passages = []
    for i, (surah, start) in enumerate(order):
        end = order[i + 1][1] if i + 1 < len(order) else len(text)
        # «المعوذتين» is one heading covering both final surahs.
        covered = (113, 114) if surah == 113 and "سوره المعوذتين" in text[start:start + 20] else (surah,)
        for s in covered:
            ayah_grams = [(a, grams(t, 4)) for a, t in quran.get(s, [])]
            for chunk in re.split(r"قوله تعالي", text[start:end]):
                g = grams(chunk, 4)
                ayahs = [a for a, ag in ayah_grams if ag & g]
                passages.append({"surah": s, "ayahs": ayahs, "text": chunk.strip()})
    return passages


# Older surah names used as headings in «لباب النقول».
SUYUTI_ALIASES = {9: ["براءه"], 68: ["ن"], 94: ["الم نشرح"], 113: ["المعوذتين"]}


# ---------- matching ----------

def best(occasion: str, surah: int, passages: list[dict]) -> dict:
    g = grams(occasion)
    top = {"score": 0.0, "ayahs": [], "excerpt": ""}
    for p in passages:
        if p["surah"] != surah:
            continue
        sc = score(g, p.setdefault("_g", grams(p["text"])))
        if sc > top["score"]:
            top = {"score": round(sc, 3), "ayahs": p["ayahs"], "excerpt": (p.get("heading", "") + " " + p["text"])[:160]}
    return top


def verdict(m: dict, ayahs: list[int]) -> str:
    if m["score"] < PARTIAL:
        return "not_found"
    level = "strong" if m["score"] >= STRONG else "partial"
    if m["ayahs"] and not set(m["ayahs"]) & set(ayahs):
        return level + "_other_ayah"
    return level


def main() -> None:
    quran = load_quran()
    wahidi, suyuti = load_wahidi(), load_suyuti(quran)
    results, tally = [], {}
    for e in load_app_entries():
        for i, occ in enumerate(e["occasions"]):
            w, s = best(occ, e["surah"], wahidi), best(occ, e["surah"], suyuti)
            row = {"entry": e["index"], "occasion": i, "surah": e["surah"], "ayahs": e["ayahs"],
                   "wahidi": {**w, "verdict": verdict(w, e["ayahs"])},
                   "suyuti": {**s, "verdict": verdict(s, e["ayahs"])},
                   "app_text": occ[:200]}
            results.append(row)
            key = (row["wahidi"]["verdict"], row["suyuti"]["verdict"])
            tally[key] = tally.get(key, 0) + 1
    (SRC / "asbab-match.json").write_text(json.dumps(results, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"occasions: {len(results)}  wahidi passages: {len(wahidi)}  suyuti passages: {len(suyuti)}")
    for (w, s), n in sorted(tally.items(), key=lambda kv: -kv[1]):
        print(f"  wahidi={w:22s} suyuti={s:22s} {n}")


if __name__ == "__main__":
    main()
