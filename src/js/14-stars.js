  /* ============================================================
     7. STARS — the real J2000 sky (HYG v4.1, 108,071 stars to
     mag 10), camera-centred so there is no parallax. The data and
     shader live in assets/stars/starfield.js; the sphere is moved
     onto the camera in placeBodies(), which is what makes it
     behave as if it were at infinity.
     ============================================================ */

  // Diffuse Milky Way layer is built but NOT added: the equirect version turns
  // into a radial star-burst near the ecliptic pole (see starfield.js). Stars
  // alone carry the sky until it is rebuilt as a cube map.
  var sky = SlateStarfield.buildSky(THREE, 3.9,
    'assets/sky/milkyway_ecliptic.png?v=8',
    renderer.capabilities.getMaxAnisotropy());

  var stars = SlateStarfield.build(THREE, 4.0, renderer.getPixelRatio());
  scene.add(stars);

