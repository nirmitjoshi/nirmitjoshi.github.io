/**
 * Shared Sleep & Heart Charts (Constant-Scale HTML Axes + Frosted Glass Pastel Bars):
 *  - 4-row Apple Health-style Sleep Hypnogram (compact homepage + full interactive)
 *  - Stacked Sleep Stages (with 7.5h goal line)
 *  - Recovery Zones (34% / 67% thresholds)
 *  - HRV (ms, solid pastel iris) & RHR (bpm, dashed pastel rose) with exact-square HTML dots
 */

import { toDmy, formatTime12 } from './ist.js';
import { esc, fmtSleepHM } from './format.js';
import { chartCard, chartFrame, createGlassBarPalette, isCompactViewport, tickIndices, shortDM } from './charts-core.js';

const W = 1000;
const H = 160;
const PAD_Y = 10;

const STAGE_ROWS = [
  { key: 'awake', label: 'awake', color: '#d88390', swCls: 'sw-awake', yCls: 'chart-ytick--awake', row: 0 },
  { key: 'rem',   label: 'rem',   color: '#a685bd', swCls: 'sw-rem',   yCls: 'chart-ytick--rem',   row: 1 },
  { key: 'core',  label: 'core',  color: '#dfa2b6', swCls: 'sw-core',  yCls: 'chart-ytick--core',  row: 2 },
  { key: 'deep',  label: 'deep',  color: '#7e8cb5', swCls: 'sw-deep',  yCls: 'chart-ytick--deep',  row: 3 },
];
const STAGE_MAP = Object.fromEntries(STAGE_ROWS.map((s) => [s.key, s]));

export function buildHypnogramSvg(day, { compact = isCompactViewport(), mini = false } = {}) {
  const segs = Array.isArray(day?.sleepSegments) ? day.sleepSegments : [];
  if (!segs.length) return '';

  const startMs = Number.isFinite(day.bedtimeMs) ? day.bedtimeMs : segs[0].t;
  const endMs = Number.isFinite(day.wakeMs) ? day.wakeMs : Math.max(...segs.map((s) => s.t + s.d * 1000));
  const spanMs = Math.max(60000, endMs - startMs);

  const rowH = H / 4;
  const barH = rowH * 0.56;
  const xOf = (ms) => ((ms - startMs) / spanMs) * W;
  const yOf = (rowIdx) => rowIdx * rowH + (rowH - barH) / 2;

  const yTicks = STAGE_ROWS.map((st, idx) => ({
    pct: ((idx + 0.5) / 4) * 100,
    label: st.label,
    cls: st.yCls,
  }));

  const grid = STAGE_ROWS.map((_, idx) => {
    const cy = (idx + 0.5) * rowH;
    return `<line x1="0" y1="${cy.toFixed(1)}" x2="${W}" y2="${cy.toFixed(1)}" stroke="#eadceb" stroke-width="1" vector-effect="non-scaling-stroke"/>`;
  }).join('');

  const pal = createGlassBarPalette('hyp');
  let connectors = '';
  const slots = [];
  const bars = segs.map((seg, idx) => {
    const meta = STAGE_MAP[seg.s] || STAGE_MAP.core;
    const x1 = xOf(seg.t);
    const x2 = xOf(seg.t + seg.d * 1000);
    const w = Math.max(3, x2 - x1);
    const y = yOf(meta.row);
    if (idx > 0) {
      const prev = segs[idx - 1];
      const pMeta = STAGE_MAP[prev.s] || STAGE_MAP.core;
      if (pMeta.row !== meta.row && Math.abs(seg.t - (prev.t + prev.d * 1000)) < 120000) {
        const cy1 = (pMeta.row + 0.5) * rowH;
        const cy2 = (meta.row + 0.5) * rowH;
        connectors += `<line x1="${x1.toFixed(1)}" y1="${cy1.toFixed(1)}" x2="${x1.toFixed(1)}" y2="${cy2.toFixed(1)}" stroke="#d5bed3" stroke-width="1" vector-effect="non-scaling-stroke"/>`;
      }
    }
    const durM = Math.max(1, Math.round(seg.d / 60));
    slots.push({
      x: Math.round((x1 + w / 2) * 10) / 10,
      eyebrow: `${formatTime12(seg.t)} to ${formatTime12(seg.t + seg.d * 1000)}`,
      val: `${meta.label} · ${durM}m`,
      sub: `${toDmy(day.date)}`,
    });
    return `<rect data-slot="${idx}" x="${x1.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${barH.toFixed(1)}" rx="0" ry="0" ${pal.attrs(meta.color)}/>`;
  }).join('');

  const tickCount = (mini || compact) ? 3 : 5;
  const xTicks = Array.from({ length: tickCount }, (_, i) => {
    const frac = i / (tickCount - 1);
    return {
      pct: frac * 100,
      label: formatTime12(startMs + frac * spanMs),
      align: i === 0 ? 'start' : (i === tickCount - 1 ? 'end' : 'mid'),
    };
  });

  const cursor = mini ? '' : `<line class="scrub-cursor" x1="0" y1="0" x2="0" y2="${H}" stroke="#8f678b" stroke-width="1" stroke-dasharray="3 3" vector-effect="non-scaling-stroke" visibility="hidden"/>`;
  const attrs = mini
    ? `class="scrub-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Sleep hypnogram"`
    : `class="scrub-svg" tabindex="0" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Sleep hypnogram" data-slots='${esc(JSON.stringify(slots))}'`;

  const svgHtml = `<svg ${attrs}>${pal.defs()}${grid}${connectors}${bars}${cursor}</svg>`;
  return chartFrame({ yTicks, xTicks, svgHtml, mini, wideY: true });
}

