#!/usr/bin/env python3
"""Build floating-stage art and flag baked-in checkerboard backdrops.

Some companion illustrations were exported with a fake-transparency checker
still in the pixels. This lifts that pattern, and any flat near-white
backdrop, so the stage file has a real alpha channel. Scene paintings are
left intact. The check at the end fails if a stage cutout still shows a
checker or a white fringe.
"""

from __future__ import annotations

import importlib.util
import json
import re
import sys
from collections import deque
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "app" / "assets" / "companions"
OUT = SRC / "stage"


def _channels(image: Image.Image) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    pixels = np.array(image.convert("RGBA"))
    rgb = pixels[:, :, :3].astype(np.int16)
    alpha = pixels[:, :, 3].astype(np.int16)
    saturation = rgb.max(axis=2) - rgb.min(axis=2)
    luminance = rgb.mean(axis=2)
    return rgb, alpha, saturation, luminance


def _light(saturation: np.ndarray, luminance: np.ndarray, alpha: np.ndarray) -> np.ndarray:
    return (saturation <= 26) & (luminance >= 188) & (alpha > 10)


def checker_energy(rgb: np.ndarray, mask: np.ndarray) -> float:
    """How strongly a region alternates every other pixel, like a checker."""
    if mask.sum() < 24 or rgb.shape[1] < 5:
        return 0.0
    delta = np.abs(rgb[:, 2:].astype(np.int32) - rgb[:, :-2].astype(np.int32)).sum(axis=2)
    paired = mask[:, 2:] & mask[:, :-2]
    if int(paired.sum()) < 12:
        return 0.0
    return float((delta > 28)[paired].mean())


def flag_baked_checker(path: Path) -> str | None:
    """Return a short reason when source art still contains a checker backdrop."""
    image = Image.open(path).convert("RGBA")
    image.thumbnail((480, 640), Image.Resampling.BOX)
    rgb, alpha, saturation, luminance = _channels(image)
    light = _light(saturation, luminance, alpha)
    height, width = light.shape
    border = np.zeros_like(light)
    border[:8, :] = True
    border[-8:, :] = True
    border[:, :8] = True
    border[:, -8:] = True
    border_ratio = float((light & border).sum()) / float(border.sum())
    energy = checker_energy(rgb, light)
    light_ratio = float(light.mean())
    if border_ratio > 0.55 and light_ratio > 0.25:
        return f"light backdrop covers the border ({border_ratio:.0%})"
    if energy >= 0.33 and light_ratio > 0.04:
        return f"alternating light checker (score {energy:.2f})"
    return None


def _flood_backdrop(alpha: np.ndarray, light: np.ndarray) -> None:
    height, width = alpha.shape
    seen = np.zeros((height, width), dtype=bool)
    queue: deque[tuple[int, int]] = deque()
    for x in range(width):
        queue.append((0, x))
        queue.append((height - 1, x))
    for y in range(height):
        queue.append((y, 0))
        queue.append((y, width - 1))
    while queue:
        y, x = queue.popleft()
        if y < 0 or x < 0 or y >= height or x >= width or seen[y, x]:
            continue
        seen[y, x] = True
        if alpha[y, x] <= 8:
            queue.extend(((y + 1, x), (y - 1, x), (y, x + 1), (y, x - 1)))
            continue
        if not light[y, x]:
            continue
        alpha[y, x] = 0
        queue.extend(((y + 1, x), (y - 1, x), (y, x + 1), (y, x - 1)))


def _drop_checker_islands(rgb: np.ndarray, alpha: np.ndarray, light: np.ndarray) -> int:
    height, width = alpha.shape
    labels = np.zeros((height, width), np.int32)
    removed = 0
    for y in range(height):
        for x in range(width):
            if not light[y, x] or labels[y, x] or alpha[y, x] <= 8:
                continue
            stack = [(y, x)]
            labels[y, x] = 1
            pixels: list[tuple[int, int]] = []
            while stack:
                cy, cx = stack.pop()
                pixels.append((cy, cx))
                for ny, nx in ((cy + 1, cx), (cy - 1, cx), (cy, cx + 1), (cy, cx - 1)):
                    if (
                        0 <= ny < height
                        and 0 <= nx < width
                        and light[ny, nx]
                        and alpha[ny, nx] > 8
                        and labels[ny, nx] == 0
                    ):
                        labels[ny, nx] = 1
                        stack.append((ny, nx))
            ys = np.fromiter((p[0] for p in pixels), dtype=np.int32)
            xs = np.fromiter((p[1] for p in pixels), dtype=np.int32)
            y0, y1 = int(ys.min()), int(ys.max()) + 1
            x0, x1 = int(xs.min()), int(xs.max()) + 1
            energy = checker_energy(rgb[y0:y1, x0:x1], light[y0:y1, x0:x1] & (alpha[y0:y1, x0:x1] > 8))
            if energy >= 0.4 and len(pixels) > 20:
                removed += 1
                for cy, cx in pixels:
                    alpha[cy, cx] = 0
    return removed


def _clear_white_fringe(rgb: np.ndarray, alpha: np.ndarray, saturation: np.ndarray, luminance: np.ndarray) -> None:
    for _ in range(3):
        transparent = alpha <= 10
        near = transparent.copy()
        near[1:] |= transparent[:-1]
        near[:-1] |= transparent[1:]
        near[:, 1:] |= transparent[:, :-1]
        near[:, :-1] |= transparent[:, 1:]
        distance = np.max(np.abs(rgb.astype(np.int32) - 248), axis=2)
        fringe = near & (alpha > 8) & (saturation <= 34) & (luminance >= 208)
        alpha[fringe] = np.minimum(alpha[fringe], distance[fringe].astype(np.int16))


