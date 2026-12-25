import fs from 'node:fs';
import path from 'node:path';
import { all, get, run, tx, getDb, hashPassword, verifyPassword, getSettings, saveSettings, nowISO, dbFilePath, getSetting, setSetting } from '../db';
import type { Customer, Settings, User } from '../../shared/types';

let currentUser: User | null = null;

export function me(): User | null {
  return currentUser;
}

export function login(username: string, password: string): User {
  const row = get<User & { password_hash: string }>('SELECT * FROM users WHERE lower(username) = lower(?)', [username.trim()]);
  if (!row) throw new Error('اسم المستخدم أو الباسورد غلط');
  if (!row.active) throw new Error('الحساب موقوف، كلم المدير');
  if (!verifyPassword(password, row.password_hash)) throw new Error('اسم المستخدم أو الباسورد غلط');
  const { password_hash, ...user } = row as any;
  currentUser = user as User;
  return currentUser;
}

export function logout() {
  currentUser = null;
  return true;
}

export function requireUser(): User {
  if (!currentUser) throw new Error('لازم تسجل دخول الأول');
  return currentUser;
}

export function requireRole(roles: string[]): User {
  const user = requireUser();
  if (!roles.includes(user.role)) throw new Error('مالكش صلاحية للعملية دي');
  return user;
}

/* ---------------- users ---------------- */

export function listUsers(): User[] {
  requireRole(['manager']);
  return all<User>('SELECT id, username, full_name, role, phone, active, created_at FROM users ORDER BY role, full_name');
}

export function createUser(input: { username: string; full_name: string; role: string; password: string; phone?: string }): User {
  requireRole(['manager']);
  const username = String(input.username || '').trim();
  const fullName = String(input.full_name || '').trim();
  if (!username || !fullName) throw new Error('اسم المستخدم والاسم الكامل مطلوبين');
  if (!input.password || input.password.length < 6) throw new Error('الباسورد لازم 6 حروف على الأقل');
  if (!['manager', 'cashier', 'technician'].includes(input.role)) throw new Error('الدور غير صحيح');
  if (get('SELECT id FROM users WHERE lower(username) = lower(?)', [username])) throw new Error('اسم المستخدم موجود بالفعل');
  run('INSERT INTO users (username, full_name, role, password_hash, phone, active, created_at) VALUES (?,?,?,?,?,1,?)', [
    username, fullName, input.role, hashPassword(input.password), input.phone || null, nowISO(),
  ]);
  return get<User>('SELECT id, username, full_name, role, phone, active, created_at FROM users ORDER BY id DESC LIMIT 1')!;
}

export function updateUser(id: number, patch: { full_name?: string; role?: string; phone?: string; active?: boolean }): User {
  requireRole(['manager']);
  const user = get<User>('SELECT * FROM users WHERE id = ?', [id]);
  if (!user) throw new Error('المستخدم غير موجود');
  run('UPDATE users SET full_name = ?, role = ?, phone = ?, active = ? WHERE id = ?', [
    patch.full_name ?? user.full_name,
    patch.role ?? user.role,
    patch.phone ?? user.phone,
    patch.active === undefined ? user.active : patch.active ? 1 : 0,
    id,
  ]);
  return get<User>('SELECT id, username, full_name, role, phone, active, created_at FROM users WHERE id = ?', [id])!;
}

export function setUserPassword(id: number, password: string) {
  requireRole(['manager']);
  if (!password || password.length < 6) throw new Error('الباسورد لازم 6 حروف على الأقل');
  run('UPDATE users SET password_hash = ? WHERE id = ?', [hashPassword(password), id]);
  return true;
}

export function changeMyPassword(oldPassword: string, newPassword: string) {
  const user = requireUser();
  const row = get<{ password_hash: string }>('SELECT password_hash FROM users WHERE id = ?', [user.id])!;
  if (!verifyPassword(oldPassword, row.password_hash)) throw new Error('الباسورد القديم غلط');
  if (!newPassword || newPassword.length < 6) throw new Error('الباسورد الجديد لازم 6 حروف على الأقل');
  run('UPDATE users SET password_hash = ? WHERE id = ?', [hashPassword(newPassword), user.id]);
  return true;
}

export function technicians(): { id: number; full_name: string }[] {
  requireUser();
  return all('SELECT id, full_name FROM users WHERE role = ? AND active = 1 ORDER BY full_name', ['technician']);
}

/* ---------------- customers ---------------- */

const CUSTOMER_SELECT = `
  SELECT c.*,
    (SELECT COUNT(*) FROM repair_orders o WHERE o.customer_id = c.id) AS orders_count,
    (SELECT COUNT(*) FROM devices d WHERE d.customer_id = c.id) AS devices_count,
    (SELECT COALESCE(SUM(i.paid), 0) FROM invoices i WHERE i.customer_id = c.id) AS total_spent
  FROM customers c
`;

export function listCustomers(search = ''): Customer[] {
  requireUser();
  const q = `%${search.trim()}%`;
  if (!search.trim()) return all<Customer>(`${CUSTOMER_SELECT} ORDER BY c.id DESC LIMIT 500`);
  return all<Customer>(`${CUSTOMER_SELECT} WHERE c.name LIKE ? OR c.phone LIKE ? ORDER BY c.id DESC LIMIT 500`, [q, q]);
}

