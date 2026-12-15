  var TEX = 'assets/textures/';
  var TEXV = 12;
  /* the first visit picks a set to fit the device: a phone or small tablet gets
     4k, 2k when the device reports little memory, a desktop gets 8k. An explicit
     ?tex= in the URL, or a set the visitor already chose, always wins. */
  function deviceTexset() {
    var w = window.innerWidth || 0;
    var mem = navigator.deviceMemory || 0;
    var mobile = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) ||
                 (('ontouchstart' in window) && w <= 1024);
    if (mobile) return (mem && mem <= 3) ? '2k' : '4k';
    return w < 900 ? '2k' : '8k';
  }
  // texture set: 2k / 4k / 8k (8k originals live at assets/textures/ root)
  var TEXSET = (function () {
    var q, s;
    try { q = (location.search.match(/[?&]tex=(2k|4k|8k)\b/) || [])[1]; } catch (e) {}
    if (q) { try { localStorage.setItem('earth.texset', q); } catch (e2) {} return q; }
    try { s = localStorage.getItem('earth.texset'); if (s === '2k' || s === '4k' || s === '8k') return s; } catch (e3) {}
    return deviceTexset();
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

