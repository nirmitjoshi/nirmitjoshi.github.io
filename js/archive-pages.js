/* ==========================================================================
   Public Health & Intake Archive (/health.html & /meds.html)
   - Apple Health-style chart cards (headline metric + crisp SVG + wrapping .chart-readout)
   - Strict 12h AM/PM time formatting + dd-mm-yyyy dates
   - Zero mobile horizontal overflow
   ========================================================================== */

(function () {
  'use strict';

  var isLocalDev = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
  var params = isLocalDev ? new URLSearchParams(window.location.search) : new URLSearchParams();
  var apiBase = (params.get('api') || '').replace(/\/+$/, '');
  var PIRU_ACTIVE_FLOOR = 0.03;
  var IST_OFFSET_MIN = 330;
  var IST_OFFSET_MS = IST_OFFSET_MIN * 60000;
  var scrubCleanups = [];

  function pad2(n) { return n < 10 ? '0' + n : '' + n; }

  function formatTime12(h, m) {
    var p = h >= 12 ? 'PM' : 'AM';
    var h12 = h % 12;
    if (h12 === 0) h12 = 12;
    return h12 + ':' + pad2(m) + ' ' + p;
  }

  function istParts(raw) {
    var ms;
    if (raw === undefined || raw === null) {
      ms = Date.now();
    } else if (typeof raw === 'number') {
      ms = raw;
    } else {
      ms = parseTakenMs(raw);
    }
    if (isNaN(ms)) return null;
    var d = new Date(ms + IST_OFFSET_MS);
    var y = d.getUTCFullYear(), m = d.getUTCMonth(), day = d.getUTCDate();
    var ws = d.getUTCDay();
    return {
      year: y,
      month: m,
      day: day,
      hours: d.getUTCHours(),
      minutes: d.getUTCMinutes(),
      weekdaySun0: ws,
      ymd: y + '-' + pad2(m + 1) + '-' + pad2(day),
      ms: ms
    };
  }

  function formatDateDMY12(raw) {
    if (!raw) return '';
    var p = istParts(raw);
    if (!p) return String(raw);
    return pad2(p.day) + '-' + pad2(p.month + 1) + '-' + p.year + ' ' + formatTime12(p.hours, p.minutes);
  }

  function toYMD(d) {
    var p = istParts(d);
    return p ? p.ymd : '';
  }

  function escHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function safeColor(c) {
    var s = String(c || '').trim();
    return /^#[0-9a-fA-F]{3,8}$/.test(s) ? s : '#7c5894';
  }

  function fmtSleepHM(mins) {
    if (mins == null || !isFinite(mins)) return '-';
    var m = Math.round(mins);
    return Math.floor(m / 60) + 'h ' + pad2(m % 60) + 'm';
  }

  function avgNum(arr) {
    var v = arr.filter(function (x) { return x != null && isFinite(x); });
    if (!v.length) return null;
    return v.reduce(function (a, b) { return a + b; }, 0) / v.length;
  }

  function piruKe(hlHours) { return Math.LN2 / Math.max(0.05, hlHours || 5.0); }
  function piruKa(sub, ke) { return (sub && Number(sub.ka) > 0) ? Number(sub.ka) : (4 * ke); }

  function piruFractionRemaining(dtHours, ka, ke) {
    if (dtHours < 0) return 0;
    if (dtHours === 0 || ka <= 0 || ke <= 0) return 1;
    if (Math.abs(ka - ke) < 1e-10) {
      return Math.min(1, Math.max(0, (1 + ke * dtHours) * Math.exp(-ke * dtHours)));
    }
    var raw = (ka * Math.exp(-ke * dtHours) - ke * Math.exp(-ka * dtHours)) / (ka - ke);
    return Math.min(1, Math.max(0, raw));
  }

  function piruHoursUntilRemaining(floor, ka, ke) {
    if (ke <= 0 || ka <= 0 || floor <= 0 || floor >= 1) return null;
    var lo = 0, hi = Math.LN2 / ke, doublings = 0;
    while (piruFractionRemaining(hi, ka, ke) > floor) {
      lo = hi; hi *= 2; doublings++;
      if (doublings > 60) return null;
    }
    for (var i = 0; i < 60 && (hi - lo) > (0.5 / 60); i++) {
      var mid = (lo + hi) / 2;
      if (piruFractionRemaining(mid, ka, ke) > floor) lo = mid;
      else hi = mid;
    }
    return hi;
  }

  function parseTakenMs(raw) {
    if (raw == null || raw === '') return NaN;
    if (typeof raw === 'number') return raw;
    if (raw instanceof Date) return raw.getTime();
    var s = String(raw).trim();
    var m = s.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?$/);
    if (m) return Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0)) - IST_OFFSET_MS;
    var ymdOnly = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (ymdOnly) return Date.UTC(+ymdOnly[1], +ymdOnly[2] - 1, +ymdOnly[3], 0, 0, 0) - IST_OFFSET_MS;
    return Date.parse(s);
  }

  function fmtAmt(v) {
    if (v >= 100) return Math.round(v).toLocaleString();
    if (v >= 10) return (Math.round(v * 10) / 10).toString();
    return (Math.round(v * 100) / 100).toString();
  }

  function fmtAgo(hours) {
    if (hours < (1 / 60)) return 'just now';
    if (hours < 1) return Math.floor(hours * 60) + 'm ago';
    if (hours < 24) return Math.floor(hours) + 'h ago';
    return Math.floor(hours / 24) + 'd ago';
  }

  function fmtUntil(ms, nowMs) {
    var p = istParts(ms);
    var np = istParts(nowMs || Date.now());
    if (!p || !np) return '';
    if (p.ymd === np.ymd) {
      return formatTime12(p.hours, p.minutes);
    }
    if ((ms - np.ms) < 6 * 86400000) {
      var wd = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][p.weekdaySun0];
      return wd + ', ' + formatTime12(p.hours, p.minutes);
    }
    return pad2(p.day) + '-' + pad2(p.month + 1) + '-' + p.year;
  }

  function findHitIndexAt(hitCenters, vx) {
    var lo = 0, hi = hitCenters.length - 1;
    while (lo <= hi) {
      var mid = (lo + hi) >> 1;
      var e = hitCenters[mid];
      if (vx < e.x1) hi = mid - 1;
      else if (vx > e.x2) lo = mid + 1;
      else return mid;
    }
    var bestIdx = Math.max(0, Math.min(hitCenters.length - 1, lo));
    if (hi >= 0 && Math.abs(hitCenters[hi].x - vx) < Math.abs(hitCenters[bestIdx].x - vx)) {
      bestIdx = hi;
    }
    return bestIdx;
  }

  function bindPubScrub(root) {
    if (root.id === 'public-health-body') {
      while (scrubCleanups.length) {
        scrubCleanups.pop()();
      }
    }
    root.querySelectorAll('.scrub-svg').forEach(function (svg) {
      var target = document.getElementById(svg.dataset.target);
      var cursor = svg.querySelector('.scrub-cursor');
      var hits = Array.prototype.slice.call(svg.querySelectorAll('.chart-hit'));
      if (!hits.length) return;

      svg.setAttribute('tabindex', '0');
      svg.setAttribute('role', 'img');
      if (!svg.getAttribute('aria-label')) svg.setAttribute('aria-label', 'Interactive chart');

      var vb = (svg.getAttribute('viewBox') || '0 0 620 140').split(/\s+/).map(Number);
      var vbW = vb[2] || 620;
      var hitCenters = hits.map(function (g) {
        var r = g.querySelector('rect');
        var rx = r ? (Number(r.getAttribute('x')) || 0) : 0;
        var rw = r ? (Number(r.getAttribute('width')) || 0) : 0;
        var cx = g.dataset.x ? Number(g.dataset.x) : (rx + rw / 2);
        return { g: g, x: cx, x1: r ? rx : cx, x2: r ? (rx + rw) : cx };
      }).sort(function (a, b) { return a.x1 - b.x1 || a.x - b.x; });

      var activeIdx = -1;
      var cachedRect = null;
      var rafPending = false;
      var pendingClientX = null;

      var invalidateRect = function () { cachedRect = null; };
      window.addEventListener('resize', invalidateRect);
      window.addEventListener('scroll', invalidateRect, { passive: true });
      scrubCleanups.push(function () {
        window.removeEventListener('resize', invalidateRect);
        window.removeEventListener('scroll', invalidateRect);
      });

      var activateIndex = function (idx) {
        if (idx < 0 || idx >= hitCenters.length || idx === activeIdx) return;
        if (activeIdx >= 0 && hitCenters[activeIdx]) {
          hitCenters[activeIdx].g.classList.remove('is-active');
        }
        activeIdx = idx;
        var entry = hitCenters[idx];
        svg.classList.add('is-scrubbing');
        entry.g.classList.add('is-active');
        if (target) {
          var eb = target.querySelector('.chart-head-eyebrow');
          var vl = target.querySelector('.chart-head-val');
          var sb = target.querySelector('.chart-head-sub');
          if (eb && vl) {
            eb.textContent = entry.g.dataset.eyebrow || eb.dataset.default || '';
            vl.textContent = entry.g.dataset.val || vl.dataset.default || '';
            if (sb) sb.textContent = entry.g.dataset.sub != null ? entry.g.dataset.sub : (sb.dataset.default || '');
          } else {
            target.textContent = entry.g.dataset.readout || target.dataset.default || '';
          }
        }
        if (cursor) {
          cursor.setAttribute('x1', entry.x.toFixed(1));
          cursor.setAttribute('x2', entry.x.toFixed(1));
          cursor.style.display = '';
        }
      };

      var reset = function () {
        if (activeIdx >= 0 && hitCenters[activeIdx]) {
          hitCenters[activeIdx].g.classList.remove('is-active');
        }
        activeIdx = -1;
        svg.classList.remove('is-scrubbing');
        if (target) {
          var eb = target.querySelector('.chart-head-eyebrow');
          var vl = target.querySelector('.chart-head-val');
          var sb = target.querySelector('.chart-head-sub');
          if (eb && vl) {
            eb.textContent = eb.dataset.default || '';
            vl.textContent = vl.dataset.default || '';
            if (sb) sb.textContent = sb.dataset.default || '';
          } else if (target.dataset.default) {
            target.textContent = target.dataset.default;
          }
        }
        if (cursor) cursor.style.display = 'none';
      };

      var flushScrub = function () {
        rafPending = false;
        if (pendingClientX === null) return;
        if (!cachedRect) cachedRect = svg.getBoundingClientRect();
        if (!cachedRect.width) return;
        var vx = ((pendingClientX - cachedRect.left) / cachedRect.width) * vbW;
        activateIndex(findHitIndexAt(hitCenters, vx));
      };

      var scheduleScrub = function (clientX) {
        pendingClientX = clientX;
        if (!rafPending) {
          rafPending = true;
          requestAnimationFrame(flushScrub);
        }
      };

      var isPointerDown = false;
      svg.addEventListener('pointerdown', function (e) {
        isPointerDown = true;
        cachedRect = svg.getBoundingClientRect();
        scheduleScrub(e.clientX);
      });
      svg.addEventListener('pointermove', function (e) {
        if (e.pointerType === 'mouse' || isPointerDown) {
          scheduleScrub(e.clientX);
        }
      });
      svg.addEventListener('pointerup', function () { isPointerDown = false; });
      svg.addEventListener('pointercancel', function () { isPointerDown = false; });
      svg.addEventListener('mouseenter', function () { cachedRect = svg.getBoundingClientRect(); });
      svg.addEventListener('mouseleave', function () { isPointerDown = false; pendingClientX = null; reset(); });
      svg.addEventListener('touchstart', function (e) {
        cachedRect = svg.getBoundingClientRect();
        if (e.touches && e.touches[0]) scheduleScrub(e.touches[0].clientX);
      }, { passive: true });
      svg.addEventListener('touchmove', function (e) {
        if (e.touches && e.touches[0]) scheduleScrub(e.touches[0].clientX);
      }, { passive: true });
      svg.addEventListener('keydown', function (e) {
        if (e.key === 'ArrowRight') {
          e.preventDefault();
          activateIndex(activeIdx < 0 ? 0 : Math.min(hitCenters.length - 1, activeIdx + 1));
        } else if (e.key === 'ArrowLeft') {
          e.preventDefault();
          activateIndex(activeIdx < 0 ? hitCenters.length - 1 : Math.max(0, activeIdx - 1));
        } else if (e.key === 'Home') {
          e.preventDefault();
          activateIndex(0);
        } else if (e.key === 'End') {
          e.preventDefault();
          activateIndex(hitCenters.length - 1);
        } else if (e.key === 'Escape') {
          reset();
        }
      });
      svg.addEventListener('blur', reset);
    });
  }

  /* ========================================================================
     Apple Health-Style Chart Builders (Public /health.html)
     ======================================================================== */

  function chartCard(title, rangeTag, eyebrow, headlineVal, headlineSub, svgHtml, headId, legendHtml) {
    return (
      '<div class="pbox pbox--telemetry" style="margin-bottom:14px;">' +
        '<div class="pbox-header">' +
          '<span class="pbox-title"><span class="pbox-pip pbox-pip--square" aria-hidden="true"></span><span>' + title + '</span></span>' +
          '<span class="pbox-actions"><span class="pbox-meta">' + escHtml(rangeTag) + '</span></span>' +
        '</div>' +
        '<div class="meds-chart-body">' +
          '<div class="chart-head" id="' + headId + '" aria-live="polite">' +
            '<div>' +
              '<div class="chart-head-eyebrow" data-default="' + escHtml(eyebrow) + '">' + escHtml(eyebrow) + '</div>' +
              '<div class="chart-head-val" data-default="' + escHtml(headlineVal) + '">' + escHtml(headlineVal) + '</div>' +
            '</div>' +
            '<div class="chart-head-sub" data-default="' + escHtml(headlineSub || '') + '">' + escHtml(headlineSub || '') + '</div>' +
          '</div>' +
          svgHtml +
          (legendHtml ? '<div style="display:flex;flex-wrap:wrap;gap:12px;margin-top:8px;">' + legendHtml + '</div>' : '') +
        '</div>' +
      '</div>'
    );
  }

  function buildSleepCard(rows, days) {
    var list = (rows || []).filter(function (d) { return d.sleepMin != null && d.sleepMin > 0; });
    if (!list.length) return '';
    var W = 620, H = 152, padL = 38, padR = 12, padT = 12, padB = 24;
    var plotW = W - padL - padR, plotH = H - padT - padB;
    var rawMaxH = Math.max.apply(null, list.map(function (r) { return r.sleepMin / 60; }));
    var maxH = Math.max(9, Math.ceil(rawMaxH / 3) * 3);
    var slotW = plotW / list.length, barW = Math.max(6, Math.min(28, slotW * 0.58));
    var yOf = function (hrs) { return padT + plotH - (Math.min(maxH, hrs) / maxH) * plotH; };
    var targetY = yOf(7.5).toFixed(1);

    var gridTicks = [];
    for (var gh = 0; gh <= maxH; gh += 3) gridTicks.push(gh);
    var grid = gridTicks.map(function (h) {
      var y = yOf(h).toFixed(1);
      return '<line x1="' + padL + '" x2="' + (W - padR) + '" y1="' + y + '" y2="' + y + '" stroke="#ece0eb" stroke-width="1"/>' +
        (h > 0 ? '<text x="2" y="' + (Number(y) + 3.5) + '" fill="#9a86a2" font-family="Geist Mono, monospace" font-size="10">' + h + 'h</text>' : '');
    }).join('');

    var bars = list.map(function (r, i) {
      var x = padL + i * slotW + (slotW - barW) / 2;
      var dH = (r.deepMin || 0) / 60, rH = (r.remMin || 0) / 60, lH = (r.lightMin || 0) / 60;
      var segs = '';
      if (dH + rH + lH > 0) {
        var cur = 0;
        [[dH, '#5c6a94', '1'], [rH, '#7c5894', '1'], [lH, '#b45372', '0.55']].forEach(function (t) {
          if (t[0] <= 0) return;
          var y1 = yOf(cur + t[0]), y0 = yOf(cur);
          segs += '<rect x="' + x.toFixed(1) + '" y="' + y1.toFixed(1) + '" width="' + barW.toFixed(1) + '" height="' + Math.max(1, y0 - y1).toFixed(1) + '" fill="' + t[1] + '" fill-opacity="' + t[2] + '"/>';
          cur += t[0];
        });
      } else {
        var yT = yOf(r.sleepMin / 60);
        segs = '<rect x="' + x.toFixed(1) + '" y="' + yT.toFixed(1) + '" width="' + barW.toFixed(1) + '" height="' + Math.max(1, padT + plotH - yT).toFixed(1) + '" fill="#7c5894" fill-opacity="0.65"/>';
      }
      var step = list.length <= 7 ? 1 : (list.length <= 14 ? 2 : (list.length <= 35 ? 6 : 15));
      var p = r.date.split('-');
      var lbl = (i % step === 0 || i === list.length - 1)
        ? '<text x="' + (x + barW / 2).toFixed(1) + '" y="' + (H - 5) + '" text-anchor="middle" fill="#9a86a2" font-family="Geist Mono, monospace" font-size="10.5">' + p[2] + '-' + p[1] + '</text>' : '';
      var subStr = (dH + rH + lH > 0) ? ('deep ' + fmtSleepHM(r.deepMin) + ' · rem ' + fmtSleepHM(r.remMin) + ' · light ' + fmtSleepHM(r.lightMin)) : '';
      return '<g class="chart-hit" data-eyebrow="' + escHtml(p[2] + '-' + p[1] + '-' + p[0]) + '" data-val="' + escHtml(fmtSleepHM(r.sleepMin)) + '" data-sub="' + escHtml(subStr) + '" style="cursor:pointer;"><rect x="' + (padL + i * slotW).toFixed(1) + '" y="' + padT + '" width="' + slotW.toFixed(1) + '" height="' + plotH + '" fill="transparent"/>' + segs + lbl + '</g>';
    }).join('');

    var svg = '<svg class="scrub-svg" data-target="pub-sleep-ro" aria-label="Sleep stages chart" viewBox="0 0 ' + W + ' ' + H + '" style="width:100%;height:auto;display:block;touch-action:pan-y;">' +
      grid +
      '<line x1="' + padL + '" x2="' + (W - padR) + '" y1="' + targetY + '" y2="' + targetY + '" stroke="#b45372" stroke-opacity="0.55" stroke-dasharray="3 3"/>' +
      '<text x="' + (W - padR) + '" y="' + (Number(targetY) - 4) + '" text-anchor="end" fill="#b45372" font-family="Geist Mono, monospace" font-size="10" paint-order="stroke" stroke="#fefafd" stroke-width="3">7.5h goal</text>' +
      bars + '</svg>';

    var avgSleep = avgNum(list.map(function (r) { return r.sleepMin; }));
    var avgDeep = avgNum(list.map(function (r) { return r.deepMin; }));
    var avgRem = avgNum(list.map(function (r) { return r.remMin; }));
    var avgLight = avgNum(list.map(function (r) { return r.lightMin; }));
    var sub = (avgDeep != null && avgRem != null) ? ('deep ' + fmtSleepHM(avgDeep) + ' · rem ' + fmtSleepHM(avgRem) + (avgLight != null ? (' · light ' + fmtSleepHM(avgLight)) : '')) : (list.length + ' nights');
    var leg = '<span style="font-family:Geist Mono,monospace;font-size:0.7rem;color:#756180;"><span class="tab-dot" style="background:#5c6a94;margin-right:4px;"></span>deep</span>' +
      '<span style="font-family:Geist Mono,monospace;font-size:0.7rem;color:#756180;"><span class="tab-dot" style="background:#7c5894;margin-right:4px;"></span>rem</span>' +
      '<span style="font-family:Geist Mono,monospace;font-size:0.7rem;color:#756180;"><span class="tab-dot" style="background:#b45372;opacity:0.55;margin-right:4px;"></span>light</span>';

    return chartCard('sleep stages', days + 'd', list.length > 1 ? 'daily average' : 'latest night', fmtSleepHM(avgSleep), sub, svg, 'pub-sleep-ro', leg);
  }

  function buildRecoveryCard(rows, days) {
    var list = (rows || []).filter(function (d) { return d.recovery != null; });
    if (!list.length) return '';
    var W = 620, H = 132, padL = 44, padR = 12, padT = 12, padB = 24;
    var plotW = W - padL - padR, plotH = H - padT - padB;
    var slotW = plotW / list.length, barW = Math.max(6, Math.min(26, slotW * 0.56));
    var yOf = function (v) { return padT + plotH - (Math.min(100, Math.max(0, v)) / 100) * plotH; };
    var zoneCol = function (v) { return v >= 67 ? '#52807a' : (v >= 34 ? '#b06722' : '#b45372'); };

    var grid = [0, 34, 67, 100].map(function (v) {
      var y = yOf(v).toFixed(1);
      return '<line x1="' + padL + '" x2="' + (W - padR) + '" y1="' + y + '" y2="' + y + '" stroke="#ece0eb" stroke-width="1"' + (v === 34 || v === 67 ? ' stroke-dasharray="3 3"' : '') + '/>' +
        '<text x="2" y="' + (Number(y) + 3.5) + '" fill="#9a86a2" font-family="Geist Mono, monospace" font-size="10">' + v + '%</text>';
    }).join('');

    var bars = list.map(function (r, i) {
      var x = padL + i * slotW + (slotW - barW) / 2;
      var y = yOf(r.recovery);
      var col = zoneCol(r.recovery);
      var step = list.length <= 7 ? 1 : (list.length <= 14 ? 2 : (list.length <= 35 ? 6 : 15));
      var p = r.date.split('-');
      var lbl = (i % step === 0 || i === list.length - 1)
        ? '<text x="' + (x + barW / 2).toFixed(1) + '" y="' + (H - 5) + '" text-anchor="middle" fill="#9a86a2" font-family="Geist Mono, monospace" font-size="10.5">' + p[2] + '-' + p[1] + '</text>' : '';
      var subParts = [];
      if (r.hrv != null) subParts.push('hrv ' + Math.round(r.hrv) + ' ms');
      if (r.rhr != null) subParts.push('rhr ' + Math.round(r.rhr) + ' bpm');
      return '<g class="chart-hit" data-eyebrow="' + escHtml(p[2] + '-' + p[1] + '-' + p[0]) + '" data-val="' + r.recovery + '%" data-sub="' + escHtml(subParts.join(' · ')) + '" style="cursor:pointer;">' +
        '<rect x="' + (padL + i * slotW).toFixed(1) + '" y="' + padT + '" width="' + slotW.toFixed(1) + '" height="' + plotH + '" fill="transparent"/>' +
        '<rect x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '" width="' + barW.toFixed(1) + '" height="' + Math.max(2, padT + plotH - y).toFixed(1) + '" fill="' + col + '" fill-opacity="0.72"/>' +
        lbl + '</g>';
    }).join('');

    var svg = '<svg class="scrub-svg" data-target="pub-rec-ro" aria-label="Recovery percentage chart" viewBox="0 0 ' + W + ' ' + H + '" style="width:100%;height:auto;display:block;touch-action:pan-y;">' +
      grid + bars + '</svg>';

    var avgRec = avgNum(list.map(function (r) { return r.recovery; }));
    var avgRecRounded = Math.round(avgRec);
    var sub = avgRecRounded >= 67 ? 'green zone (67-100%)' : (avgRecRounded >= 34 ? 'yellow zone (34-66%)' : 'red zone (<34%)');
    return chartCard('recovery', days + 'd', list.length > 1 ? 'average' : 'latest', avgRecRounded + '%', sub, svg, 'pub-rec-ro', '');
  }

  function buildHrvRhrCard(rows, days) {
    var list = (rows || []).filter(function (d) { return d.hrv != null || d.rhr != null; });
    if (!list.length) return '';
    var W = 620, H = 144, padL = 42, padR = 42, padT = 20, padB = 24;
    var plotW = W - padL - padR, plotH = H - padT - padB;
    var insetX = list.length <= 2 ? 48 : 8;
    var xOf = function (i) {
      return list.length === 1
        ? (padL + plotW / 2)
        : (padL + insetX + (i / (list.length - 1)) * (plotW - 2 * insetX));
    };
    var hv = list.map(function (r) { return r.hrv; }).filter(function (v) { return v != null; });
    var rv = list.map(function (r) { return r.rhr; }).filter(function (v) { return v != null; });
    // Offset 1-day scales so HRV and RHR dots never stack on the exact same pixel
    var hMin = hv.length ? Math.max(0, Math.min.apply(null, hv) - (hv.length === 1 ? 14 : 10)) : 0;
    var hMax = hv.length ? Math.max.apply(null, hv) + (hv.length === 1 ? 6 : 10) : 100;
    var rMin = rv.length ? Math.max(30, Math.min.apply(null, rv) - (rv.length === 1 ? 6 : 5)) : 40;
    var rMax = rv.length ? Math.max.apply(null, rv) + (rv.length === 1 ? 14 : 5) : 90;
    var yH = function (v) { return padT + plotH - ((v - hMin) / Math.max(1, hMax - hMin)) * plotH; };
    var yR = function (v) { return padT + plotH - ((v - rMin) / Math.max(1, rMax - rMin)) * plotH; };

    var hPts = [], rPts = [], dots = '', hits = '';
    list.forEach(function (r, i) {
      var xn = xOf(i);
      var x = xn.toFixed(1);
      if (r.hrv != null) { var yh = yH(r.hrv); hPts.push(x + ',' + yh.toFixed(1)); dots += '<rect x="' + (xn - 3).toFixed(1) + '" y="' + (yh - 3).toFixed(1) + '" width="6" height="6" fill="#7c5894"/>'; }
      if (r.rhr != null) { var yr = yR(r.rhr); rPts.push(x + ',' + yr.toFixed(1)); dots += '<rect x="' + (xn - 3).toFixed(1) + '" y="' + (yr - 3).toFixed(1) + '" width="6" height="6" fill="#b45372"/>'; }
      var hx1 = i === 0 ? padL : ((xOf(i - 1) + xn) / 2);
      var hx2 = i === list.length - 1 ? (W - padR) : ((xn + xOf(i + 1)) / 2);
      var p = r.date.split('-');
      var vStr = (r.hrv != null ? (Math.round(r.hrv) + ' ms') : '-') + ' · ' + (r.rhr != null ? (Math.round(r.rhr) + ' bpm') : '-');
      var sStr = r.recovery != null ? ('recovery ' + r.recovery + '%') : '';
      hits += '<g class="chart-hit" data-x="' + x + '" data-eyebrow="' + escHtml(p[2] + '-' + p[1] + '-' + p[0]) + '" data-val="' + escHtml(vStr) + '" data-sub="' + escHtml(sStr) + '" style="cursor:pointer;"><rect x="' + hx1.toFixed(1) + '" y="' + padT + '" width="' + Math.max(1, hx2 - hx1).toFixed(1) + '" height="' + plotH + '" fill="transparent"/></g>';
    });
    var lbls = list.map(function (r, i) {
      var step = list.length <= 7 ? 1 : (list.length <= 14 ? 2 : (list.length <= 35 ? 6 : 15));
      if (i % step !== 0 && i !== list.length - 1) return '';
      var p = r.date.split('-');
      return '<text x="' + xOf(i).toFixed(1) + '" y="' + (H - 5) + '" text-anchor="middle" fill="#9a86a2" font-family="Geist Mono, monospace" font-size="10.5">' + p[2] + '-' + p[1] + '</text>';
    }).join('');

    var svg = '<svg class="scrub-svg" data-target="pub-hrv-ro" aria-label="HRV and resting heart rate chart" viewBox="0 0 ' + W + ' ' + H + '" style="width:100%;height:auto;display:block;touch-action:pan-y;">' +
      '<line x1="' + padL + '" x2="' + (W - padR) + '" y1="' + (padT + plotH) + '" y2="' + (padT + plotH) + '" stroke="#dcc7da" stroke-width="1"/>' +
      '<line x1="' + padL + '" x2="' + (W - padR) + '" y1="' + (padT + plotH / 2).toFixed(1) + '" y2="' + (padT + plotH / 2).toFixed(1) + '" stroke="#ece0eb" stroke-width="1" stroke-dasharray="3 3"/>' +
      (hv.length ? '<text x="2" y="11" fill="#7c5894" font-family="Geist Mono, monospace" font-size="10" font-weight="500">ms</text><text x="2" y="' + (padT + 5) + '" fill="#7c5894" font-family="Geist Mono, monospace" font-size="10">' + Math.round(hMax) + '</text><text x="2" y="' + (padT + plotH) + '" fill="#7c5894" font-family="Geist Mono, monospace" font-size="10">' + Math.round(hMin) + '</text>' : '') +
      (rv.length ? '<text x="' + (W - 2) + '" y="11" text-anchor="end" fill="#b45372" font-family="Geist Mono, monospace" font-size="10" font-weight="500">bpm</text><text x="' + (W - 2) + '" y="' + (padT + 5) + '" text-anchor="end" fill="#b45372" font-family="Geist Mono, monospace" font-size="10">' + Math.round(rMax) + '</text><text x="' + (W - 2) + '" y="' + (padT + plotH) + '" text-anchor="end" fill="#b45372" font-family="Geist Mono, monospace" font-size="10">' + Math.round(rMin) + '</text>' : '') +
      '<line class="scrub-cursor" x1="0" x2="0" y1="' + padT + '" y2="' + (padT + plotH) + '" stroke="#9c7598" stroke-width="1" stroke-dasharray="2 2" style="display:none;"/>' +
      (hPts.length >= 2 ? '<path d="M ' + hPts.join(' L ') + '" fill="none" stroke="#7c5894" stroke-width="1.8" stroke-linejoin="round"/>' : '') +
      (rPts.length >= 2 ? '<path d="M ' + rPts.join(' L ') + '" fill="none" stroke="#b45372" stroke-width="1.6" stroke-dasharray="4 2" stroke-linejoin="round"/>' : '') +
      dots + lbls + hits + '</svg>';

    var avgH = avgNum(hv), avgR = avgNum(rv);
    var val = (avgH != null ? (Math.round(avgH) + ' ms') : '-') + ' · ' + (avgR != null ? (Math.round(avgR) + ' bpm') : '-');
    var leg = '<span style="font-family:Geist Mono,monospace;font-size:0.7rem;color:#756180;"><span class="tab-dot" style="background:#7c5894;margin-right:4px;"></span>hrv (ms)</span>' +
      '<span style="font-family:Geist Mono,monospace;font-size:0.7rem;color:#756180;"><span class="tab-dot" style="background:#b45372;margin-right:4px;"></span>rhr (bpm)</span>';
    return chartCard('hrv & rhr', days + 'd', list.length > 1 ? 'average' : 'latest', val, '', svg, 'pub-hrv-ro', leg);
  }

  function sportColor(kind) {
    var k = String(kind || '').toLowerCase();
    if (k === 'gym') return '#7c5894';
    if (k === 'football') return '#52807a';
    if (k === 'running') return '#b06722';
    if (k === 'cycling' || k === 'walking' || k === 'swimming') return '#5c6a94';
    if (k === 'hiit') return '#b45372';
    return '#8d6189';
  }

  function buildActivityCard(rows, days) {
    var list = (rows || []).filter(function (d) { return (d.activeKcal != null && d.activeKcal > 0) || (d.workoutMin != null && d.workoutMin > 0) || (d.steps != null && d.steps > 0); });
    if (!list.length) return '';
    var useKcal = list.some(function (d) { return d.activeKcal != null && d.activeKcal > 0; });
    var useWorkout = !useKcal && list.some(function (d) { return d.workoutMin != null && d.workoutMin > 0; });
    var hasWorkoutPips = !useWorkout && list.some(function (d) { return d.workoutMin != null && d.workoutMin > 0; });
    var pipSports = [];
    var pipSportSeen = {};
    var valFn = function (d) { return useKcal ? (d.activeKcal || 0) : (useWorkout ? (d.workoutMin || 0) : (d.steps || 0)); };
    var unitLbl = useKcal ? 'kcal' : (useWorkout ? 'min' : 'steps');
    var fmtAxisTick = function (n) {
      if (!useKcal && !useWorkout && n >= 1000) return (n / 1000).toFixed(n % 1000 === 0 ? 0 : 1) + 'k';
      return String(Math.round(n));
    };
    var W = 620, H = 136, padL = 48, padR = 12, padT = 20, padB = 24;
    var plotW = W - padL - padR, plotH = H - padT - padB;
    var rawMax = Math.max.apply(null, list.map(valFn));
    var maxV = useKcal
      ? Math.max(500, Math.ceil((rawMax * 1.15) / 100) * 100)
      : (useWorkout
          ? Math.max(60, Math.ceil((rawMax * 1.15) / 30) * 30)
          : Math.max(5000, Math.ceil((rawMax * 1.15) / 1000) * 1000));
    var slotW = plotW / list.length, barW = Math.max(6, Math.min(26, slotW * 0.56));
    var bars = list.map(function (r, i) {
      var v = valFn(r);
      var x = padL + i * slotW + (slotW - barW) / 2;
      var y = padT + plotH - (v / maxV) * plotH;
      var p = r.date.split('-');
      var step = list.length <= 7 ? 1 : (list.length <= 14 ? 2 : (list.length <= 35 ? 6 : 15));
      var lbl = (i % step === 0 || i === list.length - 1)
        ? '<text x="' + (x + barW / 2).toFixed(1) + '" y="' + (H - 5) + '" text-anchor="middle" fill="#9a86a2" font-family="Geist Mono, monospace" font-size="10.5">' + p[2] + '-' + p[1] + '</text>' : '';
      var valStr = useKcal ? (Math.round(v) + ' kcal') : (useWorkout ? (Math.round(v) + ' min') : (Math.round(v).toLocaleString() + ' steps'));
      var subParts = [];
      if (useKcal || useWorkout) {
        if (r.steps != null) subParts.push(Math.round(r.steps).toLocaleString() + ' steps');
      } else if (r.activeKcal != null) {
        subParts.push(Math.round(r.activeKcal) + ' kcal');
      }
      var workoutPip = '';
      if (!useWorkout && r.workoutMin != null && r.workoutMin > 0) {
        var wkList = Array.isArray(r.workouts) ? r.workouts : [];
        var kinds = [];
        var kindSeen = {};
        wkList.forEach(function (w) {
          var wk = w.kind || 'workout';
          var wl = w.label || wk;
          if (!kindSeen[wk]) { kindSeen[wk] = true; kinds.push(wk); }
          if (!pipSportSeen[wk]) { pipSportSeen[wk] = true; pipSports.push({ kind: wk, label: wl }); }
        });
        if (!kinds.length) kinds.push('workout');
        var segW = barW / kinds.length;
        workoutPip = kinds.map(function (wk, ki) {
          return '<rect x="' + (x + ki * segW).toFixed(1) + '" y="' + (y - 6).toFixed(1) + '" width="' + segW.toFixed(1) + '" height="3" fill="' + sportColor(wk) + '"/>';
        }).join('');
        if (wkList.length === 1) {
          subParts.push((wkList[0].label || wkList[0].kind || 'workout') + ' ' + Math.round(r.workoutMin) + 'm');
        } else if (wkList.length > 1) {
          subParts.push(wkList.map(function (w) { return (w.label || w.kind || 'workout') + ' ' + Math.round(w.durMin || 0) + 'm'; }).join(' · '));
        } else {
          subParts.push('workout ' + Math.round(r.workoutMin) + 'm');
        }
      }
      return '<g class="chart-hit" data-eyebrow="' + escHtml(p[2] + '-' + p[1] + '-' + p[0]) + '" data-val="' + escHtml(valStr) + '" data-sub="' + escHtml(subParts.join(' · ')) + '" style="cursor:pointer;"><rect x="' + (padL + i * slotW).toFixed(1) + '" y="' + padT + '" width="' + slotW.toFixed(1) + '" height="' + plotH + '" fill="transparent"/><rect x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '" width="' + barW.toFixed(1) + '" height="' + Math.max(2, padT + plotH - y).toFixed(1) + '" fill="#b06722" fill-opacity="0.65"/>' + workoutPip + lbl + '</g>';
    }).join('');
    var svg = '<svg class="scrub-svg" data-target="pub-act-ro" aria-label="Activity chart" viewBox="0 0 ' + W + ' ' + H + '" style="width:100%;height:auto;display:block;touch-action:pan-y;">' +
      '<line x1="' + padL + '" x2="' + (W - padR) + '" y1="' + (padT + plotH) + '" y2="' + (padT + plotH) + '" stroke="#dcc7da" stroke-width="1"/>' +
      '<line x1="' + padL + '" x2="' + (W - padR) + '" y1="' + (padT + plotH / 2).toFixed(1) + '" y2="' + (padT + plotH / 2).toFixed(1) + '" stroke="#ece0eb" stroke-width="1" stroke-dasharray="3 3"/>' +
      '<text x="2" y="11" fill="#9a86a2" font-family="Geist Mono, monospace" font-size="10">' + unitLbl + '</text>' +
      '<text x="2" y="' + (padT + 5) + '" fill="#9a86a2" font-family="Geist Mono, monospace" font-size="10">' + fmtAxisTick(maxV) + '</text>' +
      '<text x="2" y="' + (padT + plotH / 2 + 3.5).toFixed(1) + '" fill="#9a86a2" font-family="Geist Mono, monospace" font-size="10">' + fmtAxisTick(maxV / 2) + '</text>' +
      bars + '</svg>';
    var avg = avgNum(list.map(valFn));
    var avgSteps = avgNum(list.map(function (r) { return r.steps; }));
    var headVal = useKcal ? (Math.round(avg) + ' kcal') : (useWorkout ? (Math.round(avg) + ' min') : (Math.round(avg).toLocaleString() + ' steps'));
    var headSub = (useKcal || useWorkout) && avgSteps != null ? (Math.round(avgSteps).toLocaleString() + ' avg steps') : '';
    var leg = '';
    if (hasWorkoutPips) {
      var actLegParts = ['<span style="font-family:Geist Mono,monospace;font-size:0.7rem;color:#756180;"><span class="tab-dot" style="background:#b06722;opacity:0.65;margin-right:4px;"></span>' + (useKcal ? 'active kcal' : 'steps') + '</span>'];
      if (pipSports.length) {
        pipSports.forEach(function (sp) {
          actLegParts.push('<span style="font-family:Geist Mono,monospace;font-size:0.7rem;color:#756180;"><span class="tab-dot" style="background:' + sportColor(sp.kind) + ';margin-right:4px;"></span>' + escHtml(sp.label) + '</span>');
        });
      } else {
        actLegParts.push('<span style="font-family:Geist Mono,monospace;font-size:0.7rem;color:#756180;"><span class="tab-dot" style="background:#8d6189;margin-right:4px;"></span>workout day</span>');
      }
      leg = actLegParts.join('');
    }
    return chartCard('activity', days + 'd', list.length > 1 ? 'daily average' : 'latest', headVal, headSub, svg, 'pub-act-ro', leg);
  }

  function buildWorkoutsCard(rows, days) {
    var list = rows || [];
    var wkDays = list.filter(function (d) { return d.workoutMin != null && d.workoutMin > 0; });
    if (!wkDays.length) return '';
    var maxMin = Math.max.apply(null, wkDays.map(function (d) { return d.workoutMin; }));
    var maxV = Math.max(60, Math.ceil((maxMin * 1.08) / 30) * 30);
    var W = 620, H = 136, padL = 44, padR = 12, padT = 20, padB = 24;
    var plotW = W - padL - padR, plotH = H - padT - padB;
    var slotW = plotW / Math.max(1, list.length);
    var barW = Math.max(6, Math.min(26, slotW * 0.56));
    var sports = [];
    var sportSeen = {};

    var bars = list.map(function (r, i) {
      var x = padL + i * slotW + (slotW - barW) / 2;
      var p = r.date.split('-');
      var step = list.length <= 7 ? 1 : (list.length <= 14 ? 2 : (list.length <= 35 ? 6 : 15));
      var lbl = (i % step === 0 || i === list.length - 1)
        ? '<text x="' + (x + barW / 2).toFixed(1) + '" y="' + (H - 5) + '" text-anchor="middle" fill="#9a86a2" font-family="Geist Mono, monospace" font-size="10.5">' + p[2] + '-' + p[1] + '</text>' : '';
      var hasWk = r.workoutMin != null && r.workoutMin > 0;
      var bar = '';
      var valStr = 'rest';
      var subStr = '';
      if (hasWk) {
        var mins = Math.round(r.workoutMin);
        valStr = mins + 'm';
        var wkList = Array.isArray(r.workouts) && r.workouts.length
          ? r.workouts
          : [{ kind: 'workout', label: 'workout', durMin: r.workoutMin }];
        var curH = 0;
        bar = wkList.map(function (w) {
          var kind = w.kind || 'workout';
          var label = w.label || kind;
          if (!sportSeen[kind]) { sportSeen[kind] = true; sports.push({ kind: kind, label: label }); }
          var dMin = Number(w.durMin) || 0;
          if (dMin <= 0) return '';
          var y1 = padT + plotH - ((curH + dMin) / maxV) * plotH;
          var y0 = padT + plotH - (curH / maxV) * plotH;
          curH += dMin;
          return '<rect x="' + x.toFixed(1) + '" y="' + y1.toFixed(1) + '" width="' + barW.toFixed(1) + '" height="' + Math.max(2, y0 - y1).toFixed(1) + '" fill="' + sportColor(kind) + '" fill-opacity="0.76"/>';
        }).join('');
        subStr = wkList.length === 1
          ? (wkList[0].label || wkList[0].kind || 'workout')
          : wkList.map(function (w) { return (w.label || w.kind || 'workout') + ' ' + Math.round(w.durMin || 0) + 'm'; }).join(' · ');
      } else {
        bar = '<rect x="' + x.toFixed(1) + '" y="' + (padT + plotH - 2).toFixed(1) + '" width="' + barW.toFixed(1) + '" height="2" fill="#dcc7da"/>';
      }
      return '<g class="chart-hit" data-eyebrow="' + escHtml(p[2] + '-' + p[1] + '-' + p[0]) + '" data-val="' + escHtml(valStr) + '" data-sub="' + escHtml(subStr) + '" style="cursor:pointer;">' +
        '<rect x="' + (padL + i * slotW).toFixed(1) + '" y="' + padT + '" width="' + slotW.toFixed(1) + '" height="' + plotH + '" fill="transparent"/>' +
        bar + lbl + '</g>';
    }).join('');

    var svg = '<svg class="scrub-svg" data-target="pub-wk-ro" aria-label="Workouts duration chart" viewBox="0 0 ' + W + ' ' + H + '" style="width:100%;height:auto;display:block;touch-action:pan-y;">' +
      '<line x1="' + padL + '" x2="' + (W - padR) + '" y1="' + (padT + plotH) + '" y2="' + (padT + plotH) + '" stroke="#dcc7da" stroke-width="1"/>' +
      '<line x1="' + padL + '" x2="' + (W - padR) + '" y1="' + (padT + plotH / 2).toFixed(1) + '" y2="' + (padT + plotH / 2).toFixed(1) + '" stroke="#ece0eb" stroke-width="1" stroke-dasharray="3 3"/>' +
      '<text x="2" y="11" fill="#9a86a2" font-family="Geist Mono, monospace" font-size="10">min</text>' +
      '<text x="2" y="' + (padT + 5) + '" fill="#9a86a2" font-family="Geist Mono, monospace" font-size="10">' + Math.round(maxV) + '</text>' +
      '<text x="2" y="' + (padT + plotH / 2 + 3.5).toFixed(1) + '" fill="#9a86a2" font-family="Geist Mono, monospace" font-size="10">' + Math.round(maxV / 2) + '</text>' +
      bars + '</svg>';

    var avgMin = avgNum(wkDays.map(function (d) { return d.workoutMin; }));
    var totalMin = Math.round(wkDays.reduce(function (a, d) { return a + d.workoutMin; }, 0));
    var eyebrow = list.length === 1 ? 'latest' : (wkDays.length + ' of ' + list.length + ' days');
    var headVal = wkDays.length === 1 ? (Math.round(wkDays[0].workoutMin) + 'm') : (Math.round(avgMin) + 'm avg');
    var headSub = wkDays.length > 1 ? (totalMin + 'm total') : '';
    var leg = sports.map(function (sp) {
      return '<span style="font-family:Geist Mono,monospace;font-size:0.7rem;color:#756180;"><span class="tab-dot" style="background:' + sportColor(sp.kind) + ';margin-right:4px;"></span>' + escHtml(sp.label) + '</span>';
    }).join('');
    return chartCard('workouts', days + 'd', eyebrow, headVal, headSub, svg, 'pub-wk-ro', leg);
  }

  function buildHypnogramCard(latest) {
    if (!latest || !Array.isArray(latest.sleepSegments) || !latest.sleepSegments.length) return '';
    var segs = latest.sleepSegments;
    var minT = latest.bedtimeMs || segs[0].t;
    var maxT = latest.wakeMs || Math.max.apply(null, segs.map(function (s) { return s.t + s.d * 1000; }));
    var span = Math.max(60000, maxT - minT);

    var W = 620, H = 158, padL = 88, padR = 14, padT = 14, padB = 26;
    var plotW = W - padL - padR, plotH = H - padT - padB;
    var rowMeta = [
      { key: 'awake', label: 'awake', mins: latest.awakeMin || 0, color: '#c46b78' },
      { key: 'rem', label: 'rem', mins: latest.remMin || 0, color: '#7c5894' },
      { key: 'core', label: 'core', mins: latest.lightMin || 0, color: '#5c6a94' },
      { key: 'deep', label: 'deep', mins: latest.deepMin || 0, color: '#32223c' }
    ];
    var rowH = plotH / 4;
    var yOfKey = {};
    var colOfKey = {};
    rowMeta.forEach(function (rm, idx) {
      yOfKey[rm.key] = padT + idx * rowH + rowH * 0.2;
      colOfKey[rm.key] = rm.color;
    });
    var barH = Math.max(10, rowH * 0.6);
    var xOf = function (t) { return padL + ((t - minT) / span) * plotW; };

    var grid = rowMeta.map(function (rm, idx) {
      var cy = padT + idx * rowH + rowH / 2;
      return '<line x1="' + padL + '" x2="' + (W - padR) + '" y1="' + cy.toFixed(1) + '" y2="' + cy.toFixed(1) + '" stroke="#ece0eb" stroke-width="1" stroke-dasharray="2 3"/>' +
        '<text x="2" y="' + (cy - 2).toFixed(1) + '" fill="' + rm.color + '" font-family="Geist Mono, monospace" font-size="10.5" font-weight="500">' + rm.label + '</text>' +
        '<text x="2" y="' + (cy + 10).toFixed(1) + '" fill="#9a86a2" font-family="Geist Mono, monospace" font-size="10">' + escHtml(fmtSleepHM(rm.mins)) + '</text>';
    }).join('');

    var connectors = '';
    var blocks = segs.map(function (s, idx) {
      var x1 = xOf(s.t);
      var x2 = xOf(s.t + s.d * 1000);
      var y = yOfKey[s.s];
      var col = colOfKey[s.s] || '#7c5894';
      if (y === undefined) return '';
      if (idx > 0) {
        var prev = segs[idx - 1];
        var py = yOfKey[prev.s];
        if (py !== undefined && py !== y) {
          var cx = x1.toFixed(1);
          connectors += '<line x1="' + cx + '" x2="' + cx + '" y1="' + (Math.min(py, y) + barH / 2).toFixed(1) + '" y2="' + (Math.max(py, y) + barH / 2).toFixed(1) + '" stroke="#cbb5cb" stroke-width="1" opacity="0.75"/>';
        }
      }
      var dStart = istParts(s.t);
      var dEnd = istParts(s.t + s.d * 1000);
      var durM = Math.max(1, Math.round(s.d / 60));
      var winStr = formatTime12(dStart.hours, dStart.minutes) + ' - ' + formatTime12(dEnd.hours, dEnd.minutes);
      var cxMid = ((x1 + x2) / 2).toFixed(1);
      return '<g class="chart-hit" data-x="' + cxMid + '" data-eyebrow="' + escHtml(s.s) + '" data-val="' + escHtml(fmtSleepHM(durM)) + '" data-sub="' + escHtml(winStr) + '" style="cursor:pointer;">' +
        '<rect x="' + x1.toFixed(1) + '" y="' + padT + '" width="' + Math.max(1, x2 - x1).toFixed(1) + '" height="' + plotH + '" fill="transparent"/>' +
        '<rect x="' + x1.toFixed(1) + '" y="' + y.toFixed(1) + '" width="' + Math.max(2, x2 - x1).toFixed(1) + '" height="' + barH.toFixed(1) + '" fill="' + col + '" fill-opacity="0.88"/>' +
      '</g>';
    }).join('');

    var bd = istParts(minT), wd = istParts(maxT);
    var bedStr = formatTime12(bd.hours, bd.minutes);
    var wakeStr = formatTime12(wd.hours, wd.minutes);
    var axis =
      '<line x1="' + padL + '" x2="' + (W - padR) + '" y1="' + (padT + plotH) + '" y2="' + (padT + plotH) + '" stroke="#dcc7da" stroke-width="1"/>' +
      '<text x="' + padL + '" y="' + (H - 5) + '" text-anchor="start" fill="#9a86a2" font-family="Geist Mono, monospace" font-size="10.5">' + escHtml(bedStr) + '</text>' +
      '<text x="' + (W - padR) + '" y="' + (H - 5) + '" text-anchor="end" fill="#9a86a2" font-family="Geist Mono, monospace" font-size="10.5">' + escHtml(wakeStr) + '</text>';

    var svg = '<svg class="scrub-svg" data-target="pub-hypno-ro" aria-label="Last night sleep stages hypnogram" viewBox="0 0 ' + W + ' ' + H + '" style="width:100%;height:auto;display:block;touch-action:pan-y;">' +
      grid + connectors +
      '<line class="scrub-cursor" x1="0" x2="0" y1="' + padT + '" y2="' + (padT + plotH) + '" stroke="#9c7598" stroke-width="1" stroke-dasharray="2 2" style="display:none;"/>' +
      blocks + axis + '</svg>';

    return chartCard(
      'last night · sleep stages',
      latest.date.split('-').reverse().join('-') + ' · ist',
      'time asleep',
      fmtSleepHM(latest.sleepMin),
      'bedtime ' + bedStr + ' · wake ' + wakeStr,
      svg,
      'pub-hypno-ro',
      ''
    );
  }

  function initHealthPage() {
    var mountEl = document.getElementById('public-health-body');
    var rangeEl = document.getElementById('archive-meds-range');
    var tabsEl = document.getElementById('public-health-tabs');
    if (!mountEl) return;

    var days = 30;
    var activeTab = 'all'; // 'all' | 'sleep' | 'heart' | 'intake'
    var cachedData = null;
    var healthSeq = 0;

    function renderView() {
      var data = cachedData;
      var medsWrap = document.getElementById('archive-meds-insights');
      if (medsWrap) medsWrap.style.display = (activeTab === 'all' || activeTab === 'intake') ? '' : 'none';
      if (activeTab === 'intake') {
        mountEl.innerHTML = '';
        return;
      }
      if (!data) return;

      var latest = data && data.latest;
      var list = (data && data.days) ? data.days : [];
      var syncLabel = (data && data.lastSyncedAt)
        ? ('synced ' + formatDateDMY12(data.lastSyncedAt).replace(/^(\d{2}-\d{2})-\d{4}\s+/, '$1 '))
        : 'awaiting first sync';

      var metaEl = document.getElementById('public-health-meta');
      if (metaEl) {
        metaEl.textContent = 'whoop 4.0 · ' + syncLabel + (data && data.lastSyncedAt ? ' ist' : '');
      }

      var html = '';
      if (activeTab === 'all') {
        html = buildHypnogramCard(latest) + buildSleepCard(list, days) + buildRecoveryCard(list, days) + buildHrvRhrCard(list, days) + buildActivityCard(list, days) + buildWorkoutsCard(list, days);
      } else if (activeTab === 'sleep') {
        html = buildHypnogramCard(latest) + buildSleepCard(list, days);
      } else if (activeTab === 'heart') {
        html = buildRecoveryCard(list, days) + buildHrvRhrCard(list, days);
      } else if (activeTab === 'activity') {
        html = buildActivityCard(list, days) + buildWorkoutsCard(list, days);
      }
      mountEl.innerHTML = html || '<div class="log-empty">sleep and recovery data will appear here once synced.</div>';
      bindPubScrub(mountEl);
    }

    function load() {
      var seq = ++healthSeq;
      var url = (apiBase ? apiBase + '/public/health' : '/api/public/health') + '?days=' + days;
      fetch(url, { headers: { Accept: 'application/json' } })
        .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
        .then(function (data) { if (seq !== healthSeq) return; cachedData = data; renderView(); })
        .catch(function () { if (seq !== healthSeq) return; mountEl.innerHTML = '<div class="log-empty">unable to load health metrics.</div>'; });
    }

    if (tabsEl) {
      tabsEl.addEventListener('click', function (e) {
        var btn = e.target.closest('[data-htab]');
        if (!btn) return;
        activeTab = btn.dataset.htab;
        tabsEl.querySelectorAll('[data-htab]').forEach(function (b) { b.classList.toggle('is-active', b === btn); });
        renderView();
      });
    }

    if (rangeEl) {
      rangeEl.addEventListener('click', function (e) {
        var btn = e.target.closest('[data-range]');
        if (!btn) return;
        days = btn.dataset.range === '7' ? 7 : (btn.dataset.range === '90' ? 90 : 30);
        rangeEl.querySelectorAll('.filter-pill').forEach(function (b) { b.classList.toggle('is-active', b === btn); });
        load();
      });
    }
    load();
  }

  /* ========================================================================
     Public Intake Section on /health.html:
       1. Active Right Now (PK model)
       2. Intake · This Week (7-day stacked bar chart — never dense)
       (Consistency matrix lives in private dashboard only.)
     ======================================================================== */

  function initMedsArchive() {
    var mountEl = document.getElementById('archive-meds-insights');
    if (!mountEl) return;

    var isStandalone = !document.getElementById('public-health-body');
    var rangeEl = isStandalone ? document.getElementById('archive-meds-range') : null;
    var selectedRange = '30';
    var medsSeq = 0;

    function render(dataset, rangeLabel) {
      var nowMs = Date.now();
      var subs = (dataset && dataset.substances) || [];
      var subById = {};
      subs.forEach(function (s) { subById[s.id] = s; });

      var parsedLogs = ((dataset && dataset.entries) || []).map(function (e) {
        var ms = parseTakenMs(e.taken_at);
        return { subId: e.substance_id, amount: Number(e.amount) || 0, unit: e.unit || 'mg', ms: ms, raw: e.taken_at, ymd: isNaN(ms) ? '' : toYMD(new Date(ms)) };
      }).filter(function (l) { return !isNaN(l.ms) && l.amount > 0; }).sort(function (a, b) { return a.ms - b.ms; });

      // 1. Active right now
      var activeCards = subs.filter(function (s) { return s.type === 'curve' && Number(s.halfLifeHours) > 0; }).map(function (s) {
        var ke = piruKe(s.halfLifeHours);
        var ka = piruKa(s, ke);
        var untilH = piruHoursUntilRemaining(PIRU_ACTIVE_FLOOR, ka, ke);
        var recent = parsedLogs.filter(function (l) { return l.subId === s.id && l.ms <= nowMs; }).reverse();
        if (!recent.length) return null;
        var totalActive = 0, totalDose = 0, clearMs = null, lastAgoH = null;
        recent.forEach(function (l) {
          var dtH = (nowMs - l.ms) / 3600000;
          var frac = piruFractionRemaining(dtH, ka, ke);
          if (frac > PIRU_ACTIVE_FLOOR) {
            totalActive += l.amount * frac;
            totalDose += l.amount;
            if (lastAgoH === null) lastAgoH = dtH;
            if (untilH !== null) {
              var cMs = l.ms + untilH * 3600000;
              if (clearMs === null || cMs > clearMs) clearMs = cMs;
            }
          }
        });
        if (totalDose <= 0) return null;
        var pct = Math.min(100, Math.max(0, Math.round((totalActive / totalDose) * 100)));
        return { sub: s, activeAmt: totalActive, pct: pct, lastAgoH: lastAgoH, clearMs: clearMs };
      }).filter(Boolean).sort(function (a, b) { return b.pct - a.pct; });

      var activeHtml = activeCards.length
        ? activeCards.map(function (c) {
            var cCol = safeColor(c.sub.color);
            var subLine = c.clearMs !== null ? (fmtAgo(c.lastAgoH) + ' · clears ' + fmtUntil(c.clearMs, nowMs)) : fmtAgo(c.lastAgoH);
            return '<div class="active-med-item">' +
              '<div class="active-med-top">' +
                '<span class="active-med-name"><span class="tab-dot" style="background:' + cCol + '"></span>' + escHtml(c.sub.name) + '</span>' +
                '<span class="active-med-val" style="color:' + cCol + ';">' + escHtml(fmtAmt(c.activeAmt) + ' ' + c.sub.unit) + '</span>' +
              '</div>' +
              '<div class="active-med-sub"><span>' + escHtml(subLine) + '</span><span>' + c.pct + '% left</span></div>' +
              '<div class="active-med-bar"><div class="active-med-bar-fill" style="width:' + c.pct + '%;background:' + cCol + ';"></div></div>' +
            '</div>';
          }).join('')
        : '<div class="log-empty">no active levels right now.</div>';

      var historyHtml = '';
      if (isStandalone) {
        var descLogs = parsedLogs.slice().reverse();
        var metaTag = rangeLabel === 'all' ? 'past year' : (rangeLabel + 'd');
        var rowsHtml = descLogs.length
          ? descLogs.map(function (l) {
              var sub = subById[l.subId] || { name: l.subId, color: '#7c5894' };
              return '<tr>' +
                '<td style="font-family:var(--font-mono);">' + escHtml(formatDateDMY12(l.raw)) + '</td>' +
                '<td class="col-wrap"><span class="tab-dot" style="background:' + safeColor(sub.color) + ';margin-right:6px;"></span>' + escHtml(sub.name) + '</td>' +
                '<td style="font-family:var(--font-mono);">' + escHtml(fmtAmt(l.amount) + ' ' + l.unit) + '</td>' +
              '</tr>';
            }).join('')
          : '<tr><td colspan="3" class="log-empty">no entries in this range.</td></tr>';
        historyHtml =
          '<div class="pbox pbox--telemetry" style="margin-bottom:14px;">' +
            '<div class="pbox-header">' +
              '<span class="pbox-title"><span class="pbox-pip pbox-pip--square" aria-hidden="true"></span><span>intake log</span></span>' +
              '<span class="pbox-actions"><span class="pbox-meta">' + escHtml(descLogs.length + ' · ' + metaTag) + '</span></span>' +
            '</div>' +
            '<div class="archive-table-wrap"><table><thead><tr><th>when</th><th>item</th><th>dose</th></tr></thead><tbody>' +
              rowsHtml +
            '</tbody></table></div>' +
          '</div>';
      }

      mountEl.innerHTML =
        '<div class="pbox pbox--window" style="margin-bottom:14px;">' +
          '<div class="pbox-header">' +
            '<span class="pbox-title"><span class="pbox-pip" aria-hidden="true"></span><span>active right now</span></span>' +
            '<span class="pbox-actions"><span class="pbox-meta">active levels</span></span>' +
          '</div>' +
          '<div class="meds-chart-body">' + activeHtml + '</div>' +
        '</div>' +
        historyHtml;

      bindPubScrub(mountEl);
    }

    function loadMeds(range) {
      var seq = ++medsSeq;
      if (isStandalone) {
        mountEl.innerHTML = '<div class="log-loading">loading intake history...</div>';
      }
      var qDays = isStandalone ? range : '7';
      var url = (apiBase ? apiBase + '/public/intakes/history' : '/api/public/intakes/history') + '?days=' + encodeURIComponent(qDays);
      fetch(url, { headers: { Accept: 'application/json' } })
        .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
        .then(function (data) {
          if (seq !== medsSeq) return;
          render((data && data.substances) ? data : { substances: [], entries: [] }, range);
        })
        .catch(function () {
          if (seq !== medsSeq) return;
          render({ substances: [], entries: [] }, range);
        });
    }

    if (rangeEl) {
      rangeEl.addEventListener('click', function (e) {
        var btn = e.target.closest('[data-range]');
        if (!btn) return;
        var r = btn.dataset.range;
        selectedRange = (r === '7' || r === '90' || r === 'all') ? r : '30';
        rangeEl.querySelectorAll('.filter-pill').forEach(function (b) { b.classList.toggle('is-active', b === btn); });
        loadMeds(selectedRange);
      });
    }

    loadMeds(selectedRange);
  }

  document.addEventListener('DOMContentLoaded', function () {
    initHealthPage();
    initMedsArchive();
  });
})();
