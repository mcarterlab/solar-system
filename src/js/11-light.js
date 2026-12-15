  /* ============================================================
     6. LIGHT — the Sun, and nothing else
     PointLight with decay 2 => irradiance falls as 1/d^2, exactly
     as it should. There is no ambient fill: the night side of
     every body is genuinely dark.
     ============================================================ */

  var SUN_IRRADIANCE_1AU = 3.5;         // renderer units; calibrated so 1 AU exposes to ~0.7
  var sunLight = new THREE.PointLight(0xfff6ea, SUN_IRRADIANCE_1AU * AU * AU, 0, 2);
  scene.add(sunLight);

  // The photosphere's own surface brightness is fixed by physics, so the disc
  // carries a huge radiance: it stays blown-out white whether the exposure is
  // set for Earth or for Pluto (or for standing 4 solar radii away).
  var SUN_SURFACE_EMISSION = 62.94e6;   // W/m^2 at the photosphere (NASA)
  var sunRadiance = (SUN_SURFACE_EMISSION / SUN.irradiance1AU) * SUN_IRRADIANCE_1AU;
  sunMesh.material.color = new THREE.Color(0xfff8ee).multiplyScalar(sunRadiance);

  var BODY_REG = {
    sun:     { label: 'Sun',     mesh: sunMesh, world: sunWorld,     radius: SUN.radius },
    mercury: { label: 'Mercury', mesh: mercury, world: mercuryWorld, radius: MERCURY.meanRadius },
    venus:   { label: 'Venus',   mesh: venus,   world: venusWorld,   radius: VENUS.meanRadius },
    earth:   { label: 'Earth',   mesh: earth,   world: earthWorld,   radius: EARTH.meanRadius },
    mars:    { label: 'Mars',    mesh: mars,    world: marsWorld,    radius: MARS.meanRadius, eq: MARS.equatorialRadius, polar: MARS.polarRadius, semiMajorAxis: MARS.semiMajorAxis },
    jupiter: { label: 'Jupiter', mesh: jupiter, world: jupiterWorld, radius: JUPITER.meanRadius, eq: JUPITER.equatorialRadius, polar: JUPITER.polarRadius, semiMajorAxis: JUPITER.semiMajorAxis },
    saturn:  { label: 'Saturn',  mesh: saturn,  world: saturnWorld,  radius: SATURN.meanRadius, eq: SATURN.equatorialRadius, polar: SATURN.polarRadius, semiMajorAxis: SATURN.semiMajorAxis },
    uranus:  { label: 'Uranus',  mesh: uranus,  world: uranusWorld,  radius: URANUS.meanRadius, eq: URANUS.equatorialRadius, polar: URANUS.polarRadius, semiMajorAxis: URANUS.semiMajorAxis },
    neptune: { label: 'Neptune', mesh: neptune, world: neptuneWorld, radius: NEPTUNE.meanRadius, eq: NEPTUNE.equatorialRadius, polar: NEPTUNE.polarRadius, semiMajorAxis: NEPTUNE.semiMajorAxis },
    moon:    { label: 'Moon',    mesh: moon,    world: moonWorld,    radius: MOON.meanRadius, parent: 'earth' }
  };

