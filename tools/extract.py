#!/usr/bin/env python3
"""Slice space-earth/index.html into src/.

Nothing is retyped, reordered or reformatted: every file is a byte range of the
page, and tools/build.py concatenates them back into a byte-identical page.

Cut points are ANCHORED, not numbered - the page's own section banners for the
module starts, and the function/var line itself for the sub-cuts. Line numbers
drift the moment anyone edits the page; the banners do not.

  python tools/extract.py            # refuses if src/ exists
  python tools/extract.py --force    # overwrite (drops any hand edit to src/)
  python tools/extract.py --check    # list the cuts, write nothing
"""
import hashlib
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PAGE = os.path.join(ROOT, "index.html")
SRC = os.path.join(ROOT, "src")

# CSS partials: offsets from the first line inside <style>. Concatenation order IS
# the cascade order, so this list must stay sorted.
CSS_OFFSETS = [
    (0, "styles/00-tokens.css"),
    (10, "styles/01-sun-glare.css"),
    (19, "styles/02-dock.css"),
    (28, "styles/03-credits.css"),
    (44, "styles/04-ui-hidden.css"),
    (69, "styles/05-body-labels.css"),
    (82, "styles/06-body-lists.css"),
    (91, "styles/07-label-leader.css"),
    (96, "styles/08-live-readout.css"),
    (104, "styles/09-bodyinfo.css"),
    (108, "styles/10-camera-targets.css"),
    (121, "styles/11-scroll-columns.css"),
    (130, "styles/12-modal.css"),
    (183, "styles/13-clock.css"),
    (198, "styles/14-boot.css"),
    (209, "styles/15-mobile.css"),
    (247, "styles/16-mobile-credits.css"),
    (253, "styles/17-mobile-hud.css"),
    (261, "styles/18-mobile-clock.css"),
]

# JS modules in file order: (anchor, file). "banner:" cuts at the /* ==== opener
# above that banner text; "line:" cuts at that exact line.
JS_SECTIONS = [
    (None, "js/00-iife-open.js"),
    ("banner:1. MEASUREMENT CORE", "js/01-core-constants.js"),
    ("banner:2. WORLD (heliocentric", "js/02-world.js"),
    ("banner:2b. EPHEMERIS", "js/03-ephemeris.js"),
    ("line:  function applyPlanetQuat(mesh, name, jdTT) {", "js/03b-time-control.js"),
    ("banner:3. RENDERER", "js/04-renderer.js"),
    ("banner:4. TEXTURES (procedural", "js/05-textures-procedural.js"),
    ("line:  var TEX = 'assets/textures/';", "js/06-textures-maps.js"),
    ("banner:5. BODIES", "js/07-bodies.js"),
    ("line:  function limbAtmosphere(", "js/08-atmospheres.js"),
    ("line:  (function buildSaturnRings() {", "js/09-rings.js"),
    ("line:  function glareTexture(", "js/10-sun-glare.js"),
    ("banner:6. LIGHT", "js/11-light.js"),
    ("banner:7b. ORBIT PATHS", "js/12-orbit-paths.js"),
    ("banner:5c. SOLAR OCCLUSION", "js/13-solar-occlusion.js"),
    ("banner:7. STARS", "js/14-stars.js"),
    ("banner:8. CAMERA (floating origin)", "js/15-camera.js"),
    ("banner:9. EXPOSURE", "js/16-exposure.js"),
    ("banner:10. INPUT", "js/17-input.js"),
    ("banner:10b. FOCUS, LABELS, PICKING", "js/18-focus-picking.js"),
    ("banner:9b. LOCK-ON TRANSIT", "js/19-lockon.js"),
    ("banner:10c. ASTEROID BELT", "js/20-belt.js"),
    ("banner:10d. FREE FLIGHT", "js/25-flight.js"),
    ("banner:11. HUD + RULER", "js/26-hud-format.js"),
    ("line:  function scaleSunGlare() {", "js/27-hud-panels.js"),
    ("banner:12. LOOP", "js/28-loop.js"),
    ("banner:13. VERIFIABLE SURFACE", "js/29-probe.js"),
    ("banner:12b. SETTINGS MODAL", "js/30-settings.js"),
    ("line:  window.EARTH_1TO1 = {", "js/31-api.js"),
]


