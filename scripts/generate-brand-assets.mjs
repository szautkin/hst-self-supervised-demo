#!/usr/bin/env node
/**
 * Generate favicons / logo / og-image into hst-ui/public from assets/logo.png.
 * Requires system Python + Pillow (repo .python_deps works): 
 *   PYTHONPATH=.python_deps node scripts/generate-brand-assets.mjs
 */
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const py = `
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(${JSON.stringify(root)})
SRC = ROOT / "assets" / "logo.png"
OUT = ROOT / "hst-ui" / "public"
OUT.mkdir(parents=True, exist_ok=True)
logo = Image.open(SRC).convert("RGBA")

def resize_square(size):
    return logo.resize((size, size), Image.Resampling.LANCZOS)

for name, size in [
    ("favicon-16x16.png", 16),
    ("favicon-32x32.png", 32),
    ("apple-touch-icon.png", 180),
    ("android-chrome-192x192.png", 192),
    ("android-chrome-512x512.png", 512),
    ("logo.png", 128),
]:
    resize_square(size).save(OUT / name, format="PNG", optimize=True)

ico_sizes = [(16, 16), (32, 32), (48, 48)]
imgs = [resize_square(s[0]) for s in ico_sizes]
imgs[0].save(OUT / "favicon.ico", format="ICO", sizes=ico_sizes, append_images=imgs[1:])

W, H = 1200, 630
og = Image.new("RGB", (W, H))
draw = ImageDraw.Draw(og)
left, via, right = (16, 80, 80), (83, 151, 130), (144, 192, 96)
for x in range(W):
    t = x / (W - 1)
    if t < 0.5:
        u = t * 2
        c = tuple(int(left[i] + (via[i] - left[i]) * u) for i in range(3))
    else:
        u = (t - 0.5) * 2
        c = tuple(int(via[i] + (right[i] - via[i]) * u) for i in range(3))
    draw.line([(x, 0), (x, H)], fill=c)
panel = Image.new("RGBA", (W, H), (11, 22, 24, 70))
og = Image.alpha_composite(og.convert("RGBA"), panel)
mark = resize_square(280)
og.paste(mark, ((W - mark.width) // 2, 70), mark)
try:
    font_title = ImageFont.truetype("/System/Library/Fonts/Supplemental/Arial Bold.ttf", 48)
    font_sub = ImageFont.truetype("/System/Library/Fonts/Supplemental/Arial.ttf", 26)
except OSError:
    font_title = font_sub = ImageFont.load_default()
tdraw = ImageDraw.Draw(og)
def center_text(text, font, y):
    bbox = tdraw.textbbox((0, 0), text, font=font)
    tdraw.text(((W - (bbox[2] - bbox[0])) / 2, y), text, font=font, fill=(244, 250, 248, 255))
center_text("HST Self-Supervised Demo", font_title, 390)
center_text("Teimoorinia et al. (2026) · Content-based search in HST archives", font_sub, 460)
og.convert("RGB").save(OUT / "og-image.png", format="PNG", optimize=True)
print("OK:", OUT)
`;

const env = {
  ...process.env,
  PYTHONPATH: [path.join(root, ".python_deps"), process.env.PYTHONPATH || ""]
    .filter(Boolean)
    .join(path.delimiter),
};
const result = spawnSync("python3", ["-c", py], { cwd: root, env, encoding: "utf8" });
if (result.stdout) process.stdout.write(result.stdout);
if (result.stderr) process.stderr.write(result.stderr);
process.exit(result.status ?? 1);
