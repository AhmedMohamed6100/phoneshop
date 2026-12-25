import { useEffect, useState } from 'react';
import type { OrderPart, Part, RepairOrder, User } from '../../../shared/types';
import { api, dateOnly, dateTime, money, PAYMENT_LABELS, STATUS_FLOW, STATUS_LABELS } from '../lib/api';
import { Badge, Field, Loading, Modal, Select, TextArea, TextInput, useToast } from '../components/ui';

interface Detail {
  order: RepairOrder;
  device: any;
  customer: any;
  parts: OrderPart[];
  events: any[];
  invoice: any;
  warranty: any;
}

export default function OrderDetail({
  orderId, user, onClose, onChanged,
}: {
  orderId: number;
  user: User;
  onClose: () => void;
  onChanged: () => void;
}) {
  const toast = useToast();
  const [data, setData] = useState<Detail | null>(null);
  const [parts, setParts] = useState<Part[]>([]);
  const [techs, setTechs] = useState<{ id: number; full_name: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const [showReceipt, setShowReceipt] = useState(false);
  const [form, setForm] = useState({ diagnosis: '', labor: '0', technician_id: '', warranty: '30', commission_type: 'percent', commission_value: '10', priority: 'normal', promised: '', notes: '' });
  const [partToAdd, setPartToAdd] = useState({ part_id: '', qty: '1' });
  const [shop, setShop] = useState<any>({ shop_name: '', shop_phone: '', shop_address: '', invoice_footer: '' });

  const load = async () => {
    try {
      const d = (await api.orders.get(orderId)) as Detail;
      setData(d);
      setForm({
        diagnosis: d.order.diagnosis || '',
        labor: String(d.order.labor_price ?? 0),
        technician_id: d.order.technician_id ? String(d.order.technician_id) : '',
        warranty: String(d.order.warranty_days ?? 0),
        commission_type: d.order.commission_type,
        commission_value: String(d.order.commission_value ?? 0),
        priority: d.order.priority,
        promised: d.order.promised_at || '',
        notes: d.order.notes || '',
      });
    } catch (e: any) {
      toast.push('err', e?.message || 'تعذر تحميل الأمر');
    }
  };

  useEffect(() => {
    load();
    api.parts.list().then(setParts).catch(() => {});
    api.users.technicians().then(setTechs).catch(() => {});
    api.settings.get().then(setShop).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orderId]);

  if (!data) {
    return <Modal title="أمر صيانة" onClose={onClose} size="wide"><Loading /></Modal>;
  }

  const o = data.order;
  const canEdit = user.role !== 'technician' || o.technician_id === user.id || o.technician_id === null;

  const saveEdits = async () => {
    setBusy(true);
    try {
      await api.orders.update(orderId, {
        diagnosis: form.diagnosis,
        labor_price: Number(form.labor || 0),
        technician_id: form.technician_id ? Number(form.technician_id) : null,
        warranty_days: Number(form.warranty || 0),
        commission_type: form.commission_type,
        commission_value: Number(form.commission_value || 0),
        priority: form.priority,
        promised_at: form.promised,
        notes: form.notes,
      });
      toast.push('ok', 'تم الحفظ');
      await load();
      onChanged();
    } catch (e: any) {
      toast.push('err', e?.message || 'تعذر الحفظ');
    } finally {
      setBusy(false);
    }
  };

  const nextStatus = () => {
    const idx = STATUS_FLOW.indexOf(o.status as any);
    return idx >= 0 && idx < STATUS_FLOW.length - 1 ? STATUS_FLOW[idx + 1] : null;
  };

  const setStatus = async (status: string) => {
    setBusy(true);
    try {
      await api.orders.setStatus(orderId, status, '');
      toast.push('ok', `الحالة اتغيرت لـ ${STATUS_LABELS[status as keyof typeof STATUS_LABELS]}`);
      await load();
      onChanged();
    } catch (e: any) {
      toast.push('err', e?.message || 'تعذر تغيير الحالة');
    } finally {
      setBusy(false);
    }
  };

  const addPart = async () => {
    if (!partToAdd.part_id) { toast.push('err', 'اختار قطعة'); return; }
    setBusy(true);
    try {
      await api.orders.addPart(orderId, Number(partToAdd.part_id), Number(partToAdd.qty || 1));
      setPartToAdd({ part_id: '', qty: '1' });
      toast.push('ok', 'القطعة اتضافت على الأمر واتخصمت من المخزون');
      await load();
      onChanged();
    } catch (e: any) {
      toast.push('err', e?.message || 'تعذر إضافة القطعة');
    } finally {
      setBusy(false);
    }
  };

  const removePart = async (id: number) => {
    try {
      await api.orders.removePart(id);
      toast.push('ok', 'القطعة اترجعت للمخزون');
      await load();
      onChanged();
    } catch (e: any) {
      toast.push('err', e?.message || 'تعذر الحذف');
    }
  };

  const createInvoice = async () => {
    setBusy(true);
    try {
      const inv = await api.invoices.fromOrder(orderId, 0);
      toast.push('ok', `فاتورة ${inv.invoice_no} اتعملت`);
      await load();
      onChanged();
    } catch (e: any) {
      toast.push('err', e?.message || 'تعذر إنشاء الفاتورة');
    } finally {
      setBusy(false);
    }
  };

  const next = nextStatus();

  return (
    <Modal
      title={`أمر صيانة ${o.order_no}`}
      onClose={onClose}
      size="wide"
      footer={
        <>
          {next ? <button className="btn btn-primary" disabled={busy} onClick={() => setStatus(next)}>التالي: {STATUS_LABELS[next]}</button> : null}
          <button className="btn" onClick={() => setShowReceipt(true)}>طباعة إيصال الاستلام</button>
          {data.invoice ? (
            <button className="btn" onClick={() => setShowReceipt(true)}>عرض الفاتورة {data.invoice.invoice_no}</button>
          ) : (
            <button className="btn btn-teal" disabled={busy} onClick={createInvoice}>إنشاء فاتورة</button>
          )}
          <button className="btn btn-ghost" onClick={onClose} style={{ marginInlineStart: 'auto' }}>إغلاق</button>
        </>
      }
    >
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <div>
          <div className="strong" style={{ fontSize: 16 }}>{data.customer.name} <span className="muted small num">{data.customer.phone}</span></div>
          <div className="muted small">{o.brand} {o.model} • IMEI {data.device.imei || '—'} • {data.device.color || ''}</div>
        </div>
        <div style={{ textAlign: 'left' }}>
          <Badge value={o.status} label={STATUS_LABELS[o.status]} />
          <div className="small muted" style={{ marginTop: 6 }}>دخل: {dateOnly(o.received_at)}</div>
        </div>
      </div>

      <div className="stepper">
        {STATUS_FLOW.map((s, i) => {
          const currentIdx = STATUS_FLOW.indexOf(o.status as any);
          const cls = o.status === s ? 'current' : currentIdx > i ? 'done' : '';
          return (
            <span key={s} style={{ display: 'contents' }}>
              <span className={`step ${cls}`}>{currentIdx > i ? '✓ ' : ''}{STATUS_LABELS[s]}</span>
              {i < STATUS_FLOW.length - 1 ? <span className="step-arrow">←</span> : null}
            </span>
          );
        })}
      </div>

      <div className="grid grid-2">
        <div className="card" style={{ boxShadow: 'none' }}>
          <div className="card-head"><h3>بيانات الجهاز</h3></div>
          <div className="card-body small" style={{ display: 'grid', gap: 6 }}>
            <div><span className="muted">العطل: </span>{o.fault_desc}</div>
            <div><span className="muted">حالة الجهاز: </span>{data.device.condition_notes || '—'}</div>
            <div><span className="muted">الملحقات: </span>{(JSON.parse(data.device.accessories || '[]') as string[]).join('، ') || 'لا شيء'}</div>
            <div><span className="muted">القفل: </span>{data.device.lock_type === 'none' ? 'مفتوح' : `${data.device.lock_type} — ${data.device.lock_note || '—'}`}</div>
            <div><span className="muted">الاستلام المتوقع: </span>{dateOnly(o.promised_at)}</div>
            {o.notes ? <div><span className="muted">ملاحظات: </span>{o.notes}</div> : null}
          </div>
        </div>

        <div className="card" style={{ boxShadow: 'none' }}>
          <div className="card-head"><h3>تعديل البيانات</h3></div>
          <div className="card-body" style={{ display: 'grid', gap: 10 }}>
            <div className="grid grid-2">
              <Field label="الفني">
                <Select value={form.technician_id} onChange={(e) => setForm({ ...form, technician_id: e.target.value })} disabled={!canEdit}>
                  <option value="">بدون تحديد</option>
                  {techs.map((t) => <option key={t.id} value={t.id}>{t.full_name}</option>)}
                </Select>
              </Field>
              <Field label="الأولوية">
                <Select value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })} disabled={!canEdit}>
                  <option value="normal">عادي</option>
                  <option value="urgent">مستعجل</option>
                </Select>
              </Field>
              <Field label="قيمة الإصلاح"><TextInput type="number" value={form.labor} onChange={(e) => setForm({ ...form, labor: e.target.value })} disabled={!canEdit} /></Field>
              <Field label="الضمان (يوم)"><TextInput type="number" value={form.warranty} onChange={(e) => setForm({ ...form, warranty: e.target.value })} disabled={!canEdit} /></Field>
              <Field label="نوع العمولة">
                <Select value={form.commission_type} onChange={(e) => setForm({ ...form, commission_type: e.target.value })} disabled={!canEdit}>
                  <option value="percent">نسبة %</option>
                  <option value="fixed">ثابت</option>
                  <option value="none">بدون</option>
                </Select>
              </Field>
              <Field label="قيمة العمولة"><TextInput type="number" value={form.commission_value} onChange={(e) => setForm({ ...form, commission_value: e.target.value })} disabled={!canEdit || form.commission_type === 'none'} /></Field>
            </div>
            <Field label="التشخيص"><TextArea value={form.diagnosis} onChange={(e) => setForm({ ...form, diagnosis: e.target.value })} disabled={!canEdit} /></Field>
            <button className="btn btn-primary btn-sm" onClick={saveEdits} disabled={busy || !canEdit}>حفظ التعديلات</button>
          </div>
        </div>
      </div>

      <div className="card" style={{ boxShadow: 'none' }}>
        <div className="card-head">
          <h3>قطع الغيار المستخدمة</h3>
          <div className="spacer" />
          <div className="row" style={{ gap: 8 }}>
            <Select style={{ width: 260 }} value={partToAdd.part_id} onChange={(e) => setPartToAdd({ ...partToAdd, part_id: e.target.value })}>
              <option value="">اختار قطعة...</option>
              {parts.map((p) => <option key={p.id} value={p.id}>{p.name} — متاح {p.qty} — {p.sale_price} ج.م</option>)}
            </Select>
            <TextInput style={{ width: 80 }} type="number" value={partToAdd.qty} onChange={(e) => setPartToAdd({ ...partToAdd, qty: e.target.value })} />
            <button className="btn btn-teal btn-sm" onClick={addPart} disabled={busy || !canEdit}>إضافة</button>
          </div>
        </div>
        <div className="table-wrap">
          <table className="tbl">
            <thead><tr><th>القطعة</th><th>الكمية</th><th>سعر البيع</th><th>الإجمالي</th><th /></tr></thead>
            <tbody>
              {data.parts.map((p) => (
                <tr key={p.id}>
                  <td>{p.part_name} <span className="muted small mono">{p.sku}</span></td>
                  <td className="num">{p.qty}</td>
                  <td className="num">{money(Number(p.unit_price))}</td>
                  <td className="num">{money(Number(p.unit_price) * Number(p.qty))}</td>
                  <td>{canEdit ? <button className="btn btn-ghost btn-sm" onClick={() => removePart(p.id)}>حذف</button> : null}</td>
                </tr>
              ))}
              {data.parts.length === 0 ? <tr><td colSpan={5} className="muted small" style={{ textAlign: 'center', padding: 16 }}>مفيش قطع مستخدمة</td></tr> : null}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={3}>أجر الإصلاح</td>
                <td className="num" colSpan={2}>{money(Number(o.labor_price))}</td>
              </tr>
              <tr>
                <td colSpan={3}>قطع الغيار</td>
                <td className="num" colSpan={2}>{money(Number(o.parts_total))}</td>
              </tr>
              <tr>
                <td colSpan={3}>الإجمالي</td>
                <td className="num" colSpan={2}>{money(Number(o.total))}</td>
              </tr>
              {Number(o.deposit) > 0 ? (
                <tr><td colSpan={3}>عربون مدفوع</td><td className="num" colSpan={2}>{money(Number(o.deposit))}</td></tr>
              ) : null}
              <tr>
                <td colSpan={3}>عمولة الفني ({o.commission_type === 'percent' ? `${o.commission_value}%` : o.commission_type === 'fixed' ? 'ثابت' : 'بدون'})</td>
                <td className="num" colSpan={2}>{money(Number(o.commission_amount))}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      <div className="grid grid-2">
        <div className="card" style={{ boxShadow: 'none' }}>
          <div className="card-head"><h3>سجل الحالات</h3></div>
          <div className="card-body" style={{ display: 'grid', gap: 8 }}>
            {data.events.map((e: any) => (
              <div key={e.id} className="row" style={{ justifyContent: 'space-between' }}>
                <span className="small">{STATUS_LABELS[e.to_status as keyof typeof STATUS_LABELS]}{e.note ? ` — ${e.note}` : ''}</span>
                <span className="small muted">{dateTime(e.created_at)} • {e.user_name || '—'}</span>
              </div>
            ))}
          </div>
        </div>
        <div className="card" style={{ boxShadow: 'none' }}>
          <div className="card-head"><h3>الفاتورة والضمان</h3></div>
          <div className="card-body" style={{ display: 'grid', gap: 8 }}>
            {data.invoice ? (
              <>
                <div className="row" style={{ justifyContent: 'space-between' }}>
                  <span className="small">فاتورة <b className="mono">{data.invoice.invoice_no}</b></span>
                  <Badge value={data.invoice.status} label={data.invoice.status === 'paid' ? 'مدفوعة' : data.invoice.status === 'partial' ? 'جزئي' : 'غير مدفوعة'} />
                </div>
                <div className="row" style={{ justifyContent: 'space-between' }}>
                  <span className="small muted">الإجمالي / المدفوع</span>
                  <span className="small num">{money(data.invoice.total)} / {money(data.invoice.paid)}</span>
                </div>
              </>
            ) : <span className="small muted">مفيش فاتورة لسه</span>}
            {data.warranty ? (
              <div className="alert alert-info small" style={{ marginTop: 6 }}>
                ضمان من {dateOnly(data.warranty.start_date)} إلى {dateOnly(data.warranty.end_date)} ({data.warranty.days} يوم)
              </div>
            ) : null}
          </div>
        </div>
      </div>

      {showReceipt ? (
        <Modal title="إيصال استلام جهاز" onClose={() => setShowReceipt(false)} footer={<button className="btn btn-primary no-print" onClick={() => window.print()}>طباعة</button>}>
          <div className="invoice-print">
            <div className="ip-head">
              <div>
                <div className="ip-shop">{shop.shop_name}</div>
                <div className="small muted">{shop.shop_address}</div>
                <div className="small muted">{shop.shop_phone}</div>
              </div>
              <div style={{ textAlign: 'left' }}>
                <div className="strong">إيصال استلام جهاز</div>
                <div className="mono">{o.order_no}</div>
                <div className="small muted">{dateOnly(o.received_at)}</div>
              </div>
            </div>
            <div className="grid grid-2" style={{ marginTop: 14 }}>
              <div className="small">
                <div><b>العميل:</b> {data.customer.name}</div>
                <div><b>الموبايل:</b> {data.customer.phone}</div>
              </div>
              <div className="small">
                <div><b>الجهاز:</b> {o.brand} {o.model}</div>
                <div><b>IMEI:</b> {data.device.imei || '—'}</div>
              </div>
            </div>
            <table>
              <thead><tr><th>العطل</th><th>الملحقات</th><th>القفل</th></tr></thead>
              <tbody>
                <tr>
                  <td>{o.fault_desc}</td>
                  <td>{(JSON.parse(data.device.accessories || '[]') as string[]).join('، ') || 'لا شيء'}</td>
                  <td>{data.device.lock_type === 'none' ? 'مفتوح' : `${data.device.lock_type}: ${data.device.lock_note || ''}`}</td>
                </tr>
              </tbody>
            </table>
            <div className="small" style={{ marginTop: 12 }}>القيمة التقديرية: <b>{money(Number(o.total))}</b>{Number(o.deposit) > 0 ? ` — عربون: ${money(Number(o.deposit))}` : ''} — الضمان: {o.warranty_days} يوم</div>
            <div className="small muted" style={{ marginTop: 12, lineHeight: 1.9 }}>
              • المحل غير مسؤول عن أي بيانات على الجهاز، وبننصح بعمل نسخة احتياطية قبل الإصلاح.<br />
              • الأجهزة اللي مش هتتسلم خلال 30 يوم من تاريخ الإشعار تتحمل مصاريف تخزين.<br />
              • الضمان لا يغطي الكسر أو دخول المياه أو فك الجهاز من غير المحل.
            </div>
            {o.signature ? (
              <div style={{ marginTop: 18 }}>
                <div className="small muted">توقيع العميل:</div>
                <img src={o.signature} alt="توقيع" style={{ height: 60 }} />
              </div>
            ) : null}
          </div>
        </Modal>
      ) : null}
    </Modal>
  );
}
