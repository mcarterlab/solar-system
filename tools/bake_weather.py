# tools/bake_weather.py  — run with: py tools/bake_weather.py 365
# Bakes one true-colour frame per day plus the MODIS cloud-fraction companion frame.
import json, sys, time, urllib.request, urllib.error
from datetime import date, timedelta
from pathlib import Path

OUT = Path(r"D:\space-earth-weather")
FRAC = OUT / "_frac"
OUT.mkdir(parents=True, exist_ok=True)
FRAC.mkdir(parents=True, exist_ok=True)
MAN = OUT / "manifest.json"
BASE = ("https://wvs.earthdata.nasa.gov/api/v1/snapshot?REQUEST=GetSnapshot"
        "&CRS=EPSG:4326&WIDTH=1024&HEIGHT=512&BBOX=-90,-180,90,180&TIME=")
TC_LAYER = "&LAYERS=VIIRS_SNPP_CorrectedReflectance_TrueColor&FORMAT=image/jpeg"
# The true-colour feed is not one satellite. VIIRS on Suomi-NPP stopped
# publishing after 2026-10-31 (every later day answers Data-Present: false), so
# a single hard-coded layer freezes the archive at that day. The operational
# VIIRS platforms carry the same product; MODIS Terra is the last resort.
TC_LAYERS = (
    ("NOAA-20", "&LAYERS=VIIRS_NOAA20_CorrectedReflectance_TrueColor&FORMAT=image/jpeg"),
    ("NOAA-21", "&LAYERS=VIIRS_NOAA21_CorrectedReflectance_TrueColor&FORMAT=image/jpeg"),
    ("SNPP", TC_LAYER),
    ("Terra", "&LAYERS=MODIS_Terra_CorrectedReflectance_TrueColor&FORMAT=image/jpeg"),
)
CF_LAYER = "&LAYERS=MODIS_Terra_Cloud_Fraction_Day&FORMAT=image/png"
# Terra and Aqua carry the same product on different orbits; each has its own
# ~4% swath gaps, and the two gap sets barely overlap, so the pair fills them
CF2_LAYER = "&LAYERS=MODIS_Aqua_Cloud_Fraction_Day&FORMAT=image/png"
# a frame whose mosaic is still being assembled comes back with whole columns of
# pure black (measured 384 of 1024 on the western edge). That is not weather, it
# is a black wall down the globe, so such a day is refused and asked again later.
MAX_DEAD_COLS = 100


def dead_columns(body):
    """Fraction of columns that are pure black top to bottom, or None."""
    try:
        from PIL import Image
        im = Image.open(__import__("io").BytesIO(body)).convert("L")
        w, h = im.size
        px = im.load()
        step = max(1, h // 64)
        dead = 0
        for x in range(w):
            if all(px[x, y] == 0 for y in range(0, h, step)):
                dead += 1
        return dead / float(w)
    except Exception:
        return None



def get(url, timeout=60):
    with urllib.request.urlopen(url, timeout=timeout) as r:
        return r.read(), r.headers.get("Data-Present", "?")


def fetch_tc(day):
    dst = OUT / f"{day}.jpg"
    if dst.exists() and dst.stat().st_size > 5000:
        return "cached"
    tried = []
    for name, layer in TC_LAYERS:
        try:
            body, present = get(BASE + day + "T00:00:00Z" + layer)
        except urllib.error.URLError as e:
            tried.append(f"{name}: error {e}")
            continue
        if len(body) < 5000 or present != "true":
            tried.append(f"{name}: empty")
            continue
        frac = dead_columns(body)
        if frac is not None and frac > 0.10:
            tried.append(f"{name}: partial {int(frac*100)}% black columns")
            continue
        dst.write_bytes(body)
        return f"{len(body)//1024} KB ({name})"
    if dst.exists():
        dst.unlink()
    return "empty (" + ", ".join(tried) + ")"


def fetch_cf(day):
    dst = FRAC / f"{day}.png"
    if dst.exists() and dst.stat().st_size > 1000:
        return "cached"
    # Terra first, Aqua second: Terra's cloud-fraction product stopped answering
    # on the same days the SNPP mosaic did, and one dead product must not cost
    # the day its mask (the page max()es whatever the two files carry)
    for layer in (CF_LAYER, CF2_LAYER):
        try:
            body, present = get(BASE + day + "T00:00:00Z" + layer)
        except urllib.error.URLError:
            continue
        if not cf_has_data(body):
            continue
        dst.write_bytes(body)
        return f"{len(body)//1024} KB"
    if dst.exists():
        dst.unlink()
    return "empty"


def cf_has_data(body):
    # an all-transparent (no-data) PNG is the empty answer; size alone is not enough
    try:
        from PIL import Image
        import io
        im = Image.open(__import__("io").BytesIO(body)).convert("RGBA")
        return len(im.getcolors(1 << 20) or []) > 1
    except Exception:
        return len(body) > 5000


def fetch_cf2(day):
    dst = FRAC / f"{day}-aqua.png"
    if dst.exists() and dst.stat().st_size > 1000:
        return "cached"
    try:
        body, present = get(BASE + day + "T00:00:00Z" + CF2_LAYER)
    except urllib.error.URLError as e:
        return f"error {e}"
    if not cf_has_data(body):
        if dst.exists():
            dst.unlink()
        return f"empty (present={present})"
    dst.write_bytes(body)
    return f"{len(body)//1024} KB"


def main(n=365):
    today = date.today()
    manifest = json.loads(MAN.read_text()) if MAN.exists() else {}
    frames = manifest.setdefault("frames", {})
    for i in range(n):
        d = (today - timedelta(days=i)).isoformat()
        tc = fetch_tc(d)
        time.sleep(0.35)           # be a good citizen; the API is a renderer
        cf = fetch_cf(d)
        cf2 = fetch_cf2(d)
        frames[d] = {"tc": tc, "cf": cf, "cf2": cf2}
        print(f"{d} tc={tc} cf={cf} cf2={cf2}", flush=True)
        MAN.write_text(json.dumps(manifest, indent=0, sort_keys=True))
        time.sleep(0.35)
    ok = sum(1 for v in frames.values() if "KB" in str(v.get("tc")) or v.get("tc") == "cached")
    okf = sum(1 for v in frames.values() if "KB" in str(v.get("cf")) or v.get("cf") == "cached")
    print(f"done: {ok} true-colour frames, {okf} cloud-fraction frames")


def sync():
    """Rebuild manifest.json from what is actually on disk."""
    manifest = json.loads(MAN.read_text()) if MAN.exists() else {}
    frames = manifest.setdefault("frames", {})
    n = 0
    for f in sorted(OUT.glob("*.jpg")):
        d = f.stem
        frac = FRAC / (d + ".png")
        row = frames.get(d) or {}
        row["tc"] = f"{f.stat().st_size // 1024} KB"
        row["cf"] = f"{frac.stat().st_size // 1024} KB" if frac.exists() else "missing"
        f2 = FRAC / (d + "-aqua.png")
        row["cf2"] = f"{f2.stat().st_size // 1024} KB" if f2.exists() else "missing"
        frames[d] = row
        n += 1
    MAN.write_text(json.dumps(manifest, indent=0, sort_keys=True))
    both = sum(1 for v in frames.values() if "KB" in str(v.get("tc")) and "KB" in str(v.get("cf")))
    print(f"sync: {n} true-colour files on disk, {both} with both layers")


if __name__ == "__main__":
    if len(sys.argv) > 1 and sys.argv[1] == "sync":
        sync()
    else:
        main(int(sys.argv[1]) if len(sys.argv) > 1 else 365)
