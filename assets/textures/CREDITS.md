# Texture credits and provenance

All maps in this folder are **equirectangular (2:1, longitude × latitude)** and drop
straight onto the unit sphere's UVs. They are loaded at runtime by `index.html`
(`img()` in section 4) and are not embedded in the HTML.

This file covers every binary asset the page loads: planet and moon maps in
`textures/`, the Milky Way plate in `../sky/`, and the star catalogue in
`../stars/`. Anything added later belongs here too — a live weather layer, for
instance, is recorded at the bottom.

## What has to be visible on the page

CC BY 4.0 requires attribution a visitor can actually see, so a footer credit
block is mandatory for any public deployment — this README alone is not enough.
Minimum text:

    Planet, moon and cloud textures © Solar System Scope
    (https://www.solarsystemscope.com/textures/), CC BY 4.0.
    Moon mosaics: NASA / JPL / USGS. Star positions: HYG database
    (AstroNexus), CC BY-SA 4.0. Milky Way: NASA/Goddard Deep Star
    Maps 2020 (public domain).

The HYG catalogue is **CC BY-SA 4.0**, not merely BY: redistributing
`../stars/hyg_v41_starfield.js` (or a derivative of that data) carries the
share-alike term. The page code stays under its own licence; the compiled star
data does not.

## Source: Solar System Scope (CC BY 4.0)

https://www.solarsystemscope.com/textures/

The planet, moon, sun and cloud maps are the "Solar System Scope" texture pack,
licensed **Creative Commons Attribution 4.0 International (CC BY 4.0)**.
They are themselves derived from NASA / JPL / USGS imagery. Attribution is
required in any public or commercial deployment.

| File | Body | Notes |
|------|------|-------|
| `8k_earth_daymap.jpg` | Earth | 8192×4096 true-colour surface |
| `8k_earth_nightmap.jpg` | Earth | 8192×4096 city lights (emissive) |
| `8k_earth_clouds.jpg` | Earth | 8192×4096 cloud deck, used as colour + alpha shell |
| `earth_normal_map.png` | Earth | 2048×1024 relief normal map |
| `earth_roughness_map.png` | Earth | 2048×1024, derived: inverted SSS specular map with the ocean remapped from mirror (0.0) to glossy (0.20) so the sun glint is a soft ocean patch, not a point |
| `8k_mercury.jpg` | Mercury | 8192×4096 |
| `2k_venus_atmosphere.jpg` | Venus | 2048×1024 visible cloud deck (surface is radar-only, not visible light) |
| `8k_moon.jpg` | Moon | 8192×4096 |
| `8k_mars.jpg` | Mars | 8192×4096 |
| `8k_jupiter.jpg` | Jupiter | 4096×2048 |
| `8k_saturn.jpg` | Saturn | 4096×2048 |
| `8k_saturn_ring_alpha.png` | Saturn rings | 8192×500 radial strip (RGBA); u = radius, v = unused |
| `2k_uranus.jpg` | Uranus | 2048×1024 |
| `2k_neptune.jpg` | Neptune | 2048×1024 |

Required attribution text:

> Planet textures © Solar System Scope (https://www.solarsystemscope.com/textures/),
> CC BY 4.0.

## The 8k set ships as a release asset, not in git

The nine `8k_*` maps at the root of this folder are 60 MB and change about once a
year, so they are **not tracked**. A fresh clone renders from the tracked `2k/` and
`4k/` sets plus the moon mosaics; the `?tex=8k` option needs the asset:

    assets/textures/8k.zip      62,036,747 B
    sha256  925895a08cf728a977cf03e418227d431a87d41ac4ad6d90c6761c4b36e6c8aa

    python tools/fetch_textures.py           # download + verify + extract
    python tools/fetch_textures.py --make    # rebuild the zip, print its sha256

Or skip the release asset entirely and pull the nine originals from the pack
itself, which is where they came from — one URL per map, each verified against
the sha256 this repo was built with (per-file values in `tools/fetch_textures.py`):

    python tools/fetch_textures.py --source
    python tools/fetch_textures.py --source --only 8k_saturn_ring_alpha.png

    https://www.solarsystemscope.com/textures/download/8k_earth_daymap.jpg
    https://www.solarsystemscope.com/textures/download/8k_earth_nightmap.jpg
    https://www.solarsystemscope.com/textures/download/8k_earth_clouds.jpg
    https://www.solarsystemscope.com/textures/download/8k_mercury.jpg
    https://www.solarsystemscope.com/textures/download/8k_moon.jpg
    https://www.solarsystemscope.com/textures/download/8k_mars.jpg
    https://www.solarsystemscope.com/textures/download/8k_jupiter.jpg
    https://www.solarsystemscope.com/textures/download/8k_saturn.jpg
    https://www.solarsystemscope.com/textures/download/8k_saturn_ring_alpha.png

Either way the page never offers a set the copy does not have: each of 2k/4k/8k
is probed once at boot with a HEAD request, a missing set is disabled in the
picker ("textures: 8K — not installed"), and the page falls back to the nearest
set it does have instead of rendering untextured planets. That is why the public
demo reads 4K on a desktop even though its default would be 8K.

The zip is stored uncompressed with fixed timestamps, so a rebuild from the same
inputs is byte-identical, and `fetch_textures.py` refuses to extract anything whose
sha256 does not match the value above. Publishing it as the GitHub release asset
`space-earth-textures-v1` is the one manual step; flip `PUBLISHED = True` in the
script in the same commit that publishes it.

These nine files are still present in this repository's **history** — removing them
from history is a follow-up (a rewrite, deliberately not done in this pass).

## Albedo calibration

The rendered mean surface brightness of each body is scaled to its published bond
albedo. The scale factors baked into `index.html` were measured from these albedo
maps (mean sRGB→linear luminance at 256×128) as `bondAlbedo / meanLuma`:

    earth 1.4732   moon 0.3539   mercury 0.3747  venus 1.3729
    mars  1.1128   jupiter 1.3651   saturn 0.6201
    uranus 0.5449  neptune 2.8708

## Moons (real global mosaics)

Earth's Moon uses `8k_moon.jpg` (Solar System Scope, above). The other 14 moons
use real equirectangular global mosaics, fetched by `service/fetch_moon_maps.py`
and cleaned by `service/process_moons.py` (JPEG-black no-data holes filled,
0/360 seam feathered):

| File | Body | Source product |
|------|------|----------------|
| `moons/phobos.jpg` | Phobos | Mars Express SRC + Viking global mosaic |
| `moons/deimos.jpg` | Deimos | Viking global mosaic |
| `moons/io.jpg` | Io | Galileo SSI colour mosaic |
| `moons/europa.jpg` | Europa | Voyager / Galileo SSI 500 m mosaic |
| `moons/ganymede.jpg` | Ganymede | Voyager / Galileo mosaic |
| `moons/callisto.jpg` | Callisto | Voyager / Galileo mosaic |
| `moons/mimas.jpg` | Mimas | Cassini / Voyager mosaic |
| `moons/enceladus.jpg` | Enceladus | Cassini 110 m mosaic |
| `moons/tethys.jpg` | Tethys | Cassini 293 m mosaic |
| `moons/dione.jpg` | Dione | Cassini / Voyager 154 m mosaic |
| `moons/rhea.jpg` | Rhea | Cassini / Voyager 417 m mosaic |
| `moons/titan.jpg` | Titan | Cassini ISS 938 nm mosaic |
| `moons/iapetus.jpg` | Iapetus | Cassini / Voyager 803 m mosaic |
| `moons/triton_cap.jpg` | Triton | Voyager 2 colour mosaic, northern cap reconstructed (the file actually loaded by `MOON_TEX`) |

Note on Triton: the USGS mosaic has no northern coverage and fills it flat white.
`service/fix_triton.py` replaces that cap with the real southern terrain reflected
across the data boundary, adds faint mottling, and compresses the highlights so
the ice cap keeps structure. The image is real; the northern cap is a
reconstruction, not an observation.

## Proxy surfaces (Uranian moons + Proteus)

No equirectangular global map of the five major Uranian moons exists in the
public record: Voyager 2 imaged only their southern hemispheres, in polar
stereographic plates (USGS I-1920) or perspective mosaics, neither of which is
usable as a texture. The USGS mosaic inventory and WMS carry no imagery layer
for them, and the JPL/Wikimedia "map JPL USGS" files are perspective renders
(measured 59–61% pure black, equator row 100% black).

So these six are **proxy textures**, built by `service/proxy_moons.py` from real
maps of the same class of body — rolled, cylindrically sheared, blended, and
graded to the target moon's published albedo and hue:

| File | Body | Derived from | Real albedo/tint |
|------|------|-------------|------------------|
| `moons/urania_ariel.jpg` | Ariel | Ganymede + Tethys | 0.39, bright neutral |
| `moons/urania_umbriel.jpg` | Umbriel | Callisto + Phobos | 0.21, dark neutral |
| `moons/urania_titania.jpg` | Titania | Rhea + Ganymede | 0.27, mid grey |
| `moons/urania_oberon.jpg` | Oberon | Dione + Callisto | 0.23, mid grey |
| `moons/urania_miranda.jpg` | Miranda | Ganymede + Triton | 0.32, bright grey |
| `moons/proteus.jpg` | Proteus | Callisto + Phobos | 0.10, very dark |

These are stand-ins, not measurements of those bodies. Any public-facing use
should say so.

## Pan (a calibrated surface, not a mosaic)

No global map of Pan exists. Cassini's closest pass (2017-03-07, `PIA21436`,
NASA/JPL-Caltech/SSI, public domain) is the entire dataset: the northern view at
147 m/px and the southern at 224 m/px, with Pan filling the frame at 230 × 169 px.
Because the body is cropped edge-to-edge there is no sky to anchor a geometric
solution, and an orthographic de-projection of that frame puts the equatorial
ridge tens of degrees off the equator and mirrors into symmetric smear artefacts.

So `moons/pan.jpg` is a **measured-calibrated surface**, not recycled pixels:
`service/bake_pan.py` reads the frame for its physical character — face 190 DN,
ridge p99 244 DN, so the ridge is 1.28× the face brightness, face contrast 0.147 —
and builds a 1024×512 albedo map with that character: near-uniform (std 0.02),
a handful of small craters with rims, short broken grooves on the northern face,
and polar falloff. Regolith-scale grain is borrowed from the real Cassini
Enceladus mosaic on this page, squeezed to ±3σ so no Enceladus feature survives.

The equatorial ridge itself is **geometry, not albedo** — `panGeometry()` in
`index.html` builds a triaxial ellipsoid of 17.2 × 15.4 × 10.4 km semi-axes
(Cassini / Thomas 2013) with the ridge standing 1.5 km over the equator and
reaching 4.0 km at 0° W (the sub-Saturn point). Baking the ridge into the map
would double-count it once the Sun moves.

Moon albedo scales (`MOON_SCALE` in `index.html`) are `bondAlbedo / meanLuma`
measured from each map at 256×128.

## Sky: the real star catalogue and the Milky Way

The star background is not painted noise — it is the actual J2000 sky, in the
scene's ecliptic J2000 frame (+X vernal equinox, +Y north ecliptic).

| File | Content | Source / licence |
|------|---------|------------------|
| `../stars/hyg_v41_starfield.js` | 108,071 stars to V = 10.0: ecliptic lon/lat, visual magnitude, B−V colour | HYG database v4.1 (AstroNexus), CC BY-SA 4.0 — compiled from Hipparcos, Tycho, Gaia, Yale BSC |
| `../stars/starfield.js` | decoder + point shader (flux law 10^(−0.4 m), compressed; size from magnitude; colour from B−V via Ballesteros + Helland) | Slate |
| `../sky/milkyway_ecliptic.png` | 4096×2048 ecliptic plate carrée of the sky's diffuse surface brightness | NASA/Goddard SVS "Deep Star Maps 2020" (public domain), 1.7 billion Gaia DR2 / Tycho-2 / Hipparcos-2 stars, reprojected and tone-mapped by `tools/build_milkyway_hi.py` |

Regenerate:

    ffmpeg -i starmap_2020_8k.exr -pix_fmt rgb48le -f rawvideo src8k.raw
    python3 tools/make_starfield.py hygdata_v41.csv assets/stars/hyg_v41_starfield.js
    python3 tools/build_milkyway_hi.py src8k.raw assets/sky/milkyway_ecliptic.png 4096

Required attribution: "Star positions from the HYG database (AstroNexus); Milky
Way surface brightness from NASA/Goddard's Deep Star Maps 2020 (public domain)."

## Not loaded at runtime

Every static map the page loads is either tracked in this folder or, for the nine
`8k_*` originals, fetched with `tools/fetch_textures.py` (see above); the only
runtime fetch is the baked weather archive (`../weather/`, see the weather section). The
moon maps are 2048×1024 (USGS WMS) or 1440×720 (JPL), all real spacecraft
imagery, except Proteus which has no global mosaic.

These files are committed but not referenced by `index.html`. They are the
intermediates from the Triton reconstruction, kept so `fix_triton.py` can be
re-run, and they account for ~6.8 MB of the repo:

    moons/triton.jpg  moons/triton_orient.jpg  moons/triton_final.jpg
    moons/triton_v2.jpg … moons/triton_v6.jpg   moons/ii.json

Anything published publicly should drop them from the distribution build, or
state that they are build artefacts rather than imagery in use.

## Live weather imagery (implemented)

Cloud cover is real NASA imagery, not a painted deck. Each displayed day is a
whole-globe equirectangular mosaic pulled from the NASA Global Imagery Browse
Services (GIBS) Worldview Snapshot API (`wvs.earthdata.nasa.gov`) at 1024×512:

- true colour: `VIIRS_SNPP_CorrectedReflectance_TrueColor` (JPEG), used as the
  cloud tint;
- coverage: `MODIS_Terra_Cloud_Fraction_Day` **and** `MODIS_Aqua_Cloud_Fraction_Day`
  (PNG), a 101-colour discrete colormap whose index is the cloud-fraction
  percent. The palette is pinned in `tools/cloud_frac_lut.py` against known
  scenes (clear Sahara → 0, Amazon convection / Southern Ocean front → 100);
  the legend is `assets/weather/_legend.png`.

  A single MODIS daily composite is missing ~4% of the globe in near-vertical
  orbit-swath strips (~15 per day, lens-shaped, widest at the equator). Terra and
  Aqua fly the same instrument on different orbits and their gap sets barely
  overlap, so the page takes the per-pixel maximum of the two days' fractions
  (nodata drops to 0.9%), bridges the few residual gaps shorter than 32 pixels
  along each row (longitude wraps), and leaves anything wider - polar night -
  transparent. Bridged pixels are interpolated, not observed; the page shows no
  more detail than the source has.

Instrument teams: NASA GSFC, NOAA, University of Wisconsin SSEC. NASA imagery
is public domain (US Government work); credited here as a courtesy.

Cadence is **daily**: the global products are daily composites, and the same
date at 00Z/12Z/18Z returns a byte-identical frame (verified by md5). The page
never claims sub-daily motion.

The archive is baked by `tools/bake_weather.py` (one true-colour frame plus one
cloud-fraction frame per day, ~350 KB/day), stored outside the repo on `D:` and
junctioned in as `assets/weather/`. Data availability bounds the feature: MODIS
from 2000, VIIRS from late 2012. Nothing earlier exists, and nothing later than
the real present exists — the page probes backwards for the newest real date
and labels simulated dates LIVE / REPLAY / FUTURE / NO RECORD rather than
pretending a frame is current.

## Live layer (geostationary)

Above the daily archive sits an optional live layer built by
`tools/weather_live.py`: GOES-East and GOES-West (NASA GIBS, public domain) and
Meteosat 0 (EUMETSAT EUMETView) composited into one equirectangular cloud map,
refreshed every ten minutes and overwritten in place.

**EUMETSAT imagery is not public domain.** It is free for non-commercial use with
attribution; commercial use needs a licence from EUMETSAT. The baker therefore
carries a build switch: `python weather_live.py --build commercial` (or
`SPACE_EARTH_BUILD=commercial` in the environment) drops every EUMETSAT source
and keeps the NASA GIBS pair only, which still covers the Atlantic, the Americas
and the east Pacific. The frame records which build produced it (`"build"` in
`assets/weather-live/live.json`) and the page's weather line says
"commercial build, NASA GIBS only" when that layer is on screen. The default
build is `full`, i.e. Meteosat included.

Meteosat covers the Europe / Africa / Indian Ocean third of the globe; the west
Pacific, east Asia and both poles fall outside every geostationary view. Those
gaps are filled from the baked static cloud deck (`8k_earth_clouds.jpg`) so the
layer does not end on a straight latitude line; filled pixels are not live
imagery and the page says LIVE only about the satellite part.

## Licence of this page

The page code (`index.html`, `assets/stars/starfield.js`, the `tools/` and
`service/` scripts) is the author's own work. It is distributed alongside
third-party assets under the licences above; those terms survive any
redistribution of the assets themselves.

## Asteroid shapes and surface maps (`../belt/shapes/`, `vesta_4096.jpg`, `ceres_4096.jpg`)

Baked by `tools/bake_belt_shapes.py`. Source URLs and licences:

| asset | source | licence |
|---|---|---|
| `../belt/shapes/NNNN.lo.bin` / `.hi.bin` (179 bodies) | DAMIT, `https://damit.cuni.cz/projects/damit/generated_files/open/AsteroidModel/<id>/shape.obj` | **CC BY 4.0** (J. Durech, Charles University) — attribution required |
| `0001.*`, `0004.*` (Ceres, Vesta) | NASA PDS SBN, `https://sbn.psi.edu/pds/shape-models/files/ceres/CERES_SPC181019_0128.ICQ.obj`, `.../vesta/Vesta-256V.obj` | NASA PDS, public domain |
| `0216.*` (Kleopatra) | NASA PDS SBN, `.../files/RADAR/216kleopatra.tab.obj` | NASA PDS, public domain |
| `vesta_4096.jpg` | USGS Astrogeology, Dawn FC HAMO global mosaic, 74 ppd (`mosaic/Vesta_Dawn_FC_HAMO_Mosaic_Global_74ppd.tif`) | US Government work, public domain |
| `ceres_4096.jpg` | USGS Astrogeology, Dawn FC global mosaic, 20 ppd (`mosaic/Ceres_Dawn_FC_DLR_global_20ppd_Oct2015.tif`) | US Government work, public domain |

Both mosaics are single-band (photometric albedo) TIFFs; the baked JPEGs are
greyscale, tinted only by the page's neutral material colour. Mean linear luma is
measured offline and the material colour is scaled so the rendered mean albedo
equals the published geometric albedo (Vesta 0.3239, Ceres 0.0923).

DAMIT size note: only 36 of the 179 arrive with a calibrated absolute size.
The other 143 are unit-normalised (D ~ 1), so the mesh is scaled to the
published JPL diameter and the correction factor is recorded per body as
`scale_delta` in `../belt/shapes/index.json`. Proportions and spin axis are the
published ones in every case.

Attribution line to show on any public deployment:

    Asteroid shapes: DAMIT (J. Durech et al., Charles University), CC BY 4.0.
    Ceres/Vesta shapes: NASA/JPL/DLR (PDS SBN). Ceres/Vesta maps: NASA/JPL/USGS.
