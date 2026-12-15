/* Slate — real sky for space-earth.
 *
 * Renders the actual J2000 star catalogue as a camera-centred sphere of points.
 * Data: assets/stars/hyg_v41_starfield.js (HYG v4.1, 108,071 stars to mag 10).
 *
 * Frame: the scene's world is ecliptic J2000, +Y = north ecliptic,
 * +X = vernal equinox, so a star at (lon, lat) sits at
 *     (cos lat cos lon, sin lat, -cos lat sin lon).
 *
 * The sphere is re-centred on the camera every frame (see placeBodies), so
 * there is no parallax — correct for a sphere at infinity, and it keeps the
 * vertices within float32 range. It draws in the opaque pass at renderOrder
 * -10 with no depth writes, so planets painted afterwards cover it.
 */
(function () {
  var b64 = window.SLATE_STARFIELD ? window.SLATE_STARFIELD.data : '';

  function decode(s) {
    var bin = window.atob(s), n = bin.length, out = new Uint8Array(n);
    for (var i = 0; i < n; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  var MAG_LIMIT = 7.0;   // naked-eye-ish sky; the full 108k catalogue is 20x that
                         // density and reads as "white pixels all over"
  function build(THREE, radius, pixelRatio) {
    var raw = decode(b64), n = raw.length >> 3;
    var pos = new Float32Array(n * 3);
    var mag = new Float32Array(n);
    var tint = new Float32Array(n * 3);
    var TAU = Math.PI * 2, k = 0;
    for (var i = 0; i < n; i++) {
      var o = i << 3;
      var m = -2 + raw[o + 4] * (12 / 255);
      if (m > MAG_LIMIT) continue;
      var lon = ((raw[o] | (raw[o + 1] << 8)) / 65535) * TAU;
      var lat = ((raw[o + 2] | (raw[o + 3] << 8)) / 65535 - 0.5) * Math.PI;
      var cl = Math.cos(lat);
      pos[k * 3] = radius * cl * Math.cos(lon);
      pos[k * 3 + 1] = radius * Math.sin(lat);
      pos[k * 3 + 2] = -radius * cl * Math.sin(lon);
      mag[k] = m;
      tint[k * 3] = raw[o + 5] / 255;
      tint[k * 3 + 1] = raw[o + 6] / 255;
      tint[k * 3 + 2] = raw[o + 7] / 255;
      k++;
    }
    pos = pos.subarray(0, k * 3); mag = mag.subarray(0, k); tint = tint.subarray(0, k * 3);
    n = k;

    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aMag', new THREE.BufferAttribute(mag, 1));
    geo.setAttribute('aTint', new THREE.BufferAttribute(tint, 3));
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), radius);

    var mat = new THREE.ShaderMaterial({
      uniforms: { uPixelRatio: { value: pixelRatio || Math.min(window.devicePixelRatio || 1, 2) } },
      vertexShader: [
        'attribute float aMag;',
        'attribute vec3 aTint;',
        'uniform float uPixelRatio;',
        'varying vec3 vColor;',
        'void main() {',
        '  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);',
        // point size tracks magnitude: naked-eye stars are real discs, the
        // faint catalogue stars are widened slightly so the Milky Way band
        // reads as the diffuse glow it is rather than disconnected speckle
        '  float size = 1.30 + 0.55 * (5.5 - aMag);',
        '  if (aMag > 6.5) size = 2.1;',
        '  gl_PointSize = clamp(size, 1.4, 4.0) * uPixelRatio;',
        // brightness: flux law 10^(-0.4 m), compressed by 5.2 so that
        // mag 6.5 (naked-eye limit) sits at ~0.32 and the mag 9-10 catalogue
        // stars stay above the black floor next to Sirius at -1.46
        '  float inten = min(pow(10.0, -0.4 * aMag / 5.2), 1.0);',
        '  if (aMag > 6.5) inten *= 0.90;',
        '  vColor = aTint * inten;',
        '}'
      ].join('\n'),
      fragmentShader: [
        'varying vec3 vColor;',
        'void main() {',
        '  vec2 d = gl_PointCoord - vec2(0.5);',
        '  float r = length(d) * 2.0;',            // 0 at centre, 1 at the sprite edge
        '  if (r > 1.0) discard;',
        // a compact core with a steep edge, plus a faint halo: a Gaussian
        // profile alone smears every star into a 3-4 px smudge
        '  float core = 1.0 - smoothstep(0.30, 0.62, r);',
        '  float halo = 0.10 * (1.0 - r) * (1.0 - r);',
        '  gl_FragColor = vec4(vColor * (core + halo), 1.0);',
        '}'
      ].join('\n'),
      depthTest: false,
      depthWrite: false,
      // additive so a sprite's faint edge adds light instead of painting a
      // near-black pixel over the Milky Way haze; must NOT be transparent:true
      // or the points join the transparent queue and draw over the planets
      transparent: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false
    });

    var points = new THREE.Points(geo, mat);
    points.renderOrder = -10;
    points.frustumCulled = false;
    points.name = 'starfield-hyg-v41';
    points.userData.starCount = n;
    points.userData.catalog = (window.SLATE_STARFIELD || {}).catalog || 'HYG v4.1';
    instance = points;
    return points;
  }

  /* Diffuse sky: the real surface brightness of the Milky Way and the faint
   * star haze, from NASA's Deep Star Maps 2020, reprojected to ecliptic J2000
   * by tools/build_milkyway_hi.py.
   *
   * NOTE: this equirectangular layer has a pole singularity - near the ecliptic
   * pole every texel becomes a radial sliver and the whole sky reads as a
   * star-burst. It is currently NOT added to the scene (index.html) until it is
   * rebuilt as a cube map. */
  function buildSky(THREE, radius, url, anisotropy) {
    var tex = new THREE.TextureLoader().load(url || 'assets/sky/milkyway_ecliptic.png');
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.generateMipmaps = true;
    tex.anisotropy = anisotropy || 1;
    var geo = new THREE.SphereGeometry(radius, 64, 32);
    var mat = new THREE.ShaderMaterial({
      uniforms: { map: { value: tex } },
      vertexShader: [
        'varying vec3 vDir;',
        'void main() {',
        '  vDir = normalize(position);',
        '  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);',
        '}'
      ].join('\n'),
      fragmentShader: [
        'uniform sampler2D map;',
        'varying vec3 vDir;',
        'void main() {',
        '  vec3 d = normalize(vDir);',
        '  float lon = atan(-d.z, d.x);',
        '  float u = lon * 0.15915494;',      // 1 / (2 pi)
        '  u = u - floor(u);',
        '  float v = asin(clamp(d.y, -1.0, 1.0)) * 0.31830989 + 0.5;',   // 1 / pi
        '  gl_FragColor = vec4(texture2D(map, vec2(u, v)).rgb, 1.0);',
        '}'
      ].join('\n'),
      depthTest: false,
      depthWrite: false,
      transparent: false,
      side: THREE.BackSide,      // we sit inside the sky sphere
      toneMapped: false
    });
    var mesh = new THREE.Mesh(geo, mat);
    mesh.renderOrder = -20;
    mesh.frustumCulled = false;
    mesh.name = 'sky-milkyway-nasa2020';
    return mesh;
  }

  var instance = null;

  window.SlateStarfield = {
    build: build,
    buildSky: buildSky,
    count: window.SLATE_STARFIELD ? window.SLATE_STARFIELD.count : 0,
    catalog: window.SLATE_STARFIELD ? window.SLATE_STARFIELD.catalog : null,
    get instance() { return instance; }
  };
})();
