import { all, get, run, tx, nowISO, round2, toNumber, nextNumber } from '../db';
import { requireRole, requireUser } from './core';
import type { Product, ProductSalesReport, SellableItem } from '../../shared/types';

/* ================= products (retail / accessories) ================= */
/*
 * Products deliberately carry no cost price: the shop owner does not want the
 * cashier to see what he pays for an item. Only the sale price is stored.
 */

export function listProducts(search = '', lowOnly = false): Product[] {
  requireUser();
  const where: string[] = ['active = 1'];
  const params: any[] = [];
  const term = search.trim();
  if (term) {
    const q = `%${term}%`;
    where.push('(name LIKE ? OR sku LIKE ? OR barcode LIKE ? OR category LIKE ?)');
    params.push(q, q, q, q);
  }
  if (lowOnly) where.push('qty <= min_qty');
  return all<Product>(
    `SELECT * FROM products WHERE ${where.join(' AND ')} ORDER BY (qty <= min_qty) DESC, name LIMIT 500`,
    params
  );
}

export function saveProduct(input: Partial<Product> & { name: string; sku: string }): Product {
  requireRole(['manager']);
  const name = String(input.name || '').trim();
  const sku = String(input.sku || '').trim();
  if (!name || !sku) throw new Error('اسم المنتج والكود مطلوبين');
  const barcode = String(input.barcode || '').trim() || null;
  const user = requireUser();

  return tx(() => {
    if (input.id) {
      const old = get<Product>('SELECT * FROM products WHERE id = ?', [input.id]);
      if (!old) throw new Error('المنتج غير موجود');
      run(
        `UPDATE products SET sku = ?, barcode = ?, name = ?, category = ?, sale_price = ?, min_qty = ?, location = ? WHERE id = ?`,
        [sku, barcode, name, input.category || null, toNumber(input.sale_price, 0), toNumber(input.min_qty, 3),
          input.location || null, input.id]
      );
      const newQty = Math.round(toNumber(input.qty, old.qty));
      if (newQty !== Number(old.qty)) {
        run('UPDATE products SET qty = ? WHERE id = ?', [newQty, input.id]);
        run(
          'INSERT INTO product_movements (product_id, type, qty, reason, invoice_id, user_id, created_at) VALUES (?,?,?,?,?,?,?)',
          [input.id, 'adjust', newQty - Number(old.qty), 'تعديل كمية من شاشة المنتجات', null, user.id, nowISO()]
        );
      }
      return get<Product>('SELECT * FROM products WHERE id = ?', [input.id])!;
    }
    run(
      `INSERT INTO products (sku, barcode, name, category, sale_price, qty, min_qty, location, active, created_at)
       VALUES (?,?,?,?,?,?,?,?,1,?)`,
      [sku, barcode, name, input.category || null, toNumber(input.sale_price, 0), Math.round(toNumber(input.qty, 0)),
        toNumber(input.min_qty, 3), input.location || null, nowISO()]
    );
    const product = get<Product>('SELECT * FROM products ORDER BY id DESC LIMIT 1')!;
    if (Number(product.qty) > 0) {
      run(
        'INSERT INTO product_movements (product_id, type, qty, reason, invoice_id, user_id, created_at) VALUES (?,?,?,?,?,?,?)',
        [product.id, 'in', product.qty, 'رصيد افتتاحي', null, user.id, nowISO()]
      );
    }
    return product;
  });
}

export function adjustProductStock(productId: number, type: 'in' | 'out' | 'adjust', qty: number, reason = '') {
  requireRole(['manager']);
  const user = requireUser();
  const product = get<Product>('SELECT * FROM products WHERE id = ?', [productId]);
  if (!product) throw new Error('المنتج غير موجود');
  const n = Math.round(toNumber(qty, 0));
  if (!n) throw new Error('الكمية مطلوبة');
  return tx(() => {
    const delta = type === 'in' ? Math.abs(n) : type === 'out' ? -Math.abs(n) : n - Number(product.qty);
    if (Number(product.qty) + delta < 0) throw new Error('الكمية المتاحة أقل من كده');
    run('UPDATE products SET qty = qty + ? WHERE id = ?', [delta, productId]);
    run(
      'INSERT INTO product_movements (product_id, type, qty, reason, invoice_id, user_id, created_at) VALUES (?,?,?,?,?,?,?)',
      [productId, type, delta, reason || null, null, user.id, nowISO()]
    );
    return get<Product>('SELECT * FROM products WHERE id = ?', [productId])!;
  });
}

