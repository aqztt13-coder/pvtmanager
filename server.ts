import express, { type Request, type Response, type NextFunction } from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDatabase } from './server/core/db/connection.ts';
import { runMigrations } from './server/core/db/migrator.ts';
import { FileLogger } from './server/core/logger.ts';
import { resolveDataPaths } from './server/core/paths.ts';
import {
  deleteLabAttachment,
  listAttachments,
  readLabAttachmentFile,
  uploadLabAttachment,
} from './server/core/services/attachmentsService.ts';
import { queryAuditLogs } from './server/core/services/auditService.ts';
import {
  authorizedAdminReset,
  getBootStatus,
  getSessionState,
  lockCurrentSession,
  loginWithCredentials,
  logoutCurrentSession,
  performFirstRunSetup,
  touchSessionActivity,
  unlockCurrentSession,
} from './server/core/services/authService.ts';
import {
  executeBulkImportFile,
  generateBulkImportTemplate,
  validateBulkImportFile,
} from './server/core/services/bulkImportService.ts';
import {
  createCylinder,
  listCylinders,
  softDeleteCylinder,
  updateCylinder,
} from './server/core/services/cylindersService.ts';
import { getDashboardSummary } from './server/core/services/dashboardService.ts';
import {
  listAllUserFilePermissionPolicies,
  listEmployeeDocRequirements,
  readEmployeeDocumentFile,
  setEmployeeDocRequirement,
  setUserFilePermissionPolicy,
  softDeleteEmployeeDocument,
  updateEmployeeDocument,
  uploadEmployeeDocument,
} from './server/core/services/employeeFilesService.ts';
import {
  createEmployee,
  createEmployeeCourse,
  createEmployeeLeave,
  createOfficialHoliday,
  getEmployeeDetail,
  getHrReportsData,
  listAttendance,
  listEmployeeCourses,
  listEmployeeLeaves,
  listEmployees,
  listOfficialHolidays,
  recordEmployeeTransfer,
  softDeleteEmployee,
  softDeleteOfficialHoliday,
  updateEmployee,
  updateEmployeeLeaveStatus,
  upsertAttendanceRecord,
} from './server/core/services/employeesService.ts';
import {
  addEquipmentMaintenance,
  addEquipmentSparePart,
  addEquipmentTransfer,
  createEquipment,
  createEquipmentFault,
  deleteEquipmentAttachment,
  getEquipmentDetail,
  listEquipment,
  readEquipmentAttachmentFile,
  softDeleteEquipment,
  updateEquipment,
  updateEquipmentFaultStatus,
  uploadEquipmentAttachment,
} from './server/core/services/equipmentService.ts';
import {
  createField,
  createWell,
  getFieldDetail,
  getWellDetail,
  listFields,
  listWells,
  softDeleteField,
  softDeleteWell,
  updateField,
  updateWell,
} from './server/core/services/fieldsWellsService.ts';
import {
  createInventoryItem,
  getInventoryItemDetail,
  listInventoryItems,
  listRecentInventoryTransactions,
  readInventorySdsFile,
  recordInventoryTransaction,
  softDeleteInventoryItem,
  updateInventoryItem,
  uploadInventorySds,
} from './server/core/services/inventoryService.ts';
import {
  generateSamplePdfBuffer,
  renderSampleLanHtml,
  syncLanServerWithSettings,
  verifyLanSampleShareToken,
} from './server/core/services/lanServerService.ts';
import {
  createLookupValue,
  listLookups,
  softDeleteLookupValue,
  updateLookupValue,
} from './server/core/services/lookupsService.ts';
import {
  comparePvtAnalyses,
  createPvtAnalysis,
  getPvtAnalysisDetail,
  listPvtAnalyses,
  softDeletePvtAnalysis,
  updatePvtAnalysis,
} from './server/core/services/pvtService.ts';
import { assertPermission } from './server/core/services/rbacService.ts';
import {
  listRecycleBinItems,
  purgeRecycleBinItem,
  restoreRecycleBinItem,
} from './server/core/services/recycleBinService.ts';
import {
  addCustodyTransfer,
  createSample,
  getSampleDetail,
  listSamples,
  lookupSampleByQrScan,
  recordSampleQcCheck,
  softDeleteSample,
  toggleSampleQr,
  updateSample,
} from './server/core/services/samplesService.ts';
import {
  clearOrganizationLogo,
  getRecentErrorLogs,
  getSystemSettings,
  updateSystemSettings,
  uploadOrganizationLogo,
} from './server/core/services/settingsService.ts';
import {
  addCorrespondenceActionLog,
  createCorrespondence,
  deleteCorrespondenceAttachment,
  getCorrespondenceDetail,
  listCorrespondence,
  readCorrespondenceAttachment,
  softDeleteCorrespondence,
  updateCorrespondence,
  uploadCorrespondenceAttachment,
} from './server/core/services/correspondenceService.ts';
import {
  listWiaScanners,
  scanFromWiaDevice,
} from './server/core/services/scannerService.ts';
import {
  createArchiveReport,
  deleteArchiveReportAttachment,
  getArchiveReportDetail,
  listArchiveReports,
  readArchiveReportAttachment,
  softDeleteArchiveReport,
  updateArchiveReport,
  uploadArchiveReportAttachment,
} from './server/core/services/reportsArchiveService.ts';
import {
  createDailyOperation,
  deleteOperationAttachment,
  getDailyOperationDetail,
  listDailyOperations,
  readOperationAttachment,
  softDeleteDailyOperation,
  updateDailyOperation,
  uploadOperationAttachment,
} from './server/core/services/operationsService.ts';
import {
  createMeeting,
  createTask,
  deleteMeetingAttachment,
  getMeetingDetail,
  listMeetings,
  listTasks,
  readMeetingAttachment,
  softDeleteMeeting,
  softDeleteTask,
  updateMeeting,
  updateTask,
  uploadMeetingAttachment,
} from './server/core/services/meetingsTasksService.ts';
import {
  createSafetyRecord,
  deleteSafetyAttachment,
  getSafetyRecordDetail,
  listSafetyRecords,
  readSafetyAttachment,
  softDeleteSafetyRecord,
  updateSafetyRecord,
  uploadSafetyAttachment,
} from './server/core/services/safetyService.ts';
import {
  createBackupArchive,
  listBackups,
  restoreBackupArchive,
  syncBackupScheduler,
  verifyBackupArchive,
  type DbHolder,
} from './server/core/services/backupService.ts';
import {
  buildOfficialReportHtml,
  exportModuleExcel,
  recordPdfExportAudit,
} from './server/core/services/reportingService.ts';
import { globalSearch } from './server/core/services/searchService.ts';
import {
  createUser,
  getRolesAndPermissionsMatrix,
  getUserPermissionOverrides,
  listUsers,
  setUserPermissionOverrides,
  softDeleteUser,
  updateRolePermissions,
  updateUser,
} from './server/core/services/usersService.ts';
import {
  AppServiceError,
  type BulkImportEntityType,
  type CylinderStatus,
  type GlobalSearchCategory,
  type LookupCategory,
  type PermissionCode,
  type PvtAnalysisType,
  type QcState,
  type RecycleEntityType,
  type RoleCode,
} from './server/core/types.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const paths = resolveDataPaths();
const logger = new FileLogger(paths.dataDir);
const dbHolder: DbHolder = {
  current: openDatabase(paths.dbPath),
};
const getDb = () => dbHolder.current;
runMigrations(getDb(), logger);
// LAN PDF sharing has been disabled in the application settings.
// Clear the legacy flag before synchronising the sample-sharing server.
getDb().prepare(`
  UPDATE system_settings
  SET value = '0', updated_at = ?, updated_by = NULL
  WHERE key = 'lan_server_enabled' AND value <> '0'
`).run(new Date().toISOString());
const expiredSessionCleanupTimer = setInterval(() => {
  try {
    getDb().prepare('DELETE FROM sessions WHERE expires_at <= ?').run(new Date().toISOString());
  } catch (error) {
    logger.warn('auth.sessions', 'Periodic expired-session cleanup failed', error);
  }
}, 15 * 60 * 1000);
expiredSessionCleanupTimer.unref();
process.once('SIGINT', () => clearInterval(expiredSessionCleanupTimer));
process.once('SIGTERM', () => clearInterval(expiredSessionCleanupTimer));
syncLanServerWithSettings(getDb(), paths, logger);
syncBackupScheduler(dbHolder, paths, logger);

