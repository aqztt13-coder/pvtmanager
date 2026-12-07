import fs from 'node:fs';
import path from 'node:path';
import type { SqliteDb } from '../db/connection.ts';
import type { DataPaths } from '../paths.ts';
import {
  normalizeBoundedInteger,
  resolveConfinedPath,
  validateLabAttachmentUpload,
  validateNonEmptyText,
} from '../security.ts';
import {
  AppServiceError,
  type HazardClass,
  type InventoryItemRecord,
  type InventoryTransactionRecord,
  type InventoryTransactionType,
  type PaginatedResult,
} from '../types.ts';
import { recordAuditLog } from './auditService.ts';
import { computeDocExpiryState } from './employeeFilesService.ts';
import { assertPermission } from './rbacService.ts';

const VALID_HAZARDS: HazardClass[] = [
  'flammable',
  'toxic',
  'high_pressure',
  'corrosive',
];
const VALID_TX_TYPES: InventoryTransactionType[] = [
  'stock_in',
  'stock_out',
  'return',
];

function validateItemCode(raw: string): string {
  const cleaned = raw.trim().toUpperCase();
  if (!/^[A-Z0-9._-]{2,40}$/.test(cleaned)) {
    throw new AppServiceError(
      'رمز الصنف المخزني يجب أن يتكون من 2 إلى 40 حرفاً إنجليزياً أو أرقاماً أو (. _ -).',
      400,
      'INVALID_ITEM_CODE'
    );
  }
  return cleaned;
}

function validateOptionalDate(raw: string | null | undefined, labelAr: string): string {
  const clean = (raw ?? '').trim();
  if (clean === '') return '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(clean)) {
    throw new AppServiceError(`صيغة (${labelAr}) غير صالحة (YYYY-MM-DD).`, 400, 'INVALID_DATE');
  }
  return clean;
}

function validateNullableDate(
  raw: string | null | undefined,
  labelAr: string
): string | null {
  const clean = (raw ?? '').trim();
  if (clean === '') return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(clean)) {
    throw new AppServiceError(`صيغة (${labelAr}) غير صالحة (YYYY-MM-DD).`, 400, 'INVALID_DATE');
  }
  return clean;
}

