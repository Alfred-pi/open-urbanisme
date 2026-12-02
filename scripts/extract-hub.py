#!/usr/bin/env python3
"""
Extract public content from https://openurbanism.ch (Drupal 9 Open Social)
into structured JSON + mirrored images for the integrated Hub Resource Center.

Outputs:
  - src/data/hub-index.json       (taxonomies FR/EN/ES, groups, cards & search index)
  - public/hub-data/items/<id>.json (full detail payload: sanitized HTML, Markdown, attachments)
  - public/hub-media/images/*     (mirrored hero & inline images)
"""

from __future__ import annotations

import concurrent.futures
import hashlib
import html as html_lib
import json
import mimetypes
import os
import re
import sys
import time
import unicodedata
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from bs4 import BeautifulSoup, NavigableString, Tag

BASE_URL = "https://openurbanism.ch"
ROOT = Path(__file__).resolve().parent.parent
OUT_INDEX = ROOT / "src" / "data" / "hub-index.json"
OUT_ITEMS_DIR = ROOT / "public" / "hub-data" / "items"
OUT_MEDIA_DIR = ROOT / "public" / "hub-media" / "images"

HEADERS = {
    "User-Agent": "Mozilla/5.0 (compatible; OpenUrbanismHubBuilder/1.0)",
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
}

MONTHS = {
    # French
    "janvier": 1, "janv": 1, "jan": 1,
    "fevrier": 2, "février": 2, "fev": 2, "fév": 2, "feb": 2,
    "mars": 3, "mar": 3,
    "avril": 4, "avr": 4, "apr": 4,
    "mai": 5, "may": 5,
    "juin": 6, "jun": 6,
    "juillet": 7, "juil": 7, "jul": 7,
    "aout": 8, "août": 8, "aou": 8, "aug": 8,
    "septembre": 9, "sept": 9, "sep": 9,
    "octobre": 10, "oct": 10,
    "novembre": 11, "nov": 11,
    "decembre": 12, "décembre": 12, "dec": 12, "déc": 12,
    # English
    "january": 1, "february": 2, "march": 3, "april": 4,
    "june": 6, "july": 7, "august": 8, "september": 9,
    "october": 10, "november": 11, "december": 12,
    # Spanish
    "enero": 1, "febrero": 2, "marzo": 3, "abril": 4,
    "mayo": 5, "junio": 6, "julio": 7, "agosto": 8,
    "septiembre": 9, "octubre": 10, "noviembre": 11, "diciembre": 12,
}


def fetch_bytes(url: str, retries: int = 3) -> tuple[int, str, bytes, str]:
    full = urllib.parse.urljoin(BASE_URL, url)
    last_err: Exception | None = None
    for attempt in range(retries):
        req = urllib.request.Request(full, headers=HEADERS)
        try:
            with urllib.request.urlopen(req, timeout=25) as r:
                return r.status, r.geturl(), r.read(), r.headers.get("Content-Type", "")
        except urllib.error.HTTPError as e:
            if e.code in (403, 404, 410):
                return e.code, e.geturl(), b"", ""
            last_err = e
        except Exception as e:
            last_err = e
        time.sleep(0.6 * (attempt + 1))
    raise RuntimeError(f"Failed fetching {full}: {last_err}")


def fetch_html(url: str) -> tuple[int, str, str]:
    status, final, data, _ = fetch_bytes(url)
    return status, final, data.decode("utf-8", errors="replace")


def slugify(text: str, max_len: int = 64) -> str:
    norm = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode("ascii")
    norm = re.sub(r"[^a-zA-Z0-9]+", "-", norm.lower()).strip("-")
    if len(norm) > max_len:
        norm = norm[:max_len].rstrip("-")
    return norm or "item"


def normalize_href(href: str) -> str:
    href = href.replace("/index%2ephp", "").replace("/index.php", "")
    href = urllib.parse.urljoin(BASE_URL, href)
    return href


def parse_date_str(text: str) -> str:
    """Parse '7 septembre 2026', '21 August 2026', '7 sep 2026' -> YYYY-MM-DD."""
    if not text:
        return ""
    cleaned = re.sub(r"[•·,|]", " ", text).strip()
    # Try "DD Month YYYY"
    m = re.search(r"\b(\d{1,2})\s+([A-Za-zÀ-ÿ\.]+)\s+(\d{4})\b", cleaned)
    if m:
        day = int(m.group(1))
        mon_key = m.group(2).rstrip(".").lower()
        year = int(m.group(3))
        mon = MONTHS.get(mon_key)
        if mon:
            return f"{year:04d}-{mon:02d}-{day:02d}"
    # Try "Month DD, YYYY"
    m2 = re.search(r"\b([A-Za-zÀ-ÿ\.]+)\s+(\d{1,2}),?\s+(\d{4})\b", cleaned)
    if m2:
        mon_key = m2.group(1).rstrip(".").lower()
        day = int(m2.group(2))
        year = int(m2.group(3))
        mon = MONTHS.get(mon_key)
        if mon:
            return f"{year:04d}-{mon:02d}-{day:02d}"
    # Fallback YYYY
    m3 = re.search(r"\b(20\d{2})\b", cleaned)
    if m3:
        return f"{m3.group(1)}-01-01"
    return ""


