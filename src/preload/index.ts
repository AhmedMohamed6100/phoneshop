import { contextBridge, ipcRenderer } from 'electron';

async function call(channel: string, ...args: any[]) {
  const res = await ipcRenderer.invoke(channel, ...args);
  if (res && typeof res === 'object' && 'ok' in res) {
    if (!res.ok) throw new Error(res.error || 'حصل خطأ');
    return res.data;
  }
  return res;
}

const api = {
  auth: {
    login: (username: string, password: string) => call('auth:login', username, password),
    logout: () => call('auth:logout'),
    me: () => call('auth:me'),
    changePassword: (oldPassword: string, newPassword: string) => call('auth:changePassword', oldPassword, newPassword),
  },
  users: {
    list: () => call('users:list'),
    create: (input: any) => call('users:create', input),
    update: (id: number, patch: any) => call('users:update', id, patch),
    setPassword: (id: number, password: string) => call('users:setPassword', id, password),
    technicians: () => call('users:technicians'),
  },
  customers: {
    list: (search?: string) => call('customers:list', search),
    get: (id: number) => call('customers:get', id),
    save: (input: any) => call('customers:save', input),
    remove: (id: number) => call('customers:delete', id),
  },
  orders: {
    list: (filter?: any) => call('orders:list', filter),
    get: (id: number) => call('orders:get', id),
    create: (input: any) => call('orders:create', input),
    update: (id: number, patch: any) => call('orders:update', id, patch),
    setStatus: (id: number, status: string, note?: string) => call('orders:setStatus', id, status, note),
    addPart: (orderId: number, partId: number, qty: number) => call('orders:addPart', orderId, partId, qty),
    removePart: (orderPartId: number) => call('orders:removePart', orderPartId),
    remove: (id: number) => call('orders:delete', id),
  },
  parts: {
    list: (search?: string, lowOnly?: boolean) => call('parts:list', search, lowOnly),
    save: (input: any) => call('parts:save', input),
    adjust: (partId: number, type: string, qty: number, reason?: string, unitCost?: number) =>
      call('parts:adjust', partId, type, qty, reason, unitCost),
    movements: (partId?: number) => call('parts:movements', partId),
  },
  invoices: {
    list: (filter?: any) => call('invoices:list', filter),
    get: (id: number) => call('invoices:get', id),
    fromOrder: (orderId: number, discount?: number) => call('invoices:fromOrder', orderId, discount),
    addPayment: (invoiceId: number, amount: number, method?: string, note?: string) =>
      call('invoices:addPayment', invoiceId, amount, method, note),
    void: (id: number) => call('invoices:void', id),
  },
  used: {
    list: (filter?: any) => call('used:list', filter),
    save: (input: any) => call('used:save', input),
    sell: (id: number, input: any) => call('used:sell', id, input),
  },
  warranties: {
    list: (filter?: any) => call('warranties:list', filter),
    get: (id: number) => call('warranties:get', id),
    addClaim: (warrantyId: number, input: any) => call('warranties:addClaim', warrantyId, input),
    closeClaim: (claimId: number, resolution: string, cost?: number) => call('warranties:closeClaim', claimId, resolution, cost),
    void: (id: number) => call('warranties:void', id),
  },
  reports: {
    dashboard: () => call('reports:dashboard'),
    bundle: (from: string, to: string) => call('reports:bundle', from, to),
    commissions: (period: string) => call('reports:commissions', period),
    settle: (technicianId: number, period: string, note?: string) => call('reports:settle', technicianId, period, note),
  },
  purchasing: {
    suppliers: (search?: string) => call('purchasing:suppliers', search),
    supplierGet: (id: number) => call('purchasing:supplierGet', id),
    supplierSave: (input: any) => call('purchasing:supplierSave', input),
    orders: (filter?: any) => call('purchasing:orders', filter),
    orderGet: (id: number) => call('purchasing:orderGet', id),
    orderCreate: (input: any) => call('purchasing:orderCreate', input),
    receive: (itemId: number, qty: number) => call('purchasing:receive', itemId, qty),
    cancel: (id: number) => call('purchasing:cancel', id),
    remove: (id: number) => call('purchasing:delete', id),
    pay: (input: any) => call('purchasing:pay', input),
    payments: () => call('purchasing:payments'),
    report: (from: string, to: string) => call('purchasing:report', from, to),
  },
  products: {
    list: (search?: string, lowOnly?: boolean) => call('products:list', search, lowOnly),
    save: (input: any) => call('products:save', input),
    adjust: (productId: number, type: string, qty: number, reason?: string) =>
      call('products:adjust', productId, type, qty, reason),
    movements: (productId?: number) => call('products:movements', productId),
    lowStock: () => call('products:lowStock'),
    report: (from: string, to: string) => call('products:report', from, to),
  },
  pos: {
    lookup: (term: string) => call('pos:lookup', term),
    sell: (input: any) => call('pos:sell', input),
  },
  settings: {
    get: () => call('settings:get'),
    save: (patch: any) => call('settings:save', patch),
    backupNow: (folder?: string) => call('settings:backupNow', folder),
    listBackups: () => call('settings:listBackups'),
  },
  app: {
    info: () => call('app:info'),
    pickFolder: () => call('app:pickFolder'),
    openFolder: (folder: string) => call('app:openFolder', folder),
  },
};

contextBridge.exposeInMainWorld('shop', api);
export type ShopApi = typeof api;
