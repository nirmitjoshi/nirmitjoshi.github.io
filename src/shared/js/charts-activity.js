/**
 * Shared Steps, Full-Timeline Workouts, Nutrition & Interactive 24h PK Charts:
 *  - Constant-scale HTML axes (never stretch on iPad/desktop)
 *  - Frosted translucent pastel glass bars with crisp 1px matching borders
 *  - Clean separation: `steps` (pure daily steps) vs `workouts` (full timeline w/ rest days & avg/session)
 *  - Smart trimmed PK X-axis (starts at 12 AM only when overnight carryover exists; else ~1h before first dose)
 *  - Unified `active levels` card (curve + [all] legend + interactive breakdown rows)
 *  - Zero visible 'ist' suffixes in UI labels (strict IST math internally)
 */

import { toDmy, istParts, formatTime12, currentIstHour, parseTakenAtIst, istTodayYmd, istMidnightUtcMs } from './ist.js';
import { esc, safeColor, fmtAmt, fmtDurationMin } from './format.js';
import { defaultKa, evaluateCurve, sampleCurve24h, computeActiveLevels } from './pk.js';
import {
  chartCard,
  chartFrame,
  createGlassBarPalette,
  bindChartScrubbers,
  renderActiveLevelsHtml,
  renderDailyIntakeStrip,
  isCompactViewport,
  tickIndices,
  shortDM,
  sportColor,
} from './charts-core.js';

const W = 1000;
const H = 160;
const PAD_Y = 10;

let gradSeq = 0;

function formatHourTick(h) {
  const hr = Math.round(h) % 24;
  if (hr === 0) return '12 AM';
  if (hr < 12) return `${hr} AM`;
  if (hr === 12) return '12 PM';
  return `${hr - 12} PM`;
}

// Pure daily steps chart (workouts live exclusively in the dedicated Workouts chart)
export function buildActivityCard(days, { compact = isCompactViewport() } = {}) {
  const list = (days || []).filter((d) => d.steps != null || d.activeKcal != null);
  if (!list.length) return '';
  const plotH = H - PAD_Y * 2;
  const maxSteps = Math.max(8000, ...list.map((d) => d.steps || 0));
  const yOf = (v) => PAD_Y + plotH - (v / maxSteps) * plotH;
  const stepX = W / list.length;
  const barW = Math.max(8, Math.min(44, stepX * 0.6));

  const yVals = [0, 0.5, 1].map((f) => Math.round((maxSteps * f) / 1000) * 1000);
  const yTicks = yVals.map((v) => ({ pct: (yOf(v) / H) * 100, label: v >= 1000 ? `${Math.round(v / 1000)}k` : String(v) }));
  const grid = yVals.map((v) => {
    const y = yOf(v);
    return `<line x1="0" y1="${y.toFixed(1)}" x2="${W}" y2="${y.toFixed(1)}" stroke="#eadceb" stroke-width="1" vector-effect="non-scaling-stroke"/>`;
  }).join('');

  const pal = createGlassBarPalette('act');
  const slots = [];
  const bars = list.map((d, idx) => {
    const cx = idx * stepX + stepX / 2;
    const x = cx - barW / 2;
    const steps = d.steps || 0;
    const y = yOf(steps);
    const h = Math.max(steps > 0 ? 2 : 0, PAD_Y + plotH - y);
    const grp = h > 0
      ? `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${h.toFixed(1)}" rx="0" ry="0" ${pal.attrs('#d9a47c')}/>`
      : '';

    slots.push({
      x: Math.round(cx * 10) / 10,
      eyebrow: toDmy(d.date),
      val: `${Math.round(steps).toLocaleString('en-US')} steps`,
      sub: d.activeKcal != null ? `${Math.round(d.activeKcal)} kcal active` : '',
    });
    return `<g data-slot="${idx}">${grp}</g>`;
  }).join('');

  const maxTicks = compact ? 4 : 6;
  const xTicks = tickIndices(list.length, maxTicks).map((idx, i, arr) => ({
    pct: ((idx * stepX + stepX / 2) / W) * 100,
    label: shortDM(list[idx].date),
    align: i === 0 && list.length > 2 ? 'start' : (i === arr.length - 1 && list.length > 2 ? 'end' : 'mid'),
  }));

  const avgSteps = Math.round(list.reduce((a, d) => a + (d.steps || 0), 0) / list.length);
  const cursor = `<line class="scrub-cursor" x1="0" y1="0" x2="0" y2="${H}" stroke="#8f678b" stroke-width="1" stroke-dasharray="3 3" vector-effect="non-scaling-stroke" visibility="hidden"/>`;
  const svg = `<svg class="scrub-svg" tabindex="0" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Daily steps" data-slots='${esc(JSON.stringify(slots))}'>${pal.defs()}${grid}${bars}${cursor}</svg>`;

  return chartCard({
    title: 'steps',
    eyebrow: `${list.length}d avg`,
    value: `${avgSteps.toLocaleString('en-US')} steps`,
    sub: '',
    svgHtml: chartFrame({ yTicks, xTicks, svgHtml: svg }),
    legendHtml: '<span class="legend-item"><span class="legend-swatch sw-steps"></span>steps</span>',
  });
}

