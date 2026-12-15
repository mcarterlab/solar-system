  /* ============================================================
     10. INPUT
     ============================================================ */

  var pointers = new Map();
  var pinchDist = 0;
  var downPos = null;

  /* ---- touch free flight -------------------------------------------------
     A double tap on the scene toggles free flight; while flying, a finger drag
     becomes a virtual stick (screen direction -> thrust direction), and two
     fingers keep the pinch zoom while their shared centroid steers the orbit.
     Picking a body leaves flight, exactly as the keyboard does. */
  var FLY_DEAD = 14;        // px of drag before a direction engages
  var FLY_BOOST_PX = 220;   // drag past this and the x10 boost engages
  var flyStick = { id: -1, x: 0, y: 0 };
  var flyReturnTo = 'earth';

  function flyKeysClear() {
    flyKeys.w = flyKeys.a = flyKeys.s = flyKeys.d = 0;
    flyKeys.r = flyKeys.f = 0;
    flyKeys.boost = 0;
  }
  function flyStickBegin(e) {
    flyStick.id = e.pointerId;
    flyStick.x = e.clientX; flyStick.y = e.clientY;
    flyKeysClear();
  }
  function flyStickMove(e) {
    var dx = e.clientX - flyStick.x, dy = e.clientY - flyStick.y;
    flyKeys.d = dx > FLY_DEAD ? 1 : 0;
    flyKeys.a = dx < -FLY_DEAD ? 1 : 0;
    flyKeys.w = dy < -FLY_DEAD ? 1 : 0;      // drag up = forward
    flyKeys.s = dy > FLY_DEAD ? 1 : 0;
    flyKeys.boost = (Math.abs(dx) > FLY_BOOST_PX || Math.abs(dy) > FLY_BOOST_PX) ? 1 : 0;
  }
  function flyStickEnd() {
    flyStick.id = -1;
    flyKeysClear();
  }
  function flyToggleTouch() {
    if (flyMode) {
      flyStickEnd();
      if (typeof setFocus === 'function' && BODY_REG[flyReturnTo]) setFocus(flyReturnTo);
      return;
    }
    if (focusName && focusName !== 'free' && BODY_REG[focusName]) flyReturnTo = focusName;
    flyEnter();
  }

  function onDown(e) {
    /* pointer capture is harmless and useful for a mouse. On a touch pointer
       Safari's capture has been known to swallow every move after the first,
       which reads on a phone as "the page does not answer my finger" - so a
       touch is never captured. */
    if (e.pointerType !== 'touch') {
      try { canvas.setPointerCapture(e.pointerId); } catch (err) {}
    }
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    pinchDist = 0;
    downPos = { x: e.clientX, y: e.clientY, t: Date.now() };
    if (flyMode && pointers.size === 1 && e.pointerType === 'touch') flyStickBegin(e);
  }
  function onMove(e) {
    var p = pointers.get(e.pointerId);
    if (!p) return;
    var dx = e.clientX - p.x, dy = e.clientY - p.y;
    p.x = e.clientX; p.y = e.clientY;

    if (pointers.size === 1) {
      /* the drag-to-thrust stick is a finger gesture. A mouse keeps orbiting in
         flight, which is how flight was defined on the desktop: WASD translates
         the orbit centre, the mouse still turns it */
      if (flyMode && e.pointerType === 'touch') {
        if (e.pointerId === flyStick.id) flyStickMove(e);
        return;
      }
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
      /* two fingers still steer while flying: their centroid turns the view, so
         the stick hand is free for thrust */
      if (flyMode) {
        view.azT -= dx * 0.003;
        view.elT = clamp(view.elT + dy * 0.003, -1.53, 1.53);
      }
      pinchDist = d;
    }
  }
  var pSeen = 0;                                   // ms of the last pointer event
  canvas.addEventListener('pointerdown', function (e) {
    pSeen = Date.now();
    onDown(e);
  });
  canvas.addEventListener('pointermove', function (e) { onMove(e); });
  var lastTap = null;
  var TAP_GAP = 400;        // ms between two taps that still count as a double
  var TAP_SLOP = 18;        // px a tap may wander and still be a tap
  var TAP_HOLD = 320;       // ms a tap may last
  var TAP_NEAR = 44;        // px between the two taps
  function release(e, allowTap) {
    pointers.delete(e.pointerId);
    if (pointers.size < 2) pinchDist = 0;
    if (e.pointerId === flyStick.id) flyStickEnd();
    /* pointerup is the end of a gesture and may be a tap; pointercancel and
       pointerleave also fire around a touch and must not rewrite the tap state,
       otherwise the second tap of a double never sees the first one */
    if (!allowTap) return;
    if (!downPos || pointers.size > 0) { lastTap = null; return; }
    var moved = Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y);
    var held = Date.now() - downPos.t;
    if (moved > TAP_SLOP || held > TAP_HOLD) { lastTap = null; return; }
    var now = Date.now();
    if (lastTap && now - lastTap.t < TAP_GAP &&
        Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < TAP_NEAR) {
      lastTap = null;
      /* this release belongs to the double tap, not to a body pick: clearing
         downPos stops the picking handler in 19-lockon firing as well */
      downPos = null;
      /* two quick taps ON a body are two picks (zoom in twice), not a mode
         switch: only empty sky toggles flight, so a phone cannot lose its
         rotate gesture to a double tap on a planet. Leaving flight always
         works, wherever the tap lands. */
      if (flyMode || !pickAt(e.clientX, e.clientY)) flyToggleTouch();
    } else {
      lastTap = { x: e.clientX, y: e.clientY, t: now };
    }
  }
  canvas.addEventListener('pointerup', function (e) { release(e, true); });
  canvas.addEventListener('pointercancel', function (e) { release(e, false); });
  canvas.addEventListener('pointerleave', function (e) { release(e, false); });

  /* ---- touch mirror -------------------------------------------------------
     A phone can deliver no pointer events at all (an in-app webview) or lose
     them after the first move (pointer capture on a touch pointer). Touch
     events therefore drive the same three functions, and stay out of the way
     of any gesture a pointer event has just claimed - so a browser that has
     both paths never moves the camera twice. */
  var TOUCH_QUIET = 400;                 // ms after a pointerdown that touch is ignored
  function tEv(t) {
    return { pointerId: -1 - t.identifier, clientX: t.clientX, clientY: t.clientY, pointerType: 'touch' };
  }
  canvas.addEventListener('touchstart', function (e) {
    if (Date.now() - pSeen < TOUCH_QUIET) return;
    /* a stale captured pointer id would count as a second finger: drop it */
    pointers.forEach(function (v, k) { if (k >= 0) pointers.delete(k); });
    for (var i = 0; i < e.changedTouches.length; i++) onDown(tEv(e.changedTouches[i]));
  }, { passive: true });
  canvas.addEventListener('touchmove', function (e) {
    if (Date.now() - pSeen < TOUCH_QUIET) return;
    e.preventDefault();                  // no page scroll, no iOS rubber band
    for (var i = 0; i < e.changedTouches.length; i++) onMove(tEv(e.changedTouches[i]));
  }, { passive: false });
  function touchEnd(e, allowTap) {
    if (Date.now() - pSeen < TOUCH_QUIET) return;
    for (var i = 0; i < e.changedTouches.length; i++) release(tEv(e.changedTouches[i]), allowTap);
  }
  canvas.addEventListener('touchend', function (e) { touchEnd(e, true); }, { passive: true });
  canvas.addEventListener('touchcancel', function (e) { touchEnd(e, false); }, { passive: true });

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

