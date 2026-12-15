#!/usr/bin/env python3
"""
Process generated 2.5D/3D circular game piece tokens into clean, centered,
transparent-background RGBA sprites (PNG + WebP) for WeChat Mini Game & Web.
"""
import os
import glob
import shutil
from collections import deque
from PIL import Image, ImageFilter

ARTIFACT_DIR = "/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/5c2125d2-b0fc-429d-be4e-017ed960c7c9"
PROJECT_DIR = "/home/antigravity/butterfly-chess"
RAW_DIR = os.path.join(PROJECT_DIR, "assets", "raw")
OUT_DIR = os.path.join(PROJECT_DIR, "assets", "pieces")

TOKEN_MAP = {
    "fruit_top": "token_fruit_strawberry_*.jpg",
    "fruit_bottom": "token_fruit_kiwi_*.jpg",
    "pet_top": "token_pet_capybara_*.jpg",
    "pet_bottom": "token_pet_crocodile_*.jpg",
    "guochao_top": "token_guochao_persimmon_*.jpg",
    "guochao_bottom": "token_guochao_bamboo_*.jpg",
    "dessert_top": "token_dessert_icecream_*.jpg",
    "dessert_bottom": "token_dessert_matcha_*.jpg",
}


def remove_white_bg_floodfill(img: Image.Image, threshold: int = 242) -> Image.Image:
    """Flood-fill from corners to remove pure/near-white background without touching interior whites."""
    rgba = img.convert("RGBA")
    w, h = rgba.size
    pixels = rgba.load()

    visited = [[False] * w for _ in range(h)]
    bg = [[False] * w for _ in range(h)]
    q = deque()

    def is_bg_pixel(r: int, g: int, b: int) -> bool:
        return r >= threshold and g >= threshold and b >= threshold

    # Seed from all 4 borders
    for x in range(w):
        for y in (0, h - 1):
            r, g, b, _ = pixels[x, y]
            if is_bg_pixel(r, g, b) and not visited[y][x]:
                visited[y][x] = True
                bg[y][x] = True
                q.append((x, y))
    for y in range(h):
        for x in (0, w - 1):
            r, g, b, _ = pixels[x, y]
            if is_bg_pixel(r, g, b) and not visited[y][x]:
                visited[y][x] = True
                bg[y][x] = True
                q.append((x, y))

    while q:
        cx, cy = q.popleft()
        for nx, ny in ((cx + 1, cy), (cx - 1, cy), (cx, cy + 1), (cx, cy - 1)):
            if 0 <= nx < w and 0 <= ny < h and not visited[ny][nx]:
                r, g, b, _ = pixels[nx, ny]
                if is_bg_pixel(r, g, b):
                    visited[ny][nx] = True
                    bg[ny][nx] = True
                    q.append((nx, ny))

    # Build alpha mask: 0 for bg, 255 for fg, with 1-px smooth feather on boundary
    mask = Image.new("L", (w, h), 255)
    mpx = mask.load()
    for y in range(h):
        for x in range(w):
            if bg[y][x]:
                mpx[x, y] = 0

    # Slightly erode white fringe by 1.5px via MinFilter then gentle Gaussian blur for crisp AA
    mask = mask.filter(ImageFilter.MinFilter(3))
    mask = mask.filter(ImageFilter.GaussianBlur(radius=1.0))

    # Apply alpha and defringe semi-transparent pixels slightly
    rgba.putalpha(mask)
    return rgba


def crop_and_resize(rgba: Image.Image, target_size: int = 192, padding: int = 8) -> Image.Image:
    bbox = rgba.getbbox()
    if not bbox:
        return rgba.resize((target_size, target_size), Image.Resampling.LANCZOS)
    cropped = rgba.crop(bbox)
    cw, ch = cropped.size
    inner = target_size - padding * 2
    scale = min(inner / cw, inner / ch)
    nw = max(1, int(round(cw * scale)))
    nh = max(1, int(round(ch * scale)))
    resized = cropped.resize((nw, nh), Image.Resampling.LANCZOS)

    canvas = Image.new("RGBA", (target_size, target_size), (0, 0, 0, 0))
    ox = (target_size - nw) // 2
    oy = (target_size - nh) // 2
    canvas.paste(resized, (ox, oy), resized)
    return canvas


def main() -> None:
    os.makedirs(RAW_DIR, exist_ok=True)
    os.makedirs(OUT_DIR, exist_ok=True)

    total_png = 0
    total_webp = 0
    previews = []

    for key, pattern in TOKEN_MAP.items():
        matches = sorted(glob.glob(os.path.join(ARTIFACT_DIR, pattern)))
        if not matches:
            raise FileNotFoundError(f"No image matched {pattern} in {ARTIFACT_DIR}")
        src = matches[-1]
        raw_dst = os.path.join(RAW_DIR, f"{key}.jpg")
        shutil.copy2(src, raw_dst)

        img = Image.open(raw_dst)
        # Work at 512x512 for fast crisp floodfill
        img_512 = img.resize((512, 512), Image.Resampling.LANCZOS)
        cutout = remove_white_bg_floodfill(img_512, threshold=240)
        token = crop_and_resize(cutout, target_size=192, padding=6)

        png_path = os.path.join(OUT_DIR, f"{key}.png")
        webp_path = os.path.join(OUT_DIR, f"{key}.webp")
        token.save(png_path, "PNG", optimize=True)
        token.save(webp_path, "WEBP", quality=88, method=6)

        png_kb = os.path.getsize(png_path) / 1024
        webp_kb = os.path.getsize(webp_path) / 1024
        total_png += png_kb
        total_webp += webp_kb
        previews.append((key, token))
        print(f"Processed {key:15s}: PNG={png_kb:5.1f}KB  WebP={webp_kb:5.1f}KB")

    print(f"TOTAL 8 TOKENS: PNG={total_png:.1f}KB  WebP={total_webp:.1f}KB (First-package limit: 4096KB)")

    # Build a dark-wood preview sheet to verify zero white halo!
    sheet = Image.new("RGBA", (192 * 4 + 40, 192 * 2 + 30), (54, 42, 34, 255))
    for i, (_, tok) in enumerate(previews):
        col = i % 4
        row = i // 4
        sheet.paste(tok, (10 + col * 198, 10 + row * 198), tok)
    sheet.save(os.path.join(PROJECT_DIR, "assets", "pieces_preview.png"))


if __name__ == "__main__":
    main()
