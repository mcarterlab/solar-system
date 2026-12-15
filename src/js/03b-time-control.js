  function applyPlanetQuat(mesh, name, jdTT) {
    if (!planetAxes(name, jdTT)) return;
    _qm.makeBasis(_ax, _ay, _az);
    mesh.quaternion.setFromRotationMatrix(_qm);
  }
  function applyTidalQuat(mesh, el) {
    var p = el._p, pw = WORLD[el.parent], mw = WORLD[el.key];
    _at.copy(pw).sub(mw).normalize();
    _ax.copy(_at).addScaledVector(p, -_at.dot(p));
    if (_ax.lengthSq() < 1e-12) _ax.set(1, 0, 0);
    _ax.normalize();
    _ay.copy(p);
    _az.crossVectors(_ax, _ay).normalize();
    _qm.makeBasis(_ax, _ay, _az);
    mesh.quaternion.setFromRotationMatrix(_qm);
  }
  function updateRotations() {
    var hPx = renderer.domElement.clientHeight;
    var tanV = Math.tan(FOV * D2R / 2);
    for (var key in BODY_REG) {
      if (key === 'sun') continue;
      var b = BODY_REG[key];
      if (!b.mesh || !b.mesh.visible) continue;
      var dist = b.mesh.position.length();
      var px = Math.tan(Math.asin(Math.min(1, b.radius / Math.max(dist, 1)))) / tanV * (hPx * 0.5);
      if (key !== focusName && px <= 2) continue;
      if (ROT_ELEMS[key]) applyPlanetQuat(b.mesh, key, TIME.jdTT);
      else if (MOON_EL_BY_KEY[key]) applyTidalQuat(b.mesh, MOON_EL_BY_KEY[key]);
    }
  }

  /* ---- time ---- */
  var SPEEDS = [1, 60, 3600, 86400, 604800, 2629746];
  var SPEED_LABELS = ['1\u00D7', '60\u00D7', '1 h/s', '1 d/s', '1 wk/s', '1 mo/s'];
  var TIME = {
    simMs: Date.now(), idx: 0, speed: 1, paused: false,
    jdUTC: 0, jdTT: 0,
    minMs: Date.UTC(1800, 0, 1), maxMs: Date.UTC(2200, 0, 1),
    atLimit: false, hiddenAt: 0
  };
  function syncTime() {
    TIME.jdUTC = TIME.simMs / 86400000.0 + 2440587.5;
    TIME.jdTT = TIME.jdUTC + TT_MINUS_UTC;
  }
  function clampTime() {
    TIME.atLimit = false;
    if (TIME.simMs < TIME.minMs) { TIME.simMs = TIME.minMs; TIME.atLimit = true; }
    if (TIME.simMs > TIME.maxMs) { TIME.simMs = TIME.maxMs; TIME.atLimit = true; }
    if (TIME.atLimit && TIME.speed > 1) TIME.paused = true;
  }
  function advanceTime(dtMs) {
    if (!TIME.paused && dtMs > 0) TIME.simMs += dtMs * TIME.speed;
    clampTime();
    syncTime();
  }
  function setSpeedIndex(i) {
    TIME.idx = clamp(i, 0, SPEEDS.length - 1);
    TIME.speed = SPEEDS[TIME.idx];
    if (TIME.atLimit) TIME.paused = false;
    updateClockHUD();
  }
  function togglePause() { TIME.paused = !TIME.paused; updateClockHUD(); }
  function setNow() {
    TIME.simMs = Date.now(); TIME.idx = 0; TIME.speed = 1; TIME.paused = false;
    clampTime(); syncTime(); updateClockHUD();
    updateEphemeris(0, true);            // time jump: snap every body immediately
  }
  function setTimeMs(ms) {
    TIME.simMs = ms; clampTime(); syncTime(); updateClockHUD();
    updateEphemeris(0, true);            // time jump: snap every body immediately
  }

  var clockTimeEl = document.getElementById('clock-time');
  var clockRateEl = document.getElementById('clock-rate');
  function updateClockHUD() {
    if (!clockTimeEl) return;
    var iso = new Date(TIME.simMs).toISOString();
    clockTimeEl.textContent = iso.slice(0, 10) + ' ' + iso.slice(11, 19) + ' UTC';
    clockRateEl.textContent = SPEED_LABELS[TIME.idx] + ' \u00B7 ' + (TIME.paused ? 'paused' : 'running')
      + (TIME.atLimit ? ' \u00B7 limit' : '');
    beltLineUpdate();
  }

  var ephMicros = 0;
  /* throttle state: planets + Moon + near satellites at 20 Hz, far satellites
     at 2 Hz. dtMs fed in is wall/loop time, not sim time, so the cadence is a
     frame-rate match, not a function of the clock speed. */
  var EPH_RATE = { accum: 1e9, satAccum: 1e9 };
  var EPH_PERIOD_MS = 50;      // 20 Hz
  var EPH_SAT_MS = 500;        // 2 Hz
  function updateEphemeris(dtMs, force) {
    var t0 = performance.now();
    if (force) {
      // snap: exactly the canonical recompute, at the current jdTT
      EPH_RATE.accum = 0; EPH_RATE.satAccum = 0;
      computePlanetsLive(TIME.jdTT);
      computeSatelliteSet(TIME.jdTT, EPH_NEAR_SAT);
      computeSatelliteSet(TIME.jdTT, EPH_FAR_SAT);
      ephMicros = (performance.now() - t0) * 1000;
      return;
    }
    // a frozen clock cannot move any body: leave the exact positions in place
    if (TIME.paused) { ephMicros = 0; return; }
    EPH_RATE.accum += (dtMs || 0);
    EPH_RATE.satAccum += (dtMs || 0);
    if (EPH_RATE.accum >= EPH_PERIOD_MS) {
      EPH_RATE.accum = 0;
      computePlanetsLive(TIME.jdTT);
      computeSatelliteSet(TIME.jdTT, EPH_NEAR_SAT);
    }
    if (EPH_RATE.satAccum >= EPH_SAT_MS) {
      EPH_RATE.satAccum = 0;
      computeSatelliteSet(TIME.jdTT, EPH_FAR_SAT);
    }
    ephMicros = (performance.now() - t0) * 1000;
  }
  syncTime();
  updateClockHUD();

  (function bindTimeControls() {
    var slow = document.getElementById('clock-slow');
    var fast = document.getElementById('clock-fast');
    var pause = document.getElementById('clock-pause');
    var now = document.getElementById('clock-now');
    if (slow) slow.addEventListener('click', function () { setSpeedIndex(TIME.idx - 1); });
    if (fast) fast.addEventListener('click', function () { setSpeedIndex(TIME.idx + 1); });
    if (pause) pause.addEventListener('click', function () { togglePause(); });
    if (now) now.addEventListener('click', function () { setNow(); });
    window.addEventListener('keydown', function (e) {
      var tag = (e.target && e.target.tagName) || '';
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (e.key === ' ') { e.preventDefault(); togglePause(); }
      else if (e.key === 'n' || e.key === 'N') { setNow(); }
      else if (e.key === '+' || e.key === '=') { setSpeedIndex(TIME.idx + 1); }
      else if (e.key === '-' || e.key === '_') { setSpeedIndex(TIME.idx - 1); }
    });
  })();


