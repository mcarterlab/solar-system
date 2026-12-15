  /* ============================================================
     12b. SETTINGS MODAL (gear): options + legend, one dialog
     =========================================================== */
  (function creditsPanel() {
    /* The © icon in the dock row opens the attribution card: same centred shell
       as the settings and about modals, closed by the icon, the ×, a click on
       the backdrop or Escape. Nothing here loads anything - text only. */
    var card = document.getElementById('credits');
    var btn = document.getElementById('creditsBtn');
    var close = document.getElementById('creditsX');
    if (!card || !btn) return;
    var set = function (open) {
      card.classList.toggle('on', open);
      card.setAttribute('aria-hidden', open ? 'false' : 'true');
      btn.classList.toggle('on', open);
      btn.setAttribute('aria-pressed', open ? 'true' : 'false');
    };
    btn.addEventListener('click', function () {
      set(!card.classList.contains('on'));
    });
    if (close) close.addEventListener('click', function () { set(false); });
    card.addEventListener('click', function (e) { if (e.target === card) set(false); });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && card.classList.contains('on')) set(false);
    });
    set(false);
  })();

  (function aboutPanel() {
    /* About: the icon in the dock row opens a card built like the legend, and
       carries the one line that used to sit under the title - the scale this
       whole page is drawn on. */
    var card = document.getElementById('about');
    var btn = document.getElementById('aboutBtn');
    var close = document.getElementById('aclose');
    if (!card || !btn) return;
    var set = function (open) {
      card.classList.toggle('on', open);
      card.setAttribute('aria-hidden', open ? 'false' : 'true');
      btn.classList.toggle('on', open);
      btn.setAttribute('aria-pressed', open ? 'true' : 'false');
    };
    btn.addEventListener('click', function () {
      set(!card.classList.contains('on'));
    });
    if (close) close.addEventListener('click', function () { set(false); });
    card.addEventListener('click', function (e) { if (e.target === card) set(false); });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && card.classList.contains('on')) set(false);
    });
    set(false);
  })();

  (function hudFolds() {
    /* Both readouts under the title fold away and leave their heading behind:
       the figures (radius, tilt, ephemeris residual) on the title's caret, the
       live table on its own heading. Both start folded; each remembers the
       visitor's choice once it is touched. */
    var body = document.body;
    function bind(btn, cls, key) {
      if (!btn) return;
      var stored = null;
      try { stored = localStorage.getItem(key); } catch (e) {}
      var apply = function (off) {
        body.classList.toggle(cls, off);
        btn.setAttribute('aria-expanded', off ? 'false' : 'true');
        try { localStorage.setItem(key, off ? '1' : '0'); } catch (e) {}
      };
      apply(stored === null ? true : stored === '1');
      btn.addEventListener('click', function () {
        apply(!body.classList.contains(cls));
      });
    }
    bind(document.getElementById('figBtn'), 'hud-fig-off', 'earth.hudFigOff');
    bind(document.getElementById('liveBtn'), 'hud-live-off', 'earth.hudLiveOff');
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
    var expPaint = function () {
      if (!expBtn) return;
      expBtn.className = exposureMode === 1 ? 'true' : (exposureMode === 2 ? 'eye' : '');
      expBtn.querySelector('.v').textContent = EXPOSURE_NAMES[exposureMode];
    };
    expPaint();   // the panel shows the mode actually in force, not a guess
    if (expBtn) expBtn.addEventListener('click', function () {
      setExposureMode(exposureMode + 1);
      expPaint();
      updateHUD();
    });
    var hideBtn = document.getElementById('hideUiBtn');
    if (hideBtn) hideBtn.addEventListener('click', function () {
      var on = document.body.classList.toggle('ui-hidden');
      /* hiding the interface lowers the sheet too, so nothing is left raised
         behind the reveal when it comes back */
      if (on) {
        document.body.classList.remove('sheet-open');
        var si = document.getElementById('sheetIconBtn');
        if (si) { si.classList.remove('on'); si.setAttribute('aria-pressed', 'false'); }
        var rc = document.getElementById('rcHandle');
        if (rc) rc.setAttribute('aria-expanded', 'false');
      }
      hideBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
      hideBtn.title = on ? 'Show interface' : 'Hide interface';
    });
    // mobile: the bodies/belt column is a bottom sheet; the handle raises it,
    // a pick lowers it. On desktop the handle is display:none and inert.
    var rcHandle = document.getElementById('rcHandle');
    var rightcol = document.getElementById('rightcol');
    var sheetIcon = document.getElementById('sheetIconBtn');
    if ((rcHandle || sheetIcon) && rightcol) {
      var sheetOpen = function () { return document.body.classList.contains('sheet-open'); };
      var setSheet = function (open) {
        document.body.classList.toggle('sheet-open', open);
        if (rcHandle) {
          rcHandle.setAttribute('aria-expanded', open ? 'true' : 'false');
          rcHandle.setAttribute('aria-label', open ? 'Close bodies and belt list' : 'Toggle bodies and belt list');
        }
        if (sheetIcon) {
          sheetIcon.classList.toggle('on', open);
          sheetIcon.setAttribute('aria-pressed', open ? 'true' : 'false');
        }
      };
      if (rcHandle) {
        rcHandle.addEventListener('click', function () { setSheet(!sheetOpen()); });
        rcHandle.addEventListener('keydown', function (e) {
          if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setSheet(!sheetOpen()); }
        });
      }
      if (sheetIcon) sheetIcon.addEventListener('click', function () {
        setSheet(!sheetOpen());
      });
      rightcol.addEventListener('click', function (e) {
        var t = e.target.closest ? e.target.closest('.brow') : null;
        if (t) setSheet(false);  // a pick is done; give the view back
      });
    }
    // mobile: the data readout folds behind its dock icon; the clock is shown by its dock icon.
    var hudHandle = document.getElementById('hudHandle');
    var hudIcon = document.getElementById('dataIconBtn');
    var clockIcon = document.getElementById('clockIconBtn');
    var hudOpen = function () { return !document.body.classList.contains('hud-collapsed'); };
    var setHud = function (open) {
      document.body.classList.toggle('hud-collapsed', !open);
      if (hudHandle) {
        hudHandle.classList.toggle('on', open);
        hudHandle.setAttribute('aria-expanded', open ? 'true' : 'false');
      }
      if (hudIcon) {
        hudIcon.classList.toggle('on', open);
        hudIcon.setAttribute('aria-pressed', open ? 'true' : 'false');
      }
    };
    if (hudHandle) hudHandle.addEventListener('click', function () { setHud(!hudOpen()); });
    if (hudIcon) hudIcon.addEventListener('click', function () { setHud(!hudOpen()); });
    if (clockIcon) clockIcon.addEventListener('click', function () {
      var on = document.body.classList.toggle('clock-shown');
      clockIcon.classList.toggle('on', on);
      clockIcon.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    if (window.matchMedia('(max-width:720px)').matches) {
      // start folded so the 3D view is clean; tap the icon to bring the readout back
      setHud(false);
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

