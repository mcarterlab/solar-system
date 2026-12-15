  /* ============================================================
     1. MEASUREMENT CORE
     One engine unit is one metre. The world is heliocentric and
     held in double precision on the CPU; the GPU only ever sees
     camera-relative coordinates (floating origin), so 1 m detail
     survives at Pluto's 5.9e12 m without float32 falling apart.
     ============================================================ */

  var METRES_PER_UNIT = 1;
  function U(m) { return m / METRES_PER_UNIT; }

  var AU = 149597870700.0;              // exact (IAU 2012), metres

  var SUN = {
    radius: 695700000.0,                // NASA volumetric mean radius, 695,700 km
    irradiance1AU: 1361.0,              // W/m^2 at 1 AU (NASA)
    // apparent diameter at 1 AU: 1919 arcsec (NASA Sun Fact Sheet)
    angularDiameterAt1AU: 1919.0
  };

  var EARTH = {
    equatorialRadius: 6378137.0,        // WGS84 a
    polarRadius: 6356752.314245,        // WGS84 b
    meanRadius: 6371000.0,              // NASA volumetric mean
    flattening: 1 / 298.257223563,
    obliquityDeg: 23.44,
    bondAlbedo: 0.294,                  // NASA
    orbitSemiMajor: AU                  // 1 AU
  };

  var MOON = {
    meanRadius: 1737400.0,
    semiMajorAxis: 384400000.0,
    perigee: 363300000.0,
    apogee: 405500000.0,
    inclinationDeg: 5.145,
    bondAlbedo: 0.11,                   // NASA
    phaseDeg: 310
  };

  var MERCURY = {
    meanRadius: 2439700.0,              // NASA volumetric mean radius, 2,439.7 km
    semiMajorAxis: 57909050000.0,       // NASA 57,909,050 km
    orbitalPeriodDays: 87.969,
    inclinationDeg: 7.005,
    bondAlbedo: 0.088,                  // NASA
    phaseDeg: 250
  };

  var VENUS = {
    meanRadius: 6051800.0,              // NASA volumetric mean radius, 6,051.8 km
    semiMajorAxis: 108208000000.0,      // NASA 108,208,000 km
    orbitalPeriodDays: 224.701,
    inclinationDeg: 3.395,
    bondAlbedo: 0.76,                   // NASA
    phaseDeg: 300
  };

  var MARS = {
    equatorialRadius: 3396200.0,        // NASA 3,396.2 km
    polarRadius: 3376200.0,             // NASA 3,376.2 km
    meanRadius: 3389500.0,              // NASA volumetric mean, 3,389.5 km
    semiMajorAxis: 227939200000.0,      // NASA 227,939,200 km
    orbitalPeriodDays: 686.980,
    inclinationDeg: 1.850,
    bondAlbedo: 0.250,                  // NASA
    phaseDeg: 35
  };

  var JUPITER = {
    equatorialRadius: 71492000.0,       // NASA 71,492 km
    polarRadius: 66854000.0,            // NASA 66,854 km
    meanRadius: 69911000.0,             // NASA volumetric mean, 69,911 km
    semiMajorAxis: 778570000000.0,      // NASA 778,570,000 km
    orbitalPeriodDays: 4332.589,
    inclinationDeg: 1.303,
    bondAlbedo: 0.503,                  // NASA
    phaseDeg: 160
  };

  var SATURN = {
    equatorialRadius: 60268000.0,       // NASA 60,268 km
    polarRadius: 54364000.0,            // NASA 54,364 km
    meanRadius: 58232000.0,             // NASA volumetric mean, 58,232 km
    semiMajorAxis: 1433529000000.0,     // NASA 1,433,529,000 km
    orbitalPeriodDays: 10759.22,
    inclinationDeg: 2.485,
    bondAlbedo: 0.342,                  // NASA
    phaseDeg: 285
  };

  var URANUS = {
    equatorialRadius: 25559000.0,       // NASA 25,559 km
    polarRadius: 24973000.0,            // NASA 24,973 km
    meanRadius: 25362000.0,             // NASA volumetric mean, 25,362 km
    semiMajorAxis: 2872463000000.0,     // NASA 2,872,463,000 km
    orbitalPeriodDays: 30685.4,
    inclinationDeg: 0.773,
    bondAlbedo: 0.300,                  // NASA
    phaseDeg: 75
  };

  var NEPTUNE = {
    equatorialRadius: 24764000.0,       // NASA 24,764 km
    polarRadius: 24341000.0,            // NASA 24,341 km
    meanRadius: 24622000.0,             // NASA volumetric mean, 24,622 km
    semiMajorAxis: 4495060000000.0,     // NASA 4,495,060,000 km
    orbitalPeriodDays: 60189.0,
    inclinationDeg: 1.770,
    bondAlbedo: 0.290,                  // NASA
    phaseDeg: 215
  };

  /* Every major moon of every planet, in metres. Radii are volumetric means,
     a is the mean orbital distance from the parent's centre (JPL satellite
     tables), periodDays is sidereal. Phase is a scene placement angle. */
  var MOONS = [
    { key: 'moon',      name: 'Moon',      parent: 'earth',   radius: 1737400, a: 384400000,   periodDays: 27.321661, inclDeg: 5.145,  albedo: 0.11,  tint: '#9c9c9a', seed: 99,  phase: 310 },
    { key: 'phobos',    name: 'Phobos',    parent: 'mars',    radius: 11267,   a: 9376000,     periodDays: 0.318910,  inclDeg: 1.080,  albedo: 0.071, tint: '#7a736c', seed: 501, phase: 40 },
    { key: 'deimos',    name: 'Deimos',    parent: 'mars',    radius: 6200,    a: 23463000,    periodDays: 1.262441,  inclDeg: 1.790,  albedo: 0.068, tint: '#8a8076', seed: 502, phase: 200 },
    { key: 'io',        name: 'Io',        parent: 'jupiter', radius: 1821600, a: 421700000,   periodDays: 1.769138,  inclDeg: 0.050,  albedo: 0.63,  tint: '#d8c06a', seed: 601, phase: 20 },
    { key: 'europa',    name: 'Europa',    parent: 'jupiter', radius: 1560800, a: 671034000,   periodDays: 3.551181,  inclDeg: 0.470,  albedo: 0.67,  tint: '#cfc3ad', seed: 602, phase: 105 },
    { key: 'ganymede',  name: 'Ganymede',  parent: 'jupiter', radius: 2634100, a: 1070412000,  periodDays: 7.154553,  inclDeg: 0.200,  albedo: 0.43,  tint: '#9a8f82', seed: 603, phase: 190 },
    { key: 'callisto',  name: 'Callisto',  parent: 'jupiter', radius: 2410300, a: 1882709000,  periodDays: 16.689018, inclDeg: 0.192,  albedo: 0.22,  tint: '#6f655c', seed: 604, phase: 275 },
    /* Pan: 34.4 x 31.4 x 20.8 km, so a 14.1 km volume-equivalent radius. It orbits
       inside the Encke gap at 2.2165 Saturn radii — the ring strip is mapped so the
       drawn gap sits there (see buildSaturnRings). */
    { key: 'pan',       name: 'Pan',       parent: 'saturn',  radius: 14100,   a: 133584000,   periodDays: 0.575051,  inclDeg: 0.001,  albedo: 0.50,  tint: '#c6c2b4', seed: 700, phase: 0 },
    { key: 'mimas',     name: 'Mimas',     parent: 'saturn',  radius: 198200,  a: 185539000,   periodDays: 0.942422,  inclDeg: 1.574,  albedo: 0.56,  tint: '#b9b9b9', seed: 701, phase: 10 },
    { key: 'enceladus', name: 'Enceladus', parent: 'saturn',  radius: 252100,  a: 237948000,   periodDays: 1.370218,  inclDeg: 0.009,  albedo: 0.80,  tint: '#e8eef2', seed: 702, phase: 60 },
    { key: 'tethys',    name: 'Tethys',    parent: 'saturn',  radius: 531100,  a: 294619000,   periodDays: 1.887802,  inclDeg: 1.091,  albedo: 0.80,  tint: '#c9ced2', seed: 703, phase: 110 },
    { key: 'dione',     name: 'Dione',     parent: 'saturn',  radius: 561400,  a: 377396000,   periodDays: 2.736915,  inclDeg: 0.019,  albedo: 0.70,  tint: '#c2c2be', seed: 704, phase: 160 },
    { key: 'rhea',      name: 'Rhea',      parent: 'saturn',  radius: 763800,  a: 527108000,   periodDays: 4.518212,  inclDeg: 0.345,  albedo: 0.65,  tint: '#b3b0aa', seed: 705, phase: 210 },
    { key: 'titan',     name: 'Titan',     parent: 'saturn',  radius: 2574700, a: 1221870000,  periodDays: 15.945421, inclDeg: 0.348,  albedo: 0.22,  tint: '#b98f4a', seed: 706, phase: 260 },
    { key: 'iapetus',   name: 'Iapetus',   parent: 'saturn',  radius: 734500,  a: 3560820000,  periodDays: 79.3215,   inclDeg: 15.470, albedo: 0.25,  tint: '#8a8078', seed: 707, phase: 310 },
    { key: 'miranda',   name: 'Miranda',   parent: 'uranus',  radius: 235800,  a: 129900000,   periodDays: 1.413479,  inclDeg: 4.232,  albedo: 0.32,  tint: '#9c9c9c', seed: 801, phase: 30 },
    { key: 'ariel',     name: 'Ariel',     parent: 'uranus',  radius: 578900,  a: 190900000,   periodDays: 2.520379,  inclDeg: 0.260,  albedo: 0.39,  tint: '#c9c9c6', seed: 802, phase: 100 },
    { key: 'umbriel',   name: 'Umbriel',   parent: 'uranus',  radius: 584700,  a: 266000000,   periodDays: 4.144177,  inclDeg: 0.128,  albedo: 0.21,  tint: '#6f6a66', seed: 803, phase: 170 },
    { key: 'titania',   name: 'Titania',   parent: 'uranus',  radius: 788900,  a: 436300000,   periodDays: 8.705872,  inclDeg: 0.340,  albedo: 0.27,  tint: '#a8a199', seed: 804, phase: 240 },
    { key: 'oberon',    name: 'Oberon',    parent: 'uranus',  radius: 761400,  a: 583500000,   periodDays: 13.463239, inclDeg: 0.058,  albedo: 0.23,  tint: '#8f877e', seed: 805, phase: 300 },
    { key: 'triton',    name: 'Triton',    parent: 'neptune', radius: 1353400, a: 354759000,   periodDays: 5.876854,  inclDeg: 156.885, albedo: 0.76, tint: '#cbbfae', seed: 901, phase: 80 },
    { key: 'proteus',   name: 'Proteus',   parent: 'neptune', radius: 210000,  a: 117647000,   periodDays: 1.122315,  inclDeg: 0.524,  albedo: 0.10,  tint: '#6a6a68', seed: 902, phase: 230 }
  ];

  // Real equirectangular global maps for the moons (USGS Astrogeology
  // simple-cylindrical mosaics via WMS, and JPL Voyager maps for the Uranian
  // moons). Values are albedo-scaled from each map's measured mean luminance.
  var MOON_TEX = {
    io: 'moons/io.jpg',
    europa: 'moons/europa.jpg',
    ganymede: 'moons/ganymede.jpg',
    callisto: 'moons/callisto.jpg',
    phobos: 'moons/phobos.jpg',
    deimos: 'moons/deimos.jpg',
    mimas: 'moons/mimas.jpg',
    enceladus: 'moons/enceladus.jpg',
    tethys: 'moons/tethys.jpg',
    dione: 'moons/dione.jpg',
    rhea: 'moons/rhea.jpg',
    titan: 'moons/titan.jpg',
    iapetus: 'moons/iapetus.jpg',
    triton: 'moons/triton_cap.jpg',
    miranda: 'moons/urania_miranda.jpg',
    ariel: 'moons/urania_ariel.jpg',
    umbriel: 'moons/urania_umbriel.jpg',
    titania: 'moons/urania_titania.jpg',
    oberon: 'moons/urania_oberon.jpg',
    proteus: 'moons/proteus.jpg',
    pan: 'moons/pan.jpg'
  };
  var MOON_SCALE = {
    io: 1.599, europa: 2.045, ganymede: 4.838, callisto: 4.116,
    phobos: 0.261, deimos: 0.217, mimas: 3.218, enceladus: 2.883,
    tethys: 4.063, dione: 3.206, rhea: 3.493, titan: 0.819,
    iapetus: 1.105, triton: 1.000, miranda: 1.813, ariel: 2.008,
    umbriel: 1.918, titania: 1.708, oberon: 1.746, proteus: 1.251,
    pan: 1.001
  };

  // reference point for the lighting model's future reach
  var PLUTO = {
    semiMajorAxis: 5869656000000.0,     // NASA 5869.656e6 km
    solarIrradiance: 0.873             // NASA W/m^2
  };

  var D2R = Math.PI / 180;
  var V3 = THREE.Vector3;

  /* The page's only DOM dependency inside the ephemeris core. dist/ephemeris.mjs
     (the Node build of 01+02+03) injects a three-line stand-in for it and serves
     the same base64 out of the built index.html, so the CI test decodes the
     bytes that actually ship. */
  function vsopBase64() {
    return document.getElementById('vsop-data').textContent.trim();
  }

