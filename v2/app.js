(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var calm = matchMedia('(prefers-reduced-motion: reduce)');
  var clamp = function (v, a, b) { return Math.max(a, Math.min(b, v)); };
  var sgn = function (n, dp) { return (n < 0 ? '−' : '') + Math.abs(n).toFixed(dp); };
  var log10 = Math.log10;

  /* ── small things ─────────────────────────────────────── */
  var year = new Date().getFullYear();
  $('yr').textContent = year;
  document.querySelectorAll('.yrs').forEach(function (e) { e.textContent = year - 2017; });

  var links = [].slice.call(document.querySelectorAll('.top nav a'));
  function onScroll() {
    $('top').classList.toggle('solid', scrollY > 40);
    var cur = '';
    links.forEach(function (a) {
      if (document.querySelector(a.getAttribute('href')).getBoundingClientRect().top < innerHeight * 0.4) cur = a;
    });
    links.forEach(function (a) { if (a === cur) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current'); });
  }
  addEventListener('scroll', onScroll, { passive: true });

  /* ── 1. align the dish ────────────────────────────────────
     15 GHz, 12 km, 0.6 m dishes, 20 dBm. The dish pattern is that of a
     tapered circular aperture, (8·J2(u)/u²)², u = πD·sinθ/λ:
     first null 3.1° off axis, first side lobe 24.6 dB down at 3.9°. */
  var LAMBDA = 0.299792458 / 15, DISH = 0.6;
  var gain = function (d, f) { return 17.8 + 20 * log10(d * f); };             // dBi, d in m, f in GHz
  var fspl = function (f, km) { return 20 * log10(f * 1000) + 20 * log10(km) + 32.44; };
  var PEAK = 20 + 2 * gain(DISH, 15) - fspl(15, 12);

  function j2(x) {
    var s = 0, n = 48;
    for (var i = 0; i < n; i++) { var t = Math.PI * (i + 0.5) / n; s += Math.cos(2 * t - x * Math.sin(t)); }
    return s / n;
  }
  function pattern(deg) {                                                      // relative gain, dB
    var u = Math.PI * DISH * Math.sin(deg * Math.PI / 180) / LAMBDA;
    if (u < 0.01) return 0;
    return 20 * log10(Math.max(1e-5, Math.abs(8 * j2(u) / (u * u))));
  }
  function voltsAt(a, e) { return clamp((PEAK + pattern(Math.hypot(a, e)) + 91.6) / 15.9, 0, 5); }

  var az = -5.5, el = 1.2, linked = false, linkT = 0, swept = {};
  var cv = $('scene'), cx = cv.getContext('2d'), tr = $('trace'), tx = tr.getContext('2d');
  var W = 0, H = 0, ppd = 40, ax = 0, ay = 0, need = true, seen = true, last = 0;

  // deterministic ridgelines: height in degrees above the antenna's horizon
  function noise(x, s) {
    var i = Math.floor(x), f = x - i, h = function (n) { var v = Math.sin(n * 127.1 + s * 311.7) * 43758.5453; return v - Math.floor(v); };
    f = f * f * (3 - 2 * f);
    return h(i) * (1 - f) + h(i + 1) * f;
  }
  function fbm(x, s, oct) { var a = 1, t = 0, n = 0; for (var i = 0; i < oct; i++) { t += a * (noise(x, s + i) - 0.5); n += a; a *= 0.5; x *= 2.1; } return t / n; }
  var RIDGES = [ // base, height, scale, seed, octaves, shift, crest colour, valley colour
    [-1.0, 2.0, 0.16, 11, 3, 0.9, '#D98A63', '#F0A478'],
    [-1.8, 2.2, 0.22, 4, 4, 1, '#8C6F5C', '#D9946E'],
    [-2.7, 2.2, 0.3, 21, 4, 1.05, '#476A5E', '#A58A70'],
    [-3.5, 2.2, 0.34, 8, 5, 1.12, '#24574D', '#5E7B6C'],
    [-4.4, 2.2, 0.4, 33, 6, 1.24, '#12423A', '#24574D'],
    [-5.5, 2.4, 0.5, 17, 7, 1.4, '#06201C', '#06201C']
  ];
  function ridge(r, a) { return r[0] + r[1] * fbm(a * r[2] + 50, r[3], r[4]) + (r === RIDGES[1] ? 1.1 * Math.exp(-a * a / 9) : 0); }

  function size() {
    var b = cv.getBoundingClientRect(), d = Math.min(2, devicePixelRatio || 1), t = $('aim').getBoundingClientRect();
    W = b.width; H = b.height;
    cv.width = W * d; cv.height = H * d; cx.setTransform(d, 0, 0, d, 0, 0);
    ppd = clamp(W / 27, 27, 62);
    ax = t.left - b.left + t.width * 0.5;
    ay = t.top - b.top + t.height * (W < 760 ? 0.52 : 0.56);
    var q = tr.getBoundingClientRect();
    tr.width = q.width * d; tr.height = q.height * d; tx.setTransform(d, 0, 0, d, 0, 0);
    need = true;
  }

  function draw(now) {
    var X = function (a, k) { return ax + (a - az * k) * ppd; }, Y = function (e) { return ay - (e - el) * ppd; };
    var hz = Y(-0.6), g = cx.createLinearGradient(0, Math.min(0, hz - 9 * ppd), 0, hz + 0.4 * ppd);
    [[0, '#06201C'], [0.45, '#0D3A33'], [0.7, '#1F6155'], [0.85, '#7E9478'], [0.94, '#EBA878'], [1, '#FF9D62']].forEach(function (s) { g.addColorStop(s[0], s[1]); });
    cx.fillStyle = g; cx.fillRect(0, 0, W, H);

    // the sun is about to come up behind Site B
    var bx = X(0, 1), by = Y(0);
    g = cx.createRadialGradient(bx, hz, 0, bx, hz, 9 * ppd);
    g.addColorStop(0, 'rgba(255,214,160,.85)'); g.addColorStop(0.25, 'rgba(255,170,110,.45)'); g.addColorStop(1, 'rgba(255,140,80,0)');
    cx.fillStyle = g; cx.fillRect(0, 0, W, H);

    cx.fillStyle = '#fff';
    for (var i = 0; i < 70; i++) {
      var sx = X(-24 + 48 * noise(i * 7.3, 90), 0.9), sy = Y(7 + 16 * noise(i * 3.7, 91));
      if (sx < 0 || sx > W || sy > hz - 5 * ppd) continue;
      cx.globalAlpha = 0.15 + 0.5 * noise(i * 5.1, 92); cx.fillRect(sx, sy, 1.6, 1.6);
    }
    cx.globalAlpha = 1;

    RIDGES.forEach(function (r, n) {
      if (n === 2) tower(bx, by, Y, now);
      cx.beginPath(); cx.moveTo(0, H);
      for (var x = 0; x <= W + 3; x += 3) cx.lineTo(x, Y(ridge(r, (x - ax) / ppd + az * r[5])));
      cx.lineTo(W, H); cx.closePath();
      g = cx.createLinearGradient(0, Y(r[0] + r[1] * 0.35), 0, Y(r[0] - 2.6));
      g.addColorStop(0, r[6]); g.addColorStop(1, r[7]);
      cx.fillStyle = g; cx.fill();
    });

    // keep the copy readable over the bright horizon
    if (W >= 760) {
      g = cx.createLinearGradient(0, 0, W * 0.55, 0);
      g.addColorStop(0, 'rgba(6,32,28,.6)'); g.addColorStop(1, 'rgba(6,32,28,0)');
      cx.fillStyle = g; cx.fillRect(0, 0, W * 0.55, H);
    }
    beam(now);
  }

  function tower(x, y, Y, now) {
    var foot = Y(ridge(RIDGES[1], 0) - 0.15), top = y - 0.75 * ppd, n = 7, i, w0 = 0.32 * ppd, w1 = 0.1 * ppd;
    cx.strokeStyle = '#06201C'; cx.lineWidth = Math.max(1.4, ppd / 30); cx.beginPath();
    for (i = 0; i <= n; i++) {
      var t = i / n, yy = foot + (top - foot) * t, w = w0 + (w1 - w0) * t;
      cx.moveTo(x - w, yy); cx.lineTo(x + w, yy);
      if (i < n) {
        var t2 = (i + 1) / n, y2 = foot + (top - foot) * t2, w2 = w0 + (w1 - w0) * t2, s = i % 2 ? 1 : -1;
        cx.moveTo(x - w, yy); cx.lineTo(x - w2, y2); cx.moveTo(x + w, yy); cx.lineTo(x + w2, y2);
        cx.moveTo(x + s * w, yy); cx.lineTo(x - s * w2, y2);
      }
    }
    cx.moveTo(x, top); cx.lineTo(x, top - 0.35 * ppd); cx.stroke();
    cx.fillStyle = '#F7FAF8'; cx.strokeStyle = '#06201C';
    cx.beginPath(); cx.arc(x, y, 0.27 * ppd, 0, 7); cx.fill(); cx.stroke();
    var on = linked || calm.matches || now % 2000 < 1100, ly = top - 0.35 * ppd;
    if (on) {
      var g = cx.createRadialGradient(x, ly, 0, x, ly, 0.7 * ppd);
      g.addColorStop(0, 'rgba(255,70,20,.9)'); g.addColorStop(1, 'rgba(255,70,20,0)');
      cx.fillStyle = g; cx.fillRect(x - ppd, ly - ppd, 2 * ppd, 2 * ppd);
    }
    cx.fillStyle = on ? '#FFE3D4' : '#7A2A10'; cx.beginPath(); cx.arc(x, ly, 2.6, 0, 7); cx.fill();
  }

  // the dish's own pattern, drawn where it points
  function beam(now) {
    var g = cx.createRadialGradient(ax, ay, 0, ax, ay, 4.9 * ppd), hot = linked ? 1 : 0.62;
    [[0, 0.5], [0.25, 0.3], [0.5, 0.08], [0.64, 0], [0.72, 0.05], [0.8, 0.13], [0.9, 0.04], [1, 0]].forEach(function (s) {
      g.addColorStop(s[0], 'rgba(255,240,225,' + s[1] * hot + ')');
    });
    cx.fillStyle = g; cx.beginPath(); cx.arc(ax, ay, 4.9 * ppd, 0, 7); cx.fill();
    cx.strokeStyle = 'rgba(255,255,255,.9)'; cx.lineWidth = 1.5;
    var r = 0.62 * ppd, l = 0.5 * ppd;
    cx.beginPath(); cx.arc(ax, ay, r, 0, 7);
    [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(function (v) { cx.moveTo(ax + v[0] * r, ay + v[1] * r); cx.lineTo(ax + v[0] * (r + l), ay + v[1] * (r + l)); });
    cx.stroke();
    if (linked) {
      var t = (now - linkT) / 1000;
      for (var i = 0; i < 3; i++) {
        var p = calm.matches ? (i + 1) / 4 : ((t / 2.4 + i / 3) % 1);
        cx.strokeStyle = 'rgba(255,120,60,' + (1 - p) * 0.9 + ')'; cx.lineWidth = 3;
        cx.beginPath(); cx.arc(ax, ay, (0.62 + p * 3.6) * ppd, 0, 7); cx.stroke();
      }
    }
  }

  function drawTrace() {
    var w = tr.clientWidth, h = tr.clientHeight, x = function (a) { return (a + 8) / 16 * w; }, y = function (v) { return h - 6 - v / 3.6 * (h - 12); };
    tx.clearRect(0, 0, w, h);
    tx.strokeStyle = '#3E6E65'; tx.lineWidth = 1; tx.beginPath(); tx.moveTo(0, h - 5.5); tx.lineTo(w, h - 5.5); tx.stroke();
    tx.strokeStyle = '#FF9A62'; tx.lineWidth = 2; tx.lineJoin = 'round'; tx.beginPath();
    var pen = false;
    for (var i = -160; i <= 160; i++) {
      if (swept[i] === undefined) { pen = false; continue; }
      if (pen) tx.lineTo(x(i / 20), y(swept[i])); else tx.moveTo(x(i / 20), y(swept[i]));
      pen = true;
    }
    tx.stroke();
    tx.fillStyle = '#fff'; tx.beginPath(); tx.arc(x(az), y(voltsAt(az, el)), 4, 0, 7); tx.fill();
  }

  function say(t) { if ($('say').textContent !== t) $('say').textContent = t; }

  function point(a, e, quiet) {
    var from = Math.round(az * 20), to;
    az = clamp(a, -8, 8); el = clamp(e, -4, 4); to = Math.round(az * 20);
    for (var i = Math.min(from, to); i <= Math.max(from, to); i++) swept[i] = voltsAt(i / 20, el);
    var off = Math.hypot(az, el), v = voltsAt(az, el), was = linked;
    $('az').value = az; $('el').value = el;
    $('azOut').textContent = (az > 0 ? '+' : '') + sgn(az, 1) + '°'; $('elOut').textContent = (el > 0 ? '+' : '') + sgn(el, 1) + '°';
    $('volts').textContent = v.toFixed(2); $('dbm').textContent = sgn(15.9 * v - 91.6, 1);
    linked = off <= (linked ? 0.45 : 0.3);
    if (linked && !was) linkT = performance.now();
    $('hero').classList.toggle('linked', linked);
    $('auto').textContent = linked ? 'Knock it off again' : 'Align it for me';
    if (!quiet) {
      if (linked) say('Link up. That is the main lobe, at full signal. On site, this is where I tighten the bolts.');
      else if (off < 2.9) say(Math.abs(el) > Math.abs(az) ? 'You are on the main lobe. Peak the elevation.' : 'You are on the main lobe. Peak the azimuth.');
      else if (off > 3.4 && off < 4.6) say('Careful, a side lobe. It peaks too, but the main lobe is about 25 dB stronger.');
      else say('Weak signal. Keep sweeping toward the red light.');
    }
    drawTrace(); need = true;
  }

  var run = 0;
  function stop() { run++; }
  $('az').addEventListener('input', function () { stop(); point(+this.value, el); });
  $('el').addEventListener('input', function () { stop(); point(az, +this.value); });
  $('auto').addEventListener('click', function () {
    var id = ++run;
    if (linked) { swept = {}; az = -5.5; el = 1.2; point(az, el, true); say('Off target again. Your turn.'); return; }
    if (calm.matches) { point(0, 0); return; }
    var a0 = az, e0 = el, t0 = performance.now(), ease = function (t) { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
    (function go(now) {
      if (id !== run) return;
      var t = Math.max(0, (now - t0) / 1000), over = a0 < 0 ? 1.3 : -1.3;
      var a = t < 1.9 ? a0 + (over - a0) * ease(t / 1.9) : over * (1 - ease((t - 1.9) / 0.8));   // sweep past the peak, then come back
      point(a, e0 * (1 - ease((t - 2.6) / 0.9)));
      if (t < 3.6) requestAnimationFrame(go);
    })(t0);
  });

  var grab = null;
  cv.addEventListener('pointerdown', function (e) {
    if (e.button) return;
    stop(); grab = { x: e.clientX, y: e.clientY, a: az, e: el, touch: e.pointerType === 'touch' };
    cv.setPointerCapture(e.pointerId); cv.classList.add('drag');
  });
  cv.addEventListener('pointermove', function (e) {
    if (!grab) return;
    // a finger only pans sideways, so the page can still be scrolled up and down
    point(grab.a - (e.clientX - grab.x) / ppd, grab.touch ? el : grab.e + (e.clientY - grab.y) / ppd);
  });
  ['pointerup', 'pointercancel'].forEach(function (t) { cv.addEventListener(t, function () { grab = null; cv.classList.remove('drag'); }); });

  function frame(now) {
    requestAnimationFrame(frame);
    if (!seen || (!need && (calm.matches || now - last < (linked ? 30 : 250)))) return;
    need = false; last = now; draw(now);
  }
  new IntersectionObserver(function (e) { seen = e[0].isIntersecting; need = true; }).observe(cv);
  new ResizeObserver(function () { size(); drawTrace(); }).observe($('hero'));
  size(); point(az, el, true); requestAnimationFrame(frame);

  /* ── 2. path profile ──────────────────────────────────── */
  var NS = 'http://www.w3.org/2000/svg', svg = $('profile'), BANDS = [7, 13, 15, 18, 23, 38, 80], THRESH = -70;
  $('bands').innerHTML = BANDS.map(function (b) { return '<label><input type="radio" name="band" value="' + b + '"' + (b === 15 ? ' checked' : '') + '><span>' + b + '</span></label>'; }).join('');

  // ITU-R P.838-3: log10(k) and alpha are each a sum of Gaussians plus a line, [a, b, c, slope, constant]
  var P838 = {
    H: [[[-5.33980, -0.35351, -0.23789, -0.94158], [-0.10008, 1.26970, 0.86036, 0.64552], [1.13098, 0.45400, 0.15354, 0.16817], -0.18961, 0.71147],
        [[-0.14318, 0.29591, 0.32177, -5.37610, 16.1721], [1.82442, 0.77564, 0.63773, -0.96230, -3.29980], [-0.55187, 0.19822, 0.13164, 1.47828, 3.43990], 0.67849, -1.95537]],
    V: [[[-3.80595, -3.44965, -0.39902, 0.50167], [0.56934, -0.22911, 0.73042, 1.07319], [0.81061, 0.51059, 0.11899, 0.27195], -0.16398, 0.63297],
        [[-0.07771, 0.56727, -0.20238, -48.2991, 48.5833], [2.33840, 0.95545, 1.14520, 0.791669, 0.791459], [-0.76284, 0.54039, 0.26809, 0.116226, 0.116479], -0.053739, 0.83433]]
  };
  function specific(f, R, pol) {
    var x = log10(f), p = P838[pol].map(function (t) {
      return t[0].reduce(function (s, a, i) { return s + a * Math.exp(-Math.pow((x - t[1][i]) / t[2][i], 2)); }, t[3] * x + t[4]);
    });
    return { a: p[1], g: Math.pow(10, p[0]) * Math.pow(R, p[1]) };
  }
  // ITU-R P.530 effective path length
  function rainLoss(f, km, R, pol) {
    if (!R) return 0;
    var s = specific(f, R, pol);
    var den = 0.477 * Math.pow(km, 0.633) * Math.pow(R, 0.073 * s.a) * Math.pow(f, 0.123) - 10.579 * (1 - Math.exp(-0.024 * km));
    return s.g * km * (den < 0.4 ? 2.5 : 1 / den);
  }
  function edge(v) { return v <= -0.78 ? 0 : 6.9 + 20 * log10(Math.sqrt(Math.pow(v - 0.1, 2) + 1) + v - 0.1); }   // ITU-R P.526 knife edge

  function land(t) {
    var b = function (c, w, h) { return h * Math.exp(-Math.pow((t - c) / w, 2)); };
    return 14 + b(0, 0.1, 10) + b(0.22, 0.07, 9) + b(0.45, 0.1, 34) + b(0.62, 0.08, 17) + b(0.8, 0.06, 8) + b(1, 0.09, 14) + 3 * fbm(t * 14, 3, 4);
  }
  var geo = null;
  var val = function (n) { return +document.querySelector('input[name=' + n + ']:checked').value; };

  function path() {
    var f = val('band'), D = val('dish'), km = +$('km').value, ha = +$('ha').value, hb = +$('hb').value, R = +$('rain').value;
    var w = svg.clientWidth || 800, h = svg.clientHeight || 400, small = w < 620, px = small ? 34 : Math.max(60, w * 0.09), top = 112;
    var X = function (t) { return px + t * (w - 2 * px); }, base = h - 46, Y = function (m) { return base - m / top * (base - 12); };
    var A = land(0) + ha, B = land(1) + hb, N = 160, worst = 9e9, at = 0.5, g = '', up = '', lo = '', upS = '', loS = '', i;

    for (i = 0; i <= N; i++) {
      var t = i / N, d1 = t * km, d2 = km - d1;
      var los = A + (B - A) * t, F = 17.32 * Math.sqrt(d1 * d2 / (f * km)), bulge = d1 * d2 / (12.74 * 4 / 3), z = land(t) + bulge;
      if (i > 5 && i < N - 5) { var c = (los - z) / F; if (c < worst) { worst = c; at = t; } }
      g += ' L' + X(t).toFixed(1) + ' ' + Y(z).toFixed(1);
      up += (i ? ' L' : 'M') + X(t).toFixed(1) + ' ' + Y(los + F).toFixed(1); lo = ' L' + X(t).toFixed(1) + ' ' + Y(los - F).toFixed(1) + lo;
      upS += (i ? ' L' : 'M') + X(t).toFixed(1) + ' ' + Y(los + 0.6 * F).toFixed(1); loS = ' L' + X(t).toFixed(1) + ' ' + Y(los - 0.6 * F).toFixed(1) + loS;
    }
    var fs = fspl(f, km), rain = rainLoss(f, km, R, document.querySelector('input[name=pol]:checked').value), obs = edge(-worst * Math.SQRT2);
    var rsl = 20 + 2 * gain(D, f) - fs - rain - obs, fm = rsl - THRESH, bad = worst < 0.6, dead = fm < 0;
    var col = bad ? '#F04E12' : '#1D5A50';

    var drops = '', n = Math.round(R * w / 420);
    for (i = 0; i < n; i++) { var rx = noise(i * 1.7, 60) * 1.2 * w - 0.1 * w, ry = noise(i * 2.3, 61) * h * 0.95, len = 10 + 16 * noise(i * 3.1, 62); drops += 'M' + rx.toFixed(0) + ' ' + ry.toFixed(0) + 'l' + (-len * 0.22).toFixed(1) + ' ' + len.toFixed(1); }

    function mast(x, foot, topY, id, dir) {
      var s = '', k = Math.max(3, Math.round((foot - topY) / 16)), q = (foot - topY) / k;
      for (var j = 0; j < k; j++) s += 'M' + (x - 6) + ' ' + (foot - j * q) + 'L' + (x + 6) + ' ' + (foot - (j + 1) * q) + 'M' + (x - 6) + ' ' + (foot - j * q) + 'h12';
      return '<path d="M' + (x - 6) + ' ' + (foot + 6) + 'V' + (topY - 10) + 'M' + (x + 6) + ' ' + (foot + 6) + 'V' + (topY - 10) + s + '" stroke="#103C36" stroke-width="2" fill="none"/>' +
        '<g class="ant" data-id="' + id + '"><rect x="' + (x - 34) + '" y="' + (topY - 34) + '" width="68" height="68" fill="transparent"/>' +
        '<circle class="grip" cx="' + (x + dir * 4) + '" cy="' + topY + '" r="' + (9 + D * 7) + '" fill="#F04E12" stroke="#fff" stroke-width="3"/>' +
        '<path d="M' + (x + dir * 4 - 4) + ' ' + (topY - 3) + 'l4 -4 4 4m-8 6l4 4 4 -4" stroke="#fff" stroke-width="2" fill="none"/></g>';
    }
    svg.setAttribute('viewBox', '0 0 ' + w + ' ' + h);
    var za = Y(land(0)), zb = Y(land(1)), wx = X(at), lw = Y(A + (B - A) * at), zw = Y(land(at) + at * km * (km - at * km) / (12.74 * 4 / 3));
    svg.innerHTML =
      '<path d="' + drops + '" stroke="#6E938A" stroke-width="1.5" opacity=".75"/>' +
      '<path d="' + up + lo + 'Z" fill="' + col + '" opacity=".16"/><path d="' + upS + loS + 'Z" fill="' + col + '" opacity=".24"/>' +
      '<path d="M' + X(0) + ' ' + Y(A) + 'L' + X(1) + ' ' + Y(B) + '" stroke="' + col + '" stroke-width="3"' + (worst < 0 ? ' stroke-dasharray="8 8"' : '') + '/>' +
      '<path d="M0 ' + h + ' L0 ' + (za + 14) + g + ' L' + w + ' ' + (zb + 10) + ' L' + w + ' ' + h + 'Z" fill="#103C36"/>' +
      mast(X(0), za, Y(A), 'ha', 1) + mast(X(1), zb, Y(B), 'hb', -1) +
      '<path d="M' + wx + ' ' + lw + 'V' + zw + '" stroke="' + (bad ? '#F04E12' : '#0E211D') + '" stroke-width="2"/>' +
      '<text x="' + X(0) + '" y="' + (h - 16) + '" text-anchor="' + (small ? 'start' : 'middle') + '" dx="' + (small ? -18 : 0) + '" style="fill:#fff">Site A</text>' +
      '<text x="' + X(1) + '" y="' + (h - 16) + '" text-anchor="' + (small ? 'end' : 'middle') + '" dx="' + (small ? 18 : 0) + '" style="fill:#fff">Site B</text>' +
      '<text x="' + w / 2 + '" y="' + (h - 16) + '" text-anchor="middle" style="fill:#A9C6BD">' + km.toFixed(1) + ' km</text>';
    geo = { base: base, h: base - 12, top: top };

    $('kmOut').textContent = km.toFixed(1) + ' km'; $('haOut').textContent = ha + ' m'; $('hbOut').textContent = hb + ' m';
    $('rainOut').textContent = R ? R + ' mm/h' : 'dry';
    $('rFm').textContent = sgn(fm, 1); $('rRsl').textContent = sgn(rsl, 1); $('rFs').textContent = fs.toFixed(1);
    $('rRain').textContent = rain.toFixed(1); $('rCl').textContent = sgn(worst * 100, 0);
    $('rFm').closest('div').classList.toggle('bad', dead);
    var msg;
    if (worst < 0) msg = 'The hill is in the way. Raise a dish until the beam clears it.';
    else if (bad) msg = 'You can see the far tower, but the hill cuts into the Fresnel zone. Aim for at least 60% clear.';
    else if (dead && R) msg = 'The rain has taken the link down. Try a lower band, a shorter hop or bigger dishes.';
    else if (dead) msg = 'The path is clear, but the signal is too weak even in dry air. Use bigger dishes or a shorter hop.';
    else if (fm < 15) msg = R ? 'Still up, with little margin left. Heavier rain would drop it.' : 'It works in dry air, but there is little margin for rain.';
    else msg = R ? 'Pouring, and the link holds.' : 'Clear path and a healthy margin. Now add some rain.';
    if ($('verdict').textContent !== msg) $('verdict').textContent = msg;
    $('verdict').classList.toggle('bad', bad || dead);
    $('profile-desc').textContent = 'Path profile between Site A and Site B, ' + km + ' km apart. ' + msg;
  }
  $('knobs').addEventListener('input', path);
  // the SVG is redrawn while dragging, so the listeners live on the window
  var lift = null;
  svg.addEventListener('pointerdown', function (e) {
    var a = e.target.closest('.ant'); if (!a) return;
    lift = { id: a.dataset.id, y: e.clientY, v: +$(a.dataset.id).value, p: e.pointerId }; e.preventDefault();
  });
  svg.addEventListener('touchstart', function (e) { if (e.target.closest('.ant')) e.preventDefault(); }, { passive: false });
  addEventListener('pointermove', function (e) {
    if (!lift || e.pointerId !== lift.p) return;
    $(lift.id).value = lift.v + (lift.y - e.clientY) / geo.h * geo.top; path();
  });
  ['pointerup', 'pointercancel'].forEach(function (t) { addEventListener(t, function () { lift = null; }); });
  new ResizeObserver(path).observe(svg);
  path();

  /* ── 3. live calculators ──────────────────────────────── */
  var num = function (s) { s = s.trim().replace(/[−–]/g, '-').replace(',', '.'); return /^[-+]?(\d+\.?\d*|\.\d+)$/.test(s) ? parseFloat(s) : NaN; };
  function flag(i, bad) { if (bad) i.setAttribute('aria-invalid', 'true'); else i.removeAttribute('aria-invalid'); }
  function needle(v) { $('needle').style.left = clamp(v, 0, 5) * 20 + '%'; }
  function fromV() { var v = num($('mV').value); flag($('mV'), isNaN(v)); flag($('mR')); $('mR').value = isNaN(v) ? '' : sgn(15.9 * v - 91.6, 2); if (!isNaN(v)) needle(v); }
  function fromR() {
    var raw = $('mR').value, r = num(raw); flag($('mR'), isNaN(r)); flag($('mV'));
    if (r > 0 && raw.indexOf('+') < 0) r = -r;                                 // 52 means −52 dBm: phone number pads often have no minus
    var v = (r + 91.6) / 15.9; $('mV').value = isNaN(v) ? '' : sgn(v, 2); if (!isNaN(v)) needle(v);
  }
  $('mV').addEventListener('input', fromV); $('mR').addEventListener('input', fromR);
  $('mR').addEventListener('change', function () { var r = num(this.value); if (r > 0 && this.value.indexOf('+') < 0) this.value = sgn(-r, 2); });
  fromV();

  $('bits').innerHTML = Array(5).join('<div>' + Array(9).join('<i></i>') + '</div>');
  var cells = $('bits').querySelectorAll('i');
  function subnet() {
    var m = /^\s*(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})\s*\/\s*(\d{1,2})\s*$/.exec($('cidr').value);
    var ok = m && m.slice(1, 5).every(function (o) { return +o < 256; }) && +m[5] < 33;
    flag($('cidr'), !ok);
    if (!ok) { $('ipN').textContent = 'Type it like 10.10.1.5/29'; $('ipU').textContent = $('ipM').textContent = '—'; cells.forEach(function (c) { c.className = ''; }); return; }
    var n = ((+m[1] << 24) | (+m[2] << 16) | (+m[3] << 8) | +m[4]) >>> 0, p = +m[5], mask = p ? (0xFFFFFFFF << (32 - p)) >>> 0 : 0;
    var net = (n & mask) >>> 0, end = (net + Math.pow(2, 32 - p) - 1) >>> 0;
    var ip = function (x) { return [x >>> 24, x >>> 16 & 255, x >>> 8 & 255, x & 255].join('.'); };
    $('ipN').textContent = ip(net) + '/' + p; $('ipM').textContent = ip(mask);
    $('ipU').textContent = p === 32 ? ip(net) : p === 31 ? ip(net) + ' – ' + ip(end) : ip(net + 1) + ' – ' + ip(end - 1);
    cells.forEach(function (c, i) { c.className = (i < p ? 'n' : '') + ((n >>> (31 - i)) & 1 ? ' on' : ''); });
  }
  $('cidr').addEventListener('input', subnet); subnet();

  /* ── 4. contact ───────────────────────────────────────────
     the address is put together here so spam bots do not find it in the source */
  var addr = ['afiq', 'afiqz.com'].join('@'), form = $('form'), send = $('send');
  document.querySelectorAll('.em').forEach(function (a) { a.href = 'mailto:' + addr; a.textContent = addr; });
  form.action = 'https://formsubmit.co/' + addr;
  if (navigator.clipboard) {
    $('copy').hidden = false;
    $('copy').addEventListener('click', function () {
      var b = this, done = function (t) { b.textContent = t; setTimeout(function () { b.textContent = 'Copy address'; }, 2000); };
      navigator.clipboard.writeText(addr).then(function () { done('Copied'); }, function () { done('Could not copy'); });
    });
  }
  if (new URLSearchParams(location.search).has('sent')) {
    $('sent').textContent = 'Message sent. Thank you, I will reply soon.'; $('sent').hidden = false;
    history.replaceState(null, '', location.pathname + location.hash);
  }
  form.addEventListener('submit', function () { send.disabled = true; send.textContent = 'Sending…'; });
  addEventListener('pageshow', function () { send.disabled = false; send.textContent = 'Send message'; });
  onScroll();
})();
