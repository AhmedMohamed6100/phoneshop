import { all, get, run, tx, nowISO, todayISO, addDaysISO, round2, toNumber, nextNumber, getSetting } from '../db';
import { requireRole, requireUser } from './core';
import type { Invoice, Part, UsedDevice, Warranty } from '../../shared/types';

/* ================= parts ================= */

/**
 * Part cost is money the owner does not want the cashier to see, so the cost
 * field is blanked out for every role except the manager.
 */
export function stripPartCost<T extends { cost_price?: number }>(rows: T[]): T[] {
  return rows.map((r) => ({ ...r, cost_price: null as any }));
}

export function listParts(search = '', lowOnly = false): Part[] {
  const user = requireUser();
  const q = `%${search.trim()}%`;
  const where: string[] = ['active = 1'];
  const params: any[] = [];
  if (search.trim()) {
    where.push('(name LIKE ? OR sku LIKE ? OR compatible LIKE ? OR category LIKE ?)');
    params.push(q, q, q, q);
  }
  if (lowOnly) where.push('qty <= min_qty');
  const rows = all<Part>(`SELECT * FROM parts WHERE ${where.join(' AND ')} ORDER BY (qty <= min_qty) DESC, name LIMIT 500`, params);
  return user.role === 'manager' ? rows : stripPartCost(rows);
}

export function savePart(input: Partial<Part> & { name: string; sku: string }): Part {
  requireRole(['manager']);
  const name = String(input.name || '').trim();
  const sku = String(input.sku || '').trim();
  if (!name || !sku) throw new Error('اسم القطعة والكود مطلوبين');
  const user = requireUser();
  return tx(() => {
    if (input.id) {
      const old = get<Part>('SELECT * FROM parts WHERE id = ?', [input.id])!;
      run(
        `UPDATE parts SET sku = ?, name = ?, category = ?, compatible = ?, cost_price = ?, sale_price = ?, min_qty = ?, location = ? WHERE id = ?`,
        [sku, name, input.category || null, input.compatible || null, toNumber(input.cost_price, 0),
          toNumber(input.sale_price, 0), toNumber(input.min_qty, 3), input.location || null, input.id]
      );
      const newQty = toNumber(input.qty, old.qty);
      if (newQty !== old.qty) {
        run('UPDATE parts SET qty = ? WHERE id = ?', [newQty, input.id]);
        run('INSERT INTO stock_movements (part_id, type, qty, unit_cost, reason, order_id, user_id, created_at) VALUES (?,?,?,?,?,?,?,?)', [
          input.id, 'adjust', newQty - old.qty, toNumber(input.cost_price, 0), 'تعديل كمية من شاشة الأصناف', null, user.id, nowISO(),
        ]);
      }
      return get<Part>('SELECT * FROM parts WHERE id = ?', [input.id])!;
    }
    run(
      `INSERT INTO parts (sku, name, category, compatible, cost_price, sale_price, qty, min_qty, location, active, created_at)
       VALUES (?,?,?,?,?,?,?,?,?,1,?)`,
      [sku, name, input.category || null, input.compatible || null, toNumber(input.cost_price, 0),
        toNumber(input.sale_price, 0), toNumber(input.qty, 0), toNumber(input.min_qty, 3), input.location || null, nowISO()]
    );
    const part = get<Part>('SELECT * FROM parts ORDER BY id DESC LIMIT 1')!;
    if (part.qty > 0) {
      run('INSERT INTO stock_movements (part_id, type, qty, unit_cost, reason, order_id, user_id, created_at) VALUES (?,?,?,?,?,?,?,?)', [
        part.id, 'in', part.qty, part.cost_price, 'رصيد افتتاحي', null, user.id, nowISO(),
      ]);
    }
    return part;
  });
}

export function adjustStock(partId: number, type: 'in' | 'out' | 'adjust', qty: number, reason = '', unitCost?: number) {
  requireRole(['manager', 'cashier']);
  const user = requireUser();
  const part = get<Part>('SELECT * FROM parts WHERE id = ?', [partId]);
  if (!part) throw new Error('القطعة غير موجودة');
  const n = Math.round(toNumber(qty, 0));
  if (!n) throw new Error('الكمية مطلوبة');
  return tx(() => {
    const delta = type === 'in' ? Math.abs(n) : type === 'out' ? -Math.abs(n) : n - part.qty;
    if (part.qty + delta < 0) throw new Error('الكمية المتاحة أقل من كده');
    run('UPDATE parts SET qty = qty + ? WHERE id = ?', [delta, partId]);
    run('INSERT INTO stock_movements (part_id, type, qty, unit_cost, reason, order_id, user_id, created_at) VALUES (?,?,?,?,?,?,?,?)', [
      partId, type, delta, unitCost ?? part.cost_price, reason || null, null, user.id, nowISO(),
    ]);
    const fresh = get<Part>('SELECT * FROM parts WHERE id = ?', [partId])!;
    return user.role === 'manager' ? fresh : { ...fresh, cost_price: null as any };
  });
}