const app = express();
const isProdEnv = process.env.NODE_ENV === 'production';
app.disable('x-powered-by');
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader(
    'Content-Security-Policy',
    isProdEnv
      ? "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; frame-src 'self' blob: data:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self';"
      : "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' ws: wss:; frame-src 'self' blob: data:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self';"
  );
  if (req.path.startsWith('/api')) {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    res.setHeader('Pragma', 'no-cache');
  }
  next();
});
app.use((req, res, next) => {
  const requestPath = req.path || '';
  const uploadRoute =
    /(?:\/attachments(?:\/|$)|\/hr\/documents(?:\/|$)|\/bulk-import\/|\/scanner\/scan(?:\/|$)|\/inventory\/\d+\/sds(?:\/|$)|\/backups\/(?:verify|restore)(?:\/|$)|\/settings\/logo(?:\/|$)|\/equipment\/\d+\/attachments(?:\/|$)|\/correspondence\/\d+\/attachments(?:\/|$)|\/reports-archive\/\d+\/attachments(?:\/|$)|\/operations\/\d+\/attachments(?:\/|$)|\/meetings\/\d+\/attachments(?:\/|$)|\/safety\/\d+\/attachments(?:\/|$))/i.test(requestPath);
  const parser = express.json({ limit: uploadRoute ? '16mb' : '2mb' });
  parser(req, res, next);
});

const AUTH_REQUEST_WINDOW_MS = 5 * 60 * 1000;
const AUTH_REQUEST_LIMIT = 20;
const AUTH_REQUEST_MAX_KEYS = 10000;
const authRequestBuckets = new Map<string, number[]>();

function rateLimitAuthRequests(req: Request, res: Response, next: NextFunction): void {
  const now = Date.now();
  const key = `${req.socket.remoteAddress ?? 'unknown'}:${req.path}`;
  const recent = (authRequestBuckets.get(key) ?? []).filter(
    (timestamp) => now - timestamp <= AUTH_REQUEST_WINDOW_MS
  );
  if (recent.length >= AUTH_REQUEST_LIMIT) {
    res.status(429).json({
      message: 'تم تجاوز عدد محاولات المصادقة المسموح به من هذا الجهاز. حاول بعد خمس دقائق.',
      code: 'AUTH_RATE_LIMITED',
    });
    return;
  }
  recent.push(now);
  authRequestBuckets.set(key, recent);

  if (authRequestBuckets.size > AUTH_REQUEST_MAX_KEYS) {
    for (const [bucketKey, timestamps] of authRequestBuckets) {
      const remaining = timestamps.filter(
        (timestamp) => now - timestamp <= AUTH_REQUEST_WINDOW_MS
      );
      if (remaining.length === 0) authRequestBuckets.delete(bucketKey);
      else authRequestBuckets.set(bucketKey, remaining);
      if (authRequestBuckets.size <= AUTH_REQUEST_MAX_KEYS) break;
    }
    while (authRequestBuckets.size > AUTH_REQUEST_MAX_KEYS) {
      const oldestKey = authRequestBuckets.keys().next().value;
      if (oldestKey === undefined) break;
      authRequestBuckets.delete(oldestKey);
    }
  }
  next();
}

function extractBearerToken(req: Request): string | undefined {
  const header = req.headers.authorization;
  if (!header || typeof header !== 'string') return undefined;
  const match = header.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : undefined;
}

function parseIntId(raw: string, labelAr = 'السجل'): number {
  const id = Number.parseInt(raw, 10);
  if (!Number.isFinite(id) || id <= 0) {
    throw new AppServiceError(`معرّف ${labelAr} غير صالح.`, 400, 'INVALID_ID');
  }
  return id;
}

const apiRouter = express.Router();

apiRouter.get('/auth/boot-status', (_req, res) => {
  res.json(getBootStatus(getDb(), paths));
});

function isLoopbackAddress(address: string | undefined): boolean {
  if (!address) return false;
  const normalized = address.toLowerCase().replace(/^::ffff:/, '');
  return normalized === '127.0.0.1' || normalized === '::1' || normalized.startsWith('127.');
}

apiRouter.post('/auth/first-run-setup', rateLimitAuthRequests, async (req, res, next) => {
  try {
    // Setup must remain local even when an administrator later enables LAN access.
    if (!isLoopbackAddress(req.socket.remoteAddress)) {
      res.status(403).json({
        message: 'التهيئة الأولية متاحة من الجهاز المضيف فقط.',
        code: 'LOCAL_SETUP_ONLY',
      });
      return;
    }
    const session = await performFirstRunSetup(getDb(), req.body);
    res.status(201).json(session);
  } catch (error) {
    next(error);
  }
});

apiRouter.post('/auth/login', rateLimitAuthRequests, async (req, res, next) => {
  try {
    const { username, password } = req.body ?? {};
    const session = await loginWithCredentials(
      getDb(),
      username,
      password,
      req.socket.remoteAddress ?? 'unknown'
    );
    res.json(session);
  } catch (error) {
    next(error);
  }
});

apiRouter.get('/auth/session', (req, res) => {
  res.json(getSessionState(getDb(), extractBearerToken(req)));
});

apiRouter.post('/auth/heartbeat', (req, res) => {
  res.json(touchSessionActivity(getDb(), extractBearerToken(req)));
});

apiRouter.post('/auth/lock', (req, res) => {
  res.json(lockCurrentSession(getDb(), extractBearerToken(req)));
});

apiRouter.post('/auth/unlock', rateLimitAuthRequests, async (req, res, next) => {
  try {
    const { password } = req.body ?? {};
    res.json(await unlockCurrentSession(getDb(), extractBearerToken(req), password));
  } catch (error) {
    next(error);
  }
});

apiRouter.post('/auth/logout', (req, res) => {
  logoutCurrentSession(getDb(), extractBearerToken(req));
  res.json({ success: true });
});

apiRouter.post('/auth/admin-reset', rateLimitAuthRequests, async (req, res, next) => {
  try {
    const { currentPassword, confirmationPhrase } = req.body ?? {};
    await authorizedAdminReset(
      getDb(),
      extractBearerToken(req),
      currentPassword,
      confirmationPhrase
    );
    res.json({ success: true });
  } catch (error) {
    next(error);
  }
});

apiRouter.get('/dashboard/summary', (req, res) => {
  res.json(getDashboardSummary(getDb(), paths, logger, extractBearerToken(req)));
});

apiRouter.get('/users', (req, res) => {
  const result = listUsers(getDb(), extractBearerToken(req), {
    search: typeof req.query.search === 'string' ? req.query.search : undefined,
    roleCode:
      typeof req.query.roleCode === 'string' ? req.query.roleCode : undefined,
    status:
      req.query.status === 'active' || req.query.status === 'inactive'
        ? req.query.status
        : 'all',
    sortBy:
      typeof req.query.sortBy === 'string'
        ? (req.query.sortBy as 'full_name' | 'username' | 'role_name_ar' | 'created_at')
        : 'created_at',
    sortDir: req.query.sortDir === 'asc' ? 'asc' : 'desc',
    page: Number(req.query.page ?? 1),
    pageSize: Number(req.query.pageSize ?? 10),
  });
  res.json(result);
});

