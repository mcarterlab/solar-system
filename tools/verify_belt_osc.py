#!/usr/bin/env python3
"""Check the page's belt ephemeris against JPL Horizons, numerically.

The page draws the 189 meshed asteroids from assets/belt/belt_osc.bin: a
Horizons geometric osculating element set at each yearly epoch, Catmull-Rom
interpolated between the four bracketing epochs, Kepler-solved once. This tool
ports that exact pipeline (float32 table included) to Python, asks Horizons for
the true heliocentric ecliptic state at the same instants, and reports the
distance between them in km.

    python tools/verify_belt_osc.py                 # full check + scan
    python tools/verify_belt_osc.py --quick         # the named years only
    python tools/verify_belt_osc.py --bodies 1,2,4

Writes assets/belt/osc_verify.json with every number it measured.

What it proves:
  * the four named years (2027, 2030, 2050, 2100) at Jan 1 and mid-year;
  * the whole table, every year 1800-2200, at the worst lag inside a bracket;
  * the two-body path it replaced, on the same dates, for scale;
  * what extrapolating past the ends of the table costs.
"""

import argparse
import json
import math
import os
import struct
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
BELT = os.path.normpath(os.path.join(HERE, '..', 'assets', 'belt'))
API = 'https://ssd.jpl.nasa.gov/api/horizons.api'
AU_KM = 149597870.7
AU_M = AU_KM * 1000.0
TAU = 2 * math.pi
SLEEP = 1.5

NAMES = {1: 'Ceres', 2: 'Pallas', 4: 'Vesta'}
NAMED_YEARS = (2027, 2030, 2050, 2100)


# ---------------------------------------------------------------- the page

class OscTable(object):
    """assets/belt/<name>.bin + .json, read exactly as the page reads them."""

    def __init__(self, name='belt_osc', path=BELT):
        with open(os.path.join(path, name + '.json'), encoding='utf-8') as f:
            meta = json.load(f)
        with open(os.path.join(path, name + '.bin'), 'rb') as f:
            raw = f.read()
        n = meta['n_bodies'] * meta['n_epochs'] * 7
        self.bin = struct.unpack('<%df' % n, raw[:n * 4])
        self.epochs = meta['epochs_jd']
        self.n_ep = meta['n_epochs']
        self.slot = {b['idx']: b['slot'] for b in meta['bodies']}
        self.by_num = {b['num']: b['idx'] for b in meta['bodies']}
        self.meta = meta
        self.name = name

    def node(self, slot, k):
        o = (slot * self.n_ep + k) * 7
        return self.bin[o:o + 7]

    def span(self, jd):
        E = self.epochs
        if jd <= E[0]:
            return 0, 0.0
        if jd >= E[-1]:
            return self.n_ep - 2, 1.0
        lo, hi = 0, self.n_ep - 1
        while hi - lo > 1:
            mid = (lo + hi) // 2
            if E[mid] <= jd:
                lo = mid
            else:
                hi = mid
        return lo, (jd - E[lo]) / (E[lo + 1] - E[lo])

    def pos(self, idx, jd):
        """Scene-frame metres, the same arithmetic the page runs."""
        slot = self.slot.get(idx)
        if slot is None:
            return None
        i1, u = self.span(jd)
        i2 = i1 + 1
        i0 = i1 - 1 if i1 > 0 else 0
        i3 = i2 + 1 if i2 < self.n_ep - 1 else self.n_ep - 1
        ks = (i0, i1, i2, i3)
        P = [list(self.node(slot, k)) for k in ks]
        T = [self.epochs[k] for k in ks]
        for k in (1, 2, 3):
            prev, cur = P[k - 1][5], P[k][5]
            while cur - prev > math.pi:
                cur -= TAU
            while cur - prev < -math.pi:
                cur += TAU
            P[k][5] = cur

        def her(f):
            """cubic Hermite with neighbour tangents, on the real epoch times"""
            p0, p1, p2, p3 = P[0][f], P[1][f], P[2][f], P[3][f]
            m1 = (p2 - p0) / (T[2] - T[0])
            m2 = (p3 - p1) / (T[3] - T[1])
            h = T[2] - T[1]
            u2, u3 = u * u, u * u * u
            return ((2 * u3 - 3 * u2 + 1) * p1 + (u3 - 2 * u2 + u) * h * m1 +
                    (-2 * u3 + 3 * u2) * p2 + (u3 - u2) * h * m2)
        a = her(0)
        e = her(1)
        inc = her(2)
        node = her(3)
        argw = her(4)
        M = her(5)
        if not a > 0 or not 0 <= e < 1:
            return None
        if jd < self.epochs[0]:
            M += self.node(slot, 0)[6] * (jd - self.epochs[0])
        elif jd > self.epochs[-1]:
            M += self.node(slot, self.n_ep - 1)[6] * (jd - self.epochs[-1])
        M %= TAU
        E = M
        for _ in range(8):
            E -= (E - e * math.sin(E) - M) / (1 - e * math.cos(E))
        xv = a * (math.cos(E) - e)
        yv = a * math.sqrt(max(1 - e * e, 0)) * math.sin(E)
        cw, sw = math.cos(argw), math.sin(argw)
        xp = xv * cw - yv * sw
        yp = xv * sw + yv * cw
        ci, si = math.cos(inc), math.sin(inc)
        cn, sn = math.cos(node), math.sin(node)
        X = xp * cn - yp * ci * sn
        Y = xp * sn + yp * ci * cn
        Z = yp * si
        return X * AU_M, Z * AU_M, -Y * AU_M


