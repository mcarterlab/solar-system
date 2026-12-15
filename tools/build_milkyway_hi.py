#!/usr/bin/env python3
"""Rebuild the diffuse Milky Way layer for space-earth at 4k.

Same source and same frame as build_milkyway.py (NASA Deep Star Maps 2020,
plate carree ICRF/J2000 -> ecliptic J2000), but twice the linear resolution
and without the hard tone-clip that left salt-and-pepper black texels:

  1. 2x2 area-downsample of the 8192x4096 source, which removes most
     individual point sources before reprojection;
  2. gaussian blur of sigma BLUR output texels on the linear image, to
     erase the last few bright stars (the Points layer draws those);
  3. equatorial -> ecliptic reprojection with bilinear sampling;
  4. the same gain/pedestal tone curve, but the pedestal is subtracted
     through a soft knee (smoothstep over KNEE) so empty sky reaches black
     without 1-texel holes, and the result is dithered +-0.5 LSB.

Usage: python3 tools/build_milkyway_hi.py src8k.raw out.png [OW OH]
  src8k.raw = ffmpeg -i starmap_2020_8k.exr -pix_fmt rgb48le -f rawvideo src8k.raw
"""
import os
import sys

import numpy as np

SRC = sys.argv[1] if len(sys.argv) > 1 else "src8k.raw"
OUT = sys.argv[2] if len(sys.argv) > 2 else "assets/sky/milkyway_ecliptic.png"
SW, SH = 8192, 4096          # 8k source plate carree (equatorial)
OW = int(sys.argv[3]) if len(sys.argv) > 3 else 4096
OH = OW // 2
EPS = np.radians(23.4392911111)
GAIN = 0.50                  # linear value that maps to full brightness
PEDESTAL = 0.55              # fraction of the dark-sky level to subtract
KNEE = 1e-9
DIMMER = 0.38                # final exposure of the diffuse layer
BLUR = 3.0                   # gaussian sigma, output texels (kills baked stars)

src = np.fromfile(SRC, dtype="<u2").reshape(SH, SW, 3).astype(np.float32) / 65535.0
# 2x2 area mean: kills isolated point sources, keeps diffuse surface brightness
src = src.reshape(SH // 2, 2, SW // 2, 2, 3).mean(axis=(1, 3))   # 4096x2048
SH2, SW2 = src.shape[0], src.shape[1]

lon = (np.arange(OW) + 0.5) / OW * 2 * np.pi      # ecliptic longitude
lat = (0.5 - (np.arange(OH) + 0.5) / OH) * np.pi  # ecliptic latitude
cl = np.cos(lat)[:, None]
xe = cl * np.cos(lon)[None, :]
ye = cl * np.sin(lon)[None, :]
ze = np.repeat(np.sin(lat)[:, None], OW, axis=1)
# ecliptic J2000 -> equatorial J2000
yq = ye * np.cos(EPS) - ze * np.sin(EPS)
zq = ye * np.sin(EPS) + ze * np.cos(EPS)
ra = np.arctan2(yq, xe)
dec = np.arcsin(np.clip(zq, -1, 1))

sx = (ra / (2 * np.pi) % 1.0) * SW2 - 0.5
sy = (0.5 - dec / np.pi) * SH2 - 0.5
x0 = np.floor(sx).astype(np.int32)
y0 = np.floor(sy).astype(np.int32)
fx = (sx - x0)[..., None]
fy = (sy - y0)[..., None]
xm = x0 % SW2
ym = np.clip(y0, 0, SH2 - 1)
ym1 = np.clip(y0 + 1, 0, SH2 - 1)
img = (src[ym, xm] * (1 - fx) * (1 - fy) + src[ym, (xm + 1) % SW2] * fx * (1 - fy) +
       src[ym1, xm] * (1 - fx) * fy + src[ym1, (xm + 1) % SW2] * fx * fy)

# the 8k product ships at a different exposure than the 4k one the old asset
# was built from, so renormalise on the band's peak. Do this BEFORE the blur:
# normalising after it makes the gain swing with the blur radius.
k99 = float(np.percentile(img, 99.9))
img = img * (0.31 / max(k99, 1e-6))

# gaussian blur on the linear image: the diffuse layer must carry no stars at
# all, only the surface brightness of the band
r = int(np.ceil(BLUR * 3))
k = np.exp(-0.5 * (np.arange(-r, r + 1) / BLUR) ** 2)
k /= k.sum()
for axis in (0, 1):
    acc = np.zeros_like(img)
    for i, w in enumerate(k):
        acc += w * np.roll(img, i - r, axis=axis)
    img = acc

lin = np.clip(img / GAIN, 0.0, 1.0)
srgb = np.where(lin <= 0.0031308, 12.92 * lin, 1.055 * np.power(lin, 1 / 2.4) - 0.055)
floor = float(np.percentile(srgb.mean(axis=2), 40)) * PEDESTAL
d = np.clip((srgb - floor) / max(1e-6, 1.0 - floor), 0.0, 1.0)
# soft knee: compress the sub-pedestal residue to zero instead of hard-clipping it
d = d * d / (d + KNEE) * (1.0 + KNEE)      # smooth, monotonic, d(0)=0, d(1)=1
# the diffuse band is only meant to be a hint behind the stars; at full strength
# it reads as an opaque brown nebula across the whole sky
d = d * DIMMER
rng = np.random.default_rng(7)
out = np.clip(d * 255.0 + rng.uniform(-0.5, 0.5, d.shape), 0, 255).astype(np.uint8)

os.makedirs(os.path.dirname(OUT) or ".", exist_ok=True)
raw = OUT + ".raw"
out.tofile(raw)
import subprocess
ff = os.environ.get("FFMPEG", "ffmpeg")
subprocess.run([ff, "-y", "-hide_banner", "-loglevel", "error", "-f", "rawvideo",
                "-pix_fmt", "rgb24", "-s", "%dx%d" % (OW, OH), "-i", raw,
                "-frames:v", "1", OUT], check=True)
os.remove(raw)
print("wrote %s  %dx%d  floor %.3f  median %.1f  p99.9 %.1f  black %.1f%%" % (
    OUT, OW, OH, floor, np.median(out), np.percentile(out, 99.9),
    100.0 * (out.max(axis=2) == 0).mean()))