apiRouter.post('/users', async (req, res, next) => {
  try {
    const created = await createUser(getDb(), extractBearerToken(req), req.body);
    res.status(201).json(created);
  } catch (error) {
    next(error);
  }
});

apiRouter.put('/users/:id', async (req, res, next) => {
  try {
    const id = parseIntId(req.params.id, 'المستخدم');
    res.json(await updateUser(getDb(), extractBearerToken(req), id, req.body));
  } catch (error) {
    next(error);
  }
});

apiRouter.delete('/users/:id', (req, res) => {
  const id = parseIntId(req.params.id, 'المستخدم');
  softDeleteUser(getDb(), extractBearerToken(req), id);
  res.json({ success: true });
});

apiRouter.get('/users/:id/permissions', (req, res) => {
  const id = parseIntId(req.params.id, 'المستخدم');
  res.json(getUserPermissionOverrides(getDb(), extractBearerToken(req), id));
});

apiRouter.put('/users/:id/permissions', (req, res) => {
  const id = parseIntId(req.params.id, 'المستخدم');
  const overrides = Array.isArray(req.body?.overrides) ? req.body.overrides : [];
  res.json(setUserPermissionOverrides(getDb(), extractBearerToken(req), id, overrides));
});

apiRouter.get('/roles', (req, res) => {
  res.json(getRolesAndPermissionsMatrix(getDb(), extractBearerToken(req)));
});

apiRouter.put('/roles/:roleCode/permissions', (req, res) => {
  const roleCode = req.params.roleCode as RoleCode;
  const permissions = Array.isArray(req.body?.permissions)
    ? (req.body.permissions as PermissionCode[])
    : [];
  updateRolePermissions(getDb(), extractBearerToken(req), roleCode, permissions);
  res.json({ success: true });
});

apiRouter.get('/lookups', (req, res) => {
  res.json(
    listLookups(getDb(), extractBearerToken(req), {
      category:
        typeof req.query.category === 'string'
          ? (req.query.category as LookupCategory | 'all')
          : 'all',
      search: typeof req.query.search === 'string' ? req.query.search : undefined,
      status:
        req.query.status === 'active' || req.query.status === 'inactive'
          ? req.query.status
          : 'all',
      sortBy:
        typeof req.query.sortBy === 'string'
          ? (req.query.sortBy as 'sort_order' | 'label_ar' | 'code' | 'updated_at')
          : 'sort_order',
      sortDir: req.query.sortDir === 'desc' ? 'desc' : 'asc',
      page: Number(req.query.page ?? 1),
      pageSize: Number(req.query.pageSize ?? 15),
    })
  );
});

apiRouter.post('/lookups', (req, res) => {
  const created = createLookupValue(getDb(), extractBearerToken(req), req.body);
  res.status(201).json(created);
});

apiRouter.put('/lookups/:id', (req, res) => {
  const id = parseIntId(req.params.id, 'العنصر');
  res.json(updateLookupValue(getDb(), extractBearerToken(req), id, req.body));
});

apiRouter.delete('/lookups/:id', (req, res) => {
  const id = parseIntId(req.params.id, 'العنصر');
  softDeleteLookupValue(getDb(), extractBearerToken(req), id);
  res.json({ success: true });
});

apiRouter.get('/audit-logs', (req, res) => {
  assertPermission(getDb(), extractBearerToken(req), 'audit.view');
  res.json(
    queryAuditLogs(getDb(), {
      search: typeof req.query.search === 'string' ? req.query.search : undefined,
      action: typeof req.query.action === 'string' ? req.query.action : undefined,
      sortDir: req.query.sortDir === 'asc' ? 'asc' : 'desc',
      page: Number(req.query.page ?? 1),
      pageSize: Number(req.query.pageSize ?? 15),
    })
  );
});

apiRouter.get('/recycle-bin', (req, res) => {
  res.json(listRecycleBinItems(getDb(), extractBearerToken(req)));
});

apiRouter.post('/recycle-bin/:entityType/:id/restore', (req, res) => {
  const id = parseIntId(req.params.id);
  restoreRecycleBinItem(
    getDb(),
    extractBearerToken(req),
    req.params.entityType as RecycleEntityType,
    id
  );
  res.json({ success: true });
});

apiRouter.delete('/recycle-bin/:entityType/:id', (req, res) => {
  const id = parseIntId(req.params.id);
  purgeRecycleBinItem(
    getDb(),
    extractBearerToken(req),
    req.params.entityType as RecycleEntityType,
    id,
    paths
  );
  res.json({ success: true });
});

apiRouter.get('/settings', (req, res) => {
  res.json(getSystemSettings(getDb(), paths, extractBearerToken(req)));
});

apiRouter.put('/settings', (req, res) => {
  const token = extractBearerToken(req);
  updateSystemSettings(getDb(), paths, token, req.body);
  syncLanServerWithSettings(getDb(), paths, logger);
  syncBackupScheduler(dbHolder, paths, logger);
  res.json(getSystemSettings(getDb(), paths, token));
});

apiRouter.post('/settings/logo', (req, res) => {
  res.json(uploadOrganizationLogo(getDb(), paths, extractBearerToken(req), req.body));
});

apiRouter.delete('/settings/logo', (req, res) => {
  res.json(clearOrganizationLogo(getDb(), paths, extractBearerToken(req)));
});

apiRouter.get('/settings/error-logs', (req, res) => {
  res.json(getRecentErrorLogs(getDb(), logger, extractBearerToken(req)));
});

// Phase 2: Fields & Wells
apiRouter.get('/fields', (req, res) => {
  res.json(
    listFields(getDb(), extractBearerToken(req), {
      search: typeof req.query.search === 'string' ? req.query.search : undefined,
      page: Number(req.query.page ?? 1),
      pageSize: Number(req.query.pageSize ?? 20),
    })
  );
});

apiRouter.get('/fields/:id', (req, res) => {
  const id = parseIntId(req.params.id, 'الحقل');
  res.json(getFieldDetail(getDb(), extractBearerToken(req), id));
});

apiRouter.post('/fields', (req, res) => {
  res.status(201).json(createField(getDb(), extractBearerToken(req), req.body));
});

apiRouter.put('/fields/:id', (req, res) => {
  const id = parseIntId(req.params.id, 'الحقل');
  res.json(updateField(getDb(), extractBearerToken(req), id, req.body));
});

apiRouter.delete('/fields/:id', (req, res) => {
  const id = parseIntId(req.params.id, 'الحقل');
  softDeleteField(getDb(), extractBearerToken(req), id);
  res.json({ success: true });
});

apiRouter.get('/wells', (req, res) => {
  res.json(
    listWells(getDb(), extractBearerToken(req), {
      fieldId:
        typeof req.query.fieldId === 'string' && req.query.fieldId !== ''
          ? Number(req.query.fieldId)
          : undefined,
      search: typeof req.query.search === 'string' ? req.query.search : undefined,
      page: Number(req.query.page ?? 1),
      pageSize: Number(req.query.pageSize ?? 20),
    })
  );
});

apiRouter.get('/wells/:id', (req, res) => {
  const id = parseIntId(req.params.id, 'البئر');
  res.json(getWellDetail(getDb(), extractBearerToken(req), id));
});

apiRouter.post('/wells', (req, res) => {
  res.status(201).json(createWell(getDb(), extractBearerToken(req), req.body));
});

apiRouter.put('/wells/:id', (req, res) => {
  const id = parseIntId(req.params.id, 'البئر');
  res.json(updateWell(getDb(), extractBearerToken(req), id, req.body));
});

apiRouter.delete('/wells/:id', (req, res) => {
  const id = parseIntId(req.params.id, 'البئر');
  softDeleteWell(getDb(), extractBearerToken(req), id);
  res.json({ success: true });
});

