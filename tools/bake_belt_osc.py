#!/usr/bin/env python3
"""Bake osculating element sets for the meshed focusable asteroids from JPL
Horizons, so the viewer can stop pretending Jupiter does not exist.

Why: tools/bake_belt.py gives every object one set of elements at one epoch
(JD 2461200.5) and the page propagates them with a pure two-body Kepler solve.
Measured against Horizons that is fine next to the epoch and wrong far from it:
Ceres drifts 50 km at the epoch, 27,000 km seven months later, 433,000 km by
2028, 2.2e6 km by 2030, 1.3e7 km by 2050. The cause is unmodelled Jupiter (plus
Mars/Saturn) forcing, which shows up first as a secular drift in mean anomaly.

This tool fetches, for each of the 189 focusable bodies, Horizons' own
*geometric osculating elements* at yearly epochs, and the page interpolates
between them. Interpolating a real element set at both ends of a year removes
the secular part of the drift; what is left is the periodic part, which is
small.

Output (assets/belt/):
    belt_osc.bin     n_bodies * n_epochs * 7 float32, body-major:
                     a(au), e, i(rad), node(rad), argp(rad), M(rad @epoch),
                     n(rad/day)
    belt_osc.json    {source, frame, epochs_jd:[...], n_epochs, n_bodies,
                      bodies:[{slot, idx, num, name}]}

`slot` is the row in belt_osc.bin, `idx` the record in belt.bin / the page's
BELT.big index, so the page can go from a click to a table row directly.

M is stored wrapped to [0, 2pi) because float32 cannot carry an unwrapped angle
over 400 years (a wrapped 2.5e5 rad value quantises to ~0.02 rad, i.e. tens of
thousands of km); the page unwraps it across the bracketing epochs instead.
n is Horizons' own mean motion at that epoch, so the propagation uses the real
secular rate rather than the two-body k/a^1.5.

Resumable and polite: one request per body, cached per body under
assets/belt/osc_cache/, so an interrupted run continues where it stopped.
Horizons is rate-limited; run it in the background, not in a session.

    python tools/bake_belt_osc.py                 # fetch + finalize
    python tools/bake_belt_osc.py --limit 3       # smoke test
    python tools/bake_belt_osc.py --finalize-only # rebuild the table from cache
"""

import argparse
import datetime as dt
import json
import math
import os
import re
import struct
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
BELT = os.path.normpath(os.path.join(HERE, '..', 'assets', 'belt'))
API = 'https://ssd.jpl.nasa.gov/api/horizons.api'
FOCUS = os.path.join(BELT, 'belt_focus.json')

# Two tiers, both JPL Horizons geometric osculating elements, Sun-centred,
# ecliptic J2000. Measured worst-case error vs Horizons vectors (tools/
# verify_belt_osc.py) is what picked these spacings:
#
#   coarse  90 d   1800-2200   worst ~8.8e3 km   ~8.6 MB   the whole clock range
#   fine    15 d   2006-2046   worst ~2.6e2 km   ~5.2 MB   +/-20 yr around the
#                                                          SBDB epoch
#
# The fine tier exists because the coarse one's worst case at 90 days lands in
# 2027 (9,975 km, measured) - inside the window the viewer is actually used in -
# and the page prefers the fine tier wherever it covers. The page lazy-loads
# both: the default Earth view fetches neither.
TIERS = {
    'coarse': {'start': '1800-01-01', 'stop': '2201-01-01', 'step': '90 d',
               'out': 'belt_osc', 'cache': 'osc_cache', 'label': '90 d, 1800-2200'},
    'fine': {'start': '2006-06-01', 'stop': '2046-07-01', 'step': '15 d',
             'out': 'belt_osc_fine', 'cache': 'osc_cache_fine', 'label': '15 d, 2006-2046'},
}

Y0, Y1 = 1800, 2200          # page clock range is 1800-01-01 .. 2200-01-01
SLEEP = 2.0                  # s between requests
RETRIES = 4

