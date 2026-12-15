#!/usr/bin/env python3
"""Fetch (or rebuild) the 8k texture set, which is NOT in git.

The nine 8k_* maps are 60 MB of the page's 130 MB asset tree and change about
once a year, so they ship as one release asset instead of bloating every clone.
A fresh clone renders from the tracked 2k/4k sets plus the moon mosaics; this
script restores the 8k option (?tex=8k) for local use.

  python tools/fetch_textures.py              # download, verify, extract
  python tools/fetch_textures.py --zip 8k.zip # use a local copy of the asset
  python tools/fetch_textures.py --make       # rebuild the zip from the working
                                              # tree and print its sha256 (for a
                                              # republish)

The zip is stored uncompressed (JPEG payload) with fixed timestamps, so a
rebuild from the same inputs is byte-identical - which is what makes the
recorded sha256 meaningful.
"""
import hashlib
import os
import sys
import urllib.request
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TEX = os.path.join(ROOT, "assets", "textures")
ZIP_NAME = "8k.zip"

# Publish target for the release asset. Update the tag here and the sha256 below
# together, in one commit, whenever the 8k set changes.
RELEASE_TAG = "space-earth-textures-v1"
RELEASE_URL = ("https://github.com/mcarterlab/solar-system/releases/download/"
               "%s/%s" % (RELEASE_TAG, ZIP_NAME))
SHA256 = "925895a08cf728a977cf03e418227d431a87d41ac4ad6d90c6761c4b36e6c8aa"
# Flip to True in the same commit that publishes the release asset, so a plain
# run does not chase a URL that is not live yet.
PUBLISHED = False

MEMBERS = [
    "8k_earth_clouds.jpg", "8k_earth_daymap.jpg", "8k_earth_nightmap.jpg",
    "8k_jupiter.jpg", "8k_mars.jpg", "8k_mercury.jpg", "8k_moon.jpg",
    "8k_saturn.jpg", "8k_saturn_ring_alpha.png",
]


def sha256_file(path):
    h = hashlib.sha256()
    with open(path, "rb") as fh:
        for chunk in iter(lambda: fh.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def make_zip(out):
    missing = [m for m in MEMBERS if not os.path.isfile(os.path.join(TEX, m))]
    if missing:
        sys.exit("cannot build the zip, missing: %s" % ", ".join(missing))
    with zipfile.ZipFile(out, "w", zipfile.ZIP_STORED) as z:
        for m in MEMBERS:
            info = zipfile.ZipInfo(m, date_time=(2026, 1, 1, 0, 0, 0))
            info.compress_type = zipfile.ZIP_STORED
            with open(os.path.join(TEX, m), "rb") as fh:
                z.writestr(info, fh.read())
    print("%s  %d B  sha256 %s" % (out, os.path.getsize(out), sha256_file(out)))
    print("members: %d" % len(MEMBERS))


def fetch(url, dest):
    print("GET %s" % url)
    with urllib.request.urlopen(url) as r, open(dest, "wb") as fh:
        while True:
            chunk = r.read(1 << 20)
            if not chunk:
                break
            fh.write(chunk)
    print("  %d B" % os.path.getsize(dest))


def main():
    if "--make" in sys.argv:
        out = sys.argv[sys.argv.index("--make") + 1] if len(sys.argv) > sys.argv.index("--make") + 1 \
            and not sys.argv[sys.argv.index("--make") + 1].startswith("-") \
            else os.path.join(ROOT, "release", ZIP_NAME)
        os.makedirs(os.path.dirname(out), exist_ok=True)
        return make_zip(out)

    local = None
    if "--zip" in sys.argv:
        local = os.path.abspath(sys.argv[sys.argv.index("--zip") + 1])

    have = [m for m in MEMBERS if os.path.isfile(os.path.join(TEX, m))]
    if len(have) == len(MEMBERS) and "--force" not in sys.argv:
        print("all %d maps already present in %s - nothing to do (--force to redo)"
              % (len(MEMBERS), os.path.relpath(TEX, ROOT)))
        return

    zip_path = local or os.path.join(ROOT, "release", ZIP_NAME)
    if local is None:
        if not PUBLISHED:
            sys.exit("the 8k asset is not published yet.\n"
                     "The zip is built and hashed (%s); publish release %s with\n"
                     "%s, then set PUBLISHED = True here.\n"
                     "Meanwhile: python tools/fetch_textures.py --zip <path-to-8k.zip>"
                     % (SHA256[:16], RELEASE_TAG, ZIP_NAME))
        os.makedirs(os.path.dirname(zip_path), exist_ok=True)
        fetch(RELEASE_URL, zip_path)

    got = sha256_file(zip_path)
    if got != SHA256:
        sys.exit("sha256 mismatch: %s\n  expected %s\n  got      %s" % (zip_path, SHA256, got))

    with zipfile.ZipFile(zip_path) as z:
        bad = [n for n in z.namelist() if os.path.basename(n) != n]
        if bad:
            sys.exit("zip contains paths, refusing: %s" % bad[:3])
        for name in z.namelist():
            with z.open(name) as src, open(os.path.join(TEX, name), "wb") as dst:
                dst.write(src.read())
    print("extracted %d maps into %s" % (len(z.namelist()), os.path.relpath(TEX, ROOT)))


if __name__ == "__main__":
    main()
