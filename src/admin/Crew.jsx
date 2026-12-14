import { useEffect, useState } from 'react';
import { useNow } from '../shared/hooks.js';
import { setIncidentStatus, watchIncidents, watchOpenShifts, watchRecentShifts } from '../shared/shifts.js';
import { breakMs, clock, dmy, dur, hm, shiftStats, toMs, workMs } from '../shared/shiftmath.js';
import { fmtDate, loadLogoDataUrl } from '../shared/shipments.js';
import { pdfBlob, saveBlob, shiftReportPdf } from '../shared/pdf.js';

export default function Crew() {
  const now = useNow(1000);
  const [open, setOpen] = useState([]);
  const [recent, setRecent] = useState([]);
  const [incidents, setIncidents] = useState([]);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState('');

  useEffect(() => {
    const fail = (e) => setErr('Daten konnten nicht geladen werden: ' + (e.code || e.message));
    const u = [watchOpenShifts(setOpen, fail), watchRecentShifts(setRecent, fail), watchIncidents(setIncidents, fail)];
    return () => u.forEach((f) => f());
  }, []);

  const report = async (s) => {
    setBusy(s.id); setErr('');
    try { saveBlob(pdfBlob(await shiftReportPdf(s, await loadLogoDataUrl())), `Schichtbericht-${s.day}-${s.name}.pdf`); }
    catch (e) { setErr('PDF konnte nicht erzeugt werden: ' + (e.message || e.code)); }
    setBusy('');
  };
  const toggle = (i) => setIncidentStatus(i.id, i.status === 'offen' ? 'erledigt' : 'offen').catch((e) => setErr('Status konnte nicht geändert werden: ' + (e.code || e.message)));
  const openInc = incidents.filter((i) => i.status === 'offen').length;

  return (
    <>
      <h1>Zusteller</h1>
      {err && <div className="alert">{err}</div>}
      <h3>Im Dienst ({open.length})</h3>
      <div className="grid stats">
        {!open.length && <div className="card muted">Aktuell ist niemand im Dienst.</div>}
        {open.map((s) => {
          const st = shiftStats(s, now);
          const last = s.breaks?.[s.breaks.length - 1];
          return (
            <div className="card" key={s.id}>
              <b>{s.name}</b>{' '}
              <span className={`badge ${s.status === 'pause' ? 'Unterwegs' : 'Zugestellt'}`}>{s.status === 'pause' ? 'Pause' : 'Aktiv'}</span>
              <div className="muted" style={{ marginTop: 6 }}>{s.mode === 'fahrzeug' ? `🚚 ${s.vehicle}` : '🚶 Zu Fuß'} · seit {hm(s.startedAt)}</div>
              <div style={{ fontSize: 26, fontWeight: 700, margin: '6px 0' }}>{s.status === 'pause' ? `⏸ ${clock(now - toMs(last?.start))}` : clock(workMs(s, now))}</div>
              <div className="muted">Pausen {dur(breakMs(s, now))} · {st.delivered} zugestellt · {st.failed} fehlgeschlagen</div>
            </div>
          );
        })}
      </div>

      <div className="card" style={{ marginBottom: 20 }}>
        <h3>Vorfälle ({openInc} offen)</h3>
        {!incidents.length && <p className="muted">Keine Meldungen.</p>}
        {incidents.length > 0 && (
          <table>
            <thead><tr><th>Zeit</th><th>Zusteller</th><th>Art</th><th>Sendung</th><th>Notiz</th><th>Status</th></tr></thead>
            <tbody>
              {incidents.map((i) => (
                <tr key={i.id}>
                  <td>{fmtDate(i.at)}</td><td>{i.name}</td><td>{i.type}</td><td>{i.number || '–'}</td><td>{i.note || '–'}</td>
                  <td><button className="btn" onClick={() => toggle(i)}>{i.status === 'offen' ? 'Offen – erledigen' : 'Erledigt – öffnen'}</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div className="card">
        <h3>Letzte Schichten</h3>
        {!recent.length && <p className="muted">Noch keine Schichten.</p>}
        {recent.length > 0 && (
          <table>
            <thead><tr><th>Datum</th><th>Zusteller</th><th>Zeit</th><th>Arbeitszeit</th><th>Fahrzeug / km</th><th>Zugestellt</th><th /></tr></thead>
            <tbody>
              {recent.map((s) => {
                const st = shiftStats(s, now);
                return (
                  <tr key={s.id}>
                    <td>{dmy(s.startedAt)}</td><td>{s.name}</td><td>{hm(s.startedAt)}–{s.endedAt ? hm(s.endedAt) : 'läuft'}</td>
                    <td>{dur(workMs(s, now))}</td>
                    <td>{s.mode === 'fahrzeug' ? `${s.vehicle}${s.kmEnd != null ? ` · ${s.kmEnd - s.kmStart} km` : ''}` : 'Zu Fuß'}</td>
                    <td>{st.delivered} / {st.failed}</td>
                    <td><button className="btn" disabled={busy === s.id} onClick={() => report(s)}>Bericht (PDF)</button></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}
