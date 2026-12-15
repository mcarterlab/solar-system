  /* ============================================================
     9. EXPOSURE — a camera does this, so do we
     Radiometry stays exact; the exposure compensates for the
     local solar irradiance, which is why Pluto is not pitch black.
     ============================================================ */

  var EXPOSURE_REF = 1.0;
  var exposureTarget = 1.0, exposureCurrent = 1.0;
  /* 0 compensated — what a camera does: expose for the distance.
     1 true         — one exposure everywhere, filmic highlight roll-off, so
                      anything past ~5 AU falls under the 8-bit floor.
     2 eye          — same honest light, but with a plain gamma response (no
                      filmic toe). A logarithmic-ish curve keeps 1/900 of full
                      brightness on the screen instead of rounding it to black,
                      which is what the eye does when it dark-adapts. */
  var EXPOSURE_MODE = { COMP: 0, TRUE: 1, EYE: 2 };
  var EXPOSURE_NAMES = ['compensated', 'true light level', 'eye adaptation'];
  /* default is eye adaptation: the honest light level, kept on screen by a
     gamma response instead of rounding the outer planets to black. The settings
     button cycles from here. */
  var exposureMode = EXPOSURE_MODE.EYE;
  function exposureComp() { return exposureMode === 0; }

  function sunDistanceFrom(p) { return p.distanceTo(sunWorld); }

  function updateExposure(dtMs) {
    // exposure follows where the camera actually is when the focus is the Sun,
    // and the focus body's distance otherwise (so zooming never shifts exposure)
    var d = Math.max(sunDistanceFrom(focusWorld), view.dist, SUN.radius * 1.5);
    var irr = Math.pow(AU / d, 2);                // 1.0 at 1 AU
    /* compensated: a camera that keeps the exposure you would use at 1 AU.
       uncompensated: one fixed exposure everywhere, so Mars is dimmer than
       Earth and Neptune is barely there — the actual light level. */
    if (exposureMode === EXPOSURE_MODE.COMP) exposureTarget = EXPOSURE_REF / irr;
    else if (exposureMode === EXPOSURE_MODE.EYE) exposureTarget = EXPOSURE_REF / Math.pow(irr, 0.92);
    else exposureTarget = EXPOSURE_REF;
    var k = 1 - Math.exp(-Math.min(Math.max(dtMs || 16, 1), 100) / 90);  // frame-rate independent
    exposureCurrent += (exposureTarget - exposureCurrent) * k;
    renderer.toneMappingExposure = exposureCurrent;
  }

  /* the tone-mapping curve is baked into every compiled program, and three
     only rebuilds one when the material's version bumps */
  function recompileAll() {
    scene.traverse(function (o) {
      var m = o.material;
      if (!m) return;
      if (Array.isArray(m)) { for (var i = 0; i < m.length; i++) m[i].needsUpdate = true; }
      else m.needsUpdate = true;
    });
  }

  function applyExposureMode() {
    /* ACES in every mode. With NoToneMapping three compiles the exposure out
       of the shader, so a dark-adapted exposure would have no effect at all. */
    if (renderer.toneMapping !== THREE.ACESFilmicToneMapping) {
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      recompileAll();
    }
    updateExposure();
    exposureCurrent = exposureTarget;
    renderer.toneMappingExposure = exposureCurrent;
    return EXPOSURE_NAMES[exposureMode];
  }

  function setExposureMode(n) {
    exposureMode = ((n % 3) + 3) % 3;
    return applyExposureMode();
  }

  function setExposureComp(on) {
    return setExposureMode(on ? EXPOSURE_MODE.COMP : EXPOSURE_MODE.TRUE);
  }