export function buildHypnogramCard(day, { compact = isCompactViewport(), title = 'sleep stages · last night' } = {}) {
  const segs = Array.isArray(day?.sleepSegments) ? day.sleepSegments : [];
  if (!day || !segs.length) return '';
  const windowSub = (day.bedtimeMs && day.wakeMs)
    ? `${formatTime12(day.bedtimeMs)} to ${formatTime12(day.wakeMs)}`
    : toDmy(day.date);
  const legend = STAGE_ROWS.map((st) => {
    const val = st.key === 'deep' ? day.deepMin : st.key === 'rem' ? day.remMin : st.key === 'core' ? day.lightMin : day.awakeMin;
    return `<span class="legend-item"><span class="legend-swatch ${st.swCls}"></span><span>${st.label} ${fmtSleepHM(val)}</span></span>`;
  }).join('');
  return chartCard({
    title,
    pip: 'iris',
    eyebrow: toDmy(day.date),
    value: fmtSleepHM(day.sleepMin),
    sub: windowSub,
    svgHtml: buildHypnogramSvg(day, { compact, mini: false }),
    legendHtml: legend,
  });
}

export function buildSleepStackedCard(days, { compact = isCompactViewport() } = {}) {
  const list = (days || []).filter((d) => d.sleepMin != null && d.sleepMin > 0);
  if (!list.length) return '';
  const plotH = H - PAD_Y * 2;
  const maxMin = Math.max(540, ...list.map((d) => d.sleepMin || 0));
  const yOf = (m) => PAD_Y + plotH - (m / maxMin) * plotH;
  const stepX = W / list.length;
  const barW = Math.max(8, Math.min(48, stepX * 0.62));

  const yVals = [0, 240, 450, Math.round(maxMin / 60) * 60].filter((v, i, a) => v <= maxMin && a.indexOf(v) === i);
  const yTicks = yVals.map((v) => ({ pct: (yOf(v) / H) * 100, label: v === 450 ? '7.5h' : `${Math.round(v / 60)}h` }));
  const grid = yVals.map((v) => {
    const y = yOf(v);
    const isGoal = v === 450;
    return `<line x1="0" y1="${y.toFixed(1)}" x2="${W}" y2="${y.toFixed(1)}" stroke="${isGoal ? '#8f678b' : '#eadceb'}" stroke-width="1"${isGoal ? ' stroke-dasharray="4 3"' : ''} vector-effect="non-scaling-stroke"/>`;
  }).join('');

  const pal = createGlassBarPalette('slp');
  const slots = [];
  const bars = list.map((d, idx) => {
    const cx = idx * stepX + stepX / 2;
    const x = cx - barW / 2;
    const deep = d.deepMin || 0;
    const rem = d.remMin || 0;
    const light = d.lightMin != null ? d.lightMin : Math.max(0, (d.sleepMin || 0) - deep - rem);
    let curY = PAD_Y + plotH;
    const parts = [
      { m: deep, col: '#7e8cb5' },
      { m: rem, col: '#a685bd' },
      { m: light, col: '#dfa2b6' },
    ];
    let rects = '';
    for (const p of parts) {
      if (p.m <= 0) continue;
      const h = (p.m / maxMin) * plotH;
      curY -= h;
      rects += `<rect x="${x.toFixed(1)}" y="${curY.toFixed(1)}" width="${barW.toFixed(1)}" height="${Math.max(1, h).toFixed(1)}" rx="0" ry="0" ${pal.attrs(p.col)}/>`;
    }
    slots.push({
      x: Math.round(cx * 10) / 10,
      eyebrow: toDmy(d.date),
      val: fmtSleepHM(d.sleepMin),
      sub: `deep ${fmtSleepHM(deep)} · rem ${fmtSleepHM(rem)} · core ${fmtSleepHM(light)}`,
    });
    return `<g data-slot="${idx}">${rects}</g>`;
  }).join('');

  const maxTicks = compact ? 4 : 6;
  const xTicks = tickIndices(list.length, maxTicks).map((idx, i, arr) => ({
    pct: ((idx * stepX + stepX / 2) / W) * 100,
    label: shortDM(list[idx].date),
    align: i === 0 && list.length > 2 ? 'start' : (i === arr.length - 1 && list.length > 2 ? 'end' : 'mid'),
  }));

  const avgMin = list.reduce((a, d) => a + d.sleepMin, 0) / list.length;
  const cursor = `<line class="scrub-cursor" x1="0" y1="0" x2="0" y2="${H}" stroke="#8f678b" stroke-width="1" stroke-dasharray="3 3" vector-effect="non-scaling-stroke" visibility="hidden"/>`;
  const svg = `<svg class="scrub-svg" tabindex="0" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Sleep duration and stages" data-slots='${esc(JSON.stringify(slots))}'>${pal.defs()}${grid}${bars}${cursor}</svg>`;
  const legend = '<span class="legend-item"><span class="legend-swatch sw-deep"></span>deep</span>' +
    '<span class="legend-item"><span class="legend-swatch sw-rem"></span>rem</span>' +
    '<span class="legend-item"><span class="legend-swatch sw-core"></span>core</span>';

  return chartCard({
    title: 'sleep duration & stages',
    pip: 'iris',
    eyebrow: `${list.length}d avg`,
    value: fmtSleepHM(avgMin),
    sub: '7.5h target',
    svgHtml: chartFrame({ yTicks, xTicks, svgHtml: svg }),
    legendHtml: legend,
  });
}

