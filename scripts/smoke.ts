import fs from 'node:fs';
import { initDatabase, dbDriver, get, all } from '../src/main/db';
import { seedDatabase } from '../src/main/seed';
import * as core from '../src/main/services/core';
import * as orders from '../src/main/services/orders';
import * as billing from '../src/main/services/billing';
import * as reports from '../src/main/services/reports';
import * as purchasing from '../src/main/services/purchasing';
import * as products from '../src/main/services/products';

const dbFile = '/tmp/phoneshop-smoke.db';
for (const f of [dbFile, dbFile + '-wal', dbFile + '-shm']) if (fs.existsSync(f)) fs.unlinkSync(f);

let pass = 0;
function check(label: string, cond: any, extra: any = '') {
  if (!cond) {
    console.error('FAIL:', label, extra);
    process.exit(1);
  }
  pass++;
  console.log('ok -', label, typeof extra === 'object' ? JSON.stringify(extra) : extra);
}

initDatabase(dbFile);
check('driver', true, dbDriver());
check('seeded', seedDatabase() === true);

// auth
let failed = false;
try { core.login('admin', 'wrong'); } catch { failed = true; }
check('wrong password rejected', failed);
const user = core.login('admin', 'admin123');
check('login works', user.username === 'admin' && user.role === 'manager', user.full_name);

const dash = reports.dashboard();
check('dashboard counts', dash.open_orders >= 3 && dash.low_stock >= 1, {
  open: dash.open_orders, ready: dash.ready_orders, low: dash.low_stock, revenue_month: dash.revenue_month,
});

const list = orders.listOrders({});
check('orders seeded', list.length === 6, list.map((o) => o.order_no));

// create order for a new customer
const created = orders.createOrder({
  customer: { name: 'عميل تجربة', phone: '01099998888', address: 'فيصل' },
  device: { brand: 'Apple', model: 'iPhone 12', imei: '350000111222333', color: 'أسود', accessories: ['كفر'], lock_type: 'passcode', lock_note: '1111' },
  fault_desc: 'الشاشة مكسورة',
  labor_price: 400,
  deposit: 100,
  technician_id: 3,
  commission_type: 'percent',
  commission_value: 10,
});
check('order created', created.order_no.startsWith('ORD-'), created.order_no);
check('commission computed', created.commission_amount === 40, created.commission_amount);

const stockBefore = Number(get<{ qty: number }>('SELECT qty FROM parts WHERE id = 1')!.qty);
const withPart = orders.addPartToOrder(created.id, 1, 1); // SCR-IP11 3100
check('part added recalculates', withPart.parts_total === 3100 && withPart.total === 3500, withPart.total);
check('commission recalculated', withPart.commission_amount === 350, withPart.commission_amount);
const stock = get<{ qty: number }>('SELECT qty FROM parts WHERE id = 1')!;
check('stock decremented', stock.qty === stockBefore - 1, stock.qty);

const ready = orders.setOrderStatus(created.id, 'ready', 'خلص الإصلاح');
check('status ready', ready.status === 'ready' && ready.ready_at !== null);
const delivered = orders.setOrderStatus(created.id, 'delivered', 'تم التسليم');
check('status delivered', delivered.status === 'delivered' && delivered.delivered_at !== null);
const warranty = get<any>('SELECT * FROM warranties WHERE order_id = ?', [created.id]);
check('warranty created on delivery', !!warranty && warranty.end_date > warranty.start_date, warranty?.end_date);

const inv = billing.createInvoiceFromOrder(created.id, 0);
check('invoice from order', inv.total === 3500 && inv.paid === 100 && inv.status === 'partial', { total: inv.total, paid: inv.paid, status: inv.status });
const paid = billing.addPayment(inv.id, 3400, 'cash');
check('invoice fully paid', paid.status === 'paid' && paid.paid === 3500, paid.status);

// used device sale
const usedList = billing.listUsedDevices({ status: 'in_stock' });
check('used devices seeded', usedList.length >= 3, usedList.map((u) => u.tag));
const saleInv = billing.sellUsedDevice(usedList[0].id, { buyer: { name: 'مشتري تجربة', phone: '01112223344' }, sale_price: 11500, warranty_days: 30 });
check('used device sale invoice', saleInv.total === 11500 && saleInv.status === 'paid', saleInv.invoice_no);
const soldDevice = get<any>('SELECT * FROM used_devices WHERE id = ?', [usedList[0].id])!;
check('device marked sold', soldDevice.status === 'sold' && soldDevice.sale_price === 11500);
const warranties = billing.listWarranties({ status: 'active' });
check('active warranties', warranties.length >= 3, warranties.length);

