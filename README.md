# solar-system — Earth, 1:1

A single-page, true-scale solar-system engine: real ephemerides against JPL Horizons,
1 engine unit = 1 metre, one HTML file, no runtime dependencies and no network. Serve
the directory and open it.

    python -m http.server 8791
    # then http://127.0.0.1:8791/

(`file://` will not work - the page fetches textures and JSON.)

Live demo: **https://mcarterlab.github.io/solar-system/** — the same build, published
by CI from this repo, with the 4k texture set. Nothing to install.

`index.html` is the shipped artefact and is committed; it is BUILT, not hand-edited.
Edit `src/` and run the build - it writes `index.html` in place, atomically, and
reproduces the committed file byte for byte:

    python tools/build.py        # src/ -> index.html + dist/ephemeris.mjs
    python tools/check.py        # 8 gates: rebuild, fresh, shell, shell-links,
                                 # assets, balance, budget, ephem
    node tools/test_ephemeris.mjs   # ephemeris vs JPL Horizons, per-body ceilings
    node tools/smoke_browser.mjs    # boot the built page in headless Chromium (CDP)

The gates are not decoration: `check.py` fails if the committed `index.html` is not
what `src/` builds, if a source is newer than the artefact, if an `assets/...` path
the page fetches is missing, if the markup tags do not balance, if the payload
grows past its byte ceiling, or if the ephemeris leaves its Horizons ceilings.
`tools/extract.py` produced `src/` from the original single file and can re-slice
it after the page has been edited (cuts are anchored on the section banners, not
on line numbers).

The single-file property is deliberate and tested: three.js r160 and the compiled
VSOP87A ephemeris are inlined, and the only external references are the two local
star-catalogue scripts. The nine 8k planet maps are NOT in git (60 MB) - they ship
as the release asset `assets/textures/8k.zip`, restored by `tools/fetch_textures.py`.

## What is real

* Sizes and distances are 1 engine unit = 1 metre, from NASA/WGS84 constants;
  planetary positions come from a compiled VSOP87 ephemeris (1800-2200).
* The Sun is the only light source. Exposure, phase and the terminator follow
  from the geometry.
* Surface maps are 8K planet textures (Solar System Scope, CC BY 4.0) with
  measured albedo calibration; moons are real mosaics (see
  `assets/textures/CREDITS.md`).
* Weather is real NASA / EUMETSAT imagery in two layers:
  - **live** - geostationary satellites every ten minutes (see below);
  - **daily archive** - one MODIS/VIIRS frame per day for time-travel.

## The asteroid belt

`tools/bake_belt.py` pulls every main-belt object the JPL Small-Body Database
has with a measured or estimated diameter of 1 km or more inside 2.06-3.28 AU —
133,670 orbits - at full precision, and writes:

    assets/belt/belt.bin        133,670 x 32 bytes: a, e, i, node, argp, M0, D, albedo
    assets/belt/belt_num.bin    133,670 catalogue numbers
    assets/belt/belt_focus.json the 189 bodies >= 100 km: name, diameter, rotation

Mean anomaly is normalised to one epoch (JD 2461200.5), so every position is a
pure function of time: M = M0 + n(JDE - epoch), solved by Newton on the eccentric
anomaly and rotated through argp, inclination and node.

That path has no idea Jupiter exists, and it shows. Measured against JPL
Horizons, Ceres is 60 km off at that epoch, 26,888 km off seven months later,
433,331 km by 2028, 2,178,557 km by 2030 and 13,217,088 km by 2050.

### Two ephemeris paths, and the HUD says which is which

The 189 meshed bodies no longer run on it. `tools/bake_belt_osc.py` asks
Horizons for each body's own geometric osculating elements (Sun-centred,
ecliptic J2000) on two cadences and writes two tiers:

    assets/belt/belt_osc.bin        189 x 1628 x 7 float32   8.62 MB   90 d, 1800-2200
    assets/belt/belt_osc.json       epoch grid + body index + provenance
    assets/belt/belt_osc_fine.bin   189 x  977 x 7 float32   5.17 MB   15 d, 2006-2046
    assets/belt/belt_osc_fine.json
    assets/belt/osc_cache*/         raw per-body Horizons responses (resumable bake)

