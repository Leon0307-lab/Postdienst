import { useEffect, useRef, useState } from 'react';
import { configMissing } from '../shared/firebase.js';
import { LoginForm, logout, useAuth } from '../shared/auth.jsx';
import {
  DEFAULT_LOGO, downloadUrl, findByNumber, fmtDate, loadLogoDataUrl, setStatus, uploadBlob, watchBranding,
} from '../shared/shipments.js';
import { proofPdf, pdfBlob } from '../shared/pdf.js';

export default function App() {
  const auth = useAuth();
  const [branding, setBranding] = useState({});
  const [logoUrl, setLogoUrl] = useState(DEFAULT_LOGO);
  const allowed = auth.role === 'zusteller' || auth.role === 'admin';

  useEffect(() => (allowed ? watchBranding(setBranding) : undefined), [allowed]);
  useEffect(() => {
    if (branding.logoPath) downloadUrl(branding.logoPath).then(setLogoUrl).catch(() => setLogoUrl(DEFAULT_LOGO));
    else setLogoUrl(DEFAULT_LOGO);
  }, [branding.logoPath]);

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
  const actor = { uid: auth.user.uid, name: auth.name };
  return (
    <div className="phone">
      <div className="top"><span>{logoUrl && <img src={logoUrl} alt="" />}<b>Zustellung</b></span><button onClick={logout}>Abmelden</button></div>
      <Flow actor={actor} branding={branding} logoUrl={logoUrl} />
    </div>
  );
}

function Flow({ actor, branding, logoUrl }) {
  const [shipment, setShipment] = useState(null);
  const [mode, setMode] = useState('find'); // find | sign | done
  const [receipt, setReceipt] = useState(null);

  const reset = () => { setShipment(null); setMode('find'); setReceipt(null); };
  if (mode === 'done') return <Done receipt={receipt} onNext={reset} />;
  if (!shipment) return <Find onFound={(s) => { setShipment(s); setMode('info'); }} />;
  if (mode === 'sign')
    return <Sign s={shipment} actor={actor} branding={branding} logoUrl={logoUrl} onBack={() => setMode('info')} onDone={(r) => { setReceipt(r); setMode('done'); }} />;
  return <Info s={shipment} actor={actor} onBack={reset} onSign={() => setMode('sign')} onUpdate={setShipment} />;
}

function Find({ onFound }) {
  const [nr, setNr] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [scan, setScan] = useState(false);

  const load = async (val) => {
    const n = (val ?? nr).trim();
    if (!n) return;
    setBusy(true); setErr('');
    try {
      const s = await findByNumber(n);
      if (!s) setErr(`Keine Sendung mit der Nummer „${n.toUpperCase()}“ gefunden.`);
      else onFound(s);
    } catch (e) {
      setErr(navigator.onLine ? 'Laden fehlgeschlagen: ' + (e.code || e.message) : 'Keine Internetverbindung.');
    }
    setBusy(false);
  };

  return (
    <>
      <div className="card ph-card">
        <h2>Sendung laden</h2>
        <label>Sendungsnummer</label>
        <input className="huge" placeholder="PD-2026-000001" value={nr} autoCapitalize="characters"
          onChange={(e) => setNr(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && load()} />
        <button className="btn primary big" disabled={busy || !nr.trim()} onClick={() => load()}>{busy ? 'Suche…' : 'Sendung laden'}</button>
        <button className="btn big" onClick={() => setScan(!scan)}>{scan ? 'Kamera schließen' : 'QR-Code scannen'}</button>
        {err && <div className="alert">{err}</div>}
      </div>
      {scan && <Scanner onCode={(c) => { setScan(false); setNr(c); load(c); }} onFail={(m) => { setScan(false); setErr(m); }} />}
    </>
  );
}

// QR-Scan über die BarcodeDetector-API (Chrome/Android, Safari neuere Versionen); sonst manuelle Eingabe
function Scanner({ onCode, onFail }) {
  const video = useRef();
  useEffect(() => {
    let stop = false, stream, timer;
    (async () => {
      if (!('BarcodeDetector' in window)) return onFail('QR-Scan wird von diesem Browser nicht unterstützt. Bitte Nummer eingeben.');
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
        video.current.srcObject = stream;
        await video.current.play();
        const det = new window.BarcodeDetector({ formats: ['qr_code', 'code_128'] });
        const tick = async () => {
          if (stop) return;
          try {
            const r = await det.detect(video.current);
            if (r[0]?.rawValue) return onCode(r[0].rawValue);
          } catch { /* nächster Versuch */ }
          timer = setTimeout(tick, 300);
        };
        tick();
      } catch { onFail('Kamerazugriff nicht möglich. Bitte Nummer eingeben.'); }
    })();
    return () => { stop = true; clearTimeout(timer); stream?.getTracks().forEach((t) => t.stop()); };
  }, []);
  return <div className="card scan"><video ref={video} playsInline muted /></div>;
}

