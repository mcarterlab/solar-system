  /* ============================================================
     3. RENDERER
     ============================================================ */

  var canvas = document.getElementById('scene');
  var renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas: canvas, antialias: true, logarithmicDepthBuffer: true,
      powerPreference: 'high-performance'
    });
  } catch (e) {
    var errEl = document.getElementById('err');
    errEl.style.display = 'grid';
    errEl.textContent = 'WebGL unavailable: ' + e.message;
    return;
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  if ('useLegacyLights' in renderer) renderer.useLegacyLights = false;
  else if ('physicallyCorrectLights' in renderer) renderer.physicallyCorrectLights = true;
  if ('outputColorSpace' in renderer && THREE.SRGBColorSpace) {
    renderer.outputColorSpace = THREE.SRGBColorSpace;
  } else if (THREE.sRGBEncoding !== undefined) {
    renderer.outputEncoding = THREE.sRGBEncoding;
  }

  var scene = new THREE.Scene();
  var FOV = 45;
  var camera = new THREE.PerspectiveCamera(FOV, 1, U(1), U(2e14));