export function listProductMovements(productId?: number, limit = 200) {
  requireUser();
  const sql = `SELECT m.*, p.name AS product_name, u.full_name AS user_name, i.invoice_no
    FROM product_movements m JOIN products p ON p.id = m.product_id
    LEFT JOIN users u ON u.id = m.user_id
    LEFT JOIN invoices i ON i.id = m.invoice_id
    ${productId ? 'WHERE m.product_id = ?' : ''} ORDER BY m.id DESC LIMIT ?`;
  return all(sql, productId ? [productId, limit] : [limit]);
}

export function lowStockProducts() {
  requireUser();
  return all<Product>('SELECT * FROM products WHERE qty <= min_qty AND active = 1 ORDER BY (qty - min_qty) ASC LIMIT 100');
}

/* ================= point of sale ================= */

const MAX_POS_RESULTS = 30;

/**
 * Search box of the POS screen. Matches products and spare parts by barcode,
 * code or name. Only sale prices leave this function: no cost, ever.
 */
export function posLookup(term: string): SellableItem[] {
  requireRole(['manager', 'cashier']);
  const t = String(term || '').trim();
  if (!t) {
    return all<SellableItem>(
      `SELECT 'product' AS kind, id, COALESCE(barcode, sku) AS code, name, category, sale_price AS price, qty, min_qty
         FROM products WHERE active = 1 ORDER BY (qty <= min_qty) DESC, name LIMIT ?`,
      [MAX_POS_RESULTS]
    );
  }
  const exact = t;
  const like = `%${t}%`;
  const productRows = all<SellableItem>(
    `SELECT 'product' AS kind, id, COALESCE(barcode, sku) AS code, name, category, sale_price AS price, qty, min_qty,
       (CASE WHEN barcode = ? OR sku = ? THEN 0 WHEN sku LIKE ? OR barcode LIKE ? THEN 1 ELSE 2 END) AS rank
     FROM products
     WHERE active = 1 AND (barcode = ? OR sku = ? OR name LIKE ? OR category LIKE ? OR barcode LIKE ? OR sku LIKE ?)
     ORDER BY rank, name LIMIT ?`,
    [exact, exact, `${t}%`, `${t}%`, exact, exact, like, like, `${t}%`, `${t}%`, MAX_POS_RESULTS]
  );
  const partRows = all<SellableItem>(
    `SELECT 'part' AS kind, id, sku AS code, name, category, sale_price AS price, qty, min_qty,
       (CASE WHEN sku = ? THEN 0 WHEN sku LIKE ? THEN 1 ELSE 2 END) AS rank
     FROM parts
     WHERE active = 1 AND (sku = ? OR name LIKE ? OR compatible LIKE ? OR category LIKE ? OR sku LIKE ?)
     ORDER BY rank, name LIMIT ?`,
    [exact, `${t}%`, exact, like, like, like, `${t}%`, MAX_POS_RESULTS]
  );
  return [...productRows, ...partRows].slice(0, MAX_POS_RESULTS);
}

function walkInCustomerId(): number {
  const existing = get<{ id: number }>("SELECT id FROM customers WHERE name = 'عميل نقدي' ORDER BY id LIMIT 1");
  if (existing) return Number(existing.id);
  run('INSERT INTO customers (name, phone, alt_phone, address, notes, created_at) VALUES (?,?,?,?,?,?)', [
    'عميل نقدي', '-', null, null, 'عميل بيع مباشر من غير بيانات', nowISO(),
  ]);
  return Number(get<{ id: number }>('SELECT last_insert_rowid() AS id')!.id);
}

function resolveCustomer(input?: { id?: number | null; name?: string; phone?: string }): number {
  if (input?.id) {
    const row = get<{ id: number }>('SELECT id FROM customers WHERE id = ?', [input.id]);
    if (row) return Number(row.id);
  }
  const name = String(input?.name || '').trim();
  const phone = String(input?.phone || '').trim();
  if (!name && !phone) return walkInCustomerId();
  if (phone) {
    const found = get<{ id: number }>('SELECT id FROM customers WHERE phone = ? ORDER BY id LIMIT 1', [phone]);
    if (found) return Number(found.id);
  }
  run('INSERT INTO customers (name, phone, alt_phone, address, notes, created_at) VALUES (?,?,?,?,?,?)', [
    name || 'عميل نقدي', phone || '-', null, null, 'عميل بيع مباشر', nowISO(),
  ]);
  return Number(get<{ id: number }>('SELECT last_insert_rowid() AS id')!.id);
}