class TwoBody(object):
    """The path the page used before: one element set, epoch 2461200.5."""

    def __init__(self, path=BELT):
        with open(os.path.join(path, 'belt_focus.json'), encoding='utf-8') as f:
            self.meta = json.load(f)
        with open(os.path.join(path, 'belt.bin'), 'rb') as f:
            raw = f.read()
        self.n = len(raw) // 32
        self.bin = struct.unpack('<%df' % (self.n * 8), raw)
        self.epoch = self.meta['epoch']
        self.k = self.meta['k']

    def pos(self, idx, jd):
        o = idx * 8
        a, e, inc, node, argw, M0 = self.bin[o:o + 6]
        nut = self.k / (a * math.sqrt(a))
        M = (M0 + nut * (jd - self.epoch)) % TAU
        E = M
        for _ in range(6):
            E -= (E - e * math.sin(E) - M) / (1 - e * math.cos(E))
        xv = a * (math.cos(E) - e)
        yv = a * math.sqrt(max(1 - e * e, 0)) * math.sin(E)
        cw, sw = math.cos(argw), math.sin(argw)
        xp = xv * cw - yv * sw
        yp = xv * sw + yv * cw
        ci, si = math.cos(inc), math.sin(inc)
        cn, sn = math.cos(node), math.sin(node)
        X = xp * cn - yp * ci * sn
        Y = xp * sn + yp * ci * cn
        Z = yp * si
        return X * AU_M, Z * AU_M, -Y * AU_M


# ------------------------------------------------------------- horizons

def horizons_vectors(num, tlist=None, start=None, stop=None, step=None):
    """[(jd, x_km, y_km, z_km)] heliocentric ecliptic J2000, geometric."""
    q = {
        'format': 'text', 'COMMAND': "'%d;'" % num, 'OBJ_DATA': "'NO'",
        'MAKE_EPHEM': "'YES'", 'EPHEM_TYPE': "'VECTORS'", 'CENTER': "'@sun'",
        'REF_PLANE': "'ECLIPTIC'", 'REF_SYSTEM': "'ICRF'",
        'OUT_UNITS': "'KM-S'", 'CSV_FORMAT': "'YES'", 'VEC_TABLE': "'2'",
    }
    if tlist is not None:
        q['TLIST'] = "'" + ','.join('%.1f' % t for t in tlist) + "'"
        q['TLIST_TYPE'] = "'JD'"
    else:
        q['START_TIME'] = "'%s'" % start
        q['STOP_TIME'] = "'%s'" % stop
        q['STEP_SIZE'] = "'%s'" % step
    url = API + '?' + urllib.parse.urlencode(q)
    last = None
    for attempt in range(4):
        try:
            with urllib.request.urlopen(url, timeout=300) as r:
                text = r.read().decode('utf-8', 'replace')
            break
        except Exception as e:                        # noqa: BLE001
            last = e
            time.sleep(SLEEP * (3 ** attempt))
    else:
        raise RuntimeError('horizons vectors failed for %d: %s' % (num, last))
    lines = text.splitlines()
    i0 = next(i for i, l in enumerate(lines) if l.strip().startswith('$$SOE'))
    i1 = next(i for i, l in enumerate(lines) if l.strip().startswith('$$EOE'))
    out = []
    for l in lines[i0 + 1:i1]:
        p = [c.strip() for c in l.split(',')]
        if len(p) < 5:
            continue
        out.append((float(p[0]), float(p[2]), float(p[3]), float(p[4])))
    return out


