"""Build data/asbab-books.json: occasions of revelation quoted verbatim from two classical books.

  - «أسباب النزول» للواحدي (ت ٤٦٨هـ)        scripts/sources/wahidi.json   (fetch_wahidi.py, altafsir.com)
  - «لباب النقول في أسباب النزول» للسيوطي (ت ٩١١هـ)  scripts/sources/cache/suyuti/lubab.txt (OpenITI)

Book text is not edited, only cleaned of edition markers (page/line numbers) and with
Quranic quotes «* ( ... ) *» shown as ﴿ ... ﴾. Each Suyuti passage is placed on the ayah of
its Quranic quote (matched in the Mushaf). The build fails rather than guess: an unplaceable
passage, an unexpected missing surah heading, or an ayah number out of range stops it.
Every passage not placed by a direct quote match is listed in scripts/sources/asbab-review.md.

Output shape: { "<surah>": [ { "ayahs": [..], "sources": [ { "book": "wahidi"|"suyuti", "text": "..." } ] } ] }
Usage:  python -I scripts/sources/build_asbab.py
"""
import json
import pathlib
import re

from match_asbab import APP, SRC, grams, load_quran, load_surah_names, normalize, SUYUTI_ALIASES

OUT = APP / "data" / "asbab-books.json"

# ---------- Suyuti: raw (display) text, segmented by surah then «قوله تعالى» ----------

_CHAR_CLASS = {"ا": "[اأإآٱ]", "ه": "[هة]", "ي": "[يى]", "ء": "[ءأإؤئ]", " ": r"\s+"}


def heading_regex(name: str) -> re.Pattern:
    """Regex for «سورة <name>» in unvocalised book text, tolerant of alef/ta-marbuta/ya spelling."""
    body = "".join(_CHAR_CLASS.get(ch, re.escape(ch)) for ch in name)
    return re.compile(r"سور[ةه]\s+" + body + r"(?![ء-ي])")


def suyuti_clean_text() -> str:
    raw = (SRC / "cache" / "suyuti" / "lubab.txt").read_text(encoding="utf-8")
    body = raw.split("#META#Header#End#", 1)[-1]
    body = re.sub(r"PageV\d+P\d+|ms\d+", " ", body)
    body = body.replace("~~", " ").replace("#", " ")
    body = re.sub(r"\*\s*\(\s*(.*?)\s*\)\s*\*", r"﴿\1﴾", body, flags=re.S)
    return re.sub(r"\s+", " ", body).strip()


def skeleton(text: str) -> str:
    """Spelling-insensitive (consonantal) form: Uthmani rasm drops/joins alefs («يٰأيها»,
    «قٰنت») and writes alef as ya («هدىٰهم») where the book writes «يا أيها», «قانت»,
    «هداهم» — so the weak letters ا و ي, hamza and spaces are removed."""
    return re.sub(r"[اوي ء]", "", normalize(text))


def place_quote(quote: str, ayahs: list[tuple[int, str]], after: int = 0) -> tuple[list[int], str]:
    """Ayah of a Quranic quote and the rule that placed it: quote inside an ayah
    ("quote_in_ayah"), an ayah inside the quote — a quote spanning ayahs ("ayah_in_quote"),
    else the quote's first three words ("quote_head"). When several ayahs match (common
    phrases), the first at/after `after` wins, since the book follows Mushaf order; falling
    back to an earlier ayah is marked "+backward" for review."""
    q = skeleton(quote)
    if len(q) < 5:
        return [], ""
    skels = [(a, skeleton(t)) for a, t in ayahs]
    for rule, test in (("quote_in_ayah", lambda t: q in t), ("ayah_in_quote", lambda t: len(t) >= 4 and t in q)):
        hits = [a for a, t in skels if test(t)]
        if hits:
            return pick(hits, after, rule)
    head = skeleton(" ".join(normalize(quote).split()[:3]))
    return pick([a for a, t in skels if len(head) >= 6 and head in t], after, "quote_head")


def pick(hits: list[int], after: int, rule: str) -> tuple[list[int], str]:
    if not hits:
        return [], ""
    forward = next((a for a in hits if a >= after), None)
    return ([forward], rule) if forward is not None else ([hits[0]], rule + "+backward")


