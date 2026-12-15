#!/usr/bin/env python3
"""
Bake real asteroid shapes and surfaces for space-earth/assets/belt/.

Inputs (network, cached under --cache, default C:/scratch-cache):
  * DAMIT shape.obj + spin.txt per body   (https://damiit... see PROVENANCE below)
  * PDS SBN shape models for Ceres, Vesta, Kleopatra
  * USGS Dawn global mosaics for Ceres and Vesta

Outputs (committed assets):
  assets/belt/shapes/index.json        per-body manifest (tier, source, aspect, scale)
  assets/belt/shapes/NNNN.lo.bin|hi.bin  compact triangle meshes, volume-equivalent radius 1
  assets/belt/textures/vesta_8192.jpg  equirect mosaic, colour calibrated
  assets/belt/textures/ceres_8192.jpg

Mesh binary layout (little-endian):
  uint32 magic 0x4D534831 ('MSH1')
  uint32 n_verts, uint32 n_tris
  float32[3*n] vertices (x,y,z), spin axis = +Y, volume-equivalent radius = 1.0
  uint32[3*t] triangle indices

PROVENANCE (verified 2026-12-11):
  DAMIT model page      https://damit.cuni.cz/projects/damit/asteroid_models/view/<id>
  DAMIT files           .../generated_files/open/AsteroidModel/<id>/shape.obj
                        .../generated_files/open/AsteroidModel/<id>/spin.txt
  DAMIT licence         CC BY 4.0
  SBN catalogue         https://sbn.psi.edu/pds/shape-models/js/app.Data.js
  SBN files             https://sbn.psi.edu/pds/shape-models/files/<dir>/<file>.obj
  SBN licence           NASA PDS data, public domain
  USGS product pages    https://astrogeology.usgs.gov/search/map/dawn-space-probe
  USGS mosaics          https://asc-pds-services.s3.us-west-2.amazonaws.com/mosaic/<f>.tif
  USGS licence          US Government work, public domain

Usage (numpy + Pillow required):
  python tools/bake_belt_shapes.py            # everything, idempotent
  python tools/bake_belt_shapes.py --only shapes
  python tools/bake_belt_shapes.py --only maps
"""
import argparse, csv, io, json, math, os, re, sys, time, urllib.request
import concurrent.futures as cf

import numpy as np
from PIL import Image
Image.MAX_IMAGE_PIXELS = None

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)                        # .../space-earth
BELT = os.path.join(ROOT, "assets", "belt")
SHAPES = os.path.join(BELT, "shapes")
TEX = os.path.join(ROOT, "assets", "textures")
UA = {"User-Agent": "Mozilla/5.0 (asteroid-asset-builder)"}

DAMIT_BASE = "https://damit.cuni.cz/projects/damit"
SBN_BASE = "https://sbn.psi.edu/pds/shape-models"
S3 = "https://asc-pds-services.s3.us-west-2.amazonaws.com"

# PDS spacecraft / radar models that beat DAMIT for the same body
PDS = {
    1:   ("ceres/CERES_SPC181019_0128.ICQ.obj", "Dawn SPC SPC181019 0128 (ICQ)"),
    4:   ("vesta/Vesta-256V.obj",                "Dawn Vesta 256V"),
    216: ("RADAR/216kleopatra.tab.obj",          "Arecibo radar model (Shepard et al. 2018)"),
}
# Resolved global maps (only these two bodies qualify)
MAPS = {
    4: ("vesta", "Vesta_Dawn_FC_HAMO_Mosaic_Global_74ppd.tif",
        "NASA/JPL/USGS Dawn FC HAMO global mosaic, 74 ppd"),
    1: ("ceres", "Ceres_Dawn_FC_DLR_global_20ppd_Oct2015.tif",
        "NASA/JPL/DLR Dawn FC global mosaic, 20 ppd"),
}


def log(*a):
    print(*a, flush=True)


def get(url, timeout=120, tries=3):
    last = None
    for _ in range(tries):
        try:
            req = urllib.request.Request(url, headers=UA)
            return urllib.request.urlopen(req, timeout=timeout).read()
        except Exception as e:                     # noqa: BLE001
            last = e
            time.sleep(2)
    raise last


def cached(cache, name, url, timeout=300):
    p = os.path.join(cache, name)
    if os.path.exists(p) and os.path.getsize(p) > 0:
        return p
    os.makedirs(os.path.dirname(p), exist_ok=True)
    log("  GET", url)
    data = get(url, timeout=timeout, tries=2)
    with open(p, "wb") as f:
        f.write(data)
    return p


