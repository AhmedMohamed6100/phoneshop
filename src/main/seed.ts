import { all, get, run, tx, hashPassword, nowISO, todayISO, addDaysISO, round2 } from './db';

function insertUser(username: string, name: string, role: string, password: string, phone: string) {
  run(
    'INSERT INTO users (username, full_name, role, password_hash, phone, active, created_at) VALUES (?,?,?,?,?,1,?)',
    [username, name, role, hashPassword(password), phone, nowISO()]
  );
  return Number(get<{ id: number }>('SELECT id FROM users WHERE username = ?', [username])!.id);
}

function insertCustomer(name: string, phone: string, address: string, notes = '') {
  run('INSERT INTO customers (name, phone, alt_phone, address, notes, created_at) VALUES (?,?,?,?,?,?)', [
    name, phone, null, address, notes, nowISO(),
  ]);
  return Number(get<{ id: number }>('SELECT last_insert_rowid() AS id')!.id);
}

function insertDevice(customerId: number, brand: string, model: string, imei: string, color: string, acc: string[], lock = 'none', lockNote = '') {
  run(
    `INSERT INTO devices (customer_id, brand, model, imei, color, accessories, condition_notes, lock_type, lock_note, created_at)
     VALUES (?,?,?,?,?,?,?,?,?,?)`,
    [customerId, brand, model, imei, color, JSON.stringify(acc), 'خدوش خفيفة على الظهر', lock, lockNote, nowISO()]
  );
  return Number(get<{ id: number }>('SELECT last_insert_rowid() AS id')!.id);
}

export function isSeeded(): boolean {
  return Number(get<{ c: number }>('SELECT COUNT(*) AS c FROM users')!.c) > 0;
}