def build(path: Path) -> dict:
    image = Image.open(path).convert("RGBA")
    image.thumbnail((520, 720), Image.Resampling.LANCZOS)
    rgb, alpha, saturation, luminance = _channels(image)
    light = _light(saturation, luminance, alpha)
    border = np.zeros_like(light)
    border[:6, :] = True
    border[-6:, :] = True
    border[:, :6] = True
    border[:, -6:] = True
    border_light = float((light & border).sum()) / float(max(1, border.sum()))
    already_clear = float((alpha < 16).mean()) > 0.12
    kind = "scene"
    if border_light > 0.45:
        neutral = (saturation <= 18) & (luminance >= 180)
        alpha[neutral] = 0
        _clear_white_fringe(rgb, alpha, saturation, luminance)
        kind = "cutout"
    elif already_clear:
        _drop_checker_islands(rgb, alpha, light)
        kind = "cutout"
    if kind == "cutout":
        image = Image.fromarray(
            np.dstack([rgb.astype(np.uint8), np.clip(alpha, 0, 255).astype(np.uint8)]),
            "RGBA",
        )
        box = image.getbbox()
        if box:
            left, top, right, bottom = box
            pad = 6
            image = image.crop(
                (
                    max(0, left - pad),
                    max(0, top - pad),
                    min(image.width, right + pad),
                    min(image.height, bottom + pad),
                )
            )
    image.thumbnail((512, 680), Image.Resampling.LANCZOS)
    OUT.mkdir(parents=True, exist_ok=True)
    image.save(OUT / path.name, "PNG", optimize=True)
    return {
        "file": path.stem,
        "kind": kind,
        "width": image.width,
        "height": image.height,
        "aspect": round(image.width / image.height, 4),
        "source_flag": flag_baked_checker(path),
    }


def shop_card_assets() -> list[Path]:
    """PNG files actually shown on shop and companion cards."""
    found: set[Path] = set()
    catalog = ROOT / "app" / "_lib" / "companionsCatalog.ts"
    for match in re.findall(r'require\("(\.\./assets/companions/[^"]+\.png)"\)', catalog.read_text()):
        found.add((catalog.parent / match).resolve())
    manifest = SRC / "manifest.ts"
    for match in re.findall(r'require\("(\./[^"]+\.png)"\)', manifest.read_text()):
        found.add((manifest.parent / match).resolve())
    legacy = ROOT / "app" / "companions" / "companions.ts"
    for match in re.findall(r'require\("(\.\./assets/companions/[^"]+\.png)"\)', legacy.read_text()):
        found.add((legacy.parent / match).resolve())
    return sorted(found)


def output_problems(path: Path) -> list[str]:
    image = Image.open(path).convert("RGBA")
    rgb, alpha, saturation, luminance = _channels(image)
    light = _light(saturation, luminance, alpha)
    problems: list[str] = []
    energy = checker_energy(rgb, light & (alpha > 8))
    if energy >= 0.38 and int(light.sum()) > 80:
        problems.append(f"checker still visible (score {energy:.2f})")
    transparent = alpha <= 10
    near = transparent.copy()
    near[1:] |= transparent[:-1]
    near[:-1] |= transparent[1:]
    near[:, 1:] |= transparent[:, :-1]
    near[:, :-1] |= transparent[:, 1:]
    halo = near & (alpha > 40) & (saturation <= 16) & (luminance >= 230)
    if int(halo.sum()) > 180:
        problems.append(f"white halo ({int(halo.sum())} pixels)")
    return problems


def main() -> int:
    rows = []
    flags = []
    for path in sorted(SRC.glob("*.png")):
        if path.parent != SRC:
            continue
        row = build(path)
        rows.append(row)
        if row["source_flag"]:
            flags.append(f"FLAG {path.name}: {row['source_flag']}")
    print(json.dumps(rows, indent=2))
    print("\n".join(flags) or "No source files flagged.")
    failures = []
    cutouts = {row["file"] for row in rows if row["kind"] == "cutout"}
    for path in sorted(OUT.glob("*.png")):
        if path.stem not in cutouts:
            continue
        problems = output_problems(path)
        if problems:
            failures.append(f"DIRTY {path.name}: {', '.join(problems)}")
    shop_failures = []
    shop_paths = shop_card_assets()
    if not shop_paths:
        shop_failures.append("MISSING shop card assets: no companion PNGs are referenced")
    for path in shop_paths:
        if not path.is_file():
            shop_failures.append(f"MISSING shop card {path}")
            continue
        reason = flag_baked_checker(path)
        if reason:
            shop_failures.append(f"SHOP {path.relative_to(ROOT)}: {reason}")
    shop_spec = importlib.util.spec_from_file_location(
        "shop_card_art",
        ROOT / "scripts" / "build-shop-card-art.py",
    )
    shop_art = importlib.util.module_from_spec(shop_spec)
    shop_spec.loader.exec_module(shop_art)
    for path in shop_art.shop_item_assets():
        if not path.is_file():
            continue
        image = Image.open(path).convert("RGBA")
        pixels = np.array(image)
        reason = shop_art.needs_cutout(
            pixels[:, :, :3].astype(np.int16),
            pixels[:, :, 3].astype(np.int16),
        )
        if reason:
            shop_failures.append(f"SHOP {path.relative_to(ROOT)}: {reason}")
        checker = flag_baked_checker(path)
        if checker:
            shop_failures.append(f"SHOP {path.relative_to(ROOT)}: {checker}")
    failures.extend(shop_failures)
    if failures:
        print("\n".join(failures))
        return 1
    print(f"Stage cutouts are clean ({len(list(OUT.glob('*.png')))} files).")
    print(f"Shop companion cards are checker-free ({len(shop_paths)} files).")
    return 0


if __name__ == "__main__":
    sys.exit(main())
