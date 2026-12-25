import { all, get, run, tx, todayISO, round2, nowISO } from '../db';
import { requireRole, requireUser } from './core';
import type { DashboardSummary, ReportBundle } from '../../shared/types';

function monthStart(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
}

export function dashboard(): DashboardSummary {
  requireUser();
  const today = todayISO();
  const mStart = monthStart();
  const num = (sql: string, p: any[] = []) => Number(get<{ v: any }>(sql, p)?.v ?? 0);

  const summary: DashboardSummary = {
    orders_today: num('SELECT COUNT(*) AS v FROM repair_orders WHERE received_at = ?', [today]),
    open_orders: num("SELECT COUNT(*) AS v FROM repair_orders WHERE status NOT IN ('delivered','cancelled')"),
    ready_orders: num("SELECT COUNT(*) AS v FROM repair_orders WHERE status = 'ready'"),
    delivered_today: num("SELECT COUNT(*) AS v FROM repair_orders WHERE status = 'delivered' AND delivered_at = ?", [today]),
    revenue_today: round2(num('SELECT COALESCE(SUM(amount),0) AS v FROM payments WHERE substr(created_at,1,10) = ?', [today])),
    revenue_month: round2(num('SELECT COALESCE(SUM(amount),0) AS v FROM payments WHERE substr(created_at,1,10) >= ?', [mStart])),
    unpaid_total: round2(num("SELECT COALESCE(SUM(total - paid),0) AS v FROM invoices WHERE status IN ('unpaid','partial')")),
    low_stock: num('SELECT COUNT(*) AS v FROM parts WHERE qty <= min_qty AND active = 1'),
    used_in_stock: num("SELECT COUNT(*) AS v FROM used_devices WHERE status = 'in_stock'"),
    active_warranties: num("SELECT COUNT(*) AS v FROM warranties WHERE status = 'active' AND end_date >= ?", [today]),
    status_counts: all("SELECT status, COUNT(*) AS count FROM repair_orders GROUP BY status") as any,
    recent_orders: all(
      `SELECT o.*, c.name AS customer_name, c.phone AS customer_phone, d.brand, d.model, u.full_name AS technician_name
       FROM repair_orders o JOIN customers c ON c.id = o.customer_id JOIN devices d ON d.id = o.device_id
       LEFT JOIN users u ON u.id = o.technician_id ORDER BY o.id DESC LIMIT 8`
    ) as any,
    low_stock_parts: all('SELECT * FROM parts WHERE qty <= min_qty AND active = 1 ORDER BY (qty - min_qty) ASC LIMIT 6') as any,
    low_stock_products: all('SELECT * FROM products WHERE qty <= min_qty AND active = 1 ORDER BY (qty - min_qty) ASC LIMIT 6') as any,
    pos_today_count: num("SELECT COUNT(*) AS v FROM invoices WHERE kind = 'pos' AND status <> 'void' AND substr(created_at,1,10) = ?", [today]),
    pos_today_revenue: round2(num("SELECT COALESCE(SUM(total),0) AS v FROM invoices WHERE kind = 'pos' AND status <> 'void' AND substr(created_at,1,10) = ?", [today])),
    top_technicians: all(
      `SELECT u.id, u.full_name AS name, COUNT(o.id) AS orders, COALESCE(SUM(o.total),0) AS revenue
       FROM users u LEFT JOIN repair_orders o ON o.technician_id = u.id AND o.status = 'delivered'
         AND o.delivered_at >= ?
       WHERE u.role = 'technician' GROUP BY u.id ORDER BY revenue DESC`, [mStart]
    ) as any,
    revenue_last_7: all(
      `SELECT substr(created_at,1,10) AS day, COALESCE(SUM(amount),0) AS total FROM payments
       WHERE substr(created_at,1,10) >= date('now','-6 days') GROUP BY day ORDER BY day`
    ) as any,
  };
  return summary;
}

