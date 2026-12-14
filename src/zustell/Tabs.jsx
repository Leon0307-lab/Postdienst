import { useEffect, useMemo, useState } from 'react';
import { createIncident, logEvent, watchMyIncidents } from '../shared/shifts.js';
import { dur, hm, shiftStats, toMs } from '../shared/shiftmath.js';
import { fmtDate } from '../shared/shipments.js';

// ---------- Tagesliste ----------
export function ListTab({ open, today, onOpen }) {
  const [q, setQ] = useState('');
  const t = q.trim().toLowerCase();
  const match = (s) => !t || [s.number, s.recipient?.name, s.recipient?.city, s.recipient?.street].filter(Boolean).some((v) => v.toLowerCase().includes(t));
  const rows = useMemo(
    () => open.filter(match).sort((a, b) => String(a.shipDate || '').localeCompare(String(b.shipDate || '')) || a.number.localeCompare(b.number)),
    [open, t],
  );
  const done = today
    .flatMap((s) => (s.events || []).filter((e) => e.type === 'zugestellt' || e.type === 'fehlgeschlagen'))
    .filter((e) => !t || (e.number || '').toLowerCase().includes(t) || (e.receiver || '').toLowerCase().includes(t))
    .sort((a, b) => toMs(b.at) - toMs(a.at));

  return (
    <>
      <input placeholder="🔍 Suche nach Nummer, Name, Ort…" value={q} onChange={(e) => setQ(e.target.value)} style={{ marginBottom: 14 }} />
      <div className="card sec">
        <h3>Offen ({rows.length})</h3>
        {!rows.length && <p className="muted">Keine offenen Sendungen.</p>}
        {rows.map((s) => (
          <button className="listrow" key={s.id} onClick={() => onOpen(s)}>
            <span>
              <b>{s.number}</b>
              <small>{s.recipient?.name}, {s.recipient?.street}, {s.recipient?.city}</small>
            </span>
            <span className={`badge ${s.status}`}>{s.status === 'Zustellung fehlgeschlagen' ? 'Fehlversuch' : s.status}</span>
          </button>
        ))}
      </div>
      <div className="card sec">
        <h3>Heute erledigt ({done.length})</h3>
        {!done.length && <p className="muted">Noch nichts erledigt.</p>}
        {done.map((e, i) => (
          <div className="listrow" key={i}>
            <span><b>{e.number}</b><small>{e.type === 'zugestellt' ? `Empfangen von ${e.receiver}` : 'Zustellung fehlgeschlagen'}</small></span>
            <span className={`badge ${e.type === 'zugestellt' ? 'Zugestellt' : 'fehlgeschlagen'}`}>{hm(e.at)}</span>
          </div>
        ))}
      </div>
    </>
  );
}

// ---------- Vorfall melden ----------
const TYPES = [
  ['Schaden', '💥'], ['Empfänger nicht angetroffen', '🚪'], ['Adresse falsch', '📍'],
  ['Zugang nicht möglich', '⛔'], ['Fahrzeugproblem', '🔧'], ['Sonstiges', '📝'],
];

