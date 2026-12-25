import { all, get, run, tx, nowISO, todayISO, addDaysISO, round2, toNumber, getSetting, nextNumber } from '../db';
import { requireRole, requireUser } from './core';
import type { OrderStatus, RepairOrder } from '../../shared/types';

export const STATUS_LABELS: Record<OrderStatus, string> = {
  new: 'جديد',
  diagnosed: 'تم الفحص',
  in_progress: 'جاري الإصلاح',
  waiting_parts: 'بانتظار قطع غيار',
  ready: 'جاهز للتسليم',
  delivered: 'تم التسليم',
  cancelled: 'ملغي',
};

export const STATUS_FLOW: OrderStatus[] = ['new', 'diagnosed', 'in_progress', 'waiting_parts', 'ready', 'delivered'];

const ORDER_SELECT = `
  SELECT o.*, c.name AS customer_name, c.phone AS customer_phone,
         d.brand, d.model, d.imei, u.full_name AS technician_name,
         (SELECT i.id FROM invoices i WHERE i.order_id = o.id AND i.status <> 'void' ORDER BY i.id DESC LIMIT 1) AS invoice_id,
         (SELECT i.status FROM invoices i WHERE i.order_id = o.id AND i.status <> 'void' ORDER BY i.id DESC LIMIT 1) AS invoice_status
  FROM repair_orders o
  JOIN customers c ON c.id = o.customer_id
  JOIN devices d ON d.id = o.device_id
  LEFT JOIN users u ON u.id = o.technician_id
`;

function computeCommission(type: string, value: number, labor: number, partsTotal: number): number {
  if (type === 'fixed') return round2(value);
  if (type === 'percent') return round2(((labor + partsTotal) * value) / 100);
  return 0;
}

function recalcOrder(id: number) {
  const order = get<RepairOrder>('SELECT * FROM repair_orders WHERE id = ?', [id]);
  if (!order) throw new Error('أمر الصيانة غير موجود');
  const partsTotal = round2(
    Number(get<{ s: number }>('SELECT COALESCE(SUM(qty * unit_price), 0) AS s FROM order_parts WHERE order_id = ?', [id])!.s)
  );
  const total = round2(Number(order.labor_price) + partsTotal);
  const commission = computeCommission(order.commission_type, Number(order.commission_value), Number(order.labor_price), partsTotal);
  run('UPDATE repair_orders SET parts_total = ?, total = ?, commission_amount = ?, updated_at = ? WHERE id = ?', [
    partsTotal, total, commission, nowISO(), id,
  ]);
  return get<RepairOrder>('SELECT * FROM repair_orders WHERE id = ?', [id])!;
}

export function listOrders(filter: { status?: string; search?: string; technician?: number; open_only?: boolean } = {}): RepairOrder[] {
  const user = requireUser();
  const where: string[] = [];
  const params: any[] = [];
  if (filter.status && filter.status !== 'all') {
    where.push('o.status = ?');
    params.push(filter.status);
  }
  if (filter.open_only) {
    where.push("o.status NOT IN ('delivered','cancelled')");
  }
  if (filter.technician) {
    where.push('o.technician_id = ?');
    params.push(filter.technician);
  }
  if (user.role === 'technician') {
    where.push('(o.technician_id = ? OR o.technician_id IS NULL)');
    params.push(user.id);
  }
  if (filter.search && filter.search.trim()) {
    const q = `%${filter.search.trim()}%`;
    where.push('(o.order_no LIKE ? OR c.name LIKE ? OR c.phone LIKE ? OR d.model LIKE ? OR d.imei LIKE ?)');
    params.push(q, q, q, q, q);
  }
  const sql = `${ORDER_SELECT} ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY o.id DESC LIMIT 300`;
  return all<RepairOrder>(sql, params);
}