function Info({ s, actor, onBack, onSign, onUpdate }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const r = s.recipient || {};
  const finished = s.status === 'Zugestellt' || s.status === 'Storniert';
  const canDeliver = ['Versandbereit', 'Unterwegs', 'Zustellung fehlgeschlagen'].includes(s.status);

  const act = async (status, note) => {
    setBusy(true); setErr('');
    try {
      await setStatus(s, status, actor, note);
      onUpdate({ ...s, status, history: [...(s.history || []), { status, at: new Date(), by: actor.name, note }] });
    } catch (e) { setErr('Fehler: ' + (e.code || e.message)); }
    setBusy(false);
  };

  return (
    <>
      <button className="btn" onClick={onBack}>← Andere Sendung</button>
      <div className="card ph-card" style={{ marginTop: 12 }}>
        <div className="muted">Sendungsnummer</div>
        <div className="big-nr">{s.number}</div>
        <span className={`badge ${s.status}`}>{s.status}</span>
        <label style={{ marginTop: 18 }}>Empfänger</label>
        <div className="recipient">
          <b>{r.name}</b>{r.company && <div>{r.company}</div>}
          <div>{r.street}</div><div>{r.zip} {r.city}</div>{r.country && <div>{r.country}</div>}
        </div>
        <label>Art</label><div>{s.type === 'paket' ? `Paket · ${s.weightKg} kg` : 'Brief'}</div>
      </div>
      {err && <div className="alert">{err}</div>}
      {finished ? (
        <div className="info">Diese Sendung ist {s.status === 'Zugestellt' ? `bereits zugestellt (${s.delivery?.atLabel || ''})` : 'storniert'} und kann nicht mehr bearbeitet werden.</div>
      ) : !canDeliver ? (
        <div className="info">Status „{s.status}“: Die Sendung ist noch nicht versandbereit. Bitte in der Verwaltung freigeben.</div>
      ) : (
        <>
          {s.status !== 'Unterwegs' && <button className="btn big" disabled={busy} onClick={() => act('Unterwegs', 'Zustellung gestartet')}>Zustellung starten (Unterwegs)</button>}
          <button className="btn ok big" disabled={busy} onClick={onSign}>Zustellung bestätigen</button>
          <button className="btn bad big" disabled={busy} onClick={() => confirm('Zustellung als fehlgeschlagen melden?') && act('Zustellung fehlgeschlagen', 'Empfänger nicht angetroffen')}>Zustellung fehlgeschlagen</button>
        </>
      )}
    </>
  );
}

function SignaturePad({ padRef, onChange }) {
  const canvas = useRef();
  const drawing = useRef(false);
  const last = useRef(null);

  const size = () => {
    const c = canvas.current, r = c.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
    c.width = r.width * dpr; c.height = r.height * dpr;
    const x = c.getContext('2d');
    x.scale(dpr, dpr); x.lineWidth = 3.2; x.lineCap = 'round'; x.lineJoin = 'round'; x.strokeStyle = '#0a1a33';
  };
  useEffect(() => { size(); window.addEventListener('resize', size); return () => window.removeEventListener('resize', size); }, []);

  const pos = (e) => { const r = canvas.current.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  const down = (e) => { e.preventDefault(); canvas.current.setPointerCapture(e.pointerId); drawing.current = true; last.current = pos(e); const x = canvas.current.getContext('2d'); x.beginPath(); x.arc(last.current.x, last.current.y, 1.4, 0, 7); x.fill(); onChange(true); };
  const move = (e) => {
    if (!drawing.current) return;
    e.preventDefault();
    const p = pos(e), x = canvas.current.getContext('2d');
    x.beginPath(); x.moveTo(last.current.x, last.current.y); x.lineTo(p.x, p.y); x.stroke(); last.current = p;
  };
  const up = () => { drawing.current = false; };

  padRef.current = {
    clear: () => { const c = canvas.current; c.getContext('2d').clearRect(0, 0, c.width, c.height); onChange(false); },
    // Transparentes PNG: der Canvas wird nie mit Hintergrund gefüllt
    png: () => canvas.current.toDataURL('image/png'),
  };
  return <canvas ref={canvas} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} />;
}