export function listMovements(partId?: number, limit = 200) {
  requireUser();
  const sql = `SELECT m.*, p.name AS part_name, u.full_name AS user_name, o.order_no
    FROM stock_movements m JOIN parts p ON p.id = m.part_id
    LEFT JOIN users u ON u.id = m.user_id
    LEFT JOIN repair_orders o ON o.id = m.order_id
    ${partId ? 'WHERE m.part_id = ?' : ''} ORDER BY m.id DESC LIMIT ?`;
  return all(sql, partId ? [partId, limit] : [limit]);
}

/* ================= invoices ================= */

const INVOICE_SELECT = `
  SELECT i.*, c.name AS customer_name, c.phone AS customer_phone, o.order_no
  FROM invoices i JOIN customers c ON c.id = i.customer_id
  LEFT JOIN repair_orders o ON o.id = i.order_id
`;

export function listInvoices(filter: { search?: string; status?: string; from?: string; to?: string } = {}): Invoice[] {
  requireUser();
  const where: string[] = [];
  const params: any[] = [];
  if (filter.status && filter.status !== 'all') {
    where.push('i.status = ?');
    params.push(filter.status);
  }
  if (filter.from) {
    where.push('substr(i.created_at, 1, 10) >= ?');
    params.push(filter.from);
  }
  if (filter.to) {
    where.push('substr(i.created_at, 1, 10) <= ?');
    params.push(filter.to);
  }
  if (filter.search && filter.search.trim()) {
    const q = `%${filter.search.trim()}%`;
    where.push('(i.invoice_no LIKE ? OR c.name LIKE ? OR c.phone LIKE ?)');
    params.push(q, q, q);
  }
  return all<Invoice>(`${INVOICE_SELECT} ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY i.id DESC LIMIT 300`, params);
}

export function invoiceDetail(id: number) {
  requireUser();
  const invoice = get<Invoice>(`${INVOICE_SELECT} WHERE i.id = ?`, [id]);
  if (!invoice) throw new Error('الفاتورة غير موجودة');
  const items = all('SELECT * FROM invoice_items WHERE invoice_id = ? ORDER BY id', [id]);
  const payments = all(
    `SELECT p.*, u.full_name AS user_name FROM payments p LEFT JOIN users u ON u.id = p.user_id
     WHERE p.invoice_id = ? ORDER BY p.id`, [id]
  );
  return { invoice, items, payments };
}

function refreshInvoiceStatus(id: number) {
  const inv = get<Invoice>('SELECT * FROM invoices WHERE id = ?', [id])!;
  const paid = round2(Number(get<{ s: number }>('SELECT COALESCE(SUM(amount), 0) AS s FROM payments WHERE invoice_id = ?', [id])!.s));
  const status = inv.status === 'void' ? 'void' : paid >= Number(inv.total) && Number(inv.total) > 0 ? 'paid' : paid > 0 ? 'partial' : 'unpaid';
  run('UPDATE invoices SET paid = ?, status = ? WHERE id = ?', [paid, status, id]);
  return get<Invoice>('SELECT * FROM invoices WHERE id = ?', [id])!;
}

