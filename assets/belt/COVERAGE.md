# Asteroid coverage survey — bodies >= 100 km

Scope: the 189 bodies with diameter >= 100 km in `assets/belt/belt_focus.json`
(JPL SBDB query, real orbits and diameters). This survey decides the render
tiers. **Counts are measured, not estimated.**

## Headline counts

| | bodies | share |
|---|---|---|
| total >= 100 km | **189** | 100% |
| published shape model (any source) | **181** | 95.8% |
| published resolved surface map | **2** | 1.1% |
| no published shape | **8** | 4.2% |

Tier assignment (A = shape + surface map, B = shape only, C = procedural):

| tier | bodies | rule |
|---|---|---|
| A | **2** | Ceres, Vesta — spacecraft shape + Dawn global mosaic |
| B | **179** | DAMIT convex shape model (real proportions, real spin axis), procedural surface at the published geometric albedo |
| C | **8** | (90) Antiope, (92) Undina, (128) Nemesis, (145) Adeona, (324) Bamberga, (451) Patientia, (469) Argentina, (602) Marianna |

The prompt's estimate was "~10" for tier A. The measured number is 2: only the
two Dawn targets have a global, resolved, photometrically useful mosaic. Every
other spacecraft/radar model in the PDS SBN catalogue is for a body below the
100 km cut (Eros, Itokawa, Bennu, Ryugu, Gaspra, Ida, Mathilde, Steins, Phobos
...), so it cannot enter this set.

## Sources and licences

| source | what it gives | coverage in this set | licence |
|---|---|---|---|
| PDS SBN shape models (sbn.psi.edu) | spacecraft/radar OBJ models | 3 (Ceres, Vesta, Kleopatra) | NASA PDS data, public domain, cite dataset |
| DAMIT (damit.cuni.cz) | convex lightcurve-inversion models + spin axis | 181 | **CC BY 4.0** (site-wide, stated in the footer) |
| USGS Astrogeology (astrogeology.usgs.gov / planetarymaps.usgs.gov) | global mosaics (GeoTIFF + 1024 JPEG preview) | 2 (Ceres, Vesta) | US Government work, public domain |
| NASA 3D Resources (nasa3d.arc.nasa.gov) | — | 0 | nasa3d.arc.nasa.gov now 302-redirects to science.nasa.gov/3d-resources/ and its old `/detail/<body>` pages 302 to that index; the portal no longer exposes a stable per-model download. Not used. |

## Working URLs (verified this session)

DAMIT — the trap in the prompt was real: `/api/v1/*` serves the SPA shell.

    model index (50 rows/page, 756 pages):
      https://damit.cuni.cz/projects/damit/asteroid_models/index/page:N
    per-model files (THE download path):
      https://damit.cuni.cz/projects/damit/generated_files/open/AsteroidModel/<model_id>/shape.obj
      https://damit.cuni.cz/projects/damit/generated_files/open/AsteroidModel/<model_id>/spin.txt
    model page (human): /projects/damit/asteroid_models/view/<model_id>
    asteroid table CSV: https://damit.cuni.cz/projects/damit/exports/table/asteroids  (23,795 rows, OK)
    model table export: /projects/damit/exports/table/asteroid_models -> HTTP 500 (server-side), unusable
    full snapshot:       https://damit.cuni.cz/projects/damit/exports/complete/latest  (3.57 GB tar.gz)
    model count: 37,792 models scraped from the 756 index pages.

PDS SBN — the model catalogue is a JS data file, not HTML:

    https://sbn.psi.edu/pds/shape-models/js/app.Data.js     (95 records, real obj links)
    https://sbn.psi.edu/pds/shape-models/files/<body>/<file>.obj

USGS Astrogeology — per-product pages give the download links:

    https://astrogeology.usgs.gov/search/map/dawn-space-probe
    https://astrogeology.usgs.gov/search/map/vesta_dawn_fc_hamo_global_mosaic_60m
    https://astrogeology.usgs.gov/search/map/ceres_dawn_fc_global_mosaic_400m
    mosaics served from the PDS S3 mirror:
      https://asc-pds-services.s3.us-west-2.amazonaws.com/mosaic/<file>.tif
    The 302'd planetarymaps.usgs.gov/mosaic/<old name>.jpg URLs are dead (404 on S3).

## Per-body table

shape = published shape model (source), map = published resolved surface map.
Radius = published diameter / 2, used as the scale target for every tier.