def parse_taxonomies() -> dict[str, dict[str, dict[str, str]]]:
    """Fetch official FR, EN, ES taxonomy option labels from Drupal Views forms."""
    result: dict[str, dict[str, dict[str, str]]] = {
        "topicTypes": {},
        "eventTypes": {},
        "domains": {},
        "themes": {},
    }
    for lang in ("fr", "en", "es"):
        _, _, html = fetch_html(f"/{lang}/all-topics")
        soup = BeautifulSoup(html, "html.parser")
        for form in soup.find_all("form"):
            if "topic" not in (form.get("action") or ""):
                continue
            for sel_name, bucket in [
                ("field_topic_type_target_id", "topicTypes"),
                ("field_domaines_target_id[]", "domains"),
                ("field_thematiques_target_id[]", "themes"),
            ]:
                sel = form.find("select", attrs={"name": sel_name})
                if not sel:
                    continue
                for opt in sel.find_all("option"):
                    val = (opt.get("value") or "").strip()
                    label = opt.get_text(" ", strip=True)
                    if not val or val == "All":
                        continue
                    result[bucket].setdefault(val, {})[lang] = label

        _, _, ev_html = fetch_html(f"/{lang}/community-events")
        ev_soup = BeautifulSoup(ev_html, "html.parser")
        for form in ev_soup.find_all("form"):
            if "event" not in (form.get("action") or ""):
                continue
            sel = form.find("select", attrs={"name": "event_type_id"})
            if not sel:
                continue
            for opt in sel.find_all("option"):
                val = (opt.get("value") or "").strip()
                label = opt.get_text(" ", strip=True)
                if not val or val == "All":
                    continue
                result["eventTypes"].setdefault(val, {})[lang] = label
    return result


def crawl_listing_teasers(base_path: str, extra_query: str = "") -> list[dict[str, Any]]:
    """Crawl all pages of a Drupal Open Social listing and return teaser URLs + metadata."""
    entries: list[dict[str, Any]] = []
    seen_hrefs: set[str] = set()
    for page in range(0, 30):
        sep = "&" if "?" in base_path else "?"
        q_parts = []
        if extra_query:
            q_parts.append(extra_query)
        if page > 0:
            q_parts.append(f"page={page}")
        url = base_path + (sep + "&".join(q_parts) if q_parts else "")
        status, _, html = fetch_html(url)
        if status != 200:
            break
        soup = BeautifulSoup(html, "html.parser")
        main = soup.select_one(".region--content") or soup.find("main") or soup
        teasers = main.select(".teaser, .card--teaser")
        new_count = 0
        for t in teasers:
            a = t.select_one(".teaser__title a, h4 a")
            if not a or not a.get("href"):
                continue
            href = normalize_href(a["href"])
            if href in seen_hrefs:
                continue
            seen_hrefs.add(href)
            new_count += 1
            tag_el = t.select_one(".teaser__tag")
            tag_link = tag_el.find("a") if tag_el else None
            tag_href = tag_link.get("href", "") if tag_link else ""
            type_id = ""
            m_tid = re.search(r"(?:field_topic_type_target_id|event_type_id)=(\d+)", tag_href)
            if m_tid:
                type_id = m_tid.group(1)
            img_el = t.select_one(".teaser__image img")
            thumb = img_el.get("src", "") if img_el else ""
            date_el = t.select_one(".teaser__published-date")
            author_el = t.select_one(".teaser__published-author")
            entries.append({
                "href": href,
                "title": a.get_text(" ", strip=True),
                "tagText": tag_el.get_text(" ", strip=True) if tag_el else "",
                "typeId": type_id,
                "thumb": thumb,
                "dateText": date_el.get_text(" ", strip=True) if date_el else "",
                "author": author_el.get_text(" ", strip=True) if author_el else "",
            })
        # Check if next page exists
        has_next = bool(soup.select_one(f'a[href*="page={page + 1}"]'))
        if not has_next or new_count == 0:
            break
    return entries


def crawl_taxonomy_membership(taxonomies: dict[str, Any]) -> dict[str, dict[str, set[str]]]:
    """
    Query Views filter pages for every domain, theme, and event type so we have
    100% accurate taxonomy assignments even if Drupal hides them on some node templates.
    Returns mapping keyed by normalized URL -> {'domains': set, 'themes': set, 'eventType': set, 'topicType': set}.
    """
    membership: dict[str, dict[str, set[str]]] = {}

    def record(href: str, key: str, val: str) -> None:
        m = membership.setdefault(href, {"domains": set(), "themes": set(), "topicTypes": set(), "eventTypes": set()})
        m[key].add(val)

    queries: list[tuple[str, str, str, str]] = []
    for tid in taxonomies["domains"]:
        queries.append(("/fr/all-topics", f"field_domaines_target_id%5B%5D={tid}", "domains", tid))
        queries.append(("/fr/community-events", f"field_event_date_value=2&field_domaines_target_id%5B%5D={tid}", "domains", tid))
        queries.append(("/fr/community-events", f"field_event_date_value=1&field_domaines_target_id%5B%5D={tid}", "domains", tid))
    for tid in taxonomies["themes"]:
        queries.append(("/fr/all-topics", f"field_thematiques_target_id%5B%5D={tid}", "themes", tid))
        queries.append(("/fr/community-events", f"field_event_date_value=2&field_thematiques_target_id%5B%5D={tid}", "themes", tid))
        queries.append(("/fr/community-events", f"field_event_date_value=1&field_thematiques_target_id%5B%5D={tid}", "themes", tid))
    for tid in taxonomies["eventTypes"]:
        queries.append(("/fr/community-events", f"field_event_date_value=2&event_type_id={tid}", "eventTypes", tid))
        queries.append(("/fr/community-events", f"field_event_date_value=1&event_type_id={tid}", "eventTypes", tid))

    def run_one(args: tuple[str, str, str, str]) -> list[tuple[str, str, str]]:
        path, q, key, val = args
        items = crawl_listing_teasers(path, q)
        return [(it["href"], key, val) for it in items]

    with concurrent.futures.ThreadPoolExecutor(max_workers=6) as ex:
        for res in ex.map(run_one, queries):
            for href, key, val in res:
                record(href, key, val)
    return membership