7 floats per body per epoch: a, e, i, node, argp, M, n. The page interpolates
the elements between the four bracketing epochs (cubic Hermite on the real epoch
times) and Kepler-solves once, so the real secular drift in mean anomaly comes
from the data instead of being invented by the solver. Mean anomaly is stored
wrapped to [0, 2pi): float32 cannot hold an unwrapped angle over 400 years - a
2.5e5 rad value quantises to ~0.02 rad, tens of thousands of km - so the page
unwraps it across the four nodes, where the neighbours pin the branch. Outside
a tier the nearest epoch's elements are propagated two-body with that epoch's
own n.

Both tiers are **lazy**: the default Earth view fetches neither. A tier loads
when a belt body is focused, or when the clock leaves the +/-2 yr window around
the SBDB epoch - which is the same event that makes the sprite field's own
two-body positions meaningless. The page prefers the fine tier wherever it
covers and falls back to the coarse one outside; until a tier is in, the meshed
bodies use the single-epoch path and the HUD says so instead of claiming
Horizons.

Why two tiers: the cadence sets the error and the error sets the size. Measured
worst case against Horizons vectors by `tools/verify_belt_osc.py`, which ports
the page's exact pipeline (float32 tables included) and samples at the worst lag
inside every bracket:

    tier     cadence  span          worst (Ceres/Pallas/Vesta)          size
    fine       15 d   2006-2046     151 / 202 / 132 km                  5.17 MB
    coarse     90 d   1800-2200     14,822 / 7,588 / 6,493 km           8.62 MB

The coarse tier's worst cases sit at the 1800/2200 edges and in the 1800s-2100s;
inside the fine tier's span the coarse tier is never used, so the error a viewer
actually sees is the fine tier's. Measured on that effective path:

    inside +/-2 yr      Ceres 98.5 km   Pallas 123.4 km   Vesta 102.9 km
    inside +/-20 yr     Ceres 138.8      Pallas 183.1      Vesta 139.8
    beyond +/-20 yr     Ceres 14,822 (2200-10-16, the table edge; 6,774 km is the
                        worst the clock can actually reach, 1847)
                        Pallas 7,588 (1861-12-22)   Vesta 6,493 (2127-05-12)
    two-body, for scale 13.2e6 km at 2050 and 43e6 km at 2100, unbounded

The coarse tier's raw worst inside +/-20 yr is 7,058 km (Vesta, 2033-03-25) -
but that date is inside the fine tier's span, so the page never uses the coarse
tier there and the effective error is 140 km. That is the whole reason the fine
tier exists: at 90 days alone the near-term worst case lands in 2027, and 2027
is where people look.

The 133,481 bodies below 100 km stay point sprites on the single-epoch two-body
path - baking 189 element sets is 189 requests, baking 133,481 is not - and the
clock says so: `belt: meshed 189 on JPL Horizons elements (15 d) · ±256 km in
±2 yr, ±10,000 km elsewhere`, with a second amber line past ±2 years from the
SBDB epoch: `belt sprites: two-body, 4.6 yr from the SBDB epoch — Jupiter
ignored, positions unreliable`. That window is generous: the sprites are already
26,888 km off at 2027-01 and 433,331 km at 2028, and they never recover, because
nothing in the model knows Jupiter exists.

Default-view cost of all this: nothing. Boot fetches 38.96 MB of page and
textures and zero bytes of element table; the eager version would have added
13.84 MB. Focusing a body near now pulls the fine tier (5.19 MB), and only a
clock outside 2006-2046 pulls the coarse one as well (8.64 MB).

### The 189 meshed bodies

They are real spheres at true radius, with their SBDB geometric albedo as the
material colour and their published rotation period as the spin. They are the
only clickable objects: click one, or fly to it, and it behaves like any other
body (focus, zoom to 1.006 x radius, HUD facts, a label inside 6 million km).
The per-body HUD row prints which ephemeris moved it.

Everything smaller is a point sprite, and its brightness is now *lit*, not
painted. Per rock: radiance = albedo x (AU/r_sun)^2, times the Lambert phase
function (a rock beyond the Sun faces it and is bright; one between you and the Sun is backlit and dark),
times the fraction of a pixel its disc actually covers. `G` cycles three
exposure gains, because the only non-physical number left is how much the
viewer's eye is adapted:

    lighting: true          gain 1        the raw photometry
    lighting: real          gain 5e6      default
    lighting: visible       gain 5e10     the labelled exaggeration