# Passages whose quote is a single word or a joined Uthmani spelling («أمّن» = «أم من»),
# placed by hand after checking the full quote/story against the Mushaf.
# Key: (surah, opening quote, words right after the quote) so an entry matches one passage only.
MANUAL_PLACEMENT = {
    (2, "أو كصيب", "الآية ك أخرج ابن جرير"): 19,          # ﴿أو كصيب من السماء فيه ظلمات ورعد وبرق﴾
    (2, "ولا تأكلوا", "الآية أخرج ابن أبي حاتم عن سعيد بن جبير"): 188,  # ﴿ولا تأكلوا أموالكم بينكم بالباطل﴾
    (6, "وأقسموا", "الآية أخرج ابن جرير عن محمد بن كعب"): 109,   # ﴿وأقسموا بالله جهد أيمانهم لئن جاءتهم آية﴾
    (8, "وإذا تتلى", "الآية أخرج ابن جرير عن سعيد بن جبير"): 31,  # ﴿وإذا تتلى عليهم آياتنا﴾ (النضر بن الحارث)
    (16, "وأوفوا", "الآية (ك) أخرج ابن جرير عن بريدة"): 91,       # ﴿وأوفوا بعهد الله إذا عاهدتم﴾
    (39, "أم من هو قانت آناء الليل", "الآية أخرج ابن أبي حاتم عن ابن عمر"): 9,  # ﴿أمّن هو قانت آناء الليل﴾
    (39, "أم من هو قانت", "الآية قال نزلت في عثمان"): 9,
    (49, "يا أيها الناس", "الآية أخرج ابن أبي حاتم عن ابن أبي مليكة"): 13,  # ﴿إنا خلقناكم من ذكر وأنثى﴾ (أذان بلال)
    (76, "وأسيرا", "قال لم يكن النبي"): 8,                         # ﴿ويطعمون الطعام على حبه مسكينا ويتيما وأسيرا﴾
}


def manual_ayah(surah: int, quote: str, chunk: str) -> int | None:
    after_quote = chunk.split("﴾", 1)[-1].strip()
    for (s, q, follows), ayah in MANUAL_PLACEMENT.items():
        if s == surah and quote.strip() == q and after_quote.startswith(follows):
            return ayah
    return None


def place_passage(chunk: str, surah: int, ayahs: list[tuple[int, str]], after: int) -> tuple[list[int], str]:
    """(ayahs, rule) for a Suyuti passage: manual table, then each Quranic quote in turn
    (usually «* ( ... ) *», now ﴿...﴾; some passages use plain «( ... )»), then word overlap."""
    quotes = re.findall(r"﴿(.*?)﴾", chunk) or re.findall(r"\(([^()]{6,80})\)", chunk)
    if quotes:
        manual = manual_ayah(surah, quotes[0], chunk)
        if manual is not None:
            return [manual], "manual"
    for i, q in enumerate(quotes):
        words = q.split()
        # Retry without the first word: quotes may start with disjoined letters («ألم أحسب
        # الناس») that form their own ayah.
        for trimmed, candidate in ((False, q), (True, " ".join(words[1:]) if len(words) >= 3 else "")):
            hit, rule = place_quote(candidate, ayahs, after) if candidate else ([], "")
            if hit:
                return hit, rule + ("+trimmed" if trimmed else "") + (f"+quote{i + 1}" if i else "")
    g = grams(chunk, 4)
    hit = [a for a, t in ayahs if grams(t, 4) & g][:1]
    return hit, "word_overlap" if hit else "unplaced"


# Surahs with no heading in «لباب النقول»: the book gives no occasion for them (it says so
# explicitly for الفيل); الناس is covered by the single heading «المعوذتين» under الفلق.
SUYUTI_NO_HEADING = [1, 27, 41, 67, 71, 84, 85, 90, 91, 96, 98, 101, 103, 105, 112, 114]


def suyuti_passages(quran: dict, dropped: list | None = None) -> list[dict]:
    text = suyuti_clean_text()
    starts, pos = {}, 0
    for surah, name in enumerate(load_surah_names(), start=1):
        for candidate in [name] + SUYUTI_ALIASES.get(surah, []):
            m = heading_regex(candidate).search(text, pos)
            if m:
                starts[surah], pos = m.start(), m.start()
                break
    missing = sorted(set(range(1, 115)) - set(starts))
    if missing != SUYUTI_NO_HEADING:
        raise RuntimeError(f"Suyuti surah headings not found: {missing}; expected exactly {SUYUTI_NO_HEADING}")
    order = sorted(starts.items(), key=lambda kv: kv[1])
    if [s for s, _ in order] != sorted(starts):
        raise RuntimeError("Suyuti surah headings are out of Mushaf order — a heading matched a mention in a narration")
    out = []
    for i, (surah, start) in enumerate(order):
        end = order[i + 1][1] if i + 1 < len(order) else len(text)
        last = 0
        for chunk in re.split(r"(?=قوله تعالى)", text[start:end]):
            chunk = chunk.strip()
            if len(chunk) < 40:  # split debris such as a bare «قوله تعالى»; recorded for review
                if chunk and dropped is not None:
                    dropped.append((surah, chunk))
                continue
            ayahs, rule = place_passage(chunk, surah, quran.get(surah, []), last)
            if ayahs:
                last = ayahs[0]
            out.append({"surah": surah, "ayahs": ayahs, "rule": rule, "text": chunk})
    return out


