import { useCallback, useEffect, useState } from 'react';
import type { User } from '../../shared/types';
import { api, ROLE_LABELS } from './lib/api';
import { ToastProvider } from './components/ui';
import Icon from './components/Icon';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import Orders from './pages/Orders';
import Intake from './pages/Intake';
import Customers from './pages/Customers';
import Parts from './pages/Parts';
import Products from './pages/Products';
import Pos from './pages/Pos';
import Purchases from './pages/Purchases';
import Invoices from './pages/Invoices';
import UsedDevices from './pages/UsedDevices';
import Warranties from './pages/Warranties';
import Commissions from './pages/Commissions';
import Reports from './pages/Reports';
import Settings from './pages/Settings';

export type PageKey =
  | 'dashboard' | 'intake' | 'orders' | 'customers' | 'pos' | 'products' | 'parts'
  | 'used' | 'purchases' | 'invoices' | 'warranties' | 'commissions' | 'reports' | 'settings';

const NAV: { group: string; items: { key: PageKey; label: string; icon: string; roles: string[] }[] }[] = [
  {
    group: 'المعمل',
    items: [
      { key: 'dashboard', label: 'الرئيسية', icon: 'home', roles: ['manager', 'cashier', 'technician'] },
      { key: 'intake', label: 'استلام جهاز', icon: 'inbox', roles: ['manager', 'cashier'] },
      { key: 'orders', label: 'أوامر الصيانة', icon: 'tools', roles: ['manager', 'cashier', 'technician'] },
      { key: 'customers', label: 'العملاء', icon: 'users', roles: ['manager', 'cashier'] },
    ],
  },
  {
    group: 'المخزون والبيع',
    items: [
      { key: 'pos', label: 'البيع السريع', icon: 'cart', roles: ['manager', 'cashier'] },
      { key: 'products', label: 'المنتجات', icon: 'tag', roles: ['manager', 'cashier'] },
      { key: 'parts', label: 'قطع الغيار', icon: 'box', roles: ['manager', 'cashier'] },
      { key: 'purchases', label: 'المشتريات', icon: 'truck', roles: ['manager'] },
      { key: 'used', label: 'بيع المستعمل', icon: 'phone', roles: ['manager', 'cashier'] },
      { key: 'invoices', label: 'الفواتير', icon: 'receipt', roles: ['manager', 'cashier'] },
      { key: 'warranties', label: 'الضمان', icon: 'shield', roles: ['manager', 'cashier', 'technician'] },
    ],
  },
  {
    group: 'الإدارة',
    items: [
      { key: 'commissions', label: 'عمولات الفنيين', icon: 'cash', roles: ['manager'] },
      { key: 'reports', label: 'التقارير', icon: 'chart', roles: ['manager'] },
      { key: 'settings', label: 'الإعدادات', icon: 'gear', roles: ['manager'] },
    ],
  },
];

const TITLES: Record<PageKey, string> = {
  dashboard: 'الرئيسية',
  intake: 'استلام جهاز جديد',
  orders: 'أوامر الصيانة',
  customers: 'العملاء',
  pos: 'البيع السريع',
  products: 'المنتجات والإكسسوارات',
  parts: 'قطع الغيار',
  purchases: 'المشتريات والموردين',
  used: 'بيع المستعمل',
  invoices: 'الفواتير',
  warranties: 'الضمان',
  commissions: 'عمولات الفنيين',
  reports: 'التقارير',
  settings: 'الإعدادات',
};

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [page, setPage] = useState<PageKey>('dashboard');
  const [ready, setReady] = useState(false);
  const [shopName, setShopName] = useState('نظام المحل');
  const [clock, setClock] = useState(new Date());

  useEffect(() => {
    api.auth.me().then((u: User | null) => { if (u) setUser(u); }).catch(() => {}).finally(() => setReady(true));
    const t = setInterval(() => setClock(new Date()), 30_000);
    return () => clearInterval(t);
  }, []);

  const loadShop = useCallback(async () => {
    try {
      const s = await api.settings.get();
      setShopName(s.shop_name || 'نظام المحل');
    } catch { /* not logged in yet */ }
  }, []);

  useEffect(() => { if (user) loadShop(); }, [user, loadShop]);

  if (!ready) return <div className="empty" style={{ height: '100%' }}>لحظة...</div>;
  if (!user) {
    return (
      <ToastProvider>
        <Login onDone={(u) => { setUser(u); setPage('dashboard'); }} />
      </ToastProvider>
    );
  }

  const visible = NAV.map((g) => ({ ...g, items: g.items.filter((i) => i.roles.includes(user.role)) })).filter((g) => g.items.length);

  const logout = async () => {
    await api.auth.logout();
    setUser(null);
  };

  return (
    <ToastProvider>
      <div className="shell">
        <aside className="sidebar">
          <div className="brand">
            <div className="brand-mark"><Icon name="phone" size={20} /></div>
            <div>
              <div className="brand-name">{shopName}</div>
              <div className="brand-sub">إدارة الصيانة والمخزون</div>
            </div>
          </div>
          {visible.map((g) => (
            <div key={g.group}>
              <div className="nav-group-label">{g.group}</div>
              {g.items.map((it) => (
                <button key={it.key} className={`nav-item ${page === it.key ? 'active' : ''}`} onClick={() => setPage(it.key)}>
                  <span className="ico"><Icon name={it.icon} size={17} /></span>
                  <span>{it.label}</span>
                </button>
              ))}
            </div>
          ))}
          <div className="sidebar-foot">
            <div className="who">
              <div className="avatar">{user.full_name.slice(0, 1)}</div>
              <div>
                <div className="who-name">{user.full_name}</div>
                <div className="who-role">{ROLE_LABELS[user.role]}</div>
              </div>
              <button className="btn btn-ghost btn-sm" style={{ marginInlineStart: 'auto', color: '#9fb3cd' }} title="خروج" onClick={logout}><Icon name="logout" size={16} /></button>
            </div>
          </div>
        </aside>

        <div className="main">
          <header className="topbar">
            <div>
              <h1>{TITLES[page]}</h1>
              <div className="crumb">{shopName}</div>
            </div>
            <div className="topbar-right">
              <span className="clock">{clock.toLocaleDateString('ar-EG', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</span>
              <button className="btn btn-teal btn-sm" onClick={() => setPage('intake')} disabled={user.role === 'technician'}><Icon name="plus" size={15} /> استلام جهاز</button>
            </div>
          </header>

          <div className="content">
            {page === 'dashboard' && <Dashboard user={user} go={setPage} />}
            {page === 'intake' && <Intake user={user} go={setPage} />}
            {page === 'orders' && <Orders user={user} />}
            {page === 'customers' && <Customers user={user} />}
            {page === 'pos' && <Pos user={user} />}
            {page === 'products' && <Products user={user} />}
            {page === 'parts' && <Parts user={user} />}
            {page === 'purchases' && <Purchases user={user} />}
            {page === 'used' && <UsedDevices user={user} />}
            {page === 'invoices' && <Invoices user={user} />}
            {page === 'warranties' && <Warranties user={user} />}
            {page === 'commissions' && <Commissions user={user} />}
            {page === 'reports' && <Reports user={user} />}
            {page === 'settings' && <Settings user={user} onShopName={setShopName} />}
          </div>
        </div>
      </div>
    </ToastProvider>
  );
}