export function createInvoiceFromOrder(orderId: number, discount = 0) {
  requireRole(['manager', 'cashier']);
  const user = requireUser();
  const order = get<any>(
    `SELECT o.*, d.brand, d.model FROM repair_orders o JOIN devices d ON d.id = o.device_id WHERE o.id = ?`, [orderId]
  );
  if (!order) throw new Error('أمر الصيانة غير موجود');
  const existing = get<Invoice>('SELECT * FROM invoices WHERE order_id = ? AND status <> ?', [orderId, 'void']);
  if (existing) throw new Error('فيه فاتورة بالفعل للأمر ده: ' + existing.invoice_no);
  const parts = all<{ qty: number; unit_price: number; part_name: string }>(
    `SELECT op.qty, op.unit_price, p.name AS part_name FROM order_parts op JOIN parts p ON p.id = op.part_id WHERE op.order_id = ?`, [orderId]
  );

  return tx(() => {
    const items: { kind: string; description: string; qty: number; unit_price: number }[] = [];
    if (Number(order.labor_price) > 0) {
      items.push({ kind: 'labor', description: `أجر إصلاح - ${order.brand} ${order.model}`, qty: 1, unit_price: Number(order.labor_price) });
    }
    for (const p of parts) items.push({ kind: 'part', description: p.part_name, qty: p.qty, unit_price: p.unit_price });
    const subtotal = round2(items.reduce((s, it) => s + it.qty * it.unit_price, 0));
    const disc = toNumber(discount, 0);
    const total = round2(Math.max(0, subtotal - disc));

    run(
      `INSERT INTO invoices (invoice_no, kind, order_id, used_device_id, customer_id, subtotal, discount, total, paid, status, notes, created_by, created_at)
       VALUES (?,?,?,?,?,?,?,?,0,'unpaid',?,?,?)`,
      [nextNumber('INV'), 'repair', orderId, null, order.customer_id, subtotal, disc, total, '', user.id, nowISO()]
    );
    const inv = get<Invoice>('SELECT * FROM invoices ORDER BY id DESC LIMIT 1')!;
    for (const it of items) {
      run('INSERT INTO invoice_items (invoice_id, kind, description, qty, unit_price, total) VALUES (?,?,?,?,?,?)', [
        inv.id, it.kind, it.description, it.qty, it.unit_price, round2(it.qty * it.unit_price),
      ]);
    }
    if (Number(order.deposit) > 0) {
      run('INSERT INTO payments (invoice_id, amount, method, note, user_id, created_at) VALUES (?,?,?,?,?,?)', [
        inv.id, Number(order.deposit), 'cash', 'عربون عند الاستلام', user.id, nowISO(),
      ]);
    }
    return refreshInvoiceStatus(inv.id);
  });
}

export function addPayment(invoiceId: number, amount: number, method = 'cash', note = '') {
  requireRole(['manager', 'cashier']);
  const user = requireUser();
  const inv = get<Invoice>('SELECT * FROM invoices WHERE id = ?', [invoiceId]);
  if (!inv) throw new Error('الفاتورة غير موجودة');
  if (inv.status === 'void') throw new Error('الفاتورة ملغية');
  const amt = round2(toNumber(amount, 0));
  if (amt <= 0) throw new Error('المبلغ لازم يكون أكبر من صفر');
  return tx(() => {
    run('INSERT INTO payments (invoice_id, amount, method, note, user_id, created_at) VALUES (?,?,?,?,?,?)', [
      invoiceId, amt, method, note || null, user.id, nowISO(),
    ]);
    return refreshInvoiceStatus(invoiceId);
  });
}

export function voidInvoice(id: number) {
  requireRole(['manager']);
  run('UPDATE invoices SET status = ?, paid = paid WHERE id = ?', ['void', id]);
  return get<Invoice>('SELECT * FROM invoices WHERE id = ?', [id])!;
}

/* ================= used devices ================= */

const USED_SELECT = `
  SELECT u.*, b.name AS buyer_name, s.name AS seller_name,
    (SELECT i.id FROM invoices i WHERE i.used_device_id = u.id AND i.status <> 'void' ORDER BY i.id DESC LIMIT 1) AS invoice_id
  FROM used_devices u
  LEFT JOIN customers b ON b.id = u.buyer_id
  LEFT JOIN customers s ON s.id = u.purchased_from
`;

export function listUsedDevices(filter: { search?: string; status?: string } = {}): UsedDevice[] {
  const user = requireUser();
  const where: string[] = [];
  const params: any[] = [];
  if (filter.status && filter.status !== 'all') {
    where.push('u.status = ?');
    params.push(filter.status);
  }
  if (filter.search && filter.search.trim()) {
    const q = `%${filter.search.trim()}%`;
    where.push('(u.brand LIKE ? OR u.model LIKE ? OR u.imei LIKE ? OR u.tag LIKE ?)');
    params.push(q, q, q, q);
  }
  const rows = all<UsedDevice>(`${USED_SELECT} ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY u.id DESC LIMIT 300`, params);
  return rows.map((r) => {
    if (user.role !== 'manager') {
      // what the shop paid for the device is the owner's business, not the cashier's
      return { ...r, purchase_price: null as any, profit: null };
    }
    return { ...r, profit: r.sale_price ? round2(Number(r.sale_price) - Number(r.purchase_price)) : null };
  });
}

