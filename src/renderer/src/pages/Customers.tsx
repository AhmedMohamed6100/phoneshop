import { useEffect, useState } from 'react';
import type { Customer, User } from '../../../shared/types';
import { api, dateOnly, money } from '../lib/api';
import { Badge, Empty, Field, Loading, Modal, TextArea, TextInput, useToast } from '../components/ui';

export default function Customers({ user }: { user: User }) {
  const toast = useToast();
  const [rows, setRows] = useState<Customer[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<Partial<Customer> | null>(null);
  const [detail, setDetail] = useState<any>(null);

  const load = () => {
    setLoading(true);
    api.customers.list(search).then((r: Customer[]) => setRows(r)).catch((e: any) => toast.push('err', e.message)).finally(() => setLoading(false));
  };

  useEffect(() => {
    const t = setTimeout(load, 200);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  const save = async () => {
    if (!editing) return;
    try {
      await api.customers.save(editing as any);
      toast.push('ok', 'تم الحفظ');
      setEditing(null);
      load();
    } catch (e: any) {
      toast.push('err', e?.message || 'تعذر الحفظ');
    }
  };

  const openDetail = async (id: number) => {
    try {
      setDetail(await api.customers.get(id));
    } catch (e: any) {
      toast.push('err', e?.message);
    }
  };

  return (
    <div className="page">
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <div className="search" style={{ width: 320 }}>
          <input className="input" placeholder="اسم العميل أو رقم الموبايل" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <button className="btn btn-primary" onClick={() => setEditing({ name: '', phone: '' })}>+ عميل جديد</button>
      </div>

      <div className="card">
        {loading ? <Loading /> : (
          <div className="table-wrap">
            <table className="tbl">
              <thead><tr><th>الاسم</th><th>الموبايل</th><th>العنوان</th><th>أوامر</th><th>إجمالي المدفوع</th><th>تاريخ التسجيل</th><th /></tr></thead>
              <tbody>
                {rows.map((c) => (
                  <tr key={c.id} className="clickable" onClick={() => openDetail(c.id)}>
                    <td className="strong">{c.name}</td>
                    <td className="num">{c.phone}</td>
                    <td className="small muted ellipsis">{c.address || '—'}</td>
                    <td className="num">{c.orders_count}</td>
                    <td className="num">{money(Number(c.total_spent))}</td>
                    <td className="small">{dateOnly(c.created_at)}</td>
                    <td><button className="btn btn-ghost btn-sm" onClick={(e) => { e.stopPropagation(); setEditing(c); }}>تعديل</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
            {rows.length === 0 ? <Empty text="مفيش عملاء" /> : null}
          </div>
        )}
      </div>

      {editing ? (
        <Modal
          title={editing.id ? 'تعديل عميل' : 'عميل جديد'}
          onClose={() => setEditing(null)}
          size="narrow"
          footer={<><button className="btn btn-primary" onClick={save}>حفظ</button><button className="btn" onClick={() => setEditing(null)}>إلغاء</button></>}
        >
          <Field label="الاسم *"><TextInput value={editing.name || ''} onChange={(e) => setEditing({ ...editing, name: e.target.value })} /></Field>
          <Field label="الموبايل *"><TextInput value={editing.phone || ''} onChange={(e) => setEditing({ ...editing, phone: e.target.value })} /></Field>
          <Field label="رقم إضافي"><TextInput value={editing.alt_phone || ''} onChange={(e) => setEditing({ ...editing, alt_phone: e.target.value })} /></Field>
          <Field label="العنوان"><TextInput value={editing.address || ''} onChange={(e) => setEditing({ ...editing, address: e.target.value })} /></Field>
          <Field label="ملاحظات"><TextArea value={editing.notes || ''} onChange={(e) => setEditing({ ...editing, notes: e.target.value })} /></Field>
        </Modal>
      ) : null}

      {detail ? (
        <Modal title={`ملف العميل: ${detail.customer.name}`} onClose={() => setDetail(null)} size="wide">
          <div className="grid grid-3">
            <div className="card" style={{ boxShadow: 'none' }}><div className="card-body"><div className="muted small">الموبايل</div><div className="strong num">{detail.customer.phone}</div></div></div>
            <div className="card" style={{ boxShadow: 'none' }}><div className="card-body"><div className="muted small">عدد الأجهزة</div><div className="strong">{detail.devices.length}</div></div></div>
            <div className="card" style={{ boxShadow: 'none' }}><div className="card-body"><div className="muted small">إجمالي المدفوع</div><div className="strong">{money(Number(detail.customer.total_spent))}</div></div></div>
          </div>
          <div className="card" style={{ boxShadow: 'none' }}>
            <div className="card-head"><h3>أوامر الصيانة</h3></div>
            <div className="table-wrap">
              <table className="tbl">
                <thead><tr><th>الأمر</th><th>الجهاز</th><th>الحالة</th><th>الإجمالي</th><th>التاريخ</th></tr></thead>
                <tbody>
                  {detail.orders.map((o: any) => (
                    <tr key={o.id}>
                      <td className="mono">{o.order_no}</td>
                      <td>{o.brand} {o.model}</td>
                      <td><Badge value={o.status} /></td>
                      <td className="num">{money(Number(o.total))}</td>
                      <td className="small">{dateOnly(o.received_at)}</td>
                    </tr>
                  ))}
                  {detail.orders.length === 0 ? <tr><td colSpan={5} className="muted small" style={{ textAlign: 'center', padding: 14 }}>مفيش أوامر</td></tr> : null}
                </tbody>
              </table>
            </div>
          </div>
          <div className="card" style={{ boxShadow: 'none' }}>
            <div className="card-head"><h3>الفواتير</h3></div>
            <div className="table-wrap">
              <table className="tbl">
                <thead><tr><th>الفاتورة</th><th>النوع</th><th>الإجمالي</th><th>المدفوع</th><th>الحالة</th><th>التاريخ</th></tr></thead>
                <tbody>
                  {detail.invoices.map((i: any) => (
                    <tr key={i.id}>
                      <td className="mono">{i.invoice_no}</td>
                      <td className="small">{i.kind === 'repair' ? 'صيانة' : i.kind === 'used_device' ? 'جهاز مستعمل' : 'قطع'}</td>
                      <td className="num">{money(i.total)}</td>
                      <td className="num">{money(i.paid)}</td>
                      <td><Badge value={i.status} /></td>
                      <td className="small">{dateOnly(i.created_at)}</td>
                    </tr>
                  ))}
                  {detail.invoices.length === 0 ? <tr><td colSpan={6} className="muted small" style={{ textAlign: 'center', padding: 14 }}>مفيش فواتير</td></tr> : null}
                </tbody>
              </table>
            </div>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}