/**
 * A counter sale: products and spare parts on one invoice, stock taken down,
 * paid in full with the chosen method. Prices always come from the catalogue.
 */
export function posSell(input: {
  items: { kind: 'product' | 'part'; id: number; qty: number }[];
  discount?: number;
  method?: string;
  customer?: { id?: number | null; name?: string; phone?: string };
  notes?: string;
}) {
  const user = requireRole(['manager', 'cashier']);
  const raw = (input.items || []).filter((i) => i && i.id && Number(i.qty) > 0);
  if (!raw.length) throw new Error('السلة فاضية، ضيف صنف الأول');

  // merge repeated scans of the same item so the stock check is done on the total
  const merged = new Map<string, { kind: 'product' | 'part'; id: number; qty: number }>();
  for (const it of raw) {
    const kind = it.kind === 'part' ? 'part' : 'product';
    const key = `${kind}:${Number(it.id)}`;
    const prev = merged.get(key);
    merged.set(key, { kind, id: Number(it.id), qty: (prev?.qty ?? 0) + Math.round(Number(it.qty)) });
  }

  const method = input.method || 'cash';
  return tx(() => {
    const customerId = resolveCustomer(input.customer);
    const lines: { kind: 'product' | 'part'; id: number; name: string; qty: number; price: number }[] = [];

    for (const it of merged.values()) {
      if (it.qty <= 0) throw new Error('الكمية لازم تكون أكبر من صفر');
      if (it.kind === 'product') {
        const p = get<Product>('SELECT * FROM products WHERE id = ? AND active = 1', [it.id]);
        if (!p) throw new Error('منتج مش موجود في القائمة');
        if (Number(p.qty) < it.qty) throw new Error(`المتاح من "${p.name}" ${p.qty} بس`);
        lines.push({ kind: 'product', id: p.id, name: p.name, qty: it.qty, price: Number(p.sale_price) });
      } else {
        const p = get<any>('SELECT * FROM parts WHERE id = ? AND active = 1', [it.id]);
        if (!p) throw new Error('قطعة غيار مش موجودة في القائمة');
        if (Number(p.qty) < it.qty) throw new Error(`المتاح من "${p.name}" ${p.qty} بس`);
        lines.push({ kind: 'part', id: p.id, name: p.name, qty: it.qty, price: Number(p.sale_price) });
      }
    }

    const subtotal = round2(lines.reduce((s, l) => s + l.qty * l.price, 0));
    const discount = Math.min(round2(toNumber(input.discount, 0)), subtotal);
    const total = round2(Math.max(0, subtotal - discount));

    run(
      `INSERT INTO invoices (invoice_no, kind, order_id, used_device_id, customer_id, subtotal, discount, total, paid, status, notes, created_by, created_at)
       VALUES (?,?,NULL,NULL,?,?,?,?,?,'paid',?,?,?)`,
      [nextNumber('INV'), 'pos', customerId, subtotal, discount, total, total, input.notes || null, user.id, nowISO()]
    );
    const invoice = get<any>('SELECT * FROM invoices ORDER BY id DESC LIMIT 1')!;

    for (const l of lines) {
      run(
        'INSERT INTO invoice_items (invoice_id, kind, description, qty, unit_price, total, ref_type, ref_id) VALUES (?,?,?,?,?,?,?,?)',
        [invoice.id, l.kind, l.name, l.qty, l.price, round2(l.qty * l.price), l.kind, l.id]
      );
      if (l.kind === 'product') {
        run('UPDATE products SET qty = qty - ? WHERE id = ?', [l.qty, l.id]);
        run(
          'INSERT INTO product_movements (product_id, type, qty, reason, invoice_id, user_id, created_at) VALUES (?,?,?,?,?,?,?)',
          [l.id, 'out', -l.qty, `بيع مباشر ${invoice.invoice_no}`, invoice.id, user.id, nowISO()]
        );
      } else {
        run('UPDATE parts SET qty = qty - ? WHERE id = ?', [l.qty, l.id]);
        run(
          'INSERT INTO stock_movements (part_id, type, qty, unit_cost, reason, order_id, user_id, created_at) VALUES (?,?,?,?,?,?,?,?)',
          [l.id, 'out', -l.qty, null, `بيع مباشر ${invoice.invoice_no}`, null, user.id, nowISO()]
        );
      }
    }

    if (total > 0) {
      run('INSERT INTO payments (invoice_id, amount, method, note, user_id, created_at) VALUES (?,?,?,?,?,?)', [
        invoice.id, total, method, 'سداد كامل - بيع مباشر', user.id, nowISO(),
      ]);
    }

    const items = all('SELECT * FROM invoice_items WHERE invoice_id = ? ORDER BY id', [invoice.id]);
    const payments = all('SELECT * FROM payments WHERE invoice_id = ? ORDER BY id', [invoice.id]);
    const customer = get<{ name: string; phone: string }>('SELECT name, phone FROM customers WHERE id = ?', [customerId]);
    return { invoice: { ...invoice, customer_name: customer?.name, customer_phone: customer?.phone }, items, payments };
  });
}

