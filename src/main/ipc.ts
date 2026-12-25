import { ipcMain } from 'electron';
import * as core from './services/core';
import * as orders from './services/orders';
import * as billing from './services/billing';
import * as reports from './services/reports';
import * as purchasing from './services/purchasing';
import * as products from './services/products';

type Handler = (...args: any[]) => any;

const handlers: Record<string, Handler> = {
  'auth:login': core.login,
  'auth:logout': core.logout,
  'auth:me': core.me,
  'auth:changePassword': core.changeMyPassword,

  'users:list': core.listUsers,
  'users:create': core.createUser,
  'users:update': core.updateUser,
  'users:setPassword': core.setUserPassword,
  'users:technicians': core.technicians,

  'customers:list': core.listCustomers,
  'customers:get': core.getCustomer,
  'customers:save': core.saveCustomer,
  'customers:delete': core.deleteCustomer,

  'orders:list': orders.listOrders,
  'orders:get': orders.orderDetail,
  'orders:create': orders.createOrder,
  'orders:update': orders.updateOrder,
  'orders:setStatus': orders.setOrderStatus,
  'orders:addPart': orders.addPartToOrder,
  'orders:removePart': orders.removeOrderPart,
  'orders:delete': orders.deleteOrder,

  'parts:list': billing.listParts,
  'parts:save': billing.savePart,
  'parts:adjust': billing.adjustStock,
  'parts:movements': billing.listMovements,

  'invoices:list': billing.listInvoices,
  'invoices:get': billing.invoiceDetail,
  'invoices:fromOrder': billing.createInvoiceFromOrder,
  'invoices:addPayment': billing.addPayment,
  'invoices:void': billing.voidInvoice,

  'used:list': billing.listUsedDevices,
  'used:save': billing.saveUsedDevice,
  'used:sell': billing.sellUsedDevice,

  'warranties:list': billing.listWarranties,
  'warranties:get': billing.warrantyDetail,
  'warranties:addClaim': billing.addWarrantyClaim,
  'warranties:closeClaim': billing.closeWarrantyClaim,
  'warranties:void': billing.voidWarranty,

  'reports:dashboard': reports.dashboard,
  'reports:bundle': reports.reportBundle,
  'reports:commissions': reports.commissionReport,
  'reports:settle': reports.settleCommission,

  'purchasing:suppliers': purchasing.listSuppliers,
  'purchasing:supplierGet': purchasing.supplierDetail,
  'purchasing:supplierSave': purchasing.saveSupplier,
  'purchasing:orders': purchasing.listPurchaseOrders,
  'purchasing:orderGet': purchasing.purchaseOrderDetail,
  'purchasing:orderCreate': purchasing.createPurchaseOrder,
  'purchasing:receive': purchasing.receivePurchaseItem,
  'purchasing:cancel': purchasing.cancelPurchaseOrder,
  'purchasing:delete': purchasing.deletePurchaseOrder,
  'purchasing:pay': purchasing.addSupplierPayment,
  'purchasing:payments': purchasing.listSupplierPayments,
  'purchasing:report': purchasing.purchasesReport,

  'products:list': products.listProducts,
  'products:save': products.saveProduct,
  'products:adjust': products.adjustProductStock,
  'products:movements': products.listProductMovements,
  'products:lowStock': products.lowStockProducts,
  'products:report': products.productSalesReport,
  'pos:lookup': products.posLookup,
  'pos:sell': products.posSell,

  'settings:get': core.settingsGet,
  'settings:save': core.settingsSave,
  'settings:backupNow': core.backupNow,
  'settings:listBackups': core.listBackups,
};

export function registerIpc() {
  for (const [channel, fn] of Object.entries(handlers)) {
    ipcMain.handle(channel, async (_event, ...args) => {
      try {
        return { ok: true, data: await fn(...args) };
      } catch (err: any) {
        return { ok: false, error: err?.message ? String(err.message) : 'حصل خطأ غير متوقع' };
      }
    });
  }
}
