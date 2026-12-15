  function scaleSunGlare() {
    var d = Math.max(sunMesh.position.length(), 1);
    var angD = 2 * Math.asin(Math.min(1, SUN.radius / d));   // disc angular diameter
    var hard = Math.min(angD * 5, 50 * D2R);
    var soft = Math.min(angD * 18, 80 * D2R);
    sunGlare.scale.setScalar(2 * d * Math.tan(hard / 2));
    sunHalo.scale.setScalar(2 * d * Math.tan(soft / 2));
  }

  /* ============================================================
     WEATHER: NASA daily imagery, boot-gated, honest state
     ============================================================ */
  var CF_PALETTE = [0x660077,0x660177,0x660277,0x660377,0x660477,0x660577,0xb70f8d,0xb7108d,0xb7118d,0xb7128d,0xb7138d,0xb7148d,0x000064,0x000164,0x000264,0x000364,0x000464,0x000564,0x000664,0x0000aa,0x0001aa,0x0002aa,0x0003aa,0x0004aa,0x0005aa,0x0000ff,0x0001ff,0x0002ff,0x0003ff,0x0004ff,0x0005ff,0x0088ee,0x0188ee,0x0288ee,0x0388ee,0x0488ee,0x0588ee,0x0688ee,0x005000,0x015000,0x025000,0x035000,0x045000,0x055000,0x008800,0x018800,0x028800,0x038800,0x048800,0x058800,0x00dc00,0x01dc00,0x02dc00,0x03dc00,0x04dc00,0x05dc00,0x06dc00,0xffff00,0xffff01,0xffff02,0xffff03,0xffff04,0xffff05,0xf0be40,0xf0be41,0xf0be42,0xf0be43,0xf0be44,0xf0be45,0xbb8800,0xbb8801,0xbb8802,0xbb8803,0xbb8804,0xbb8805,0xbb8806,0x7a5a03,0x7a5a04,0x7a5a05,0x7a5a06,0x7a5a07,0x7a5a08,0x6e0000,0x6e0001,0x6e0002,0x6e0003,0x6e0004,0x6e0005,0xaa0000,0xaa0001,0xaa0002,0xaa0003,0xaa0004,0xaa0005,0xaa0006,0xff0000,0xff0001,0xff0002,0xff0003,0xff0004,0xff0005];

  var WX = {
    archive: {},
    dates: [],
    newest: null,
    newestSource: '',
    state: 'NO RECORD',
    shown: null,
    tex: null,
    staticTex: cloudTex,
    building: false,
    pending: null,
    swapping: null,
    lastSwap: 0,
    lastBuild: 0,
    holding: false,
    probing: false,
    lutMap: null,
    msg: '',

    init: function (manifest) {
      var rows = (manifest && manifest.frames) || {};
      for (var d in rows) {
        var r = rows[d];
        if (r && /(KB|cached)/.test(String(r.tc)) && /(KB|cached)/.test(String(r.cf))) {
          this.archive[d] = 1;
          this.dates.push(d);
        }
      }
      this.dates.sort();
      if (this.dates.length) this.newest = this.dates[this.dates.length - 1];
      this.newestSource = 'archive';
      BOOT.step('weather', 1, 'weather archive: ' + this.dates.length + ' days');
      BOOT.markReady('weather');
      this.apply(TIME.simMs);
    },

    fail: function () {
      BOOT.step('weather', 1, 'weather archive unavailable');
      BOOT.markReady('weather');
      this.apply(TIME.simMs);
    },

    current: function (simMs) {
      if (!this.newest) return { state: 'NO RECORD', date: null };
      if (!isFinite(simMs)) simMs = Date.now();
      var nMs = Date.parse(this.newest + 'T00:00:00Z');
      var iso = new Date(simMs).toISOString().slice(0, 10);
      var back = new Date(simMs);
      back.setUTCFullYear(back.getUTCFullYear() - 1);
      var backIso = back.toISOString().slice(0, 10);
      if (simMs > nMs + 86400000) {
        return { state: 'FUTURE', date: this.archive[backIso] ? backIso : null, sim: iso };
      }
      if (simMs >= nMs - 86400000) {
        return { state: 'LIVE', date: this.archive[this.newest] ? this.newest : null, newest: this.newest };
      }
      if (this.archive[iso]) return { state: 'REPLAY', date: iso };
      return { state: 'NO RECORD', date: null };
    },

    updateLine: function (st) {
      var el = document.getElementById('wxline');
      if (!el) return;
      var s;
      if (st.state === 'LIVE-GEO') {
        var t = st.utc ? st.utc.slice(11, 16) : '?';
        var n = st.meta && st.meta.sources ? st.meta.sources.length : 0;
        s = 'weather LIVE \u00b7 ' + t + ' UTC \u00b7 ' + n + ' geostationary';
        // live.json carries the build that produced the frame: a commercial
        // build drops the EUMETSAT source, and the readout has to say so
        if (st.meta && st.meta.build === 'commercial') s += ' \u00b7 commercial build, NASA GIBS only';
      } else if (st.state === 'EXT') {
        s = 'weather ' + (st.today ? 'LIVE' : 'LATEST') + ' \u00b7 ' + (st.date || '?') +
            ' \u00b7 NASA daily composite';
      } else if (st.state === 'LIVE') {
        s = 'weather LIVE \u00b7 ' + (st.date || st.newest || '?');
        if (!st.date) s += ' \u00b7 frame not archived';
      } else if (st.state === 'REPLAY') {
        s = 'weather REPLAY \u00b7 ' + st.date;
      } else if (st.state === 'FUTURE') {
        s = st.date ? 'weather FUTURE \u00b7 showing ' + st.date + ' for ' + st.sim
                    : 'weather FUTURE \u00b7 no frame for ' + (st.sim || '?');
      } else {
        s = 'weather NO RECORD \u00b7 static texture';
      }
      if (this.holding && st.state !== 'LIVE-GEO') s += ' \u00b7 clouds held (fast-forward)';
      if (s !== this.msg) { el.textContent = s; this.msg = s; }
    },

    lut: function () {
      if (this.lutMap) return this.lutMap;
      var m = {}, i;
      for (i = 0; i < CF_PALETTE.length; i++) {
        m[CF_PALETTE[i]] = Math.round(255 * i / (CF_PALETTE.length - 1));
      }
      this.lutMap = m;
      return m;
    },

    makeTexture: function (date, lowRes) {
      var self = this;
      var urls = [
        'assets/weather/' + date + '.jpg',
        'assets/weather/_frac/' + date + '.png',
        'assets/weather/_frac/' + date + '-aqua.png'
      ];
      return Promise.all(urls.map(function (u) {
        return fetch(u).then(function (r) { return r.ok ? r.blob() : null; }).catch(function () { return null; });
      })).then(function (blobs) {
        if (!blobs[0]) throw new Error('no true-colour frame for ' + date);
        return Promise.all(blobs.map(function (b) {
          return b ? createImageBitmap(b) : Promise.resolve(null);
        }));
      }).then(function (bmp) {
        var tc = bmp[0];
        var mask = self.cloudMask(bmp.slice(1), lowRes ? 512 : 1024, lowRes ? 256 : 512);
        // the cloud colour is the true-colour mosaic itself: real cloud texture
        // and shading, not a flat white sheet over the ocean
        var W = mask.W, H = mask.H, i;
        var cv = document.createElement('canvas');
        cv.width = W; cv.height = H;
        var g = cv.getContext('2d', { willReadFrequently: true });
        g.imageSmoothingEnabled = true;
        g.imageSmoothingQuality = 'high';
        g.filter = 'blur(0.8px)';
        g.drawImage(tc, 0, 0, W, H);
        g.filter = 'none';
        var im = g.getImageData(0, 0, W, H), d = im.data;
        for (i = 0; i < mask.alpha.length; i++) d[i * 4 + 3] = mask.alpha[i];
        // stitch the antimeridian: the composite's first and last columns are the
        // same meridian (lon +/-180) but come from different orbits, so they meet
        // with a hard brightness/opacity step that shows as a vertical seam down
        // the globe. Cross-fade a narrow band across the wrap so it is seamless.
        (function () {
          var K = Math.min(14, W >> 3), y, i2, ch, row, aL, aR, t, dl, dr;
          for (y = 0; y < H; y++) {
            row = y * W * 4;
            for (i2 = 0; i2 < K; i2++) {
              t = (i2 + 0.5) / K;            // ~0 at the seam edge, -> 1 inward
              aL = row + i2 * 4;
              aR = row + (W - 1 - i2) * 4;   // matching texel from the far edge
              for (ch = 0; ch < 4; ch++) {
                dl = d[aL + ch]; dr = d[aR + ch];
                d[aL + ch] = Math.round(dl * t + dr * (1 - t));
              }
            }
          }
        })();
        g.putImageData(im, 0, 0);
        var tex = new THREE.CanvasTexture(cv);
        if ('colorSpace' in tex && THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = maxAniso;
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.ClampToEdgeWrapping;
        tex.needsUpdate = true;
        return tex;
      });
    },

    // Terra + Aqua daily cloud fraction -> one alpha map. Each satellite's
    // daily composite is missing ~4% in near-vertical swath strips; the two gap
    // sets sit in different places, so max() over the pair closes almost all of
    // them. Short residual gaps are bridged along the row; wide ones (polar
    // night) stay transparent.
    cloudMask: function (bitmaps, SW, SH) {
      var lut = this.lut();
      var n = SW * SH;
      var best = new Uint8Array(n);
      var have = new Uint8Array(n);
      var i, x, y, m;

      for (m = 0; m < bitmaps.length; m++) {
        var bmp = bitmaps[m];
        if (!bmp) continue;
        var c = document.createElement('canvas');
        c.width = SW; c.height = SH;
        var g = c.getContext('2d', { willReadFrequently: true });
        g.drawImage(bmp, 0, 0, SW, SH);
        var d = g.getImageData(0, 0, SW, SH).data;
        for (i = 0; i < n; i++) {
          var j = i * 4;
          if (d[j + 3] === 0) continue;
          var a = lut[(d[j] << 16) | (d[j + 1] << 8) | d[j + 2]];
          if (a === undefined) continue;
          have[i] = 1;
          if (a > best[i]) best[i] = a;
        }
      }

      // bridge short gaps along each row (the row wraps in longitude)
      var MAXGAP = 32;
      var filled = new Uint8Array(n);
      for (y = 0; y < SH; y++) {
        var base = y * SW, any = 0;
        for (x = 0; x < SW; x++) if (have[base + x]) { any = 1; break; }
        if (!any) continue;
        for (x = 0; x < SW; x++) {
          if (have[base + x]) { filled[base + x] = best[base + x]; continue; }
          var dl = 0, dr = 0, xl = x, xr = x, vL = -1, vR = -1;
          while (dl < MAXGAP) {
            xl = (xl + SW - 1) % SW; dl++;
            if (have[base + xl]) { vL = best[base + xl]; break; }
          }
          while (dr < MAXGAP) {
            xr = (xr + 1) % SW; dr++;
            if (have[base + xr]) { vR = best[base + xr]; break; }
          }
          if (vL >= 0 && vR >= 0 && dl + dr <= MAXGAP) {
            filled[base + x] = Math.round((vL * dr + vR * dl) / (dl + dr));
          } else filled[base + x] = 0;
        }
      }

      // upscale 2x with smoothing plus a light blur: removes the palette's
      // stair-stepped edges without inventing structure
      var W = SW, H = SH;   // no upscale: keeps a frame build under ~60 ms
      var mcv = document.createElement('canvas');
      mcv.width = SW; mcv.height = SH;
      var mg = mcv.getContext('2d', { willReadFrequently: true });
      var mim = mg.createImageData(SW, SH);
      for (i = 0; i < n; i++) {
        mim.data[i * 4] = 255;
        mim.data[i * 4 + 1] = 255;
        mim.data[i * 4 + 2] = 255;
        mim.data[i * 4 + 3] = filled[i];
      }
      mg.putImageData(mim, 0, 0);
      var ucv = document.createElement('canvas');
      ucv.width = W; ucv.height = H;
      var ug = ucv.getContext('2d', { willReadFrequently: true });
      ug.imageSmoothingEnabled = true;
      ug.imageSmoothingQuality = 'high';
      ug.filter = 'blur(1.2px)';
      ug.drawImage(mcv, 0, 0, W, H);
      ug.filter = 'none';
      var up = ug.getImageData(0, 0, W, H).data;
      var alpha = new Uint8Array(W * H);
      for (i = 0; i < alpha.length; i++) alpha[i] = Math.round(up[i * 4 + 3] * 0.95);
      return { W: W, H: H, alpha: alpha };
    },

    swapTo: function (tex, date) {
      var self = this, old = this.tex;
      this.swapping = date;
      this.shown = date;
      cloudMat.opacity = 0;
      setTimeout(function () {
        cloudMat.map = tex;
        /* the daily/future deck is an RGB JPEG with no alpha channel: using it
           as its own alphaMap keeps the cloud field and drops the black, which
           is what stops the whole globe going under a flat grey shell */
        cloudMat.alphaMap = tex;
        cloudMat.needsUpdate = true;
        self.tex = tex;
        cloudMat.opacity = 0.95;
        if (old && old !== self.staticTex) old.dispose();
        self.swapping = null;
      }, 180);
    },

    restore: function () {
      var self = this, old = this.tex;
      if (!old) return;
      cloudMat.opacity = 0;
      setTimeout(function () {
        if (old !== self.staticTex) old.dispose();
        cloudMat.map = self.staticTex;
        cloudMat.alphaMap = self.staticTex;
        cloudMat.needsUpdate = true;
        self.tex = null;
        self.shown = null;
        cloudMat.opacity = 0.95;
      }, 220);
    },

    // --- live geostationary layer (built by tools/weather_live.py) ---
    live: null,          // { utc, sources, coverage, t: THREE.Texture }
    liveMeta: null,
    liveTimer: 0,

    // --- current-day composite fetched by the page itself ------------------
    // For a copy with no baked layer - the public demo, a fresh clone - the
    // page asks NASA for the newest real true-colour composite and uses it as
    // the cloud deck. Nothing is shipped, nothing goes stale in git, and it
    // says which day it is showing instead of pretending to be a live feed.
    nasa: null,
    nasaDate: null,
    nasaBusy: false,
    loading: false,          // a fetch is in flight: the line says so, not "no record"

    fetchNasa: function (date) {
      var self = this;
      if (!window.fetch || this.nasaBusy) return;
      this.nasaBusy = true;
      this.loading = true;
      var abort = window.AbortController ? new AbortController() : null;
      var killer = setTimeout(function () { if (abort) abort.abort(); }, 20000);
      var url = 'https://wvs.earthdata.nasa.gov/api/v1/snapshot?REQUEST=GetSnapshot'
        + '&LAYERS=VIIRS_SNPP_CorrectedReflectance_TrueColor&CRS=EPSG:4326'
        + '&WIDTH=1024&HEIGHT=512&BBOX=-90,-180,90,180&FORMAT=image/jpeg&TIME='
        + date + 'T00:00:00Z';
      fetch(url, { mode: 'cors', cache: 'no-store', signal: abort ? abort.signal : undefined })
        .then(function (r) {
          if (!r.ok) throw new Error('http ' + r.status);
          if (r.headers.get('Data-Present') !== 'true') throw new Error('no data for ' + date);
          return r.blob();
        })
        .then(function (b) {
          if (b.size < 40000) throw new Error('frame too small: ' + b.size + ' B');
          return createImageBitmap(b);
        })
        .then(function (bmp) {
          clearTimeout(killer);
          var cv = document.createElement('canvas');
          cv.width = 1024; cv.height = 512;
          var g = cv.getContext('2d');
          g.imageSmoothingEnabled = true;
          g.imageSmoothingQuality = 'high';
          g.drawImage(bmp, 0, 0, 1024, 512);
          var tex = new THREE.CanvasTexture(cv);
          if ('colorSpace' in tex && THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
          tex.anisotropy = maxAniso;
          tex.wrapS = THREE.RepeatWrapping;
          tex.wrapT = THREE.ClampToEdgeWrapping;
          tex.needsUpdate = true;
          var old = self.nasa;
          self.nasa = tex;
          self.nasaDate = date;
          self.nasaBusy = false;
          self.loading = false;
          if (old) old.dispose();
          self.apply(TIME.simMs);
        })
        .catch(function (e) {
          clearTimeout(killer);
          self.nasaBusy = false;
          self.loading = false;
          self.nasaErr = String((e && e.message) || e);
          self.apply(TIME.simMs);
        });
    },

    /* the frame is its own alpha map, exactly like a baked true-colour frame:
       bright pixels are cloud and ground, black is space and night side */
    swapNasa: function (tex) {
      var self = this, old = this.tex;
      this.swapping = 'nasa';
      this.shown = null;
      cloudMat.opacity = 0;
      setTimeout(function () {
        cloudMat.map = tex;
        cloudMat.alphaMap = tex;
        cloudMat.needsUpdate = true;
        self.tex = tex;
        cloudMat.opacity = 0.95;
        if (old && old !== self.staticTex && old !== self.nasa) old.dispose();
        self.swapping = null;
        self.apply(TIME.simMs);
      }, 180);
    },

    initLive: function () {
      var self = this;
      /* nothing baked in this copy: the weather line says "checking NASA"
         from the first paint, instead of "NO RECORD" before we have asked */
      this.loading = !this.dates.length;
      var tick = function () {
        fetch('assets/weather-live/live.json', { cache: 'no-store' })
          .then(function (r) { if (!r.ok) throw new Error('http ' + r.status); return r.json(); })
          .then(function (m) {
            var age = (Date.now() - Date.parse(m.utc)) / 60000;
            if (!(age >= 0 && age < 45)) { self.live = null; self.liveMeta = m; return; }
            if (self.live && self.liveMeta && self.liveMeta.utc === m.utc) return;
            return self.makeLiveTexture().then(function (tex) {
              var old = self.live;
              self.live = { utc: m.utc, t: tex.map, a: tex.alpha, meta: m };
              self.liveMeta = m;
              self.loading = false;          // the live layer answers first
              if (old) { if (old.t) old.t.dispose(); if (old.a) old.a.dispose(); }
              self.apply(TIME.simMs);
            });
          })
          .catch(function () { self.live = null; self.liveMeta = null; });
      };
      tick();
      this.liveTimer = setInterval(tick, 600000);
    },

    makeLiveTexture: function () {
      // same shape as the baked layer: colour map + grayscale alphaMap, which is
      // the path three renders reliably (canvas alpha was not showing)
      var L = new THREE.TextureLoader();
      var stamp = '?t=' + Date.now();
      var load = function (url, srgb) {
        return new Promise(function (res, rej) {
          L.load(url + stamp, function (t) {
            t.anisotropy = maxAniso;
            t.wrapS = THREE.RepeatWrapping;
            t.wrapT = THREE.ClampToEdgeWrapping;
            if (srgb && 'colorSpace' in t && THREE.SRGBColorSpace) t.colorSpace = THREE.SRGBColorSpace;
            t.needsUpdate = true;
            res(t);
          }, undefined, rej);
        });
      };
      return Promise.all([
        load('assets/weather-live/live_rgb.jpg', true),
        load('assets/weather-live/live_alpha.png', false)
      ]).then(function (t) { return { map: t[0], alpha: t[1] }; });
    },

    build: function (date) {
      var self = this;
      this.building = true;
      this.lastBuild = performance.now();
      var t0 = performance.now();
      this.lowRes = false;
      this.makeTexture(date, false).then(function (tex) {
        self.building = false;
        self.lastBuildMs = Math.round(performance.now() - t0);
        self.lastSwap = performance.now();
        self.swapTo(tex, date);
        if (self.pending && self.pending !== date) {
          var p = self.pending;
          self.pending = null;
          self.build(p);
        } else {
          self.pending = null;
        }
      }).catch(function (e) {
        self.building = false;
        self.pending = null;
        self.lastErr = String(e && e.message || e);
        console.warn('weather frame failed: ' + date + ' - ' + self.lastErr);
        if (self.tex) self.restore();
      });
    },

    /* the loading note: one element in the readout, visible in every layout */
    note: function (text) {
      var el = document.getElementById('wxnote');
      if (!el) return;
      if (text) {
        if (el.textContent !== text) el.textContent = text;
        if (!el.classList.contains('on')) el.classList.add('on');
      } else if (el.classList.contains('on')) {
        el.classList.remove('on');
      }
    },

    apply: function (simMs) {
      /* a fetch in flight is not "no record": while the page is waiting on NASA
         the line says so, with animated dots, so a slow frame reads as loading
         instead of as a page with no weather */
      if (this.loading && !this.tex && !this.live) {
        this.state = 'LOADING';
        var dots = '..........'.slice(0, 1 + (Math.floor(Date.now() / 350) % 3));
        var wxEl = document.getElementById('wxline');
        var txt = 'weather \u00b7 fetching the latest NASA composite' + dots;
        if (wxEl && wxEl.textContent !== txt) wxEl.textContent = txt;
        this.msg = txt;
        this.note('weather \u00b7 fetching the latest composite from NASA' + dots);
        return;
      }
      /* the note is the always-visible copy of that state: the clock tile it
         normally lives in is hidden on phones */
      this.note(this.building || this.swapping ? 'weather \u00b7 building the cloud frame\u2026' : '');
      // live geostationary layer wins while it is fresh and the clock is near now
      var nearNow = Math.abs(simMs - Date.now()) < 43200000;
      if (this.live && this.live.t && Math.abs((Date.now() - Date.parse(this.live.utc)) / 60000) < 45 && Math.abs(simMs - Date.now()) < 43200000) {
        this.state = 'LIVE-GEO';
        this.updateLine({ state: 'LIVE-GEO', utc: this.live.utc, meta: this.live.meta });
        if (this.tex !== this.live.t) this.swapLive(this.live.t);
        return;
      }
      /* the composite the page fetched itself: shown while the clock is near
         now, because it is a real frame for a real date */
      if (this.nasa && this.nasaDate && Math.abs(simMs - Date.now()) < 43200000) {
        this.state = 'EXT';
        this.updateLine({
          state: 'EXT', date: this.nasaDate,
          today: this.nasaDate === new Date().toISOString().slice(0, 10)
        });
        if (this.tex !== this.nasa) this.swapNasa(this.nasa);
        return;
      }
      var st = this.current(simMs);
      this.state = st.state;
      this.updateLine(st);
      if (!st.date) {
        if (this.tex) this.restore();
        return;
      }
      if (this.tex && this.shown === null && this.live) this.restore();
      if (st.date === this.shown) return;
      // a frame costs 40-60 ms of main-thread work; while the clock is racing
      // past more than a minute of sim time per second that reads as judder, so
      // hold the deck and rebuild once, at full size, when the clock settles
      if (TIME.speed > 60000) { this.pending = st.date; this.holding = true; return; }
      this.holding = false;
      if (performance.now() - this.lastBuild < 600) {
        this.pending = st.date;
        return;
      }
      if (this.building || this.swapping) {
        this.pending = st.date;
        return;
      }
      this.pending = null;
      this.build(st.date);
    },

    swapLive: function (tex) {
      var self = this, old = this.tex;
      this.swapping = 'live';
      this.shown = null;
      cloudMat.opacity = 0;
      setTimeout(function () {
        cloudMat.map = tex;
        cloudMat.alphaMap = self.live && self.live.a ? self.live.a : null;
        cloudMat.needsUpdate = true;
        self.tex = tex;
        cloudMat.opacity = 0.95;
        if (old && old !== self.staticTex && old !== self.live.t) old.dispose();
        self.swapping = null;
        self.apply(TIME.simMs);
      }, 180);
    },

    probe: function () {
      if (this.probing || !window.fetch) return;
      /* a copy with a baked archive does not need NASA's catalogue probed */
      if (this.dates.length) return;
      this.probing = true;
      var self = this;
      var base = 'https://wvs.earthdata.nasa.gov/api/v1/snapshot?REQUEST=GetSnapshot'
        + '&LAYERS=VIIRS_SNPP_CorrectedReflectance_TrueColor&CRS=EPSG:4326'
        + '&WIDTH=256&HEIGHT=128&BBOX=-90,-180,90,180&FORMAT=image/jpeg&TIME=';
      /* newest first, then coarser: the catalogue's newest real day is not
         always today - it can lag by days or months behind a clock that runs
         ahead - so step back in widening strides and take the first hit */
      var OFFS = [0, 1, 2, 3, 4, 5, 6, 8, 10, 14, 21, 30, 45, 60, 90, 120, 180, 240, 300, 365];
      var attempt = function (i) {
        if (i >= OFFS.length) {
          self.probing = false;
          self.loading = false;
          self.apply(TIME.simMs);
          return;
        }
        var iso = new Date(Date.now() - OFFS[i] * 86400000).toISOString().slice(0, 10);
        fetch(base + iso + 'T00:00:00Z').then(function (r) {
          var pres = r.headers.get('Data-Present');
          return r.arrayBuffer().then(function (buf) {
            if (pres === 'true' && buf.byteLength > 2000) {
              self.newest = iso;
              self.newestSource = 'api';
              self.probing = false;
              self.fetchNasa(iso);
              self.apply(TIME.simMs);
            } else {
              attempt(i + 1);
            }
          });
        }).catch(function () { attempt(i + 1); });
      };
      attempt(0);
    }
  };

  setTimeout(function () { WX.probe(); }, 4000);
  setInterval(function () { WX.probe(); }, 1800000);

