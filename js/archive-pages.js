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

      // 2. Consistency & Average Timing (meaningful signal instead of cumulative/co-exposure noise)
      var consistencyRows = subs.filter(function (s) { return !s.paused; }).map(function (s) {
        var sLogs = rangeLogs.filter(function (l) { return l.subId === s.id; });
        var daySet = {};
        var minsSum = 0;
        sLogs.forEach(function (l) {
          if (l.ymd) daySet[l.ymd] = true;
          var dt = new Date(l.ms);
          minsSum += dt.getHours() * 60 + dt.getMinutes();
        });
        var dCount = Object.keys(daySet).length;
        if (!dCount && s.schedule === 'as-taken') return null;
        var pct = Math.min(100, Math.round((dCount / Math.max(1, rangeDays)) * 100));
        var avgTime = sLogs.length ? formatTime12(Math.floor((minsSum / sLogs.length) / 60), Math.round((minsSum / sLogs.length) % 60)) : '-';
        return '<div class="coactive-row">' +
          '<span style="display:inline-flex;align-items:center;gap:6px;">' +
            '<span class="tab-dot" style="background:' + safeColor(s.color) + '"></span>' +
            '<span>' + escHtml(s.name) + '</span>' +
          '</span>' +
          '<span class="coactive-dur">' + dCount + '/' + rangeDays + 'd (' + pct + '%) · avg ' + escHtml(avgTime) + '</span>' +
        '</div>';
      }).filter(Boolean).join('');

      var rangeLbl = activeRange === 'all' ? 'all time' : ('last ' + activeRange + ' days');

      mountEl.innerHTML =
        '<div class="pbox pbox--window" style="margin-bottom:14px;">' +
          '<div class="pbox-header">' +
            '<span class="pbox-title"><span class="pbox-pip" aria-hidden="true"></span><span>active right now</span></span>' +
            '<span class="pbox-actions"><span class="pbox-meta">pk model</span></span>' +
          '</div>' +
          '<div class="meds-chart-body">' + activeHtml + '</div>' +
        '</div>' +

        '<div class="pbox pbox--telemetry">' +
          '<div class="pbox-header">' +
            '<span class="pbox-title"><span class="pbox-pip pbox-pip--square" aria-hidden="true"></span><span>adherence &amp; timing</span></span>' +
            '<span class="pbox-actions"><span class="pbox-meta">' + escHtml(rangeLbl) + '</span></span>' +
          '</div>' +
          '<div class="meds-chart-body">' + (consistencyRows || '<div class="log-empty">no intakes logged in this window.</div>') + '</div>' +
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

  function fmtSleepHM(mins) {
    if (mins == null || !isFinite(mins)) return '-';
    var m = Math.round(mins);
    return Math.floor(m / 60) + 'h ' + pad2(m % 60) + 'm';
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
          var nut = (data && data.nutrition) ? data.nutrition.slice().reverse().slice(0, 7) : [];

          var bodyHtml = '';
          if (!latest) {
            bodyHtml = '<div class="log-empty">biometric data will appear here once synced.</div>';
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
            bodyHtml =
              '<div class="insights-stat-strip" style="grid-template-columns:repeat(auto-fit,minmax(120px,1fr));margin-bottom:0;">' +
                '<div class="insights-stat"><div class="insights-stat-label">recovery</div><div class="insights-stat-val">' + (latest.recovery != null ? (latest.recovery + '%') : '-') + '</div></div>' +
                '<div class="insights-stat"><div class="insights-stat-label">sleep</div><div class="insights-stat-val">' + escHtml(fmtSleepHM(latest.sleepMin)) + '</div></div>' +
                '<div class="insights-stat"><div class="insights-stat-label">hrv</div><div class="insights-stat-val">' + (latest.hrv != null ? (Math.round(latest.hrv) + ' ms') : '-') + '</div></div>' +
                '<div class="insights-stat"><div class="insights-stat-label">rhr</div><div class="insights-stat-val">' + (latest.rhr != null ? (Math.round(latest.rhr) + ' bpm') : '-') + '</div></div>' +
              '</div>' + stageHtml;
          }

          var nutHtml = nut.length
            ? nut.map(function (n) {
                var p = n.date.split('-');
                return '<div class="coactive-row"><span>' + p[2] + '-' + p[1] + '-' + p[0] + '</span><span class="coactive-dur">' + n.kcal + ' kcal · ' + n.proteinG + 'g protein</span></div>';
              }).join('')
            : '<div class="log-empty">no nutrition logs in this window.</div>';

          mountEl.innerHTML =
            '<div class="pbox pbox--window" style="margin-bottom:14px;">' +
              '<div class="pbox-header"><span class="pbox-title"><span class="pbox-pip" aria-hidden="true"></span><span>sleep &amp; recovery</span></span><span class="pbox-actions"><span class="pbox-meta">' + (latest ? latest.date.split('-').reverse().join('-') : ('last ' + days + 'd')) + '</span></span></div>' +
              '<div class="meds-chart-body">' + bodyHtml + '</div>' +
            '</div>' +
            '<div class="pbox pbox--telemetry" style="margin-bottom:14px;">' +
              '<div class="pbox-header"><span class="pbox-title"><span class="pbox-pip pbox-pip--square" aria-hidden="true"></span><span>nutrition</span></span><span class="pbox-actions"><span class="pbox-meta">recent days</span></span></div>' +
              '<div class="meds-chart-body">' + nutHtml + '</div>' +
            '</div>';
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
