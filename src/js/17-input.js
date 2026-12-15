  /* ============================================================
     10. INPUT
     ============================================================ */

  var pointers = new Map();
  var pinchDist = 0;
  var downPos = null;

  canvas.addEventListener('pointerdown', function (e) {
    try { canvas.setPointerCapture(e.pointerId); } catch (err) {}
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    pinchDist = 0;
    downPos = { x: e.clientX, y: e.clientY, t: Date.now() };
  });
  canvas.addEventListener('pointermove', function (e) {
    var p = pointers.get(e.pointerId);
    if (!p) return;
    var dx = e.clientX - p.x, dy = e.clientY - p.y;
    p.x = e.clientX; p.y = e.clientY;

    if (pointers.size === 1) {
      // drag sets the orbit target; smoothView() eases the camera onto it each frame
      view.azT -= dx * 0.006;
      view.elT = clamp(view.elT + dy * 0.006, -1.53, 1.53);
    } else if (pointers.size === 2) {
      var pts = [];
      pointers.forEach(function (q) { pts.push(q); });
      var d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      if (pinchDist > 0 && d > 0) {
        var mul = pinchDist / d;
        if (lock) lock.d1 = clamp(lock.d1 * mul, MIN_DIST, MAX_DIST);
        else view.distT = clamp(view.distT * mul, MIN_DIST, MAX_DIST);
      }
      pinchDist = d;
    }
  });
  function release(e) {
    pointers.delete(e.pointerId);
    if (pointers.size < 2) pinchDist = 0;
  }
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);
  canvas.addEventListener('pointerleave', release);

  canvas.addEventListener('wheel', function (e) {
    e.preventDefault();
    // accumulate into the zoom target; the frame loop glides toward it
    var mul = Math.pow(1.0016, e.deltaY);
    if (lock) lock.d1 = clamp(lock.d1 * mul, MIN_DIST, MAX_DIST);  // steer a transit in progress
    else view.distT = clamp(view.distT * mul, MIN_DIST, MAX_DIST);
  }, { passive: false });

  var moonBtn = document.getElementById('moonBtn');
  var moonsOn = true;                              // one flag for every moon of every planet
  var MOON_VISIBLE_MAX_DIST = 1e9;                 // 1,000,000 km from the parent: moons shown inside this
  // each planetary system can be seen whole: at least 1,000,000 km, or 1.25x
  // its outermost moon distance (Saturn's Iapetus is 3.56M km out)
  var MOON_SYSTEM_MAX_DIST = {};
  for (var mi = 0; mi < MOON_SYS.length; mi++) {
    var mm = MOON_SYS[mi], reach = BODY_REG[mm.key].semiMajorAxis * 1.25;
    if (!(mm.parent in MOON_SYSTEM_MAX_DIST) || reach > MOON_SYSTEM_MAX_DIST[mm.parent]) {
      MOON_SYSTEM_MAX_DIST[mm.parent] = reach;
    }
  }
  function applyMoonVisibility() {
    for (var i = 0; i < MOON_SYS.length; i++) {
      var m = MOON_SYS[i], pb = BODY_REG[m.parent];
      var limit = Math.max(MOON_VISIBLE_MAX_DIST, MOON_SYSTEM_MAX_DIST[m.parent] || 0);
      var v = moonsOn && camWorld.distanceTo(pb.world) <= limit;
      m.mesh.visible = v;
      if (m.orbit) m.orbit.visible = v;
    }
  }
  function toggleMoons() {
    moonsOn = !moonsOn;
    moonBtn.textContent = 'Moons: ' + (moonsOn ? 'on' : 'off');
    applyMoonVisibility();
  }
  moonBtn.addEventListener('click', toggleMoons);
  window.addEventListener('keydown', function (e) {
    var tag = (e.target && e.target.tagName) || '';
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    var k = e.key;
    if (k === 'm' || k === 'M') { toggleMoons(); return; }
    if (k === 'b' || k === 'B') { beltToggle(); return; }
    if (k === 'g' || k === 'G') { beltCycleMode(); return; }
    if (k === 'Shift') { flyKeys.boost = 1; return; }
    var lower = k.length === 1 ? k.toLowerCase() : k;
    if (lower === 'w' || lower === 'a' || lower === 's' || lower === 'd' ||
        lower === 'r' || lower === 'f') {
      if (!flyMode) flyEnter();
      flyKeys[lower] = 1;
      e.preventDefault();
    }
  });
  window.addEventListener('keyup', function (e) {
    var k = e.key;
    if (k === 'Shift') { flyKeys.boost = 0; return; }
    var lower = k.length === 1 ? k.toLowerCase() : k;
    if (lower in flyKeys) { flyKeys[lower] = 0; e.preventDefault(); }
  });
  window.addEventListener('blur', function () {
    for (var kk in flyKeys) flyKeys[kk] = 0;
  });

