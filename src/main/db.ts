import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { SCHEMA } from './schema';
import type { Settings } from '../shared/types';

type Row = Record<string, any>;

let handle: any = null;
let filePath = '';
let driver = '';

function openDatabase(file: string) {
  // Prefer Node's built-in SQLite (no native module, no build toolchain needed).
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const sqlite = require('node:sqlite');
    if (sqlite && sqlite.DatabaseSync) {
      driver = 'node:sqlite';
      return new sqlite.DatabaseSync(file);
    }
  } catch {
    /* fall through to better-sqlite3 */
  }
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const Database = require('better-sqlite3');
  driver = 'better-sqlite3';
  return new Database(file);
}

export function initDatabase(file: string) {
  if (handle) return handle;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  filePath = file;
  handle = openDatabase(file);
  handle.exec('PRAGMA journal_mode = WAL;');
  handle.exec('PRAGMA foreign_keys = ON;');
  handle.exec('PRAGMA busy_timeout = 5000;');
  handle.exec(SCHEMA);
  migrate();
  return handle;
}

/* ---------- migrations for databases created by older versions ---------- */

function columns(table: string): { name: string; notnull: number }[] {
  return all<{ name: string; notnull: number }>(`PRAGMA table_info(${table})`);
}

function hasColumn(table: string, col: string): boolean {
  return columns(table).some((c) => c.name === col);
}

function migrate() {
  // purchase order lines can now hold a product (accessory) as well as a spare part
  if (!hasColumn('purchase_items', 'product_id')) {
    run('ALTER TABLE purchase_items ADD COLUMN product_id INTEGER REFERENCES products(id)');
  }
  if (!hasColumn('purchase_items', 'kind')) {
    run("ALTER TABLE purchase_items ADD COLUMN kind TEXT NOT NULL DEFAULT 'part'");
  }
  const partCol = columns('purchase_items').find((c) => c.name === 'part_id');
  if (partCol && Number(partCol.notnull) === 1) {
    // older databases declared part_id NOT NULL; rebuild so a line can be a product instead
    run(`CREATE TABLE purchase_items_new (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      po_id INTEGER NOT NULL REFERENCES purchase_orders(id),
      kind TEXT NOT NULL DEFAULT 'part',
      part_id INTEGER REFERENCES parts(id),
      product_id INTEGER REFERENCES products(id),
      qty INTEGER NOT NULL,
      received_qty INTEGER NOT NULL DEFAULT 0,
      unit_cost REAL NOT NULL,
      total REAL NOT NULL
    )`);
    run(`INSERT INTO purchase_items_new (id, po_id, kind, part_id, product_id, qty, received_qty, unit_cost, total)
         SELECT id, po_id, 'part', part_id, NULL, qty, received_qty, unit_cost, total FROM purchase_items`);
    run('DROP TABLE purchase_items');
    run('ALTER TABLE purchase_items_new RENAME TO purchase_items');
  }

  // invoice lines remember which product / part they came from (for the sales reports)
  if (!hasColumn('invoice_items', 'ref_type')) run('ALTER TABLE invoice_items ADD COLUMN ref_type TEXT');
  if (!hasColumn('invoice_items', 'ref_id')) run('ALTER TABLE invoice_items ADD COLUMN ref_id INTEGER');
}

export function dbFilePath() {
  return filePath;
}

export function dbDriver() {
  return driver;
}

export function getDb() {
  if (!handle) throw new Error('Database is not initialised');
  return handle;
}

export function all<T = Row>(sql: string, params: any[] = []): T[] {
  return getDb().prepare(sql).all(...params) as T[];
}

export function get<T = Row>(sql: string, params: any[] = []): T | undefined {
  return getDb().prepare(sql).get(...params) as T | undefined;
}

export function run(sql: string, params: any[] = []) {
  const res = getDb().prepare(sql).run(...params);
  return {
    changes: Number(res.changes ?? 0),
    lastInsertRowid: Number(res.lastInsertRowid ?? 0),
  };
}

export function tx<T>(fn: () => T): T {
  const d = getDb();
  d.exec('BEGIN');
  try {
    const out = fn();
    d.exec('COMMIT');
    return out;
  } catch (err) {
    try {
      d.exec('ROLLBACK');
    } catch {
      /* ignore */
    }
    throw err;
  }
}

/* ---------- settings ---------- */

const DEFAULT_SETTINGS: Settings = {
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

export function getSettings(): Settings {
  const rows = all<{ key: string; value: string }>('SELECT key, value FROM settings');
  const out: Settings = { ...DEFAULT_SETTINGS };
  for (const r of rows) out[r.key] = r.value;
  return out;
}

export function getSetting(key: string, fallback = ''): string {
  const row = get<{ value: string }>('SELECT value FROM settings WHERE key = ?', [key]);
  if (row) return row.value;
  return (DEFAULT_SETTINGS as any)[key] ?? fallback;
}

export function setSetting(key: string, value: string) {
  run(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    [key, String(value ?? '')]
  );
}

export function saveSettings(patch: Record<string, string>) {
  tx(() => {
    for (const [k, v] of Object.entries(patch)) setSetting(k, String(v ?? ''));
  });
  return getSettings();
}

/* ---------- counters ---------- */

export function nextSequence(key: string): number {
  const row = get<{ value: number }>('SELECT value FROM counters WHERE key = ?', [key]);
  const next = (row?.value ?? 0) + 1;
  run(
    'INSERT INTO counters (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    [key, next]
  );
  return next;
}

export function nextNumber(prefix: string, width = 4) {
  const now = new Date();
  const ym = `${String(now.getFullYear()).slice(2)}${String(now.getMonth() + 1).padStart(2, '0')}`;
  const key = `${prefix}-${ym}`;
  const n = nextSequence(key);
  return `${prefix}-${ym}-${String(n).padStart(width, '0')}`;
}

/* ---------- passwords ---------- */

export function hashPassword(plain: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(plain, salt, 64).toString('hex');
  return `scrypt$${salt}$${hash}`;
}

export function verifyPassword(plain: string, stored: string): boolean {
  try {
    const [scheme, salt, hash] = String(stored).split('$');
    if (scheme !== 'scrypt' || !salt || !hash) return false;
    const candidate = crypto.scryptSync(plain, salt, 64);
    const expected = Buffer.from(hash, 'hex');
    if (candidate.length !== expected.length) return false;
    return crypto.timingSafeEqual(candidate, expected);
  } catch {
    return false;
  }
}

/* ---------- misc helpers ---------- */

export function nowISO(): string {
  return new Date().toISOString();
}

export function todayISO(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function addDaysISO(base: string, days: number): string {
  const d = new Date(base + 'T00:00:00');
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function round2(n: number): number {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}

export function toNumber(v: any, fallback = 0): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}
