#!/usr/bin/env python3
"""
Optimize mirrored hub images into WebP (max 1400px wide, EXIF-transposed)
and detect authentic content language (fr / en / es) across extracted hub JSONs.
"""

from __future__ import annotations

import json
import re
import subprocess
from pathlib import Path
from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parent.parent
INDEX_PATH = ROOT / "src" / "data" / "hub-index.json"
ITEMS_DIR = ROOT / "public" / "hub-data" / "items"
MEDIA_DIR = ROOT / "public" / "hub-media" / "images"

MAX_DIM = 1400
WEBP_QUALITY = 80

FR_WORDS = {
    "le", "la", "les", "des", "du", "un", "une", "de", "dans", "pour", "avec", "sur",
    "par", "est", "sont", "qui", "que", "aux", "au", "ce", "cette", "ces", "nous",
    "vous", "leur", "leurs", "entre", "plus", "comme", "mais", "ou", "aussi", "vers",
    "urbanisme", "ouvert", "atelier", "communs", "genève", "quartier", "projet", "ville",
}
EN_WORDS = {
    "the", "and", "of", "to", "in", "for", "with", "on", "is", "are", "that", "this",
    "from", "by", "as", "be", "we", "our", "their", "which", "an", "at", "about",
    "urbanism", "open", "workshop", "cities", "city", "project", "research", "tool",
}
ES_WORDS = {
    "el", "la", "los", "las", "del", "una", "para", "con", "por", "como", "más",
    "ciudad", "urbano", "urbanismo", "abierto", "proyecto", "participación", "sobre",
}


def detect_lang(text: str, fallback: str = "en") -> str:
    tokens = re.findall(r"[a-zà-ÿ]+", text.lower())
    if not tokens:
        return fallback
    fr = sum(1 for t in tokens if t in FR_WORDS)
    en = sum(1 for t in tokens if t in EN_WORDS)
    es = sum(1 for t in tokens if t in ES_WORDS)
    # Give slight boost to French diacritics
    if re.search(r"[éèêàçùôî]", text.lower()):
        fr += 2
    if re.search(r"[ñ¿¡]", text.lower()):
        es += 3
    best = max((fr, "fr"), (en, "en"), (es, "es"), key=lambda x: x[0])
    return best[1] if best[0] >= 2 else fallback


def optimize_images() -> dict[str, str]:
    mapping: dict[str, str] = {}
    old_files: list[Path] = []
    before_bytes = 0
    after_bytes = 0

    for img_path in sorted(MEDIA_DIR.glob("*")):
        if img_path.suffix.lower() == ".svg":
            continue
        if img_path.suffix.lower() == ".webp":
            after_bytes += img_path.stat().st_size
            continue
        before_bytes += img_path.stat().st_size
        rel_old = f"hub-media/images/{img_path.name}"
        webp_path = img_path.with_suffix(".webp")
        rel_new = f"hub-media/images/{webp_path.name}"
        try:
            with Image.open(img_path) as im:
                im = ImageOps.exif_transpose(im)
                if im.mode not in ("RGB", "RGBA"):
                    im = im.convert("RGBA" if "A" in im.getbands() else "RGB")
                if max(im.size) > MAX_DIM:
                    im.thumbnail((MAX_DIM, MAX_DIM), Image.Resampling.LANCZOS)
                im.save(webp_path, "WEBP", quality=WEBP_QUALITY, method=4)
            after_bytes += webp_path.stat().st_size
            mapping[rel_old] = rel_new
            old_files.append(img_path)
        except Exception as e:
            print(f"  [keep original] {img_path.name}: {e}")
            after_bytes += img_path.stat().st_size

    # Move replaced originals safely to trash (never rm)
    if old_files:
        subprocess.run(["trash", *[str(p) for p in old_files]], check=True)

    print(
        f"Optimized {len(mapping)} images: "
        f"{before_bytes / (1024 * 1024):.2f} MiB -> {after_bytes / (1024 * 1024):.2f} MiB"
    )
    return mapping


def replace_paths(text: str, mapping: dict[str, str]) -> str:
    for old, new in mapping.items():
        if old in text:
            text = text.replace(old, new)
    return text


def main() -> None:
    mapping = optimize_images()
    index = json.loads(INDEX_PATH.read_text(encoding="utf-8"))

    # Update groups
    for g in index["groups"]:
        if g.get("heroImage") in mapping:
            g["heroImage"] = mapping[g["heroImage"]]
        if g.get("descriptionHtml"):
            g["descriptionHtml"] = replace_paths(g["descriptionHtml"], mapping)

    lang_counts = {"fr": 0, "en": 0, "es": 0}
    for bucket in ("resources", "events"):
        for item in index[bucket]:
            if item.get("heroImage") in mapping:
                item["heroImage"] = mapping[item["heroImage"]]
            lang = detect_lang(f"{item['title']} {item.get('summary', '')}", item.get("lang", "en"))
            item["lang"] = lang
            lang_counts[lang] = lang_counts.get(lang, 0) + 1

            det_path = ITEMS_DIR / f"{item['id']}.json"
            if det_path.exists():
                det = json.loads(det_path.read_text(encoding="utf-8"))
                det["lang"] = lang
                if det.get("heroImage") in mapping:
                    det["heroImage"] = mapping[det["heroImage"]]
                if det.get("bodyHtml"):
                    det["bodyHtml"] = replace_paths(det["bodyHtml"], mapping)
                if det.get("markdown"):
                    det["markdown"] = replace_paths(det["markdown"], mapping)
                det_path.write_text(json.dumps(det, ensure_ascii=False, indent=2), encoding="utf-8")

    INDEX_PATH.write_text(json.dumps(index, ensure_ascii=False, indent=2), encoding="utf-8")
    print("Detected content languages:", lang_counts)


if __name__ == "__main__":
    main()