export function IncidentTab({ actor, shift, current }) {
  const [type, setType] = useState('');
  const [number, setNumber] = useState(current?.number || '');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [ok, setOk] = useState(false);
  const [mine, setMine] = useState([]);

  useEffect(() => watchMyIncidents(actor.uid, setMine, () => {}), [actor.uid]);

  const send = async () => {
    setErr(''); setOk(false);
    if (!type) return setErr('Bitte die Art der Meldung wählen.');
    if ((type === 'Schaden' || type === 'Sonstiges') && !note.trim()) return setErr('Bitte kurz beschreiben, was passiert ist.');
    setBusy(true);
    try {
      const nr = number.trim().toUpperCase();
      await createIncident(actor, shift, { type, number: nr, note: note.trim() });
      if (shift) await logEvent(shift, { type: 'vorfall', number: nr, receiver: type }).catch(() => {});
      setOk(true); setType(''); setNote('');
    } catch (e) {
      setErr(navigator.onLine ? 'Meldung konnte nicht gesendet werden: ' + (e.code || e.message) : 'Keine Internetverbindung.');
    }
    setBusy(false);
  };

  return (
    <>
      <div className="card sec">
        <h2>Vorfall melden</h2>
        <div className="tiles">
          {TYPES.map(([t, icon]) => (
            <button key={t} className={`tile ${type === t ? 'on' : ''}`} onClick={() => setType(t)}><span>{icon}</span>{t}</button>
          ))}
        </div>
        <label>Sendungsnummer (optional)</label>
        <input value={number} onChange={(e) => setNumber(e.target.value)} placeholder="PD-2026-000001" autoCapitalize="characters" />
        <label>Notiz{type === 'Schaden' || type === 'Sonstiges' ? ' *' : ''}</label>
        <textarea rows="3" value={note} onChange={(e) => setNote(e.target.value)} />
        <p className="muted">Fotos sind in dieser Version nicht möglich. Bitte den Schaden in der Notiz beschreiben.</p>
        {err && <div className="alert">{err}</div>}
        {ok && <div className="info">Meldung wurde an die Verwaltung gesendet.</div>}
        <button className="btn warn big" disabled={busy} onClick={send}>{busy ? 'Sende…' : 'Meldung senden'}</button>
      </div>
      {mine.length > 0 && (
        <div className="card sec">
          <h3>Meine Meldungen</h3>
          {mine.map((m) => (
            <div className="listrow" key={m.id}>
              <span><b>{m.type}{m.number ? ` · ${m.number}` : ''}</b><small>{fmtDate(m.at)}{m.note ? ` – ${m.note}` : ''}</small></span>
              <span className={`badge ${m.status === 'erledigt' ? 'Zugestellt' : 'Unterwegs'}`}>{m.status}</span>
            </div>
          ))}
        </div>
      )}
    </>
  );
}

// ---------- Tagesstatistik ----------
export function StatsTab({ today, open }) {
  const st = shiftStats(today);
  const events = today.flatMap((s) => s.events || []).filter((e) => e.type === 'zugestellt');
  const byHour = {};
  events.forEach((e) => { const h = new Date(toMs(e.at)).getHours(); byHour[h] = (byHour[h] || 0) + 1; });
  const hours = Object.keys(byHour).map(Number);
  const range = hours.length ? Array.from({ length: Math.max(...hours) - Math.min(...hours) + 1 }, (_, i) => Math.min(...hours) + i) : [];
  const maxH = Math.max(1, ...Object.values(byHour));

  return (
    <>
      <h2>Heute</h2>
      <div className="tiles" style={{ marginBottom: 14 }}>
        <div className="card stat ok"><b>{st.delivered}</b><small>zugestellt</small></div>
        <div className="card stat bad"><b>{st.failed}</b><small>fehlgeschlagen</small></div>
        <div className="card stat"><b>{st.quote == null ? '–' : `${st.quote} %`}</b><small>Zustellquote</small></div>
        <div className="card stat"><b>{open.length}</b><small>noch offen (gesamt)</small></div>
        <div className="card stat"><b>{dur(st.work)}</b><small>Arbeitszeit</small></div>
        <div className="card stat"><b>{dur(st.pause)}</b><small>Pausen</small></div>
        <div className="card stat"><b>{st.avgMs == null ? '–' : dur(st.avgMs)}</b><small>Ø Zeit je Zustellung</small></div>
        <div className="card stat"><b>{st.km} km</b><small>gefahren (beendete Schichten)</small></div>
      </div>
      {st.delivered + st.failed > 0 && (
        <div className="card sec">
          <h3>Zustellquote</h3>
          <div className="ratio"><div style={{ width: `${st.quote}%` }} /></div>
        </div>
      )}
      {range.length > 0 && (
        <div className="card sec" style={{ paddingBottom: 30 }}>
          <h3>Zustellungen pro Stunde</h3>
          <div className="bars">
            {range.map((h) => (
              <div key={h} style={{ height: `${((byHour[h] || 0) / maxH) * 100}%` }} title={`${byHour[h] || 0}`}><small>{h}</small></div>
            ))}
          </div>
        </div>
      )}
      <p className="muted center">Vorfälle heute: {st.incidents}</p>
    </>
  );
}
