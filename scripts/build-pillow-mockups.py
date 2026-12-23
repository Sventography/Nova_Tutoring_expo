#!/usr/bin/env python3
"""Build die-cut pillow mockups from the shipped Nova and Lunis art.

The shop gallery does not use pillow_nova.png or pillow_lunis.png.
Those files are optional print-file drafts, not the product photos.

Nova uses the transparent island mascot. Lunis is the black bunny with the
blue nose, taken from the intro illustration and separated from Nova, the
speech bubble, and the coins. Each result is a stuffed silhouette with a
soft white piping edge and a light shadow on a transparent background.
"""

from __future__ import annotations

from pathlib import Path

import cv2
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "app" / "assets" / "shop"
NOVA_SRC = ROOT / "app" / "assets" / "island" / "nova_island_placeholder.png"
LUNIS_SRC = ROOT / "app" / "assets" / "tutorial" / "nova_lunis_intro.png"


def _trim(image: np.ndarray, threshold: int = 32) -> np.ndarray:
    alpha = image[:, :, 3]
    rows = np.where((alpha > threshold).any(axis=1))[0]
    cols = np.where((alpha > threshold).any(axis=0))[0]
    if len(rows) == 0 or len(cols) == 0:
        return image
    return image[rows[0] : rows[-1] + 1, cols[0] : cols[-1] + 1]


def _lunis_bunny() -> np.ndarray:
    image = np.array(Image.open(LUNIS_SRC).convert("RGBA"))
    opaque = (image[:, :, 3] > 128).astype(np.uint8)
    count, labels, stats, _ = cv2.connectedComponentsWithStats(opaque, 8)
    bunny = None
    for index in range(1, count):
        x, y, width, height, area = stats[index]
        if x < 420 and y > 280 and area > 20000:
            bunny = (x, y, width, height)
            break
    if bunny is None:
        raise SystemExit("Could not find Lunis in the intro art")
    x, y, width, height = bunny
    crop = image[y : y + height, x : x + width].copy()
    keep = labels[y : y + height, x : x + width] == index
    crop[:, :, 3] = np.where(keep, crop[:, :, 3], 0)
    return _trim(crop)


def _nova() -> np.ndarray:
    image = np.array(Image.open(NOVA_SRC).convert("RGBA"))
    red, green, blue, alpha = image[:, :, 0], image[:, :, 1], image[:, :, 2], image[:, :, 3]
    bottom = np.zeros(image.shape[:2], dtype=bool)
    bottom[-90:, :] = True
    puddle = bottom & (alpha > 8) & (green < 36) & (blue < 36) & (red < 228)
    image[puddle, 3] = 0
    return _trim(image)


def _resize(image: np.ndarray, height: int) -> np.ndarray:
    scale = height / image.shape[0]
    width = max(1, int(round(image.shape[1] * scale)))
    return np.array(
        Image.fromarray(image, "RGBA").resize((width, height), Image.Resampling.LANCZOS)
    )


def _pillow(character: np.ndarray) -> Image.Image:
    character = _resize(character, 860)
    height, width = character.shape[:2]
    # Semi-transparent source pixels would show the piping through the print.
    solid = character.copy()
    solid[:, :, 3] = np.where(character[:, :, 3] > 48, 255, 0)
    mask = (solid[:, :, 3] > 0).astype(np.uint8) * 255
    close = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (15, 15))
    mask = cv2.morphologyEx(mask, cv2.MORPH_CLOSE, close)
    kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (32, 32))
    piping = cv2.dilate(mask, kernel)
    piping = cv2.GaussianBlur(piping, (9, 9), 0)
    piping = np.where(mask > 0, 0, piping)
    pad = 96
    canvas_h = height + pad * 2
    canvas_w = width + pad * 2
    canvas = np.zeros((canvas_h, canvas_w, 4), np.float32)
    shadow = cv2.GaussianBlur(piping, (51, 51), 0).astype(np.float32) / 255.0
    shadow_y, shadow_x = pad + 22, pad + 8
    shadow_alpha = shadow * 78.0
    region = canvas[shadow_y : shadow_y + height, shadow_x : shadow_x + width]
    region[:, :, 3] = np.maximum(region[:, :, 3], shadow_alpha)
    region[:, :, :3] = 18

    pipe = np.zeros((height, width, 4), np.float32)
    pipe[:, :, 0] = 247
    pipe[:, :, 1] = 244
    pipe[:, :, 2] = 238
    pipe[:, :, 3] = piping.astype(np.float32)
    _over(canvas, pipe, pad, pad)
    _over(canvas, solid.astype(np.float32), pad, pad)
    return Image.fromarray(np.clip(canvas, 0, 255).astype(np.uint8), "RGBA")


def _over(destination: np.ndarray, source: np.ndarray, top: int, left: int) -> None:
    height, width = source.shape[:2]
    patch = destination[top : top + height, left : left + width]
    src_a = source[:, :, 3:4] / 255.0
    dst_a = patch[:, :, 3:4] / 255.0
    out_a = src_a + dst_a * (1.0 - src_a)
    safe = np.maximum(out_a, 1e-4)
    patch[:, :, :3] = (
        source[:, :, :3] * src_a + patch[:, :, :3] * dst_a * (1.0 - src_a)
    ) / safe
    patch[:, :, 3:4] = out_a * 255.0


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    nova = _pillow(_nova())
    lunis = _pillow(_lunis_bunny())
    nova.save(OUT / "pillow_nova.png", "PNG", optimize=True)
    lunis.save(OUT / "pillow_lunis.png", "PNG", optimize=True)
    print(f"pillow_nova {nova.size}")
    print(f"pillow_lunis {lunis.size}")


if __name__ == "__main__":
    main()
