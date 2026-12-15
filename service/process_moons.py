"""Post-process the moon maps:
   * inpaint JPEG-black no-data holes in the USGS mosaics (Io, Europa, ...)
   * rebuild a full equirectangular surface for the bodies with no usable global
     map (the Uranian moons - Voyager saw only ~40% of each - and Proteus)
   Run with the moonpy venv python.
"""
import os, sys, glob
import numpy as np
from PIL import Image, ImageFilter

TEX = r"C:\Slate\space-earth\assets\textures\moons"
OUT = TEX

def load(fn):
    im = Image.open(fn).convert("RGB")
    return im, np.asarray(im).astype(np.float32) / 255.0

def inpaint(arr, thresh=0.035, iters=60):
    """Fill pixels darker than thresh in ALL channels by diffusing neighbours."""
    h, w, _ = arr.shape
    mask = (arr.max(axis=2) < thresh)
    if not mask.any():
        return arr, mask
    out = arr.copy()
    # seed holes with the global mean of valid pixels so the first passes converge fast
    valid = ~mask
    mean = out[valid].mean(axis=0) if valid.any() else np.array([0.3, 0.3, 0.3], np.float32)
    out[mask] = mean
    m = mask.astype(np.float32)[..., None]
    for _ in range(iters):
        # 4-neighbour box blur
        padded = np.pad(out, ((1, 1), (1, 1), (0, 0)), mode="edge")
        blurred = (padded[:-2, 1:-1] + padded[2:, 1:-1] +
                   padded[1:-1, :-2] + padded[1:-1, 2:]) * 0.25
        out = np.where(mask[..., None], blurred, out)
    # texture the filled region so it does not read as a flat patch
    rng = np.random.default_rng(7)
    std = float(out[valid].std()) if valid.any() else 0.05
    noise = rng.normal(0.0, std * 0.55, size=(h, w, 1)).astype(np.float32)
    out = np.where(mask[..., None], np.clip(out + noise, 0, 1), out)
    # soften the boundary a touch
    blurred = np.asarray(Image.fromarray((out * 255).astype(np.uint8))
                         .filter(ImageFilter.GaussianBlur(1.2))).astype(np.float32) / 255.0
    edge = mask & ~np.asarray(Image.fromarray((mask * 255).astype(np.uint8))
                              .filter(ImageFilter.MinFilter(3))).astype(bool)
    out = np.where(edge[..., None], blurred, out)
    return out, mask

def wrap_seam(arr, k=6):
    """Crossfade the last k columns into the first k so longitude 0/360 joins."""
    out = arr.copy()
    h, w, _ = arr.shape
    for i in range(k):
        t = (i + 1) / (k + 1)
        left = arr[:, i, :]
        right = arr[:, w - k + i, :]
        blend = left * (1 - t) + right * t
        out[:, i, :] = blend
        out[:, w - k + i, :] = right * (1 - t) + left * t
    return out

def fbm(w, h, octaves, seed):
    rng = np.random.default_rng(seed)
    acc = np.zeros((h, w), np.float32)
    amp, tot = 1.0, 0.0
    for o in range(octaves):
        gy = int(2 ** (o + 2)); gx = gy * 2
        grid = (rng.random((gy, gx)) * 255).astype(np.uint8)
        # tile 3x then crop the middle tile-resize -> horizontally periodic
        big = np.tile(grid, (3, 3))
        # resize so each of the 9 tiles fills (w,h); take the centre tile, whose
        # edges continue into its neighbours -> horizontally periodic
        im = Image.fromarray(big).resize((w * 3, h * 3), Image.Resampling.BICUBIC)
        layer = np.asarray(im, np.float32)[h:2 * h, w:2 * w] / 255.0
        acc += amp * layer
        tot += amp; amp *= 0.55
    acc /= tot
    return acc

def _blur(a, r):
    from PIL import ImageFilter
    im = Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8))
    return np.asarray(im.filter(ImageFilter.GaussianBlur(r)), dtype=np.float32) / 255.0


