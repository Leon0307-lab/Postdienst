import { useEffect, useRef, useState } from 'react';
import { findByNumber, setStatus } from '../shared/shipments.js';
import { endBreak, logEvent } from '../shared/shifts.js';

export default function Deliver({ actor, shift, current, setCurrent, logoUrl, goShift }) {
  const [mode, setMode] = useState('info'); // info | sign | done
  const [receipt, setReceipt] = useState(null);
  useEffect(() => { setMode('info'); }, [current?.id]);

  if (shift === undefined) return <p className="muted center">Lade…</p>;
  if (!shift)
    return (
      <div className="card sec center">
        <div style={{ fontSize: 52 }}>🕒</div>
        <h2>Keine Schicht aktiv</h2>
        <p className="muted">Zum Zustellen zuerst eine Schicht starten.</p>
        <button className="btn primary big" onClick={goShift}>Zur Schicht</button>
      </div>
    );
  if (shift.status === 'pause')
    return (
      <div className="card sec center">
        <div style={{ fontSize: 52 }}>⏸</div>
        <h2>Pause läuft</h2>
        <p className="muted">Pause beenden, um weiter zuzustellen.</p>
        <button className="btn ok big" onClick={() => endBreak(shift).catch(() => {})}>▶ Pause beenden</button>
      </div>
    );

  if (mode === 'done' && receipt)
    return <Done receipt={receipt} onNext={() => { setCurrent(null); setReceipt(null); setMode('info'); }} />;
  if (!current) return <Find onFound={setCurrent} />;
  if (mode === 'sign')
    return <Sign s={current} actor={actor} shift={shift} logoUrl={logoUrl} onBack={() => setMode('info')} onDone={(r) => { setReceipt(r); setMode('done'); }} />;
  return <Info s={current} actor={actor} shift={shift} onBack={() => setCurrent(null)} onSign={() => setMode('sign')} onUpdate={setCurrent} />;
}

function Find({ onFound }) {
  const [nr, setNr] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [scan, setScan] = useState(false);

  const load = async (val) => {
    const raw = (val ?? nr).trim();
    const n = raw.match(/PD-\d{4}-\d{6}/i)?.[0] || raw;
    setNr(n);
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
      <div className="card sec">
        <h2>Sendung laden</h2>
        <button className="btn primary big" style={{ marginTop: 0 }} onClick={() => setScan(!scan)}>{scan ? 'Kamera schließen' : '📷 QR-Code scannen'}</button>
        <label style={{ marginTop: 18 }}>oder Sendungsnummer eingeben</label>
        <input placeholder="PD-2026-000001" value={nr} autoCapitalize="characters" autoCorrect="off"
          onChange={(e) => setNr(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && load()} />
        <button className="btn big" disabled={busy || !nr.trim()} onClick={() => load()}>{busy ? 'Suche…' : 'Sendung laden'}</button>
        {err && <div className="alert">{err}</div>}
      </div>
      {scan && <Scanner onCode={(c) => { setScan(false); load(c); }} onFail={(m) => { setScan(false); setErr(m); }} />}
    </>
  );
}

// QR-Scan: native BarcodeDetector-API (Chrome/Android), sonst jsQR als Ersatz (iPhone/iPad-Safari)
function Scanner({ onCode, onFail }) {
  const video = useRef();
  useEffect(() => {
    let stop = false, stream, timer;
    (async () => {
      if (!navigator.mediaDevices?.getUserMedia) return onFail('Kamera wird von diesem Browser nicht unterstützt. Bitte Nummer eingeben.');
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
      } catch {
        return onFail('Kamerazugriff verweigert. In den Safari-Einstellungen für diese Seite die Kamera erlauben oder Nummer eingeben.');
      }
      try {
        const v = video.current;
        v.srcObject = stream;
        v.setAttribute('playsinline', 'true');
        await v.play();
        const native = 'BarcodeDetector' in window ? new window.BarcodeDetector({ formats: ['qr_code', 'code_128'] }) : null;
        const jsQR = native ? null : (await import('jsqr')).default;
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        const tick = async () => {
          if (stop) return;
          try {
            if (native) {
              const r = await native.detect(v);
              if (r[0]?.rawValue) return onCode(r[0].rawValue);
            } else if (v.videoWidth) {
              const w = Math.min(640, v.videoWidth);
              canvas.width = w;
              canvas.height = Math.round((v.videoHeight * w) / v.videoWidth);
              ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
              const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
              const r = jsQR(img.data, img.width, img.height, { inversionAttempts: 'dontInvert' });
              if (r?.data) return onCode(r.data);
            }
          } catch { /* nächster Versuch */ }
          timer = setTimeout(tick, 250);
        };
        tick();
      } catch {
        onFail('Scanner konnte nicht gestartet werden. Bitte Nummer eingeben.');
      }
    })();
    return () => { stop = true; clearTimeout(timer); stream?.getTracks().forEach((t) => t.stop()); };
  }, []);
  return <div className="card scan sec"><video ref={video} playsInline muted /><p className="muted">QR-Code vor die Kamera halten. Der Strich-Barcode wird nicht gelesen, nur der QR-Code.</p></div>;
}