// Private full-timeline workout timing & duration chart (shows rest days + split 4:15-5:15 PM gym target)
export function buildWorkoutsPrivateCard(days, { compact = isCompactViewport() } = {}) {
  const allDays = Array.isArray(days) ? days : [];
  const workoutDays = allDays.filter((d) => Array.isArray(d.workouts) && d.workouts.length > 0);
  if (!workoutDays.length) return '';
  const plotH = H - PAD_Y * 2;

  const toHour = (ms) => { const p = istParts(ms); return p.hours + p.minutes / 60; };
  const toEndHour = (startMs, endMs) => Math.min(24, toHour(startMs) + Math.max(0.1, (endMs - startMs) / 3600000));
  let minH = 15.5;
  let maxH = 18.5;
  for (const d of workoutDays) {
    for (const w of d.workouts) {
      if (w.startMs && w.endMs) {
        minH = Math.min(minH, Math.floor(toHour(w.startMs) - 0.5));
        maxH = Math.max(maxH, Math.ceil(toEndHour(w.startMs, w.endMs) + 0.5));
      }
    }
  }
  minH = Math.max(0, minH);
  maxH = Math.min(24, Math.max(minH + 2, maxH));
  const yOf = (h) => PAD_Y + ((h - minH) / (maxH - minH)) * plotH;

  const targetStart = 16.25;
  const targetEnd = 17.25;
  const bandY1 = yOf(Math.max(minH, targetStart));
  const bandY2 = yOf(Math.min(maxH, targetEnd));
  const targetBand = bandY2 > bandY1
    ? `<rect x="0" y="${bandY1.toFixed(1)}" width="${W}" height="${(bandY2 - bandY1).toFixed(1)}" fill="rgba(124, 92, 160, 0.10)" stroke="#d5bed3" stroke-dasharray="3 3" vector-effect="non-scaling-stroke"/>`
    : '';

  const hourStep = (maxH - minH) > 8 ? 3 : ((maxH - minH) > 4 ? 2 : 1);
  const yTicks = [];
  let grid = '';
  for (let h = Math.ceil(minH); h <= Math.floor(maxH); h += hourStep) {
    const y = yOf(h);
    yTicks.push({ pct: (y / H) * 100, label: formatHourTick(h) });
    grid += `<line x1="0" y1="${y.toFixed(1)}" x2="${W}" y2="${y.toFixed(1)}" stroke="#eadceb" stroke-width="1" vector-effect="non-scaling-stroke"/>`;
  }

  const pal = createGlassBarPalette('wkp');
  const stepX = W / allDays.length;
  const barW = Math.max(10, Math.min(44, stepX * 0.56));
  const slots = [];
  const otherSports = new Map();
  let hasGym = false;
  let bars = '';
  let sessionCount = 0;
  let totalMin = 0;

  allDays.forEach((d, idx) => {
    const cx = idx * stepX + stepX / 2;
    const x = cx - barW / 2;
    const wList = Array.isArray(d.workouts) ? d.workouts : [];
    let grp = '';
    const desc = [];

    if (!wList.length) {
      grp = `<line x1="${(cx - Math.min(barW / 3, 8)).toFixed(1)}" y1="${(PAD_Y + plotH).toFixed(1)}" x2="${(cx + Math.min(barW / 3, 8)).toFixed(1)}" y2="${(PAD_Y + plotH).toFixed(1)}" stroke="#d5bed3" stroke-width="1.5" vector-effect="non-scaling-stroke"/>`;
      slots.push({
        x: Math.round(cx * 10) / 10,
        eyebrow: toDmy(d.date),
        val: 'rest day',
        sub: '',
      });
    } else {
      for (const w of wList) {
        sessionCount += 1;
        totalMin += Number(w.durMin) || 0;
        if (w.startMs && w.endMs) {
          const sh = toHour(w.startMs);
          const eh = toEndHour(w.startMs, w.endMs);
          if (w.kind === 'gym') {
            hasGym = true;
            const segs = [];
            if (sh < targetStart) segs.push([sh, Math.min(eh, targetStart), '#cf7b96']);
            const inS = Math.max(sh, targetStart);
            const inE = Math.min(eh, targetEnd);
            if (inE > inS) segs.push([inS, inE, '#7c5ca0']);
            if (eh > targetEnd) segs.push([Math.max(sh, targetEnd), eh, '#cf7b96']);
            for (const [a, b, col] of segs) {
              grp += `<rect x="${x.toFixed(1)}" y="${yOf(a).toFixed(1)}" width="${barW.toFixed(1)}" height="${Math.max(2, yOf(b) - yOf(a)).toFixed(1)}" rx="0" ry="0" ${pal.attrs(col)}/>`;
            }
          } else {
            const col = sportColor(w.kind);
            otherSports.set(String(w.label || w.kind || 'workout').toLowerCase(), col);
            grp += `<rect x="${x.toFixed(1)}" y="${yOf(sh).toFixed(1)}" width="${barW.toFixed(1)}" height="${Math.max(2, yOf(eh) - yOf(sh)).toFixed(1)}" rx="0" ry="0" ${pal.attrs(col)}/>`;
          }
          desc.push(`${w.label} ${formatTime12(w.startMs)} to ${formatTime12(w.endMs)} (${w.durMin}m)`);
        } else {
          desc.push(`${w.label || w.kind} ${w.durMin}m`);
        }
      }
      slots.push({
        x: Math.round(cx * 10) / 10,
        eyebrow: toDmy(d.date),
        val: fmtDurationMin(d.workoutMin),
        sub: desc.join(' · '),
      });
    }
    bars += `<g data-slot="${idx}">${grp}</g>`;
  });

  const maxTicks = compact ? 4 : 6;
  const xTicks = tickIndices(allDays.length, maxTicks).map((idx, i, arr) => ({
    pct: ((idx * stepX + stepX / 2) / W) * 100,
    label: shortDM(allDays[idx].date),
    align: i === 0 && allDays.length > 2 ? 'start' : (i === arr.length - 1 && allDays.length > 2 ? 'end' : 'mid'),
  }));

  const avgMin = Math.round(totalMin / Math.max(1, sessionCount));
  const cursor = `<line class="scrub-cursor" x1="0" y1="0" x2="0" y2="${H}" stroke="#8f678b" stroke-width="1" stroke-dasharray="3 3" vector-effect="non-scaling-stroke" visibility="hidden"/>`;
  const svg = `<svg class="scrub-svg" tabindex="0" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Workout timing and duration" data-slots='${esc(JSON.stringify(slots))}'>${pal.defs()}${hasGym ? targetBand : ''}${grid}${bars}${cursor}</svg>`;
  const legendParts = [];
  if (hasGym) {
    legendParts.push('<span class="legend-item"><span class="legend-swatch sw-gym"></span>in target</span>');
    legendParts.push('<span class="legend-item"><span class="legend-swatch sw-love"></span>overrun</span>');
  }
  for (const [lbl, col] of otherSports.entries()) {
    legendParts.push(`<span class="legend-item"><span class="legend-swatch" style="background:${col}"></span>${esc(lbl)}</span>`);
  }

  return chartCard({
    title: 'workouts · timing & duration',
    pip: 'iris',
    eyebrow: `${sessionCount} ${sessionCount === 1 ? 'session' : 'sessions'}`,
    value: `${fmtDurationMin(avgMin)} avg`,
    sub: hasGym ? '4:15-5:15 pm target' : '',
    svgHtml: chartFrame({ yTicks, xTicks, svgHtml: svg, wideY: true }),
    legendHtml: legendParts.join(''),
  });
}

