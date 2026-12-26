import { toDmy, formatTime12, parseHHMMToMin, istTodayYmd, istMidnightUtcMs } from '../shared/js/ist.js';
import { esc, safeHttpsUrl, fmtSleepHM, fmtAgo } from '../shared/js/format.js';
import { defaultKa, computeActiveLevels } from '../shared/js/pk.js';
import { icon } from '../shared/js/icons.js';
import { bindChartScrubbers, renderDailyIntakeStrip } from '../shared/js/charts-core.js';
import { buildHypnogramSvg } from '../shared/js/charts-sleep.js';
import { buildPkCurveSvg, buildPkLegendHtml, defaultPkSelection, pkNowSummary } from '../shared/js/charts-activity.js';

let lastHealthData = null;
let lastIntakeData = null;
let selectedPkId = '';
let unbindIntakeScrub = () => {};

function initMailChip() {
  const btn = document.getElementById('home-mail-link');
  if (!btn) return;
  const addr = [104, 105].map((c) => String.fromCharCode(c)).join('') + String.fromCharCode(64) + ['nirmitjoshi', 'com'].join('.');
  const labelEl = btn.querySelector('span');
  let copyTimer = null;

  const copyFallback = (text) => {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch {}
    document.body.removeChild(ta);
    return ok;
  };

  btn.addEventListener('click', async () => {
    let copied = false;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      try {
        await navigator.clipboard.writeText(addr);
        copied = true;
      } catch {
        copied = copyFallback(addr);
      }
    } else {
      copied = copyFallback(addr);
    }
    if (labelEl) {
      if (copyTimer) clearTimeout(copyTimer);
      labelEl.textContent = copied ? `${addr} · copied` : addr;
      copyTimer = setTimeout(() => { labelEl.textContent = 'mail'; }, 2400);
    }
  });
}

function renderHomeHealth() {
  const body = document.getElementById('home-health-body');
  const dateEl = document.getElementById('home-health-date');
  if (!body) return;

  const latest = lastHealthData && lastHealthData.latest;
  if (!latest) {
    body.innerHTML = '<div class="state-empty">no recent sleep or recovery data yet.</div>';
    if (dateEl) dateEl.textContent = 'latest';
    return;
  }

  if (dateEl) dateEl.textContent = toDmy(latest.date);

  const sleepVal = latest.sleepMin != null ? fmtSleepHM(latest.sleepMin) : '-';
  const sleepSub = (latest.deepMin != null || latest.remMin != null)
    ? `deep ${fmtSleepHM(latest.deepMin)} · rem ${fmtSleepHM(latest.remMin)}`
    : 'last night';

  const recVal = latest.recovery != null ? `${latest.recovery}%` : '-';
  const recSub = latest.recovery != null
    ? (latest.recovery >= 67 ? 'green zone' : (latest.recovery >= 34 ? 'yellow zone' : 'red zone'))
    : 'baseline';

  const hrvVal = latest.hrv != null ? `${Math.round(latest.hrv)} ms` : '-';
  const rhrVal = latest.rhr != null ? `${Math.round(latest.rhr)} bpm` : '-';

  const recZoneCls = latest.recovery != null
    ? (latest.recovery >= 67 ? 'kpi-cell--rec-green' : (latest.recovery >= 34 ? 'kpi-cell--rec-yellow' : 'kpi-cell--rec-red'))
    : '';
  const recDotCls = latest.recovery != null
    ? (latest.recovery >= 67 ? 'sw-sage' : (latest.recovery >= 34 ? 'sw-amber' : 'sw-love'))
    : 'sw-iris';

  const kpiHtml = `<div class="kpi-grid kpi-grid--2">
    <div class="kpi-cell">
      <span class="kpi-label"><span class="kpi-dot sw-rem" aria-hidden="true"></span><span>sleep</span></span>
      <span class="kpi-val">${esc(sleepVal)}</span>
      <span class="kpi-sub">${esc(sleepSub)}</span>
    </div>
    <div class="kpi-cell ${recZoneCls}">
      <span class="kpi-label"><span class="kpi-dot ${recDotCls}" aria-hidden="true"></span><span>recovery</span></span>
      <span class="kpi-val">${esc(recVal)}</span>
      <span class="kpi-sub">${esc(recSub)}</span>
    </div>
    <div class="kpi-cell">
      <span class="kpi-label"><span class="kpi-dot sw-iris" aria-hidden="true"></span><span>hrv</span></span>
      <span class="kpi-val">${esc(hrvVal)}</span>
      <span class="kpi-sub">overnight</span>
    </div>
    <div class="kpi-cell">
      <span class="kpi-label"><span class="kpi-dot sw-love" aria-hidden="true"></span><span>rhr</span></span>
      <span class="kpi-val">${esc(rhrVal)}</span>
      <span class="kpi-sub">resting</span>
    </div>
  </div>`;

  let hypnoHtml = '';
  if (Array.isArray(latest.sleepSegments) && latest.sleepSegments.length) {
    const windowStr = (latest.bedtimeMs && latest.wakeMs)
      ? `${formatTime12(latest.bedtimeMs)} to ${formatTime12(latest.wakeMs)}`
      : toDmy(latest.date);
    hypnoHtml = `<div class="bento-hypno-wrap">
      <div class="bento-hypno-meta">
        <span>sleep stages</span>
        <span>${esc(windowStr)}</span>
      </div>
      ${buildHypnogramSvg(latest, { compact: true, mini: true })}
    </div>`;
  }

  body.innerHTML = `${kpiHtml}${hypnoHtml}`;
}

