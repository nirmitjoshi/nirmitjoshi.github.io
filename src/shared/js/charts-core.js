/**
 * Shared Constant-Scale Chart Core:
 *  - HTML Y-axis / X-axis / stage labels around <svg preserveAspectRatio="none">
 *    so typography stays pixel-constant (~10.5px) on phone, iPad, and desktop
 *  - Frosted translucent pastel glass SVG bar gradients + crisp 1px pastel borders
 *  - Harmonized pastel Rose Pine Plum sport palette (distinct from warm steps)
 *  - Universal in-place .chart-head pointer/touch/keyboard rAF scrubber
 */

import { esc, safeColor, fmtAmt } from './format.js';

export const SPORT_COLORS = {
  gym: '#7c5ca0',
  football: '#6ba69b',
  running: '#c98a5b',
  cycling: '#7c90b8',
  walking: '#7c90b8',
  swimming: '#7c90b8',
  hiit: '#cf7b96',
};

const GLASS_STROKE_MAP = {
  '#7e8cb5': '#5a6894',
  '#a685bd': '#7e5d96',
  '#dfa2b6': '#ba7a91',
  '#d88390': '#b55c6a',
  '#79b0a6': '#50877d',
  '#d9a46c': '#b37d44',
  '#cf7b96': '#a85570',
  '#d9a47c': '#b57c54',
  '#7c5ca0': '#5b3e7d',
  '#6ba69b': '#477d73',
  '#c98a5b': '#a3673c',
  '#7c90b8': '#586c94',
  '#a07eb8': '#7a5894',
  '#8f678b': '#6e496a',
};

let glassSeq = 0;

export function sportColor(kind) {
  return SPORT_COLORS[String(kind || '').toLowerCase()] || '#8f678b';
}

export function glassStrokeFor(fillHex) {
  return GLASS_STROKE_MAP[String(fillHex || '').toLowerCase()] || '#6e496a';
}

/**
 * Creates per-SVG frosted translucent pastel vertical <linearGradient> defs
 * (top 0.80 -> bottom 0.58) + matching 1px darker pastel stroke helper.
 */
export function createGlassBarPalette(prefix = 'gb') {
  const idBase = `${prefix}-${++glassSeq}`;
  const map = new Map();
  let n = 0;
  return {
    attrs(fillHex) {
      const hex = safeColor(fillHex, '#8f678b').toLowerCase();
      let entry = map.get(hex);
      if (!entry) {
        const gid = `${idBase}-${++n}`;
        entry = { gid, hex, stroke: glassStrokeFor(hex) };
        map.set(hex, entry);
      }
      return `fill="url(#${entry.gid})" stroke="${entry.stroke}" stroke-width="1" vector-effect="non-scaling-stroke"`;
    },
    defs() {
      if (!map.size) return '';
      let out = '<defs>';
      for (const { gid, hex } of map.values()) {
        out += `<linearGradient id="${gid}" x1="0" y1="0" x2="0" y2="1">` +
          `<stop offset="0%" stop-color="${hex}" stop-opacity="0.80"/>` +
          `<stop offset="100%" stop-color="${hex}" stop-opacity="0.58"/>` +
          `</linearGradient>`;
      }
      return `${out}</defs>`;
    },
  };
}

export function isCompactViewport() {
  return typeof window !== 'undefined' && Boolean(window.matchMedia && window.matchMedia('(max-width: 640px)').matches);
}

export function tickIndices(count, maxTicks) {
  if (count <= 0) return [];
  if (count <= maxTicks) return Array.from({ length: count }, (_, i) => i);
  const out = new Set([0, count - 1]);
  const step = (count - 1) / (maxTicks - 1);
  for (let i = 1; i < maxTicks - 1; i++) out.add(Math.round(i * step));
  return Array.from(out).sort((a, b) => a - b);
}