# ---------------------------------------------------------------- OBJ parsing
def load_obj(path):
    vs, fs = [], []
    with open(path, "r", errors="replace") as f:
        for line in f:
            if line.startswith("v "):
                p = line.split()
                vs.append((float(p[1]), float(p[2]), float(p[3])))
            elif line.startswith("f "):
                idx = [int(t.split("/")[0]) - 1 for t in line.split()[1:]]
                for i in range(1, len(idx) - 1):          # fan-triangulate
                    if idx[0] == idx[i] or idx[0] == idx[i + 1] or idx[i] == idx[i + 1]:
                        continue
                    fs.append((idx[0], idx[i], idx[i + 1]))
    return vs, fs


def mesh_stats(verts, faces):
    """volume, volume-equivalent radius, bbox size, aspect (sorted desc)."""
    v = verts
    a = v[faces[:, 0]]
    b = v[faces[:, 1]]
    c = v[faces[:, 2]]
    vol = np.einsum("ij,ij->i", a, np.cross(b, c)).sum() / 6.0
    vol = abs(float(vol))
    r_eq = (3.0 * vol / (4.0 * math.pi)) ** (1.0 / 3.0)
    ext = v.max(axis=0) - v.min(axis=0)
    aspect = np.sort(ext)[::-1]
    return vol, r_eq, ext, aspect


def cluster_decimate(verts, faces, target_tris):
    """Grid-cluster decimation that hits the triangle budget closely: the
    triangle count rises with the grid size, so walk the grid up and keep the
    finest result that stays at or under target."""
    if len(faces) <= target_tris:
        return verts, faces
    ext = verts.max(axis=0) - verts.min(axis=0)
    lo = verts.min(axis=0)
    best = None
    g = 6
    while g <= 260:
        cell = ext / float(g)
        cell[cell <= 0] = 1e-9
        key = np.floor((verts - lo) / cell).astype(np.int64)
        key = (key[:, 0] * (g + 2) + key[:, 1]) * (g + 2) + key[:, 2]
        uniq, inv = np.unique(key, return_inverse=True)
        nv = len(uniq)
        acc = np.zeros((nv, 3)); cnt = np.zeros(nv)
        np.add.at(acc, inv, verts); np.add.at(cnt, inv, 1.0)
        newv = acc / cnt[:, None]
        f = inv[faces]
        keep = (f[:, 0] != f[:, 1]) & (f[:, 1] != f[:, 2]) & (f[:, 0] != f[:, 2])
        f = f[keep]
        if len(f) == 0:
            g += 2
            continue
        srt = np.sort(f, axis=1)
        _, ui = np.unique(srt, axis=0, return_index=True)
        f = f[np.sort(ui)]
        if len(f) > target_tris:
            if best is not None:
                return best
            best = (newv, f)          # nothing finer available; return coarse
            return best
        best = (newv, f)
        g += 2 if g < 40 else 6
    return best if best is not None else (verts, faces)


def write_mesh(path, verts, faces):
    with open(path, "wb") as fh:
        fh.write(b"MSH1")
        fh.write(np.uint32(len(verts)).tobytes())
        fh.write(np.uint32(len(faces)).tobytes())
        fh.write(np.asarray(verts, dtype="<f4").tobytes())
        fh.write(np.asarray(faces, dtype="<u4").tobytes())


# ---------------------------------------------------------------- shape bake
def body_list():
    meta = json.load(open(os.path.join(BELT, "belt_focus.json"), encoding="utf8"))
    out = []
    for b in meta["big"]:
        num = int(re.match(r"^(\d+)", b["name"]).group(1))
        out.append(dict(num=num, name=b["name"].split(" (")[0], diam=b["diam"],
                        albedo=b["albedo"], rot=b["rot_per_h"], idx=b["idx"]))
    return out


