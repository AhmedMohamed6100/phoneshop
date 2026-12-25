import { useEffect, useState } from 'react';
import type { ReportBundle, User } from '../../../shared/types';
import { api, dateOnly, money, PAYMENT_LABELS, STATUS_LABELS, todayStr } from '../lib/api';
import { Loading, TextInput, useToast } from '../components/ui';

export default function Reports({ user }: { user: User }) {
  const toast = useToast();
  const [from, setFrom] = useState(todayStr().slice(0, 8) + '01');
  const [to, setTo] = useState(todayStr());
  const [data, setData] = useState<ReportBundle | null>(null);
  const [loading, setLoading] = useState(true);

  const load = () => {
    setLoading(true);
    api.reports.bundle(from, to).then(setData).catch((e: any) => toast.push('err', e.message)).finally(() => setLoading(false));
  };

  useEffect(() => { load(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [from, to]);

  const maxDay = Math.max(...(data?.by_day.map((d) => Number(d.revenue)) || [1]), 1);

  return (
    <div className="page">
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <div className="row">
          <span className="muted small">من</span>
          <TextInput type="date" style={{ width: 160 }} value={from} onChange={(e) => setFrom(e.target.value)} />
          <span className="muted small">إلى</span>
          <TextInput type="date" style={{ width: 160 }} value={to} onChange={(e) => setTo(e.target.value)} />
        </div>
        <button className="btn btn-sm no-print" onClick={() => window.print()}>طباعة التقرير</button>
      </div>

      {loading ? <Loading /> : !data ? null : (
        <>
          <div className="grid grid-4">
            <div className="card kpi"><span className="kpi-label">إجمالي التحصيل</span><span className="kpi-value">{money(data.totals.revenue)}</span><span className="kpi-sub">{data.totals.invoices} فاتورة</span></div>
            <div className="card kpi"><span className="kpi-label">تكلفة قطع الغيار</span><span className="kpi-value">{money(data.totals.parts_cost)}</span><span className="kpi-sub">على الأوامر المسلَّمة</span></div>
            <div className="card kpi"><span className="kpi-label">تكلفة الأجهزة المتباعة</span><span className="kpi-value">{money(data.totals.used_cost)}</span><span className="kpi-sub">{data.used_sales.count} جهاز</span></div>
            <div className="card kpi"><span className="kpi-label">ربح تقديري</span><span className="kpi-value">{money(data.totals.gross_profit)}</span><span className="kpi-sub">تحصيل − تكلفة</span></div>
          </div>

          <div className="grid grid-3">
            <div className="card"><div className="card-body"><div className="muted small">أوامر دخلت</div><div className="strong" style={{ fontSize: 22 }}>{data.totals.orders}</div></div></div>
            <div className="card"><div className="card-body"><div className="muted small">أوامر تسلّمت</div><div className="strong" style={{ fontSize: 22 }}>{data.totals.delivered}</div></div></div>
            <div className="card"><div className="card-body"><div className="muted small">مبيعات المستعمل</div><div className="strong" style={{ fontSize: 22 }}>{money(data.used_sales.revenue)}</div><div className="small muted">ربح: {money(data.used_sales.profit)}</div></div></div>
          </div>

          <div className="card">
            <div className="card-head"><h3>التحصيل اليومي</h3></div>
            <div className="card-body">
              {data.by_day.length === 0 ? <span className="muted small">مفيش حركة في الفترة دي</span> : (
                <div style={{ display: 'flex', alignItems: 'flex-end', gap: 10, height: 180 }}>
                  {data.by_day.map((d) => (
                    <div key={d.day} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
                      <span className="small muted num">{Number(d.revenue).toLocaleString('en-US')}</span>
                      <div style={{ width: '100%', maxWidth: 40, height: Math.max(4, (Number(d.revenue) / maxDay) * 130), background: 'linear-gradient(180deg,#14b8a6,#0e7490)', borderRadius: '8px 8px 4px 4px' }} />
                      <span className="small muted">{dateOnly(d.day).slice(0, 5)}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="grid grid-2">
            <div className="card">
              <div className="card-head"><h3>أداء الفنيين</h3></div>
              <div className="table-wrap">
                <table className="tbl">
                  <thead><tr><th>الفني</th><th>أوامر</th><th>إجمالي</th><th>عمولة</th></tr></thead>
                  <tbody>
                    {data.by_technician.map((t) => (
                      <tr key={t.id}><td>{t.name}</td><td className="num">{t.orders}</td><td className="num">{money(Number(t.revenue))}</td><td className="num">{money(Number(t.commission))}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="card">
              <div className="card-head"><h3>أكثر قطع الغيار استخداماً</h3></div>
              <div className="table-wrap">
                <table className="tbl">
                  <thead><tr><th>القطعة</th><th>الكمية</th><th>الإيراد</th></tr></thead>
                  <tbody>
                    {data.top_parts.map((p) => (
                      <tr key={p.name}><td className="small">{p.name}</td><td className="num">{p.qty}</td><td className="num">{money(Number(p.revenue))}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          <div className="grid grid-2">
            <div className="card">
              <div className="card-head"><h3>طرق الدفع</h3></div>
              <div className="table-wrap">
                <table className="tbl">
                  <thead><tr><th>الطريقة</th><th>الإجمالي</th></tr></thead>
                  <tbody>
                    {data.by_method.map((m) => (
                      <tr key={m.method}><td>{PAYMENT_LABELS[m.method] || m.method}</td><td className="num">{money(Number(m.total))}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
            <div className="card">
              <div className="card-head"><h3>حالات الأوامر (الحالي)</h3></div>
              <div className="table-wrap">
                <table className="tbl">
                  <thead><tr><th>الحالة</th><th>العدد</th></tr></thead>
                  <tbody>
                    {data.by_status.map((s) => (
                      <tr key={s.status}><td>{STATUS_LABELS[s.status]}</td><td className="num">{s.count}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