export function shortDM(ymd) {
  const m = String(ymd || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? `${m[3]}-${m[2]}` : String(ymd || '');
}

/**
 * Wraps a geometric-only <svg preserveAspectRatio="none"> in constant-scale HTML axes
 * inside a glassy stationery plot surface (.chart-plot-stage).
 */
export function chartFrame({
  yTicks = [],
  yTicksRight = null,
  xTicks = [],
  svgHtml = '',
  overlayHtml = '',
  mini = false,
  wideY = false,
}) {
  const dual = Array.isArray(yTicksRight) && yTicksRight.length > 0;
  const leftAxis = `<div class="chart-yaxis${wideY ? ' chart-yaxis--wide' : ''}" aria-hidden="true">${yTicks.map((t) =>
    `<span class="chart-ytick${t.cls ? ' ' + t.cls : ''}" style="top:${t.pct.toFixed(2)}%">${esc(t.label)}</span>`
  ).join('')}</div>`;

  const rightAxis = dual
    ? `<div class="chart-yaxis chart-yaxis--right" aria-hidden="true">${yTicksRight.map((t) =>
        `<span class="chart-ytick${t.cls ? ' ' + t.cls : ''}" style="top:${t.pct.toFixed(2)}%">${esc(t.label)}</span>`
      ).join('')}</div>`
    : '';

  const xAxis = xTicks.length
    ? `<div class="chart-xaxis" aria-hidden="true">${xTicks.map((t) => {
        const alignCls = t.align === 'start' ? ' chart-xtick--start' : (t.align === 'end' ? ' chart-xtick--end' : '');
        return `<span class="chart-xtick${alignCls}" style="left:${t.pct.toFixed(2)}%">${esc(t.label)}</span>`;
      }).join('')}</div>`
    : '';

  return `<div class="chart-frame${dual ? ' chart-frame--dual' : ''}${mini ? ' chart-frame--mini' : ''}">
    ${leftAxis}
    <div class="chart-plot-stage">${svgHtml}${overlayHtml}</div>
    ${rightAxis}
    ${xAxis}
  </div>`;
}

export function chartCard({
  id = '',
  title,
  pip = '',
  actionsHtml = '',
  eyebrow = '',
  value = '-',
  sub = '',
  svgHtml = '',
  legendHtml = '',
  bodyExtra = '',
  footerLeft = '',
  footerRight = '',
  extraCls = '',
  bodyAttrs = '',
}) {
  const pipCls = pip ? `pbox-pip pbox-pip--${pip}` : 'pbox-pip';
  const footer = (footerLeft || footerRight)
    ? `<div class="pbox-footer"><span class="pbox-footer-left">${footerLeft}</span><span>${footerRight}</span></div>`
    : '';
  return `<section class="pbox${extraCls ? ' ' + extraCls : ''}"${id ? ` id="${esc(id)}"` : ''}>
    <div class="pbox-header">
      <span class="pbox-title"><span class="${pipCls}" aria-hidden="true"></span><span>${esc(title)}</span></span>
      ${actionsHtml ? `<span class="pbox-actions">${actionsHtml}</span>` : ''}
    </div>
    <div class="chart-card-body"${bodyAttrs ? ' ' + bodyAttrs : ''}>
      <div class="chart-head" aria-live="polite" data-def-eyebrow="${esc(eyebrow)}" data-def-val="${esc(value)}" data-def-sub="${esc(sub)}">
        <span class="chart-head-main">
          <span class="chart-head-val">${esc(value)}</span>
          <span class="chart-head-eyebrow">${esc(eyebrow)}</span>
        </span>
        <span class="chart-head-sub">${esc(sub)}</span>
      </div>
      ${svgHtml}
      ${legendHtml ? `<div class="chart-legend">${legendHtml}</div>` : ''}
      ${bodyExtra}
    </div>
    ${footer}
  </section>`;
}

export function renderActiveLevelsHtml(items, { interactive = false, selectedId = '' } = {}) {
  const activeCurves = (items || []).filter((it) => it && it.type === 'curve' && it.active);
  if (!activeCurves.length) {
    return '<div class="state-empty">none active right now.</div>';
  }
  return `<div class="active-meds-list">${activeCurves.map((it) => {
    const col = safeColor(it.color, '#8b68a8');
    const valStr = `${fmtAmt(it.currentVal, it.unit)}${it.phase && it.phase !== 'baseline' ? ` · ${it.phase}` : ''}`;
    const pct = Math.max(0, Math.min(100, Math.round(it.pct || 0)));
    const inner = `<div class="active-med-top">
        <span class="active-med-name"><span class="legend-swatch" style="background:${col}"></span><span>${esc(it.name)}</span></span>
        <span class="active-med-val">${esc(valStr)}</span>
      </div>
      <div class="active-med-track"><div class="active-med-fill" style="width:${pct}%;background:${col}"></div></div>`;
    if (interactive) {
      const isActive = Boolean(selectedId) && selectedId === it.id;
      const dimCls = selectedId && !isActive ? ' is-dim' : '';
      return `<button type="button" class="active-med-row active-med-row--btn${isActive ? ' is-active' : ''}${dimCls}" data-pk-select="${esc(it.id)}" aria-pressed="${isActive ? 'true' : 'false'}">${inner}</button>`;
    }
    return `<div class="active-med-row">${inner}</div>`;
  }).join('')}</div>`;
}

export function renderDailyIntakeStrip(dailyItems) {
  const list = (dailyItems || []).filter((d) => d && Number(d.todayTotal) > 0);
  if (!list.length) return '';
  const parts = list.map((d) => `${esc(String(d.name || d.id).toLowerCase())} ${esc(fmtAmt(d.todayTotal, d.unit || ''))}`);
  return `<div class="daily-intake-strip"><strong>also today</strong> · ${parts.join(' · ')}</div>`;
}

export function bindChartScrubbers(root) {
  if (!root) return () => {};
  const cleanups = [];
  const svgs = root.querySelectorAll('svg.scrub-svg[data-slots]');

  for (const svg of svgs) {
    let slots = [];
    try { slots = JSON.parse(svg.dataset.slots || '[]'); } catch { slots = []; }
    if (!slots.length) continue;

    const stage = svg.closest('.chart-plot-stage');
    const card = svg.closest('.chart-card-body') || svg.parentElement;
    const head = card ? card.querySelector('.chart-head') : null;
    const eyEl = head?.querySelector('.chart-head-eyebrow');
    const valEl = head?.querySelector('.chart-head-val');
    const subEl = head?.querySelector('.chart-head-sub');
    const cursor = svg.querySelector('.scrub-cursor');
    const slotEls = Array.from((stage || svg).querySelectorAll('[data-slot]'));
    const vb = (svg.getAttribute('viewBox') || '0 0 1000 160').split(/\s+/).map(Number);
    const vbW = vb[2] || 1000;

    let activeIdx = -1;
    let rafId = 0;

    const applyIndex = (idx) => {
      if (idx === activeIdx) return;
      activeIdx = idx;
      if (idx < 0 || idx >= slots.length) {
        svg.classList.remove('is-scrubbing');
        if (stage) stage.classList.remove('is-scrubbing');
        if (cursor) cursor.setAttribute('visibility', 'hidden');
        for (const el of slotEls) el.classList.remove('is-hot');
        if (head) {
          if (eyEl) eyEl.textContent = head.dataset.defEyebrow || '';
          if (valEl) valEl.textContent = head.dataset.defVal || '';
          if (subEl) subEl.textContent = head.dataset.defSub || '';
        }
        return;
      }
      const s = slots[idx];
      svg.classList.add('is-scrubbing');
      if (stage) stage.classList.add('is-scrubbing');
      if (cursor) {
        cursor.setAttribute('x1', String(s.x));
        cursor.setAttribute('x2', String(s.x));
        cursor.setAttribute('visibility', 'visible');
      }
      for (const el of slotEls) {
        el.classList.toggle('is-hot', Number(el.dataset.slot) === idx);
      }
      if (head) {
        if (eyEl) eyEl.textContent = s.eyebrow || '';
        if (valEl) valEl.textContent = s.val || '';
        if (subEl) subEl.textContent = s.sub || '';
      }
    };

    const pickByClientX = (clientX) => {
      const rect = svg.getBoundingClientRect();
      if (!rect.width) return;
      const svgX = ((clientX - rect.left) / rect.width) * vbW;
      let best = 0;
      let bestDist = Infinity;
      for (let i = 0; i < slots.length; i++) {
        const d = Math.abs(slots[i].x - svgX);
        if (d < bestDist) { bestDist = d; best = i; }
      }
      applyIndex(best);
    };

    const onPointer = (e) => {
      const cx = e.clientX;
      if (rafId) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => { rafId = 0; pickByClientX(cx); });
    };
    const onLeave = () => {
      if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
      applyIndex(-1);
    };
    const onKey = (e) => {
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        applyIndex(activeIdx < 0 ? 0 : Math.min(slots.length - 1, activeIdx + 1));
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        applyIndex(activeIdx < 0 ? slots.length - 1 : Math.max(0, activeIdx - 1));
      } else if (e.key === 'Home') {
        e.preventDefault();
        applyIndex(0);
      } else if (e.key === 'End') {
        e.preventDefault();
        applyIndex(slots.length - 1);
      } else if (e.key === 'Escape') {
        applyIndex(-1);
      }
    };

    svg.addEventListener('pointerdown', onPointer);
    svg.addEventListener('pointermove', onPointer);
    svg.addEventListener('pointerleave', onLeave);
    svg.addEventListener('pointercancel', onLeave);
    svg.addEventListener('blur', onLeave);
    svg.addEventListener('keydown', onKey);

    cleanups.push(() => {
      if (rafId) cancelAnimationFrame(rafId);
      svg.removeEventListener('pointerdown', onPointer);
      svg.removeEventListener('pointermove', onPointer);
      svg.removeEventListener('pointerleave', onLeave);
      svg.removeEventListener('pointercancel', onLeave);
      svg.removeEventListener('blur', onLeave);
      svg.removeEventListener('keydown', onKey);
    });
  }

  return () => { for (const fn of cleanups) fn(); };
}