| # | body | D km | albedo | spin h | shape | source | map |
|---|---|---|---|---|---|---|---|
| 1 | 1 Ceres | 939.4 | 0.0923 | 9.07417 | yes | PDS SBN: Dawn SPC shape (CERES_SPC181019_0128.ICQ.obj) | yes |
| 2 | 2 Pallas | 513 | 0.1509 | 7.8132214 | yes | DAMIT model 4395 | no |
| 3 | 3 Juno | 246.596 | 0.2438 | 7.21 | yes | DAMIT model 786 | no |
| 4 | 4 Vesta | 522.77 | 0.3239 | 5.3421276322 | yes | PDS SBN: Dawn shape (Vesta-256V.obj) | yes |
| 5 | 5 Astraea | 106.699 | 0.2575 | 16.806 | yes | DAMIT model 1816 | no |
| 6 | 6 Hebe | 185.18 | 0.291 | 7.2745 | yes | DAMIT model 106 | no |
| 7 | 7 Iris | 199.83 | 0.2321 | 7.139 | yes | DAMIT model 107 | no |
| 8 | 8 Flora | 147.491 | 0.1826 | 12.865 | yes | DAMIT model 5928 | no |
| 9 | 9 Metis | 190 | 0.165 | 5.079 | yes | DAMIT model 5927 | no |
| 10 | 10 Hygiea | 407.12 | 0.0586 | 13.828 | yes | DAMIT model 4392 | no |
| 11 | 11 Parthenope | 142.887 | 0.1758 | 13.7204 | yes | DAMIT model 5908 | no |
| 12 | 12 Victoria | 115.087 | 0.1603 | 8.6599 | yes | DAMIT model 1840 | no |
| 13 | 13 Egeria | 202.636 | 0.0734 | 7.045 | yes | DAMIT model 1828 | no |
| 14 | 14 Irene | 152 | 0.1834 | 15.028 | yes | DAMIT model 1842 | no |
| 15 | 15 Eunomia | 231.689 | 0.2235 | 6.083 | yes | DAMIT model 112 | no |
| 16 | 16 Psyche | 222 | 0.1187 | 4.196 | yes | DAMIT model 1806 | no |
| 18 | 18 Melpomene | 139.594 | 0.2614 | 11.57 | yes | DAMIT model 5911 | no |
| 19 | 19 Fortuna | 200 | 0.0446 | 7.4432 | yes | DAMIT model 117 | no |
| 20 | 20 Massalia | 135.68 | 0.2323 | 8.098 | yes | DAMIT model 16321 | no |
| 22 | 22 Kalliope | 167.536 | 0.121 | 4.1483 | yes | DAMIT model 1827 | no |
| 23 | 23 Thalia | 107.53 | 0.2249 | 12.312 | yes | DAMIT model 123 | no |
| 24 | 24 Themis | 198 | 0.0588 | 8.374 | yes | DAMIT model 5916 | no |
| 28 | 28 Bellona | 120.9 | 0.1578 | 15.706 | yes | DAMIT model 1839 | no |
| 29 | 29 Amphitrite | 189.559 | 0.2012 | 5.3921 | yes | DAMIT model 5918 | no |
| 31 | 31 Euphrosyne | 267.08 | 0.0459 | 5.53 | yes | DAMIT model 4399 | no |
| 34 | 34 Circe | 132.992 | 0.0316 | 12.15 | yes | DAMIT model 129 | no |
| 35 | 35 Leukothea | 103.055 | 0.0561 | 31.9 | yes | DAMIT model 868 | no |
| 36 | 36 Atalante | 132.842 | 0.0388 | 9.93 | yes | DAMIT model 824 | no |
| 37 | 37 Fides | 108.35 | 0.1826 | 7.3335 | yes | DAMIT model 311 | no |
| 39 | 39 Laetitia | 179.484 | 0.2244 | 5.138 | yes | DAMIT model 1835 | no |
| 40 | 40 Harmonia | 111.251 | 0.3361 | 8.91 | yes | DAMIT model 1855 | no |
| 41 | 41 Daphne | 205.495 | 0.0389 | 5.988 | yes | DAMIT model 1793 | no |
| 42 | 42 Isis | 110.997 | 0.1203 | 13.59 | yes | DAMIT model 1841 | no |
| 45 | 45 Eugenia | 202.327 | 0.0346 | 5.699 | yes | DAMIT model 1812 | no |
| 46 | 46 Hestia | 131.471 | 0.0399 | 21.04 | yes | DAMIT model 4384 | no |
| 47 | 47 Aglaja | 168.174 | 0.0346 | 13.178 | yes | DAMIT model 3234 | no |
| 48 | 48 Doris | 216.473 | 0.0545 | 11.89 | yes | DAMIT model 1845 | no |
| 49 | 49 Pales | 166.252 | 0.0407 | 20.705 | yes | DAMIT model 16309 | no |
| 51 | 51 Nemausa | 138.159 | 0.0756 | 7.783 | yes | DAMIT model 1818 | no |
| 52 | 52 Europa | 303.918 | 0.0418 | 5.6304 | yes | DAMIT model 135 | no |
| 54 | 54 Alexandra | 160.12 | 0.0459 | 7.024 | yes | DAMIT model 1817 | no |
| 56 | 56 Melete | 121.333 | 0.0473 | 18.147 | yes | DAMIT model 1852 | no |
| 57 | 57 Mnemosyne | 112.59 | 0.2355 | 25.324 | yes | DAMIT model 16452 | no |
| 58 | 58 Concordia | 106.517 | 0.038 | 9.895 | yes | DAMIT model 16455 | no |
| 59 | 59 Elpis | 165.119 | 0.038 | 13.671 | yes | DAMIT model 6156 | no |
| 62 | 62 Erato | 106.921 | 0.0429 | 9.2213 | yes | DAMIT model 318 | no |
| 63 | 63 Ausonia | 116.044 | 0.1811 | 9.298 | yes | DAMIT model 5924 | no |
| 68 | 68 Leto | 122.509 | 0.2045 | 14.848 | yes | DAMIT model 290 | no |
| 69 | 69 Hesperia | 138.13 | 0.1209 | 5.655 | yes | DAMIT model 320 | no |
| 70 | 70 Panopaea | 127.911 | 0.0588 | 15.8052 | yes | DAMIT model 6171 | no |
| 74 | 74 Galatea | 118.71 | 0.0345 | 17.268 | yes | DAMIT model 6182 | no |
| 78 | 78 Diana | 120.6 | 0.0535 | 7.2991 | yes | DAMIT model 16492 | no |
| 81 | 81 Terpsichore | 117.727 | 0.0438 | 10.943 | yes | DAMIT model 16494 | no |
| 83 | 83 Beatrix | 110.503 | 0.0466 | 10.111 | yes | DAMIT model 6195 | no |
| 85 | 85 Io | 154.79 | 0.0496 | 6.875 | yes | DAMIT model 292 | no |
| 86 | 86 Semele | 109.929 | 0.048 | 16.634 | yes | DAMIT model 5800 | no |
| 88 | 88 Thisbe | 232 | 0.0417 | 6.042 | yes | DAMIT model 1821 | no |
| 89 | 89 Julia | 145.483 | 0.232 | 11.387 | yes | DAMIT model 293 | no |
| 90 | 90 Antiope | 115.974 | 0.0563 | 16.509 | no | — | no |
| 91 | 91 Aegina | 103.402 | 0.0372 | 6.025 | yes | DAMIT model 5832 | no |
| 92 | 92 Undina | 126.42 | 0.2225 | 15.941 | no | — | no |
| 93 | 93 Minerva | 154.155 | 0.0524 | 5.982 | yes | DAMIT model 1797 | no |
| 94 | 94 Aurora | 204.89 | 0.035 | 7.22 | yes | DAMIT model 1831 | no |
| 95 | 95 Arethusa | 147.969 | 0.0528 | 8.705 | yes | DAMIT model 294 | no |
| 96 | 96 Aegle | 177.774 | 0.0482 | 13.868 | yes | DAMIT model 16495 | no |
| 97 | 97 Klotho | 100.717 | 0.1345 | 35.15 | yes | DAMIT model 321 | no |
| 98 | 98 Ianthe | 132.788 | 0.0266 | 16.479 | yes | DAMIT model 1088 | no |
| 104 | 104 Klymene | 136.553 | 0.037 | 8.984 | yes | DAMIT model 798 | no |
| 106 | 106 Dione | 207.869 | 0.0322 | 16.21 | yes | DAMIT model 5943 | no |
| 111 | 111 Ate | 126.344 | 0.0575 | 22.072 | yes | DAMIT model 16350 | no |
| 117 | 117 Lomia | 208.974 | 0.0222 | 9.127 | yes | DAMIT model 839 | no |
| 120 | 120 Lachesis | 155.132 | 0.0567 | 46.551 | yes | DAMIT model 944 | no |
| 127 | 127 Johanna | 122 | 0.0455 | 12.7988 | yes | DAMIT model 445 | no |
| 128 | 128 Nemesis | 162.515 | 0.0567 | 38.9325 | no | — | no |
| 129 | 129 Antigone | 113 | 0.2152 | 4.9572 | yes | DAMIT model 159 | no |
| 130 | 130 Elektra | 180.652 | 0.0562 | 5.225 | yes | DAMIT model 160 | no |
| 134 | 134 Sophrosyne | 108 | 0.0395 | 17.196 | yes | DAMIT model 5977 | no |
| 137 | 137 Meliboea | 128.678 | 0.0497 | 25.676 | yes | DAMIT model 5984 | no |
| 139 | 139 Juewa | 151.116 | 0.047 | 20.991 | yes | DAMIT model 5986 | no |
| 140 | 140 Siwa | 109.79 | 0.0611 | 34.445 | yes | DAMIT model 5988 | no |
| 141 | 141 Lumen | 117.916 | 0.0565 | 19.87 | yes | DAMIT model 16353 | no |
| 144 | 144 Vibilia | 142.38 | 0.0525 | 13.819 | yes | DAMIT model 1824 | no |
| 145 | 145 Adeona | 127.783 | 0.0472 | 15.071 | no | — | no |
| 146 | 146 Lucina | 160.31 | 0.0274 | 18.557 | yes | DAMIT model 1837 | no |
| 147 | 147 Protogeneia | 132.93 | 0.0325 | 7.8528 | yes | DAMIT model 558 | no |
| 150 | 150 Nuwa | 119.128 | 0.046 | 8.1347 | yes | DAMIT model 1186 | no |
| 154 | 154 Bertha | 192.611 | 0.0415 | 25.224 | yes | DAMIT model 940 | no |
| 156 | 156 Xanthippe | 143.346 | 0.026 | 22.132 | yes | DAMIT model 4644 | no |
| 159 | 159 Aemilia | 125.236 | 0.0554 | 24.476 | yes | DAMIT model 1869 | no |
| 164 | 164 Eva | 100.254 | 0.0546 | 13.66 | yes | DAMIT model 1021 | no |
| 165 | 165 Loreley | 180.083 | 0.0409 | 7.226 | yes | DAMIT model 1809 | no |
| 171 | 171 Ophelia | 130.808 | 0.0365 | 6.66535 | yes | DAMIT model 1170 | no |
| 173 | 173 Ino | 125.821 | 0.0765 | 6.15 | yes | DAMIT model 5913 | no |
| 176 | 176 Iduna | 106.976 | 0.0668 | 11.2877 | yes | DAMIT model 1339 | no |
| 181 | 181 Eucharis | 115.383 | 0.0792 | 52.23 | yes | DAMIT model 16364 | no |
| 185 | 185 Eunike | 160.464 | 0.0614 | 21.797 | yes | DAMIT model 16366 | no |
| 187 | 187 Lamberta | 147.294 | 0.0365 | 10.67 | yes | DAMIT model 5914 | no |
| 194 | 194 Prokne | 161.667 | 0.0499 | 15.679 | yes | DAMIT model 16369 | no |
| 196 | 196 Philomela | 144.626 | 0.1732 | 8.334 | yes | DAMIT model 179 | no |
| 200 | 200 Dynamene | 128.301 | 0.0447 | 37.394 | yes | DAMIT model 16374 | no |
| 203 | 203 Pompeja | 124.592 | 0.0308 | 24.052 | yes | DAMIT model 16376 | no |
| 206 | 206 Hersilia | 113 | 0.0374 | 11.122 | yes | DAMIT model 3217 | no |
| 209 | 209 Dido | 179.008 | 0.0264 | 5.7366 | yes | DAMIT model 3660 | no |
| 211 | 211 Isolda | 141.125 | 0.0575 | 18.365 | yes | DAMIT model 16379 | no |
| 212 | 212 Medea | 136.12 | 0.039 | 10.283 | yes | DAMIT model 1092 | no |
| 216 | 216 Kleopatra | 122 | 0.1846 | 5.385 | yes | PDS SBN: radar shape (216kleopatra.tab.obj) | no |
| 227 | 227 Philosophia | 123.891 | 0.0256 | 26.468 | yes | DAMIT model 1874 | no |
| 230 | 230 Athamantis | 111.332 | 0.152 | 24.0055 | yes | DAMIT model 185 | no |
| 238 | 238 Hypatia | 155.659 | 0.0443 | 8.8749 | yes | DAMIT model 3845 | no |
| 241 | 241 Germania | 168.9 | 0.0501 | 15.51 | yes | DAMIT model 16384 | no |
| 247 | 247 Eukrate | 130.935 | 0.0571 | 12.093 | yes | DAMIT model 1207 | no |
| 250 | 250 Bettina | 120.995 | 0.1022 | 5.0545 | yes | DAMIT model 1850 | no |
| 259 | 259 Aletheia | 174.318 | 0.0441 | 8.143 | yes | DAMIT model 16386 | no |
| 266 | 266 Aline | 109.494 | 0.0479 | 13.018 | yes | DAMIT model 16388 | no |
| 268 | 268 Adorea | 144.585 | 0.0307 | 7.8 | yes | DAMIT model 16390 | no |
| 275 | 275 Sapientia | 103 | 0.0407 | 14.933 | yes | DAMIT model 16284 | no |
| 276 | 276 Adelheid | 114.723 | 0.0506 | 6.315 | yes | DAMIT model 190 | no |
| 283 | 283 Emma | 132.385 | 0.0313 | 6.896 | yes | DAMIT model 1859 | no |
| 303 | 303 Josephina | 124.923 | 0.0264 | 12.497 | yes | DAMIT model 10373 | no |
| 308 | 308 Polyxo | 128.578 | 0.0576 | 12.031 | yes | DAMIT model 16398 | no |
| 324 | 324 Bamberga | 220.691 | 0.0482 | 29.43 | no | — | no |
| 328 | 328 Gudrun | 145.68 | 0.0209 | 10.992 | yes | DAMIT model 5906 | no |
| 344 | 344 Desiderata | 124.181 | 0.0558 | 10.747 | yes | DAMIT model 16406 | no |
| 349 | 349 Dembowska | 139.77 | 0.37 | 4.701 | yes | DAMIT model 204 | no |
| 350 | 350 Ornamenta | 128.729 | 0.0444 | 9.178 | yes | DAMIT model 205 | no |
| 354 | 354 Eleonora | 148.97 | 0.2709 | 4.277 | yes | DAMIT model 343 | no |
| 356 | 356 Liguria | 145.503 | 0.0374 | 31.701 | yes | DAMIT model 6079 | no |
| 357 | 357 Ninina | 124.107 | 0.0296 | 35.983 | yes | DAMIT model 16305 | no |
| 360 | 360 Carlova | 129.125 | 0.0426 | 6.183 | yes | DAMIT model 1811 | no |
| 372 | 372 Palma | 173.642 | 0.0648 | 8.567 | yes | DAMIT model 298 | no |
| 375 | 375 Ursula | 216 | 0.0386 | 16.899 | yes | DAMIT model 16414 | no |
| 381 | 381 Myrrha | 127.639 | 0.0482 | 6.572 | yes | DAMIT model 1133 | no |
| 386 | 386 Siegena | 165.01 | 0.052 | 9.763 | yes | DAMIT model 1815 | no |
| 387 | 387 Aquitania | 100.51 | 0.1765 | 24.144 | yes | DAMIT model 1804 | no |
| 388 | 388 Charybdis | 125.754 | 0.0366 | 9.516 | yes | DAMIT model 3834 | no |
| 393 | 393 Lampetia | 116.191 | 0.0587 | 38.455 | yes | DAMIT model 16415 | no |
| 405 | 405 Thia | 108.894 | 0.0454 | 9.95 | yes | DAMIT model 5323 | no |
| 409 | 409 Aspasia | 171.012 | 0.0526 | 9.022 | yes | DAMIT model 215 | no |
| 410 | 410 Chloris | 118.929 | 0.0535 | 32.5 | yes | DAMIT model 4058 | no |
| 419 | 419 Aurelia | 148.701 | 0.0301 | 16.784 | yes | DAMIT model 1834 | no |
| 423 | 423 Diotima | 175.859 | 0.0632 | 4.775 | yes | DAMIT model 217 | no |
| 424 | 424 Gratia | 102.565 | 0.0215 | 20.063 | yes | DAMIT model 5354 | no |
| 426 | 426 Hippo | 137.562 | 0.0355 | 67.52 | yes | DAMIT model 16297 | no |
| 431 | 431 Nephele | 101.9 | 0.0397 | 13.53 | yes | DAMIT model 16421 | no |
| 444 | 444 Gyptis | 159.331 | 0.0415 | 6.214 | yes | DAMIT model 5395 | no |
| 451 | 451 Patientia | 253.9 | 0.0532 | 9.727 | no | — | no |
| 469 | 469 Argentina | 133.718 | 0.0343 | 17.5727 | no | — | no |
| 471 | 471 Papagena | 148.128 | 0.2343 | 7.113 | yes | DAMIT model 300 | no |
| 476 | 476 Hedwig | 138.493 | 0.0305 | 27.33 | yes | DAMIT model 6115 | no |
| 481 | 481 Emita | 101.829 | 0.0524 | 14.412 | yes | DAMIT model 6119 | no |
| 488 | 488 Kreusa | 168.117 | 0.0436 | 32.645 | yes | DAMIT model 16431 | no |
| 489 | 489 Comacina | 139.39 | 0.033 | 9.02 | yes | DAMIT model 810 | no |
| 490 | 490 Veritas | 118.803 | 0.043 | 7.93 | yes | DAMIT model 834 | no |
| 494 | 494 Virtus | 100.786 | 0.0337 | 40.42 | yes | DAMIT model 16435 | no |
| 505 | 505 Cava | 115 | 0.0426 | 8.1789 | yes | DAMIT model 453 | no |
| 506 | 506 Marion | 105.94 | 0.041 | 13.546 | yes | DAMIT model 16436 | no |
| 508 | 508 Princetonia | 117.241 | 0.0577 | 52.8 | yes | DAMIT model 3761 | no |
| 511 | 511 Davida | 270.327 | 0.0654 | 5.1297 | yes | DAMIT model 5921 | no |
| 514 | 514 Armida | 120.093 | 0.0256 | 21.851 | yes | DAMIT model 6128 | no |
| 517 | 517 Edith | 111.89 | 0.0197 | 9.2747 | yes | DAMIT model 5503 | no |
| 521 | 521 Brixia | 107.227 | 0.0573 | 28.479 | yes | DAMIT model 13007 | no |
| 532 | 532 Herculina | 167.791 | 0.2689 | 9.405 | yes | DAMIT model 1814 | no |
| 545 | 545 Messalina | 112.631 | 0.0424 | 7.2 | yes | DAMIT model 5537 | no |
| 596 | 596 Scheila | 159.726 | 0.0187 | 15.848 | yes | DAMIT model 849 | no |
| 602 | 602 Marianna | 110.444 | 0.0502 | 35.195 | no | — | no |
| 618 | 618 Elfriede | 131.292 | 0.0393 | 14.791 | yes | DAMIT model 5625 | no |
| 654 | 654 Zelinda | 160.736 | 0.0248 | 31.735 | yes | DAMIT model 16469 | no |
| 663 | 663 Gerlinde | 107.795 | 0.0333 | 10.251 | yes | DAMIT model 5661 | no |
| 690 | 690 Wratislavia | 134.65 | 0.054 | 8.64 | yes | DAMIT model 240 | no |
| 694 | 694 Ekard | 121.891 | 0.0237 | 5.925 | yes | DAMIT model 241 | no |
| 702 | 702 Alauda | 190.98 | 0.0498 | 16.7072 | yes | DAMIT model 16484 | no |
| 704 | 704 Interamnia | 306.313 | 0.0548 | 8.727 | yes | DAMIT model 4393 | no |
| 705 | 705 Erminia | 132.261 | 0.0413 | 53.68 | yes | DAMIT model 16485 | no |
| 712 | 712 Boliviana | 124.125 | 0.0424 | 11.7426 | yes | DAMIT model 14542 | no |
| 739 | 739 Mandeville | 104.517 | 0.0466 | 23.92 | yes | DAMIT model 16548 | no |
| 747 | 747 Winchester | 171.71 | 0.0368 | 9.4146 | yes | DAMIT model 247 | no |
| 751 | 751 Faina | 113.699 | 0.0366 | 23.678 | yes | DAMIT model 6184 | no |
| 762 | 762 Pulcova | 147.343 | 0.0345 | 5.839 | yes | DAMIT model 955 | no |
| 772 | 772 Tanete | 126.473 | 0.046 | 17.258 | yes | DAMIT model 5741 | no |
| 776 | 776 Berbericia | 151.711 | 0.0632 | 7.668 | yes | DAMIT model 251 | no |
| 780 | 780 Armenia | 126.263 | 0.0281 | 19.891 | yes | DAMIT model 6221 | no |
| 786 | 786 Bredichina | 108.309 | 0.0426 | 29.434 | yes | DAMIT model 6190 | no |
| 788 | 788 Hohensteina | 111.295 | 0.0439 | 37.137 | yes | DAMIT model 16555 | no |
| 791 | 791 Ani | 116.865 | 0.0242 | 11.174 | yes | DAMIT model 2336 | no |
| 804 | 804 Hispania | 137.952 | 0.0596 | 14.845 | yes | DAMIT model 5771 | no |
| 814 | 814 Tauris | 102.229 | 0.0544 | 36.081 | yes | DAMIT model 16566 | no |
| 895 | 895 Helio | 109.568 | 0.0717 | 9.347 | yes | DAMIT model 16596 | no |
| 1021 | 1021 Flammario | 100.765 | 0.0433 | 12.155 | yes | DAMIT model 862 | no |
| 1093 | 1093 Freda | 116.73 | 0.0314 | 19.67 | yes | DAMIT model 16543 | no |

