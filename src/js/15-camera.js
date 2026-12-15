  /* ============================================================
     8. CAMERA (floating origin)
     ============================================================ */

  var view = { az: -0.3544, el: 0.16, dist: U(EARTH.meanRadius * 4.0) };
  /* az/el/dist above are the *rendered* state; the T variants are where the
     input has asked the camera to go. Every frame the rendered state eases
     toward the target, which is what makes wheel/pinch zoom and drag-orbit
     glide instead of snapping. The free-flight velocity ramp uses the same
     idea for thrust. */
  view.azT = view.az; view.elT = view.el; view.distT = view.dist;
  var ROT_TAU = 0.075;                          // s: orbit-drag follow time constant
  var ZOOM_TAU = 0.11;                          // s: zoom follow time constant
  function smoothView(dtMs) {
    var dt = Math.max(1, Math.min(dtMs, 100)) / 1000;
    var kR = 1 - Math.exp(-dt / ROT_TAU);
    view.az += (view.azT - view.az) * kR;
    view.el += (view.elT - view.el) * kR;
    if (!lock) {
      // zoom glides in log space, so it feels the same from 1 m to 1 AU
      var lg = Math.log(view.dist), lgt = Math.log(view.distT);
      view.dist = Math.exp(lg + (lgt - lg) * (1 - Math.exp(-dt / ZOOM_TAU)));
      if (Math.abs(view.dist - view.distT) <= view.distT * 1e-4) view.dist = view.distT;
    }
    if (Math.abs(view.az - view.azT) < 1e-6) view.az = view.azT;
    if (Math.abs(view.el - view.elT) < 1e-6) view.el = view.elT;
  }
  var focusName = 'earth';
  var focusWorld = earthWorld;
  var focusRadius = EARTH.meanRadius;
  /* the orbit centre (focusName) and the body the camera aims at are two
     independent choices. lookName === null means "aim at the orbit centre",
     which is the classic behaviour. */
  var lookName = null;
  var aimUI = {};                               // the two selects, filled once the body registry is complete
  var MIN_DIST = U(focusRadius * 1.006);        // just above the surface
  var MAX_DIST = U(9e12);                       // ~60 AU: the whole system's orbits stay reachable

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }

  var camWorld = new V3();
  var camDirV = new V3();
  var _lookDir = new V3(), _toBodyV = new V3(), _aimDir = new V3();
  var UP0 = new V3(0, 1, 0);
  var _frameF = new V3(), _frameB1 = new V3(), _frameB2 = new V3();
  var _lockEndDir = new V3(), _lockPerp = new V3();

  // the direction the camera is currently facing, for continuity when a
  // transit starts or is retargeted mid-flight
  function currentLookDir(out) {
    if (_lookDir.lengthSq() > 0.5) return out.copy(_lookDir);
    return camDirFromAngles(view.az, view.el, out).multiplyScalar(-1);
  }

  // great-circle interpolation of two unit vectors (handles the rare
  // near-antipodal case without blowing up)
  function slerpDir(out, a, b, t) {
    var d = Math.max(-1, Math.min(1, a.dot(b)));
    if (d > 0.9995) return out.copy(a).lerp(b, t).normalize();
    if (d < -0.9995) {
      _lockPerp.set(-a.y, a.x, 0);
      if (_lockPerp.lengthSq() < 1e-6) _lockPerp.set(0, -a.z, a.y);
      _lockPerp.normalize();
      var an = Math.PI * t;
      return out.copy(a).multiplyScalar(Math.cos(an)).addScaledVector(_lockPerp, Math.sin(an));
    }
    var th = Math.acos(d), s = Math.sin(th);
    return out.copy(a).multiplyScalar(Math.sin((1 - t) * th) / s)
      .addScaledVector(b, Math.sin(t * th) / s);
  }

  // The orbit angles are normally world angles: az/el pick a point on a sphere
  // around the focus in the inertial frame. When a look target is set they are
  // instead measured in a frame anchored to the aim -> focus axis, so the whole
  // rig co-rotates with the pair: the focus body keeps the same bearing beside
  // the aim body instead of sliding across the sky as it orbits.
  function aimFrame() {
    if (!lookName || !BODY_REG[lookName]) return false;
    _frameF.copy(focusWorld).sub(BODY_REG[lookName].world);
    if (_frameF.lengthSq() < 1) return false;
    _frameF.normalize();
    _frameB1.crossVectors(UP0, _frameF);
    if (_frameB1.lengthSq() < 1e-8) _frameB1.set(1, 0, 0).cross(_frameF);
    if (_frameB1.lengthSq() < 1e-8) return false;
    _frameB1.normalize();
    _frameB2.crossVectors(_frameF, _frameB1).normalize();
    return true;
  }

  function camDirFromAngles(az, el, out) {
    var ce = Math.cos(el), se = Math.sin(el);
    if (aimFrame()) {
      return out.copy(_frameB1).multiplyScalar(Math.sin(az) * ce)
        .addScaledVector(_frameB2, se)
        .addScaledVector(_frameF, Math.cos(az) * ce).normalize();
    }
    return out.set(Math.sin(az) * ce, se, Math.cos(az) * ce);
  }

  // the az/el that reproduce direction d in the current frame (or world)
  function anglesFromDir(d, out) {
    if (aimFrame()) {
      var y = clamp(d.dot(_frameB2), -1, 1);
      out.el = Math.asin(y);
      out.az = Math.atan2(d.dot(_frameB1), d.dot(_frameF));
    } else {
      out.el = Math.asin(clamp(d.y, -1, 1));
      out.az = Math.atan2(d.x, d.z);
    }
    return out;
  }

  function aimVector(out) {
    // the camera always looks at the orbit centre: the body you locked on to
    // stays dead centre and zoom stays radial on it. The look target does not
    // move the view axis; it fixes the frame the orbit is measured in, so the
    // second body keeps its bearing in the sky instead of swinging around.
    out.copy(focusWorld).sub(camWorld);
    if (out.lengthSq() < 1) out.copy(camDirV).multiplyScalar(-1);   // camera sits on the centre
    else out.normalize();
    return out;
  }

  function updateCamera() {
    if (lock) {
      // a lock-on owns the offset direction: it slerps from where the camera
      // was to the final orbit axis, so the approach is a smooth arc around
      // the body with no late swing at handover
      camDirV.copy(lock.dir);
    } else {
      camDirFromAngles(view.az, view.el, camDirV);
    }
    camWorld.copy(focusWorld).addScaledVector(camDirV, view.dist);
    // the render camera never moves: everything else is offset against it
    camera.position.set(0, 0, 0);
    aimVector(_aimDir);
    if (lock && lock.lookW > 0 && lock.lookW < 1) {
      // ease from the pre-click heading onto the orbit centre at the start of a transit
      slerpDir(_lookDir, lock.lookFrom, _aimDir, lock.lookW);
    } else {
      _lookDir.copy(_aimDir);
    }
    // stay upright unless the aim is (near) vertical, where the default up axis
    // would make lookAt degenerate
    if (Math.abs(_lookDir.y) > 0.9995) camera.up.set(0, 0, 1);
    else camera.up.set(0, 1, 0);
    camera.lookAt(_lookDir.x, _lookDir.y, _lookDir.z);
    camera.updateMatrixWorld();
  }


  var _sunDirV = new V3();
  function placeBodies() {
    earth.position.copy(earthWorld).sub(camWorld);
    mercury.position.copy(mercuryWorld).sub(camWorld);
    venus.position.copy(venusWorld).sub(camWorld);
    mars.position.copy(marsWorld).sub(camWorld);
    jupiter.position.copy(jupiterWorld).sub(camWorld);
    saturn.position.copy(saturnWorld).sub(camWorld);
    uranus.position.copy(uranusWorld).sub(camWorld);
    neptune.position.copy(neptuneWorld).sub(camWorld);
    for (var i = 0; i < MOON_SYS.length; i++) {
      var m = MOON_SYS[i];
      m.mesh.position.copy(m.world).sub(camWorld);
      if (m.orbit) m.orbit.position.copy(BODY_REG[m.parent].world).sub(camWorld);
    }
    for (var pk in PLANET_ORBITS) PLANET_ORBITS[pk].position.copy(sunWorld).sub(camWorld);
    sunMesh.position.copy(sunWorld).sub(camWorld);
    sunGlare.position.copy(sunMesh.position);
    sunHalo.position.copy(sunMesh.position);
    sunLight.position.copy(sunWorld).sub(camWorld);
    // the render camera sits at the origin (floating origin), so the star
    // sphere is already centred on it: identity transform, no parallax
    // sun direction in view space, for the atmosphere shader
    var sd = _sunDirV.copy(sunWorld).sub(earthWorld).normalize();
    glowMat.uniforms.uSunDir.value.copy(sd).transformDirection(camera.matrixWorldInverse);
    // ... and for the Earth night-lights gate (same direction, its own uniform)
    earthSunU.value.copy(sd).transformDirection(camera.matrixWorldInverse);
    // ... and for each limb atmosphere, from its own body toward the Sun
    for (var ai = 0; ai < ATMO_SHELLS.length; ai++) {
      var at = ATMO_SHELLS[ai];
      _atmoDir.copy(sunWorld).sub(at.world).normalize().transformDirection(camera.matrixWorldInverse);
      at.mat.uniforms.uSunDir.value.copy(_atmoDir);
    }
    updateRingShadow();
    beltPlace();
    SOLAR_OCC.update();
  }

