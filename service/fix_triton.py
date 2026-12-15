"""Triton: the USGS WMS mosaic has no northern coverage and fills it flat white.
Replace that cap with the real terrain reflected across the data boundary, so the
globe shows continuous surface instead of a white pixelated pole."""
import os
import numpy as np
from PIL import Image

TEX = r"C:\Slate\space-earth\assets\textures\moons"
FN = os.path.join(TEX, "triton.jpg")

a = np.asarray(Image.open(FN).convert("RGB"), dtype=np.float32) / 255.0
h, w, _ = a.shape
g = a.mean(axis=2)
rowstd = g.std(axis=1)

# first row that carries real texture
top = int(np.argmax(rowstd > 0.02))
if rowstd[top] <= 0.02:
    raise SystemExit("no textured rows found")
flat = np.where(rowstd < 0.02)[0]
print("first textured row", top, "flat rows", len(flat))

out = a.copy()
rng = np.random.default_rng(4)
for y in flat:
    if y >= top:
        continue
    sy = top + (top - y)                 # reflect across the data boundary
    sy = min(max(sy, top), h - 1)
    row = a[sy]
    # vary the longitude offset with latitude so the mirror is not obvious
    shift = int(np.sin((top - y) / max(top, 1) * np.pi) * 140)
    row = np.roll(row, shift, axis=0)
    # a touch of grain matching the source
    row = np.clip(row + rng.normal(0, 0.012, (w, 1)), 0, 1)
    out[y] = row

# the imaged cap is genuinely smooth ice; add faint mottling + grain so it does
# not read as a blank texture, but keep it much flatter than the mid-latitudes
for y in range(0, top):
    sy = min(top + (top - y) + 140, h - 1)
    d = np.roll(a[sy], 90, axis=0)
    out[y] = 0.88 * out[y] + 0.12 * d
grain = rng.normal(0, 0.012, (h, w, 1))
out = np.clip(out * (0.98 + 0.02 * np.sin(np.linspace(0, 6.283, h))[:, None, None]) + grain * 0.6, 0, 1)

# compress the highlights so the ice cap keeps structure instead of clipping flat white
hi = out > 0.82
out[hi] = 0.82 + (out[hi] - 0.82) * 0.45
out = np.clip(out, 0, 1)

Image.fromarray((np.clip(out, 0, 1) * 255).astype(np.uint8)).save(FN, quality=92)
print("wrote", FN)
