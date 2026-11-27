#!/usr/bin/env python3
"""Draws the app icons (teal background, sand gold bar, rising line) into icons/."""
import os
from PIL import Image, ImageDraw
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "icons")
def icon(size, maskable=False):
    S = size * 4
    im = Image.new('RGB', (S, S), '#4A7C88'); d = ImageDraw.Draw(im)
    for y in range(S):
        t = y / S
        d.line([(0, y), (S, y)], fill=tuple(int(a * (1 - t) + b * t) for a, b in zip((0x4A, 0x7C, 0x88), (0x6F, 0x95, 0xA6))))
    pad = S * 0.22 if maskable else S * 0.16
    w = S - 2 * pad; cx = S / 2; base = S * 0.68; top = S * 0.42; tw = w * 0.62; bw = w * 0.92
    d.polygon([(cx - bw / 2, base), (cx + bw / 2, base), (cx + tw / 2, top), (cx - tw / 2, top)], fill='#C9A97E')
    d.polygon([(cx - tw / 2, top), (cx + tw / 2, top), (cx + tw / 2 - w * 0.06, top + S * 0.05), (cx - tw / 2 + w * 0.06, top + S * 0.05)], fill='#E3CDA8')
    pts = [(cx - bw / 2, S * 0.34), (cx - bw * 0.2, S * 0.27), (cx + bw * 0.05, S * 0.31), (cx + bw / 2, S * 0.2)]
    d.line(pts, fill='#F4EFE6', width=int(S * 0.025), joint='curve')
    r = int(S * 0.018); x, y = pts[-1]; d.ellipse([x - r * 1.6, y - r * 1.6, x + r * 1.6, y + r * 1.6], fill='#F4EFE6')
    return im.resize((size, size), Image.LANCZOS)
os.makedirs(OUT, exist_ok=True)
icon(180).save(f'{OUT}/apple-touch-icon.png'); icon(192).save(f'{OUT}/icon-192.png'); icon(512).save(f'{OUT}/icon-512.png')
icon(512, True).save(f'{OUT}/icon-maskable-512.png'); icon(32).save(f'{OUT}/favicon-32.png')
print("icons written")
