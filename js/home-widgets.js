/* ==========================================================================
   Public Blog Homepage Widgets:
     1. Body & Sleep Overview (WHOOP 4.0 via Worker)
     2. Music Player (Spotify via Worker, horizontal marquee, vinyl fallback art)
     3. Active Now (Piru PK model via /api/public/intakes/history)
   ========================================================================== */

(function () {
  'use strict';

  var isLocalDev = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
  var params = isLocalDev ? new URLSearchParams(window.location.search) : new URLSearchParams();
  var apiBase = (params.get('api') || '').replace(/\/+$/, '');

  var CONFIG = {
    apiBase: apiBase,
    healthApiUrl: params.get('health_api') || (apiBase ? apiBase + '/public/health?days=7' : '/api/public/health?days=7'),
    intakeHistoryUrl: params.get('intake_api') || (apiBase ? apiBase + '/public/intakes/history' : '/api/public/intakes/history'),
    musicApiUrl: params.get('music_api') || (apiBase ? apiBase + '/public/music' : '/api/public/music'),
    musicPollMs: 30000
  };

  function safeHttpsUrl(raw, fallback) {
    var s = String(raw || '').trim();
    return /^https:\/\//i.test(s) ? s : fallback;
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

  function pad2(n) { return n < 10 ? '0' + n : '' + n; }

  function formatTime12FromHM(h, m) {
    var period = h >= 12 ? 'PM' : 'AM';
    var h12 = h % 12;
    if (h12 === 0) h12 = 12;
    return h12 + ':' + pad2(m) + ' ' + period;
  }

  function formatDateDMY(raw) {
    if (!raw) return '';
    var d = new Date(raw);
    if (isNaN(d.getTime())) return String(raw);
    return pad2(d.getDate()) + '-' + pad2(d.getMonth() + 1) + '-' + d.getFullYear() + ' ' + formatTime12FromHM(d.getHours(), d.getMinutes());
  }

  function formatRelativeUnix(unixSeconds) {
    var diff = Math.max(0, Math.floor(Date.now() / 1000) - Number(unixSeconds));
    if (diff < 60) return 'just now';
    if (diff < 3600) return Math.floor(diff / 60) + 'm ago';
    if (diff < 86400) return Math.floor(diff / 3600) + 'h ago';
    return Math.floor(diff / 86400) + 'd ago';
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
    var syncEl = document.getElementById('home-health-sync');
    var infoEl = document.getElementById('home-health-info');
    if (!body) return;

    var latest = data && data.latest;
    var tipWrap = document.getElementById('home-health-tip');
    var syncText = (data && data.lastSyncedAt)
      ? ('synced ' + formatDateDMY(data.lastSyncedAt).replace(/^(\d{2}-\d{2})-\d{4}\s+/, '$1 '))
      : 'awaiting sync';

    if (syncEl) syncEl.textContent = syncText;
    if (infoEl && tipWrap) {
      infoEl.onclick = function (e) {
        e.stopPropagation();
        tipWrap.classList.toggle('is-open');
      };
    }

    if (!latest) {
      body.innerHTML = '<div class="log-empty">sleep and recovery data will appear here once synced.</div>';
      if (dateEl) dateEl.textContent = 'latest';
      return;
    }

    if (dateEl) dateEl.textContent = latest.date.split('-').reverse().join('-');

    var deep = latest.deepMin || 0, rem = latest.remMin || 0, light = latest.lightMin || 0, awake = latest.awakeMin || 0;
    var tot = deep + rem + light + awake;
    var stageHtml = tot > 0
      ? '<div style="margin-top:12px;">' +
          '<div style="display:flex;height:9px;border:1px solid #dcc7da;overflow:hidden;">' +
            '<div style="width:' + ((deep / tot) * 100).toFixed(1) + '%;background:#5c6a94;"></div>' +
            '<div style="width:' + ((rem / tot) * 100).toFixed(1) + '%;background:#7c5894;"></div>' +
            '<div style="width:' + ((light / tot) * 100).toFixed(1) + '%;background:#b45372;opacity:0.55;"></div>' +
            '<div style="width:' + ((awake / tot) * 100).toFixed(1) + '%;background:#dcc7da;"></div>' +
          '</div>' +
          '<div style="display:flex;flex-wrap:wrap;gap:10px;margin-top:6px;font-family:Geist Mono,monospace;font-size:0.7rem;color:#756180;">' +
            '<span>deep ' + fmtSleepHM(deep) + '</span><span>rem ' + fmtSleepHM(rem) + '</span><span>light ' + fmtSleepHM(light) + '</span>' +
          '</div>' +
        '</div>'
      : '';

    var cell = function (lbl, val, col) {
      return '<div style="padding:8px 10px;border:1px solid #dcc7da;background:#fefafd;">' +
        '<div style="font-family:Geist Mono,monospace;font-size:0.66rem;color:#9a86a2;">' + lbl + '</div>' +
        '<div style="font-family:Geist Mono,monospace;font-size:1rem;font-weight:500;color:' + (col || '#32223c') + ';margin-top:2px;">' + val + '</div>' +
      '</div>';
    };

    body.innerHTML =
      '<div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;">' +
        cell('recovery', latest.recovery != null ? (latest.recovery + '%') : '-', '#7c5894') +
        cell('sleep', fmtSleepHM(latest.sleepMin), '#5c6a94') +
        cell('hrv', latest.hrv != null ? (Math.round(latest.hrv) + ' ms') : '-', '#b45372') +
        cell('rhr', latest.rhr != null ? (Math.round(latest.rhr) + ' bpm') : '-', '#32223c') +
        (latest.steps != null ? cell('steps', Math.round(latest.steps).toLocaleString(), '#32223c') : '') +
        (latest.activeKcal != null ? cell('active', Math.round(latest.activeKcal) + ' kcal', '#32223c') : '') +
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
    img.onerror = function () { if (img.src !== FALLBACK_ALBUM_ART) img.src = FALLBACK_ALBUM_ART; };
    coverWrap.appendChild(img);

    trackEl.textContent = track.title || 'Not playing';
    trackEl.href = safeHttpsUrl(track.url, 'https://open.spotify.com');
    if (artistEl) artistEl.textContent = track.artist || '';
    if (albumEl) albumEl.textContent = track.album || '';
    requestAnimationFrame(updateTrackMarquee);

    if (stateEl && stateText) {
      if (track.nowPlaying) { stateEl.classList.add('is-live'); stateText.textContent = 'now playing'; }
      else { stateEl.classList.remove('is-live'); stateText.textContent = 'last played'; }
    }
    if (timeEl) timeEl.textContent = track.relativeTime || '';
  }

  function fetchSpotifyFromWorker(url, onFailure) {
    fetch(url, { headers: { Accept: 'application/json' } })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(function (track) {
        if (!track || !track.title) throw new Error('Empty track');
        renderTrack({
          title: track.title,
          artist: track.artist,
          album: track.album || '',
          url: track.url || 'https://open.spotify.com',
          image: track.image || FALLBACK_ALBUM_ART,
          nowPlaying: Boolean(track.nowPlaying),
          relativeTime: track.nowPlaying ? 'live' : (track.relativeTime || (track.playedAt ? formatRelativeUnix(track.playedAt) : ''))
        });
      })
      .catch(function () { if (onFailure) onFailure(); });
  }

  function initMusic() {
    var idle = function () {
      renderTrack({ title: 'Nothing playing', artist: 'Spotify', album: '', url: 'https://open.spotify.com', image: FALLBACK_ALBUM_ART, nowPlaying: false, relativeTime: '' });
    };
    fetchSpotifyFromWorker(CONFIG.musicApiUrl, idle);
    setInterval(function () { if (!document.hidden) fetchSpotifyFromWorker(CONFIG.musicApiUrl); }, CONFIG.musicPollMs);
  }

  /* ------------------------------------------------------------------------
     3. ACTIVE NOW WIDGET (Piru PK Model — replaces homepage plasma curve)
     ------------------------------------------------------------------------ */

  var ACTIVE_FLOOR = 0.03;

  function pkKe(hl) { return Math.LN2 / Math.max(0.05, hl || 5.0); }
  function pkKa(sub, ke) { return (sub && Number(sub.ka) > 0) ? Number(sub.ka) : (4 * ke); }
  function pkFrac(dtH, ka, ke) {
    if (dtH < 0) return 0;
    if (dtH === 0 || ka <= 0 || ke <= 0) return 1;
    if (Math.abs(ka - ke) < 1e-10) return Math.min(1, Math.max(0, (1 + ke * dtH) * Math.exp(-ke * dtH)));
    return Math.min(1, Math.max(0, (ka * Math.exp(-ke * dtH) - ke * Math.exp(-ka * dtH)) / (ka - ke)));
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

  function fmtAgo(h) {
    if (h < 1 / 60) return 'just now';
    if (h < 1) return Math.floor(h * 60) + 'm ago';
    if (h < 24) return Math.floor(h) + 'h ago';
    return Math.floor(h / 24) + 'd ago';
  }

  function renderHomeActive(dataset) {
    var body = document.getElementById('home-active-body');
    var statLeft = document.getElementById('intake-stat-left');
    if (!body) return;

    var nowMs = Date.now();
    var subs = (dataset && dataset.substances) || [];
    var entries = ((dataset && dataset.entries) || []).map(function (e) {
      return { subId: e.substance_id, amount: Number(e.amount) || 0, ms: parseTakenMs(e.taken_at) };
    }).filter(function (l) { return !isNaN(l.ms) && l.amount > 0 && l.ms <= nowMs; });

    var active = subs.filter(function (s) { return s.type === 'curve' && Number(s.halfLifeHours) > 0; }).map(function (s) {
      var ke = pkKe(s.halfLifeHours);
      var ka = pkKa(s, ke);
      var totalActive = 0, totalDose = 0, lastDt = null;
      entries.forEach(function (l) {
        if (l.subId !== s.id) return;
        var dtH = (nowMs - l.ms) / 3600000;
        var frac = pkFrac(dtH, ka, ke);
        if (frac > ACTIVE_FLOOR) {
          totalActive += l.amount * frac;
          totalDose += l.amount;
          if (lastDt === null || dtH < lastDt) lastDt = dtH;
        }
      });
      if (totalDose <= 0) return null;
      var pct = Math.min(100, Math.max(0, Math.round((totalActive / totalDose) * 100)));
      return { sub: s, activeAmt: totalActive, pct: pct, lastDt: lastDt };
    }).filter(Boolean).sort(function (a, b) { return b.pct - a.pct; });

    if (statLeft) statLeft.textContent = active.length ? (active.length + ' active') : 'baseline';

    if (!active.length) {
      body.innerHTML = '<div class="log-empty">nothing currently modeled as active.</div>';
      return;
    }

    body.innerHTML = '<div class="home-active-list">' + active.slice(0, 5).map(function (c) {
      var col = safeColor(c.sub.color);
      return '<div class="home-active-row">' +
        '<div class="home-active-top">' +
          '<span class="home-active-name"><span class="tab-dot" style="background:' + col + '"></span>' + escHtml(c.sub.name) + '</span>' +
          '<span class="home-active-val" style="color:' + col + ';">' + escHtml(fmtAmt(c.activeAmt) + ' ' + c.sub.unit) + '</span>' +
        '</div>' +
        '<div class="home-active-sub"><span>' + escHtml(fmtAgo(c.lastDt)) + '</span><span>' + c.pct + '% left</span></div>' +
        '<div class="home-active-bar"><div class="home-active-bar-fill" style="width:' + c.pct + '%;background:' + col + ';"></div></div>' +
      '</div>';
    }).join('') + '</div>';
  }

  function initHomeActive() {
    fetch(CONFIG.intakeHistoryUrl, { headers: { Accept: 'application/json' } })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(renderHomeActive)
      .catch(function () { renderHomeActive({ substances: [], entries: [] }); });
  }

  document.addEventListener('DOMContentLoaded', function () {
    initHomeHealth();
    initMusic();
    initHomeActive();
    window.addEventListener('resize', updateTrackMarquee);
  });
})();
