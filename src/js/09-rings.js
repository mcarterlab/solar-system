  (function buildSaturnRings() {
    /* The radial span is calibrated, not guessed: the ring strip's own drawn
       Encke gap sits at 89.65% of the strip, so mapping the strip 1.11-2.32 Rs
       put that gap 1,308 km inside the true radius and left Pan (2.2165 Rs,
       in the gap) sitting inside A-ring material. Shifted by +0.0217 Rs the
       drawn gap lands on 133,464-133,704 km (true Encke gap 133,410-133,740)
       and the outer edge on 137,292 km (true A-ring edge 136,775). */
    var RIN = 1.13169, ROUT = 2.34169, SEG = 512, RINGS = 32;
    var pos = [], uv = [], idx = [], rlist = [], calist = [], salist = [];
    for (var s = 0; s <= SEG; s++) {
      var a = s / SEG * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
      for (var k = 0; k <= RINGS; k++) {
        var f = k / RINGS, r = RIN + (ROUT - RIN) * f;
        pos.push(r * ca, 0, r * sa);
        uv.push(f, s / SEG);
        rlist.push(r); calist.push(ca); salist.push(sa);
      }
    }
    for (var s2 = 0; s2 < SEG; s2++) {
      for (var k2 = 0; k2 < RINGS; k2++) {
        var i0 = s2 * (RINGS + 1) + k2, i1 = i0 + RINGS + 1;
        idx.push(i0, i1, i0 + 1, i1, i1 + 1, i0 + 1);
      }
    }
    var rg = new THREE.BufferGeometry();
    rg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    rg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    var col = new Float32Array(pos.length);
    for (var c = 0; c < col.length; c++) col[c] = 1;
    rg.setAttribute('color', new THREE.BufferAttribute(col, 3));
    rg.setIndex(idx);
    /* no normals meant no lighting at all: the ring shaded flat black and only
       read as a dark band where it crossed the planet's disc */
    rg.computeVertexNormals();
    var ringTex = img(TEX + '8k_saturn_ring_alpha.png', true);
    ringTex.wrapS = THREE.ClampToEdgeWrapping;
    ringTex.wrapT = THREE.RepeatWrapping;
    /* Sunny side: ordinary lighting, so the exposure correction that already
       handles 9.5 AU of distance applies here too. The vertex mask kills it
       where the planet's shadow falls. */
    var ringMat = new THREE.MeshStandardMaterial({
      map: ringTex, roughness: 1.0, metalness: 0.0,
      transparent: true, depthWrite: false, alphaTest: 0.01,
      side: THREE.DoubleSide, vertexColors: true
    });
    var ring = new THREE.Mesh(rg, ringMat);
    ring.renderOrder = 1;
    saturn.add(ring);

    /* Night side: physically the unlit face of the rings is nearly black at
       this Sun angle, and it is the face you see in 2026. This is a deliberate
       fill so the bands read at all — shadow-aware (same vertex mask) and
       divided by the exposure each frame, so it does not brighten with
       distance or with the zoom. */
    var rg2 = rg.clone();
    var col2 = new Float32Array(col.length);
    rg2.setAttribute('color', new THREE.BufferAttribute(col2, 3));
    var fillMat = new THREE.MeshBasicMaterial({
      map: ringTex, transparent: true, depthWrite: false, alphaTest: 0.01,
      side: THREE.DoubleSide, vertexColors: true
    });
    var ringFill = new THREE.Mesh(rg2, fillMat);
    ringFill.renderOrder = 1;
    saturn.add(ringFill);

    RING = {
      mesh: ring, fill: ringFill, geo: rg, col: rg.attributes.color,
      col2: rg2.attributes.color, r: rlist, ca: calist, sa: salist,
      last: new THREE.Vector3(9, 9, 9)
    };
  })();

  /* ---- Jupiter, Uranus and Neptune rings ----
     Drawn at true radii from the published ring tables, in the parent's units
     (geometry radius 1 = the planet's equatorial radius, because the planet
     mesh is scaled by exactly that). The radial detail is a canvas profile, so
     a 2 km ring can still be drawn; any ring narrower than ~1.6 texels is
     widened to that and nothing else is faked. Brightness is a display value
     divided by the frame exposure, because the true rings are far below what an
     8-bit framebuffer can show — the alternative is no rings at all. */
  var RINGS_EXTRA = [];
  function addRingSystem(parent, Rkm, groups, level, px, tint) {
    var rin = 1e9, rout = 0, i;
    for (i = 0; i < groups.length; i++) {
      rin = Math.min(rin, groups[i].r - groups[i].w / 2);
      rout = Math.max(rout, groups[i].r + groups[i].w / 2);
    }
    rin *= 0.97; rout *= 1.03;
    var W = px || 1024, cv = document.createElement('canvas');
    cv.width = W; cv.height = 4;
    var g2 = cv.getContext('2d');
    g2.clearRect(0, 0, W, 4);
    var span = rout - rin;
    for (i = 0; i < groups.length; i++) {
      var gg = groups[i], mid = (gg.r - rin) / span;
      var half = (gg.w / 2) / span;
      var x0 = (mid - half) * W, x1 = (mid + half) * W;
      if (x1 - x0 < 6) { var c0 = (x0 + x1) / 2; x0 = c0 - 3; x1 = c0 + 3; }
      g2.fillStyle = 'rgba(255,255,255,' + gg.a + ')';
      g2.fillRect(x0, 0, Math.max(x1 - x0, 1), 4);
    }
    var tex = new THREE.CanvasTexture(cv);
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    /* no mipmaps: a 2 km ring is one texel wide, and mipmapping averages it
       straight out of existence at any real viewing distance */
    tex.generateMipmaps = false;
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    if ('colorSpace' in tex && THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
    var SEG = 256, RINGS = 2, pos = [], uv = [], idx = [], rlist2 = [], calist2 = [], salist2 = [];
    for (var s = 0; s <= SEG; s++) {
      var a = s / SEG * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
      for (var k = 0; k <= RINGS; k++) {
        var f = k / RINGS, r = (rin + (rout - rin) * f) / Rkm;
        pos.push(r * ca, 0, r * sa);
        uv.push(f, s / SEG);
        rlist2.push(r); calist2.push(ca); salist2.push(sa);
      }
    }
    for (var s2 = 0; s2 < SEG; s2++) {
      for (var k2 = 0; k2 < RINGS; k2++) {
        var i0 = s2 * (RINGS + 1) + k2, i1 = i0 + RINGS + 1;
        idx.push(i0, i1, i0 + 1, i1, i1 + 1, i0 + 1);
      }
    }
    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    var col = new Float32Array(pos.length);
    for (var ci = 0; ci < col.length; ci++) col[ci] = 1;
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setIndex(idx);
    var mat = new THREE.MeshBasicMaterial({
      map: tex, transparent: true, side: THREE.DoubleSide,
      depthWrite: false, alphaTest: 0.004, vertexColors: true
    });
    var mesh = new THREE.Mesh(geo, mat);
    mesh.renderOrder = 1;
    parent.add(mesh);
    RINGS_EXTRA.push({
      mesh: mesh, mat: mat, level: level, tint: tint || [1, 1, 1],
      col: geo.attributes.color, r: rlist2, ca: calist2, sa: salist2, frac: 0, lx: 9, lz: 9
    });
    return mesh;
  }

  /* Saturn's shadow on its own rings. The planet is a sphere of radius 1 in the
     ring's local frame, the ring lies in y=0, so for a vertex at (r cos, 0, r sin)
     the Sun's ray misses the planet by sqrt(r^2 - (P.l)^2), with P.l the dot of
     the vertex with the unit vector towards the Sun. Inside that radius it is
     umbra, outside it is fully lit; the 3% ramp is anti-aliasing, not physics. */
  var RING_L = new THREE.Vector3(), RING_Q = new THREE.Quaternion();
  var RING_N = new THREE.Vector3(), RING_V = new THREE.Vector3(), RING_W = new THREE.Vector3();
  var RING_FILL = 0.20;           // night-face fill, pre-tonemap, exposure-corrected
  function updateRingShadow() {
    if (!RING) return;
    var ri;
    var expUse = exposureComp() ? Math.max(renderer.toneMappingExposure, 1e-9) : 1;
    for (ri = 0; ri < RINGS_EXTRA.length; ri++) {
      var rs = RINGS_EXTRA[ri], par = rs.mesh.parent;
      par.getWorldQuaternion(RING_Q);
      RING_N.set(0, 1, 0).applyQuaternion(RING_Q);
      RING_V.copy(sunMesh.position).sub(par.position).normalize();
      rs.frac = Math.abs(RING_N.dot(RING_V));
      var k = rs.level * Math.max(0.10, rs.frac) / expUse;
      rs.mat.color.setRGB(k * rs.tint[0], k * rs.tint[1], k * rs.tint[2]);
      /* planet shadow: same criterion as Saturn — does the ray to the Sun pass
         inside one planet radius? Written into the vertex colour, so it is the
         ring's own geometry that darkens, not a screen overlay. */
      RING_L.copy(RING_V).applyQuaternion(RING_Q.copy(par.getWorldQuaternion(RING_Q)).invert());
      var lx2 = RING_L.x, lz2 = RING_L.z;
      if (Math.abs(rs.lx - lx2) + Math.abs(rs.lz - lz2) > 1e-5) {
        rs.lx = lx2; rs.lz = lz2;
        var c2 = rs.col.array, ca2 = rs.ca, sa2 = rs.sa, rr2 = rs.r, nn = rr2.length, q2;
        for (q2 = 0; q2 < nn; q2++) {
          var r2 = rr2[q2], pd2 = r2 * (lx2 * ca2[q2] + lz2 * sa2[q2]), m2 = 1;
          if (pd2 < 0) {
            var miss2 = Math.sqrt(Math.max(r2 * r2 - pd2 * pd2, 0));
            m2 = (miss2 - 1.0) / 0.03;
            if (m2 < 0) m2 = 0; else if (m2 > 1) m2 = 1;
          }
          c2[q2 * 3] = m2; c2[q2 * 3 + 1] = m2; c2[q2 * 3 + 2] = m2;
        }
        rs.col.needsUpdate = true;
      }
    }
    var qw = saturn.getWorldQuaternion(RING_Q);
    RING_N.set(0, 1, 0).applyQuaternion(qw);
    RING_V.copy(sunMesh.position).sub(saturn.position);
    var sunSide = RING_V.dot(RING_N) > 0 ? 1 : -1;
    RING_W.copy(camera.position).sub(saturn.position);
    var camSide = RING_W.dot(RING_N) > 0 ? 1 : -1;
    var showingLitFace = (sunSide * camSide) > 0;
    /* exactly one of the two draws: a black fill over the lit ring would
       darken it, so the pair never overlap */
    RING.mesh.visible = showingLitFace;
    RING.fill.visible = !showingLitFace;
    /* fill is a screen-level value: undo the distance exposure so 9.5 AU and a
       zoomed-in Earth view give the same night-face brightness */
    /* the night-face fill exists only to undo the display's dark end; with the
       true light level on, it has no business adding light of its own */
    RING.fill.material.color.setScalar(exposureComp()
      ? RING_FILL / Math.max(renderer.toneMappingExposure, 1e-9) : 0);
    var qInv = Math.abs(RING_N.x) + Math.abs(RING_N.y) + Math.abs(RING_N.z) > 0
      ? RING_Q.copy(saturn.getWorldQuaternion(RING_Q)).invert() : RING_Q;
    RING_L.copy(RING_V).normalize().applyQuaternion(qInv);
    var lx = RING_L.x, lz = RING_L.z;
    if (Math.abs(RING.last.x - lx) + Math.abs(RING.last.z - lz) < 2e-5 &&
        RING.last.y === (showingLitFace ? 1 : 0)) return;
    RING.last.set(lx, showingLitFace ? 1 : 0, lz);
    var ca = RING.ca, sa = RING.sa, rr = RING.r, c1 = RING.col.array,
        c2 = RING.col2.array, n = rr.length, i;
    for (i = 0; i < n; i++) {
      var r = rr[i], pd = r * (lx * ca[i] + lz * sa[i]), m = 1;
      if (pd < 0) {                                   // the planet is that way
        var miss = Math.sqrt(Math.max(r * r - pd * pd, 0));
        m = (miss - 1.0) / 0.03;
        if (m < 0) m = 0; else if (m > 1) m = 1;
      }
      c1[i * 3] = m; c1[i * 3 + 1] = m; c1[i * 3 + 2] = m;
      var f = showingLitFace ? 0 : m;
      c2[i * 3] = f; c2[i * 3 + 1] = f; c2[i * 3 + 2] = f;
    }
    RING.col.needsUpdate = true;
    RING.col2.needsUpdate = true;
  }

  var uranusMat = new THREE.MeshStandardMaterial({
    map: img(TEX + '2k_uranus.jpg', true),
    roughness: 0.78,
    metalness: 0.0
  });
  uranusMat.color.setRGB(uranusAlbedoScale, uranusAlbedoScale, uranusAlbedoScale);
  var uranus = new THREE.Mesh(UNIT_SPHERE, uranusMat);
  uranus.scale.set(U(URANUS.equatorialRadius), U(URANUS.polarRadius), U(URANUS.equatorialRadius));
  scene.add(uranus);

  var neptuneMat = new THREE.MeshStandardMaterial({
    map: img(TEX + '2k_neptune.jpg', true),
    roughness: 0.80,
    metalness: 0.0
  });
  neptuneMat.color.setRGB(neptuneAlbedoScale, neptuneAlbedoScale, neptuneAlbedoScale);
  var neptune = new THREE.Mesh(UNIT_SPHERE, neptuneMat);
  neptune.scale.set(U(NEPTUNE.equatorialRadius), U(NEPTUNE.polarRadius), U(NEPTUNE.equatorialRadius));
  scene.add(neptune);

  /* ring systems, real radii (km) from the standard tables */
  addRingSystem(jupiter, 71492, [
    { r: 125500, w: 6400, a: 0.10 },     // main ring
    { r: 155000, w: 50000, a: 0.03 },    // Amalthea gossamer
    { r: 203000, w: 42000, a: 0.015 }    // Thebe gossamer
  ], 0.55, 1024, [0.95, 0.90, 0.82]);
  addRingSystem(uranus, 25559, [
    { r: 37000, w: 2200, a: 0.05 },      // 1986U2R / zeta, dusty
    { r: 41837, w: 2, a: 0.50 },         // 6
    { r: 42234, w: 2, a: 0.50 },         // 5
    { r: 42571, w: 2.5, a: 0.50 },       // 4
    { r: 44718, w: 9, a: 0.55 },         // alpha
    { r: 45661, w: 9, a: 0.55 },         // beta
    { r: 47176, w: 3, a: 0.45 },         // eta
    { r: 47627, w: 3, a: 0.50 },         // gamma
    { r: 48300, w: 6, a: 0.55 },         // delta
    { r: 50024, w: 1.5, a: 0.40 },       // lambda
    { r: 51149, w: 60, a: 0.80 },        // epsilon, the wide one
    { r: 66100, w: 3, a: 0.18 },         // nu
    { r: 86000, w: 17, a: 0.12 }         // mu
  ], 0.40, 2048, [0.70, 0.73, 0.78]);
  addRingSystem(neptune, 24764, [
    { r: 41900, w: 2000, a: 0.05 },      // Galle
    { r: 53200, w: 113, a: 0.28 },       // Le Verrier
    { r: 55400, w: 4400, a: 0.035 },     // Lassell plateau
    { r: 57600, w: 100, a: 0.16 },       // Arago
    { r: 62930, w: 50, a: 0.32 }         // Adams (arcs average out)
  ], 0.50, 1024, [0.80, 0.80, 0.86]);

  /* ---- sun: a real sphere at the real distance ---- */
  var sunGeo = new THREE.SphereGeometry(1, 96, 48);
  var sunMesh = new THREE.Mesh(sunGeo, new THREE.MeshBasicMaterial({
    color: 0xfff8ee, fog: false
  }));
  sunMesh.scale.setScalar(U(SUN.radius));
  scene.add(sunMesh);

