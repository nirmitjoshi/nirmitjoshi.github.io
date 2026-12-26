import { istTodayYmd, istMidnightUtcMs, parseHHMMToMin } from '../shared/js/ist.js';
import { esc, fmtAgo } from '../shared/js/format.js';
import { computeActiveLevels } from '../shared/js/pk.js';
import { icon } from '../shared/js/icons.js';
import { isCompactViewport, bindChartScrubbers, renderActiveLevelsHtml } from '../shared/js/charts-core.js';
import { buildHypnogramCard, buildSleepStackedCard, buildRecoveryCard, buildHrvRhrCard } from '../shared/js/charts-sleep.js';
import { buildActivityCard, buildWorkoutsPublicCard, buildPkCurveCard, bindPkCurveSelectors } from '../shared/js/charts-activity.js';

const state = {
  tab: 'all',
  range: 30,
  health: null,
  intake: null,
  error: '',
  loading: true,
};

let unbindScrub = () => {};

function skeletonHtml() {
  return `<div class="charts-stack">
    <div class="pbox"><div class="pbox-body"><div class="skeleton skeleton--chart"></div></div></div>
    <div class="pbox"><div class="pbox-body"><div class="skeleton skeleton--chart"></div></div></div>
  </div>`;
}

function buildSyntheticIntakeLogs(intakeData, nowMs) {
  const todayYmd = istTodayYmd(0, nowMs);
  const midnightMs = istMidnightUtcMs(todayYmd);
  const substances = Array.isArray(intakeData?.substances) ? intakeData.substances : [];
  const logs = [];

  for (const s of substances) {
    if (s.type === 'curve') {
      const rec = Array.isArray(s.recentDoses) ? s.recentDoses : [];
      for (const d of rec) {
        if (Number.isFinite(d.ms)) {
          logs.push({ substanceId: s.id, amount: Number(d.amount) || 0, takenAt: new Date(d.ms).toISOString() });
        }
      }
    } else {
      const todayDoses = Array.isArray(s.doses) ? s.doses : [];
      for (const d of todayDoses) {
        const mins = parseHHMMToMin(d.time);
        if (mins != null && Number.isFinite(midnightMs)) {
          logs.push({
            substanceId: s.id,
            amount: Number(d.amount) || 0,
            takenAt: new Date(midnightMs + mins * 60000).toISOString(),
          });
        }
      }
    }
  }
  return { substances, logs };
}

function renderIntakeCards(compact) {
  if (!state.intake) return [];
  const nowMs = Date.now();
  const { substances, logs } = buildSyntheticIntakeLogs(state.intake, nowMs);
  const cards = [];

  const pkCard = buildPkCurveCard(substances, logs, {
    compact,
    title: 'active curve · today',
    nowMs,
  });
  if (pkCard) cards.push(pkCard);

  const activeItems = computeActiveLevels(substances, logs, nowMs).filter((a) => a.type === 'curve' && a.active);
  cards.push(`<section class="pbox">
    <div class="pbox-header">
      <span class="pbox-title"><span class="pbox-pip pbox-pip--iris" aria-hidden="true"></span><span>active right now</span></span>
      <span class="pbox-meta">${activeItems.length} active</span>
    </div>
    <div class="pbox-body">${renderActiveLevelsHtml(activeItems)}</div>
  </section>`);

  return cards;
}

function syncToolbar() {
  const tabsEl = document.getElementById('public-health-tabs');
  const rangeEl = document.getElementById('public-health-range');

  if (tabsEl) {
    for (const btn of tabsEl.querySelectorAll('[data-htab]')) {
      const active = btn.dataset.htab === state.tab;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    }
  }

  if (rangeEl) {
    rangeEl.hidden = state.tab === 'intake';
    for (const btn of rangeEl.querySelectorAll('[data-range]')) {
      const active = Number(btn.dataset.range) === state.range;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    }
  }
}