# ---------- merge into ayah groups ----------

def attach(surah_groups: list[dict], ayahs: list[int]) -> dict:
    """Smallest existing group containing these ayahs, else the smallest overlapping one,
    else a new group."""
    want = set(ayahs)
    containing = [g for g in surah_groups if want and want <= set(g["ayahs"])]
    overlapping = [g for g in surah_groups if want and want & set(g["ayahs"])]
    candidates = containing or overlapping
    if candidates:
        return min(candidates, key=lambda g: len(g["ayahs"]))
    group = {"ayahs": ayahs, "sources": []}
    surah_groups.append(group)
    return group


def merge_identical(surah_groups: list[dict]) -> list[dict]:
    """One card per ayah set: the book sometimes has two entries for the same ayahs."""
    merged: dict[tuple, dict] = {}
    for g in surah_groups:
        key = tuple(g["ayahs"])
        if key in merged:
            merged[key]["sources"] += g["sources"]
        else:
            merged[key] = g
    return list(merged.values())


def validate(groups: dict[int, list[dict]], verse_counts: dict[int, int]) -> None:
    for s, surah_groups in groups.items():
        for g in surah_groups:
            if not g["ayahs"] or min(g["ayahs"]) < 1 or max(g["ayahs"]) > verse_counts[s]:
                raise RuntimeError(f"surah {s}: ayahs {g['ayahs']} outside 1..{verse_counts[s]}")
            if any(src["book"] not in ("wahidi", "suyuti") or not src["text"].strip() for src in g["sources"]):
                raise RuntimeError(f"surah {s} ayahs {g['ayahs']}: unknown book or empty text")


def build(review: list) -> dict:
    quran = load_quran()
    wahidi = json.loads((SRC / "wahidi.json").read_text(encoding="utf-8"))
    groups: dict[int, list[dict]] = {}
    for w in wahidi:
        text = (w["heading"] + "\n" + w["text"]).strip()
        groups.setdefault(w["surah"], []).append({"ayahs": w["ayahs"], "sources": [{"book": "wahidi", "text": text}]})
    dropped: list = []
    for p in suyuti_passages(quran, dropped):
        if p["rule"] == "unplaced":
            raise RuntimeError(f"Suyuti passage could not be placed in surah {p['surah']}: {p['text'][:80]}")
        if p["rule"] != "quote_in_ayah":
            review.append((p["surah"], p["ayahs"], p["rule"], p["text"][:110]))
        attach(groups.setdefault(p["surah"], []), p["ayahs"])["sources"].append({"book": "suyuti", "text": p["text"]})
    review += [(s, [], "dropped_fragment", chunk) for s, chunk in dropped]
    for s in groups:
        groups[s] = sorted(merge_identical(groups[s]), key=lambda g: g["ayahs"][0])
    validate(groups, {s: len(v) for s, v in quran.items()})
    return {str(s): groups[s] for s in sorted(groups)}


def write_review(review: list) -> None:
    """Every passage not placed by a direct quote match, for scholarly/editorial review."""
    lines = [
        "# أسباب النزول — مواضع تحتاج مراجعة", "",
        "مقاطع «لباب النقول» التي لم تُحدَّد آيتها بمطابقة مباشرة للاقتباس القرآني داخل آية واحدة.",
        "manual = يدوي موثّق في build_asbab.py؛ ayah_in_quote = اقتباس يمتد على أكثر من آية؛",
        "quote_head = بأول ثلاث كلمات؛ trimmed = بعد حذف الحروف المقطّعة؛ quoteN = بالاقتباس رقم N؛",
        "backward = قبل الموضع السابق في الكتاب؛ word_overlap = بتشابه الألفاظ؛ dropped_fragment = بقايا تقطيع لم تُعرض.", "",
        "| السورة | الآية | القاعدة | بداية النص |", "|---|---|---|---|",
    ]
    for surah, ayahs, rule, text in sorted(review, key=lambda r: (r[0], r[1][:1])):
        lines.append(f"| {surah} | {','.join(map(str, ayahs))} | {rule} | {text.replace('|', '/')} |")
    (SRC / "asbab-review.md").write_text("\n".join(lines) + "\n", encoding="utf-8")


def main() -> None:
    review: list = []
    data = build(review)
    OUT.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    write_review(review)
    n_groups = sum(len(v) for v in data.values())
    n_src = {b: sum(1 for v in data.values() for g in v for s in g["sources"] if s["book"] == b) for b in ("wahidi", "suyuti")}
    print(f"surahs {len(data)}  ayah-groups {n_groups}  sources {n_src}  to review {len(review)}")
    print(f"wrote {OUT} ({OUT.stat().st_size // 1024} KB) and {SRC / 'asbab-review.md'}")


if __name__ == "__main__":
    main()
