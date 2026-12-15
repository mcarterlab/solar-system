  /* ============================================================
     10d. FREE FLIGHT — WASD translates the orbit centre, the mouse
     still orbits it. Speed is a real number in m/s, printed
     bottom-right; the belt's own orbital drift is left intact.
     ============================================================ */

  var flyMode = false;
  var flyAnchor = new V3();
  var flyKeys = { w: 0, a: 0, s: 0, d: 0, r: 0, f: 0, boost: 0 };
  var flySpeedNow = 0;
  var FLY_RATE = 0.6;
  var FLY_ACCEL_TAU = 0.45;                      // s: time constant of the ramp up to max thrust
  var FLY_DECEL_TAU = 0.30;                      // s: coast-down time constant after release
  var flyVel = new V3();                         // world-space velocity, eased toward the key direction
  var flyRefSpeed = 0;                           // last commanded speed, so coast-down can end cleanly
  var _flyRight = new V3(), _flyUp = new V3(), _flyFwd = new V3();
  var _flyDesired = new V3();
  var flyEl = document.createElement('div');
  flyEl.id = 'flyreadout';
  (document.getElementById('topbar') || document.body).appendChild(flyEl);

  function flyEnter() {
    if (flyMode) return;
    flyMode = true;
    flyVel.set(0, 0, 0);
    flyRefSpeed = 0;
    var midTransit = !!lock;
    lock = null;
    flyAnchor.copy(focusWorld);
    focusName = 'free';
    focusWorld = flyAnchor;
    focusRadius = 1;
    MIN_DIST = 1;
    MAX_DIST = U(9e12);
    if (midTransit) {
      // take the controls mid-transit without moving the camera: adopt the
      // orientation actually on screen as the orbit axis
      _toBodyV.set(0, 0, -1).applyQuaternion(camera.quaternion).multiplyScalar(-1);
      anglesFromDir(_toBodyV, view);
      view.azT = view.az; view.elT = view.el;
    }
    updateHUD();
  }

  function flyStep(dtMs) {
    if (!flyMode) {
      if (flyEl.style.display !== 'none') flyEl.style.display = 'none';
      return;
    }
    var ax = flyKeys.d - flyKeys.a, az = flyKeys.s - flyKeys.w, ay = flyKeys.r - flyKeys.f;
    var moving = ax !== 0 || az !== 0 || ay !== 0;
    var dt = Math.max(1, Math.min(dtMs, 100)) / 1000;

    if (moving) {
      var vmax = view.dist * FLY_RATE * (flyKeys.boost ? 10 : 1);
      flyRefSpeed = vmax;
      var right = _flyRight.set(1, 0, 0).applyQuaternion(camera.quaternion);
      var up = _flyUp.set(0, 1, 0).applyQuaternion(camera.quaternion);
      var fwd = _flyFwd.set(0, 0, -1).applyQuaternion(camera.quaternion);
      _flyDesired.set(0, 0, 0)
        .addScaledVector(right, ax)
        .addScaledVector(up, ay)
        .addScaledVector(fwd, -az)
        .normalize()
        .multiplyScalar(vmax);
    } else {
      _flyDesired.set(0, 0, 0);
    }

    // thrust ramps toward the commanded velocity and coasts back down, instead
    // of switching from 0 to max momentum in a single frame
    var tau = moving ? FLY_ACCEL_TAU : FLY_DECEL_TAU;
    flyVel.lerp(_flyDesired, 1 - Math.exp(-dt / tau));

    var v = flyVel.length();
    if (!moving && v < Math.max(0.01, flyRefSpeed * 0.005)) {
      flyVel.set(0, 0, 0);
      flySpeedNow = 0;
      /* stay on screen: the readout IS the flight indicator. Hiding it while
         the thrust is idle left the mode silent, and a silent mode is how a
         phone loses its rotate gesture */
      flyEl.style.display = 'block';
      flyEl.textContent = 'FLIGHT \u00b7 drag to thrust \u00b7 tap to exit';
      return;
    }

    flyAnchor.addScaledVector(flyVel, dt);
    var ra = flyAnchor.length();
    if (ra > 2e13) flyAnchor.multiplyScalar(2e13 / ra);
    flySpeedNow = v;
    flyEl.style.display = 'block';
    flyEl.textContent = 'FLIGHT \u00b7 ' + (flyKeys.boost ? '\u00D710 ' : '') + 'thrust ' +
      (v >= 1e7 ? Math.round(v / 1e3).toLocaleString('en-US') + ' km/s' :
        Math.round(v) + ' m/s');
  }
  flyEl.addEventListener('click', function () {
    if (typeof flyToggleTouch === 'function') flyToggleTouch();
  });

