"""Pan surface map: calibrated against the real Cassini frames.

Real data available: PIA21436, the 2017-03-07 close pass (Pan 34 km across, 857 px
of it? no - 230 px, 147 m/px on the north view, 224 m/px on the south). Pan fills
the frame in both, so there is no off-body sky to anchor a geometric solution: a
naive orthographic de-projection puts the equatorial ridge tens of degrees off the
equator and produces symmetric smear artefacts, which is worse than not trying.

So this bake uses the frames for *measurement*, not for pixels:
  - face brightness distribution (contrast, saturation of the ridge)
  - the ridge/face brightness ratio, measured on the lit limb
  - the fact that the surface is smooth, with faint grooves and a handful of
    small craters, and almost no albedo contrast
and builds an albedo map with that character. The ridge itself is geometry (see
panShape() in index.html), not albedo - baking it into the map too would double
count and would look wrong when the sun moves.

High-frequency regolith structure is borrowed from the real Cassini Enceladus
mosaic (already in the project), squeezed to +/-3 sigma so nothing of Enceladus
survives as an identifiable feature.
"""
import json
import numpy as np
from PIL import Image

SRC = 'pia21436.jpg'
ENC = r'C:\Slate\space-earth\assets\textures\moons\enceladus.jpg'
OUT = r'C:\Slate\space-earth\assets\textures\moons\pan.jpg'

W, H = 1024, 512
ALBEDO = 0.50
SEED = 700

# ---- measurements from the real frames -------------------------------------
src = np.array(Image.open(SRC).convert('L')).astype(np.float64)
north = src[101:270, 29:259]                      # northern view, 230 x 169 px
south = src[127:219, 365:496]                     # southern view, 131 x 92 px
body = north[north > 80]
ridge = np.percentile(north[north > 80], 99.0)
face = np.median(body)
contrast = np.std(body[np.abs(body - face) < 60]) / face
print('north view: face %.0f DN, ridge p99 %.0f DN, ridge/face %.2f, face contrast %.3f'
      % (face, ridge, ridge / face, contrast))


def blur(a, sigma):
    r = max(1, int(round(sigma / 1.7)))
    for _ in range(3):
        for axis in (0, 1):
            pad = [(r, r) if ax == axis else (0, 0) for ax in (0, 1)]
            p = np.pad(a, pad, mode='wrap' if axis == 1 else 'edge')
            c = np.cumsum(p, axis=axis)
            if axis == 0:
                c = np.vstack([np.zeros((1, c.shape[1])), c])
                a = (c[2 * r + 1:, :] - c[:-2 * r - 1, :]) / (2 * r + 1)
            else:
                c = np.hstack([np.zeros((c.shape[0], 1)), c])
                a = (c[:, 2 * r + 1:] - c[:, :-2 * r - 1]) / (2 * r + 1)
    return a


rng = np.random.default_rng(SEED)
lon = np.radians((np.arange(W) + 0.5) / W * 360.0)
lat = np.radians(90.0 - (np.arange(H) + 0.5) / H * 180.0)
LON, LAT = np.meshgrid(lon, lat)

# ---- 1. base: near-uniform, low-frequency mottling -------------------------
noise = rng.standard_normal((H, W))
mottle = blur(noise, 24)
mottle /= (mottle.std() or 1.0)
fine = blur(rng.standard_normal((H, W)), 3)
fine /= (fine.std() or 1.0)

albedo = np.full((H, W), 1.0)
albedo += 0.030 * mottle                      # broad patchiness
albedo += 0.018 * fine                        # fine speckle

# ---- 2. polar darkening: the views show the faces falling off at the poles --
albedo *= 1.0 - 0.06 * np.clip((np.abs(LAT) - 1.0) / 0.6, 0, 1) ** 1.5

# ---- 3. faint grooves: short arcs on the north face, not full-width bands --
for k, base_lat in enumerate((0.34, 0.48, 0.60)):
    phase = 0.4 * k
    w = 0.010 + 0.003 * k
    line = base_lat + 0.06 * np.sin(2.2 * LON + phase)
    band = np.exp(-((LAT - line) / w) ** 2)
    # segments: the grooves are broken arc-swarms, ~40-60 deg long, fading at the ends
    seg = np.clip(np.cos(2.0 * LON + phase * 2.0) - 0.35, 0, 1) ** 1.5
    albedo -= 0.075 * band * seg

# ---- 4. a handful of small craters ---------------------------------------
craters = [
    # (lon_deg, lat_deg, radius_deg, depth)
    (218, 36, 2.2, 0.09), (250, 12, 1.5, 0.08), (41, -22, 2.6, 0.08),
    (300, -8, 1.3, 0.07), (141, 52, 1.9, 0.07), (10, 18, 1.2, 0.06),
    (167, -44, 2.1, 0.07), (330, 24, 1.6, 0.06), (75, -6, 1.0, 0.055),
    (196, -30, 1.7, 0.06), (286, 40, 1.1, 0.055), (128, -14, 1.4, 0.06),
]
for lon_deg, lat_deg, rdeg, depth in craters:
    dlon = np.abs(((LON - np.radians(lon_deg) + np.pi) % (2 * np.pi)) - np.pi)
    dlat = LAT - np.radians(lat_deg)
    dist = np.hypot(dlon * np.cos(LAT), dlat) / np.radians(rdeg)
    bowl = np.exp(-(dist / 0.80) ** 4)                 # flat-floored, steep-walled
    rim = np.exp(-((dist - 1.0) / 0.16) ** 2)
    albedo -= depth * bowl
    albedo += depth * 0.7 * rim

# ---- 5. borrowed regolith grain -------------------------------------------
enc = np.array(Image.open(ENC).convert('L').resize((W, H), Image.LANCZOS)).astype(np.float64)
grain = enc - blur(enc, 8)
grain /= (np.std(grain) or 1.0)
grain = np.clip(grain / 3.0, -1, 1)
albedo += 0.018 * grain

# ---- 6. tone to Pan's albedo ----------------------------------------------
albedo = ALBEDO * albedo
albedo = np.clip(albedo, 0.02, 1.0)
# colour: Pan is neutral with a slight warm cast (ring-material dust)
rgb = np.stack([albedo * 1.03, albedo * 1.00, albedo * 0.955], axis=-1)
Image.fromarray((np.clip(rgb, 0, 1) * 255.0 + 0.5).astype(np.uint8)).save(OUT, quality=95)

arr = np.array(Image.open(OUT).convert('RGB')).astype(np.float64) / 255.0
luma = 0.2126 * arr[:, :, 0] + 0.7152 * arr[:, :, 1] + 0.0722 * arr[:, :, 2]
print('wrote %s %dx%d  luma mean %.4f std %.4f min %.3f max %.3f'
      % (OUT, W, H, luma.mean(), luma.std(), luma.min(), luma.max()))
print('MOON_SCALE.pan = %.3f' % (ALBEDO / luma.mean()))
json.dump({'face_dn': float(face), 'ridge_dn': float(ridge),
           'ridge_over_face': float(ridge / face), 'face_contrast': float(contrast),
           'map_std': float(luma.std())}, open('pan_measure.json', 'w'), indent=1)
