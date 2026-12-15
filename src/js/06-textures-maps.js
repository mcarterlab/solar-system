  var TEX = 'assets/textures/';
  var TEXV = 12;
  /* the first visit picks a set to fit the device: a phone or small tablet gets
     4k, 2k when the device reports little memory, a desktop gets 8k. An explicit
     ?tex= in the URL, or a set the visitor already chose, always wins - unless
     this copy of the page does not have that set. */
  function deviceTexset() {
    var w = window.innerWidth || 0;
    var mem = navigator.deviceMemory || 0;
    var mobile = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) ||
                 (('ontouchstart' in window) && w <= 1024);
    if (mobile) return (mem && mem <= 3) ? '2k' : '4k';
    return w < 900 ? '2k' : '8k';
  }
  /* 2k / 4k / 8k, biggest first (the 8k originals sit at the textures root) */
  var TEXSETS = ['8k', '4k', '2k'];
  var TEXSET_PROOF = '8k_earth_daymap.jpg';        // any map proves the set is there
  function texDirOf(k) { return k === '8k' ? TEX : TEX + k + '/'; }
  /* Does this copy actually have that set? The demo publishes no 8k (it is a
     release asset) and a clone may be missing any of them, so each candidate is
     probed once, before the first texture is requested: three HEADs of a map the
     browser answers from headers alone. A host that cannot be probed (file://,
     an opaque origin) is taken at its word, so local use keeps every option. */
  function texHave(k) {
    try {
      var x = new XMLHttpRequest();
      x.open('HEAD', texDirOf(k) + TEXSET_PROOF, false);
      x.send(null);
      if (x.status >= 200 && x.status < 300) return true;
      return x.status === 0;                       // status 0: cannot tell, assume present
    } catch (e) {
      return true;
    }
  }
  var TEXSET_HAVE = {};
  (function () {
    var any = false, i, k;
    for (i = 0; i < TEXSETS.length; i++) {
      k = TEXSETS[i];
      TEXSET_HAVE[k] = texHave(k);
      any = any || TEXSET_HAVE[k];
    }
    /* nothing probes true: this host cannot tell us, so offer everything rather
       than stranding the page on one set */
    if (!any) for (i = 0; i < TEXSETS.length; i++) TEXSET_HAVE[TEXSETS[i]] = true;
  })();
  /* the nearest set this copy has: smaller if it must be, larger only as a last
     resort, and the 4k middle ground if nothing is detectable at all */
  function texNearest(want) {
    var i = TEXSETS.indexOf(want), d;
    if (i < 0) i = 0;
    for (d = i; d < TEXSETS.length; d++) if (TEXSET_HAVE[TEXSETS[d]]) return TEXSETS[d];
    for (d = i - 1; d >= 0; d--) if (TEXSET_HAVE[TEXSETS[d]]) return TEXSETS[d];
    return '4k';
  }
  // texture set: 2k / 4k / 8k (8k originals live at assets/textures/ root)
  var TEXSET = (function () {
    var q, s;
    try { q = (location.search.match(/[?&]tex=(2k|4k|8k)\b/) || [])[1]; } catch (e) {}
    if (q) { q = texNearest(q); try { localStorage.setItem('earth.texset', q); } catch (e2) {} return q; }
    try { s = localStorage.getItem('earth.texset'); if (s) return texNearest(s); } catch (e3) {}
    return texNearest(deviceTexset());
  })();
  var TEXDIR = texDirOf(TEXSET);
  (function () {
    var el = document.getElementById('texSel');
    if (!el) return;
    /* a set this copy does not have is disabled and says so, so choosing it can
       never land the visitor on untextured planets */
    for (var i = 0; i < el.options.length; i++) {
      var o = el.options[i], k = o.value;
      if (TEXSET_HAVE[k]) continue;
      o.disabled = true;
      o.textContent = 'textures: ' + k.toUpperCase() + ' \u2014 not installed';
    }
    el.value = TEXSET;
    el.title = 'texture set (reloads)' +
      (TEXSET_HAVE['8k'] ? '' : ' \u00b7 8K maps are a release asset: python tools/fetch_textures.py');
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

