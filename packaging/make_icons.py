#!/usr/bin/env python3
"""Draws the COA Simulator app icon (needs Pillow): <out>/win/coa-simulator.ico, <out>/coa-simulator.png,
and the web icons internal/web/static/icon-192.png / icon-512.png / favicon.png.
Design: a CPU die with pins on a navy tile, a RAM stick underneath and the letters COA."""
import sys, os
from PIL import Image, ImageDraw, ImageFont
out = sys.argv[1] if len(sys.argv) > 1 else "build"
here = os.path.dirname(os.path.abspath(__file__))
web = os.path.join(here, "..", "internal", "web", "static")
S = 1024; im = Image.new("RGBA", (S, S), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
# background tile with vertical gradient
grad = Image.new("RGBA", (S, S))
gd = ImageDraw.Draw(grad)
for y in range(S):
    t = y / S; gd.line([(0, y), (S, y)], fill=(int(12 + 8 * t), int(30 + 40 * t), int(52 + 38 * t), 255))
mask = Image.new("L", (S, S), 0); ImageDraw.Draw(mask).rounded_rectangle([0, 0, S - 1, S - 1], radius=int(S * .22), fill=255)
im.paste(grad, (0, 0), mask); d = ImageDraw.Draw(im)
teal = (45, 212, 191, 255); blue = (56, 189, 248, 255); ink = (8, 22, 38, 255); white = (232, 244, 250, 255); amber = (251, 191, 36, 255)
# pins
cx = cy = S * 0.5 - 40; half = S * 0.24
for i in range(5):
    o = -half * 0.72 + i * half * 0.36
    for (x0, y0, x1, y1) in [(cx + o - 18, cy - half - 70, cx + o + 18, cy - half), (cx + o - 18, cy + half, cx + o + 18, cy + half + 70), (cx - half - 70, cy + o - 18, cx - half, cy + o + 18), (cx + half, cy + o - 18, cx + half + 70, cy + o + 18)]:
        d.rounded_rectangle([x0, y0, x1, y1], radius=8, fill=blue)
# die
d.rounded_rectangle([cx - half, cy - half, cx + half, cy + half], radius=44, fill=(20, 52, 78, 255), outline=teal, width=14)
d.rounded_rectangle([cx - half + 46, cy - half + 46, cx + half - 46, cy + half - 46], radius=22, outline=(45, 212, 191, 120), width=6)
try:
    f = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", 150)
except Exception:
    f = ImageFont.load_default()
tw = d.textlength("COA", font=f); d.text((cx - tw / 2, cy - 98), "COA", font=f, fill=white)
for i in range(4):  # tiny bus lines under the letters
    d.rounded_rectangle([cx - half + 80 + i * 66, cy + 78, cx - half + 80 + i * 66 + 46, cy + 92], radius=6, fill=teal if i % 2 == 0 else blue)
# RAM stick
ry = S * 0.80; rx0, rx1 = S * 0.16, S * 0.84
d.rounded_rectangle([rx0, ry, rx1, ry + 92], radius=16, fill=(30, 70, 100, 255), outline=blue, width=8)
for i in range(6):
    x = rx0 + 46 + i * ((rx1 - rx0 - 92) / 5.0) - 30
    d.rounded_rectangle([x, ry + 20, x + 60, ry + 60], radius=6, fill=ink, outline=teal, width=5)
for i in range(24):
    x = rx0 + 14 + i * ((rx1 - rx0 - 28) / 23.0)
    d.rectangle([x - 4, ry + 92, x + 4, ry + 112], fill=amber)
os.makedirs(os.path.join(out, "win"), exist_ok=True)
im.resize((256, 256), Image.LANCZOS).save(os.path.join(out, "coa-simulator.png"))
im.save(os.path.join(out, "win", "coa-simulator.ico"), sizes=[(256, 256), (128, 128), (64, 64), (48, 48), (32, 32), (16, 16)])
for n, s in [("icon-512.png", 512), ("icon-192.png", 192), ("favicon.png", 48)]:
    im.resize((s, s), Image.LANCZOS).save(os.path.join(web, n))
print("icons written")