def main():
    if os.path.isdir(SRC) and "--force" not in sys.argv:
        sys.exit("src/ exists - pass --force to overwrite (this drops hand edits)")
    check = "--check" in sys.argv

    data = open(PAGE, "rb").read()
    lines = data.split(b"\n")
    n = len(lines) - 1                      # trailing newline => last element empty

    def seg(a, b):
        """1-based inclusive line range, newline-terminated."""
        assert 1 <= a <= b <= n, (a, b, n)
        return b"\n".join(lines[a - 1:b]) + b"\n"

    def find(kind, text):
        want = text.encode()
        for i, ln in enumerate(lines):
            if kind == "banner":
                if ln.strip().startswith(b"/* ====") and i + 1 < n \
                        and lines[i + 1].strip().startswith(want):
                    return i + 1            # 1-based line of the opener
            elif ln.rstrip().startswith(want):
                return i + 1
        sys.exit("anchor not found: %s:%s" % (kind, text))

    def line_of(offset):
        return data[:offset].count(b"\n") + 1

    # payload regions, found by byte markers rather than line numbers
    css_a = data.index(b"<style>\n") + len(b"<style>\n")
    css_b = data.index(b"</style>", css_a)
    three_a = data.index(b"<script>\n") + len(b"<script>\n")
    three_b = data.index(b"</script>", three_a)
    vsop_open = b'<script id="vsop-data" type="text/plain">\n'
    vsop_a = data.index(vsop_open) + len(vsop_open)
    vsop_b = data.index(b"</script>", vsop_a)
    stars_a = data.index(b'<script src="assets/stars/')
    app_a = data.index(b"<script>\n", three_b) + len(b"<script>\n")

    css_first = line_of(css_a)
    css_last = line_of(css_b) - 1
    app_first = line_of(app_a)
    app_last = line_of(data.index(b"</script>", app_a)) - 1

    def write(rel, blob):
        p = os.path.join(SRC, rel)
        if check:
            print("  %-34s %8d B" % (rel, len(blob)))
            return
        os.makedirs(os.path.dirname(p), exist_ok=True)
        with open(p, "wb") as fh:
            fh.write(blob)

    css_cuts = [(css_first + off, name) for off, name in CSS_OFFSETS]
    if css_cuts[0][0] != css_first:
        sys.exit("CSS offset table does not start at the region")
    css_blob = b""
    for i, (start, name) in enumerate(css_cuts):
        end = css_cuts[i + 1][0] - 1 if i + 1 < len(css_cuts) else css_last
        chunk = seg(start, end)
        css_blob += chunk
        write(name, chunk)
    assert css_blob == seg(css_first, css_last), "css chunks are not contiguous"

    starts = [app_first]
    for anchor, _ in JS_SECTIONS[1:]:
        kind, _, text = anchor.partition(":")
        starts.append(find(kind, text))
    js_blob = b""
    for i, (anchor, name) in enumerate(JS_SECTIONS):
        start = starts[i]
        end = starts[i + 1] - 1 if i + 1 < len(JS_SECTIONS) else app_last
        chunk = seg(start, end)
        js_blob += chunk
        write(name, chunk)
    assert js_blob == seg(app_first, app_last), "js chunks are not contiguous"

    three_a_l, three_b_l = line_of(three_a), line_of(three_b) - 1
    vsop_a_l, vsop_b_l = line_of(vsop_a), line_of(vsop_b) - 1
    stars_a_l = line_of(stars_a)
    write("vendor/three.min.js", seg(three_a_l, three_b_l))
    write("vendor/vsop87a.b64", seg(vsop_a_l, vsop_b_l))
    write("partials/stars-scripts.html", seg(stars_a_l, stars_a_l + 1))

    # template = the page with each payload region replaced by a marker
    marker = b"{{#%s}}\n"
    tpl = (seg(1, css_first - 1) + marker % b"STYLES"
           + seg(css_last + 1, three_a_l - 1) + marker % b"THREE"
           + seg(three_b_l + 1, vsop_a_l - 1) + marker % b"VSOP"
           + seg(vsop_b_l + 1, stars_a_l - 1) + marker % b"STARS"
           + seg(stars_a_l + 2, app_first - 1) + marker % b"APP"
           + seg(app_last + 1, n))
    write("index.html", tpl)

    if check:
        return

    # --force must leave EXACTLY the files this table names: a stale slice from an
    # earlier layout otherwise stays on disk and gets concatenated a second time.
    keep = set(n for _, n in CSS_OFFSETS) | set(n for _, n in JS_SECTIONS) | {
        "vendor/three.min.js", "vendor/vsop87a.b64", "partials/stars-scripts.html"}
    for sub in ("js", "styles", "vendor", "partials"):
        d = os.path.join(SRC, sub)
        for f in sorted(os.listdir(d)) if os.path.isdir(d) else []:
            rel = "%s/%s" % (sub, f)
            if rel not in keep and os.path.isfile(os.path.join(d, f)):
                os.unlink(os.path.join(d, f))
                print("removed stale src/%s" % rel)

    print("source page   %9d B  %s" % (len(data), hashlib.sha256(data).hexdigest()[:16]))
    print("css region    lines %d-%d  %d files" % (css_first, css_last, len(css_cuts)))
    print("app region    lines %d-%d  %d files" % (app_first, app_last, len(JS_SECTIONS)))


if __name__ == "__main__":
    main()
