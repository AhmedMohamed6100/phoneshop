import { useEffect, useState } from 'react';
import type { Invoice, User } from '../../../shared/types';
import { api, dateOnly, dateTime, INVOICE_STATUS_LABELS, money, PAYMENT_LABELS } from '../lib/api';
import { Badge, Empty, Field, Loading, Modal, Select, TextInput, useToast } from '../components/ui';

const KIND_LABELS: Record<string, string> = {
  repair: 'صيانة',
  used_device: 'جهاز مستعمل',
  parts: 'قطع غيار',
  pos: 'بيع مباشر',
};

export default function Invoices({ user }: { user: User }) {
  const toast = useToast();
  const [rows, setRows] = useState<Invoice[]>([]);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const [loading, setLoading] = useState(true);
  const [detail, setDetail] = useState<{ invoice: Invoice; items: any[]; payments: any[] } | null>(null);
  const [pay, setPay] = useState({ amount: '', method: 'cash', note: '' });
  const [shop, setShop] = useState<any>({});

  const load = () => {
    setLoading(true);
    api.invoices.list({ search, status }).then((r: Invoice[]) => setRows(r)).catch((e: any) => toast.push('err', e.message)).finally(() => setLoading(false));
  };

  useEffect(() => {
    const t = setTimeout(load, 180);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search, status]);

  useEffect(() => { api.settings.get().then(setShop).catch(() => {}); }, []);

  const open = async (id: number) => {
    try {
      const d = await api.invoices.get(id);
      setDetail(d as any);
      setPay({ amount: String(Math.max(0, Number((d as any).invoice.total) - Number((d as any).invoice.paid))), method: 'cash', note: '' });
    } catch (e: any) {
      toast.push('err', e.message);
    }
  };

  const addPayment = async () => {
    if (!detail) return;
    try {
      await api.invoices.addPayment(detail.invoice.id, Number(pay.amount), pay.method, pay.note);
      toast.push('ok', 'الدفعة اتسجلت');
      await open(detail.invoice.id);
      load();
    } catch (e: any) {
      toast.push('err', e?.message || 'تعذر تسجيل الدفعة');
    }
  };

  const totalOutstanding = rows.filter((r) => r.status === 'unpaid' || r.status === 'partial').reduce((s, r) => s + (Number(r.total) - Number(r.paid)), 0);

  return (
    <div className="page">
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <div className="row">
          <div className="search" style={{ width: 280 }}>
            <input className="input" placeholder="رقم الفاتورة / العميل / الموبايل" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <Select style={{ width: 170 }} value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="all">كل الفواتير</option>
            <option value="unpaid">غير مدفوعة</option>
            <option value="partial">مدفوعة جزئياً</option>
            <option value="paid">مدفوعة</option>
            <option value="void">ملغية</option>
          </Select>
        </div>
        <span className="muted small">مستحقات غير محصلة: <b className="num">{money(totalOutstanding)}</b></span>
      </div>

      <div className="card">
        {loading ? <Loading /> : (
          <div className="table-wrap">
            <table className="tbl">
              <thead><tr><th>الفاتورة</th><th>النوع</th><th>العميل</th><th>الإجمالي</th><th>المدفوع</th><th>المتبقي</th><th>الحالة</th><th>التاريخ</th></tr></thead>
              <tbody>
                {rows.map((i) => (
                  <tr key={i.id} className="clickable" onClick={() => open(i.id)}>
                    <td className="mono">{i.invoice_no}</td>
                    <td className="small">{KIND_LABELS[i.kind] || i.kind}{i.order_no ? <div className="small muted mono">{i.order_no}</div> : null}</td>
                    <td>{i.customer_name}<div className="small muted num">{i.customer_phone}</div></td>
                    <td className="num">{money(Number(i.total))}</td>
                    <td className="num">{money(Number(i.paid))}</td>
                    <td className="num">{money(Math.max(0, Number(i.total) - Number(i.paid)))}</td>
                    <td><Badge value={i.status} label={INVOICE_STATUS_LABELS[i.status]} /></td>
                    <td className="small">{dateOnly(i.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {rows.length === 0 ? <Empty text="مفيش فواتير" /> : null}
          </div>
        )}
      </div>

      {detail ? (
        <Modal
          title={`فاتورة ${detail.invoice.invoice_no}`}
          onClose={() => setDetail(null)}
          size="wide"
          footer={
            <>
              <button className="btn btn-primary no-print" onClick={() => window.print()}>طباعة</button>
              {detail.invoice.status !== 'paid' && detail.invoice.status !== 'void' ? (
                <div className="row no-print" style={{ gap: 8, marginInlineStart: 12 }}>
                  <TextInput style={{ width: 120 }} type="number" value={pay.amount} onChange={(e) => setPay({ ...pay, amount: e.target.value })} />
                  <Select style={{ width: 120 }} value={pay.method} onChange={(e) => setPay({ ...pay, method: e.target.value })}>
                    <option value="cash">كاش</option>
                    <option value="visa">فيزا</option>
                    <option value="wallet">محفظة</option>
                    <option value="instapay">إنستاباي</option>
                  </Select>
                  <button className="btn btn-teal" onClick={addPayment}>تسجيل دفعة</button>
                </div>
              ) : null}
              <button className="btn btn-ghost no-print" onClick={() => setDetail(null)} style={{ marginInlineStart: 'auto' }}>إغلاق</button>
            </>
          }
        >
          <div className="invoice-print">
            <div className="ip-head">
              <div>
                <div className="ip-shop">{shop.shop_name}</div>
                <div className="small muted">{shop.shop_address}</div>
                <div className="small muted">{shop.shop_phone}</div>
              </div>
              <div style={{ textAlign: 'left' }}>
                <div className="strong">فاتورة {KIND_LABELS[detail.invoice.kind] || 'بيع'}</div>
                <div className="mono">{detail.invoice.invoice_no}</div>
                <div className="small muted">{dateOnly(detail.invoice.created_at)}</div>
              </div>
            </div>
            <div className="grid grid-2" style={{ marginTop: 14 }}>
              <div className="small"><b>العميل:</b> {detail.invoice.customer_name}<div><b>الموبايل:</b> {detail.invoice.customer_phone}</div></div>
              {detail.invoice.order_no ? <div className="small"><b>أمر الصيانة:</b> <span className="mono">{detail.invoice.order_no}</span></div> : null}
            </div>
            <table>
              <thead><tr><th>البند</th><th>الكمية</th><th>السعر</th><th>الإجمالي</th></tr></thead>
              <tbody>
                {detail.items.map((it) => (
                  <tr key={it.id}>
                    <td>{it.description} <span className="small muted">({it.kind === 'labor' ? 'أجر' : it.kind === 'part' ? 'قطعة' : it.kind === 'device' ? 'جهاز' : it.kind === 'product' ? 'منتج' : 'أخرى'})</span></td>
                    <td className="num">{it.qty}</td>
                    <td className="num">{money(Number(it.unit_price))}</td>
                    <td className="num">{money(Number(it.total))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="ip-total">
              <table>
                <tbody>
                  <tr><td>المجموع</td><td className="num">{money(Number(detail.invoice.subtotal))}</td></tr>
                  <tr><td>الخصم</td><td className="num">{money(Number(detail.invoice.discount))}</td></tr>
                  <tr><td className="strong">الإجمالي</td><td className="num strong">{money(Number(detail.invoice.total))}</td></tr>
                  <tr><td>المدفوع</td><td className="num">{money(Number(detail.invoice.paid))}</td></tr>
                  <tr><td className="strong">المتبقي</td><td className="num strong">{money(Math.max(0, Number(detail.invoice.total) - Number(detail.invoice.paid)))}</td></tr>
                </tbody>
              </table>
            </div>
            {detail.payments.length > 0 ? (
              <div className="small" style={{ marginTop: 12 }}>
                <b>الدفعات:</b>
                {detail.payments.map((p) => (
                  <div key={p.id} className="muted">{dateTime(p.created_at)} — {money(Number(p.amount))} ({PAYMENT_LABELS[p.method] || p.method})</div>
                ))}
              </div>
            ) : null}
            <div className="small muted" style={{ marginTop: 14 }}>{shop.invoice_footer}</div>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}