function Info({ s, actor, shift, onBack, onSign, onUpdate }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [confirmFail, setConfirmFail] = useState(false);
  const r = s.recipient || {};
  const finished = s.status === 'Zugestellt' || s.status === 'Storniert';
  const canDeliver = ['Versandbereit', 'Unterwegs', 'Zustellung fehlgeschlagen'].includes(s.status);

  const act = async (status, note, event) => {
    setBusy(true); setErr('');
    try {
      await setStatus(s, status, actor, note);
      if (event) await logEvent(shift, { type: event, number: s.number, receiver: '' }).catch(() => {});
      onUpdate({ ...s, status, history: [...(s.history || []), { status, at: new Date(), by: actor.name, note }] });
      setConfirmFail(false);
    } catch (e) { setErr('Fehler: ' + (e.code || e.message)); }
    setBusy(false);
  };

  return (
    <>
      <button className="btn" onClick={onBack}>← Andere Sendung</button>
      <div className="card sec" style={{ marginTop: 12 }}>
        <div className="muted">Sendungsnummer</div>
        <div className="big-nr">{s.number}</div>
        <span className={`badge ${s.status}`}>{s.status}</span>
        <label style={{ marginTop: 18 }}>Empfänger</label>
        <div className="recipient">
          <b>{r.name}</b>{r.company && <div>{r.company}</div>}
          <div>{r.street}</div><div>{r.zip} {r.city}</div>{r.country && r.country !== 'Deutschland' && <div>{r.country}</div>}
        </div>
        <label>Art</label><div>{s.type === 'paket' ? `Paket · ${s.weightKg} kg` : 'Brief'}</div>
        {r.street && (
          <a className="btn big" style={{ display: 'block', textAlign: 'center', textDecoration: 'none' }}
            href={`https://maps.apple.com/?q=${encodeURIComponent(`${r.street}, ${r.zip} ${r.city}`)}`} target="_blank" rel="noreferrer">🗺 Adresse in Karten öffnen</a>
        )}
      </div>
      {err && <div className="alert">{err}</div>}
      {finished ? (
        <div className="info">Diese Sendung ist {s.status === 'Zugestellt' ? `bereits zugestellt (${s.delivery?.atLabel || ''})` : 'storniert'} und kann nicht mehr bearbeitet werden.</div>
      ) : !canDeliver ? (
        <div className="info">Status „{s.status}“: Die Sendung ist noch nicht versandbereit. Bitte in der Verwaltung freigeben.</div>
      ) : (
        <>
          <button className="btn ok big" disabled={busy} onClick={onSign}>✍ Zustellung bestätigen</button>
          {s.status !== 'Unterwegs' && <button className="btn big" disabled={busy} onClick={() => act('Unterwegs', 'Zustellung gestartet')}>🚚 Unterwegs setzen</button>}
          {!confirmFail
            ? <button className="btn bad big" disabled={busy} onClick={() => setConfirmFail(true)}>Zustellung fehlgeschlagen</button>
            : (
              <div className="card sec" style={{ marginTop: 12 }}>
                <p>Zustellung wirklich als fehlgeschlagen melden?</p>
                <button className="btn bad big" disabled={busy} onClick={() => act('Zustellung fehlgeschlagen', 'Empfänger nicht angetroffen', 'fehlgeschlagen')}>Ja, fehlgeschlagen</button>
                <button className="btn big" onClick={() => setConfirmFail(false)}>Abbrechen</button>
              </div>
            )}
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
    x.scale(dpr, dpr); x.lineWidth = 3.2; x.lineCap = 'round'; x.lineJoin = 'round'; x.strokeStyle = '#0a1a33'; x.fillStyle = '#0a1a33';
  };
  useEffect(() => { size(); window.addEventListener('resize', size); return () => window.removeEventListener('resize', size); }, []);

  const pos = (e) => { const r = canvas.current.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  const down = (e) => {
    e.preventDefault(); canvas.current.setPointerCapture(e.pointerId); drawing.current = true; last.current = pos(e);
    const x = canvas.current.getContext('2d'); x.beginPath(); x.arc(last.current.x, last.current.y, 1.4, 0, 7); x.fill(); onChange(true);
  };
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
    png: () => {
      const c = canvas.current, w = Math.min(600, c.width), h = Math.round((c.height * w) / c.width);
      const t = document.createElement('canvas');
      t.width = w; t.height = h;
      t.getContext('2d').drawImage(c, 0, 0, w, h);
      return t.toDataURL('image/png');
    },
  };
  return <canvas ref={canvas} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} />;
}

function Sign({ s, actor, shift, logoUrl, onBack, onDone }) {
  const pad = useRef();
  const [name, setName] = useState('');
  const [signed, setSigned] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const finish = async () => {
    setErr('');
    if (!name.trim()) return setErr('Bitte den Namen der empfangenden Person eingeben.');
    if (!signed) return setErr('Bitte unterschreiben lassen.');
    if (!navigator.onLine) return setErr('Keine Internetverbindung. Die Zustellung kann erst mit Verbindung abgeschlossen werden – die Unterschrift bleibt hier erhalten.');
    setBusy(true);
    try {
      const png = pad.current.png();
      const now = new Date();
      const delivery = { receiverName: name.trim(), courier: actor.name, courierUid: actor.uid, atLabel: now.toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' }) };
      if (png.length > 700000) throw new Error('Unterschrift zu groß, bitte neu und kleiner unterschreiben.');
      // Unterschrift (transparentes PNG) wird direkt in der Sendung gespeichert
      await setStatus(s, 'Zugestellt', actor, `Empfangen von ${delivery.receiverName}`, { delivery: { ...delivery, at: now }, signaturePng: png });
      await logEvent(shift, { type: 'zugestellt', number: s.number, receiver: delivery.receiverName }).catch(() => {});
      onDone({ number: s.number, name: delivery.receiverName, at: delivery.atLabel });
    } catch (e) {
      setErr('Abschluss fehlgeschlagen: ' + (e.code || e.message));
    }
    setBusy(false);
  };

  return (
    <>
      <button className="btn" onClick={onBack} disabled={busy}>← Zurück</button>
      <div className="card sec" style={{ marginTop: 12 }}>
        <div className="muted">Empfang für</div>
        <div className="big-nr">{s.number}</div>
        <div>{s.recipient?.name}, {s.recipient?.city}</div>
        <label style={{ marginTop: 16 }}>Name der empfangenden Person</label>
        <input value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" />
        <label>Unterschrift</label>
        <div className="sigbox">
          {logoUrl && <div className="wm" style={{ backgroundImage: `url(${logoUrl})` }} />}
          <SignaturePad padRef={pad} onChange={setSigned} />
          {!signed && <div className="hint">Hier mit dem Finger unterschreiben</div>}
        </div>
        <button className="btn big" disabled={busy} onClick={() => pad.current.clear()}>Löschen und neu unterschreiben</button>
        {err && <div className="alert">{err}</div>}
        <button className="btn ok big" disabled={busy} onClick={finish}>{busy ? 'Wird abgeschlossen…' : '✔ Zustellung abschließen'}</button>
      </div>
    </>
  );
}

function Done({ receipt, onNext }) {
  return (
    <div className="card sec center" style={{ marginTop: 30 }}>
      <div style={{ fontSize: 64 }}>✅</div>
      <h2>Erfolgreich zugestellt</h2>
      <div className="big-nr">{receipt.number}</div>
      <p>Empfangen von <b>{receipt.name}</b><br />{receipt.at}</p>
      <p className="muted">Unterschrift gespeichert. Der Zustellnachweis (PDF) ist in der Verwaltung abrufbar.</p>
      <button className="btn primary big" onClick={onNext}>Nächste Sendung</button>
    </div>
  );
}
