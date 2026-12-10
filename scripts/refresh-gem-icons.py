"""Refresh the bundled gem sprites from the public PoE2DB gem indexes.

Run from the repository root:
  uv run --with beautifulsoup4 --with pillow python scripts/refresh-gem-icons.py --refresh
"""

import argparse
import io
import json
import re
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import urlparse
from urllib.request import Request, urlopen

from bs4 import BeautifulSoup
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / "src-tauri/target/icon-refresh"
ART = ROOT / "public/gems"
INDEX = ROOT / "src/gemIconAtlas.json"
PAGES = ("Skill_Gems", "Support_Gems", "Spirit_Gems")
CELL = 64
GRID = 16


def fetch(url):
    request = Request(url, headers={"User-Agent": "ExileDeskTools icon refresh"})
    with urlopen(request, timeout=16) as response:
        return response.read()


def page(name, refresh):
    path = CACHE / f"{name}.html"
    if refresh or not path.exists():
        path.write_bytes(fetch(f"https://poe2db.tw/us/{name}"))
    return BeautifulSoup(path.read_bytes(), "html.parser")


def gem_images(refresh):
    images = {}
    for name in PAGES:
        for row in page(name, refresh).select("tr[data-filters]"):
            image = row.select_one("a[href] > img[src*='/SkillIcons/']")
            if image is None:
                continue
            href = image.parent["href"]
            label = next((a.get_text(" ", strip=True) for a in row.find_all("a", href=href)
                          if a.get_text(" ", strip=True)), None)
            if label:
                images.setdefault(label, image["src"])
    special = page("Supporting_Fire", refresh).select_one('meta[property="og:image"]')
    if special is not None:
        images["Supporting Fire"] = special["content"]
    return images


def load_art(url):
    source = urlparse(url)
    if source.scheme != "https" or source.hostname != "cdn.poe2db.tw":
        raise ValueError(f"Unexpected art URL: {url}")
    path = CACHE / "art" / re.sub(r"[^a-zA-Z0-9._-]", "_", source.path)
    for attempt in range(3):
        try:
            data = path.read_bytes() if path.exists() else fetch(url)
            with Image.open(io.BytesIO(data)) as original:
                image = original.convert("RGBA")
            if not path.exists():
                path.write_bytes(data)
            image.thumbnail((CELL - 2, CELL - 2), Image.Resampling.LANCZOS)
            return image
        except (OSError, ValueError):
            if attempt == 2:
                raise
            time.sleep(attempt + 1)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--refresh", action="store_true", help="Download fresh index pages before rebuilding.")
    args = parser.parse_args()
    (CACHE / "art").mkdir(parents=True, exist_ok=True)
    images = gem_images(args.refresh)
    if not images.keys() >= {"Permafrost Bolts", "Stormblast Bolts", "Mirage Archer", "Bidding I", "Supporting Fire"}:
        raise ValueError("The gem indexes did not contain the expected skills and supports.")
    urls = sorted(set(images.values()))
    with ThreadPoolExecutor(max_workers=12) as pool:
        for number, image in enumerate(pool.map(load_art, urls)):
            offset = number % (GRID * GRID)
            if offset == 0:
                sheet = Image.new("RGBA", (CELL * GRID, CELL * GRID))
            x = (offset % GRID) * CELL + (CELL - image.width) // 2
            y = (offset // GRID) * CELL + (CELL - image.height) // 2
            sheet.paste(image, (x, y))
            if offset == GRID * GRID - 1 or number == len(urls) - 1:
                sheet.save(ART / f"skill-icons-{number // (GRID * GRID)}.webp", quality=86, method=5)

    slots = {url: number for number, url in enumerate(urls)}
    by_name = {name: slots[url] for name, url in sorted(images.items())}
    INDEX.write_text(json.dumps(by_name, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Bundled {len(by_name)} gem names and {len(urls)} distinct icons.")


if __name__ == "__main__":
    main()
