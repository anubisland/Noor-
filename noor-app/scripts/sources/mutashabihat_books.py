"""Parse two classical mutashabihat books (OpenITI text) into placed entries.

  - «أسرار التكرار في القرآن» (البرهان في توجيه متشابه القرآن) للكرماني  cache/mutashabihat/kirmani.txt
  - «كشف المعاني في المتشابه من المثاني» لابن جماعة                    cache/mutashabihat/ibnjamaa.txt

An entry = one numbered paragraph (al-Kirmani) or one «مسألة» (Ibn Jama'a), under its book
surah heading. Its first Quranic quote is the primary ayah (in that surah); a later quote
preceded by a surah name («وفي يس {وسواء}») is a similar ayah in that surah; a later quote
introduced by «بعده / بعدها / في هذه السورة» is a similar ayah in the same surah.
Every anchor records the rule that placed it, for the review report.
"""
import re

from build_asbab import place_quote, skeleton
from match_asbab import SRC, load_quran, load_surah_names, normalize

BOOKS = {"kirmani": "kirmani.txt", "ibnjamaa": "ibnjamaa.txt"}

# Older or alternative surah names used by the books (normalised when used).
ALIASES = {
    9: ["براءة"], 17: ["بني إسرائيل", "سبحان"], 40: ["المؤمن", "غافر"], 41: ["حم السجدة", "فصلت", "السجدة"],
    35: ["الملائكة"], 47: ["القتال"], 67: ["تبارك"], 76: ["هل أتى", "الدهر"], 96: ["اقرأ"],
    109: ["الكافرين"], 111: ["تبت"], 94: ["الم نشرح", "الانشراح"], 32: ["تنزيل السجدة", "الم السجدة"],
    23: ["المؤمنين"], 42: ["حم عسق"], 63: ["المنافقين"], 68: ["ن"],
}


def clean(raw: str) -> str:
    body = raw.split("#META#Header#End#", 1)[-1]
    body = re.sub(r"PageV\d+P\d+|ms\d+", " ", body)
    body = body.replace("~~", " ")
    body = re.sub(r"(?m)^#(?!##)\s?", "", body)  # paragraph markers, keep ### structural lines
    return body


# ---------- surah names ----------

def name_variants() -> list[tuple[str, int]]:
    """(normalised name, surah) pairs, longest first, for headings and «وفي <name>» references."""
    pairs = []
    for sid, name in enumerate(load_surah_names(), start=1):
        pairs.append((name, sid))
        for alias in ALIASES.get(sid, []):
            pairs.append((normalize(alias), sid))
    return sorted(pairs, key=lambda p: -len(p[0]))


def heading_surah(heading: str, quran: dict, variants: list[tuple[str, int]]) -> int | None:
    """Surah id for a book heading such as «سورة هود عليه السلام» or «سورة إذا السماء انشقت»."""
    h = re.sub(r"^سوره\s+", "", normalize(heading)).strip()
    for v, sid in variants:
        if h == v or h.startswith(v + " "):
            return sid
    for sid, ayahs in quran.items():  # heading = the surah's opening words
        if len(h) >= 6 and ayahs and ayahs[0][1].startswith(h):
            return sid
    return None


def split_surahs(text: str, quran: dict) -> list[tuple[int, str]]:
    variants = name_variants()
    parts = re.split(r"(?m)^###\s*\|+\s*(سورة[^\n]*)$", text)
    out, last = [], 0
    for i in range(1, len(parts), 2):
        sid = heading_surah(parts[i], quran, variants)
        if sid is None:
            raise RuntimeError(f"unrecognised surah heading: {parts[i]!r}")
        if sid < last:
            raise RuntimeError(f"surah heading out of order: {parts[i]!r} after surah {last}")
        if sid == last:  # repeated heading for the same surah: continue its block
            out[-1] = (sid, out[-1][1] + "\n" + parts[i + 1])
            continue
        out.append((sid, parts[i + 1]))
        last = sid
    return out