// Public full-timeline workouts chart (strictly date + sport + minutes ONLY; avg/session header)
export function buildWorkoutsPublicCard(days, { compact = isCompactViewport() } = {}) {
  const allDays = Array.isArray(days) ? days : [];
  const workoutDays = allDays.filter((d) => Array.isArray(d.workouts) && d.workouts.length > 0);
  if (!workoutDays.length) return '';
  const plotH = H - PAD_Y * 2;
  const maxMin = Math.max(60, ...workoutDays.map((d) => d.workoutMin || 0));
  const yOf = (m) => PAD_Y + plotH - (m / maxMin) * plotH;
  const stepX = W / allDays.length;
  const barW = Math.max(10, Math.min(46, stepX * 0.58));

  const yVals = [0, 30, 60, Math.ceil(maxMin / 30) * 30].filter((v, i, a) => v <= maxMin && a.indexOf(v) === i);
  const yTicks = yVals.map((v) => ({ pct: (yOf(v) / H) * 100, label: `${v}m` }));
  const grid = yVals.map((v) => {
    const y = yOf(v);
    return `<line x1="0" y1="${y.toFixed(1)}" x2="${W}" y2="${y.toFixed(1)}" stroke="#eadceb" stroke-width="1" vector-effect="non-scaling-stroke"/>`;
  }).join('');

  const pal = createGlassBarPalette('wk');
  const seenSports = new Map();
  const sportCounts = new Map();
  const slots = [];
  let sessionCount = 0;
  let totalMin = 0;

  const bars = allDays.map((d, idx) => {
    const cx = idx * stepX + stepX / 2;
    const x = cx - barW / 2;
    const wList = Array.isArray(d.workouts) ? d.workouts : [];
    let grp = '';

    if (!wList.length) {
      grp = `<line x1="${(cx - Math.min(barW / 3, 8)).toFixed(1)}" y1="${(PAD_Y + plotH).toFixed(1)}" x2="${(cx + Math.min(barW / 3, 8)).toFixed(1)}" y2="${(PAD_Y + plotH).toFixed(1)}" stroke="#d5bed3" stroke-width="1.5" vector-effect="non-scaling-stroke"/>`;
      slots.push({
        x: Math.round(cx * 10) / 10,
        eyebrow: toDmy(d.date),
        val: 'rest day',
        sub: '',
      });
    } else {
      let curY = PAD_Y + plotH;
      for (const w of wList) {
        const lbl = String(w.label || w.kind || 'workout').toLowerCase();
        const col = sportColor(w.kind);
        seenSports.set(lbl, col);
        sportCounts.set(lbl, (sportCounts.get(lbl) || 0) + 1);
        sessionCount += 1;
        totalMin += Number(w.durMin) || 0;
        const h = Math.max(2, ((w.durMin || 0) / maxMin) * plotH);
        curY -= h;
        grp += `<rect x="${x.toFixed(1)}" y="${curY.toFixed(1)}" width="${barW.toFixed(1)}" height="${h.toFixed(1)}" rx="0" ry="0" ${pal.attrs(col)}/>`;
      }
      slots.push({
        x: Math.round(cx * 10) / 10,
        eyebrow: toDmy(d.date),
        val: fmtDurationMin(d.workoutMin),
        sub: wList.map((w) => `${w.label} ${w.durMin}m`).join(' · '),
      });
    }
    return `<g data-slot="${idx}">${grp}</g>`;
  }).join('');

  const maxTicks = compact ? 4 : 6;
  const xTicks = tickIndices(allDays.length, maxTicks).map((idx, i, arr) => ({
    pct: ((idx * stepX + stepX / 2) / W) * 100,
    label: shortDM(allDays[idx].date),
    align: i === 0 && allDays.length > 2 ? 'start' : (i === arr.length - 1 && allDays.length > 2 ? 'end' : 'mid'),
  }));

  const avgMin = Math.round(totalMin / Math.max(1, sessionCount));
  const sportSub = Array.from(sportCounts.entries())
    .map(([lbl, cnt]) => `${cnt} ${lbl}`)
    .join(' · ');
  const cursor = `<line class="scrub-cursor" x1="0" y1="0" x2="0" y2="${H}" stroke="#8f678b" stroke-width="1" stroke-dasharray="3 3" vector-effect="non-scaling-stroke" visibility="hidden"/>`;
  const svg = `<svg class="scrub-svg" tabindex="0" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Workout durations" data-slots='${esc(JSON.stringify(slots))}'>${pal.defs()}${grid}${bars}${cursor}</svg>`;
  const legend = Array.from(seenSports.entries())
    .map(([lbl, col]) => `<span class="legend-item"><span class="legend-swatch" style="background:${col}"></span>${esc(lbl)}</span>`)
    .join('');

  return chartCard({
    title: 'workouts',
    pip: 'iris',
    eyebrow: `${sessionCount} ${sessionCount === 1 ? 'session' : 'sessions'}`,
    value: `${fmtDurationMin(avgMin)} avg`,
    sub: sportSub,
    svgHtml: chartFrame({ yTicks, xTicks, svgHtml: svg }),
    legendHtml: legend,
  });
}

