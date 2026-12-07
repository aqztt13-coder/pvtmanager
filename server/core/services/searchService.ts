import type { SqliteDb } from '../db/connection.ts';
import { normalizeBoundedInteger } from '../security.ts';
import type {
  GlobalSearchCategory,
  GlobalSearchResponse,
  GlobalSearchResultItem,
} from '../types.ts';
import {
  isDocTypeInPolicyScope,
  isEmployeeInPolicyScope,
  resolveEffectiveUserPolicy,
} from './employeeFilesService.ts';
import { resolveSessionContext } from './rbacService.ts';

function escapeLikePattern(term: string): string {
  return `%${term.replace(/[\\%_]/g, (m) => `\\${m}`)}%`;
}

export function globalSearch(
  db: SqliteDb,
  token: string | undefined,
  queryRaw: string,
  category: GlobalSearchCategory = 'all',
  limitPerCategory = 8
): GlobalSearchResponse {
  const ctx = resolveSessionContext(db, token, { allowLocked: false });
  const query = (queryRaw ?? '').trim();
  const limit = normalizeBoundedInteger(limitPerCategory, 8, 1, 25);

  if (!query || query.length < 1) {
    return {
      query: '',
      totalCount: 0,
      results: [],
      searchedCategories: [],
    };
  }

  const pattern = escapeLikePattern(query);
  const has = (perm: (typeof ctx.permissions)[number]) =>
    ctx.permissions.includes(perm);
  const want = (cat: Exclude<GlobalSearchCategory, 'all'>) =>
    category === 'all' || category === cat;

  const results: GlobalSearchResultItem[] = [];
  const searchedCategories: Exclude<GlobalSearchCategory, 'all'>[] = [];

  // 1. Employees
  if (want('employees') && has('employees.view')) {
    searchedCategories.push('employees');
    const rows = db
      .prepare(
        `
        SELECT id, employee_code, full_name, job_title, department, hire_date
        FROM employees
        WHERE deleted_at IS NULL
          AND (
            employee_code LIKE ? ESCAPE '\\'
            OR full_name LIKE ? ESCAPE '\\'
            OR job_title LIKE ? ESCAPE '\\'
            OR department LIKE ? ESCAPE '\\'
            OR specialty LIKE ? ESCAPE '\\'
            OR hire_date LIKE ? ESCAPE '\\'
          )
        ORDER BY id DESC
        LIMIT ?
      `
      )
      .all(pattern, pattern, pattern, pattern, pattern, pattern, limit) as Array<{
      id: number;
      employee_code: string;
      full_name: string;
      job_title: string;
      department: string;
      hire_date: string;
    }>;

    for (const r of rows) {
      results.push({
        category: 'employees',
        categoryLabel: 'الموظفون',
        recordId: r.id,
        title: `${r.full_name} (${r.employee_code})`,
        subtitle: [r.job_title, r.department].filter(Boolean).join(' · '),
        date: r.hire_date || '',
        targetSection: 'employees',
        targetSubTab: 'directory',
      });
    }
  }

  // 2. Samples
  if (want('samples') && has('samples.view')) {
    searchedCategories.push('samples');
    const rows = db
      .prepare(
        `
        SELECT s.id, s.sample_number, s.sample_type_label, s.formation, s.sampling_date,
               f.name AS field_name, w.well_name
        FROM samples s
        LEFT JOIN fields f ON f.id = s.field_id
        LEFT JOIN wells w ON w.id = s.well_id
        WHERE s.deleted_at IS NULL
          AND (
            s.sample_number LIKE ? ESCAPE '\\'
            OR s.sample_type_label LIKE ? ESCAPE '\\'
            OR s.formation LIKE ? ESCAPE '\\'
            OR s.cylinder_number LIKE ? ESCAPE '\\'
            OR s.receiver_name LIKE ? ESCAPE '\\'
            OR s.sampling_date LIKE ? ESCAPE '\\'
            OR COALESCE(f.name, '') LIKE ? ESCAPE '\\'
            OR COALESCE(w.well_name, '') LIKE ? ESCAPE '\\'
          )
        ORDER BY s.id DESC
        LIMIT ?
      `
      )
      .all(
        pattern,
        pattern,
        pattern,
        pattern,
        pattern,
        pattern,
        pattern,
        pattern,
        limit
      ) as Array<{
      id: number;
      sample_number: string;
      sample_type_label: string;
      formation: string;
      sampling_date: string;
      field_name: string | null;
      well_name: string | null;
    }>;

    for (const r of rows) {
      results.push({
        category: 'samples',
        categoryLabel: 'العينات',
        recordId: r.id,
        title: `عينة ${r.sample_number}`,
        subtitle: [r.sample_type_label, r.field_name, r.well_name, r.formation]
          .filter(Boolean)
          .join(' · '),
        date: r.sampling_date || '',
        targetSection: 'samples',
      });
    }
  }

  // 3. Fields
  if (want('fields') && has('fields.view')) {
    searchedCategories.push('fields');
    const rows = db
      .prepare(
        `
        SELECT id, name, code, location, created_at
        FROM fields
        WHERE deleted_at IS NULL
          AND (
            name LIKE ? ESCAPE '\\'
            OR code LIKE ? ESCAPE '\\'
            OR location LIKE ? ESCAPE '\\'
            OR description LIKE ? ESCAPE '\\'
          )
        ORDER BY id DESC
        LIMIT ?
      `
      )
      .all(pattern, pattern, pattern, pattern, limit) as Array<{
      id: number;
      name: string;
      code: string;
      location: string;
      created_at: string;
    }>;

    for (const r of rows) {
      results.push({
        category: 'fields',
        categoryLabel: 'الحقول',
        recordId: r.id,
        title: `${r.name} (${r.code})`,
        subtitle: r.location || 'حقل نفطي / غازي',
        date: r.created_at.slice(0, 10),
        targetSection: 'fields_wells',
        targetSubTab: 'fields',
      });
    }
  }

  // 4. Wells
  if (want('wells') && has('wells.view')) {
    searchedCategories.push('wells');
    const rows = db
      .prepare(
        `
        SELECT w.id, w.well_name, w.well_code, w.formation, w.created_at, f.name AS field_name
        FROM wells w
        LEFT JOIN fields f ON f.id = w.field_id
        WHERE w.deleted_at IS NULL
          AND (
            w.well_name LIKE ? ESCAPE '\\'
            OR w.well_code LIKE ? ESCAPE '\\'
            OR w.formation LIKE ? ESCAPE '\\'
            OR w.well_type LIKE ? ESCAPE '\\'
            OR COALESCE(f.name, '') LIKE ? ESCAPE '\\'
          )
        ORDER BY w.id DESC
        LIMIT ?
      `
      )
      .all(pattern, pattern, pattern, pattern, pattern, limit) as Array<{
      id: number;
      well_name: string;
      well_code: string;
      formation: string;
      created_at: string;
      field_name: string | null;
    }>;

    for (const r of rows) {
      results.push({
        category: 'wells',
        categoryLabel: 'الآبار',
        recordId: r.id,
        title: `${r.well_name} (${r.well_code})`,
        subtitle: [r.field_name, r.formation].filter(Boolean).join(' · '),
        date: r.created_at.slice(0, 10),
        targetSection: 'fields_wells',
        targetSubTab: 'wells',
      });
    }
  }

  // 5. PVT Analyses
  if (want('pvt_analyses') && has('pvt.view')) {
    searchedCategories.push('pvt_analyses');
    const rows = db
      .prepare(
        `
        SELECT p.id, p.analysis_number, p.analysis_type, p.test_date, p.tester_name,
               s.sample_number, w.well_name
        FROM pvt_analyses p
        LEFT JOIN samples s ON s.id = p.sample_id
        LEFT JOIN wells w ON w.id = p.well_id
        WHERE p.deleted_at IS NULL
          AND (
            p.analysis_number LIKE ? ESCAPE '\\'
            OR p.analysis_type LIKE ? ESCAPE '\\'
            OR p.tester_name LIKE ? ESCAPE '\\'
            OR p.test_date LIKE ? ESCAPE '\\'
            OR COALESCE(s.sample_number, '') LIKE ? ESCAPE '\\'
            OR COALESCE(w.well_name, '') LIKE ? ESCAPE '\\'
          )
        ORDER BY p.id DESC
        LIMIT ?
      `
      )
      .all(pattern, pattern, pattern, pattern, pattern, pattern, limit) as Array<{
      id: number;
      analysis_number: string;
      analysis_type: string;
      test_date: string;
      tester_name: string;
      sample_number: string | null;
      well_name: string | null;
    }>;

    for (const r of rows) {
      results.push({
        category: 'pvt_analyses',
        categoryLabel: 'تحاليل PVT',
        recordId: r.id,
        title: `تحليل ${r.analysis_number} (${r.analysis_type})`,
        subtitle: [r.sample_number, r.well_name, r.tester_name]
          .filter(Boolean)
          .join(' · '),
        date: r.test_date || '',
        targetSection: 'pvt',
      });
    }
  }

  // 6. Correspondence
  if (want('correspondence') && has('correspondence.view')) {
    searchedCategories.push('correspondence');
    const rows = db
      .prepare(
        `
        SELECT id, reference_number, subject, sender, receiver, corr_date, corr_type
        FROM correspondence
        WHERE deleted_at IS NULL
          AND (
            reference_number LIKE ? ESCAPE '\\'
            OR subject LIKE ? ESCAPE '\\'
            OR sender LIKE ? ESCAPE '\\'
            OR receiver LIKE ? ESCAPE '\\'
            OR corr_date LIKE ? ESCAPE '\\'
            OR responsible_section LIKE ? ESCAPE '\\'
          )
        ORDER BY corr_date DESC, id DESC
        LIMIT ?
      `
      )
      .all(pattern, pattern, pattern, pattern, pattern, pattern, limit) as Array<{
      id: number;
      reference_number: string;
      subject: string;
      sender: string;
      receiver: string;
      corr_date: string;
      corr_type: string;
    }>;

    for (const r of rows) {
      results.push({
        category: 'correspondence',
        categoryLabel: 'المراسلات',
        recordId: r.id,
        title: `${r.reference_number} — ${r.subject}`,
        subtitle: `${r.sender} ← ${r.receiver}`,
        date: r.corr_date,
        targetSection: 'correspondence',
      });
    }
  }

  // 7. Reports Archive
  if (want('reports_archive') && has('reports_archive.view')) {
    searchedCategories.push('reports_archive');
    const rows = db
      .prepare(
        `
        SELECT id, title, reference_number, report_date, author, entity_section
        FROM reports_archive
        WHERE deleted_at IS NULL
          AND (
            title LIKE ? ESCAPE '\\'
            OR reference_number LIKE ? ESCAPE '\\'
            OR subject LIKE ? ESCAPE '\\'
            OR keywords LIKE ? ESCAPE '\\'
            OR author LIKE ? ESCAPE '\\'
            OR report_date LIKE ? ESCAPE '\\'
          )
        ORDER BY report_date DESC, id DESC
        LIMIT ?
      `
      )
      .all(pattern, pattern, pattern, pattern, pattern, pattern, limit) as Array<{
      id: number;
      title: string;
      reference_number: string;
      report_date: string;
      author: string;
      entity_section: string;
    }>;

    for (const r of rows) {
      results.push({
        category: 'reports_archive',
        categoryLabel: 'أرشيف التقارير',
        recordId: r.id,
        title: `${r.title} (${r.reference_number})`,
        subtitle: [r.author, r.entity_section].filter(Boolean).join(' · '),
        date: r.report_date,
        targetSection: 'reports_archive',
      });
    }
  }

  // 8. Equipment
  if (want('equipment') && has('equipment.view')) {
    searchedCategories.push('equipment');
    const rows = db
      .prepare(
        `
        SELECT id, asset_id, name, model, serial_number, location, commissioning_date
        FROM equipment
        WHERE deleted_at IS NULL
          AND (
            asset_id LIKE ? ESCAPE '\\'
            OR name LIKE ? ESCAPE '\\'
            OR manufacturer LIKE ? ESCAPE '\\'
            OR model LIKE ? ESCAPE '\\'
            OR serial_number LIKE ? ESCAPE '\\'
            OR location LIKE ? ESCAPE '\\'
          )
        ORDER BY id DESC
        LIMIT ?
      `
      )
      .all(pattern, pattern, pattern, pattern, pattern, pattern, limit) as Array<{
      id: number;
      asset_id: string;
      name: string;
      model: string;
      serial_number: string;
      location: string;
      commissioning_date: string;
    }>;

    for (const r of rows) {
      results.push({
        category: 'equipment',
        categoryLabel: 'الأجهزة المختبرية',
        recordId: r.id,
        title: `${r.name} (${r.asset_id})`,
        subtitle: [r.model, r.location, r.serial_number].filter(Boolean).join(' · '),
        date: r.commissioning_date || '',
        targetSection: 'equipment',
      });
    }
  }

  // 9. Inventory
  if (want('inventory') && has('inventory.view')) {
    searchedCategories.push('inventory');
    const rows = db
      .prepare(
        `
        SELECT id, item_code, name, category_label, storage_location, receipt_date
        FROM inventory_items
        WHERE deleted_at IS NULL
          AND (
            item_code LIKE ? ESCAPE '\\'
            OR name LIKE ? ESCAPE '\\'
            OR category_label LIKE ? ESCAPE '\\'
            OR supplier LIKE ? ESCAPE '\\'
            OR storage_location LIKE ? ESCAPE '\\'
          )
        ORDER BY id DESC
        LIMIT ?
      `
      )
      .all(pattern, pattern, pattern, pattern, pattern, limit) as Array<{
      id: number;
      item_code: string;
      name: string;
      category_label: string;
      storage_location: string;
      receipt_date: string;
    }>;

    for (const r of rows) {
      results.push({
        category: 'inventory',
        categoryLabel: 'المخزون',
        recordId: r.id,
        title: `${r.name} (${r.item_code})`,
        subtitle: [r.category_label, r.storage_location].filter(Boolean).join(' · '),
        date: r.receipt_date || '',
        targetSection: 'inventory',
      });
    }
  }

  // 10. Tasks
  if (want('tasks') && has('meetings_tasks.view')) {
    searchedCategories.push('tasks');
    const rows = db
      .prepare(
        `
        SELECT t.id, t.title, t.due_date, t.assigned_group_name, e.full_name AS employee_name
        FROM tasks t
        LEFT JOIN employees e ON e.id = t.assigned_employee_id
        WHERE t.deleted_at IS NULL
          AND (
            t.title LIKE ? ESCAPE '\\'
            OR t.description LIKE ? ESCAPE '\\'
            OR t.assigned_group_name LIKE ? ESCAPE '\\'
            OR t.due_date LIKE ? ESCAPE '\\'
            OR COALESCE(e.full_name, '') LIKE ? ESCAPE '\\'
          )
        ORDER BY t.due_date DESC, t.id DESC
        LIMIT ?
      `
      )
      .all(pattern, pattern, pattern, pattern, pattern, limit) as Array<{
      id: number;
      title: string;
      due_date: string;
      assigned_group_name: string;
      employee_name: string | null;
    }>;

    for (const r of rows) {
      results.push({
        category: 'tasks',
        categoryLabel: 'المهام',
        recordId: r.id,
        title: r.title,
        subtitle: [r.employee_name || r.assigned_group_name].filter(Boolean).join(' · '),
        date: r.due_date || '',
        targetSection: 'meetings_tasks',
        targetSubTab: 'tasks',
      });
    }
  }

  // 11. Daily Operations
  if (want('daily_operations') && has('operations.view')) {
    searchedCategories.push('daily_operations');
    const rows = db
      .prepare(
        `
        SELECT id, operation_date, operation_type_label, work_description, responsible_employee_name
        FROM daily_operations
        WHERE deleted_at IS NULL
          AND (
            operation_type_label LIKE ? ESCAPE '\\'
            OR work_description LIKE ? ESCAPE '\\'
            OR responsible_employee_name LIKE ? ESCAPE '\\'
            OR section LIKE ? ESCAPE '\\'
            OR operation_date LIKE ? ESCAPE '\\'
          )
        ORDER BY operation_date DESC, id DESC
        LIMIT ?
      `
      )
      .all(pattern, pattern, pattern, pattern, pattern, limit) as Array<{
      id: number;
      operation_date: string;
      operation_type_label: string;
      work_description: string;
      responsible_employee_name: string;
    }>;

    for (const r of rows) {
      results.push({
        category: 'daily_operations',
        categoryLabel: 'العمليات اليومية',
        recordId: r.id,
        title: `${r.operation_type_label}: ${r.work_description.slice(0, 70)}`,
        subtitle: r.responsible_employee_name || '',
        date: r.operation_date,
        targetSection: 'daily_operations',
      });
    }
  }

  // 12. Employee Digital Documents (strictly governed by 2D HR Digital File Permissions!)
  if (want('employee_documents') && has('employees.view')) {
    const policy = resolveEffectiveUserPolicy(db, ctx);
    if (policy.can_view) {
      searchedCategories.push('employee_documents');
      const rows = db
        .prepare(
          `
          SELECT d.id, d.employee_id, d.doc_type_code, d.doc_type_label, d.derived_document_name,
                 d.original_filename, d.issue_date, e.full_name AS employee_name, e.department
          FROM employee_digital_documents d
          JOIN employees e ON e.id = d.employee_id
          WHERE d.deleted_at IS NULL
            AND e.deleted_at IS NULL
            AND (
              d.derived_document_name LIKE ? ESCAPE '\\'
              OR d.doc_type_label LIKE ? ESCAPE '\\'
              OR d.original_filename LIKE ? ESCAPE '\\'
              OR d.issue_date LIKE ? ESCAPE '\\'
              OR e.full_name LIKE ? ESCAPE '\\'
            )
          ORDER BY d.id DESC
          LIMIT 50
        `
        )
        .all(pattern, pattern, pattern, pattern, pattern) as Array<{
        id: number;
        employee_id: number;
        doc_type_code: string;
        doc_type_label: string;
        derived_document_name: string;
        original_filename: string;
        issue_date: string;
        employee_name: string;
        department: string;
      }>;

      let added = 0;
      for (const r of rows) {
        if (added >= limit) break;
        if (!isEmployeeInPolicyScope(policy, r.employee_id, r.department)) continue;
        if (!isDocTypeInPolicyScope(policy, r.doc_type_code)) continue;
        results.push({
          category: 'employee_documents',
          categoryLabel: 'الوثائق الرقمية',
          recordId: r.employee_id,
          title: `${r.derived_document_name} (${r.employee_name})`,
          subtitle: `${r.doc_type_label} · ${r.original_filename}`,
          date: r.issue_date || '',
          targetSection: 'employees',
          targetSubTab: 'digital_file',
        });
        added++;
      }
    }
  }

  return {
    query,
    totalCount: results.length,
    results,
    searchedCategories,
  };
}
