import {
  collection, doc, getDocs, limit, onSnapshot, orderBy, query, runTransaction,
  serverTimestamp, Timestamp, updateDoc, where,
} from 'firebase/firestore';
import { getBlob, getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import { db, storage } from './firebase.js';

export const STATUSES = [
  'Erstellt', 'In Bearbeitung', 'Versandbereit', 'Unterwegs',
  'Zugestellt', 'Zustellung fehlgeschlagen', 'Storniert',
];

export const fmtDate = (v) => {
  if (!v) return '–';
  const d = v.toDate ? v.toDate() : new Date(v);
  return d.toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' });
};

// Sendungsnummer PD-JJJJ-NNNNNN über transaktionssicheren Zähler
export async function createShipment(data, actor) {
  const counterRef = doc(db, 'settings', 'counter');
  const year = new Date().getFullYear();
  const newRef = doc(collection(db, 'shipments'));
  let number;
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(counterRef);
    const cur = snap.exists() ? snap.data() : {};
    const n = (cur.year === year ? cur.value : 0) + 1;
    number = `PD-${year}-${String(n).padStart(6, '0')}`;
    tx.set(counterRef, { year, value: n });
    tx.set(newRef, {
      ...data,
      number,
      status: 'Erstellt',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: actor.name,
      createdByUid: actor.uid,
      history: [{ status: 'Erstellt', at: Timestamp.now(), by: actor.name, uid: actor.uid, note: 'Sendung angelegt' }],
    });
  });
  return { id: newRef.id, number };
}

export function watchShipments(cb, onErr) {
  const q = query(collection(db, 'shipments'), orderBy('createdAt', 'desc'), limit(500));
  return onSnapshot(q, (s) => cb(s.docs.map((d) => ({ id: d.id, ...d.data() }))), onErr);
}

export function watchShipment(id, cb, onErr) {
  return onSnapshot(doc(db, 'shipments', id), (d) => cb(d.exists() ? { id: d.id, ...d.data() } : null), onErr);
}

export async function findByNumber(number) {
  const q = query(collection(db, 'shipments'), where('number', '==', number.trim().toUpperCase()), limit(1));
  const s = await getDocs(q);
  return s.empty ? null : { id: s.docs[0].id, ...s.docs[0].data() };
}

export async function setStatus(shipment, status, actor, note = '', extra = {}) {
  const history = [
    ...(shipment.history || []),
    { status, at: Timestamp.now(), by: actor.name, uid: actor.uid, note },
  ];
  await updateDoc(doc(db, 'shipments', shipment.id), { status, history, updatedAt: serverTimestamp(), ...extra });
}

// ---- Storage-Hilfen ----
export async function uploadBlob(path, blob, contentType) {
  const r = ref(storage, path);
  await uploadBytes(r, blob, { contentType });
  return path;
}
export const downloadUrl = (path) => getDownloadURL(ref(storage, path));
export const fetchBlob = (path) => getBlob(ref(storage, path));

export const blobToDataUrl = (blob) =>
  new Promise((res, rej) => {
    const fr = new FileReader();
    fr.onload = () => res(fr.result);
    fr.onerror = rej;
    fr.readAsDataURL(blob);
  });

// ---- Logo (settings/branding.logoPath) ----
export function watchBranding(cb) {
  return onSnapshot(doc(db, 'settings', 'branding'), (d) => cb(d.exists() ? d.data() : {}), () => cb({}));
}
// Standard-Logo liegt unter /logo.png; ein im Verwaltungsportal hochgeladenes Logo hat Vorrang
export const DEFAULT_LOGO = '/logo.png';
export async function loadLogoDataUrl(logoPath) {
  try {
    if (logoPath) return await blobToDataUrl(await fetchBlob(logoPath));
  } catch { /* Fallback auf Standard-Logo */ }
  try {
    return await blobToDataUrl(await (await fetch(DEFAULT_LOGO)).blob());
  } catch {
    return null;
  }
}
