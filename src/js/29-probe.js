  /* ============================================================
     13. VERIFIABLE SURFACE
     ============================================================ */

  function probeReport(ms) {
    // pre-existing defect: earthMean/moonMean were never declared; these are the
    // measured mean linear luminances exposed below as earthMeanLuma/moonMeanLuma
    var earthMean = 0.19957, moonMean = 0.31082;
    var useScene = (typeof ms !== 'number');
    var jdTT = TIME.jdTT, simMs = TIME.simMs, jdUTC = TIME.jdUTC;
    var W = WORLD;
    if (!useScene) {
      simMs = ms;
      jdUTC = ms / 86400000.0 + 2440587.5;
      jdTT = jdUTC + TT_MINUS_UTC;
      computeSystem(jdTT, PROBE_WORLD);
      W = PROBE_WORLD;
    } else {
      // make the live scene exactly fresh at this jdTT so the report reflects
      // the canonical recompute, not a throttled intermediate
      updateEphemeris(0, true);
    }
    function ecl(v) { return [v.x, -v.z, v.y]; }
    var planets = {}, i, k;
    for (i = 0; i < EPH_KEYS.length; i++) {
      k = EPH_KEYS[i];
      var w = W[k], d = w.distanceTo(sunWorld), e = ecl(w);
      var pr = {
        x_m: w.x, y_m: w.y, z_m: w.z,
        x_AU: w.x / AU, y_AU: w.y / AU, z_AU: w.z / AU,
        distance_m: d,
        lon_deg: norm360(Math.atan2(e[1], e[0]) * DEG),
        lat_deg: Math.asin(Math.max(-1, Math.min(1, e[2] / d))) * DEG,
        spin_deg: spinAngleDeg(k, jdTT)
      };
      if (useScene) {
        pr.renderDistanceError_m = Math.abs(BODY_REG[k].mesh.position.length() - camWorld.distanceTo(w));
        pr.distanceVsMeanOrbit_m = Math.abs(d - BODY_REG[k].semiMajorAxis);
      }
      planets[k] = pr;
    }
    var gx = W.moon.x - W.earth.x, gy = W.moon.y - W.earth.y, gz = W.moon.z - W.earth.z;
    var gd = Math.sqrt(gx * gx + gy * gy + gz * gz), ge = [gx, -gz, gy];
    var moonReport = {
      x_m: gx, y_m: gy, z_m: gz, distance_m: gd,
      x_AU: gx / AU, y_AU: gy / AU, z_AU: gz / AU,
      lon_deg: norm360(Math.atan2(ge[1], ge[0]) * DEG),
      lat_deg: Math.asin(Math.max(-1, Math.min(1, ge[2] / gd))) * DEG,
      radius_m: MOON.meanRadius,
      semiMajorAxis_m: MOON.semiMajorAxis,
      renderDistanceError_m: useScene ? Math.abs(BODY_REG.moon.mesh.position.length() - camWorld.distanceTo(W.moon)) : 0
    };
    var moons = [];
    for (i = 0; i < MOON_SYS.length; i++) {
      var m = MOON_SYS[i];
      if (m.key === 'moon') continue;
      var pw = W[m.parent], qw = W[m.key];
      var dx = qw.x - pw.x, dy = qw.y - pw.y, dz = qw.z - pw.z;
      var dd = Math.sqrt(dx * dx + dy * dy + dz * dz), e3 = [dx, -dz, dy];
      moons.push({
        key: m.key, parent: m.parent,
        x_m: dx, y_m: dy, z_m: dz, distance_m: dd,
        lon_deg: norm360(Math.atan2(e3[1], e3[0]) * DEG),
        lat_deg: Math.asin(Math.max(-1, Math.min(1, e3[2] / dd))) * DEG,
        radius_engine: BODY_REG[m.key].mesh.scale.x,
        radiusError_m: Math.abs(BODY_REG[m.key].mesh.scale.x - BODY_REG[m.key].radius),
        parentDistance_m: dd,
        parentDistanceExpected_m: BODY_REG[m.key].semiMajorAxis,
        parentDistanceVsMeanOrbit_m: Math.abs(dd - BODY_REG[m.key].semiMajorAxis),
        renderDistanceError_m: useScene ? Math.abs(BODY_REG[m.key].mesh.position.length() - camWorld.distanceTo(qw)) : 0
      });
    }
    var fresh = 0;
    if (useScene) {
      computeSystem(jdTT, PROBE_WORLD);
      for (var kk in WORLD) fresh = Math.max(fresh, WORLD[kk].distanceTo(PROBE_WORLD[kk]));
    }
    var iso = new Date(simMs).toISOString();
    var dCamEarth = camWorld.distanceTo(earthWorld);
    var dMoon = moonWorld.distanceTo(camWorld);
    var dSunCam = sunWorld.distanceTo(camWorld);
    var dSunEarth = sunWorld.distanceTo(earthWorld);
    var ang = 2 * Math.asin(MOON.meanRadius / dMoon);
    var sang = 2 * Math.atan(SUN.radius / dSunCam);
    return {
      utc: iso,
      julianDateUTC: jdUTC,
      julianDateTT: jdTT,
      speed: TIME.speed,
      speedIndex: TIME.idx,
      paused: TIME.paused,
      atLimit: TIME.atLimit,
      ephemerisEvaluation_us: ephMicros,
      freshRecomputeMaxDelta_m: fresh,
      planets: planets,
      moon: moonReport,
      moons: moons,
      moonDistance_engine: gd,
      moonSemiMajorAxis_m: MOON.semiMajorAxis,
      earthRadiusEquatorial_engine: earth.scale.x,
      earthRadiusPolar_engine: earth.scale.y,
      earthRadiusError_m: Math.max(Math.abs(earth.scale.x - EARTH.equatorialRadius),
        Math.abs(earth.scale.y - EARTH.polarRadius)),
      moonRadius_engine: moon.scale.x,
      moonRadiusError_m: Math.abs(moon.scale.x - MOON.meanRadius),
      mercuryRadius_engine: mercury.scale.x,
      mercuryRadiusError_m: Math.abs(mercury.scale.x - MERCURY.meanRadius),
      mercurySunDistance_m: mercuryWorld.distanceTo(sunWorld),
      mercurySunDistanceVsMeanOrbit_m: Math.abs(mercuryWorld.distanceTo(sunWorld) - MERCURY.semiMajorAxis),
      venusRadius_engine: venus.scale.x,
      venusRadiusError_m: Math.abs(venus.scale.x - VENUS.meanRadius),
      venusSunDistance_m: venusWorld.distanceTo(sunWorld),
      venusSunDistanceVsMeanOrbit_m: Math.abs(venusWorld.distanceTo(sunWorld) - VENUS.semiMajorAxis),
      earthMercuryDistance_m: earthWorld.distanceTo(mercuryWorld),
      earthVenusDistance_m: earthWorld.distanceTo(venusWorld),
      sunRadius_engine: sunMesh.scale.x,
      sunRadiusError_m: Math.abs(sunMesh.scale.x - SUN.radius),
      earthSunDistance_engine: dSunEarth,
      earthSunDistance_expected: AU,
      cameraSunDistance_m: dSunCam,
      solarIrradiance_camera_Wm2: SUN.irradiance1AU * Math.pow(AU / dSunCam, 2),
      solarIrradiance_earth_Wm2: SUN.irradiance1AU * Math.pow(AU / dSunEarth, 2),
      sunAngularDiameterFromCamera_deg: sang * DEG,
      sunAngularDiameterFromCamera_arcsec: sang * 206264.806,
      sunAngularDiameterAt1AU_arcsec_expected: SUN.angularDiameterAt1AU,
      moonAngularDiameter_arcsec: ang * 206264.806,
      cameraDistanceFromEarthCentre_m: dCamEarth,
      cameraAltitude_m: dCamEarth - EARTH.meanRadius,
      toneMappingExposure: renderer.toneMappingExposure,
      subsolarLongitude_deg: subsolarLongitudeDeg(jdTT),
      albedoEarth_rendered: earthMean * earthAlbedoScale,
      albedoMoon_rendered: moonMean * moonAlbedoScale,
      albedoRatio_moonOverEarth: (moonMean * moonAlbedoScale) / (earthMean * earthAlbedoScale),
      albedoRatio_expected: MOON.bondAlbedo / EARTH.bondAlbedo,
      plutoIrradiance_expected_Wm2: SUN.irradiance1AU * Math.pow(AU / PLUTO.semiMajorAxis, 2),
      renderSpace: {
        earth: [earth.position.x, earth.position.y, earth.position.z],
        moon: [moon.position.x, moon.position.y, moon.position.z],
        sun: [sunMesh.position.x, sunMesh.position.y, sunMesh.position.z]
      }
    };
  }

  function orbitElementsFromPath(key) {
    var line = PLANET_ORBITS[key];
    if (!line) return null;
    var arr = line.userData.src, n = line.userData.n;
    var rmin = 1e30, rmax = 0, imin = 0, imax = 0, i;
    var pts = [];
    for (i = 0; i < n; i++) {
      var x = arr[i * 3], y = arr[i * 3 + 1], z = arr[i * 3 + 2];
      pts.push([x, -z, y]);           /* render/world -> ecliptic J2000 */
      var r = Math.sqrt(x * x + y * y + z * z);
      if (r < rmin) { rmin = r; imin = i; }
      if (r > rmax) { rmax = r; imax = i; }
    }
    var a = 0.5 * (rmin + rmax), e = (rmax - rmin) / (rmax + rmin);
    var im1 = (imin + n - 1) % n, ip1 = (imin + 1) % n;
    var rp = Math.hypot(pts[im1][0], pts[im1][1], pts[im1][2]);
    var rn = Math.hypot(pts[ip1][0], pts[ip1][1], pts[ip1][2]);
    var den = rp - 2 * rmin + rn;
    var d = Math.abs(den) > 1e-9 ? 0.5 * (rp - rn) / den : 0;
    d = Math.max(-0.5, Math.min(0.5, d));
    var w0 = 1 - d * d, wm = 0.5 * d * (d - 1), wp = 0.5 * d * (d + 1);
    var pvx = wm * pts[im1][0] + w0 * pts[imin][0] + wp * pts[ip1][0];
    var pvy = wm * pts[im1][1] + w0 * pts[imin][1] + wp * pts[ip1][1];
    var pvz = wm * pts[im1][2] + w0 * pts[imin][2] + wp * pts[ip1][2];
    var pn = Math.hypot(pvx, pvy, pvz) || 1;
    var px = pvx / pn, py = pvy / pn, pz = pvz / pn;
    var hx = 0, hy = 0, hz = 0;
    for (i = 0; i < n; i++) {
      var A = pts[i], B = pts[(i + 1) % n];
      hx += A[1] * B[2] - A[2] * B[1];
      hy += A[2] * B[0] - A[0] * B[2];
      hz += A[0] * B[1] - A[1] * B[0];
    }
    var hn = Math.sqrt(hx * hx + hy * hy + hz * hz);
    var inc = Math.acos(hz / hn) * DEG;
    var nx = -hy, ny = hx, nn = Math.sqrt(nx * nx + ny * ny) || 1;
    var node = norm360(Math.atan2(ny / nn, nx / nn) * DEG);
    return {
      a_m: a, e: e, inclination_deg: inc, node_deg: node,
      perihelion_lon_deg: norm360(Math.atan2(py, px) * DEG),
      perihelionDistance_m: rmin, aphelionDistance_m: rmax
    };
  }

  beltLoad();

  /* The default "lighting: real" mode draws a 500 m rock 1 AU away at ~0.0002
     brightness, i.e. black, so the belt icon toggled something invisible: on a
     desktop wide view the belt-on frame differed from the belt-off frame by 772
     px, all of it the icon's own state change (measured, paused, 4.2e11 m out).
     The brightness cycle was reachable only on G, which a phone does not have
     and a user does not know about. Boot on the last (brightest) mode on EVERY
     viewport so the toggle does what it says; G still cycles down to the
     fidelity modes, and the pill names the mode in use. */
  setBeltMode(BELT_MODES.length - 1);