export function buildNutritionKcalCard(nutritionDaily, { compact = isCompactViewport() } = {}) {
  const list = (nutritionDaily || []).filter((n) => n.kcal > 0);
  if (!list.length) return '';
  const plotH = H - PAD_Y * 2;
  const maxKcal = Math.max(2000, ...list.map((n) => n.kcal));
  const yOf = (v) => PAD_Y + plotH - (v / maxKcal) * plotH;
  const stepX = W / list.length;
  const barW = Math.max(10, Math.min(46, stepX * 0.6));

  const yVals = [0, 1000, 1800, Math.ceil(maxKcal / 500) * 500].filter((v, i, a) => v <= maxKcal && a.indexOf(v) === i);
  const yTicks = yVals.map((v) => ({ pct: (yOf(v) / H) * 100, label: String(v) }));
  const grid = yVals.map((v) => {
    const y = yOf(v);
    const isTarget = v === 1800;
    return `<line x1="0" y1="${y.toFixed(1)}" x2="${W}" y2="${y.toFixed(1)}" stroke="${isTarget ? '#8f678b' : '#eadceb'}" stroke-width="1"${isTarget ? ' stroke-dasharray="4 3"' : ''} vector-effect="non-scaling-stroke"/>`;
  }).join('');

  const pal = createGlassBarPalette('cal');
  const slots = [];
  const bars = list.map((n, idx) => {
    const cx = idx * stepX + stepX / 2;
    const x = cx - barW / 2;
    const y = yOf(n.kcal);
    const h = Math.max(2, PAD_Y + plotH - y);
    slots.push({
      x: Math.round(cx * 10) / 10,
      eyebrow: toDmy(n.date),
      val: `${n.kcal} kcal`,
      sub: `${n.proteinG}g p · ${n.carbsG}g c · ${n.fatG}g f`,
    });
    return `<rect data-slot="${idx}" x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${h.toFixed(1)}" rx="0" ry="0" ${pal.attrs('#a07eb8')}/>`;
  }).join('');

  const maxTicks = compact ? 4 : 6;
  const xTicks = tickIndices(list.length, maxTicks).map((idx, i, arr) => ({
    pct: ((idx * stepX + stepX / 2) / W) * 100,
    label: shortDM(list[idx].date),
    align: i === 0 && list.length > 2 ? 'start' : (i === arr.length - 1 && list.length > 2 ? 'end' : 'mid'),
  }));

  const avgK = Math.round(list.reduce((a, n) => a + n.kcal, 0) / list.length);
  const avgP = Math.round(list.reduce((a, n) => a + n.proteinG, 0) / list.length);
  const cursor = `<line class="scrub-cursor" x1="0" y1="0" x2="0" y2="${H}" stroke="#8f678b" stroke-width="1" stroke-dasharray="3 3" vector-effect="non-scaling-stroke" visibility="hidden"/>`;
  const svg = `<svg class="scrub-svg" tabindex="0" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Daily calories" data-slots='${esc(JSON.stringify(slots))}'>${pal.defs()}${grid}${bars}${cursor}</svg>`;

  return chartCard({
    title: 'daily calories',
    pip: 'iris',
    eyebrow: `${list.length}d avg`,
    value: `${avgK} kcal`,
    sub: `${avgP}g protein avg`,
    svgHtml: chartFrame({ yTicks, xTicks, svgHtml: svg, wideY: true }),
  });
}

