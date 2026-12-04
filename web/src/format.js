export const fmt = (n, digits = 0) => (n == null || Number.isNaN(n) ? '–' : Number(n).toLocaleString('en-US', { maximumFractionDigits: digits, minimumFractionDigits: digits }));

const dateTime = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'UTC' });
const dateOnly = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
const timeOnly = new Intl.DateTimeFormat('en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false, timeZone: 'UTC' });

export const fmtDateTime = (iso) => (iso ? dateTime.format(new Date(iso)) : '–');
export const fmtDate = (iso) => (iso ? dateOnly.format(new Date(iso)) : '–');
export const fmtTime = (iso) => (iso ? timeOnly.format(new Date(iso)) : '–');
export const fmtDuration = (seconds) => {
  if (seconds == null) return '–';
  const m = Math.round(seconds / 60);
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`;
};

export const RULE_LABEL = { speeding: 'Speeding', idling: 'Long idling', harsh_braking: 'Harsh braking' };
export const RULE_TONE = { speeding: 'stop', idling: 'call', harsh_braking: 'stop' };
export const STATUS_TONE = { driving: 'run', idling: 'call', parked: 'standby' };
export const STATUS_LABEL = { driving: 'Driving', idling: 'Idling', parked: 'Parked' };

export function alertValue(a) {
  if (a.rule_key === 'speeding') return `${fmt(a.value)} km/h`;
  if (a.rule_key === 'idling') return `${fmt(a.value / 60, 1)} min idle`;
  return `${fmt(a.value)} harsh brakes`;
}