// warranty claim
const w = billing.addWarrantyClaim(warranty.id, { description: 'الشاشة بتفصل' });
check('claim added', !!w);

// commissions
const period = new Date().toISOString().slice(0, 7);
const comm = reports.commissionReport(period);
check('commission report', comm.rows.length === 2, comm.rows.map((r) => `${r.name}:${r.commission}`));
const techRow = comm.rows.find((r) => r.remaining > 0)!;
const settlement = reports.settleCommission(techRow.id, period, 'تصفية تجربة');
check('settlement recorded', !!settlement);

// reports
const rep = reports.reportBundle('2026-01-01', '2030-12-31');
check('report bundle', rep.totals.revenue > 0 && rep.by_method.length > 0, rep.totals);

// permissions
core.logout();
let denied = false;
try { reports.reportBundle('2026-01-01', '2030-12-31'); } catch { denied = true; }
check('anonymous blocked', denied);
core.login('tech1', 'tech123');
let denied2 = false;
try { core.listUsers(); } catch { denied2 = true; }
check('technician blocked from users', denied2);
const techOrders = orders.listOrders({});
check('technician sees own/unassigned orders', techOrders.every((o) => o.technician_id === 3 || o.technician_id === null), techOrders.length);

// backup
core.login('admin', 'admin123');
const bak = core.backupNow('/tmp/phoneshop-backups');
check('backup file written', fs.existsSync(bak.file) && bak.size > 1000, bak.file);

// settings
const s = core.settingsSave({ shop_name: 'محل تجربة' });
check('settings saved', s.shop_name === 'محل تجربة');


// ---- purchasing ----
const suppliers = purchasing.listSuppliers('');
check('suppliers seeded', suppliers.length === 3, suppliers.map((s: any) => `${s.name}:${s.balance}`));
const supWithDebt = suppliers.find((s: any) => s.balance > 0)!;
check('supplier balance computed', !!supWithDebt, supWithDebt?.balance);

const poList = purchasing.listPurchaseOrders({});
check('purchase orders seeded', poList.length === 4, poList.map((p: any) => `${p.po_no}:${p.status}`));

const newSup = purchasing.saveSupplier({ name: 'مورد تجربة', phone: '01000000009', company: 'Test Co', opening_balance: 500 });
check('supplier created', newSup.id > 0 && newSup.balance === 500, newSup.balance);

const po = purchasing.createPurchaseOrder({
  supplier_id: newSup.id,
  items: [{ part_id: 6, qty: 10, unit_cost: 40 }], // CHG-TYPEC
  discount: 50,
  pay_now: 100,
});
check('po created', po.po_no.startsWith('PO-') && po.total === 350, { total: po.total, status: po.status });

const detailBefore = purchasing.purchaseOrderDetail(po.id);
const stockBeforePo = Number(detailBefore.items[0].stock_qty);
const costBeforePo = Number(get<{ cost_price: number }>('SELECT cost_price FROM parts WHERE id = 6')!.cost_price);
const recv1 = purchasing.receivePurchaseItem(detailBefore.items[0].id, 4);
check('partial receive', recv1.status === 'partial', recv1.status);
const afterRecv = get<{ qty: number; cost_price: number }>('SELECT qty, cost_price FROM parts WHERE id = 6')!;
check('stock increased on receive', Number(afterRecv.qty) === stockBeforePo + 4, afterRecv.qty);
check('cost price averaged', Number(afterRecv.cost_price) <= costBeforePo, { before: costBeforePo, after: afterRecv.cost_price });

const recv2 = purchasing.receivePurchaseItem(detailBefore.items[0].id, 6);
check('full receive', recv2.status === 'received', recv2.status);

const pay2 = purchasing.addSupplierPayment({ supplier_id: newSup.id, po_id: po.id, amount: 250, method: 'visa' });
check('supplier payment', Number(pay2.amount) === 250);
const supAfter = purchasing.supplierDetail(newSup.id);
check('supplier ledger balance', supAfter.supplier.balance === 500, supAfter.supplier.balance);

const prep = purchasing.purchasesReport('2026-01-01', '2030-12-31');
check('purchases report', prep.totals.orders >= 4 && prep.by_supplier.length >= 1, prep.totals);

// ---- products + point of sale ----
const prodList = products.listProducts('');
check('products seeded', prodList.length === 12, prodList.map((p: any) => `${p.sku}:${p.qty}`));
check('products carry no cost', prodList.every((p: any) => !('cost_price' in p)), 'no cost column');