def make_moon_map(w, h, seed, craters=1400, tint=(0.6, 0.6, 0.61)):
    """Height-field surface with shaded relief, so it reads as terrain rather than
    a pattern: fBm base + crater bowls/rims from a size-frequency distribution +
    tectonic grooves, lit from one direction and modulated by albedo provinces."""
    prov = fbm(w, h, 3, seed + 11)          # large-scale albedo provinces
    H = fbm(w, h, 6, seed) * 0.35           # base relief
    alb = 0.45 + (prov - 0.5) * 0.55        # albedo (0..1-ish)
    rnd = np.random.default_rng(seed + 23)

    # tectonic grooves: narrow ridges and troughs in the height field
    for _ in range(150):
        y = int(rnd.random() * h)
        x0 = int(rnd.random() * w)
        ln = int(30 + rnd.random() * 300)
        ang = (rnd.random() - 0.5) * 0.8
        xx = np.arange(-ln // 2, ln // 2)
        gy = np.clip((y + xx * ang).astype(int), 0, h - 1)
        gx = (x0 + xx) % w
        H[gy, gx] += rnd.choice([-1, 1]) * (0.05 + rnd.random() * 0.06)

    # craters: bowl + raised rim, density follows the albedo provinces
    for _ in range(craters):
        r = 1.6 * (95.0 ** rnd.random())          # 1.6 .. ~150 px, size-frequency
        y = int((rnd.normal(h * 0.5, h * 0.3)) % h)
        x = int(rnd.random() * w)
        if rnd.random() > 0.30 + 0.70 * prov[y, x]:
            continue
        rx = max(1.4, r / max(np.cos((0.5 - y / h) * np.pi), 0.18))
        x0, x1 = int(x - 1.7 * rx), int(x + 1.7 * rx)
        y0, y1 = int(max(0, y - 1.7 * r)), int(min(h, y + 1.7 * r))
        if y1 - y0 < 3:
            continue
        gx = np.arange(x0, x1) % w
        gy = np.arange(y0, y1)
        d = np.sqrt(((gx[None, :] - x) / rx) ** 2 + ((gy[:, None] - y) / r) ** 2)
        depth = (0.05 + 0.10 * rnd.random()) * min(1.0, 3.0 / max(r, 1.0))
        bowl = np.where(d < 1.0, -depth * (1.0 - np.clip(d, 0, 1) ** 1.6), 0.0)
        rw = 0.10 + rnd.random() * 0.18
        rim = np.where((d >= 0.9) & (d < 0.9 + rw),
                       depth * (0.7 + 0.9 * rnd.random()) *
                       np.sin(np.clip((d - 0.9) / rw, 0, 1) * np.pi), 0.0)
        H[np.ix_(gy, gx)] += bowl + rim
        # ejecta brightening / floor darkening in the albedo
        if r > 6:
            alb[np.ix_(gy, gx)] += np.where(d < 0.9, -0.04 * rnd.random(),
                                            np.where(d < 1.5, 0.03 * rnd.random(), 0))

    # shaded relief: one sun direction, soft ambient
    gy, gx = np.gradient(H)
    nx, ny, nz = -gx * 6.0, -gy * 6.0, np.ones_like(H)
    n = np.sqrt(nx * nx + ny * ny + nz * nz)
    L = (-0.55, -0.45, 0.70)
    shade = np.clip((nx * L[0] + ny * L[1] + nz * L[2]) / n, 0, 1)
    tex = np.clip(alb * (0.45 + 0.75 * shade), 0, 1)
    tex = _blur(tex, 0.4)
    rgb = np.stack([tex * tint[0], tex * tint[1], tex * tint[2]], axis=2)
    rgb = np.clip(rgb + rnd.normal(0, 0.008, (h, w, 1)), 0, 1)
    return rgb


def save(arr, path):
    Image.fromarray((np.clip(arr, 0, 1) * 255).astype(np.uint8)).save(path, quality=92)
    print("wrote", os.path.basename(path), arr.shape[1], "x", arr.shape[0])

def main():
    usgs = ["phobos", "deimos", "io", "europa", "ganymede", "callisto",
            "mimas", "enceladus", "tethys", "dione", "rhea", "titan",
            "iapetus", "triton"]
    for k in usgs:
        fn = os.path.join(TEX, k + ".jpg")
        im, arr = load(fn)
        arr, mask = inpaint(arr)
        arr = wrap_seam(arr)
        save(arr, fn)
        print("  filled %.1f%% of %s" % (mask.mean() * 100, k))

    # Uranian moons: no usable equirect global map (Voyager covered ~40%), so a
    # full, seamless surface is generated at the real mean albedo/tint.
    uran = {
        "urania_ariel":   dict(seed=101, tint=(0.66, 0.66, 0.67), craters=700),
        "urania_umbriel": dict(seed=102, tint=(0.44, 0.44, 0.46), craters=900),
        "urania_titania": dict(seed=103, tint=(0.55, 0.55, 0.56), craters=800),
        "urania_oberon":  dict(seed=104, tint=(0.48, 0.48, 0.50), craters=850),
        "urania_miranda": dict(seed=105, tint=(0.60, 0.60, 0.61), craters=600),
        "proteus":        dict(seed=106, tint=(0.36, 0.36, 0.37), craters=700),
    }
    for k, cfg in uran.items():
        arr = make_moon_map(2048, 1024, **cfg)
        save(arr, os.path.join(TEX, k + ".jpg"))

if __name__ == "__main__":
    main()
