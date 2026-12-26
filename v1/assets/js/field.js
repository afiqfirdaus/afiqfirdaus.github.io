/* ── Glyph field background + rotating line, shared by the tool pages ──
   Markup: <canvas class="glyph-field" data-field="light"> and, for the line,
   <span id="nowText" data-phrases="First|Second|Third">First</span> */
(function () {
  'use strict';
  var reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var RAMP = ' .\u00b7:-=+tosS%X8#@';

  var THEMES = {
    light: { ink: [16, 60, 54], tile: [16, 60, 54], knock: '#F5F2EA', hot: [240, 78, 18], max: 0.72, tileA: 0.85 },
    dark:  { ink: [237, 242, 238], tile: [168, 191, 184], knock: '#0A2925', hot: [255, 122, 61], max: 0.7, tileA: 0.9 }
  };

  function hash(i, j) {
    var h = (i * 374761393 + j * 668265263) | 0;
    h = (h ^ (h >>> 13)) * 1274126177;
    return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
  }

  function Field(canvas) {
    this.c = canvas;
    this.ctx = canvas.getContext('2d');
    this.theme = THEMES[canvas.getAttribute('data-field')] || THEMES.light;
    this.visible = false;
    this.t = Math.random() * 100;
    this.resize();
    this.spawn();
  }

  Field.prototype.resize = function () {
    var r = this.c.getBoundingClientRect();
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.w = Math.max(1, Math.round(r.width));
    this.h = Math.max(1, Math.round(r.height));
    this.c.width = Math.round(this.w * dpr);
    this.c.height = Math.round(this.h * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.cell = this.w < 620 ? 12 : 15;
    this.cols = Math.ceil(this.w / this.cell);
    this.rows = Math.ceil(this.h / this.cell);
    this.font = '500 ' + Math.round(this.cell * 0.72) + 'px "IBM Plex Mono", ui-monospace, monospace';
  };

  // a lobe: main beam (bell) pointing along its heading, trails behind
  Field.prototype.spawn = function () {
    var n = this.w < 620 ? 3 : 4;
    this.lobes = [];
    for (var k = 0; k < n; k++) {
      this.lobes.push({
        x: (k + 0.5) / n * this.w + (Math.random() - 0.5) * 80,
        y: Math.random() * this.h,
        r: (this.w < 620 ? 62 : 96) + Math.random() * (this.w < 620 ? 26 : 56),
        sp: 7 + Math.random() * 9,          // px per second, upward drift
        sway: Math.random() * 6.28,
        ph: Math.random() * 6.28,
        trails: 5 + (Math.random() * 3 | 0)
      });
    }
  };

  Field.prototype.step = function (dt) {
    this.t += dt;
    for (var k = 0; k < this.lobes.length; k++) {
      var L = this.lobes[k];
      var pulse = 0.55 + 0.45 * Math.sin(this.t * 1.3 + L.ph);  // the beam "breathes"
      L.y -= L.sp * dt * (0.6 + pulse);
      L.x += Math.sin(this.t * 0.25 + L.sway) * 6 * dt;
      if (L.y < -L.r * 4) { L.y = this.h + L.r * 1.2; L.x = Math.random() * this.w; }
    }
  };

  // per lobe, in its own frame: u along the heading (forward), w across it,
  // both in units of its radius
  Field.prototype.sample = function (x, y) {
    var v = 0, t = this.t;
    for (var k = 0; k < this.lobes.length; k++) {
      var L = this.lobes[k];
      var dx = x - L.x, dy = y - L.y;
      if (dx * dx + dy * dy > L.r * L.r * 18) continue;
      var head = -Math.PI / 2 + Math.sin(t * 0.3 + L.sway) * 0.3;  // mostly up, swaying
      var ch = Math.cos(head), sh = Math.sin(head);
      var u = (dx * ch + dy * sh) / L.r;
      var w = (-dx * sh + dy * ch) / L.r;
      var pulse = 0.5 + 0.5 * Math.sin(t * 1.4 + L.ph);           // the bell "breathes"
      var a = 0.78 + 0.16 * pulse;                                // height of the dome
      var bw = 1.02 - 0.14 * pulse;                               // half-width of the dome

      // the bell: a dome with gain contours rippling through it
      if (u > -0.08) {
        var e = Math.sqrt((u / a) * (u / a) + (w / bw) * (w / bw));
        if (e < 1) {
          var contour = 0.72 + 0.28 * Math.cos(e * 15 - t * 3.2 + L.ph);
          var core = 1 - e * 0.55;
          v = Math.max(v, Math.min(1, (0.35 + 0.65 * core) * contour + (e > 0.9 ? 0.15 : 0)));
          continue;
        }
        if (e < 1.12) v = Math.max(v, 0.18);
      }

      // scalloped rim under the dome
      if (u <= -0.08 && u > -0.24 && Math.abs(w) < bw * 0.98) {
        v = Math.max(v, 0.35 + 0.3 * Math.max(0, Math.cos(w * 13 + t * 2)));
        continue;
      }

      // side-lobe trails streaming behind, swaying
      if (u <= -0.2 && u > -3.8) {
        var fade = 1 + (u + 0.2) / 3.6;
        for (var i = 0; i < L.trails; i++) {
          var base = (i / (L.trails - 1) - 0.5) * 1.5 * bw;
          var c = base * (0.55 + 0.45 * fade) +
                  Math.sin(u * 2.2 + t * 1.5 + i * 1.9 + L.ph) * 0.16 * (1.2 - fade);
          var dd = Math.abs(w - c);
          if (dd < 0.085) v = Math.max(v, (0.58 - dd * 3.5) * (0.25 + 0.75 * fade));
        }
      }

      // wavefronts rippling out ahead of the beam
      if (u > 0) {
        var d = Math.sqrt(u * u + w * w * 0.8);
        var ring = (t * 0.5 + L.ph) % 2.4 + 1.05;
        var rd = Math.abs(d - ring);
        if (rd < 0.06 && Math.abs(Math.atan2(w, u)) < 0.9) v = Math.max(v, 0.3 * (1 - (ring - 1.05) / 2.4));
      }
    }
    return v;
  };

  Field.prototype.draw = function () {
    var ctx = this.ctx, T = this.theme, cs = this.cell, t = this.t;
    ctx.clearRect(0, 0, this.w, this.h);
    ctx.font = this.font;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    var ink = T.ink, ramp = RAMP.length - 1;
    var flick = Math.floor(t * 6);

    for (var j = 0; j < this.rows; j++) {
      var cy = j * cs + cs / 2;
      for (var i = 0; i < this.cols; i++) {
        var cx = i * cs + cs / 2;
        var v = this.sample(cx, cy);
        var hsh = hash(i, j);
        if (v < 0.05) {
          // a sparse dust of dots, like an idle receiver
          if (hsh > 0.994) {
            ctx.fillStyle = 'rgba(' + ink + ',0.12)';
            ctx.fillText('\u00b7', cx, cy);
          }
          continue;
        }
        var jitter = (hash(i + flick, j) - 0.5) * 0.12;
        var vv = Math.min(1, Math.max(0, v + jitter));
        var idx = Math.max(1, Math.round(vv * ramp));
        var ch = RAMP.charAt(idx);
        if (vv > 0.8) {
          var hot = hsh < 0.07;
          var col = hot ? T.hot : T.tile;
          ctx.fillStyle = 'rgba(' + col + ',' + (hot ? 0.9 : T.tileA) + ')';
          ctx.fillRect(i * cs + 1, j * cs + 1, cs - 2, cs - 2);
          ctx.fillStyle = T.knock;
          ctx.fillText(ch, cx, cy + 0.5);
        } else {
          ctx.fillStyle = 'rgba(' + ink + ',' + (0.1 + T.max * vv).toFixed(3) + ')';
          ctx.fillText(ch, cx, cy + 0.5);
        }
      }
    }
  };

  var fields = [].map.call(document.querySelectorAll('canvas.glyph-field'), function (c) { return new Field(c); });

  if ('IntersectionObserver' in window) {
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) {
        fields.forEach(function (f) { if (f.c === e.target) f.visible = e.isIntersecting; });
      });
    });
    fields.forEach(function (f) { io.observe(f.c); });
  } else {
    fields.forEach(function (f) { f.visible = true; });
  }

  var rt;
  addEventListener('resize', function () {
    clearTimeout(rt);
    rt = setTimeout(function () {
      fields.forEach(function (f) {
        var w = f.w;
        f.resize();
        if (f.w !== w) f.spawn();   // phones fire resize when the address bar hides: keep the shapes
        f.draw();
      });
    }, 150);
  });

  function start() {
    fields.forEach(function (f) { f.draw(); f.c.classList.add('on'); });
    if (reduce) return;
    var last = performance.now(), acc = 0;
    function frame(now) {
      var dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      acc += dt;
      if (acc >= 1 / 30 && !document.hidden) {   // 30 fps is plenty for glyphs
        fields.forEach(function (f) { if (f.visible) { f.step(acc); f.draw(); } });
        acc = 0;
      }
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }

  if (document.fonts && document.fonts.ready) document.fonts.ready.then(start); else start();

  // ── rotating line: blur out, scramble through glyphs, resolve ──
  var el = document.getElementById('nowText');
  var PHRASES = el ? el.getAttribute('data-phrases').split('|') : [];
  var GLYPHS = '.:-=+tosS%X8#@';
  var pi = 0;

  function scramble(target, done) {
    var frames = 0, total = 16;
    var timer = setInterval(function () {
      frames++;
      var reveal = Math.floor(target.length * frames / total);
      var out = '';
      for (var k = 0; k < target.length; k++) {
        if (k < reveal || target[k] === ' ') out += target[k].replace(/[&<>]/g, '');
        else out += '<span class="scr">' + GLYPHS[(Math.random() * GLYPHS.length) | 0] + '</span>';
      }
      el.innerHTML = out;
      if (frames >= total) { clearInterval(timer); el.textContent = target; if (done) done(); }
    }, 45);
  }

  if (!reduce && el) {
    setInterval(function () {
      if (document.hidden) return;
      pi = (pi + 1) % PHRASES.length;
      el.classList.add('blur');
      setTimeout(function () {
        el.classList.remove('blur');
        scramble(PHRASES[pi]);
      }, 380);
    }, 3600);
  }
})();
