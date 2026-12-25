import { useEffect, useState } from 'react';
import type { Settings as SettingsT, User } from '../../../shared/types';
import { api, ROLE_LABELS, dateTime } from '../lib/api';
import { Empty, Field, Loading, Modal, Select, Tabs, TextInput, useToast } from '../components/ui';

export default function Settings({ user, onShopName }: { user: User; onShopName: (n: string) => void }) {
  const toast = useToast();
  const [tab, setTab] = useState<'shop' | 'backup' | 'users' | 'me'>('shop');
  const [settings, setSettings] = useState<SettingsT | null>(null);
  const [users, setUsers] = useState<User[]>([]);
  const [backups, setBackups] = useState<any[]>([]);
  const [info, setInfo] = useState<any>(null);
  const [newUser, setNewUser] = useState<any | null>(null);
  const [pw, setPw] = useState<{ id: number | null; value: string }>({ id: null, value: '' });
  const [myPw, setMyPw] = useState({ old: '', next: '' });

  const load = async () => {
    try {
      const s = await api.settings.get();
      setSettings(s);
      setInfo(await api.app.info());
      if (user.role === 'manager') {
        setUsers(await api.users.list());
        setBackups(await api.settings.listBackups());
      }
    } catch (e: any) {
      toast.push('err', e.message);
    }
  };

  useEffect(() => { load(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, []);

  if (!settings) return <Loading />;

  const set = (k: string, v: string) => setSettings({ ...settings, [k]: v } as SettingsT);

  const save = async () => {
    try {
      const s = await api.settings.save(settings as any);
      setSettings(s);
      onShopName(s.shop_name);
      toast.push('ok', 'الإعدادات اتحفظت');
    } catch (e: any) {
      toast.push('err', e?.message || 'تعذر الحفظ');
    }
  };

  const pickFolder = async () => {
    const folder = await api.app.pickFolder();
    if (folder) set('backup_folder', folder);
  };

  const backupNow = async () => {
    try {
      await api.settings.save(settings as any);
      const res = await api.settings.backupNow(settings.backup_folder);
      toast.push('ok', 'نسخة احتياطية اتعملت');
      setBackups(await api.settings.listBackups());
    } catch (e: any) {
      toast.push('err', e?.message || 'تعذر النسخ');
    }
  };

  const createUser = async () => {
    if (!newUser) return;
    try {
      await api.users.create(newUser);
      toast.push('ok', 'المستخدم اتضاف');
      setNewUser(null);
      setUsers(await api.users.list());
    } catch (e: any) {
      toast.push('err', e?.message || 'تعذر الإضافة');
    }
  };

  const savePassword = async () => {
    if (!pw.id) return;
    try {
      await api.users.setPassword(pw.id, pw.value);
      toast.push('ok', 'الباسورد اتغير');
      setPw({ id: null, value: '' });
    } catch (e: any) {
      toast.push('err', e?.message || 'تعذر التغيير');
    }
  };

  const changeMy = async () => {
    try {
      await api.auth.changePassword(myPw.old, myPw.next);
      toast.push('ok', 'الباسورد اتغير');
      setMyPw({ old: '', next: '' });
    } catch (e: any) {
      toast.push('err', e?.message || 'تعذر التغيير');
    }
  };

  return (
    <div className="page">
      <Tabs
        value={tab}
        onChange={setTab}
        items={[
          { key: 'shop', label: 'بيانات المحل' },
          { key: 'backup', label: 'النسخ الاحتياطي' },
          ...(user.role === 'manager' ? [{ key: 'users' as const, label: 'المستخدمين' }] : []),
          { key: 'me', label: 'حسابي' },
        ]}
      />

      {tab === 'shop' ? (
        <div className="card">
          <div className="card-head"><h3>بيانات المحل (بتظهر على الفواتير والإيصالات)</h3></div>
          <div className="card-body" style={{ display: 'grid', gap: 12 }}>
            <div className="grid grid-2">
              <Field label="اسم المحل"><TextInput value={settings.shop_name} onChange={(e) => set('shop_name', e.target.value)} /></Field>
              <Field label="رقم التليفون"><TextInput value={settings.shop_phone} onChange={(e) => set('shop_phone', e.target.value)} /></Field>
              <Field label="العنوان"><TextInput value={settings.shop_address} onChange={(e) => set('shop_address', e.target.value)} /></Field>
              <Field label="العملة"><TextInput value={settings.currency} onChange={(e) => set('currency', e.target.value)} /></Field>
              <Field label="الضمان الافتراضي (يوم)"><TextInput type="number" value={settings.default_warranty_days} onChange={(e) => set('default_warranty_days', e.target.value)} /></Field>
              <Field label="نوع العمولة الافتراضي">
                <Select value={settings.default_commission_type} onChange={(e) => set('default_commission_type', e.target.value)}>
                  <option value="percent">نسبة %</option>
                  <option value="fixed">مبلغ ثابت</option>
                  <option value="none">بدون</option>
                </Select>
              </Field>
              <Field label="قيمة العمولة الافتراضية"><TextInput type="number" value={settings.default_commission_value} onChange={(e) => set('default_commission_value', e.target.value)} /></Field>
            </div>
            <Field label="ملاحظات أسفل الفاتورة"><TextInput value={settings.invoice_footer} onChange={(e) => set('invoice_footer', e.target.value)} /></Field>
            <div className="row"><button className="btn btn-primary" onClick={save}>حفظ الإعدادات</button></div>
          </div>
        </div>
      ) : null}

      {tab === 'backup' ? (
        <>
          <div className="card">
            <div className="card-head"><h3>النسخ الاحتياطي اليومي</h3></div>
            <div className="card-body" style={{ display: 'grid', gap: 12 }}>
              <div className="alert alert-info small">
                البرنامج بيعمل نسخة من قاعدة البيانات كل يوم في الوقت اللي تحدده. اختار فولدر على درايف تاني (D أو فلاشة) مش على نفس درايف النظام.
              </div>
              <Field label="فولدر النسخ">
                <div className="row">
                  <TextInput value={settings.backup_folder} onChange={(e) => set('backup_folder', e.target.value)} placeholder="D:\\PhoneShopBackup" />
                  <button className="btn" onClick={pickFolder}>اختار فولدر</button>
                </div>
              </Field>
              <div className="grid grid-3">
                <Field label="وقت النسخ اليومي"><TextInput type="time" value={settings.backup_time} onChange={(e) => set('backup_time', e.target.value)} /></Field>
                <Field label="الاحتفاظ بالنسخ (يوم)"><TextInput type="number" value={settings.backup_keep_days} onChange={(e) => set('backup_keep_days', e.target.value)} /></Field>
                <Field label="مسار قاعدة البيانات"><TextInput value={info?.db_path || ''} readOnly /></Field>
              </div>
              <div className="row">
                <button className="btn btn-primary" onClick={save}>حفظ</button>
                <button className="btn btn-teal" onClick={backupNow}>نسخ احتياطي الآن</button>
                <button className="btn" onClick={() => api.app.openFolder(settings.backup_folder)}>فتح الفولدر</button>
              </div>
            </div>
          </div>

          <div className="card">
            <div className="card-head"><h3>النسخ الموجودة</h3></div>
            <div className="table-wrap">
              <table className="tbl">
                <thead><tr><th>الملف</th><th>الحجم</th><th>التاريخ</th></tr></thead>
                <tbody>
                  {backups.map((b) => (
                    <tr key={b.name}><td className="mono small">{b.name}</td><td className="num">{(b.size / 1024).toFixed(0)} KB</td><td className="small">{dateTime(b.mtime)}</td></tr>
                  ))}
                </tbody>
              </table>
              {backups.length === 0 ? <Empty text="مفيش نسخ في الفولدر ده" /> : null}
            </div>
          </div>
        </>
      ) : null}

      {tab === 'users' ? (
        <div className="card">
          <div className="card-head">
            <h3>المستخدمين والصلاحيات</h3>
            <div className="spacer" />
            <button className="btn btn-primary btn-sm" onClick={() => setNewUser({ username: '', full_name: '', role: 'cashier', password: '' })}>+ مستخدم</button>
          </div>
          <div className="table-wrap">
            <table className="tbl">
              <thead><tr><th>الاسم</th><th>اسم المستخدم</th><th>الدور</th><th>الموبايل</th><th>الحالة</th><th /></tr></thead>
              <tbody>
                {users.map((u) => (
                  <tr key={u.id}>
                    <td className="strong">{u.full_name}</td>
                    <td className="mono">{u.username}</td>
                    <td><span className="badge b-role">{ROLE_LABELS[u.role]}</span></td>
                    <td className="num small">{u.phone || '—'}</td>
                    <td>{u.active ? <span className="badge b-paid">شغال</span> : <span className="badge b-unpaid">موقوف</span>}</td>
                    <td>
                      <div className="row" style={{ gap: 4 }}>
                        <button className="btn btn-ghost btn-sm" onClick={() => setPw({ id: u.id, value: '' })}>باسورد</button>
                        <button
                          className="btn btn-ghost btn-sm"
                          onClick={async () => {
                            await api.users.update(u.id, { active: !u.active });
                            setUsers(await api.users.list());
                          }}
                        >
                          {u.active ? 'إيقاف' : 'تفعيل'}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      {tab === 'me' ? (
        <div className="card">
          <div className="card-head"><h3>حسابي</h3></div>
          <div className="card-body" style={{ display: 'grid', gap: 12, maxWidth: 460 }}>
            <div className="alert alert-info small">مسجل دخول باسم <b>{user.full_name}</b> ({ROLE_LABELS[user.role]})</div>
            <Field label="الباسورد الحالي"><TextInput type="password" value={myPw.old} onChange={(e) => setMyPw({ ...myPw, old: e.target.value })} /></Field>
            <Field label="الباسورد الجديد"><TextInput type="password" value={myPw.next} onChange={(e) => setMyPw({ ...myPw, next: e.target.value })} /></Field>
            <button className="btn btn-primary" onClick={changeMy}>تغيير الباسورد</button>
            {info ? <div className="small muted">إصدار البرنامج {info.version} • قاعدة البيانات: {info.db_path}</div> : null}
          </div>
        </div>
      ) : null}

      {newUser ? (
        <Modal
          title="مستخدم جديد"
          onClose={() => setNewUser(null)}
          size="narrow"
          footer={<><button className="btn btn-primary" onClick={createUser}>إضافة</button><button className="btn" onClick={() => setNewUser(null)}>إلغاء</button></>}
        >
          <Field label="الاسم الكامل *"><TextInput value={newUser.full_name} onChange={(e) => setNewUser({ ...newUser, full_name: e.target.value })} /></Field>
          <Field label="اسم المستخدم *"><TextInput value={newUser.username} onChange={(e) => setNewUser({ ...newUser, username: e.target.value })} /></Field>
          <Field label="الدور">
            <Select value={newUser.role} onChange={(e) => setNewUser({ ...newUser, role: e.target.value })}>
              <option value="manager">مدير</option>
              <option value="cashier">كاشير</option>
              <option value="technician">فني</option>
            </Select>
          </Field>
          <Field label="الموبايل"><TextInput value={newUser.phone || ''} onChange={(e) => setNewUser({ ...newUser, phone: e.target.value })} /></Field>
          <Field label="الباسورد *" hint="6 حروف على الأقل"><TextInput type="password" value={newUser.password} onChange={(e) => setNewUser({ ...newUser, password: e.target.value })} /></Field>
        </Modal>
      ) : null}

      {pw.id ? (
        <Modal
          title="تغيير باسورد المستخدم"
          onClose={() => setPw({ id: null, value: '' })}
          size="narrow"
          footer={<><button className="btn btn-primary" onClick={savePassword}>حفظ</button><button className="btn" onClick={() => setPw({ id: null, value: '' })}>إلغاء</button></>}
        >
          <Field label="الباسورد الجديد" hint="6 حروف على الأقل"><TextInput type="password" value={pw.value} onChange={(e) => setPw({ ...pw, value: e.target.value })} /></Field>
        </Modal>
      ) : null}
    </div>
  );
}