# Horizons columns we keep (the rest are derived or already covered)
WANT = ('JDTDB', 'EC', 'IN', 'OM', 'W', 'N', 'MA', 'A')


def jd_of(year, month=1, day=1):
    """Julian Day (TT) of a calendar date. The page's clock and Horizons' TDB
    differ by < 2 ms, far under the position tolerance."""
    return dt.datetime(year, month, day, tzinfo=dt.timezone.utc).timestamp() / 86400.0 + 2440587.5


def epochs():
    return [jd_of(y) for y in range(Y0, Y1 + 1)]


def horizons_elements(num, cfg):
    """One request: geometric osculating elements of asteroid <num> on the
    tier's calendar-stepped grid, Sun-centred, ecliptic J2000.

    Calendar stepping, not TLIST: a TLIST of discrete epochs is silently capped
    at 80 rows by the API, and a URL over ~2,000 characters is refused with a
    502 (measured: 90 epochs / 1,806 chars OK, 110 / 2,146 refused). One short
    calendar-stepped request per body returns the whole tier."""
    qs = urllib.parse.urlencode({
        'format': 'text', 'COMMAND': "'%d;'" % num, 'OBJ_DATA': "'NO'",
        'MAKE_EPHEM': "'YES'", 'EPHEM_TYPE': "'ELEMENTS'", 'CENTER': "'@sun'",
        'REF_PLANE': "'ECLIPTIC'", 'REF_SYSTEM': "'ICRF'",
        'OUT_UNITS': "'AU-D'", 'CSV_FORMAT': "'YES'",
        'START_TIME': "'%s'" % cfg['start'], 'STOP_TIME': "'%s'" % cfg['stop'],
        'STEP_SIZE': "'%s'" % cfg['step'],
    })
    url = API + '?' + qs
    last = None
    for attempt in range(RETRIES):
        try:
            with urllib.request.urlopen(url, timeout=300) as r:
                return r.read().decode('utf-8', 'replace')
        except Exception as e:                       # noqa: BLE001 - retry anything
            last = e
            wait = SLEEP * (4 ** attempt)
            print('    retry %d/%d after %s (%.0f s)' % (attempt + 1, RETRIES, last, wait))
            time.sleep(wait)
    raise RuntimeError('horizons failed for %d: %s' % (num, last))


def parse_rows(text):
    """CSV table between $$SOE/$$EOE -> {column name: [values]}."""
    lines = text.splitlines()
    try:
        i0 = next(i for i, l in enumerate(lines) if l.strip().startswith('$$SOE'))
        i1 = next(i for i, l in enumerate(lines) if l.strip().startswith('$$EOE'))
    except StopIteration:
        raise RuntimeError('no $$SOE/$$EOE block:\n' + text[:400])
    hdr = None
    for l in reversed(lines[:i0]):
        if 'JDTDB' in l and 'EC' in l:
            hdr = [c.strip() for c in l.split(',')]
            break
    if hdr is None:
        raise RuntimeError('no column header found')
    cols = {k: [] for k in WANT}
    ix = {k: hdr.index(k) for k in WANT}
    for l in lines[i0 + 1:i1]:
        if not l.strip():
            continue
        p = [c.strip() for c in l.split(',')]
        if len(p) < len(hdr):
            continue
        for k in WANT:
            cols[k].append(float(p[ix[k]]))
    return cols


def check_grid(jd):
    """The returned epochs must be strictly increasing and evenly spaced: the
    page's interpolation assumes a regular grid, and Horizons' calendar stepping
    is what guarantees it."""
    if len(jd) < 4:
        raise RuntimeError('only %d epochs' % len(jd))
    for i in range(1, len(jd)):
        if jd[i] <= jd[i - 1]:
            raise RuntimeError('epoch %d (%r) not after %r' % (i, jd[i], jd[i - 1]))
    d = [round(jd[i] - jd[i - 1], 4) for i in range(1, len(jd))]
    if max(d) - min(d) > 0.01:
        raise RuntimeError('grid not even: spacing %r .. %r' % (min(d), max(d)))


