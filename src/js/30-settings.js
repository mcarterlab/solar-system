  /* ============================================================
     12b. SETTINGS MODAL (gear): options + legend, one dialog
     =========================================================== */
  (function creditsBlock() {
    /* The block ships open: CC BY 4.0 asks for attribution a visitor can see,
       and until now this page carried none. Dismissal is remembered; the © chip
       it leaves in its place reopens it, so the notice never becomes
       unreachable. Nothing here loads anything - the block is text only. */
    var body = document.body;
    var x = document.getElementById('creditsX');
    var chip = document.getElementById('creditsChip');
    var set = function (off) {
      body.classList.toggle('credits-off', off);
      try { localStorage.setItem('earth.creditsOff', off ? '1' : '0'); } catch (e) {}
    };
    try { if (localStorage.getItem('earth.creditsOff') === '1') body.classList.add('credits-off'); } catch (e) {}
    if (x) x.addEventListener('click', function () { set(true); });
    if (chip) chip.addEventListener('click', function () { set(false); });
  })();

  var settingsAPI = (function () {
    var modal = document.getElementById('modal');
    var btn = document.getElementById('mclose');
    if (!modal) return { open: function () {}, close: function () {}, isOpen: function () { return false; } };
    function set(open) {
      modal.classList.toggle('on', open);
      modal.setAttribute('aria-hidden', open ? 'false' : 'true');
    }
    var gear = document.getElementById('gearBtn');
    if (gear) gear.addEventListener('click', function () { set(true); });
    var expBtn = document.getElementById('expBtn');
    if (expBtn) expBtn.addEventListener('click', function () {
      var name = setExposureMode(exposureMode + 1);
      expBtn.className = exposureMode === 1 ? 'true' : (exposureMode === 2 ? 'eye' : '');
      expBtn.querySelector('.v').textContent = name;
      updateHUD();
    });
    var hideBtn = document.getElementById('hideUiBtn');
    if (hideBtn) hideBtn.addEventListener('click', function () {
      var on = document.body.classList.toggle('ui-hidden');
      hideBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
      hideBtn.title = on ? 'Show interface' : 'Hide interface';
    });
    // mobile: the bodies/belt column is a bottom sheet; the handle raises it,
    // a pick lowers it. On desktop the handle is display:none and inert.
    var rcHandle = document.getElementById('rcHandle');
    var rightcol = document.getElementById('rightcol');
    if (rcHandle && rightcol) {
      var sheetOpen = function () { return document.body.classList.contains('sheet-open'); };
      var setSheet = function (open) {
        document.body.classList.toggle('sheet-open', open);
        rcHandle.setAttribute('aria-expanded', open ? 'true' : 'false');
        rcHandle.setAttribute('aria-label', open ? 'Close bodies and belt list' : 'Toggle bodies and belt list');
      };
      rcHandle.addEventListener('click', function () { setSheet(!sheetOpen()); });
      rcHandle.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setSheet(!sheetOpen()); }
      });
      rightcol.addEventListener('click', function (e) {
        var t = e.target.closest ? e.target.closest('.brow') : null;
        if (t) setSheet(false);  // a pick is done; give the view back
      });
    }
    // mobile: the data readout folds behind its icon; the clock is shown by its dock icon.
    var hudHandle = document.getElementById('hudHandle');
    var clockIcon = document.getElementById('clockIconBtn');
    var setHud = function (collapsed) {
      document.body.classList.toggle('hud-collapsed', collapsed);
      if (hudHandle) {
        hudHandle.classList.toggle('on', !collapsed);
        hudHandle.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
      }
    };
    if (hudHandle) hudHandle.addEventListener('click', function () {
      setHud(!document.body.classList.contains('hud-collapsed'));
    });
    if (clockIcon) clockIcon.addEventListener('click', function () {
      var on = document.body.classList.toggle('clock-shown');
      clockIcon.classList.toggle('on', on);
      clockIcon.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    if (window.matchMedia('(max-width:720px)').matches) {
      // start folded so the 3D view is clean; tap the icon to bring the readout back
      setHud(true);
    }
    if (btn) btn.addEventListener('click', function () { set(false); });
    modal.addEventListener('click', function (e) { if (e.target === modal) set(false); });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') set(false);
    });
    var tabs = [].slice.call(modal.querySelectorAll('.tab'));
    var panes = [].slice.call(modal.querySelectorAll('.pane'));
    tabs.forEach(function (t) {
      t.addEventListener('click', function () {
        var name = t.getAttribute('data-tab');
        tabs.forEach(function (x) { x.classList.toggle('on', x === t); });
        panes.forEach(function (p) {
          p.classList.toggle('on', p.getAttribute('data-pane') === name);
        });
      });
    });
    return {
      uiHidden: function () { return document.body.classList.contains('ui-hidden'); },
      open: function () { set(true); return true; },
      close: function () { set(false); return true; },
      isOpen: function () { return modal.classList.contains('on'); },
      tab: function (name) {
        var t = modal.querySelector('.tab[data-tab="' + name + '"]');
        if (t) t.click();
        return name;
      }
    };
  })();

