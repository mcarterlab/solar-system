"""Build the Uranian moons (and Proteus) from real maps of similar bodies.

No equirectangular global map exists for these - Voyager 2 saw only their
southern hemispheres. Instead we take a real, correctly cratered surface from
a body of the same class, roll/shear it so the original geography is not
recognisable, blend in a second body, and grade it to the target moon's real
albedo. Marked as proxy textures in CREDITS.
"""
import os
import numpy as np
from PIL import Image

TEX = r"C:\Slate\space-earth\assets\textures\moons"
W, H = 2048, 1024


def load_gray(name):
    im = Image.open(os.path.join(TEX, name)).convert("L").resize((W, H), Image.Resampling.LANCZOS)
    return np.asarray(im, np.float32) / 255.0


def fbm(seed, octaves=4):
    rng = np.random.default_rng(seed)
    acc = np.zeros((H, W), np.float32)
    amp, tot = 1.0, 0.0
    for o in range(octaves):
        gy = 2 ** (o + 2); gx = gy * 2
        g = (np.random.default_rng(seed + o).random((gy, gx)) * 255).astype(np.uint8)
        im = Image.fromarray(np.tile(g, (3, 3))).resize((W * 3, H * 3), Image.Resampling.BICUBIC)
        layer = np.asarray(im, np.float32)[H:2 * H, W:2 * W] / 255.0
        acc += amp * layer
        tot += amp
        amp *= 0.55
    return acc / tot


def shear(a, amp):
    """Cylindrical shear: each row rolled by a smooth amount. Wrap-safe in x."""
    yy = np.arange(H)
    shift = (np.sin(2 * np.pi * yy / H) * amp).astype(int)
    out = np.empty_like(a)
    for y in range(H):
        out[y] = np.roll(a[y], shift[y])
    return out


def build(bases, seed, tint, gamma=1.0, contrast=0.9):
    rng = np.random.default_rng(seed)
    imgs = [load_gray(b) for b in bases]
    # normalise each to zero-mean / unit-std so neither dominates
    imgs = [(im - im.mean()) / (im.std() + 1e-6) for im in imgs]
    imgs = [shear(np.roll(im, int(rng.random() * W), axis=1), 30 + 60 * rng.random()) for im in imgs]
    if rng.random() < 0.5:
        imgs = [im[::-1] for im in imgs]
    # low-frequency mask hides where one body ends and the other starts
    mask = fbm(seed + 5, 3)
    mask = (mask - mask.min()) / (mask.max() - mask.min())
    out = imgs[0] * mask + imgs[1] * (1 - mask) if len(imgs) > 1 else imgs[0]
    # wreck the original large-scale geography a little more
    out = out * (0.85 + 0.3 * fbm(seed + 9, 2))
    # grade to a target mean/contrast
    out = (out - out.mean()) / (out.std() + 1e-6)
    out = 0.5 + out * 0.11 * contrast
    out = np.clip(out, 0, 1) ** gamma
    rgb = np.stack([out * tint[0], out * tint[1], out * tint[2]], axis=2)
    rgb = np.clip(rgb + rng.normal(0, 0.006, (H, W, 1)), 0, 1)
    # feather the 0/360 join so no stitch line shows
    k = 10
    for i in range(k):
        t = (i + 1) / (k + 1)
        lo, hi = rgb[:, i, :].copy(), rgb[:, W - k + i, :].copy()
        rgb[:, i, :] = lo * (1 - t) + hi * t
        rgb[:, W - k + i, :] = hi * (1 - t) + lo * t
    return rgb


if __name__ == "__main__":
    cfg = {
        "urania_ariel":   (["ganymede.jpg", "tethys.jpg"],   301, (0.95, 0.95, 0.98)),
        "urania_umbriel": (["callisto.jpg", "phobos.jpg"],   302, (0.72, 0.72, 0.74)),
        "urania_titania": (["rhea.jpg", "ganymede.jpg"],     303, (0.86, 0.86, 0.88)),
        "urania_oberon":  (["dione.jpg", "callisto.jpg"],    304, (0.80, 0.79, 0.80)),
        "urania_miranda": (["ganymede.jpg", "triton.jpg"],   305, (0.90, 0.90, 0.93)),
        "proteus":        (["callisto.jpg", "phobos.jpg"],   306, (0.62, 0.62, 0.62)),
    }
    for k, (bases, seed, tint) in cfg.items():
        arr = build(bases, seed, tint)
        Image.fromarray((arr * 255).astype(np.uint8)).save(os.path.join(TEX, k + ".jpg"), quality=92)
        print("wrote", k, "from", bases)