## What the survey changed versus the prompt's assumptions

- Tier A is **2**, not ~10: only Ceres and Vesta have a global resolved mosaic.
- Tier B is **179**, not "everything DAMIT covers" in the vague sense — the
  model index was scraped in full (37,792 models) and 181 of the 189 bodies are
  matched by catalogue number.
- Of the 179 DAMIT meshes, **36 carry a calibrated absolute size**; the other
  143 are unit-normalised `.obj` files, so they are scaled to the published JPL
  diameter and the factor is recorded as `scale_delta`. Proportions and spin
  axis (λ/β from `spin.txt`) are the published values in all cases.
- Eros is **not** in this set (16.8 km), so the Eros silhouette check in the
  prompt cannot be run on this scene; Ceres and Pallas are used as the
  second and third silhouette controls instead.

## Bake outputs

- `shapes/index.json` — 189 rows: tier, source, licence, λ/β, periods,
  triangles per LOD, source and mesh aspect, `scale_delta`, texture and
  `albedo_scale`.
- `shapes/NNNN.lo.bin` — 179 meshes, 800–5,953 triangles (mid tier cap 8k).
- `shapes/NNNN.hi.bin` — 2 meshes (Ceres, Vesta), 27,649 and 27,837 triangles
  (high tier cap 30k). Only one body may hold the high tier at a time.
