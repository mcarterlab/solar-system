#!/usr/bin/env python3
"""
weather_live.py - build one live, global cloud layer from geostationary weather
satellites and write it as a small pair of files the page can read.

  live_rgb.jpg     white cloud deck, shaded by the satellite's own brightness
  live_alpha.png   cloud mask (alpha in the alpha channel)
  live.json        {"utc": "...", "sources": [...], "coverage": 0.0, "size": [w, h]}

Two things make this cheap enough to run every ten minutes:
  * NASA GIBS and EUMETSAT already reproject their geostationary discs to
    equirectangular and serve them CORS-open, so no projection maths here;
  * the cloud mask is the difference between the live image and the planet's
    own cloud-free albedo (assets/textures/8k_earth_daymap.jpg), so no cloud
    product is needed - bright pixels that are much brighter than the ground
    beneath them are cloud.

Coverage is whatever the satellites see: GOES-East, GOES-West and Meteosat 0
leave the west Pacific / east Asia without data until a Himawari source works.
Uncovered pixels are simply transparent; the page shows its daily layer there.

Usage:
    python weather_live.py                    # one frame, then exit
    python weather_live.py --loop             # refresh every --interval seconds (600)
    python weather_live.py --build commercial # NASA GIBS only (no EUMETSAT)

Build switch: --build commercial (or SPACE_EARTH_BUILD=commercial in the
environment) drops every EUMETSAT source, because EUMETSAT imagery is free for
non-commercial use only. live.json records which build made the frame so the
page's HUD can say which sources are on screen.

Requirements: numpy, pillow.  No API keys.
"""

from __future__ import annotations

import argparse
import io
import os
import json
import sys
import time
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
SURFACE = ROOT / "assets" / "textures" / "8k_earth_daymap.jpg"
STATIC_CLOUDS = ROOT / "assets" / "textures" / "8k_earth_clouds.jpg"
OUT_DIR = ROOT / "assets" / "weather-live"

W, H = 2048, 1024          # equirectangular canvas
LUM_THRESHOLD = 20.0       # how much brighter than the ground a pixel must be
LUM_KNEE = 45.0            # width of the soft edge above the threshold
SURFACE_GAIN = 0.90        # allow for the reference map being slightly brighter

GIBS = ("https://wvs.earthdata.nasa.gov/api/v1/snapshot?REQUEST=GetSnapshot"
        "&CRS=EPSG:4326&WIDTH={w}&HEIGHT={h}&BBOX=-90,-180,90,180"
        "&FORMAT=image/png&LAYERS={layer}")
EMS = ("https://view.eumetsat.int/geoserver/wms?service=WMS&version=1.3.0"
       "&request=GetMap&layers={layer}&crs=CRS:84&bbox=-180,-90,180,90"
       "&width={w}&height={h}&format=image/png")

# name, url, sub-satellite longitude, how to recognise "no data" pixels
SOURCES = [
    ("GOES-East", GIBS.format(w=W, h=H, layer="GOES-East_ABI_GeoColor"), -75.2, "dark"),
    ("GOES-West", GIBS.format(w=W, h=H, layer="GOES-West_ABI_GeoColor"), -137.2, "dark"),
    ("Meteosat-0", EMS.format(w=W, h=H, layer="msg_fes:rgb_natural"), 0.0, "bright"),
]

# the licence fence: EUMETSAT terms are non-commercial, NASA GIBS is public
# domain, so only the GIBS sources are allowed into a commercial build
EUMETSAT_SOURCES = {"Meteosat-0"}
BUILDS = ("full", "commercial")


def sources_for(build: str) -> list:
    """The source list this build may use. Nothing EUMETSAT survives commercial."""
    if build not in BUILDS:
        raise ValueError(f"unknown build {build!r} (choose from {', '.join(BUILDS)})")
    if build == "commercial":
        return [s for s in SOURCES if s[0] not in EUMETSAT_SOURCES]
    return list(SOURCES)