async function initHomeHealth() {
  const body = document.getElementById('home-health-body');
  if (!body) return;
  try {
    const resp = await fetch('/api/public/health?days=7');
    if (!resp.ok) throw new Error('health fetch failed');
    lastHealthData = await resp.json();
    renderHomeHealth();
  } catch {
    body.innerHTML = '<div class="state-empty">health telemetry temporarily unavailable.</div>';
  }
}

async function fetchMusic() {
  const trackEl = document.getElementById('music-track');
  const viewportEl = document.getElementById('music-track-viewport');
  const artistEl = document.getElementById('music-artist');
  const albumEl = document.getElementById('music-album');
  const coverEl = document.getElementById('music-cover-wrap');
  const stateEl = document.getElementById('music-state');
  const stateTextEl = document.getElementById('music-state-text');
  const timeEl = document.getElementById('music-time');
  const profileLink = document.getElementById('music-profile-link');
  if (!trackEl) return;

  try {
    const resp = await fetch('/api/public/music');
    if (!resp.ok) throw new Error('music fetch failed');
    const data = await resp.json();

    if (!data || data.empty || !data.title) {
      if (coverEl) coverEl.innerHTML = icon('music', 18);
      trackEl.textContent = 'nothing playing';
      trackEl.href = 'https://open.spotify.com';
      trackEl.classList.remove('is-marquee');
      trackEl.style.removeProperty('--marquee-shift');
      if (artistEl) artistEl.textContent = 'spotify';
      if (albumEl) albumEl.textContent = '';
      if (stateEl) stateEl.classList.remove('is-live');
      if (stateTextEl) stateTextEl.textContent = 'idle';
      if (timeEl) timeEl.textContent = '';
      return;
    }

    const safeUrl = safeHttpsUrl(data.url) || 'https://open.spotify.com';
    const safeImg = safeHttpsUrl(data.image);
    if (coverEl) {
      coverEl.innerHTML = safeImg
        ? `<img src="${esc(safeImg)}" alt="" loading="lazy">`
        : icon('music', 18);
    }

    trackEl.textContent = data.title;
    trackEl.href = safeUrl;
    trackEl.classList.remove('is-marquee');
    trackEl.style.removeProperty('--marquee-shift');
    if (viewportEl && trackEl.scrollWidth > viewportEl.clientWidth + 2) {
      const shift = -(trackEl.scrollWidth - viewportEl.clientWidth + 16);
      trackEl.style.setProperty('--marquee-shift', `${shift}px`);
      trackEl.classList.add('is-marquee');
    }

    if (artistEl) artistEl.textContent = data.artist || '-';
    if (albumEl) albumEl.textContent = data.album || '';

    if (data.nowPlaying) {
      if (stateEl) stateEl.classList.add('is-live');
      if (stateTextEl) stateTextEl.textContent = 'now playing';
      if (timeEl) timeEl.textContent = 'live';
    } else {
      if (stateEl) stateEl.classList.remove('is-live');
      if (stateTextEl) stateTextEl.textContent = 'last played';
      if (timeEl) timeEl.textContent = data.playedAt ? fmtAgo(data.playedAt * 1000) : '';
    }
  } catch {
    if (coverEl) coverEl.innerHTML = icon('music', 18);
    if (stateTextEl) stateTextEl.textContent = 'unavailable';
  }
}

