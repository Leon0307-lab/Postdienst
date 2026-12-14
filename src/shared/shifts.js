import {
  addDoc, arrayUnion, collection, doc, getDocs, limit, onSnapshot, orderBy, query,
  serverTimestamp, Timestamp, updateDoc, where,
} from 'firebase/firestore';
import { db } from './firebase.js';
import { toMs } from './shiftmath.js';

export const dayKey = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const rows = (s) => s.docs.map((d) => ({ id: d.id, ...d.data() }));
const shiftRef = (s) => doc(db, 'shifts', s.id);
const closeLastBreak = (s) => {
  const b = [...(s.breaks || [])];
  const i = b.length - 1;
  if (i >= 0 && !b[i].end) b[i] = { ...b[i], end: Timestamp.now() };
  return b;
};

// ---- Zusteller ----
export function watchOpenShift(uid, cb, onErr) {
  const q = query(collection(db, 'shifts'), where('uid', '==', uid), where('open', '==', true));
  return onSnapshot(q, (s) => cb(rows(s)[0] || null), onErr);
}
export function watchTodayShifts(uid, cb, onErr) {
  const q = query(collection(db, 'shifts'), where('uid', '==', uid), where('day', '==', dayKey()));
  return onSnapshot(q, (s) => cb(rows(s).sort((a, b) => toMs(a.startedAt) - toMs(b.startedAt))), onErr);
}
export async function startShift(actor, { mode, vehicle, kmStart }) {
  const open = await getDocs(query(collection(db, 'shifts'), where('uid', '==', actor.uid), where('open', '==', true)));
  if (!open.empty) return open.docs[0].id;
  const ref = await addDoc(collection(db, 'shifts'), {
    uid: actor.uid, name: actor.name, open: true, status: 'aktiv', day: dayKey(),
    mode, vehicle: mode === 'fahrzeug' ? vehicle : '', kmStart: mode === 'fahrzeug' ? Number(kmStart) : null, kmEnd: null,
    startedAt: Timestamp.now(), endedAt: null, breaks: [], events: [], note: '', updatedAt: serverTimestamp(),
  });
  return ref.id;
}
export const startBreak = (s) =>
  updateDoc(shiftRef(s), { status: 'pause', breaks: [...(s.breaks || []), { start: Timestamp.now(), end: null }], updatedAt: serverTimestamp() });
export const endBreak = (s) =>
  updateDoc(shiftRef(s), { status: 'aktiv', breaks: closeLastBreak(s), updatedAt: serverTimestamp() });
export const endShift = (s, { kmEnd, note }) =>
  updateDoc(shiftRef(s), {
    open: false, status: 'beendet', endedAt: Timestamp.now(), breaks: closeLastBreak(s),
    kmEnd: s.mode === 'fahrzeug' ? Number(kmEnd) : null, note: note || '', updatedAt: serverTimestamp(),
  });
// Ereignis in der Schicht protokollieren (zugestellt, fehlgeschlagen, vorfall)
export const logEvent = (s, ev) =>
  updateDoc(shiftRef(s), { events: arrayUnion({ ...ev, at: Timestamp.now() }), updatedAt: serverTimestamp() });

// ---- Vorfälle ----
export const createIncident = (actor, shift, { type, number, note }) =>
  addDoc(collection(db, 'incidents'), {
    uid: actor.uid, name: actor.name, shiftId: shift?.id || '', type, number: number || '', note: note || '',
    status: 'offen', at: Timestamp.now(), createdAt: serverTimestamp(),
  });
export function watchMyIncidents(uid, cb, onErr) {
  const q = query(collection(db, 'incidents'), where('uid', '==', uid));
  return onSnapshot(q, (s) => cb(rows(s).sort((a, b) => toMs(b.at) - toMs(a.at)).slice(0, 30)), onErr);
}

// ---- Verwaltung ----
export const watchOpenShifts = (cb, onErr) =>
  onSnapshot(query(collection(db, 'shifts'), where('open', '==', true)), (s) => cb(rows(s)), onErr);
export const watchRecentShifts = (cb, onErr) =>
  onSnapshot(query(collection(db, 'shifts'), orderBy('startedAt', 'desc'), limit(60)), (s) => cb(rows(s)), onErr);
export const watchIncidents = (cb, onErr) =>
  onSnapshot(query(collection(db, 'incidents'), orderBy('createdAt', 'desc'), limit(60)), (s) => cb(rows(s)), onErr);
export const setIncidentStatus = (id, status) =>
  updateDoc(doc(db, 'incidents', id), { status, updatedAt: serverTimestamp() });