function renderMeta() {
  const metaEl = document.getElementById('public-health-meta');
  if (!metaEl) return;
  metaEl.textContent = state.health && state.health.lastSyncedAt
    ? `synced ${fmtAgo(state.health.lastSyncedAt)}`
    : '';
}

function renderBody() {
  const bodyEl = document.getElementById('public-health-body');
  if (!bodyEl) return;

  unbindScrub();
  unbindScrub = () => {};

  syncToolbar();
  renderMeta();

  if (state.loading) {
    bodyEl.innerHTML = skeletonHtml();
    return;
  }

  if (state.error) {
    bodyEl.innerHTML = `<div class="state-error">
      <span>${esc(state.error)}</span>
      <button type="button" class="btn btn--sm" data-health-retry>${icon('renew', 14)} retry</button>
    </div>`;
    const retryBtn = bodyEl.querySelector('[data-health-retry]');
    if (retryBtn) retryBtn.addEventListener('click', () => loadData());
    return;
  }

  const compact = isCompactViewport();
  const days = Array.isArray(state.health?.days) ? state.health.days : [];
  const latest = state.health?.latest || null;
  const show = state.tab;
  const cards = [];

  if (show === 'all' || show === 'sleep') {
    const hypno = buildHypnogramCard(latest, { compact });
    if (hypno) cards.push(hypno);
    const stacked = buildSleepStackedCard(days, { compact });
    if (stacked) cards.push(stacked);
  }

  if (show === 'all' || show === 'heart') {
    const rec = buildRecoveryCard(days, { compact });
    if (rec) cards.push(rec);
    const hrv = buildHrvRhrCard(days, { compact });
    if (hrv) cards.push(hrv);
  }

  if (show === 'all' || show === 'activity') {
    const act = buildActivityCard(days, { compact, isPublic: true });
    if (act) cards.push(act);
    const workouts = buildWorkoutsPublicCard(days, { compact });
    if (workouts) cards.push(workouts);
  }

  if (show === 'all' || show === 'intake') {
    cards.push(...renderIntakeCards(compact));
  }

  if (!cards.length) {
    bodyEl.innerHTML = '<div class="pbox"><div class="state-empty">no health metrics recorded in this window yet.</div></div>';
    return;
  }

  bodyEl.innerHTML = `<div class="charts-stack">${cards.join('')}</div>`;
  const cleanScrub = bindChartScrubbers(bodyEl);
  const cleanPk = bindPkCurveSelectors(bodyEl);
  unbindScrub = () => { cleanPk(); cleanScrub(); };
}

async function loadData() {
  state.loading = true;
  state.error = '';
  renderBody();

  try {
    const [hResp, iResp] = await Promise.all([
      fetch(`/api/public/health?days=${state.range}`),
      fetch('/api/public/intakes'),
    ]);
    if (!hResp.ok) throw new Error('Could not load health data.');
    state.health = await hResp.json();
    state.intake = iResp.ok ? await iResp.json() : null;
  } catch (err) {
    state.error = err && err.message ? err.message : 'Could not load health data.';
  } finally {
    state.loading = false;
    renderBody();
  }
}

function boot() {
  const tabsEl = document.getElementById('public-health-tabs');
  const rangeEl = document.getElementById('public-health-range');

  if (tabsEl) {
    tabsEl.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-htab]');
      if (!btn) return;
      const next = btn.dataset.htab;
      if (next && next !== state.tab) {
        state.tab = next;
        renderBody();
      }
    });
  }

  if (rangeEl) {
    rangeEl.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-range]');
      if (!btn) return;
      const next = Number(btn.dataset.range);
      if (next && next !== state.range) {
        state.range = next;
        loadData();
      }
    });
  }

  const mq = window.matchMedia && window.matchMedia('(max-width: 640px)');
  if (mq && mq.addEventListener) {
    mq.addEventListener('change', () => {
      if (!state.loading && !state.error) renderBody();
    });
  }

  loadData();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot);
} else {
  boot();
}
