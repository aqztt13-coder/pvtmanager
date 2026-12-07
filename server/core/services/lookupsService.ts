import type { SqliteDb } from '../db/connection.ts';
import {
  normalizeBoundedInteger,
validateNonEmptyText } from '../security.ts';
import {
  AppServiceError,
  type LookupCategory,
  type LookupValueRecord,
  type PaginatedResult,
} from '../types.ts';
import { recordAuditLog } from './auditService.ts';
import { assertPermission } from './rbacService.ts';

const VALID_CATEGORIES: LookupCategory[] = [
  'leave_types',
  'reservoir_formations',
  'document_types',
  'field_names',
  'sample_statuses',
  'sample_types',
  'employee_doc_types',
  'inventory_categories',
  'departments',
  'operation_types',
];

function validateCategory(category: string): LookupCategory {
  if (!VALID_CATEGORIES.includes(category as LookupCategory)) {
    throw new AppServiceError(
      'فئة القائمة المرجعية غير صالحة.',
      400,
      'INVALID_LOOKUP_CATEGORY'
    );
  }
  return category as LookupCategory;
}

function validateLookupCode(code: string): string {
  const cleaned = code.trim().toUpperCase();
  if (!/^[A-Z0-9_]{2,40}$/.test(cleaned)) {
    throw new AppServiceError(
      'رمز العنصر يجب أن يتكون من 2 إلى 40 حرفاً إنجليزياً كبيراً أو أرقاماً أو شرطة سفلية (_).',
      400,
      'INVALID_LOOKUP_CODE'
    );
  }
  return cleaned;
}

export interface LookupQueryParams {
  category?: LookupCategory | 'all';
  search?: string;
  status?: 'all' | 'active' | 'inactive';
  sortBy?: 'sort_order' | 'label_ar' | 'code' | 'updated_at';
  sortDir?: 'asc' | 'desc';
  page?: number;
  pageSize?: number;
}

const LOOKUP_SORT_MAP: Record<string, string> = {
  sort_order: 'sort_order',
  label_ar: 'label_ar',
  code: 'code',
  updated_at: 'updated_at',
};

export function listLookups(
  db: SqliteDb,
  token: string | undefined,
  params: LookupQueryParams
): PaginatedResult<LookupValueRecord> {
  assertPermission(db, token, 'lookups.view');

  const page = normalizeBoundedInteger(params.page, 1, 1, 1000000);
  const pageSize = normalizeBoundedInteger(params.pageSize, 15, 5, 100);
  const offset = (page - 1) * pageSize;

  const sortCol = LOOKUP_SORT_MAP[params.sortBy ?? 'sort_order'] ?? 'sort_order';
  const sortDir = params.sortDir === 'desc' ? 'DESC' : 'ASC';

  const where: string[] = ['deleted_at IS NULL'];
  const bind: Array<string | number> = [];

  if (params.category && params.category !== 'all') {
    validateCategory(params.category);
    where.push('category = ?');
    bind.push(params.category);
  }

  if (params.status === 'active') {
    where.push('is_active = 1');
  } else if (params.status === 'inactive') {
    where.push('is_active = 0');
  }

  if (params.search && params.search.trim() !== '') {
    const pattern = `%${params.search.trim()}%`;
    where.push(`(code LIKE ? OR label_ar LIKE ? OR label_en LIKE ?)`);
    bind.push(pattern, pattern, pattern);
  }

  const whereSql = `WHERE ${where.join(' AND ')}`;

  const totalRow = db
    .prepare(`SELECT COUNT(*) AS total FROM lookup_values ${whereSql}`)
    .get(...bind) as { total: number };

  const items = db
    .prepare(
      `
      SELECT id, category, code, label_ar, label_en, sort_order, is_active,
             created_at, updated_at, deleted_at
      FROM lookup_values
      ${whereSql}
      ORDER BY ${sortCol} ${sortDir}, id ASC
      LIMIT ? OFFSET ?
    `
    )
    .all(...bind, pageSize, offset) as LookupValueRecord[];

  return { items, total: totalRow.total, page, pageSize };
}