// Phase 2: Cylinders
apiRouter.get('/cylinders', (req, res) => {
  res.json(
    listCylinders(getDb(), extractBearerToken(req), {
      search: typeof req.query.search === 'string' ? req.query.search : undefined,
      hydroFilter:
        typeof req.query.hydroFilter === 'string'
          ? (req.query.hydroFilter as 'all' | 'expired' | 'expiring_soon' | 'valid')
          : 'all',
      status:
        typeof req.query.status === 'string'
          ? (req.query.status as CylinderStatus | 'all')
          : 'all',
      page: Number(req.query.page ?? 1),
      pageSize: Number(req.query.pageSize ?? 20),
    })
  );
});

apiRouter.post('/cylinders', (req, res) => {
  res.status(201).json(createCylinder(getDb(), extractBearerToken(req), req.body));
});

apiRouter.put('/cylinders/:id', (req, res) => {
  const id = parseIntId(req.params.id, 'الأسطوانة');
  res.json(updateCylinder(getDb(), extractBearerToken(req), id, req.body));
});

apiRouter.delete('/cylinders/:id', (req, res) => {
  const id = parseIntId(req.params.id, 'الأسطوانة');
  softDeleteCylinder(getDb(), extractBearerToken(req), id);
  res.json({ success: true });
});

// Phase 2: Samples, Chain of Custody, QC & QR
apiRouter.get('/samples', (req, res) => {
  res.json(
    listSamples(getDb(), extractBearerToken(req), {
      search: typeof req.query.search === 'string' ? req.query.search : undefined,
      sampleTypeCode:
        typeof req.query.sampleTypeCode === 'string' ? req.query.sampleTypeCode : undefined,
      fieldId:
        typeof req.query.fieldId === 'string' && req.query.fieldId !== ''
          ? Number(req.query.fieldId)
          : undefined,
      wellId:
        typeof req.query.wellId === 'string' && req.query.wellId !== ''
          ? Number(req.query.wellId)
          : undefined,
      qcStatus:
        typeof req.query.qcStatus === 'string'
          ? (req.query.qcStatus as QcState | 'all')
          : 'all',
      page: Number(req.query.page ?? 1),
      pageSize: Number(req.query.pageSize ?? 15),
    })
  );
});

apiRouter.post('/samples/qr-lookup', (req, res) => {
  const rawText = typeof req.body?.rawText === 'string' ? req.body.rawText : '';
  res.json(lookupSampleByQrScan(getDb(), extractBearerToken(req), rawText));
});

apiRouter.get('/samples/:id', (req, res) => {
  const id = parseIntId(req.params.id, 'العينة');
  res.json(getSampleDetail(getDb(), extractBearerToken(req), id));
});

apiRouter.post('/samples', (req, res) => {
  res.status(201).json(createSample(getDb(), extractBearerToken(req), req.body));
});

apiRouter.put('/samples/:id', (req, res) => {
  const id = parseIntId(req.params.id, 'العينة');
  res.json(updateSample(getDb(), extractBearerToken(req), id, req.body));
});

apiRouter.delete('/samples/:id', (req, res) => {
  const id = parseIntId(req.params.id, 'العينة');
  softDeleteSample(getDb(), extractBearerToken(req), id);
  res.json({ success: true });
});

apiRouter.post('/samples/:id/custody', (req, res) => {
  const id = parseIntId(req.params.id, 'العينة');
  res.status(201).json(addCustodyTransfer(getDb(), extractBearerToken(req), id, req.body));
});

apiRouter.post('/samples/:id/qc', (req, res) => {
  const id = parseIntId(req.params.id, 'العينة');
  res.json(recordSampleQcCheck(getDb(), extractBearerToken(req), id, req.body));
});

apiRouter.post('/samples/:id/qr', (req, res) => {
  const id = parseIntId(req.params.id, 'العينة');
  res.json(toggleSampleQr(getDb(), extractBearerToken(req), id, Boolean(req.body?.enabled)));
});

// Phase 2: PVT Analyses
apiRouter.get('/pvt-analyses', (req, res) => {
  res.json(
    listPvtAnalyses(getDb(), extractBearerToken(req), {
      search: typeof req.query.search === 'string' ? req.query.search : undefined,
      analysisType:
        typeof req.query.analysisType === 'string'
          ? (req.query.analysisType as PvtAnalysisType | 'all')
          : 'all',
      sampleId:
        typeof req.query.sampleId === 'string' && req.query.sampleId !== ''
          ? Number(req.query.sampleId)
          : undefined,
      fieldId:
        typeof req.query.fieldId === 'string' && req.query.fieldId !== ''
          ? Number(req.query.fieldId)
          : undefined,
      wellId:
        typeof req.query.wellId === 'string' && req.query.wellId !== ''
          ? Number(req.query.wellId)
          : undefined,
      page: Number(req.query.page ?? 1),
      pageSize: Number(req.query.pageSize ?? 15),
    })
  );
});

apiRouter.post('/pvt-analyses/compare', (req, res) => {
  const ids = Array.isArray(req.body?.ids) ? req.body.ids : [];
  res.json(comparePvtAnalyses(getDb(), extractBearerToken(req), ids));
});

apiRouter.get('/pvt-analyses/:id', (req, res) => {
  const id = parseIntId(req.params.id, 'التحليل');
  res.json(getPvtAnalysisDetail(getDb(), extractBearerToken(req), id));
});

apiRouter.post('/pvt-analyses', (req, res) => {
  res.status(201).json(createPvtAnalysis(getDb(), extractBearerToken(req), req.body));
});

apiRouter.put('/pvt-analyses/:id', (req, res) => {
  const id = parseIntId(req.params.id, 'التحليل');
  res.json(updatePvtAnalysis(getDb(), extractBearerToken(req), id, req.body));
});

apiRouter.delete('/pvt-analyses/:id', (req, res) => {
  const id = parseIntId(req.params.id, 'التحليل');
  softDeletePvtAnalysis(getDb(), extractBearerToken(req), id);
  res.json({ success: true });
});

// Phase 2: Lab Attachments
apiRouter.get('/attachments', (req, res) => {
  const entityType =
    req.query.entityType === 'pvt_analysis' ? 'pvt_analysis' : 'sample';
  const entityId = parseIntId(String(req.query.entityId ?? ''), 'المرفق');
  res.json(listAttachments(getDb(), extractBearerToken(req), entityType, entityId));
});

apiRouter.post('/attachments', (req, res) => {
  res
    .status(201)
    .json(uploadLabAttachment(getDb(), paths, extractBearerToken(req), req.body));
});

apiRouter.get('/attachments/:id/download', (req, res) => {
  const id = parseIntId(req.params.id, 'المرفق');
  const { record, buffer } = readLabAttachmentFile(
    getDb(),
    paths,
    extractBearerToken(req),
    id
  );
  res.json({
    record,
    base64Data: buffer.toString('base64'),
  });
});

apiRouter.delete('/attachments/:id', (req, res) => {
  const id = parseIntId(req.params.id, 'المرفق');
  deleteLabAttachment(getDb(), paths, extractBearerToken(req), id);
  res.json({ success: true });
});

// Phase 3: Employees, Transfers, Attendance, Leaves, Courses, Holidays & Reports
apiRouter.get('/employees', (req, res) => {
  res.json(
    listEmployees(getDb(), extractBearerToken(req), {
      search: typeof req.query.search === 'string' ? req.query.search : undefined,
      department: typeof req.query.department === 'string' ? req.query.department : undefined,
      status: typeof req.query.status === 'string' ? req.query.status : undefined,
      page: Number(req.query.page ?? 1),
      pageSize: Number(req.query.pageSize ?? 25),
    })
  );
});