def split_entries(book: str, block: str) -> tuple[list[str], list[str]]:
    """(entries, dropped fragments). Fragments under 25 characters are returned, not lost,
    so a short «قد سبق» cross-reference shows up in the review report."""
    if book == "ibnjamaa":
        # The editor's ayah numbers «(14)» sit inside the quote's own parentheses and break
        # the bracket pairing («(وإنا إلى ربنا لمنقلبون (14) وفى …»); footnote marks «(1)» too.
        block = re.sub(r"\(\s*\d+\s*\)", " ", block)
    if book == "kirmani":
        chunks = re.split(r"(?m)^###\s*\|+\s*\d+\s*-?\s*$", block)
    else:  # Ibn Jama'a: numbering restarts mid-book, so split on «مسألة»
        chunks = re.split(r"مسألة\s*:", block)
    kept, dropped = [], []
    for c in chunks:
        c = re.sub(r"(?m)^###.*$", "", c)
        c = re.sub(r"\s+", " ", c).strip()
        if len(c) >= 25:
            kept.append(c)
        elif c:
            dropped.append(c)
    return kept, dropped


# ---------- quotes and placement ----------

QUOTE = {"kirmani": re.compile(r"\{([^{}]{2,300})\}"), "ibnjamaa": re.compile(r"\(([^()]{3,300})\)")}
PAREN = re.compile(r"\(([^()]{3,300})\)")
DIRECT = ("quote_in_ayah", "ayah_in_quote")
SAME_SURAH = re.compile(r"(بعده|بعدها|بعد ذلك|فيها|في هذه السوره|في السوره)\s*:?\s*$")
# A bare «وقال / ثم قال» continues the surah named last («وقال في المائدة: … وقال: (لا يعلمون)»).
CONTINUES = re.compile(r"(ثم قال|وقال)\s*:?\s*$")
# Surahs named after prophets: «في قصة نوح وهود» names a story, not Surah Hud.
PROPHET_SURAHS = {10, 11, 12, 14, 19, 31, 47, 71}
# The explanation starts here; quotes after it are the scholar's reasoning, not compared places.
EXPLANATION = {"ibnjamaa": re.compile(r"جوابه"), "kirmani": re.compile(r"(?<!\S)(?:لأن|لان)\S*")}


def normalize_keep_digits(text: str) -> str:
    """normalize(), but the editor's ayah numbers after surah names («وفي مريم 48») survive."""
    parts = [normalize(tok) if not tok.isdigit() else tok for tok in re.split(r"(\d+)", text)]
    return " ".join(p for p in parts if p.strip())


def named_surahs(window: str, variants: list[tuple[str, int]]) -> list[tuple[int, int | None]]:
    """(surah, ayah number given by the book or None) for surahs named between two quotes:
    «وفي يس», «في المائدة ولقمان 21», «وفي مريم 48 ويس 74». Skipped: a name after «قصة»
    (a prophet's story), a prophet-named surah joined only by a bare «و», and negated
    mentions («ولم يكن في هود»)."""
    c = " " + normalize_keep_digits(window) + " "
    found: list[tuple[int, int, int | None]] = []
    taken = [False] * len(c)
    for v, sid in variants:
        pattern = r"(?<=\s)((?:و?ف[يى]\s+)?(?:سوره\s+)?)(و?)(" + re.escape(v) + r")(?=\s)(?:\s+(\d{1,3})(?!\s+\d))?"
        for m in re.finditer(pattern, c):
            start, end = m.start(3), m.end(3)
            if any(taken[start:end]):
                continue
            introducer, bare_waw = m.group(1).strip(), m.group(2)
            if not introducer and not bare_waw:
                continue  # an ordinary word that happens to equal a surah name
            if "قصه" in c[max(0, m.start() - 20):start]:
                continue
            if re.search(r"(لم يكن|ليس)\s*(و?ف[يى])?\s*$", c[max(0, m.start() - 15):m.start()] + m.group(1)):
                continue
            if sid in PROPHET_SURAHS and not introducer and not m.group(4):
                continue  # «وهود» in a list of prophets; «ولقمان 21» with an ayah number is a surah
            for i in range(start, end):
                taken[i] = True
            found.append((start, sid, int(m.group(4)) if m.group(4) else None))
    return [(sid, num) for _, sid, num in sorted(found)]


def entry_quotes(book: str, entry: str) -> list[tuple[int, int, str]]:
    """(start, end, quote) spans. al-Kirmani normally uses {…} but sometimes (…);
    Ibn Jama'a sometimes leaves the first quote unbracketed: «قوله تعالى: سواء عليهم وفى يس (…)»."""
    pattern = QUOTE[book] if book == "ibnjamaa" or "{" in entry else PAREN
    quotes = [(m.start(), m.end(), m.group(1)) for m in pattern.finditer(entry)]
    if book == "ibnjamaa":
        # Also an opening «(» that never closes: «قوله تعالى في يوسف: (ولما بلغ أشده … وفي القصص: (…)».
        m = re.match(r"\s*قوله تعالى[^:()]{0,40}:\s*\(?\s*([^()؟]+?)(?=\s+و?ف[يى]\s|\s+وقال|\s*[()؟،.]|\s+-)", entry)
        if m and (not quotes or m.start(1) < quotes[0][0]):
            quotes.insert(0, (m.start(1), m.end(1), m.group(1)))
    return [trim_quote(entry, q) for q in quotes]