def fetch(url: str, timeout: int = 90) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": "earth-live-weather/1.0"})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read()


def load_rgb(data: bytes) -> np.ndarray:
    return np.array(Image.open(io.BytesIO(data)).convert("RGB"), dtype=np.float32)


def static_clouds() -> np.ndarray | None:
    """The baked cloud deck, used only where no satellite can see the ground."""
    if not STATIC_CLOUDS.exists():
        return None
    im = Image.open(STATIC_CLOUDS).convert("L").resize((W, H), Image.LANCZOS)
    return np.array(im, dtype=np.float32)


def surface_albedo() -> np.ndarray:
    if not SURFACE.exists():
        sys.exit(f"reference surface not found: {SURFACE}")
    im = Image.open(SURFACE).convert("RGB").resize((W, H), Image.LANCZOS)
    return np.array(im, dtype=np.float32)


def weight_map(sub_lon: float) -> np.ndarray:
    """1 at the sub-satellite point, falling to 0 at the edge of the disc.

    Used so overlapping footprints are taken from whichever satellite looks at
    that patch most squarely - the limb of one disc is where a neighbour is at
    its best.
    """
    lon = np.linspace(-180 + 180.0 / W, 180 - 180.0 / W, W)
    lat = np.linspace(90 - 90.0 / H, -90 + 90.0 / H, H)
    lon2, lat2 = np.meshgrid(np.radians(lon), np.radians(lat))
    cosd = np.cos(lat2) * np.cos(lon2 - np.radians(sub_lon))
    d = np.degrees(np.arccos(np.clip(cosd, -1.0, 1.0)))
    return np.clip((82.0 - d) / 82.0, 0.0, 1.0) ** 2.2