apiRouter.get('/employees/reports', (req, res) => {
  res.json(
    getHrReportsData(getDb(), extractBearerToken(req), {
      department: typeof req.query.department === 'string' ? req.query.department : undefined,
      status: typeof req.query.status === 'string' ? req.query.status : undefined,
    })
  );
});

apiRouter.get('/employees/:id', (req, res) => {
  const id = parseIntId(req.params.id, 'الموظف');
  res.json(getEmployeeDetail(getDb(), extractBearerToken(req), id));
});

apiRouter.post('/employees', (req, res) => {
  res.status(201).json(createEmployee(getDb(), extractBearerToken(req), req.body));
});

apiRouter.put('/employees/:id', (req, res) => {
  const id = parseIntId(req.params.id, 'الموظف');
  res.json(updateEmployee(getDb(), extractBearerToken(req), id, req.body));
});

apiRouter.delete('/employees/:id', (req, res) => {
  const id = parseIntId(req.params.id, 'الموظف');
  softDeleteEmployee(getDb(), extractBearerToken(req), id);
  res.json({ success: true });
});

apiRouter.post('/employees/:id/transfers', (req, res) => {
  const id = parseIntId(req.params.id, 'الموظف');
  res.status(201).json(recordEmployeeTransfer(getDb(), extractBearerToken(req), id, req.body));
});

apiRouter.get('/hr/attendance', (req, res) => {
  res.json(
    listAttendance(getDb(), extractBearerToken(req), {
      date: typeof req.query.date === 'string' ? req.query.date : undefined,
      employeeId:
        typeof req.query.employeeId === 'string' && req.query.employeeId !== ''
          ? Number(req.query.employeeId)
          : undefined,
    })
  );
});

apiRouter.post('/hr/attendance', (req, res) => {
  res.status(201).json(upsertAttendanceRecord(getDb(), extractBearerToken(req), req.body));
});

apiRouter.get('/hr/leaves', (req, res) => {
  res.json(
    listEmployeeLeaves(getDb(), extractBearerToken(req), {
      employeeId:
        typeof req.query.employeeId === 'string' && req.query.employeeId !== ''
          ? Number(req.query.employeeId)
          : undefined,
      status: typeof req.query.status === 'string' ? req.query.status : undefined,
    })
  );
});

apiRouter.post('/hr/leaves', (req, res) => {
  res.status(201).json(createEmployeeLeave(getDb(), extractBearerToken(req), req.body));
});

apiRouter.put('/hr/leaves/:id/status', (req, res) => {
  const id = parseIntId(req.params.id, 'الإجازة');
  res.json(updateEmployeeLeaveStatus(getDb(), extractBearerToken(req), id, req.body?.status));
});

apiRouter.get('/hr/courses', (req, res) => {
  res.json(
    listEmployeeCourses(
      getDb(),
      extractBearerToken(req),
      typeof req.query.employeeId === 'string' && req.query.employeeId !== ''
        ? Number(req.query.employeeId)
        : undefined
    )
  );
});

apiRouter.post('/hr/courses', (req, res) => {
  res.status(201).json(createEmployeeCourse(getDb(), extractBearerToken(req), req.body));
});

apiRouter.get('/hr/holidays', (req, res) => {
  res.json(listOfficialHolidays(getDb(), extractBearerToken(req)));
});

apiRouter.post('/hr/holidays', (req, res) => {
  res.status(201).json(createOfficialHoliday(getDb(), extractBearerToken(req), req.body));
});

apiRouter.delete('/hr/holidays/:id', (req, res) => {
  const id = parseIntId(req.params.id, 'العطلة');
  softDeleteOfficialHoliday(getDb(), extractBearerToken(req), id);
  res.json({ success: true });
});

// Phase 3: Employee Digital File & 2D Permissions
apiRouter.get('/hr/doc-requirements', (req, res) => {
  res.json(listEmployeeDocRequirements(getDb(), extractBearerToken(req)));
});

apiRouter.put('/hr/doc-requirements/:code', (req, res) => {
  res.json(
    setEmployeeDocRequirement(
      getDb(),
      extractBearerToken(req),
      req.params.code,
      Boolean(req.body?.is_required)
    )
  );
});

apiRouter.get('/hr/file-permissions', (req, res) => {
  res.json(listAllUserFilePermissionPolicies(getDb(), extractBearerToken(req)));
});

apiRouter.put('/hr/file-permissions/:userId', (req, res) => {
  const userId = parseIntId(req.params.userId, 'المستخدم');
  res.json(setUserFilePermissionPolicy(getDb(), extractBearerToken(req), userId, req.body));
});

apiRouter.post('/hr/documents', (req, res) => {
  res
    .status(201)
    .json(uploadEmployeeDocument(getDb(), paths, extractBearerToken(req), req.body));
});

apiRouter.put('/hr/documents/:id', (req, res) => {
  const id = parseIntId(req.params.id, 'الوثيقة');
  res.json(updateEmployeeDocument(getDb(), extractBearerToken(req), id, req.body));
});

apiRouter.get('/hr/documents/:id/file', (req, res) => {
  const id = parseIntId(req.params.id, 'الوثيقة');
  const mode =
    req.query.mode === 'download'
      ? 'download'
      : req.query.mode === 'print'
        ? 'print'
        : 'view';
  const { record, buffer } = readEmployeeDocumentFile(
    getDb(),
    paths,
    extractBearerToken(req),
    id,
    mode
  );
  res.json({ record, base64Data: buffer.toString('base64') });
});

apiRouter.delete('/hr/documents/:id', (req, res) => {
  const id = parseIntId(req.params.id, 'الوثيقة');
  softDeleteEmployeeDocument(getDb(), extractBearerToken(req), id);
  res.json({ success: true });
});

// Phase 3: Equipment, Maintenance, Transfers, Faults, Spare Parts
apiRouter.get('/equipment', (req, res) => {
  res.json(
    listEquipment(getDb(), extractBearerToken(req), {
      search: typeof req.query.search === 'string' ? req.query.search : undefined,
      status: typeof req.query.status === 'string' ? req.query.status : undefined,
      alertOnly: req.query.alertOnly === 'true',
      page: Number(req.query.page ?? 1),
      pageSize: Number(req.query.pageSize ?? 25),
    })
  );
});

apiRouter.get('/equipment/:id', (req, res) => {
  const id = parseIntId(req.params.id, 'الجهاز');
  res.json(getEquipmentDetail(getDb(), extractBearerToken(req), id));
});

apiRouter.post('/equipment', (req, res) => {
  res.status(201).json(createEquipment(getDb(), extractBearerToken(req), req.body));
});

apiRouter.put('/equipment/:id', (req, res) => {
  const id = parseIntId(req.params.id, 'الجهاز');
  res.json(updateEquipment(getDb(), extractBearerToken(req), id, req.body));
});

apiRouter.delete('/equipment/:id', (req, res) => {
  const id = parseIntId(req.params.id, 'الجهاز');
  softDeleteEquipment(getDb(), extractBearerToken(req), id);
  res.json({ success: true });
});

apiRouter.post('/equipment/:id/maintenance', (req, res) => {
  const id = parseIntId(req.params.id, 'الجهاز');
  res.status(201).json(addEquipmentMaintenance(getDb(), extractBearerToken(req), id, req.body));
});

apiRouter.post('/equipment/:id/transfers', (req, res) => {
  const id = parseIntId(req.params.id, 'الجهاز');
  res.status(201).json(addEquipmentTransfer(getDb(), extractBearerToken(req), id, req.body));
});

apiRouter.post('/equipment/:id/faults', (req, res) => {
  const id = parseIntId(req.params.id, 'الجهاز');
  res.status(201).json(createEquipmentFault(getDb(), extractBearerToken(req), id, req.body));
});

