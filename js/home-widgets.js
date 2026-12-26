/* ==========================================================================
   Public Blog Homepage Widgets:
     1. Body & Sleep Overview (WHOOP 4.0 via Worker)
     2. Music Player (Spotify via Worker, horizontal marquee, vinyl fallback art)
     3. Daily Intake (Today PK curve + Mon-Sun bars)
   ========================================================================== */

(function () {
  'use strict';

  var isLocalDev = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
  var params = isLocalDev ? new URLSearchParams(window.location.search) : new URLSearchParams();

  // Only allow URL query API overrides during local preview (never in production)
  var apiBase = (params.get('api') || '').replace(/\/+$/, '');
  var IST_OFFSET_MIN = 330;
  var IST_OFFSET_MS = IST_OFFSET_MIN * 60000;
  var tzOffsetMin = IST_OFFSET_MIN;

  var CONFIG = {
    apiBase: apiBase,
    healthApiUrl: params.get('health_api') || (apiBase ? apiBase + '/public/health?days=7' : '/api/public/health?days=7'),
    intakeApiUrl: params.get('intake_api') || (apiBase ? apiBase + '/public/intakes' : ''),
    musicApiUrl: params.get('music_api') || (apiBase ? apiBase + '/public/music' : ''),
    musicPollMs: 30000
  };

  function istParts(raw) {
    var ms;
    if (raw === undefined || raw === null) {
      ms = Date.now();
    } else if (typeof raw === 'number') {
      ms = raw;
    } else {
      var s = String(raw).trim();
      var naive = s.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?$/);
      ms = naive
        ? (Date.UTC(+naive[1], +naive[2] - 1, +naive[3], +naive[4], +naive[5], +(naive[6] || 0)) - IST_OFFSET_MS)
        : Date.parse(s);
    }
    if (isNaN(ms)) return null;
    var d = new Date(ms + IST_OFFSET_MS);
    var y = d.getUTCFullYear(), m = d.getUTCMonth(), day = d.getUTCDate();
    return {
      year: y,
      month: m,
      day: day,
      hours: d.getUTCHours(),
      minutes: d.getUTCMinutes(),
      weekdayMon0: (d.getUTCDay() + 6) % 7,
      ymd: y + '-' + pad2(m + 1) + '-' + pad2(day),
      ms: ms
    };
  }

  function safeHttpsUrl(raw, fallback) {
    var s = String(raw || '').trim();
    return /^https:\/\//i.test(s) ? s : fallback;
  }

  /* ------------------------------------------------------------------------
     PERMANENT FALLBACK ALBUM ART
     ------------------------------------------------------------------------ */

  var FALLBACK_ALBUM_ART =
    'data:image/svg+xml;utf8,' +
    encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120">' +
        '<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">' +
        '<stop offset="0%" stop-color="#ebd0ea"/>' +
        '<stop offset="55%" stop-color="#d5c6e3"/>' +
        '<stop offset="100%" stop-color="#b45372"/>' +
        '</linearGradient></defs>' +
        '<rect width="120" height="120" fill="url(#g)"/>' +
        '<circle cx="60" cy="60" r="38" fill="none" stroke="#32223c" stroke-width="1.5" opacity="0.5"/>' +
        '<circle cx="60" cy="60" r="26" fill="none" stroke="#32223c" stroke-width="0.9" opacity="0.28"/>' +
        '<circle cx="60" cy="60" r="14" fill="#faf4f8" stroke="#32223c" stroke-width="1.5"/>' +
        '<circle cx="60" cy="60" r="3.6" fill="#b45372"/>' +
        '<path d="M16 20h18M16 26h11" stroke="#32223c" stroke-width="1.6" opacity="0.45"/>' +
      '</svg>'
    );

  /* ------------------------------------------------------------------------
     Helpers
     ------------------------------------------------------------------------ */

  function pad2(n) {
    return n < 10 ? '0' + n : '' + n;
  }

  // Strictly dd-mm-yyyy h:mm AM/PM
  function formatTime12FromHM(h, m) {
    var period = h >= 12 ? 'PM' : 'AM';
    var h12 = h % 12;
    if (h12 === 0) h12 = 12;
    return h12 + ':' + pad2(m) + ' ' + period;
  }

  function formatDateDMY(raw) {
    if (!raw) return '';
    var p = istParts(raw);
    if (!p) return String(raw);
    return (
      pad2(p.day) + '-' + pad2(p.month + 1) + '-' + p.year +
      ' ' + formatTime12FromHM(p.hours, p.minutes)
    );
  }

  function formatRelativeUnix(unixSeconds) {
    var diff = Math.max(0, Math.floor(Date.now() / 1000) - Number(unixSeconds));
    if (diff < 60) return 'just now';
    if (diff < 3600) return Math.floor(diff / 60) + 'm ago';
    if (diff < 86400) return Math.floor(diff / 3600) + 'h ago';
    return Math.floor(diff / 86400) + 'd ago';
  }

  function parseTimeToHours(hhmm) {
    var parts = String(hhmm).split(':');
    return (parseInt(parts[0], 10) || 0) + (parseInt(parts[1], 10) || 0) / 60;
  }

  function formatHoursTo12(hours) {
    var totalMins = Math.round(hours * 60) % (24 * 60);
    if (totalMins < 0) totalMins += 24 * 60;
    return formatTime12FromHM(Math.floor(totalMins / 60), totalMins % 60);
  }

  function formatHHMMTo12(hhmm) {
    var p = String(hhmm || '').split(':');
    if (p.length < 2) return hhmm;
    return formatTime12FromHM(parseInt(p[0], 10) || 0, parseInt(p[1], 10) || 0);
  }

  function fmtSleepHM(mins) {
    if (mins == null || !isFinite(mins)) return '-';
    var m = Math.round(mins);
    return Math.floor(m / 60) + 'h ' + pad2(m % 60) + 'm';
  }

  /* ------------------------------------------------------------------------
     1. BODY & SLEEP OVERVIEW WIDGET (WHOOP 4.0)
     ------------------------------------------------------------------------ */

  function renderHomeHealth(data) {
    var body = document.getElementById('home-health-body');
    var dateEl = document.getElementById('home-health-date');
    if (!body) return;

    var latest = data && data.latest;
    if (!latest) {
      body.innerHTML = '<div class="log-empty">sleep and recovery data will appear here once synced.</div>';
      if (dateEl) dateEl.textContent = 'latest';
      return;
    }

    if (dateEl) dateEl.textContent = latest.date.split('-').reverse().join('-');

    var deep = latest.deepMin || 0, rem = latest.remMin || 0, light = latest.lightMin || 0, awake = latest.awakeMin || 0;
    var tot = deep + rem + light + awake;
    var stageHtml = '';
    if (Array.isArray(latest.sleepSegments) && latest.sleepSegments.length) {
      var segs = latest.sleepSegments;
      var minT = latest.bedtimeMs || segs[0].t;
      var maxT = latest.wakeMs || Math.max.apply(null, segs.map(function (s) { return s.t + s.d * 1000; }));
      var span = Math.max(60000, maxT - minT);
      var W = 320, H = 154, padL = 44, padR = 6, padT = 10, padB = 20;
      var plotW = W - padL - padR, plotH = H - padT - padB;
      var rowMeta = [
        { key: 'awake', label: 'awake', color: '#c46b78' },
        { key: 'rem', label: 'rem', color: '#7c5894' },
        { key: 'core', label: 'core', color: '#5c6a94' },
        { key: 'deep', label: 'deep', color: '#32223c' }
      ];
      var rowH = plotH / 4, barH = Math.max(9, rowH * 0.48), yOfKey = {}, colOfKey = {};
      rowMeta.forEach(function (rm, idx) { yOfKey[rm.key] = padT + idx * rowH + (rowH - barH) / 2; colOfKey[rm.key] = rm.color; });
      var xOf = function (t) { return padL + ((t - minT) / span) * plotW; };
      var grid = rowMeta.map(function (rm, idx) {
        var cy = padT + idx * rowH + rowH / 2;
        return '<line x1="' + padL + '" x2="' + (W - padR) + '" y1="' + cy.toFixed(1) + '" y2="' + cy.toFixed(1) + '" stroke="#ece0eb" stroke-width="1" stroke-dasharray="2 3"/>' +
          '<text x="0" y="' + (cy + 3).toFixed(1) + '" fill="' + rm.color + '" font-family="Geist Mono, monospace" font-size="7.5">' + rm.label + '</text>';
      }).join('');
      var connectors = '';
      var blocks = segs.map(function (s, idx) {
        var x1 = xOf(s.t), x2 = xOf(s.t + s.d * 1000), y = yOfKey[s.s], col = colOfKey[s.s] || '#7c5894';
        if (y === undefined) return '';
        if (idx > 0) {
          var py = yOfKey[segs[idx - 1].s];
          if (py !== undefined && py !== y) {
            connectors += '<line x1="' + x1.toFixed(1) + '" x2="' + x1.toFixed(1) + '" y1="' + (Math.min(py, y) + barH / 2).toFixed(1) + '" y2="' + (Math.max(py, y) + barH / 2).toFixed(1) + '" stroke="#cbb5cb" stroke-width="0.9" opacity="0.75"/>';
          }
        }
        return '<rect x="' + x1.toFixed(1) + '" y="' + y.toFixed(1) + '" width="' + Math.max(1.5, x2 - x1).toFixed(1) + '" height="' + barH.toFixed(1) + '" fill="' + col + '" fill-opacity="0.88"/>';
      }).join('');
      var bd = istParts(minT), wd = istParts(maxT);
      var bedStr = formatTime12FromHM(bd.hours, bd.minutes);
      var wakeStr = formatTime12FromHM(wd.hours, wd.minutes);
      stageHtml =
        '<div style="padding-top:12px;border-top:1px dotted #dcc7da;">' +
          '<div style="display:flex;justify-content:space-between;align-items:baseline;gap:8px;margin-bottom:6px;font-family:Geist Mono,monospace;font-size:0.66rem;color:#9a86a2;">' +
            '<span>sleep · <strong style="color:#32223c;font-weight:600;">' + fmtSleepHM(latest.sleepMin) + '</strong></span>' +
            '<span>deep ' + fmtSleepHM(deep) + ' · rem ' + fmtSleepHM(rem) + '</span>' +
          '</div>' +
          '<svg viewBox="0 0 ' + W + ' ' + H + '" style="width:100%;height:auto;display:block;">' +
            grid + connectors + blocks +
            '<line x1="' + padL + '" x2="' + (W - padR) + '" y1="' + (padT + plotH) + '" y2="' + (padT + plotH) + '" stroke="#dcc7da" stroke-width="1"/>' +
            '<text x="' + padL + '" y="' + (H - 3) + '" text-anchor="start" fill="#9a86a2" font-family="Geist Mono, monospace" font-size="8">' + bedStr + '</text>' +
            '<text x="' + (W - padR) + '" y="' + (H - 3) + '" text-anchor="end" fill="#9a86a2" font-family="Geist Mono, monospace" font-size="8">' + wakeStr + '</text>' +
          '</svg>' +
        '</div>';
    } else if (tot > 0) {
      stageHtml = '<div style="padding-top:12px;border-top:1px dotted #dcc7da;">' +
          '<div style="display:flex;justify-content:space-between;align-items:baseline;margin-bottom:6px;font-family:Geist Mono,monospace;font-size:0.66rem;color:#9a86a2;">' +
            '<span>sleep · <strong style="color:#32223c;font-weight:600;">' + fmtSleepHM(latest.sleepMin) + '</strong></span>' +
            '<span>deep ' + fmtSleepHM(deep) + ' · rem ' + fmtSleepHM(rem) + '</span>' +
          '</div>' +
          '<div style="display:flex;height:9px;border:1px solid #dcc7da;overflow:hidden;">' +
            '<div style="width:' + ((deep / tot) * 100).toFixed(1) + '%;background:#5c6a94;"></div>' +
            '<div style="width:' + ((rem / tot) * 100).toFixed(1) + '%;background:#7c5894;"></div>' +
            '<div style="width:' + ((light / tot) * 100).toFixed(1) + '%;background:#b45372;opacity:0.55;"></div>' +
            '<div style="width:' + ((awake / tot) * 100).toFixed(1) + '%;background:#dcc7da;"></div>' +
          '</div>' +
        '</div>';
    }

    var cell = function (lbl, val, col, subLbl) {
      return '<div style="padding:10px 12px;border:1px solid #dcc7da;background:#fefafd;min-width:0;">' +
        '<div style="display:flex;justify-content:space-between;align-items:baseline;gap:6px;font-family:Geist Mono,monospace;font-size:0.66rem;color:#9a86a2;">' +
          '<span>' + lbl + '</span>' +
          (subLbl ? '<span style="font-size:0.62rem;white-space:nowrap;">' + subLbl + '</span>' : '') +
        '</div>' +
        '<div style="font-family:Geist Mono,monospace;font-size:1rem;font-weight:500;color:' + (col || '#32223c') + ';margin-top:2px;white-space:nowrap;">' + val + '</div>' +
      '</div>';
    };

    var actLabel = 'steps', actVal = '-', actSub = '';
    if (latest.steps != null) {
      actVal = Math.round(latest.steps).toLocaleString();
      if (latest.activeKcal != null) actSub = Math.round(latest.activeKcal) + ' kcal';
    } else if (latest.activeKcal != null) {
      actLabel = 'active';
      actVal = Math.round(latest.activeKcal) + ' kcal';
    }

    body.innerHTML =
      '<div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;">' +
        cell('recovery', latest.recovery != null ? (latest.recovery + '%') : '-', '#7c5894') +
        cell(actLabel, actVal, '#b06722', actSub) +
        cell('hrv', latest.hrv != null ? (Math.round(latest.hrv) + ' ms') : '-', '#b45372') +
        cell('rhr', latest.rhr != null ? (Math.round(latest.rhr) + ' bpm') : '-', '#32223c') +
      '</div>' + stageHtml;
  }

  function initHomeHealth() {
    fetch(CONFIG.healthApiUrl, { headers: { Accept: 'application/json' } })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(renderHomeHealth)
      .catch(function () { renderHomeHealth({ latest: null }); });
  }

  /* ------------------------------------------------------------------------
     2. MUSIC WIDGET (Spotify via Worker + Horizontal Marquee + Vinyl Fallback)
     ------------------------------------------------------------------------ */

  function updateTrackMarquee() {
    var viewport = document.getElementById('music-track-viewport');
    var trackEl = document.getElementById('music-track');
    if (!viewport || !trackEl) return;

    trackEl.classList.remove('is-scrolling');
    viewport.classList.remove('is-overflowing');
    trackEl.style.removeProperty('--marquee-dist');
    trackEl.style.removeProperty('--marquee-duration');

    var overflow = Math.ceil(trackEl.scrollWidth - viewport.clientWidth);
    if (overflow > 4) {
      var travel = overflow + 14;
      var duration = Math.max(7, Math.min(22, travel / 24 + 4.5));
      trackEl.style.setProperty('--marquee-dist', '-' + travel + 'px');
      trackEl.style.setProperty('--marquee-duration', duration.toFixed(1) + 's');
      viewport.classList.add('is-overflowing');
      void trackEl.offsetWidth;
      trackEl.classList.add('is-scrolling');
    }
  }

  function renderTrack(track) {
    var coverWrap = document.getElementById('music-cover-wrap');
    var trackEl = document.getElementById('music-track');
    var artistEl = document.getElementById('music-artist');
    var albumEl = document.getElementById('music-album');
    var stateEl = document.getElementById('music-state');
    var stateText = document.getElementById('music-state-text');
    var timeEl = document.getElementById('music-time');

    if (!trackEl || !coverWrap) return;

    coverWrap.textContent = '';
    var img = document.createElement('img');
    img.className = 'music-cover';
    img.src = safeHttpsUrl(track.image, FALLBACK_ALBUM_ART);
    img.alt = (track.album || track.title || 'Album') + ' cover';
    img.loading = 'lazy';
    img.onerror = function () {
      if (img.src !== FALLBACK_ALBUM_ART) img.src = FALLBACK_ALBUM_ART;
    };
    coverWrap.appendChild(img);

    trackEl.textContent = track.title || 'Not playing';
    trackEl.href = safeHttpsUrl(track.url, 'https://open.spotify.com');
    if (artistEl) artistEl.textContent = track.artist || '';
    if (albumEl) albumEl.textContent = track.album || '';

    requestAnimationFrame(updateTrackMarquee);

    if (stateEl && stateText) {
      if (track.nowPlaying) {
        stateEl.classList.add('is-live');
        stateText.textContent = 'now playing';
      } else {
        stateEl.classList.remove('is-live');
        stateText.textContent = 'last played';
      }
    }

    if (timeEl) {
      timeEl.textContent = track.relativeTime || '';
    }
  }

  function fetchSpotifyFromWorker(url, onFailure) {
    fetch(url, { headers: { Accept: 'application/json' } })
      .then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.json();
      })
      .then(function (track) {
        if (!track || !track.title) throw new Error('Empty track');
        renderTrack({
          title: track.title,
          artist: track.artist,
          album: track.album || '',
          url: track.url || 'https://open.spotify.com',
          image: track.image || FALLBACK_ALBUM_ART,
          nowPlaying: Boolean(track.nowPlaying),
          relativeTime: track.nowPlaying
            ? 'live'
            : (track.relativeTime || (track.playedAt ? formatRelativeUnix(track.playedAt) : ''))
        });
      })
      .catch(function () {
        if (onFailure) onFailure();
      });
  }

  function renderIdleMusic() {
    renderTrack({
      title: 'Nothing playing',
      artist: 'Spotify',
      album: '',
      url: 'https://open.spotify.com',
      image: FALLBACK_ALBUM_ART,
      nowPlaying: false,
      relativeTime: ''
    });
  }

  function initMusic() {
    var url = CONFIG.musicApiUrl || '/api/public/music';

    fetchSpotifyFromWorker(url, renderIdleMusic);
    setInterval(function () {
      if (!document.hidden) fetchSpotifyFromWorker(url);
    }, CONFIG.musicPollMs);
  }

  /* ------------------------------------------------------------------------
     3. INTAKE WIDGET (Today PK Curve + Monday-Sunday Weekly Bars)
     ------------------------------------------------------------------------ */

  /* Exact Piru PKModel.concentration (Shared/Engines/PKModel.swift):
     A(t) = D * (ka / (ka - ke)) * (e^(-ke*t) - e^(-ka*t)) */
  function batemanSingle(dtHours, dose, ka, ke) {
    if (dtHours < 0 || dose <= 0 || ka <= 0 || ke <= 0) return 0;
    if (Math.abs(ka - ke) < 1e-10) {
      return Math.max(0, dose * ke * dtHours * Math.exp(-ke * dtHours));
    }
    return Math.max(0, dose * (ka / (ka - ke)) * (Math.exp(-ke * dtHours) - Math.exp(-ka * dtHours)));
  }

  function evaluateCurve(tHour, doses, ka, halfLifeHours) {
    var ke = Math.LN2 / Math.max(0.05, halfLifeHours || 5.0);
    var effKa = (ka && ka > 0) ? ka : (4 * ke);
    var total = 0;
    for (var i = 0; i < doses.length; i++) {
      var dt = tHour - doses[i].hour;
      if (dt >= 0) total += batemanSingle(dt, doses[i].amount, effKa, ke);
    }
    return total;
  }

  function classifyPhase(value, slope, peakVal) {
    if (peakVal <= 0 || value < peakVal * 0.05) return 'baseline';
    if (value >= peakVal * 0.78) return 'peak';
    return slope > 0 ? 'onset' : 'offset';
  }

  function initIntakeWidget(dataset) {
    var chartEl = document.getElementById('intake-chart');
    var legendEl = document.getElementById('intake-legend');
    var readoutEl = document.getElementById('intake-readout');
    var headingEl = document.getElementById('intake-heading');
    var statLeftEl = document.getElementById('intake-stat-left');
    var statRightEl = document.getElementById('intake-stat-right');

    if (!chartEl) return;
    if (headingEl) headingEl.textContent = 'intake · today';

    var substancesList = (dataset && Array.isArray(dataset.substances)) ? dataset.substances : [];
    var svgNS = 'http://www.w3.org/2000/svg';
    var todayIdx = (dataset && typeof dataset.todayWeekdayIndex === 'number')
      ? dataset.todayWeekdayIndex
      : istParts().weekdayMon0;

    var activeCurves = [];
    var activeBars = [];

    substancesList.forEach(function (sub) {
      var rawDoses = (sub.doses || [])
        .map(function (d) { return { time: d.time, hour: parseTimeToHours(d.time), amount: Number(d.amount) || 0 }; })
        .filter(function (d) { return d.amount > 0; })
        .sort(function (a, b) { return a.hour - b.hour; });

      if (sub.type === 'curve') {
        if (rawDoses.length) {
          var totalAmt = Math.round(rawDoses.reduce(function (a, d) { return a + d.amount; }, 0) * 100) / 100;
          var hlH = sub.halfLifeHours || 5.0;
          var defKa = 4 * (Math.LN2 / Math.max(0.05, hlH));
          activeCurves.push({
            id: sub.id,
            name: sub.name,
            kind: 'curve',
            unit: sub.unit,
            color: sub.color,
            ka: sub.ka || defKa,
            halfLifeHours: hlH,
            doses: rawDoses,
            totalAmt: totalAmt
          });
        }
      } else {
        var todayVal = rawDoses.length
          ? Math.round(rawDoses.reduce(function (a, d) { return a + d.amount; }, 0) * 100) / 100
          : ((sub.values && sub.values[todayIdx]) ? Number(sub.values[todayIdx]) : 0);
        if (todayVal > 0) {
          var barDoses = rawDoses.length ? rawDoses : [{ time: '13:00', hour: 13.0, amount: todayVal }];
          activeBars.push({
            id: sub.id,
            name: sub.name,
            kind: 'bar',
            unit: sub.unit,
            color: sub.color,
            doses: barDoses,
            totalAmt: todayVal
          });
        }
      }
    });

    var allSeries = activeCurves.concat(activeBars);

    function setReadout(leftText, rightValue, badgeText) {
      if (!readoutEl) return;
      readoutEl.textContent = '';
      var l = document.createElement('span');
      l.textContent = leftText;
      var rWrap = document.createElement('span');
      var r = document.createElement('strong');
      r.textContent = rightValue;
      rWrap.appendChild(r);
      if (badgeText) {
        var b = document.createElement('span');
        b.className = 'phase-badge';
        b.textContent = badgeText;
        rWrap.appendChild(b);
      }
      readoutEl.appendChild(l);
      readoutEl.appendChild(rWrap);
    }

    var allTodayDoses = [];
    activeCurves.forEach(function (c) { c.doses.forEach(function (d) { allTodayDoses.push(d); }); });
    activeBars.forEach(function (b) { b.doses.forEach(function (d) { allTodayDoses.push(d); }); });

    if (!allSeries.length || !allTodayDoses.length) {
      chartEl.textContent = '';
      if (legendEl) legendEl.textContent = '';
      var empty = document.createElement('div');
      empty.className = 'log-empty';
      empty.textContent = 'nothing logged today yet.';
      chartEl.appendChild(empty);
      setReadout('today', '-', '');
      if (statLeftEl) statLeftEl.textContent = '1st dose · -';
      if (statRightEl) statRightEl.textContent = '0 logged today';
      return;
    }

    // Shared timeline starting at earliest dose across all curves & bars today
    var earliestDose = allTodayDoses.reduce(function (minD, d) {
      return d.hour < minD.hour ? d : minD;
    }, allTodayDoses[0]);
    var latestDose = allTodayDoses.reduce(function (maxD, d) {
      return d.hour > maxD.hour ? d : maxD;
    }, allTodayDoses[0]);

    var nowP = istParts();
    var currentHour = nowP.hours + nowP.minutes / 60;
    var startHour = earliestDose.hour;
    var spanHours = Math.max(14, Math.min(24 - startHour, Math.ceil(Math.max(latestDose.hour + 2, currentHour) - startHour)));
    var endHour = startHour + spanHours;
    var steps = 240;

    activeCurves.forEach(function (c) {
      var peak = 0.0001;
      c.samples = [];
      for (var i = 0; i <= steps; i++) {
        var t = startHour + (spanHours * i) / steps;
        var v = evaluateCurve(t, c.doses, c.ka, c.halfLifeHours);
        if (v > peak) peak = v;
        c.samples.push({ t: t, v: v });
      }
      c.peak = peak;
      c.ceiling = peak <= 10 ? Math.ceil(peak / 2) * 2 : Math.ceil(peak / 25) * 25;
    });

    activeBars.forEach(function (b) {
      var maxBar = Math.max.apply(null, b.doses.map(function (d) { return d.amount; }).concat([1]));
      b.ceiling = maxBar <= 10 ? Math.ceil(maxBar / 2) * 2 : Math.ceil(maxBar / 50) * 50;
    });

    var selectedId = allSeries[0].id;
    var clampedNow = Math.max(startHour, Math.min(endHour, currentHour));
    var inspectedHour = clampedNow;

    function getSelected() {
      return allSeries.find(function (s) { return s.id === selectedId; }) || allSeries[0];
    }

    function renderLegend() {
      if (!legendEl) return;
      legendEl.textContent = '';
      allSeries.forEach(function (itemMeta) {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'intake-legend-item' + (itemMeta.id === selectedId ? ' is-active' : '');
        var dot = document.createElement('span');
        dot.className = 'tab-dot';
        dot.style.background = itemMeta.color;
        btn.appendChild(dot);
        btn.appendChild(document.createTextNode(itemMeta.name));
        btn.addEventListener('click', function () {
          selectedId = itemMeta.id;
          renderAll();
        });
        legendEl.appendChild(btn);
      });
    }

    function renderAll() {
      var sel = getSelected();
      renderLegend();
      chartEl.textContent = '';

      var W = 300, H = 166, padL = 30, padR = 8, padT = 10, padB = 24;
      var plotW = W - padL - padR, plotH = H - padT - padB;
      var xOf = function (t) { return padL + ((t - startHour) / spanHours) * plotW; };
      var yOfFrac = function (f) { return padT + plotH - f * plotH; };

      var svg = document.createElementNS(svgNS, 'svg');
      svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
      svg.setAttribute('class', 'intake-svg');

      // Horizontal guides labeled with the selected substance's real unit scale
      var yCeil = sel.ceiling || 100;
      [0, 0.5, 1].forEach(function (frac) {
        var y = padT + plotH * (1 - frac);
        var line = document.createElementNS(svgNS, 'line');
        line.setAttribute('x1', padL); line.setAttribute('x2', W - padR);
        line.setAttribute('y1', y.toFixed(1)); line.setAttribute('y2', y.toFixed(1));
        line.setAttribute('stroke', frac === 0 ? '#9c7598' : '#dcc7da');
        line.setAttribute('stroke-width', frac === 0 ? '1' : '0.85');
        if (frac > 0) line.setAttribute('stroke-dasharray', '2 3');
        svg.appendChild(line);

        var lbl = document.createElementNS(svgNS, 'text');
        lbl.setAttribute('x', padL - 5); lbl.setAttribute('y', (y + 3.5).toFixed(1));
        lbl.setAttribute('text-anchor', 'end'); lbl.setAttribute('fill', '#8e7a96');
        lbl.setAttribute('font-family', 'Geist Mono, monospace'); lbl.setAttribute('font-size', '9.2');
        lbl.textContent = Math.round(yCeil * frac);
        svg.appendChild(lbl);
      });

      // 1. Draw vertical bars for non-curve daily meds (e.g. calcium) — NO mg tags on graph
      activeBars.forEach(function (b) {
        var isSel = b.id === sel.id;
        b.doses.forEach(function (d) {
          if (d.hour < startHour || d.hour > endHour) return;
          var bx = xOf(d.hour);
          var bw = isSel ? 11 : 9;
          var bh = (d.amount / b.ceiling) * plotH * 0.72;
          var by = padT + plotH - bh;

          var rect = document.createElementNS(svgNS, 'rect');
          rect.setAttribute('x', (bx - bw / 2).toFixed(1));
          rect.setAttribute('y', by.toFixed(1));
          rect.setAttribute('width', bw);
          rect.setAttribute('height', bh.toFixed(1));
          rect.setAttribute('fill', b.color);
          rect.setAttribute('fill-opacity', isSel ? '0.45' : '0.22');
          rect.setAttribute('stroke', b.color);
          rect.setAttribute('stroke-width', isSel ? '1.5' : '1');
          rect.setAttribute('opacity', isSel ? '1' : '0.6');
          rect.style.cursor = 'pointer';
          rect.addEventListener('click', function (ev) {
            ev.stopPropagation();
            selectedId = b.id;
            renderAll();
          });
          svg.appendChild(rect);
        });
      });

      // 2. Draw ALL overlapping PK curves (unselected first, selected on top)
      var orderedCurves = activeCurves.slice().sort(function (a, b) {
        if (a.id === sel.id) return 1;
        if (b.id === sel.id) return -1;
        return 0;
      });

      orderedCurves.forEach(function (c) {
        var isSel = c.id === sel.id;
        var coords = c.samples.map(function (pt) {
          return xOf(pt.t).toFixed(1) + ',' + yOfFrac(pt.v / c.ceiling).toFixed(1);
        });

        var area = document.createElementNS(svgNS, 'path');
        area.setAttribute('d', 'M ' + xOf(startHour).toFixed(1) + ',' + (padT + plotH).toFixed(1) + ' L ' + coords.join(' L ') + ' L ' + xOf(endHour).toFixed(1) + ',' + (padT + plotH).toFixed(1) + ' Z');
        area.setAttribute('fill', c.color);
        area.setAttribute('fill-opacity', isSel ? '0.16' : '0.06');
        svg.appendChild(area);

        var line = document.createElementNS(svgNS, 'path');
        line.setAttribute('d', 'M ' + coords.join(' L '));
        line.setAttribute('fill', 'none');
        line.setAttribute('stroke', c.color);
        line.setAttribute('stroke-width', isSel ? '2.2' : '1.5');
        line.setAttribute('stroke-linejoin', 'round');
        line.setAttribute('opacity', isSel ? '1' : '0.52');
        svg.appendChild(line);

        // Clean dotted vertical line ONLY where a new subsequent intake is taken on the same PK curve
        c.doses.forEach(function (d, dIdx) {
          if (dIdx === 0 || d.hour < startHour || d.hour > endHour) return;
          var dx = xOf(d.hour);
          var valAtDose = evaluateCurve(d.hour, c.doses, c.ka, c.halfLifeHours);
          var dy = yOfFrac(valAtDose / c.ceiling);

          var tick = document.createElementNS(svgNS, 'line');
          tick.setAttribute('x1', dx.toFixed(1)); tick.setAttribute('x2', dx.toFixed(1));
          tick.setAttribute('y1', dy.toFixed(1)); tick.setAttribute('y2', (padT + plotH).toFixed(1));
          tick.setAttribute('stroke', c.color);
          tick.setAttribute('stroke-width', isSel ? '1.3' : '0.95');
          tick.setAttribute('stroke-dasharray', '2 2.5');
          tick.setAttribute('opacity', isSel ? '0.95' : '0.5');
          svg.appendChild(tick);
        });
      });

      // Bottom X-axis time ticks in 12h AM/PM (readable size, no bolding)
      for (var k = 0; k <= 3; k++) {
        var tickHour = startHour + (spanHours * k) / 3;
        var tickText = document.createElementNS(svgNS, 'text');
        tickText.setAttribute('x', xOf(tickHour).toFixed(1));
        tickText.setAttribute('y', H - 5);
        tickText.setAttribute('text-anchor', k === 0 ? 'start' : (k === 3 ? 'end' : 'middle'));
        tickText.setAttribute('fill', '#8e7a96');
        tickText.setAttribute('font-weight', '400');
        tickText.setAttribute('font-family', 'Geist Mono, monospace');
        tickText.setAttribute('font-size', '9.2');
        tickText.textContent = formatHoursTo12(tickHour);
        svg.appendChild(tickText);
      }

      // Interactive scrub cursor for the SELECTED substance
      var cursorLine = document.createElementNS(svgNS, 'line');
      cursorLine.setAttribute('y1', padT); cursorLine.setAttribute('y2', padT + plotH);
      cursorLine.setAttribute('stroke', '#9c7598'); cursorLine.setAttribute('stroke-width', '1');
      cursorLine.setAttribute('stroke-dasharray', '2 2');
      svg.appendChild(cursorLine);

      var cursorDot = document.createElementNS(svgNS, 'rect');
      cursorDot.setAttribute('width', '6'); cursorDot.setAttribute('height', '6');
      cursorDot.setAttribute('fill', '#fefafd'); cursorDot.setAttribute('stroke', sel.color); cursorDot.setAttribute('stroke-width', '2');
      svg.appendChild(cursorDot);

      function updateCursorAt(hour) {
        var h = Math.max(startHour, Math.min(endHour, hour));
        inspectedHour = h;

        if (sel.kind === 'curve') {
          var cx = xOf(h);
          var val = evaluateCurve(h, sel.doses, sel.ka, sel.halfLifeHours);
          var nextVal = evaluateCurve(h + 0.08, sel.doses, sel.ka, sel.halfLifeHours);
          var cy = yOfFrac(val / sel.ceiling);
          var phase = classifyPhase(val, nextVal - val, sel.peak);

          cursorLine.setAttribute('x1', cx.toFixed(1));
          cursorLine.setAttribute('x2', cx.toFixed(1));
          cursorDot.style.display = '';
          cursorDot.setAttribute('x', (cx - 3).toFixed(1));
          cursorDot.setAttribute('y', (cy - 3).toFixed(1));
          setReadout(formatHoursTo12(h) + ' · ' + sel.name, Math.round(val) + ' ' + sel.unit, phase);
        } else {
          // Daily bar selected: snap cursor to nearest dose bar or show scrubbed time
          var nearest = sel.doses.reduce(function (best, d) {
            return Math.abs(d.hour - h) < Math.abs(best.hour - h) ? d : best;
          }, sel.doses[0]);
          var bx = xOf(nearest.hour);
          var bh = (nearest.amount / sel.ceiling) * plotH * 0.72;
          var by = padT + plotH - bh;
          cursorLine.setAttribute('x1', bx.toFixed(1));
          cursorLine.setAttribute('x2', bx.toFixed(1));
          cursorDot.style.display = '';
          cursorDot.setAttribute('x', (bx - 3).toFixed(1));
          cursorDot.setAttribute('y', (by - 3).toFixed(1));
          setReadout(formatHHMMTo12(nearest.time) + ' · ' + sel.name, nearest.amount + ' ' + sel.unit, 'logged');
        }
      }

      var scrubRect = document.createElementNS(svgNS, 'rect');
      scrubRect.setAttribute('x', padL); scrubRect.setAttribute('y', padT);
      scrubRect.setAttribute('width', plotW); scrubRect.setAttribute('height', plotH);
      scrubRect.setAttribute('fill', 'transparent');
      scrubRect.style.cursor = 'crosshair';

      function handlePointer(evt) {
        var rect = svg.getBoundingClientRect();
        if (!rect.width) return;
        var clientX = evt.touches ? evt.touches[0].clientX : evt.clientX;
        var frac = Math.max(0, Math.min(1, (((clientX - rect.left) / rect.width) * W - padL) / plotW));
        updateCursorAt(startHour + frac * spanHours);
      }

      // Clicking directly on SVG picks the closest substance near click point if clicking a bar/curve
      scrubRect.addEventListener('click', function (evt) {
        var rect = svg.getBoundingClientRect();
        if (!rect.width) return;
        var sx = ((evt.clientX - rect.left) / rect.width) * W;
        var sy = ((evt.clientY - rect.top) / rect.height) * H;
        var h = startHour + Math.max(0, Math.min(1, (sx - padL) / plotW)) * spanHours;

        var bestId = sel.id;
        var bestDist = 14; // px hit tolerance
        activeBars.forEach(function (b) {
          b.doses.forEach(function (d) {
            var dx = Math.abs(xOf(d.hour) - sx);
            var bh = (d.amount / b.ceiling) * plotH * 0.72;
            var by = padT + plotH - bh;
            if (dx < 9 && sy >= by - 4 && sy <= padT + plotH + 2 && dx < bestDist) {
              bestDist = dx;
              bestId = b.id;
            }
          });
        });
        activeCurves.forEach(function (c) {
          var v = evaluateCurve(h, c.doses, c.ka, c.halfLifeHours);
          if (v <= 0.5) return;
          var dy = Math.abs(yOfFrac(v / c.ceiling) - sy);
          if (dy < bestDist) {
            bestDist = dy;
            bestId = c.id;
          }
        });

        inspectedHour = h;
        if (bestId !== selectedId) {
          selectedId = bestId;
          renderAll();
        } else {
          updateCursorAt(h);
        }
      });

      scrubRect.addEventListener('mousemove', handlePointer);
      scrubRect.addEventListener('touchstart', handlePointer, { passive: true });
      scrubRect.addEventListener('touchmove', handlePointer, { passive: true });
      scrubRect.addEventListener('mouseleave', function () { updateCursorAt(clampedNow); });
      svg.appendChild(scrubRect);

      chartEl.appendChild(svg);
      updateCursorAt(sel.kind === 'curve' ? inspectedHour : sel.doses[0].hour);

      // Update footer with SELECTED substance's stats
      if (sel.kind === 'curve') {
        if (statLeftEl) {
          statLeftEl.textContent = sel.doses.length > 1
            ? (sel.doses.length + ' doses · 1st ' + formatHHMMTo12(sel.doses[0].time))
            : ('1st dose · ' + formatHHMMTo12(sel.doses[0].time));
        }
        if (statRightEl) statRightEl.textContent = 't½ ' + sel.halfLifeHours + 'h · ' + sel.totalAmt + ' ' + sel.unit;
      } else {
        if (statLeftEl) statLeftEl.textContent = 'taken · ' + sel.doses.map(function (d) { return formatHHMMTo12(d.time); }).join(', ');
        if (statRightEl) statRightEl.textContent = sel.totalAmt + ' ' + sel.unit + ' today';
      }
    }

    renderAll();
  }

  function initIntake() {
    var url = CONFIG.intakeApiUrl || '/api/public/intakes';
    fetch(url, { headers: { Accept: 'application/json' } })
      .then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      })
      .then(function (data) {
        initIntakeWidget(data || { substances: [] });
      })
      .catch(function () {
        initIntakeWidget({ substances: [] });
      });
  }

  function initMailChip() {
    var link = document.getElementById('home-mail-link');
    if (!link) return;
    var addr = [104, 105].map(function (c) { return String.fromCharCode(c); }).join('') +
      String.fromCharCode(64) +
      ['nirmitjoshi', 'com'].join('.');
    var wire = function () {
      if (!link.dataset.wired) {
        link.dataset.wired = '1';
        link.href = 'mailto:' + addr;
        link.title = addr;
      }
    };
    link.addEventListener('pointerenter', wire, { once: true });
    link.addEventListener('focus', wire, { once: true });
    link.addEventListener('contextmenu', wire, { once: true });
    link.addEventListener('click', function () {
      wire();
      var label = link.querySelector('span');
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(addr).then(function () {
          if (!label) return;
          if (link._copyTimer) clearTimeout(link._copyTimer);
          label.textContent = addr + ' · copied';
          link._copyTimer = setTimeout(function () { label.textContent = 'Mail'; }, 2600);
        }).catch(function () {});
      }
    });
  }

  document.addEventListener('DOMContentLoaded', function () {
    initMailChip();
    initHomeHealth();
    initMusic();
    initIntake();
    window.addEventListener('resize', updateTrackMarquee);
  });
})();