def mirror_image(raw_src: str, prefix: str) -> str | None:
    """Download an image from openurbanism.ch into public/hub-media/images/ and return relative path."""
    if not raw_src:
        return None
    if "default-profile-picture" in raw_src or "mime-icons" in raw_src:
        return None
    full_url = urllib.parse.urljoin(BASE_URL, raw_src)
    parsed = urllib.parse.urlsplit(full_url)
    if parsed.netloc not in ("openurbanism.ch", "www.openurbanism.ch", "urbanismeouvert.ch", "www.urbanismeouvert.ch"):
        return full_url  # keep external image URLs as-is

    url_hash = hashlib.sha1(full_url.encode("utf-8")).hexdigest()[:10]
    ext = Path(urllib.parse.unquote(parsed.path)).suffix.lower()
    if ext not in (".jpg", ".jpeg", ".png", ".webp", ".gif", ".svg"):
        ext = ".jpg"

    OUT_MEDIA_DIR.mkdir(parents=True, exist_ok=True)
    # Check if already downloaded with any ext
    for existing in OUT_MEDIA_DIR.glob(f"{prefix}-{url_hash}.*"):
        return f"hub-media/images/{existing.name}"

    try:
        status, _, data, ct = fetch_bytes(full_url)
        if status != 200 or not data:
            return None
        if "png" in ct:
            ext = ".png"
        elif "webp" in ct:
            ext = ".webp"
        elif "gif" in ct:
            ext = ".gif"
        elif "svg" in ct:
            ext = ".svg"
        elif "jpeg" in ct or "jpg" in ct:
            ext = ".jpg"
        filename = f"{prefix}-{url_hash}{ext}"
        (OUT_MEDIA_DIR / filename).write_bytes(data)
        return f"hub-media/images/{filename}"
    except Exception as e:
        print(f"  [warn] image download failed {full_url}: {e}", file=sys.stderr)
        return None


def classify_attachment(url: str, title: str) -> tuple[str, str]:
    path = urllib.parse.unquote(urllib.parse.urlsplit(url).path).lower()
    ext = Path(path).suffix.lstrip(".")
    if not ext:
        m = re.search(r"\.([a-z0-9]{2,5})$", title.lower().strip())
        ext = m.group(1) if m else "file"
    if ext == "pdf":
        return ext, "pdf"
    if ext in ("png", "jpg", "jpeg", "webp", "gif", "svg"):
        return ext, "image"
    if ext in ("xls", "xlsx", "csv", "ods"):
        return ext, "sheet"
    if ext in ("doc", "docx", "odt", "rtf", "txt", "md"):
        return ext, "doc"
    if ext in ("ppt", "pptx", "odp", "key"):
        return ext, "slides"
    if ext in ("zip", "tar", "gz", "7z"):
        return ext, "archive"
    return ext or "file", "file"


ALLOWED_TAGS = {
    "p", "br", "hr",
    "h1", "h2", "h3", "h4", "h5", "h6",
    "ul", "ol", "li",
    "blockquote", "pre", "code",
    "strong", "b", "em", "i", "u", "s", "sub", "sup",
    "a", "img", "figure", "figcaption",
    "table", "thead", "tbody", "tfoot", "tr", "th", "td",
    "iframe",
}


def sanitize_body_html(body_el: Tag | None, node_id: str) -> tuple[str, list[str]]:
    """Clean Drupal body HTML, mirror local inline images, strip scripts/styles/unsafe attrs."""
    if body_el is None:
        return "", []
    clone = BeautifulSoup(str(body_el), "html.parser")
    root = clone.find() or clone
    mirrored_inline: list[str] = []

    # Remove unwanted elements completely
    for bad in root.find_all(["script", "style", "meta", "link", "form", "input", "button", "noscript"]):
        bad.decompose()

    img_counter = 0
    for tag in list(root.find_all(True)):
        if tag.name not in ALLOWED_TAGS:
            tag.unwrap()
            continue

        if tag.name == "iframe":
            src = (tag.get("src") or "").strip()
            # Only allow trusted video embeds (YouTube / Vimeo / Peertube / Dailymotion)
            parsed = urllib.parse.urlsplit(src)
            allowed_hosts = ("youtube.com", "www.youtube.com", "www.youtube-nocookie.com", "player.vimeo.com", "vimeo.com")
            if parsed.netloc.lower() not in allowed_hosts:
                tag.decompose()
                continue
            tag.attrs = {
                "src": src,
                "title": tag.get("title") or "Embedded video",
                "loading": "lazy",
                "allowfullscreen": "",
            }
            continue

        if tag.name == "a":
            href = (tag.get("href") or "").strip()
            if not href or href.lower().startswith("javascript:"):
                tag.unwrap()
                continue
            if href.startswith("/"):
                href = urllib.parse.urljoin(BASE_URL, href.replace("/index%2ephp", "").replace("/index.php", ""))
            attrs: dict[str, Any] = {"href": href}
            if href.startswith("http://") or href.startswith("https://"):
                attrs["target"] = "_blank"
                attrs["rel"] = "noopener noreferrer"
            if tag.get("title"):
                attrs["title"] = tag.get("title")
            tag.attrs = attrs
            continue

        if tag.name == "img":
            src = (tag.get("src") or "").strip()
            if not src or src.startswith("data:"):
                tag.decompose()
                continue
            img_counter += 1
            local = mirror_image(src, f"n{node_id}-inline-{img_counter}")
            if not local:
                # Keep original absolute URL as fallback
                local = urllib.parse.urljoin(BASE_URL, src)
            else:
                mirrored_inline.append(local)
            tag.attrs = {
                "src": local,
                "alt": (tag.get("alt") or "").strip(),
                "loading": "lazy",
            }
            continue

        if tag.name in ("th", "td"):
            new_attrs = {}
            if tag.get("colspan"):
                new_attrs["colspan"] = tag["colspan"]
            if tag.get("rowspan"):
                new_attrs["rowspan"] = tag["rowspan"]
            tag.attrs = new_attrs
            continue

        # Strip all attributes on structural/text tags
        tag.attrs = {}

    # Remove empty trailing paragraphs (just &nbsp; or whitespace)
    for p in list(root.find_all("p")):
        if not p.find(["img", "iframe", "a"]) and not p.get_text("", strip=True).replace("\xa0", "").strip():
            p.decompose()

    inner = "".join(str(c) for c in root.contents).strip()
    return inner, mirrored_inline