apiRouter.put('/equipment/faults/:faultId', (req, res) => {
  const faultId = parseIntId(req.params.faultId, 'العطل');
  res.json(updateEquipmentFaultStatus(getDb(), extractBearerToken(req), faultId, req.body));
});

apiRouter.post('/equipment/:id/spare-parts', (req, res) => {
  const id = parseIntId(req.params.id, 'الجهاز');
  res.status(201).json(addEquipmentSparePart(getDb(), extractBearerToken(req), id, req.body));
});

apiRouter.post('/equipment/:id/attachments', (req, res) => {
  const id = parseIntId(req.params.id, 'الجهاز');
  res.status(201).json(
    uploadEquipmentAttachment(getDb(), paths, extractBearerToken(req), {
      ...req.body,
      equipment_id: id,
    })
  );
});

apiRouter.get('/equipment/attachments/:attachmentId/download', (req, res) => {
  const attachmentId = parseIntId(req.params.attachmentId, 'المرفق');
  const { record, buffer } = readEquipmentAttachmentFile(
    getDb(),
    paths,
    extractBearerToken(req),
    attachmentId
  );
  res.json({ record, base64Data: buffer.toString('base64') });
});

apiRouter.delete('/equipment/attachments/:attachmentId', (req, res) => {
  const attachmentId = parseIntId(req.params.attachmentId, 'المرفق');
  deleteEquipmentAttachment(getDb(), paths, extractBearerToken(req), attachmentId);
  res.json({ success: true });
});

// Phase 3: Inventory & Chemical SDS
apiRouter.get('/inventory', (req, res) => {
  res.json(
    listInventoryItems(getDb(), extractBearerToken(req), {
      search: typeof req.query.search === 'string' ? req.query.search : undefined,
      categoryCode:
        typeof req.query.categoryCode === 'string' ? req.query.categoryCode : undefined,
      chemicalOnly: req.query.chemicalOnly === 'true',
      alertsOnly: req.query.alertsOnly === 'true',
      page: Number(req.query.page ?? 1),
      pageSize: Number(req.query.pageSize ?? 25),
    })
  );
});

apiRouter.get('/inventory/transactions', (req, res) => {
  res.json(listRecentInventoryTransactions(getDb(), extractBearerToken(req)));
});

apiRouter.get('/inventory/:id', (req, res) => {
  const id = parseIntId(req.params.id, 'الصنف');
  res.json(getInventoryItemDetail(getDb(), extractBearerToken(req), id));
});

apiRouter.post('/inventory', (req, res) => {
  res.status(201).json(createInventoryItem(getDb(), extractBearerToken(req), req.body));
});

apiRouter.put('/inventory/:id', (req, res) => {
  const id = parseIntId(req.params.id, 'الصنف');
  res.json(updateInventoryItem(getDb(), extractBearerToken(req), id, req.body));
});

apiRouter.delete('/inventory/:id', (req, res) => {
  const id = parseIntId(req.params.id, 'الصنف');
  softDeleteInventoryItem(getDb(), extractBearerToken(req), id);
  res.json({ success: true });
});

apiRouter.post('/inventory/:id/transactions', (req, res) => {
  const id = parseIntId(req.params.id, 'الصنف');
  res.status(201).json(recordInventoryTransaction(getDb(), extractBearerToken(req), id, req.body));
});

apiRouter.post('/inventory/:id/sds', (req, res) => {
  const id = parseIntId(req.params.id, 'الصنف');
  res.json(uploadInventorySds(getDb(), paths, extractBearerToken(req), id, req.body));
});

apiRouter.get('/inventory/:id/sds', (req, res) => {
  const id = parseIntId(req.params.id, 'الصنف');
  const { item, buffer } = readInventorySdsFile(getDb(), paths, extractBearerToken(req), id);
  res.json({ item, base64Data: buffer.toString('base64') });
});

// Phase 3: Excel Bulk Import
apiRouter.get('/bulk-import/template/:entityType', async (req, res, next) => {
  try {
    const { filename, buffer } = await generateBulkImportTemplate(
      getDb(),
      extractBearerToken(req),
      req.params.entityType as BulkImportEntityType
    );
    res.json({ filename, base64Data: buffer.toString('base64') });
  } catch (err) {
    next(err);
  }
});

apiRouter.post('/bulk-import/validate', async (req, res, next) => {
  try {
    const result = await validateBulkImportFile(
      getDb(),
      extractBearerToken(req),
      req.body?.entityType,
      req.body?.base64Data
    );
    res.json(result);
  } catch (err) {
    next(err);
  }
});

