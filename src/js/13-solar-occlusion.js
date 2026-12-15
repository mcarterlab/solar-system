  /* ============================================================
     5c. SOLAR OCCLUSION — eclipses with no shadow map
     The scene spans 1 m to 2e14 m; a shadow map cannot resolve one
     solar diameter at Earth, let alone the Moon's 100 km umbra. So
     the shadow is computed analytically in the fragment stage:
     from the fragment's world position P, the Sun is a disc of
     angular radius asin(Rs/|S-P|) and each occulting body a disc of
     asin(Ro/|O-P|). The true area of the circle-circle overlap,
     divided by the solar disc's area, is the fraction of the
     photosphere hidden — a partial phase, and a penumbra whose
     width follows from the solar angular size instead of a fudge
     factor. Annular and total fall out of the same expression:
     when the occulter's disc is inside the solar disc the ratio
     (ror/sr)^2 < 1 survives as an annulus; when the solar disc is
     inside the occulter's, coverage clamps to 1.
     Direct light (diffuse + specular) is multiplied by the
     transmitted fraction; emissive terms are untouched, so the
     night-side city lights stay what they are.
     Cost control: the uniform array holds at most MAX occluders,
     and every frame the CPU keeps only those that could cover the
     Sun from some visible body's surface (30 bodies x 30 bodies of
     cheap angle tests). At Earth there are usually two — Moon and
     Earth — and at Jupiter five; an empty array costs one loop
     test per fragment.
     ============================================================ */
  var SOLAR_OCC = (function () {
    var MAX = 32;
    var uniforms = {
      uOcc:      { value: [] },
      uOccCount: { value: 0 },
      uSunPos:   { value: new THREE.Vector3() },
      uSunRadius: { value: SUN.radius },
      uOccOn:    { value: 1 },
      uOccDbg:   { value: 0 }
    };
    for (var qi = 0; qi < MAX; qi++) uniforms.uOcc.value.push(new THREE.Vector4(0, 0, 0, -1));

    /* every body that can cast a shadow (planets + all moons) is also a
       candidate receiver; the Sun is the light, never an occluder */
    var LIST = [];
    (function () {
      var seen = {}, keys = EPH_KEYS.concat(['moon']), i;
      for (i = 0; i < MOON_SYS.length; i++) keys.push(MOON_SYS[i].key);
      for (i = 0; i < keys.length; i++) {
        var k = keys[i], b = BODY_REG[k];
        if (seen[k] || !b || !b.radius || !b.mesh) continue;
        seen[k] = 1;
        LIST.push({ key: k, world: b.world, radius: b.radius, mesh: b.mesh });
      }
    })();

    /* the same arithmetic the shader runs, in float64, for tests and for the
       CPU-side occluder cull */
    function coverageAt(x, y, z) {
      var sx = sunWorld.x - x, sy = sunWorld.y - y, sz = sunWorld.z - z;
      var Ls = Math.sqrt(sx * sx + sy * sy + sz * sz);
      if (!(Ls > SUN.radius)) return { coverage: 0, parts: [] };
      var ux = sx / Ls, uy = sy / Ls, uz = sz / Ls;
      var sr = Math.asin(Math.min(1, SUN.radius / Ls));
      var sA = Math.PI * sr * sr;
      var trans = 1, parts = [], i;
      for (i = 0; i < LIST.length; i++) {
        var o = LIST[i];
        var ox = o.world.x - x, oy = o.world.y - y, oz = o.world.z - z;
        var Lo = Math.sqrt(ox * ox + oy * oy + oz * oz);
        if (Lo >= Ls || Lo <= o.radius * 1.02) continue;
        var cth = (ox * ux + oy * uy + oz * uz) / Lo;
        if (cth <= 0) continue;
        var orr = Math.asin(Math.min(1, o.radius / Lo));
        var cx = oy * uz - oz * uy, cy = oz * ux - ox * uz, cz = ox * uy - oy * ux;
        var th = Math.atan2(Math.sqrt(cx * cx + cy * cy + cz * cz) / Lo, cth);
        if (th >= sr + orr) continue;
        var cov = Math.min(1, (orr * orr) / (sr * sr));
        if (th > Math.abs(sr - orr)) {
          var a1 = Math.acos(Math.max(-1, Math.min(1, (th * th + sr * sr - orr * orr) / (2 * th * sr))));
          var a2 = Math.acos(Math.max(-1, Math.min(1, (th * th + orr * orr - sr * sr) / (2 * th * orr))));
          var tr = (-th + sr + orr) * (th + sr - orr) * (th - sr + orr) * (th + sr + orr);
          cov = (sr * sr * a1 + orr * orr * a2 - 0.5 * Math.sqrt(Math.max(tr, 0))) / sA;
          cov = Math.max(0, Math.min(1, cov));
        }
        if (cov > 0) parts.push({ key: o.key, cov: cov, sunAngRad: sr, occAngRad: orr });
        trans *= 1 - cov;
      }
      parts.sort(function (a, b) { return b.cov - a.cov; });
      return { coverage: 1 - Math.max(0, Math.min(1, trans)), sunAngRad: sr, parts: parts };
    }

    /* geographic point on a body -> heliocentric world position, using the
       same IAU WGCCRE orientation the rotation code uses */
    var _gp = new V3(), _gax = new V3(), _gaz = new V3();
    function groundPoint(key, latDeg, lonDeg) {
      var b = BODY_REG[key];
      if (!b || !planetAxes(key, TIME.jdTT)) return null;
      _gp.copy(_ay);
      _gax.copy(_ax); _gaz.copy(_az);
      var la = latDeg * D2R, lo = lonDeg * D2R;
      var dx = _gax.x * Math.cos(la) * Math.cos(lo) + _gp.x * Math.sin(la) - _gaz.x * Math.cos(la) * Math.sin(lo);
      var dy = _gax.y * Math.cos(la) * Math.cos(lo) + _gp.y * Math.sin(la) - _gaz.y * Math.cos(la) * Math.sin(lo);
      var dz = _gax.z * Math.cos(la) * Math.cos(lo) + _gp.z * Math.sin(la) - _gaz.z * Math.cos(la) * Math.sin(lo);
      var R = b.radius;
      return { x: b.world.x + dx * R, y: b.world.y + dy * R, z: b.world.z + dz * R,
               dir: { x: dx, y: dy, z: dz } };
    }

    /* the inverse: a world point on a body back to planetographic lat/lon */
    function latLonOf(key, x, y, z) {
      var b = BODY_REG[key];
      if (!b || !planetAxes(key, TIME.jdTT)) return null;
      var dx = (x - b.world.x) / b.radius, dy = (y - b.world.y) / b.radius,
          dz = (z - b.world.z) / b.radius;
      var nn = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
      dx /= nn; dy /= nn; dz /= nn;
      return {
        lat_deg: Math.asin(Math.max(-1, Math.min(1, dx * _ay.x + dy * _ay.y + dz * _ay.z))) * DEG,
        lon_deg: norm360(Math.atan2(-(dx * _az.x + dy * _az.y + dz * _az.z),
                                    dx * _ax.x + dy * _ax.y + dz * _ax.z) * DEG)
      };
    }

    /* where the shadow axis (Sun -> occulter) pierces the receiver's sphere:
       the umbra point for an eclipse, the point a transit's shadow lands on */
    function axisPoint(receiverKey, occKey) {
      var rb = BODY_REG[receiverKey], ob = BODY_REG[occKey];
      if (!rb || !ob) return null;
      var px = ob.world.x - sunWorld.x, py = ob.world.y - sunWorld.y, pz = ob.world.z - sunWorld.z;
      var dl = Math.sqrt(px * px + py * py + pz * pz) || 1;
      var ux = px / dl, uy = py / dl, uz = pz / dl;
      var fx = sunWorld.x - rb.world.x, fy = sunWorld.y - rb.world.y, fz = sunWorld.z - rb.world.z;
      /* perpendicular distance from the body centre to the axis, by cross
         product: stable where a quadratic in u would cancel catastrophically */
      var cx = fy * uz - fz * uy, cy = fz * ux - fx * uz, cz = fx * uy - fy * ux;
      var perp = Math.sqrt(cx * cx + cy * cy + cz * cz);
      var h2 = rb.radius * rb.radius - perp * perp;
      if (h2 < 0) return null;
      var along = fx * ux + fy * uy + fz * uz;   // f . u  (negative: f points sunward)
      /* distance along the ray to the closest approach is -along; the two
         intersections sit +-h about it, and the sunward one is the nearer */
      var u = (-along - Math.sqrt(h2)) / dl;
      var x = sunWorld.x + u * px, y = sunWorld.y + u * py, z = sunWorld.z + u * pz;
      var ll = latLonOf(receiverKey, x, y, z);
      return { x: x, y: y, z: z, u: u, perp_m: perp,
               lat_deg: ll ? ll.lat_deg : null, lon_deg: ll ? ll.lon_deg : null };
    }

    var DECL = [
      'uniform vec4 uOcc[' + MAX + '];',
      'uniform int uOccCount;',
      'uniform vec3 uSunPos;',
      'uniform float uSunRadius;',
      'uniform float uOccOn;',
      'uniform float uOccDbg;',
      'varying vec3 vOccP;'
    ].join('\n');

    var FN = [
      'float occTransmit(vec3 P) {',
      '  vec3 toSun = uSunPos - P;',
      '  float Ls = length(toSun);',
      '  if (Ls <= uSunRadius) return 1.0;',
      '  vec3 ds = toSun / Ls;',
      '  float sr = asin(clamp(uSunRadius / Ls, 0.0, 1.0));',
      '  float sA = 3.141592653589793 * sr * sr;',
      '  float trans = 1.0;',
      '  for (int i = 0; i < ' + MAX + '; i++) {',
      '    if (i >= uOccCount) break;',
      '    vec4 o = uOcc[i];',
      '    vec3 toO = o.xyz - P;',
      '    float Lo = length(toO);',
      '    if (Lo >= Ls || Lo < o.w * 1.02) continue;',
      '    vec3 dO = toO / Lo;',
      '    float cth = dot(dO, ds);',
      '    if (cth <= 0.0) continue;',
      '    /* sines are the cheap, transcendental-free reject: sin(x) < x, so the',
      '       1.002 keeps the gate conservative and the exact trig only runs on',
      '       the fragments that are actually inside the penumbra. */',
      '    float thS = length(cross(dO, ds));',
      '    float srA = uSunRadius / Ls, orrA = o.w / Lo;',
      '    if (thS > (srA + orrA) * 1.002) continue;',
      '    float orr = asin(clamp(orrA, 0.0, 1.0));',
      '    float th = atan(thS, cth);',
      '    if (th >= sr + orr) continue;',
      '    float cov = min(1.0, orr * orr / (sr * sr));',
      '    if (th > abs(sr - orr)) {',
      '      float a1 = acos(clamp((th*th + sr*sr - orr*orr) / (2.0 * th * sr), -1.0, 1.0));',
      '      float a2 = acos(clamp((th*th + orr*orr - sr*sr) / (2.0 * th * orr), -1.0, 1.0));',
      '      float tr = (-th + sr + orr) * (th + sr - orr) * (th - sr + orr) * (th + sr + orr);',
      '      cov = clamp((sr*sr*a1 + orr*orr*a2 - 0.5 * sqrt(max(tr, 0.0))) / sA, 0.0, 1.0);',
      '    }',
      '    trans *= 1.0 - cov;',
      '  }',
      '  return trans;',
      '}'
    ].join('\n');

    var patched = 0;
    function patch(mat) {
      if (!mat || !mat.isMeshStandardMaterial || (mat.userData && mat.userData.solarOcc)) return;
      mat.userData.solarOcc = true;
      var prev = mat.onBeforeCompile;
      mat.onBeforeCompile = function (shader) {
        if (prev) prev(shader);
        shader.uniforms.uOcc = uniforms.uOcc;
        shader.uniforms.uOccCount = uniforms.uOccCount;
        shader.uniforms.uSunPos = uniforms.uSunPos;
        shader.uniforms.uSunRadius = uniforms.uSunRadius;
        shader.uniforms.uOccOn = uniforms.uOccOn;
        shader.uniforms.uOccDbg = uniforms.uOccDbg;
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', '#include <common>\nvarying vec3 vOccP;')
          .replace('#include <worldpos_vertex>',
            '#include <worldpos_vertex>\n  vOccP = (modelMatrix * vec4(transformed, 1.0)).xyz;');
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <common>', '#include <common>\n' + DECL + '\n' + FN)
          .replace('#include <lights_fragment_end>', [
            '#include <lights_fragment_end>',
            '  float occTrans = uOccOn > 0.5 ? occTransmit(vOccP) : 1.0;',
            '  reflectedLight.directDiffuse *= occTrans;',
            '  reflectedLight.directSpecular *= occTrans;'
          ].join('\n'))
          .replace('#include <dithering_fragment>', [
            '#include <dithering_fragment>',
            '  if (uOccDbg > 0.5) gl_FragColor = vec4(vec3(1.0 - occTrans), 1.0);'
          ].join('\n'));
      };
      mat.needsUpdate = true;
      patched++;
    }
    function applyAll() {
      patch(earthMat);
      patch(cloudMat);
      for (var i = 0; i < LIST.length; i++) patch(LIST[i].mesh.material);
      return patched;
    }
    applyAll();

    /* per-frame: which occluders can matter anywhere on a visible body.
       From a body centre the Sun and the occulter subtend sr and orr; a point
       on that body's surface can shift the solar direction by up to
       asin(R_body/dSun), so that is the margin. Bodies that no visible
       surface can see the Sun eclipsed from are not uploaded at all. */
    var marks = {}, cpuMs = 0;
    var _toSun = new V3(), _toO = new V3();
    function update() {
      var t0 = performance.now();
      uniforms.uSunPos.value.copy(sunWorld).sub(camWorld);
      var r, n = 0, arr = uniforms.uOcc.value, m;
      for (m = 0; m < LIST.length; m++) marks[LIST[m].key] = false;
      if (uniforms.uOccOn.value > 0.5) {
        for (r = 0; r < LIST.length; r++) {
          var R = LIST[r];
          if (!R.mesh.visible) continue;
          _toSun.copy(sunWorld).sub(R.world);
          var dS = _toSun.length();
          if (!(dS > SUN.radius)) continue;
          var sr = Math.asin(Math.min(1, SUN.radius / dS));
          var phiS = Math.asin(Math.min(1, R.radius / dS));
          for (var k2 = 0; k2 < LIST.length; k2++) {
            var o = LIST[k2];
            if (o.key === R.key || marks[o.key]) continue;
            _toO.copy(o.world).sub(R.world);
            var dO = _toO.length();
            if (!(dO > 0) || dO >= dS) continue;
            var orr = Math.asin(Math.min(1, o.radius / dO));
            var phiO = Math.asin(Math.min(1, R.radius / dO));
            var cth = _toO.dot(_toSun) / (dO * dS);
            if (cth <= 0) continue;
            /* a surface point can swing both directions: by asin(R/dSun)
               toward the Sun and by asin(R/dOcc) toward the occulter */
            if (Math.acos(Math.min(1, cth)) > sr + orr + phiS + phiO) continue;
            if (n >= MAX) continue;
            arr[n].set(o.mesh.position.x, o.mesh.position.y, o.mesh.position.z, o.radius);
            n++;
            marks[o.key] = true;
          }
        }
      }
      uniforms.uOccCount.value = n;
      cpuMs = performance.now() - t0;
    }

    function projectWorld(x, y, z) {
      var v = new V3(x - camWorld.x, y - camWorld.y, z - camWorld.z).project(camera);
      var cv = renderer.domElement;
      return {
        x: (v.x * 0.5 + 0.5) * cv.clientWidth, y: (-v.y * 0.5 + 0.5) * cv.clientHeight,
        deviceX: (v.x * 0.5 + 0.5) * cv.width, deviceY: (1 - (v.y * 0.5 + 0.5)) * cv.height,
        clipX: v.x, clipY: v.y, onScreen: Math.abs(v.x) < 1 && Math.abs(v.y) < 1 && v.z < 1
      };
    }

    function bench(frames) {
      frames = frames || 60;
      var was = uniforms.uOccOn.value;
      var gl = renderer.getContext();
      function run(flag) {
        uniforms.uOccOn.value = flag;
        renderer.render(scene, camera);
        gl.finish();                       // drain the queue: WebGL is async
        var t0 = performance.now();
        for (var i = 0; i < frames; i++) { renderer.render(scene, camera); gl.finish(); }
        return (performance.now() - t0) / frames;
      }
      var on = run(1), off = run(0);
      uniforms.uOccOn.value = was;
      return { frames: frames, on_ms: +on.toFixed(3), off_ms: +off.toFixed(3),
               delta_ms: +(on - off).toFixed(3), active: uniforms.uOccCount.value };
    }

    /* test fast path: same positions, without the per-frame scene work */
    function epoch(jdTT) {
      TIME.jdTT = jdTT;
      TIME.jdUTC = jdTT - TT_MINUS_UTC;
      computeSystem(jdTT, null);
      return true;
    }

    return {
      MAX: MAX, uniforms: uniforms, list: LIST,
      coverageAt: coverageAt, groundPoint: groundPoint, projectWorld: projectWorld,
      update: update, bench: bench, latLonOf: latLonOf, axisPoint: axisPoint,
      epoch: epoch,
      patched: function () { return patched; },
      cpuMs: function () { return cpuMs; },
      active: function () {
        var out = [], i;
        for (var k in marks) if (marks[k]) out.push(k);
        return out;
      },
      setEnabled: function (on) { uniforms.uOccOn.value = on ? 1 : 0; SOLAR_OCC.update(); return !!on; },
      setDebug: function (on) { uniforms.uOccDbg.value = on ? 1 : 0; return !!on; }
    };
  })();

