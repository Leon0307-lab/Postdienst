import { useEffect, useState } from 'react';
import { configMissing } from '../shared/firebase.js';
import { LoginForm, logout, useAuth } from '../shared/auth.jsx';
import { DEFAULT_LOGO, watchOpenShipments } from '../shared/shipments.js';
import { watchOpenShift, watchTodayShifts } from '../shared/shifts.js';
import { clock, workMs } from '../shared/shiftmath.js';
import { useNow, useOnline } from '../shared/hooks.js';
import ShiftTab from './Shift.jsx';
import Deliver from './Deliver.jsx';
import { IncidentTab, ListTab, StatsTab } from './Tabs.jsx';

export default function App() {
  const auth = useAuth();
  const allowed = auth.role === 'zusteller' || auth.role === 'admin';
  if (configMissing) return <div className="login-wrap"><div className="card alert">Firebase-Konfiguration fehlt (.env).</div></div>;
  if (auth.loading) return <div className="login-wrap">Lade…</div>;
  if (!auth.user) return <LoginForm title="Zustellung" subtitle="Bitte mit Zusteller-Konto anmelden" />;
  if (!allowed)
    return (
      <div className="login-wrap"><div className="card login">
        <h2>Kein Zugriff</h2><p>Diesem Konto fehlt die Rolle „zusteller“.</p>
        <button className="btn" onClick={logout}>Abmelden</button>
      </div></div>
    );
  return <Shell actor={{ uid: auth.user.uid, name: auth.name }} />;
}

function ShiftPill({ shift }) {
  const now = useNow(1000);
  if (!shift) return <span className="pill">Keine Schicht</span>;
  if (shift.status === 'pause') return <span className="pill pause">⏸ Pause</span>;
  return <span className="pill on">● {clock(workMs(shift, now))}</span>;
}

const TABS = [['shift', '🕒', 'Schicht'], ['deliver', '📦', 'Zustellen'], ['list', '📋', 'Liste'], ['incident', '⚠️', 'Meldung'], ['stats', '📊', 'Statistik']];

function Shell({ actor }) {
  const [tab, setTab] = useState('shift');
  const [shift, setShift] = useState(undefined); // undefined = lädt, null = keine Schicht
  const [today, setToday] = useState([]);
  const [open, setOpen] = useState([]);
  const [current, setCurrent] = useState(null);
  const [err, setErr] = useState('');
  const online = useOnline();

  useEffect(() => {
    const fail = (e) => setErr('Daten konnten nicht geladen werden: ' + (e.code || e.message));
    const unsub = [watchOpenShift(actor.uid, setShift, fail), watchTodayShifts(actor.uid, setToday, fail), watchOpenShipments(setOpen, fail)];
    return () => unsub.forEach((f) => f());
  }, [actor.uid]);

  const openShipment = (s) => { setCurrent(s); setTab('deliver'); };

  return (
    <>
      {!online && <div className="offline">Keine Internetverbindung – Zustellungen und Schichtänderungen werden erst mit Verbindung gespeichert.</div>}
      <header className="zd-top">
        <img src={DEFAULT_LOGO} alt="" />
        <div className="who"><b>{actor.name}</b><span>{shift?.mode === 'fahrzeug' ? `🚚 ${shift.vehicle}` : shift ? '🚶 Zu Fuß' : 'Zustellung'}</span></div>
        <ShiftPill shift={shift} />
      </header>
      <main className="zd-main">
        {err && <div className="alert">{err}</div>}
        {tab === 'shift' && <ShiftTab actor={actor} shift={shift} today={today} />}
        {tab === 'deliver' && <Deliver actor={actor} shift={shift} current={current} setCurrent={setCurrent} logoUrl={DEFAULT_LOGO} goShift={() => setTab('shift')} />}
        {tab === 'list' && <ListTab open={open} today={today} onOpen={openShipment} />}
        {tab === 'incident' && <IncidentTab actor={actor} shift={shift} current={current} />}
        {tab === 'stats' && <StatsTab today={today} open={open} />}
      </main>
      <nav className="zd-nav">
        {TABS.map(([k, icon, label]) => (
          <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>
            <span>{icon}</span>{label}
            {k === 'list' && open.length > 0 && <i className="dot">{open.length}</i>}
          </button>
        ))}
      </nav>
    </>
  );
}