interface RawInventoryRow {
  id: number;
  item_code: string;
  name: string;
  category_code: string;
  category_label: string;
  current_quantity: number;
  unit_of_measure: string;
  min_stock_threshold: number;
  storage_location: string;
  receipt_date: string;
  expiry_date: string | null;
  supplier: string;
  is_chemical: number;
  hazard_classifications_json: string;
  sds_original_filename: string;
  sds_stored_filename: string;
  sds_mime_type: string;
  sds_size_bytes: number;
  notes: string;
  created_by: number | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

function parseHazards(raw: string): HazardClass[] {
  try {
    const arr = JSON.parse(raw);
    if (!Array.isArray(arr)) return [];
    return arr.filter((h): h is HazardClass => VALID_HAZARDS.includes(h));
  } catch {
    return [];
  }
}

function enrichInventoryItem(row: RawInventoryRow): InventoryItemRecord {
  const exp = computeDocExpiryState(row.expiry_date);
  return {
    id: row.id,
    item_code: row.item_code,
    name: row.name,
    category_code: row.category_code,
    category_label: row.category_label,
    current_quantity: row.current_quantity,
    unit_of_measure: row.unit_of_measure,
    min_stock_threshold: row.min_stock_threshold,
    storage_location: row.storage_location,
    receipt_date: row.receipt_date,
    expiry_date: row.expiry_date,
    supplier: row.supplier,
    is_chemical: row.is_chemical,
    hazard_classifications: parseHazards(row.hazard_classifications_json),
    sds_original_filename: row.sds_original_filename,
    sds_stored_filename: row.sds_stored_filename,
    sds_mime_type: row.sds_mime_type,
    sds_size_bytes: row.sds_size_bytes,
    low_stock_alert: row.current_quantity <= row.min_stock_threshold,
    expiry_alert_state: exp.expiry_state,
    days_until_expiry: exp.days_until_expiry,
    notes: row.notes,
    created_by: row.created_by,
    created_at: row.created_at,
    updated_at: row.updated_at,
    deleted_at: row.deleted_at,
  };
}

export interface InventoryQueryParams {
  search?: string;
  categoryCode?: string;
  chemicalOnly?: boolean;
  alertsOnly?: boolean;
  page?: number;
  pageSize?: number;
}

export function listInventoryItems(
  db: SqliteDb,
  token: string | undefined,
  params: InventoryQueryParams = {}
): PaginatedResult<InventoryItemRecord> {
  assertPermission(db, token, 'inventory.view');

  const page = normalizeBoundedInteger(params.page, 1, 1, 1000000);
  const pageSize = normalizeBoundedInteger(params.pageSize, 25, 5, 200);
  const offset = (page - 1) * pageSize;

  const where: string[] = ['deleted_at IS NULL'];
  const bind: Array<string | number> = [];

  if (params.categoryCode && params.categoryCode.trim() !== '') {
    where.push('category_code = ?');
    bind.push(params.categoryCode.trim());
  }
  if (params.chemicalOnly) {
    where.push('is_chemical = 1');
  }
  if (params.search && params.search.trim() !== '') {
    const p = `%${params.search.trim()}%`;
    where.push(`(name LIKE ? OR item_code LIKE ? OR supplier LIKE ? OR storage_location LIKE ?)`);
    bind.push(p, p, p, p);
  }

  const rows = db
    .prepare(
      `SELECT * FROM inventory_items WHERE ${where.join(' AND ')} ORDER BY name ASC, id DESC`
    )
    .all(...bind) as RawInventoryRow[];

  let enriched = rows.map(enrichInventoryItem);
  if (params.alertsOnly) {
    enriched = enriched.filter(
      (i) =>
        i.low_stock_alert ||
        i.expiry_alert_state === 'expired' ||
        i.expiry_alert_state === 'expiring_soon'
    );
  }

  const total = enriched.length;
  const items = enriched.slice(offset, offset + pageSize);
  return { items, total, page, pageSize };
}

export function getInventoryItemDetail(
  db: SqliteDb,
  token: string | undefined,
  itemId: number
): {
  item: InventoryItemRecord;
  transactions: InventoryTransactionRecord[];
} {
  assertPermission(db, token, 'inventory.view');

  const row = db
    .prepare(`SELECT * FROM inventory_items WHERE id = ? AND deleted_at IS NULL`)
    .get(itemId) as RawInventoryRow | undefined;
  if (!row) {
    throw new AppServiceError('الصنف المخزني المطلوب غير موجود.', 404, 'ITEM_NOT_FOUND');
  }

  const transactions = db
    .prepare(
      `SELECT * FROM inventory_transactions WHERE item_id = ? ORDER BY transaction_date DESC, id DESC LIMIT 200`
    )
    .all(itemId) as InventoryTransactionRecord[];

  return { item: enrichInventoryItem(row), transactions };
}

export function listRecentInventoryTransactions(
  db: SqliteDb,
  token: string | undefined
): InventoryTransactionRecord[] {
  assertPermission(db, token, 'inventory.view');
  return db
    .prepare(
      `
      SELECT t.*, i.item_code, i.name AS item_name
      FROM inventory_transactions t
      JOIN inventory_items i ON i.id = t.item_id
      WHERE i.deleted_at IS NULL
      ORDER BY t.id DESC
      LIMIT 150
    `
    )
    .all() as InventoryTransactionRecord[];
}

export function createInventoryItem(
  db: SqliteDb,
  token: string | undefined,
  input: {
    item_code: string;
    name: string;
    category_code: string;
    current_quantity?: number;
    unit_of_measure?: string;
    min_stock_threshold?: number;
    storage_location?: string;
    receipt_date?: string;
    expiry_date?: string | null;
    supplier?: string;
    is_chemical?: boolean;
    hazard_classifications?: HazardClass[];
    notes?: string;
  }
): InventoryItemRecord {
  const ctx = assertPermission(db, token, 'inventory.create');

  const itemCode = validateItemCode(input.item_code ?? '');
  const name = validateNonEmptyText(input.name, 'اسم الصنف المخزني', 2, 160);
  const categoryCode = (input.category_code ?? '').trim();
  const catRow = db
    .prepare(
      `SELECT code, label_ar FROM lookup_values WHERE category = 'inventory_categories' AND code = ? AND deleted_at IS NULL`
    )
    .get(categoryCode) as { code: string; label_ar: string } | undefined;
  const categoryLabel = catRow ? catRow.label_ar : categoryCode || 'عام';

  const qty = Math.max(0, Number(input.current_quantity ?? 0) || 0);
  const minThreshold = Math.max(0, Number(input.min_stock_threshold ?? 0) || 0);
  const receiptDate = validateOptionalDate(input.receipt_date, 'تاريخ الاستلام');
  const expiryDate = validateNullableDate(input.expiry_date, 'تاريخ الصلاحية');

  const isChemical = input.is_chemical ? 1 : 0;
  const hazards = isChemical
    ? Array.from(
        new Set(
          (input.hazard_classifications ?? []).filter((h): h is HazardClass =>
            VALID_HAZARDS.includes(h)
          )
        )
      )
    : [];

  const dup = db
    .prepare(`SELECT id FROM inventory_items WHERE item_code = ? COLLATE NOCASE`)
    .get(itemCode) as { id: number } | undefined;
  if (dup) {
    throw new AppServiceError(
      'يوجد صنف مسجل بنفس الرمز المخزني (أو في سلة المحذوفات).',
      409,
      'DUPLICATE_ITEM_CODE'
    );
  }

  const now = new Date().toISOString();
  const insertedId = db.transaction(() => {
    const res = db
      .prepare(
        `
        INSERT INTO inventory_items (
          item_code, name, category_code, category_label, current_quantity,
          unit_of_measure, min_stock_threshold, storage_location, receipt_date,
          expiry_date, supplier, is_chemical, hazard_classifications_json,
          notes, created_by, created_at, updated_at, deleted_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)
      `
      )
      .run(
        itemCode,
        name,
        categoryCode,
        categoryLabel,
        qty,
        (input.unit_of_measure ?? 'وحدة').trim().slice(0, 40),
        minThreshold,
        (input.storage_location ?? '').trim().slice(0, 140),
        receiptDate,
        expiryDate,
        (input.supplier ?? '').trim().slice(0, 140),
        isChemical,
        JSON.stringify(hazards),
        (input.notes ?? '').trim().slice(0, 1000),
        ctx.user.id,
        now,
        now
      );

    const id = Number(res.lastInsertRowid);
    if (qty > 0) {
      db.prepare(
        `
        INSERT INTO inventory_transactions (
          item_id, transaction_type, quantity, balance_before, balance_after,
          transaction_date, performed_by_name, reference_no, notes, recorded_by, created_at
        ) VALUES (?, 'stock_in', ?, 0, ?, ?, ?, 'INIT', 'رصيد افتتاحي عند التسجيل', ?, ?)
      `
      ).run(
        id,
        qty,
        qty,
        receiptDate || now.slice(0, 10),
        ctx.user.full_name,
        ctx.user.id,
        now
      );
    }

    recordAuditLog(db, {
      userId: ctx.user.id,
      usernameSnapshot: ctx.user.username,
      action: 'INVENTORY_ITEM_CREATED',
      targetType: 'inventory_item',
      targetId: String(id),
      details: { item_code: itemCode, name, current_quantity: qty, is_chemical: isChemical === 1 },
    });
    return id;
  })();

  const created = db
    .prepare(`SELECT * FROM inventory_items WHERE id = ?`)
    .get(insertedId) as RawInventoryRow;
  return enrichInventoryItem(created);
}

export function updateInventoryItem(
  db: SqliteDb,
  token: string | undefined,
  itemId: number,
  input: {
    item_code: string;
    name: string;
    category_code: string;
    unit_of_measure?: string;
    min_stock_threshold?: number;
    storage_location?: string;
    receipt_date?: string;
    expiry_date?: string | null;
    supplier?: string;
    is_chemical?: boolean;
    hazard_classifications?: HazardClass[];
    notes?: string;
  }
): InventoryItemRecord {
  const ctx = assertPermission(db, token, 'inventory.update');
  const existing = db
    .prepare(`SELECT * FROM inventory_items WHERE id = ? AND deleted_at IS NULL`)
    .get(itemId) as RawInventoryRow | undefined;
  if (!existing) {
    throw new AppServiceError('الصنف المخزني المطلوب غير موجود.', 404, 'ITEM_NOT_FOUND');
  }

  const itemCode = validateItemCode(input.item_code ?? '');
  const name = validateNonEmptyText(input.name, 'اسم الصنف المخزني', 2, 160);
  const categoryCode = (input.category_code ?? '').trim();
  const catRow = db
    .prepare(
      `SELECT code, label_ar FROM lookup_values WHERE category = 'inventory_categories' AND code = ? AND deleted_at IS NULL`
    )
    .get(categoryCode) as { code: string; label_ar: string } | undefined;
  const categoryLabel = catRow ? catRow.label_ar : categoryCode || existing.category_label;

  const dup = db
    .prepare(`SELECT id FROM inventory_items WHERE item_code = ? COLLATE NOCASE AND id != ?`)
    .get(itemCode, itemId) as { id: number } | undefined;
  if (dup) {
    throw new AppServiceError('يوجد صنف آخر مسجل بنفس الرمز المخزني.', 409, 'DUPLICATE_ITEM_CODE');
  }

  const minThreshold = Math.max(0, Number(input.min_stock_threshold ?? 0) || 0);
  const receiptDate = validateOptionalDate(input.receipt_date, 'تاريخ الاستلام');
  const expiryDate = validateNullableDate(input.expiry_date, 'تاريخ الصلاحية');
  const isChemical = input.is_chemical ? 1 : 0;
  const hazards = isChemical
    ? Array.from(
        new Set(
          (input.hazard_classifications ?? []).filter((h): h is HazardClass =>
            VALID_HAZARDS.includes(h)
          )
        )
      )
    : [];
  const now = new Date().toISOString();

  db.transaction(() => {
    db.prepare(
      `
      UPDATE inventory_items
      SET item_code = ?, name = ?, category_code = ?, category_label = ?,
          unit_of_measure = ?, min_stock_threshold = ?, storage_location = ?,
          receipt_date = ?, expiry_date = ?, supplier = ?, is_chemical = ?,
          hazard_classifications_json = ?, notes = ?, updated_at = ?
      WHERE id = ?
    `
    ).run(
      itemCode,
      name,
      categoryCode,
      categoryLabel,
      (input.unit_of_measure ?? existing.unit_of_measure).trim().slice(0, 40),
      minThreshold,
      (input.storage_location ?? '').trim().slice(0, 140),
      receiptDate,
      expiryDate,
      (input.supplier ?? '').trim().slice(0, 140),
      isChemical,
      JSON.stringify(hazards),
      (input.notes ?? '').trim().slice(0, 1000),
      now,
      itemId
    );

    recordAuditLog(db, {
      userId: ctx.user.id,
      usernameSnapshot: ctx.user.username,
      action: 'INVENTORY_ITEM_UPDATED',
      targetType: 'inventory_item',
      targetId: String(itemId),
      details: { item_code: itemCode, name, is_chemical: isChemical === 1 },
    });
  })();

  const updated = db
    .prepare(`SELECT * FROM inventory_items WHERE id = ?`)
    .get(itemId) as RawInventoryRow;
  return enrichInventoryItem(updated);
}

export function softDeleteInventoryItem(
  db: SqliteDb,
  token: string | undefined,
  itemId: number
): void {
  const ctx = assertPermission(db, token, 'inventory.delete');
  const existing = db
    .prepare(`SELECT id, item_code, name FROM inventory_items WHERE id = ? AND deleted_at IS NULL`)
    .get(itemId) as { id: number; item_code: string; name: string } | undefined;
  if (!existing) {
    throw new AppServiceError('الصنف المخزني المطلوب غير موجود.', 404, 'ITEM_NOT_FOUND');
  }

  const now = new Date().toISOString();
  db.transaction(() => {
    db.prepare(`UPDATE inventory_items SET deleted_at = ?, updated_at = ? WHERE id = ?`).run(
      now,
      now,
      itemId
    );
    recordAuditLog(db, {
      userId: ctx.user.id,
      usernameSnapshot: ctx.user.username,
      action: 'INVENTORY_ITEM_SOFT_DELETED',
      targetType: 'inventory_item',
      targetId: String(itemId),
      details: { item_code: existing.item_code, name: existing.name },
    });
  })();
}

// --- Inventory Stock Transactions ---

export function recordInventoryTransaction(
  db: SqliteDb,
  token: string | undefined,
  itemId: number,
  input: {
    transaction_type: InventoryTransactionType;
    quantity: number;
    transaction_date?: string;
    performed_by_name?: string;
    reference_no?: string;
    notes?: string;
  }
): { item: InventoryItemRecord; transaction: InventoryTransactionRecord } {
  const ctx = assertPermission(db, token, 'inventory.transactions');

  if (!VALID_TX_TYPES.includes(input.transaction_type)) {
    throw new AppServiceError('نوع الحركة المخزنية غير صالح.', 400, 'INVALID_TX_TYPE');
  }
  const qty = Number(input.quantity);
  if (!Number.isFinite(qty) || qty <= 0) {
    throw new AppServiceError('الكمية يجب أن تكون أكبر من صفر.', 400, 'INVALID_QUANTITY');
  }

  const txDate =
    validateOptionalDate(input.transaction_date, 'تاريخ الحركة') ||
    new Date().toISOString().slice(0, 10);

  const now = new Date().toISOString();
  const txId = db.transaction(() => {
    const item = db
      .prepare(`SELECT * FROM inventory_items WHERE id = ? AND deleted_at IS NULL`)
      .get(itemId) as RawInventoryRow | undefined;
    if (!item) {
      throw new AppServiceError('الصنف المخزني المطلوب غير موجود.', 404, 'ITEM_NOT_FOUND');
    }

    const before = item.current_quantity;
    let after = before;
    if (input.transaction_type === 'stock_out') {
      if (qty > before) {
        throw new AppServiceError(
          `الكمية المتوفرة غير كافية للصرف (المتوفر: ${before} ${item.unit_of_measure}).`,
          400,
          'INSUFFICIENT_STOCK'
        );
      }
      after = Number((before - qty).toFixed(4));
    } else {
      after = Number((before + qty).toFixed(4));
    }

    const res = db
      .prepare(
        `
        INSERT INTO inventory_transactions (
          item_id, transaction_type, quantity, balance_before, balance_after,
          transaction_date, performed_by_name, reference_no, notes, recorded_by, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `
      )
      .run(
        itemId,
        input.transaction_type,
        qty,
        before,
        after,
        txDate,
        (input.performed_by_name ?? ctx.user.full_name).trim().slice(0, 120),
        (input.reference_no ?? '').trim().slice(0, 80),
        (input.notes ?? '').trim().slice(0, 600),
        ctx.user.id,
        now
      );

    db.prepare(`UPDATE inventory_items SET current_quantity = ?, updated_at = ? WHERE id = ?`).run(
      after,
      now,
      itemId
    );

    const id = Number(res.lastInsertRowid);
    recordAuditLog(db, {
      userId: ctx.user.id,
      usernameSnapshot: ctx.user.username,
      action: 'INVENTORY_TX_RECORDED',
      targetType: 'inventory_item',
      targetId: String(itemId),
      details: {
        item_code: item.item_code,
        transaction_type: input.transaction_type,
        quantity: qty,
        balance_before: before,
        balance_after: after,
      },
    });
    return id;
  })();

  const updatedRow = db
    .prepare(`SELECT * FROM inventory_items WHERE id = ?`)
    .get(itemId) as RawInventoryRow;
  const transaction = db
    .prepare(`SELECT * FROM inventory_transactions WHERE id = ?`)
    .get(txId) as InventoryTransactionRecord;

  return { item: enrichInventoryItem(updatedRow), transaction };
}

// --- Chemical SDS / MSDS Upload & Read ---

export function uploadInventorySds(
  db: SqliteDb,
  paths: DataPaths,
  token: string | undefined,
  itemId: number,
  input: {
    filename: string;
    mimeType: string;
    base64Data: string;
  }
): InventoryItemRecord {
  const ctx = assertPermission(db, token, 'inventory.update');
  const existing = db
    .prepare(`SELECT * FROM inventory_items WHERE id = ? AND deleted_at IS NULL`)
    .get(itemId) as RawInventoryRow | undefined;
  if (!existing) {
    throw new AppServiceError('الصنف المخزني المطلوب غير موجود.', 404, 'ITEM_NOT_FOUND');
  }

  const validated = validateLabAttachmentUpload(
    input.filename,
    input.mimeType,
    input.base64Data
  );
  const safeStoredName = `sds-${itemId}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}${validated.extension}`;
  const targetPath = resolveConfinedPath(paths.inventorySdsDir, safeStoredName);
  fs.writeFileSync(targetPath, validated.buffer);

  // Clean up previous SDS if exists
  if (existing.sds_stored_filename) {
    try {
      const oldPath = resolveConfinedPath(
        paths.inventorySdsDir,
        path.basename(existing.sds_stored_filename)
      );
      if (fs.existsSync(oldPath)) fs.unlinkSync(oldPath);
    } catch {
      // ignore cleanup error
    }
  }

  const now = new Date().toISOString();
  db.transaction(() => {
    db.prepare(
      `
      UPDATE inventory_items
      SET is_chemical = 1, sds_original_filename = ?, sds_stored_filename = ?,
          sds_mime_type = ?, sds_size_bytes = ?, updated_at = ?
      WHERE id = ?
    `
    ).run(
      validated.safeOriginalName,
      safeStoredName,
      validated.mimeType,
      validated.buffer.length,
      now,
      itemId
    );

    recordAuditLog(db, {
      userId: ctx.user.id,
      usernameSnapshot: ctx.user.username,
      action: 'INVENTORY_SDS_UPLOADED',
      targetType: 'inventory_item',
      targetId: String(itemId),
      details: { item_code: existing.item_code, sds_filename: validated.safeOriginalName },
    });
  })();

  const updated = db
    .prepare(`SELECT * FROM inventory_items WHERE id = ?`)
    .get(itemId) as RawInventoryRow;
  return enrichInventoryItem(updated);
}

export function readInventorySdsFile(
  db: SqliteDb,
  paths: DataPaths,
  token: string | undefined,
  itemId: number
): { item: InventoryItemRecord; buffer: Buffer } {
  assertPermission(db, token, 'inventory.view');
  const row = db
    .prepare(`SELECT * FROM inventory_items WHERE id = ? AND deleted_at IS NULL`)
    .get(itemId) as RawInventoryRow | undefined;
  if (!row || !row.sds_stored_filename) {
    throw new AppServiceError('ملف صحيفة السلامة (SDS) غير متوفر لهذا الصنف.', 404, 'SDS_NOT_FOUND');
  }

  const safePath = resolveConfinedPath(
    paths.inventorySdsDir,
    path.basename(row.sds_stored_filename)
  );
  if (!fs.existsSync(safePath)) {
    throw new AppServiceError('ملف صحيفة السلامة مفقود على القرص.', 404, 'FILE_MISSING');
  }

  return { item: enrichInventoryItem(row), buffer: fs.readFileSync(safePath) };
}

export function getInventoryAlertsSummary(db: SqliteDb): {
  lowStockCount: number;
  expiringCount: number;
  totalAlertsCount: number;
} {
  const rows = db
    .prepare(
      `
      SELECT current_quantity, min_stock_threshold, expiry_date
      FROM inventory_items
      WHERE deleted_at IS NULL
    `
    )
    .all() as Array<{
    current_quantity: number;
    min_stock_threshold: number;
    expiry_date: string | null;
  }>;

  let lowStockCount = 0;
  let expiringCount = 0;
  const alertedSet = new Set<number>();

  rows.forEach((r, idx) => {
    if (r.current_quantity <= r.min_stock_threshold) {
      lowStockCount++;
      alertedSet.add(idx);
    }
    const exp = computeDocExpiryState(r.expiry_date).expiry_state;
    if (exp === 'expired' || exp === 'expiring_soon') {
      expiringCount++;
      alertedSet.add(idx);
    }
  });

  return {
    lowStockCount,
    expiringCount,
    totalAlertsCount: alertedSet.size,
  };
}