export function reportBundle(from: string, to: string): ReportBundle {
  requireRole(['manager']);
  const p = [from, to];
  const day = 'substr(%s,1,10) BETWEEN ? AND ?';

  const revenue = round2(Number(get<{ v: number }>(
    `SELECT COALESCE(SUM(amount),0) AS v FROM payments WHERE ${day.replace('%s', 'created_at')}`, p
  )!.v));
  const collected = revenue;
  const invoicesCount = Number(get<{ v: number }>(
    `SELECT COUNT(*) AS v FROM invoices WHERE ${day.replace('%s', 'created_at')} AND status <> 'void'`, p
  )!.v);
  const partsCost = round2(Number(get<{ v: number }>(
    `SELECT COALESCE(SUM(op.qty * op.unit_cost),0) AS v FROM order_parts op
     JOIN repair_orders o ON o.id = op.order_id WHERE ${day.replace('%s', 'o.delivered_at')}`, p
  )!.v));
  const usedCost = round2(Number(get<{ v: number }>(
    `SELECT COALESCE(SUM(u.purchase_price),0) AS v FROM used_devices u WHERE u.status = 'sold'
     AND ${day.replace('%s', 'u.sold_date')}`, p
  )!.v));
  const usedRevenue = round2(Number(get<{ v: number }>(
    `SELECT COALESCE(SUM(u.sale_price),0) AS v FROM used_devices u WHERE u.status = 'sold'
     AND ${day.replace('%s', 'u.sold_date')}`, p
  )!.v));
  const ordersCount = Number(get<{ v: number }>(
    `SELECT COUNT(*) AS v FROM repair_orders WHERE ${day.replace('%s', 'received_at')}`, p
  )!.v);
  const deliveredCount = Number(get<{ v: number }>(
    `SELECT COUNT(*) AS v FROM repair_orders WHERE status = 'delivered' AND ${day.replace('%s', 'delivered_at')}`, p
  )!.v);

  return {
    from,
    to,
    totals: {
      invoices: invoicesCount,
      revenue,
      collected,
      parts_cost: partsCost,
      used_cost: usedCost,
      gross_profit: round2(revenue - partsCost - usedCost),
      orders: ordersCount,
      delivered: deliveredCount,
    },
    by_day: all(
      `SELECT substr(created_at,1,10) AS day, COALESCE(SUM(amount),0) AS revenue,
        (SELECT COUNT(*) FROM repair_orders o WHERE o.received_at = substr(p.created_at,1,10)) AS orders
       FROM payments p WHERE substr(created_at,1,10) BETWEEN ? AND ? GROUP BY day ORDER BY day`, p
    ) as any,
    by_technician: all(
      `SELECT u.id, u.full_name AS name, COUNT(o.id) AS orders, COALESCE(SUM(o.total),0) AS revenue,
        COALESCE(SUM(o.commission_amount),0) AS commission
       FROM users u LEFT JOIN repair_orders o ON o.technician_id = u.id AND o.status = 'delivered'
         AND o.delivered_at BETWEEN ? AND ?
       WHERE u.role = 'technician' GROUP BY u.id ORDER BY revenue DESC`, p
    ) as any,
    by_status: all('SELECT status, COUNT(*) AS count FROM repair_orders GROUP BY status') as any,
    top_parts: all(
      `SELECT p.name, SUM(op.qty) AS qty, SUM(op.qty * op.unit_price) AS revenue
       FROM order_parts op JOIN parts p ON p.id = op.part_id JOIN repair_orders o ON o.id = op.order_id
       WHERE o.received_at BETWEEN ? AND ? GROUP BY p.id ORDER BY qty DESC LIMIT 10`, p
    ) as any,
    by_method: all(
      `SELECT method, COALESCE(SUM(amount),0) AS total FROM payments
       WHERE substr(created_at,1,10) BETWEEN ? AND ? GROUP BY method`, p
    ) as any,
    used_sales: { count: usedCost > 0 ? Number(get<{ v: number }>(`SELECT COUNT(*) AS v FROM used_devices WHERE status='sold' AND sold_date BETWEEN ? AND ?`, p)!.v) : 0, revenue: usedRevenue, cost: usedCost, profit: round2(usedRevenue - usedCost) },
  };
}

/* ---------------- technician commissions ---------------- */

export function commissionReport(period: string) {
  requireRole(['manager']);
  const techs = all<{ id: number; full_name: string }>(
    "SELECT id, full_name FROM users WHERE role = 'technician' AND active = 1 ORDER BY full_name"
  );
  const rows = techs.map((t) => {
    const stats = get<{ orders: number; commission: number; revenue: number }>(
      `SELECT COUNT(*) AS orders, COALESCE(SUM(commission_amount),0) AS commission, COALESCE(SUM(total),0) AS revenue
       FROM repair_orders WHERE technician_id = ? AND status = 'delivered' AND substr(delivered_at,1,7) = ?`,
      [t.id, period]
    )!;
    const settled = Number(get<{ v: number }>(
      'SELECT COALESCE(SUM(amount),0) AS v FROM commission_settlements WHERE technician_id = ? AND period = ?',
      [t.id, period]
    )!.v);
    return {
      id: t.id,
      name: t.full_name,
      orders: Number(stats.orders),
      revenue: round2(Number(stats.revenue)),
      commission: round2(Number(stats.commission)),
      settled: round2(settled),
      remaining: round2(Number(stats.commission) - settled),
    };
  });
  const settlements = all(
    `SELECT cs.*, u.full_name AS technician_name FROM commission_settlements cs
     JOIN users u ON u.id = cs.technician_id WHERE cs.period = ? ORDER BY cs.id DESC`, [period]
  );
  return { period, rows, settlements };
}

export function settleCommission(technicianId: number, period: string, note = '') {
  const user = requireRole(['manager']);
  const report = commissionReport(period);
  const row = report.rows.find((r) => r.id === technicianId);
  if (!row) throw new Error('الفني غير موجود');
  const amount = row.remaining;
  if (amount <= 0) throw new Error('مفيش عمولة متبقية للفني في الشهر ده');
  return tx(() => {
    run(
      'INSERT INTO commission_settlements (technician_id, period, amount, orders_count, paid_at, note, created_by) VALUES (?,?,?,?,?,?,?)',
      [technicianId, period, amount, row.orders, nowISO(), note || null, user.id]
    );
    return get('SELECT * FROM commission_settlements ORDER BY id DESC LIMIT 1');
  });
}