const caseProduct = prodList.find((p: any) => p.sku === 'ACC-CASE-IP11')!;
check('product has barcode + sale price', !!caseProduct.barcode && Number(caseProduct.sale_price) === 120, { barcode: caseProduct.barcode, price: caseProduct.sale_price });

const byBarcode = products.posLookup(caseProduct.barcode!);
check('pos lookup by barcode', byBarcode[0]?.kind === 'product' && byBarcode[0]?.id === caseProduct.id, byBarcode[0]?.name);
const byName = products.posLookup('شاحن');
check('pos lookup by name finds product', byName.some((r) => r.kind === 'product' && r.name.includes('شاحن')), byName.map((r) => r.name));
const byPartSku = products.posLookup('CHG-TYPEC');
check('pos lookup finds spare parts too', byPartSku.some((r) => r.kind === 'part'), byPartSku.map((r) => `${r.kind}:${r.code}`));
check('pos lookup returns no cost', byBarcode.every((r: any) => !('cost_price' in r) && !('cost' in r)));

const prodStockBefore = Number(get<{ qty: number }>('SELECT qty FROM products WHERE id = ?', [caseProduct.id])!.qty);
const partStockBeforePos = Number(get<{ qty: number }>('SELECT qty FROM parts WHERE id = 6')!.qty);
const sale = products.posSell({
  items: [
    { kind: 'product', id: caseProduct.id, qty: 2 },
    { kind: 'part', id: 6, qty: 1 },
  ],
  discount: 20,
  method: 'visa',
});
const expectedSubtotal = 2 * 120 + 150;
check('pos sale creates a paid invoice', sale.invoice.kind === 'pos' && sale.invoice.status === 'paid', sale.invoice.invoice_no);
check('pos sale totals with discount', Number(sale.invoice.subtotal) === expectedSubtotal && Number(sale.invoice.total) === expectedSubtotal - 20, {
  subtotal: sale.invoice.subtotal, total: sale.invoice.total,
});
check('pos sale records the payment method', sale.payments.length === 1 && sale.payments[0].method === 'visa', sale.payments[0]?.amount);
check('pos sale keeps item refs', sale.items.every((it: any) => it.ref_type && it.ref_id), sale.items.map((it: any) => `${it.kind}:${it.ref_id}`));

const prodStockAfter = Number(get<{ qty: number }>('SELECT qty FROM products WHERE id = ?', [caseProduct.id])!.qty);
const partStockAfterPos = Number(get<{ qty: number }>('SELECT qty FROM parts WHERE id = 6')!.qty);
check('product stock decremented by sale', prodStockAfter === prodStockBefore - 2, { before: prodStockBefore, after: prodStockAfter });
check('part stock decremented by pos sale', partStockAfterPos === partStockBeforePos - 1, { before: partStockBeforePos, after: partStockAfterPos });
const prodMove = get<any>("SELECT * FROM product_movements WHERE product_id = ? AND type = 'out' ORDER BY id DESC LIMIT 1", [caseProduct.id])!;
check('product movement logged', !!prodMove && String(prodMove.reason).includes(sale.invoice.invoice_no), prodMove?.reason);

let overSold = false;
try {
  products.posSell({ items: [{ kind: 'product', id: caseProduct.id, qty: 9999 }], method: 'cash' });
} catch { overSold = true; }
check('pos refuses to oversell', overSold);
check('oversell left stock untouched', Number(get<{ qty: number }>('SELECT qty FROM products WHERE id = ?', [caseProduct.id])!.qty) === prodStockAfter);

let emptyCart = false;
try { products.posSell({ items: [], method: 'cash' }); } catch { emptyCart = true; }
check('pos refuses an empty cart', emptyCart);

const walkIn = products.posSell({ items: [{ kind: 'product', id: prodList[1].id, qty: 1 }], method: 'cash' });
check('walk-in sale uses the cash customer', walkIn.invoice.customer_name === 'عميل نقدي', walkIn.invoice.customer_name);
const namedSale = products.posSell({ items: [{ kind: 'product', id: prodList[1].id, qty: 1 }], method: 'cash', customer: { name: 'عميل بيع سريع', phone: '01033334444' } });
check('named customer attached to sale', namedSale.invoice.customer_name === 'عميل بيع سريع' && namedSale.invoice.customer_phone === '01033334444', namedSale.invoice.customer_name);

const posInvoices = billing.listInvoices({});
check('pos invoices listed with the rest', posInvoices.some((i: any) => i.kind === 'pos'), posInvoices.filter((i: any) => i.kind === 'pos').length);

