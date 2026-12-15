  function limbAtmosphere(host, radiusM, opt) {
    var mat = new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color(opt.color) },
        uSunDir: { value: new THREE.Vector3(1, 0, 0) },
        uGain: { value: opt.gain }
      },
      vertexShader: glowMat.vertexShader,
      fragmentShader: [
        '#include <common>',
        '#include <logdepthbuf_pars_fragment>',
        'uniform vec3 uColor; uniform vec3 uSunDir; uniform float uGain;',
        'varying vec3 vN; varying vec3 vP;',
        'void main() {',
        '  #include <logdepthbuf_fragment>',
        '  vec3 v = normalize(-vP);',
        '  float f = 1.0 - clamp(dot(v, normalize(vN)), 0.0, 1.0);',
        '  f = pow(f, 2.6);',
        '  float day = clamp(dot(normalize(vN), uSunDir), 0.0, 1.0);',
        '  float lit = smoothstep(0.0, 0.30, day);',
        '  gl_FragColor = vec4(uColor * f * uGain * lit, f * 0.9 * lit);',
        '}'
      ].join('\n'),
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false,
      side: THREE.FrontSide
    });
    var shell = new THREE.Mesh(UNIT_SPHERE, mat);
    shell.scale.setScalar(1 + 2 * opt.scaleHeightM / radiusM);
    host.add(shell);
    ATMO_SHELLS.push({ mat: mat, world: opt.world });
    return shell;
  }

  // cloud shell: white cloud map over transparent alpha so only cloud pixels show
  var cloudTex = img(TEXDIR + '8k_earth_clouds.jpg', true);
  var cloudMat = new THREE.MeshStandardMaterial({
    map: cloudTex,
    alphaMap: cloudTex,
    transparent: true,
    depthWrite: false,
    roughness: 1.0,
    metalness: 0.0,
    opacity: 0.95
  });
  var earthClouds = new THREE.Mesh(UNIT_SPHERE, cloudMat);
  earthClouds.scale.setScalar(1.006);
  earth.add(earthClouds);

  var moonMat = new THREE.MeshStandardMaterial({
    map: img(TEXDIR + '8k_moon.jpg', true),
    roughness: 1.0,
    metalness: 0.0
  });
  moonMat.color.setRGB(moonAlbedoScale, moonAlbedoScale, moonAlbedoScale);

  var moon = new THREE.Mesh(UNIT_SPHERE, moonMat);
  moon.scale.setScalar(U(MOON.meanRadius));
  scene.add(moon);

  var mercuryMat = new THREE.MeshStandardMaterial({
    map: img(TEXDIR + '8k_mercury.jpg', true),
    roughness: 0.95,
    metalness: 0.0
  });
  mercuryMat.color.setRGB(mercuryAlbedoScale, mercuryAlbedoScale, mercuryAlbedoScale);
  var mercury = new THREE.Mesh(UNIT_SPHERE, mercuryMat);
  mercury.scale.setScalar(U(MERCURY.meanRadius));
  scene.add(mercury);

  var venusMat = new THREE.MeshStandardMaterial({
    map: img(TEX + '2k_venus_atmosphere.jpg', true),
    roughness: 0.62,
    metalness: 0.0
  });
  venusMat.color.setRGB(venusAlbedoScale, venusAlbedoScale, venusAlbedoScale);
  var venus = new THREE.Mesh(UNIT_SPHERE, venusMat);
  venus.scale.setScalar(U(VENUS.meanRadius));
  scene.add(venus);
  /* 250 km scale height on a 6,052 km ball: the thickest limb of the three */
  limbAtmosphere(venus, VENUS.meanRadius, { scaleHeightM: 250e3, color: 0xf7e3b4, gain: 1.6, world: venusWorld });

  var marsMat = new THREE.MeshStandardMaterial({
    map: img(TEXDIR + '8k_mars.jpg', true),
    roughness: 0.92,
    metalness: 0.0
  });
  marsMat.color.setRGB(marsAlbedoScale, marsAlbedoScale, marsAlbedoScale);
  var mars = new THREE.Mesh(UNIT_SPHERE, marsMat);
  mars.scale.set(U(MARS.equatorialRadius), U(MARS.polarRadius), U(MARS.equatorialRadius));
  scene.add(mars);
  /* 11 km scale height: thin, cold-CO2 limb, blue-grey against the dust below */
  limbAtmosphere(mars, MARS.meanRadius, { scaleHeightM: 11e3, color: 0xa8c0d8, gain: 0.9, world: marsWorld });

  var jupiterMat = new THREE.MeshStandardMaterial({
    map: img(TEXDIR + '8k_jupiter.jpg', true),
    roughness: 0.88,
    metalness: 0.0
  });
  jupiterMat.color.setRGB(jupiterAlbedoScale, jupiterAlbedoScale, jupiterAlbedoScale);
  var jupiter = new THREE.Mesh(UNIT_SPHERE, jupiterMat);
  jupiter.scale.set(U(JUPITER.equatorialRadius), U(JUPITER.polarRadius), U(JUPITER.equatorialRadius));
  scene.add(jupiter);

  var saturnMat = new THREE.MeshStandardMaterial({
    map: img(TEXDIR + '8k_saturn.jpg', true),
    roughness: 0.86,
    metalness: 0.0
  });
  saturnMat.color.setRGB(saturnAlbedoScale, saturnAlbedoScale, saturnAlbedoScale);
  var saturn = new THREE.Mesh(UNIT_SPHERE, saturnMat);
  saturn.scale.set(U(SATURN.equatorialRadius), U(SATURN.polarRadius), U(SATURN.equatorialRadius));
  scene.add(saturn);

  // ---- Saturn's rings: annular mesh with a radial UV so the strip texture maps
  //      correctly around the planet; parented to the globe so it inherits the IAU pole ----
  var RING = null;   // { mesh, geo, col, r, ca, sa, sun } for the planet-shadow pass
