import { useEffect, useState } from 'react';
import type { Part, Product, User } from '../../../shared/types';
import { api, dateOnly, dateTime, money, PAYMENT_LABELS, todayStr } from '../lib/api';
import { Badge, Empty, Field, Loading, Modal, Select, Tabs, TextArea, TextInput, useToast } from '../components/ui';

const PO_LABELS: Record<string, string> = {
  ordered: 'مطلوب من المورد',
  partial: 'استلام جزئي',
  received: 'تم الاستلام',
  cancelled: 'ملغي',
};
const PO_BADGE: Record<string, string> = { ordered: 'new', partial: 'partial', received: 'paid', cancelled: 'cancelled' };

export default function Purchases({ user }: { user: User }) {
  const toast = useToast();
  const [tab, setTab] = useState<'orders' | 'suppliers' | 'report'>('orders');

  // orders
  const [orders, setOrders] = useState<any[]>([]);
  const [status, setStatus] = useState('all');
  const [search, setSearch] = useState('');
  const [loadingOrders, setLoadingOrders] = useState(true);
  const [poDetail, setPoDetail] = useState<any>(null);
  const [receiveQty, setReceiveQty] = useState<Record<number, string>>({});
  const [payForm, setPayForm] = useState({ amount: '', method: 'cash', note: '' });

  // new purchase order
  const [parts, setParts] = useState<Part[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [suppliers, setSuppliers] = useState<any[]>([]);
  const [newPo, setNewPo] = useState<any | null>(null);

  // suppliers
  const [supSearch, setSupSearch] = useState('');
  const [supEdit, setSupEdit] = useState<any | null>(null);
  const [supDetail, setSupDetail] = useState<any | null>(null);

  // report
  const [from, setFrom] = useState(todayStr().slice(0, 8) + '01');
  const [to, setTo] = useState(todayStr());
  const [report, setReport] = useState<any>(null);

  const loadOrders = () => {
    setLoadingOrders(true);
    api.purchasing.orders({ status, search }).then(setOrders).catch((e: any) => toast.push('err', e.message)).finally(() => setLoadingOrders(false));
  };
  const loadSuppliers = () => {
    api.purchasing.suppliers(supSearch).then(setSuppliers).catch((e: any) => toast.push('err', e.message));
  };
  const loadReport = () => {
    api.purchasing.report(from, to).then(setReport).catch((e: any) => toast.push('err', e.message));
  };

  useEffect(() => {
    api.parts.list().then(setParts).catch(() => {});
    api.products.list().then(setProducts).catch(() => {});
    loadSuppliers();
  }, []);
  useEffect(() => {
    const t = setTimeout(loadOrders, 180);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, search]);
  useEffect(() => {
    const t = setTimeout(loadSuppliers, 180);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [supSearch]);
  useEffect(() => { loadReport(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [from, to]);

  const openPo = async (id: number) => {
    try {
      const d = await api.purchasing.orderGet(id);
      setPoDetail(d);
      setReceiveQty({});
      setPayForm({ amount: String(Math.max(0, Number((d as any).po.total) - Number((d as any).po.paid))), method: 'cash', note: '' });
    } catch (e: any) {
      toast.push('err', e.message);
    }
  };

  const receive = async (itemId: number, remaining: number) => {
    try {
      const qty = receiveQty[itemId] !== undefined && receiveQty[itemId] !== '' ? Number(receiveQty[itemId]) : remaining;
      await api.purchasing.receive(itemId, qty);
      toast.push('ok', 'تم الاستلام وتحديث المخزون');
      await openPo(poDetail.po.id);
      loadOrders();
      loadSuppliers();
      loadReport();
    } catch (e: any) {
      toast.push('err', e?.message || 'تعذر الاستلام');
    }
  };

  const addPayment = async () => {
    try {
      await api.purchasing.pay({ supplier_id: poDetail.po.supplier_id, po_id: poDetail.po.id, amount: Number(payForm.amount), method: payForm.method, note: payForm.note });
      toast.push('ok', 'الدفعة اتسجلت');
      await openPo(poDetail.po.id);
      loadOrders();
      loadReport();
    } catch (e: any) {
      toast.push('err', e?.message || 'تعذر تسجيل الدفعة');
    }
  };

  const createPo = async () => {
    if (!newPo) return;
    try {
      const po = await api.purchasing.orderCreate({
        supplier_id: Number(newPo.supplier_id),
        items: newPo.lines.filter((l: any) => l.ref).map((l: any) => {
          const [kind, rawId] = String(l.ref).split(':');
          return kind === 'product'
            ? { kind: 'product' as const, product_id: Number(rawId), qty: Number(l.qty), unit_cost: Number(l.unit_cost) }
            : { kind: 'part' as const, part_id: Number(rawId), qty: Number(l.qty), unit_cost: Number(l.unit_cost) };
        }),
        discount: Number(newPo.discount || 0),
        expected_date: newPo.expected_date || undefined,
        notes: newPo.notes,
        pay_now: Number(newPo.pay_now || 0),
        method: newPo.method,
      });
      toast.push('ok', `أمر شراء ${po.po_no} اتعمل`);
      setNewPo(null);
      loadOrders();
      loadReport();
    } catch (e: any) {
      toast.push('err', e?.message || 'تعذر إنشاء أمر الشراء');
    }
  };

  const saveSupplier = async () => {
    try {
      await api.purchasing.supplierSave(supEdit);
      toast.push('ok', 'تم حفظ المورد');
      setSupEdit(null);
      loadSuppliers();
    } catch (e: any) {
      toast.push('err', e?.message || 'تعذر الحفظ');
    }
  };

  const openSupplier = async (id: number) => {
    try {
      setSupDetail(await api.purchasing.supplierGet(id));
      setPayForm({ amount: '', method: 'cash', note: '' });
    } catch (e: any) {
      toast.push('err', e.message);
    }
  };

  const totalOwed = suppliers.reduce((s, x) => s + (Number(x.balance) > 0 ? Number(x.balance) : 0), 0);

  return (
    <div className="page">
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <Tabs
          value={tab}
          onChange={setTab}
          items={[
            { key: 'orders', label: 'أوامر الشراء' },
            { key: 'suppliers', label: 'الموردين' },
            { key: 'report', label: 'تقرير المشتريات' },
          ]}
        />
        {tab !== 'report' ? (
          <div className="row">
            <span className="muted small">مستحق للموردين: <b className="num">{money(totalOwed)}</b></span>
            {tab === 'orders' ? (
              <button className="btn btn-primary" onClick={() => setNewPo({ supplier_id: suppliers[0]?.id || '', lines: [{ ref: '', qty: '1', unit_cost: '0' }], discount: '0', pay_now: '0', method: 'cash', expected_date: '', notes: '' })}>
                + أمر شراء
              </button>
            ) : (
              <button className="btn btn-primary" onClick={() => setSupEdit({ name: '', phone: '', company: '', opening_balance: 0 })}>+ مورد</button>
            )}
          </div>
        ) : null}
      </div>

      {tab === 'orders' ? (
        <>
          <div className="row">
            <Select style={{ width: 190 }} value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="all">كل أوامر الشراء</option>
              <option value="ordered">مطلوب من المورد</option>
              <option value="partial">استلام جزئي</option>
              <option value="received">تم الاستلام</option>
              <option value="cancelled">ملغي</option>
            </Select>
            <div className="search" style={{ width: 280 }}>
              <input className="input" placeholder="رقم أمر الشراء أو اسم المورد" value={search} onChange={(e) => setSearch(e.target.value)} />
            </div>
          </div>
          <div className="card">
            {loadingOrders ? <Loading /> : (
              <div className="table-wrap">
                <table className="tbl">
                  <thead><tr><th>أمر الشراء</th><th>المورد</th><th>التاريخ</th><th>الأصناف</th><th>المستلم</th><th>الإجمالي</th><th>المدفوع</th><th>المتبقي</th><th>الحالة</th></tr></thead>
                  <tbody>
                    {orders.map((p) => (
                      <tr key={p.id} className="clickable" onClick={() => openPo(p.id)}>
                        <td className="mono">{p.po_no}</td>
                        <td>{p.supplier_name}<div className="small muted num">{p.supplier_phone}</div></td>
                        <td className="small">{dateOnly(p.order_date)}</td>
                        <td className="num">{p.items_count}</td>
                        <td className="num small">{p.received_units} من {p.ordered_units}</td>
                        <td className="num">{money(Number(p.total))}</td>
                        <td className="num">{money(Number(p.paid))}</td>
                        <td className="num">{money(Math.max(0, Number(p.total) - Number(p.paid)))}</td>
                        <td><Badge value={PO_BADGE[p.status]} label={PO_LABELS[p.status]} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {orders.length === 0 ? <Empty text="مفيش أوامر شراء في القسم ده" /> : null}
              </div>
            )}
          </div>
        </>
      ) : null}

      {tab === 'suppliers' ? (
        <>
          <div className="search" style={{ width: 300 }}>
            <input className="input" placeholder="اسم المورد / الشركة / الموبايل" value={supSearch} onChange={(e) => setSupSearch(e.target.value)} />
          </div>
          <div className="card">
            <div className="table-wrap">
              <table className="tbl">
                <thead><tr><th>المورد</th><th>الشركة</th><th>الموبايل</th><th>إجمالي المشتريات</th><th>المدفوع</th><th>الرصيد المستحق</th><th /></tr></thead>
                <tbody>
                  {suppliers.map((s) => (
                    <tr key={s.id} className="clickable" onClick={() => openSupplier(s.id)}>
                      <td className="strong">{s.name}</td>
                      <td className="small muted">{s.company || '—'}</td>
                      <td className="num small">{s.phone || '—'}</td>
                      <td className="num">{money(Number(s.purchased))}</td>
                      <td className="num">{money(Number(s.paid))}</td>
                      <td className="num"><span className={`badge ${Number(s.balance) > 0 ? 'b-unpaid' : 'b-paid'}`}>{money(Number(s.balance))}</span></td>
                      <td><button className="btn btn-ghost btn-sm" onClick={(e) => { e.stopPropagation(); setSupEdit(s); }}>تعديل</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {suppliers.length === 0 ? <Empty text="مفيش موردين" /> : null}
            </div>
          </div>
        </>
      ) : null}

      {tab === 'report' ? (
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
                <div className="card kpi"><span className="kpi-label">إجمالي المشتريات</span><span className="kpi-value">{money(report.totals.total)}</span><span className="kpi-sub">{report.totals.orders} أمر شراء</span></div>
                <div className="card kpi"><span className="kpi-label">المدفوع للموردين</span><span className="kpi-value">{money(report.totals.paid)}</span><span className="kpi-sub">في الفترة دي</span></div>
                <div className="card kpi"><span className="kpi-label">متبقي على الفترة</span><span className="kpi-value">{money(report.totals.remaining)}</span><span className="kpi-sub">مشتريات − مدفوع</span></div>
                <div className="card kpi"><span className="kpi-label">إجمالي المستحق للموردين</span><span className="kpi-value">{money(report.totals.owed_total)}</span><span className="kpi-sub">كل الأرصدة الحالية</span></div>
              </div>

              <div className="grid grid-2">
                <div className="card">
                  <div className="card-head"><h3>المشتريات حسب المورد</h3></div>
                  <div className="table-wrap">
                    <table className="tbl">
                      <thead><tr><th>المورد</th><th>أوامر</th><th>المشتريات</th><th>المدفوع</th></tr></thead>
                      <tbody>
                        {report.by_supplier.map((s: any) => (
                          <tr key={s.id}><td>{s.name}</td><td className="num">{s.orders}</td><td className="num">{money(Number(s.total))}</td><td className="num">{money(Number(s.paid))}</td></tr>
                        ))}
                      </tbody>
                    </table>
                    {report.by_supplier.length === 0 ? <Empty text="مفيش مشتريات في الفترة دي" /> : null}
                  </div>
                </div>
                <div className="card">
                  <div className="card-head"><h3>أرصدة الموردين الحالية</h3></div>
                  <div className="table-wrap">
                    <table className="tbl">
                      <thead><tr><th>المورد</th><th>المستحق</th></tr></thead>
                      <tbody>
                        {report.balances.map((s: any) => (
                          <tr key={s.id}><td>{s.name}</td><td className="num">{money(Number(s.balance))}</td></tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>

              <div className="card">
                <div className="card-head"><h3>المشتريات شهرياً</h3></div>
                <div className="table-wrap">
                  <table className="tbl">
                    <thead><tr><th>الشهر</th><th>أوامر</th><th>الإجمالي</th></tr></thead>
                    <tbody>
                      {report.by_month.map((m: any) => (
                        <tr key={m.month}><td className="mono">{m.month}</td><td className="num">{m.orders}</td><td className="num">{money(Number(m.total))}</td></tr>
                      ))}
                    </tbody>
                  </table>
                  {report.by_month.length === 0 ? <Empty text="مفيش بيانات" /> : null}
                </div>
              </div>
            </>
          )}
        </>
      ) : null}

      {/* ---------- purchase order detail ---------- */}
      {poDetail ? (
        <Modal
          title={`أمر شراء ${poDetail.po.po_no}`}
          onClose={() => setPoDetail(null)}
          size="wide"
          footer={
            <>
              {poDetail.po.status !== 'received' && poDetail.po.status !== 'cancelled' ? (
                <div className="row" style={{ gap: 8 }}>
                  <TextInput style={{ width: 110 }} type="number" placeholder="مبلغ" value={payForm.amount} onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })} />
                  <Select style={{ width: 120 }} value={payForm.method} onChange={(e) => setPayForm({ ...payForm, method: e.target.value })}>
                    <option value="cash">كاش</option>
                    <option value="visa">فيزا</option>
                    <option value="wallet">محفظة</option>
                    <option value="instapay">إنستاباي</option>
                  </Select>
                  <button className="btn btn-teal" onClick={addPayment}>دفعة للمورد</button>
                </div>
              ) : null}
              <button className="btn btn-ghost" onClick={() => setPoDetail(null)} style={{ marginInlineStart: 'auto' }}>إغلاق</button>
            </>
          }
        >
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <div>
              <div className="strong">{poDetail.po.supplier_name}</div>
              <div className="small muted num">{poDetail.po.supplier_phone}</div>
            </div>
            <div style={{ textAlign: 'left' }}>
              <Badge value={PO_BADGE[poDetail.po.status]} label={PO_LABELS[poDetail.po.status]} />
              <div className="small muted" style={{ marginTop: 6 }}>طلب: {dateOnly(poDetail.po.order_date)} • متوقع: {dateOnly(poDetail.po.expected_date)}</div>
            </div>
          </div>

          <div className="card" style={{ boxShadow: 'none' }}>
            <div className="card-head"><h3>الأصناف والاستلام</h3></div>
            <div className="table-wrap">
              <table className="tbl">
                <thead><tr><th>الصنف</th><th>النوع</th><th>المطلوب</th><th>المستلم</th><th>المتبقي</th><th>سعر التكلفة</th><th>الإجمالي</th><th /></tr></thead>
                <tbody>
                  {poDetail.items.map((it: any) => {
                    const remaining = Number(it.qty) - Number(it.received_qty);
                    return (
                      <tr key={it.id}>
                        <td>{it.part_name} <span className="mono small muted">{it.sku}</span></td>
                        <td><span className={`badge ${it.product_id ? 'b-new' : 'b-diagnosed'}`}>{it.product_id ? 'منتج' : 'قطعة غيار'}</span></td>
                        <td className="num">{it.qty}</td>
                        <td className="num">{it.received_qty}</td>
                        <td className="num">{remaining}</td>
                        <td className="num">{money(Number(it.unit_cost))}</td>
                        <td className="num">{money(Number(it.total))}</td>
                        <td>
                          {remaining > 0 ? (
                            <div className="row" style={{ gap: 4 }}>
                              <TextInput style={{ width: 70 }} type="number" placeholder={String(remaining)} value={receiveQty[it.id] ?? ''} onChange={(e) => setReceiveQty({ ...receiveQty, [it.id]: e.target.value })} />
                              <button className="btn btn-teal btn-sm" onClick={() => receive(it.id, remaining)}>استلام</button>
                            </div>
                          ) : <span className="badge b-paid">مكتمل</span>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr><td colSpan={6}>المجموع</td><td className="num" colSpan={2}>{money(Number(poDetail.po.subtotal))}</td></tr>
                  <tr><td colSpan={6}>الخصم</td><td className="num" colSpan={2}>{money(Number(poDetail.po.discount))}</td></tr>
                  <tr><td colSpan={6}>الإجمالي</td><td className="num" colSpan={2}>{money(Number(poDetail.po.total))}</td></tr>
                  <tr><td colSpan={6}>المدفوع</td><td className="num" colSpan={2}>{money(Number(poDetail.po.paid))}</td></tr>
                </tfoot>
              </table>
            </div>
          </div>

          {poDetail.payments.length > 0 ? (
            <div className="card" style={{ boxShadow: 'none' }}>
              <div className="card-head"><h3>الدفعات</h3></div>
              <div className="card-body" style={{ display: 'grid', gap: 6 }}>
                {poDetail.payments.map((p: any) => (
                  <div key={p.id} className="row" style={{ justifyContent: 'space-between' }}>
                    <span className="small">{money(Number(p.amount))} — {PAYMENT_LABELS[p.method] || p.method}</span>
                    <span className="small muted">{dateTime(p.created_at)} • {p.user_name || ''}</span>
                  </div>
                ))}
              </div>
            </div>
          ) : null}
        </Modal>
      ) : null}

      {/* ---------- new purchase order ---------- */}
      {newPo ? (
        <Modal
          title="أمر شراء جديد"
          onClose={() => setNewPo(null)}
          size="wide"
          footer={<><button className="btn btn-primary" onClick={createPo}>حفظ أمر الشراء</button><button className="btn" onClick={() => setNewPo(null)}>إلغاء</button></>}
        >
          <div className="grid grid-3">
            <Field label="المورد *">
              <Select value={newPo.supplier_id} onChange={(e) => setNewPo({ ...newPo, supplier_id: e.target.value })}>
                <option value="">اختار مورد</option>
                {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </Select>
            </Field>
            <Field label="الاستلام المتوقع"><TextInput type="date" value={newPo.expected_date} onChange={(e) => setNewPo({ ...newPo, expected_date: e.target.value })} /></Field>
            <Field label="خصم"><TextInput type="number" value={newPo.discount} onChange={(e) => setNewPo({ ...newPo, discount: e.target.value })} /></Field>
          </div>

          <div className="card" style={{ boxShadow: 'none' }}>
            <div className="card-head"><h3>الأصناف</h3></div>
            <div className="card-body" style={{ display: 'grid', gap: 8 }}>
              {newPo.lines.map((line: any, idx: number) => (
                <div key={idx} className="row" style={{ gap: 8 }}>
                  <Select
                    style={{ flex: 1 }}
                    value={line.ref}
                    onChange={(e) => {
                      const [kind, rawId] = String(e.target.value).split(':');
                      const part = kind === 'part' ? parts.find((p) => p.id === Number(rawId)) : undefined;
                      const lines = [...newPo.lines];
                      lines[idx] = { ...line, ref: e.target.value, unit_cost: part ? String(part.cost_price) : line.unit_cost };
                      setNewPo({ ...newPo, lines });
                    }}
                  >
                    <option value="">اختار صنف...</option>
                    <optgroup label="منتجات وإكسسوارات">
                      {products.map((p) => <option key={`product-${p.id}`} value={`product:${p.id}`}>{p.name} ({p.sku}) — متاح {p.qty}</option>)}
                    </optgroup>
                    <optgroup label="قطع غيار">
                      {parts.map((p) => <option key={`part-${p.id}`} value={`part:${p.id}`}>{p.name} ({p.sku}) — متاح {p.qty}</option>)}
                    </optgroup>
                  </Select>
                  <TextInput style={{ width: 90 }} type="number" placeholder="كمية" value={line.qty} onChange={(e) => { const lines = [...newPo.lines]; lines[idx] = { ...line, qty: e.target.value }; setNewPo({ ...newPo, lines }); }} />
                  <TextInput style={{ width: 110 }} type="number" placeholder="سعر التكلفة" value={line.unit_cost} onChange={(e) => { const lines = [...newPo.lines]; lines[idx] = { ...line, unit_cost: e.target.value }; setNewPo({ ...newPo, lines }); }} />
                  <button className="btn btn-ghost btn-sm" onClick={() => setNewPo({ ...newPo, lines: newPo.lines.filter((_: any, i: number) => i !== idx) })}>حذف</button>
                </div>
              ))}
              <button className="btn btn-sm" onClick={() => setNewPo({ ...newPo, lines: [...newPo.lines, { ref: '', qty: '1', unit_cost: '0' }] })}>+ صنف</button>
            </div>
          </div>

          <div className="grid grid-3">
            <Field label="دفعة الآن (اختياري)"><TextInput type="number" value={newPo.pay_now} onChange={(e) => setNewPo({ ...newPo, pay_now: e.target.value })} /></Field>
            <Field label="طريقة الدفع">
              <Select value={newPo.method} onChange={(e) => setNewPo({ ...newPo, method: e.target.value })}>
                <option value="cash">كاش</option>
                <option value="visa">فيزا</option>
                <option value="wallet">محفظة</option>
                <option value="instapay">إنستاباي</option>
              </Select>
            </Field>
            <Field label="ملاحظات"><TextInput value={newPo.notes} onChange={(e) => setNewPo({ ...newPo, notes: e.target.value })} /></Field>
          </div>
        </Modal>
      ) : null}

      {/* ---------- supplier edit ---------- */}
      {supEdit ? (
        <Modal
          title={supEdit.id ? 'تعديل مورد' : 'مورد جديد'}
          onClose={() => setSupEdit(null)}
          size="narrow"
          footer={<><button className="btn btn-primary" onClick={saveSupplier}>حفظ</button><button className="btn" onClick={() => setSupEdit(null)}>إلغاء</button></>}
        >
          <Field label="اسم المورد *"><TextInput value={supEdit.name} onChange={(e) => setSupEdit({ ...supEdit, name: e.target.value })} /></Field>
          <Field label="الشركة"><TextInput value={supEdit.company || ''} onChange={(e) => setSupEdit({ ...supEdit, company: e.target.value })} /></Field>
          <Field label="الموبايل"><TextInput value={supEdit.phone || ''} onChange={(e) => setSupEdit({ ...supEdit, phone: e.target.value })} /></Field>
          <Field label="رصيد افتتاحي (مستحق له)" hint="لو عليك فلوس للمورد من قبل البرنامج"><TextInput type="number" value={String(supEdit.opening_balance ?? 0)} onChange={(e) => setSupEdit({ ...supEdit, opening_balance: e.target.value })} /></Field>
          <Field label="ملاحظات"><TextArea value={supEdit.notes || ''} onChange={(e) => setSupEdit({ ...supEdit, notes: e.target.value })} /></Field>
        </Modal>
      ) : null}

      {/* ---------- supplier detail ---------- */}
      {supDetail ? (
        <Modal title={`كشف حساب: ${supDetail.supplier.name}`} onClose={() => setSupDetail(null)} size="wide">
          <div className="grid grid-3">
            <div className="card" style={{ boxShadow: 'none' }}><div className="card-body"><div className="muted small">إجمالي المشتريات</div><div className="strong">{money(Number(supDetail.supplier.purchased))}</div></div></div>
            <div className="card" style={{ boxShadow: 'none' }}><div className="card-body"><div className="muted small">المدفوع</div><div className="strong">{money(Number(supDetail.supplier.paid))}</div></div></div>
            <div className="card" style={{ boxShadow: 'none' }}><div className="card-body"><div className="muted small">الرصيد المستحق</div><div className="strong">{money(Number(supDetail.supplier.balance))}</div></div></div>
          </div>

          <div className="card" style={{ boxShadow: 'none' }}>
            <div className="card-head"><h3>أوامر الشراء</h3></div>
            <div className="table-wrap">
              <table className="tbl">
                <thead><tr><th>الأمر</th><th>التاريخ</th><th>الإجمالي</th><th>الحالة</th></tr></thead>
                <tbody>
                  {supDetail.orders.map((p: any) => (
                    <tr key={p.id} className="clickable" onClick={() => { setSupDetail(null); openPo(p.id); }}>
                      <td className="mono">{p.po_no}</td>
                      <td className="small">{dateOnly(p.order_date)}</td>
                      <td className="num">{money(Number(p.total))}</td>
                      <td><Badge value={PO_BADGE[p.status]} label={PO_LABELS[p.status]} /></td>
                    </tr>
                  ))}
                  {supDetail.orders.length === 0 ? <tr><td colSpan={4} className="muted small" style={{ textAlign: 'center', padding: 14 }}>مفيش أوامر شراء</td></tr> : null}
                </tbody>
              </table>
            </div>
          </div>

          <div className="card" style={{ boxShadow: 'none' }}>
            <div className="card-head"><h3>الدفعات</h3></div>
            <div className="table-wrap">
              <table className="tbl">
                <thead><tr><th>التاريخ</th><th>المبلغ</th><th>الطريقة</th><th>أمر الشراء</th><th>ملاحظة</th></tr></thead>
                <tbody>
                  {supDetail.payments.map((p: any) => (
                    <tr key={p.id}>
                      <td className="small">{dateTime(p.created_at)}</td>
                      <td className="num">{money(Number(p.amount))}</td>
                      <td className="small">{PAYMENT_LABELS[p.method] || p.method}</td>
                      <td className="mono small">{p.po_no || 'على الحساب'}</td>
                      <td className="small muted">{p.note || '—'}</td>
                    </tr>
                  ))}
                  {supDetail.payments.length === 0 ? <tr><td colSpan={5} className="muted small" style={{ textAlign: 'center', padding: 14 }}>مفيش دفعات</td></tr> : null}
                </tbody>
              </table>
            </div>
            <div className="card-body row" style={{ gap: 8 }}>
              <TextInput style={{ width: 130 }} type="number" placeholder="مبلغ" value={payForm.amount} onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })} />
              <Select style={{ width: 130 }} value={payForm.method} onChange={(e) => setPayForm({ ...payForm, method: e.target.value })}>
                <option value="cash">كاش</option>
                <option value="visa">فيزا</option>
                <option value="wallet">محفظة</option>
                <option value="instapay">إنستاباي</option>
              </Select>
              <TextInput style={{ flex: 1 }} placeholder="ملاحظة (اختياري)" value={payForm.note} onChange={(e) => setPayForm({ ...payForm, note: e.target.value })} />
              <button
                className="btn btn-teal"
                onClick={async () => {
                  try {
                    await api.purchasing.pay({ supplier_id: supDetail.supplier.id, amount: Number(payForm.amount), method: payForm.method, note: payForm.note });
                    toast.push('ok', 'الدفعة اتسجلت');
                    await openSupplier(supDetail.supplier.id);
                    loadSuppliers();
                    loadReport();
                  } catch (e: any) {
                    toast.push('err', e?.message || 'تعذر التسجيل');
                  }
                }}
              >
                تسجيل دفعة
              </button>
            </div>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}
