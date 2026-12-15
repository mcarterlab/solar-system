  /* ============================================================
     4. TEXTURES (procedural, zero assets) + albedo calibration
     ============================================================ */

  function rng(seed) {
    return function () {
      seed = (seed * 1664525 + 1013904223) & 0x7fffffff;
      return seed / 0x7fffffff;
    };
  }
  function srgb2lin(c) {
    return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  }
  // mean linear luminance of a canvas, used to scale the material so the
  // rendered mean albedo matches the body's published bond albedo
  function meanLuma(cv) {
    var s = document.createElement('canvas'), g, d, i, n = 0, sum = 0;
    s.width = 256; s.height = 128;
    g = s.getContext('2d');
    g.drawImage(cv, 0, 0, 256, 128);
    d = g.getImageData(0, 0, 256, 128).data;
    for (i = 0; i < d.length; i += 4) {
      sum += 0.2126 * srgb2lin(d[i] / 255) +
        0.7152 * srgb2lin(d[i + 1] / 255) +
        0.0722 * srgb2lin(d[i + 2] / 255);
      n++;
    }
    return sum / n;
  }
  function toTexture(cv) {
    var tex = new THREE.CanvasTexture(cv);
    if ('colorSpace' in tex && THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
    else if (THREE.sRGBEncoding !== undefined) tex.encoding = THREE.sRGBEncoding;
    tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
    return tex;
  }

  function earthCanvas() {
    var W = 4096, H = 2048;
    var cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    var g = cv.getContext('2d');

    var og = g.createLinearGradient(0, 0, 0, H);
    og.addColorStop(0.00, '#0a2133');
    og.addColorStop(0.30, '#0e3a58');
    og.addColorStop(0.50, '#10496d');
    og.addColorStop(0.70, '#0e3a58');
    og.addColorStop(1.00, '#0a2133');
    g.fillStyle = og;
    g.fillRect(0, 0, W, H);

    var rnd = rng(7), i, x, y, r, rg;
    for (i = 0; i < 520; i++) {
      x = rnd() * W; y = rnd() * H; r = 40 + rnd() * 220;
      rg = g.createRadialGradient(x, y, 0, x, y, r);
      rg.addColorStop(0, 'rgba(46,120,168,' + (0.020 + rnd() * 0.030).toFixed(3) + ')');
      rg.addColorStop(1, 'rgba(46,120,170,0)');
      g.fillStyle = rg;
      g.beginPath(); g.arc(x, y, r, 0, 6.2832); g.fill();
    }

    var cap = function (y0, y1, a0, a1) {
      var pg = g.createLinearGradient(0, y0, 0, y1);
      pg.addColorStop(0, 'rgba(232,244,255,' + a0 + ')');
      pg.addColorStop(1, 'rgba(232,244,255,' + a1 + ')');
      g.fillStyle = pg;
      g.fillRect(0, Math.min(y0, y1), W, Math.abs(y1 - y0));
    };
    cap(0, H * 0.075, 0.92, 0);
    cap(H, H * 0.945, 0.92, 0);

    var px = function (lon) { return (lon + 180) / 360 * W; };
    var py = function (lat) { return (90 - lat) / 180 * H; };

    g.lineWidth = 2;
    g.strokeStyle = 'rgba(126,182,226,0.16)';
    for (var lon = -180; lon < 180; lon += 15) {
      g.beginPath(); g.moveTo(px(lon), 0); g.lineTo(px(lon), H); g.stroke();
    }
    for (var lat = -75; lat <= 75; lat += 15) {
      g.beginPath(); g.moveTo(0, py(lat)); g.lineTo(W, py(lat)); g.stroke();
    }
    g.lineWidth = 3.2;
    g.strokeStyle = 'rgba(126,182,226,0.26)';
    for (var lon2 = -180; lon2 < 180; lon2 += 45) {
      g.beginPath(); g.moveTo(px(lon2), 0); g.lineTo(px(lon2), H); g.stroke();
    }
    for (var lat2 = -60; lat2 <= 60; lat2 += 30) {
      g.beginPath(); g.moveTo(0, py(lat2)); g.lineTo(W, py(lat2)); g.stroke();
    }
    g.setLineDash([16, 14]);
    g.lineWidth = 2.6;
    g.strokeStyle = 'rgba(226,240,252,0.26)';
    [23.44, -23.44, 66.56, -66.56].forEach(function (la) {
      g.beginPath(); g.moveTo(0, py(la)); g.lineTo(W, py(la)); g.stroke();
    });
    g.setLineDash([]);
    g.lineWidth = 7;
    g.strokeStyle = 'rgba(255,214,120,0.85)';
    g.beginPath(); g.moveTo(0, py(0)); g.lineTo(W, py(0)); g.stroke();
    g.lineWidth = 5;
    g.strokeStyle = 'rgba(255,214,120,0.45)';
    g.beginPath(); g.moveTo(px(0), 0); g.lineTo(px(0), H); g.stroke();
    return cv;
  }

  function moonCanvas() {
    var W = 2048, H = 1024;
    var cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    var g = cv.getContext('2d');
    g.fillStyle = '#9c9c9a';
    g.fillRect(0, 0, W, H);
    var rnd = rng(99), i, x, y, r, rg;
    for (i = 0; i < 11; i++) {
      x = rnd() * W; y = H * 0.18 + rnd() * H * 0.64; r = 110 + rnd() * 260;
      rg = g.createRadialGradient(x, y, 0, x, y, r);
      rg.addColorStop(0, 'rgba(74,74,80,0.50)');
      rg.addColorStop(0.7, 'rgba(74,74,80,0.22)');
      rg.addColorStop(1, 'rgba(74,74,80,0)');
      g.fillStyle = rg;
      g.beginPath(); g.arc(x, y, r, 0, 6.2832); g.fill();
    }
    for (i = 0; i < 1400; i++) {
      x = rnd() * W; y = rnd() * H; r = 2 + rnd() * rnd() * 34;
      g.beginPath(); g.arc(x, y, r, 0, 6.2832);
      g.fillStyle = 'rgba(126,126,130,0.38)';
      g.fill();
      g.beginPath(); g.arc(x - r * 0.14, y - r * 0.14, r * 0.78, 0, 6.2832);
      g.fillStyle = 'rgba(158,158,160,0.30)';
      g.fill();
      g.beginPath(); g.arc(x, y, r, 0, 6.2832);
      g.strokeStyle = 'rgba(214,214,218,0.26)';
      g.lineWidth = Math.max(0.7, r * 0.13);
      g.stroke();
    }
    return cv;
  }

  function mercuryCanvas() {
    var W = 2048, H = 1024;
    var cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    var g = cv.getContext('2d');
    g.fillStyle = '#8e8a83';
    g.fillRect(0, 0, W, H);
    var rnd = rng(41), i, x, y, r, rg;
    // smooth plains (younger volcanic fill), slightly lighter
    for (i = 0; i < 26; i++) {
      x = rnd() * W; y = rnd() * H; r = 70 + rnd() * 190;
      rg = g.createRadialGradient(x, y, 0, x, y, r);
      rg.addColorStop(0, 'rgba(168,163,154,0.30)');
      rg.addColorStop(1, 'rgba(168,163,154,0)');
      g.fillStyle = rg;
      g.beginPath(); g.arc(x, y, r, 0, 6.2832); g.fill();
    }
    // Caloris basin
    (function () {
      var cx = W * 0.58, cy = H * 0.42, R = 250;
      rg = g.createRadialGradient(cx, cy, R * 0.2, cx, cy, R);
      rg.addColorStop(0, 'rgba(126,121,113,0.55)');
      rg.addColorStop(0.85, 'rgba(126,121,113,0.28)');
      rg.addColorStop(1, 'rgba(126,121,113,0)');
      g.fillStyle = rg;
      g.beginPath(); g.arc(cx, cy, R, 0, 6.2832); g.fill();
      g.strokeStyle = 'rgba(190,184,174,0.30)';
      g.lineWidth = 4;
      g.beginPath(); g.arc(cx, cy, R * 0.94, 0, 6.2832); g.stroke();
    })();
    for (i = 0; i < 2200; i++) {
      x = rnd() * W; y = rnd() * H; r = 1.6 + rnd() * rnd() * 26;
      g.beginPath(); g.arc(x, y, r, 0, 6.2832);
      g.fillStyle = 'rgba(108,104,97,0.42)';
      g.fill();
      g.beginPath(); g.arc(x - r * 0.16, y - r * 0.16, r * 0.80, 0, 6.2832);
      g.fillStyle = 'rgba(158,153,145,0.36)';
      g.fill();
      g.beginPath(); g.arc(x, y, r, 0, 6.2832);
      g.strokeStyle = 'rgba(214,209,200,0.22)';
      g.lineWidth = Math.max(0.6, r * 0.12);
      g.stroke();
    }
    return cv;
  }

  function venusCanvas() {
    var W = 2048, H = 1024;
    var cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    var g = cv.getContext('2d');
    var bg = g.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0.00, '#c8b075');
    bg.addColorStop(0.32, '#e2d09b');
    bg.addColorStop(0.50, '#ecdcb2');
    bg.addColorStop(0.68, '#e2d09b');
    bg.addColorStop(1.00, '#c8b075');
    g.fillStyle = bg;
    g.fillRect(0, 0, W, H);

    var rnd = rng(303), i, x, y, rx, ry, a, rot, rg;
    // swirling sulphuric-acid cloud bands
    for (i = 0; i < 620; i++) {
      x = rnd() * W; y = rnd() * H;
      rx = 90 + rnd() * 340; ry = 14 + rnd() * 46;
      rot = (rnd() - 0.5) * 0.55;
      a = rnd();
      g.save();
      g.translate(x, y); g.rotate(rot);
      rg = g.createRadialGradient(0, 0, 0, 0, 0, rx);
      rg.addColorStop(0, a > 0.5 ? 'rgba(250,244,222,0.22)' : 'rgba(186,160,104,0.20)');
      rg.addColorStop(0.65, a > 0.5 ? 'rgba(250,244,222,0.08)' : 'rgba(186,160,104,0.07)');
      rg.addColorStop(1, 'rgba(250,244,222,0)');
      g.fillStyle = rg;
      g.beginPath(); g.ellipse(0, 0, rx, ry, 0, 0, 6.2832); g.fill();
      g.restore();
    }
    // polar swirl / hood
    var pg = g.createRadialGradient(W * 0.5, 0, 0, W * 0.5, 0, H * 0.42);
    pg.addColorStop(0, 'rgba(252,248,232,0.30)');
    pg.addColorStop(1, 'rgba(252,248,232,0)');
    g.fillStyle = pg;
    g.fillRect(0, 0, W, H);
    return cv;
  }

  function marsCanvas() {
    var W = 2048, H = 1024;
    var cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    var g = cv.getContext('2d');
    var bg = g.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0.00, '#7d3f27');
    bg.addColorStop(0.30, '#a85a38');
    bg.addColorStop(0.50, '#b8673f');
    bg.addColorStop(0.70, '#a85a38');
    bg.addColorStop(1.00, '#7d3f27');
    g.fillStyle = bg;
    g.fillRect(0, 0, W, H);

    var rnd = rng(17), i, x, y, r, rg;
    // dark basaltic plains
    for (i = 0; i < 40; i++) {
      x = rnd() * W; y = rnd() * H; r = 60 + rnd() * 230;
      rg = g.createRadialGradient(x, y, 0, x, y, r);
      rg.addColorStop(0, 'rgba(92,52,34,0.42)');
      rg.addColorStop(1, 'rgba(92,52,34,0)');
      g.fillStyle = rg;
      g.beginPath(); g.arc(x, y, r, 0, 6.2832); g.fill();
    }
    // oxidised dust brightening
    for (i = 0; i < 30; i++) {
      x = rnd() * W; y = rnd() * H; r = 50 + rnd() * 190;
      rg = g.createRadialGradient(x, y, 0, x, y, r);
      rg.addColorStop(0, 'rgba(222,158,116,0.18)');
      rg.addColorStop(1, 'rgba(222,158,116,0)');
      g.fillStyle = rg;
      g.beginPath(); g.arc(x, y, r, 0, 6.2832); g.fill();
    }
    // craters and troughs
    for (i = 0; i < 950; i++) {
      x = rnd() * W; y = rnd() * H; r = 1.4 + rnd() * rnd() * 16;
      g.beginPath(); g.arc(x, y, r, 0, 6.2832);
      g.fillStyle = 'rgba(88,50,34,0.30)'; g.fill();
      g.beginPath(); g.arc(x - r * 0.15, y - r * 0.15, r * 0.8, 0, 6.2832);
      g.fillStyle = 'rgba(196,136,98,0.20)'; g.fill();
    }
    // polar caps
    var capN = g.createLinearGradient(0, 0, 0, H * 0.10);
    capN.addColorStop(0, 'rgba(238,242,246,0.92)');
    capN.addColorStop(1, 'rgba(238,242,246,0)');
    g.fillStyle = capN; g.fillRect(0, 0, W, H * 0.10);
    var capS = g.createLinearGradient(0, H, 0, H * 0.92);
    capS.addColorStop(0, 'rgba(238,242,246,0.80)');
    capS.addColorStop(1, 'rgba(238,242,246,0)');
    g.fillStyle = capS; g.fillRect(0, H * 0.92, W, H * 0.08);
    return cv;
  }

  function jupiterCanvas() {
    var W = 2048, H = 1024;
    var cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    var g = cv.getContext('2d');
    var bg = g.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0.00, '#b99a78');
    bg.addColorStop(0.50, '#d8c3a2');
    bg.addColorStop(1.00, '#b99a78');
    g.fillStyle = bg;
    g.fillRect(0, 0, W, H);

    var rnd = rng(66), i, x, y, ry, a;
    // zonal belts and zones, slightly turbulent edges
    for (i = 0; i < 46; i++) {
      y = (i / 46) * H + (rnd() - 0.5) * 10;
      ry = 5 + rnd() * 22;
      a = 0.10 + rnd() * 0.16;
      g.fillStyle = (i % 3 === 0)
        ? 'rgba(126,92,62,' + a.toFixed(3) + ')'
        : 'rgba(246,236,214,' + (a * 0.9).toFixed(3) + ')';
      g.beginPath(); g.ellipse(W * 0.5, y, W * 0.62, ry, 0, 0, 6.2832); g.fill();
    }
    // swirls
    for (i = 0; i < 420; i++) {
      x = rnd() * W; y = rnd() * H;
      var rx = 24 + rnd() * 90;
      g.save(); g.translate(x, y); g.rotate((rnd() - 0.5) * 0.3);
      g.fillStyle = rnd() > 0.5 ? 'rgba(250,242,224,0.07)' : 'rgba(140,104,72,0.07)';
      g.beginPath(); g.ellipse(0, 0, rx, 4 + rnd() * 12, 0, 0, 6.2832); g.fill();
      g.restore();
    }
    // great red spot
    (function () {
      var cx = W * 0.62, cy = H * 0.62;
      var rg = g.createRadialGradient(cx, cy, 0, cx, cy, 130);
      rg.addColorStop(0, 'rgba(176,92,62,0.78)');
      rg.addColorStop(0.6, 'rgba(176,92,62,0.34)');
      rg.addColorStop(1, 'rgba(176,92,62,0)');
      g.fillStyle = rg;
      g.beginPath(); g.ellipse(cx, cy, 150, 70, 0, 0, 6.2832); g.fill();
    })();
    return cv;
  }

  function saturnCanvas() {
    var W = 2048, H = 1024;
    var cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    var g = cv.getContext('2d');
    var bg = g.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0.00, '#c2ac82');
    bg.addColorStop(0.50, '#e0d0a8');
    bg.addColorStop(1.00, '#c2ac82');
    g.fillStyle = bg;
    g.fillRect(0, 0, W, H);

    var rnd = rng(81), i, y, ry, a;
    for (i = 0; i < 40; i++) {
      y = (i / 40) * H + (rnd() - 0.5) * 8;
      ry = 6 + rnd() * 20;
      a = 0.06 + rnd() * 0.10;
      g.fillStyle = (i % 2 === 0)
        ? 'rgba(150,126,88,' + a.toFixed(3) + ')'
        : 'rgba(250,242,218,' + a.toFixed(3) + ')';
      g.beginPath(); g.ellipse(W * 0.5, y, W * 0.62, ry, 0, 0, 6.2832); g.fill();
    }
    for (i = 0; i < 260; i++) {
      var x = rnd() * W; y = rnd() * H;
      g.save(); g.translate(x, y); g.rotate((rnd() - 0.5) * 0.2);
      g.fillStyle = 'rgba(252,246,226,0.05)';
      g.beginPath(); g.ellipse(0, 0, 20 + rnd() * 70, 3 + rnd() * 8, 0, 0, 6.2832); g.fill();
      g.restore();
    }
    return cv;
  }

  function uranusCanvas() {
    var W = 1024, H = 512;
    var cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    var g = cv.getContext('2d');
    var bg = g.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0.00, '#8fc6cf');
    bg.addColorStop(0.35, '#b6e2e6');
    bg.addColorStop(0.50, '#c4ecee');
    bg.addColorStop(0.65, '#b6e2e6');
    bg.addColorStop(1.00, '#8fc6cf');
    g.fillStyle = bg;
    g.fillRect(0, 0, W, H);
    var rnd = rng(140), i, y;
    for (i = 0; i < 16; i++) {
      y = (i / 16) * H + (rnd() - 0.5) * 6;
      g.fillStyle = 'rgba(150,206,214,' + (0.05 + rnd() * 0.06).toFixed(3) + ')';
      g.beginPath(); g.ellipse(W * 0.5, y, W * 0.62, 3 + rnd() * 9, 0, 0, 6.2832); g.fill();
    }
    return cv;
  }

  function neptuneCanvas() {
    var W = 1024, H = 512;
    var cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    var g = cv.getContext('2d');
    var bg = g.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0.00, '#1e3f7c');
    bg.addColorStop(0.45, '#2d5fae');
    bg.addColorStop(0.50, '#3569bd');
    bg.addColorStop(0.55, '#2d5fae');
    bg.addColorStop(1.00, '#1e3f7c');
    g.fillStyle = bg;
    g.fillRect(0, 0, W, H);
    var rnd = rng(211), i, y;
    for (i = 0; i < 20; i++) {
      y = (i / 20) * H + (rnd() - 0.5) * 6;
      g.fillStyle = (i % 3 === 0)
        ? 'rgba(16,32,72,0.14)'
        : 'rgba(120,164,226,0.07)';
      g.beginPath(); g.ellipse(W * 0.5, y, W * 0.62, 3 + rnd() * 10, 0, 0, 6.2832); g.fill();
    }
    (function () {
      var cx = W * 0.66, cy = H * 0.60;
      var rg = g.createRadialGradient(cx, cy, 0, cx, cy, 54);
      rg.addColorStop(0, 'rgba(12,26,60,0.72)');
      rg.addColorStop(1, 'rgba(12,26,60,0)');
      g.fillStyle = rg;
      g.beginPath(); g.ellipse(cx, cy, 64, 30, 0, 0, 6.2832); g.fill();
    })();
    return cv;
  }

  function moonCanvasTiled(fn, W, H) {
    // run a draw callback at x, x-W and x+W so every feature wraps across the
    // equirectangular seam at longitude +-180
    for (var o = -1; o <= 1; o++) fn(o * W);
  }
  function moonSurfaceCanvas(tint, seed, craterCount) {
    var W = 512, H = 256;
    var cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    var g = cv.getContext('2d');
    g.fillStyle = tint;
    g.fillRect(0, 0, W, H);
    var rnd = rng(seed), i, x, y, r, rg;
    for (i = 0; i < 18; i++) {
      x = rnd() * W; y = rnd() * H; r = 20 + rnd() * 70;
      var light = rnd() > 0.5;
      moonCanvasTiled(function (dx) {
        rg = g.createRadialGradient(x + dx, y, 0, x + dx, y, r);
        rg.addColorStop(0, light ? 'rgba(255,255,255,0.10)' : 'rgba(0,0,0,0.16)');
        rg.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = rg;
        g.beginPath(); g.arc(x + dx, y, r, 0, 6.2832); g.fill();
      }, W, H);
    }
    for (i = 0; i < craterCount; i++) {
      x = rnd() * W; y = rnd() * H; r = 0.8 + rnd() * rnd() * 9;
      moonCanvasTiled(function (dx) {
        g.beginPath(); g.arc(x + dx, y, r, 0, 6.2832);
        g.fillStyle = 'rgba(0,0,0,0.25)'; g.fill();
        g.beginPath(); g.arc(x + dx - r * 0.2, y - r * 0.2, r * 0.75, 0, 6.2832);
        g.fillStyle = 'rgba(255,255,255,0.14)'; g.fill();
      }, W, H);
    }
    return cv;
  }

  // ---- real imagery: NASA-derived equirectangular maps (see assets/textures/CREDITS.md) ----
  var maxAniso = renderer.capabilities.getMaxAnisotropy();
  /* ---- boot loader: gates the first frame on real work ---- */
  var BOOT = {
    stages: [
      { k: 'textures', w: 0.55, label: 'surface maps' },
      { k: 'weather',  w: 0.30, label: 'weather archive' },
      { k: 'sky',      w: 0.10, label: 'star catalogue' },
      { k: 'frame',    w: 0.05, label: 'first frame' }
    ],
    done: {}, ready: { textures: false, weather: false }, log: [],
    revealed: false, armed: false, at: 0,
    step: function (k, frac, note) {
      this.done[k] = Math.max(this.done[k] || 0, frac);
      var p = 0, label = '', i;
      for (i = 0; i < this.stages.length; i++) {
        var s = this.stages[i];
        p += s.w * (this.done[s.k] || 0);
        if (label === '' && (this.done[s.k] || 0) < 1) label = s.label;
      }
      var fill = document.getElementById('bootFill');
      if (fill) fill.style.width = (p * 100).toFixed(1) + '%';
      var pct = document.getElementById('bootPct');
      if (pct) pct.textContent = Math.round(p * 100) + '%';
      var st = document.getElementById('bootStage');
      if (st) st.textContent = note || label || 'finishing';
      if (note) this.note(note);
    },
    note: function (msg) {
      this.log = this.log.slice(-6).concat([msg]);
      var el = document.getElementById('bootLog');
      if (!el) return;
      el.innerHTML = '';
      for (var j = 0; j < this.log.length; j++) {
        var d = document.createElement('div');
        d.textContent = this.log[j];
        el.appendChild(d);
      }
    },
    markReady: function (k) { this.ready[k] = true; this.tryReveal(); },
    arm: function () { this.armed = true; this.tryReveal(); },
    tryReveal: function () {
      if (this.revealed || !this.armed) return;
      for (var k in this.ready) { if (!this.ready[k]) return; }
      this.revealed = true;
      this.at = performance.now();
      this.step('frame', 0.5, 'compiling shaders');
      try { renderer.compile(scene, camera); } catch (e) {}
      try { renderer.render(scene, camera); } catch (e) {}
      this.step('frame', 1, 'first frame');
      this.finish();
      renderer.setAnimationLoop(frameLoop);
    },
    finish: function () {
      var el = document.getElementById('boot');
      if (!el) return;
      el.classList.add('gone');
      setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 650);
    }
  };
  var bootMgr = new THREE.LoadingManager();
  bootMgr.onProgress = function (url, loaded, total) {
    BOOT.step('textures', total ? loaded / total : 0, 'surface maps ' + loaded + '/' + total);
  };
  bootMgr.onLoad = function () {
    BOOT.step('textures', 1, 'surface maps ready');
    BOOT.markReady('textures');
  };
  bootMgr.onError = function (url) { BOOT.note('missing: ' + String(url).split('/').pop()); };

  var texLoader = new THREE.TextureLoader(bootMgr);
