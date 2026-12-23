/* ==========================================================================
   Public Archive Pages (/logs.html & /meds.html)
   - Strict 12h AM/PM time formatting + dd-mm-yyyy dates
   - Custom Piru dropdown pickers
   - /meds.html: global substance buttons, rolling 7d/30d/month/all-time chart,
     and clean summary table (no cluttered cards or raw dose log)
   ========================================================================== */

(function () {
  'use strict';

  var isLocalDev = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
  var params = isLocalDev ? new URLSearchParams(window.location.search) : new URLSearchParams();
  var apiBase = (params.get('api') || '').replace(/\/+$/, '');
  var CHEVRON_SVG =
    '<svg class="pselect-chevron" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="square" stroke-linejoin="miter" aria-hidden="true"><path d="M2.5 4.2L6 7.8L9.5 4.2"/></svg>';

  function pad2(n) { return n < 10 ? '0' + n : '' + n; }

  function formatTime12(h, m) {
    var p = h >= 12 ? 'PM' : 'AM';
    var h12 = h % 12;
    if (h12 === 0) h12 = 12;
    return h12 + ':' + pad2(m) + ' ' + p;
  }

  function formatDateDMY12(raw) {
    if (!raw) return '';
    var d = new Date(raw);
    if (isNaN(d.getTime())) return String(raw);
    return pad2(d.getDate()) + '-' + pad2(d.getMonth() + 1) + '-' + d.getFullYear() + ' ' + formatTime12(d.getHours(), d.getMinutes());
  }

  function toYMD(d) {
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }

  function monthKeyYM(raw) {
    var d = new Date(raw);
    if (isNaN(d.getTime())) return '';
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1);
  }

  function monthLabelMY(ym) {
    var p = ym.split('-');
    return p.length === 2 ? (p[1] + '-' + p[0]) : ym;
  }

  function createPiruSelect(mountEl, options, initialValue, onChange) {
    var value = initialValue;
    var wrap = document.createElement('div');
    wrap.className = 'pselect';

    var trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.className = 'pselect-trigger';
    var labelSpan = document.createElement('span');
    trigger.appendChild(labelSpan);
    trigger.insertAdjacentHTML('beforeend', CHEVRON_SVG);

    var menu = document.createElement('div');
    menu.className = 'pselect-menu';
    menu.hidden = true;

    function close() {
      wrap.classList.remove('is-open');
      menu.hidden = true;
    }

    function renderOptions(opts) {
      menu.textContent = '';
      var activeOpt = opts.find(function (o) { return o.value === value; }) || opts[0];
      if (activeOpt) {
        value = activeOpt.value;
        labelSpan.textContent = activeOpt.label;
      }
      opts.forEach(function (opt) {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'pselect-option' + (opt.value === value ? ' is-selected' : '');
        btn.textContent = opt.label;
        btn.addEventListener('click', function () {
          value = opt.value;
          renderOptions(opts);
          close();
          if (onChange) onChange(value);
        });
        menu.appendChild(btn);
      });
    }

    trigger.addEventListener('click', function (e) {
      e.stopPropagation();
      var opening = menu.hidden;
      document.querySelectorAll('.pselect.is-open').forEach(function (el) {
        el.classList.remove('is-open');
        var m = el.querySelector('.pselect-menu');
        if (m) m.hidden = true;
      });
      if (opening) {
        wrap.classList.add('is-open');
        menu.hidden = false;
      }
    });

    document.addEventListener('click', function (e) { if (!wrap.contains(e.target)) close(); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') close(); });

    wrap.appendChild(trigger);
    wrap.appendChild(menu);
    mountEl.textContent = '';
    mountEl.appendChild(wrap);
    renderOptions(options);

    return {
      getValue: function () { return value; },
      setOptions: function (nextOpts, nextVal) {
        if (nextVal !== undefined) value = nextVal;
        renderOptions(nextOpts);
      }
    };
  }

  function appendTextWithLinks(parent, text) {
    var urlRegex = /(https?:\/\/[^\s]+)/g;
    var lastIndex = 0, match;
    while ((match = urlRegex.exec(text)) !== null) {
      if (match.index > lastIndex) parent.appendChild(document.createTextNode(text.slice(lastIndex, match.index)));
      var rawUrl = match[0], trailing = '';
      while (/[).,!?:;]$/.test(rawUrl)) { trailing = rawUrl.slice(-1) + trailing; rawUrl = rawUrl.slice(0, -1); }
      var a = document.createElement('a');
      a.href = rawUrl; a.target = '_blank'; a.rel = 'noopener noreferrer';
      a.textContent = rawUrl.replace(/^https?:\/\//, '');
      parent.appendChild(a);
      if (trailing) parent.appendChild(document.createTextNode(trailing));
      lastIndex = match.index + match[0].length;
    }
    if (lastIndex < text.length) parent.appendChild(document.createTextNode(text.slice(lastIndex)));
  }

  /* ------------------------------------------------------------------------
     /logs.html
     ------------------------------------------------------------------------ */

  function initLogsArchive() {
    var listEl = document.getElementById('archive-logs-list');
    var searchEl = document.getElementById('archive-logs-search');
    var monthMount = document.getElementById('archive-logs-month-picker');
    var pillsEl = document.getElementById('archive-logs-pills');
    var countEl = document.getElementById('archive-logs-count');
    if (!listEl) return;

    var allNotes = [];
    var activeType = 'all';
    var activeMonth = 'all';
    var monthPicker = monthMount
      ? createPiruSelect(monthMount, [{ value: 'all', label: 'all months' }], 'all', function (v) { activeMonth = v; render(); })
      : null;

    function populateMonths(notes) {
      if (!monthPicker) return;
      var seen = {}, opts = [{ value: 'all', label: 'all months' }];
      notes.forEach(function (n) {
        var mk = monthKeyYM(n.created_at);
        if (mk && !seen[mk]) { seen[mk] = true; opts.push({ value: mk, label: monthLabelMY(mk) }); }
      });
      monthPicker.setOptions(opts, 'all');
    }

    function render() {
      var q = (searchEl ? searchEl.value : '').trim().toLowerCase();
      var filtered = allNotes.filter(function (n) {
        if (activeType === 'quotes' && !n.source) return false;
        if (activeType === 'notes' && n.source) return false;
        if (activeMonth !== 'all' && monthKeyYM(n.created_at) !== activeMonth) return false;
        if (q && ((n.text || '') + ' ' + (n.source || '')).toLowerCase().indexOf(q) === -1) return false;
        return true;
      });

      listEl.textContent = '';
      if (countEl) countEl.textContent = filtered.length + (filtered.length === 1 ? ' entry' : ' entries');
      if (!filtered.length) {
        var empty = document.createElement('div');
        empty.className = 'log-empty';
        empty.textContent = 'no matching logs found.';
        listEl.appendChild(empty);
        return;
      }

      filtered.forEach(function (note) {
        var item = document.createElement('div');
        item.className = 'log-item';
        var p = document.createElement('p');
        p.className = 'log-line';
        var prefix = document.createElement('span');
        prefix.className = 'log-prefix';
        var glyph = document.createElement('span');
        glyph.className = 'log-glyph';
        glyph.textContent = '$';
        prefix.appendChild(glyph);
        prefix.appendChild(document.createTextNode(formatDateDMY12(note.created_at)));
        var body = document.createElement('span');
        body.className = 'log-text';
        appendTextWithLinks(body, note.text || '');
        p.appendChild(prefix); p.appendChild(body); item.appendChild(p);
        if (note.source) {
          var src = document.createElement('span');
          src.className = 'log-source';
          src.textContent = '— ' + note.source;
          item.appendChild(src);
        }
        listEl.appendChild(item);
      });
    }

    if (searchEl) searchEl.addEventListener('input', render);
    if (pillsEl) {
      pillsEl.addEventListener('click', function (e) {
        var btn = e.target.closest('[data-filter]');
        if (!btn) return;
        activeType = btn.dataset.filter;
        pillsEl.querySelectorAll('.filter-pill').forEach(function (b) { b.classList.toggle('is-active', b === btn); });
        render();
      });
    }

    var url = apiBase ? apiBase + '/public/notes?limit=500' : '/api/public/notes?limit=500';
    fetch(url, { headers: { Accept: 'application/json' } })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(function (data) { allNotes = Array.isArray(data) ? data : data.notes || []; populateMonths(allNotes); render(); })
      .catch(function () { allNotes = []; populateMonths(allNotes); render(); });
  }

  /* ------------------------------------------------------------------------
     /meds.html — Modeled Levels Over Time, Modeled As Active, Patterns
     (Days Used, Cumulative Exposure Sparklines, Active Together Co-Exposure)
     ------------------------------------------------------------------------ */

  var MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  function escHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function safeColor(c) {
    var s = String(c || '').trim();
    return /^#[0-9a-fA-F]{6}$/.test(s) ? s : '#7c5894';
  }

  /* Exact Piru PKModel equations (Shared/Engines/PKModel.swift):
     - fractionRemainingInBody: gut + central compartment (used by BodyLevelsManager & ActiveSubstanceCalculator)
     - hoursUntilRemaining: bisection solving F(t) == activeFloor (0.03)
     - defaultKa: 4 * ke when duration/Tmax is absent */
  var PIRU_ACTIVE_FLOOR = 0.03;

  function piruKe(hlHours) {
    return Math.LN2 / Math.max(0.05, hlHours || 5.0);
  }

  function piruKa(sub, ke) {
    return (sub && Number(sub.ka) > 0) ? Number(sub.ka) : (4 * ke);
  }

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
    var lo = 0;
    var hi = Math.LN2 / ke;
    var doublings = 0;
    while (piruFractionRemaining(hi, ka, ke) > floor) {
      lo = hi;
      hi *= 2;
      doublings++;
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
    if (!raw) return NaN;
    var s = String(raw);
    var m = s.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/);
    if (m) return new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0)).getTime();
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
    var d = new Date(ms);
    var nowD = new Date(nowMs || Date.now());
    if (d.getFullYear() === nowD.getFullYear() && d.getMonth() === nowD.getMonth() && d.getDate() === nowD.getDate()) {
      return formatTime12(d.getHours(), d.getMinutes());
    }
    if ((ms - nowD.getTime()) < 6 * 86400000) {
      var wd = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.getDay()];
      return wd + ', ' + formatTime12(d.getHours(), d.getMinutes());
    }
    return d.getDate() + ' ' + MONTH_SHORT[d.getMonth()];
  }

  function initMedsArchive() {
    var mountEl = document.getElementById('archive-meds-insights');
    var rangeEl = document.getElementById('archive-meds-range');
    if (!mountEl) return;

    var dataset = { substances: [], entries: [] };
    var activeRange = '30'; // '7' | '30' | '90' | 'all'

    function render() {
      var nowMs = Date.now();
      var subs = dataset.substances || [];
      var parsedLogs = (dataset.entries || []).map(function (e) {
        var ms = parseTakenMs(e.taken_at);
        return {
          subId: e.substance_id,
          amount: Number(e.amount) || 0,
          unit: e.unit || 'mg',
          takenAt: e.taken_at,
          ms: ms,
          ymd: isNaN(ms) ? '' : toYMD(new Date(ms))
        };
      }).filter(function (l) { return !isNaN(l.ms) && l.amount > 0; }).sort(function (a, b) { return a.ms - b.ms; });

      var rangeDays = activeRange === '7' ? 7 : (activeRange === '30' ? 30 : (activeRange === '90' ? 90 : null));
      var startMs;
      if (rangeDays) {
        var sd = new Date(nowMs);
        sd.setHours(0, 0, 0, 0);
        sd.setDate(sd.getDate() - (rangeDays - 1));
        startMs = sd.getTime();
      } else if (parsedLogs.length) {
        var fd = new Date(parsedLogs[0].ms);
        fd.setHours(0, 0, 0, 0);
        startMs = fd.getTime();
        rangeDays = Math.max(1, Math.ceil((nowMs - startMs) / 86400000));
      } else {
        var td = new Date(nowMs);
        td.setHours(0, 0, 0, 0);
        startMs = td.getTime();
        rangeDays = 7;
      }

      var rangeLogs = parsedLogs.filter(function (l) { return l.ms >= startMs && l.ms <= nowMs + 3600000; });
      var curveSubs = subs.filter(function (s) { return s.type === 'curve'; });

      // 1. Modeled as Active right now (exact Piru ActiveSubstanceCalculator: fractionRemainingInBody + activeFloor = 0.03)
      var activeCards = curveSubs.map(function (s) {
        if (!(Number(s.halfLifeHours) > 0)) return null;
        var ke = piruKe(s.halfLifeHours);
        var ka = piruKa(s, ke);
        var untilHoursPerDose = piruHoursUntilRemaining(PIRU_ACTIVE_FLOOR, ka, ke);
        var recent = parsedLogs.filter(function (l) { return l.subId === s.id && l.ms <= nowMs; }).reverse();
        if (!recent.length) return null;

        var contrib = [], totalActive = 0, totalDose = 0, clearMs = null;
        recent.forEach(function (l) {
          var dtH = (nowMs - l.ms) / 3600000;
          var frac = piruFractionRemaining(dtH, ka, ke);
          if (frac > PIRU_ACTIVE_FLOOR) {
            var rem = l.amount * frac;
            totalActive += rem;
            totalDose += l.amount;
            if (untilHoursPerDose !== null) {
              var doseClear = l.ms + untilHoursPerDose * 3600000;
              if (clearMs === null || doseClear > clearMs) clearMs = doseClear;
            }
            contrib.push({ log: l, rem: rem, dtH: dtH });
          }
        });
        if (!contrib.length || totalDose <= 0) return null;

        var remainingRatio = totalActive / totalDose;
        var pct = Math.min(100, Math.max(0, Math.round(remainingRatio * 100)));
        return { sub: s, activeAmt: totalActive, totalDose: totalDose, remainingRatio: remainingRatio, pct: pct, lastAgoH: contrib[0].dtH, clearMs: clearMs, contrib: contrib.slice(0, 6) };
      }).filter(Boolean).sort(function (a, b) { return b.remainingRatio - a.remainingRatio; });

      var activeHtml = activeCards.length
        ? activeCards.map(function (c) {
            var cCol = safeColor(c.sub.color);
            var subLine = c.clearMs !== null ? (fmtAgo(c.lastAgoH) + ' · clears ' + fmtUntil(c.clearMs, nowMs)) : fmtAgo(c.lastAgoH);
            return '<div class="active-med-item">' +
              '<div class="active-med-top">' +
                '<span class="active-med-name"><span class="tab-dot" style="background:' + cCol + '"></span>' + escHtml(c.sub.name) + '</span>' +
                '<span class="active-med-val" style="color:' + cCol + ';">' + escHtml(fmtAmt(c.activeAmt) + ' ' + c.sub.unit) + '</span>' +
              '</div>' +
              '<div class="active-med-sub">' +
                '<span>' + escHtml(subLine) + '</span>' +
                '<span>' + c.pct + '% left</span>' +
              '</div>' +
              '<div class="active-med-bar"><div class="active-med-bar-fill" style="width:' + c.pct + '%;background:' + cCol + ';"></div></div>' +
            '</div>';
          }).join('')
        : '<div class="log-empty">nothing currently modeled as active.</div>';

      // 2. Compact Consistency Dot-Matrix (replaces long text list)
      var matDays = Math.min(30, Math.max(7, rangeDays));
      var matYmds = [];
      for (var mi = matDays - 1; mi >= 0; mi--) {
        matYmds.push(toYMD(new Date(nowMs - mi * 86400000)));
      }
      var pipSz = matDays <= 14 ? 11 : 8;
      var pipGap = matDays <= 14 ? 3 : 2;

      var consistencyRows = subs.filter(function (s) { return !s.paused && s.schedule === 'daily'; }).map(function (s) {
        var sLogs = rangeLogs.filter(function (l) { return l.subId === s.id; });
        var byYmd = {};
        sLogs.forEach(function (l) {
          if (l.ymd && !byYmd[l.ymd]) {
            var dt = new Date(l.ms);
            byYmd[l.ymd] = formatTime12(dt.getHours(), dt.getMinutes());
          }
        });
        var dCount = 0;
        var pips = matYmds.map(function (y) {
          var hit = byYmd[y];
          if (hit) dCount++;
          var col = safeColor(s.color);
          var ro = s.name + ' · ' + y.split('-').reverse().join('-').slice(0, 5) + (hit ? (' · ' + hit) : ' · missed');
          return '<span class="pip-hit" data-target="pub-cons-ro" data-readout="' + escHtml(ro) + '" title="' + escHtml(ro) + '" style="display:inline-block;cursor:pointer;width:' + pipSz + 'px;height:' + pipSz + 'px;' +
            (hit ? ('background:' + col + ';border:1px solid ' + col + ';') : 'background:transparent;border:1px solid #dcc7da;') + '"></span>';
        }).join('');
        var pct = Math.round((dCount / matDays) * 100);
        return '<div style="display:flex;align-items:center;justify-content:space-between;gap:10px;padding:6px 0;border-bottom:1px dashed #ece0eb;flex-wrap:wrap;">' +
          '<span style="min-width:110px;display:inline-flex;align-items:center;gap:6px;"><span class="tab-dot" style="background:' + safeColor(s.color) + '"></span><span>' + escHtml(s.name) + '</span></span>' +
          '<span style="display:inline-flex;align-items:center;gap:' + pipGap + 'px;flex-wrap:nowrap;overflow-x:auto;">' + pips + '</span>' +
          '<span class="coactive-dur" style="min-width:36px;text-align:right;">' + pct + '%</span>' +
        '</div>';
      }).filter(Boolean).join('');

      // 3. Today's 24h smooth Bateman plasma curve
      var dayStart = new Date(nowMs);
      dayStart.setHours(0, 0, 0, 0);
      var dayStartMs = dayStart.getTime();
      var dayEndMs = dayStartMs + 24 * 3600000;
      var curveSeries = curveSubs.map(function (s) {
        if (!(Number(s.halfLifeHours) > 0)) return null;
        var sLogs = parsedLogs.filter(function (l) { return l.subId === s.id && l.ms >= dayStartMs - 24 * 3600000 && l.ms <= dayEndMs; });
        if (!sLogs.length) return null;
        var ke = piruKe(s.halfLifeHours), ka = piruKa(s, ke);
        var steps = 240, pts = [], maxV = 0;
        for (var k = 0; k <= steps; k++) {
          var tMs = dayStartMs + (24 * 3600000 * k) / steps;
          var v = 0;
          for (var j = 0; j < sLogs.length; j++) {
            if (tMs > sLogs[j].ms) {
              var dtH = (tMs - sLogs[j].ms) / 3600000;
              var c = Math.abs(ka - ke) < 1e-6
                ? sLogs[j].amount * ke * dtH * Math.exp(-ke * dtH)
                : sLogs[j].amount * (ka / (ka - ke)) * (Math.exp(-ke * dtH) - Math.exp(-ka * dtH));
              if (c > 0) v += c;
            }
          }
          if (v > maxV) maxV = v;
          pts.push({ tMs: tMs, v: v });
        }
        return maxV > 0.01 ? { sub: s, pts: pts, maxV: maxV } : null;
      }).filter(Boolean);

      var curveBoxHtml = '';
      if (curveSeries.length) {
        var CW = 620, CH = 136, cPadL = 12, cPadR = 12, cPadT = 12, cPadB = 22;
        var cPlotW = CW - cPadL - cPadR, cPlotH = CH - cPadT - cPadB;
        var cxOf = function (ms) { return cPadL + ((ms - dayStartMs) / (24 * 3600000)) * cPlotW; };
        var cGrid = [0, 6, 12, 18, 24].map(function (h) {
          var x = cxOf(dayStartMs + h * 3600000).toFixed(1);
          var lbl = h === 0 ? '12a' : (h === 12 ? '12p' : (h === 24 ? '12a' : (h < 12 ? (h + 'a') : ((h - 12) + 'p'))));
          return '<line x1="' + x + '" x2="' + x + '" y1="' + cPadT + '" y2="' + (cPadT + cPlotH) + '" stroke="#ece0eb" stroke-width="1"/>' +
            '<text x="' + x + '" y="' + (CH - 5) + '" text-anchor="' + (h === 0 ? 'start' : (h === 24 ? 'end' : 'middle')) + '" fill="#9a86a2" font-family="Geist Mono, monospace" font-size="9">' + lbl + '</text>';
        }).join('');
        var cPaths = curveSeries.map(function (sr) {
          var col = safeColor(sr.sub.color);
          var coords = sr.pts.map(function (pt) {
            return cxOf(pt.tMs).toFixed(1) + ',' + (cPadT + cPlotH - (pt.v / sr.maxV) * (cPlotH - 4)).toFixed(1);
          });
          return '<path d="M ' + cPadL + ',' + (cPadT + cPlotH) + ' L ' + coords.join(' L ') + ' L ' + (CW - cPadR) + ',' + (cPadT + cPlotH) + ' Z" fill="' + col + '" fill-opacity="0.14"/>' +
            '<path d="M ' + coords.join(' L ') + '" fill="none" stroke="' + col + '" stroke-width="1.7" stroke-linejoin="round"/>';
        }).join('');
        var cLegend = curveSeries.map(function (sr) {
          return '<span style="display:inline-flex;align-items:center;gap:5px;font-family:Geist Mono,monospace;font-size:0.72rem;color:#756180;"><span class="tab-dot" style="background:' + safeColor(sr.sub.color) + '"></span>' + escHtml(sr.sub.name) + '</span>';
        }).join('');
        var cHits = [];
        for (var hi = 0; hi <= 48; hi++) {
          var hMs = dayStartMs + hi * 1800000;
          var hx = cxOf(hMs).toFixed(1);
          var hD = new Date(hMs);
          var parts = curveSeries.map(function (sr) {
            var idx = Math.min(240, Math.round((hi / 48) * 240));
            var v = sr.pts[idx] ? sr.pts[idx].v : 0;
            return v > 0.05 ? (sr.sub.name + ' ' + fmtAmt(v) + sr.sub.unit) : null;
          }).filter(Boolean);
          var ro = formatTime12(hD.getHours(), hD.getMinutes()) + (parts.length ? (' · ' + parts.join(' · ')) : ' · baseline');
          cHits.push('<g class="chart-hit" data-x="' + hx + '" data-readout="' + escHtml(ro) + '" style="cursor:pointer;"><rect x="' + (Number(hx) - cPlotW / 96).toFixed(1) + '" y="' + cPadT + '" width="' + (cPlotW / 48).toFixed(1) + '" height="' + cPlotH + '" fill="transparent"/></g>');
        }
        curveBoxHtml =
          '<div class="pbox pbox--telemetry" style="margin-bottom:14px;">' +
            '<div class="pbox-header"><span class="pbox-title"><span class="pbox-pip pbox-pip--square" aria-hidden="true"></span><span>today · plasma curve</span></span><span class="pbox-actions"><span class="pbox-meta" id="pub-pk-ro" data-default="24h · hover/tap">24h · hover/tap</span></span></div>' +
            '<div class="meds-chart-body">' +
              '<svg class="scrub-svg" data-target="pub-pk-ro" viewBox="0 0 ' + CW + ' ' + CH + '" style="width:100%;height:auto;display:block;touch-action:pan-y;">' +
                cGrid + cPaths +
                '<line x1="' + cxOf(nowMs).toFixed(1) + '" x2="' + cxOf(nowMs).toFixed(1) + '" y1="' + cPadT + '" y2="' + (cPadT + cPlotH) + '" stroke="#b45372" stroke-width="1.2" stroke-dasharray="3 2"/>' +
                '<line class="scrub-cursor" x1="0" x2="0" y1="' + cPadT + '" y2="' + (cPadT + cPlotH) + '" stroke="#9c7598" stroke-width="1" stroke-dasharray="2 2" style="display:none;"/>' +
                cHits.join('') +
              '</svg>' +
              '<div style="display:flex;flex-wrap:wrap;gap:12px;margin-top:8px;">' + cLegend + '</div>' +
            '</div>' +
          '</div>';
      }

      var rangeLbl = 'last ' + matDays + ' days';

      mountEl.innerHTML =
        curveBoxHtml +
        '<div class="pbox pbox--window" style="margin-bottom:14px;">' +
          '<div class="pbox-header">' +
            '<span class="pbox-title"><span class="pbox-pip" aria-hidden="true"></span><span>active right now</span></span>' +
            '<span class="pbox-actions"><span class="pbox-meta">pk model</span></span>' +
          '</div>' +
          '<div class="meds-chart-body">' + activeHtml + '</div>' +
        '</div>' +

        '<div class="pbox pbox--telemetry">' +
          '<div class="pbox-header">' +
            '<span class="pbox-title"><span class="pbox-pip pbox-pip--square" aria-hidden="true"></span><span>consistency</span></span>' +
            '<span class="pbox-actions"><span class="pbox-meta" id="pub-cons-ro" data-default="' + escHtml(rangeLbl) + ' · hover/tap">' + escHtml(rangeLbl) + ' · hover/tap</span></span>' +
          '</div>' +
          '<div class="meds-chart-body">' + (consistencyRows || '<div class="log-empty">no intakes logged in this window.</div>') + '</div>' +
        '</div>';
      bindPubScrub(mountEl);
    }

    if (rangeEl) {
      rangeEl.addEventListener('click', function (e) {
        var btn = e.target.closest('[data-range]');
        if (!btn) return;
        activeRange = btn.dataset.range;
        rangeEl.querySelectorAll('.filter-pill').forEach(function (b) { b.classList.toggle('is-active', b === btn); });
        render();
      });
    }

    var url = apiBase ? apiBase + '/public/intakes/history' : '/api/public/intakes/history';
    fetch(url, { headers: { Accept: 'application/json' } })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(function (data) { dataset = (data && data.substances) ? data : { substances: [], entries: [] }; render(); })
      .catch(function () { dataset = { substances: [], entries: [] }; render(); });
  }

  function fmtSleepHM(mins) {
    if (mins == null || !isFinite(mins)) return '-';
    var m = Math.round(mins);
    return Math.floor(m / 60) + 'h ' + pad2(m % 60) + 'm';
  }

  function buildPubSleepSvg(rows) {
    var list = (rows || []).filter(function (d) { return d.sleepMin != null && d.sleepMin > 0; });
    if (!list.length) return '';
    var W = 620, H = 144, padL = 34, padR = 12, padT = 12, padB = 22;
    var plotW = W - padL - padR, plotH = H - padT - padB;
    var maxH = Math.max(9, Math.ceil(Math.max.apply(null, list.map(function (r) { return r.sleepMin / 60; }))));
    var slotW = plotW / list.length, barW = Math.max(6, Math.min(26, slotW * 0.64));
    var yOf = function (hrs) { return padT + plotH - (Math.min(maxH, hrs) / maxH) * plotH; };
    var targetY = yOf(7.5).toFixed(1);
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
      var step = list.length <= 7 ? 1 : (list.length <= 14 ? 2 : 5);
      var p = r.date.split('-');
      var lbl = (i % step === 0 || i === list.length - 1)
        ? '<text x="' + (x + barW / 2).toFixed(1) + '" y="' + (H - 5) + '" text-anchor="middle" fill="#9a86a2" font-family="Geist Mono, monospace" font-size="9">' + p[2] + '-' + p[1] + '</text>' : '';
      var ro = r.date.split('-').reverse().join('-').slice(0, 5) + ' · ' + fmtSleepHM(r.sleepMin) +
        ((dH + rH + lH > 0) ? (' (deep ' + fmtSleepHM(r.deepMin) + ' · rem ' + fmtSleepHM(r.remMin) + ' · light ' + fmtSleepHM(r.lightMin) + ')') : '');
      return '<g class="chart-hit" data-readout="' + escHtml(ro) + '" style="cursor:pointer;"><rect x="' + (padL + i * slotW).toFixed(1) + '" y="' + padT + '" width="' + slotW.toFixed(1) + '" height="' + plotH + '" fill="transparent"/>' + segs + lbl + '</g>';
    }).join('');
    return '<svg class="scrub-svg" data-target="pub-sleep-ro" viewBox="0 0 ' + W + ' ' + H + '" style="width:100%;height:auto;display:block;touch-action:pan-y;">' +
      '<line x1="' + padL + '" x2="' + (W - padR) + '" y1="' + (padT + plotH) + '" y2="' + (padT + plotH) + '" stroke="#dcc7da" stroke-width="1"/>' +
      '<line x1="' + padL + '" x2="' + (W - padR) + '" y1="' + targetY + '" y2="' + targetY + '" stroke="#b45372" stroke-opacity="0.55" stroke-dasharray="3 3"/>' +
      '<text x="2" y="' + (Number(targetY) + 3) + '" fill="#b45372" font-family="Geist Mono, monospace" font-size="8.5">7.5h</text>' +
      bars + '</svg>';
  }

  function buildPubHrvRhrSvg(rows) {
    var list = (rows || []).filter(function (d) { return d.hrv != null || d.rhr != null; });
    if (list.length < 2) return '';
    var W = 620, H = 128, padL = 34, padR = 34, padT = 14, padB = 22;
    var plotW = W - padL - padR, plotH = H - padT - padB;
    var xOf = function (i) { return padL + (i / (list.length - 1)) * plotW; };
    var hv = list.map(function (r) { return r.hrv; }).filter(function (v) { return v != null; });
    var rv = list.map(function (r) { return r.rhr; }).filter(function (v) { return v != null; });
    var hMin = hv.length ? Math.max(0, Math.min.apply(null, hv) - 8) : 0, hMax = hv.length ? Math.max.apply(null, hv) + 8 : 100;
    var rMin = rv.length ? Math.max(30, Math.min.apply(null, rv) - 4) : 40, rMax = rv.length ? Math.max.apply(null, rv) + 4 : 90;
    var yH = function (v) { return padT + plotH - ((v - hMin) / Math.max(1, hMax - hMin)) * plotH; };
    var yR = function (v) { return padT + plotH - ((v - rMin) / Math.max(1, rMax - rMin)) * plotH; };
    var hPts = [], rPts = [], dots = '', hits = '', slotW = plotW / Math.max(1, list.length - 1);
    list.forEach(function (r, i) {
      var x = xOf(i).toFixed(1);
      if (r.hrv != null) { hPts.push(x + ',' + yH(r.hrv).toFixed(1)); dots += '<circle cx="' + x + '" cy="' + yH(r.hrv).toFixed(1) + '" r="2.5" fill="#7c5894"/>'; }
      if (r.rhr != null) { rPts.push(x + ',' + yR(r.rhr).toFixed(1)); dots += '<circle cx="' + x + '" cy="' + yR(r.rhr).toFixed(1) + '" r="2.5" fill="#b45372"/>'; }
      var ro = r.date.split('-').reverse().join('-').slice(0, 5) +
        (r.hrv != null ? (' · hrv ' + Math.round(r.hrv) + 'ms') : '') +
        (r.rhr != null ? (' · rhr ' + Math.round(r.rhr) + 'bpm') : '') +
        (r.recovery != null ? (' · rec ' + r.recovery + '%') : '');
      hits += '<g class="chart-hit" data-x="' + x + '" data-readout="' + escHtml(ro) + '" style="cursor:pointer;"><rect x="' + (Number(x) - slotW / 2).toFixed(1) + '" y="' + padT + '" width="' + slotW.toFixed(1) + '" height="' + plotH + '" fill="transparent"/></g>';
    });
    var lbls = list.map(function (r, i) {
      var step = list.length <= 7 ? 1 : (list.length <= 14 ? 2 : 5);
      if (i % step !== 0 && i !== list.length - 1) return '';
      var p = r.date.split('-');
      return '<text x="' + xOf(i).toFixed(1) + '" y="' + (H - 5) + '" text-anchor="middle" fill="#9a86a2" font-family="Geist Mono, monospace" font-size="9">' + p[2] + '-' + p[1] + '</text>';
    }).join('');
    return '<svg class="scrub-svg" data-target="pub-hrv-ro" viewBox="0 0 ' + W + ' ' + H + '" style="width:100%;height:auto;display:block;touch-action:pan-y;">' +
      '<line x1="' + padL + '" x2="' + (W - padR) + '" y1="' + (padT + plotH) + '" y2="' + (padT + plotH) + '" stroke="#dcc7da" stroke-width="1"/>' +
      (hv.length ? '<text x="2" y="' + (padT + 4) + '" fill="#7c5894" font-family="Geist Mono, monospace" font-size="8.5">' + Math.round(hMax) + '</text><text x="2" y="' + (padT + plotH) + '" fill="#7c5894" font-family="Geist Mono, monospace" font-size="8.5">' + Math.round(hMin) + '</text>' : '') +
      (rv.length ? '<text x="' + (W - 2) + '" y="' + (padT + 4) + '" text-anchor="end" fill="#b45372" font-family="Geist Mono, monospace" font-size="8.5">' + Math.round(rMax) + '</text><text x="' + (W - 2) + '" y="' + (padT + plotH) + '" text-anchor="end" fill="#b45372" font-family="Geist Mono, monospace" font-size="8.5">' + Math.round(rMin) + '</text>' : '') +
      '<line class="scrub-cursor" x1="0" x2="0" y1="' + padT + '" y2="' + (padT + plotH) + '" stroke="#9c7598" stroke-width="1" stroke-dasharray="2 2" style="display:none;"/>' +
      (hPts.length >= 2 ? '<path d="M ' + hPts.join(' L ') + '" fill="none" stroke="#7c5894" stroke-width="1.8" stroke-linejoin="round"/>' : '') +
      (rPts.length >= 2 ? '<path d="M ' + rPts.join(' L ') + '" fill="none" stroke="#b45372" stroke-width="1.6" stroke-dasharray="4 2" stroke-linejoin="round"/>' : '') +
      dots + lbls + hits + '</svg>';
  }

  function buildPubBarSvg(items, valFn, labelFn, color, floorMax, targetId) {
    if (!items.length) return '';
    var W = 620, H = 124, padL = 38, padR = 12, padT = 12, padB = 22;
    var plotW = W - padL - padR, plotH = H - padT - padB;
    var maxV = Math.max(floorMax, Math.max.apply(null, items.map(valFn)));
    var slotW = plotW / items.length, barW = Math.max(6, Math.min(24, slotW * 0.6));
    var bars = items.map(function (it, i) {
      var v = valFn(it);
      var x = padL + i * slotW + (slotW - barW) / 2;
      var y = padT + plotH - (v / maxV) * plotH;
      var step = items.length <= 7 ? 1 : (items.length <= 14 ? 2 : 5);
      var p = it.date.split('-');
      var lbl = (i % step === 0 || i === items.length - 1)
        ? '<text x="' + (x + barW / 2).toFixed(1) + '" y="' + (H - 5) + '" text-anchor="middle" fill="#9a86a2" font-family="Geist Mono, monospace" font-size="9">' + p[2] + '-' + p[1] + '</text>' : '';
      return '<g class="chart-hit" data-readout="' + escHtml(labelFn(it)) + '" style="cursor:pointer;"><rect x="' + (padL + i * slotW).toFixed(1) + '" y="' + padT + '" width="' + slotW.toFixed(1) + '" height="' + plotH + '" fill="transparent"/><rect x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '" width="' + barW.toFixed(1) + '" height="' + Math.max(1, padT + plotH - y).toFixed(1) + '" fill="' + color + '" fill-opacity="0.45" stroke="' + color + '" stroke-width="0.8"/>' + lbl + '</g>';
    }).join('');
    return '<svg class="scrub-svg" data-target="' + targetId + '" viewBox="0 0 ' + W + ' ' + H + '" style="width:100%;height:auto;display:block;touch-action:pan-y;">' +
      '<line x1="' + padL + '" x2="' + (W - padR) + '" y1="' + (padT + plotH) + '" y2="' + (padT + plotH) + '" stroke="#dcc7da" stroke-width="1"/>' +
      '<text x="2" y="' + (padT + 5) + '" fill="#9a86a2" font-family="Geist Mono, monospace" font-size="8.5">' + Math.round(maxV) + '</text>' +
      bars + '</svg>';
  }

  function bindPubScrub(root) {
    root.querySelectorAll('.scrub-svg').forEach(function (svg) {
      var target = document.getElementById(svg.dataset.target);
      var cursor = svg.querySelector('.scrub-cursor');
      var hits = svg.querySelectorAll('.chart-hit');
      var activate = function (g) {
        if (!g) return;
        if (target) target.textContent = g.dataset.readout || target.dataset.default || '';
        if (cursor && g.dataset.x) {
          cursor.setAttribute('x1', g.dataset.x);
          cursor.setAttribute('x2', g.dataset.x);
          cursor.style.display = '';
        }
        hits.forEach(function (h) { h.style.opacity = h === g ? '1' : '0.45'; });
      };
      var reset = function () {
        if (target && target.dataset.default) target.textContent = target.dataset.default;
        if (cursor) cursor.style.display = 'none';
        hits.forEach(function (h) { h.style.opacity = '1'; });
      };
      hits.forEach(function (g) {
        g.addEventListener('pointerenter', function () { activate(g); });
        g.addEventListener('click', function () { activate(g); });
      });
      svg.addEventListener('pointerleave', reset);
    });
    root.querySelectorAll('.pip-hit').forEach(function (pip) {
      var target = document.getElementById(pip.dataset.target);
      if (!target) return;
      pip.addEventListener('pointerenter', function () { target.textContent = pip.dataset.readout || ''; });
      pip.addEventListener('click', function () { target.textContent = pip.dataset.readout || ''; });
      pip.addEventListener('pointerleave', function () { if (target.dataset.default) target.textContent = target.dataset.default; });
    });
  }

  function initHealthPage() {
    var mountEl = document.getElementById('public-health-body');
    var rangeEl = document.getElementById('archive-meds-range');
    if (!mountEl) return;

    var days = 30;
    function load() {
      var url = (apiBase ? apiBase + '/public/health' : '/api/public/health') + '?days=' + days;
      fetch(url, { headers: { Accept: 'application/json' } })
        .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
        .then(function (data) {
          var latest = data && data.latest;
          var list = (data && data.days) ? data.days : [];
          var nut = (data && data.nutrition) ? data.nutrition : [];
          var syncLabel = (data && data.lastSyncedAt)
            ? ('synced ' + formatDateDMY12(data.lastSyncedAt).replace(/^(\d{2}-\d{2})-\d{4}\s+/, '$1 '))
            : 'awaiting first sync';

          var bodyHtml = '';
          if (!latest) {
            bodyHtml = '<div class="log-empty">sleep and recovery data will appear here once synced.</div>';
          } else {
            var deep = latest.deepMin || 0, rem = latest.remMin || 0, light = latest.lightMin || 0, awake = latest.awakeMin || 0;
            var tot = deep + rem + light + awake;
            var stageHtml = tot > 0
              ? '<div style="margin-top:10px;">' +
                  '<div style="display:flex;height:9px;border:1px solid #dcc7da;overflow:hidden;">' +
                    '<div style="width:' + ((deep / tot) * 100).toFixed(1) + '%;background:#5c6a94;"></div>' +
                    '<div style="width:' + ((rem / tot) * 100).toFixed(1) + '%;background:#7c5894;"></div>' +
                    '<div style="width:' + ((light / tot) * 100).toFixed(1) + '%;background:#b45372;opacity:0.55;"></div>' +
                    '<div style="width:' + ((awake / tot) * 100).toFixed(1) + '%;background:#dcc7da;"></div>' +
                  '</div>' +
                  '<div style="display:flex;flex-wrap:wrap;gap:12px;margin-top:6px;font-family:Geist Mono,monospace;font-size:0.75rem;color:#756180;">' +
                    '<span>deep ' + fmtSleepHM(deep) + '</span><span>rem ' + fmtSleepHM(rem) + '</span><span>light ' + fmtSleepHM(light) + '</span><span>awake ' + fmtSleepHM(awake) + '</span>' +
                  '</div>' +
                '</div>'
              : '';
            var extraStats =
              (latest.workoutMin != null ? '<div class="insights-stat"><div class="insights-stat-label">workout</div><div class="insights-stat-val">' + Math.round(latest.workoutMin) + 'm</div></div>' : '') +
              (latest.steps != null ? '<div class="insights-stat"><div class="insights-stat-label">steps</div><div class="insights-stat-val">' + Math.round(latest.steps).toLocaleString() + '</div></div>' : '');

            bodyHtml =
              '<div class="insights-stat-strip" style="grid-template-columns:repeat(auto-fit,minmax(120px,1fr));margin-bottom:0;">' +
                '<div class="insights-stat"><div class="insights-stat-label">recovery</div><div class="insights-stat-val">' + (latest.recovery != null ? (latest.recovery + '%') : '-') + '</div></div>' +
                '<div class="insights-stat"><div class="insights-stat-label">sleep</div><div class="insights-stat-val">' + escHtml(fmtSleepHM(latest.sleepMin)) + '</div></div>' +
                '<div class="insights-stat"><div class="insights-stat-label">hrv</div><div class="insights-stat-val">' + (latest.hrv != null ? (Math.round(latest.hrv) + ' ms') : '-') + '</div></div>' +
                '<div class="insights-stat"><div class="insights-stat-label">rhr</div><div class="insights-stat-val">' + (latest.rhr != null ? (Math.round(latest.rhr) + ' bpm') : '-') + '</div></div>' +
                extraStats +
              '</div>' + stageHtml;
          }

          var sleepSvg = buildPubSleepSvg(list);
          var hrvSvg = buildPubHrvRhrSvg(list);
          var nutSvg = buildPubBarSvg(nut, function (d) { return d.kcal; }, function (d) { return d.date.split('-').reverse().join('-').slice(0, 5) + ' · ' + d.kcal + ' kcal · ' + d.proteinG + 'g P'; }, '#b45372', 2000, 'pub-food-ro');

          mountEl.innerHTML =
            '<div class="pbox pbox--window" style="margin-bottom:14px;">' +
              '<div class="pbox-header"><span class="pbox-title"><span class="pbox-pip" aria-hidden="true"></span><span>body &amp; sleep</span></span><span class="pbox-actions"><span class="pbox-meta">' + (latest ? latest.date.split('-').reverse().join('-') : ('last ' + days + 'd')) + '</span></span></div>' +
              '<div class="meds-chart-body">' + bodyHtml + '</div>' +
              '<div class="pbox-footer"><span class="pbox-footer-left"><span class="status-square" aria-hidden="true"></span><span>tracked with whoop 4.0</span></span><span>' + escHtml(syncLabel) + '</span></div>' +
            '</div>' +
            (sleepSvg ? '<div class="pbox pbox--telemetry" style="margin-bottom:14px;"><div class="pbox-header"><span class="pbox-title"><span class="pbox-pip pbox-pip--square" aria-hidden="true"></span><span>sleep stages</span></span><span class="pbox-actions"><span class="pbox-meta" id="pub-sleep-ro" data-default="last ' + days + 'd · hover/tap">last ' + days + 'd · hover/tap</span></span></div><div class="meds-chart-body">' + sleepSvg + '</div></div>' : '') +
            (hrvSvg ? '<div class="pbox pbox--telemetry" style="margin-bottom:14px;"><div class="pbox-header"><span class="pbox-title"><span class="pbox-pip pbox-pip--square" aria-hidden="true"></span><span>hrv &amp; rhr</span></span><span class="pbox-actions"><span class="pbox-meta" id="pub-hrv-ro" data-default="hrv ms · rhr bpm">hrv ms · rhr bpm</span></span></div><div class="meds-chart-body">' + hrvSvg + '</div></div>' : '') +
            (nutSvg ? '<div class="pbox pbox--telemetry" style="margin-bottom:14px;"><div class="pbox-header"><span class="pbox-title"><span class="pbox-pip pbox-pip--square" aria-hidden="true"></span><span>nutrition</span></span><span class="pbox-actions"><span class="pbox-meta" id="pub-food-ro" data-default="daily kcal · hover/tap">daily kcal · hover/tap</span></span></div><div class="meds-chart-body">' + nutSvg + '</div></div>' : '');
          bindPubScrub(mountEl);
        })
        .catch(function () { mountEl.innerHTML = '<div class="log-empty">unable to load health metrics.</div>'; });
    }

    if (rangeEl) {
      rangeEl.addEventListener('click', function (e) {
        var btn = e.target.closest('[data-range]');
        if (!btn) return;
        days = btn.dataset.range === '7' ? 7 : (btn.dataset.range === '90' ? 90 : 30);
        load();
      });
    }
    load();
  }

  document.addEventListener('DOMContentLoaded', function () {
    initLogsArchive();
    initHealthPage();
    initMedsArchive();
  });
})();
