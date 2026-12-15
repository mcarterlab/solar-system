# tools/make_texsets.py  — run with: py tools/make_texsets.py
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent / "assets" / "textures"
BIG = ["8k_earth_daymap.jpg", "8k_earth_clouds.jpg", "8k_earth_nightmap.jpg",
       "8k_mercury.jpg", "8k_moon.jpg", "8k_mars.jpg", "8k_jupiter.jpg",
       "8k_saturn.jpg"]
SETS = {"8k": 1, "4k": 2, "2k": 4}

for name, div in SETS.items():
    out = ROOT / name
    out.mkdir(exist_ok=True)
    for f in BIG:
        src = ROOT / f
        im = Image.open(src)
        w, h = im.size[0] // div, im.size[1] // div
        dst = out / f
        if dst.exists():
            continue
        im.resize((w, h), Image.LANCZOS).save(dst, quality=88, optimize=True)
        print(f"{name}/{f} {w}x{h} {dst.stat().st_size//1024} KB")