def html_to_markdown(html_str: str) -> str:
    """Convert sanitized HTML to clean, readable Markdown."""
    if not html_str:
        return ""
    soup = BeautifulSoup(html_str, "html.parser")

    def walk(node: Any) -> str:
        if isinstance(node, NavigableString):
            return str(node)
        if not isinstance(node, Tag):
            return ""
        name = node.name
        children = "".join(walk(c) for c in node.children)
        if name in ("h1", "h2", "h3", "h4", "h5", "h6"):
            lvl = int(name[1])
            txt = re.sub(r"\s+", " ", children).strip()
            return f"\n\n{'#' * lvl} {txt}\n\n" if txt else ""
        if name == "p":
            txt = children.strip()
            return f"\n\n{txt}\n\n" if txt else ""
        if name == "br":
            return "  \n"
        if name == "hr":
            return "\n\n---\n\n"
        if name in ("strong", "b"):
            txt = children.strip()
            return f"**{txt}**" if txt else ""
        if name in ("em", "i"):
            txt = children.strip()
            return f"*{txt}*" if txt else ""
        if name == "code":
            txt = children.strip()
            return f"`{txt}`" if txt else ""
        if name == "pre":
            return f"\n\n```\n{children.strip()}\n```\n\n"
        if name == "blockquote":
            lines = [f"> {line}" for line in children.strip().splitlines()]
            return "\n\n" + "\n".join(lines) + "\n\n"
        if name == "a":
            href = node.get("href", "")
            txt = re.sub(r"\s+", " ", children).strip() or href
            return f"[{txt}]({href})" if href else txt
        if name == "img":
            alt = node.get("alt", "")
            src = node.get("src", "")
            return f"\n\n![{alt}]({src})\n\n" if src else ""
        if name == "ul":
            items = [f"- {re.sub(r'\\s+', ' ', walk(li)).strip()}" for li in node.find_all("li", recursive=False)]
            return "\n\n" + "\n".join(items) + "\n\n" if items else ""
        if name == "ol":
            items = [f"{i + 1}. {re.sub(r'\\s+', ' ', walk(li)).strip()}" for i, li in enumerate(node.find_all("li", recursive=False))]
            return "\n\n" + "\n".join(items) + "\n\n" if items else ""
        if name == "li":
            return children.strip()
        if name == "iframe":
            src = node.get("src", "")
            return f"\n\n[{node.get('title', 'Video')}]({src})\n\n" if src else ""
        return children

    md = "".join(walk(c) for c in soup.contents)
    md = re.sub(r"\n{3,}", "\n\n", md).strip()
    return md


def build_markdown_doc(item: dict[str, Any], body_md: str) -> str:
    lines: list[str] = [f"# {item['title']}", ""]
    meta: list[str] = []
    if item.get("typeLabel", {}).get("fr"):
        meta.append(f"**Type :** {item['typeLabel']['fr']}")
    if item.get("dateDisplay"):
        meta.append(f"**Date :** {item['dateDisplay']}")
    if item.get("eventDate"):
        meta.append(f"**Date de l'événement :** {item['eventDate']}")
    if item.get("location"):
        meta.append(f"**Lieu :** {item['location']}")
    if item.get("author"):
        meta.append(f"**Auteur :** {item['author']}")
    if item.get("group"):
        meta.append(f"**Groupe :** {item['group']['name']}")
    if meta:
        lines.extend(meta)
        lines.append("")
    if body_md:
        lines.append(body_md)
        lines.append("")
    if item.get("attachments"):
        lines.append("## Pièces jointes")
        lines.append("")
        for att in item["attachments"]:
            size_part = f" ({att['size']})" if att.get("size") else ""
            lines.append(f"- [{att['title']}]({att['url']}){size_part}")
        lines.append("")
    if item.get("domainLabels"):
        lines.append("## Domaines")
        lines.append("")
        lines.append(", ".join(item["domainLabels"]))
        lines.append("")
    if item.get("themeLabels"):
        lines.append("## Thématiques")
        lines.append("")
        lines.append(", ".join(item["themeLabels"]))
        lines.append("")
    lines.append("---")
    lines.append("")
    lines.append(f"*Source originale (Hub Open Urbanism Foundation) : {item['sourceUrl']}*")
    return "\n".join(lines).strip() + "\n"