function Sign({ s, actor, branding, logoUrl, onBack, onDone }) {
  const pad = useRef();
  const [name, setName] = useState('');
  const [signed, setSigned] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const finish = async () => {
    setErr('');
    if (!name.trim()) return setErr('Bitte den Namen der empfangenden Person eingeben.');
    if (!signed) return setErr('Bitte unterschreiben lassen.');
    if (!navigator.onLine) return setErr('Keine Internetverbindung. Die Zustellung kann erst mit Verbindung abgeschlossen werden – Unterschrift bleibt hier erhalten.');
    setBusy(true);
    try {
      const png = pad.current.png();
      const now = new Date();
      const delivery = { receiverName: name.trim(), courier: actor.name, courierUid: actor.uid, atLabel: now.toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' }) };
      const logo = await loadLogoDataUrl(branding.logoPath);
      const pdf = pdfBlob(await proofPdf(s, delivery, png, logo));
      const sigBlob = await (await fetch(png)).blob();
      const signaturePath = await uploadBlob(`proofs/${s.id}/unterschrift.png`, sigBlob, 'image/png');
      const proofPdfPath = await uploadBlob(`proofs/${s.id}/zustellnachweis.pdf`, pdf, 'application/pdf');
      await setStatus(s, 'Zugestellt', actor, `Empfangen von ${delivery.receiverName}`, { delivery: { ...delivery, at: now }, signaturePath, proofPdfPath });
      onDone({ number: s.number, name: delivery.receiverName, at: delivery.atLabel });
    } catch (e) {
      setErr('Abschluss fehlgeschlagen: ' + (e.code || e.message));
    }
    setBusy(false);
  };

  return (
    <>
      <button className="btn" onClick={onBack} disabled={busy}>← Zurück</button>
      <div className="card ph-card" style={{ marginTop: 12 }}>
        <div className="muted">Empfang für</div>
        <div className="big-nr">{s.number}</div>
        <div>{s.recipient?.name}, {s.recipient?.city}</div>
        <label style={{ marginTop: 16 }}>Name der empfangenden Person</label>
        <input className="huge" value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" />
        <label>Unterschrift</label>
        <div className="sigbox">
          {logoUrl && <div className="wm" style={{ backgroundImage: `url(${logoUrl})` }} />}
          <SignaturePad padRef={pad} onChange={setSigned} />
          {!signed && <div className="hint">Hier mit dem Finger unterschreiben</div>}
        </div>
        <button className="btn big" disabled={busy} onClick={() => pad.current.clear()}>Löschen und neu unterschreiben</button>
        {err && <div className="alert">{err}</div>}
        <button className="btn ok big" disabled={busy} onClick={finish}>{busy ? 'Wird abgeschlossen…' : 'Zustellung abschließen'}</button>
      </div>
    </>
  );
}

function Done({ receipt, onNext }) {
  return (
    <div className="card ph-card" style={{ textAlign: 'center', marginTop: 30 }}>
      <div style={{ fontSize: 64 }}>✅</div>
      <h2>Erfolgreich zugestellt</h2>
      <div className="big-nr">{receipt.number}</div>
      <p>Empfangen von <b>{receipt.name}</b><br />{receipt.at}</p>
      <p className="muted">Der Zustellnachweis wurde als PDF gespeichert.</p>
      <button className="btn primary big" onClick={onNext}>Nächste Sendung</button>
    </div>
  );
}
