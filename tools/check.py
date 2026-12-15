#!/usr/bin/env python3
"""Gates for space-earth/index.html. Stdlib only. Prints what it measured;
exits non-zero on the first failure and names it. Every gate here has been
broken on purpose once, in the shape the real defect takes.

  python tools/check.py
"""
import glob
import gzip
import hashlib
import os
import re
import shutil
import subprocess
import sys
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PAGE = os.path.join(ROOT, "index.html")
SRC = os.path.join(ROOT, "src")

fails = []


def gate(name, ok, detail):
    print("  %-14s %-4s %s" % (name, "ok" if ok else "FAIL", detail))
    if not ok:
        fails.append(name)


def main():
    page = open(PAGE, "rb").read()

    # 1. rebuild: a clean build into a temp file reproduces the committed artefact
    with tempfile.TemporaryDirectory() as td:
        out = os.path.join(td, "index.html")
        r = subprocess.run([sys.executable, os.path.join(ROOT, "tools", "build.py"),
                            "--out", out], capture_output=True)
        if r.returncode != 0:
            gate("rebuild", False, "build failed: %s" % r.stderr.decode(errors="replace")[-300:])
        else:
            fresh = open(out, "rb").read()
            gate("rebuild", fresh == page,
                 "%d B, sha %s%s" % (len(page), hashlib.sha256(page).hexdigest()[:16],
                                     "" if fresh == page else " != rebuild %s"
                                     % hashlib.sha256(fresh).hexdigest()[:16]))

    # 2. fresh: the artefact is not older than any source it is built from
    srcs = glob.glob(os.path.join(SRC, "**", "*"), recursive=True)
    srcs = [p for p in srcs if os.path.isfile(p)]
    newest = max(srcs, key=os.path.getmtime) if srcs else None
    gate("fresh", newest is None or os.path.getmtime(PAGE) >= os.path.getmtime(newest),
         "%d source files, newest %s" % (len(srcs), os.path.basename(newest) if newest else "-"))

    # 3. no marker survived, and no absolute URL or webfont crept into the shell
    #    shell = everything except the three.js bundle and the app IIFE, i.e. head,
    #    styles, markup, the vsop blob and the two <script src> stars loaders.
    i_three = page.find(b"<script>\n")
    i_three_end = page.find(b"</script>", i_three) + len(b"</script>")
    i_app = page.find(b"<script>\n", i_three_end)
    if i_three < 0 or i_app < 0:
        gate("shell", False, "could not locate the three.js / app script boundaries")
    shell = page[:i_three] + page[i_three_end:i_app]
    markers = page.count(b"{{#")
    # Attribution links are the one place an absolute URL may live: an <a href>
    # is inert - it fetches nothing - so the page still renders with no network.
    # A mailto: is the same kind of inert link and is allowed there for the one
    # contact address. Every src, and every other URL in markup or CSS, stays
    # relative.
    i_cred = shell.find(b'<div id="credits"')
    i_cred_end = shell.find(b'<div id="err"', i_cred)
    has_cred = i_cred >= 0 and i_cred_end > i_cred
    credits = shell[i_cred:i_cred_end] if has_cred else b""
    rest = (shell[:i_cred] + shell[i_cred_end:]) if has_cred else shell
    urls = len(re.findall(rb"(?:https?:)?//[a-z0-9.-]+\.[a-z]{2,}", rest))
    cred_links = re.findall(rb'href="([^"]+)"', credits)
    cred_srcs = re.findall(rb'src="([^"]+)"', credits)
    bad_links = [l for l in cred_links
                 if not (l.startswith(b"https://") or l.startswith(b"mailto:"))]
    fonts = shell.count(b"@font-face") + shell.count(b"fonts.googleapis")
    gate("shell", markers == 0 and urls == 0 and fonts == 0 and not cred_srcs and not bad_links,
         "markers %d, absolute urls outside credits %d, webfonts %d, %d credits links %s"
         % (markers, urls, fonts, len(cred_links),
            "all https" if not (bad_links or cred_srcs)
            else "BAD %r" % (bad_links + cred_srcs)[:2]))

    # 4. every external reference in the shell resolves on disk, relative only
    refs = re.findall(rb'(?:src|href)="([^"]+)"', rest)
    bad = []
    for ref in refs:
        r = ref.decode()
        if r.startswith("#") or r.startswith("data:"):
            continue
        if "//" in r or ":" in r:
            bad.append(r)
            continue
        if not os.path.isfile(os.path.join(ROOT, r.split("?")[0].split("#")[0])):
            bad.append(r)
    gate("shell-links", bool(refs) and not bad,
         "%d refs, unresolvable %s" % (len(refs), bad[:3] or "none"))

    # 5. every assets/... path the app fetches exists (dirs and templates excluded).
    #    The two weather layers are OPTIONAL by design - the archive is a junction
    #    to D:, the live layer is regenerated every 10 minutes, and the page
    #    degrades to "weather: -" without either. They are counted, not required.
    paths = set(m.decode() for m in re.findall(rb"assets/[A-Za-z0-9_./-]+", page))
    OPTIONAL = ("assets/weather/", "assets/weather-live/")
    missing = []
    optional = []
    checked = 0
    for p in sorted(paths):
        if p.endswith("/"):
            continue
        full = os.path.join(ROOT, p)
        if os.path.isdir(full):
            continue
        if not os.path.isfile(full) and p.startswith(OPTIONAL):
            optional.append(p)
            continue
        checked += 1
        if not os.path.isfile(full):
            missing.append(p)
    gate("assets", not missing, "%d paths, %d optional (weather), missing %s"
         % (checked, len(optional), missing[:4] or "none"))

    # 6. markup tags balance - one stray close tag hoists every later section
    markup = page[page.find(b"</style>"):i_three]
    pairs = [(b"<div", b"</div>"), (b"<table", b"</table>"), (b"<dl", b"</dl>"),
             (b"<button", b"</button>"), (b"<section", b"</section>")]
    unbal = []
    for o, c in pairs:
        no, nc = markup.count(o), markup.count(c)
        if no != nc:
            unbal.append("%s %d/%d" % (o.decode(), no, nc))
    gate("balance", not unbal, ", ".join(unbal) or "div/table/dl/button/section balanced")

    # 7. budget, in numbers
    gz = len(gzip.compress(page, 9))
    gate("budget", len(page) <= 2000000 and gz <= 900000,
         "%d B raw / %d B gz (ceiling 2,000,000 / 900,000)" % (len(page), gz))

    # 8. the ephemeris against the JPL Horizons golden set, through the same
    #    source files the page ships (dist/ephemeris.mjs). Needs node; CI runs it
    #    as its own step too, so a missing node here is a skip, not a pass.
    node = shutil.which("node")
    dist = os.path.join(ROOT, "dist", "ephemeris.mjs")
    if not node:
        gate("ephem", True, "skipped - node not on PATH")
    elif not os.path.isfile(dist):
        gate("ephem", False, "dist/ephemeris.mjs missing - tools/build.py emits it")
    else:
        r = subprocess.run([node, os.path.join(ROOT, "tools", "test_ephemeris.mjs")],
                           capture_output=True, text=True, cwd=ROOT)
        lines = [l.strip() for l in r.stdout.splitlines() if l.strip()]
        gate("ephem", r.returncode == 0, lines[-1] if lines else "no output")

    if fails:
        sys.exit("\nFAILED: %s" % ", ".join(fails))
    print("\nall gates passed")


if __name__ == "__main__":
    main()
