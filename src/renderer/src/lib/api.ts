import type { ShopApi } from '../../../preload/index';
import type { OrderStatus, Role } from '../../../shared/types';

declare global {
  interface Window {
    shop: ShopApi;
  }
}

export const api = window.shop;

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

export const ROLE_LABELS: Record<Role, string> = {
  manager: 'مدير',
  cashier: 'كاشير',
  technician: 'فني',
};

export const PAYMENT_LABELS: Record<string, string> = {
  cash: 'كاش',
  visa: 'فيزا',
  wallet: 'محفظة',
  instapay: 'إنستاباي',
};

export const INVOICE_STATUS_LABELS: Record<string, string> = {
  paid: 'مدفوعة',
  partial: 'مدفوعة جزئياً',
  unpaid: 'غير مدفوعة',
  void: 'ملغية',
};

export function money(n: number | null | undefined, currency = 'ج.م'): string {
  const v = Number(n ?? 0);
  return `${v.toLocaleString('en-US', { maximumFractionDigits: 2 })} ${currency}`;
}

export function num(n: number | null | undefined): string {
  return Number(n ?? 0).toLocaleString('en-US');
}

export function dateOnly(iso: string | null | undefined): string {
  if (!iso) return '—';
  const s = String(iso);
  const d = s.slice(0, 10);
  const [y, m, day] = d.split('-');
  if (!y || !m || !day) return s;
  return `${day}/${m}/${y}`;
}

export function dateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()} - ${p(d.getHours())}:${p(d.getMinutes())}`;
}

export function todayStr(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function monthStr(): string {
  return todayStr().slice(0, 7);
}

export function daysLeft(endDate: string): number {
  const end = new Date(endDate + 'T23:59:59').getTime();
  return Math.ceil((end - Date.now()) / 86400000);
}