/* ================= reports ================= */

export function productSalesReport(from: string, to: string): ProductSalesReport {
  requireRole(['manager']);
  const p = [from, to];
  const totals = get<any>(
    `SELECT COUNT(*) AS invoices, COALESCE(SUM(total),0) AS revenue, COALESCE(SUM(discount),0) AS discount
     FROM invoices WHERE kind = 'pos' AND status <> 'void' AND substr(created_at,1,10) BETWEEN ? AND ?`, p
  )!;
  const byItem = all<any>(
    `SELECT it.ref_type AS kind, it.ref_id AS id, it.description AS name, it.qty, SUM(it.total) AS revenue,
       COALESCE(pr.sku, pa.sku, '') AS code
     FROM invoice_items it
     JOIN invoices i ON i.id = it.invoice_id
     LEFT JOIN products pr ON it.ref_type = 'product' AND pr.id = it.ref_id
     LEFT JOIN parts pa ON it.ref_type = 'part' AND pa.id = it.ref_id
     WHERE i.kind = 'pos' AND i.status <> 'void' AND substr(i.created_at,1,10) BETWEEN ? AND ?
     GROUP BY it.ref_type, it.ref_id, it.description
     ORDER BY revenue DESC LIMIT 100`, p
  );
  const byDay = all<any>(
    `SELECT substr(i.created_at,1,10) AS day, COALESCE(SUM(i.total),0) AS revenue,
       (SELECT COALESCE(SUM(it.qty),0) FROM invoice_items it WHERE it.invoice_id = i.id) AS units
     FROM invoices i WHERE i.kind = 'pos' AND i.status <> 'void' AND substr(i.created_at,1,10) BETWEEN ? AND ?
     GROUP BY day ORDER BY day`, p
  );
  const byMethod = all<any>(
    `SELECT pay.method, COALESCE(SUM(pay.amount),0) AS total
     FROM payments pay JOIN invoices i ON i.id = pay.invoice_id
     WHERE i.kind = 'pos' AND i.status <> 'void' AND substr(pay.created_at,1,10) BETWEEN ? AND ?
     GROUP BY pay.method`, p
  );
  const units = byItem.reduce((s: number, r: any) => s + Number(r.qty), 0);
  return {
    from,
    to,
    totals: {
      invoices: Number(totals.invoices),
      revenue: round2(Number(totals.revenue)),
      units,
      discount: round2(Number(totals.discount)),
      items: byItem.length,
    },
    by_item: byItem.map((r) => ({
      kind: r.kind === 'part' ? 'part' : 'product',
      id: Number(r.id),
      name: r.name,
      code: r.code,
      qty: Number(r.qty),
      revenue: round2(Number(r.revenue)),
    })),
    by_day: byDay.map((r) => ({ day: r.day, revenue: round2(Number(r.revenue)), units: Number(r.units) })),
    by_method: byMethod.map((r) => ({ method: r.method, total: round2(Number(r.total)) })),
    low_stock: lowStockProducts(),
  };
}