def damit_selection(cache, bodies):
    """model id per body, from the scraped model index."""
    from_index = os.path.join(cache, "damit_models_index.csv")
    if not os.path.exists(from_index):
        sys.exit("missing %s -- run the index scrape first (see COVERAGE.md)" % from_index)
    rows = list(csv.DictReader(open(from_index, encoding="utf8")))
    bynum = {}
    for r in rows:
        m = re.match(r"^\((\d+)\)\s*(.*)$", r.get("lambda") or "")
        if not m:
            continue
        try:
            D = float(r["sD"])
        except (TypeError, ValueError):
            D = None
        try:
            P = float(r["YORP"])
        except (TypeError, ValueError):
            P = None
        bynum.setdefault(int(m.group(1)), []).append(
            dict(mid=int(r["model_id"]), D=D, P=P,
                 calib=(r.get("D") or "").startswith("1")))
    sel = {}
    for b in bodies:
        cand = bynum.get(b["num"], [])
        if not cand:
            continue
        cand.sort(key=lambda m: (0 if m["calib"] else 1,
                                 abs((m["D"] or 0) - b["diam"]), -m["mid"]))
        sel[b["num"]] = cand
    return sel


def bake_shapes(cache):
    os.makedirs(SHAPES, exist_ok=True)
    bodies = body_list()
    sel = damit_selection(cache, bodies)
    index = {}
    jobs = []
    for b in bodies:
        num = b["num"]
        if num in MAPS or num in PDS:
            kind, path, label = "pds", PDS[num][0], PDS[num][1]
            jobs.append((b, kind, path, label, None))
        elif num in sel:
            cand = sel[num]
            jobs.append((b, "damit", cand, "DAMIT convex model", cand[0]))
        else:
            index[str(num)] = dict(tier="C", shape=None, map=None,
                                   diam_km=b["diam"], albedo=b["albedo"], spin_h=b["rot"])
    log("  %d bodies with a published shape, %d procedural" %
        (len(jobs), sum(1 for v in index.values() if v["tier"] == "C")))

    def fetch_one(job):
        b, kind, path, label, m = job
        num = b["num"]
        last = None
        if kind == "damit":
            for cand in path:                        # path is the candidate list, best first
                mid = cand["mid"]
                try:
                    obj = cached(cache, "damit/%d.obj" % mid,
                                 "%s/generated_files/open/AsteroidModel/%d/shape.obj" % (DAMIT_BASE, mid))
                    spin = cached(cache, "damit/%d.spin.txt" % mid,
                                  "%s/generated_files/open/AsteroidModel/%d/spin.txt" % (DAMIT_BASE, mid))
                    verts, faces = load_obj(obj)
                    if not len(verts) or not len(faces):
                        continue
                    st = open(spin, encoding="utf8", errors="replace").read().split()
                    lam, bet, per = float(st[0]), float(st[1]), float(st[2])
                    path = mid
                    break
                except Exception as e:               # noqa: BLE001
                    last = e
            else:
                return num, dict(error="no model: %s" % last)
            src = dict(kind="damit", model_id=path, licence="CC BY 4.0",
                       url="%s/projects/damit/asteroid_models/view/%d" % ("https://damit.cuni.cz", path))
        else:
            try:
                obj = cached(cache, "pds/" + path.replace("/", "_"),
                             "%s/files/%s" % (SBN_BASE, path))
                verts, faces = load_obj(obj)
                lam = bet = per = None
                src = dict(kind="pds", file=path, licence="NASA PDS, public domain",
                           url="%s/files/%s" % (SBN_BASE, path))
            except Exception as e:                  # noqa: BLE001
                return num, dict(error=str(e))
        if not len(verts) or not len(faces):
            return num, dict(error="empty mesh")
        V = np.asarray(verts, dtype=np.float64)
        F = np.asarray(faces, dtype=np.int64)
        V -= (V.max(axis=0) + V.min(axis=0)) / 2.0   # centre on bbox
        vol, r_eq, ext, aspect = mesh_stats(V, F)
        if r_eq <= 0:
            return num, dict(error="degenerate volume")
        Vn = V / r_eq                                 # volume-equivalent radius 1
        # spin axis z -> +Y, proper rotation (x,y,z) -> (x,z,-y)
        Vn = Vn[:, [0, 2, 1]] * np.array([1.0, 1.0, -1.0])
        if np.einsum("ij,ij->i", Vn[F[:, 0]], np.cross(Vn[F[:, 1]], Vn[F[:, 2]])).sum() < 0:
            F = F[:, [0, 2, 1]]                       # outward winding
        n_src = len(F)
        lo_f = min(6000, n_src)
        Vlo, Flo = cluster_decimate(Vn, F, lo_f)
        m_ext = np.sort(Vlo.max(axis=0) - Vlo.min(axis=0))[::-1]
        rec = dict(tier="A" if num in MAPS else "B", source=src,
                   diam_km=b["diam"], albedo=b["albedo"], spin_h=b["rot"],
                   spin_lambda=lam, spin_beta=bet, spin_period_h=per,
                   tris_src=n_src,
                   src_D_km=round(2 * r_eq, 3),
                   src_aspect=[1.0, round(float(aspect[1] / aspect[0]), 6),
                               round(float(aspect[2] / aspect[0]), 6)],
                   scale_delta=round(float(b["diam"]) / (2 * r_eq), 6))
        # lo always, hi only when the source is dense and small enough
        write_mesh(os.path.join(SHAPES, "%04d.lo.bin" % num), Vlo, Flo)
        rec.update(lo=dict(file="shapes/%04d.lo.bin" % num,
                           verts=len(Vlo), tris=len(Flo)),
                   mesh_aspect=[1.0, round(float(m_ext[1] / m_ext[0]), 6),
                                round(float(m_ext[2] / m_ext[0]), 6)])
        if n_src > 8000:
            Vhi, Fhi = cluster_decimate(Vn, F, 30000)
            write_mesh(os.path.join(SHAPES, "%04d.hi.bin" % num), Vhi, Fhi)
            rec["hi"] = dict(file="shapes/%04d.hi.bin" % num,
                             verts=len(Vhi), tris=len(Fhi))
        return num, rec

    t0 = time.time()
    done = 0
    with cf.ThreadPoolExecutor(max_workers=6) as ex:
        for num, rec in ex.map(fetch_one, jobs):
            index[str(num)] = rec
            done += 1
            if rec.get("error"):
                log("  !! %d %s" % (num, rec["error"]))
            if done % 40 == 0:
                log("  shapes %d/%d  %.0fs" % (done, len(jobs), time.time() - t0))
    with open(os.path.join(SHAPES, "index.json"), "w", encoding="utf8") as f:
        json.dump(index, f, indent=0, sort_keys=True)
    ok = sum(1 for v in index.values() if "error" not in v and v.get("lo"))
    log("  wrote shapes/index.json: %d meshes, %d errors" %
        (ok, sum(1 for v in index.values() if v.get("error"))))