def extract_node(
    href: str,
    kind_hint: str,
    teaser_meta: dict[str, Any],
    taxonomies: dict[str, Any],
    membership: dict[str, dict[str, set[str]]],
    group_by_url: dict[str, dict[str, Any]],
) -> tuple[dict[str, Any], dict[str, Any]] | None:
    status, final_url, html = fetch_html(href)
    if status != 200:
        print(f"  [skip] HTTP {status} for {href}", file=sys.stderr)
        return None
    soup = BeautifulSoup(html, "html.parser")

    # Canonical numeric node id from shortlink
    shortlink = soup.find("link", rel="shortlink")
    nid = ""
    if shortlink and shortlink.get("href"):
        m = re.search(r"/node/(\d+)", shortlink["href"])
        if m:
            nid = m.group(1)
    if not nid:
        m = re.search(r"/node/(\d+)", final_url) or re.search(r"/node/(\d+)", href)
        if m:
            nid = m.group(1)
    if not nid:
        print(f"  [skip] no node id found for {href}", file=sys.stderr)
        return None

    hero = soup.select_one(".hero__banner")
    h1 = soup.select_one(".hero__banner h1, main h1")
    title = h1.get_text(" ", strip=True) if h1 else teaser_meta.get("title", f"Node {nid}")
    if not title:
        title = teaser_meta.get("title", f"Node {nid}")

    # Detect actual kind (event vs resource)
    special_fields = soup.select(".article__special-field")
    tag_el = soup.select_one(".hero__banner .teaser__tag")
    tag_text = tag_el.get_text(" ", strip=True) if tag_el else teaser_meta.get("tagText", "")
    is_event = bool(special_fields) or kind_hint == "event" or tag_text.lower() in ("événement", "event", "evento")
    kind = "event" if is_event else "resource"

    # Original language
    art_el = soup.select_one("article.card")
    orig_lang = (
        (art_el.get("lang") if art_el else None)
        or (hero.get("lang") if hero else None)
        or "en"
    ).lower()[:2]
    if orig_lang not in ("fr", "en", "es"):
        orig_lang = "en"

    # Author, published date, group
    meta_content = soup.select_one(".hero__banner .metainfo__content")
    author = teaser_meta.get("author", "")
    published_raw = teaser_meta.get("dateText", "")
    group_info: dict[str, str] | None = None
    if meta_content:
        first_span = meta_content.find("span", recursive=False)
        if first_span and not first_span.get("class"):
            author = first_span.get_text(" ", strip=True) or author
        pub_el = meta_content.select_one(".metainfo__published-date")
        if pub_el:
            published_raw = pub_el.get_text(" ", strip=True).lstrip("•· ").strip()
        grp_a = meta_content.select_one("div a")
        if grp_a and grp_a.get("href"):
            g_href = normalize_href(grp_a["href"])
            g_name = grp_a.get_text(" ", strip=True)
            # Match known group
            matched = group_by_url.get(g_href)
            if not matched:
                # Match by name
                for g in group_by_url.values():
                    if g["name"].lower() == g_name.lower():
                        matched = g
                        break
            if matched:
                group_info = {"id": matched["id"], "name": matched["name"], "slug": matched["slug"]}
            elif g_name:
                group_info = {"id": slugify(g_name, 24), "name": g_name, "slug": slugify(g_name, 48)}

    # Event date & location
    event_date = ""
    event_date_iso = ""
    location = ""
    for sf in special_fields:
        txt = re.sub(r"\s+", " ", sf.get_text(" ", strip=True))
        sr = sf.select_one(".sr-only")
        sr_txt = sr.get_text(" ", strip=True).lower() if sr else ""
        val_el = sf.select_one(".inline-center")
        val = re.sub(r"\s+", " ", val_el.get_text(" ", strip=True)) if val_el else txt
        if "date" in sr_txt or "schedule" in str(sf):
            event_date = val
            event_date_iso = parse_date_str(val)
        elif "lieu" in sr_txt or "location" in sr_txt or "location" in str(sf):
            location = re.sub(r"\s*•\s*", " · ", val).strip(" ·")

    date_iso = parse_date_str(published_raw) or event_date_iso
    date_display = published_raw or event_date

    # Type ID & multilingual labels
    type_id = teaser_meta.get("typeId", "")
    if not type_id and tag_el:
        tag_a = tag_el.find("a")
        if tag_a and tag_a.get("href"):
            m_tid = re.search(r"(?:field_topic_type_target_id|event_type_id)=(\d+)", tag_a["href"])
            if m_tid:
                type_id = m_tid.group(1)

    mem = membership.get(href) or membership.get(final_url) or {}
    if kind == "event" and not type_id and mem.get("eventTypes"):
        type_id = sorted(mem["eventTypes"])[0]

    bucket = "eventTypes" if kind == "event" else "topicTypes"
    if not type_id and tag_text:
        # Reverse-match by label across languages
        low = tag_text.lower()
        for tid, labels in taxonomies[bucket].items():
            if any(v.lower() == low for v in labels.values()):
                type_id = tid
                break
    type_labels = taxonomies[bucket].get(type_id) if type_id else None
    if not type_labels:
        fallback = tag_text or ("Événement" if kind == "event" else "Ressource")
        type_id = type_id or ("event" if kind == "event" else "287")
        type_labels = {"fr": fallback, "en": fallback, "es": fallback}

    # Domains & Themes from article DOM + Views membership
    domain_ids: set[str] = set(mem.get("domains", set()))
    theme_ids: set[str] = set(mem.get("themes", set()))
    extra_tags: list[str] = []

    if art_el:
        body_wrap = art_el.select_one(".card__body")
        if body_wrap:
            current_label = ""
            for child in body_wrap.children:
                if not isinstance(child, Tag):
                    continue
                classes = child.get("class") or []
                if "field--label" in classes:
                    current_label = child.get_text(" ", strip=True).lower()
                    continue
                if child.name == "a" and current_label:
                    val_txt = child.get_text(" ", strip=True)
                    if "domaine" in current_label or "domain" in current_label:
                        for tid, labels in taxonomies["domains"].items():
                            if any(v.lower() == val_txt.lower() for v in labels.values()):
                                domain_ids.add(tid)
                    elif "thématique" in current_label or "themat" in current_label or "theme" in current_label:
                        for tid, labels in taxonomies["themes"].items():
                            if any(v.lower() == val_txt.lower() for v in labels.values()):
                                theme_ids.add(tid)
                    elif val_txt and val_txt not in extra_tags:
                        extra_tags.append(val_txt)

    sorted_domains = sorted(domain_ids, key=lambda x: int(x) if x.isdigit() else 9999)
    sorted_themes = sorted(theme_ids, key=lambda x: int(x) if x.isdigit() else 9999)

    # Hero / thumbnail image
    hero_img_el = soup.select_one(".hero__banner .hero-image img")
    raw_hero = (hero_img_el.get("src") if hero_img_el else None) or teaser_meta.get("thumb", "")
    hero_image = mirror_image(raw_hero, f"n{nid}-hero") if raw_hero else None

    # Body HTML + inline images
    body_el = soup.select_one(".region--content article .body-text")
    body_html, inline_images = sanitize_body_html(body_el, nid)
    if not hero_image and inline_images:
        hero_image = inline_images[0]

    # Plain text & summary
    body_text = ""
    if body_html:
        bt_soup = BeautifulSoup(body_html, "html.parser")
        body_text = re.sub(r"\s+", " ", bt_soup.get_text(" ", strip=True)).strip()
    summary = body_text[:260].rsplit(" ", 1)[0] + "…" if len(body_text) > 260 else body_text

    # Attachments
    attachments: list[dict[str, str]] = []
    seen_att_urls: set[str] = set()
    for li in soup.select(".region--content .card-files .card-file"):
        a = li.select_one("a.card-file__link")
        if not a or not a.get("href"):
            continue
        att_url = urllib.parse.urljoin(BASE_URL, a["href"])
        if att_url in seen_att_urls:
            continue
        seen_att_urls.add(att_url)
        att_title_el = li.select_one(".card-file__title")
        att_size_el = li.select_one(".card-file__size")
        att_title = att_title_el.get_text(" ", strip=True) if att_title_el else a.get("title") or Path(urllib.parse.unquote(urllib.parse.urlsplit(att_url).path)).name
        att_size = att_size_el.get_text(" ", strip=True) if att_size_el else ""
        ext, file_kind = classify_attachment(att_url, att_title)
        attachments.append({
            "title": att_title,
            "url": att_url,
            "ext": ext,
            "kind": file_kind,
            "size": att_size,
        })

    slug = f"{nid}-{slugify(title)}"
    source_url = f"{BASE_URL}/fr/node/{nid}"

    domain_labels = [taxonomies["domains"][d].get("fr", d) for d in sorted_domains if d in taxonomies["domains"]]
    theme_labels = [taxonomies["themes"][t].get("fr", t) for t in sorted_themes if t in taxonomies["themes"]]

    base_record = {
        "id": nid,
        "slug": slug,
        "kind": kind,
        "title": title,
        "typeId": type_id,
        "typeLabel": type_labels,
        "author": author,
        "date": date_iso,
        "dateDisplay": date_display,
        "year": date_iso[:4] if len(date_iso) >= 4 else "",
        "eventDate": event_date,
        "location": location,
        "group": group_info,
        "lang": orig_lang,
        "domains": sorted_domains,
        "themes": sorted_themes,
        "tags": extra_tags,
        "heroImage": hero_image,
        "summary": summary,
        "attachmentCount": len(attachments),
        "sourceUrl": source_url,
    }

    body_md = html_to_markdown(body_html)
    md_doc = build_markdown_doc(
        {
            **base_record,
            "attachments": attachments,
            "domainLabels": domain_labels,
            "themeLabels": theme_labels,
        },
        body_md,
    )

    # Compact search haystack in index
    search_blob = " ".join(
        part
        for part in [
            title,
            summary,
            body_text[:1800],
            author,
            location,
            group_info["name"] if group_info else "",
            " ".join(type_labels.values()),
            " ".join(domain_labels),
            " ".join(theme_labels),
            " ".join(a["title"] for a in attachments),
        ]
        if part
    )

    index_entry = {
        **base_record,
        "searchText": re.sub(r"\s+", " ", search_blob).strip(),
    }

    detail_entry = {
        **base_record,
        "bodyHtml": body_html,
        "attachments": attachments,
        "markdown": md_doc,
    }

    return index_entry, detail_entry


