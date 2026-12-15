  /* ============================================================
     9b. LOCK-ON TRANSIT — clicking any body glides the orbit centre
     from where you are to that body instead of teleporting. The
     transit time scales with the distance travelled (near hops are
     quick, sun-to-neptune takes seconds), eased with smoothstep.
     ============================================================ */

  var lock = null;                              // { key, belt, t, dur, lookW, fromDir, fromDist, dir, d1 }
  var LOCK_DUR_MIN = 0.7;                       // s: shortest transit (nearby)
  var LOCK_DUR_MAX = 4.0;                       // s: longest transit (across the system)
  var LOCK_DUR_LOG0 = 5.5;                      // log10(m) the minimum duration starts from
  var LOCK_DUR_PER_LOG = 0.5;                   // s added per order of magnitude of travel
  var LOCK_LOOK_SPAN = 0.62;                    // fraction of the transit spent rotating onto the target
  function lockDurationFor(d) {
    if (!(d > 1)) d = 1;
    return clamp(LOCK_DUR_MIN +
      LOCK_DUR_PER_LOG * (Math.log(d) / Math.LN10 - LOCK_DUR_LOG0),
      LOCK_DUR_MIN, LOCK_DUR_MAX);
  }
  function lockTargetWorld() {
    if (!lock) return null;
    return lock.belt >= 0
      ? (BELT.byIdx[lock.belt] && BELT.byIdx[lock.belt].world)
      : BODY_REG[lock.key].world;
  }

  function updateLock(dtMs) {
    if (!lock) return;
    lock.t += Math.min(dtMs, 100) / 1000;
    var s = Math.min(1, lock.t / lock.dur);
    var e = s * s * (3 - 2 * s);                // smoothstep: ease in, ease out
    var target = lockTargetWorld();
    if (!target) { lock = null; return; }
    // final offset direction is read from the live orbit state, so dragging
    // during a transit steers the arrival axis
    camDirFromAngles(view.az, view.el, _lockEndDir);
    // the camera flies a smooth arc around the body: direction slerps, radius
    // glides in log space. Ends exactly on the final orbit axis, so the
    // handover to orbit mode has nothing left to snap.
    slerpDir(lock.dir, lock.fromDir, _lockEndDir, e);
    var ld = Math.log(lock.fromDist) + (Math.log(lock.d1) - Math.log(lock.fromDist)) * e;
    view.dist = Math.exp(ld);
    view.distT = view.dist;
    focusWorld = target;
    // swing the aim from the old heading onto the body over the first part
    var w = Math.min(1, lock.t / (lock.dur * LOCK_LOOK_SPAN));
    lock.lookW = w * w * (3 - 2 * w);
    if (s >= 1) { lock = null; focusWorld = target; }
  }

  function setFocus(name) {
    var b = BODY_REG[name];
    if (!b) return;
    if (name === lookName) setLook(null);        // orbiting the body you aimed at: aim at its centre again
    flyMode = false;
    focusName = name;
    focusRadius = b.radius;
    MIN_DIST = U(focusRadius * 1.006);
    MAX_DIST = U(Math.max(9e12, focusRadius * 600));
    var d1 = clamp(U(focusRadius * 4.2), MIN_DIST, MAX_DIST);
    // every focus change is a transit: longer hops take longer, near hops are quick
    var fromOff = camWorld.clone().sub(b.world);   // camera offset from the new body
    var fromDist = Math.max(1, fromOff.length());
    fromOff.normalize();
    lock = { key: name, belt: -1, t: 0, dur: lockDurationFor(fromDist), lookW: 0,
             lookFrom: currentLookDir(new V3()),
             fromDir: fromOff.clone(), fromDist: fromDist, d1: d1,
             dir: fromOff.clone() };
    focusWorld = b.world;
    view.dist = fromDist;
    view.distT = fromDist;                      // driven by updateLock while the transit runs
    updateCamera();
    placeBodies();
    applyMoonVisibility();
    updateExposure();
    renderBodyList();
    syncBodyList();
    if (aimUI.orbitSel) {
      var beltOpt = document.getElementById('beltOpt');
      if (beltOpt) aimUI.orbitSel.removeChild(beltOpt);
      aimUI.orbitSel.value = name;
    }
    updateTitle();
    updateHUD();
  }

  /* ---- look target: the body the camera aims at, independent of the orbit
     centre. Any body can be chosen; null means "aim at the orbit centre". */
  function lookLabel() {
    var b = (lookName && BODY_REG[lookName]) ? BODY_REG[lookName] : null;
    return b ? b.label : null;
  }

  function updateTitle() {
    var name = BODY_REG[focusName] ? BODY_REG[focusName].label : 'Space';
    if (focusName.indexOf('belt:') === 0) {
      var r = BELT.byIdx[+focusName.slice(5)];
      name = r ? beltListName(r.name) : 'Asteroid';
    }
    var aim = lookLabel();
    document.getElementById('title').textContent = name + ', 1:1' +
      (aim && aim !== name ? '  \u00B7  looking at ' + aim : '');
  }

  var _lookDirTmp = new V3();
  function setLook(name) {
    if (name && !BODY_REG[name]) name = null;
    if (name === lookName) return;
    // the orbit angles are re-based onto the new frame without moving the
    // camera: read the current offset direction, swap frames, re-derive az/el
    camDirFromAngles(view.az, view.el, _lookDirTmp);
    lookName = name;
    anglesFromDir(_lookDirTmp, view);
    view.azT = view.az; view.elT = view.el;
    if (name && name !== focusName) {
      // glide round so the camera sits on the far side of the locked body with
      // the look target straight beyond it: the view axis passes through both,
      // the locked body stays centred and the target sits behind it in frame
      view.azT = 0;
      view.elT = 0;
    }
    if (aimUI.lookSel && aimUI.lookSel.value !== (name || '')) aimUI.lookSel.value = name || '';
    updateCamera();
    updateTitle();
  }

  var TMPV = new THREE.Vector3();
  var TMPD = new THREE.Vector3();
  var LABELS = labelEls.map(function (el) {
    return { el: el, key: el.getAttribute('data-body'), def: BODY_REG[el.getAttribute('data-body')] };
  });

  // true when another body sits between the camera and this one, so its badge
  // would otherwise float on top of a body that is actually in front of it
  function isOccluded(key) {
    var tb = BODY_REG[key];
    var tc = tb.mesh.position;                    // render space, camera at origin
    var near = tc.length() - tb.radius;
    if (near <= 0) return false;                  // camera inside or at the body
    TMPD.copy(tc).normalize();
    for (var o in BODY_REG) {
      if (o === key) continue;
      var ob = BODY_REG[o];
      if (!ob.mesh.visible) continue;
      var oc = ob.mesh.position;
      var b = TMPD.dot(oc);
      if (b <= 0) continue;                       // occluder is behind the camera
      var disc = b * b - (oc.lengthSq() - ob.radius * ob.radius);
      if (disc <= 0) continue;                    // ray misses that sphere
      var t0 = b - Math.sqrt(disc);
      if (t0 > 0 && t0 < near) return true;
    }
    return false;
  }

  /* ---- badge placement ------------------------------------------------
     A badge is an annotation attached to a disc, so it must never be painted
     over the silhouette of a body that is nearer to the camera (the DOM sits
     in front of the canvas, so no z-index can put a label behind a sphere).
     Each candidate slot is tested as a RECTANGLE against every nearer disc in
     OCC — the badge box plus its leader, not just one sample point — and
     against the badges already placed this frame. A candidate that overlaps a disc
     BEHIND the body is still legal (a badge over a farther planet reads as attached),
     so leader length is the outer loop and overlap the inner one: the badge takes the
     shortest gap it can get, and only a badge with no legal slot at all is hidden. */
  var LBL_PAD = 6;                             // clearance between box and any disc, px
  var LBL_GAP = 4;                             // clearance between two badges, px
  var LBL_LEADS = [12, 26, 48];                // leader lengths to try, in order
  /* only the chrome that paints an opaque plate: the HUD and lists are text
     straight over the scene, so badges may pass over them */
  var UI_EL = ['clock', 'rcHandle'];
  var UI_BOXES = [];                           // interface panels a badge must keep out of

  function rectVsDisc(x, y, w, h, sx, sy, r) {
    var dx = Math.max(x, Math.min(sx, x + w)) - sx;
    var dy = Math.max(y, Math.min(sy, y + h)) - sy;
    return dx * dx + dy * dy < r * r;
  }

  /* 0 = clean sky, 1 = over a body that is behind this one, 9 = blocked (occluder or other tag) */
  function boxPenalty(x, y, w, h, v, placed) {
    var i, o;
    for (i = 0; i < OCC.length; i++) {
      o = OCC[i];
      if (o.dist >= v.dist - 1) continue;        // its own disc, or one behind this body
      if (rectVsDisc(x, y, w, h, o.sx, o.sy, o.rpx + LBL_PAD)) return 9;
    }
    if (rectVsDisc(x, y, w, h, v.cx, v.cy, v.rpx + LBL_PAD)) return 9;
    for (i = 0; i < placed.length; i++) {
      var q = placed[i];
      if (x < q.x + q.w + LBL_GAP && x + w + LBL_GAP > q.x &&
          y < q.y + q.h + LBL_GAP && y + h + LBL_GAP > q.y) return 9;
    }
    /* legal, but sitting on a disc that is behind this body: readable, just not empty sky */
    for (i = 0; i < OCC.length; i++) {
      o = OCC[i];
      if (o.dist < v.dist - 1) continue;
      if (rectVsDisc(x, y, w, h, o.sx, o.sy, o.rpx + LBL_PAD)) return 1;
    }
    /* last resort before hiding it: the interface panels are opaque too */
    for (i = 0; i < UI_BOXES.length; i++) {
      var u = UI_BOXES[i];
      if (x < u.x + u.w + LBL_GAP && x + w + LBL_GAP > u.x &&
          y < u.y + u.h + LBL_GAP && y + h + LBL_GAP > u.y) return 2;
    }
    return 0;
  }

  /* first slot (above, below, right, left of the limb) whose penalty fits the budget */
  function badgeSlot(v, lead, W, H, placed, budget) {
    var slots = [
      { cls: '',      x: v.cx - v.w / 2,            y: v.cy - v.rpx - lead - v.h },
      { cls: 'below', x: v.cx - v.w / 2,            y: v.cy + v.rpx + lead },
      { cls: 'r',     x: v.cx + v.rpx + lead,       y: v.cy - v.h / 2 },
      { cls: 'l',     x: v.cx - v.rpx - lead - v.w, y: v.cy - v.h / 2 }
    ];
    for (var i = 0; i < slots.length; i++) {
      var s = slots[i];
      var x = Math.max(4, Math.min(W - v.w - 4, s.x));
      var y = Math.max(4, Math.min(H - v.h - 4, s.y));
      if (boxPenalty(x, y, v.w, v.h, v, placed) > budget) continue;
      /* the leader the clamped position actually needs */
      var leadLen;
      if (s.cls === '') leadLen = (v.cy - v.rpx) - (y + v.h);
      else if (s.cls === 'below') leadLen = y - (v.cy + v.rpx);
      else if (s.cls === 'r') leadLen = x - (v.cx + v.rpx);
      else leadLen = (v.cx - v.rpx) - (x + v.w);
      if (leadLen < 2) leadLen = 2;
      return { x: x, y: y, cls: s.cls, lead: leadLen };
    }
    return null;
  }

  /* ---- badge motion ---------------------------------------------------
     The solver picks a target box every frame; the DOM follows it with an
     exponential ease, so a badge glides to a new slot instead of snapping, and
     a badge that leaves the screen fades at its last spot instead of blinking.
     The leader is drawn from the limb to the badge edge each frame, so it stays
     attached the whole way across and never has to flip direction. */
  var LBL_TAU_POS = 90;                        // ms to close 63% of a jump
  var LBL_TAU_OP = 150;                        // ms for the fade
  var lblClock = 0;

  function drawLeader(b, s) {
    var leadEl = b.leadEl;
    if (!leadEl) return;
    var w = b._w, h = b._h, cx = b.cx, cy = b.cy, r = b.rpx;
    if (cx == null || w == null) { leadEl.style.width = '0px'; return; }
    var bx = s.x + w / 2, by = s.y + h / 2;
    var dx = bx - cx, dy = by - cy, d = Math.sqrt(dx * dx + dy * dy);
    if (d < 1) { leadEl.style.width = '0px'; return; }
    var lx = cx + dx / d * r, ly = cy + dy / d * r;               // point on the limb
    var px = Math.max(s.x, Math.min(lx, s.x + w));                // nearest point on the badge
    var py = Math.max(s.y, Math.min(ly, s.y + h));
    var ax = px - lx, ay = py - ly;
    var len = Math.sqrt(ax * ax + ay * ay);
    if (len < 1) { leadEl.style.width = '0px'; return; }
    leadEl.style.left = (lx - s.x).toFixed(1) + 'px';
    leadEl.style.top = (ly - s.y).toFixed(1) + 'px';
    leadEl.style.width = len.toFixed(1) + 'px';
    leadEl.style.transform = 'rotate(' + Math.atan2(ay, ax).toFixed(4) + 'rad)';
  }

  function labelUpdate(now) {
    var t = now || (window.performance ? performance.now() : Date.now());
    var dt = lblClock ? Math.min(t - lblClock, 120) : 16;
    lblClock = t;
    var kPos = 1 - Math.exp(-dt / LBL_TAU_POS);
    var kOp = 1 - Math.exp(-dt / LBL_TAU_OP);
    applyMoonVisibility();
    beltLabelUpdate();
    var cv = renderer.domElement, W = cv.clientWidth, H = cv.clientHeight;
    var tanV = Math.tan(FOV * D2R / 2);
    var i, j, el, b, mesh, p, dist;
    var vis = [], placed = [];
    /* the opaque chrome a badge must not end up underneath */
    UI_BOXES.length = 0;
    for (i = 0; i < UI_EL.length; i++) {
      var ui = document.getElementById(UI_EL[i]);
      if (!ui) continue;
      var ur = ui.getBoundingClientRect();
      if (ur.width > 1 && ur.height > 1) UI_BOXES.push({ x: ur.left, y: ur.top, w: ur.width, h: ur.height });
    }
    for (i = 0; i < LABELS.length; i++) {
      b = LABELS[i];
      b.tOn = false;
      el = b.el;
      mesh = b.def.mesh;
      /* a belt label exists while its layer is on or its body is focused, and
         only for rocks close enough to read as a body rather than a speck */
      if (b.focusKey && !(BELT.on || focusName === b.focusKey)) continue;
      if (!mesh || !mesh.visible || (!b.focusKey && isOccluded(b.key))) continue;
      dist = mesh.position.length();
      if (b.focusKey && dist > 6e9) continue;
      p = TMPV.copy(mesh.position).applyMatrix4(camera.matrixWorldInverse);
      if (p.z > -0.001) continue;
      p.applyMatrix4(camera.projectionMatrix);
      if (Math.abs(p.x) > 1.02 || Math.abs(p.y) > 1.02) continue;
      var radiusPx = Math.tan(Math.asin(Math.min(1, b.def.radius / Math.max(dist, 1)))) / tanV * (H * 0.5);
      var cx = (p.x * 0.5 + 0.5) * W;
      var cy = (0.5 - p.y * 0.5) * H;            // NDC y points up, screen y points down
      /* an asteroid in front of this body must hide its tag too */
      if (occHit(cx, cy, dist)) continue;
      b.cx = cx; b.cy = cy; b.rpx = radiusPx;
      /* show it just long enough to measure its box */
      if (!b._w) { el.style.display = 'block'; b._w = el.offsetWidth || 58; b._h = el.offsetHeight || 20; }
      vis.push({ b: b, el: el, dist: dist, cx: cx, cy: cy, rpx: radiusPx, w: b._w, h: b._h });
    }
    /* nearest first: close bodies claim their space, far ones route around them */
    vis.sort(function (a, c) { return a.dist - c.dist; });
    for (i = 0; i < vis.length; i++) {
      var v = vis[i], slot = null;
      /* short leaders win over empty sky: a badge 12 px from its limb sitting on a
         disc that is BEHIND it reads as attached, while a long tether into black
         sky reads as a bug. So walk lead length first, penalty second — clean sky is
         only ever preferred at the same gap. Last resort is the chrome, then hide. */
      for (j = 0; j < LBL_LEADS.length && !slot; j++) {
        for (var budget = 0; budget <= 2 && !slot; budget++) {
          slot = badgeSlot(v, LBL_LEADS[j], W, H, placed, budget);
        }
      }
      if (!slot) { if (b.focusKey) BELT_LBL_OCCL++; continue; }
      if (b.focusKey) BELT_LBL_SHOWN++;
      v.b.tOn = true; v.b.tx = slot.x; v.b.ty = slot.y;
      if (hoveredLabel === v.b) v.b.sub.textContent = fmtDist(v.dist) + ' away';
      placed.push({ x: slot.x, y: slot.y, w: v.w, h: v.h, el: v.el, dist: v.dist });
    }
    /* draw nearer badges on top, so the Moon can never cover the Earth in front of it */
    placed.sort(function (a, c) { return a.dist - c.dist; });
    for (i = 0; i < placed.length; i++) placed[i].el.style.zIndex = String(placed.length - i);
    /* ease every badge toward its target */
    for (i = 0; i < LABELS.length; i++) {
      b = LABELS[i];
      el = b.el;
      var s = b.s || (b.s = { x: 0, y: 0, op: 0, on: false, shown: false });
      if (b.tOn) {
        if (!s.on) { s.x = b.tx; s.y = b.ty; s.on = true; }   // appear in place, then fade in
        else { s.x += (b.tx - s.x) * kPos; s.y += (b.ty - s.y) * kPos; }
        s.op += (1 - s.op) * kOp;
      } else {
        s.on = false;
        s.op += (0 - s.op) * kOp;
        if (s.op < 0.02) {
          if (s.shown || el.style.display !== 'none') { el.style.display = 'none'; s.shown = false; }
          continue;
        }
      }
      if (!s.shown) { el.style.display = 'block'; s.shown = true; }
      el.style.opacity = s.op < 0.999 ? s.op.toFixed(3) : '';
      el.style.left = s.x.toFixed(1) + 'px';
      el.style.top = s.y.toFixed(1) + 'px';
      if (b.tOn) drawLeader(b, s);
      else if (b.leadEl) b.leadEl.style.width = '0px';   // fading: no stale streak
      el.classList.toggle('below', (s.y + b._h / 2) > (b.cy || 0));
    }
  }
  /* badge boxes are cached; a resize can change the font metrics under them */
  window.addEventListener('resize', function () {
    for (var i = 0; i < LABELS.length; i++) LABELS[i]._w = 0;
  });

  for (var li = 0; li < LABELS.length; li++) {
    decorateLabel(LABELS[li]);
  }

  /* a badge carries its leader line, its distance readout and its click. Belt
     labels are built later (once the catalogue has loaded) but get exactly the
     same furniture, so a rock's tag behaves like a planet's. */
  function decorateLabel(entry, onClick) {
    entry.el.style.display = 'none';       // the animator reveals it on its first target
    var leadEl = document.createElement('div');
    leadEl.className = 'lead';
    entry.el.appendChild(leadEl);
    entry.leadEl = leadEl;
    var sub = document.createElement('div');
    sub.className = 'ldist';
    entry.el.appendChild(sub);
    entry.sub = sub;
    entry.el.addEventListener('mouseenter', function () {
      hoveredLabel = entry;
      sub.textContent = fmtDist(entry.def.mesh.position.length()) + ' away';
      sub.style.display = 'block';
    });
    entry.el.addEventListener('mouseleave', function () {
      if (hoveredLabel === entry) hoveredLabel = null;
      sub.style.display = 'none';
    });
    entry.el.addEventListener('click', function (ev) {
      ev.stopPropagation();
      if (onClick) onClick();
      else setFocus(entry.el.getAttribute('data-body'));
    });
  }
  document.getElementById('bodies').addEventListener('click', function (ev) {
    var row = ev.target.closest ? ev.target.closest('.brow') : null;
    if (row) setFocus(row.getAttribute('data-body'));
  });

  // clicking the body itself, not just its label
  function pickAt(clientX, clientY) {
    var r = canvas.getBoundingClientRect();
    ndc.set(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    var pick = [];
    for (var pk in BODY_REG) pick.push(BODY_REG[pk].mesh);
    var hits = raycaster.intersectObjects(pick, false);
    hits = hits.filter(function (h) { return h.object.visible; });
    return hits.length ? hits[0].object : null;
  }
  canvas.addEventListener('pointerup', function (e) {
    if (!downPos) return;
    /* in free flight the scene is a control surface, not a picker: the tap that
       ends the drag would otherwise grab a body and drop the flight. Bodies are
       still picked from the list, the labels and the belt rows. */
    if (flyMode) { downPos = null; return; }
    var moved = Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y);
    var held = Date.now() - downPos.t;
    downPos = null;
    if (moved > 6 || held > 700) return;          // that was a drag, not a click
    var obj = pickAt(e.clientX, e.clientY);
    if (obj) {
      for (var k in BODY_REG) {
        if (BODY_REG[k].mesh === obj) { setFocus(k); break; }
      }
      return;
    }
    var bi = pickBelt(e.clientX, e.clientY);
    if (bi >= 0) focusBeltIndex(bi);
  });
  syncBodyList();
  renderBodyList();

  /* ---- camera target UI: the orbit body and the look-at body are chosen
     independently, so any two bodies in the system can be paired. ---- */
  (function initAimUI() {
    var orbitSel = document.getElementById('orbitSel');
    var lookSel = document.getElementById('lookSel');
    if (!orbitSel || !lookSel) return;
    var ORDER = ['sun', 'mercury', 'venus', 'earth', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune'];
    var list = [];
    for (var i = 0; i < ORDER.length; i++) {
      var pk = ORDER[i];
      list.push({ key: pk, label: BODY_REG[pk].label });
      for (var j = 0; j < MOONS.length; j++) {
        if (MOONS[j].parent === pk) list.push({ key: MOONS[j].key, label: '\u00b7 ' + MOONS[j].name });
      }
    }
    function fill(sel, opts) {
      sel.innerHTML = '';
      for (var k = 0; k < opts.length; k++) {
        var o = document.createElement('option');
        o.value = opts[k].key;
        o.textContent = opts[k].label;
        sel.appendChild(o);
      }
    }
    fill(orbitSel, list);
    fill(lookSel, [{ key: '', label: 'none \u00b7 orbit centre' }].concat(list));
    orbitSel.value = focusName;
    orbitSel.addEventListener('change', function () { setFocus(this.value); });
    lookSel.addEventListener('change', function () { setLook(this.value || null); });
    aimUI.orbitSel = orbitSel;
    aimUI.lookSel = lookSel;
  })();

