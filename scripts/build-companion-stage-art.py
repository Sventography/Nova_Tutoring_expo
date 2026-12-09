#!/usr/bin/env python3
"""Derive floating-stage art from the existing companion illustrations.

Flat near-white backdrops are lifted off so a character can stand on the
stage without a circular crop. Illustrations whose backdrop is part of the
scene are only resized. This does not create new characters.
"""

from __future__ import annotations

import json
from collections import deque
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "app" / "assets" / "companions"
OUT = SRC / "stage"


def is_backdrop(pixel: np.ndarray, lum_min: int = 198, sat_max: int = 28) -> bool:
    saturation = int(pixel.max() - pixel.min())
    luminance = int(pixel.mean())
    return saturation <= sat_max and luminance >= lum_min


def build(path: Path) -> dict:
    image = Image.open(path).convert("RGBA")
    image.thumbnail((520, 720), Image.Resampling.LANCZOS)
    pixels = np.array(image)
    height, width = pixels.shape[:2]
    rgb = pixels[:, :, :3].astype(np.int16)
    alpha = pixels[:, :, 3].astype(np.int16)
    kind = "scene"

    if float((alpha < 16).mean()) > 0.12:
        kind = "cutout"
    else:
        corners = np.stack([rgb[2, 2], rgb[2, -3], rgb[-3, 2], rgb[-3, -3]])
        if float(corners.mean()) > 210 and int(np.max(np.ptp(corners, axis=0))) < 80:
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
                if alpha[y, x] >= 8 and not is_backdrop(rgb[y, x]):
                    continue
                alpha[y, x] = 0
                queue.append((y + 1, x))
                queue.append((y - 1, x))
                queue.append((y, x + 1))
                queue.append((y, x - 1))
            transparent = alpha < 8
            neighbor = transparent.copy()
            neighbor[1:] |= transparent[:-1]
            neighbor[:-1] |= transparent[1:]
            neighbor[:, 1:] |= transparent[:, :-1]
            neighbor[:, :-1] |= transparent[:, 1:]
            saturation = rgb.max(axis=2) - rgb.min(axis=2)
            luminance = rgb.mean(axis=2)
            fringe = neighbor & (alpha > 0) & (saturation <= 40) & (luminance >= 170)
            alpha[fringe] = np.clip((luminance[fringe] - 168) * 3.2, 0, 220).astype(np.int16)
            pixels[:, :, 3] = np.clip(alpha, 0, 255).astype(np.uint8)
            kept = float((pixels[:, :, 3] > 20).mean())
            if 0.18 < kept < 0.92:
                kind = "cutout"
                image = Image.fromarray(pixels, "RGBA")
            else:
                image = Image.open(path).convert("RGBA")
                image.thumbnail((520, 720), Image.Resampling.LANCZOS)

    if kind == "cutout":
        box = image.getbbox()
        if box:
            left, top, right, bottom = box
            pad = 8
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
    }


def main() -> None:
    rows = [build(path) for path in sorted(SRC.glob("*.png")) if path.parent == SRC]
    print(json.dumps(rows, indent=2))


if __name__ == "__main__":
    main()
