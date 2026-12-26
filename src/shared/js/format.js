// Pure text, HTML, URL, color, duration, and relative-time formatters.
// Works identically in Node, Cloudflare Workers, and browsers.

import { parseIstMs } from './ist.js';

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

export function cleanText(raw) {
  if (raw == null) return '';
  return String(raw)
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.replace(/[ \t]+$/g, ''))
    .join('\n')
    .trim();
}

export function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function safeColor(c, fallback = '#6b4984') {
  if (typeof c !== 'string') return fallback;
  const s = c.trim();
  return HEX_COLOR_RE.test(s) ? s : fallback;
}

export function safeHttpsUrl(raw) {
  if (typeof raw !== 'string') return '';
  const s = raw.trim();
  if (!s) return '';
  try {
    const u = new URL(s);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : '';
  } catch {
    return '';
  }
}

export function fmtSleepHM(mins) {
  const n = Number(mins);
  if (mins == null || mins === '' || !Number.isFinite(n) || n < 0) return '-';
  const total = Math.round(n);
  const h = Math.floor(total / 60);
  const m = total % 60;
  return h > 0 ? `${h}h ${String(m).padStart(2, '0')}m` : `${m}m`;
}

export function fmtAmt(n, unit = '') {
  const v = Number(n);
  if (n == null || n === '' || !Number.isFinite(v)) return unit ? `0 ${unit}` : '0';
  const rounded = Math.round(v * 100) / 100;
  const str = String(Object.is(rounded, -0) ? 0 : rounded);
  return unit ? `${str} ${unit}` : str;
}

export function fmtDurationMin(mins) {
  const n = Number(mins);
  if (mins == null || mins === '' || !Number.isFinite(n) || n < 0) return '-';
  const total = Math.round(n);
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h <= 0) return `${m}m`;
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
}

export function fmtAgo(msOrIso, nowMs = Date.now()) {
  const ms = parseIstMs(msOrIso);
  if (!Number.isFinite(ms)) return '-';
  const diffSec = Math.floor((nowMs - ms) / 1000);
  if (diffSec < 60) return 'just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return `${Math.floor(diffHr / 24)}d ago`;
}

export function fmtUntil(msOrIso, nowMs = Date.now()) {
  const ms = parseIstMs(msOrIso);
  if (!Number.isFinite(ms)) return '-';
  const diffSec = Math.ceil((ms - nowMs) / 1000);
  if (diffSec <= 0) return 'due now';
  const diffMin = Math.ceil(diffSec / 60);
  if (diffMin < 60) return `in ${diffMin}m`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `in ${diffHr}h`;
  return `in ${Math.floor(diffHr / 24)}d`;
}
