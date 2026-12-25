import { useEffect, useState } from 'react';
import type { Part, StockMovement, User } from '../../../shared/types';
import { api, dateTime, money, num } from '../lib/api';
import { Empty, Field, Loading, Modal, Select, TextInput, useToast } from '../components/ui';

export default function Parts({ user }: { user: User }) {
  const toast = useToast();
  // التكلفة والربح للمدير بس — الكاشير بيشوف سعر البيع والكميات
  const isManager = user.role === 'manager';
  const [rows, setRows] = useState<Part[]>([]);
  const [search, setSearch] = useState('');
  const [lowOnly, setLowOnly] = useState(false);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<Partial<Part> | null>(null);
  const [adjusting, setAdjusting] = useState<Part | null>(null);
  const [adjustForm, setAdjustForm] = useState({ type: 'in', qty: '1', reason: '', unitCost: '' });
  const [movements, setMovements] = useState<StockMovement[] | null>(null);

  const load = () => {
    setLoading(true);
    api.parts.list(search, lowOnly).then((r: Part[]) => setRows(r)).catch((e: any) => toast.push('err', e.message)).finally(() => setLoading(false));
  };

  useEffect(() => {
    const t = setTimeout(load, 180);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search, lowOnly]);

  const save = async () => {
    if (!editing) return;
    try {
      await api.parts.save(editing as any);
      toast.push('ok', 'تم الحفظ');
      setEditing(null);
      load();
    } catch (e: any) {
      toast.push('err', e?.message || 'تعذر الحفظ');
    }
  };

  const doAdjust = async () => {
    if (!adjusting) return;
    try {
      await api.parts.adjust(adjusting.id, adjustForm.type, Number(adjustForm.qty), adjustForm.reason, adjustForm.unitCost ? Number(adjustForm.unitCost) : undefined);
      toast.push('ok', 'حركة المخزون اتسجلت');
      setAdjusting(null);
      setAdjustForm({ type: 'in', qty: '1', reason: '', unitCost: '' });
      load();
    } catch (e: any) {
      toast.push('err', e?.message || 'تعذر تسجيل الحركة');
    }
  };

  const openMovements = async (p?: Part) => {
    try {
      const m = await api.parts.movements(p?.id);
      setMovements(m);
    } catch (e: any) {
      toast.push('err', e.message);
    }
  };

  const stockValue = rows.reduce((s, p) => s + Number(p.qty) * Number(p.cost_price || 0), 0);

  return (
    <div className="page">
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <div className="row">
          <div className="search" style={{ width: 300 }}>
            <input className="input" placeholder="اسم القطعة / الكود / الموديل" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <button className={`btn btn-sm ${lowOnly ? 'btn-teal' : ''}`} onClick={() => setLowOnly(!lowOnly)}>تحت الحد فقط</button>
          <button className="btn btn-sm" onClick={() => openMovements()}>حركة المخزون</button>
        </div>
        <div className="row">
          {isManager ? <span className="muted small">قيمة المخزون (تكلفة): <b className="num">{money(stockValue)}</b></span> : null}
          {isManager ? <button className="btn btn-primary" onClick={() => setEditing({ name: '', sku: '', qty: 0, min_qty: 3, cost_price: 0, sale_price: 0 })}>+ صنف جديد</button> : null}
        </div>
      </div>

      <div className="card">
        {loading ? <Loading /> : (
          <div className="table-wrap">
            <table className="tbl">
              <thead><tr><th>الكود</th><th>الصنف</th><th>الفئة</th><th>متوافق مع</th>{isManager ? <th>التكلفة</th> : null}<th>البيع</th><th>المتاح</th><th>الحد</th>{isManager ? <th>الربح/وحدة</th> : null}<th /></tr></thead>
              <tbody>
                {rows.map((p) => (
                  <tr key={p.id} className={p.qty <= p.min_qty ? '' : ''}>
                    <td className="mono">{p.sku}</td>
                    <td className="strong">{p.name}</td>
                    <td className="small muted">{p.category || '—'}</td>
                    <td className="small muted">{p.compatible || '—'}</td>
                    {isManager ? <td className="num">{money(Number(p.cost_price))}</td> : null}
                    <td className="num">{money(Number(p.sale_price))}</td>
                    <td className="num"><span className={`badge ${p.qty === 0 ? 'b-unpaid' : p.qty <= p.min_qty ? 'b-partial' : 'b-paid'}`}>{p.qty}</span></td>
                    <td className="num muted">{p.min_qty}</td>
                    {isManager ? <td className="num">{money(Number(p.sale_price) - Number(p.cost_price))}</td> : null}
                    <td>
                      <div className="row" style={{ gap: 4 }}>
                        <button className="btn btn-ghost btn-sm" onClick={() => { setAdjusting(p); setAdjustForm({ type: 'in', qty: '1', reason: '', unitCost: String(p.cost_price ?? '') }); }}>حركة</button>
                        {isManager ? <button className="btn btn-ghost btn-sm" onClick={() => setEditing(p)}>تعديل</button> : null}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {rows.length === 0 ? <Empty text="مفيش أصناف" /> : null}
          </div>
        )}
      </div>

      {editing ? (
        <Modal
          title={editing.id ? 'تعديل صنف' : 'صنف جديد'}
          onClose={() => setEditing(null)}
          footer={<><button className="btn btn-primary" onClick={save}>حفظ</button><button className="btn" onClick={() => setEditing(null)}>إلغاء</button></>}
        >
          <div className="grid grid-2">
            <Field label="الكود (SKU) *"><TextInput value={editing.sku || ''} onChange={(e) => setEditing({ ...editing, sku: e.target.value })} className="mono" /></Field>
            <Field label="اسم الصنف *"><TextInput value={editing.name || ''} onChange={(e) => setEditing({ ...editing, name: e.target.value })} /></Field>
            <Field label="الفئة"><TextInput value={editing.category || ''} onChange={(e) => setEditing({ ...editing, category: e.target.value })} placeholder="شاشات / بطاريات / سوكت شحن" /></Field>
            <Field label="متوافق مع"><TextInput value={editing.compatible || ''} onChange={(e) => setEditing({ ...editing, compatible: e.target.value })} placeholder="iPhone 11" /></Field>
            <Field label="سعر التكلفة"><TextInput type="number" value={String(editing.cost_price ?? 0)} onChange={(e) => setEditing({ ...editing, cost_price: Number(e.target.value) })} /></Field>
            <Field label="سعر البيع"><TextInput type="number" value={String(editing.sale_price ?? 0)} onChange={(e) => setEditing({ ...editing, sale_price: Number(e.target.value) })} /></Field>
            <Field label="الكمية المتاحة"><TextInput type="number" value={String(editing.qty ?? 0)} onChange={(e) => setEditing({ ...editing, qty: Number(e.target.value) })} /></Field>
            <Field label="حد الطلب"><TextInput type="number" value={String(editing.min_qty ?? 3)} onChange={(e) => setEditing({ ...editing, min_qty: Number(e.target.value) })} /></Field>
            <Field label="مكان التخزين"><TextInput value={editing.location || ''} onChange={(e) => setEditing({ ...editing, location: e.target.value })} /></Field>
          </div>
        </Modal>
      ) : null}

      {adjusting ? (
        <Modal
          title={`حركة مخزون: ${adjusting.name}`}
          onClose={() => setAdjusting(null)}
          size="narrow"
          footer={<><button className="btn btn-primary" onClick={doAdjust}>تسجيل</button><button className="btn" onClick={() => setAdjusting(null)}>إلغاء</button></>}
        >
          <div className="alert alert-info small">المتاح حالياً: <b>{adjusting.qty}</b></div>
          <Field label="نوع الحركة">
            <Select value={adjustForm.type} onChange={(e) => setAdjustForm({ ...adjustForm, type: e.target.value })}>
              <option value="in">وارد (شراء / توريد)</option>
              <option value="out">صرف (تالف / مرتجع لمورد)</option>
              <option value="adjust">جرد (تثبيت الكمية الفعلية)</option>
            </Select>
          </Field>
          <Field label={adjustForm.type === 'adjust' ? 'الكمية الفعلية' : 'الكمية'}>
            <TextInput type="number" value={adjustForm.qty} onChange={(e) => setAdjustForm({ ...adjustForm, qty: e.target.value })} />
          </Field>
          <Field label="السبب / الملاحظة"><TextInput value={adjustForm.reason} onChange={(e) => setAdjustForm({ ...adjustForm, reason: e.target.value })} placeholder="فاتورة مورد 1234" /></Field>
        </Modal>
      ) : null}

      {movements ? (
        <Modal title="حركة المخزون" onClose={() => setMovements(null)} size="wide">
          <div className="table-wrap">
            <table className="tbl">
              <thead><tr><th>التاريخ</th><th>الصنف</th><th>النوع</th><th>الكمية</th><th>السبب</th><th>المستخدم</th></tr></thead>
              <tbody>
                {movements.map((m) => (
                  <tr key={m.id}>
                    <td className="small">{dateTime(m.created_at)}</td>
                    <td>{m.part_name}</td>
                    <td><span className={`badge ${m.type === 'in' || m.type === 'return' ? 'b-paid' : m.type === 'out' ? 'b-unpaid' : 'b-partial'}`}>{m.type === 'in' ? 'وارد' : m.type === 'out' ? 'صرف' : m.type === 'return' ? 'مرتجع' : 'جرد'}</span></td>
                    <td className="num">{m.qty > 0 ? `+${m.qty}` : m.qty}</td>
                    <td className="small muted">{m.reason || m.order_no || '—'}</td>
                    <td className="small">{m.user_name || '—'}</td>
                  </tr>
                ))}
                {movements.length === 0 ? <tr><td colSpan={6} className="muted small" style={{ textAlign: 'center', padding: 14 }}>مفيش حركات</td></tr> : null}
              </tbody>
            </table>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}