export function saveUsedDevice(input: Partial<UsedDevice> & { brand: string; model: string; purchase_price: number }) {
  requireRole(['manager']);
  const user = requireUser();
  if (!input.brand || !input.model) throw new Error('الماركة والموديل مطلوبين');
  return tx(() => {
    if (input.id) {
      const old = get<UsedDevice>('SELECT * FROM used_devices WHERE id = ?', [input.id])!;
      if (old.status === 'sold') throw new Error('الجهاز ده متباع، مينفعش تعدله');
      run(
        `UPDATE used_devices SET brand = ?, model = ?, imei = ?, color = ?, storage = ?, grade = ?, condition_notes = ?,
          battery_health = ?, purchase_price = ?, asking_price = ?, notes = ? WHERE id = ?`,
        [input.brand, input.model, input.imei || null, input.color || null, input.storage || null, input.grade || 'B',
          input.condition_notes || null, input.battery_health === undefined ? null : toNumber(input.battery_health, 0),
          toNumber(input.purchase_price, 0), toNumber(input.asking_price, 0), input.notes || null, input.id]
      );
      return get<UsedDevice>('SELECT * FROM used_devices WHERE id = ?', [input.id])!;
    }
    const tagRow = get<{ value: number }>("SELECT value FROM counters WHERE key = 'U'");
    const next = (tagRow?.value ?? 0) + 1;
    run("INSERT INTO counters (key, value) VALUES ('U', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", [next]);
    const tag = 'U-' + String(next).padStart(4, '0');
    run(
      `INSERT INTO used_devices (tag, brand, model, imei, color, storage, grade, condition_notes, battery_health,
        purchase_price, asking_price, status, purchased_from, purchase_date, sold_date, sale_price, buyer_id, notes, created_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,'in_stock',?,?,NULL,NULL,NULL,?,?)`,
      [tag, input.brand, input.model, input.imei || null, input.color || null, input.storage || null, input.grade || 'B',
        input.condition_notes || null, input.battery_health === undefined ? null : toNumber(input.battery_health, 0),
        toNumber(input.purchase_price, 0), toNumber(input.asking_price, 0), input.purchased_from || null,
        todayISO(), input.notes || null, nowISO()]
    );
    return get<UsedDevice>('SELECT * FROM used_devices ORDER BY id DESC LIMIT 1')!;
  });
}

export function sellUsedDevice(
  id: number,
  input: { buyer_id?: number | null; buyer?: { name: string; phone: string }; sale_price: number; discount?: number; warranty_days?: number; method?: string }
) {
  requireRole(['manager', 'cashier']);
  const user = requireUser();
  const device = get<UsedDevice>('SELECT * FROM used_devices WHERE id = ?', [id]);
  if (!device) throw new Error('الجهاز غير موجود');
  if (device.status === 'sold') throw new Error('الجهاز ده متباع بالفعل');
  const price = round2(toNumber(input.sale_price, 0));
  if (price <= 0) throw new Error('سعر البيع مطلوب');

  return tx(() => {
    let buyerId = input.buyer_id || 0;
    if (!buyerId) {
      if (!input.buyer?.name || !input.buyer?.phone) throw new Error('بيانات المشتري ناقصة');
      run('INSERT INTO customers (name, phone, alt_phone, address, notes, created_at) VALUES (?,?,?,?,?,?)', [
        input.buyer.name.trim(), input.buyer.phone.trim(), null, null, null, nowISO(),
      ]);
      buyerId = Number(get<{ id: number }>('SELECT id FROM customers ORDER BY id DESC LIMIT 1')!.id);
    }
    const disc = toNumber(input.discount, 0);
    const total = round2(Math.max(0, price - disc));
    run(
      `INSERT INTO invoices (invoice_no, kind, order_id, used_device_id, customer_id, subtotal, discount, total, paid, status, notes, created_by, created_at)
       VALUES (?,?,NULL,?,?,?,?,?,?,?,?,?,?)`,
      [nextNumber('INV'), 'used_device', id, buyerId, price, disc, total, 0, 'unpaid', '', user.id, nowISO()]
    );
    const inv = get<Invoice>('SELECT * FROM invoices ORDER BY id DESC LIMIT 1')!;
    run('INSERT INTO invoice_items (invoice_id, kind, description, qty, unit_price, total) VALUES (?,?,?,?,?,?)', [
      inv.id, 'device', `${device.brand} ${device.model} مستعمل ${device.storage || ''} - حالة ${device.grade}`.trim(), 1, price, price,
    ]);
    run('INSERT INTO payments (invoice_id, amount, method, note, user_id, created_at) VALUES (?,?,?,?,?,?)', [
      inv.id, total, input.method || 'cash', 'سداد كامل عند البيع', user.id, nowISO(),
    ]);
    refreshInvoiceStatus(inv.id);
    run("UPDATE used_devices SET status = 'sold', sold_date = ?, sale_price = ?, buyer_id = ? WHERE id = ?", [
      todayISO(), price, buyerId, id,
    ]);
    const days = input.warranty_days === undefined ? 30 : toNumber(input.warranty_days, 0);
    if (days > 0) {
      run(
        `INSERT INTO warranties (kind, order_id, used_device_id, customer_id, start_date, end_date, days, terms, status, created_at)
         VALUES (?,NULL,?,?,?,?,?,?,?,?)`,
        ['used_device', id, buyerId, todayISO(), addDaysISO(todayISO(), days), days,
          'ضمان على عيب الصناعة فقط، لا يغطي الكسر أو المياه.', 'active', nowISO()]
      );
    }
    return get<Invoice>('SELECT * FROM invoices WHERE id = ?', [inv.id])!;
  });
}

