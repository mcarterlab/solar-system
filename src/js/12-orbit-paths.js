  /* ============================================================
     7b. ORBIT PATHS — true-radius circles, drawn faint so the
     gaps between the inner planets read at a glance.
     ============================================================ */

  /* ============================================================
     7b. ORBIT PATHS — true osculating ellipses.
     Planet paths sample the ephemeris over one revolution; they are
     rebuilt only after the simulation date jumps several years.
     Moon paths are the mean Kepler ellipses used for their positions.
     ============================================================ */

  var ORBIT_MAX_N = 1024;
  /* Orbit paths are drawn as LineSegments and re-clipped to the camera frustum
     every frame (see refreshOrbitLines). A closed LineLoop draws even the part
     of an orbit that sweeps behind or right past the eye, and that near-camera
     vertex projects to a near-infinite screen point -- the small "kink"/spike
     seen when the whole system is on screen. Dropping any segment whose end
     projects outside the viewport removes the spike without touching the
     on-screen arc.

     SAMPLE DENSITY is not a constant. A polyline chord spanning a turn angle
     dt deviates from the true arc by the sagitta ~ r*dt^2/8, so a fixed
     128-sample ellipse leaves Mercury's path ~17,000 km off the real ellipse --
     visibly polygonal at close range. The count is chosen from that deviation
     projected to the screen, inside a cap set by the camera-distance class:
       inner planets, and any orbit whose centre is within 1e9 m of the camera:
         512..1024 samples
       everything else (outer planets seen at system scale): 64..256 samples
     The count changes only when the class changes (see updateOrbitDensity) --
     never inside refreshOrbitLines, since a resample rewrites the whole path. */
  var ORBIT_DENSITY = {
    innerMin: 512, innerMax: 1024,
    outerMin: 64, outerMax: 256,
    closeRange_m: 1e9,
    pixelBudget: 0.35            // max sagitta the polyline may show, in pixels
  };
  var ORBIT_LINES = [];
  function makeOrbitLine(color, opacity) {
    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(ORBIT_MAX_N * 2 * 3), 3));
    geo.setDrawRange(0, 0);
    var mat = new THREE.LineBasicMaterial({
      color: color, transparent: true, opacity: opacity,
      depthWrite: false, toneMapped: false
    });
    var line = new THREE.LineSegments(geo, mat);
    line.frustumCulled = false;
    line.renderOrder = -1;
    line.userData.orbitPath = true;
    /* samples stay in double precision: the path spans 1e8..1e13 m and the
       sagitta budget is a few hundred km, which float32 cannot resolve */
    line.userData.src = new Float64Array(ORBIT_MAX_N * 3);
    line.userData.n = ORBIT_DENSITY.innerMin;
    line.userData.rMean = 0;
    scene.add(line);
    ORBIT_LINES.push(line);
    return line;
  }

  var PLANET_ORBITS = {
    mercury: makeOrbitLine(0x7f9bb8, 0.16),
    venus:   makeOrbitLine(0x9aa8b8, 0.14),
    earth:   makeOrbitLine(0x6f9ccc, 0.16),
    mars:    makeOrbitLine(0xb07a58, 0.17),
    jupiter: makeOrbitLine(0xa08c6a, 0.16),
    saturn:  makeOrbitLine(0xa89a74, 0.15),
    uranus:  makeOrbitLine(0x7fa8b0, 0.14),
    neptune: makeOrbitLine(0x6a86b8, 0.14)
  };

  var ORBIT_EPOCH = -1e9;
  var _orbTmp = [0, 0, 0];
  /* mean orbital radius of the samples just written: the curvature scale the
     sagitta budget is evaluated against */
  function orbitPathStats(line, n) {
    var src = line.userData.src, s = 0, i, x, y, z;
    for (i = 0; i < n; i++) {
      x = src[i * 3]; y = src[i * 3 + 1]; z = src[i * 3 + 2];
      s += Math.sqrt(x * x + y * y + z * z);
    }
    line.userData.rMean = n > 0 ? s / n : 0;
  }
  /* write n samples of a planet's path through the current instant: sample n/2
     is "now", which keeps the body sitting on its own line at any density */
  function planetSampler(line, p) {
    return function (n) {
      var src = line.userData.src, P = EPH_PERIOD_DAYS[p], k;
      for (k = 0; k < n; k++) {
        var jd = TIME.jdTT + (k / n - 0.5) * P;
        vsopXYZ(p, (jd - J2000) / 365250.0, _orbTmp);
        src[k * 3] = _orbTmp[0] * AU;
        src[k * 3 + 1] = _orbTmp[2] * AU;
        src[k * 3 + 2] = -_orbTmp[1] * AU;
      }
      orbitPathStats(line, n);
    };
  }
  function setOrbitSamples(line, n) {
    n = Math.max(3, Math.min(ORBIT_MAX_N, n | 0));
    line.userData.n = n;
    line.userData.sampler(n);
    markOrbitClosed(line);
  }
  /* pixels per radian of screen angle at the current canvas size */
  function orbitPixelsPerRadian() {
    var h = (renderer && renderer.domElement) ? renderer.domElement.clientHeight : 900;
    return Math.max(1, (h * 0.5) / Math.tan(FOV * Math.PI / 360));
  }
  /* distance from the camera to the NEAREST part of the path -- that, not the
     distance to the orbit centre, is where a chord's sagitta is visible. The
     render camera sits at the origin and a path point is .position + src, so
     this is a plain min over a coarse stride of the samples (the class decision
     only needs a factor of two). Before the first placeBodies() the position is
     still zero and the geometry means nothing: report a system-scale distance. */
  function orbitCameraDistance(line) {
    var p = line.position;
    if (p.x === 0 && p.y === 0 && p.z === 0) return 1e13;
    var src = line.userData.src, n = line.userData.n || 0;
    var stride = n > 160 ? 8 : 1, best = Infinity, k, x, y, z, d2;
    for (k = 0; k < n; k += stride) {
      x = src[k * 3] + p.x; y = src[k * 3 + 1] + p.y; z = src[k * 3 + 2] + p.z;
      d2 = x * x + y * y + z * z;
      if (d2 < best) best = d2;
    }
    return best === Infinity ? 1e13 : Math.sqrt(best);
  }
  /* smallest sample count that keeps the chord sagitta inside the pixel budget,
     rounded up to a power of two and clamped to the camera-distance class cap.
     Powers of two are the hysteresis: a slow zoom cannot resample every frame. */
  function orbitSamplesFor(line, camDist) {
    var lo = ORBIT_DENSITY.outerMin, hi = ORBIT_DENSITY.outerMax, n, r;
    if (line.userData.inner || camDist <= ORBIT_DENSITY.closeRange_m) {
      lo = ORBIT_DENSITY.innerMin; hi = ORBIT_DENSITY.innerMax;
    }
    r = line.userData.rMean || 1e11;
    // sagitta s ~ r*pi^2/(2 n^2); allow s such that it stays under pixelBudget
    var allowed = ORBIT_DENSITY.pixelBudget * Math.max(camDist, 1) / orbitPixelsPerRadian();
    n = Math.PI * Math.sqrt(r / (2 * Math.max(allowed, 1)));
    n = Math.pow(2, Math.ceil(Math.log(Math.max(n, lo)) / Math.LN2));
    return Math.max(lo, Math.min(hi, n));
  }
  /* one cheap check per frame: resample a path only when its density class
     changes. This is the ONLY place a path is rebuilt for density -- never in
     refreshOrbitLines(), which runs every frame. */
  function updateOrbitDensity() {
    var changed = false;
    for (var li = 0; li < ORBIT_LINES.length; li++) {
      var line = ORBIT_LINES[li];
      if (!line.userData.sampler) continue;
      var n = orbitSamplesFor(line, orbitCameraDistance(line));
      if (n === line.userData.densityKey) continue;
      line.userData.densityKey = n;
      if (n === line.userData.n) continue;
      setOrbitSamples(line, n);
      changed = true;
    }
    if (changed) refreshOrbitLines();
  }
  function buildPlanetPaths(jdTT) {
    for (var p = 0; p < 8; p++) {
      var line = PLANET_ORBITS[EPH_KEYS[p]];
      if (!line.userData.sampler) line.userData.sampler = planetSampler(line, p);
      line.userData.inner = p < 4;               // mercury, venus, earth, mars
      line.userData.densityKey = null;
      setOrbitSamples(line, orbitSamplesFor(line, orbitCameraDistance(line)));
    }
    ORBIT_EPOCH = jdTT;
    refreshOrbitLines();
  }
  /* Rebuild the drawn segments of every orbit line, keeping only those whose
     both ends are in front of the camera and project inside the viewport. This
     is what turns the closed loop into a clean visible arc and drops the near-
     eye spike. Cheap: ~a few thousand points a frame. */
  var _obA = { x: 0, y: 0, z: 0, w: 0, nx: 0, ny: 0 };
  var _obB = { x: 0, y: 0, z: 0, w: 0, nx: 0, ny: 0 };
  function _projPt(mw, pm, X, Y, Z, o) {
    var vx = mw[0] * X + mw[4] * Y + mw[8] * Z + mw[12];
    var vy = mw[1] * X + mw[5] * Y + mw[9] * Z + mw[13];
    var vz = mw[2] * X + mw[6] * Y + mw[10] * Z + mw[14];
    var w = pm[3] * vx + pm[7] * vy + pm[11] * vz + pm[15];
    o.x = X; o.y = Y; o.z = Z; o.w = w;
    if (w > 1e-6) {
      o.nx = (pm[0] * vx + pm[4] * vy + pm[8] * vz + pm[12]) / w;
      o.ny = (pm[1] * vx + pm[5] * vy + pm[9] * vz + pm[13]) / w;
    }
    return o;
  }
  function refreshOrbitLines() {
    var cam = camera;
    if (!cam) return;
    var mw = cam.matrixWorldInverse.elements, pm = cam.projectionMatrix.elements;
    var K = 1.5;                                  // allow a little overshoot past the edge
    for (var li = 0; li < ORBIT_LINES.length; li++) {
      var line = ORBIT_LINES[li];
      var src = line.userData.src, n = line.userData.n;
      if (!src || !n) continue;
      // a hidden orbit (moons switched off, or the camera too close to a planet)
      // costs nothing: skip its projection work entirely
      if (!line.visible) { line.geometry.setDrawRange(0, 0); continue; }
      var attr = line.geometry.attributes.position, arr = attr.array;
      var px = line.position.x, py = line.position.y, pz = line.position.z;
      var R = Math.sqrt(px * px + py * py + pz * pz);   // camera -> orbit centre
      var nearMargin = R > 0 ? R * 0.01 : 1;            // drop the near-eye cusp
      var cnt = 0;
      // an "open" path (one whose last sample does not meet its first) must not
      // be closed with a wrap segment -- that chord is the Z-shaped notch seen
      // opposite the body. Skip the wrap edge for open paths.
      var edges = line.userData.closed === false ? n - 1 : n;
      for (var k = 0; k < edges; k++) {
        var j = (k + 1) % n;
        // world position of each sample (orbit is heliocentric/relative; the line
        // carries its own translation in .position, applied by the renderer)
        var awx = src[k * 3] + px, awy = src[k * 3 + 1] + py, awz = src[k * 3 + 2] + pz;
        var bwx = src[j * 3] + px, bwy = src[j * 3 + 1] + py, bwz = src[j * 3 + 2] + pz;
        var A = _projPt(mw, pm, awx, awy, awz, _obA);
        var B = _projPt(mw, pm, bwx, bwy, bwz, _obB);
        if (A.w <= nearMargin && B.w <= nearMargin) continue;   // whole edge behind the near plane
        if (A.w > nearMargin && B.w > nearMargin) {
          // fully in front: draw the whole edge (GPU clips at the screen edges)
          arr[cnt * 3] = src[k * 3]; arr[cnt * 3 + 1] = src[k * 3 + 1]; arr[cnt * 3 + 2] = src[k * 3 + 2]; cnt++;
          arr[cnt * 3] = src[j * 3]; arr[cnt * 3 + 1] = src[j * 3 + 1]; arr[cnt * 3 + 2] = src[j * 3 + 2]; cnt++;
        } else {
          // straddles the near plane: clip at w = nearMargin, keep the front part.
          // store LOCAL coordinates (world - line.position) so the object's own
          // translation is not applied twice.
          var t = (nearMargin - A.w) / (B.w - A.w);
          var lx = (src[k * 3] + (src[j * 3] - src[k * 3]) * t);
          var ly = (src[k * 3 + 1] + (src[j * 3 + 1] - src[k * 3 + 1]) * t);
          var lz = (src[k * 3 + 2] + (src[j * 3 + 2] - src[k * 3 + 2]) * t);
          if (A.w > nearMargin) {
            arr[cnt * 3] = src[k * 3]; arr[cnt * 3 + 1] = src[k * 3 + 1]; arr[cnt * 3 + 2] = src[k * 3 + 2]; cnt++;
            arr[cnt * 3] = lx; arr[cnt * 3 + 1] = ly; arr[cnt * 3 + 2] = lz; cnt++;
          } else {
            arr[cnt * 3] = lx; arr[cnt * 3 + 1] = ly; arr[cnt * 3 + 2] = lz; cnt++;
            arr[cnt * 3] = src[j * 3]; arr[cnt * 3 + 1] = src[j * 3 + 1]; arr[cnt * 3 + 2] = src[j * 3 + 2]; cnt++;
          }
        }
      }
      attr.needsUpdate = true;
      line.geometry.setDrawRange(0, cnt);
    }
  }
  // decide whether a sampled orbit actually closes on itself. Paths built over
  // a period that is not an exact repeat (e.g. the Moon over an anomalistic
  // month) leave a gap between the last and first sample; flagging those stops
  // the loop from drawing a chord across the gap.
  function markOrbitClosed(line) {
    var s = line.userData.src, n = line.userData.n;
    if (!s || n < 3) { line.userData.closed = true; return; }
    var steps = [], k, dx, dy, dz;
    for (k = 0; k < n - 1; k++) {
      dx = s[k * 3] - s[(k + 1) * 3];
      dy = s[k * 3 + 1] - s[(k + 1) * 3 + 1];
      dz = s[k * 3 + 2] - s[(k + 1) * 3 + 2];
      steps.push(Math.sqrt(dx * dx + dy * dy + dz * dz));
    }
    var seam = Math.sqrt(
      Math.pow(s[0] - s[(n - 1) * 3], 2) +
      Math.pow(s[1] - s[(n - 1) * 3 + 1], 2) +
      Math.pow(s[2] - s[(n - 1) * 3 + 2], 2));
    steps.sort(function (a, b) { return a - b; });
    var med = steps[Math.floor(steps.length / 2)] || 1e-9;
    line.userData.closed = seam <= med * 1.5;
  }
  function maybeRebuildOrbits() {
    if (Math.abs(TIME.jdTT - ORBIT_EPOCH) > 5 * 365.25) buildPlanetPaths(TIME.jdTT);
  }
  function updateOrbitVisibility() {
    for (var key in PLANET_ORBITS) {
      var b = BODY_REG[key];
      if (!b) continue;
      PLANET_ORBITS[key].visible = camWorld.distanceTo(b.world) > b.radius * 40;
    }
  }
  // orbit polylines are re-clipped whenever the camera or object positions move

  /* Earth's Moon: sample the ELP series over one sidereal month, which closes */
  var MOON_PATH_PERIOD = 27.321661;
  var orbitMoon = (function () {
    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(ORBIT_MAX_N * 2 * 3), 3));
    geo.setDrawRange(0, 0);
    var mat = new THREE.LineBasicMaterial({
      color: 0x8898aa, transparent: true, opacity: 0.13,
      depthWrite: false, toneMapped: false
    });
    var line = new THREE.LineSegments(geo, mat);
    line.frustumCulled = false; line.renderOrder = -1; line.userData.orbitPath = true;
    line.userData.src = new Float64Array(ORBIT_MAX_N * 3);
    line.userData.n = ORBIT_DENSITY.innerMin;
    line.userData.rMean = 0;
    line.userData.inner = true;             // Earth's Moon is always a close-range path
    line.userData.sampler = function (n) {
      var src = line.userData.src, k;
      for (k = 0; k < n; k++) {
        var jd = TIME.jdTT + (k / n - 0.5) * MOON_PATH_PERIOD;
        lunarGeocentric(jd, _moonGeo);
        src[k * 3] = _moonGeo[0];
        src[k * 3 + 1] = _moonGeo[2];
        src[k * 3 + 2] = -_moonGeo[1];
      }
      // snap the last sample onto the first: the loop closes exactly (zero wrap
      // edge) at the cost of one collapsed sample span, whose chord deviates
      // from the true arc by ~4 sagittae -- metres at any density we use, and
      // far cheaper than an open seam
      src[(n - 1) * 3] = src[0];
      src[(n - 1) * 3 + 1] = src[1];
      src[(n - 1) * 3 + 2] = src[2];
      orbitPathStats(line, n);
    };
    scene.add(line);
    ORBIT_LINES.push(line);
    return line;
  })();
  function buildMoonPath(jdTT) {
    orbitMoon.userData.densityKey = null;
    setOrbitSamples(orbitMoon, orbitSamplesFor(orbitMoon, orbitCameraDistance(orbitMoon)));
    refreshOrbitLines();
  }

  function makeMoonOrbitLine(el) {
    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(ORBIT_MAX_N * 2 * 3), 3));
    geo.setDrawRange(0, 0);
    var mat = new THREE.LineBasicMaterial({
      color: 0x8898aa, transparent: true, opacity: 0.09,
      depthWrite: false, toneMapped: false
    });
    var line = new THREE.LineSegments(geo, mat);
    line.frustumCulled = false; line.renderOrder = -1; line.userData.orbitPath = true;
    line.userData.src = new Float64Array(ORBIT_MAX_N * 3);
    line.userData.n = ORBIT_DENSITY.outerMin;
    line.userData.rMean = 0;
    line.userData.inner = false;            // a satellite orbit earns density by proximity
    line.userData.sampler = function (n) {
      var src = line.userData.src, P = el.P_days, k;
      for (k = 0; k < n; k++) {
        moonRelative(el, el.epochJD + (k / n) * P, _rel);
        src[k * 3] = _rel[0]; src[k * 3 + 1] = _rel[1]; src[k * 3 + 2] = _rel[2];
      }
      orbitPathStats(line, n);
    };
    scene.add(line);
    ORBIT_LINES.push(line);
    setOrbitSamples(line, orbitSamplesFor(line, orbitCameraDistance(line)));
    return line;
  }

  /* ---- Pan's shape: a triaxial ellipsoid with the equatorial ridge --------
     Radii 17.2 x 15.4 x 10.4 km (Cassini 2017 / Thomas 2013): the body is a
     flattened disc, not a sphere. The ridge stands 1.5 km above the surface
     over most of the equator and reaches about 4 km at 0 deg west longitude
     (the sub-Saturn point), which is where the infalling ring material peaked.
     Built in units of the 14.1 km mean radius so the existing scale-by-radius
     still holds; the equatorial silhouette then comes out 1.29-1.55 mean radii,
     which is what Cassini saw. */
  function panGeometry() {
    var R = 14100.0;
    var cz = 10400.0 / R;
    var geo = new THREE.SphereGeometry(1, 192, 96);
    var pos = geo.attributes.position, v = new V3(), i;
    for (i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).normalize();
      var lat = Math.asin(Math.max(-1, Math.min(1, v.y)));
      var lon = Math.atan2(v.z, v.x);
      var peak = Math.max(0, Math.cos(lon));
      var hkm = (1.5 + 2.5 * Math.pow(peak, 8)) * Math.exp(-Math.pow(lat / 0.10, 2));
      var ex = (17200.0 + hkm * 1000.0) / R;      // equatorial semi-axes grow by the ridge
      var ez = (15400.0 + hkm * 1000.0) / R;
      pos.setXYZ(i, ex * v.x, cz * v.y, ez * v.z);
    }
    pos.needsUpdate = true;
    geo.computeVertexNormals();
    return geo;
  }

  /* ---- every moon, built from MOONS: true radius, true orbit ---- */
  var MOON_SYS = [];
  (function buildMoonSystems() {
    var labelsHost = document.getElementById('labels');
    var hudHost = document.getElementById('hud');
    for (var i = 0; i < MOONS.length; i++) {
      var m = MOONS[i], mesh, world, orbit;
      if (m.key === 'moon') {
        mesh = moon; world = moonWorld; orbit = orbitMoon;
      } else {
        world = MOON_WORLDS[m.key];
        var mat, sc;
        if (MOON_TEX[m.key]) {
          // real global mosaic (USGS Astrogeology simple-cylindrical WMS / JPL Voyager)
          sc = MOON_SCALE[m.key];
          mat = new THREE.MeshStandardMaterial({ map: img(TEX + MOON_TEX[m.key], true), roughness: 1.0, metalness: 0.0 });
        } else {
          var cv = moonSurfaceCanvas(m.tint, m.seed, 260);
          var mean = meanLuma(cv);
          sc = m.albedo / Math.max(mean, 1e-4);
          mat = new THREE.MeshStandardMaterial({ map: toTexture(cv), roughness: 1.0, metalness: 0.0 });
        }
        mat.color.setRGB(sc, sc, sc);
        mesh = new THREE.Mesh(m.key === 'pan' ? panGeometry() : UNIT_SPHERE, mat);
        mesh.scale.setScalar(U(m.radius));
        scene.add(mesh);
        orbit = makeMoonOrbitLine(MOON_EL_BY_KEY[m.key]);
      }
      BODY_REG[m.key] = {
        label: m.name, mesh: mesh, world: world, radius: m.radius,
        parent: m.parent, semiMajorAxis: m.a, periodDays: m.periodDays, albedo: m.albedo
      };
      MOON_SYS.push({ key: m.key, parent: m.parent, mesh: mesh, world: world, orbit: orbit });

      if (m.key === 'moon') continue;      // the Moon already has its label and block
      var lbl = document.createElement('div');
      lbl.className = 'lbl';
      lbl.setAttribute('data-body', m.key);
      lbl.innerHTML = '<span class="d"></span><span>' + m.name + '</span>';
      labelsHost.appendChild(lbl);

      var info = document.createElement('div');
      info.className = 'bodyinfo';
      info.setAttribute('data-body', m.key);
      info.innerHTML = '<div class="sec">' + m.name + ' — NASA</div><table>' +
        '<tr><td>mean radius</td><td class="n">' + Math.round(m.radius).toLocaleString('en-US') + ' m</td></tr>' +
        '<tr><td>orbit semi-major axis</td><td class="n">' + Math.round(m.a).toLocaleString('en-US') + ' m</td></tr>' +
        '<tr><td>orbital period &middot; inclination</td><td class="n">' + m.periodDays.toFixed(3) +
        ' d &middot; ' + m.inclDeg.toFixed(3) + '&deg;</td></tr>' +
        '<tr><td>bond albedo</td><td class="n">' + m.albedo.toFixed(3) + '</td></tr>' +
        '<tr><td class="dim">ephemeris</td><td class="n">mean elements, ~&deg;</td></tr></table>';
      hudHost.appendChild(info);
    }
  })();

  /* Titan's haze: 40 km scale height, orange, and genuinely prominent — it is
     the reason Titan reads as a featureless disc at all. Attached after the
     moon loop, when BODY_REG.titan exists. */
  if (BODY_REG.titan) {
    limbAtmosphere(BODY_REG.titan.mesh, BODY_REG.titan.radius,
      { scaleHeightM: 40e3, color: 0xff9b45, gain: 1.5, world: MOON_WORLDS.titan });
  }

