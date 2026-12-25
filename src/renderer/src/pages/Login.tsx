import { useState } from 'react';
import type { User } from '../../../shared/types';
import { api } from '../lib/api';
import Icon from '../components/Icon';

export default function Login({ onDone }: { onDone: (u: User) => void }) {
  const [username, setUsername] = useState('admin');
  const [password, setPassword] = useState('admin123');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const user = await api.auth.login(username, password);
      onDone(user as User);
    } catch (err: any) {
      setError(err?.message || 'تعذر تسجيل الدخول');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="login-screen">
      <div className="login-card">
        <div className="brand">
          <div className="brand-mark" style={{ width: 46, height: 46 }}><Icon name="phone" size={24} /></div>
          <div>
            <div className="brand-name" style={{ fontSize: 17 }}>نظام إدارة محل الموبايلات</div>
            <div className="brand-sub">صيانة • مخزون • فواتير • مستعمل • ضمان</div>
          </div>
        </div>
        <form onSubmit={submit}>
          <h3>تسجيل الدخول</h3>
          <p className="muted small" style={{ marginTop: -8 }}>ادخل ببيانات حسابك في المحل</p>
          {error ? <div className="alert alert-err">{error}</div> : null}
          <div className="field">
            <label>اسم المستخدم</label>
            <input className="input" value={username} onChange={(e) => setUsername(e.target.value)} autoFocus />
          </div>
          <div className="field">
            <label>الباسورد</label>
            <input className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} />
          </div>
          <button className="btn btn-primary" type="submit" disabled={busy} style={{ marginTop: 4 }}>
            {busy ? 'جاري الدخول...' : 'دخول'}
          </button>
          <div className="demo-box">
            <b>حسابات تجريبية:</b><br />
            المدير: <b>admin</b> / <b>admin123</b><br />
            الكاشير: <b>cashier</b> / <b>cashier123</b><br />
            الفني: <b>tech1</b> / <b>tech123</b>
          </div>
        </form>
      </div>
    </div>
  );
}
