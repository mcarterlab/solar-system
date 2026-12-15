  /* ============================================================
     11. HUD + RULER
     ============================================================ */

  var elDist = document.getElementById('lv-dist');
  var elAlt = document.getElementById('lv-alt');
  var elMoon = document.getElementById('lv-moon');
  var elAng = document.getElementById('lv-ang');
  var elSun = document.getElementById('lv-sun');
  var elIrr = document.getElementById('lv-irr');
  var elSang = document.getElementById('lv-sang');
  var elExp = document.getElementById('lv-exp');
  var elMerc = document.getElementById('lv-merc');
  var elVen = document.getElementById('lv-ven');
  var rowMerc = document.getElementById('row-merc');
  var rowVen = document.getElementById('row-ven');
  var barEl = document.getElementById('bar');
  var labelEl = document.getElementById('rlabel');

  function fmtInt(n) { return Math.round(n).toLocaleString('en-US'); }
  function fmtDist(m) {
    if (m >= 1e11) return (m / 1e3).toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + ' km';
    if (m >= 1e7) return fmtInt(m / 1e3) + ' km';
    return fmtInt(m) + ' m';
  }
  function fmtW(w) {
    if (w >= 100) return w.toFixed(0) + ' W/m\u00B2';
    if (w >= 1) return w.toFixed(1) + ' W/m\u00B2';
    return w.toPrecision(3) + ' W/m\u00B2';
  }
  function niceLength(x) {
    var e = Math.floor(Math.log(x) / Math.LN10);
    var f = x / Math.pow(10, e);
    var n = f >= 5 ? 5 : (f >= 2 ? 2 : 1);
    return n * Math.pow(10, e);
  }
  function fmtLen(m) {
    if (m >= 1000) {
      var km = m / 1000;
      return (km >= 10 ? fmtInt(km) : km.toFixed(km >= 1 ? 1 : 2)) + ' km';
    }
    if (m >= 10) return fmtInt(m) + ' m';
    return m.toFixed(m >= 1 ? 1 : 2) + ' m';
  }

  function focusLabel() {
    if (focusName === 'free') return 'free space';
    if (focusName.indexOf('belt:') === 0) {
      var r = BELT.byIdx[+focusName.slice(5)];
      return r ? r.shortName : 'asteroid';
    }
    var b = BODY_REG[focusName];
    return b ? b.label : 'space';
  }

  var lastHud = -1;
  function updateHUD() {
    var dFocus = camWorld.distanceTo(focusWorld);
    var dMoon = moon.position.length();
    var dSun = camWorld.distanceTo(sunWorld);
    var irr = SUN.irradiance1AU * Math.pow(AU / dSun, 2);

    elDistKey.textContent = focusName === 'free'
      ? 'camera \u2192 orbit centre' : 'camera \u2192 ' + focusLabel() + ' centre';
    if (beltInfoEl) beltInfoEl.classList.toggle('on', focusName.indexOf('belt:') === 0);
    elDist.textContent = fmtDist(dFocus);
    var alt = dFocus - focusRadius;
    elAlt.textContent = alt > 0 ? 'alt ' + fmtDist(alt) : 'inside';

    // drop the row that would just repeat the focus line
    elMoon.parentNode.style.display = focusName === 'moon' ? 'none' : '';
    elSun.parentNode.style.display = focusName === 'sun' ? 'none' : '';
    rowMerc.style.display = focusName === 'mercury' ? 'none' : '';
    rowVen.style.display = focusName === 'venus' ? 'none' : '';
    elMerc.textContent = fmtDist(earthWorld.distanceTo(mercuryWorld));
    elVen.textContent = fmtDist(earthWorld.distanceTo(venusWorld));

    if (moon.visible) {
      elMoon.textContent = fmtDist(dMoon);
      var ang = 2 * Math.asin(Math.min(1, MOON.meanRadius / dMoon));
      var px = (Math.tan(ang / 2) / Math.tan(FOV * D2R / 2)) * (renderer.domElement.clientHeight / 2) * 2;
      elAng.textContent = fmtInt(ang * 206264.806) + '\u2033  (' +
        (px >= 10 ? fmtInt(px) : px.toFixed(1)) + ' px)';
    } else {
      elMoon.textContent = 'hidden';
      elAng.textContent = '\u2013';
    }

    elSun.textContent = fmtDist(dSun);
    elIrr.textContent = fmtW(irr);
    var sang = 2 * Math.atan(SUN.radius / dSun);
    elSang.textContent = (sang * 180 / Math.PI).toFixed(3) + '\u00B0  (' +
      fmtInt(sang * 206264.806) + '\u2033)';
    elExp.textContent = (exposureCurrent >= 10 ? '\u00D7 ' + fmtInt(exposureCurrent)
      : exposureCurrent >= 0.01 ? '\u00D7 ' + exposureCurrent.toFixed(2)
      : '\u00D7 ' + exposureCurrent.toExponential(1)) +
      (exposureMode === 0 ? '' : '  \u00B7 ' + (exposureMode === 1 ? 'true' : 'eye'));

    var hPx = renderer.domElement.clientHeight;
    if (hPx > 0) {
      var worldPerPx = 2 * view.dist * Math.tan(FOV * D2R / 2) / hPx;
      var nice = niceLength(150 * worldPerPx);
      barEl.style.width = (nice / worldPerPx).toFixed(1) + 'px';
      labelEl.textContent = fmtLen(nice);
    }
  }

  // keep the glare proportional to the Sun's apparent size, and never let it
  // swallow the whole frame when the camera is parked close in
