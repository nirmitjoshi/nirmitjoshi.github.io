/* ==========================================================================
   Public Archive Pages (/logs.html & /meds.html)
   - Strict 12h AM/PM time formatting + dd-mm-yyyy dates
   - Custom Piru dropdown pickers
   - /meds.html: global substance buttons, rolling 7d/30d/month/all-time chart,
     and clean summary table (no cluttered cards or raw dose log)
   ========================================================================== */

(function () {
  'use strict';

  var params = new URLSearchParams(window.location.search);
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
      .replace(/"/g, '&quot;');
  }

  function batemanSingle(dt, dose, ka, ke) {
    if (dt <= 0 || dose <= 0) return 0;
    if (Math.abs(ka - ke) < 1e-4) return dose * ((dt * Math.exp(-ke * dt)) / ((1 / ke) * Math.exp(-1)));
    var tmax = Math.log(ka / ke) / (ka - ke);
    var p = Math.exp(-ke * tmax) - Math.exp(-ka * tmax);
    return p > 0 ? Math.max(0, dose * ((Math.exp(-ke * dt) - Math.exp(-ka * dt)) / p)) : 0;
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
    if (hours < 1) return Math.max(1, Math.round(hours * 60)) + 'm ago';
    if (hours < 48) return Math.round(hours) + 'h ago';
    return Math.round(hours / 24) + 'd ago';
  }

  function fmtUntil(ms) {
    var d = new Date(ms);
    var wd = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.getDay()];
    return wd + ', ' + formatTime12(d.getHours(), d.getMinutes());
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

      // 1. Modeled levels over time (Stacked multi-day PK curves)
      var plotDays = Math.min(rangeDays, activeRange === '7' ? 7 : (activeRange === '30' ? 14 : 30));
      var plotStartD = new Date(nowMs);
      plotStartD.setHours(0, 0, 0, 0);
      plotStartD.setDate(plotStartD.getDate() - (plotDays - 1));
      var plotStartMs = plotStartD.getTime();
      var plotEndMs = nowMs;
      var plotSpanMs = Math.max(3600000, plotEndMs - plotStartMs);

      var tracks = curveSubs.map(function (s) {
        var sLogs = parsedLogs.filter(function (l) { return l.subId === s.id && l.ms >= plotStartMs - 72 * 3600000 && l.ms <= plotEndMs; });
        if (!sLogs.some(function (l) { return l.ms >= plotStartMs; })) return null;
        var ka = s.ka || 2.0, ke = Math.LN2 / Math.max(0.25, s.halfLifeHours || 5.0);
        var samples = 120, pts = [], maxV = 0;
        for (var i = 0; i <= samples; i++) {
          var tMs = plotStartMs + (plotSpanMs * i) / samples;
          var v = 0;
          for (var j = 0; j < sLogs.length; j++) {
            var dtH = (tMs - sLogs[j].ms) / 3600000;
            if (dtH > 0 && dtH < 120) v += batemanSingle(dtH, sLogs[j].amount, ka, ke);
          }
          if (v > maxV) maxV = v;
          pts.push({ tMs: tMs, v: v });
        }
        return maxV > 0.01 ? { sub: s, pts: pts, maxV: maxV } : null;
      }).filter(Boolean);

      var levelsHtml = '';
      if (tracks.length) {
        var W = 620, lblW = 98, padR = 12, padT = 8, padB = 22, rowH = 38, rowGap = 10;
        var H = padT + tracks.length * rowH + Math.max(0, tracks.length - 1) * rowGap + padB;
        var plotW = W - lblW - padR;
        var xOf = function (ms) { return lblW + ((ms - plotStartMs) / plotSpanMs) * plotW; };
        var dayLines = '', dayLabels = '';
        var labelStep = plotDays <= 7 ? 1 : (plotDays <= 14 ? 2 : 5);
        for (var dIdx = 0; dIdx < plotDays; dIdx++) {
          var dm = new Date(plotStartMs + dIdx * 86400000);
          var dx = xOf(dm.getTime()).toFixed(1);
          dayLines += '<line x1="' + dx + '" x2="' + dx + '" y1="' + padT + '" y2="' + (H - padB) + '" stroke="#dcc7da" stroke-width="0.9" stroke-dasharray="2 3"/>';
          if (dIdx % labelStep === 0 || dIdx === plotDays - 1) {
            dayLabels += '<text x="' + (Number(dx) + 2) + '" y="' + (H - 6) + '" fill="#9a86a2" font-family="Geist Mono, monospace" font-size="9">' +
              dm.getDate() + ' ' + MONTH_SHORT[dm.getMonth()] + '</text>';
          }
        }
        var trackSvgs = tracks.map(function (tr, idx) {
          var baseY = padT + idx * (rowH + rowGap) + rowH;
          var usableH = rowH - 6;
          var coords = tr.pts.map(function (pt) {
            return xOf(pt.tMs).toFixed(1) + ',' + (baseY - (pt.v / tr.maxV) * usableH).toFixed(1);
          });
          var nameShort = tr.sub.name.length > 13 ? tr.sub.name.slice(0, 12) + '…' : tr.sub.name;
          return '<text x="' + (lblW - 8) + '" y="' + (baseY - usableH * 0.35).toFixed(1) + '" text-anchor="end" fill="#756180" font-family="Geist Mono, monospace" font-size="9.5">' + escHtml(nameShort) + '</text>' +
            '<line x1="' + lblW + '" x2="' + (W - padR) + '" y1="' + baseY + '" y2="' + baseY + '" stroke="' + escHtml(tr.sub.color) + '" stroke-opacity="0.35" stroke-width="1"/>' +
            '<path d="M ' + lblW + ',' + baseY + ' L ' + coords.join(' L ') + ' L ' + (W - padR) + ',' + baseY + ' Z" fill="' + escHtml(tr.sub.color) + '" fill-opacity="0.22"/>' +
            '<path d="M ' + coords.join(' L ') + '" fill="none" stroke="' + escHtml(tr.sub.color) + '" stroke-width="1.6" stroke-linejoin="round"/>';
        }).join('');
        levelsHtml = '<svg class="meds-history-svg" viewBox="0 0 ' + W + ' ' + H + '">' + dayLines + trackSvgs + dayLabels + '</svg>';
      } else {
        levelsHtml = '<div class="log-empty">no modeled levels logged in this window yet.</div>';
      }

      // 2. Modeled as Active right now
      var activeCards = curveSubs.map(function (s) {
        var ka = s.ka || 2.0, hl = s.halfLifeHours || 5.0, ke = Math.LN2 / Math.max(0.25, hl);
        var recent = parsedLogs.filter(function (l) {
          var dtH = (nowMs - l.ms) / 3600000;
          return l.subId === s.id && dtH >= 0 && dtH <= Math.max(24, hl * 9);
        }).reverse();
        if (!recent.length) return null;

        var contrib = [], totalActive = 0, totalDose = 0;
        recent.forEach(function (l) {
          var dtH = (nowMs - l.ms) / 3600000;
          var rem = batemanSingle(dtH, l.amount, ka, ke);
          if (rem >= Math.max(0.05, l.amount * 0.015)) {
            totalActive += rem;
            totalDose += l.amount;
            contrib.push({ log: l, rem: rem, dtH: dtH });
          }
        });
        if (!contrib.length || totalDose <= 0) return null;

        var clearMs = nowMs, thresh = totalDose * 0.02;
        for (var hStep = 0.5; hStep <= hl * 10; hStep += 0.5) {
          var probeMs = nowMs + hStep * 3600000;
          var sum = 0;
          contrib.forEach(function (c) { sum += batemanSingle((probeMs - c.log.ms) / 3600000, c.log.amount, ka, ke); });
          clearMs = probeMs;
          if (sum <= thresh) break;
        }
        var pct = Math.min(100, Math.max(1, Math.round((totalActive / totalDose) * 100)));
        return { sub: s, activeAmt: totalActive, totalDose: totalDose, pct: pct, lastAgoH: contrib[0].dtH, clearMs: clearMs, contrib: contrib.slice(0, 4) };
      }).filter(Boolean).sort(function (a, b) { return b.pct - a.pct; });

      var activeHtml = activeCards.length
        ? activeCards.map(function (c) {
            var dosesHtml = c.contrib.length > 1
              ? '<div class="active-med-doses">' + c.contrib.map(function (d) {
                  var shortD = formatDateDMY12(d.log.takenAt).replace(/^(\d{2}-\d{2})-\d{4}\s+/, '$1 at ');
                  return '<div class="active-med-dose-line"><span>' + escHtml(fmtAmt(d.log.amount) + ' ' + c.sub.unit) + '</span><span>' + escHtml(shortD) + '</span><span style="color:' + escHtml(c.sub.color) + ';">' + escHtml(fmtAmt(d.rem) + ' ' + c.sub.unit + ' left') + '</span></div>';
                }).join('') + '</div>'
              : '';
            return '<div class="active-med-item">' +
              '<div class="active-med-top">' +
                '<span class="active-med-name"><span class="tab-dot" style="background:' + escHtml(c.sub.color) + '"></span>' + escHtml(c.sub.name) + '</span>' +
                '<span class="active-med-val" style="color:' + escHtml(c.sub.color) + ';">' + escHtml(fmtAmt(c.activeAmt) + ' ' + c.sub.unit) + '</span>' +
              '</div>' +
              '<div class="active-med-sub">' +
                '<span>' + escHtml(fmtAgo(c.lastAgoH) + ' · active until ' + fmtUntil(c.clearMs)) + '</span>' +
                '<span>' + c.pct + '% of ' + escHtml(fmtAmt(c.totalDose) + ' ' + c.sub.unit) + ' left</span>' +
              '</div>' +
              '<div class="active-med-bar"><div class="active-med-bar-fill" style="width:' + c.pct + '%;background:' + escHtml(c.sub.color) + ';"></div></div>' +
              dosesHtml +
            '</div>';
          }).join('')
        : '<div class="log-empty">nothing currently modeled as active.</div>';

      // 3. Days used & longest break
      var usedDays = {};
      rangeLogs.forEach(function (l) { if (l.ymd) usedDays[l.ymd] = true; });
      var daysUsed = Object.keys(usedDays).length;
      var pctDays = Math.round((daysUsed / Math.max(1, rangeDays)) * 100);
      var longestBreak = 0, curBreak = 0;
      for (var bi = 0; bi < rangeDays; bi++) {
        var ymdB = toYMD(new Date(startMs + bi * 86400000));
        if (usedDays[ymdB]) curBreak = 0;
        else { curBreak++; if (curBreak > longestBreak) longestBreak = curBreak; }
      }

      // 4. Cumulative exposure + sparklines
      var cumulRows = subs.map(function (s) {
        var sLogs = rangeLogs.filter(function (l) { return l.subId === s.id; });
        if (!sLogs.length) return null;
        var total = Math.round(sLogs.reduce(function (a, l) { return a + l.amount; }, 0) * 100) / 100;
        var buckets = Math.min(24, Math.max(6, rangeDays));
        var span = Math.max(86400000, nowMs - startMs);
        var pts = [];
        for (var k = 0; k <= buckets; k++) {
          var tMs = startMs + (span * k) / buckets;
          var sum = 0;
          for (var j = 0; j < sLogs.length; j++) if (sLogs[j].ms <= tMs) sum += sLogs[j].amount;
          pts.push({ x: (k / buckets) * 120, y: 26 - (total > 0 ? (sum / total) * 22 : 0) });
        }
        var poly = pts.map(function (p) { return p.x.toFixed(1) + ',' + p.y.toFixed(1); }).join(' ');
        var spark = '<svg class="cumul-spark" viewBox="0 0 120 28">' +
          '<polygon points="0,27 ' + poly + ' 120,27" fill="' + escHtml(s.color) + '" fill-opacity="0.22"/>' +
          '<polyline points="' + poly + '" fill="none" stroke="' + escHtml(s.color) + '" stroke-width="1.6"/>' +
        '</svg>';
        return { sub: s, total: total, doses: sLogs.length, spark: spark };
      }).filter(Boolean).sort(function (a, b) { return b.doses - a.doses; });

      var cumulHtml = cumulRows.length
        ? cumulRows.map(function (r) {
            return '<div class="cumul-row">' +
              '<div><div class="active-med-name"><span class="tab-dot" style="background:' + escHtml(r.sub.color) + '"></span>' + escHtml(r.sub.name) + '</div>' +
              '<div class="cumul-meta">' + escHtml(fmtAmt(r.total) + ' ' + r.sub.unit) + ' · ' + r.doses + (r.doses === 1 ? ' dose' : ' doses') + '</div></div>' +
              r.spark +
            '</div>';
          }).join('')
        : '<div class="log-empty">no intakes logged in this range.</div>';

      // 5. Active together (co-exposure overlap)
      var activeCurvesInRange = curveSubs.filter(function (s) {
        return rangeLogs.some(function (l) { return l.subId === s.id; });
      });
      var coPairs = [];
      if (activeCurvesInRange.length >= 2) {
        var stepHours = rangeDays <= 14 ? 0.5 : 1;
        var stepMs = stepHours * 3600000;
        var logsBySid = {};
        activeCurvesInRange.forEach(function (s) {
          logsBySid[s.id] = parsedLogs.filter(function (l) { return l.subId === s.id && l.ms >= startMs - 72 * 3600000 && l.ms <= nowMs; });
        });
        var pairHours = {};
        for (var t = startMs; t <= nowMs; t += stepMs) {
          var onNow = [];
          for (var ci = 0; ci < activeCurvesInRange.length; ci++) {
            var cs = activeCurvesInRange[ci], cLogs = logsBySid[cs.id];
            var cka = cs.ka || 2.0, cke = Math.LN2 / Math.max(0.25, cs.halfLifeHours || 5.0);
            var vSum = 0;
            for (var li = 0; li < cLogs.length; li++) {
              var dt = (t - cLogs[li].ms) / 3600000;
              if (dt > 0 && dt < 96) vSum += batemanSingle(dt, cLogs[li].amount, cka, cke);
            }
            if (vSum >= Math.max(0.1, (cs.defaultAmount || 50) * 0.03)) onNow.push(cs);
          }
          for (var a = 0; a < onNow.length; a++) {
            for (var b = a + 1; b < onNow.length; b++) {
              var key = onNow[a].id + '|' + onNow[b].id;
              if (!pairHours[key]) pairHours[key] = { a: onNow[a], b: onNow[b], hours: 0 };
              pairHours[key].hours += stepHours;
            }
          }
        }
        coPairs = Object.keys(pairHours).map(function (k) { return pairHours[k]; })
          .filter(function (p) { return p.hours >= 0.5; })
          .sort(function (x, y) { return y.hours - x.hours; })
          .slice(0, 6);
      }

      var coHtml = coPairs.length
        ? coPairs.map(function (p) {
            var dur = p.hours >= 24 ? ((Math.round((p.hours / 24) * 10) / 10) + ' days') : ((Math.round(p.hours * 10) / 10) + 'h');
            return '<div class="coactive-row">' +
              '<span style="display:inline-flex;align-items:center;gap:6px;">' +
                '<span class="tab-dot" style="background:' + escHtml(p.a.color) + '"></span>' +
                '<span class="tab-dot" style="background:' + escHtml(p.b.color) + '"></span>' +
                '<span>' + escHtml(p.a.name + ' · ' + p.b.name) + '</span>' +
              '</span>' +
              '<span class="coactive-dur">' + escHtml(dur) + '</span>' +
            '</div>';
          }).join('')
        : '<div class="log-empty">no overlapping active windows in this range.</div>';

      var rangeLbl = activeRange === 'all' ? 'all time' : ('last ' + activeRange + ' days');

      mountEl.innerHTML =
        '<div class="pbox pbox--telemetry meds-chart-card">' +
          '<div class="pbox-header">' +
            '<span class="pbox-title"><span class="pbox-pip pbox-pip--square" aria-hidden="true"></span><span>modeled levels over time</span></span>' +
            '<span class="pbox-actions"><span class="pbox-meta">' + escHtml(plotDays + 'd window') + '</span></span>' +
          '</div>' +
          '<div class="meds-chart-body">' + levelsHtml + '</div>' +
        '</div>' +

        '<div class="insights-grid">' +
          '<div class="pbox pbox--window">' +
            '<div class="pbox-header">' +
              '<span class="pbox-title"><span class="pbox-pip" aria-hidden="true"></span><span>modeled as active</span></span>' +
              '<span class="pbox-actions"><span class="pbox-meta">right now</span></span>' +
            '</div>' +
            '<div class="meds-chart-body">' + activeHtml + '</div>' +
          '</div>' +

          '<div class="insights-col">' +
            '<div class="insights-stat-strip">' +
              '<div class="insights-stat"><div class="insights-stat-label">days used</div><div class="insights-stat-val">' + daysUsed + ' <span class="insights-stat-sub">/ ' + rangeDays + '</span></div></div>' +
              '<div class="insights-stat"><div class="insights-stat-label">of days</div><div class="insights-stat-val">' + pctDays + '%</div></div>' +
              '<div class="insights-stat"><div class="insights-stat-label">longest break</div><div class="insights-stat-val">' + longestBreak + 'd</div></div>' +
            '</div>' +
            '<div class="pbox pbox--telemetry">' +
              '<div class="pbox-header">' +
                '<span class="pbox-title"><span class="pbox-pip pbox-pip--square" aria-hidden="true"></span><span>active together</span></span>' +
                '<span class="pbox-actions"><span class="pbox-meta">' + escHtml(rangeLbl) + '</span></span>' +
              '</div>' +
              '<div class="meds-chart-body">' + coHtml + '</div>' +
            '</div>' +
          '</div>' +
        '</div>' +

        '<div class="pbox pbox--telemetry">' +
          '<div class="pbox-header">' +
            '<span class="pbox-title"><span class="pbox-pip pbox-pip--square" aria-hidden="true"></span><span>cumulative exposure</span></span>' +
            '<span class="pbox-actions"><span class="pbox-meta">' + escHtml(rangeLbl) + '</span></span>' +
          '</div>' +
          '<div class="meds-chart-body">' + cumulHtml + '</div>' +
        '</div>';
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

  document.addEventListener('DOMContentLoaded', function () {
    initLogsArchive();
    initMedsArchive();
  });
})();
