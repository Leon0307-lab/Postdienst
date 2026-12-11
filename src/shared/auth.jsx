import { useEffect, useState } from 'react';
import { onAuthStateChanged, signInWithEmailAndPassword, signOut } from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import { auth, db } from './firebase.js';

// Liefert { user, role, loading }. Rolle kommt aus users/{uid}.role ('admin' | 'zusteller')
export function useAuth() {
  const [state, setState] = useState({ user: null, role: null, name: '', loading: true });
  useEffect(
    () =>
      onAuthStateChanged(auth, async (user) => {
        if (!user) return setState({ user: null, role: null, name: '', loading: false });
        try {
          const snap = await getDoc(doc(db, 'users', user.uid));
          const d = snap.exists() ? snap.data() : {};
          setState({
            user,
            role: d.role || null,
            name: d.name || user.displayName || user.email,
            loading: false,
          });
        } catch {
          setState({ user, role: null, name: user.email, loading: false });
        }
      }),
    [],
  );
  return state;
}

export const login = (email, password) => signInWithEmailAndPassword(auth, email, password);
export const logout = () => signOut(auth);

export function LoginForm({ title, subtitle, onError }) {
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setErr('');
    try {
      await login(email, pw);
    } catch (ex) {
      setErr(
        ex.code === 'auth/network-request-failed'
          ? 'Keine Internetverbindung.'
          : 'Anmeldung fehlgeschlagen. E-Mail oder Passwort prüfen.',
      );
      onError?.(ex);
    }
    setBusy(false);
  };
  return (
    <div className="login-wrap">
      <form className="card login" onSubmit={submit}>
        <h1>{title}</h1>
        <p className="muted">{subtitle}</p>
        <label>E-Mail</label>
        <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" />
        <label>Passwort</label>
        <input type="password" required value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="current-password" />
        {err && <div className="alert">{err}</div>}
        <button className="btn primary big" disabled={busy}>{busy ? 'Anmelden…' : 'Anmelden'}</button>
      </form>
    </div>
  );
}