apiRouter.post('/bulk-import/execute', async (req, res, next) => {
  try {
    const result = await executeBulkImportFile(
      getDb(),
      extractBearerToken(req),
      req.body?.entityType,
      req.body?.base64Data
    );
    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
});

// Phase 4: WIA Scanner & Correspondence
apiRouter.get('/scanner/capabilities', async (req, res, next) => {
  try {
    res.json(await listWiaScanners(getDb(), extractBearerToken(req)));
  } catch (err) {
    next(err);
  }
});

apiRouter.post('/scanner/scan', async (req, res, next) => {
  try {
    res.json(await scanFromWiaDevice(getDb(), paths, extractBearerToken(req), req.body ?? {}));
  } catch (err) {
    next(err);
  }
});

apiRouter.get('/correspondence', (req, res) => {
  res.json(
    listCorrespondence(getDb(), extractBearerToken(req), {
      search: typeof req.query.search === 'string' ? req.query.search : undefined,
      corrType: typeof req.query.corrType === 'string' ? (req.query.corrType as never) : undefined,
      status: typeof req.query.status === 'string' ? (req.query.status as never) : undefined,
      priority: typeof req.query.priority === 'string' ? (req.query.priority as never) : undefined,
      overdueOnly: req.query.overdueOnly === 'true',
      page: Number(req.query.page ?? 1),
      pageSize: Number(req.query.pageSize ?? 25),
    })
  );
});

apiRouter.get('/correspondence/:id', (req, res) => {
  const id = parseIntId(req.params.id, 'المراسلة');
  res.json(getCorrespondenceDetail(getDb(), extractBearerToken(req), id));
});

apiRouter.post('/correspondence', (req, res) => {
  res.status(201).json(createCorrespondence(getDb(), extractBearerToken(req), req.body));
});

apiRouter.put('/correspondence/:id', (req, res) => {
  const id = parseIntId(req.params.id, 'المراسلة');
  res.json(updateCorrespondence(getDb(), extractBearerToken(req), id, req.body));
});

apiRouter.delete('/correspondence/:id', (req, res) => {
  const id = parseIntId(req.params.id, 'المراسلة');
  softDeleteCorrespondence(getDb(), extractBearerToken(req), id);
  res.json({ success: true });
});

apiRouter.post('/correspondence/:id/logs', (req, res) => {
  const id = parseIntId(req.params.id, 'المراسلة');
  res.status(201).json(addCorrespondenceActionLog(getDb(), extractBearerToken(req), id, req.body));
});

apiRouter.post('/correspondence/:id/attachments', (req, res) => {
  const id = parseIntId(req.params.id, 'المراسلة');
  res.status(201).json(
    uploadCorrespondenceAttachment(getDb(), paths, extractBearerToken(req), {
      ...req.body,
      correspondence_id: id,
    })
  );
});

apiRouter.get('/correspondence/attachments/:attachmentId', (req, res) => {
  const attachmentId = parseIntId(req.params.attachmentId, 'المرفق');
  res.json(readCorrespondenceAttachment(getDb(), paths, extractBearerToken(req), attachmentId));
});

apiRouter.delete('/correspondence/attachments/:attachmentId', (req, res) => {
  const attachmentId = parseIntId(req.params.attachmentId, 'المرفق');
  deleteCorrespondenceAttachment(getDb(), paths, extractBearerToken(req), attachmentId);
  res.json({ success: true });
});

// Phase 4: Reports Archive
apiRouter.get('/reports-archive', (req, res) => {
  res.json(
    listArchiveReports(getDb(), extractBearerToken(req), {
      search: typeof req.query.search === 'string' ? req.query.search : undefined,
      category: typeof req.query.category === 'string' ? (req.query.category as never) : undefined,
      page: Number(req.query.page ?? 1),
      pageSize: Number(req.query.pageSize ?? 25),
    })
  );
});

apiRouter.get('/reports-archive/:id', (req, res) => {
  const id = parseIntId(req.params.id, 'التقرير');
  res.json(getArchiveReportDetail(getDb(), extractBearerToken(req), id));
});

apiRouter.post('/reports-archive', (req, res) => {
  res.status(201).json(createArchiveReport(getDb(), extractBearerToken(req), req.body));
});

apiRouter.put('/reports-archive/:id', (req, res) => {
  const id = parseIntId(req.params.id, 'التقرير');
  res.json(updateArchiveReport(getDb(), extractBearerToken(req), id, req.body));
});

apiRouter.delete('/reports-archive/:id', (req, res) => {
  const id = parseIntId(req.params.id, 'التقرير');
  softDeleteArchiveReport(getDb(), extractBearerToken(req), id);
  res.json({ success: true });
});

apiRouter.post('/reports-archive/:id/attachments', (req, res) => {
  const id = parseIntId(req.params.id, 'التقرير');
  res.status(201).json(
    uploadArchiveReportAttachment(getDb(), paths, extractBearerToken(req), {
      ...req.body,
      report_id: id,
    })
  );
});

apiRouter.get('/reports-archive/attachments/:attachmentId', (req, res) => {
  const attachmentId = parseIntId(req.params.attachmentId, 'المرفق');
  res.json(readArchiveReportAttachment(getDb(), paths, extractBearerToken(req), attachmentId));
});

apiRouter.delete('/reports-archive/attachments/:attachmentId', (req, res) => {
  const attachmentId = parseIntId(req.params.attachmentId, 'المرفق');
  deleteArchiveReportAttachment(getDb(), paths, extractBearerToken(req), attachmentId);
  res.json({ success: true });
});

// Phase 4: Daily Operations Log
apiRouter.get('/operations', (req, res) => {
  res.json(
    listDailyOperations(getDb(), extractBearerToken(req), {
      search: typeof req.query.search === 'string' ? req.query.search : undefined,
      dateFrom: typeof req.query.dateFrom === 'string' ? req.query.dateFrom : undefined,
      dateTo: typeof req.query.dateTo === 'string' ? req.query.dateTo : undefined,
      employeeId:
        typeof req.query.employeeId === 'string' &&
        req.query.employeeId !== '' &&
        req.query.employeeId !== 'all'
          ? Number(req.query.employeeId)
          : 'all',
      operationTypeCode:
        typeof req.query.operationTypeCode === 'string' ? req.query.operationTypeCode : 'all',
      status: typeof req.query.status === 'string' ? (req.query.status as never) : 'all',
      page: Number(req.query.page ?? 1),
      pageSize: Number(req.query.pageSize ?? 25),
    })
  );
});

apiRouter.get('/operations/:id', (req, res) => {
  const id = parseIntId(req.params.id, 'العملية اليومية');
  res.json(getDailyOperationDetail(getDb(), extractBearerToken(req), id));
});

apiRouter.post('/operations', (req, res) => {
  res.status(201).json(createDailyOperation(getDb(), extractBearerToken(req), req.body));
});

apiRouter.put('/operations/:id', (req, res) => {
  const id = parseIntId(req.params.id, 'العملية اليومية');
  res.json(updateDailyOperation(getDb(), extractBearerToken(req), id, req.body));
});

apiRouter.delete('/operations/:id', (req, res) => {
  const id = parseIntId(req.params.id, 'العملية اليومية');
  softDeleteDailyOperation(getDb(), extractBearerToken(req), id);
  res.json({ success: true });
});

apiRouter.post('/operations/:id/attachments', (req, res) => {
  const id = parseIntId(req.params.id, 'العملية اليومية');
  res.status(201).json(
    uploadOperationAttachment(getDb(), paths, extractBearerToken(req), {
      ...req.body,
      operation_id: id,
    })
  );
});

apiRouter.get('/operations/attachments/:attachmentId', (req, res) => {
  const attachmentId = parseIntId(req.params.attachmentId, 'المرفق');
  res.json(readOperationAttachment(getDb(), paths, extractBearerToken(req), attachmentId));
});

apiRouter.delete('/operations/attachments/:attachmentId', (req, res) => {
  const attachmentId = parseIntId(req.params.attachmentId, 'المرفق');
  deleteOperationAttachment(getDb(), paths, extractBearerToken(req), attachmentId);
  res.json({ success: true });
});

// Phase 4: Meetings & Tasks
apiRouter.get('/meetings', (req, res) => {
  res.json(
    listMeetings(getDb(), extractBearerToken(req), {
      search: typeof req.query.search === 'string' ? req.query.search : undefined,
      page: Number(req.query.page ?? 1),
      pageSize: Number(req.query.pageSize ?? 25),
    })
  );
});

apiRouter.get('/meetings/:id', (req, res) => {
  const id = parseIntId(req.params.id, 'الاجتماع');
  res.json(getMeetingDetail(getDb(), extractBearerToken(req), id));
});

apiRouter.post('/meetings', (req, res) => {
  res.status(201).json(createMeeting(getDb(), extractBearerToken(req), req.body));
});

apiRouter.put('/meetings/:id', (req, res) => {
  const id = parseIntId(req.params.id, 'الاجتماع');
  res.json(updateMeeting(getDb(), extractBearerToken(req), id, req.body));
});

apiRouter.delete('/meetings/:id', (req, res) => {
  const id = parseIntId(req.params.id, 'الاجتماع');
  softDeleteMeeting(getDb(), extractBearerToken(req), id);
  res.json({ success: true });
});

apiRouter.post('/meetings/:id/attachments', (req, res) => {
  const id = parseIntId(req.params.id, 'الاجتماع');
  res.status(201).json(
    uploadMeetingAttachment(getDb(), paths, extractBearerToken(req), {
      ...req.body,
      meeting_id: id,
    })
  );
});

apiRouter.get('/meetings/attachments/:attachmentId', (req, res) => {
  const attachmentId = parseIntId(req.params.attachmentId, 'المرفق');
  res.json(readMeetingAttachment(getDb(), paths, extractBearerToken(req), attachmentId));
});

apiRouter.delete('/meetings/attachments/:attachmentId', (req, res) => {
  const attachmentId = parseIntId(req.params.attachmentId, 'المرفق');
  deleteMeetingAttachment(getDb(), paths, extractBearerToken(req), attachmentId);
  res.json({ success: true });
});

apiRouter.get('/tasks', (req, res) => {
  res.json(
    listTasks(getDb(), extractBearerToken(req), {
      search: typeof req.query.search === 'string' ? req.query.search : undefined,
      status: typeof req.query.status === 'string' ? (req.query.status as never) : 'all',
      priority: typeof req.query.priority === 'string' ? (req.query.priority as never) : 'all',
      overdueOnly: req.query.overdueOnly === 'true',
      page: Number(req.query.page ?? 1),
      pageSize: Number(req.query.pageSize ?? 25),
    })
  );
});

apiRouter.post('/tasks', (req, res) => {
  res.status(201).json(createTask(getDb(), extractBearerToken(req), req.body));
});

apiRouter.put('/tasks/:id', (req, res) => {
  const id = parseIntId(req.params.id, 'المهمة');
  res.json(updateTask(getDb(), extractBearerToken(req), id, req.body));
});

apiRouter.delete('/tasks/:id', (req, res) => {
  const id = parseIntId(req.params.id, 'المهمة');
  softDeleteTask(getDb(), extractBearerToken(req), id);
  res.json({ success: true });
});

// Phase 4: Safety Records
apiRouter.get('/safety', (req, res) => {
  res.json(
    listSafetyRecords(getDb(), extractBearerToken(req), {
      search: typeof req.query.search === 'string' ? req.query.search : undefined,
      recordType:
        typeof req.query.recordType === 'string' ? (req.query.recordType as never) : 'all',
      severity: typeof req.query.severity === 'string' ? (req.query.severity as never) : 'all',
      status: typeof req.query.status === 'string' ? (req.query.status as never) : 'all',
      page: Number(req.query.page ?? 1),
      pageSize: Number(req.query.pageSize ?? 25),
    })
  );
});

apiRouter.get('/safety/:id', (req, res) => {
  const id = parseIntId(req.params.id, 'سجل السلامة');
  res.json(getSafetyRecordDetail(getDb(), extractBearerToken(req), id));
});

apiRouter.post('/safety', (req, res) => {
  res.status(201).json(createSafetyRecord(getDb(), extractBearerToken(req), req.body));
});

apiRouter.put('/safety/:id', (req, res) => {
  const id = parseIntId(req.params.id, 'سجل السلامة');
  res.json(updateSafetyRecord(getDb(), extractBearerToken(req), id, req.body));
});

apiRouter.delete('/safety/:id', (req, res) => {
  const id = parseIntId(req.params.id, 'سجل السلامة');
  softDeleteSafetyRecord(getDb(), extractBearerToken(req), id);
  res.json({ success: true });
});

apiRouter.post('/safety/:id/attachments', (req, res) => {
  const id = parseIntId(req.params.id, 'سجل السلامة');
  res.status(201).json(
    uploadSafetyAttachment(getDb(), paths, extractBearerToken(req), {
      ...req.body,
      safety_record_id: id,
    })
  );
});

apiRouter.get('/safety/attachments/:attachmentId', (req, res) => {
  const attachmentId = parseIntId(req.params.attachmentId, 'المرفق');
  res.json(readSafetyAttachment(getDb(), paths, extractBearerToken(req), attachmentId));
});

apiRouter.delete('/safety/attachments/:attachmentId', (req, res) => {
  const attachmentId = parseIntId(req.params.attachmentId, 'المرفق');
  deleteSafetyAttachment(getDb(), paths, extractBearerToken(req), attachmentId);
  res.json({ success: true });
});

// Phase 5: Global Search, Official Reporting & Backup/Restore
apiRouter.get('/search', (req, res) => {
  res.json(
    globalSearch(
      getDb(),
      extractBearerToken(req),
      typeof req.query.q === 'string' ? req.query.q : '',
      typeof req.query.category === 'string'
        ? (req.query.category as GlobalSearchCategory)
        : 'all',
      typeof req.query.limit === 'string' ? Number(req.query.limit) : 8
    )
  );
});

apiRouter.post('/reports/preview', (req, res) => {
  res.json(
    buildOfficialReportHtml(
      getDb(),
      paths,
      extractBearerToken(req),
      req.body
    )
  );
});

apiRouter.post('/reports/pdf-audit', (req, res) => {
  recordPdfExportAudit(
    getDb(),
    extractBearerToken(req),
    req.body?.dataset,
    String(req.body?.reportNumber ?? ''),
    Number(req.body?.rowCount ?? 0)
  );
  res.json({ success: true });
});

apiRouter.post('/reports/excel', async (req, res, next) => {
  try {
    res.json(
      await exportModuleExcel(
        getDb(),
        paths,
        extractBearerToken(req),
        req.body
      )
    );
  } catch (err) {
    next(err);
  }
});

apiRouter.get('/backups', (req, res) => {
  res.json(listBackups(getDb(), paths, extractBearerToken(req)));
});

apiRouter.post('/backups', async (req, res, next) => {
  try {
    res.status(201).json(
      await createBackupArchive(
        getDb(),
        paths,
        { token: extractBearerToken(req) },
        {
          backupType: 'manual',
          targetDir: undefined,
          notes: req.body?.notes,
        }
      )
    );
  } catch (err) {
    next(err);
  }
});

apiRouter.post('/backups/verify', async (req, res, next) => {
  try {
    res.json(
      await verifyBackupArchive(
        getDb(),
        paths,
        extractBearerToken(req),
        req.body ?? {}
      )
    );
  } catch (err) {
    next(err);
  }
});

apiRouter.post('/backups/restore', async (req, res, next) => {
  try {
    const out = await restoreBackupArchive(
      dbHolder,
      paths,
      extractBearerToken(req),
      req.body ?? {}
    );
    syncLanServerWithSettings(getDb(), paths, logger);
    syncBackupScheduler(dbHolder, paths, logger);
    res.json(out);
  } catch (err) {
    next(err);
  }
});

apiRouter.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (err instanceof AppServiceError) {
    res.status(err.statusCode).json({
      message: err.message,
      code: err.code,
    });
    return;
  }
  logger.error('express.api', 'Unhandled API error', err);
  res.status(500).json({
    message: 'حدث خطأ داخلي في الخادم المحلي.',
    code: 'INTERNAL_ERROR',
  });
});

