#!/usr/bin/env python3
"""Build the diffuse Milky Way layer for space-earth from NASA's real all-sky map.

Source: NASA/Goddard Scientific Visualization Studio, "Deep Star Maps 2020"
        (https://svs.gsfc.nasa.gov/4851, public domain) — an all-sky plate carree
        render of 1.7 billion stars from Hipparcos-2, Tycho-2 and Gaia DR2.
        Plate carree, celestial ICRF/J2000: u = RA/360, v = (90 - dec)/180.

The 4k EXR is decoded to raw rgb48 with ffmpeg first:
  ffmpeg -i starmap_2020_4k.exr -pix_fmt rgb48le -f rawvideo src.raw

What this script does:
  1. area-downsamples the 4096x2048 source to 2048x1024, which erases individual
     point sources and keeps the real surface brightness of the sky;
  2. reprojects equatorial -> ecliptic J2000, matching the scene's world frame;
  3. applies a tone curve to display values, with the faint-sky pedestal
     subtracted so empty sky stays black;
  4. writes assets/sky/milkyway_ecliptic.png (rgb24, longitude x latitude).

Usage: python3 tools/build_milkyway.py src.raw assets/sky/milkyway_ecliptic.png
"""
import os
import subprocess
import sys

import numpy as np

SRC = sys.argv[1] if len(sys.argv) > 1 else "src.raw"
OUT = sys.argv[2] if len(sys.argv) > 2 else "assets/sky/milkyway_ecliptic.png"
SW, SH = 4096, 2048          # source plate carree (equatorial)
OW, OH = 2048, 1024          # output plate carree (ecliptic)
EPS = np.radians(23.4392911111)
GAIN = 0.50                  # linear value that maps to full brightness
PEDESTAL = 0.55              # fraction of the dark-sky level to subtract

src = np.fromfile(SRC, dtype="<u2").reshape(SH, SW, 3).astype(np.float32) / 65535.0
# area downsample by 2: erases stars, keeps diffuse light
src = src.reshape(SH // 2, 2, SW // 2, 2, 3).mean(axis=(1, 3))

u = (np.arange(OW) + 0.5) / OW
v = (np.arange(OH) + 0.5) / OH
lon = (np.arange(OW) + 0.5) / OW * 2 * np.pi      # ecliptic longitude
lat = (0.5 - v[:, None]) * np.pi                  # ecliptic latitude
cl = np.cos(lat)
xe = cl * np.cos(lon)
ye = cl * np.sin(lon)
ze = np.sin(lat)                                  # standard ecliptic frame
# ecliptic J2000 -> equatorial J2000
yq = ye * np.cos(EPS) - ze * np.sin(EPS)
zq = ye * np.sin(EPS) + ze * np.cos(EPS)
ra = np.arctan2(yq, xe)
dec = np.arcsin(np.clip(zq, -1, 1))

sx = (ra / (2 * np.pi) % 1.0) * src.shape[1] - 0.5
sy = (0.5 - dec / np.pi) * src.shape[0] - 0.5
x0 = np.floor(sx).astype(np.int32)
y0 = np.floor(sy).astype(np.int32)
fx = (sx - x0)[..., None]
fy = (sy - y0)[..., None]
xm = x0 % src.shape[1]
ym = np.clip(y0, 0, src.shape[0] - 1)
ym1 = np.clip(y0 + 1, 0, src.shape[0] - 1)
c00 = src[ym, xm]
c10 = src[ym, (xm + 1) % src.shape[1]]
c01 = src[ym1, xm]
c11 = src[ym1, (xm + 1) % src.shape[1]]
img = (c00 * (1 - fx) * (1 - fy) + c10 * fx * (1 - fy) +
       c01 * (1 - fx) * fy + c11 * fx * fy)

lin = np.clip(img / GAIN, 0.0, 1.0)
srgb = np.where(lin <= 0.0031308, 12.92 * lin, 1.055 * np.power(lin, 1 / 2.4) - 0.055)
floor = float(np.percentile(srgb.mean(axis=2), 40)) * PEDESTAL
srgb = np.clip((srgb - floor) / max(1e-6, 1.0 - floor), 0.0, 1.0)
out = (srgb * 255.0 + 0.5).astype(np.uint8)

os.makedirs(os.path.dirname(OUT) or ".", exist_ok=True)
raw = OUT + ".raw"
out.tofile(raw)
ff = os.environ.get("FFMPEG", "ffmpeg")
subprocess.run([ff, "-y", "-hide_banner", "-loglevel", "error", "-f", "rawvideo",
                "-pix_fmt", "rgb24", "-s", "%dx%d" % (OW, OH), "-i", raw,
                "-frames:v", "1", OUT], check=True)
os.remove(raw)
print("wrote %s  %dx%d  floor %.3f  dark %.1f  band %.1f" % (
    OUT, OW, OH, floor, np.median(out), np.percentile(out, 99.9)))
