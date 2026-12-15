#!/usr/bin/env python3
"""Bake the JPL Horizons golden set for the ephemeris test.

For each epoch it asks Horizons for geometric state vectors (VEC_CORR='NONE',
ecliptic J2000, AU) at exactly 00:00:00 TDB on that date, which is the instant
the page evaluates: the page's `Date.parse(d+'T00:00:00Z') - 69184` and
`jdTT = jdUTC + 69.184/86400` cancel, so jdTT is TDB midnight exactly.

  python tools/bake_horizons.py             # bake the epochs below (cached)
  python tools/bake_horizons.py --verify    # re-check two epochs already known

Raw responses are cached in tools/horizons_cache/ (gitignored) so a re-run costs
nothing; only horizons-expected.json is committed. Horizons is rate-limited, so
requests are spaced.
"""
import calendar
import json
import os
import sys
import time
import urllib.parse
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CACHE = os.path.join(ROOT, "tools", "horizons_cache")
OUT = os.path.join(ROOT, "horizons-expected.json")

EPOCHS = ["1800-01-03", "1900-01-01", "1950-01-01", "2000-01-01",
          "2026-12-05", "2030-01-01", "2050-06-01",
          "2100-01-01", "2150-01-01", "2199-12-29"]

# EPH_KEYS order, then the Moon (geocentric, so CENTER is the Earth).
# Neptune bounds the window: Horizons has no ephemeris for it before
# 1800-01-02 or after 2199-12-29, so the edge epochs sit inside that.
BODIES = [("mercury", "199", "500@10"), ("venus", "299", "500@10"),
          ("earth", "399", "500@10"), ("mars", "499", "500@10"),
          ("jupiter", "599", "500@10"), ("saturn", "699", "500@10"),
          ("uranus", "799", "500@10"), ("neptune", "899", "500@10"),
          ("moon", "301", "500@399")]

API = "https://ssd.jpl.nasa.gov/api/horizons.api"
TT_MINUS_UTC = 69.184


def jd_tdb(date):
    """Julian date of 00:00 TDB on an ISO date (TT-TDB is sub-millisecond)."""
    return 2440587.5 + calendar.timegm(time.strptime(date, "%Y-%m-%d")) / 86400.0


def fetch(body, command, center, date):
    cache = os.path.join(CACHE, "%s-%s.txt" % (body, date))
    if os.path.isfile(cache):
        return open(cache, encoding="utf-8", errors="replace").read()
    params = {
        "format": "text", "COMMAND": "'%s'" % command, "OBJ_DATA": "'NO'",
        "MAKE_EPHEM": "'YES'", "EPHEM_TYPE": "'VECTORS'", "CENTER": "'%s'" % center,
        "TLIST": "'%.8f'" % jd_tdb(date), "TIME_TYPE": "'TDB'",
        "REF_PLANE": "'ECLIPTIC'", "VEC_TABLE": "'1'", "VEC_CORR": "'NONE'",
        "OUT_UNITS": "'AU-D'", "CSV_FORMAT": "'YES'",
    }
    url = API + "?" + urllib.parse.urlencode(params)
    for attempt in range(3):
        try:
            with urllib.request.urlopen(url, timeout=60) as r:
                txt = r.read().decode("utf-8", "replace")
            break
        except Exception as e:                      # noqa: BLE001 - retry anything
            if attempt == 2:
                raise
            print("  retry %s %s: %s" % (body, date, e))
            time.sleep(3 * (attempt + 1))
    if "$$SOE" not in txt:
        sys.exit("no ephemeris for %s %s:\n%s" % (body, date, txt[:400]))
    os.makedirs(CACHE, exist_ok=True)
    with open(cache, "w", encoding="utf-8", newline="\n") as fh:
        fh.write(txt)
    time.sleep(0.4)
    return txt


def vector(txt):
    soe = txt.split("$$SOE", 1)[1].split("$$EOE", 1)[0].strip().splitlines()
    fields = [f.strip() for f in soe[0].split(",")]
    return [float(fields[2]), float(fields[3]), float(fields[4])]


def bake(dates):
    out = {}
    for date in dates:
        row = {}
        for body, command, center in BODIES:
            row[body] = vector(fetch(body, command, center, date))
            print("  %s %-8s %.12f %.12f %.12f" % (date, body, *row[body]))
        out[date] = row
    return out


def main():
    if "--verify" in sys.argv:
        known = json.load(open(OUT, encoding="utf-8"))
        bad = 0
        for date in ("2026-12-05", "2030-01-01"):
            for body, command, center in BODIES:
                got = vector(fetch(body, command, center, date))
                want = known[date][body]
                d = max(abs(a - b) for a, b in zip(got, want))
                flag = "ok" if d < 1e-12 else "MISMATCH"
                if d >= 1e-12:
                    bad += 1
                print("  %s %-8s %-8s max|d| %.3e" % (date, body, flag, d))
        sys.exit(1 if bad else 0)

    data = bake(EPOCHS)
    with open(OUT, "w", encoding="utf-8", newline="\n") as fh:
        json.dump(data, fh, indent=1, sort_keys=True)
        fh.write("\n")
    print("\nwrote %s: %d epochs x %d bodies" % (os.path.relpath(OUT, ROOT),
                                                 len(data), len(BODIES)))


if __name__ == "__main__":
    main()