// Default: none selected ('') so all active curves overlap cleanly unless only 1 curve exists
export function defaultPkSelection(curves) {
  if (!Array.isArray(curves) || !curves.length) return '';
  return curves.length === 1 ? curves[0].id : '';
}

export function pkNowSummary(curvesOrCurve, selectedId = '', nowMs = Date.now()) {
  const list = Array.isArray(curvesOrCurve) ? curvesOrCurve : (curvesOrCurve ? [curvesOrCurve] : []);
  if (!list.length) return { eyebrow: 'now', val: 'baseline', sub: '' };

  const activeId = selectedId && list.some((c) => c.id === selectedId)
    ? selectedId
    : (list.length === 1 ? list[0].id : '');
  const nowH = currentIstHour(nowMs);

  if (activeId) {
    const focused = list.find((c) => c.id === activeId) || list[0];
    const hl = Number(focused.halfLifeHours) || 5.0;
    const ka = Number(focused.ka) || defaultKa(hl);
    const v = evaluateCurve(nowH, focused.doses || [], ka, hl);
    const name = String(focused.name || focused.id || '').toLowerCase();
    return {
      eyebrow: 'now',
      val: v >= 0.05 ? `${name} ${fmtAmt(v, focused.unit)}` : `${name} baseline`,
      sub: '',
    };
  }

  let activeNow = 0;
  for (const c of list) {
    const hl = Number(c.halfLifeHours) || 5.0;
    const ka = Number(c.ka) || defaultKa(hl);
    if (evaluateCurve(nowH, c.doses || [], ka, hl) >= 0.05) activeNow += 1;
  }
  return {
    eyebrow: 'now',
    val: activeNow > 0 ? `${activeNow} active` : `${list.length} today`,
    sub: '',
  };
}

export function buildPkLegendHtml(curves, selectedId = '') {
  if (!Array.isArray(curves) || !curves.length) return '';
  const activeId = selectedId && curves.some((c) => c.id === selectedId)
    ? selectedId
    : (curves.length === 1 ? curves[0].id : '');
  const allBtn = curves.length > 1
    ? `<button type="button" class="legend-btn${!activeId ? ' is-active' : ''}" data-pk-select="" aria-pressed="${!activeId ? 'true' : 'false'}">all</button>`
    : '';
  const itemBtns = curves.map((c) => {
    const isActive = Boolean(activeId) && c.id === activeId;
    return `<button type="button" class="legend-btn${isActive ? ' is-active' : ''}" data-pk-select="${esc(c.id)}" aria-pressed="${isActive ? 'true' : 'false'}"><span class="legend-swatch" style="background:${safeColor(c.color)}"></span><span>${esc(String(c.name || c.id).toLowerCase())}</span></button>`;
  }).join('');
  return allBtn + itemBtns;
}

function computePkStartHour(sampled, trimStart) {
  if (!trimStart) return 0;
  // Keep 12 AM start whenever any plotted curve has overnight carryover at midnight
  for (const c of sampled) {
    const hasPriorDose = (c.doses || []).some((d) => Number(d.hour) < 0);
    if (hasPriorDose && evaluateCurve(0.25, c.doses || [], c.ka, c.hl) >= 0.05) {
      return 0;
    }
  }
  let minHour = Infinity;
  for (const c of sampled) {
    for (const d of c.doses || []) {
      const h = Number(d.hour);
      if (Number.isFinite(h) && h >= 0 && h < minHour) minHour = h;
    }
  }
  if (!Number.isFinite(minHour) || minHour <= 2) return 0;
  const raw = Math.max(0, Math.min(18, Math.floor(minHour) - 1));
  // Snap to even hour so 4-5 X-axis ticks stay clean (e.g. 8 AM, 12 PM, 4 PM, 8 PM, 12 AM)
  return raw - (raw % 2);
}

