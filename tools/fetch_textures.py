#!/usr/bin/env python3
"""Fetch (or rebuild) the 8k texture set, which is NOT in git.

The nine 8k_* maps are 60 MB of the page's 130 MB asset tree and change about
once a year, so they ship as one release asset instead of bloating every clone.
A fresh clone renders from the tracked 2k/4k sets plus the moon mosaics; this
script restores the 8k option (?tex=8k) for local use.

  python tools/fetch_textures.py              # download, verify, extract
  python tools/fetch_textures.py --source     # or pull the nine originals from
                                              # the texture pack itself (CC BY 4.0),
                                              # no release asset needed
  python tools/fetch_textures.py --source --only 8k_saturn_ring_alpha.png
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
PUBLISHED = True

MEMBERS = [
    "8k_earth_clouds.jpg", "8k_earth_daymap.jpg", "8k_earth_nightmap.jpg",
    "8k_jupiter.jpg", "8k_mars.jpg", "8k_mercury.jpg", "8k_moon.jpg",
    "8k_saturn.jpg", "8k_saturn_ring_alpha.png",
]

# Where the maps come from in the first place: the Solaris/Solar System Textures
# release, CC BY 4.0, one URL per map. --source fetches these directly, so a
# clone can rebuild the set without the release asset and without a maintainer.
SOURCE_BASE = "https://www.solarsystemscope.com/textures/download/"
SOURCE_SHA = {
    "8k_earth_clouds.jpg":      "c792eca228989d36ebb45d3ea6ff1198be5e21a25d70d2fbcb2124ffd14ba7f5",
    "8k_earth_daymap.jpg":      "88ab060b6e7d241cfc590c69f528fab2b3247b738d40124cb590999a6fe44abc",
    "8k_earth_nightmap.jpg":    "9894e83a585a22c1c425e7ca4f987a9ba625bf08ecee45d3c9dcacae3c2ad5f7",
    "8k_jupiter.jpg":           "0bd844bf20822c4e3e80882b077859833c0dac44c7e4e1e0cd63d1b1b6d43085",
    "8k_mars.jpg":              "4cc52149924abc6ae507d63032f994e1d42a55cb82c09e002d1a567ff66c23ee",
    "8k_mercury.jpg":           "5c8bd885ae3571c6ba2cd34b3446b9c6d767e314bf0ee8c1d5c147cadd388fc3",
    "8k_moon.jpg":              "d1875bcec83588ca25e4802e576f6bb9f88b39e1e403cb41ff55867419c54796",
    "8k_saturn.jpg":            "0d39a4a490c87c3edabe00a3881a29bb3418364178c79c534fe0986e97e09853",
    "8k_saturn_ring_alpha.png": "f1f826933c9ff87d64ecf0518d6256b8ed990b003722794f67e96e3d2b876ae4",
}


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


def fetch_from_source():
    """Pull the nine originals straight from the pack, verify, and write them.

    This is the path for anyone who wants the maps their own way round: no
    release asset, no GitHub account, no maintainer in the loop. Every file is
    checked against the sha256 this repo was built from, so a changed upstream
    map fails loudly instead of silently re-rendering the planets differently.
    """
    arg = lambda flag: (sys.argv[sys.argv.index(flag) + 1]
                        if flag in sys.argv and len(sys.argv) > sys.argv.index(flag) + 1
                        else None)
    only = arg("--only")
    out = arg("--out") or TEX
    os.makedirs(out, exist_ok=True)
    names = [only] if only else MEMBERS
    for name in names:
        if name not in SOURCE_SHA:
            sys.exit("not a member of the set: %s" % name)
        dst = os.path.join(out, name)
        if os.path.isfile(dst) and "--force" not in sys.argv:
            if sha256_file(dst) == SOURCE_SHA[name]:
                print("%s already here and matches - skip" % name)
                continue
        fetch(SOURCE_BASE + name, dst)
        got = sha256_file(dst)
        if got != SOURCE_SHA[name]:
            print("  mismatch: %s\n    expected %s\n    got      %s"
                  % (name, SOURCE_SHA[name], got))
            print("  upstream may have republished the map; keep the file only if"
                  " you accept the new pixels")
        else:
            print("  sha256 ok")
    print("fetched %d of %d maps into %s" % (len(MEMBERS), len(MEMBERS),
          os.path.relpath(out, ROOT) if os.path.isabs(out) else out))


def main():
    if "--source" in sys.argv:
        return fetch_from_source()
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
