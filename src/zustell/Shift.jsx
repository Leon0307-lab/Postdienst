import { useState } from 'react';
import { logout } from '../shared/auth.jsx';
import { useNow } from '../shared/hooks.js';
import { endBreak, endShift, startBreak, startShift } from '../shared/shifts.js';
import { breakMs, clock, dur, hm, shiftStats, toMs, workMs } from '../shared/shiftmath.js';
import { loadLogoDataUrl } from '../shared/shipments.js';
import { pdfBlob, saveBlob, shiftReportPdf } from '../shared/pdf.js';

const load = () => { try { return JSON.parse(localStorage.getItem('pd_shift_prefs')) || {}; } catch { return {}; } };

export default function ShiftTab({ actor, shift, today }) {
  if (shift === undefined) return <p className="muted center">Lade…</p>;
  return (
    <>
      {shift ? <Running shift={shift} /> : <Start actor={actor} />}
      <Finished today={today} />
      <button className="btn big" onClick={logout}>Abmelden</button>
    </>
  );
}

function Start({ actor }) {
  const prefs = load();
  const [mode, setMode] = useState(prefs.mode || 'fahrzeug');
  const [vehicle, setVehicle] = useState(prefs.vehicle || '');
  const [km, setKm] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const go = async () => {
    setErr('');
    if (mode === 'fahrzeug') {
      if (!vehicle.trim()) return setErr('Bitte Fahrzeug oder Kennzeichen eingeben.');
      if (km === '' || !(Number(km) >= 0)) return setErr('Bitte den Kilometerstand eingeben.');
    }
    setBusy(true);
    try {
      localStorage.setItem('pd_shift_prefs', JSON.stringify({ mode, vehicle: vehicle.trim() }));
      await startShift(actor, { mode, vehicle: vehicle.trim(), kmStart: km });
    } catch (e) {
      setErr(navigator.onLine ? 'Schicht konnte nicht gestartet werden: ' + (e.code || e.message) : 'Keine Internetverbindung.');
    }
    setBusy(false);
  };

  return (
    <div className="card sec">
      <h2>Schicht starten</h2>
      <p className="muted">Wie bist du heute unterwegs?</p>
      <div className="tiles">
        <button className={`tile ${mode === 'fahrzeug' ? 'on' : ''}`} onClick={() => setMode('fahrzeug')}><span>🚚</span>Mit Fahrzeug</button>
        <button className={`tile ${mode === 'fuss' ? 'on' : ''}`} onClick={() => setMode('fuss')}><span>🚶</span>Zu Fuß</button>
      </div>
      {mode === 'fahrzeug' && (
        <>
          <label>Fahrzeug / Kennzeichen</label>
          <input value={vehicle} onChange={(e) => setVehicle(e.target.value)} placeholder="z. B. BI-AB 123" autoCapitalize="characters" />
          <label>Kilometerstand bei Schichtbeginn</label>
          <input type="number" inputMode="numeric" min="0" value={km} onChange={(e) => setKm(e.target.value)} />
        </>
      )}
      {err && <div className="alert">{err}</div>}
      <button className="btn ok big" disabled={busy} onClick={go}>{busy ? 'Starte…' : 'Schicht starten'}</button>
    </div>
  );
}

