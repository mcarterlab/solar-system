  window.EARTH_1TO1 = {
    metresPerUnit: METRES_PER_UNIT,
    official: { AU: AU, SUN: SUN, EARTH: EARTH, MOON: MOON, MERCURY: MERCURY, VENUS: VENUS, PLUTO: PLUTO },
    scene: scene,
    renderer: renderer,
    earth: earth,
    moon: moon,
    mercury: mercury,
    venus: venus,
    mars: mars,
    jupiter: jupiter,
    saturn: saturn,
    uranus: uranus,
    neptune: neptune,
    sun: sunMesh,
    sunLight: sunLight,
    camera: camera,
    setFocus: setFocus,
    setLook: function (name) { setLook(name || null); return lookName; },
    getFocus: function () { return focusName; },
    getLook: function () { return lookName; },
    tick: function () { labelUpdate(); scaleSunGlare(); renderer.render(scene, camera); },
    albedo: {
      earthMeanLuma: 0.19957,
      moonMeanLuma: 0.31082,
      earthScale: earthAlbedoScale,
      moonScale: moonAlbedoScale,
      earthRendered: 0.19957 * earthAlbedoScale,
      moonRendered: 0.31082 * moonAlbedoScale
    },
    sample: function (x, y, w, h) {
      renderer.render(scene, camera);
      var gl = renderer.getContext();
      var buf = new Uint8Array(w * h * 4);
      gl.readPixels(x, y, w, h, gl.RGBA, gl.UNSIGNED_BYTE, buf);
      var out = [], i;
      for (i = 0; i < buf.length; i += 4) out.push([buf[i], buf[i + 1], buf[i + 2]]);
      return out;
    },
    project: function (obj) {
      obj.updateWorldMatrix(true, false);
      var v = new V3().copy(obj.getWorldPosition(new V3())).project(camera);
      var cv = renderer.domElement;
      return {
        x: (v.x * 0.5 + 0.5) * cv.clientWidth,
        y: (-v.y * 0.5 + 0.5) * cv.clientHeight,
        clipX: v.x, clipY: v.y, clipZ: v.z,
        deviceX: (v.x * 0.5 + 0.5) * cv.width,
        deviceY: (1 - (v.y * 0.5 + 0.5)) * cv.height,
        onScreen: Math.abs(v.x) < 1 && Math.abs(v.y) < 1 && v.z < 1
      };
    },
    setDistance: function (metres) {
      view.dist = clamp(U(metres), MIN_DIST, MAX_DIST);
      view.distT = view.dist;
      updateCamera(); placeBodies(); applyMoonVisibility(); updateHUD();
    },
    setOrbit: function (azDeg, elDeg) {
      view.az = azDeg * D2R; view.el = clamp(elDeg * D2R, -1.53, 1.53);
      view.azT = view.az; view.elT = view.el;
      updateCamera(); placeBodies(); applyMoonVisibility(); updateHUD();
    },
    probe: function () { return probeReport(); },
    belt: function () {
      return {
        ready: BELT.ready, n: BELT.n, on: BELT.on, boost: BELT.boost,
        pointsVisible: BELT.points ? BELT.points.visible : false,
        pointsDrawn: BELT.points ? BELT.points.geometry.attributes.position.count : 0,
        focusable: BELT.big.length, meshed: BELT.els.length,
        button: beltBtn ? beltBtn.textContent : null,
        /* which ephemeris tiers are loaded, and how far each reaches */
        elements: BELT_TIERS.map(function (t) {
          return { key: t.key, file: t.file, label: t.label, bound_km: t.boundKm,
                   loaded: t.state.ok, requested: t.state.req,
                   bodies: t.state.nBody || 0, epochs: t.state.nEpoch || 0,
                   first_jd: t.state.ok ? t.state.first : null,
                   last_jd: t.state.ok ? t.state.last : null,
                   bytes: t.state.bin ? t.state.bin.byteLength : 0 };
        }),
        sprite_two_body_window_d: BELT_TWO_BODY_WINDOW,
        sprite_epoch_jd: BELT.epoch
      };
    },
    /* the position the page actually draws with: the loaded Horizons tier for
       the meshed 189, the single-epoch two-body path otherwise */
    beltPosAt: function (idx, jd) {
      if (!BELT.bin) return null;
      idx = idx || 0;
      var t = jd || TIME.jdTT, v = new V3(), path = 'two-body', tier = beltOscPick(t);
      if (tier && beltOscKepler(tier.state, idx, t, beltOscSpan(tier.state, t), v)) {
        path = 'horizons-' + tier.key;
      } else {
        beltKepler(idx, t, v);
      }
      var o = idx * 8;
      return {
        idx: idx, jd: t, path: path, x: v.x, y: v.y, z: v.z, r_m: v.length(),
        a_m: BELT.bin[o] * AU, e: BELT.bin[o + 1], i_deg: BELT.bin[o + 2] * DEG,
        diam_km: BELT.bin[o + 6], num: BELT.nums ? BELT.nums[idx] : null
      };
    },
    beltEnsure: beltOscEnsure,
    beltKeplerAt: function (idx, jd) {
      if (!BELT.bin) return null;
      idx = idx || 0;
      var v = new V3();
      beltKepler(idx, jd || TIME.jdTT, v);
      var o = idx * 8;
      return {
        idx: idx, name: BELT.big.filter(function (b) { return b.idx === idx; }).map(function (b) { return b.name; })[0] || null,
        x: v.x, y: v.y, z: v.z, r_m: v.length(),
        a_m: BELT.bin[o] * AU, e: BELT.bin[o + 1],
        i_deg: BELT.bin[o + 2] * DEG, diam_km: BELT.bin[o + 6],
        num: BELT.nums ? BELT.nums[idx] : null
      };
    },
    beltFind: function (frag) {
      var f = String(frag || '').toLowerCase(), i;
      for (i = 0; i < BELT.big.length; i++) {
        if (BELT.big[i].name.toLowerCase().indexOf(f) >= 0) return BELT.big[i].idx;
      }
      return -1;
    },
    focusBelt: focusBeltIndex,
    beltPick: pickBelt,
    settings: settingsAPI,
    exposure: function () {
      return { mode: exposureMode, name: EXPOSURE_NAMES[exposureMode],
               compensated: exposureMode === 0,
               value: +exposureCurrent.toFixed(4), target: +exposureTarget.toFixed(4) };
    },
    setExposure: function (on) { var r = setExposureComp(on); updateHUD(); return r; },
    setExposureMode: function (n) { var r = setExposureMode(n); updateHUD(); return r; },
    rings: function () {
      return RINGS_EXTRA.map(function (r) {
        var c = r.col.array, mn = 9, mx = -9, i;
        for (i = 0; i < c.length; i += 3) {
          if (c[i] < mn) mn = c[i];
          if (c[i] > mx) mx = c[i];
        }
        return { level: r.level, frac: +r.frac.toFixed(4), lx: +r.lx.toFixed(3),
                 lz: +r.lz.toFixed(3), col_min: +mn.toFixed(3), col_max: +mx.toFixed(3),
                 verts: c.length / 3 };
      });
    },
    beltLabels: function () { return { shown: BELT_LBL_SHOWN, occluded: BELT_LBL_OCCL }; },
    occList: function () { return OCC.slice(); },
    occTest: function (sx, sy, dist) { return occHit(sx, sy, dist); },
    /* solar occlusion (eclipses): the shader term and its float64 twin */
    eclipse: {
      maxOccluders: SOLAR_OCC.MAX,
      materialsPatched: SOLAR_OCC.patched(),
      occluders: function () { return SOLAR_OCC.list.map(function (o) { return o.key; }); },
      active: function () { return SOLAR_OCC.active(); },
      count: function () { return SOLAR_OCC.uniforms.uOccCount.value; },
      cpuMs: function () { return SOLAR_OCC.cpuMs(); },
      at: function (x, y, z) { return SOLAR_OCC.coverageAt(x, y, z); },
      atBody: function (key, lat, lon) {
        var p = SOLAR_OCC.groundPoint(key, lat || 0, lon || 0);
        if (!p) return null;
        var r = SOLAR_OCC.coverageAt(p.x, p.y, p.z);
        r.point = p;
        return r;
      },
      groundPoint: SOLAR_OCC.groundPoint,
      latLon: SOLAR_OCC.latLonOf,
      axisPoint: SOLAR_OCC.axisPoint,
      setJD: function (jd) { return SOLAR_OCC.epoch(jd); },
      world: function (key) {
        if (key === 'sun') return { x: sunWorld.x, y: sunWorld.y, z: sunWorld.z };
        var b = BODY_REG[key];
        return b && b.world ? { x: b.world.x, y: b.world.y, z: b.world.z } : null;
      },
      radius: function (key) { return BODY_REG[key] ? BODY_REG[key].radius : null; },
      project: function (x, y, z) { return SOLAR_OCC.projectWorld(x, y, z); },
      setEnabled: function (on) { var v = SOLAR_OCC.setEnabled(on); placeBodies(); return v; },
      enabled: function () { return SOLAR_OCC.uniforms.uOccOn.value > 0.5; },
      setDebug: function (on) { return SOLAR_OCC.setDebug(on); },
      bench: function (n) { return SOLAR_OCC.bench(n); }
    },

    /* screen-space silhouette of the mesh actually on screen: projected bbox
       of every vertex, in device pixels. Used to prove the shape is not a ball. */
    beltSilhouette: function (num) {
      var r = null, i;
      for (i = 0; i < BELT.els.length; i++) if (BELT.els[i].num === num) r = BELT.els[i];
      if (!r) return null;
      r.mesh.updateWorldMatrix(true, false);
      var pos = r.mesh.geometry.attributes.position, v = new V3();
      var minX = 1e9, minY = 1e9, maxX = -1e9, maxY = -1e9, zmin = 1e9;
      for (i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i).applyMatrix4(r.mesh.matrixWorld).project(camera);
        if (v.x < minX) minX = v.x; if (v.x > maxX) maxX = v.x;
        if (v.y < minY) minY = v.y; if (v.y > maxY) maxY = v.y;
        if (v.z < zmin) zmin = v.z;
      }
      var W = renderer.domElement.width, H = renderer.domElement.height;
      var w = (maxX - minX) * 0.5 * W, h = (maxY - minY) * 0.5 * H;
      return {
        num: num, lod: r.lod, verts: pos.count, w_px: +w.toFixed(2), h_px: +h.toFixed(2),
        ratio: +(w / h).toFixed(4), dist_m: r.mesh.position.length(), clip_z: +zmin.toFixed(4),
        rot_y: r.mesh.rotation.y
      };
    },
    beltShapes: function () {
      var out = [], i;
      for (i = 0; i < BELT.els.length; i++) {
        var r = BELT.els[i], s = r.shape || {}, c = r.mesh.material.color;
        var geo = r.mesh.geometry;
        var verts = geo.attributes.position ? geo.attributes.position.count : 0;
        out.push({
          num: r.num, name: r.shortName, tier: s.tier || 'C',
          lod: r.lod, radius_m: r.radius, scale_m: r.mesh.scale.x,
          spin_h: r.rotHours, spin_dir: 'prograde', rot_y: r.mesh.rotation.y,
          tris: geo.index ? geo.index.count / 3 : verts / 3,
          verts: verts, px: r.px || 0,
          shape_src: s.source ? (s.source.kind + ':' + (s.source.model_id || s.source.file)) : 'procedural',
          texture: !!r.texLoaded,
          albedo: r.def.albedo,
          albedo_rendered: (0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b) *
            (r.texLoaded && s.mean_linear_luma ? s.mean_linear_luma : 1),
          seeded: r.procSeed || null,
          proc_hash: r.procHash || null,
          geo_lo: !!(BELT_GEO[r.num] && BELT_GEO[r.num].lo),
          geo_err: (BELT_GEO[r.num] && BELT_GEO[r.num].err) || null,
          geom_r: geo.boundingSphere ? geo.boundingSphere.radius : null
        });
      }
      return out;
    },
    fly: function () {
      return { on: flyMode, speed_m_s: flySpeedNow,
        anchor: { x: flyAnchor.x, y: flyAnchor.y, z: flyAnchor.z } };
    },
    orbit: function () {
      return { az: view.az, el: view.el, dist: view.dist,
        azT: view.azT, elT: view.elT, distT: view.distT,
        lock: lock ? { key: lock.key, belt: lock.belt, t: lock.t,
          dur: lock.dur, lookW: lock.lookW, d0: lock.fromDist, d1: lock.d1 } : null };
    },
    wxStats: function () {
      var t = WX.tex || cloudMat.map;
      var o = { state: WX.state, texW: t && t.image ? t.image.width : null,
        texH: t && t.image ? t.image.height : null, hasAlphaMap: !!cloudMat.alphaMap,
        opacity: cloudMat.opacity, live: WX.live ? WX.live.utc : null };
      if (t && t.image && t.image.getContext) {
        var g = t.image.getContext('2d', { willReadFrequently: true });
        var d = g.getImageData(0, 0, t.image.width, t.image.height).data, n = 0, i;
        for (i = 3; i < d.length; i += 4) if (d[i] > 25) n++;
        o.opaqueFrac = +(n / (d.length / 4)).toFixed(4);
      }
      return o;
    },
    wxState: function () {
      return { state: WX.state, shown: WX.shown, newest: WX.newest, newestSource: WX.newestSource,
        dates: WX.dates.length, label: WX.msg, texSet: TEXSET, bootMs: Math.round(BOOT.at || 0),
        tex: WX.tex && WX.tex.image ? WX.tex.image.width + 'x' + WX.tex.image.height : null,
        nasaDate: WX.nasaDate, nasaDead: WX.nasaDead || 0,
        mapped: cloudMat.map === WX.tex,
        gpuTextures: renderer.info.memory.textures, lastErr: WX.lastErr || null,
        live: WX.live ? WX.live.utc : null, liveCov: WX.live && WX.live.meta ? WX.live.meta.coverage : null,
        buildMs: WX.lastBuildMs || null, speed: TIME.speed };
    },
    wxApply: function (ms) { WX.apply(ms); return WX.msg; },
    probeAt: function (ms) { return probeReport(ms); },
    getTime: function () {
      return { simMs: TIME.simMs, iso: new Date(TIME.simMs).toISOString(),
        julianDateUTC: TIME.jdUTC, julianDateTT: TIME.jdTT,
        speed: TIME.speed, speedIndex: TIME.idx, paused: TIME.paused, atLimit: TIME.atLimit };
    },
    setTime: function (ms) {
      setTimeMs(ms);
      updateEphemeris(0, true);
      updateCamera(); placeBodies(); applyMoonVisibility(); maybeRebuildOrbits();
      return probeReport();
    },
    setSpeedIndex: setSpeedIndex,
    pause: function () { TIME.paused = true; updateClockHUD(); },
    resume: function () { TIME.paused = false; updateClockHUD(); },
    now: setNow,
    orbitElementsFromPath: orbitElementsFromPath,
    checkHorizons: function (expected, tolPlanetArcsec, tolMoonArcsec) {
      /* Defaults are the ceilings the committed golden set actually needs, not the
         tighter 2.0" the original three-epoch file happened to pass: at the 1800
         and 2199 edges the pruned VSOP87A series is 4.00" on Neptune and 13.37" on
         the Moon. CI runs the per-body ceilings in tools/ephemeris-ceilings.json
         (tools/test_ephemeris.mjs); this is the coarser in-page version. */
      tolPlanetArcsec = tolPlanetArcsec || 6.1;
      tolMoonArcsec = tolMoonArcsec || 20.1;
      /* the maths lives in horizonsResiduals() (03-ephemeris.js) so the Node
         test in CI runs the identical comparison against the built page */
      var r = horizonsResiduals(expected, probeReport);
      for (var i = 0; i < r.results.length; i++) {
        var row = r.results[i];
        row.pass = row.arcsec <= (row.body === 'moon' ? tolMoonArcsec : tolPlanetArcsec);
      }
      return { results: r.results, worstPlanet_arcsec: r.worstPlanet_arcsec,
        worstMoon_arcsec: r.worstMoon_arcsec,
        pass: r.worstPlanet_arcsec <= tolPlanetArcsec && r.worstMoon_arcsec <= tolMoonArcsec };
    },
    // test hook: move the Sun, which genuinely changes the irradiance at Earth
    debug: {
      vsopSample: function (p, T) { var o = [0, 0, 0]; vsopXYZ(p, T, o); return o; },
      soakStep: function (dtMs) { stepSimulation(dtMs); return ephMicros; },
      vsopMeta: function (p) { return { map: VSOP.map[p], len: VSOP.f.length,
        first: [VSOP.f[144], VSOP.f[145], VSOP.f[146]] }; },
      computeAt: function (jdTT) { computeSystem(jdTT, PROBE_WORLD); var o = {}; for (var k in PROBE_WORLD) o[k] = [PROBE_WORLD[k].x, PROBE_WORLD[k].y, PROBE_WORLD[k].z]; return o; },
      setSunDistance: function (metres) {
        sunWorld.set(earthWorld.x - metres, 0, 0);
        placeBodies(); updateExposure();
        return SUN.irradiance1AU * Math.pow(AU / metres, 2);
      },
      freezeExposure: function (v) {
        if (v === null) { updateExposure(); return renderer.toneMappingExposure; }
        exposureCurrent = v; exposureTarget = v;
        renderer.toneMappingExposure = v;
        return v;
      },
      setToneMapping: function (on) {
        renderer.toneMapping = on ? THREE.ACESFilmicToneMapping : THREE.NoToneMapping;
        return on;
      }
    }
  };
})();