function initMusic() {
  const coverEl = document.getElementById('music-cover-wrap');
  if (coverEl && !coverEl.innerHTML.trim()) coverEl.innerHTML = icon('music', 18);
  fetchMusic();
  setInterval(() => {
    if (!document.hidden) fetchMusic();
  }, 60000);
}

function normalizeIntakePayload(data, nowMs) {
  const todayYmd = istTodayYmd(0, nowMs);
  const midnightMs = istMidnightUtcMs(todayYmd);
  const substances = Array.isArray(data?.substances) ? data.substances : [];
  const curves = [];
  const dailyToday = [];
  const syntheticLogs = [];
  let totalDosesToday = 0;

  for (const s of substances) {
    const todayDoses = Array.isArray(s.doses) ? s.doses : [];
    totalDosesToday += todayDoses.length;

    if (s.type === 'curve') {
      const hl = Number(s.halfLifeHours) || 5.0;
      const ka = Number(s.ka) || defaultKa(hl);
      // Homepage "intake · today" plots ONLY curve meds dosed today (zero yesterday-only ghosts)
      const hourDoses = [];
      for (const d of todayDoses) {
        const mins = parseHHMMToMin(d.time);
        if (mins != null) {
          hourDoses.push({ hour: mins / 60, amount: Number(d.amount) || 0 });
          if (Number.isFinite(midnightMs)) {
            syntheticLogs.push({ substanceId: s.id, amount: Number(d.amount) || 0, ms: midnightMs + mins * 60000 });
          }
        }
      }
      if (hourDoses.length) {
        curves.push({
          id: s.id,
          name: s.name,
          unit: s.unit || '',
          color: s.color || '#a43f60',
          ka,
          halfLifeHours: hl,
          doses: hourDoses,
        });
      }
    } else {
      let todayTotal = 0;
      for (const d of todayDoses) {
        const amt = Number(d.amount) || 0;
        todayTotal += amt;
        const mins = parseHHMMToMin(d.time);
        if (mins != null && Number.isFinite(midnightMs)) {
          syntheticLogs.push({ substanceId: s.id, amount: amt, ms: midnightMs + mins * 60000 });
        }
      }
      if (todayTotal > 0) {
        dailyToday.push({ id: s.id, name: s.name, unit: s.unit || '', todayTotal });
      }
    }
  }

  const active = computeActiveLevels(substances, syntheticLogs, nowMs).filter((a) => a.type === 'curve' && a.active);
  return { substances, curves, dailyToday, active, totalDosesToday };
}