// High-resolution smooth PK Curve with smart trimmed X-axis:
//  - Default (none selected, >1 curves): all curves overlapped at full stroke (0-100% peak scale)
//  - Focused (1 selected, or single curve): focused curve on top in real physical units + fill,
//    other curves softly behind as normalized traces (0.28 opacity, 0.18 on scrub)
export function buildPkCurveSvg(curves, { nowMs = Date.now(), selectedId = '', trimStart = true } = {}) {
  const list = Array.isArray(curves) ? curves : [];
  if (!list.length) return '';
  const activeId = selectedId && list.some((c) => c.id === selectedId)
    ? selectedId
    : (list.length === 1 ? list[0].id : '');
  const focused = activeId ? (list.find((c) => c.id === activeId) || null) : null;

  const plotH = H - PAD_Y * 2;
  const sampled = list.map((c) => {
    const hl = Number(c.halfLifeHours) || 5.0;
    const ka = Number(c.ka) || defaultKa(hl);
    const pts = sampleCurve24h(c.doses || [], ka, hl, 2);
    const peak = Math.max(0.01, ...pts.map((p) => p.val));
    return { ...c, hl, ka, pts, peak };
  });

  const startHour = computePkStartHour(sampled, trimStart);
  const spanHours = Math.max(2, 24 - startHour);
  const xOf = (h) => ((Math.max(startHour, Math.min(24, h)) - startHour) / spanHours) * W;
  const curvePts = (c) => {
    const pts = c.pts.filter((p) => p.hour >= startHour);
    if (!pts.length || pts[0].hour > startHour) {
      pts.unshift({ hour: startHour, val: evaluateCurve(startHour, c.doses || [], c.ka, c.hl) });
    }
    return pts;
  };

  const yTicks = [];
  let defs = '';
  let pathHtml = '';
  let wideY = false;

  if (focused) {
    wideY = true;
    const fItem = sampled.find((c) => c.id === focused.id) || sampled[0];
    const others = sampled.filter((c) => c.id !== fItem.id);
    const fPts = curvePts(fItem);
    const fPeak = Math.max(0.01, ...fPts.map((p) => p.val));
    const rawMax = Math.max(0.2, fPeak * 1.15);
    const maxY = rawMax >= 10 ? Math.ceil(rawMax) : Math.ceil(rawMax * 10) / 10;
    const yOf = (v) => PAD_Y + plotH - (Math.min(maxY, v) / maxY) * plotH;
    const unit = fItem.unit || '';

    for (const f of [0, 0.5, 1]) {
      const y = PAD_Y + plotH * (1 - f);
      const val = maxY * f;
      const lbl = maxY >= 10
        ? `${Math.round(val)}${f === 1 ? unit : ''}`
        : `${Math.round(val * 10) / 10}${f === 1 ? unit : ''}`;
      yTicks.push({ pct: (y / H) * 100, label: lbl });
    }

    const bgPaths = others.map((c) => {
      const oPts = curvePts(c);
      const oMaxY = Math.max(0.01, ...oPts.map((p) => p.val)) * 1.15;
      const yBg = (v) => PAD_Y + plotH - (Math.min(oMaxY, v) / oMaxY) * plotH;
      const col = safeColor(c.color, '#8b68a8');
      const coords = oPts.map((p) => `${xOf(p.hour).toFixed(1)},${yBg(p.val).toFixed(1)}`);
      return `<path class="pk-curve-bg" d="M${coords.join(' L')}" fill="none" stroke="${col}" stroke-width="1.35" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/>`;
    }).join('');

    const col = safeColor(fItem.color, '#c96c8b');
    const gid = `pk-g-${++gradSeq}`;
    defs = `<linearGradient id="${gid}" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="${col}" stop-opacity="0.30"/><stop offset="100%" stop-color="${col}" stop-opacity="0.03"/></linearGradient>`;
    const coords = fPts.map((p) => `${xOf(p.hour).toFixed(1)},${yOf(p.val).toFixed(1)}`);
    const dLine = `M${coords.join(' L')}`;
    const dArea = `${dLine} L${W},${(PAD_Y + plotH).toFixed(1)} L0,${(PAD_Y + plotH).toFixed(1)} Z`;
    pathHtml = `${bgPaths}<path d="${dArea}" fill="url(#${gid})"/><path d="${dLine}" fill="none" stroke="${col}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/>`;
  } else {
    const yPct = (pct) => PAD_Y + plotH - (Math.min(100, pct) / 100) * plotH;
    for (const f of [0, 0.5, 1]) {
      const y = PAD_Y + plotH * (1 - f);
      yTicks.push({ pct: (y / H) * 100, label: `${Math.round(f * 100)}%` });
    }
    pathHtml = sampled.map((c) => {
      const cPts = curvePts(c);
      const cPeak = Math.max(0.01, ...cPts.map((p) => p.val));
      const col = safeColor(c.color, '#c96c8b');
      const gid = `pk-g-${++gradSeq}`;
      defs += `<linearGradient id="${gid}" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="${col}" stop-opacity="0.16"/><stop offset="100%" stop-color="${col}" stop-opacity="0.01"/></linearGradient>`;
      const coords = cPts.map((p) => `${xOf(p.hour).toFixed(1)},${yPct((p.val / cPeak) * 100).toFixed(1)}`);
      const dLine = `M${coords.join(' L')}`;
      const dArea = `${dLine} L${W},${(PAD_Y + plotH).toFixed(1)} L0,${(PAD_Y + plotH).toFixed(1)} Z`;
      return `<path d="${dArea}" fill="url(#${gid})"/><path d="${dLine}" fill="none" stroke="${col}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/>`;
    }).join('');
  }

  const grid = [0, 0.5, 1].map((f) => {
    const y = PAD_Y + plotH * (1 - f);
    return `<line x1="0" y1="${y.toFixed(1)}" x2="${W}" y2="${y.toFixed(1)}" stroke="#eadceb" stroke-width="1" vector-effect="non-scaling-stroke"/>`;
  }).join('');

  const nowH = currentIstHour(nowMs);
  const nowLine = nowH >= startHour
    ? `<line x1="${xOf(nowH).toFixed(1)}" y1="${PAD_Y}" x2="${xOf(nowH).toFixed(1)}" y2="${PAD_Y + plotH}" stroke="#c96c8b" stroke-width="1.2" stroke-dasharray="3 2" vector-effect="non-scaling-stroke"/>`
    : '';

  const slots = [];
  for (let h = startHour; h <= 24; h += 0.25) {
    const hh = Math.floor(h) % 24;
    const mm = Math.round((h - Math.floor(h)) * 60);
    const timeLbl = h === 24 ? '12:00 AM' : formatTime12(`${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`);
    if (focused) {
      const fItem = sampled.find((c) => c.id === focused.id) || sampled[0];
      const v = evaluateCurve(h, fItem.doses || [], fItem.ka, fItem.hl);
      const nameLower = String(fItem.name || fItem.id || '').toLowerCase();
      slots.push({
        x: Math.round(xOf(h) * 10) / 10,
        eyebrow: timeLbl,
        val: v >= 0.05 ? `${nameLower} ${fmtAmt(v, fItem.unit || '')}` : `${nameLower} baseline`,
        sub: '',
      });
    } else {
      const activeAtH = sampled
        .map((c) => ({
          name: String(c.name || c.id || '').toLowerCase(),
          v: evaluateCurve(h, c.doses || [], c.ka, c.hl),
          unit: c.unit || '',
        }))
        .filter((x) => x.v >= 0.05);
      const first = activeAtH[0];
      slots.push({
        x: Math.round(xOf(h) * 10) / 10,
        eyebrow: timeLbl,
        val: first ? `${first.name} ${fmtAmt(first.v, first.unit)}` : 'baseline',
        sub: activeAtH.slice(1).map((x) => `${x.name} ${fmtAmt(x.v, x.unit)}`).join(' · '),
      });
    }
  }

  const tickStep = spanHours <= 8 ? 2 : (spanHours <= 16 ? 4 : 6);
  const tickHours = [startHour];
  for (let h = startHour + tickStep; h < 24; h += tickStep) {
    if (24 - h >= tickStep * 0.6) tickHours.push(h);
  }
  tickHours.push(24);
  const xTicks = tickHours.map((h, i, arr) => ({
    pct: ((h - startHour) / spanHours) * 100,
    label: formatHourTick(h),
    align: i === 0 ? 'start' : (i === arr.length - 1 ? 'end' : 'mid'),
  }));

  const ariaLabel = focused
    ? `${String(focused.name || focused.id).toLowerCase()} curve`
    : 'Active substance levels';
  const cursor = `<line class="scrub-cursor" x1="0" y1="0" x2="0" y2="${H}" stroke="#8f678b" stroke-width="1" stroke-dasharray="3 3" vector-effect="non-scaling-stroke" visibility="hidden"/>`;
  const svgHtml = `<svg class="scrub-svg" tabindex="0" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="${esc(ariaLabel)}" data-slots='${esc(JSON.stringify(slots))}'><defs>${defs}</defs>${grid}${pathHtml}${nowLine}${cursor}</svg>`;
  return chartFrame({ yTicks, xTicks, svgHtml, wideY });
}

