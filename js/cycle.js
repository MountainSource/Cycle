// Cycle — prediction engine and date helpers.
// All dates are handled as 'YYYY-MM-DD' strings and calculated in UTC so that
// daylight-saving changes can never shift a day.

const DAY = 86400000;

export const DEFAULTS = {
  cycleLength: 28,   // used until there is enough history
  periodLength: 5,
  lutealLength: 14,  // ovulation is estimated by counting back from the next period
  priorSD: 3.5,      // assumed cycle-to-cycle variation (days) before there is data
};

// ---------- Date helpers ----------

export function toUTC(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

export function fromUTC(ms) {
  const d = new Date(ms);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
}

export function todayISO() {
  const n = new Date();
  return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`;
}

export function addDays(iso, n) {
  return fromUTC(toUTC(iso) + n * DAY);
}

export function diffDays(a, b) {
  // a - b, in whole days
  return Math.round((toUTC(a) - toUTC(b)) / DAY);
}

const fmtCache = {};
export function fmt(iso, opts) {
  const key = JSON.stringify(opts);
  fmtCache[key] ||= new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', ...opts });
  return fmtCache[key].format(new Date(toUTC(iso)));
}
export const fmtShort = (iso) => fmt(iso, { day: 'numeric', month: 'short' });
export const fmtLong = (iso) => fmt(iso, { weekday: 'long', day: 'numeric', month: 'long' });
export const fmtDayShort = (iso) => fmt(iso, { weekday: 'short', day: 'numeric', month: 'short' });

export function fmtRange(a, b) {
  if (a === b) return fmtDayShort(a);
  const sameMonth = a.slice(0, 7) === b.slice(0, 7);
  if (sameMonth) return `${fmt(a, { day: 'numeric' })}–${fmtShort(b)}`;
  return `${fmtShort(a)} – ${fmtShort(b)}`;
}

// ---------- Statistics ----------

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const mean = (xs) => xs.reduce((s, x) => s + x, 0) / xs.length;
const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

export function sortPeriods(periods) {
  return [...periods].sort((a, b) => (a.start < b.start ? -1 : 1));
}

/**
 * Work out every cycle (start to next start) and whether it is used for predictions.
 * Outliers are excluded in two passes:
 *  1. anything outside 15–90 days is implausible as a single cycle (usually a missed log);
 *  2. among the rest, anything far from the median (robust MAD test, minimum ±8 days).
 */
export function analyseCycles(periods) {
  const ps = sortPeriods(periods);
  const cycles = [];
  for (let i = 0; i < ps.length - 1; i++) {
    cycles.push({ start: ps[i].start, length: diffDays(ps[i + 1].start, ps[i].start), used: true, reason: '' });
  }
  for (const c of cycles) {
    if (c.length < 15 || c.length > 90) { c.used = false; c.reason = 'outside a plausible range'; }
  }
  const plausible = cycles.filter((c) => c.used).slice(-12);
  if (plausible.length >= 3) {
    const med = median(plausible.map((c) => c.length));
    const mad = median(plausible.map((c) => Math.abs(c.length - med)));
    const limit = Math.max(8, 3 * 1.4826 * mad);
    for (const c of plausible) {
      if (Math.abs(c.length - med) > limit) { c.used = false; c.reason = 'unusually far from the typical length'; }
    }
  }
  return cycles;
}

/** Summary statistics that drive every prediction. */
export function computeStats(periods) {
  const cycles = analyseCycles(periods);
  const used = cycles.filter((c) => c.used).slice(-6).map((c) => c.length);
  const n = used.length;

  // Blend with a 28-day prior while there is little data; pure average from 3 cycles on.
  const priorW = Math.max(0, 3 - n);
  const sum = used.reduce((s, x) => s + x, 0);
  const cycleMean = (sum + DEFAULTS.cycleLength * priorW) / (n + priorW);

  // Variation: sample SD blended with a prior SD while there is little data.
  let sd = 0;
  if (n >= 2) {
    const m = mean(used);
    sd = Math.sqrt(used.reduce((s, x) => s + (x - m) ** 2, 0) / (n - 1));
  }
  const df = Math.max(n - 1, 0);
  const priorW2 = Math.max(0, 4 - n);
  const sdEff = df + priorW2 > 0
    ? Math.sqrt((df * sd ** 2 + priorW2 * DEFAULTS.priorSD ** 2) / (df + priorW2))
    : DEFAULTS.priorSD;
  // ~80% interval either side of the central estimate
  // Never narrower than ±2 days until there are six cycles to justify it.
  const halfRange = clamp(Math.round(1.28 * sdEff), n >= 6 ? 1 : 2, 7);

  // Period length: completed periods with a logged (not estimated) end.
  const lens = sortPeriods(periods)
    .filter((p) => p.end && !p.endEstimated)
    .map((p) => diffDays(p.end, p.start) + 1)
    .filter((l) => l >= 1 && l <= 14)
    .slice(-6);
  const periodLength = lens.length ? Math.round(mean(lens)) : DEFAULTS.periodLength;

  return {
    cycleLength: Math.round(cycleMean),
    cycleMeanExact: cycleMean,
    variation: n >= 2 ? sd : null,
    halfRange,
    periodLength,
    cyclesUsed: n,
    cyclesTotal: cycles.length,
    periodsLogged: lens.length,
    confidence: n >= 6 ? 'good' : n >= 3 ? 'building' : 'early',
    cycles,
  };
}

export function ovulationDay(stats) {
  // Cycle day of estimated ovulation (1-indexed), never inside the typical bleed.
  return Math.max(stats.cycleLength - DEFAULTS.lutealLength, stats.periodLength + 2);
}

/** Predicted future periods (and fertile windows) from the most recent start. */
export function predict(periods, stats, today, count = 4) {
  const ps = sortPeriods(periods);
  if (!ps.length) return [];
  const last = ps[ps.length - 1];
  const ovDay = ovulationDay(stats);
  const out = [];
  for (let k = 0; out.length < count && k < count + 6; k++) {
    const cycleStart = addDays(last.start, k * stats.cycleLength);
    const half = clamp(Math.round(stats.halfRange * Math.sqrt(Math.max(k, 1))), 1, 10);
    const next = k + 1;
    const center = addDays(last.start, next * stats.cycleLength);
    const nextHalf = clamp(Math.round(stats.halfRange * Math.sqrt(next)), 1, 10);
    const ovCenter = addDays(cycleStart, ovDay - 1);
    out.push({
      index: next,
      // the period that ends this cycle
      center,
      rangeStart: addDays(center, -nextHalf),
      rangeEnd: addDays(center, nextHalf),
      periodLength: stats.periodLength,
      // ovulation and fertile window within this cycle (k = 0 is the current cycle)
      ovulation: ovCenter,
      ovulationStart: addDays(ovCenter, k === 0 ? -Math.min(half, 3) : -half),
      ovulationEnd: addDays(ovCenter, k === 0 ? Math.min(half, 3) : half),
      fertileStart: addDays(ovCenter, -5),
      fertileEnd: addDays(ovCenter, 1),
    });
  }
  return out;
}

/**
 * Where the User is today.
 * Returns null when nothing is logged yet.
 */
export function currentState(periods, stats, today) {
  const ps = sortPeriods(periods).filter((p) => p.start <= today);
  if (!ps.length) return null;
  const last = ps[ps.length - 1];
  const cycleDay = diffDays(today, last.start) + 1;
  const ovDay = ovulationDay(stats);

  const openPeriod = !last.end;
  const staleOpen = openPeriod && cycleDay > 10;
  let inPeriod;
  if (openPeriod) inPeriod = !staleOpen;
  else inPeriod = today <= last.end;

  let phase;
  if (inPeriod) phase = 'menstrual';
  else if (cycleDay < ovDay - 1) phase = 'follicular';
  else if (cycleDay <= ovDay + 1) phase = 'ovulatory';
  else phase = 'luteal';

  const expected = addDays(last.start, stats.cycleLength);
  const rangeStart = addDays(expected, -stats.halfRange);
  const rangeEnd = addDays(expected, stats.halfRange);
  let timing = 'upcoming';
  if (inPeriod) timing = 'period';
  else if (today > rangeEnd) timing = 'late';
  else if (today >= rangeStart) timing = 'due';

  const fertileStart = addDays(last.start, ovDay - 6);
  const fertileEnd = addDays(last.start, ovDay);

  return {
    lastStart: last.start,
    lastEnd: last.end,
    cycleDay,
    periodDay: inPeriod ? cycleDay : null,
    openPeriod,
    staleOpen,
    phase,
    ovDay,
    ovulation: addDays(last.start, ovDay - 1),
    fertileStart,
    fertileEnd,
    inFertile: today >= fertileStart && today <= fertileEnd,
    expected,
    rangeStart,
    rangeEnd,
    timing,
    daysToRangeStart: diffDays(rangeStart, today),
    daysToRangeEnd: diffDays(rangeEnd, today),
    daysLate: diffDays(today, rangeEnd),
  };
}

/** Phase for an arbitrary past date, using the actual length of that cycle when known. */
export function phaseOnDate(periods, stats, date) {
  const ps = sortPeriods(periods);
  let idx = -1;
  for (let i = 0; i < ps.length; i++) if (ps[i].start <= date) idx = i;
  if (idx < 0) return null;
  const p = ps[idx];
  const next = ps[idx + 1];
  const len = next ? diffDays(next.start, p.start) : stats.cycleLength;
  if (next && (len < 15 || len > 90)) return null; // a gap in logging; don't guess
  const cd = diffDays(date, p.start) + 1;
  const end = p.end || addDays(p.start, stats.periodLength - 1);
  if (date <= end) return 'menstrual';
  const ovDay = Math.max(len - DEFAULTS.lutealLength, stats.periodLength + 2);
  if (cd < ovDay - 1) return 'follicular';
  if (cd <= ovDay + 1) return 'ovulatory';
  return 'luteal';
}

// ---------- Mutations (pure: return a new periods array or throw) ----------

export class LogError extends Error {}

const newId = () => (crypto.randomUUID ? crypto.randomUUID() : String(Date.now() + Math.random()));

export function findPeriodContaining(periods, date, stats) {
  return periods.find((p) => {
    const end = p.end || addDays(p.start, Math.max(stats.periodLength, 10) - 1);
    return date >= p.start && date <= end;
  });
}

export function addStart(periods, date, stats, today) {
  if (date > today) throw new LogError("You can't log a start in the future.");
  let ps = sortPeriods(periods).map((p) => ({ ...p }));

  // Already inside a logged period (using the logged end, or allowing 10 days for an open one)
  const inside = ps.find((p) => date >= p.start && date <= (p.end || p.start));
  if (inside) {
    if (inside.start === date) throw new LogError('A period already starts on that day.');
    throw new LogError('That day is already inside a logged period.');
  }

  // A start logged up to 10 days before an existing start is treated as a correction.
  const soonAfter = ps.find((p) => p.start > date && diffDays(p.start, date) <= 10);
  if (soonAfter) {
    const prevOfThat = ps.filter((p) => p.start < date).pop();
    if (prevOfThat && prevOfThat.end && prevOfThat.end >= date) throw new LogError('That would overlap an earlier period.');
    soonAfter.start = date;
    return { periods: closeOpenBefore(sortPeriods(ps), stats), message: `Moved that period's start to ${fmtShort(date)}.` };
  }

  // An open period within the last 10 days: almost certainly not a new period.
  const prev = ps.filter((p) => p.start < date).pop();
  if (prev && !prev.end && diffDays(date, prev.start) < 10) {
    throw new LogError(`A period started on ${fmtShort(prev.start)} and hasn't been marked as ended. Log its end first if that's right.`);
  }

  const next = ps.find((p) => p.start > date);
  const period = { id: newId(), start: date, end: null };
  if (next) {
    // Inserting into history: give it an estimated end the User can correct.
    period.end = addDays(date, Math.min(stats.periodLength, diffDays(next.start, date) - 1) - 1);
    period.endEstimated = true;
  }
  ps.push(period);
  return { periods: closeOpenBefore(sortPeriods(ps), stats), message: `Period start logged for ${fmtDayShort(date)}.` };
}

// Any period with no end that has a later period after it gets an estimated end.
function closeOpenBefore(ps, stats) {
  for (let i = 0; i < ps.length - 1; i++) {
    if (!ps[i].end) {
      const gap = diffDays(ps[i + 1].start, ps[i].start);
      ps[i].end = addDays(ps[i].start, Math.max(1, Math.min(stats.periodLength, gap - 1)) - 1);
      ps[i].endEstimated = true;
    }
  }
  return ps;
}

export function setEnd(periods, date, today) {
  if (date > today) throw new LogError("You can't log an end in the future.");
  const ps = sortPeriods(periods).map((p) => ({ ...p }));
  const owner = ps.filter((p) => p.start <= date).pop();
  if (!owner) throw new LogError('Log the day this period started first.');
  const len = diffDays(date, owner.start) + 1;
  if (len > 14) throw new LogError(`That's ${len} days after the last logged start (${fmtShort(owner.start)}). If a new period began, log its start instead.`);
  owner.end = date;
  owner.endEstimated = false;
  return { periods: ps, message: `Period end logged for ${fmtDayShort(date)} (${len} day${len === 1 ? '' : 's'}).` };
}

export function removePeriod(periods, id) {
  return periods.filter((p) => p.id !== id);
}
