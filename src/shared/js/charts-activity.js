/**
 * Shared Activity, Workouts, Nutrition & Interactive Single-Substance 24h PK Charts:
 *  - Constant-scale HTML axes (never stretch on iPad/desktop)
 *  - Frosted translucent pastel glass bars with crisp 1px matching borders
 *  - Interactive bottom legend selector on 24h PK curve (defaults to caffeine if active,
 *    always renders focused single substance in real physical units with carryover doses)
 *  - Zero visible 'ist' suffixes in UI labels (strict IST math internally)
 */

import { toDmy, istParts, formatTime12, currentIstHour, parseTakenAtIst, istTodayYmd, istMidnightUtcMs } from './ist.js';
import { esc, safeColor, fmtAmt, fmtDurationMin } from './format.js';
import { defaultKa, evaluateCurve, sampleCurve24h } from './pk.js';
import {
  chartCard,
  chartFrame,
  createGlassBarPalette,
  bindChartScrubbers,
  isCompactViewport,
  tickIndices,
  shortDM,
  sportColor,
} from './charts-core.js';

const W = 1000;
const H = 160;
const PAD_Y = 10;

let gradSeq = 0;

export function buildActivityCard(days, { compact = isCompactViewport(), isPublic = false } = {}) {
  const list = (days || []).filter((d) => d.steps != null || d.activeKcal != null || d.workoutMin != null);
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
  const seenSports = new Map();
  const slots = [];
  const bars = list.map((d, idx) => {
    const cx = idx * stepX + stepX / 2;
    const x = cx - barW / 2;
    const steps = d.steps || 0;
    const y = yOf(steps);
    const h = Math.max(steps > 0 ? 2 : 0, PAD_Y + plotH - y);
    let grp = h > 0 ? `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${h.toFixed(1)}" rx="0" ry="0" ${pal.attrs('#d9a47c')}/>` : '';

    const wList = Array.isArray(d.workouts) ? d.workouts : [];
    if (wList.length) {
      const capY = Math.max(2, y - 7);
      const segW = barW / wList.length;
      wList.forEach((w, wi) => {
        const col = sportColor(w.kind);
        seenSports.set(w.label || w.kind || 'workout', col);
        grp += `<rect x="${(x + wi * segW).toFixed(1)}" y="${capY.toFixed(1)}" width="${Math.max(4, segW - (wList.length > 1 ? 2 : 0)).toFixed(1)}" height="3.5" rx="0" ry="0" ${pal.attrs(col)}/>`;
      });
    }

    const wSummary = wList.length
      ? wList.map((w) => {
          const base = `${w.label || w.kind} ${w.durMin}m`;
          return !isPublic && w.startMs ? `${base} (${formatTime12(w.startMs)})` : base;
        }).join(', ')
      : (d.activeKcal != null ? `${Math.round(d.activeKcal)} kcal active` : '');
    slots.push({
      x: Math.round(cx * 10) / 10,
      eyebrow: toDmy(d.date),
      val: `${Math.round(steps).toLocaleString('en-US')} steps`,
      sub: wSummary,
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
  const svg = `<svg class="scrub-svg" tabindex="0" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Daily steps and workouts" data-slots='${esc(JSON.stringify(slots))}'>${pal.defs()}${grid}${bars}${cursor}</svg>`;
  const legendParts = ['<span class="legend-item"><span class="legend-swatch sw-steps"></span>steps</span>'];
  for (const [lbl, col] of seenSports.entries()) {
    legendParts.push(`<span class="legend-item"><span class="legend-swatch" style="background:${col}"></span>${esc(lbl)}</span>`);
  }

  return chartCard({
    title: 'activity & steps',
    eyebrow: `${list.length}d avg`,
    value: `${avgSteps.toLocaleString('en-US')} steps`,
    sub: seenSports.size ? 'caps mark workouts' : '',
    svgHtml: chartFrame({ yTicks, xTicks, svgHtml: svg }),
    legendHtml: legendParts.join(''),
  });
}

// Private floating workout window chart (with split 4:15-5:15 PM gym target band)
export function buildWorkoutsPrivateCard(days, { compact = isCompactViewport() } = {}) {
  const list = (days || []).filter((d) => Array.isArray(d.workouts) && d.workouts.length > 0);
  if (!list.length) return '';
  const plotH = H - PAD_Y * 2;

  const toHour = (ms) => { const p = istParts(ms); return p.hours + p.minutes / 60; };
  const toEndHour = (startMs, endMs) => Math.min(24, toHour(startMs) + Math.max(0.1, (endMs - startMs) / 3600000));
  let minH = 15.5;
  let maxH = 18.5;
  for (const d of list) {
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
    const h24 = h % 24;
    const lbl = h24 === 0 ? '12 AM' : (h24 < 12 ? `${h24} AM` : (h24 === 12 ? '12 PM' : `${h24 - 12} PM`));
    yTicks.push({ pct: (y / H) * 100, label: lbl });
    grid += `<line x1="0" y1="${y.toFixed(1)}" x2="${W}" y2="${y.toFixed(1)}" stroke="#eadceb" stroke-width="1" vector-effect="non-scaling-stroke"/>`;
  }

  const pal = createGlassBarPalette('wkp');
  const stepX = W / list.length;
  const barW = Math.max(12, Math.min(44, stepX * 0.54));
  const slots = [];
  const otherSports = new Map();
  let hasGym = false;
  let bars = '';
  list.forEach((d, idx) => {
    const cx = idx * stepX + stepX / 2;
    const x = cx - barW / 2;
    let grp = '';
    const desc = [];
    for (const w of d.workouts) {
      if (!w.startMs || !w.endMs) continue;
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
    }
    bars += `<g data-slot="${idx}">${grp}</g>`;
    slots.push({
      x: Math.round(cx * 10) / 10,
      eyebrow: toDmy(d.date),
      val: fmtDurationMin(d.workoutMin),
      sub: desc.join(' · '),
    });
  });

  const maxTicks = compact ? 4 : 6;
  const xTicks = tickIndices(list.length, maxTicks).map((idx, i, arr) => ({
    pct: ((idx * stepX + stepX / 2) / W) * 100,
    label: shortDM(list[idx].date),
    align: i === 0 && list.length > 2 ? 'start' : (i === arr.length - 1 && list.length > 2 ? 'end' : 'mid'),
  }));

  const avgMin = Math.round(list.reduce((a, d) => a + (d.workoutMin || 0), 0) / list.length);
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
    eyebrow: `${list.length} sessions`,
    value: `${fmtDurationMin(avgMin)} avg`,
    sub: hasGym ? '4:15-5:15 pm target' : '',
    svgHtml: chartFrame({ yTicks, xTicks, svgHtml: svg, wideY: true }),
    legendHtml: legendParts.join(''),
  });
}

// Public workouts stacked duration chart (strictly date + sport + minutes ONLY)
export function buildWorkoutsPublicCard(days, { compact = isCompactViewport() } = {}) {
  const list = (days || []).filter((d) => Array.isArray(d.workouts) && d.workouts.length > 0);
  if (!list.length) return '';
  const plotH = H - PAD_Y * 2;
  const maxMin = Math.max(60, ...list.map((d) => d.workoutMin || 0));
  const yOf = (m) => PAD_Y + plotH - (m / maxMin) * plotH;
  const stepX = W / list.length;
  const barW = Math.max(12, Math.min(46, stepX * 0.58));

  const yVals = [0, 30, 60, Math.ceil(maxMin / 30) * 30].filter((v, i, a) => v <= maxMin && a.indexOf(v) === i);
  const yTicks = yVals.map((v) => ({ pct: (yOf(v) / H) * 100, label: `${v}m` }));
  const grid = yVals.map((v) => {
    const y = yOf(v);
    return `<line x1="0" y1="${y.toFixed(1)}" x2="${W}" y2="${y.toFixed(1)}" stroke="#eadceb" stroke-width="1" vector-effect="non-scaling-stroke"/>`;
  }).join('');

  const pal = createGlassBarPalette('wk');
  const seenSports = new Map();
  const slots = [];
  const bars = list.map((d, idx) => {
    const cx = idx * stepX + stepX / 2;
    const x = cx - barW / 2;
    let curY = PAD_Y + plotH;
    let grp = '';
    for (const w of d.workouts) {
      const col = sportColor(w.kind);
      seenSports.set(w.label || w.kind || 'workout', col);
      const h = Math.max(2, ((w.durMin || 0) / maxMin) * plotH);
      curY -= h;
      grp += `<rect x="${x.toFixed(1)}" y="${curY.toFixed(1)}" width="${barW.toFixed(1)}" height="${h.toFixed(1)}" rx="0" ry="0" ${pal.attrs(col)}/>`;
    }
    slots.push({
      x: Math.round(cx * 10) / 10,
      eyebrow: toDmy(d.date),
      val: fmtDurationMin(d.workoutMin),
      sub: d.workouts.map((w) => `${w.label} ${w.durMin}m`).join(' · '),
    });
    return `<g data-slot="${idx}">${grp}</g>`;
  }).join('');

  const maxTicks = compact ? 4 : 6;
  const xTicks = tickIndices(list.length, maxTicks).map((idx, i, arr) => ({
    pct: ((idx * stepX + stepX / 2) / W) * 100,
    label: shortDM(list[idx].date),
    align: i === 0 && list.length > 2 ? 'start' : (i === arr.length - 1 && list.length > 2 ? 'end' : 'mid'),
  }));

  const totalMin = list.reduce((a, d) => a + (d.workoutMin || 0), 0);
  const cursor = `<line class="scrub-cursor" x1="0" y1="0" x2="0" y2="${H}" stroke="#8f678b" stroke-width="1" stroke-dasharray="3 3" vector-effect="non-scaling-stroke" visibility="hidden"/>`;
  const svg = `<svg class="scrub-svg" tabindex="0" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Workout durations" data-slots='${esc(JSON.stringify(slots))}'>${pal.defs()}${grid}${bars}${cursor}</svg>`;
  const legend = Array.from(seenSports.entries())
    .map(([lbl, col]) => `<span class="legend-item"><span class="legend-swatch" style="background:${col}"></span>${esc(lbl)}</span>`)
    .join('');

  return chartCard({
    title: 'workouts',
    pip: 'iris',
    eyebrow: `${list.length} active days`,
    value: fmtDurationMin(totalMin),
    sub: 'total duration',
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

/* ==========================================================================
   Interactive 24h PK Curve: All Overlapped by Default + Toggleable Focus
   ========================================================================== */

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
    val: activeNow > 0 ? `${activeNow} active` : `${list.length} tracked`,
    sub: '',
  };
}

export function buildPkLegendHtml(curves, selectedId = '') {
  if (!Array.isArray(curves) || !curves.length) return '';
  const activeId = selectedId && curves.some((c) => c.id === selectedId)
    ? selectedId
    : (curves.length === 1 ? curves[0].id : '');
  return curves.map((c) => {
    const isActive = Boolean(activeId) && c.id === activeId;
    return `<button type="button" class="legend-btn${isActive ? ' is-active' : ''}" data-pk-select="${esc(c.id)}" aria-pressed="${isActive ? 'true' : 'false'}"><span class="legend-swatch" style="background:${safeColor(c.color)}"></span><span>${esc(String(c.name || c.id).toLowerCase())}</span></button>`;
  }).join('');
}

// High-resolution smooth 24h PK Curve:
//  - Default (none selected, >1 curves): all curves overlapped at full stroke (0-100% peak scale)
//  - Focused (1 selected, or single curve): focused curve on top in real physical units + fill,
//    other curves softly behind as normalized traces (0.28 opacity, 0.18 on scrub)
export function buildPkCurveSvg(curves, { nowMs = Date.now(), selectedId = '' } = {}) {
  const list = Array.isArray(curves) ? curves : [];
  if (!list.length) return '';
  const activeId = selectedId && list.some((c) => c.id === selectedId)
    ? selectedId
    : (list.length === 1 ? list[0].id : '');
  const focused = activeId ? (list.find((c) => c.id === activeId) || null) : null;

  const plotH = H - PAD_Y * 2;
  const xOf = (h) => (h / 24) * W;

  const sampled = list.map((c) => {
    const hl = Number(c.halfLifeHours) || 5.0;
    const ka = Number(c.ka) || defaultKa(hl);
    const pts = sampleCurve24h(c.doses || [], ka, hl, 2);
    const peak = Math.max(0.01, ...pts.map((p) => p.val));
    return { ...c, hl, ka, pts, peak };
  });

  const yTicks = [];
  let defs = '';
  let pathHtml = '';
  let wideY = false;

  if (focused) {
    wideY = true;
    const fItem = sampled.find((c) => c.id === focused.id) || sampled[0];
    const others = sampled.filter((c) => c.id !== fItem.id);
    const rawMax = Math.max(0.2, fItem.peak * 1.15);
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
      const oMaxY = c.peak * 1.15;
      const yBg = (v) => PAD_Y + plotH - (Math.min(oMaxY, v) / oMaxY) * plotH;
      const col = safeColor(c.color, '#8b68a8');
      const coords = c.pts.map((p) => `${xOf(p.hour).toFixed(1)},${yBg(p.val).toFixed(1)}`);
      return `<path class="pk-curve-bg" d="M${coords.join(' L')}" fill="none" stroke="${col}" stroke-width="1.35" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/>`;
    }).join('');

    const col = safeColor(fItem.color, '#c96c8b');
    const gid = `pk-g-${++gradSeq}`;
    defs = `<linearGradient id="${gid}" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="${col}" stop-opacity="0.30"/><stop offset="100%" stop-color="${col}" stop-opacity="0.03"/></linearGradient>`;
    const coords = fItem.pts.map((p) => `${xOf(p.hour).toFixed(1)},${yOf(p.val).toFixed(1)}`);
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
      const col = safeColor(c.color, '#c96c8b');
      const gid = `pk-g-${++gradSeq}`;
      defs += `<linearGradient id="${gid}" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="${col}" stop-opacity="0.16"/><stop offset="100%" stop-color="${col}" stop-opacity="0.01"/></linearGradient>`;
      const coords = c.pts.map((p) => `${xOf(p.hour).toFixed(1)},${yPct((p.val / c.peak) * 100).toFixed(1)}`);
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
  const nowX = xOf(nowH);
  const nowLine = `<line x1="${nowX.toFixed(1)}" y1="${PAD_Y}" x2="${nowX.toFixed(1)}" y2="${PAD_Y + plotH}" stroke="#c96c8b" stroke-width="1.2" stroke-dasharray="3 2" vector-effect="non-scaling-stroke"/>`;

  const slots = [];
  for (let h = 0; h <= 24; h += 0.25) {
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

  const xTicks = [
    { pct: 0, label: '12 AM', align: 'start' },
    { pct: 25, label: '6 AM', align: 'mid' },
    { pct: 50, label: '12 PM', align: 'mid' },
    { pct: 75, label: '6 PM', align: 'mid' },
    { pct: 100, label: '12 AM', align: 'end' },
  ];

  const ariaLabel = focused
    ? `24-hour ${String(focused.name || focused.id).toLowerCase()} curve`
    : '24-hour active substance levels';
  const cursor = `<line class="scrub-cursor" x1="0" y1="0" x2="0" y2="${H}" stroke="#8f678b" stroke-width="1" stroke-dasharray="3 3" vector-effect="non-scaling-stroke" visibility="hidden"/>`;
  const svgHtml = `<svg class="scrub-svg" tabindex="0" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="${esc(ariaLabel)}" data-slots='${esc(JSON.stringify(slots))}'><defs>${defs}</defs>${grid}${pathHtml}${nowLine}${cursor}</svg>`;
  return chartFrame({ yTicks, xTicks, svgHtml, wideY });
}

export function extractPkCurves(substances, logs, nowMs = Date.now()) {
  const today = istTodayYmd(0, nowMs);
  const todayStartMs = istMidnightUtcMs(today);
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
    if (relHour >= -24 && relHour <= 24) {
      target.doses.push({ hour: relHour, amount: Number(l.amount) || 0 });
    }
  }
  const nowH = currentIstHour(nowMs);
  return Array.from(seen.values()).filter((c) => {
    if (!c.doses.length) return false;
    return (
      c.doses.some((d) => d.hour >= 0) ||
      evaluateCurve(0.25, c.doses, c.ka, c.halfLifeHours) >= 0.05 ||
      evaluateCurve(nowH, c.doses, c.ka, c.halfLifeHours) >= 0.05
    );
  });
}

export function buildPkCurveCard(
  substances,
  logs,
  { title = 'active curve · today', nowMs = Date.now(), selectedId = '', actionsHtml = '', footerLeft = '', footerRight = '' } = {}
) {
  const curves = extractPkCurves(substances, logs, nowMs);
  if (!curves.length) return '';

  const activeId = selectedId && curves.some((c) => c.id === selectedId) ? selectedId : defaultPkSelection(curves);
  const summary = pkNowSummary(curves, activeId, nowMs);

  return chartCard({
    title,
    actionsHtml,
    eyebrow: summary.eyebrow,
    value: summary.val,
    sub: summary.sub,
    svgHtml: `<div class="pk-chart-slot">${buildPkCurveSvg(curves, { nowMs, selectedId: activeId })}</div>`,
    legendHtml: buildPkLegendHtml(curves, activeId),
    footerLeft,
    footerRight,
    bodyAttrs: `data-pk-curves='${esc(JSON.stringify(curves))}' data-pk-now="${Math.round(nowMs)}" data-pk-selected="${esc(activeId)}"`,
  });
}

/**
 * Binds interactive toggleable bottom legend selection on any rendered PK curve card
 * (shared across dashboard #health -> intake and public /health.html).
 * Clicking an inactive substance focuses it; clicking the active substance toggles back to all-overlapped.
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
    const legend = body.querySelector('.chart-legend');
    let selectedId = body.dataset.pkSelected || '';
    let unbindLocalScrub = null;

    const onClick = (e) => {
      const btn = e.target.closest('[data-pk-select]');
      if (!btn || !body.contains(btn)) return;
      const clickedId = btn.getAttribute('data-pk-select');
      if (!curves.some((c) => c.id === clickedId)) return;

      const nextId = (clickedId === selectedId && curves.length > 1) ? '' : clickedId;
      if (nextId === selectedId) return;
      selectedId = nextId;
      body.dataset.pkSelected = selectedId;

      if (unbindLocalScrub) { unbindLocalScrub(); unbindLocalScrub = null; }
      if (slot) slot.innerHTML = buildPkCurveSvg(curves, { nowMs, selectedId });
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
      if (legend) {
        legend.querySelectorAll('[data-pk-select]').forEach((b) => {
          const active = Boolean(selectedId) && b.getAttribute('data-pk-select') === selectedId;
          b.classList.toggle('is-active', active);
          b.setAttribute('aria-pressed', active ? 'true' : 'false');
        });
      }
      if (slot) unbindLocalScrub = bindChartScrubbers(body);
    };

    body.addEventListener('click', onClick);
    cleanups.push(() => {
      if (unbindLocalScrub) unbindLocalScrub();
      body.removeEventListener('click', onClick);
    });
  }

  return () => { for (const fn of cleanups) fn(); };
}
