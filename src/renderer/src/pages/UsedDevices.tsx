import { useEffect, useState } from 'react';
import type { UsedDevice, User } from '../../../shared/types';
import { api, dateOnly, money, num } from '../lib/api';
import { Badge, Empty, Field, Loading, Modal, Select, TextArea, TextInput, useToast } from '../components/ui';

const STATUS_LABELS: Record<string, string> = { in_stock: 'في المخزن', reserved: 'محجوز', sold: 'متباع' };
const GRADES = ['A', 'B', 'C', 'D'];

export default function UsedDevices({ user }: { user: User }) {
  const toast = useToast();
  // سعر الشراء والربح للمدير بس — الكاشير بيبيع بسعر البيع
  const isManager = user.role === 'manager';
  const [rows, setRows] = useState<UsedDevice[]>([]);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<any | null>(null);
  const [selling, setSelling] = useState<UsedDevice | null>(null);
  const [saleForm, setSaleForm] = useState({ buyer_name: '', buyer_phone: '', sale_price: '', discount: '0', warranty: '30', method: 'cash' });

  const load = () => {
    setLoading(true);
    api.used.list({ search, status }).then((r: UsedDevice[]) => setRows(r)).catch((e: any) => toast.push('err', e.message)).finally(() => setLoading(false));
  };

  useEffect(() => {
    const t = setTimeout(load, 180);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search, status]);

  const save = async () => {
    if (!editing) return;
    try {
      await api.used.save(editing);
      toast.push('ok', 'الجهاز اتسجل في مخزن المستعمل');
      setEditing(null);
      load();
    } catch (e: any) {
      toast.push('err', e?.message || 'تعذر الحفظ');
    }
  };

  const sell = async () => {
    if (!selling) return;
    try {
      const inv = await api.used.sell(selling.id, {
        buyer: { name: saleForm.buyer_name, phone: saleForm.buyer_phone },
        sale_price: Number(saleForm.sale_price),
        discount: Number(saleForm.discount || 0),
        warranty_days: Number(saleForm.warranty || 0),
        method: saleForm.method,
      });
      toast.push('ok', `تم البيع — فاتورة ${inv.invoice_no}`);
      setSelling(null);
      load();
    } catch (e: any) {
      toast.push('err', e?.message || 'تعذر إتمام البيع');
    }
  };

  const stock = rows.filter((r) => r.status === 'in_stock');
  const invested = stock.reduce((s, r) => s + Number(r.purchase_price || 0), 0);
  const soldProfit = rows.filter((r) => r.status === 'sold').reduce((s, r) => s + (Number(r.sale_price || 0) - Number(r.purchase_price || 0)), 0);

  return (
    <div className="page">
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <div className="row">
          <div className="search" style={{ width: 260 }}>
            <input className="input" placeholder="ماركة / موديل / IMEI / كود" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <Select style={{ width: 150 }} value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="all">الكل</option>
            <option value="in_stock">في المخزن</option>
            <option value="reserved">محجوز</option>
            <option value="sold">متباع</option>
          </Select>
        </div>
        <div className="row">
          <span className="muted small">
            أجهزة في المخزن: <b>{stock.length}</b>
            {isManager ? <> • رأس المال: <b className="num">{money(invested)}</b> • أرباح المتباع: <b className="num">{money(soldProfit)}</b></> : null}
          </span>
          {isManager ? <button className="btn btn-primary" onClick={() => setEditing({ brand: '', model: '', grade: 'B', purchase_price: 0, asking_price: 0, storage: '', imei: '', color: '' })}>+ جهاز مستعمل</button> : null}
        </div>
      </div>

      <div className="card">
        {loading ? <Loading /> : (
          <div className="table-wrap">
            <table className="tbl">
              <thead><tr><th>الكود</th><th>الجهاز</th><th>الحالة الفنية</th><th>IMEI</th>{isManager ? <th>شراء</th> : null}<th>مطلوب</th><th>البيع</th>{isManager ? <th>الربح</th> : null}<th>الحالة</th><th /></tr></thead>
              <tbody>
                {rows.map((d) => (
                  <tr key={d.id}>
                    <td className="mono">{d.tag}</td>
                    <td className="strong">{d.brand} {d.model}<div className="small muted">{d.storage || ''} {d.color || ''}</div></td>
                    <td><span className="badge b-diagnosed">{d.grade}</span>{d.battery_health ? <span className="small muted"> {d.battery_health}%</span> : null}</td>
                    <td className="mono small">{d.imei || '—'}</td>
                    {isManager ? <td className="num">{money(Number(d.purchase_price))}</td> : null}
                    <td className="num">{money(Number(d.asking_price))}</td>
                    <td className="num">{d.sale_price ? money(Number(d.sale_price)) : <span className="muted">—</span>}</td>
                    {isManager ? <td className="num">{d.profit !== null && d.profit !== undefined ? money(Number(d.profit)) : <span className="muted">—</span>}</td> : null}
                    <td><Badge value={d.status} label={STATUS_LABELS[d.status]} /></td>
                    <td>
                      <div className="row" style={{ gap: 4 }}>
                        {d.status !== 'sold' ? (
                          <>
                            <button className="btn btn-teal btn-sm" onClick={() => { setSelling(d); setSaleForm({ buyer_name: '', buyer_phone: '', sale_price: String(d.asking_price), discount: '0', warranty: '30', method: 'cash' }); }}>بيع</button>
                            {isManager ? <button className="btn btn-ghost btn-sm" onClick={() => setEditing(d)}>تعديل</button> : null}
                          </>
                        ) : <span className="small muted">{d.buyer_name || ''}<div>{dateOnly(d.sold_date)}</div></span>}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {rows.length === 0 ? <Empty text="مفيش أجهزة مستعملة" /> : null}
          </div>
        )}
      </div>

      {editing ? (
        <Modal
          title={editing.id ? `تعديل ${editing.tag}` : 'تسجيل جهاز مستعمل (شراء من عميل)'}
          onClose={() => setEditing(null)}
          footer={<><button className="btn btn-primary" onClick={save}>حفظ</button><button className="btn" onClick={() => setEditing(null)}>إلغاء</button></>}
        >
          <div className="grid grid-2">
            <Field label="الماركة *"><TextInput value={editing.brand || ''} onChange={(e) => setEditing({ ...editing, brand: e.target.value })} /></Field>
            <Field label="الموديل *"><TextInput value={editing.model || ''} onChange={(e) => setEditing({ ...editing, model: e.target.value })} /></Field>
            <Field label="IMEI"><TextInput className="mono" value={editing.imei || ''} onChange={(e) => setEditing({ ...editing, imei: e.target.value })} /></Field>
            <Field label="السعة"><TextInput value={editing.storage || ''} onChange={(e) => setEditing({ ...editing, storage: e.target.value })} placeholder="128GB" /></Field>
            <Field label="اللون"><TextInput value={editing.color || ''} onChange={(e) => setEditing({ ...editing, color: e.target.value })} /></Field>
            <Field label="الحالة الفنية">
              <Select value={editing.grade || 'B'} onChange={(e) => setEditing({ ...editing, grade: e.target.value })}>
                {GRADES.map((g) => <option key={g} value={g}>{g} {g === 'A' ? '(زي الجديد)' : g === 'B' ? '(حالة جيدة)' : g === 'C' ? '(مقبول)' : '(تعبان)'}</option>)}
              </Select>
            </Field>
            <Field label="صحة البطارية %"><TextInput type="number" value={String(editing.battery_health ?? '')} onChange={(e) => setEditing({ ...editing, battery_health: Number(e.target.value) })} /></Field>
            <Field label="سعر الشراء *"><TextInput type="number" value={String(editing.purchase_price ?? 0)} onChange={(e) => setEditing({ ...editing, purchase_price: Number(e.target.value) })} /></Field>
            <Field label="السعر المطلوب"><TextInput type="number" value={String(editing.asking_price ?? 0)} onChange={(e) => setEditing({ ...editing, asking_price: Number(e.target.value) })} /></Field>
          </div>
          <Field label="ملاحظات الحالة"><TextArea value={editing.condition_notes || ''} onChange={(e) => setEditing({ ...editing, condition_notes: e.target.value })} /></Field>
        </Modal>
      ) : null}

      {selling ? (
        <Modal
          title={`بيع ${selling.brand} ${selling.model} (${selling.tag})`}
          onClose={() => setSelling(null)}
          footer={<><button className="btn btn-primary" onClick={sell}>إتمام البيع</button><button className="btn" onClick={() => setSelling(null)}>إلغاء</button></>}
        >
          <div className="alert alert-info small">
            {isManager ? <>سعر الشراء: <b>{money(Number(selling.purchase_price))}</b> • </> : null}
            المطلوب: <b>{money(Number(selling.asking_price))}</b>
            {isManager && Number(saleForm.sale_price) > 0 ? <> • الربح المتوقع: <b>{money(Number(saleForm.sale_price) - Number(selling.purchase_price))}</b></> : null}
          </div>
          <div className="grid grid-2">
            <Field label="اسم المشتري *"><TextInput value={saleForm.buyer_name} onChange={(e) => setSaleForm({ ...saleForm, buyer_name: e.target.value })} /></Field>
            <Field label="موبايل المشتري *"><TextInput value={saleForm.buyer_phone} onChange={(e) => setSaleForm({ ...saleForm, buyer_phone: e.target.value })} /></Field>
            <Field label="سعر البيع *"><TextInput type="number" value={saleForm.sale_price} onChange={(e) => setSaleForm({ ...saleForm, sale_price: e.target.value })} /></Field>
            <Field label="خصم"><TextInput type="number" value={saleForm.discount} onChange={(e) => setSaleForm({ ...saleForm, discount: e.target.value })} /></Field>
            <Field label="ضمان (يوم)"><TextInput type="number" value={saleForm.warranty} onChange={(e) => setSaleForm({ ...saleForm, warranty: e.target.value })} /></Field>
            <Field label="طريقة الدفع">
              <Select value={saleForm.method} onChange={(e) => setSaleForm({ ...saleForm, method: e.target.value })}>
                <option value="cash">كاش</option>
                <option value="visa">فيزا</option>
                <option value="wallet">محفظة</option>
                <option value="instapay">إنستاباي</option>
              </Select>
            </Field>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}