export function createLookupValue(
  db: SqliteDb,
  token: string | undefined,
  input: {
    category: LookupCategory;
    code: string;
    label_ar: string;
    label_en?: string;
    sort_order?: number;
    is_active?: boolean;
  }
): LookupValueRecord {
  const ctx = assertPermission(db, token, 'lookups.create');
  const category = validateCategory(input.category);
  const code = validateLookupCode(input.code ?? '');
  const labelAr = validateNonEmptyText(input.label_ar, 'التسمية بالعربية', 2, 120);
  const labelEn = (input.label_en ?? '').trim().slice(0, 120);
  const sortOrder = Number.isFinite(Number(input.sort_order))
    ? Math.floor(Number(input.sort_order))
    : 0;
  const isActive = input.is_active === false ? 0 : 1;

  const existing = db
    .prepare(`SELECT id FROM lookup_values WHERE category = ? AND code = ?`)
    .get(category, code) as { id: number } | undefined;
  if (existing) {
    throw new AppServiceError(
      'يوجد عنصر بنفس الرمز في هذه القائمة المرجعية (أو في سلة المحذوفات).',
      409,
      'DUPLICATE_LOOKUP'
    );
  }

  const now = new Date().toISOString();
  const insertedId = db.transaction(() => {
    const res = db
      .prepare(
        `
        INSERT INTO lookup_values (
          category, code, label_ar, label_en, sort_order, is_active,
          created_at, updated_at, deleted_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL)
      `
      )
      .run(category, code, labelAr, labelEn, sortOrder, isActive, now, now);

    const id = Number(res.lastInsertRowid);
    recordAuditLog(db, {
      userId: ctx.user.id,
      usernameSnapshot: ctx.user.username,
      action: 'LOOKUP_CREATED',
      targetType: 'lookup_value',
      targetId: String(id),
      details: { category, code, label_ar: labelAr },
    });
    return id;
  })();

  return db
    .prepare(`SELECT * FROM lookup_values WHERE id = ?`)
    .get(insertedId) as LookupValueRecord;
}

export function updateLookupValue(
  db: SqliteDb,
  token: string | undefined,
  id: number,
  input: {
    label_ar: string;
    label_en?: string;
    sort_order?: number;
    is_active: boolean;
  }
): LookupValueRecord {
  const ctx = assertPermission(db, token, 'lookups.update');
  const existing = db
    .prepare(`SELECT * FROM lookup_values WHERE id = ? AND deleted_at IS NULL`)
    .get(id) as LookupValueRecord | undefined;

  if (!existing) {
    throw new AppServiceError('العنصر غير موجود.', 404, 'LOOKUP_NOT_FOUND');
  }

  const labelAr = validateNonEmptyText(input.label_ar, 'التسمية بالعربية', 2, 120);
  const labelEn = (input.label_en ?? '').trim().slice(0, 120);
  const sortOrder = Number.isFinite(Number(input.sort_order))
    ? Math.floor(Number(input.sort_order))
    : existing.sort_order;
  const isActive = input.is_active ? 1 : 0;
  const now = new Date().toISOString();

  db.transaction(() => {
    db.prepare(
      `
      UPDATE lookup_values
      SET label_ar = ?, label_en = ?, sort_order = ?, is_active = ?, updated_at = ?
      WHERE id = ?
    `
    ).run(labelAr, labelEn, sortOrder, isActive, now, id);

    recordAuditLog(db, {
      userId: ctx.user.id,
      usernameSnapshot: ctx.user.username,
      action: 'LOOKUP_UPDATED',
      targetType: 'lookup_value',
      targetId: String(id),
      details: {
        category: existing.category,
        code: existing.code,
        label_ar: labelAr,
        is_active: Boolean(isActive),
      },
    });
  })();

  return db
    .prepare(`SELECT * FROM lookup_values WHERE id = ?`)
    .get(id) as LookupValueRecord;
}

export function softDeleteLookupValue(
  db: SqliteDb,
  token: string | undefined,
  id: number
): void {
  const ctx = assertPermission(db, token, 'lookups.delete');
  const existing = db
    .prepare(`SELECT * FROM lookup_values WHERE id = ? AND deleted_at IS NULL`)
    .get(id) as LookupValueRecord | undefined;

  if (!existing) {
    throw new AppServiceError('العنصر غير موجود.', 404, 'LOOKUP_NOT_FOUND');
  }

  const now = new Date().toISOString();
  db.transaction(() => {
    db.prepare(
      `UPDATE lookup_values SET deleted_at = ?, updated_at = ? WHERE id = ?`
    ).run(now, now, id);

    recordAuditLog(db, {
      userId: ctx.user.id,
      usernameSnapshot: ctx.user.username,
      action: 'LOOKUP_SOFT_DELETED',
      targetType: 'lookup_value',
      targetId: String(id),
      details: {
        category: existing.category,
        code: existing.code,
        label_ar: existing.label_ar,
      },
    });
  })();
}
