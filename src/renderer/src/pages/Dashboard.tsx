import type { DashboardSummary, User } from '../../../shared/types';
import { api, dateOnly, money, num, STATUS_LABELS } from '../lib/api';
import { Badge, Empty, Kpi, Loading, useAsync } from '../components/ui';
import Icon from '../components/Icon';
import type { PageKey } from '../App';

export default function Dashboard({ user, go }: { user: User; go: (p: PageKey) => void }) {
  const { data, loading, error } = useAsync<DashboardSummary>(() => api.reports.dashboard(), []);
  const isManager = user.role === 'manager';

  if (loading) return <Loading />;
  if (error) return <div className="alert alert-err">{error}</div>;
  if (!data) return null;

  const maxDay = Math.max(...data.revenue_last_7.map((d) => Number(d.total)), 1);
  const totalStatus = data.status_counts.reduce((s, x) => s + Number(x.count), 0) || 1;

  return (
    <div className="page">
      <div className="grid grid-4">
        <Kpi label="أجهزة دخلت النهاردة" value={num(data.orders_today)} icon={<Icon name="inbox" size={17} />} tone="tone-blue" sub={`${num(data.delivered_today)} تسليم النهاردة`} />
        <Kpi label="أوامر مفتوحة" value={num(data.open_orders)} icon={<Icon name="tools" size={17} />} tone="tone-amber" sub={`${num(data.ready_orders)} جاهز للتسليم`} />
        <Kpi label="تحصيل النهاردة" value={money(data.revenue_today)} icon={<Icon name="cash" size={17} />} tone="tone-teal" sub={`بيع مباشر: ${money(data.pos_today_revenue)} (${num(data.pos_today_count)} فاتورة)`} />
        <Kpi label="مستحقات عند العملاء" value={money(data.unpaid_total)} icon={<Icon name="shield" size={17} />} tone="tone-red" sub={`${num(data.active_warranties)} ضمان ساري`} />
      </div>

      <div className="grid" style={{ gridTemplateColumns: '1.5fr 1fr' }}>
        <div className="card">
          <div className="card-head">
            <h3>تحصيل آخر 7 أيام</h3>
            <div className="spacer" />
            {isManager ? <button className="btn btn-ghost btn-sm" onClick={() => go('reports')}>التقارير ←</button> : null}
          </div>
          <div className="card-body">
            <div style={{ display: 'flex', alignItems: 'flex-end', gap: 14, height: 170 }}>
              {data.revenue_last_7.length === 0 ? <Empty text="مفيش تحصيل مسجل" /> : null}
              {data.revenue_last_7.map((d) => (
                <div key={d.day} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
                  <div className="small num" style={{ color: 'var(--ink-soft)' }}>{Number(d.total).toLocaleString('en-US')}</div>
                  <div
                    title={`${d.day}: ${money(Number(d.total))}`}
                    style={{
                      width: '100%',
                      maxWidth: 46,
                      height: Math.max(6, (Number(d.total) / maxDay) * 120),
                      borderRadius: '8px 8px 4px 4px',
                      background: 'linear-gradient(180deg, #14b8a6, #0e7490)',
                    }}
                  />
                  <div className="small muted">{dateOnly(d.day).slice(0, 5)}</div>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="card">
          <div className="card-head"><h3>توزيع الأوامر على الحالات</h3></div>
          <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {data.status_counts.map((s) => (
              <div key={s.status}>
                <div className="row" style={{ justifyContent: 'space-between', marginBottom: 5 }}>
                  <span className="small strong">{STATUS_LABELS[s.status]}</span>
                  <span className="small muted num">{s.count}</span>
                </div>
                <div style={{ height: 8, background: '#eef2f8', borderRadius: 999 }}>
                  <div style={{ height: 8, borderRadius: 999, width: `${(Number(s.count) / totalStatus) * 100}%`, background: 'linear-gradient(90deg, #0e7490, #14b8a6)' }} />
                </div>
              </div>
            ))}
            {data.status_counts.length === 0 ? <Empty text="مفيش أوامر" /> : null}
          </div>
        </div>
      </div>

      <div className="grid" style={{ gridTemplateColumns: '1.6fr 1fr' }}>
        <div className="card">
          <div className="card-head">
            <h3>آخر الأوامر</h3>
            <div className="spacer" />
            <button className="btn btn-ghost btn-sm" onClick={() => go('orders')}>كل الأوامر ←</button>
          </div>
          <div className="table-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th>الأمر</th><th>العميل</th><th>الجهاز</th><th>الفني</th><th>الحالة</th><th>الإجمالي</th>
                </tr>
              </thead>
              <tbody>
                {data.recent_orders.map((o) => (
                  <tr key={o.id}>
                    <td className="mono">{o.order_no}</td>
                    <td>{o.customer_name}<div className="small muted">{o.customer_phone}</div></td>
                    <td>{o.brand} {o.model}</td>
                    <td>{o.technician_name || <span className="muted">—</span>}</td>
                    <td><Badge value={o.status} label={STATUS_LABELS[o.status]} /></td>
                    <td className="num">{money(Number(o.total))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {data.recent_orders.length === 0 ? <Empty text="مفيش أوامر لسه" icon={<Icon name="tools" size={17} />} /> : null}
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="card">
            <div className="card-head">
              <h3>قطع غيار تحت الحد</h3>
              <div className="spacer" />
              <span className="badge b-unpaid">{data.low_stock}</span>
            </div>
            <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {data.low_stock_parts.length === 0 && data.low_stock_products.length === 0 ? <span className="muted small">كل الأصناف في الحد الآمن</span> : null}
              {data.low_stock_parts.map((p) => (
                <div key={p.id} className="row" style={{ justifyContent: 'space-between' }}>
                  <div>
                    <div className="strong small">{p.name}</div>
                    <div className="small muted">{p.sku} • الحد {p.min_qty}</div>
                  </div>
                  <span className={`badge ${p.qty === 0 ? 'b-unpaid' : 'b-partial'}`}>{p.qty} متاح</span>
                </div>
              ))}
              {data.low_stock_products.map((p) => (
                <div key={`prod-${p.id}`} className="row" style={{ justifyContent: 'space-between' }}>
                  <div>
                    <div className="strong small">{p.name}</div>
                    <div className="small muted">{p.sku} • منتج • الحد {p.min_qty}</div>
                  </div>
                  <span className={`badge ${p.qty === 0 ? 'b-unpaid' : 'b-partial'}`}>{p.qty} متاح</span>
                </div>
              ))}
            </div>
          </div>

          <div className="card">
            <div className="card-head"><h3>أداء الفنيين (الشهر)</h3></div>
            <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {data.top_technicians.map((t) => (
                <div key={t.id} className="row" style={{ justifyContent: 'space-between' }}>
                  <div className="row" style={{ gap: 8 }}>
                    <span className="avatar-sm">{t.name.slice(0, 1)}</span>
                    <div>
                      <div className="strong small">{t.name}</div>
                      <div className="small muted">{t.orders} أمر مسلَّم</div>
                    </div>
                  </div>
                  <span className="num small strong">{money(Number(t.revenue))}</span>
                </div>
              ))}
              {data.top_technicians.length === 0 ? <span className="muted small">مفيش فنيين مسجلين</span> : null}
            </div>
          </div>
        </div>
      </div>

      {user.role !== 'technician' ? (
        <div className="row">
          <button className="btn btn-teal" onClick={() => go('pos')}>بيع سريع (منتجات وقطع غيار)</button>
          <button className="btn btn-primary" onClick={() => go('intake')}>+ استلام جهاز جديد</button>
          <button className="btn" onClick={() => go('used')}>بيع جهاز مستعمل</button>
          <button className="btn" onClick={() => go('parts')}>جرد قطع الغيار</button>
          {isManager ? <button className="btn" onClick={() => go('commissions')}>تصفية عمولات</button> : null}
        </div>
      ) : null}
    </div>
  );
}
