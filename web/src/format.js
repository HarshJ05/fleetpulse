export const fmt = (n, digits = 0) => (n == null || Number.isNaN(n) ? '–' : Number(n).toLocaleString('en-US', { maximumFractionDigits: digits, minimumFractionDigits: digits }));

// The fleet drove in Ann Arbor, Michigan, so times are shown in local time there
export const TZ = 'America/Detroit';
export const TZ_LABEL = 'Ann Arbor time';

const dateTime = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: TZ });
// Daily totals are calendar days ("2017-11-01"), so they are formatted as-is, without a time-zone shift
const dateOnly = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
const timeOnly = new Intl.DateTimeFormat('en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false, timeZone: TZ });

export const fmtDateTime = (iso) => (iso ? dateTime.format(new Date(iso)) : '–');
export const fmtDate = (iso) => (iso ? dateOnly.format(new Date(iso)) : '–');
export const fmtTime = (iso) => (iso ? timeOnly.format(new Date(iso)) : '–');
export const fmtDuration = (seconds) => {
  if (seconds == null) return '–';
  const m = Math.round(seconds / 60);
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`;
};

export const RULE_LABEL = { speeding: 'Speeding', idling: 'Long idling', harsh_braking: 'Harsh braking' };
// Red means "broke a rule" for every rule; amber is kept for vehicles idling right now
export const RULE_TONE = { speeding: 'stop', idling: 'stop', harsh_braking: 'stop' };

// How each rule reads, matching how the server compares (speeding and idling: over; harsh braking: at least)
export function ruleText(key, threshold) {
  if (key === 'speeding') return `over ${fmt(threshold)} km/h`;
  if (key === 'idling') return `over ${fmt(threshold / 60, threshold % 60 ? 1 : 0)} min idle in one trip`;
  return `${fmt(threshold)} or more harsh brakes in one trip`;
}
export const STATUS_TONE = { driving: 'run', idling: 'call', parked: 'standby' };
export const STATUS_LABEL = { driving: 'Driving', idling: 'Idling', parked: 'Parked' };

export function alertValue(a) {
  if (a.rule_key === 'speeding') return `${fmt(a.value)} km/h`;
  if (a.rule_key === 'idling') return `${fmt(a.value / 60, 1)} min idle`;
  return `${fmt(a.value)} harsh brakes`;
}
