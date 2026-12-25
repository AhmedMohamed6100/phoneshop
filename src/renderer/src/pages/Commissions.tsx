import { useEffect, useState } from 'react';
import type { User } from '../../../shared/types';
import { api, dateTime, money, monthStr } from '../lib/api';
import { Empty, Loading, TextInput, useToast } from '../components/ui';

export default function Commissions({ user }: { user: User }) {
  const toast = useToast();
  const [period, setPeriod] = useState(monthStr());
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  const load = () => {
    setLoading(true);
    api.reports.commissions(period).then(setData).catch((e: any) => toast.push('err', e.message)).finally(() => setLoading(false));
  };

  useEffect(() => { load(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [period]);

  const settle = async (id: number) => {
    try {
      await api.reports.settle(id, period, '');
      toast.push('ok', 'تم تسجيل التصفية');
      load();
    } catch (e: any) {
      toast.push('err', e?.message || 'تعذر التسجيل');
    }
  };

  const total = data?.rows.reduce((s: number, r: any) => s + r.commission, 0) || 0;
  const remaining = data?.rows.reduce((s: number, r: any) => s + r.remaining, 0) || 0;

  return (
    <div className="page">
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <div className="row">
          <span className="muted small">الشهر:</span>
          <TextInput type="month" style={{ width: 170 }} value={period} onChange={(e) => setPeriod(e.target.value)} />
        </div>
        <span className="muted small">إجمالي العمولات: <b className="num">{money(total)}</b> • غير مصفّى: <b className="num">{money(remaining)}</b></span>
      </div>

      <div className="card">
        {loading ? <Loading /> : (
          <div className="table-wrap">
            <table className="tbl">
              <thead><tr><th>الفني</th><th>أوامر مسلَّمة</th><th>إجمالي الإصلاحات</th><th>العمولة</th><th>مصفّى</th><th>المتبقي</th><th /></tr></thead>
              <tbody>
                {(data?.rows || []).map((r: any) => (
                  <tr key={r.id}>
                    <td className="strong">{r.name}</td>
                    <td className="num">{r.orders}</td>
                    <td className="num">{money(r.revenue)}</td>
                    <td className="num strong">{money(r.commission)}</td>
                    <td className="num">{money(r.settled)}</td>
                    <td className="num">{money(r.remaining)}</td>
                    <td>{r.remaining > 0 ? <button className="btn btn-teal btn-sm" onClick={() => settle(r.id)}>تصفية</button> : <span className="muted small">تم</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="card">
        <div className="card-head"><h3>سجل التصفيات</h3></div>
        <div className="table-wrap">
          <table className="tbl">
            <thead><tr><th>الفني</th><th>المبلغ</th><th>عدد الأوامر</th><th>التاريخ</th><th>ملاحظة</th></tr></thead>
            <tbody>
              {(data?.settlements || []).map((s: any) => (
                <tr key={s.id}>
                  <td>{s.technician_name}</td>
                  <td className="num">{money(Number(s.amount))}</td>
                  <td className="num">{s.orders_count}</td>
                  <td className="small">{dateTime(s.paid_at)}</td>
                  <td className="small muted">{s.note || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {(data?.settlements || []).length === 0 ? <Empty text="مفيش تصفيات في الشهر ده" /> : null}
        </div>
      </div>

      <div className="alert alert-info small">
        العمولة بتتحسب تلقائياً على كل أمر صيانة حسب النوع اللي اتحدد وقت الاستلام (نسبة من إجمالي الأمر أو مبلغ ثابت)، وبتتثبت لما الأمر يتسلّم.
      </div>
    </div>
  );
}
