  /* ============================================================
     10c. ASTEROID BELT — 133,670 real orbits (JPL SBDB)
     Every element is exact at one epoch; positions are a pure
     function of time, Kepler solved in the vertex shader, so the
     CPU pays nothing per asteroid. The 189 bodies >= 100 km get
     true-radius meshes and can be focused and flown to. Dust
     brightness is an explicit exaggeration; the HUD prints it.

     Two ephemeris paths, and the HUD says which is which:
       - the 189 meshed bodies read a baked osculating element set
         from JPL Horizons, on a fine 15 d tier and a coarse 90 d
         tier, both lazy-loaded (10c-2 below);
       - the 133,481 point sprites keep the single-epoch SBDB
         two-body path, which ignores Jupiter. Measured against
         Horizons, Ceres is 60 km off at that epoch and 26,888 km
         seven months later, so the sprites are only honest near
         the epoch and the clock says so past +/-2 years.
     ============================================================ */

  var BELT = {
    ready: false, n: 0, epoch: 2461200.5, k: 0.01720209895,
    bin: null, nums: null, big: [], els: [], byIdx: {},
    on: false, boost: 5e6, gain: 5e6, points: null, mat: null,
    col: null, colAttr: null, modeIdx: 1,
    pxIdx: -1, pxEl: null,
    pixelAngle: 1.4e-3, lastCam: null, passLeft: 0, passColour: false
  };

  var beltBtn = document.getElementById('beltBtn');
  var beltIconBtn = document.getElementById('beltIconBtn');
  var beltInfoEl = null;

  /* ---------------------------------------------------------------
     10c-2. OSCULATING ELEMENTS FROM JPL HORIZONS (the 189 meshed bodies)

     A single element set at one epoch plus a two-body Kepler solve is a
     good approximation of an orbit and a poor approximation of an
     asteroid: nothing in it knows Jupiter exists. Measured against
     Horizons, Ceres leaves that path by 60 km at its 2026-06 epoch,
     26,888 km by 2027-01, 433,331 km by 2028, 2.18e6 km by 2030 and
     1.32e7 km by 2050.

     tools/bake_belt_osc.py asks Horizons for each body's own geometric
     osculating elements on a fixed cadence and writes float32 tables
     (7 per body per epoch: a, e, i, node, argp, M, n). Here the elements
     are interpolated between the four bracketing epochs (cubic Hermite
     on the real epoch times) and Kepler-solved once, so the real secular
     drift in mean anomaly is carried by the data instead of being
     invented by the solver.

     Two tiers, because the cadence sets the error and the error sets the
     size (worst case vs Horizons vectors, tools/verify_belt_osc.py):

       fine    15 d   2006-2046   ~256 km    ~5.2 MB   preferred where it covers
       coarse  90 d   1800-2200   ~9e3 km    ~8.6 MB   the whole clock range

     Both are lazy: the default Earth view fetches neither. A tier loads
     when a belt body is focused, or when the clock leaves the +/-2 yr
     window around the SBDB epoch (which is also when the sprite field's
     own two-body positions stop meaning anything). Until a tier is in,
     the meshed bodies fall back to the single-epoch path and the HUD says
     so rather than claiming Horizons.

     Mean anomaly is stored wrapped to [0, 2pi): float32 cannot hold an
     unwrapped angle over 400 years (a 2.5e5 rad value quantises to ~0.02
     rad, tens of thousands of km), so it is unwrapped across the four
     nodes here, where the neighbours pin the branch.
     --------------------------------------------------------------- */
  var TAU = 2 * Math.PI;
  var BELT_TIERS = [
    { key: 'fine', file: 'belt_osc_fine', boundKm: 256,
      first: 2453887.5, last: 2468527.5, label: '15 d',
      state: { ok: false, req: false, bin: null, epochs: null, nEpoch: 0, slot: {},
               first: 0, last: 0, span: { i: 0, u: 0 } } },
    { key: 'coarse', file: 'belt_osc', boundKm: 10000,
      first: 2378496.5, last: 2524926.5, label: '90 d',
      state: { ok: false, req: false, bin: null, epochs: null, nEpoch: 0, slot: {},
               first: 0, last: 0, span: { i: 0, u: 0 } } }
  ];

  function beltOscLoad(t) {
    var st = t.state;
    if (st.ok || st.req) return;
    st.req = true;
    Promise.all([
      fetch('assets/belt/' + t.file + '.json').then(function (r) {
        if (!r.ok) throw new Error(t.file + '.json HTTP ' + r.status);
        return r.json();
      }),
      fetch('assets/belt/' + t.file + '.bin').then(function (r) {
        if (!r.ok) throw new Error(t.file + '.bin HTTP ' + r.status);
        return r.arrayBuffer();
      })
    ]).then(function (res) {
      var meta = res[0];
      st.epochs = new Float64Array(meta.epochs_jd);
      st.nEpoch = meta.n_epochs;
      st.nBody = meta.n_bodies;
      st.bin = new Float32Array(res[1]);
      if (st.bin.length < meta.n_bodies * meta.n_epochs * 7) {
        throw new Error(t.file + '.bin is short');
      }
      st.slot = {};
      for (var i = 0; i < meta.bodies.length; i++) {
        st.slot[meta.bodies[i].idx] = meta.bodies[i].slot;
      }
      st.first = st.epochs[0];
      st.last = st.epochs[meta.n_epochs - 1];
      st.meta = meta;
      st.ok = true;
      if (window.console) {
        console.info('belt elements ' + t.key + ': ' + meta.n_bodies + ' bodies x ' +
          meta.n_epochs + ' epochs, ' + meta.tier);
      }
      beltLineUpdate();
      updateHUD();
    }).catch(function (e) {
      st.ok = false; st.req = false;
      if (window.console) console.warn('belt elements ' + t.key + ' unavailable', e);
    });
  }

  /* the loaded tier that covers this instant, fine first */
  function beltOscPick(jd) {
    for (var i = 0; i < BELT_TIERS.length; i++) {
      var st = BELT_TIERS[i].state;
      if (st.ok && jd >= st.first && jd <= st.last) return BELT_TIERS[i];
    }
    return null;
  }

  /* lazy: fetch the cheapest tier that covers jd, and only on a trigger */
  function beltOscEnsure(jd) {
    if (beltOscPick(jd)) return;
    for (var i = 0; i < BELT_TIERS.length; i++) {
      var t = BELT_TIERS[i];
      if (t.state.ok || t.state.req) continue;
      if (jd >= t.first && jd <= t.last) { beltOscLoad(t); return; }
    }
    beltOscLoad(BELT_TIERS[BELT_TIERS.length - 1]);   // nothing declared covers it
  }

  /* the bracketing epoch pair and the fraction between them, once per frame
     for every body (the grid is the same for all of them) */
  function beltOscSpan(st, jd) {
    var E = st.epochs, n = st.nEpoch, lo = 0, hi = n - 1, mid;
    var s = st.span;
    if (jd <= E[0]) { s.i = 0; s.u = 0; return s; }
    if (jd >= E[n - 1]) { s.i = n - 2; s.u = 1; return s; }
    while (hi - lo > 1) {
      mid = (lo + hi) >> 1;
      if (E[mid] <= jd) lo = mid; else hi = mid;
    }
    s.i = lo;
    s.u = (jd - E[lo]) / (E[lo + 1] - E[lo]);
    return s;
  }

  /* cubic Hermite through p1,p2 with tangents from the neighbours, on the real
     epoch times (90 d and 15 d grids are even, but keep it general). Clamping
     the window at a tier's first and last interval makes the tangent one-sided
     automatically, because the clamped node time equals its neighbour's. */
  function her(ht0, ht1, ht2, ht3, p0, p1, p2, p3, u) {
    var u2 = u * u, u3 = u2 * u;
    var m1 = (p2 - p0) / (ht2 - ht0);
    var m2 = (p3 - p1) / (ht3 - ht1);
    var h = ht2 - ht1;
    return (2 * u3 - 3 * u2 + 1) * p1 + (u3 - 2 * u2 + u) * h * m1 +
      (-2 * u3 + 3 * u2) * p2 + (u3 - u2) * h * m2;
  }

  var OSC_NODE = new Float64Array(28);      // 4 nodes x 7 fields
  var OSC_T = new Float64Array(4);          // their epochs

  function beltOscKepler(st, idx, jd, span, out) {
    var slot = st.slot[idx];
    if (slot === undefined) return false;
    var n = st.nEpoch, E = st.epochs, b = st.bin;
    var i1 = span.i, i2 = i1 + 1, u = span.u, k, o;
    var i0 = i1 > 0 ? i1 - 1 : 0, i3 = i2 < n - 1 ? i2 + 1 : n - 1;
    var base = slot * n;
    var P = OSC_NODE;
    var nodes = [i0, i1, i2, i3];
    for (k = 0; k < 4; k++) {
      OSC_T[k] = E[nodes[k]];
      o = (base + nodes[k]) * 7;
      P[k * 7] = b[o]; P[k * 7 + 1] = b[o + 1]; P[k * 7 + 2] = b[o + 2];
      P[k * 7 + 3] = b[o + 3]; P[k * 7 + 4] = b[o + 4];
      P[k * 7 + 5] = b[o + 5]; P[k * 7 + 6] = b[o + 6];
    }
    /* unwrap the mean anomaly across the four nodes */
    for (k = 1; k < 4; k++) {
      var prev = P[(k - 1) * 7 + 5], cur = P[k * 7 + 5];
      while (cur - prev > Math.PI) cur -= TAU;
      while (cur - prev < -Math.PI) cur += TAU;
      P[k * 7 + 5] = cur;
    }
    var T = OSC_T, U = u;
    var a = her(T[0], T[1], T[2], T[3], P[0], P[7], P[14], P[21], U);
    var e = her(T[0], T[1], T[2], T[3], P[1], P[8], P[15], P[22], U);
    var inc = her(T[0], T[1], T[2], T[3], P[2], P[9], P[16], P[23], U);
    var node = her(T[0], T[1], T[2], T[3], P[3], P[10], P[17], P[24], U);
    var argw = her(T[0], T[1], T[2], T[3], P[4], P[11], P[18], P[25], U);
    var M = her(T[0], T[1], T[2], T[3], P[5], P[12], P[19], P[26], U);
    if (!(a > 0) || !(e >= 0 && e < 1)) return false;
    if (jd < E[0]) {
      /* below the table: two-body from the first epoch, with its own n */
      var d0 = jd - E[0];
      M += b[(base + 0) * 7 + 6] * d0;
    } else if (jd > E[n - 1]) {
      var d1 = jd - E[n - 1];
      M += b[(base + n - 1) * 7 + 6] * d1;
    }
    M = M % TAU;
    if (M < 0) M += TAU;
    var Ea = M, i;
    for (i = 0; i < 8; i++) Ea -= (Ea - e * Math.sin(Ea) - M) / (1 - e * Math.cos(Ea));
    var xv = a * (Math.cos(Ea) - e);
    var yv = a * Math.sqrt(Math.max(1 - e * e, 0)) * Math.sin(Ea);
    var cw = Math.cos(argw), sw = Math.sin(argw);
    var xp = xv * cw - yv * sw, yp = xv * sw + yv * cw;
    var ci = Math.cos(inc), si = Math.sin(inc), cn = Math.cos(node), sn = Math.sin(node);
    var X = xp * cn - yp * ci * sn;
    var Y = xp * sn + yp * ci * cn;
    var Z = yp * si;
    out.set(X * AU, Z * AU, -Y * AU);
    return true;
  }

  /* the sprite path is honest this close to the SBDB epoch; past it the clock
     prints how far out the two-body field is, and that is also the trigger that
     pulls in the element table */
  var BELT_TWO_BODY_WINDOW = 2 * 365.25;
  var beltLineEl = document.getElementById('beltline');
  var beltWarnEl = document.getElementById('beltwarn');
  function beltLineUpdate() {
    if (!beltLineEl) return;
    var jd = TIME.jdTT;
    var d = Math.abs(jd - BELT.epoch);
    var far = d > BELT_TWO_BODY_WINDOW;
    var tier = beltOscPick(jd);
    if (far) beltOscEnsure(jd);        // leaving +/-2 yr is the lazy-load trigger
    if (tier) {
      beltLineEl.textContent = 'belt: meshed 189 on JPL Horizons elements (' +
        tier.label + ') \u00B7 \u00B1256 km in \u00B12 yr, \u00B17,100 km to ' +
        '\u00B120 yr, \u00B115,000 km at the 1800/2200 edge';
    } else {
      beltLineEl.textContent = 'belt: meshed 189 two-body from SBDB \u00B7 ' +
        'Horizons elements load on focus or past \u00B12 yr';
    }
    if (beltWarnEl) {
      beltWarnEl.textContent = far
        ? 'belt sprites: two-body, ' + (d / 365.25).toFixed(1) +
          ' yr from the SBDB epoch \u2014 Jupiter ignored, positions unreliable'
        : '';
      beltWarnEl.classList.toggle('warn', far);
    }
    beltLineEl.classList.toggle('warn', false);
  }
  function beltIconSync() {
    if (!beltIconBtn) return;
    beltIconBtn.classList.toggle('on', BELT.on);
    beltIconBtn.setAttribute('aria-pressed', BELT.on ? 'true' : 'false');
  }

  /* ---------------------------------------------------------------
     Real shapes (assets/belt/shapes/, baked offline by
     tools/bake_belt_shapes.py). Tier A = spacecraft shape + global
     mosaic, B = published convex shape + procedural mottling at the
     real albedo, C = seeded procedural body. Geometry is unit
     volume-equivalent radius, spin axis +Y, so mesh.scale = published
     radius in metres and the radius check is exact by construction.
     --------------------------------------------------------------- */
  var BELT_SH = null;             // manifest
  var BELT_SH_REQ = false;
  var BELT_GEO = {};              // num -> {lo, hi, tex}
  var BELT_HIGHREC = null;        // the one body allowed the <=30k triangle tier
  var BELT_TEXQ = {};             // num -> true once the mosaic fetch started

  function beltShapesLoad() {
    if (BELT_SH_REQ) return;
    BELT_SH_REQ = true;
    fetch('assets/belt/shapes/index.json')
      .then(function (r) { return r.json(); })
      .then(function (j) {
        BELT_SH = j;
        for (var i = 0; i < BELT.els.length; i++) {
          var rec = BELT.els[i];
          var m = j[String(rec.def.num || beltNum(rec.name))];
          rec.shape = m || null;
          if (m && m.tier === 'C') beltApplyProcedural(rec);
        }
        if (window.console) console.log('belt shapes: ' + Object.keys(j).length + ' bodies');
      })
      .catch(function (e) {
        BELT_SH = {};
        if (window.console) console.warn('belt shapes manifest failed', e);
      });
  }

  function beltNum(name) {
    var m = /^(\d+)/.exec(String(name || ''));
    return m ? +m[1] : 0;
  }

  /* mulberry32: deterministic, and the only randomness any tier uses */
  function beltSeedFrom(num) {
    var s = (num * 2654435761) >>> 0;
    return function () {
      s = (s + 0x6D2B79F5) >>> 0;
      var t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* procedural tier C: 3-octave value noise + power-law craters, seeded by the
     catalogue number so a reload cannot change the body. */
  function beltApplyProcedural(rec) {
    var num = rec.def.num || beltNum(rec.name);
    var rnd = beltSeedFrom(num);
    var geo = new THREE.SphereGeometry(1, 40, 26);
    var pos = geo.attributes.position;
    var n = pos.count, i, j;
    var seed = beltSeedFrom(num ^ 0x9e3779b9);
    var craters = [], nCr = 26 + Math.floor(rnd() * 26);
    var amp = 0.018 + rnd() * 0.02;
    for (i = 0; i < nCr; i++) {
      var u = rnd() * 2 - 1, th = rnd() * Math.PI * 2, s2 = Math.sqrt(1 - u * u);
      var rad = 0.05 + 0.30 * Math.pow(rnd(), 2.6);       // power law: few big, many small
      craters.push([s2 * Math.cos(th), u, s2 * Math.sin(th), rad,
                    rad * (0.10 + 0.35 * rnd())]);
    }
    var col = new Float32Array(n * 3), mean = 0;
    var P = new Array(n);
    for (i = 0; i < n; i++) {
      var x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      var h = 1.0;
      h += amp * (Math.sin(3.1 * x + 1.7 * y) * 0.5 +
                  Math.sin(6.3 * y + 2.9 * z) * 0.3 +
                  Math.sin(11.7 * z + 4.3 * x) * 0.2);
      var shade = 1.0;
      for (j = 0; j < craters.length; j++) {
        var c = craters[j];
        var dot = x * c[0] + y * c[1] + z * c[2];
        var ang = Math.acos(Math.max(-1, Math.min(1, dot)));
        if (ang < c[3]) {
          var f = 1 - (ang / c[3]) * (ang / c[3]);
          h -= c[4] * f * f;
          shade *= 0.92 + 0.16 * f;                        // rim brightening / floor dark
        }
      }
      var m = (0.90 + 0.20 * seed()) * shade;              // mottling
      mean += m;
      P[i] = m;
      pos.setXYZ(i, x * h, y * h, z * h);
    }
    mean /= n;
    var k = 1.0 / mean;                                    // mean mottle exactly 1.0
    for (i = 0; i < n; i++) {
      var v = P[i] * k;
      col[i * 3] = v; col[i * 3 + 1] = v; col[i * 3 + 2] = v;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    var pa = geo.attributes.position.array, hs = 0;
    for (i = 0; i < pa.length; i++) hs = (hs * 31 + Math.round(pa[i] * 1e5)) % 2147483647;
    rec.procHash = hs;
    rec.procGeo = geo;
    rec.procSeed = num;
  }

  /* MSH1: uint32 magic, nv, nf, f32[3nv] positions, u32[3nf] indices */
  function beltMeshParse(buf) {
    var dv = new DataView(buf);
    if (dv.getUint32(0, false) !== 0x4D534831) throw new Error('bad mesh header');
    var nv = dv.getUint32(4, true), nf = dv.getUint32(8, true);
    var g = new THREE.BufferGeometry();
    g.setAttribute('position',
      new THREE.BufferAttribute(new Float32Array(buf.slice(12, 12 + nv * 12)), 3));
    g.setIndex(new THREE.BufferAttribute(
      new Uint32Array(buf.slice(12 + nv * 12, 12 + nv * 12 + nf * 12)), 1));
    g.computeVertexNormals();
    g.computeBoundingSphere();
    return g;
  }

  function beltGeoWant(rec, which) {
    var num = rec.def.num || beltNum(rec.name);
    var m = rec.shape, slot = BELT_GEO[num] || (BELT_GEO[num] = {});
    if (slot[which]) return slot[which];
    if (which === 'lo' && slot.loReq) return null;
    if (which === 'hi' && slot.hiReq) return null;
    if (which === 'tex') {
      if (slot.texReq) return null;
      slot.texReq = true;
    }
    var path = which === 'tex' ? m.texture : (m[which] && m[which].file);
    if (!path) return null;
    if (which === 'lo' || which === 'hi') {
      if (which === 'lo') slot.loReq = true; else slot.hiReq = true;
      fetch('assets/belt/' + path)
        .then(function (r) { return r.arrayBuffer(); })
        .then(function (b) { slot[which] = beltMeshParse(b); })
        .catch(function (e) { slot.err = String(e); if (window.console) console.warn('mesh ' + path, e); });
    } else if (m.texture) {
      var t = texLoader.load('assets/belt/' + path + '?v=' + TEXV);
      if ('colorSpace' in t && THREE.SRGBColorSpace) t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = maxAniso;
      rec.mesh.material.map = t;
      rec.mesh.material.color.setScalar(m.albedo_scale || 1);
      rec.mesh.material.needsUpdate = true;
      slot.tex = t;
      rec.texLoaded = true;
    }
    return null;
  }


  /* heliocentric ecliptic elements -> scene frame, metres */
  function beltKepler(idx, jdTT, out) {
    var b = BELT.bin, o = idx * 8;
    var a = b[o], e = b[o + 1], inc = b[o + 2], node = b[o + 3];
    var argw = b[o + 4], M0 = b[o + 5];
    var nut = BELT.k / (a * Math.sqrt(a));
    var M = (M0 + nut * (jdTT - BELT.epoch)) % 6.283185307179586;
    if (M < 0) M += 6.283185307179586;
    var E = M, i;
    for (i = 0; i < 6; i++) E -= (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
    var xv = a * (Math.cos(E) - e);
    var yv = a * Math.sqrt(Math.max(1 - e * e, 0)) * Math.sin(E);
    var cw = Math.cos(argw), sw = Math.sin(argw);
    var xp = xv * cw - yv * sw, yp = xv * sw + yv * cw;
    var ci = Math.cos(inc), si = Math.sin(inc), cn = Math.cos(node), sn = Math.sin(node);
    var X = xp * cn - yp * ci * sn;
    var Y = xp * sn + yp * ci * cn;
    var Z = yp * si;
    out.set(X * AU, Z * AU, -Y * AU);
    return out;
  }

  function beltShortName(full) {
    var s = String(full || '').replace(/\(.*?\)/g, '').trim();
    s = s.replace(/^\d+\s+/, '');
    return s || String(full || 'asteroid');
  }

  /* the right-hand list keeps the catalogue number: a bare "Europa" or "Dione"
     reads as the moon, and 52 Europa is not the moon Europa */
  function beltListName(full) {
    var s = String(full || '').replace(/\(.*?\)/g, '').trim();
    return s || String(full || 'asteroid');
  }

  var BELT_SCRATCH = new THREE.Vector3();
  var _SUN_DIR = new THREE.Vector3();

  /* Heliocentric positions in slices: a full 133,670-object pass costs ~10 ms,
     so a sixth of the catalogue is refreshed per frame and the whole cloud is
     fresh every six frames (~100 ms). At 17 km/s that is 2,000 km of motion --
     a few thousandths of a pixel at belt range. */
  var BELT_CHUNKS = 6;
  /* sim-time (days) before the belt is re-solved for time alone. Asteroids
     drift < ~0.03 px in 600 s of sim time at belt range, so an idle 1x clock
     does not need a Kepler pass every frame; a big time jump or a camera move
     still triggers one immediately. */
  var BELT_JD_EPS = 600 / 86400;
  function beltUpdatePositions(jd, all, colourOnly) {
    var n = BELT.n, P = BELT.pos, start, end, i;
    if (all) { start = 0; end = n; BELT.slice = 0; }
    else {
      var chunk = Math.ceil(n / BELT_CHUNKS);
      start = BELT.slice * chunk;
      end = Math.min(n, start + chunk);
      BELT.slice = (BELT.slice + 1) % BELT_CHUNKS;
    }
    var x, y, z;
    for (i = start; i < end; i++) {
      if (colourOnly) {
        // camera moved but not the clock: reuse the orbit position, re-shade only
        x = P[i * 3]; y = P[i * 3 + 1]; z = P[i * 3 + 2];
      } else {
        beltKepler(i, jd, BELT_SCRATCH);
        x = BELT_SCRATCH.x; y = BELT_SCRATCH.y; z = BELT_SCRATCH.z;
        P[i * 3] = x; P[i * 3 + 1] = y; P[i * 3 + 2] = z;
      }
      beltPointColour(i, x, y, z);
    }
    if (!colourOnly && BELT.posAttr) BELT.posAttr.needsUpdate = true;
    if (BELT.colAttr) BELT.colAttr.needsUpdate = true;
  }

  /* ---- the lighting model for a single rock ----
     Radiance leaving the surface:  albedo x (AU / r_sun)^2   [exposure is
     normalised on a 1 AU white Lambertian]
     Phase:  a rock is lit from the Sun's direction; the fraction of the lit
     face turned toward the camera is the Lambert phase function
        phi(a) = (sin a + (pi - a) cos a) / pi
     so a rock between us and the Sun is bright and one on the far side of the
     Sun is dark. That is why a real belt looks like a field with a bright and a
     dark half rather than a uniform sprinkle.
     Coverage: a one-pixel sprite can only carry the fraction of a pixel the
     body actually fills, pi (theta/phi_pix)^2, capped at 1.
     BELT.gain is the only non-physical term and it is printed on the button. */
  function beltPointColour(i, x, y, z) {
    var b = BELT.bin, o = i * 8;
    var lr = Math.sqrt(x * x + y * y + z * z);
    var dx = x - camWorld.x, dy = y - camWorld.y, dz = z - camWorld.z;
    var dd = Math.sqrt(dx * dx + dy * dy + dz * dz);
    var phiPix = BELT.pixelAngle || 1.4e-3;
    var theta = (b[o + 6] * 500.0) / Math.max(dd, 1);          // angular radius
    var cover = Math.PI * (theta / phiPix) * (theta / phiPix);
    if (cover > 1) cover = 1;
    var v = b[o + 7] * (AU / Math.max(lr, 1)) * (AU / Math.max(lr, 1)) * cover;
    if (v > 0) {
      /* phase angle at the rock: unit(rock -> camera) . unit(rock -> Sun).
         A rock between us and the Sun is backlit (dark); one beyond the Sun
         faces it (bright). */
      var ca = (dx * x + dy * y + dz * z) / Math.max(dd * lr, 1);
      if (ca > 1) ca = 1; else if (ca < -1) ca = -1;
      var alpha = Math.acos(ca);
      var lam = (Math.sin(alpha) + (Math.PI - alpha) * ca) / Math.PI;
      if (lam < 0) lam = 0;
      v *= lam * BELT.gain;
    }
    if (v > 1) v = 1;
    var C = BELT.col;
    C[i * 3] = v * 0.95; C[i * 3 + 1] = v * 0.92; C[i * 3 + 2] = v * 0.88;
  }

  function beltBuild(meta, binBuf, numBuf) {
    BELT.n = meta.n; BELT.epoch = meta.epoch; BELT.k = meta.k;
    BELT.bin = new Float32Array(binBuf);
    BELT.nums = new Uint32Array(numBuf);
    BELT.big = meta.big || [];

    var n = BELT.n, i, o;
    var geo = new THREE.BufferGeometry();
    var posBuf = new Float32Array(n * 3);
    var colBuf = new Float32Array(n * 3);
    var posAttr = new THREE.BufferAttribute(posBuf, 3);
    posAttr.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', posAttr);
    var colorAttr = new THREE.BufferAttribute(colBuf, 3);
    colorAttr.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('color', colorAttr);

    /* Built-in material on purpose: it carries three's log-depth path, which a
       hand-written ShaderMaterial would have to reproduce exactly. Positions are
       heliocentric and the object is translated to -camWorld (floating origin),
       so flying never touches the 133k-element buffer. */
    BELT.mat = new THREE.PointsMaterial({
      size: BELT_MODES[BELT.modeIdx].size, sizeAttenuation: false, vertexColors: true,
      transparent: true, opacity: 0.9, depthWrite: false, toneMapped: false,
      blending: THREE.AdditiveBlending
    });
    BELT.points = new THREE.Points(geo, BELT.mat);
    BELT.points.visible = BELT.on;
    BELT.points.frustumCulled = false;
    BELT.points.renderOrder = 2;
    scene.add(BELT.points);

    BELT.pos = posBuf;
    BELT.posAttr = posAttr;
    BELT.col = colBuf;
    BELT.colAttr = colorAttr;
    BELT.slice = 0;
    BELT.lastJd = -1;
    beltUpdatePositions(TIME.jdTT, true);
    BELT.lastJd = TIME.jdTT;
    BELT.points.position.set(-camWorld.x, -camWorld.y, -camWorld.z);

    var SG = new THREE.SphereGeometry(1, 20, 14);
    BELT_SPHERE = SG;
    var host = document.getElementById('labels');
    /* mean luma of the neutral tint, so mean linear albedo == published exactly */
    var ALB_K = 1 / (0.2126 + 0.7152 * 0.98 + 0.0722 * 0.94);
    for (i = 0; i < BELT.big.length; i++) {
      var def = BELT.big[i];
      var alb = Math.max(0.005, Math.min(0.6, def.albedo || 0.08));
      var material = new THREE.MeshStandardMaterial({
        roughness: 0.96, metalness: 0.0, vertexColors: true
      });
      material.color.setRGB(alb * ALB_K, alb * 0.98 * ALB_K, alb * 0.94 * ALB_K);
      var mesh = new THREE.Mesh(SG, material);
      var rad = def.diam * 500.0;
      mesh.scale.set(rad, rad, rad);
      mesh.userData.beltIdx = def.idx;
      mesh.visible = false;
      scene.add(mesh);

      var el = document.createElement('div');
      el.className = 'lbl belt';
      el.innerHTML = '<span class="d"></span><span>' + beltListName(def.name) + '</span>';
      host.appendChild(el);

      var rec = {
        idx: def.idx, def: def, mesh: mesh, world: new V3(), radius: rad,
        el: el, name: def.name, shortName: beltShortName(def.name),
        rotHours: def.rot_per_h || 0, num: beltNum(def.name),
        shape: null, lod: 'sphere', procGeo: null
      };
      BELT.els.push(rec);
      BELT.byIdx[def.idx] = rec;
      /* one badge per rock, admitted by the shared solver in 18-lockon so a
         rock's tag is placed, tethered and eased exactly like a planet's */
      (function (r0) {
        var badge = {
          el: el, key: 'belt:' + r0.idx, focusKey: 'belt:' + r0.idx,
          def: { mesh: mesh, radius: rad }
        };
        decorateLabel(badge, function () { focusBeltIndex(r0.idx); });
        LABELS.push(badge);
      })(rec);
    }

    BELT.ready = true;
    beltShapesLoad();
    beltBuildList();
    beltBtn.textContent = beltButtonText();
    beltBtn.title = n.toLocaleString('en-US') + ' real orbits (JPL SBDB), ' +
      BELT.big.length + ' focusable bodies \u2014 meshed bodies on JPL Horizons ' +
      'osculating elements (fine 15 d tier, coarse 90 d tier, lazy-loaded), ' +
      'sprites two-body';
    updateHUD();
    beltLineUpdate();
  }

  function beltLoad() {
    Promise.all([
      fetch('assets/belt/belt_focus.json').then(function (r) { return r.json(); }),
      fetch('assets/belt/belt.bin').then(function (r) { return r.arrayBuffer(); }),
      fetch('assets/belt/belt_num.bin').then(function (r) { return r.arrayBuffer(); })
    ]).then(function (res) {
      beltBuild(res[0], res[1], res[2]);
    }).catch(function (e) {
      beltBtn.textContent = 'Belt: unavailable';
      beltBtn.title = String((e && e.message) || e);
      if (window.console) console.warn('belt load failed', e);
    });
  }

  var BELT_MODES = [
    { label: 'lighting: true', gain: 1, size: 1.4 },
    { label: 'lighting: real', gain: 5e6, size: 1.6 },
    { label: 'lighting: visible', gain: 5e10, size: 1.6 }
  ];

  /* the right-hand column's asteroid list: the largest by diameter, always
     reachable no matter where the camera is */
  function beltBuildList() {
    var host = document.getElementById('beltlist');
    if (!host) return;
    var rows = BELT.els.slice().sort(function (a, b) {
      return b.def.diam - a.def.diam;
    }).slice(0, 18);
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i];
      var btn = document.createElement('button');
      btn.className = 'brow';
      btn.setAttribute('data-body', 'belt:' + r.idx);
      btn.innerHTML = '<span class="dot"></span><span class="nm">' + beltListName(r.def.name) +
        '</span><span class="rr">' + Math.round(r.def.diam).toLocaleString('en-US') + ' km</span>';
      host.appendChild(btn);
    }
    host.addEventListener('click', function (ev) {
      var row = ev.target.closest ? ev.target.closest('.brow') : null;
      if (!row) return;
      var k = row.getAttribute('data-body') || '';
      if (k.indexOf('belt:') === 0) focusBeltIndex(+k.slice(5));
    });
  }

  function beltButtonText() {
    if (!BELT.ready) return 'Belt: loading';
    return 'Belt: ' + (BELT.on ? 'on' : 'off') + ' \u00B7 ' +
      BELT.n.toLocaleString('en-US') + ' \u00B7 ' + BELT_MODES[BELT.modeIdx].label;
  }

  function beltToggle() {
    BELT.on = !BELT.on;
    if (BELT.points) BELT.points.visible = BELT.on;
    beltBtn.textContent = beltButtonText();
    beltIconSync();
  }
  beltBtn.addEventListener('click', beltToggle);
  if (beltIconBtn) beltIconBtn.addEventListener('click', beltToggle);

  function setBeltMode(idx) {
    BELT.modeIdx = (idx + BELT_MODES.length) % BELT_MODES.length;
    var m = BELT_MODES[BELT.modeIdx];
    BELT.gain = m.gain;
    BELT.boost = m.gain;
    if (BELT.mat) BELT.mat.size = m.size;
    if (BELT.ready) beltUpdatePositions(TIME.jdTT, true);
    beltBtn.textContent = beltButtonText();
  }
  function beltCycleMode() { setBeltMode(BELT.modeIdx + 1); }

  var BELT_SPHERE = null;

  function beltSetLod(rec, want) {
    var num = rec.num, slot = BELT_GEO[num] || (BELT_GEO[num] = {}), g = null;
    if (want === 'proc') g = rec.procGeo;
    else if (want === 'hi' || want === 'lo') {
      g = slot[want];
      if (!g && rec.shape) { beltGeoWant(rec, want); }
    }
    if (!g) g = BELT_SPHERE;
    if (rec.mesh.geometry !== g) {
      rec.mesh.geometry = g;
      rec.lod = (g === BELT_SPHERE) ? 'sphere' : want;
      if (focusName === 'belt:' + rec.idx && beltInfoEl) beltShowInfo(rec);
    }
    return rec.lod;
  }

  function beltPlace() {
    if (!BELT.ready) return;
    var jd = TIME.jdTT, i;
    if (BELT.points) {
      BELT.points.visible = BELT.on;
      /* floating origin: the cloud stays in heliocentric coordinates and the
         object is translated, so flying costs one vector, not 133k vertices */
      BELT.points.position.set(-camWorld.x, -camWorld.y, -camWorld.z);
      BELT.pixelAngle = 2 * Math.tan(FOV * D2R / 2) /
        Math.max(renderer.domElement.height, 1);
      var moved2 = BELT.lastCam ? BELT.lastCam.distanceToSquared(camWorld) : 1e30;
      var camMoved = moved2 > Math.pow(Math.max(view.dist, 1) * 0.02, 2);
      var timeMoved = (BELT.lastJd == null) || Math.abs(jd - BELT.lastJd) > BELT_JD_EPS;
      /* A refresh is spread over BELT_CHUNKS frames so one frame never pays for
         the whole catalogue. Three triggers: finish an in-flight pass; the clock
         moved (re-solve orbits + colour); or only the camera moved (re-shade
         only - asteroid positions are heliocentric and do not depend on the
         camera). Splitting colour from Kepler is what keeps a long transit
         smooth, because a moving camera no longer re-solves 133k orbits. */
      if (BELT.passLeft > 0) {
        beltUpdatePositions(jd, false, BELT.passColour);
        BELT.passLeft--;
        if (!BELT.passColour) BELT.lastJd = jd;
        if (BELT.lastCam) BELT.lastCam.copy(camWorld); else BELT.lastCam = camWorld.clone();
      } else if (timeMoved) {
        beltUpdatePositions(jd, false, false);
        BELT.passColour = false; BELT.passLeft = BELT_CHUNKS - 1;
        BELT.lastJd = jd;
        if (BELT.lastCam) BELT.lastCam.copy(camWorld); else BELT.lastCam = camWorld.clone();
      } else if (camMoved) {
        beltUpdatePositions(jd, false, true);
        BELT.passColour = true; BELT.passLeft = BELT_CHUNKS - 1;
        if (BELT.lastCam) BELT.lastCam.copy(camWorld); else BELT.lastCam = camWorld.clone();
      }
    }
    var tanV = Math.tan(FOV * D2R / 2);
    var Hpx = renderer.domElement.clientHeight || 1;
    var oscTier = beltOscPick(jd);
    var oscSpan = oscTier ? beltOscSpan(oscTier.state, jd) : null;
    var hiWant = null, hiPx = 0;
    for (i = 0; i < BELT.els.length; i++) {
      var r = BELT.els[i];
      /* the meshed 189 use whichever Horizons tier is loaded and covers this
         instant; with none loaded (the default state, until a body is focused
         or the clock leaves +/-2 yr) they fall back to the single-epoch path */
      if (!(oscTier && beltOscKepler(oscTier.state, r.idx, jd, oscSpan, r.world))) {
        beltKepler(r.idx, jd, r.world);
      }
      r.mesh.position.copy(r.world).sub(camWorld);
      var d = r.mesh.position.length();
      if (r.idx === BELT.pxIdx && BELT.pxEl) BELT.pxEl.innerHTML = beltPxText(d, r.radius);
      /* the list, the title and the info card all offer a belt body, so the
         focused one is drawn whether or not the whole layer is on */
      r.mesh.visible = (BELT.on || focusName === 'belt:' + r.idx) && d < 2e10;
      if (r.rotHours > 0) {
        r.mesh.rotation.y = ((jd - BELT.epoch) * 24.0 / r.rotHours) * Math.PI * 2;
      }
      if (!r.mesh.visible) { if (r.lod !== 'sphere') beltSetLod(r, 'sphere'); continue; }
      /* apparent diameter in px: 50 px is where a ball stops reading as a ball */
      var ang = 2 * Math.asin(Math.min(1, r.radius / Math.max(d, 1)));
      var px = (Math.tan(ang / 2) / tanV) * Hpx;
      r.px = px;
      if (px < 50) { if (r.lod !== 'sphere') beltSetLod(r, 'sphere'); continue; }
      if (r.procGeo) { beltSetLod(r, 'proc'); continue; }
      if (r.shape) {
        if (r.shape.tier === 'A' && !r.texLoaded) beltGeoWant(r, 'tex');
        if (r.shape.hi && px >= 200 && d < 1e9 && px > hiPx) { hiPx = px; hiWant = r; }
        if (r.lod !== 'lo' && r.lod !== 'hi') beltSetLod(r, 'lo');
      }
    }
    if (hiWant) {
      if (BELT_HIGHREC && BELT_HIGHREC !== hiWant) beltSetLod(BELT_HIGHREC, 'lo');
      BELT_HIGHREC = hiWant;
      beltSetLod(hiWant, 'hi');
    } else if (BELT_HIGHREC) {
      BELT_HIGHREC = null;
    }
  }

  var BELT_LBL_OCCL = 0, BELT_LBL_SHOWN = 0;
  var OCC = [];               // on-screen discs (belt + planets) that can hide a tag

  function occPush(mesh, radius, dist) {
    var p = TMPV.copy(mesh.position).applyMatrix4(camera.matrixWorldInverse);
    if (p.z > -0.001) return;
    p.applyMatrix4(camera.projectionMatrix);
    if (Math.abs(p.x) > 1.02 || Math.abs(p.y) > 1.02) return;
    var H = canvas.clientHeight;
    var rpx = Math.tan(Math.asin(Math.min(1, radius / Math.max(dist, 1)))) /
      Math.tan(FOV * D2R / 2) * (H * 0.5);
    if (rpx < 2) return;      // a sub-pixel disc cannot hide anything
    OCC.push({
      sx: (p.x * 0.5 + 0.5) * canvas.clientWidth,
      sy: (0.5 - p.y * 0.5) * H, rpx: rpx, dist: dist
    });
  }

  /* true when a nearer disc covers this screen point */
  function occHit(sx, sy, dist) {
    for (var i = 0; i < OCC.length; i++) {
      var o = OCC[i];
      if (o.dist >= dist - 1) continue;
      var dx = sx - o.sx, dy = sy - o.sy, rr = o.rpx + 6;
      if (dx * dx + dy * dy < rr * rr) return true;
    }
    return false;
  }

  /* placement belongs to the shared badge solver in 18-lockon: every label,
     planet or rock, goes through the same slot search, leader and easing. This
     only publishes the discs a badge must not land on. */
  function beltLabelUpdate() {
    if (!BELT.ready) return;
    BELT_LBL_OCCL = 0; BELT_LBL_SHOWN = 0;
    OCC.length = 0;
    /* what is on screen and solid enough to hide a tag: planets, moons, rocks */
    for (var i = 0; i < LABELS.length; i++) {
      if (LABELS[i].focusKey) continue;          // rocks are pushed below, gated
      var lm = LABELS[i].def.mesh;
      if (lm && lm.visible) occPush(lm, LABELS[i].def.radius, lm.position.length());
    }
    for (i = 0; i < BELT.els.length; i++) {
      var r = BELT.els[i];
      if ((BELT.on || focusName === 'belt:' + r.idx) && r.mesh.visible) occPush(r.mesh, r.radius, r.mesh.position.length());
    }
  }

  function focusBeltIndex(idx) {
    var r = BELT.byIdx[idx];
    if (!r) return;
    beltOscEnsure(TIME.jdTT);          // lazy: focusing a body is a load trigger
    flyMode = false;
    focusName = 'belt:' + idx;
    focusRadius = r.radius;
    MIN_DIST = Math.max(1, r.radius * 1.006);
    MAX_DIST = Math.max(9e12, r.radius * 600);
    var d1 = clamp(r.radius * 4.2, MIN_DIST, MAX_DIST);
    /* arrive on the sunlit face: the camera ends up between the Sun and the
       body, so you land looking at the lit side instead of the night side.
       The Sun is the origin of the heliocentric frame, so body -> Sun is
       -normalize(r.world). */
    anglesFromDir(_SUN_DIR.copy(r.world).normalize().negate(), view);
    view.azT = view.az;
    view.elT = view.el;
    var fromOff = camWorld.clone().sub(r.world);
    var fromDist = Math.max(1, fromOff.length());
    fromOff.normalize();
    lock = { key: null, belt: idx, t: 0, dur: lockDurationFor(fromDist), lookW: 0,
             lookFrom: currentLookDir(new V3()),
             fromDir: fromOff.clone(), fromDist: fromDist, d1: d1,
             dir: fromOff.clone() };
    focusWorld = r.world;
    view.dist = fromDist;
    view.distT = fromDist;
    updateCamera();
    placeBodies();
    applyMoonVisibility();
    updateExposure();
    syncBodyList();
    if (aimUI.orbitSel) {
      var beltOpt = document.getElementById('beltOpt');
      if (!beltOpt) {
        beltOpt = document.createElement('option');
        beltOpt.id = 'beltOpt';
        document.getElementById('orbitSel').appendChild(beltOpt);
      }
      beltOpt.value = 'belt:' + idx;
      beltOpt.textContent = 'Asteroid';
      document.getElementById('orbitSel').value = 'belt:' + idx;
    }
    updateTitle();
    beltShowInfo(r);
    updateHUD();
  }

  /* which ephemeris actually moved this body, and the measured bound of the
     tier that is loaded - the HUD never claims Horizons when it is not */
  function beltEphText(idx) {
    var jd = TIME.jdTT;
    var tier = beltOscPick(jd);
    if (!tier || tier.state.slot[idx] === undefined) {
      return 'two-body, Jupiter ignored (elements not loaded)';
    }
    if (jd < tier.state.first || jd > tier.state.last) {
      return 'two-body extrapolation, outside ' + tier.label;
    }
    return 'JPL Horizons ' + tier.label + ' elements, \u00B1' +
      tier.boundKm.toLocaleString('en-US') + ' km';
  }

  /* the card is written once when a body is focused, but the camera is still in
     transit then: the apparent size is refreshed every frame so it stops
     reading 0.0 px while the rock fills the screen */
  function beltPxText(d, radius) {
    var ang = 2 * Math.asin(Math.min(1, radius / Math.max(d, 1)));
    var px = (Math.tan(ang / 2) / Math.tan(FOV * D2R / 2)) * renderer.domElement.clientHeight;
    return ang.toFixed(4) + '&deg; (' + (px >= 10 ? Math.round(px) : px.toFixed(1)) + ' px)';
  }

  function beltShowInfo(r) {
    if (!beltInfoEl) {
      beltInfoEl = document.createElement('div');
      beltInfoEl.className = 'bodyinfo';
      beltInfoEl.setAttribute('data-body', 'belt');
      document.getElementById('hud').appendChild(beltInfoEl);
    }
    var b = BELT.bin, o = r.idx * 8;
    var d = r.mesh.position.length();
    var nut = BELT.k / Math.pow(b[o], 1.5);
    var sh = r.shape, shapeTxt, surfTxt;
    if (sh && sh.source && sh.source.kind === 'damit') {
      shapeTxt = 'DAMIT #' + sh.source.model_id +
        (sh.spin_lambda !== null ? ' (&#955;' + sh.spin_lambda + '&deg; &#946;' + sh.spin_beta + '&deg;)' : '');
      surfTxt = 'procedural mottle, real albedo';
    } else if (sh && sh.source && sh.source.kind === 'pds') {
      shapeTxt = sh.tier === 'A' ? 'spacecraft model' : 'radar model';
      surfTxt = sh.texture ? (r.texLoaded ? 'Dawn mosaic, calibrated' : 'Dawn mosaic, loading') : 'procedural mottle';
    } else {
      shapeTxt = 'procedural (seed ' + r.num + ')';
      surfTxt = 'procedural craters, real albedo';
    }
    beltInfoEl.innerHTML =
      '<div class="sec">' + r.name + ' \u2014 JPL SBDB</div><table>' +
      '<tr><td>diameter</td><td class="n">' + b[o + 6].toFixed(1) + ' km</td></tr>' +
      '<tr><td>size source</td><td class="n">' + (r.def.diam_source || 'SBDB') + '</td></tr>' +
      '<tr><td>geometric albedo</td><td class="n">' + b[o + 7].toFixed(3) + '</td></tr>' +
      '<tr><td>shape</td><td class="n">' + shapeTxt + '</td></tr>' +
      '<tr><td>surface</td><td class="n">' + surfTxt + '</td></tr>' +
      '<tr><td>triangles</td><td class="n">' + (r.mesh.geometry.index ?
        r.mesh.geometry.index.count / 3 : 0) + '</td></tr>' +
      '<tr><td>semi-major axis</td><td class="n">' + b[o].toFixed(4) + ' AU</td></tr>' +
      '<tr><td>eccentricity &middot; inclination</td><td class="n">' + b[o + 1].toFixed(3) +
      ' &middot; ' + (b[o + 2] * DEG).toFixed(2) + '&deg;</td></tr>' +
      '<tr><td>orbital period</td><td class="n">' +
      ((2 * Math.PI / nut) / 365.25).toFixed(2) + ' yr</td></tr>' +
      '<tr><td>rotation period</td><td class="n">' +
      (r.rotHours > 0 ? r.rotHours.toFixed(2) + ' h' : '&ndash;') + '</td></tr>' +
      '<tr><td>apparent size</td><td class="n" id="beltpx">' +
      beltPxText(d, r.radius) + '</td></tr>' +
      '<tr><td class="dim">ephemeris</td><td class="n">' + beltEphText(r.idx) +
      '</td></tr></table>';
    beltInfoEl.classList.add('on');
    BELT.pxIdx = r.idx;
    BELT.pxEl = beltInfoEl.querySelector('#beltpx');
  }

  /* screen-space pick for the focusable 189 — never the dust */
  function pickBelt(clientX, clientY) {
    if (!BELT.ready || !BELT.on) return -1;
    var rect = canvas.getBoundingClientRect();
    var best = -1, bestD = 15 * 15;
    for (var i = 0; i < BELT.els.length; i++) {
      var r = BELT.els[i];
      if (!r.mesh.visible) continue;
      var p = TMPV.copy(r.mesh.position).applyMatrix4(camera.matrixWorldInverse);
      if (p.z > -1e-3) continue;
      p.applyMatrix4(camera.projectionMatrix);
      if (Math.abs(p.x) > 1.05 || Math.abs(p.y) > 1.05) continue;
      var sx = (p.x * 0.5 + 0.5) * rect.width + rect.left;
      var sy = (0.5 - p.y * 0.5) * rect.height + rect.top;
      var dd = (sx - clientX) * (sx - clientX) + (sy - clientY) * (sy - clientY);
      if (dd < bestD) { bestD = dd; best = r.idx; }
    }
    return best;
  }