def fetch_body(b, cfg, force=False):
    num = int(re.match(r'^(\d+)', b['name']).group(1))
    cache = os.path.join(BELT, cfg['cache'])
    path = os.path.join(cache, '%d.json' % num)
    if os.path.exists(path) and not force:
        with open(path, encoding='utf-8') as f:
            return json.load(f)
    cols = parse_rows(horizons_elements(num, cfg))
    check_grid(cols['JDTDB'])
    # The epoch grid is Horizons' own JDTDB (TDB), not the calendar midnight we
    # asked for: they differ by ~70 s, and propagating from a 70 s wrong epoch
    # would put a 17 km/s rock ~1,200 km off. Store what Horizons used.
    rec = {'num': num, 'name': b['name'].strip(), 'idx': b['idx'],
           'tier': cfg['label'],
           'epochs': cols['JDTDB'],
           'a': cols['A'], 'e': cols['EC'], 'i': cols['IN'],
           'node': cols['OM'], 'argp': cols['W'], 'n': cols['N'],
           'ma': cols['MA']}
    os.makedirs(cache, exist_ok=True)
    tmp = path + '.tmp'
    with open(tmp, 'w', encoding='utf-8') as f:
        json.dump(rec, f, separators=(',', ':'))
    os.replace(tmp, path)
    return rec


