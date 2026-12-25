import { useEffect, useState } from 'react';
import type { Product, ProductMovement, ProductSalesReport, User } from '../../../shared/types';
import { api, dateOnly, dateTime, money, PAYMENT_LABELS, todayStr } from '../lib/api';
import { Badge, Empty, Field, Loading, Modal, Select, Tabs, TextInput, useToast } from '../components/ui';

export default function Products({ user }: { user: User }) {
  const toast = useToast();
  const isManager = user.role === 'manager';
  const [tab, setTab] = useState<'list' | 'report'>('list');

  const [rows, setRows] = useState<Product[]>([]);
  const [search, setSearch] = useState('');
  const [lowOnly, setLowOnly] = useState(false);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<Partial<Product> | null>(null);
  const [adjusting, setAdjusting] = useState<Product | null>(null);
  const [adjustForm, setAdjustForm] = useState({ type: 'in', qty: '1', reason: '' });
  const [movements, setMovements] = useState<ProductMovement[] | null>(null);

  const [from, setFrom] = useState(todayStr().slice(0, 8) + '01');
  const [to, setTo] = useState(todayStr());
  const [report, setReport] = useState<ProductSalesReport | null>(null);

  const load = () => {
    setLoading(true);
    api.products.list(search, lowOnly).then((r: Product[]) => setRows(r)).catch((e: any) => toast.push('err', e.message)).finally(() => setLoading(false));
  };

  useEffect(() => {
    const t = setTimeout(load, 180);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search, lowOnly]);

  useEffect(() => {
    if (!isManager || tab !== 'report') return;
    api.products.report(from, to).then(setReport).catch((e: any) => toast.push('err', e.message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [from, to, tab]);

  const save = async () => {
    if (!editing) return;
    try {
      await api.products.save(editing as any);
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
      await api.products.adjust(adjusting.id, adjustForm.type, Number(adjustForm.qty), adjustForm.reason);
      toast.push('ok', 'حركة المخزون اتسجلت');
      setAdjusting(null);
      setAdjustForm({ type: 'in', qty: '1', reason: '' });
      load();
    } catch (e: any) {
      toast.push('err', e?.message || 'تعذر تسجيل الحركة');
    }
  };

  const openMovements = async (p?: Product) => {
    try {
      const m = await api.products.movements(p?.id);
      setMovements(m);
    } catch (e: any) {
      toast.push('err', e.message);
    }
  };

  const totalUnits = rows.reduce((s, p) => s + Number(p.qty), 0);
  const stockSaleValue = rows.reduce((s, p) => s + Number(p.qty) * Number(p.sale_price), 0);

  return (
    <div className="page">
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <div className="row">
          {isManager ? (
            <Tabs
              value={tab}
              onChange={(v) => setTab(v)}
              items={[{ key: 'list', label: 'المنتجات' }, { key: 'report', label: 'تقرير المبيعات' }]}
            />
          ) : null}
          {tab === 'list' ? (
            <>
              <div className="search" style={{ width: 280 }}>
                <input className="input" placeholder="اسم المنتج / الكود / الباركود" value={search} onChange={(e) => setSearch(e.target.value)} />
              </div>
              <button className={`btn btn-sm ${lowOnly ? 'btn-teal' : ''}`} onClick={() => setLowOnly(!lowOnly)}>تحت الحد فقط</button>
              <button className="btn btn-sm" onClick={() => openMovements()}>حركة المخزون</button>
            </>
          ) : null}
        </div>
        <div className="row">
          {tab === 'list' ? (
            <>
              <span className="muted small">{rows.length} صنف • {totalUnits} قطعة • قيمة البيع: <b className="num">{money(stockSaleValue)}</b></span>
              {isManager ? (
                <button
                  className="btn btn-primary"
                  onClick={() => setEditing({ name: '', sku: '', barcode: '', qty: 0, min_qty: 5, sale_price: 0 })}
                >
                  + منتج جديد
                </button>
              ) : null}
            </>
          ) : null}
        </div>
      </div>

      {tab === 'list' ? (
        <div className="card">
          {loading ? <Loading /> : (
            <div className="table-wrap">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>الكود</th><th>الباركود</th><th>المنتج</th><th>الفئة</th>
                    <th>سعر البيع</th><th>المتاح</th><th>الحد</th>{isManager ? <th /> : null}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((p) => (
                    <tr key={p.id}>
                      <td className="mono">{p.sku}</td>
                      <td className="mono small muted">{p.barcode || '—'}</td>
                      <td className="strong">{p.name}</td>
                      <td className="small muted">{p.category || '—'}</td>
                      <td className="num">{money(Number(p.sale_price))}</td>
                      <td className="num">
                        <span className={`badge ${p.qty === 0 ? 'b-unpaid' : p.qty <= p.min_qty ? 'b-partial' : 'b-paid'}`}>{p.qty}</span>
                      </td>
                      <td className="num muted">{p.min_qty}</td>
                      {isManager ? (
                        <td>
                          <div className="row" style={{ gap: 4 }}>
                            <button className="btn btn-ghost btn-sm" onClick={() => { setAdjusting(p); setAdjustForm({ type: 'in', qty: '1', reason: '' }); }}>حركة</button>
                            <button className="btn btn-ghost btn-sm" onClick={() => setEditing(p)}>تعديل</button>
                          </div>
                        </td>
                      ) : null}
                    </tr>
                  ))}
                </tbody>
              </table>
              {rows.length === 0 ? <Empty text="مفيش منتجات" /> : null}
            </div>
          )}
        </div>
      ) : (
        <>
          <div className="row">
            <span className="muted small">من</span>
            <TextInput type="date" style={{ width: 160 }} value={from} onChange={(e) => setFrom(e.target.value)} />
            <span className="muted small">إلى</span>
            <TextInput type="date" style={{ width: 160 }} value={to} onChange={(e) => setTo(e.target.value)} />
          </div>

          {!report ? <Loading /> : (
            <>
              <div className="grid grid-4">
                <div className="card kpi"><span className="kpi-label">مبيعات البيع المباشر</span><span className="kpi-value">{money(report.totals.revenue)}</span><span className="kpi-sub">{report.totals.invoices} فاتورة</span></div>
                <div className="card kpi"><span className="kpi-label">قطع اتباعت</span><span className="kpi-value">{report.totals.units}</span><span className="kpi-sub">منتج + قطعة غيار</span></div>
                <div className="card kpi"><span className="kpi-label">خصومات</span><span className="kpi-value">{money(report.totals.discount)}</span><span className="kpi-sub">في الفترة</span></div>
                <div className="card kpi"><span className="kpi-label">أصناف تحت الحد</span><span className="kpi-value">{report.low_stock.length}</span><span className="kpi-sub">محتاجة توريد</span></div>
              </div>

              <div className="card">
                <div className="card-head"><h3>المبيعات حسب الصنف</h3></div>
                <div className="table-wrap">
                  <table className="tbl">
                    <thead><tr><th>الكود</th><th>الصنف</th><th>النوع</th><th>الكمية</th><th>قيمة البيع</th></tr></thead>
                    <tbody>
                      {report.by_item.map((r) => (
                        <tr key={`${r.kind}-${r.id}`}>
                          <td className="mono">{r.code}</td>
                          <td>{r.name}</td>
                          <td><span className={`badge ${r.kind === 'product' ? 'b-new' : 'b-diagnosed'}`}>{r.kind === 'product' ? 'منتج' : 'قطعة غيار'}</span></td>
                          <td className="num">{r.qty}</td>
                          <td className="num">{money(Number(r.revenue))}</td>
                        </tr>
                      ))}
                      {report.by_item.length === 0 ? <tr><td colSpan={5} className="muted small" style={{ textAlign: 'center', padding: 14 }}>مفيش مبيعات في الفترة دي</td></tr> : null}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="grid grid-2">
                <div className="card">
                  <div className="card-head"><h3>المبيعات اليومية</h3></div>
                  <div className="table-wrap">
                    <table className="tbl">
                      <thead><tr><th>اليوم</th><th>قطع</th><th>الإجمالي</th></tr></thead>
                      <tbody>
                        {report.by_day.map((d) => (
                          <tr key={d.day}><td className="small">{dateOnly(d.day)}</td><td className="num">{d.units}</td><td className="num">{money(Number(d.revenue))}</td></tr>
                        ))}
                        {report.by_day.length === 0 ? <tr><td colSpan={3} className="muted small" style={{ textAlign: 'center', padding: 14 }}>مفيش حركة</td></tr> : null}
                      </tbody>
                    </table>
                  </div>
                </div>
                <div className="card">
                  <div className="card-head"><h3>طرق الدفع</h3></div>
                  <div className="table-wrap">
                    <table className="tbl">
                      <thead><tr><th>الطريقة</th><th>الإجمالي</th></tr></thead>
                      <tbody>
                        {report.by_method.map((m) => (
                          <tr key={m.method}><td>{PAYMENT_LABELS[m.method] || m.method}</td><td className="num">{money(Number(m.total))}</td></tr>
                        ))}
                        {report.by_method.length === 0 ? <tr><td colSpan={2} className="muted small" style={{ textAlign: 'center', padding: 14 }}>مفيش حركة</td></tr> : null}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>

              <div className="card">
                <div className="card-head"><h3>منتجات تحت الحد الأدنى</h3></div>
                <div className="table-wrap">
                  <table className="tbl">
                    <thead><tr><th>الكود</th><th>المنتج</th><th>المتاح</th><th>الحد</th></tr></thead>
                    <tbody>
                      {report.low_stock.map((p) => (
                        <tr key={p.id}><td className="mono">{p.sku}</td><td>{p.name}</td><td className="num"><Badge value={p.qty === 0 ? 'unpaid' : 'partial'} label={String(p.qty)} /></td><td className="num muted">{p.min_qty}</td></tr>
                      ))}
                      {report.low_stock.length === 0 ? <tr><td colSpan={4} className="muted small" style={{ textAlign: 'center', padding: 14 }}>كل المنتجات فوق الحد</td></tr> : null}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </>
      )}

      {editing ? (
        <Modal
          title={editing.id ? 'تعديل منتج' : 'منتج جديد'}
          onClose={() => setEditing(null)}
          footer={<><button className="btn btn-primary" onClick={save}>حفظ</button><button className="btn" onClick={() => setEditing(null)}>إلغاء</button></>}
        >
          <div className="grid grid-2">
            <Field label="الكود (SKU) *"><TextInput value={editing.sku || ''} onChange={(e) => setEditing({ ...editing, sku: e.target.value })} className="mono" /></Field>
            <Field label="الباركود" hint="امسح الباركود بالقارئ أو اكتبه"><TextInput value={editing.barcode || ''} onChange={(e) => setEditing({ ...editing, barcode: e.target.value })} className="mono" /></Field>
            <Field label="اسم المنتج *"><TextInput value={editing.name || ''} onChange={(e) => setEditing({ ...editing, name: e.target.value })} /></Field>
            <Field label="الفئة"><TextInput value={editing.category || ''} onChange={(e) => setEditing({ ...editing, category: e.target.value })} placeholder="كفرات / شواحن / سماعات" /></Field>
            <Field label="سعر البيع"><TextInput type="number" value={String(editing.sale_price ?? 0)} onChange={(e) => setEditing({ ...editing, sale_price: Number(e.target.value) })} /></Field>
            <Field label="الكمية المتاحة"><TextInput type="number" value={String(editing.qty ?? 0)} onChange={(e) => setEditing({ ...editing, qty: Number(e.target.value) })} /></Field>
            <Field label="حد الطلب"><TextInput type="number" value={String(editing.min_qty ?? 5)} onChange={(e) => setEditing({ ...editing, min_qty: Number(e.target.value) })} /></Field>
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
              <option value="in">وارد (توريد / شراء)</option>
              <option value="out">صرف (تالف / مرتجع)</option>
              <option value="adjust">جرد (تثبيت الكمية الفعلية)</option>
            </Select>
          </Field>
          <Field label={adjustForm.type === 'adjust' ? 'الكمية الفعلية' : 'الكمية'}>
            <TextInput type="number" value={adjustForm.qty} onChange={(e) => setAdjustForm({ ...adjustForm, qty: e.target.value })} />
          </Field>
          <Field label="السبب / الملاحظة"><TextInput value={adjustForm.reason} onChange={(e) => setAdjustForm({ ...adjustForm, reason: e.target.value })} placeholder="فاتورة مورد / جرد شهري" /></Field>
        </Modal>
      ) : null}

      {movements ? (
        <Modal title="حركة مخزون المنتجات" onClose={() => setMovements(null)} size="wide">
          <div className="table-wrap">
            <table className="tbl">
              <thead><tr><th>التاريخ</th><th>المنتج</th><th>النوع</th><th>الكمية</th><th>السبب</th><th>المستخدم</th></tr></thead>
              <tbody>
                {movements.map((m) => (
                  <tr key={m.id}>
                    <td className="small">{dateTime(m.created_at)}</td>
                    <td>{m.product_name}</td>
                    <td><span className={`badge ${m.type === 'in' || m.type === 'return' ? 'b-paid' : m.type === 'out' ? 'b-unpaid' : 'b-partial'}`}>{m.type === 'in' ? 'وارد' : m.type === 'out' ? 'صرف' : m.type === 'return' ? 'مرتجع' : 'جرد'}</span></td>
                    <td className="num">{m.qty > 0 ? `+${m.qty}` : m.qty}</td>
                    <td className="small muted">{m.reason || m.invoice_no || '—'}</td>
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