export function seedDatabase() {
  if (isSeeded()) return false;

  tx(() => {
    // users
    const manager = insertUser('admin', 'أحمد جودة', 'manager', 'admin123', '01000000001');
    const cashier = insertUser('cashier', 'منى عبد الرحمن', 'cashier', 'cashier123', '01000000002');
    const tech1 = insertUser('tech1', 'محمود سيد', 'technician', 'tech123', '01000000003');
    const tech2 = insertUser('tech2', 'كريم فتحي', 'technician', 'tech123', '01000000004');

    // customers
    const c1 = insertCustomer('هشام الدسوقي', '01012345678', 'الهرم، فيصل', 'عميل قديم');
    const c2 = insertCustomer('سارة إبراهيم', '01123456789', 'الدقي، الجيزة');
    const c3 = insertCustomer('محمد عبد الله', '01234567890', 'فيصل، الطالبية');
    const c4 = insertCustomer('نورا حسن', '01098765432', 'المهندسين');
    const c5 = insertCustomer('عمرو خالد', '01155667788', 'الوراق');
    const c6 = insertCustomer('ياسمين فؤاد', '01277889900', 'حدائق الأهرام');

    // parts
    const parts: [string, string, string, string, number, number, number, number][] = [
      ['SCR-IP11', 'شاشة iPhone 11 أصلية', 'شاشات', 'iPhone 11', 2200, 3100, 6, 3],
      ['SCR-IP13', 'شاشة iPhone 13 تجميع', 'شاشات', 'iPhone 13', 4200, 5600, 3, 2],
      ['BAT-IP11', 'بطارية iPhone 11', 'بطاريات', 'iPhone 11', 450, 750, 12, 4],
      ['BAT-SAM-A52', 'بطارية Samsung A52', 'بطاريات', 'Samsung A52', 280, 480, 9, 4],
      ['LEN-XIA-RN10', 'لينس كاميرا Redmi Note 10', 'كاميرات', 'Redmi Note 10', 90, 200, 15, 5],
      ['CHG-TYPEC', 'سوكت شحن Type-C (عام)', 'سوكت شحن', 'متعدد', 45, 150, 40, 10],
      ['CHG-LIGHT', 'سوكت شحن Lightning', 'سوكت شحن', 'iPhone', 120, 300, 8, 5],
      ['SPK-IP12', 'سماعة داخلية iPhone 12', 'صوتيات', 'iPhone 12', 180, 380, 4, 3],
      ['FLEX-ONOFF', 'فليكس بور Oppo A15', 'فليكس', 'Oppo A15', 60, 170, 2, 4],
      ['GLS-UNIV', 'زجاج حماية (عام)', 'إكسسوار', 'متعدد', 15, 60, 120, 30],
      ['BAT-HON-9X', 'بطارية Honor 9X', 'بطاريات', 'Honor 9X', 240, 420, 1, 3],
      ['CAM-IP13', 'كاميرا خلفية iPhone 13', 'كاميرات', 'iPhone 13', 1400, 2100, 2, 2],
    ];
    for (const [sku, name, cat, compat, cost, sale, qty, min] of parts) {
      run(
        'INSERT INTO parts (sku, name, category, compatible, cost_price, sale_price, qty, min_qty, location, active, created_at) VALUES (?,?,?,?,?,?,?,?,?,1,?)',
        [sku, name, cat, compat, cost, sale, qty, min, 'درج A', nowISO()]
      );
    }
    const partId = (sku: string) => Number(get<{ id: number }>('SELECT id FROM parts WHERE sku = ?', [sku])!.id);

    // devices
    const d1 = insertDevice(c1, 'Apple', 'iPhone 11', '356789012345671', 'أسود', ['كفر', 'شاحن'], 'passcode', '1234');
    const d2 = insertDevice(c2, 'Samsung', 'Galaxy A52', '358901234567890', 'أزرق', [], 'pattern', 'موجود عند العميل');
    const d3 = insertDevice(c3, 'Xiaomi', 'Redmi Note 10', '861234567890123', 'رمادي', ['شاحن'], 'none');
    const d4 = insertDevice(c4, 'Apple', 'iPhone 13', '352345678901234', 'أبيض', ['كفر'], 'passcode', '1999');
    const d5 = insertDevice(c5, 'Oppo', 'A15', '864567890123456', 'أخضر', [], 'none');
    const d6 = insertDevice(c6, 'Honor', '9X', '869876543210987', 'أزرق', ['كفر'], 'none');

    const mkOrder = (
      no: string, customer: number, device: number, tech: number | null, status: string, fault: string,
      diagnosis: string, labor: number, receivedDaysAgo: number, extra: Partial<{ delivered: number; warranty: number; commission: number }> = {}
    ) => {
      const received = addDaysISO(todayISO(), -receivedDaysAgo);
      const deliveredAt = extra.delivered !== undefined ? addDaysISO(todayISO(), -extra.delivered) : null;
      run(
        `INSERT INTO repair_orders (order_no, customer_id, device_id, technician_id, status, priority, fault_desc, diagnosis,
          labor_price, parts_total, total, deposit, commission_type, commission_value, commission_amount, warranty_days,
          received_at, promised_at, ready_at, delivered_at, created_by, notes, signature, created_at, updated_at)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        [
          no, customer, device, tech, status, 'normal', fault, diagnosis,
          labor, 0, labor, 0, 'percent', 10, extra.commission ?? 0, extra.warranty ?? 30,
          received, addDaysISO(received, 2), deliveredAt, deliveredAt, cashier, '', null, nowISO(), nowISO(),
        ]
      );
      const id = Number(get<{ id: number }>('SELECT id FROM repair_orders WHERE order_no = ?', [no])!.id);
      run('INSERT INTO order_status_events (order_id, from_status, to_status, note, user_id, created_at) VALUES (?,?,?,?,?,?)', [
        id, null, 'new', 'استلام الجهاز', cashier, nowISO(),
      ]);
      if (status !== 'new') {
        run('INSERT INTO order_status_events (order_id, from_status, to_status, note, user_id, created_at) VALUES (?,?,?,?,?,?)', [
          id, 'new', status, 'تحديث الحالة', tech, nowISO(),
        ]);
      }
      return id;
    };

    const o1 = mkOrder('ORD-2612-0001', c1, d1, tech1, 'in_progress', 'الشاشة مكسورة ولا تعمل', 'تغيير شاشة كاملة', 300, 1, { commission: 30 });
    const o2 = mkOrder('ORD-2612-0002', c2, d2, tech1, 'ready', 'الجهاز لا يشحن', 'تنظيف سوكت + تغيير كابل شحن', 150, 2, { commission: 15 });
    const o3 = mkOrder('ORD-2612-0003', c3, d3, tech2, 'delivered', 'بطارية بتنزل بسرعة', 'تغيير بطارية', 120, 6, { delivered: 4, commission: 12 });
    const o4 = mkOrder('ORD-2612-0004', c4, d4, tech2, 'waiting_parts', 'الكاميرا الخلفية مش شغالة', 'محتاج كاميرا خلفية أصلية', 250, 3, { commission: 0 });
    const o5 = mkOrder('ORD-2612-0005', c5, d5, null, 'new', 'الجهاز وقع في مياه ومش بيفتح', '', 0, 0, {});
    const o6 = mkOrder('ORD-2612-0006', c6, d6, tech1, 'diagnosed', 'السماعة مش بتشتغل', 'محتاج تغيير سماعة', 100, 1, { commission: 10 });

    // parts used on orders + movements
    const addPart = (orderId: number, sku: string, qty: number) => {
      const p = get<{ id: number; sale_price: number; cost_price: number; name: string }>(
        'SELECT id, sale_price, cost_price, name FROM parts WHERE sku = ?', [sku]
      )!;
      run('INSERT INTO order_parts (order_id, part_id, qty, unit_price, unit_cost, created_at) VALUES (?,?,?,?,?,?)', [
        orderId, p.id, qty, p.sale_price, p.cost_price, nowISO(),
      ]);
      run('UPDATE parts SET qty = qty - ? WHERE id = ?', [qty, p.id]);
      run('INSERT INTO stock_movements (part_id, type, qty, unit_cost, reason, order_id, user_id, created_at) VALUES (?,?,?,?,?,?,?,?)', [
        p.id, 'out', -qty, p.cost_price, 'صرف على أمر صيانة', orderId, tech1, nowISO(),
      ]);
      run('UPDATE repair_orders SET parts_total = parts_total + ?, total = total + ? WHERE id = ?', [
        round2(p.sale_price * qty), round2(p.sale_price * qty), orderId,
      ]);
    };
    addPart(o1, 'SCR-IP11', 1);
    addPart(o2, 'CHG-TYPEC', 1);
    addPart(o3, 'BAT-SAM-A52', 1);
    addPart(o6, 'SPK-IP12', 1);

    // invoices + payments
    const mkInvoice = (no: string, kind: string, orderId: number | null, customer: number, items: [string, string, number, number][], discount: number, paid: number, createdDaysAgo: number, method = 'cash') => {
      const subtotal = round2(items.reduce((s, it) => s + it[2] * it[3], 0));
      const total = round2(subtotal - discount);
      const status = paid >= total ? 'paid' : paid > 0 ? 'partial' : 'unpaid';
      run(
        `INSERT INTO invoices (invoice_no, kind, order_id, used_device_id, customer_id, subtotal, discount, total, paid, status, notes, created_by, created_at)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        [no, kind, orderId, null, customer, subtotal, discount, total, paid, status, '', cashier, addDaysISO(todayISO(), -createdDaysAgo)]
      );
      const invId = Number(get<{ id: number }>('SELECT id FROM invoices WHERE invoice_no = ?', [no])!.id);
      for (const [ikind, desc, qty, price] of items) {
        run('INSERT INTO invoice_items (invoice_id, kind, description, qty, unit_price, total) VALUES (?,?,?,?,?,?)', [
          invId, ikind, desc, qty, price, round2(qty * price),
        ]);
      }
      if (paid > 0) {
        run('INSERT INTO payments (invoice_id, amount, method, note, user_id, created_at) VALUES (?,?,?,?,?,?)', [
          invId, paid, method, '', cashier, addDaysISO(todayISO(), -createdDaysAgo),
        ]);
      }
      return invId;
    };

    mkInvoice('INV-2612-0001', 'repair', o3, c3, [['labor', 'أجر تركيب بطارية', 1, 120], ['part', 'بطارية Samsung A52', 1, 480]], 0, 600, 4);
    mkInvoice('INV-2612-0002', 'repair', o2, c2, [['labor', 'أجر إصلاح سوكت شحن', 1, 150], ['part', 'سوكت شحن Type-C', 1, 150]], 0, 300, 1);
    mkInvoice('INV-2612-0003', 'repair', o1, c1, [['labor', 'أجر تغيير شاشة', 1, 300], ['part', 'شاشة iPhone 11 أصلية', 1, 3100]], 100, 1500, 0, 'visa');

    // warranties
    const addWarranty = (kind: string, orderId: number | null, usedId: number | null, customer: number, start: string, days: number) => {
      run(
        `INSERT INTO warranties (kind, order_id, used_device_id, customer_id, start_date, end_date, days, terms, status, created_at)
         VALUES (?,?,?,?,?,?,?,?,?,?)`,
        [kind, orderId, usedId, customer, start, addDaysISO(start, days), days,
          'الضمان يغطي عيب الصناعة فقط ولا يغطي الكسر أو المياه.', 'active', nowISO()]
      );
      return Number(get<{ id: number }>('SELECT last_insert_rowid() AS id')!.id);
    };
    const w1 = addWarranty('repair', o3, null, c3, addDaysISO(todayISO(), -4), 30);
    addWarranty('repair', o2, null, c2, addDaysISO(todayISO(), -1), 15);

    run('INSERT INTO warranty_claims (warranty_id, claim_date, description, resolution, status, cost, user_id, created_at) VALUES (?,?,?,?,?,?,?,?)', [
      w1, addDaysISO(todayISO(), -2), 'البطارية رجعت تسخن', 'تم استبدال البطارية بضمان المورد', 'closed', 0, tech2, nowISO(),
    ]);

    // used devices
    const used: [string, string, string, string, string, string, number, number, string, number, number | null][] = [
      ['U-0001', 'Apple', 'iPhone 12', '351111222333444', 'أزرق', '128GB', 8500, 11500, 'in_stock', 12, null],
      ['U-0002', 'Samsung', 'Galaxy S21', '359999888777666', 'رمادي', '256GB', 6200, 8300, 'in_stock', 8, null],
      ['U-0003', 'Xiaomi', 'Redmi Note 11', '865555444333222', 'أزرق', '128GB', 2800, 3900, 'sold', 20, 3800],
      ['U-0004', 'Apple', 'iPhone XR', '353333222111000', 'أحمر', '64GB', 4500, 6200, 'reserved', 5, null],
      ['U-0005', 'Oppo', 'Reno 8', '867777666555444', 'أسود', '256GB', 5200, 6800, 'in_stock', 3, null],
    ];
    for (const [tag, brand, model, imei, color, storage, cost, ask, status, daysAgo, sale] of used) {
      run(
        `INSERT INTO used_devices (tag, brand, model, imei, color, storage, grade, condition_notes, battery_health,
          purchase_price, asking_price, status, purchased_from, purchase_date, sold_date, sale_price, buyer_id, notes, created_at)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        [tag, brand, model, imei, color, storage, 'B', 'حالة جيدة، خدوش بسيطة', 87, cost, ask, status, c5,
          addDaysISO(todayISO(), -daysAgo), sale ? addDaysISO(todayISO(), -2) : null, sale, sale ? c2 : null, '', nowISO()]
      );
    }
    const soldUsed = Number(get<{ id: number }>("SELECT id FROM used_devices WHERE tag = 'U-0003'")!.id);
    mkInvoice('INV-2612-0004', 'used_device', null, c2, [['device', 'Xiaomi Redmi Note 11 مستعمل 128GB', 1, 3800]], 0, 3800, 2);
    run('UPDATE invoices SET used_device_id = ? WHERE invoice_no = ?', [soldUsed, 'INV-2612-0004']);
    addWarranty('used_device', null, soldUsed, c2, addDaysISO(todayISO(), -2), 60);

    // commission settlement for last month
    run('INSERT INTO commission_settlements (technician_id, period, amount, orders_count, paid_at, note, created_by) VALUES (?,?,?,?,?,?,?)', [
      tech2, '2026-11', 1450, 14, addDaysISO(todayISO(), -10), 'تصفية شهر نوفمبر', manager,
    ]);


    // suppliers + purchase orders
    const mkSupplier = (name: string, phone: string, company: string, opening: number) => {
      run('INSERT INTO suppliers (name, phone, company, address, notes, opening_balance, active, created_at) VALUES (?,?,?,?,?,?,1,?)',
        [name, phone, company, '', '', opening, nowISO()]);
      return Number(get<{ id: number }>('SELECT id FROM suppliers ORDER BY id DESC LIMIT 1')!.id);
    };
    const sup1 = mkSupplier('شركة النور لقطع الغيار', '01001234567', 'النور للإلكترونيات', 0);
    const sup2 = mkSupplier('مؤسسة الأمل للتوريدات', '01112223344', 'الأمل موبايل بارتس', 1200);
    const sup3 = mkSupplier('Hassan Parts Import', '01223334455', 'HPI Trading', 0);

    const addPo = (
      no: string, supplierId: number, daysAgo: number, items: [string, number, number][],
      discount: number, receivedAll: boolean, partialFirst: number, payAmount: number
    ) => {
      const subtotal = round2(items.reduce((s, it) => s + it[1] * it[2], 0));
      const total = round2(subtotal - discount);
      run(
        `INSERT INTO purchase_orders (po_no, supplier_id, status, order_date, expected_date, subtotal, discount, total, notes, created_by, created_at)
         VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
        [no, supplierId, 'ordered', addDaysISO(todayISO(), -daysAgo), addDaysISO(todayISO(), -daysAgo + 3),
          subtotal, discount, total, '', manager, nowISO()]
      );
      const poId = Number(get<{ id: number }>('SELECT id FROM purchase_orders ORDER BY id DESC LIMIT 1')!.id);
      let orderedUnits = 0;
      let receivedUnits = 0;
      items.forEach(([sku, qty, cost], idx) => {
        const part = get<{ id: number; qty: number; cost_price: number }>('SELECT id, qty, cost_price FROM parts WHERE sku = ?', [sku])!;
        const recv = receivedAll ? qty : idx === 0 ? Math.min(partialFirst, qty) : 0;
        run('INSERT INTO purchase_items (po_id, part_id, qty, received_qty, unit_cost, total) VALUES (?,?,?,?,?,?)', [
          poId, part.id, qty, recv, cost, round2(qty * cost),
        ]);
        orderedUnits += qty;
        receivedUnits += recv;
        if (recv > 0) {
          const newQty = Number(part.qty) + recv;
          const newCost = round2((Number(part.qty) * Number(part.cost_price) + recv * cost) / newQty);
          run('UPDATE parts SET qty = ?, cost_price = ? WHERE id = ?', [newQty, newCost, part.id]);
          run('INSERT INTO stock_movements (part_id, type, qty, unit_cost, reason, order_id, user_id, created_at) VALUES (?,?,?,?,?,?,?,?)', [
            part.id, 'in', recv, cost, `استلام من أمر شراء ${no}`, null, manager, addDaysISO(todayISO(), -daysAgo + 1),
          ]);
        }
      });
      if (payAmount > 0) {
        run('INSERT INTO supplier_payments (supplier_id, po_id, amount, method, note, user_id, created_at) VALUES (?,?,?,?,?,?,?)', [
          supplierId, poId, payAmount, 'cash', 'دفعة على أمر الشراء', manager, addDaysISO(todayISO(), -daysAgo + 1),
        ]);
      }
      const status = receivedUnits === 0 ? 'ordered' : receivedUnits >= orderedUnits ? 'received' : 'partial';
      run('UPDATE purchase_orders SET status = ? WHERE id = ?', [status, poId]);
      return poId;
    };

    addPo('PO-2612-0001', sup1, 10, [['SCR-IP11', 4, 2200], ['BAT-IP11', 10, 450]], 200, true, 0, 8000);
    addPo('PO-2612-0002', sup2, 4, [['CHG-TYPEC', 20, 45], ['GLS-UNIV', 100, 15]], 0, false, 12, 0);
    addPo('PO-2612-0003', sup3, 1, [['CAM-IP13', 2, 1400]], 0, false, 0, 0);

    // ---------- products (retail accessories): sale price only, no cost ----------
    const products: [string, string, string, string, number, number, number][] = [
      ['ACC-CASE-IP11', '5901234567890', 'كفر سيليكون iPhone 11', 'كفرات', 120, 40, 10],
      ['ACC-CASE-A52', '5901234567891', 'كفر سيليكون Samsung A52', 'كفرات', 100, 35, 10],
      ['ACC-GLASS-9H', '5901234567892', 'زجاج حماية 9H (عام)', 'حماية شاشة', 60, 80, 20],
      ['ACC-CHG-20W', '5901234567893', 'شاحن سريع 20W', 'شواحن', 250, 25, 8],
      ['ACC-CBL-TYPEC', '5901234567894', 'كابل Type-C 1 متر', 'كابلات', 80, 60, 15],
      ['ACC-CBL-LIGHT', '5901234567895', 'كابل Lightning 1 متر', 'كابلات', 120, 30, 10],
      ['ACC-PWB-10000', '5901234567896', 'باور بانك 10000mAh', 'باور بانك', 450, 12, 5],
      ['ACC-EAR-BT', '5901234567897', 'سماعة بلوتوث AirBuds', 'سماعات', 650, 8, 4],
      ['ACC-EAR-WIRE', '5901234567898', 'سماعة سلك 3.5mm', 'سماعات', 90, 45, 15],
      ['ACC-HOLDER-CAR', '5901234567899', 'حامل موبايل للعربية', 'إكسسوارات', 150, 18, 6],
      ['ACC-MEM-64', '5901234567900', 'ميموري كارد 64GB', 'ميموري', 220, 3, 5],
      ['ACC-WATCH-BAND', '5901234567901', 'سوار ساعة ذكية 42mm', 'ساعات', 180, 22, 8],
    ];
    for (const [sku, barcode, name, cat, price, qty, min] of products) {
      run(
        'INSERT INTO products (sku, barcode, name, category, sale_price, qty, min_qty, location, active, created_at) VALUES (?,?,?,?,?,?,?,?,1,?)',
        [sku, barcode, name, cat, price, qty, min, 'رف العرض', nowISO()]
      );
      const pid = Number(get<{ id: number }>('SELECT id FROM products WHERE sku = ?', [sku])!.id);
      run('INSERT INTO product_movements (product_id, type, qty, reason, invoice_id, user_id, created_at) VALUES (?,?,?,?,?,?,?)', [
        pid, 'in', qty, 'رصيد افتتاحي', null, manager, addDaysISO(todayISO(), -14),
      ]);
    }
    const productId = (sku: string) => Number(get<{ id: number }>('SELECT id FROM products WHERE sku = ?', [sku])!.id);

    // a purchase order that brings in accessories, received in part
    const addProductPo = (no: string, supplierId: number, daysAgo: number, items: [string, number, number][], received: [number, number]) => {
      const subtotal = round2(items.reduce((s, it) => s + it[1] * it[2], 0));
      run(
        `INSERT INTO purchase_orders (po_no, supplier_id, status, order_date, expected_date, subtotal, discount, total, notes, created_by, created_at)
         VALUES (?,?,?,?,?,?,0,?,?,?,?)`,
        [no, supplierId, 'ordered', addDaysISO(todayISO(), -daysAgo), addDaysISO(todayISO(), -daysAgo + 4),
          subtotal, subtotal, 'توريد إكسسوارات', manager, nowISO()]
      );
      const poId = Number(get<{ id: number }>('SELECT id FROM purchase_orders ORDER BY id DESC LIMIT 1')!.id);
      let ordered = 0;
      let got = 0;
      items.forEach(([sku, qty, cost], idx) => {
        const pid = productId(sku);
        const recv = idx === 0 ? received[0] : received[1];
        run('INSERT INTO purchase_items (po_id, kind, part_id, product_id, qty, received_qty, unit_cost, total) VALUES (?,?,NULL,?,?,?,?,?)', [
          poId, 'product', pid, qty, recv, cost, round2(qty * cost),
        ]);
        ordered += qty;
        got += recv;
        if (recv > 0) {
          run('UPDATE products SET qty = qty + ? WHERE id = ?', [recv, pid]);
          run('INSERT INTO product_movements (product_id, type, qty, reason, invoice_id, user_id, created_at) VALUES (?,?,?,?,?,?,?)', [
            pid, 'in', recv, `استلام من أمر شراء ${no}`, null, manager, addDaysISO(todayISO(), -daysAgo + 2),
          ]);
        }
      });
      const status = got === 0 ? 'ordered' : got >= ordered ? 'received' : 'partial';
      run('UPDATE purchase_orders SET status = ? WHERE id = ?', [status, poId]);
      return poId;
    };
    addProductPo('PO-2612-0004', sup1, 6, [['ACC-CASE-IP11', 50, 60], ['ACC-GLASS-9H', 100, 25]], [20, 100]);

    // direct counter sales (POS): products and spare parts on the same invoice
    const mkPosSale = (
      no: string, daysAgo: number, lines: [('product' | 'part'), string, string, number, number][],
      discount: number, method: string
    ) => {
      const subtotal = round2(lines.reduce((s, l) => s + l[3] * l[4], 0));
      const total = round2(Math.max(0, subtotal - discount));
      run(
        `INSERT INTO invoices (invoice_no, kind, order_id, used_device_id, customer_id, subtotal, discount, total, paid, status, notes, created_by, created_at)
         VALUES (?,? ,NULL,NULL,?,?,?,?,?,'paid','',?,?)`,
        [no, 'pos', c1, subtotal, discount, total, total, cashier, addDaysISO(todayISO(), -daysAgo)]
      );
      const invId = Number(get<{ id: number }>('SELECT id FROM invoices WHERE invoice_no = ?', [no])!.id);
      for (const [kind, sku, desc, qty, price] of lines) {
        const refId = kind === 'product' ? productId(sku) : partId(sku);
        run('INSERT INTO invoice_items (invoice_id, kind, description, qty, unit_price, total, ref_type, ref_id) VALUES (?,?,?,?,?,?,?,?)', [
          invId, kind, desc, qty, price, round2(qty * price), kind, refId,
        ]);
        if (kind === 'product') {
          run('UPDATE products SET qty = qty - ? WHERE id = ?', [qty, refId]);
          run('INSERT INTO product_movements (product_id, type, qty, reason, invoice_id, user_id, created_at) VALUES (?,?,?,?,?,?,?)', [
            refId, 'out', -qty, `بيع مباشر ${no}`, invId, cashier, addDaysISO(todayISO(), -daysAgo),
          ]);
        } else {
          run('UPDATE parts SET qty = qty - ? WHERE id = ?', [qty, refId]);
          run('INSERT INTO stock_movements (part_id, type, qty, unit_cost, reason, order_id, user_id, created_at) VALUES (?,?,?,?,?,?,?,?)', [
            refId, 'out', -qty, null, `بيع مباشر ${no}`, null, cashier, addDaysISO(todayISO(), -daysAgo),
          ]);
        }
      }
      run('INSERT INTO payments (invoice_id, amount, method, note, user_id, created_at) VALUES (?,?,?,?,?,?)', [
        invId, total, method, 'سداد كامل - بيع مباشر', cashier, addDaysISO(todayISO(), -daysAgo),
      ]);
      return invId;
    };

    mkPosSale('INV-2612-0005', 2, [
      ['product', 'ACC-CASE-IP11', 'كفر سيليكون iPhone 11', 1, 120],
      ['product', 'ACC-GLASS-9H', 'زجاج حماية 9H (عام)', 2, 60],
      ['part', 'CHG-TYPEC', 'سوكت شحن Type-C (عام)', 1, 150],
    ], 20, 'cash');
    mkPosSale('INV-2612-0006', 1, [
      ['product', 'ACC-CHG-20W', 'شاحن سريع 20W', 1, 250],
      ['product', 'ACC-EAR-WIRE', 'سماعة سلك 3.5mm', 1, 90],
    ], 0, 'wallet');
    mkPosSale('INV-2612-0007', 0, [
      ['product', 'ACC-PWB-10000', 'باور بانك 10000mAh', 1, 450],
      ['product', 'ACC-CBL-LIGHT', 'كابل Lightning 1 متر', 2, 120],
    ], 30, 'cash');

    // settings
    const defaults: Record<string, string> = {
      shop_name: 'مركز الأمانة للموبايلات',
      shop_phone: '0100 123 4567',
      shop_address: 'شارع الملك فيصل، الجيزة',
      currency: 'ج.م',
      backup_folder: '',
      backup_time: '23:30',
      backup_keep_days: '30',
      default_warranty_days: '30',
      default_commission_type: 'percent',
      default_commission_value: '10',
      invoice_footer: 'الضمان لا يغطي الكسر أو دخول المياه أو فك الجهاز من غيرنا.',
    };
    for (const [k, v] of Object.entries(defaults)) {
      run('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO NOTHING', [k, v]);
    }
    run("INSERT INTO counters (key, value) VALUES ('ORD-2612', 6) ON CONFLICT(key) DO NOTHING", []);
    run("INSERT INTO counters (key, value) VALUES ('INV-2612', 7) ON CONFLICT(key) DO NOTHING", []);
    run("INSERT INTO counters (key, value) VALUES ('U', 5) ON CONFLICT(key) DO NOTHING", []);
    run("INSERT INTO counters (key, value) VALUES ('PO-2612', 4) ON CONFLICT(key) DO NOTHING", []);
  });

  return true;
}
