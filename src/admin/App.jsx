import { useEffect, useMemo, useState } from 'react';
import { configMissing } from '../shared/firebase.js';
import { LoginForm, logout, useAuth } from '../shared/auth.jsx';
import {
  DEFAULT_LOGO, STATUSES, createShipment, fmtDate, loadLogoDataUrl, setStatus,
  watchShipment, watchShipments,
} from '../shared/shipments.js';
import { labelPdf, packlistPdf, proofPdf, vdaLabelPdf, vdaPackId, pdfBlob, saveBlob } from '../shared/pdf.js';
import { barcodeDataUrl, qrDataUrl } from '../shared/codes.js';
import Crew from './Crew.jsx';

const emptyAddr = { name: '', company: '', street: '', zip: '', city: '', country: 'Deutschland' };
const emptyVda = {
  senderId: '', originCountry: 'DE', plant: '', deliveryNote: '', supplierNo: '', routing: '', eta: '',
  partNo: '', partName: '', qty: '', netKg: '', grossKg: '', packType: '', batch: '', innerPacks: '',
  mark: '', supplierData: '', c1: '', c2: '', c3: '', c4: '', c5: '',
};
const loadVdaDefaults = () => {
  try { return { ...emptyVda, ...JSON.parse(localStorage.getItem('pd_vda_defaults')) }; } catch { return emptyVda; }
};
const today = () => new Date().toISOString().slice(0, 10);
const useOnline = () => {
  const [on, set] = useState(navigator.onLine);
  useEffect(() => {
    const a = () => set(true), b = () => set(false);
    window.addEventListener('online', a); window.addEventListener('offline', b);
    return () => { window.removeEventListener('online', a); window.removeEventListener('offline', b); };
  }, []);
  return on;
};

export default function App() {
  const auth = useAuth();
  const online = useOnline();
  const [page, setPage] = useState('dashboard');
  const [openId, setOpenId] = useState(null);
  const [shipments, setShipments] = useState([]);
  const [error, setError] = useState('');

  const isAdmin = auth.role === 'admin';
  useEffect(() => {
    if (!isAdmin) return;
    const u1 = watchShipments(setShipments, (e) => setError('Sendungen konnten nicht geladen werden: ' + e.code));
    return () => u1();
  }, [isAdmin]);
  if (configMissing) return <div className="login-wrap"><div className="card alert">Firebase-Konfiguration fehlt. Bitte .env anlegen (siehe README).</div></div>;
  if (auth.loading) return <div className="login-wrap">Lade…</div>;
  if (!auth.user) return <LoginForm title="Postdienst" subtitle="Verwaltungsportal – bitte anmelden" />;
  if (!isAdmin)
    return (
      <div className="login-wrap"><div className="card login">
        <h2>Kein Zugriff</h2>
        <p>Dieses Konto hat keine Verwaltungsberechtigung (Rolle „admin“ fehlt in Firestore: users/{auth.user.uid}).</p>
        <button className="btn" onClick={logout}>Abmelden</button>
      </div></div>
    );

  const actor = { uid: auth.user.uid, name: auth.name };
  const go = (p) => { setPage(p); setOpenId(null); };
  const nav = [['dashboard', 'Dashboard'], ['new', 'Neue Sendung'], ['list', 'Alle Sendungen'], ['crew', 'Zusteller']];

  return (
    <>
      {!online && <div className="offline">Keine Internetverbindung – Änderungen werden nach dem Verbinden synchronisiert.</div>}
      <div className="shell">
        <aside className="side">
          <div className="brand"><img src={DEFAULT_LOGO} alt="" />Postdienst</div>
          {nav.map(([k, l]) => <button key={k} className={page === k && !openId ? 'on' : ''} onClick={() => go(k)}>{l}</button>)}
          <div className="spacer" />
          <div className="who">{auth.name}</div>
          <button onClick={logout}>Abmelden</button>
        </aside>
        <main className="main">
          {error && <div className="alert">{error}</div>}
          {openId ? (
            <Details id={openId} actor={actor} onBack={() => setOpenId(null)} />
          ) : page === 'dashboard' ? (
            <Dashboard shipments={shipments} open={setOpenId} />
          ) : page === 'new' ? (
            <NewShipment actor={actor} done={(id) => { setPage('list'); setOpenId(id); }} />
          ) : page === 'crew' ? (
            <Crew />
          ) : (
            <List shipments={shipments} open={setOpenId} />
          )}
        </main>
      </div>
    </>
  );
}