function Running({ shift }) {
  const now = useNow(1000);
  const [ending, setEnding] = useState(false);
  const [km, setKm] = useState('');
  const [note, setNote] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const onBreak = shift.status === 'pause';
  const last = shift.breaks?.[shift.breaks.length - 1];
  const st = shiftStats(shift, now);

  const run = async (fn) => {
    setBusy(true); setErr('');
    try { await fn(); } catch (e) { setErr(navigator.onLine ? 'Fehler: ' + (e.code || e.message) : 'Keine Internetverbindung.'); }
    setBusy(false);
  };
  const finish = () => {
    if (shift.mode === 'fahrzeug') {
      if (km === '' || !(Number(km) >= 0)) return setErr('Bitte den Kilometerstand am Schichtende eingeben.');
      if (Number(km) < shift.kmStart) return setErr(`Der Kilometerstand darf nicht kleiner als bei Schichtbeginn sein (${shift.kmStart}).`);
    }
    run(() => endShift(shift, { kmEnd: km, note }));
  };

  return (
    <>
      <div className="card sec">
        <div className="center muted">{onBreak ? 'Pause läuft seit ' + hm(last?.start) : 'Arbeitszeit seit ' + hm(shift.startedAt)}</div>
        <div className={`bigclock ${onBreak ? 'pause' : ''}`}>{onBreak ? clock(now - toMs(last?.start)) : clock(workMs(shift, now))}</div>
        <div className="center muted">Pausen gesamt: {dur(breakMs(shift, now))}{shift.mode === 'fahrzeug' ? ` · Start-km ${shift.kmStart}` : ''}</div>
        {onBreak
          ? <button className="btn ok big" disabled={busy} onClick={() => run(() => endBreak(shift))}>▶ Pause beenden</button>
          : <button className="btn warn big" disabled={busy} onClick={() => run(() => startBreak(shift))}>⏸ Pause starten</button>}
      </div>
      <div className="tiles" style={{ marginBottom: 14 }}>
        <div className="card stat ok"><b>{st.delivered}</b><small>zugestellt</small></div>
        <div className="card stat bad"><b>{st.failed}</b><small>fehlgeschlagen</small></div>
      </div>
      {err && <div className="alert">{err}</div>}
      {!ending ? (
        <button className="btn bad big" disabled={onBreak} onClick={() => setEnding(true)}>⏹ Schicht beenden</button>
      ) : (
        <div className="card sec">
          <h3>Schicht beenden</h3>
          {shift.mode === 'fahrzeug' && (
            <>
              <label>Kilometerstand am Schichtende (Start: {shift.kmStart})</label>
              <input type="number" inputMode="numeric" min={shift.kmStart} value={km} onChange={(e) => setKm(e.target.value)} />
            </>
          )}
          <label>Notiz (optional)</label>
          <textarea rows="2" value={note} onChange={(e) => setNote(e.target.value)} />
          <button className="btn bad big" disabled={busy} onClick={finish}>Ja, Schicht jetzt beenden</button>
          <button className="btn big" disabled={busy} onClick={() => setEnding(false)}>Abbrechen</button>
        </div>
      )}
      {onBreak && <p className="muted center">Zum Beenden der Schicht zuerst die Pause beenden.</p>}
    </>
  );
}

function Finished({ today }) {
  const done = today.filter((s) => s.status === 'beendet');
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  if (!done.length) return null;
  const report = async (s) => {
    setBusy(s.id); setErr('');
    try {
      const logo = await loadLogoDataUrl();
      saveBlob(pdfBlob(await shiftReportPdf(s, logo)), `Schichtbericht-${s.day}-${s.name}.pdf`);
    } catch (e) { setErr('PDF konnte nicht erzeugt werden: ' + (e.message || e.code)); }
    setBusy('');
  };
  return (
    <div className="card sec">
      <h3>Beendete Schichten heute</h3>
      {err && <div className="alert">{err}</div>}
      {done.map((s) => {
        const st = shiftStats(s);
        return (
          <div className="listrow" key={s.id}>
            <div><b>{hm(s.startedAt)}–{hm(s.endedAt)} · {dur(workMs(s))}</b><small>{st.delivered} zugestellt · {st.failed} fehlgeschlagen{s.mode === 'fahrzeug' ? ` · ${s.kmEnd - s.kmStart} km` : ' · zu Fuß'}</small></div>
            <button className="btn" disabled={busy === s.id} onClick={() => report(s)}>PDF</button>
          </div>
        );
      })}
    </div>
  );
}
