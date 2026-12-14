// Reine Rechenfunktionen für Schichten (ohne Firebase, daher testbar)
export const toMs = (t) => {
  if (!t) return 0;
  if (typeof t.toMillis === 'function') return t.toMillis();
  if (t instanceof Date) return t.getTime();
  if (typeof t === 'number') return t;
  if (t.seconds != null) return t.seconds * 1000;
  return 0;
};
export const breakMs = (shift, now = Date.now()) =>
  (shift.breaks || []).reduce((a, b) => a + Math.max(0, (b.end ? toMs(b.end) : now) - toMs(b.start)), 0);
export const workMs = (shift, now = Date.now()) =>
  Math.max(0, (shift.endedAt ? toMs(shift.endedAt) : now) - toMs(shift.startedAt) - breakMs(shift, now));

const pad = (n) => String(n).padStart(2, '0');
export const clock = (ms) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${pad(Math.floor(s / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
};
export const dur = (ms) => {
  const m = Math.max(0, Math.round(ms / 60000));
  return m >= 60 ? `${Math.floor(m / 60)} h ${pad(m % 60)} min` : `${m} min`;
};
export const hm = (t) =>
  t ? new Date(toMs(t)).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }) : '–';
export const dmy = (t) => (t ? new Date(toMs(t)).toLocaleDateString('de-DE') : '–');

export function shiftStats(shifts, now = Date.now()) {
  const list = Array.isArray(shifts) ? shifts : [shifts];
  let delivered = 0, failed = 0, incidents = 0, work = 0, pause = 0, km = 0;
  for (const s of list) {
    for (const e of s.events || []) {
      if (e.type === 'zugestellt') delivered++;
      else if (e.type === 'fehlgeschlagen') failed++;
      else if (e.type === 'vorfall') incidents++;
    }
    work += workMs(s, now);
    pause += breakMs(s, now);
    if (s.mode === 'fahrzeug' && s.kmEnd != null && s.kmStart != null) km += Math.max(0, s.kmEnd - s.kmStart);
  }
  const total = delivered + failed;
  return {
    delivered, failed, incidents, work, pause, km,
    quote: total ? Math.round((delivered / total) * 100) : null,
    avgMs: delivered ? work / delivered : null,
  };
}
