  /* ============================================================
     5. BODIES
     ============================================================ */

  var UNIT_SPHERE = new THREE.SphereGeometry(1, 220, 110);

  /* Sun direction in view space for the night-side gate below. One uniform
     object shared by every material that needs it; written once per frame in
     placeBodies(). */
  var earthSunU = { value: new THREE.Vector3(1, 0, 0) };

  var earthMat = new THREE.MeshStandardMaterial({
    map: img(TEXDIR + '8k_earth_daymap.jpg', true),
    normalMap: img(TEX + 'earth_normal_map.png', false),
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughnessMap: img(TEX + 'earth_roughness_map.png', false),
    roughness: 1.0,           // ocean-glint carried by the roughness map
    metalness: 0.0,
    emissiveMap: img(TEXDIR + '8k_earth_nightmap.jpg', true),
    emissive: new THREE.Color(0xffd9a0),
    emissiveIntensity: 0.55
  });
  earthMat.color.setRGB(earthAlbedoScale, earthAlbedoScale, earthAlbedoScale);

  /* City lights are a NIGHT phenomenon. The emissive term was added flat, so
     the night map painted the day side too. Gate it by illumination: full
     below the terminator, zero above, with a ~0.05 soft step across it so the
     transition is a gradient instead of a seam. `normal` is the lit, normal-
     mapped view-space normal from <normal_fragment_maps>, which three has
     already computed by the time <emissivemap_fragment> runs. */
  earthMat.onBeforeCompile = function (shader) {
    shader.uniforms.uSunDir = earthSunU;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uSunDir;')
      .replace('#include <emissivemap_fragment>', [
        '#include <emissivemap_fragment>',
        '  float nlEm = dot(normalize(normal), uSunDir);',
        '  totalEmissiveRadiance *= 1.0 - smoothstep(-0.05, 0.05, nlEm);'
      ].join('\n'));
  };

  var earth = new THREE.Mesh(UNIT_SPHERE, earthMat);
  earth.scale.set(U(EARTH.equatorialRadius), U(EARTH.polarRadius), U(EARTH.equatorialRadius));
  scene.add(earth);

  // atmosphere: fresnel rim, modulated by the sun so the night limb is dark
  var glowMat = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(0x5fa8e8) },
      uSunDir: { value: new THREE.Vector3(1, 0, 0) }
    },
    vertexShader: [
      '#include <common>',
      '#include <logdepthbuf_pars_vertex>',
      'varying vec3 vN; varying vec3 vP;',
      'void main() {',
      '  vN = normalize(normalMatrix * normal);',
      '  vec4 mv = modelViewMatrix * vec4(position, 1.0);',
      '  vP = mv.xyz;',
      '  gl_Position = projectionMatrix * mv;',
      '  #include <logdepthbuf_vertex>',
      '}'
    ].join('\n'),
    fragmentShader: [
      '#include <common>',
      '#include <logdepthbuf_pars_fragment>',
      'uniform vec3 uColor; uniform vec3 uSunDir;',
      'varying vec3 vN; varying vec3 vP;',
      'void main() {',
      '  #include <logdepthbuf_fragment>',
      '  vec3 v = normalize(-vP);',
      '  float f = 1.0 - clamp(dot(v, normalize(vN)), 0.0, 1.0);',
      '  f = pow(f, 2.6);',
      '  float day = clamp(dot(normalize(vN), uSunDir), 0.0, 1.0);',
      '  float lit = smoothstep(0.0, 0.30, day);',
      '  gl_FragColor = vec4(uColor * f * 1.5 * lit, f * 0.9 * lit);',
      '}'
    ].join('\n'),
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
    side: THREE.FrontSide
  });
  var glow = new THREE.Mesh(UNIT_SPHERE, glowMat);
  glow.scale.setScalar(1.018);
  earth.add(glow);

  /* ---- limb atmospheres ----------------------------------------------------
     A second airless-looking shell per body that visibly HAS air. Same fresnel
     rim, sun modulation, additive blend and logdepth handling as glowMat — the
     fragment source below is glowMat's with the gain promoted to a uniform so
     per-body brightness stays data, not a code fork.

     The shell sits two scale heights H above the surface, H being the measured
     e-folding altitude (Venus 250 km, Mars 11 km, Titan 40 km): two e-foldings
     is the column a limb actually integrates, so "thick Venus, thin Mars" is
     the real ratio and not a taste setting. */
  var ATMO_SHELLS = [];
  var _atmoDir = new V3();
