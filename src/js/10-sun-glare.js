  function glareTexture(hard) {
    var S = 256, cv = document.createElement('canvas'), g;
    cv.width = S; cv.height = S;
    g = cv.getContext('2d');
    var grd = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    if (hard) {
      grd.addColorStop(0.00, 'rgba(255,255,255,0.95)');
      grd.addColorStop(0.25, 'rgba(255,248,235,0.55)');
      grd.addColorStop(0.55, 'rgba(255,232,190,0.16)');
      grd.addColorStop(0.80, 'rgba(255,220,170,0.05)');
      grd.addColorStop(1.00, 'rgba(255,215,160,0)');
    } else {
      grd.addColorStop(0.00, 'rgba(255,238,205,0.45)');
      grd.addColorStop(0.35, 'rgba(255,228,185,0.16)');
      grd.addColorStop(0.70, 'rgba(255,215,170,0.05)');
      grd.addColorStop(1.00, 'rgba(255,210,150,0)');
    }
    g.fillStyle = grd;
    g.fillRect(0, 0, S, S);
    var t = new THREE.CanvasTexture(cv);
    if ('colorSpace' in t && THREE.SRGBColorSpace) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }
  var sunGlare = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glareTexture(true), blending: THREE.AdditiveBlending,
    depthWrite: false, transparent: true, toneMapped: false
  }));
  sunGlare.scale.setScalar(U(SUN.radius) * 7);
  scene.add(sunGlare);
  var sunHalo = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glareTexture(false), blending: THREE.AdditiveBlending,
    depthWrite: false, transparent: true, toneMapped: false
  }));
  sunHalo.scale.setScalar(U(SUN.radius) * 24);
  scene.add(sunHalo);