# ---------------------------------------------------------------- map bake
def bake_maps(cache, size=(4096, 2048)):
    os.makedirs(TEX, exist_ok=True)
    with open(os.path.join(SHAPES, "index.json"), encoding="utf8") as f:
        index = json.load(f)
    out = {}
    for num, (slug, fname, label) in MAPS.items():
        log("  map", slug, fname)
        p = cached(cache, "usgs/" + fname,
                   "%s/mosaic/%s" % (S3, fname.replace(" ", "%20")), timeout=1800)
        im = Image.open(p)
        log("   source %s %s" % (im.size, im.mode))
        if im.mode not in ("RGB",):
            im = im.convert("RGB")
        im = im.resize(size, Image.LANCZOS)
        dst = os.path.join(TEX, "%s_%d.jpg" % (slug, size[0]))
        im.save(dst, quality=92, optimize=True)
        # albedo calibration: mean linear luminance of the stored (sRGB) image
        a = np.asarray(im.resize((1024, 512), Image.BOX), dtype=np.float64) / 255.0
        lin = np.where(a <= 0.04045, a / 12.92, ((a + 0.055) / 1.055) ** 2.4)
        luma = 0.2126 * lin[:, :, 0] + 0.7152 * lin[:, :, 1] + 0.0722 * lin[:, :, 2]
        mean_l = float(luma.mean())
        pub = index[str(num)]["albedo"]
        scale = pub / mean_l
        out[num] = dict(texture="textures/" + slug + "_8192.jpg", map_src=label,
                        map_size=list(im.size), mean_linear_luma=round(mean_l, 6),
                        albedo_scale=round(scale, 6))
        index[str(num)].update(out[num])
        log("   mean linear luma %.4f -> scale %.3f for albedo %.4f" % (mean_l, scale, pub))
    with open(os.path.join(SHAPES, "index.json"), "w", encoding="utf8") as f:
        json.dump(index, f, indent=0, sort_keys=True)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--cache", default=r"C:\scratch-cache\belt")
    ap.add_argument("--only", choices=["shapes", "maps"], default=None)
    a = ap.parse_args()
    os.makedirs(a.cache, exist_ok=True)
    if a.only in (None, "shapes"):
        log("shapes:")
        bake_shapes(a.cache)
    if a.only in (None, "maps"):
        log("maps:")
        bake_maps(a.cache)


if __name__ == "__main__":
    main()
