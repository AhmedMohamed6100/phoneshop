import { useEffect, useState } from 'react';
import type { User, Warranty } from '../../../shared/types';
import { api, dateOnly, dateTime, daysLeft } from '../lib/api';
import { Badge, Empty, Field, Loading, Modal, Select, TextArea, TextInput, useToast } from '../components/ui';

const STATUS_LABELS: Record<string, string> = { active: 'ساري', expired: 'منتهي', void: 'ملغي' };

export default function Warranties({ user }: { user: User }) {
  const toast = useToast();
  const [rows, setRows] = useState<Warranty[]>([]);
  const [status, setStatus] = useState('active');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [detail, setDetail] = useState<any>(null);
  const [claim, setClaim] = useState({ description: '', cost: '0', resolution: '' });

  const load = () => {
    setLoading(true);
    api.warranties.list({ status, search }).then((r: Warranty[]) => setRows(r)).catch((e: any) => toast.push('err', e.message)).finally(() => setLoading(false));
  };

  useEffect(() => {
    const t = setTimeout(load, 180);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, search]);

  const open = async (id: number) => {
    try {
      setDetail(await api.warranties.get(id));
    } catch (e: any) {
      toast.push('err', e.message);
    }
  };

  const addClaim = async () => {
    if (!detail) return;
    try {
      await api.warranties.addClaim(detail.warranty.id, { description: claim.description, cost: Number(claim.cost || 0) });
      toast.push('ok', 'الشكوى اتسجلت');
      setClaim({ description: '', cost: '0', resolution: '' });
      await open(detail.warranty.id);
      load();
    } catch (e: any) {
      toast.push('err', e?.message || 'تعذر التسجيل');
    }
  };

  const closeClaim = async (id: number) => {
    try {
      await api.warranties.closeClaim(id, 'تم الحل', 0);
      await open(detail.warranty.id);
      toast.push('ok', 'الشكوى اتقفلت');
    } catch (e: any) {
      toast.push('err', e.message);
    }
  };

  return (
    <div className="page">
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <div className="row">
          <Select style={{ width: 160 }} value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="active">ساري</option>
            <option value="expired">منتهي</option>
            <option value="void">ملغي</option>
            <option value="all">الكل</option>
          </Select>
          <div className="search" style={{ width: 280 }}>
            <input className="input" placeholder="اسم العميل / رقمه / رقم الأمر" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
        </div>
        <span className="muted small">الضمان بيتعمل تلقائياً عند تسليم أمر صيانة أو بيع جهاز مستعمل.</span>
      </div>

      <div className="card">
        {loading ? <Loading /> : (
          <div className="table-wrap">
            <table className="tbl">
              <thead><tr><th>النوع</th><th>العميل</th><th>الجهاز / الأمر</th><th>من</th><th>إلى</th><th>المتبقي</th><th>شكاوى</th><th>الحالة</th></tr></thead>
              <tbody>
                {rows.map((w) => {
                  const left = daysLeft(w.end_date);
                  return (
                    <tr key={w.id} className="clickable" onClick={() => open(w.id)}>
                      <td className="small">{w.kind === 'repair' ? 'إصلاح' : 'جهاز مستعمل'}</td>
                      <td>{w.customer_name}<div className="small muted num">{w.customer_phone}</div></td>
                      <td className="small">{w.device_label}{w.order_no ? <div className="mono small muted">{w.order_no}</div> : null}</td>
                      <td className="small">{dateOnly(w.start_date)}</td>
                      <td className="small">{dateOnly(w.end_date)}</td>
                      <td className="small">{w.status === 'active' ? (left >= 0 ? `${left} يوم` : '—') : '—'}</td>
                      <td className="num">{w.claims_count}</td>
                      <td><Badge value={w.status} label={STATUS_LABELS[w.status]} /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {rows.length === 0 ? <Empty text="مفيش ضمانات في القسم ده" /> : null}
          </div>
        )}
      </div>

      {detail ? (
        <Modal title={`ضمان ${detail.warranty.customer_name}`} onClose={() => setDetail(null)} size="wide">
          <div className="grid grid-3">
            <div className="card" style={{ boxShadow: 'none' }}><div className="card-body"><div className="muted small">النوع</div><div className="strong">{detail.warranty.kind === 'repair' ? 'إصلاح' : 'جهاز مستعمل'}</div></div></div>
            <div className="card" style={{ boxShadow: 'none' }}><div className="card-body"><div className="muted small">الفترة</div><div className="strong small">{dateOnly(detail.warranty.start_date)} → {dateOnly(detail.warranty.end_date)}</div></div></div>
            <div className="card" style={{ boxShadow: 'none' }}><div className="card-body"><div className="muted small">الحالة</div><div><Badge value={detail.warranty.status} label={STATUS_LABELS[detail.warranty.status]} /></div></div></div>
          </div>
          <div className="alert alert-info small">{detail.warranty.terms}</div>

          <div className="card" style={{ boxShadow: 'none' }}>
            <div className="card-head"><h3>شكاوى الضمان</h3></div>
            <div className="table-wrap">
              <table className="tbl">
                <thead><tr><th>التاريخ</th><th>المشكلة</th><th>الحل</th><th>التكلفة</th><th>الحالة</th><th /></tr></thead>
                <tbody>
                  {detail.claims.map((c: any) => (
                    <tr key={c.id}>
                      <td className="small">{dateOnly(c.claim_date)}</td>
                      <td className="small">{c.description}</td>
                      <td className="small muted">{c.resolution || '—'}</td>
                      <td className="num">{c.cost}</td>
                      <td><Badge value={c.status === 'open' ? 'partial' : 'paid'} label={c.status === 'open' ? 'مفتوحة' : 'مقفولة'} /></td>
                      <td>{c.status === 'open' ? <button className="btn btn-ghost btn-sm" onClick={() => closeClaim(c.id)}>إغلاق</button> : null}</td>
                    </tr>
                  ))}
                  {detail.claims.length === 0 ? <tr><td colSpan={6} className="muted small" style={{ textAlign: 'center', padding: 14 }}>مفيش شكاوى</td></tr> : null}
                </tbody>
              </table>
            </div>
            <div className="card-body" style={{ display: 'flex', gap: 8, alignItems: 'flex-end' }}>
              <div style={{ flex: 1 }}><Field label="شكوى جديدة"><TextInput value={claim.description} onChange={(e) => setClaim({ ...claim, description: e.target.value })} placeholder="الشاشة بتفصل بعد يومين" /></Field></div>
              <div style={{ width: 110 }}><Field label="تكلفة"><TextInput type="number" value={claim.cost} onChange={(e) => setClaim({ ...claim, cost: e.target.value })} /></Field></div>
              <button className="btn btn-teal" onClick={addClaim}>تسجيل</button>
            </div>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}
