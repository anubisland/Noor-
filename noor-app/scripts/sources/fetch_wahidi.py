"""Fetch «أسباب النزول» للواحدي from altafsir.com (Royal Aal al-Bayt Institute) into JSON.

Output: scripts/sources/wahidi.json — list of {surah, ayahs, heading, text, page_url}.
Raw pages are cached in scripts/sources/cache/wahidi/ (git-ignored), so reruns are offline.

Only text is extracted; any <script> on the pages is discarded and never executed.
Usage:  python -I scripts/sources/fetch_wahidi.py
"""
import html
import http.client
import json
import pathlib
import re
import time
import urllib.error
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parent
CACHE = ROOT / "cache" / "wahidi"
OUT = ROOT / "wahidi.json"
URL = "https://www.altafsir.com/AsbabAlnuzol.asp?SoraName={s}&Ayah=0&MyPageNo={p}&search=yes&img=A&LanguageID=1"
DELAY_SECONDS = 1.5  # be polite to the site


def looks_like_asbab_page(body: str) -> bool:
    """A real result page carries the site's pager/result markup; error, captcha or
    maintenance pages do not. Only such pages may be cached."""
    return "AsbabAlnuzol.asp" in body and ("GetPageInfo" in body or "TextResultArabic" in body)


def fetch(surah: int, page: int) -> str:
    path = CACHE / f"{surah:03d}-{page:03d}.html"
    if path.exists():
        body = path.read_text(encoding="utf-8")
        if not looks_like_asbab_page(body):
            raise RuntimeError(f"cached page is not a result page, delete it and rerun: {path}")
        return body
    req = urllib.request.Request(URL.format(s=surah, p=page), headers={"User-Agent": "Mozilla/5.0 (research fetch)"})
    for attempt in range(4):
        try:
            with urllib.request.urlopen(req, timeout=40) as r:
                body = r.read().decode("cp1256")  # strict: never cache text with decoding damage
            break
        except (urllib.error.URLError, TimeoutError, http.client.IncompleteRead) as e:  # network: back off, retry
            if attempt == 3:
                raise RuntimeError(f"failed surah {surah} page {page}: {e}") from e
            time.sleep(5 * (attempt + 1))
    if not looks_like_asbab_page(body):
        raise RuntimeError(f"surah {surah} page {page}: response is not a result page (error/captcha?)")
    tmp = path.with_suffix(".tmp")
    tmp.write_text(body, encoding="utf-8")
    tmp.replace(path)  # atomic: an interrupted run never leaves a partial cache file
    time.sleep(DELAY_SECONDS)
    return body


def clean(fragment: str) -> str:
    fragment = re.sub(r"(?is)<script.*?</script>", "", fragment)
    fragment = re.sub(r"(?i)<br\s*/?>", "\n", fragment)
    text = html.unescape(re.sub(r"<[^>]+>", "", fragment))
    return "\n".join(line.strip() for line in text.split("\n") if line.strip())


BLOCK = re.compile(r"(?is)<Font class='TextAyah'>\{</FONT>(.*?)<Font class='TextAyah'>\}</FONT>(.*?)</Table>")


def parse(page_html: str, surah: int, url: str) -> list[dict]:
    """Entries on one page. Raises if any result block on the page could not be parsed,
    so a markup change can never drop a passage silently."""
    entries = []
    for ayah_part, body_part in BLOCK.findall(page_html):
        ayahs = sorted({int(a) for s, a in re.findall(r"getAyah\('(\d+)','(\d+)'\)", ayah_part) if int(s) == surah})
        m = re.search(r"(?is)<font class='TextResultArabic'>(.*)", body_part)
        text = clean(m.group(1)) if m else ""
        if not ayahs or not text:
            raise RuntimeError(f"unparsable block (ayahs={ayahs}, text={len(text)} chars) on {url}")
        heading, _, rest = text.partition("\n")
        entries.append({"surah": surah, "ayahs": ayahs, "heading": heading, "text": rest, "page_url": url})
    raw_blocks = len(re.findall(r"(?i)<font class='TextResultArabic'>", page_html))
    if raw_blocks != len(entries):
        raise RuntimeError(f"{url}: {raw_blocks} result blocks on page but {len(entries)} parsed")
    return entries


def last_page(page_html: str, surah: int) -> int:
    pages = [int(p) for p in re.findall(rf"GetPageInfo\({surah},0,(\d+)\)", page_html)]
    return max(pages, default=1)


def main() -> None:
    CACHE.mkdir(parents=True, exist_ok=True)
    all_entries: list[dict] = []
    for surah in range(1, 115):
        # The pager only links ~10 pages ahead, so walk pages until one returns no entries
        # beyond the last advertised page (never trust the first page's links as the total).
        page, seen_last, previous = 0, 1, None
        while page < 200:
            page += 1
            body = fetch(surah, page)
            entries = parse(body, surah, URL.format(s=surah, p=page))
            seen_last = max(seen_last, last_page(body, surah))
            signature = [(e["ayahs"], e["heading"]) for e in entries]
            if (not entries and page >= seen_last) or signature == previous:
                break  # past the end (empty page, or the site repeating its last page)
            previous = signature
            all_entries += entries
        else:
            raise RuntimeError(f"surah {surah}: still finding pages after 200 — pagination misread")
        if page - 1 < seen_last and seen_last > 1:
            raise RuntimeError(f"surah {surah}: stopped at page {page - 1} but the pager advertised {seen_last}")
        print(f"surah {surah}: {page - 1} pages, total entries {len(all_entries)}", flush=True)
    covered = {e["surah"] for e in all_entries}
    print("surahs with no Wahidi entry (check against the book's table of contents):",
          [s for s in range(1, 115) if s not in covered])
    OUT.write_text(json.dumps(all_entries, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"wrote {len(all_entries)} entries to {OUT}")


if __name__ == "__main__":
    main()
