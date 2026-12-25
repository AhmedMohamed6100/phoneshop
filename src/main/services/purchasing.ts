import { all, get, run, tx, nowISO, todayISO, round2, toNumber, nextNumber } from '../db';
import { requireRole, requireUser } from './core';

export type PurchaseStatus = 'ordered' | 'partial' | 'received' | 'cancelled';

/* ---------------- suppliers ---------------- */

const SUPPLIER_SELECT = `
  SELECT s.*,
    (SELECT COALESCE(SUM(p.total), 0) FROM purchase_orders p WHERE p.supplier_id = s.id AND p.status <> 'cancelled') AS purchased,
    (SELECT COALESCE(SUM(pay.amount), 0) FROM supplier_payments pay WHERE pay.supplier_id = s.id) AS paid
  FROM suppliers s
`;

function withBalance<T extends { opening_balance: number; purchased: number; paid: number }>(row: T) {
  const balance = round2(Number(row.opening_balance) + Number(row.purchased) - Number(row.paid));
  return { ...row, balance, owed: balance > 0 ? balance : 0 };
}

export function listSuppliers(search = '') {
  requireRole(['manager']);
  const q = `%${search.trim()}%`;
  const rows = search.trim()
    ? all<any>(`${SUPPLIER_SELECT} WHERE s.active = 1 AND (s.name LIKE ? OR s.phone LIKE ? OR s.company LIKE ?) ORDER BY s.name`, [q, q, q])
    : all<any>(`${SUPPLIER_SELECT} WHERE s.active = 1 ORDER BY s.name`);
  return rows.map(withBalance);
}

export function saveSupplier(input: any) {
  requireRole(['manager']);
  const name = String(input.name || '').trim();
  if (!name) throw new Error('اسم المورد مطلوب');
  return tx(() => {
    if (input.id) {
      run('UPDATE suppliers SET name = ?, phone = ?, company = ?, address = ?, notes = ?, opening_balance = ? WHERE id = ?', [
        name, input.phone || null, input.company || null, input.address || null, input.notes || null,
        toNumber(input.opening_balance, 0), input.id,
      ]);
      return get<any>(`${SUPPLIER_SELECT} WHERE s.id = ?`, [input.id]);
    }
    run('INSERT INTO suppliers (name, phone, company, address, notes, opening_balance, active, created_at) VALUES (?,?,?,?,?,?,1,?)', [
      name, input.phone || null, input.company || null, input.address || null, input.notes || null,
      toNumber(input.opening_balance, 0), nowISO(),
    ]);
    const row = get<any>(`${SUPPLIER_SELECT} ORDER BY s.id DESC LIMIT 1`)!;
    return withBalance(row);
  });
}

export function supplierDetail(id: number) {
  requireRole(['manager']);
  const supplier = get<any>(`${SUPPLIER_SELECT} WHERE s.id = ?`, [id]);
  if (!supplier) throw new Error('المورد غير موجود');
  const orders = all<any>(
    `SELECT p.*, (SELECT COUNT(*) FROM purchase_items i WHERE i.po_id = p.id) AS items_count
     FROM purchase_orders p WHERE p.supplier_id = ? ORDER BY p.id DESC LIMIT 100`, [id]
  );
  const payments = all<any>(
    `SELECT pay.*, u.full_name AS user_name, po.po_no FROM supplier_payments pay
     LEFT JOIN users u ON u.id = pay.user_id LEFT JOIN purchase_orders po ON po.id = pay.po_id
     WHERE pay.supplier_id = ? ORDER BY pay.id DESC LIMIT 100`, [id]
  );
  return { supplier: withBalance(supplier), orders, payments };
}

/* ---------------- purchase orders ---------------- */

const PO_SELECT = `
  SELECT p.*, s.name AS supplier_name, s.phone AS supplier_phone,
    (SELECT COALESCE(SUM(i.received_qty), 0) FROM purchase_items i WHERE i.po_id = p.id) AS received_units,
    (SELECT COALESCE(SUM(i.qty), 0) FROM purchase_items i WHERE i.po_id = p.id) AS ordered_units,
    (SELECT COALESCE(SUM(pay.amount), 0) FROM supplier_payments pay WHERE pay.po_id = p.id) AS paid
  FROM purchase_orders p JOIN suppliers s ON s.id = p.supplier_id
`;