export function orderDetail(id: number) {
  requireUser();
  const order = get<RepairOrder>(`${ORDER_SELECT} WHERE o.id = ?`, [id]);
  if (!order) throw new Error('أمر الصيانة غير موجود');
  const device = get('SELECT * FROM devices WHERE id = ?', [order.device_id]);
  const customer = get('SELECT * FROM customers WHERE id = ?', [order.customer_id]);
  const parts = all(
    `SELECT op.*, p.name AS part_name, p.sku FROM order_parts op JOIN parts p ON p.id = op.part_id
     WHERE op.order_id = ? ORDER BY op.id`, [id]
  );
  const events = all(
    `SELECT e.*, u.full_name AS user_name FROM order_status_events e LEFT JOIN users u ON u.id = e.user_id
     WHERE e.order_id = ? ORDER BY e.id`, [id]
  );
  const invoice = get('SELECT * FROM invoices WHERE order_id = ? AND status <> ? ORDER BY id DESC LIMIT 1', [id, 'void']);
  const warranty = get('SELECT * FROM warranties WHERE order_id = ? ORDER BY id DESC LIMIT 1', [id]);
  return { order, device, customer, parts, events, invoice: invoice || null, warranty: warranty || null };
}

export interface CreateOrderInput {
  customer_id?: number | null;
  customer?: { name: string; phone: string; address?: string; alt_phone?: string };
  device: { brand: string; model: string; imei?: string; color?: string; accessories?: string[]; condition_notes?: string; lock_type?: string; lock_note?: string };
  fault_desc: string;
  diagnosis?: string;
  technician_id?: number | null;
  priority?: string;
  labor_price?: number;
  deposit?: number;
  promised_at?: string;
  warranty_days?: number;
  commission_type?: string;
  commission_value?: number;
  notes?: string;
  signature?: string | null;
}

