  /* ============================================================
     12. LOOP
     ============================================================ */

  function resize() {
    var w = window.innerWidth, h = window.innerHeight;
    camera.aspect = w / Math.max(1, h);
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
  }
  window.addEventListener('resize', resize);

  var resizeWait = 0;
  var lastFrameT = 0;
  var lastWx = 0;

  function stepSimulation(dtMs) {
    advanceTime(dtMs);
    updateEphemeris(dtMs);
    flyStep(dtMs);
    updateLock(dtMs);
    smoothView(dtMs);
    updateCamera();
    updateExposure(dtMs);                       // adaptation is a per-frame camera behaviour
    placeBodies();
    applyMoonVisibility();
    updateOrbitDensity();       // resample only on a camera-distance class change
    refreshOrbitLines();
    updateOrbitVisibility();
    updateRotations();
    maybeRebuildOrbits();
  }

  function frameLoop(t) {
    if (document.hidden) return;
    var dt = lastFrameT > 0 ? Math.min(t - lastFrameT, 1000) : 16;
    lastFrameT = t;
    stepSimulation(dt);
    if (t - lastHud > 110) { updateHUD(); updateClockHUD(); lastHud = t; }
    if (t - lastWx > 250) { lastWx = t; WX.apply(TIME.simMs); }
    labelUpdate();
    scaleSunGlare();
    renderer.render(scene, camera);
  }

  document.addEventListener('visibilitychange', function () {
    if (document.hidden) {
      TIME.hiddenAt = performance.now();
    } else {
      var now = performance.now();
      var dt = TIME.hiddenAt ? Math.min(now - TIME.hiddenAt, 86400000) : 0;
      TIME.hiddenAt = 0;
      lastFrameT = now;
      updateEphemeris(0, true);          // returning to a visible tab: snap first
      stepSimulation(dt);
      WX.apply(TIME.simMs);
      updateHUD();
      updateClockHUD();
    }
  });

  syncTime();
  updateEphemeris(0, true);
  buildPlanetPaths(TIME.jdTT);
  buildMoonPath(TIME.jdTT);
  resize();
  updateCamera();
  placeBodies();
  applyMoonVisibility();
  refreshOrbitLines();
  updateOrbitVisibility();
  updateRotations();
  updateExposure();
  exposureCurrent = exposureTarget;
  renderer.toneMappingExposure = exposureCurrent;
  updateHUD();
  updateClockHUD();

  /* boot: sky is already on the page, then fetch the archive manifest and
     only then let the reveal gate consider opening */
  BOOT.step('sky', 1, 'star catalogue');
  (function () {
    var settled = false;
    function fin(man) {
      if (settled) return;
      settled = true;
      if (man) WX.init(man); else WX.fail();
    }
    if (window.fetch) {
      fetch('assets/weather/manifest.json', { cache: 'no-store' })
        .then(function (r) { if (!r.ok) throw new Error('http ' + r.status); return r.json(); })
        .then(fin).catch(function () { fin(null); });
    } else fin(null);
    setTimeout(function () { fin(null); }, 15000);
  })();
  BOOT.arm();
  WX.initLive();

