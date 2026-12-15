  /* ============================================================
     10b. FOCUS, LABELS, PICKING
     ============================================================ */

  var labelEls = [].slice.call(document.querySelectorAll('.lbl'));
  var hoveredLabel = null;                     // label currently under the pointer
  var elDistKey = document.getElementById('lv-dist-k');
  var elAltKey = document.getElementById('lv-alt-l');
  var raycaster = new THREE.Raycaster();
  var ndc = new THREE.Vector2();

  function syncBodyList() {
    var rows = document.querySelectorAll('.brow');
    for (var i = 0; i < rows.length; i++) {
      rows[i].classList.toggle('on', rows[i].getAttribute('data-body') === focusName);
    }
    var infos = document.querySelectorAll('#hud .bodyinfo');
    for (var j = 0; j < infos.length; j++) {
      infos[j].classList.toggle('on', infos[j].getAttribute('data-body') === focusName);
    }
  }

  // the list shows every planet, plus the moons of the planet in view only
  function moonRowFor(key) {
    var data = null;
    for (var i = 0; i < MOONS.length; i++) if (MOONS[i].key === key) data = MOONS[i];
    var row = document.createElement('button');
    row.className = 'brow moon';
    row.setAttribute('data-body', key);
    var rr = data.radius >= 10000 ? Math.round(data.radius / 1000).toLocaleString('en-US')
      : (data.radius / 1000).toFixed(1);
    row.innerHTML = '<span class="dot"></span><span class="nm">' + data.name +
      '</span><span class="rr">' + rr + ' km</span>';
    return row;
  }

  function renderBodyList() {
    var host = document.getElementById('bodies');
    var stale = host.querySelectorAll('.brow.moon');
    for (var i = 0; i < stale.length; i++) host.removeChild(stale[i]);
    var b = BODY_REG[focusName];
    var planet = b && (b.parent || focusName);
    if (!planet || planet === 'sun') return;
    var anchor = host.querySelector('.brow[data-body="' + planet + '"]');
    if (!anchor) return;
    for (var j = 0; j < MOONS.length; j++) {
      if (MOONS[j].parent !== planet) continue;
      var row = moonRowFor(MOONS[j].key);
      anchor.parentNode.insertBefore(row, anchor.nextSibling);
      anchor = row;
    }
  }

  // centring on a body = orbiting it instead of the Earth