def err_km(vec_m, hz):
    """Scene metres -> heliocentric ecliptic km, then the 3D distance."""
    x, y, z = vec_m
    px, py, pz = x / AU_M, -z / AU_M, y / AU_M
    return math.sqrt((px * AU_KM - hz[1]) ** 2 + (py * AU_KM - hz[2]) ** 2 +
                     (pz * AU_KM - hz[3]) ** 2)


def jd_of(year, month, day):
    import datetime as dt
    return dt.datetime(year, month, day, tzinfo=dt.timezone.utc).timestamp() / 86400.0 + 2440587.5


def jd_date(jd):
    """JD -> 'YYYY-MM-DD'. Deliberately not utcfromtimestamp: that raises
    OSError on Windows for pre-1970 dates, and this table starts in 1800."""
    import datetime as dt
    return (dt.datetime(2000, 1, 1, 12) + dt.timedelta(days=jd - 2451545.0)).strftime('%Y-%m-%d')


TIERS = {
    # name in TIERS order = preference order: the page picks the first tier whose
    # span covers the instant, so the fine one wins inside 2006-2046.
    'fine': {'file': 'belt_osc_fine', 'bound': 500,
             'scan_start': '2006-06-08', 'scan_stop': '2046-07-01', 'scan_step': '15 d'},
    'coarse': {'file': 'belt_osc', 'bound': 10000,
               'scan_start': '1800-02-15', 'scan_stop': '2201-01-01', 'scan_step': '90 d'},
}
SBDB_EPOCH = 2461200.5          # the sprite path's epoch: the +/-2 yr reference
TWO_YR_D = 2 * 365.25
TWENTY_YR_D = 20 * 365.25