- `../textures/vesta_4096.jpg`, `../textures/ceres_4096.jpg` — 4096×2048,
  greyscale, colour-calibrated to the published geometric albedo.

## Ephemeris coverage (belt_osc*.bin)

`tools/bake_belt_osc.py` bakes a JPL Horizons geometric osculating element set for
each of the same 189 bodies, on two cadences:

    tier     span          cadence  epochs  bodies  .bin bytes    role
    coarse   1800-2200      90 d      1628    189    8,615,376     the whole clock range
    fine     2006-2046      15 d       977    189    5,170,284     +/-20 yr around now

Both are lazy-loaded by the page (default Earth view fetches neither). The
`osc_cache*/` directories hold the raw per-body Horizons responses so a
re-finalize costs no requests; they are safe to delete. `backups/` holds the
superseded yearly table.

Measured against Horizons vectors by `tools/verify_belt_osc.py`, sampling the
worst lag inside every bracket:

    tier     worst Ceres / Pallas / Vesta
    fine     151 / 202 / 132 km
    coarse   14,822 / 7,588 / 6,493 km

On the effective page path (fine where it covers, coarse outside): 98.5 / 123.4
/ 102.9 km inside +/-2 yr, 138.8 / 183.1 / 139.8 km inside +/-20 yr, and
14,822 / 7,588 / 6,493 km beyond it - the coarse tier's worst is at the 2200
table edge, and the worst the clock can actually reach is 6,774 km (Ceres,
1847). Error against epoch spacing, same pipeline: 15 d 256 km, 30 d 1,050,
60 d 4,185, 90 d ~7,600-14,800 (Ceres), 120 d 20,551, 180 d 55,858, 365 d 373,918.