Measured with the layer on and off, from the default Earth view: 0 changed
pixels. From 2 million km off Ceres: 4 pixels (Ceres and its nearest
neighbours). Rotating that same view to the anti-solar side: 67 pixels - the
field has a lit half and a dark half, which is what phase does. In `visible`
the same view shows 5,180 pixels, i.e. the old "see everything" look.

The right-hand column lists the 18 largest asteroids by diameter, each a live
focus target: Ceres 939 km, Vesta 523, Pallas 513, Hygiea 407, and so on.

Flying: `WASD` translates the orbit centre, `R`/`F` climb and descend, `Shift`
multiplies speed by ten, and the mouse still orbits. Speed is 0.6 x the current
orbit distance per second and is printed in real units (km/s). Distance is real:
parked 2,000 km from Ceres with the clock running, Ceres moves away at 17.9 km/s.
`S` no longer does anything - the sun-facing shortcut is gone.

## The live weather layer

`tools/weather_live.py` composites GOES-East, GOES-West and Meteosat 0 into one
equirectangular cloud map and writes three files:

    assets/weather-live/live_rgb.jpg      white cloud deck, shaded by brightness
    assets/weather-live/live_alpha.png    cloud mask (alpha in the alpha channel)
    assets/weather-live/live.json         {"utc": ..., "sources": [...], "coverage": ...}

The page shows it as LIVE while it is under 45 minutes old, and falls back to the
daily archive (or the baked static cloud deck) when it is not. Nothing is
archived: each run overwrites the same three files, about 700 KB.

    python -m pip install -r tools/requirements.txt
    python tools/weather_live.py            # one frame
    python tools/weather_live.py --loop     # refresh every 10 minutes

No API keys. Sources are NASA GIBS (`wvs.earthdata.nasa.gov`) and EUMETSAT
EUMETView, both public and CORS-open.

### How the mask works

The satellite renderers give colour pictures, not cloud masks. The mask is the
difference between the live image and the planet's own cloud-free albedo
(`assets/textures/8k_earth_daymap.jpg`): a pixel much brighter than the ground
beneath it, and close to neutral white, is cloud. Each source is brightness
calibrated against that reference first, because the renderers disagree on
exposure. Overlaps are blended by viewing angle, so the limb of one disc is
taken from whichever neighbour sees that patch more squarely.

Coverage is what the satellites see: the Americas, the Atlantic, Europe, Africa
and the Indian Ocean. The poles and the west Pacific (no Himawari feed yet) are
outside every geostationary view, so those gaps are filled from the baked static
cloud deck rather than left as hard-edged holes - the fill is unobtrusive but it
is not live data.

### Keeping it running

Any scheduler works. On this machine both layers already have tasks, created by
`tools/install_weather_tasks.ps1` (re-runnable; it resolves the interpreter
itself):

    space-earth live weather   every 10 min   tools/weather_live.py
    space-earth bake weather   daily 06:20    tools/bake_weather.py 3

Both run under `pythonw.exe`, so no console window appears. Elsewhere:

    schtasks /create /tn "earth-live-weather" /sc minute /mo 10 ^
      /tr "C:\path\to\python.exe C:\path\to\earth\tools\weather_live.py"

On Linux/macOS a systemd timer or a cron entry on the same command, or just
leave `--loop` running.

## The daily archive (optional)

`tools/bake_weather.py` bakes one true-colour + two cloud-fraction frames per
day for a year (~200 MB) into a directory you choose, normally junctioned in
as `assets/weather/`. The page probes NASA for the newest real date and labels
simulated dates LIVE / REPLAY / FUTURE / NO RECORD rather than pretending a
frame is current.

The true-colour frame comes from whichever sensor has data that day - NOAA-20,
NOAA-21, Suomi-NPP, then MODIS Terra - because a single feed can stop
publishing: VIIRS on SNPP stopped after 2026-10-31 and silently froze the
archive there. The cloud fraction falls back from Terra to Aqua for the same
reason. A day whose mosaic is still being assembled comes back with whole black
columns, so any frame more than 10% black columns is refused and re-tried on the
next run, and the manifest records which sensor answered.

    python tools/bake_weather.py 365     # resumable, ~0.35 s/request
    python tools/bake_weather.py sync    # rebuild manifest.json from disk