app.use('/api', apiRouter);

function assertLanPreviewEnabled(): void {
  const row = getDb()
    .prepare(`SELECT value FROM system_settings WHERE key = 'lan_server_enabled'`)
    .get() as { value: string } | undefined;
  if (!row || row.value !== '1') {
    throw new AppServiceError(
      'خدمة المشاركة عبر الشبكة المحلية (LAN) معطلة حالياً من إعدادات النظام.',
      403,
      'LAN_DISABLED'
    );
  }
}

// Also mount LAN printable datasheet & PDF endpoints on main HTTP server for preview/LAN access
app.get('/lan/sample/:sampleNumber/pdf', (req, res) => {
  try {
    assertLanPreviewEnabled();
    if (!verifyLanSampleShareToken(getDb(), req.params.sampleNumber, req.query.sig)) {
      throw new AppServiceError('رابط مشاركة العينة غير صالح أو تم إلغاؤه.', 403, 'LAN_SHARE_FORBIDDEN');
    }
    const pdf = generateSamplePdfBuffer(getDb(), paths, req.params.sampleNumber);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader(
      'Content-Disposition',
      `inline; filename="sample-${req.params.sampleNumber.replace(/[^a-zA-Z0-9._-]/g, '_')}.pdf"`
    );
    res.send(pdf);
  } catch (err) {
    if (err instanceof AppServiceError) {
      res.status(err.statusCode).send(err.message);
      return;
    }
    res.status(500).send('Internal Error');
  }
});

app.get('/lan/sample/:sampleNumber', (req, res) => {
  try {
    assertLanPreviewEnabled();
    if (!verifyLanSampleShareToken(getDb(), req.params.sampleNumber, req.query.sig)) {
      throw new AppServiceError('رابط مشاركة العينة غير صالح أو تم إلغاؤه.', 403, 'LAN_SHARE_FORBIDDEN');
    }
    const html = renderSampleLanHtml(getDb(), paths, req.params.sampleNumber);
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    // renderSampleLanHtml carries the per-response nonce CSP meta policy.
    res.send(html);
  } catch (err) {
    if (err instanceof AppServiceError) {
      res.status(err.statusCode).send(err.message);
      return;
    }
    res.status(500).send('Internal Error');
  }
});

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const port = Number(process.env.PORT) || 3000;
  const host = (process.env.PVT_BIND_HOST || '127.0.0.1').trim();
  app.listen(port, host, () => {
    logger.info('server', `PVT Administrative System listening on http://${host}:${port}`);
  });
}

startServer().catch((err) => {
  logger.error('server.bootstrap', 'Failed to start server', err);
  process.exit(1);
});