def build(build: str = "full") -> dict:
    sources = sources_for(build)
    ref = surface_albedo()
    ref_lum = ref.mean(axis=2)

    acc = np.zeros((H, W, 3), np.float32)
    acc_w = np.zeros((H, W), np.float32)
    used = []

    for name, url, lon, nodata in sources:
        img = None
        for attempt in range(2):                     # one retry: these services do
            try:                                     # occasionally serve a blank tile
                img = load_rgb(fetch(url))
                lum = img.mean(axis=2)
                if (lum < 248 if nodata == "bright" else lum > 4).mean() >= 0.05:
                    break
                img = None
                time.sleep(2)
            except Exception as e:
                print(f"  {name}: attempt {attempt + 1} failed ({e})")
                img = None
                time.sleep(2)
        if img is None:
            print(f"  {name}: unavailable this cycle")
            continue
        lum = img.mean(axis=2)
        covered = lum < 248 if nodata == "bright" else lum > 4
        # per-source brightness calibration: satellite renderers do not agree on
        # exposure, so match each source's dark end to the reference surface
        # before the mask compares them
        dark = covered & (lum < np.percentile(lum[covered], 30))
        k = float(np.median(ref_lum[dark])) / max(float(np.median(lum[dark])), 1.0)
        img = np.clip(img * k, 0, 255)
        print(f"  {name}: brightness gain {k:.2f}")
        lum = img.mean(axis=2)
        w = weight_map(lon) * covered
        # winner-takes-all by viewing angle: averaging two satellites together
        # dims cloud, because the neighbour's clear ocean drags the mean down
        better = w > acc_w
        acc[better] = img[better]
        acc_w = np.maximum(acc_w, w)
        used.append(name)
        print(f"  {name}: covered {covered.mean():.1%}")

    if not used:
        raise RuntimeError("no source returned data")

    live = acc
    # winner-takes-all leaves a faint step where two footprints meet; one small
    # blur over the finished field softens that join without eating structure
    live = np.array(
        Image.fromarray(np.clip(live, 0, 255).astype(np.uint8), "RGB").filter(ImageFilter.GaussianBlur(1.2)),
        dtype=np.float32,
    )
    coverage = float((acc_w > 0.02).mean())

    # cloud mask: brighter than the cloud-free surface underneath, and white.
    # the whiteness test is what keeps a satellite whose colour balance is off
    # (Meteosat's teal oceans) from leaving a tinted haze across clear water
    live_lum = live.mean(axis=2)
    diff = live_lum - ref_lum * SURFACE_GAIN
    mx = live.max(axis=2)
    mn = live.min(axis=2)
    sat = (mx - mn) / np.maximum(mx, 1.0)
    alpha = np.clip((diff - LUM_THRESHOLD) / LUM_KNEE, 0.0, 1.0)
    alpha *= np.clip((0.42 - sat) / 0.22, 0.0, 1.0)
    # fade out at the edge of coverage so the layer does not end on a hard line
    alpha *= np.clip((acc_w - 0.05) / 0.12, 0.0, 1.0)

    # shade the white deck with the cloud's own brightness
    shade = np.clip(150.0 + diff * 1.1, 150.0, 255.0)

    # where no geostationary satellite can see (the poles, and the west Pacific
    # until a Himawari feed exists) the layer would simply stop on a straight
    # latitude line; the baked static deck fills those gaps instead
    cover = np.clip(acc_w * 3.0, 0.0, 1.0)
    st = static_clouds()
    if st is not None:
        s_alpha = np.clip((st - 60.0) / 120.0, 0.0, 1.0) ** 1.2 * 0.9
        s_shade = np.clip(150.0 + (st - 60.0) * 0.75, 150.0, 255.0)
        # cross-fade live into the static deck instead of switching at a hard
        # boundary; a straight line at the edge of coverage is the one thing
        # that gives away a composite
        alpha = alpha * cover + s_alpha * (1.0 - cover)
        shade = shade * cover + s_shade * (1.0 - cover)

    rgb = np.dstack([shade.astype(np.uint8)] * 3)

    if os.environ.get("LIVE_DEBUG"):
        Image.fromarray((np.clip(acc_w, 0, 1) * 255).astype(np.uint8), "L").save(OUT_DIR / "_dbg_w.png")
        Image.fromarray((np.clip((diff - LUM_THRESHOLD) / LUM_KNEE, 0, 1) * 255).astype(np.uint8), "L").save(OUT_DIR / "_dbg_diff.png")
        print("  debug: acc_w mean %.3f  diff mean %.1f" % (acc_w.mean(), diff.mean()))

    alpha_u8 = Image.fromarray((alpha * 255).astype(np.uint8), "L")
    alpha_u8 = alpha_u8.filter(ImageFilter.GaussianBlur(1.2))

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    Image.fromarray(rgb, "RGB").save(OUT_DIR / "live_rgb.jpg", quality=88, optimize=True)
    alpha_u8.save(OUT_DIR / "live_alpha.png", optimize=True)

    meta = {
        "utc": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "sources": used,
        "coverage": round(coverage, 4),
        "size": [W, H],
        "build": build,
    }
    (OUT_DIR / "live.json").write_text(json.dumps(meta, indent=1))
    print(f"wrote {OUT_DIR} coverage {coverage:.1%} build {build} sources {', '.join(used)}")
    return meta


def main() -> None:
    ap = argparse.ArgumentParser(description="live geostationary cloud layer")
    ap.add_argument("--loop", action="store_true", help="keep refreshing")
    ap.add_argument("--interval", type=int, default=600, help="seconds between frames")
    ap.add_argument("--build", choices=BUILDS, default=os.environ.get("SPACE_EARTH_BUILD", "full"),
                    help="commercial drops the EUMETSAT source and keeps NASA GIBS only")
    args = ap.parse_args()

    while True:
        print(datetime.now(timezone.utc).strftime("%H:%M:%SZ"))
        try:
            build(args.build)
        except Exception as e:
            print(f"frame failed: {e}")
        if not args.loop:
            break
        time.sleep(max(60, args.interval))


if __name__ == "__main__":
    main()