export function getCustomer(id: number) {
  requireUser();
  const customer = get<Customer>(`${CUSTOMER_SELECT} WHERE c.id = ?`, [id]);
  if (!customer) throw new Error('العميل غير موجود');
  const devices = all('SELECT * FROM devices WHERE customer_id = ? ORDER BY id DESC', [id]);
  const orders = all(
    `SELECT o.*, d.brand, d.model FROM repair_orders o JOIN devices d ON d.id = o.device_id
     WHERE o.customer_id = ? ORDER BY o.id DESC LIMIT 50`, [id]
  );
  const invoices = all('SELECT * FROM invoices WHERE customer_id = ? ORDER BY id DESC LIMIT 50', [id]);
  const usedDevices = all('SELECT * FROM used_devices WHERE purchased_from = ? OR buyer_id = ? ORDER BY id DESC', [id, id]);
  return { customer, devices, orders, invoices, usedDevices };
}

export function saveCustomer(input: Partial<Customer> & { name: string; phone: string }): Customer {
  requireRole(['manager', 'cashier']);
  const name = String(input.name || '').trim();
  const phone = String(input.phone || '').trim();
  if (!name) throw new Error('اسم العميل مطلوب');
  if (!phone) throw new Error('رقم الموبايل مطلوب');
  if (input.id) {
    run('UPDATE customers SET name = ?, phone = ?, alt_phone = ?, address = ?, notes = ? WHERE id = ?', [
      name, phone, input.alt_phone || null, input.address || null, input.notes || null, input.id,
    ]);
    return get<Customer>('SELECT * FROM customers WHERE id = ?', [input.id])!;
  }
  const existing = get<Customer>('SELECT * FROM customers WHERE phone = ?', [phone]);
  if (existing) throw new Error('فيه عميل مسجل بنفس الرقم: ' + existing.name);
  run('INSERT INTO customers (name, phone, alt_phone, address, notes, created_at) VALUES (?,?,?,?,?,?)', [
    name, phone, input.alt_phone || null, input.address || null, input.notes || null, nowISO(),
  ]);
  return get<Customer>('SELECT * FROM customers ORDER BY id DESC LIMIT 1')!;
}

export function deleteCustomer(id: number) {
  requireRole(['manager']);
  const used = get<{ c: number }>('SELECT COUNT(*) AS c FROM repair_orders WHERE customer_id = ?', [id])!.c;
  if (used > 0) throw new Error('مينفعش تحذف عميل عنده أوامر صيانة');
  run('DELETE FROM devices WHERE customer_id = ?', [id]);
  run('DELETE FROM customers WHERE id = ?', [id]);
  return true;
}

/* ---------------- settings + backup ---------------- */

export function settingsGet(): Settings {
  requireUser();
  return getSettings();
}

export function settingsSave(patch: Record<string, string>): Settings {
  requireRole(['manager']);
  return saveSettings(patch);
}

function stamp(d = new Date()) {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}-${p(d.getMinutes())}`;
}

export function backupNow(folder?: string) {
  requireUser();
  const dest = folder || getSetting('backup_folder', '');
  if (!dest) throw new Error('اختار فولدر النسخ الاحتياطي من الإعدادات الأول');
  fs.mkdirSync(dest, { recursive: true });
  const dbFile = dbFilePath();
  getDb().exec('PRAGMA wal_checkpoint(TRUNCATE)');
  const target = path.join(dest, `phoneshop-${stamp()}.db`);
  fs.copyFileSync(dbFile, target);
  setSetting('backup_last_run', new Date().toISOString());
  pruneBackups(dest);
  return { file: target, size: fs.statSync(target).size };
}

export function pruneBackups(folder: string) {
  const keepDays = Number(getSetting('backup_keep_days', '30')) || 30;
  const cutoff = Date.now() - keepDays * 24 * 60 * 60 * 1000;
  try {
    for (const f of fs.readdirSync(folder)) {
      if (!/^phoneshop-.*\.db$/.test(f)) continue;
      const full = path.join(folder, f);
      if (fs.statSync(full).mtimeMs < cutoff) fs.unlinkSync(full);
    }
  } catch {
    /* ignore */
  }
}

export function listBackups(): { name: string; size: number; mtime: string }[] {
  requireRole(['manager']);
  const folder = getSetting('backup_folder', '');
  if (!folder || !fs.existsSync(folder)) return [];
  return fs
    .readdirSync(folder)
    .filter((f) => /^phoneshop-.*\.db$/.test(f))
    .map((f) => {
      const st = fs.statSync(path.join(folder, f));
      return { name: f, size: st.size, mtime: new Date(st.mtimeMs).toISOString() };
    })
    .sort((a, b) => b.mtime.localeCompare(a.mtime));
}

let lastAutoBackupDay = '';
export function maybeRunScheduledBackup() {
  const folder = getSetting('backup_folder', '');
  if (!folder) return;
  const time = getSetting('backup_time', '23:30');
  const d = new Date();
  const hhmm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  const today = `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
  if (lastAutoBackupDay === today) return;
  if (hhmm >= time) {
    try {
      getDb().exec('PRAGMA wal_checkpoint(TRUNCATE)');
      fs.mkdirSync(folder, { recursive: true });
      fs.copyFileSync(dbFilePath(), path.join(folder, `phoneshop-${stamp(d)}.db`));
      setSetting('backup_last_run', d.toISOString());
      lastAutoBackupDay = today;
      pruneBackups(folder);
    } catch {
      /* keep quiet, retry next tick */
    }
  }
}