export function buildRecoveryCard(days, { compact = isCompactViewport() } = {}) {
  const list = (days || []).filter((d) => d.recovery != null);
  if (!list.length) return '';
  const plotH = H - PAD_Y * 2;
  const yOf = (v) => PAD_Y + plotH - (v / 100) * plotH;
  const stepX = W / list.length;
  const barW = Math.max(8, Math.min(44, stepX * 0.6));
  const recColor = (r) => (r >= 67 ? '#79b0a6' : (r >= 34 ? '#d9a46c' : '#cf7b96'));

  const yVals = [0, 34, 67, 100];
  const yTicks = yVals.map((v) => ({ pct: (yOf(v) / H) * 100, label: `${v}%` }));
  const grid = yVals.map((v) => {
    const y = yOf(v);
    const dashed = v === 34 || v === 67;
    return `<line x1="0" y1="${y.toFixed(1)}" x2="${W}" y2="${y.toFixed(1)}" stroke="${dashed ? '#8f678b' : '#eadceb'}" stroke-width="1"${dashed ? ' stroke-dasharray="4 3"' : ''} vector-effect="non-scaling-stroke"/>`;
  }).join('');

  const pal = createGlassBarPalette('rec');
  const slots = [];
  const bars = list.map((d, idx) => {
    const cx = idx * stepX + stepX / 2;
    const x = cx - barW / 2;
    const y = yOf(d.recovery);
    const h = Math.max(2, PAD_Y + plotH - y);
    const zone = d.recovery >= 67 ? 'green' : (d.recovery >= 34 ? 'yellow' : 'red');
    slots.push({
      x: Math.round(cx * 10) / 10,
      eyebrow: toDmy(d.date),
      val: `${d.recovery}%`,
      sub: `${zone} zone${d.hrv != null ? ` · hrv ${Math.round(d.hrv)} ms` : ''}`,
    });
    return `<rect data-slot="${idx}" x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${h.toFixed(1)}" rx="0" ry="0" ${pal.attrs(recColor(d.recovery))}/>`;
  }).join('');

  const maxTicks = compact ? 4 : 6;
  const xTicks = tickIndices(list.length, maxTicks).map((idx, i, arr) => ({
    pct: ((idx * stepX + stepX / 2) / W) * 100,
    label: shortDM(list[idx].date),
    align: i === 0 && list.length > 2 ? 'start' : (i === arr.length - 1 && list.length > 2 ? 'end' : 'mid'),
  }));

  const avg = Math.round(list.reduce((a, d) => a + d.recovery, 0) / list.length);
  const cursor = `<line class="scrub-cursor" x1="0" y1="0" x2="0" y2="${H}" stroke="#8f678b" stroke-width="1" stroke-dasharray="3 3" vector-effect="non-scaling-stroke" visibility="hidden"/>`;
  const svg = `<svg class="scrub-svg" tabindex="0" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Recovery score" data-slots='${esc(JSON.stringify(slots))}'>${pal.defs()}${grid}${bars}${cursor}</svg>`;
  const legend = '<span class="legend-item"><span class="legend-swatch sw-sage"></span>67-100%</span>' +
    '<span class="legend-item"><span class="legend-swatch sw-amber"></span>34-66%</span>' +
    '<span class="legend-item"><span class="legend-swatch sw-love"></span>1-33%</span>';

  return chartCard({
    title: 'recovery',
    pip: 'sage',
    eyebrow: `${list.length}d avg`,
    value: `${avg}%`,
    sub: '30d baseline',
    svgHtml: chartFrame({ yTicks, xTicks, svgHtml: svg }),
    legendHtml: legend,
  });
}