/* ================= warranties ================= */

const WARRANTY_SELECT = `
  SELECT w.*, c.name AS customer_name, c.phone AS customer_phone, o.order_no,
    (SELECT COUNT(*) FROM warranty_claims wc WHERE wc.warranty_id = w.id) AS claims_count,
    (SELECT d.brand || ' ' || d.model FROM repair_orders ro JOIN devices d ON d.id = ro.device_id WHERE ro.id = w.order_id) AS repair_device,
    (SELECT u.brand || ' ' || u.model FROM used_devices u WHERE u.id = w.used_device_id) AS used_device
  FROM warranties w JOIN customers c ON c.id = w.customer_id
  LEFT JOIN repair_orders o ON o.id = w.order_id
`;

export function listWarranties(filter: { status?: string; search?: string } = {}): Warranty[] {
  requireUser();
  const where: string[] = [];
  const params: any[] = [];
  if (filter.status && filter.status !== 'all') {
    where.push('w.status = ?');
    params.push(filter.status);
  }
  if (filter.search && filter.search.trim()) {
    const q = `%${filter.search.trim()}%`;
    where.push('(c.name LIKE ? OR c.phone LIKE ? OR o.order_no LIKE ?)');
    params.push(q, q, q);
  }
  const rows = all<any>(`${WARRANTY_SELECT} ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY w.end_date DESC LIMIT 300`, params);
  const today = todayISO();
  return rows.map((r) => ({
    ...r,
    device_label: r.repair_device || r.used_device || '—',
    status: r.status === 'active' && r.end_date < today ? 'expired' : r.status,
  }));
}

export function warrantyDetail(id: number) {
  requireUser();
  const warranty = get<any>(`${WARRANTY_SELECT} WHERE w.id = ?`, [id]);
  if (!warranty) throw new Error('الضمان غير موجود');
  const claims = all(
    `SELECT wc.*, u.full_name AS user_name FROM warranty_claims wc LEFT JOIN users u ON u.id = wc.user_id
     WHERE wc.warranty_id = ? ORDER BY wc.id DESC`, [id]
  );
  return { warranty, claims };
}

export function addWarrantyClaim(warrantyId: number, input: { description: string; cost?: number; resolution?: string }) {
  requireRole(['manager', 'cashier', 'technician']);
  const user = requireUser();
  const w = get<Warranty>('SELECT * FROM warranties WHERE id = ?', [warrantyId]);
  if (!w) throw new Error('الضمان غير موجود');
  if (!input.description || !input.description.trim()) throw new Error('وصف المشكلة مطلوب');
  run(
    'INSERT INTO warranty_claims (warranty_id, claim_date, description, resolution, status, cost, user_id, created_at) VALUES (?,?,?,?,?,?,?,?)',
    [warrantyId, todayISO(), input.description.trim(), input.resolution || null, 'open', toNumber(input.cost, 0), user.id, nowISO()]
  );
  return get('SELECT * FROM warranty_claims ORDER BY id DESC LIMIT 1');
}

export function closeWarrantyClaim(claimId: number, resolution: string, cost = 0) {
  requireRole(['manager', 'cashier', 'technician']);
  run('UPDATE warranty_claims SET status = ?, resolution = ?, cost = ? WHERE id = ?', ['closed', resolution, toNumber(cost, 0), claimId]);
  return true;
}

export function voidWarranty(id: number) {
  requireRole(['manager']);
  run("UPDATE warranties SET status = 'void' WHERE id = ?", [id]);
  return true;
}