export function createOrder(input: CreateOrderInput) {
  const user = requireRole(['manager', 'cashier']);
  if (!input.device || !input.device.brand || !input.device.model) throw new Error('نوع الموبايل والموديل مطلوبين');
  if (!input.fault_desc || !input.fault_desc.trim()) throw new Error('وصف العطل مطلوب');

  return tx(() => {
    let customerId = input.customer_id || 0;
    if (!customerId) {
      if (!input.customer?.name || !input.customer?.phone) throw new Error('بيانات العميل ناقصة');
      run('INSERT INTO customers (name, phone, alt_phone, address, notes, created_at) VALUES (?,?,?,?,?,?)', [
        input.customer.name.trim(), input.customer.phone.trim(), input.customer.alt_phone || null,
        input.customer.address || null, null, nowISO(),
      ]);
      customerId = Number(get<{ id: number }>('SELECT id FROM customers ORDER BY id DESC LIMIT 1')!.id);
    }

    run(
      `INSERT INTO devices (customer_id, brand, model, imei, color, accessories, condition_notes, lock_type, lock_note, created_at)
       VALUES (?,?,?,?,?,?,?,?,?,?)`,
      [
        customerId, input.device.brand, input.device.model, input.device.imei || null, input.device.color || null,
        JSON.stringify(input.device.accessories || []), input.device.condition_notes || null,
        input.device.lock_type || 'none', input.device.lock_note || null, nowISO(),
      ]
    );
    const deviceId = Number(get<{ id: number }>('SELECT id FROM devices ORDER BY id DESC LIMIT 1')!.id);

    const orderNo = nextNumber('ORD');
    const labor = toNumber(input.labor_price, 0);
    const deposit = toNumber(input.deposit, 0);
    const warrantyDays = input.warranty_days === undefined ? Number(getSetting('default_warranty_days', '30')) : toNumber(input.warranty_days, 0);
    const commissionType = input.commission_type || getSetting('default_commission_type', 'percent');
    const commissionValue = input.commission_value === undefined
      ? toNumber(getSetting('default_commission_value', '10'), 0)
      : toNumber(input.commission_value, 0);
    const commission = computeCommission(commissionType, commissionValue, labor, 0);

    run(
      `INSERT INTO repair_orders (order_no, customer_id, device_id, technician_id, status, priority, fault_desc, diagnosis,
        labor_price, parts_total, total, deposit, commission_type, commission_value, commission_amount, warranty_days,
        received_at, promised_at, ready_at, delivered_at, created_by, notes, signature, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [
        orderNo, customerId, deviceId, input.technician_id || null, 'new', input.priority || 'normal',
        input.fault_desc.trim(), input.diagnosis || null, labor, 0, labor, deposit,
        commissionType, commissionValue, commission, warrantyDays,
        todayISO(), input.promised_at || null, null, null, user.id, input.notes || null,
        input.signature || null, nowISO(), nowISO(),
      ]
    );
    const orderId = Number(get<{ id: number }>('SELECT id FROM repair_orders ORDER BY id DESC LIMIT 1')!.id);
    run('INSERT INTO order_status_events (order_id, from_status, to_status, note, user_id, created_at) VALUES (?,?,?,?,?,?)', [
      orderId, null, 'new', 'استلام الجهاز', user.id, nowISO(),
    ]);
    return get<RepairOrder>(`${ORDER_SELECT} WHERE o.id = ?`, [orderId])!;
  });
}

export function updateOrder(id: number, patch: Partial<RepairOrder>) {
  requireRole(['manager', 'cashier', 'technician']);
  const order = get<RepairOrder>('SELECT * FROM repair_orders WHERE id = ?', [id]);
  if (!order) throw new Error('أمر الصيانة غير موجود');
  return tx(() => {
    run(
      `UPDATE repair_orders SET fault_desc = ?, diagnosis = ?, labor_price = ?, priority = ?, technician_id = ?,
        promised_at = ?, warranty_days = ?, commission_type = ?, commission_value = ?, notes = ?, updated_at = ?
       WHERE id = ?`,
      [
        patch.fault_desc ?? order.fault_desc,
        patch.diagnosis ?? order.diagnosis,
        patch.labor_price === undefined ? order.labor_price : toNumber(patch.labor_price, 0),
        patch.priority ?? order.priority,
        patch.technician_id === undefined ? order.technician_id : patch.technician_id || null,
        patch.promised_at === undefined ? order.promised_at : patch.promised_at || null,
        patch.warranty_days === undefined ? order.warranty_days : toNumber(patch.warranty_days, 0),
        patch.commission_type ?? order.commission_type,
        patch.commission_value === undefined ? order.commission_value : toNumber(patch.commission_value, 0),
        patch.notes ?? order.notes,
        nowISO(), id,
      ]
    );
    recalcOrder(id);
    return get<RepairOrder>(`${ORDER_SELECT} WHERE o.id = ?`, [id])!;
  });
}

export function setOrderStatus(id: number, status: OrderStatus, note = '') {
  requireRole(['manager', 'cashier', 'technician']);
  const user = requireUser();
  const order = get<RepairOrder>('SELECT * FROM repair_orders WHERE id = ?', [id]);
  if (!order) throw new Error('أمر الصيانة غير موجود');
  if (order.status === status) return order;

  return tx(() => {
    const now = nowISO();
    if (status === 'delivered') {
      run('UPDATE repair_orders SET status = ?, ready_at = COALESCE(ready_at, ?), delivered_at = ?, updated_at = ? WHERE id = ?', [
        status, now, todayISO(), now, id,
      ]);
      // warranty for the repair
      if (Number(order.warranty_days) > 0) {
        const existing = get('SELECT id FROM warranties WHERE order_id = ?', [id]);
        if (!existing) {
          run(
            `INSERT INTO warranties (kind, order_id, used_device_id, customer_id, start_date, end_date, days, terms, status, created_at)
             VALUES (?,?,?,?,?,?,?,?,?,?)`,
            ['repair', id, null, order.customer_id, todayISO(), addDaysISO(todayISO(), Number(order.warranty_days)),
              Number(order.warranty_days), getSetting('invoice_footer', ''), 'active', now]
          );
        }
      }
    } else if (status === 'ready') {
      run('UPDATE repair_orders SET status = ?, ready_at = ?, updated_at = ? WHERE id = ?', [status, now, now, id]);
    } else {
      run('UPDATE repair_orders SET status = ?, updated_at = ? WHERE id = ?', [status, now, id]);
    }
    run('INSERT INTO order_status_events (order_id, from_status, to_status, note, user_id, created_at) VALUES (?,?,?,?,?,?)', [
      id, order.status, status, note || null, user.id, now,
    ]);
    recalcOrder(id);
    return get<RepairOrder>(`${ORDER_SELECT} WHERE o.id = ?`, [id])!;
  });
}

export function addPartToOrder(orderId: number, partId: number, qty: number) {
  requireRole(['manager', 'cashier', 'technician']);
  const user = requireUser();
  const order = get<RepairOrder>('SELECT * FROM repair_orders WHERE id = ?', [orderId]);
  if (!order) throw new Error('أمر الصيانة غير موجود');
  const part = get<{ id: number; qty: number; sale_price: number; cost_price: number; name: string }>(
    'SELECT id, qty, sale_price, cost_price, name FROM parts WHERE id = ?', [partId]
  );
  if (!part) throw new Error('قطعة الغيار غير موجودة');
  const n = Math.max(1, Math.round(toNumber(qty, 1)));
  if (part.qty < n) throw new Error(`الكمية المتاحة من "${part.name}" ${part.qty} بس`);

  return tx(() => {
    run('INSERT INTO order_parts (order_id, part_id, qty, unit_price, unit_cost, created_at) VALUES (?,?,?,?,?,?)', [
      orderId, partId, n, part.sale_price, part.cost_price, nowISO(),
    ]);
    run('UPDATE parts SET qty = qty - ? WHERE id = ?', [n, partId]);
    run('INSERT INTO stock_movements (part_id, type, qty, unit_cost, reason, order_id, user_id, created_at) VALUES (?,?,?,?,?,?,?,?)', [
      partId, 'out', -n, part.cost_price, 'صرف على أمر صيانة ' + order.order_no, orderId, user.id, nowISO(),
    ]);
    recalcOrder(orderId);
    return get<RepairOrder>(`${ORDER_SELECT} WHERE o.id = ?`, [orderId])!;
  });
}

export function removeOrderPart(orderPartId: number) {
  requireRole(['manager', 'cashier', 'technician']);
  const user = requireUser();
  const row = get<{ id: number; order_id: number; part_id: number; qty: number }>(
    'SELECT * FROM order_parts WHERE id = ?', [orderPartId]
  );
  if (!row) throw new Error('القطعة غير موجودة على الأمر');
  return tx(() => {
    run('DELETE FROM order_parts WHERE id = ?', [orderPartId]);
    run('UPDATE parts SET qty = qty + ? WHERE id = ?', [row.qty, row.part_id]);
    run('INSERT INTO stock_movements (part_id, type, qty, reason, order_id, user_id, created_at) VALUES (?,?,?,?,?,?,?)', [
      row.part_id, 'return', row.qty, 'إرجاع من أمر صيانة', row.order_id, user.id, nowISO(),
    ]);
    recalcOrder(row.order_id);
    return get<RepairOrder>(`${ORDER_SELECT} WHERE o.id = ?`, [row.order_id])!;
  });
}

export function deleteOrder(id: number) {
  requireRole(['manager']);
  const inv = get('SELECT id FROM invoices WHERE order_id = ?', [id]);
  if (inv) throw new Error('مينفعش تحذف أمر عليه فاتورة');
  return tx(() => {
    run('UPDATE parts SET qty = qty + (SELECT COALESCE(SUM(qty),0) FROM order_parts WHERE order_id = ?) WHERE id IN (SELECT part_id FROM order_parts WHERE order_id = ?)', [id, id]);
    run('DELETE FROM order_parts WHERE order_id = ?', [id]);
    run('DELETE FROM order_status_events WHERE order_id = ?', [id]);
    run('DELETE FROM warranties WHERE order_id = ?', [id]);
    run('DELETE FROM repair_orders WHERE id = ?', [id]);
    return true;
  });
}