export function buildHrvRhrCard(days, { compact = isCompactViewport() } = {}) {
  const list = (days || []).filter((d) => d.hrv != null || d.rhr != null);
  if (!list.length) return '';
  const plotH = H - PAD_Y * 2;
  const padX = 24;
  const plotW = W - padX * 2;

  const hrvVals = list.map((d) => d.hrv).filter((v) => v != null);
  const rhrVals = list.map((d) => d.rhr).filter((v) => v != null);
  const hMin = hrvVals.length ? Math.max(0, Math.floor((Math.min(...hrvVals) - 8) / 10) * 10) : 20;
  const hMax = hrvVals.length ? Math.ceil((Math.max(...hrvVals) + 8) / 10) * 10 : 100;
  const rMin = rhrVals.length ? Math.max(30, Math.floor((Math.min(...rhrVals) - 4) / 5) * 5) : 45;
  const rMax = rhrVals.length ? Math.ceil((Math.max(...rhrVals) + 4) / 5) * 5 : 85;

  const xOf = (idx) => list.length === 1 ? W / 2 : padX + (idx / (list.length - 1)) * plotW;
  const yHrv = (v) => PAD_Y + plotH - ((v - hMin) / Math.max(1, hMax - hMin)) * plotH;
  const yRhr = (v) => PAD_Y + plotH - ((v - rMin) / Math.max(1, rMax - rMin)) * plotH;

  const yTicks = [];
  const yTicksRight = [];
  const grid = [0, 0.5, 1].map((f) => {
    const y = PAD_Y + plotH * (1 - f);
    const pct = (y / H) * 100;
    yTicks.push({ pct, label: String(Math.round(hMin + f * (hMax - hMin))), cls: 'chart-ytick--hrv' });
    yTicksRight.push({ pct, label: String(Math.round(rMin + f * (rMax - rMin))), cls: 'chart-ytick--rhr' });
    return `<line x1="0" y1="${y.toFixed(1)}" x2="${W}" y2="${y.toFixed(1)}" stroke="#eadceb" stroke-width="1" vector-effect="non-scaling-stroke"/>`;
  }).join('');

  const hrvPts = [];
  const rhrPts = [];
  const slots = [];
  let dotsHtml = '';
  list.forEach((d, idx) => {
    const x = xOf(idx);
    const leftPct = (x / W) * 100;
    if (d.hrv != null) {
      const y = yHrv(d.hrv);
      hrvPts.push(`${x.toFixed(1)},${y.toFixed(1)}`);
      dotsHtml += `<span class="chart-dot chart-dot--hrv" data-slot="${idx}" style="left:${leftPct.toFixed(2)}%;top:${((y / H) * 100).toFixed(2)}%"></span>`;
    }
    if (d.rhr != null) {
      const y = yRhr(d.rhr);
      rhrPts.push(`${x.toFixed(1)},${y.toFixed(1)}`);
      dotsHtml += `<span class="chart-dot chart-dot--rhr" data-slot="${idx}" style="left:${leftPct.toFixed(2)}%;top:${((y / H) * 100).toFixed(2)}%"></span>`;
    }
    slots.push({
      x: Math.round(x * 10) / 10,
      eyebrow: toDmy(d.date),
      val: d.hrv != null ? `${Math.round(d.hrv * 10) / 10} ms` : '-',
      sub: d.rhr != null ? `rhr ${Math.round(d.rhr * 10) / 10} bpm` : 'rhr -',
    });
  });

  const lines = (hrvPts.length > 1 ? `<polyline fill="none" stroke="#8b68a8" stroke-width="2" stroke-linejoin="round" vector-effect="non-scaling-stroke" points="${hrvPts.join(' ')}"/>` : '') +
    (rhrPts.length > 1 ? `<polyline fill="none" stroke="#c96c8b" stroke-width="1.8" stroke-dasharray="5 3" stroke-linejoin="round" vector-effect="non-scaling-stroke" points="${rhrPts.join(' ')}"/>` : '');

  const maxTicks = compact ? 4 : 6;
  const xTicks = tickIndices(list.length, maxTicks).map((idx, i, arr) => ({
    pct: (xOf(idx) / W) * 100,
    label: shortDM(list[idx].date),
    align: i === 0 && list.length > 2 ? 'start' : (i === arr.length - 1 && list.length > 2 ? 'end' : 'mid'),
  }));

  const avgHrv = hrvVals.length ? Math.round((hrvVals.reduce((a, b) => a + b, 0) / hrvVals.length) * 10) / 10 : null;
  const avgRhr = rhrVals.length ? Math.round((rhrVals.reduce((a, b) => a + b, 0) / rhrVals.length) * 10) / 10 : null;
  const cursor = `<line class="scrub-cursor" x1="0" y1="0" x2="0" y2="${H}" stroke="#8f678b" stroke-width="1" stroke-dasharray="3 3" vector-effect="non-scaling-stroke" visibility="hidden"/>`;
  const svg = `<svg class="scrub-svg" tabindex="0" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="HRV and resting heart rate" data-slots='${esc(JSON.stringify(slots))}'>${grid}${lines}${cursor}</svg>`;
  const overlayHtml = `<div class="chart-markers" aria-hidden="true">${dotsHtml}</div>`;
  const legend = '<span class="legend-item"><span class="legend-swatch sw-iris"></span>hrv (ms)</span>' +
    '<span class="legend-item"><span class="legend-swatch sw-love"></span>rhr (bpm)</span>';

  return chartCard({
    title: 'hrv & resting heart rate',
    eyebrow: `${list.length}d avg`,
    value: avgHrv != null ? `${avgHrv} ms` : '-',
    sub: avgRhr != null ? `rhr ${avgRhr} bpm` : '',
    svgHtml: chartFrame({ yTicks, yTicksRight, xTicks, svgHtml: svg, overlayHtml }),
    legendHtml: legend,
  });
}
