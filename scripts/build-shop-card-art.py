#!/usr/bin/env python3
"""Lift flat white and checker backdrops off shop card art.

Quiz > Shop draws these PNGs on a dark card. A flat white or light-grey
field, or a baked checker, shows up as a square behind the artwork.
Experience cards such as Storyteller already sit on a dark field. This
turns the flat-backdrop files into real alpha cutouts and fails if a
shop card image still has that backdrop.
"""

from __future__ import annotations

import importlib.util
import re
import sys
from collections import deque
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
SHOP = ROOT / "app" / "assets" / "shop"

def _load_checker():
    spec = importlib.util.spec_from_file_location(
        "stage_art",
        ROOT / "scripts" / "build-companion-stage-art.py",
    )
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module.flag_baked_checker


flag_baked_checker = _load_checker()


def shop_item_assets() -> list[Path]:
    """PNGs required by the shop catalog and the other shop image tables."""
    found: set[Path] = set()
    sources = [
        ROOT / "app" / "_lib" / "catalog.ts",
        ROOT / "app" / "_lib" / "catalogArt.ts",
        ROOT / "src" / "constants" / "shop.ts",
        ROOT / "app" / "context" / "CommerceContext.tsx",
    ]
    pattern = re.compile(r'require\("([^"]*assets/shop/[^"]+\.png)"\)')
    for source in sources:
        if not source.is_file():
            continue
        for match in pattern.findall(source.read_text()):
            found.add((source.parent / match).resolve())
    return sorted(found)


def _border(height: int, width: int, band: int = 8) -> np.ndarray:
    mask = np.zeros((height, width), dtype=bool)
    mask[:band, :] = True
    mask[-band:, :] = True
    mask[:, :band] = True
    mask[:, -band:] = True
    return mask


def _flood(candidate: np.ndarray, seed: np.ndarray) -> np.ndarray:
    height, width = candidate.shape
    seen = np.zeros((height, width), dtype=bool)
    remove = np.zeros((height, width), dtype=bool)
    queue: deque[tuple[int, int]] = deque()
    ys, xs = np.where(seed)
    step = max(1, len(ys) // 120000)
    for y, x in zip(ys[::step].tolist(), xs[::step].tolist()):
        queue.append((y, x))
    for x in range(0, width, 2):
        queue.append((0, x))
        queue.append((height - 1, x))
    for y in range(0, height, 2):
        queue.append((y, 0))
        queue.append((y, width - 1))
    while queue:
        y, x = queue.popleft()
        if y < 0 or x < 0 or y >= height or x >= width or seen[y, x]:
            continue
        seen[y, x] = True
        if not candidate[y, x]:
            continue
        remove[y, x] = True
        queue.extend(((y + 1, x), (y - 1, x), (y, x + 1), (y, x - 1)))
    return remove


def needs_cutout(rgb: np.ndarray, alpha: np.ndarray) -> str | None:
    height, width = alpha.shape
    border = _border(height, width)
    if float((alpha[border] < 16).mean()) > 0.55:
        return None
    saturation = rgb.max(axis=2) - rgb.min(axis=2)
    luminance = rgb.mean(axis=2)
    light = (saturation <= 30) & (luminance >= 195) & (alpha > 10)
    if float((light & border).sum()) / float(border.sum()) >= 0.7:
        return "flat light backdrop"
    return None


def cut_flat_backdrop(path: Path) -> str:
    image = Image.open(path).convert("RGBA")
    pixels = np.array(image)
    rgb = pixels[:, :, :3].astype(np.int16)
    alpha = pixels[:, :, 3].astype(np.int16)
    reason = needs_cutout(rgb, alpha)
    if reason is None:
        checker = flag_baked_checker(path)
        if checker and "checker" in checker:
            reason = checker
        else:
            return "kept"
    height, width = alpha.shape
    saturation = rgb.max(axis=2) - rgb.min(axis=2)
    luminance = rgb.mean(axis=2)
    border = _border(height, width)
    light = (saturation <= 30) & (luminance >= 195) & (alpha > 10)
    samples = rgb[border & light]
    if len(samples) < 16:
        samples = rgb[border]
    backdrop = np.median(samples, axis=0).astype(np.int16)
    distance = np.max(np.abs(rgb - backdrop), axis=2)
    # Flat field and the soft studio gradient. Saturated artwork and
    # cream products (higher saturation) stay.
    field = (alpha > 8) & (saturation <= 26) & (distance <= 20) & (luminance >= 175)
    remove = _flood(field, border)
    alpha[remove] = 0
    # Pale contact shadows still touching the cleared field.
    shadow = (alpha > 8) & (saturation <= 14) & (luminance >= 188)
    remove_shadow = _flood(shadow, alpha <= 8)
    alpha[remove_shadow] = 0
    out = np.dstack(
        [rgb.astype(np.uint8), np.clip(alpha, 0, 255).astype(np.uint8)]
    )
    Image.fromarray(out, "RGBA").save(path, "PNG", optimize=True)
    return reason or "cut"


def main() -> int:
    changed = []
    for path in sorted(SHOP.rglob("*.png")):
        status = cut_flat_backdrop(path)
        if status != "kept":
            changed.append(f"{path.relative_to(ROOT)}: {status}")
    print("\n".join(changed) or "No shop art needed a cutout.")
    failures = []
    assets = shop_item_assets()
    if not assets:
        failures.append("MISSING shop item art: catalog requires no shop PNGs")
    checked = 0
    for path in assets:
        if not path.is_file():
            print(f"SKIP missing legacy require {path.relative_to(ROOT)}")
            continue
        checked += 1
        image = Image.open(path).convert("RGBA")
        pixels = np.array(image)
        reason = needs_cutout(pixels[:, :, :3].astype(np.int16), pixels[:, :, 3].astype(np.int16))
        if reason:
            failures.append(f"SHOP {path.relative_to(ROOT)}: {reason}")
        checker = flag_baked_checker(path)
        if checker:
            failures.append(f"SHOP {path.relative_to(ROOT)}: {checker}")
    if failures:
        print("\n".join(failures))
        return 1
    print(f"Shop item art is free of flat light and checker backdrops ({checked} files).")
    return 0


if __name__ == "__main__":
    sys.exit(main())