export function listPurchaseOrders(filter: { status?: string; supplier_id?: number; search?: string } = {}) {
  requireRole(['manager']);
  const where: string[] = [];
  const params: any[] = [];
  if (filter.status && filter.status !== 'all') {
    where.push('p.status = ?');
    params.push(filter.status);
  }
  if (filter.supplier_id) {
    where.push('p.supplier_id = ?');
    params.push(filter.supplier_id);
  }
  if (filter.search && filter.search.trim()) {
    const q = `%${filter.search.trim()}%`;
    where.push('(p.po_no LIKE ? OR s.name LIKE ?)');
    params.push(q, q);
  }
  return all<any>(`${PO_SELECT} ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY p.id DESC LIMIT 200`, params);
}

export function purchaseOrderDetail(id: number) {
  requireRole(['manager']);
  const po = get<any>(`${PO_SELECT} WHERE p.id = ?`, [id]);
  if (!po) throw new Error('أمر الشراء غير موجود');
  const items = all<any>(
    `SELECT i.*,
       COALESCE(p.name, pr.name) AS part_name,
       COALESCE(p.name, pr.name) AS item_name,
       COALESCE(p.sku, pr.sku) AS sku,
       COALESCE(p.qty, pr.qty) AS stock_qty
     FROM purchase_items i
     LEFT JOIN parts p ON p.id = i.part_id
     LEFT JOIN products pr ON pr.id = i.product_id
     WHERE i.po_id = ? ORDER BY i.id`, [id]
  );
  const payments = all<any>(
    `SELECT pay.*, u.full_name AS user_name FROM supplier_payments pay LEFT JOIN users u ON u.id = pay.user_id
     WHERE pay.po_id = ? ORDER BY pay.id DESC`, [id]
  );
  return { po, items, payments };
}

export function createPurchaseOrder(input: {
  supplier_id: number;
  items: { kind?: 'part' | 'product'; part_id?: number; product_id?: number; qty: number; unit_cost: number }[];
  discount?: number;
  expected_date?: string;
  notes?: string;
  pay_now?: number;
  method?: string;
}) {
  const user = requireRole(['manager']);
  if (!input.supplier_id) throw new Error('اختار المورد');
  const items = (input.items || []).filter((i) => (i.part_id || i.product_id) && Number(i.qty) > 0);
  if (!items.length) throw new Error('ضيف صنف واحد على الأقل');

  return tx(() => {
    const subtotal = round2(items.reduce((s, i) => s + Number(i.qty) * toNumber(i.unit_cost, 0), 0));
    const discount = toNumber(input.discount, 0);
    const total = round2(Math.max(0, subtotal - discount));
    run(
      `INSERT INTO purchase_orders (po_no, supplier_id, status, order_date, expected_date, subtotal, discount, total, notes, created_by, created_at)
       VALUES (?,?,'ordered',?,?,?,?,?,?,?,?)`,
      [nextNumber('PO'), input.supplier_id, todayISO(), input.expected_date || null, subtotal, discount, total,
        input.notes || null, user.id, nowISO()]
    );
    const po = get<any>('SELECT * FROM purchase_orders ORDER BY id DESC LIMIT 1')!;
    for (const it of items) {
      const isProduct = !it.part_id && !!it.product_id;
      run('INSERT INTO purchase_items (po_id, kind, part_id, product_id, qty, received_qty, unit_cost, total) VALUES (?,?,?,?,?,0,?,?)', [
        po.id, isProduct ? 'product' : 'part', isProduct ? null : it.part_id, isProduct ? it.product_id : null,
        Math.round(Number(it.qty)), toNumber(it.unit_cost, 0),
        round2(Number(it.qty) * toNumber(it.unit_cost, 0)),
      ]);
    }
    const payNow = toNumber(input.pay_now, 0);
    if (payNow > 0) {
      run('INSERT INTO supplier_payments (supplier_id, po_id, amount, method, note, user_id, created_at) VALUES (?,?,?,?,?,?,?)', [
        input.supplier_id, po.id, payNow, input.method || 'cash', 'دفعة عند أمر الشراء', user.id, nowISO(),
      ]);
    }
    return get<any>(`${PO_SELECT} WHERE p.id = ?`, [po.id]);
  });
}