# A quote whose closing bracket is missing runs on into the scholar's words:
# «(أولو كان آباؤهم لا يعقلون شيئا ولا يهتدون. وقال في المائدة: …)».
RUN_ON = re.compile(r"[.؟]\s|\s(?:وقال|وفى|وفي|في سورة)\s")


def trim_quote(entry: str, quote: tuple[int, int, str]) -> tuple[int, int, str]:
    """Cut a run-on quote at the first sentence end or «وقال / وفي»; the rest goes back to
    the following window so a surah named there is still seen."""
    start, end, text = quote
    m = RUN_ON.search(text)
    if not m or m.start() < 3:
        return quote
    inner_start = entry.find(text, start)
    return (start, inner_start + m.start(), text[: m.start()])


def word_skeleton(text: str) -> str:
    """Per-word consonantal form, keeping word boundaries: «فتولى فرعون» must not match
    «إلى فرعون», nor «فسوف تعلمون» match «سوف تعلمون»."""
    return " " + " ".join(skeleton(w) for w in normalize(text).split()) + " "


def whole_words(quote: str, ayah_text: str) -> bool:
    q = word_skeleton(quote).strip()
    return bool(q) and f" {q} " in word_skeleton(ayah_text)


def similarity(a: str, b: str) -> float:
    aw, bw = set(a.split()), set(b.split())
    return len(aw & bw) / max(1, min(len(aw), len(bw)))


def place_related(quote: str, target: int, book_ayah: int | None, primary: dict, quran: dict) -> tuple[int | None, str]:
    """Ayah in `target` for a compared quote.
    1. The book's own ayah number («وفي مريم 48») wins; if the quote does not occur in that
       ayah it is flagged «+quote_mismatch» for review.
    2. Otherwise candidates are ayahs containing the quote (spelling-insensitive), or for a
       one/two-word quote («وفى فاطر: (وكانوا)») ayahs containing those exact words; a lone
       word of ≤3 letters («قل») is too common to place and is refused.
    3. Several candidates: the one closest in wording to the primary ayah («+closest_of_N»)."""
    ayahs = quran.get(target, [])
    exclude = primary["ayah"] if target == primary["surah"] else None
    primary_text = dict(quran[primary["surah"]])[primary["ayah"]]
    q_skel = skeleton(quote)
    words = normalize(quote).split()
    if len(q_skel) >= 5:
        cands, rule = [(a, t) for a, t in ayahs if q_skel in skeleton(t)], "quote_in_ayah"
    elif len(words) == 1 and len(words[0]) <= 3:
        cands, rule = [], "too_short"
    else:
        cands, rule = [(a, t) for a, t in ayahs if words and all(w in t.split() for w in words)], "short_quote_word"
    cands = [(a, t) for a, t in cands if a != exclude]
    exact = [(a, t) for a, t in cands if whole_words(quote, t)]
    cands = exact or cands  # whole-word matches beat letter-run matches
    if book_ayah and 1 <= book_ayah <= len(ayahs) and book_ayah != exclude:
        ok = any(a == book_ayah for a, _ in cands) or rule == "too_short"
        return book_ayah, "book_ayah_number" + ("" if ok else "+quote_mismatch")
    if not cands:
        return None, rule
    if len(cands) == 1:
        return cands[0][0], rule
    best = max(cands, key=lambda c: similarity(primary_text, c[1]))
    return best[0], rule + "+closest_of_" + str(len(cands))


