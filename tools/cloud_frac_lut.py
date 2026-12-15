# tools/cloud_frac_lut.py — run with: py tools/cloud_frac_lut.py
# Pins the MODIS_Terra_Cloud_Fraction_Day palette direction empirically and
# writes the legend strip + the JS palette array used by index.html.
import io, json, sys, urllib.request
from pathlib import Path
from PIL import Image

OUT = Path(r"D:\space-earth-weather")
OUT.mkdir(parents=True, exist_ok=True)
PAL_URL = "https://cloudflare.com/cdn-cgi/trace"  # unused
PAL = "https://worldview.earthdata.nasa.gov/config/palettes/MODIS_Cloud_Fraction.json"
SNAP = ("https://wvs.earthdata.nasa.gov/api/v1/snapshot?REQUEST=GetSnapshot&CRS=EPSG:4326"
        "&WIDTH=1024&HEIGHT=512&BBOX=-90,-180,90,180&TIME=")

# 12 scenes: (label, lat, lon) — equirectangular pixel = ((lon+180)/360*W, (90-lat)/180*H)
SCENES = [
    ("clear Sahara", 23.0, 10.0),
    ("Saharan dust", 18.0, -5.0),
    ("Amazon convection", -3.0, -60.0),
    ("Southern Ocean front", -55.0, 20.0),
    ("Arctic ice", 82.0, 0.0),
    ("Antarctic ice", -80.0, 30.0),
    ("Pacific high", 25.0, -140.0),
    ("N Atlantic storm", 50.0, -30.0),
    ("Indian monsoon", 15.0, 80.0),
    ("Congo basin", 0.0, 22.0),
    ("Great Australian Bight", -40.0, 130.0),
    ("North Pacific", 45.0, 180.0),
]


def fetch(url):
    with urllib.request.urlopen(url, timeout=60) as r:
        return r.read()


def main(day=None):
    import datetime
    day = day or (datetime.date.today() - datetime.timedelta(days=3)).isoformat()
    # probe backwards for a day with data
    for _ in range(40):
        tc = fetch(SNAP + day + "T00:00:00Z&LAYERS=VIIRS_SNPP_CorrectedReflectance_TrueColor&FORMAT=image/jpeg")
        cf = fetch(SNAP + day + "T00:00:00Z&LAYERS=MODIS_Terra_Cloud_Fraction_Day&FORMAT=image/png")
        if len(tc) > 20000 and len(cf) > 20000:
            break
        d = datetime.date.fromisoformat(day) - datetime.timedelta(days=7)
        day = d.isoformat()
    else:
        sys.exit("no usable date found")

    pal = json.load(io.BytesIO(fetch(PAL)))
    hexes = pal["maps"][0]["entries"]["colors"]
    rgb = [(int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16)) for h in hexes]
    img_cf = Image.open(io.BytesIO(cf)).convert("RGBA")
    img_tc = Image.open(io.BytesIO(tc)).convert("RGB")
    W, H = img_cf.size
    cfp, tcp = img_cf.load(), img_tc.load()

    table = {}
    for idx, c in enumerate(rgb):
        table[c] = idx

    print(f"date {day}   palette entries {len(rgb)}")
    print("label                       cf%  idx  true-colour RGB")
    for label, lat, lon in SCENES:
        x = int((lon + 180) / 360.0 * W) % W
        y = int((90 - lat) / 180.0 * H)
        c = cfp[x, y][:3]
        idx = table.get(c)
        if idx is None:
            best = min(range(len(rgb)), key=lambda i: sum((a - b) ** 2 for a, b in zip(rgb[i], c)))
            idx = table[c] = best
        print(f"{label:26s} {idx:3d}%  {table[c]:3d}  {tcp[x, y]}")

    # legend strip: 101 swatches with percent labels every 10
    sw, sh = 12, 60
    leg = Image.new("RGBA", (sw * len(rgb), sh + 24), (10, 14, 20, 255))
    dr = ImageDraw.Draw(leg) if False else None
    for i, c in enumerate(rgb):
        for yy in range(sh):
            for xx in range(sw):
                leg.putpixel((i * sw + xx, yy), c + (255,))
    leg.save(OUT / "_legend.png")
    print(f"wrote {OUT / '_legend.png'}")
    print("JS_PALETTE=" + ",".join("0x%02x%02x%02x" % c for c in rgb))


if __name__ == "__main__":
    main()