function refreshPoStatus(poId: number) {
  const po = get<any>('SELECT * FROM purchase_orders WHERE id = ?', [poId])!;
  if (po.status === 'cancelled') return po;
  const stats = get<any>(
    `SELECT COALESCE(SUM(qty),0) AS ordered, COALESCE(SUM(received_qty),0) AS received FROM purchase_items WHERE po_id = ?`, [poId]
  )!;
  const ordered = Number(stats.ordered);
  const received = Number(stats.received);
  const status: PurchaseStatus = received === 0 ? 'ordered' : received >= ordered ? 'received' : 'partial';
  run('UPDATE purchase_orders SET status = ? WHERE id = ?', [status, poId]);
  return get<any>(`${PO_SELECT} WHERE p.id = ?`, [poId]);
}

export function receivePurchaseItem(itemId: number, qty: number) {
  const user = requireRole(['manager']);
  const item = get<any>('SELECT * FROM purchase_items WHERE id = ?', [itemId]);
  if (!item) throw new Error('الصنف غير موجود في أمر الشراء');
  const po = get<any>('SELECT * FROM purchase_orders WHERE id = ?', [item.po_id])!;
  if (po.status === 'cancelled') throw new Error('أمر الشراء ملغي');
  const remaining = Number(item.qty) - Number(item.received_qty);
  const n = Math.round(toNumber(qty, remaining));
  if (n <= 0) throw new Error('الكمية لازم تكون أكبر من صفر');
  if (n > remaining) throw new Error(`المتبقي في البند ${remaining} بس`);

  return tx(() => {
    if (item.product_id) {
      // retail products carry no cost price, so receiving only raises the stock
      const product = get<{ id: number; qty: number; name: string }>('SELECT id, qty, name FROM products WHERE id = ?', [item.product_id]);
      if (!product) throw new Error('المنتج مش موجود في المخزن');
      run('UPDATE products SET qty = qty + ? WHERE id = ?', [n, product.id]);
      run('INSERT INTO product_movements (product_id, type, qty, reason, invoice_id, user_id, created_at) VALUES (?,?,?,?,?,?,?)', [
        product.id, 'in', n, `استلام من أمر شراء ${po.po_no}`, null, user.id, nowISO(),
      ]);
    } else {
      const part = get<{ id: number; qty: number; cost_price: number; name: string }>(
        'SELECT id, qty, cost_price, name FROM parts WHERE id = ?', [item.part_id]
      )!;
      const oldQty = Number(part.qty);
      const oldCost = Number(part.cost_price);
      const newQty = oldQty + n;
      // weighted average cost so the stock value and profit stay honest
      const newCost = newQty > 0 ? round2((oldQty * oldCost + n * Number(item.unit_cost)) / newQty) : Number(item.unit_cost);
      run('UPDATE parts SET qty = ?, cost_price = ? WHERE id = ?', [newQty, newCost, part.id]);
      run('INSERT INTO stock_movements (part_id, type, qty, unit_cost, reason, order_id, user_id, created_at) VALUES (?,?,?,?,?,?,?,?)', [
        part.id, 'in', n, Number(item.unit_cost), `استلام من أمر شراء ${po.po_no}`, null, user.id, nowISO(),
      ]);
    }
    run('UPDATE purchase_items SET received_qty = received_qty + ? WHERE id = ?', [n, itemId]);
    return refreshPoStatus(item.po_id);
  });
}

export function cancelPurchaseOrder(id: number) {
  requireRole(['manager']);
  const po = get<any>('SELECT * FROM purchase_orders WHERE id = ?', [id]);
  if (!po) throw new Error('أمر الشراء غير موجود');
  const received = Number(get<any>('SELECT COALESCE(SUM(received_qty),0) AS v FROM purchase_items WHERE po_id = ?', [id])!.v);
  if (received > 0) throw new Error('مينفعش تلغي أمر اتبضاع منه أصناف');
  run("UPDATE purchase_orders SET status = 'cancelled' WHERE id = ?", [id]);
  return get<any>(`${PO_SELECT} WHERE p.id = ?`, [id]);
}