function renderHomeIntake() {
  const body = document.getElementById('intake-body');
  const head = document.getElementById('intake-head');
  const chartEl = document.getElementById('intake-chart');
  const legendEl = document.getElementById('intake-legend');
  const dailyEl = document.getElementById('intake-daily');
  const statLeft = document.getElementById('intake-stat-left');
  const statRight = document.getElementById('intake-stat-right');
  if (!body || !chartEl) return;

  unbindIntakeScrub();
  unbindIntakeScrub = () => {};

  if (!lastIntakeData) {
    chartEl.innerHTML = '<div class="state-empty">intake data unavailable.</div>';
    if (dailyEl) dailyEl.innerHTML = '';
    return;
  }

  const nowMs = Date.now();
  const { curves, dailyToday, active, totalDosesToday } = normalizeIntakePayload(lastIntakeData, nowMs);
  const activeCount = active.length;

  if (statLeft) {
    statLeft.textContent = `${totalDosesToday} ${totalDosesToday === 1 ? 'dose' : 'doses'} today`;
  }
  if (statRight) {
    statRight.textContent = `${activeCount} active`;
  }
  if (dailyEl) {
    dailyEl.innerHTML = renderDailyIntakeStrip(dailyToday);
  }

  if (curves.length) {
    if (selectedPkId && !curves.some((c) => c.id === selectedPkId)) {
      selectedPkId = '';
    }
    const activeId = selectedPkId || defaultPkSelection(curves);
    const summary = pkNowSummary(curves, activeId, nowMs);

    if (head) {
      head.dataset.defEyebrow = summary.eyebrow;
      head.dataset.defVal = summary.val;
      head.dataset.defSub = summary.sub;
      const ey = head.querySelector('.chart-head-eyebrow');
      const va = head.querySelector('.chart-head-val');
      const su = head.querySelector('.chart-head-sub');
      if (ey) ey.textContent = summary.eyebrow;
      if (va) va.textContent = summary.val;
      if (su) su.textContent = summary.sub;
    }

    chartEl.innerHTML = buildPkCurveSvg(curves, { nowMs, selectedId: activeId, trimStart: true });
    if (legendEl) {
      legendEl.innerHTML = buildPkLegendHtml(curves, activeId);
    }
    const cleanScrub = bindChartScrubbers(body);
    const onLegendClick = (e) => {
      const btn = e.target.closest('[data-pk-select]');
      if (!btn || !legendEl || !legendEl.contains(btn)) return;
      const clickedId = btn.getAttribute('data-pk-select') || '';
      if (clickedId === '') {
        if (selectedPkId !== '') {
          selectedPkId = '';
          renderHomeIntake();
        }
        return;
      }
      if (!curves.some((c) => c.id === clickedId)) return;
      const nextId = (clickedId === activeId && curves.length > 1) ? '' : clickedId;
      if (nextId !== activeId) {
        selectedPkId = nextId;
        renderHomeIntake();
      }
    };
    const onKeyDown = (e) => {
      if (e.key === 'Escape' && selectedPkId && curves.length > 1) {
        selectedPkId = '';
        renderHomeIntake();
      }
    };
    if (legendEl) legendEl.addEventListener('click', onLegendClick);
    body.addEventListener('keydown', onKeyDown);
    unbindIntakeScrub = () => {
      if (legendEl) legendEl.removeEventListener('click', onLegendClick);
      body.removeEventListener('keydown', onKeyDown);
      cleanScrub();
    };
  } else {
    if (head) {
      head.dataset.defEyebrow = 'today';
      head.dataset.defVal = totalDosesToday > 0 ? `${totalDosesToday} logged` : 'none logged';
      head.dataset.defSub = '';
      const ey = head.querySelector('.chart-head-eyebrow');
      const va = head.querySelector('.chart-head-val');
      const su = head.querySelector('.chart-head-sub');
      if (ey) ey.textContent = 'today';
      if (va) va.textContent = totalDosesToday > 0 ? `${totalDosesToday} logged` : 'none logged';
      if (su) su.textContent = '';
    }
    chartEl.innerHTML = '<div class="state-empty">no curve doses logged today yet.</div>';
    if (legendEl) legendEl.innerHTML = '';
  }
}

async function initHomeIntake() {
  const chartEl = document.getElementById('intake-chart');
  if (!chartEl) return;
  try {
    const resp = await fetch('/api/public/intakes');
    if (!resp.ok) throw new Error('intake fetch failed');
    lastIntakeData = await resp.json();
    renderHomeIntake();
  } catch {
    chartEl.innerHTML = '<div class="state-empty">intake data temporarily unavailable.</div>';
  }
}

function boot() {
  initMailChip();
  initHomeHealth();
  initMusic();
  initHomeIntake();

  const mq = window.matchMedia && window.matchMedia('(max-width: 640px)');
  if (mq && mq.addEventListener) {
    mq.addEventListener('change', () => {
      if (lastHealthData) renderHomeHealth();
      if (lastIntakeData) renderHomeIntake();
    });
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot);
} else {
  boot();
}