def place_primary(quotes, surah: int, quran: dict, after: int) -> tuple[dict | None, int]:
    """First quote that places in the entry's surah. A loose match after the previous entry
    loses to a direct match anywhere in the surah (the book may go back: «إلى فرعون» is 20:24).
    Using a later quote than the first is recorded as «+from_quote_N»."""
    ayahs = quran.get(surah, [])
    for i, (_, _, quote) in enumerate(quotes):
        hit, rule = place_quote(quote, ayahs, after)
        if hit and not rule.startswith(DIRECT):
            hit2, rule2 = place_quote(quote, ayahs, 0)
            if hit2 and rule2.startswith(DIRECT):
                hit, rule = hit2, rule2 + "+whole_surah"
        if hit and rule.startswith("quote_in_ayah") and not whole_words(quote, dict(ayahs)[hit[0]]):
            # letters matched across a word boundary; prefer an ayah with the quote as whole words
            exact = [a for a, t in ayahs if whole_words(quote, t)]
            if exact:
                pick = next((a for a in exact if a >= after), exact[0])
                hit, rule = [pick], "quote_in_ayah+whole_words"
        if hit:
            return {"surah": surah, "ayah": hit[0], "rule": rule + (f"+from_quote_{i + 1}" if i else "")}, i
    return None, -1


def place_entry(book: str, surah: int, entry: str, quran: dict, variants, after: int) -> dict | None:
    cut = EXPLANATION[book].search(entry)
    question_end = cut.start() if cut else len(entry)
    quotes = entry_quotes(book, entry)
    primary, used = place_primary(quotes, surah, quran, after)
    if primary is None:
        return None
    related, failed = [], []
    prev_end, last_target = quotes[used][1], surah
    for start, end, quote in quotes[used + 1:]:
        window, prev_end = entry[prev_end:start], end
        if start >= question_end:
            break
        targets = [(t, num, "named_surah") for t, num in named_surahs(window, variants)]
        tail = normalize(window)[-30:]
        if not targets and SAME_SURAH.search(tail):
            targets = [(surah, None, "same_surah")]
        elif not targets and CONTINUES.search(tail):
            targets = [(last_target, None, "same_surah" if last_target == surah else "continued_surah")]
        if targets:
            last_target = targets[-1][0]
        for target, num, prefix in targets:  # no surah named: a quote inside the explanation
            ayah, rule = place_related(quote, target, num, primary, quran)
            if ayah is None:
                failed.append((target, quote, rule))
            elif all((r["surah"], r["ayah"]) != (target, ayah) for r in related):
                related.append({"surah": target, "ayah": ayah, "rule": f"{prefix}:{rule}"})
    return {"primary": primary, "related": related, "failed": failed}


ARABIC_DIGITS = str.maketrans("0123456789", "٠١٢٣٤٥٦٧٨٩")


def display_text(book: str, entry: str) -> str:
    """The author's words only. Ibn Jama'a's edition leaves page numbers («…بغير حق. 34») and
    broken ayah markers («بنورهم) 21)») in the text — editor additions, removed. al-Kirmani's
    editor added ayah references («وفي الأعراف 160», «﴿…﴾ : 4») — kept, as Arabic-Indic digits."""
    if book == "kirmani":
        entry = re.sub(r"\{([^{}]+)\}", r"﴿\1﴾", entry)
        entry = re.sub(r"\s*:\s*(\d+)", r" (\1)", entry)
    else:
        entry = re.sub(r"(?<!\S)\d+\s*\)", " ", entry)
        entry = re.sub(r"(?<!\S)\d+(?!\S)", " ", entry)
    entry = re.sub(r"\s+", " ", entry).strip()
    return entry.translate(ARABIC_DIGITS)


def parse_book(book: str, quran: dict) -> tuple[list[dict], list[tuple]]:
    """Placed entries, plus issues for the review report: (kind, book, surah, where, text)."""
    text = clean((SRC / "cache" / "mutashabihat" / BOOKS[book]).read_text(encoding="utf-8"))
    variants = name_variants()
    placed, issues = [], []
    for surah, block in split_surahs(text, quran):
        after = 0
        entries, dropped = split_entries(book, block)
        issues += [("dropped_fragment", book, surah, "", d) for d in dropped]
        for entry in entries:
            res = place_entry(book, surah, entry, quran, variants, after)
            if res is None:
                issues.append(("unplaced", book, surah, "", entry[:120]))
                continue
            after = res["primary"]["ayah"]
            for target, quote, rule in res.pop("failed"):
                issues.append((f"related_unplaced:{rule}", book, surah, f"{after} → سورة {target}", quote))
            placed.append({"book": book, **res, "text": display_text(book, entry)})
    return placed, issues


if __name__ == "__main__":
    q = load_quran()
    for b in BOOKS:
        p, iss = parse_book(b, q)
        print(b, "placed", len(p), "with similar ayahs", sum(1 for e in p if e["related"]), "issues", len(iss))