/**
 * Extracts PK curves:
 *  - mode='active': strictly currently active curve substances (phase !== 'baseline' right now),
 *    including yesterday's carryover doses in their math. Exact 1:1 match with active levels.
 *  - mode='today': curve substances dosed today ONLY (no yesterday-only carryover ghosts).
 */
export function extractPkCurves(substances, logs, nowMs = Date.now(), { mode = 'active' } = {}) {
  const today = istTodayYmd(0, nowMs);
  const todayStartMs = istMidnightUtcMs(today);
  const minRelHour = mode === 'today' ? 0 : -24;

  const seen = new Map();
  for (const s of substances || []) {
    if (s.type !== 'curve') continue;
    const sid = s.substanceId || s.id;
    if (!seen.has(sid)) {
      seen.set(sid, {
        id: sid,
        name: s.name || sid,
        unit: s.unit || '',
        color: s.color || '#c96c8b',
        halfLifeHours: Number(s.halfLifeHours ?? s.half_life_hours) || 5.0,
        ka: Number(s.ka) || defaultKa(Number(s.halfLifeHours ?? s.half_life_hours) || 5.0),
        doses: [],
      });
    }
  }
  for (const l of logs || []) {
    const sid = l.substanceId || l.substance_id;
    const target = seen.get(sid);
    if (!target) continue;
    const loc = parseTakenAtIst(l.takenAt ?? l.taken_at ?? l.ms);
    if (!loc) continue;
    const relHour = (loc.ms - todayStartMs) / 3600000;
    if (relHour >= minRelHour && relHour <= 24) {
      target.doses.push({ hour: relHour, amount: Number(l.amount) || 0 });
    }
  }

  if (mode === 'today') {
    return Array.from(seen.values()).filter((c) => c.doses.some((d) => d.hour >= 0));
  }

  const activeSet = new Set(
    computeActiveLevels(substances, logs, nowMs)
      .filter((a) => a.type === 'curve' && a.active)
      .map((a) => a.id)
  );
  return Array.from(seen.values()).filter((c) => c.doses.length > 0 && activeSet.has(c.id));
}

