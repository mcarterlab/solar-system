#!/usr/bin/env python3
"""Bake the main-belt asteroid catalogue from JPL SBDB into flat files.

One run, one fetch. Writes into assets/belt/:

    belt.bin        N records * 32 bytes, little-endian float32:
                    a(AU), e, i(rad), node(rad), argp(rad), M0(rad @ epoch),
                    diameter(km), geometric albedo
    belt_num.bin    N uint32: catalogue number, 0 if unnumbered
    belt_focus.json {epoch, n, big:[{idx,name,diam,albedo,rot_per_h,H}]}

Elements come from the SBDB query API (JPL/Caltech, public). Mean anomaly is
normalised to one common epoch so the viewer can propagate with a single
M = M0 + n*(jdTT - epoch), n = k / a^1.5 (rad/day).

Diameter: SBDB's stored value. For small bodies it is derived from absolute
magnitude H and an assumed albedo -- that provenance is reported per object in
belt_focus.json and in the page's HUD.
"""

import json
import math
import os
import struct
import sys
import urllib.parse
import urllib.request

EPOCH = 2461200.5                 # common epoch for every M0 (JD, TT)
K = 0.01720209895                 # Gaussian constant, rad/day at a = 1 AU
BAND = ('A', 2.06, 3.28)          # semi-major axis window, AU
DMIN = 1.0                        # km
FOCUS_MIN_KM = 100.0              # meshed, named, focusable
API = 'https://ssd-api.jpl.nasa.gov/sbdb_query.api'
FIELDS = 'full_name,a,e,i,om,w,ma,epoch,H,diameter,rot_per'
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'assets', 'belt')


def fetch():
    cdata = json.dumps({'AND': [
        'a|GE|%.2f' % BAND[1], 'a|LE|%.2f' % BAND[2], 'diameter|GE|%.1f' % DMIN]})
    qs = urllib.parse.urlencode({'fields': FIELDS, 'sb-kind': 'a',
                                 'sb-cdata': cdata, 'limit': '140000',
                                 'full-prec': 'true'})
    url = API + '?' + qs
    print('fetching', url[:120], '...')
    with urllib.request.urlopen(url, timeout=300) as r:
        return json.loads(r.read().decode('utf-8'))


def albedo_from_h(h, diam_km):
    """Geometric albedo implied by D = 1329/sqrt(p) * 10^(-H/5)."""
    if not h or not diam_km or diam_km <= 0:
        return 0.0
    try:
        p = (1329.0 / diam_km) ** 2 * 10 ** (-0.4 * h)
    except OverflowError:
        return 0.0
    return max(0.0, min(1.0, p))


def num_of(full_name):
    s = (full_name or '').strip()
    head = s.split()[0] if s else ''
    return int(head) if head.isdigit() else 0


def main():
    d = fetch()
    rows = d['data']
    print('rows', len(rows), 'of', d.get('count'))
    fields = d['fields']
    ix = {f: fields.index(f) for f in fields}

    os.makedirs(OUT, exist_ok=True)
    n = 0
    big = []
    with open(os.path.join(OUT, 'belt.bin'), 'wb') as fb, \
            open(os.path.join(OUT, 'belt_num.bin'), 'wb') as fn:
        for r in rows:
            try:
                a = float(r[ix['a']])
                e = float(r[ix['e']])
                inc = float(r[ix['i']])
                om = float(r[ix['om']])
                w = float(r[ix['w']])
                ma = float(r[ix['ma']])
                ep = float(r[ix['epoch']])
                dm = float(r[ix['diameter']])
            except (TypeError, ValueError):
                continue
            if a <= 0 or dm <= 0 or e < 0 or e >= 1:
                continue
            h = float(r[ix['H']]) if r[ix['H']] else None
            nut = K / a ** 1.5                       # rad/day
            m0 = (math.radians(ma) + nut * (EPOCH - ep)) % (2.0 * math.pi)
            alb = albedo_from_h(h, dm)
            fb.write(struct.pack('<8f', a, e, math.radians(inc),
                                 math.radians(om), math.radians(w), m0, dm, alb))
            fn.write(struct.pack('<I', num_of(r[ix['full_name']])))
            if dm >= FOCUS_MIN_KM:
                rot = float(r[ix['rot_per']]) if r[ix['rot_per']] else 0.0
                big.append({'idx': n, 'name': r[ix['full_name']].strip(),
                            'diam': dm, 'albedo': round(alb, 4),
                            'rot_per_h': rot,
                            'diam_source': 'measured' if dm >= 50 else 'H-derived'})
            n += 1

    meta = {'epoch': EPOCH, 'k': K, 'n': n,
            'band_au': [BAND[1], BAND[2]], 'dmin_km': DMIN,
            'source': 'NASA/JPL SBDB query API',
            'n_big': len(big), 'big': big}
    with open(os.path.join(OUT, 'belt_focus.json'), 'w', encoding='utf-8') as f:
        json.dump(meta, f, separators=(',', ':'))
    print('wrote %d records (%.1f MB) + %d focusable' %
          (n, n * 32 / 1e6, len(big)))


if __name__ == '__main__':
    sys.exit(main())