def crawl_groups() -> tuple[list[dict[str, Any]], dict[str, dict[str, Any]]]:
    """Extract all public groups from /fr/all-groups and /en/all-groups."""
    raw_groups: dict[str, dict[str, Any]] = {}
    for lang in ("fr", "en", "es"):
        teasers = crawl_listing_teasers(f"/{lang}/all-groups")
        for t in teasers:
            href = t["href"]
            # Visit about page to get canonical group id and description
            m_gid = re.search(r"/group/(\d+)", href)
            if m_gid:
                gid = m_gid.group(1)
                raw_groups.setdefault(gid, {"id": gid, "urls": set(), "teaser": t})
                raw_groups[gid]["urls"].add(href)
            else:
                # Resolve alias via fetch
                status, final, html = fetch_html(href)
                if status != 200:
                    continue
                s = BeautifulSoup(html, "html.parser")
                sl = s.find("link", rel="shortlink")
                m = re.search(r"/group/(\d+)", (sl.get("href") if sl else "") or final)
                if m:
                    gid = m.group(1)
                    raw_groups.setdefault(gid, {"id": gid, "urls": set(), "teaser": t})
                    raw_groups[gid]["urls"].add(href)
                    raw_groups[gid]["urls"].add(final)

    groups: list[dict[str, Any]] = []
    by_url: dict[str, dict[str, Any]] = {}

    for gid, info in sorted(raw_groups.items(), key=lambda kv: int(kv[0]), reverse=True):
        # Fetch /en/group/{gid}/about (fallback /fr/group/{gid}/about)
        about_url = f"{BASE_URL}/en/group/{gid}/about"
        status, final, html = fetch_html(about_url)
        if status != 200:
            about_url = f"{BASE_URL}/fr/group/{gid}/about"
            status, final, html = fetch_html(about_url)
        if status != 200:
            continue
        soup = BeautifulSoup(html, "html.parser")
        h1 = soup.select_one("h1")
        name = h1.get_text(" ", strip=True) if h1 else info["teaser"]["title"]
        slug = f"{gid}-{slugify(name)}"

        # Description
        body_el = soup.select_one(".region--content .body-text, .region--content .card__body .field--name-field-group-description")
        desc_html, _ = sanitize_body_html(body_el, f"g{gid}")
        desc_text = ""
        if desc_html:
            desc_text = re.sub(r"\s+", " ", BeautifulSoup(desc_html, "html.parser").get_text(" ", strip=True)).strip()

        # Hero image
        hero_el = soup.select_one(".hero-image img, .cover img")
        raw_img = (hero_el.get("src") if hero_el else None) or info["teaser"].get("thumb", "")
        hero_image = mirror_image(raw_img, f"g{gid}-hero") if raw_img else None

        # Location
        loc_el = soup.select_one(".hero-footer__text, .field--name-field-group-location")
        location = ""
        if loc_el:
            loc_txt = re.sub(r"\s+", " ", loc_el.get_text(" ", strip=True))
            if len(loc_txt) < 120:
                location = loc_txt

        # Collect all known alias URLs from hreflang/canonical
        urls = set(info["urls"])
        for lnk in soup.find_all("link", rel=["canonical", "alternate", "shortlink"]):
            if lnk.get("href"):
                u = normalize_href(lnk["href"])
                urls.add(u)
                urls.add(re.sub(r"/about$", "/home", u))
                urls.add(re.sub(r"/about$", "", u))
        urls.add(f"{BASE_URL}/fr/group/{gid}/home")
        urls.add(f"{BASE_URL}/en/group/{gid}/home")
        urls.add(f"{BASE_URL}/fr/group/{gid}")
        urls.add(f"{BASE_URL}/en/group/{gid}")

        g_obj = {
            "id": gid,
            "slug": slug,
            "name": name,
            "description": desc_text,
            "descriptionHtml": desc_html,
            "location": location,
            "heroImage": hero_image,
            "sourceUrl": f"{BASE_URL}/fr/group/{gid}/home",
            "resourceCount": 0,
            "eventCount": 0,
        }
        groups.append(g_obj)
        for u in urls:
            by_url[u] = g_obj

    return groups, by_url