export function deletePurchaseOrder(id: number) {
  requireRole(['manager']);
  const received = Number(get<any>('SELECT COALESCE(SUM(received_qty),0) AS v FROM purchase_items WHERE po_id = ?', [id])!.v);
  if (received > 0) throw new Error('مينفعش تحذف أمر اتبضاع منه أصناف');
  return tx(() => {
    run('DELETE FROM purchase_items WHERE po_id = ?', [id]);
    run('DELETE FROM supplier_payments WHERE po_id = ?', [id]);
    run('DELETE FROM purchase_orders WHERE id = ?', [id]);
    return true;
  });
}

/* ---------------- supplier payments ---------------- */

export function addSupplierPayment(input: { supplier_id: number; po_id?: number | null; amount: number; method?: string; note?: string }) {
  const user = requireRole(['manager']);
  const amount = round2(toNumber(input.amount, 0));
  if (!input.supplier_id) throw new Error('اختار المورد');
  if (amount <= 0) throw new Error('المبلغ لازم يكون أكبر من صفر');
  return tx(() => {
    run('INSERT INTO supplier_payments (supplier_id, po_id, amount, method, note, user_id, created_at) VALUES (?,?,?,?,?,?,?)', [
      input.supplier_id, input.po_id || null, amount, input.method || 'cash', input.note || null, user.id, nowISO(),
    ]);
    return get<any>('SELECT * FROM supplier_payments ORDER BY id DESC LIMIT 1');
  });
}

export function listSupplierPayments(limit = 100) {
  requireRole(['manager']);
  return all<any>(
    `SELECT pay.*, s.name AS supplier_name, u.full_name AS user_name, po.po_no
     FROM supplier_payments pay JOIN suppliers s ON s.id = pay.supplier_id
     LEFT JOIN users u ON u.id = pay.user_id LEFT JOIN purchase_orders po ON po.id = pay.po_id
     ORDER BY pay.id DESC LIMIT ?`, [limit]
  );
}

/* ---------------- purchases report ---------------- */

export function purchasesReport(from: string, to: string) {
  requireRole(['manager']);
  const p = [from, to];
  const totals = get<any>(
    `SELECT COUNT(*) AS orders, COALESCE(SUM(total),0) AS total,
       (SELECT COALESCE(SUM(amount),0) FROM supplier_payments WHERE substr(created_at,1,10) BETWEEN ? AND ?) AS paid
     FROM purchase_orders WHERE order_date BETWEEN ? AND ? AND status <> 'cancelled'`,
    [from, to, from, to]
  )!;
  const bySupplier = all<any>(
    `SELECT s.id, s.name, COUNT(p.id) AS orders, COALESCE(SUM(p.total),0) AS total,
       (SELECT COALESCE(SUM(pay.amount),0) FROM supplier_payments pay WHERE pay.supplier_id = s.id
         AND substr(pay.created_at,1,10) BETWEEN ? AND ?) AS paid
     FROM suppliers s LEFT JOIN purchase_orders p ON p.supplier_id = s.id AND p.order_date BETWEEN ? AND ? AND p.status <> 'cancelled'
     GROUP BY s.id HAVING orders > 0 OR paid > 0 ORDER BY total DESC`,
    [from, to, from, to]
  );
  const byMonth = all<any>(
    `SELECT substr(order_date,1,7) AS month, COUNT(*) AS orders, COALESCE(SUM(total),0) AS total
     FROM purchase_orders WHERE order_date BETWEEN ? AND ? AND status <> 'cancelled' GROUP BY month ORDER BY month`, p
  );
  const balances = listSuppliers('');
  const owed = round2(balances.reduce((s: number, r: any) => s + (r.balance > 0 ? r.balance : 0), 0));
  return {
    from,
    to,
    totals: {
      orders: Number(totals.orders),
      total: round2(Number(totals.total)),
      paid: round2(Number(totals.paid)),
      remaining: round2(Math.max(0, Number(totals.total) - Number(totals.paid))),
      owed_total: owed,
    },
    by_supplier: bySupplier.map((r) => ({ ...r, total: round2(Number(r.total)), paid: round2(Number(r.paid)) })),
    by_month: byMonth,
    balances,
  };
}
