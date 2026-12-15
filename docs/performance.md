# Performance and hardware envelope

Measured 2026-12-15, so a kiosk or licence buyer can be told a number instead of a
promise. Everything in "Measured" was sampled on the real page; the section marked
`Extrapolated` is arithmetic, not measurement, and is labelled as such.

## Method

- Chromium driven over CDP, page served from `127.0.0.1:8791`.
- `Emulation.setDeviceMetricsOverride` at each resolution, then a 3 s warm-up, then
  150–240 `requestAnimationFrame` intervals sampled. Inter-frame time: median and p95.
- Hardware: RTX 3090 24 GB, Windows 11, ANGLE / D3D11 backend, 240 Hz display.
- First reading at 4K was 16.6 ms; that included the resize and the first frames
  (texture re-upload, shader work). Steady state is 8.4 ms, confirmed on two
  consecutive runs. Use warm numbers or you will overstate the cost of 4K by 2x.

## Measured — frame cost (RTX 3090)

| Resolution | median | p95 | mean fps | note |
|---|---|---|---|---|
| 1920 x 1080 | 4.2 ms | 4.3 ms | 240 | at the display's 240 Hz cap — GPU cost is **at most** 4.2 ms |
| 2560 x 1440 | 4.2 ms | 4.3 ms | 240 | still capped |
| 3840 x 2160 | 8.4 ms | 12.6 ms | 96–98 | genuinely GPU-bound |

4x the pixels costs 2x the time, so roughly half the frame is fixed cost (belt,
shader set, scene graph) and half is fill. At 1080p there is at least 4x margin
against a 60 fps budget on this card.

## Measured — texture memory (decoded, before mipmaps)

The 8k originals sit at the root of `assets/textures/`; `4k/` and `2k/` are the
downsampled sets. Decoded size assuming rgba8, counted from the files on disk:

| Set | the eight scalable maps | with mipmaps (~+33%) |
|---|---|---|
| 8k | 832 MB (6 at 8192x4096, 2 at 4096x2048) | ~1,109 MB |
| 4k | 208 MB | ~277 MB |
| 2k | 52 MB | ~69 MB |

Those eight are the only maps `?tex=` swaps. Fixed extras that load regardless:
Ceres, Vesta, the Saturn ring alpha, Earth normal + roughness, Uranus, Neptune, Venus
(~120 MB), plus `textures/moons/` at 29 files / 226 MB if the moons are drawn. Worst
case with the 8k set and moons resident is therefore roughly **1.2 GB of textures**
before any framebuffer or geometry.

Selection is already built (`src/js/06-textures-maps.js`): `?tex=2k|4k|8k` pins a set,
persists it to `localStorage['earth.texset']`, HEAD-probes for which sets the copy
actually has, and falls back to the nearest available. No new asset work is needed
to serve a weak GPU — pin the set.

## Kiosk host recommendation

- **1080p panel, not 4K.** The 4K frame costs 2x and buys nothing at viewing distance
  on a 55" kiosk.
- **Discrete GPU at about a third of a 3090's fill rate**: a used GTX 1660 Super or
  RTX 2060 (6 GB) lands near 12 ms/frame, i.e. a comfortable 60 fps. That class is
  roughly $100–140 secondhand.
- **4 GB VRAM floor.** Below it, the 4k set (~430 MB) keeps you alive and the 8k set
  will thrash.
- **Pin `?tex=4k`** in the kiosk shortcut. First load writes it to localStorage, so a
  lucky query string is not required after that.
- Integrated GPU: pin `?tex=2k` and expect roughly 30 fps. Acceptable for an attract
  loop, not for close passes.

## Extrapolated — NOT measured

Scaled from the 3090 numbers by relative fill rate, at 1080p on the 8k set:

| GPU | estimated fps |
|---|---|
| GTX 1650 | ~40 |
| GTX 1050 Ti | ~28 |
| Intel UHD 770 iGPU | ~15 |

Treat these as a sizing rule, not a spec. If any of these cards is ever in hand, run
the reproduce steps below and replace the table with measurements.

## Reproduce

    python -m http.server 8791 --bind 127.0.0.1     # from the repo root
    # then, over CDP against a Chromium on that page:
    #   Emulation.setDeviceMetricsOverride {width, height, deviceScaleFactor:1}
    #   wait 3 s, sample 150–240 rAF intervals, take median/p95

## Design consequence

Every camera move in the planned kiosk mode is time-based, not frame-based, so a slow
host produces a smooth slow tour rather than a stutter. Frame pacing is what an attract
loop is judged on, and it is the one thing a buyer's hardware can quietly ruin.
