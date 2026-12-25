export type Role = 'manager' | 'cashier' | 'technician';

export type OrderStatus =
  | 'new' | 'diagnosed' | 'in_progress' | 'waiting_parts'
  | 'ready' | 'delivered' | 'cancelled';

export type PartMovementType = 'in' | 'out' | 'adjust' | 'return';
export type ProductMovementType = 'in' | 'out' | 'adjust' | 'return';
export type InvoiceKind = 'repair' | 'used_device' | 'parts' | 'pos';
export type InvoiceStatus = 'unpaid' | 'partial' | 'paid' | 'void';
export type PaymentMethod = 'cash' | 'visa' | 'wallet' | 'instapay';
export type UsedDeviceStatus = 'in_stock' | 'reserved' | 'sold';
export type WarrantyKind = 'repair' | 'used_device';
export type WarrantyStatus = 'active' | 'expired' | 'void';
export type CommissionType = 'none' | 'fixed' | 'percent';

export interface User {
  id: number;
  username: string;
  full_name: string;
  role: Role;
  phone: string | null;
  active: number;
  created_at: string;
}

export interface Customer {
  id: number;
  name: string;
  phone: string;
  alt_phone: string | null;
  address: string | null;
  notes: string | null;
  created_at: string;
  orders_count?: number;
  devices_count?: number;
  total_spent?: number;
}

export interface Device {
  id: number;
  customer_id: number;
  brand: string;
  model: string;
  imei: string | null;
  color: string | null;
  accessories: string | null;
  condition_notes: string | null;
  lock_type: string | null;
  lock_note: string | null;
  created_at: string;
}

export interface RepairOrder {
  id: number;
  order_no: string;
  customer_id: number;
  device_id: number;
  technician_id: number | null;
  status: OrderStatus;
  priority: 'normal' | 'urgent';
  fault_desc: string;
  diagnosis: string | null;
  labor_price: number;
  parts_total: number;
  total: number;
  deposit: number;
  commission_type: CommissionType;
  commission_value: number;
  commission_amount: number;
  warranty_days: number;
  received_at: string;
  promised_at: string | null;
  ready_at: string | null;
  delivered_at: string | null;
  created_by: number | null;
  notes: string | null;
  signature: string | null;
  created_at: string;
  updated_at: string;
  // joined
  customer_name?: string;
  customer_phone?: string;
  brand?: string;
  model?: string;
  imei?: string;
  technician_name?: string | null;
  invoice_id?: number | null;
  invoice_status?: InvoiceStatus | null;
}

export interface StatusEvent {
  id: number;
  order_id: number;
  from_status: OrderStatus | null;
  to_status: OrderStatus;
  note: string | null;
  user_id: number | null;
  user_name?: string | null;
  created_at: string;
}

export interface OrderPart {
  id: number;
  order_id: number;
  part_id: number;
  qty: number;
  unit_price: number;
  unit_cost: number;
  created_at: string;
  part_name?: string;
  sku?: string;
}

export interface Part {
  id: number;
  sku: string;
  name: string;
  category: string | null;
  compatible: string | null;
  cost_price: number;
  sale_price: number;
  qty: number;
  min_qty: number;
  location: string | null;
  active: number;
  created_at: string;
}

export interface StockMovement {
  id: number;
  part_id: number;
  type: PartMovementType;
  qty: number;
  unit_cost: number | null;
  reason: string | null;
  order_id: number | null;
  user_id: number | null;
  created_at: string;
  part_name?: string;
  user_name?: string | null;
  order_no?: string | null;
}

export interface Product {
  id: number;
  sku: string;
  barcode: string | null;
  name: string;
  category: string | null;
  sale_price: number;
  qty: number;
  min_qty: number;
  location: string | null;
  active: number;
  created_at: string;
}

export interface ProductMovement {
  id: number;
  product_id: number;
  type: ProductMovementType;
  qty: number;
  reason: string | null;
  invoice_id: number | null;
  user_id: number | null;
  created_at: string;
  product_name?: string;
  user_name?: string | null;
  invoice_no?: string | null;
}

/** A line the POS screen can sell: a retail product or a spare part. */
export interface SellableItem {
  kind: 'product' | 'part';
  id: number;
  code: string;
  name: string;
  category: string | null;
  price: number;
  qty: number;
  min_qty: number;
}