def bucket(jd):
    d = abs(jd - SBDB_EPOCH)
    if d <= TWO_YR_D:
        return 'within_2yr'
    if d <= TWENTY_YR_D:
        return 'within_20yr'
    return 'beyond_20yr'


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--bodies', default='1,2,4')
    ap.add_argument('--quick', action='store_true')
    ap.add_argument('--out', default=os.path.join(BELT, 'osc_verify.json'))
    a = ap.parse_args()
    nums = [int(s) for s in a.bodies.split(',') if s.strip()]

    two = TwoBody()
    tabs = {}
    for key in TIERS:
        try:
            tabs[key] = OscTable(TIERS[key]['file'])
        except IOError as e:
            print('%s tier not baked yet (%s)' % (key, e))
    report = {'generated_utc': time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime()),
              'sbdb_epoch_jd': SBDB_EPOCH, 'tiers': {}, 'named_years': [],
              'two_body_scale': [], 'edges': []}
    for key, t in tabs.items():
        print('%-7s %-18s %d bodies x %d epochs, JD %.1f .. %.1f' %
              (key, t.meta['tier'], t.meta['n_bodies'], t.meta['n_epochs'],
               t.epochs[0], t.epochs[-1]))
        report['tiers'][key] = {'tier': t.meta['tier'], 'step': t.meta['step'],
                                'bodies': t.meta['n_bodies'], 'epochs': t.meta['n_epochs'],
                                'first_jd': t.epochs[0], 'last_jd': t.epochs[-1],
                                'bytes': os.path.getsize(os.path.join(BELT, t.name + '.bin')),
                                'scan': [], 'buckets': {}}

    # ---------------------------------------------------------------- named years
    print('\n-- named years (Jan 1 and Jul 1), page path vs Horizons --')
    print('%-8s %-11s %13s %13s %13s  %s' %
          ('body', 'date', 'fine km', 'coarse km', 'two-body km', 'page uses'))
    tlist = []
    for y in NAMED_YEARS:
        tlist += [jd_of(y, 1, 1), jd_of(y, 7, 1)]
    for num in nums:
        rows = horizons_vectors(num, tlist=tlist)
        for jd, x, y, z in rows:
            row = {'num': num, 'name': NAMES.get(num, str(num)), 'date': jd_date(jd), 'jd': jd}
            cells = []
            used = 'two-body'
            for key in ('fine', 'coarse'):
                t = tabs.get(key)
                if not t:
                    cells.append(None)
                    continue
                e = err_km(t.pos(t.by_num[num], jd), (jd, x, y, z))
                row[key + '_km'] = e
                cells.append(e)
                if used == 'two-body' and t.epochs[0] <= jd <= t.epochs[-1]:
                    used = key
            row['two_body_km'] = err_km(two.pos(tabs['fine'].by_num[num], jd), (jd, x, y, z))
            row['page_uses'] = used
            report['named_years'].append(row)
            print('%-8s %-11s %13s %13s %13.1f  %s' %
                  (NAMES.get(num, num), row['date'],
                   *['%13.1f' % c if c is not None else '%13s' % '-' for c in cells],
                   row['two_body_km'], used))
        time.sleep(SLEEP)

    if not a.quick:
        # ------------------------------------------------------------- worst lag
        print('\n-- worst lag inside a bracket (node + half a step), whole tier --')
        for key, t in tabs.items():
            cfg = TIERS[key]
            for num in nums:
                rows = horizons_vectors(num, start=cfg['scan_start'],
                                        stop=cfg['scan_stop'], step=cfg['scan_step'])
                time.sleep(SLEEP)
                idx = t.by_num[num]
                buckets = {}
                worst = (0.0, None)
                for jd, x, y, z in rows:
                    e = err_km(t.pos(idx, jd), (jd, x, y, z))
                    b = bucket(jd)
                    if e > buckets.get(b, (0.0, None))[0]:
                        buckets[b] = (e, jd)
                    if e > worst[0]:
                        worst = (e, jd)
                print('%-7s %-8s %5d samples  worst %9.1f km at %s   ' %
                      (key, NAMES.get(num, num), len(rows), worst[0], jd_date(worst[1])),
                      ' '.join('%s %.0f' % (b, v[0]) for b, v in sorted(buckets.items())))
                report['tiers'][key]['scan'].append({
                    'num': num, 'name': NAMES.get(num, str(num)), 'samples': len(rows),
                    'worst_km': worst[0], 'worst_jd': worst[1], 'worst_date': jd_date(worst[1]),
                    'buckets': {b: {'km': v[0], 'jd': v[1], 'date': jd_date(v[1])}
                                for b, v in buckets.items()}})
                for b, v in buckets.items():
                    cur = report['tiers'][key]['buckets'].get(b)
                    if not cur or v[0] > cur['km']:
                        report['tiers'][key]['buckets'][b] = {
                            'km': v[0], 'jd': v[1], 'date': jd_date(v[1]),
                            'num': num, 'name': NAMES.get(num, str(num))}

        # ------------------------------------------------- effective page path
        # The page uses the fine tier wherever it covers and the coarse one
        # outside; this is the error a viewer actually sees, sampled at the
        # worst lag of the tier that is in charge at that instant.
        print('\n-- effective path (fine where it covers, coarse outside) --')
        fine = tabs.get('fine')
        coarse = tabs.get('coarse')
        clock_lo, clock_hi = jd_of(1800, 1, 1), jd_of(2200, 1, 1)
        report['effective'] = []
        for num in nums:
            rows = horizons_vectors(num, start=TIERS['coarse']['scan_start'],
                                    stop=TIERS['coarse']['scan_stop'],
                                    step=TIERS['coarse']['scan_step'])
            time.sleep(SLEEP)
            worst, w_jd, w_tier = 0.0, None, None
            clk, c_jd = 0.0, None
            buckets = {}
            for jd, x, y, z in rows:
                if fine and fine.epochs[0] <= jd <= fine.epochs[-1]:
                    t, key = fine, 'fine'
                else:
                    t, key = coarse, 'coarse'
                e = err_km(t.pos(t.by_num[num], jd), (jd, x, y, z))
                b = bucket(jd)
                if e > buckets.get(b, (0.0, None, None))[0]:
                    buckets[b] = (e, jd, key)
                if e > worst:
                    worst, w_jd, w_tier = e, jd, key
                if clock_lo <= jd <= clock_hi and e > clk:
                    clk, c_jd = e, jd
            print('%-8s %5d samples  worst %9.1f km at %s (%s)   in-clock-range worst '
                  '%9.1f km at %s' %
                  (NAMES.get(num, num), len(rows), worst, jd_date(w_jd), w_tier, clk,
                   jd_date(c_jd)))
            for b, v in sorted(buckets.items()):
                print('           %-12s %9.1f km at %s (%s)' % (b, v[0], jd_date(v[1]), v[2]))
            report['effective'].append({
                'num': num, 'name': NAMES.get(num, str(num)),
                'worst_km': worst, 'worst_jd': w_jd, 'worst_date': jd_date(w_jd),
                'worst_tier': w_tier,
                'clock_range_worst_km': clk, 'clock_range_worst_jd': c_jd,
                'clock_range_worst_date': jd_date(c_jd),
                'buckets': {b: {'km': v[0], 'jd': v[1], 'date': jd_date(v[1]), 'tier': v[2]}
                            for b, v in buckets.items()}})

        # ------------------------------------------------------- two-body scale
        print('\n-- the two-body path this replaced (Ceres) --')
        tlist = [two.epoch] + [jd_of(y, m, 1) for y, m in
                               ((2027, 1), (2028, 1), (2030, 1), (2050, 1))]
        rows = horizons_vectors(1, tlist=tlist)
        for jd, x, y, z in rows:
            e = err_km(two.pos(tabs['fine'].by_num[1], jd), (jd, x, y, z))
            report['two_body_scale'].append({'date': jd_date(jd), 'jd': jd, 'km': e})
            print('   %s  %14.1f km' % (jd_date(jd), e))
        time.sleep(SLEEP)

        # --------------------------------------------------------------- edges
        print('\n-- outside every tier: elements frozen at the nearest epoch --')
        for label, jd in (('1795-01-01', jd_of(1795, 1, 1)), ('2205-01-01', jd_of(2205, 1, 1))):
            rows = horizons_vectors(1, tlist=[jd])
            e = err_km(tabs['coarse'].pos(tabs['coarse'].by_num[1], rows[0][0]), rows[0])
            report['edges'].append({'date': label, 'km': e})
            print('   %s  %14.1f km' % (label, e))

    with open(a.out, 'w', encoding='utf-8') as f:
        json.dump(report, f, indent=1)
    print('\nwrote %s' % a.out)
    # the page's promise: <=500 km inside +/-2 yr, <=10,000 km anywhere the clock
    # can reach (1800-01-01 .. 2200-01-01), measured on the path the page uses
    ok = True
    for row in report.get('effective', []):
        if row['clock_range_worst_km'] > 10000:
            ok = False
            print('OVER 10,000 km in the clock range: %s %.0f km at %s' %
                  (row['name'], row['clock_range_worst_km'], row['clock_range_worst_date']))
        b = row['buckets'].get('within_2yr')
        if b and b['km'] > 500:
            ok = False
            print('OVER 500 km inside +/-2 yr: %s %.0f km at %s' %
                  (row['name'], b['km'], b['date']))
    print('VERDICT: %s the +/-2 yr 500 km and in-clock-range 10,000 km bounds '
          '(effective page path)' % ('within' if ok else 'OUTSIDE'))
    return 0 if ok else 1


if __name__ == '__main__':
    sys.exit(main())
