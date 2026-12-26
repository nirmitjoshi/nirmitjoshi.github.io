// Exact Bateman 1-compartment oral pharmacokinetic model.
// Shared between Cloudflare Worker, private cockpit, and public blog.

import { parseTakenAtIst, istTodayYmd, istMidnightUtcMs } from './ist.js';

const HOUR_MS = 3600000;
const WINDOW_48H_MS = 48 * HOUR_MS;
const DIFF_MS = 5 * 60000;

export function defaultKa(halfLifeHours) {
  const hl = Math.max(0.05, Number(halfLifeHours) || 5.0);
  return Math.round(4 * (Math.LN2 / hl) * 1000) / 1000;
}

export function batemanSingle(dtHours, dose, ka, ke) {
  if (!(dtHours > 0) || !(dose > 0) || !(ka > 0) || !(ke > 0)) return 0;
  if (Math.abs(ka - ke) < 1e-10) {
    return dose * ke * dtHours * Math.exp(-ke * dtHours);
  }
  const val = dose * (ka / (ka - ke)) * (Math.exp(-ke * dtHours) - Math.exp(-ka * dtHours));
  return val > 0 ? val : 0;
}

export function evaluateCurve(tHour, doses, ka, halfLifeHours) {
  const hl = Math.max(0.05, Number(halfLifeHours) || 5.0);
  const ke = Math.LN2 / hl;
  const effKa = Number(ka) > 0 ? Number(ka) : defaultKa(hl);
  let sum = 0;
  for (const d of doses || []) {
    const dt = tHour - Number(d.hour);
    if (dt > 0) sum += batemanSingle(dt, Number(d.amount) || 0, effKa, ke);
  }
  return sum;
}

export function evaluateCurveAtMs(targetMs, dosesMs, ka, halfLifeHours) {
  const hl = Math.max(0.05, Number(halfLifeHours) || 5.0);
  const ke = Math.LN2 / hl;
  const effKa = Number(ka) > 0 ? Number(ka) : defaultKa(hl);
  let sum = 0;
  for (const d of dosesMs || []) {
    const dt = (targetMs - Number(d.ms)) / HOUR_MS;
    if (dt > 0) sum += batemanSingle(dt, Number(d.amount) || 0, effKa, ke);
  }
  return sum;
}

export function sampleCurve24h(doses, ka, halfLifeHours, stepMin = 2) {
  const step = Math.max(1, Number(stepMin) || 2);
  const mins = new Set([0, 1440]);
  for (let m = 0; m <= 1440; m += step) mins.add(m);
  // Adaptive dense 0.5-min sampling for the first 90 min after every dose so steep Bateman absorption is smooth
  for (const d of doses || []) {
    const startMin = Number(d.hour) * 60;
    if (!Number.isFinite(startMin)) continue;
    const from = Math.max(0, startMin);
    const to = Math.min(1440, startMin + 90);
    for (let m = from; m <= to; m += 0.5) {
      mins.add(Math.round(m * 10) / 10);
    }
  }
  const sorted = Array.from(mins).sort((a, b) => a - b);
  return sorted.map((m) => {
    const hour = m / 60;
    return { hour, val: evaluateCurve(hour, doses, ka, halfLifeHours) };
  });
}

export function classifyPhase(value, slope, peakVal) {
  const peak = Math.max(Number(peakVal) || 0, 1e-9);
  if (!(value > 0) || value < peak * 0.05) return 'baseline';
  const relSlope = slope / peak;
  if (value >= peak * 0.85 && Math.abs(relSlope) < 0.15) return 'peak';
  return slope > 0 ? 'onset' : 'offset';
}

export function computeActiveLevels(substances, logs, nowMs = Date.now()) {
  const todayYmd = istTodayYmd(0, nowMs);
  const todayStartMs = istMidnightUtcMs(todayYmd);
  const todayEndMs = todayStartMs + 24 * HOUR_MS;
  const windowStartMs = nowMs - WINDOW_48H_MS;

  const logsBySub = new Map();
  for (const log of logs || []) {
    const subId = log.substanceId || log.substance_id;
    if (!subId) continue;
    const parsed = parseTakenAtIst(log.takenAt ?? log.taken_at ?? log.ts ?? log.ms);
    if (!parsed) continue;
    const amount = Number(log.amount) || 0;
    let bucket = logsBySub.get(subId);
    if (!bucket) {
      bucket = [];
      logsBySub.set(subId, bucket);
    }
    bucket.push({ ms: parsed.ms, ymd: parsed.ymd, amount });
  }

  const seen = new Set();
  const result = [];

  for (const s of substances || []) {
    const id = s.substanceId || s.id;
    if (!id || seen.has(id)) continue;
    seen.add(id);

    const name = s.name || id;
    const unit = s.unit || '';
    const color = s.color || '#6b4984';
    const type = s.type || 'curve';
    const defaultAmount = Number(s.defaultAmount ?? s.default_amount ?? 0) || 0;
    const entries = logsBySub.get(id) || [];

    let todayTotal = 0;
    let lastTakenMs = null;
    for (const e of entries) {
      if (e.ymd === todayYmd) todayTotal += e.amount;
      if (e.ms <= nowMs && (lastTakenMs === null || e.ms > lastTakenMs)) {
        lastTakenMs = e.ms;
      }
    }

    if (type === 'daily') {
      const target = defaultAmount || 1;
      const pct = Math.min(100, Math.round((todayTotal / target) * 1000) / 10);
      const phase = todayTotal >= target ? 'peak' : todayTotal > 0 ? 'onset' : 'baseline';
      result.push({
        id,
        name,
        unit,
        color,
        type,
        currentVal: todayTotal,
        todayTotal,
        defaultAmount,
        pct,
        phase,
        lastTakenMs,
        active: todayTotal > 0,
      });
      continue;
    }

    const hl = Number(s.halfLifeHours ?? s.half_life_hours ?? s.halfLife ?? 5.0) || 5.0;
    const ka = Number(s.ka ?? s.absorptionRate) || defaultKa(hl);
    const recentDoses = entries.filter((e) => e.ms >= windowStartMs && e.ms <= nowMs);
    const currentVal = evaluateCurveAtMs(nowMs, recentDoses, ka, hl);

    const dayWindowDoses = entries.filter((e) => e.ms >= todayStartMs - WINDOW_48H_MS && e.ms <= todayEndMs);
    let todayPeak = 0;
    if (dayWindowDoses.length > 0) {
      for (let t = todayStartMs; t <= todayEndMs; t += 15 * 60000) {
        const v = evaluateCurveAtMs(t, dayWindowDoses, ka, hl);
        if (v > todayPeak) todayPeak = v;
      }
    }

    const peakVal = Math.max(todayPeak, defaultAmount, currentVal);
    const pct = peakVal > 0 ? Math.min(100, Math.round((currentVal / peakVal) * 1000) / 10) : 0;
    const vPrev = evaluateCurveAtMs(nowMs - DIFF_MS, recentDoses, ka, hl);
    const vNext = evaluateCurveAtMs(nowMs + DIFF_MS, recentDoses, ka, hl);
    const slope = (vNext - vPrev) / ((2 * DIFF_MS) / HOUR_MS);
    const phase = classifyPhase(currentVal, slope, peakVal);

    result.push({
      id,
      name,
      unit,
      color,
      type,
      currentVal,
      todayTotal,
      defaultAmount,
      pct,
      phase,
      lastTakenMs,
      active: phase !== 'baseline',
    });
  }

  return result;
}