export interface ProductSalesReport {
  from: string;
  to: string;
  totals: { invoices: number; revenue: number; units: number; discount: number; items: number };
  by_item: { kind: 'product' | 'part'; id: number; name: string; code: string; qty: number; revenue: number }[];
  by_day: { day: string; revenue: number; units: number }[];
  by_method: { method: PaymentMethod; total: number }[];
  low_stock: Product[];
}

export interface InvoiceItem {
  id: number;
  invoice_id: number;
  kind: 'labor' | 'part' | 'device' | 'other';
  description: string;
  qty: number;
  unit_price: number;
  total: number;
  ref_type?: 'part' | 'product' | null;
  ref_id?: number | null;
}

export interface Payment {
  id: number;
  invoice_id: number;
  amount: number;
  method: PaymentMethod;
  note: string | null;
  user_id: number | null;
  created_at: string;
  user_name?: string | null;
}

export interface Invoice {
  id: number;
  invoice_no: string;
  kind: InvoiceKind;
  order_id: number | null;
  used_device_id: number | null;
  customer_id: number;
  subtotal: number;
  discount: number;
  total: number;
  paid: number;
  status: InvoiceStatus;
  notes: string | null;
  created_by: number | null;
  created_at: string;
  customer_name?: string;
  customer_phone?: string;
  items?: InvoiceItem[];
  payments?: Payment[];
  order_no?: string | null;
}

export interface UsedDevice {
  id: number;
  tag: string;
  brand: string;
  model: string;
  imei: string | null;
  color: string | null;
  storage: string | null;
  grade: 'A' | 'B' | 'C' | 'D';
  condition_notes: string | null;
  battery_health: number | null;
  purchase_price: number;
  asking_price: number;
  status: UsedDeviceStatus;
  purchased_from: number | null;
  purchase_date: string;
  sold_date: string | null;
  sale_price: number | null;
  buyer_id: number | null;
  notes: string | null;
  created_at: string;
  buyer_name?: string | null;
  seller_name?: string | null;
  profit?: number | null;
  invoice_id?: number | null;
}

export interface Warranty {
  id: number;
  kind: WarrantyKind;
  order_id: number | null;
  used_device_id: number | null;
  customer_id: number;
  start_date: string;
  end_date: string;
  days: number;
  terms: string | null;
  status: WarrantyStatus;
  created_at: string;
  customer_name?: string;
  customer_phone?: string;
  order_no?: string | null;
  device_label?: string | null;
  claims_count?: number;
}

export interface WarrantyClaim {
  id: number;
  warranty_id: number;
  claim_date: string;
  description: string;
  resolution: string | null;
  status: 'open' | 'closed';
  cost: number;
  user_id: number | null;
  created_at: string;
  user_name?: string | null;
}

export interface CommissionSettlement {
  id: number;
  technician_id: number;
  period: string;
  amount: number;
  orders_count: number;
  paid_at: string | null;
  note: string | null;
  created_by: number | null;
  technician_name?: string;
}

export interface Settings {
  shop_name: string;
  shop_phone: string;
  shop_address: string;
  currency: string;
  backup_folder: string;
  backup_time: string;
  backup_keep_days: string;
  default_warranty_days: string;
  default_commission_type: string;
  default_commission_value: string;
  invoice_footer: string;
  [key: string]: string;
}

export interface DashboardSummary {
  orders_today: number;
  open_orders: number;
  ready_orders: number;
  delivered_today: number;
  revenue_today: number;
  revenue_month: number;
  unpaid_total: number;
  low_stock: number;
  used_in_stock: number;
  active_warranties: number;
  status_counts: { status: OrderStatus; count: number }[];
  recent_orders: RepairOrder[];
  low_stock_parts: Part[];
  low_stock_products: Product[];
  pos_today_count: number;
  pos_today_revenue: number;
  top_technicians: { id: number; name: string; orders: number; revenue: number }[];
  revenue_last_7: { day: string; total: number }[];
}

export interface ReportBundle {
  from: string;
  to: string;
  totals: {
    invoices: number;
    revenue: number;
    collected: number;
    parts_cost: number;
    used_cost: number;
    gross_profit: number;
    orders: number;
    delivered: number;
  };
  by_day: { day: string; revenue: number; orders: number }[];
  by_technician: { id: number; name: string; orders: number; revenue: number; commission: number }[];
  by_status: { status: OrderStatus; count: number }[];
  top_parts: { name: string; qty: number; revenue: number }[];
  by_method: { method: PaymentMethod; total: number }[];
  used_sales: { count: number; revenue: number; cost: number; profit: number };
}

export type Result<T> = { ok: true; data: T } | { ok: false; error: string };
