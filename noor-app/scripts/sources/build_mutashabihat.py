"""Build data/mutashabihat-books.json from al-Kirmani and Ibn Jama'a (see mutashabihat_books.py).

One card per primary ayah: the ayah itself, the similar ayahs the books compare it with,
and each book's passage verbatim (Quranic quotes shown as ﴿…﴾ where the book marks them).
The build fails on an ayah number outside its surah. Entries that could not be placed, and
anchors placed by anything but a direct quote match, go to scripts/sources/mutashabihat-review.md.

Output: { "<surah>": [ { "ayah": n, "related": [[surah, ayah], …], "sources": [ { "book", "text" } ] } ] }
Usage:  python -I scripts/sources/build_mutashabihat.py
"""
import json
import re

from match_asbab import APP, SRC, load_quran
from mutashabihat_books import BOOKS, parse_book

OUT = APP / "data" / "mutashabihat-books.json"
# Rules that need no human check: an exact quote match, or the book's own ayah number.
# Anything else (closest-of-N, short words, backward, quote mismatch, …) goes to review.
DIRECT_RULES = {"quote_in_ayah", "ayah_in_quote", "quote_in_ayah+whole_surah", "ayah_in_quote+whole_surah",
                "quote_in_ayah+whole_words", "book_ayah_number"}


def build(review: list) -> dict:
    quran = load_quran()
    verse_counts = {s: len(v) for s, v in quran.items()}
    cards: dict[tuple[int, int], dict] = {}
    for book in BOOKS:
        placed, issues = parse_book(book, quran)
        review += issues
        for e in placed:
            p = e["primary"]
            key = (p["surah"], p["ayah"])
            card = cards.setdefault(key, {"ayah": p["ayah"], "related": [], "sources": []})
            if re.search(r"[0-9]", e["text"]):
                raise RuntimeError(f"edition digits left in {book} passage at {p['surah']}:{p['ayah']}: {e['text'][:80]}")
            card["sources"].append({"book": book, "text": e["text"]})
            if p["rule"] not in DIRECT_RULES:
                review.append(("primary:" + p["rule"], book, p["surah"], str(p["ayah"]), e["text"][:110]))
            for r in e["related"]:
                pair = [r["surah"], r["ayah"]]
                if pair not in card["related"]:
                    card["related"].append(pair)
                if r["rule"].split(":", 1)[-1] not in DIRECT_RULES:
                    review.append(("related:" + r["rule"], book, p["surah"], f"{p['ayah']} → {r['surah']}:{r['ayah']}", e["text"][:110]))
    by_surah: dict[int, list[dict]] = {}
    for (s, a), card in sorted(cards.items()):
        for rs, ra in [(s, a)] + card["related"]:
            if not 1 <= ra <= verse_counts.get(rs, 0):
                raise RuntimeError(f"ayah {rs}:{ra} out of range (card {s}:{a})")
        card["related"].sort()
        by_surah.setdefault(s, []).append(card)
    return {str(s): v for s, v in sorted(by_surah.items())}


def write_review(review: list) -> None:
    lines = [
        "# المتشابهات — مواضع تحتاج مراجعة", "",
        "unplaced = مدخل لم تُحدَّد آيته فلم يُعرض في التطبيق (غالبه إحالات «تقدّم» أو تتمّات)؛ dropped_fragment = بقايا قصيرة؛",
        "related_unplaced = موضع قارن به العالم وسمّى سورته لكن لم تُحدَّد آيته فلم تُعرض الآية (يبقى ذكره في نص العالم)؛",
        "book_ayah_number = رقم الآية من محقق الكتاب؛ +quote_mismatch = الاقتباس لا يوجد في تلك الآية؛ from_quote_N = من اقتباس غير الأول؛",
        "short_quote_word = الاقتباس كلمة أو كلمتان فحُدّدت الآية بوجود الكلمة؛ closest_of_N = اختيرت الأقرب",
        "لفظًا إلى الآية الأصلية من N آيات؛ quote_head = بأول ثلاث كلمات؛ backward = قبل الموضع السابق.", "",
        "| النوع | الكتاب | السورة | الموضع | بداية النص |", "|---|---|---|---|---|",
    ]
    for kind, book, surah, where, text in sorted(review, key=lambda r: (r[0], r[1], r[2])):
        lines.append(f"| {kind} | {book} | {surah} | {where} | {text.replace('|', '/')} |")
    (SRC / "mutashabihat-review.md").write_text("\n".join(lines) + "\n", encoding="utf-8")


def main() -> None:
    review: list = []
    data = build(review)
    OUT.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    write_review(review)
    cards = [c for v in data.values() for c in v]
    print(f"surahs {len(data)}  cards {len(cards)}  with similar ayahs {sum(1 for c in cards if c['related'])}"
          f"  both books {sum(1 for c in cards if len({s['book'] for s in c['sources']}) == 2)}  to review {len(review)}")
    print(f"wrote {OUT} ({OUT.stat().st_size // 1024} KB)")


if __name__ == "__main__":
    main()