const salesReport = products.productSalesReport('2026-01-01', '2030-12-31');
check('product sales report totals', salesReport.totals.invoices >= 3 && salesReport.totals.revenue > 0, salesReport.totals);
check('product sales report by item', salesReport.by_item.some((r) => r.kind === 'product') && salesReport.by_item.some((r) => r.kind === 'part'), salesReport.by_item.length);
check('product sales report has low stock', Array.isArray(salesReport.low_stock), salesReport.low_stock.length);

const newProduct = products.saveProduct({ sku: 'ACC-TEST-1', barcode: '5900000000001', name: 'منتج تجربة', category: 'اختبار', sale_price: 75, qty: 5, min_qty: 2 });
check('product created with opening movement', Number(newProduct.qty) === 5 && Number(get<{ c: number }>('SELECT COUNT(*) AS c FROM product_movements WHERE product_id = ?', [newProduct.id])!.c) === 1);
const adjusted = products.adjustProductStock(newProduct.id, 'in', 3, 'توريد تجربة');
check('product stock adjusted', Number(adjusted.qty) === 8, adjusted.qty);

// a purchase order that brings products in
const poProd = purchasing.createPurchaseOrder({
  supplier_id: supWithDebt.id,
  items: [
    { kind: 'product', product_id: newProduct.id, qty: 10, unit_cost: 40 },
    { kind: 'part', part_id: 6, qty: 2, unit_cost: 42 },
  ],
});
const poProdDetail = purchasing.purchaseOrderDetail(poProd.id);
check('po mixes products and parts', poProdDetail.items.length === 2 && poProdDetail.items.some((i: any) => i.product_id), poProdDetail.items.map((i: any) => i.kind));
const prodQtyBeforeReceive = Number(get<{ qty: number }>('SELECT qty FROM products WHERE id = ?', [newProduct.id])!.qty);
const productLine = poProdDetail.items.find((i: any) => i.product_id)!;
purchasing.receivePurchaseItem(productLine.id, 10);
check('receiving a product raises its stock', Number(get<{ qty: number }>('SELECT qty FROM products WHERE id = ?', [newProduct.id])!.qty) === prodQtyBeforeReceive + 10, {
  before: prodQtyBeforeReceive,
  after: get<{ qty: number }>('SELECT qty FROM products WHERE id = ?', [newProduct.id])!.qty,
});
const receiveMove = get<any>("SELECT * FROM product_movements WHERE product_id = ? AND type = 'in' ORDER BY id DESC LIMIT 1", [newProduct.id])!;
check('receiving writes a product movement', String(receiveMove.reason).includes(poProd.po_no), receiveMove.reason);

// ---- role split: the cashier never sees cost or profit ----
core.logout();
core.login('cashier', 'cashier123');
const cashierParts = billing.listParts('', false);
check('cashier part list has no cost', cashierParts.every((p: any) => p.cost_price === null), cashierParts.length);
const cashierUsed = billing.listUsedDevices({});
check('cashier used list has no purchase price or profit', cashierUsed.every((u: any) => u.purchase_price === null && u.profit === null), cashierUsed.length);
const cashierPos = products.posSell({ items: [{ kind: 'part', id: 6, qty: 1 }], method: 'cash' });
check('cashier can sell a spare part from the pos', cashierPos.invoice.kind === 'pos' && Number(cashierPos.invoice.total) > 0, cashierPos.invoice.invoice_no);
check('cashier sees products', products.listProducts('').length >= 12, products.listProducts('').length);
let cashierBlocked = 0;
for (const fn of [
  () => billing.savePart({ sku: 'X-1', name: 'x' }),
  () => products.saveProduct({ sku: 'X-2', name: 'x' }),
  () => purchasing.listSuppliers(''),
  () => purchasing.listPurchaseOrders({}),
  () => reports.reportBundle('2026-01-01', '2030-12-31'),
  () => products.productSalesReport('2026-01-01', '2030-12-31'),
  () => reports.commissionReport('2026-12'),
  () => billing.saveUsedDevice({ brand: 'x', model: 'y', purchase_price: 10 }),
]) {
  try { fn(); } catch { cashierBlocked++; }
}
check('cashier blocked from cost screens and price edits', cashierBlocked === 8, `${cashierBlocked}/8`);

core.logout();
core.login('admin', 'admin123');
const managerParts = billing.listParts('', false);
check('manager still sees part cost', managerParts.every((p: any) => typeof p.cost_price === 'number'), managerParts[0]?.cost_price);
const managerUsed = billing.listUsedDevices({});
check('manager still sees used device profit', managerUsed.some((u: any) => u.purchase_price !== null), 'ok');

console.log(`\nSMOKE PASSED — ${pass} checks, driver=${dbDriver()}`);
