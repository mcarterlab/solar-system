  var TEX = 'assets/textures/';
  var TEXV = 12;
  // texture set: 2k / 4k / 8k (8k originals live at assets/textures/ root)
  var TEXSET = (function () {
    var q, s;
    try { q = (location.search.match(/[?&]tex=(2k|4k|8k)\b/) || [])[1]; } catch (e) {}
    if (q) { try { localStorage.setItem('earth.texset', q); } catch (e2) {} return q; }
    try { s = localStorage.getItem('earth.texset'); if (s === '2k' || s === '4k' || s === '8k') return s; } catch (e3) {}
    return '4k';
  })();
  var TEXDIR = TEXSET === '8k' ? TEX : TEX + TEXSET + '/';
  (function () {
    var el = document.getElementById('texSel');
    if (!el) return;
    el.value = TEXSET;
    el.addEventListener('change', function () { location.search = '?tex=' + this.value; });
  })();
  function img(path, srgb) {
    // version tag: browsers cache these images hard; bump TEXV when a map changes
    var t = texLoader.load(path + (path.indexOf('?') < 0 ? '?v=' + TEXV : ''));
    if (srgb && 'colorSpace' in t && THREE.SRGBColorSpace) t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = maxAniso;
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.ClampToEdgeWrapping;
    return t;
  }
  // mean linear luminance of each albedo map, measured offline; scale so the
  // rendered mean albedo matches the published bond albedo
  var earthAlbedoScale = 1.4732, moonAlbedoScale = 0.3539;
  var mercuryAlbedoScale = 0.3747, venusAlbedoScale = 1.3729;
  var marsAlbedoScale = 1.1128, jupiterAlbedoScale = 1.3651;
  var saturnAlbedoScale = 0.6201, uranusAlbedoScale = 0.5449, neptuneAlbedoScale = 2.8708;

