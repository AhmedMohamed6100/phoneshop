import { useEffect, useState } from 'react';
import type { Customer, User } from '../../../shared/types';
import { api } from '../lib/api';
import { Field, Modal, Select, TextArea, TextInput, useToast } from '../components/ui';
import SignaturePad from '../components/SignaturePad';
import type { PageKey } from '../App';

const BRANDS = ['Apple', 'Samsung', 'Xiaomi', 'Oppo', 'Vivo', 'Realme', 'Honor', 'Huawei', 'Infinix', 'Tecno', 'Nokia', 'أخرى'];
const ACCESSORIES = ['شاحن', 'كابل', 'كفر', 'سماعة', 'شريحة', 'ميموري', 'العلبة'];

export default function Intake({ user, go }: { user: User; go: (p: PageKey) => void }) {
  const toast = useToast();
  const [techs, setTechs] = useState<{ id: number; full_name: string }[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [picked, setPicked] = useState<Customer | null>(null);
  const [search, setSearch] = useState('');

  const [form, setForm] = useState({
    name: '', phone: '', address: '',
    brand: 'Apple', model: '', imei: '', color: '', storage: '',
    accessories: [] as string[], condition: '', lock_type: 'none', lock_note: '',
    fault: '', diagnosis: '', technician_id: '', priority: 'normal',
    labor: '', deposit: '', promised: '', warranty: '30',
    commission_type: 'percent', commission_value: '10', notes: '',
  });
  const [signature, setSignature] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ order_no: string; id: number } | null>(null);

  useEffect(() => {
    api.users.technicians().then(setTechs).catch(() => {});
  }, []);

  useEffect(() => {
    if (!search.trim()) { setCustomers([]); return; }
    const t = setTimeout(() => {
      api.customers.list(search).then((rows: Customer[]) => setCustomers(rows.slice(0, 6))).catch(() => {});
    }, 220);
    return () => clearTimeout(t);
  }, [search]);

  const set = (k: string, v: any) => setForm((f) => ({ ...f, [k]: v }));

  const toggleAcc = (a: string) =>
    setForm((f) => ({ ...f, accessories: f.accessories.includes(a) ? f.accessories.filter((x) => x !== a) : [...f.accessories, a] }));

  const submit = async () => {
    if (!picked && (!form.name.trim() || !form.phone.trim())) {
      toast.push('err', 'اكتب اسم العميل ورقم الموبايل');
      return;
    }
    if (!form.model.trim()) { toast.push('err', 'اكتب موديل الجهاز'); return; }
    if (!form.fault.trim()) { toast.push('err', 'اكتب وصف العطل'); return; }
    setBusy(true);
    try {
      const order = await api.orders.create({
        customer_id: picked ? picked.id : null,
        customer: picked ? undefined : { name: form.name, phone: form.phone, address: form.address },
        device: {
          brand: form.brand,
          model: form.model + (form.storage ? ` ${form.storage}` : ''),
          imei: form.imei,
          color: form.color,
          accessories: form.accessories,
          condition_notes: form.condition,
          lock_type: form.lock_type,
          lock_note: form.lock_note,
        },
        fault_desc: form.fault,
        diagnosis: form.diagnosis,
        technician_id: form.technician_id ? Number(form.technician_id) : null,
        priority: form.priority,
        labor_price: Number(form.labor || 0),
        deposit: Number(form.deposit || 0),
        promised_at: form.promised || undefined,
        warranty_days: Number(form.warranty || 0),
        commission_type: form.commission_type,
        commission_value: Number(form.commission_value || 0),
        notes: form.notes,
        signature,
      });
      setDone({ order_no: order.order_no, id: order.id });
    } catch (err: any) {
      toast.push('err', err?.message || 'تعذر حفظ الاستلام');
    } finally {
      setBusy(false);
    }
  };

  const reset = () => {
    setForm({
      name: '', phone: '', address: '', brand: 'Apple', model: '', imei: '', color: '', storage: '',
      accessories: [], condition: '', lock_type: 'none', lock_note: '', fault: '', diagnosis: '',
      technician_id: '', priority: 'normal', labor: '', deposit: '', promised: '', warranty: '30',
      commission_type: 'percent', commission_value: '10', notes: '',
    });
    setPicked(null);
    setSearch('');
    setSignature(null);
    setDone(null);
  };

  return (
    <div className="page">
      <div className="alert alert-info">
        املأ بيانات العميل والجهاز، سجّل الملحقات والتوقيع، وبعدها اطبع إيصال الاستلام من شاشة أوامر الصيانة.
      </div>

      <div className="grid" style={{ gridTemplateColumns: '1fr 1fr' }}>
        <div className="card">
          <div className="card-head"><h3>١. العميل</h3></div>
          <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {picked ? (
              <div className="alert alert-info" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span>عميل مسجل: <b>{picked.name}</b> — {picked.phone}</span>
                <button className="btn btn-ghost btn-sm" onClick={() => setPicked(null)}>تغيير</button>
              </div>
            ) : (
              <>
                <Field label="دوّر على عميل قديم (بالاسم أو الرقم)">
                  <div className="search">
                    <input className="input" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="مثال: 01012345678" />
                  </div>
                </Field>
                {customers.length > 0 ? (
                  <div className="card" style={{ boxShadow: 'none' }}>
                    {customers.map((c) => (
                      <div
                        key={c.id}
                        className="row"
                        style={{ padding: '8px 12px', borderBottom: '1px solid #f0f3f8', cursor: 'pointer', justifyContent: 'space-between' }}
                        onClick={() => { setPicked(c); setCustomers([]); setSearch(''); }}
                      >
                        <span>{c.name}</span>
                        <span className="muted small num">{c.phone}</span>
                      </div>
                    ))}
                  </div>
                ) : null}
                <div className="grid grid-2">
                  <Field label="اسم العميل *"><TextInput value={form.name} onChange={(e) => set('name', e.target.value)} placeholder="محمد أحمد" /></Field>
                  <Field label="رقم الموبايل *"><TextInput value={form.phone} onChange={(e) => set('phone', e.target.value)} placeholder="01000000000" /></Field>
                </div>
                <Field label="العنوان (اختياري)"><TextInput value={form.address} onChange={(e) => set('address', e.target.value)} /></Field>
              </>
            )}
          </div>
        </div>

        <div className="card">
          <div className="card-head"><h3>٢. الجهاز والملحقات</h3></div>
          <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className="grid grid-2">
              <Field label="الماركة">
                <Select value={form.brand} onChange={(e) => set('brand', e.target.value)}>
                  {BRANDS.map((b) => <option key={b}>{b}</option>)}
                </Select>
              </Field>
              <Field label="الموديل *"><TextInput value={form.model} onChange={(e) => set('model', e.target.value)} placeholder="iPhone 11" /></Field>
              <Field label="IMEI / Serial"><TextInput value={form.imei} onChange={(e) => set('imei', e.target.value)} className="mono" /></Field>
              <Field label="السعة"><TextInput value={form.storage} onChange={(e) => set('storage', e.target.value)} placeholder="128GB" /></Field>
              <Field label="اللون"><TextInput value={form.color} onChange={(e) => set('color', e.target.value)} /></Field>
              <Field label="قفل الجهاز">
                <Select value={form.lock_type} onChange={(e) => set('lock_type', e.target.value)}>
                  <option value="none">مفتوح</option>
                  <option value="passcode">باسورد</option>
                  <option value="pattern">نمط</option>
                  <option value="icloud">iCloud / حساب</option>
                </Select>
              </Field>
            </div>
            {form.lock_type !== 'none' ? (
              <Field label="الباسورد / ملاحظة القفل" hint="ده بيتكتب في الإيصال عشان الفني يفتح الجهاز">
                <TextInput value={form.lock_note} onChange={(e) => set('lock_note', e.target.value)} />
              </Field>
            ) : null}
            <Field label="الملحقات المستلمة">
              <div className="row" style={{ gap: 8 }}>
                {ACCESSORIES.map((a) => (
                  <button
                    key={a}
                    type="button"
                    className={`btn btn-sm ${form.accessories.includes(a) ? 'btn-teal' : ''}`}
                    onClick={() => toggleAcc(a)}
                  >
                    {form.accessories.includes(a) ? '✓ ' : ''}{a}
                  </button>
                ))}
              </div>
            </Field>
            <Field label="حالة الجهاز الظاهرية"><TextInput value={form.condition} onChange={(e) => set('condition', e.target.value)} placeholder="خدوش خفيفة على الظهر" /></Field>
          </div>
        </div>
      </div>

      <div className="grid" style={{ gridTemplateColumns: '1.4fr 1fr' }}>
        <div className="card">
          <div className="card-head"><h3>٣. العطل والتسعير</h3></div>
          <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <Field label="وصف العطل (بكلام العميل) *">
              <TextArea value={form.fault} onChange={(e) => set('fault', e.target.value)} placeholder="الشاشة مكسورة واللمس مش شغال في النص" />
            </Field>
            <div className="grid grid-3">
              <Field label="الفني المسؤول">
                <Select value={form.technician_id} onChange={(e) => set('technician_id', e.target.value)}>
                  <option value="">بدون تحديد</option>
                  {techs.map((t) => <option key={t.id} value={t.id}>{t.full_name}</option>)}
                </Select>
              </Field>
              <Field label="الأولوية">
                <Select value={form.priority} onChange={(e) => set('priority', e.target.value)}>
                  <option value="normal">عادي</option>
                  <option value="urgent">مستعجل</option>
                </Select>
              </Field>
              <Field label="الاستلام المتوقع"><TextInput type="date" value={form.promised} onChange={(e) => set('promised', e.target.value)} /></Field>
              <Field label="قيمة الإصلاح (تقديري)"><TextInput type="number" value={form.labor} onChange={(e) => set('labor', e.target.value)} placeholder="0" /></Field>
              <Field label="عربون"><TextInput type="number" value={form.deposit} onChange={(e) => set('deposit', e.target.value)} placeholder="0" /></Field>
              <Field label="الضمان (يوم)"><TextInput type="number" value={form.warranty} onChange={(e) => set('warranty', e.target.value)} /></Field>
              <Field label="نوع عمولة الفني">
                <Select value={form.commission_type} onChange={(e) => set('commission_type', e.target.value)}>
                  <option value="percent">نسبة %</option>
                  <option value="fixed">مبلغ ثابت</option>
                  <option value="none">بدون</option>
                </Select>
              </Field>
              <Field label="قيمة العمولة">
                <TextInput type="number" value={form.commission_value} onChange={(e) => set('commission_value', e.target.value)} disabled={form.commission_type === 'none'} />
              </Field>
            </div>
            <Field label="ملاحظات داخلية"><TextInput value={form.notes} onChange={(e) => set('notes', e.target.value)} /></Field>
          </div>
        </div>

        <div className="card">
          <div className="card-head"><h3>٤. توقيع العميل</h3></div>
          <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <SignaturePad value={signature} onChange={setSignature} />
            <div className="alert alert-warn small">
              بتوقيعك إنت بتقر إن الجهاز استُلم بالحالة والملحقات المذكورة، وإن المحل مش مسؤول عن أي بيانات على الجهاز.
            </div>
            <button className="btn btn-primary" onClick={submit} disabled={busy} style={{ marginTop: 'auto' }}>
              {busy ? 'جاري الحفظ...' : 'حفظ واستلام الجهاز'}
            </button>
            <button className="btn btn-ghost" onClick={reset} disabled={busy}>تفريغ الفورم</button>
          </div>
        </div>
      </div>

      {done ? (
        <Modal
          title="تم استلام الجهاز"
          onClose={() => { reset(); go('orders'); }}
          size="narrow"
          footer={
            <>
              <button className="btn btn-primary" onClick={() => { reset(); go('orders'); }}>روح لأوامر الصيانة</button>
              <button className="btn" onClick={reset}>استلام جهاز تاني</button>
            </>
          }
        >
          <div style={{ textAlign: 'center', padding: '10px 0' }}>
            <div style={{ fontSize: 34 }}>✅</div>
            <p>رقم أمر الصيانة:</p>
            <div className="mono" style={{ fontSize: 22, fontWeight: 800 }}>{done.order_no}</div>
            <p className="muted small">اكتب الرقم ده على إيصال العميل أو اطبعه من شاشة أوامر الصيانة.</p>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}
