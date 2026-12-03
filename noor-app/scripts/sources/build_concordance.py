"""Build data/concordance-roots.json: a root-based index of Quran words (on the plan of
«المعجم المفهرس لألفاظ القرآن الكريم»: root → derived word (lemma) → every occurrence).

Source: Quranic Arabic Corpus morphology v0.4 (corpus.quran.com, GNU GPL), via the corrected
Arabic-script fork github.com/mustafa0x/quran-morphology — cache/concordance/quran-morphology.txt.

Every occurrence is checked against the Mushaf text the app shows: the word number must exist
in that ayah and the word there must carry the same letters as the corpus word; any mismatch
stops the build. Particles and pronouns have no root and are left out, as in the printed index.

Output: { "roots": { "<root>": { "<lemma>": [[surah, ayah, word], …] } }, "jamid": { "<lemma>": [[s, a, w], …] } }
Usage:  python -I scripts/sources/build_concordance.py
"""
import json
import re
from collections import Counter, defaultdict

from match_asbab import APP, SRC, normalize

MORPH = SRC / "cache" / "concordance" / "quran-morphology.txt"
QURAN = APP / "scripts" / "verify" / "cache" / "canonical-qurancom-uthmani.json"
OUT = APP / "data" / "concordance-roots.json"

# Quranic pause and annotation marks that stand as separate tokens in the Mushaf text.
MARK_ONLY = re.compile(r"^[ۖ-ۭؐ-ؚ۞۩۞]+$")


def mushaf_words() -> dict[tuple[int, int], list[str]]:
    raw = json.loads(QURAN.read_text(encoding="utf-8"))
    out = {}
    for key, text in raw.items():
        s, a = map(int, key.split(":"))
        out[(s, a)] = [w for w in text.split() if not MARK_ONLY.match(w)]
    return out


def corpus_words() -> dict[tuple[int, int, int], dict]:
    """(surah, ayah, word) → {"form": full word, "roots": [(root, lemma)…], "jamid": [lemma…]}.

    A word can carry two rooted stems («يَبْنَؤُمَّ» = ابن + أمّ, 20:94); both are kept.
    Rootless nouns that the printed index lists — proper names (PN) and fixed nouns such as
    «وَيْل»، «سُندُس»، «إِسْتَبْرَق» — go to "jamid"; pronouns, relatives, demonstratives,
    interrogatives, conditionals, adverbs and similar function words are left out (tallied)."""
    words: dict[tuple[int, int, int], dict] = {}
    for line in MORPH.read_text(encoding="utf-8").splitlines():
        if not line.strip() or line.startswith("#"):
            continue
        loc, form, pos, feats = line.split("\t")
        s, a, w, _seg = map(int, loc.split(":"))
        entry = words.setdefault((s, a, w), {"form": "", "roots": [], "jamid": []})
        entry["form"] += form
        parts = feats.split("|")
        tags = dict(t.split(":", 1) for t in parts if ":" in t)
        flags = [t for t in parts if ":" not in t]
        if "ROOT" in tags:
            if "LEM" not in tags:
                raise RuntimeError(f"{loc}: ROOT without LEM — corpus format changed?")
            entry["roots"].append((tags["ROOT"], tags["LEM"]))
        elif pos == "N" and "LEM" in tags:
            kind = flags[0] if flags else ""
            if kind == "PN" or (kind not in FUNCTION_TAGS and tags["LEM"] not in FUNCTION_LEMMAS):
                entry["jamid"].append(tags["LEM"])
            else:
                EXCLUDED[kind or tags["LEM"]] += 1
    return words


# Rootless nouns that are function words, not indexed (as in the printed index).
FUNCTION_TAGS = {"PRON", "REL", "DEM", "T", "INTG", "COND", "LOC", "NV", "ADDR"}
FUNCTION_LEMMAS = {"ذُو", "كَم", "كَأَيِّن", "رُب"}
EXCLUDED: "Counter[str]" = Counter()


def skeleton(text: str) -> str:
    """Letters only: the corpus and the Mushaf text differ in some vowel/sign encodings."""
    return re.sub(r"[اويء ى]", "", normalize(text))


def align(corpus: list[dict], ayah_words: list[str]) -> list[int] | None:
    """Mushaf word position (1-based) for each corpus word of one ayah, or None if they do not
    line up. The corpus joins «بَعْدَمَا» where this Mushaf writes «بَعْدَ مَا»: a corpus word
    equal to two Mushaf words maps to the first of them."""
    positions, i = [], 0
    for e in corpus:
        target = skeleton(e["form"])
        if i < len(ayah_words) and skeleton(ayah_words[i]) == target:
            positions.append(i + 1)
            i += 1
        elif i + 1 < len(ayah_words) and skeleton(ayah_words[i] + ayah_words[i + 1]) == target:
            positions.append(i + 1)
            i += 2
        else:
            return None
    return positions if i == len(ayah_words) else None


def build() -> dict:
    mushaf = mushaf_words()
    by_ayah: dict[tuple[int, int], list[dict]] = defaultdict(list)
    for (s, a, _w), e in sorted(corpus_words().items()):
        by_ayah[(s, a)].append(e)
    if set(by_ayah) != set(mushaf):
        raise RuntimeError("corpus and Mushaf cover different ayahs")
    roots: dict[str, dict[str, list]] = defaultdict(lambda: defaultdict(list))
    jamid: dict[str, list] = defaultdict(list)
    mismatches = []
    for (s, a), corpus in sorted(by_ayah.items()):
        positions = align(corpus, mushaf[(s, a)])
        if positions is None:
            mismatches.append((s, a, " ".join(e["form"] for e in corpus)[:60], " ".join(mushaf[(s, a)])[:60]))
            continue
        for e, pos in zip(corpus, positions):
            for root, lemma in e["roots"]:
                roots[root][lemma].append([s, a, pos])
            for lemma in e["jamid"]:
                jamid[lemma].append([s, a, pos])
    if mismatches:
        sample = "\n".join(map(str, mismatches[:15]))
        raise RuntimeError(f"{len(mismatches)} corpus words do not match the Mushaf text:\n{sample}")
    return {"roots": {r: dict(lemmas) for r, lemmas in sorted(roots.items())},
            "jamid": dict(sorted(jamid.items()))}


def main() -> None:
    data = build()
    OUT.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    roots = data["roots"]
    n_lemmas = sum(len(v) for v in roots.values())
    n_occ = sum(len(o) for v in roots.values() for o in v.values())
    jamid = data["jamid"]
    print(f"roots {len(roots)}  lemmas {n_lemmas}  occurrences {n_occ}")
    print(f"proper names / fixed nouns {len(jamid)}  occurrences {sum(map(len, jamid.values()))}")
    print("left out as function words:", ", ".join(f"{k} {v}" for k, v in EXCLUDED.most_common()))
    print(f"wrote {OUT} ({OUT.stat().st_size // 1024} KB)")


if __name__ == "__main__":
    main()