def finalize(cfg):
    """Merge the per-body caches into <out>.bin + <out>.json."""
    with open(FOCUS, encoding='utf-8') as f:
        focus = json.load(f)
    cache = os.path.join(BELT, cfg['cache'])
    out_bin = os.path.join(BELT, cfg['out'] + '.bin')
    out_json = os.path.join(BELT, cfg['out'] + '.json')
    rows, bodies, missing = [], [], []
    grid, n_ep = None, 0
    for b in focus['big']:
        num = int(re.match(r'^(\d+)', b['name']).group(1))
        path = os.path.join(cache, '%d.json' % num)
        if not os.path.exists(path):
            missing.append(b['name'])
            continue
        with open(path, encoding='utf-8') as f:
            rec = json.load(f)
        # every body must sit on the same epoch grid (Horizons' own JDTDB)
        if grid is None:
            grid = rec['epochs']
            n_ep = len(grid)
        elif len(rec['epochs']) != n_ep:
            raise RuntimeError('%s: %d epochs, grid has %d' %
                               (rec['name'], len(rec['epochs']), n_ep))
        for k, jd in enumerate(rec['epochs']):
            if abs(jd - grid[k]) > 1e-6:
                raise RuntimeError('%s: epoch %d is %r, grid says %r' %
                                   (rec['name'], k, jd, grid[k]))
        slot = len(bodies)
        bodies.append({'slot': slot, 'idx': b['idx'], 'num': num,
                       'name': b['name'].strip()})
        for k in range(n_ep):
            rows.append(struct.pack(
                '<7f', rec['a'][k], rec['e'][k], math.radians(rec['i'][k]),
                math.radians(rec['node'][k]), math.radians(rec['argp'][k]),
                math.radians(rec['ma'][k]) % (2 * math.pi),
                math.radians(rec['n'][k])))
    if missing:
        print('MISSING %d bodies (not baked yet): %s' %
              (len(missing), ', '.join(missing[:6]) + (' ...' if len(missing) > 6 else '')))
    if not bodies:
        raise RuntimeError('nothing to finalize')
    blob = b''.join(rows)
    tmp = out_bin + '.tmp'
    with open(tmp, 'wb') as f:
        f.write(blob)
    os.replace(tmp, out_bin)
    meta = {
        'tier': cfg['label'], 'step': cfg['step'],
        'start': cfg['start'], 'stop': cfg['stop'],
        'source': 'NASA/JPL Horizons API, geometric osculating elements',
        'frame': 'heliocentric ecliptic J2000 (ICRF), Sun centre, TDB',
        'interp': 'cubic Hermite on the epoch grid (neighbour tangents), '
                  'clamped (two-body, with the epoch n) outside',
        'epochs_jd': grid, 'n_epochs': n_ep, 'n_bodies': len(bodies),
        'stride': 7, 'fields': ['a_au', 'e', 'i_rad', 'node_rad', 'argp_rad',
                                'M_rad_at_epoch', 'n_rad_per_day'],
        'fetched_utc': dt.datetime.now(dt.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ'),
        'bodies': bodies,
    }
    tmp = out_json + '.tmp'
    with open(tmp, 'w', encoding='utf-8') as f:
        json.dump(meta, f, separators=(',', ':'))
    os.replace(tmp, out_json)
    print('wrote %s: %d bodies x %d epochs x 7 float32 = %.2f MB  (%s, JD %.1f .. %.1f)' %
          (os.path.basename(out_bin), len(bodies), n_ep, len(blob) / 1e6,
           cfg['label'], grid[0], grid[-1]))
    print('      %s' % os.path.basename(out_json))
    return len(missing)


def coverage(cfg):
    with open(FOCUS, encoding='utf-8') as f:
        focus = json.load(f)
    cache = os.path.join(BELT, cfg['cache'])
    have = 0
    for b in focus['big']:
        num = int(re.match(r'^(\d+)', b['name']).group(1))
        have += os.path.exists(os.path.join(cache, '%d.json' % num))
    return have, len(focus['big'])


def run_tier(name, cfg, a):
    with open(FOCUS, encoding='utf-8') as f:
        focus = json.load(f)
    todo = focus['big']
    print('=== tier %s: %s ===' % (name, cfg['label']))
    if not a.finalize_only:
        if a.limit:
            todo = todo[:a.limit]
        n = len(todo)
        t0 = time.time()
        for i, b in enumerate(todo):
            num = int(re.match(r'^(\d+)', b['name']).group(1))
            path = os.path.join(BELT, cfg['cache'], '%d.json' % num)
            if os.path.exists(path) and not a.force:
                print('[%3d/%3d] %-28s cached' % (i + 1, n, b['name'][:28]))
                continue
            t1 = time.time()
            try:
                rec = fetch_body(b, cfg, force=a.force)
            except Exception as e:                   # noqa: BLE001
                print('[%3d/%3d] %-28s FAILED: %s' % (i + 1, n, b['name'][:28], e))
                print('stopping; rerun to resume')
                break
            el = time.time() - t1
            eta = (n - i - 1) * max(el, a.sleep)
            print('[%3d/%3d] %-28s %d epochs  %.1fs  eta %.0f min' %
                  (i + 1, n, b['name'][:28], len(rec['a']), el, eta / 60.0), flush=True)
            time.sleep(a.sleep)
        print('fetch pass done in %.1f min' % ((time.time() - t0) / 60.0))
    return finalize(cfg)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--tier', choices=sorted(TIERS), default='coarse')
    ap.add_argument('--all', action='store_true', help='both tiers')
    ap.add_argument('--limit', type=int, default=0, help='only the N largest')
    ap.add_argument('--force', action='store_true', help='ignore the cache')
    ap.add_argument('--finalize-only', action='store_true')
    ap.add_argument('--sleep', type=float, default=SLEEP)
    ap.add_argument('--status', action='store_true', help='report cache coverage')
    a = ap.parse_args()

    names = sorted(TIERS) if a.all else [a.tier]
    if a.status:
        for nm in names:
            have, total = coverage(TIERS[nm])
            print('%-7s %-18s cache %d/%d bodies' % (nm, TIERS[nm]['label'], have, total))
        return 0
    missing = 0
    for nm in names:
        missing += run_tier(nm, TIERS[nm], a)
    return missing


if __name__ == '__main__':
    sys.exit(main())
