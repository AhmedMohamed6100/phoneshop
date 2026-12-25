import { useEffect, useState } from 'react';
import type { RepairOrder, User } from '../../../shared/types';
import { api, dateOnly, money, STATUS_FLOW, STATUS_LABELS } from '../lib/api';
import { Badge, Empty, Loading, Tabs } from '../components/ui';
import OrderDetail from './OrderDetail';

export default function Orders({ user }: { user: User }) {
  const [status, setStatus] = useState<string>('open');
  const [search, setSearch] = useState('');
  const [rows, setRows] = useState<RepairOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [openId, setOpenId] = useState<number | null>(null);

  const load = () => {
    setLoading(true);
    api.orders
      .list({ status: status === 'open' ? undefined : status, open_only: status === 'open', search })
      .then((r: RepairOrder[]) => { setRows(r); setError(''); })
      .catch((e: any) => setError(e?.message || 'حصل خطأ'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    const t = setTimeout(load, 180);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, search]);

  const tabs = [
    { key: 'open', label: 'المفتوحة' },
    ...STATUS_FLOW.map((s) => ({ key: s, label: STATUS_LABELS[s] })),
    { key: 'cancelled', label: 'ملغي' },
    { key: 'all', label: 'الكل' },
  ];

  return (
    <div className="page">
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <Tabs value={status} onChange={setStatus} items={tabs} />
        <div className="search" style={{ width: 300 }}>
          <input className="input" placeholder="رقم الأمر / اسم العميل / رقم الموبايل / IMEI" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
      </div>

      <div className="card">
        {loading ? <Loading /> : error ? <div className="alert alert-err" style={{ margin: 16 }}>{error}</div> : (
          <div className="table-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th>رقم الأمر</th><th>العميل</th><th>الجهاز</th><th>العطل</th>
                  <th>الفني</th><th>الحالة</th><th>الاستلام</th><th>الإجمالي</th><th>الفاتورة</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((o) => (
                  <tr key={o.id} className="clickable" onClick={() => setOpenId(o.id)}>
                    <td className="mono">{o.order_no}</td>
                    <td>{o.customer_name}<div className="small muted num">{o.customer_phone}</div></td>
                    <td>{o.brand} {o.model}</td>
                    <td className="ellipsis small">{o.fault_desc}</td>
                    <td>{o.technician_name || <span className="muted">—</span>}</td>
                    <td><Badge value={o.status} label={STATUS_LABELS[o.status]} /></td>
                    <td className="small">{dateOnly(o.received_at)}</td>
                    <td className="num">{money(Number(o.total))}</td>
                    <td>{o.invoice_status ? <Badge value={o.invoice_status} label={o.invoice_status === 'paid' ? 'مدفوعة' : o.invoice_status === 'partial' ? 'جزئي' : 'غير مدفوعة'} /> : <span className="muted small">—</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {rows.length === 0 ? <Empty text="مفيش أوامر في القسم ده" /> : null}
          </div>
        )}
      </div>

      {openId ? (
        <OrderDetail
          orderId={openId}
          user={user}
          onClose={() => setOpenId(null)}
          onChanged={load}
        />
      ) : null}
    </div>
  );
}