def main() -> None:
    print("1/5 Fetching official Drupal taxonomies (FR/EN/ES)...")
    taxonomies = parse_taxonomies()
    for k, v in taxonomies.items():
        print(f"    {k}: {len(v)} entries")

    print("2/5 Crawling public groups...")
    groups, group_by_url = crawl_groups()
    print(f"    Found {len(groups)} public groups: {[g['name'] for g in groups]}")

    print("3/5 Discovering all public topics, events, and taxonomy memberships...")
    discovered: dict[str, tuple[str, dict[str, Any]]] = {}

    # Crawl topics in FR, EN, ES (use FR as primary when present, merge any EN/ES-only!)
    for path, kind in [
        ("/fr/all-topics", "resource"),
        ("/en/all-topics", "resource"),
        ("/es/all-topics", "resource"),
    ]:
        items = crawl_listing_teasers(path)
        print(f"    {path}: {len(items)} teasers")
        for it in items:
            discovered.setdefault(it["href"], (kind, it))

    # Crawl events (upcoming=1 and past=2) in FR, EN, ES
    for lang in ("fr", "en", "es"):
        for val in ("1", "2"):
            items = crawl_listing_teasers(f"/{lang}/community-events", f"field_event_date_value={val}")
            if items:
                print(f"    /{lang}/community-events (date={val}): {len(items)} teasers")
            for it in items:
                discovered[it["href"]] = ("event", it)

    # Also crawl explore stream in FR and EN to catch any public nodes missed above
    for lang in ("fr", "en"):
        items = crawl_listing_teasers(f"/{lang}/explore")
        print(f"    /{lang}/explore: {len(items)} teasers")
        for it in items:
            if "/group/" in it["href"]:
                continue
            discovered.setdefault(it["href"], ("resource", it))

    membership = crawl_taxonomy_membership(taxonomies)
    print(f"    Unique candidate URLs discovered: {len(discovered)} (taxonomy map entries: {len(membership)})")

    print("4/5 Fetching and extracting all node detail pages...")
    OUT_ITEMS_DIR.mkdir(parents=True, exist_ok=True)
    OUT_MEDIA_DIR.mkdir(parents=True, exist_ok=True)

    # Deduplicate by canonical numeric node ID during extraction
    items_by_id: dict[str, tuple[dict[str, Any], dict[str, Any]]] = {}
    # Order FR URLs first so we prefer FR date/type rendering when identical node exists across /fr/, /en/, /es/
    ordered_urls = sorted(
        discovered.items(),
        key=lambda kv: (0 if "/fr/" in kv[0] else (1 if "/en/" in kv[0] else 2), kv[0]),
    )

    # First pass: group URLs that already have explicit /node/<id> so we don't fetch the same node 3 times!
    dedup_candidates: list[tuple[str, str, dict[str, Any]]] = []
    seen_explicit_ids: set[str] = set()
    for href, (kind_hint, meta) in ordered_urls:
        m = re.search(r"/node/(\d+)$", href)
        if m:
            if m.group(1) in seen_explicit_ids:
                # Merge event kind hint if any
                continue
            seen_explicit_ids.add(m.group(1))
        dedup_candidates.append((href, kind_hint, meta))

    print(f"    Fetching {len(dedup_candidates)} URLs with 6 workers...")

    def worker(args: tuple[str, str, dict[str, Any]]) -> tuple[dict[str, Any], dict[str, Any]] | None:
        href, kind_hint, meta = args
        try:
            return extract_node(href, kind_hint, meta, taxonomies, membership, group_by_url)
        except Exception as e:
            print(f"  [err] {href}: {e}", file=sys.stderr)
            return None

    with concurrent.futures.ThreadPoolExecutor(max_workers=6) as ex:
        for res in ex.map(worker, dedup_candidates):
            if not res:
                continue
            idx_item, det_item = res
            nid = idx_item["id"]
            if nid in items_by_id:
                # Merge taxonomy IDs & prefer richer record
                prev_idx, prev_det = items_by_id[nid]
                prev_idx["domains"] = sorted(set(prev_idx["domains"]) | set(idx_item["domains"]))
                prev_idx["themes"] = sorted(set(prev_idx["themes"]) | set(idx_item["themes"]))
                prev_det["domains"] = prev_idx["domains"]
                prev_det["themes"] = prev_idx["themes"]
                if not prev_idx.get("heroImage") and idx_item.get("heroImage"):
                    prev_idx["heroImage"] = idx_item["heroImage"]
                    prev_det["heroImage"] = det_item["heroImage"]
                continue
            items_by_id[nid] = (idx_item, det_item)

    # Separate resources & events, sort newest first (by ISO date desc, then numeric id desc)
    resources: list[dict[str, Any]] = []
    events: list[dict[str, Any]] = []
    group_counts: dict[str, dict[str, int]] = {g["id"]: {"resource": 0, "event": 0} for g in groups}

    # Build lookup map nid -> internal hash route to rewrite cross-links inside bodyHtml!
    id_to_route: dict[str, str] = {}
    for nid, (idx_item, _) in items_by_id.items():
        if idx_item["kind"] == "event":
            id_to_route[nid] = f"#/hub/events/{idx_item['slug']}"
        else:
            id_to_route[nid] = f"#/hub/resources/{idx_item['slug']}"

    for nid, (idx_item, det_item) in items_by_id.items():
        # Rewrite internal openurbanism.ch/xx/node/<nid> links in bodyHtml to in-app Hub links
        def repl_node_link(m: re.Match[str]) -> str:
            target_id = m.group(1)
            if target_id in id_to_route:
                return f'href="{id_to_route[target_id]}"'
            return m.group(0)

        det_item["bodyHtml"] = re.sub(
            r'href="https?://(?:www\.)?openurbanism\.ch/(?:fr|en|es)/node/(\d+)"(?:\s+target="_blank"\s+rel="noopener noreferrer")?',
            repl_node_link,
            det_item["bodyHtml"],
        )

        # Write detail JSON
        (OUT_ITEMS_DIR / f"{nid}.json").write_text(
            json.dumps(det_item, ensure_ascii=False, indent=2),
            encoding="utf-8",
        )

        if idx_item["kind"] == "event":
            events.append(idx_item)
        else:
            resources.append(idx_item)

        if idx_item.get("group") and idx_item["group"]["id"] in group_counts:
            group_counts[idx_item["group"]["id"]][idx_item["kind"]] += 1

    sort_key = lambda x: (x.get("date") or "0000-00-00", int(x["id"]) if x["id"].isdigit() else 0)
    resources.sort(key=sort_key, reverse=True)
    events.sort(key=sort_key, reverse=True)

    for g in groups:
        g["resourceCount"] = group_counts[g["id"]]["resource"]
        g["eventCount"] = group_counts[g["id"]]["event"]

    index_payload = {
        "extractedAt": datetime.now(timezone.utc).strftime("%Y-%m-%d"),
        "source": BASE_URL,
        "stats": {
            "resources": len(resources),
            "events": len(events),
            "groups": len(groups),
            "attachments": sum(r["attachmentCount"] for r in resources) + sum(e["attachmentCount"] for e in events),
        },
        "taxonomies": taxonomies,
        "groups": groups,
        "resources": resources,
        "events": events,
    }

    OUT_INDEX.parent.mkdir(parents=True, exist_ok=True)
    OUT_INDEX.write_text(json.dumps(index_payload, ensure_ascii=False, indent=2), encoding="utf-8")

    print("5/5 Extraction complete!")
    print(json.dumps(index_payload["stats"], indent=2))
    print(f"    Index size: {OUT_INDEX.stat().st_size / 1024:.1f} KiB")
    img_files = list(OUT_MEDIA_DIR.glob("*"))
    img_bytes = sum(f.stat().st_size for f in img_files)
    print(f"    Mirrored images: {len(img_files)} files ({img_bytes / (1024 * 1024):.2f} MiB)")


if __name__ == "__main__":
    main()