Without either layer the page still makes itself useful: it asks NASA for the
newest day it has a true-colour composite for, fetches that one image (about
150 KB, CORS-open) and uses it as the cloud deck, labelled `weather LATEST ·
<date> · NASA daily composite · <sensor>`. Nothing is shipped, so the demo and
a fresh clone show real weather on the first load; time-travel still falls back
to the static cloud texture when there is no matching frame.

The same request runs when the archive itself has gone stale (newest frame more
than two days old), so a collection that stopped updating keeps showing current
weather instead of freezing on its last day. Sensors are tried in order —
NOAA-20, then NOAA-21, then SNPP, then Terra MODIS — because a single feed can
stop publishing (VIIRS on Suomi-NPP did), and one dead layer must not be the
reason the page shows no weather.

The fetched frame is treated exactly like a baked one: its alpha comes from the
MODIS Aqua cloud-fraction layer for the same day (falling back to luminance if
that layer has no data), and both edges of the map are cross-faded across the
antimeridian, so no vertical seam appears down the globe. A day whose mosaic is
still being assembled comes back with whole columns of black, so the page counts
dead columns and steps back a day rather than painting the wall — the label names
the day it actually used. Requests are bounded: a probe answers at most once
every six hours, and an offline copy gives up after three network errors rather
than walking the whole catalogue.

## Files

    index.html                 the shipped artefact - BUILT from src/, committed
    src/                       the authored source: index.html template,
                               19 CSS partials, 29 JS modules, vendored three.js
                               and the VSOP87A blob
    tools/build.py             assemble src/ -> index.html + dist/ephemeris.mjs
    tools/check.py             8 gates, each proven to fail on the real defect
    tools/extract.py           (re-)slice index.html into src/, anchored on banners
    tools/test_ephemeris.mjs   ephemeris vs JPL Horizons, per-body ceilings
    tools/bake_horizons.py     re-bake the Horizons golden set (rate-limited, cached)
    tools/bake_ceilings.mjs    derive the per-body ceilings from measured residuals
    tools/smoke_browser.mjs    boot the built page in headless Chromium over CDP
    tools/fetch_textures.py    restore the 8k set: from the release asset, or
                               --source straight from the texture pack
    assets/textures/           8K planet maps (2K/4K sets + moons tracked), credits
    assets/sky, assets/stars   Milky Way plate, HYG star catalogue
    tools/weather_live.py      live geostationary baker
    tools/bake_weather.py      daily archive baker
    tools/make_texsets.py      regenerate the 2K/4K texture sets
    tools/cloud_frac_lut.py    pin the MODIS cloud-fraction palette
    service/                   one-off asset fetchers (moon mosaics)

`assets/belt/osc_cache/` (raw JPL Horizons responses), `assets/weather*`,
`dist/` and `tools/horizons_cache/` are deliberately untracked: all four are
reproducible from the bakers in `tools/`.

## Licence

The code is licensed under the **GNU Affero General Public License v3.0 or later** — see
`LICENSE`. You may use, study, modify and redistribute it. If you run a modified version
as a network service, you must offer that version's source to the people using it.

If you need terms the AGPL does not give you — a closed-source product, or a hosted
service whose changes you would rather not publish — a commercial licence is available.
See `LICENSE-COMMERCIAL.md` for the terms and price tiers; for a quote (closed-source
product, hosted service, museum/education/kiosk deployment) contact
**mcarterlab@gmail.com**.

Third-party assets are not covered by that licence; they keep their own terms, listed in
full in `assets/textures/CREDITS.md`:

    planet, moon and cloud textures   Solar System Scope, CC BY 4.0 (attribution on the page)
    moon mosaics                      NASA / JPL / USGS
    star positions                    HYG database (AstroNexus), CC BY-SA 4.0
    Milky Way surface brightness      NASA/Goddard Deep Star Maps 2020, public domain

The Uranian moons and Proteus are proxy textures built from other bodies' maps. They are
stand-ins, not measurements of those bodies, and the page says so.
