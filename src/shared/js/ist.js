// Canonical IST (UTC+05:30) date and time utilities.
// Zero dependencies; avoids browser-local Date methods everywhere.

export const IST_OFFSET_MIN = 330;
export const IST_OFFSET_MS = IST_OFFSET_MIN * 60000;
export const WEEKDAYS = Object.freeze(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']);

const YMD_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const STRICT_ISO_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})$/;
const NAIVE_ISO_RE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d+))?)?$/;
const HHMM_RE = /^(\d{1,2}):(\d{2})(?::\d{2})?$/;

export function pad2(n) {
  return String(Math.trunc(Number(n) || 0)).padStart(2, '0');
}

function validUtcDateMs(y, mo, d, h = 0, mi = 0, se = 0, ms = 0) {
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || h < 0 || h > 23 || mi < 0 || mi > 59 || se < 0 || se > 59) {
    return NaN;
  }
  const utc = Date.UTC(y, mo - 1, d, h, mi, se, ms);
  const chk = new Date(utc);
  if (chk.getUTCFullYear() !== y || chk.getUTCMonth() !== mo - 1 || chk.getUTCDate() !== d) {
    return NaN;
  }
  return utc;
}

export function istParts(ms = Date.now()) {
  const num = Number(ms);
  const d = new Date((Number.isFinite(num) ? num : Date.now()) + IST_OFFSET_MS);
  const year = d.getUTCFullYear();
  const month = d.getUTCMonth();
  const day = d.getUTCDate();
  const hours = d.getUTCHours();
  const minutes = d.getUTCMinutes();
  const seconds = d.getUTCSeconds();
  const weekdayMon0 = (d.getUTCDay() + 6) % 7;
  return {
    year,
    month,
    day,
    hours,
    minutes,
    seconds,
    weekdayMon0,
    ymd: `${year}-${pad2(month + 1)}-${pad2(day)}`,
    hhmm: `${pad2(hours)}:${pad2(minutes)}`,
  };
}

export function istMidnightUtcMs(ymd) {
  if (typeof ymd !== 'string') return NaN;
  const m = YMD_RE.exec(ymd.trim());
  if (!m) return NaN;
  const utc = validUtcDateMs(+m[1], +m[2], +m[3]);
  return Number.isFinite(utc) ? utc - IST_OFFSET_MS : NaN;
}

export function addDaysYmd(ymd, delta) {
  if (typeof ymd !== 'string') return '';
  const m = YMD_RE.exec(ymd.trim());
  if (!m) return '';
  const base = validUtcDateMs(+m[1], +m[2], +m[3]);
  if (!Number.isFinite(base)) return '';
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3] + Math.trunc(Number(delta) || 0)));
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
}

export function istTodayYmd(offsetDays = 0, nowMs = Date.now()) {
  const base = istParts(nowMs).ymd;
  return offsetDays ? addDaysYmd(base, offsetDays) : base;
}

export function istDayRangeUtcIso(startYmd, endYmd = startYmd) {
  const startMs = istMidnightUtcMs(startYmd);
  const endNext = addDaysYmd(endYmd, 1);
  const endMs = istMidnightUtcMs(endNext);
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs)) {
    return { startIso: '', endIso: '' };
  }
  return {
    startIso: new Date(startMs).toISOString(),
    endIso: new Date(endMs).toISOString(),
  };
}

export function parseStrictIsoMs(raw) {
  if (typeof raw !== 'string') return NaN;
  const s = raw.trim();
  if (!STRICT_ISO_RE.test(s)) return NaN;
  const ms = Date.parse(s);
  return Number.isFinite(ms) ? ms : NaN;
}

export function parseIstMs(raw) {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : NaN;
  if (typeof raw !== 'string') return NaN;
  const s = raw.trim();
  if (!s) return NaN;
  if (STRICT_ISO_RE.test(s)) {
    const ms = Date.parse(s);
    return Number.isFinite(ms) ? ms : NaN;
  }
  const nm = NAIVE_ISO_RE.exec(s);
  if (nm) {
    const frac = nm[7] ? Math.round(Number(`0.${nm[7]}`) * 1000) : 0;
    const utc = validUtcDateMs(+nm[1], +nm[2], +nm[3], +nm[4], +nm[5], nm[6] ? +nm[6] : 0, frac);
    return Number.isFinite(utc) ? utc - IST_OFFSET_MS : NaN;
  }
  return istMidnightUtcMs(s);
}

export function parseTakenAtIst(raw) {
  const ms = parseIstMs(raw);
  if (!Number.isFinite(ms)) return null;
  const p = istParts(ms);
  return {
    ymd: p.ymd,
    hhmm: p.hhmm,
    ms,
    hourFloat: p.hours + p.minutes / 60 + p.seconds / 3600,
  };
}

export function getMondayWeek(ymd) {
  const ms = istMidnightUtcMs(ymd);
  if (!Number.isFinite(ms)) return [];
  const dow = istParts(ms).weekdayMon0;
  const mon = addDaysYmd(ymd, -dow);
  return Array.from({ length: 7 }, (_, i) => addDaysYmd(mon, i));
}

export function toYmd(ms = Date.now()) {
  return istParts(ms).ymd;
}

export function toDmy(ymdOrMs) {
  if (ymdOrMs == null || ymdOrMs === '') return '-';
  if (typeof ymdOrMs === 'string') {
    const m = YMD_RE.exec(ymdOrMs.trim());
    if (m && Number.isFinite(istMidnightUtcMs(ymdOrMs.trim()))) {
      return `${m[3]}-${m[2]}-${m[1]}`;
    }
  }
  const ms = parseIstMs(ymdOrMs);
  if (!Number.isFinite(ms)) return '-';
  const p = istParts(ms);
  return `${pad2(p.day)}-${pad2(p.month + 1)}-${p.year}`;
}

export function formatTime12HM(h, m) {
  const hr = Math.trunc(Number(h));
  const mi = Math.trunc(Number(m));
  if (!Number.isFinite(hr) || !Number.isFinite(mi) || hr < 0 || hr > 23 || mi < 0 || mi > 59) return '';
  const suffix = hr >= 12 ? 'PM' : 'AM';
  const h12 = hr % 12 === 0 ? 12 : hr % 12;
  return `${h12}:${pad2(mi)} ${suffix}`;
}

export function formatTime12(val) {
  if (val == null || val === '') return '';
  if (typeof val === 'string') {
    const m = HHMM_RE.exec(val.trim());
    if (m) return formatTime12HM(+m[1], +m[2]);
  }
  const ms = parseIstMs(val);
  if (!Number.isFinite(ms)) return '';
  const p = istParts(ms);
  return formatTime12HM(p.hours, p.minutes);
}

export function toDmyTime(isoOrMs) {
  const ms = parseIstMs(isoOrMs);
  if (!Number.isFinite(ms)) return '-';
  const p = istParts(ms);
  return `${pad2(p.day)}-${pad2(p.month + 1)}-${p.year} · ${formatTime12HM(p.hours, p.minutes)}`;
}

export function istNowHHMM(nowMs = Date.now()) {
  return istParts(nowMs).hhmm;
}

export function parseHHMMToMin(hhmm) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || '').trim());
  if (!m) return null;
  const h = +m[1];
  const mi = +m[2];
  if (h < 0 || h > 23 || mi < 0 || mi > 59) return null;
  return h * 60 + mi;
}

export function currentIstHour(nowMs = Date.now()) {
  const p = istParts(nowMs);
  return p.hours + p.minutes / 60 + p.seconds / 3600;
}