export function buildPkCurveCard(
  substances,
  logs,
  {
    title = 'active levels',
    nowMs = Date.now(),
    selectedId = '',
    mode = 'active',
    includeBreakdown = false,
    dailyToday = [],
    actionsHtml = '',
    footerLeft = '',
    footerRight = '',
  } = {}
) {
  const curves = extractPkCurves(substances, logs, nowMs, { mode });
  const activeItems = includeBreakdown
    ? computeActiveLevels(substances, logs, nowMs).filter((a) => a.type === 'curve' && a.active)
    : [];
  const dailyStripHtml = renderDailyIntakeStrip(dailyToday);

  if (!curves.length) {
    if (!includeBreakdown && !dailyStripHtml) return '';
    return `<section class="pbox">
      <div class="pbox-header">
        <span class="pbox-title"><span class="pbox-pip" aria-hidden="true"></span><span>${esc(title)}</span></span>
        ${actionsHtml ? `<span class="pbox-actions">${actionsHtml}</span>` : ''}
      </div>
      <div class="pbox-body">
        <div class="state-empty">none active right now.</div>
        ${dailyStripHtml}
      </div>
    </section>`;
  }

  const activeId = selectedId && curves.some((c) => c.id === selectedId) ? selectedId : defaultPkSelection(curves);
  const summary = pkNowSummary(curves, activeId, nowMs);
  const breakdownHtml = includeBreakdown && activeItems.length
    ? `<div class="active-meds-inline">${renderActiveLevelsHtml(activeItems, { interactive: true, selectedId: activeId })}</div>`
    : '';

  return chartCard({
    title,
    actionsHtml,
    eyebrow: summary.eyebrow,
    value: summary.val,
    sub: summary.sub,
    svgHtml: `<div class="pk-chart-slot">${buildPkCurveSvg(curves, { nowMs, selectedId: activeId, trimStart: true })}</div>`,
    legendHtml: buildPkLegendHtml(curves, activeId),
    bodyExtra: breakdownHtml + dailyStripHtml,
    footerLeft,
    footerRight,
    bodyAttrs: `data-pk-curves='${esc(JSON.stringify(curves))}' data-pk-now="${Math.round(nowMs)}" data-pk-selected="${esc(activeId)}"`,
  });
}

/**
 * Binds interactive toggleable PK selection (legend buttons, [all] reset,
 * interactive active-level rows, and Escape reset) on any rendered PK card.
 */
export function bindPkCurveSelectors(root) {
  if (!root) return () => {};
  const cleanups = [];
  const bodies = root.querySelectorAll('[data-pk-curves]');

  for (const body of bodies) {
    let curves = [];
    try { curves = JSON.parse(body.dataset.pkCurves || '[]'); } catch { curves = []; }
    if (!curves.length) continue;

    const nowMs = Number(body.dataset.pkNow) || Date.now();
    const slot = body.querySelector('.pk-chart-slot');
    const head = body.querySelector('.chart-head');
    let selectedId = body.dataset.pkSelected || '';
    let unbindLocalScrub = null;

    const applySelection = (nextId) => {
      if (nextId === selectedId) return;
      selectedId = nextId;
      body.dataset.pkSelected = selectedId;

      if (unbindLocalScrub) { unbindLocalScrub(); unbindLocalScrub = null; }
      if (slot) slot.innerHTML = buildPkCurveSvg(curves, { nowMs, selectedId, trimStart: true });
      if (head) {
        const s = pkNowSummary(curves, selectedId, nowMs);
        head.dataset.defEyebrow = s.eyebrow;
        head.dataset.defVal = s.val;
        head.dataset.defSub = s.sub;
        const valEl = head.querySelector('.chart-head-val');
        const eyEl = head.querySelector('.chart-head-eyebrow');
        const subEl = head.querySelector('.chart-head-sub');
        if (valEl) valEl.textContent = s.val;
        if (eyEl) eyEl.textContent = s.eyebrow;
        if (subEl) subEl.textContent = s.sub;
      }

      body.querySelectorAll('.legend-btn[data-pk-select]').forEach((b) => {
        const val = b.getAttribute('data-pk-select') || '';
        const active = val === '' ? !selectedId : (Boolean(selectedId) && val === selectedId);
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-pressed', active ? 'true' : 'false');
      });

      body.querySelectorAll('.active-med-row--btn[data-pk-select]').forEach((row) => {
        const val = row.getAttribute('data-pk-select') || '';
        const active = Boolean(selectedId) && val === selectedId;
        row.classList.toggle('is-active', active);
        row.classList.toggle('is-dim', Boolean(selectedId) && !active);
        row.setAttribute('aria-pressed', active ? 'true' : 'false');
      });

      if (slot) unbindLocalScrub = bindChartScrubbers(body);
    };

    const onClick = (e) => {
      const btn = e.target.closest('[data-pk-select]');
      if (!btn || !body.contains(btn)) return;
      const clickedId = btn.getAttribute('data-pk-select') || '';
      if (clickedId === '') {
        applySelection('');
        return;
      }
      if (!curves.some((c) => c.id === clickedId)) return;
      const nextId = (clickedId === selectedId && curves.length > 1) ? '' : clickedId;
      applySelection(nextId);
    };

    const onKeyDown = (e) => {
      if (e.key === 'Escape' && selectedId && curves.length > 1) {
        applySelection('');
      }
    };

    body.addEventListener('click', onClick);
    body.addEventListener('keydown', onKeyDown);
    cleanups.push(() => {
      if (unbindLocalScrub) unbindLocalScrub();
      body.removeEventListener('click', onClick);
      body.removeEventListener('keydown', onKeyDown);
    });
  }

  return () => { for (const fn of cleanups) fn(); };
}