function Dashboard({ shipments, open }) {
  const count = (s) => shipments.filter((x) => x.status === s).length;
  return (
    <>
      <h1>Dashboard</h1>
      <div className="grid stats">
        <div className="card stat"><b>{shipments.length}</b>Sendungen gesamt</div>
        {['Erstellt', 'Versandbereit', 'Unterwegs', 'Zugestellt', 'Zustellung fehlgeschlagen'].map((s) => (
          <div className="card stat" key={s}><b>{count(s)}</b>{s}</div>
        ))}
      </div>
      <div className="card">
        <h3>Zuletzt erstellt</h3>
        <ShipTable rows={shipments.slice(0, 8)} open={open} />
      </div>
    </>
  );
}

function ShipTable({ rows, open }) {
  if (!rows.length) return <p className="muted">Keine Sendungen.</p>;
  return (
    <table>
      <thead><tr><th>Nr.</th><th>Art</th><th>Empfänger</th><th>Versand</th><th>Status</th></tr></thead>
      <tbody>
        {rows.map((s) => (
          <tr key={s.id} className="click" onClick={() => open(s.id)}>
            <td><b>{s.number}</b></td>
            <td>{s.type === 'paket' ? 'Paket' : 'Brief'}</td>
            <td>{s.recipient?.name}{s.recipient?.city ? `, ${s.recipient.city}` : ''}</td>
            <td>{s.shipDate || '–'}</td>
            <td><span className={`badge ${s.status}`}>{s.status}</span></td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function List({ shipments, open }) {
  const [q, setQ] = useState('');
  const [st, setSt] = useState('');
  const rows = useMemo(() => {
    const t = q.trim().toLowerCase();
    return shipments.filter((s) => {
      if (st && s.status !== st) return false;
      if (!t) return true;
      return [s.number, s.recipient?.name, s.recipient?.city, s.recipient?.company, s.sender?.name, s.sender?.city]
        .filter(Boolean).some((v) => v.toLowerCase().includes(t));
    });
  }, [shipments, q, st]);
  return (
    <>
      <h1>Alle Sendungen</h1>
      <div className="card">
        <div className="row" style={{ marginBottom: 12 }}>
          <input style={{ maxWidth: 360 }} placeholder="Suche nach Nummer, Name, Ort…" value={q} onChange={(e) => setQ(e.target.value)} />
          <select style={{ maxWidth: 240 }} value={st} onChange={(e) => setSt(e.target.value)}>
            <option value="">Alle Status</option>
            {STATUSES.map((s) => <option key={s}>{s}</option>)}
          </select>
        </div>
        <ShipTable rows={rows} open={open} />
      </div>
    </>
  );
}

function AddrForm({ title, v, set }) {
  const f = (k, l, extra) => (
    <div style={extra}><label>{l}</label><input value={v[k] || ''} onChange={(e) => set({ ...v, [k]: e.target.value })} /></div>
  );
  return (
    <div className="card">
      <h3>{title}</h3>
      {f('name', 'Name *')}{f('company', 'Firma')}{f('street', 'Straße, Nr. *')}
      <div className="row" style={{ alignItems: 'flex-start' }}>
        {f('zip', 'PLZ *', { width: 110 })}{f('city', 'Ort *', { flex: 1 })}
      </div>
      {f('country', 'Land')}
    </div>
  );
}

const addrOk = (a) => a.name?.trim() && a.street?.trim() && a.zip?.trim() && a.city?.trim();

function NewShipment({ actor, done }) {
  const saved = (() => { try { return JSON.parse(localStorage.getItem('pd_sender')) || emptyAddr; } catch { return emptyAddr; } })();
  const [type, setType] = useState('brief');
  const [sender, setSender] = useState(saved);
  const [recipient, setRecipient] = useState(emptyAddr);
  const [shipDate, setShipDate] = useState(today());
  const [items, setItems] = useState([{ name: '', articleNo: '', qty: 1, description: '' }]);
  const [weightKg, setWeight] = useState('');
  const [dims, setDims] = useState({ l: '', w: '', h: '' });
  const [vda, setVda] = useState(loadVdaDefaults);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const vf = (k, label, extra = {}) => (
    <div key={k}>
      <label>{label}</label>
      <input value={vda[k]} onChange={(e) => setVda({ ...vda, [k]: e.target.value })} {...extra} />
    </div>
  );
  const setItem = (i, k, v) => setItems(items.map((it, j) => (j === i ? { ...it, [k]: v } : it)));

  const submit = async (e) => {
    e.preventDefault();
    setErr('');
    if (!addrOk(sender) || !addrOk(recipient)) return setErr('Absender und Empfänger: Name, Straße, PLZ und Ort sind Pflicht.');
    const data = { type, sender, recipient, shipDate };
    if (type === 'paket') {
      const valid = items.filter((i) => i.name.trim());
      if (!valid.length || valid.some((i) => !(Number(i.qty) > 0) || !i.description.trim()))
        return setErr('Paketinhalt: mindestens eine Position mit Bezeichnung, Menge (>0) und Beschreibung erforderlich.');
      if (!(Number(weightKg) > 0) || !dims.l || !dims.w || !dims.h)
        return setErr('Gesamtgewicht und Paketmaße (L, B, H) sind Pflicht.');
      data.items = valid.map((i) => ({ ...i, qty: Number(i.qty) }));
      data.weightKg = Number(weightKg);
      data.dims = { l: Number(dims.l), w: Number(dims.w), h: Number(dims.h) };
      // VDA-Etikett: leere Felder werden aus dem Paketinhalt vorbelegt
      const first = valid[0];
      const v = {
        ...vda,
        senderName: '',
        partNo: vda.partNo.trim() || first.articleNo?.trim() || '',
        partName: vda.partName.trim() || first.name.trim(),
        qty: Number(vda.qty) > 0 ? Number(vda.qty) : valid.reduce((a, i) => a + i.qty, 0),
        grossKg: vda.grossKg !== '' ? Number(String(vda.grossKg).replace(',', '.')) : data.weightKg,
        netKg: Number(String(vda.netKg).replace(',', '.')),
        innerPacks: vda.innerPacks === '' ? '' : Number(vda.innerPacks),
      };
      const missing = [
        ['Lieferscheinnummer', v.deliveryNote.trim()], ['Lieferantennummer', v.supplierNo.trim()],
        ['Werk / Abladestelle / Lagerort', v.plant.trim()], ['Packmitteltyp', v.packType.trim()],
        ['Sachnummer (oder Artikelnummer der 1. Position)', v.partNo],
      ].filter(([, val]) => !val).map(([n]) => n);
      if (missing.length) return setErr('VDA-Etikett, Pflichtangaben fehlen: ' + missing.join(', ') + '.');
      if (!(v.netKg > 0)) return setErr('VDA-Etikett: Nettogewicht (kg) ist Pflicht.');
      if (v.netKg > v.grossKg) return setErr('VDA-Etikett: Netto darf nicht größer als Brutto sein.');
      if (!/^\d{1,9}$/.test(v.supplierNo.trim())) return setErr('VDA-Etikett: Lieferantennummer nur Ziffern (max. 9).');
      data.vda = { ...v, deliveryNote: v.deliveryNote.trim(), supplierNo: v.supplierNo.trim(), plant: v.plant.trim(), packType: v.packType.trim() };
    }
    setBusy(true);
    try {
      localStorage.setItem('pd_sender', JSON.stringify(sender));
      localStorage.setItem('pd_vda_defaults', JSON.stringify({ senderId: vda.senderId, originCountry: vda.originCountry, supplierNo: vda.supplierNo }));
      const { id } = await createShipment(data, actor);
      done(id);
    } catch (ex) {
      setErr(navigator.onLine ? 'Speichern fehlgeschlagen: ' + (ex.code || ex.message) : 'Keine Internetverbindung. Die Sendungsnummer braucht eine Verbindung.');
    }
    setBusy(false);
  };

  return (
    <form onSubmit={submit}>
      <h1>Neue Sendung</h1>
      <div className="seg" style={{ marginBottom: 16 }}>
        <button type="button" className={type === 'brief' ? 'on' : ''} onClick={() => setType('brief')}>Brief</button>
        <button type="button" className={type === 'paket' ? 'on' : ''} onClick={() => setType('paket')}>Paket</button>
      </div>
      <div className="grid two">
        <AddrForm title="Absender" v={sender} set={setSender} />
        <AddrForm title="Empfänger" v={recipient} set={setRecipient} />
      </div>
      <div className="card" style={{ marginTop: 16 }}>
        <label>Versanddatum</label>
        <input type="date" style={{ maxWidth: 220 }} value={shipDate} onChange={(e) => setShipDate(e.target.value)} />
      </div>
      {type === 'paket' && (
        <div className="card" style={{ marginTop: 16 }}>
          <h3>Paketinhalt (Pflicht vor Etikett)</h3>
          <table className="items">
            <thead><tr><th>Artikelbezeichnung *</th><th>Artikel-Nr.</th><th style={{ width: 80 }}>Menge *</th><th>Beschreibung *</th><th /></tr></thead>
            <tbody>
              {items.map((it, i) => (
                <tr key={i}>
                  <td><input value={it.name} onChange={(e) => setItem(i, 'name', e.target.value)} /></td>
                  <td><input value={it.articleNo} onChange={(e) => setItem(i, 'articleNo', e.target.value)} /></td>
                  <td><input type="number" min="1" value={it.qty} onChange={(e) => setItem(i, 'qty', e.target.value)} /></td>
                  <td><input value={it.description} onChange={(e) => setItem(i, 'description', e.target.value)} /></td>
                  <td><button type="button" className="btn danger" disabled={items.length < 2} onClick={() => setItems(items.filter((_, j) => j !== i))}>✕</button></td>
                </tr>
              ))}
            </tbody>
          </table>
          <button type="button" className="btn" style={{ marginTop: 8 }} onClick={() => setItems([...items, { name: '', articleNo: '', qty: 1, description: '' }])}>+ Position</button>
          <div className="row" style={{ alignItems: 'flex-start', marginTop: 8 }}>
            <div><label>Gesamtgewicht (kg) *</label><input type="number" step="0.01" min="0" style={{ width: 160 }} value={weightKg} onChange={(e) => setWeight(e.target.value)} /></div>
            {['l', 'w', 'h'].map((k) => (
              <div key={k}><label>{{ l: 'Länge', w: 'Breite', h: 'Höhe' }[k]} (cm) *</label>
                <input type="number" min="0" style={{ width: 120 }} value={dims[k]} onChange={(e) => setDims({ ...dims, [k]: e.target.value })} /></div>
            ))}
          </div>
        </div>
      )}
      {type === 'paket' && (
        <div className="card" style={{ marginTop: 16 }}>
          <h3>VDA-Etikett</h3>
          <p className="muted">Felder mit * sind Pflicht. Leere Felder Sachnummer, Bezeichnung, Menge und Brutto werden aus dem Paketinhalt übernommen. Die Packstück-ID wird automatisch aus Lieferantennummer und Sendungsnummer gebildet.</p>
          <div className="fields">
            {vf('senderId', 'Versender-ID')}
            {vf('originCountry', 'Ursprungsland')}
            {vf('supplierNo', 'Lieferantennummer *', { inputMode: 'numeric', maxLength: 9 })}
            {vf('deliveryNote', 'Lieferscheinnummer *')}
            {vf('plant', 'Werk / Abladestelle / Lagerort *')}
            {vf('mark', 'Kennzeichen (z. B. M)', { maxLength: 2 })}
            {vf('partNo', 'Sachnummer', { placeholder: items[0]?.articleNo || 'aus 1. Position' })}
            {vf('partName', 'Bezeichnung', { placeholder: items[0]?.name || 'aus 1. Position' })}
            {vf('qty', 'Menge (ST)', { type: 'number', min: '1', placeholder: String(items.reduce((a, i) => a + (Number(i.qty) || 0), 0) || '') })}
            {vf('netKg', 'Netto kg *', { inputMode: 'decimal' })}
            {vf('grossKg', 'Brutto kg', { inputMode: 'decimal', placeholder: weightKg || 'aus Gesamtgewicht' })}
            {vf('packType', 'Packmitteltyp *')}
            {vf('batch', 'Chargennummer')}
            {vf('innerPacks', 'Anzahl innere Packmittel', { type: 'number', min: '0' })}
            {vf('eta', 'ETA (Ankunft)', { type: 'datetime-local' })}
          </div>
          <label>Kundenspezifisches Routing (max. 2 Zeilen)</label>
          <textarea rows="2" value={vda.routing} onChange={(e) => setVda({ ...vda, routing: e.target.value })} />
          <label>Lieferantenspezifische Daten</label>
          <textarea rows="2" value={vda.supplierData} onChange={(e) => setVda({ ...vda, supplierData: e.target.value })} />
          <div className="fields">
            {['c1', 'c2', 'c3', 'c4', 'c5'].map((k, i) => vf(k, `Kundendaten Zeile ${i + 1}`))}
          </div>
        </div>
      )}
      {err && <div className="alert">{err}</div>}
      <button className="btn primary" style={{ marginTop: 16 }} disabled={busy}>
        {busy ? 'Wird erstellt…' : type === 'paket' ? 'Paket anlegen' : 'Brief anlegen'}
      </button>
    </form>
  );
}

function Details({ id, actor, onBack }) {
  const [s, setS] = useState(undefined);
  const [codes, setCodes] = useState({});
  const [status, setSt] = useState('');
  const [note, setNote] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => watchShipment(id, setS, (e) => setErr(e.code)), [id]);
  useEffect(() => {
    if (s?.number) qrDataUrl(s.number, 220).then((qr) => setCodes({ qr, bar: barcodeDataUrl(s.number) }));
  }, [s?.number]);

  if (s === undefined) return <p>Lade…</p>;
  if (!s) return <><button className="btn" onClick={onBack}>← Zurück</button><p>Sendung nicht gefunden.</p></>;

  const download = async (kind) => {
    setBusy(true); setErr('');
    try {
      const logo = await loadLogoDataUrl();
      if (kind === 'label') saveBlob(pdfBlob(await labelPdf(s, logo)), `Etikett-${s.number}.pdf`);
      if (kind === 'vda') saveBlob(pdfBlob(await vdaLabelPdf(s)), `VDA-Etikett-${s.number}.pdf`);
      if (kind === 'pack') saveBlob(pdfBlob(await packlistPdf(s, logo)), `Packliste-${s.number}.pdf`);
      if (kind === 'proof') saveBlob(pdfBlob(await proofPdf(s, s.delivery, s.signaturePng, logo)), `Zustellnachweis-${s.number}.pdf`);
    } catch (e) { setErr('Dokument konnte nicht erzeugt werden: ' + (e.code || e.message)); }
    setBusy(false);
  };
  const change = async () => {
    if (!status) return;
    setBusy(true); setErr('');
    try { await setStatus(s, status, actor, note); setNote(''); setSt(''); }
    catch (e) { setErr('Status konnte nicht geändert werden: ' + (e.code || e.message)); }
    setBusy(false);
  };

  return (
    <>
      <button className="btn" onClick={onBack}>← Zurück</button>
      <div className="row" style={{ margin: '16px 0' }}>
        <h1 style={{ margin: 0 }}>{s.number}</h1>
        <span className={`badge ${s.status}`}>{s.status}</span>
        <span className="muted">{s.type === 'paket' ? 'Paket' : 'Brief'} · Versand {s.shipDate || '–'}</span>
      </div>
      {err && <div className="alert">{err}</div>}
      <div className="grid two">
        <div className="card"><h3>Absender</h3>{[s.sender?.name, s.sender?.company, s.sender?.street, `${s.sender?.zip} ${s.sender?.city}`, s.sender?.country].filter(Boolean).map((l, i) => <div key={i}>{l}</div>)}</div>
        <div className="card"><h3>Empfänger</h3>{[s.recipient?.name, s.recipient?.company, s.recipient?.street, `${s.recipient?.zip} ${s.recipient?.city}`, s.recipient?.country].filter(Boolean).map((l, i) => <div key={i}>{l}</div>)}</div>
      </div>
      <div className="card" style={{ marginTop: 16 }}>
        <h3>Codes und Dokumente</h3>
        <div className="codes">
          {codes.qr && <img src={codes.qr} width="110" alt="QR" />}
          {codes.bar && <img src={codes.bar} height="60" alt="Barcode" />}
        </div>
        <div className="row" style={{ marginTop: 12 }}>
          <button className="btn" disabled={busy} onClick={() => download('label')}>Etikett (PDF)</button>
          {s.type === 'paket' && <button className="btn" disabled={busy} onClick={() => download('pack')}>Packliste (PDF)</button>}
          {s.vda && <button className="btn" disabled={busy} onClick={() => download('vda')}>VDA-Etikett (PDF)</button>}
          {s.signaturePng && s.delivery && <button className="btn primary" disabled={busy} onClick={() => download('proof')}>Zustellnachweis (PDF)</button>}
        </div>
      </div>
      {s.type === 'paket' && (
        <div className="card" style={{ marginTop: 16 }}>
          <h3>Paketinhalt</h3>
          <table>
            <thead><tr><th>Bezeichnung</th><th>Artikel-Nr.</th><th>Menge</th><th>Beschreibung</th></tr></thead>
            <tbody>{(s.items || []).map((i, k) => <tr key={k}><td>{i.name}</td><td>{i.articleNo || '–'}</td><td>{i.qty}</td><td>{i.description}</td></tr>)}</tbody>
          </table>
          <p className="muted">Gewicht {s.weightKg} kg · Maße {s.dims?.l}×{s.dims?.w}×{s.dims?.h} cm</p>
        </div>
      )}
      {s.vda && (
        <div className="card" style={{ marginTop: 16 }}>
          <h3>VDA-Daten</h3>
          <p className="muted">Packstück-ID: <b>{vdaPackId(s).display}</b></p>
          <table>
            <tbody>
              {[
                ['Lieferschein', s.vda.deliveryNote], ['Lieferantennummer', s.vda.supplierNo], ['Werk / Abladestelle / Lagerort', s.vda.plant],
                ['Sachnummer', `${s.vda.partNo} ${s.vda.partName}`], ['Menge', s.vda.qty], ['Netto / Brutto kg', `${s.vda.netKg} / ${s.vda.grossKg}`],
                ['Packmitteltyp', s.vda.packType], ['Charge', s.vda.batch || '–'], ['ETA', s.vda.eta ? s.vda.eta.replace('T', ' ') : '–'],
              ].map(([k, v]) => <tr key={k}><td className="muted">{k}</td><td>{v}</td></tr>)}
            </tbody>
          </table>
        </div>
      )}
      {s.delivery && (
        <div className="card" style={{ marginTop: 16 }}>
          <h3>Zustellung</h3>
          <div>Empfangen von: <b>{s.delivery.receiverName}</b></div>
          <div>Zusteller: {s.delivery.courier} · {s.delivery.atLabel}</div>
        </div>
      )}
      <div className="card" style={{ marginTop: 16 }}>
        <h3>Status ändern</h3>
        <div className="row">
          <select style={{ maxWidth: 260 }} value={status} onChange={(e) => setSt(e.target.value)}>
            <option value="">Status wählen…</option>
            {STATUSES.filter((x) => x !== s.status).map((x) => <option key={x}>{x}</option>)}
          </select>
          <input style={{ maxWidth: 320 }} placeholder="Notiz (optional)" value={note} onChange={(e) => setNote(e.target.value)} />
          <button className="btn primary" disabled={!status || busy} onClick={change}>Speichern</button>
        </div>
        <h3 style={{ marginTop: 20 }}>Verlauf</h3>
        <ul className="hist">
          {[...(s.history || [])].reverse().map((h, i) => (
            <li key={i}><span className={`badge ${h.status}`}>{h.status}</span> {fmtDate(h.at)} · {h.by}{h.note ? ` – ${h.note}` : ''}</li>
          ))}
        </ul>
      </div>
    </>
  );
}
