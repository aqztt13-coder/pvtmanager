import { app, BrowserWindow, dialog, ipcMain, session } from 'electron';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { openDatabase } from '../server/core/db/connection.ts';
import { runMigrations } from '../server/core/db/migrator.ts';
import { FileLogger } from '../server/core/logger.ts';
import { resolveDataPaths } from '../server/core/paths.ts';
import { isPathWithinDirectory } from '../server/core/security.ts';
import {
  stopBackupScheduler,
  syncBackupScheduler,
  type DbHolder,
} from '../server/core/services/backupService.ts';
import {
  stopLanServer,
  syncLanServerWithSettings,
} from '../server/core/services/lanServerService.ts';
import {
  assertPermission,
  resolveSessionContext,
} from '../server/core/services/rbacService.ts';
import {
  buildOfficialReportHtml,
  recordPdfExportAudit,
} from '../server/core/services/reportingService.ts';
import { AppServiceError, type ReportGenerateInput } from '../server/core/types.ts';
import { registerIpcHandlers } from './ipc/registerHandlers.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

let mainWindow: BrowserWindow | null = null;

function isAllowedNavigationUrl(
  targetUrl: string,
  devUrl?: string,
  packagedEntryPath?: string
): boolean {
  try {
    const target = new URL(targetUrl);
    if (target.protocol === 'file:') {
      if (!packagedEntryPath) return false;
      return path.resolve(fileURLToPath(target)) === path.resolve(packagedEntryPath);
    }
    if (devUrl) return target.origin === new URL(devUrl).origin;
  } catch {
    return false;
  }
  return false;
}

function createMainWindow(): void {
  const devUrl = process.env.ELECTRON_RENDERER_URL;
  const rendererDistDir = path.resolve(__dirname, '../../dist');
  const rendererEntryPath = path.join(rendererDistDir, 'index.html');

  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1080,
    minHeight: 720,
    title: 'نظام الإدارة المتكامل لشعبة الموائع المكمنية (PVT)',
    backgroundColor: '#0B192C',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
      devTools: !app.isPackaged,
    },
  });

  mainWindow.setMenuBarVisibility(false);
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (!isAllowedNavigationUrl(url, devUrl, rendererEntryPath)) {
      event.preventDefault();
    }
  });

  if (devUrl) {
    void mainWindow.loadURL(devUrl);
  } else {
    void mainWindow.loadFile(rendererEntryPath);
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

async function renderHtmlWithHiddenWindow<T>(
  html: string,
  action: (win: BrowserWindow) => Promise<T>
): Promise<T> {
  if (typeof html !== 'string' || Buffer.byteLength(html, 'utf8') > 10 * 1024 * 1024) {
    throw new AppServiceError('محتوى الطباعة غير صالح أو يتجاوز الحجم المسموح.', 400, 'INVALID_PRINT_HTML');
  }

  const nonce = crypto.randomBytes(18).toString('base64');
  // JSON-encode and neutralize '<' so attacker content cannot terminate the trusted script.
  const safeHtmlJson = JSON.stringify(html).replace(/</g, '\\u003c');
  const hostHtml = `<!doctype html>
<html lang="ar"><head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'nonce-${nonce}'; style-src 'unsafe-inline'; img-src data:; font-src data:; frame-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none';">
</head><body>
<iframe id="pvt-source" title="isolated print source" sandbox="allow-same-origin"></iframe>
<script nonce="${nonce}">
(() => {
  const rawHtml = ${safeHtmlJson};
  const source = document.getElementById('pvt-source');
  window.__pvtSanitizedReady = new Promise((resolve, reject) => {
    source.addEventListener('load', () => {
      try {
        const doc = source.contentDocument;
        if (!doc || !doc.documentElement) throw new Error('Unable to parse print document');

        const blocked = 'script,iframe,frame,frameset,object,embed,applet,base,link,meta[http-equiv]:not([http-equiv="Content-Security-Policy"]),form,input,button,select,textarea,video,audio,source,track';
        doc.querySelectorAll(blocked).forEach((node) => node.remove());

        doc.querySelectorAll('*').forEach((element) => {
          [...element.attributes].forEach((attribute) => {
            const name = attribute.name.toLowerCase();
            const value = attribute.value.trim();
            const lower = value.toLowerCase();
            if (name.startsWith('on') || ['srcdoc','srcset','action','formaction','poster','xlink:href'].includes(name)) {
              element.removeAttribute(attribute.name);
              return;
            }
            if (name === 'href') {
              if (!value.startsWith('#')) element.removeAttribute(attribute.name);
              return;
            }
            if (name === 'src') {
              if (element.tagName.toLowerCase() !== 'img' || !lower.startsWith('data:image/')) {
                element.removeAttribute(attribute.name);
              }
              return;
            }
            if (name === 'style' && /(url\\s*\\(|expression\\s*\\(|javascript:|behavior\\s*:|-moz-binding)/i.test(value)) {
              element.removeAttribute(attribute.name);
            }
          });
        });

        doc.querySelectorAll('style').forEach((style) => {
          style.textContent = (style.textContent || '')
            .replace(/@import[^;]+;?/gi, '')
            .replace(/url\\(([^)]*)\\)/gi, (_match, rawUrl) =>
              /^\\s*['"]?data:(?:image|font)\\//i.test(rawUrl) ? 'url(' + rawUrl + ')' : 'none'
            );
        });

        let head = doc.head;
        if (!head) {
          head = doc.createElement('head');
          doc.documentElement.insertBefore(head, doc.documentElement.firstChild);
        }
        doc.querySelectorAll('meta[http-equiv="Content-Security-Policy"]').forEach((node) => node.remove());
        const policy = doc.createElement('meta');
        policy.setAttribute('http-equiv', 'Content-Security-Policy');
        policy.setAttribute('content', "default-src 'none'; script-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; object-src 'none'; base-uri 'none'; form-action 'none';");
        head.insertBefore(policy, head.firstChild);

        const cleanRoot = document.importNode(doc.documentElement, true);
        document.replaceChild(cleanRoot, document.documentElement);
        resolve(true);
      } catch (error) {
        reject(error);
      }
    }, { once: true });

    // CSP is placed before all user content. The iframe has no script permission.
    source.srcdoc = '<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'none\'; style-src \'unsafe-inline\'; img-src data:; font-src data:; object-src \'none\'; base-uri \'none\'; form-action \'none\';">' + rawHtml;
  });
})();
</script></body></html>`;

  const printWin = new BrowserWindow({
    show: false,
    width: 1200,
    height: 900,
    webPreferences: {
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: true,
      allowRunningInsecureContent: false,
      devTools: false,
    },
  });

  printWin.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  printWin.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith('data:text/html')) event.preventDefault();
  });

  try {
    await printWin.loadURL(
      `data:text/html;charset=utf-8,${encodeURIComponent(hostHtml)}`
    );
    await printWin.webContents.executeJavaScript('window.__pvtSanitizedReady', true);
    return await action(printWin);
  } finally {
    if (!printWin.isDestroyed()) {
      printWin.destroy();
    }
  }
}

function toIpcError(
  logger: FileLogger,
  channel: string,
  err: unknown,
  fallbackMessage: string,
  fallbackCode: string
) {
  if (err instanceof AppServiceError) {
    return {
      ok: false as const,
      error: {
        message: err.message,
        code: err.code,
        statusCode: err.statusCode,
      },
    };
  }
  logger.error(`ipc.${channel}`, fallbackMessage, err);
  return {
    ok: false as const,
    error: {
      message: fallbackMessage,
      code: fallbackCode,
      statusCode: 500,
    },
  };
}

app.whenReady().then(() => {
  const devUrl = process.env.ELECTRON_RENDERER_URL;
  const rendererDistDir = path.resolve(__dirname, '../../dist');
  let devOrigin: string | null = null;
  if (devUrl) {
    try {
      devOrigin = new URL(devUrl).origin;
    } catch {
      devOrigin = null;
    }
  }

  // Enforce offline-only network isolation and packaged CSP headers
  session.defaultSession.webRequest.onBeforeRequest((details, callback) => {
    const url = details.url;
    if (url.startsWith('file://')) {
      try {
        const requestedPath = fileURLToPath(new URL(url));
        callback({ cancel: !isPathWithinDirectory(rendererDistDir, requestedPath) });
      } catch {
        callback({ cancel: true });
      }
      return;
    }
    if (
      url.startsWith('data:') ||
      url.startsWith('blob:') ||
      url.startsWith('devtools://') ||
      url.startsWith('chrome-extension://')
    ) {
      callback({ cancel: false });
      return;
    }
    if (devOrigin) {
      try {
        const parsed = new URL(url);
        if (
          parsed.origin === devOrigin ||
          ((parsed.protocol === 'ws:' || parsed.protocol === 'wss:') &&
            (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1'))
        ) {
          callback({ cancel: false });
          return;
        }
      } catch {
        // Fall through and cancel invalid URL
      }
    }
    callback({ cancel: true });
  });

  if (!devOrigin) {
    session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
      const responseHeaders = {
        ...details.responseHeaders,
        'Content-Security-Policy': [
          "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; frame-src 'self' blob: data:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none';",
        ],
        'X-Content-Type-Options': ['nosniff'],
        'Referrer-Policy': ['no-referrer'],
      };
      callback({ responseHeaders });
    });
  }

  // Store DB and attachments outside installation directory (%APPDATA%/PVT_Administrative_System)
  const defaultExternalDir = path.join(
    app.getPath('appData'),
    'PVT_Administrative_System'
  );
  process.env.PVT_DATA_DIR = process.env.PVT_DATA_DIR || defaultExternalDir;

  const paths = resolveDataPaths();
  const logger = new FileLogger(paths.dataDir);

  process.on('uncaughtException', (err) => {
    logger.error('electron.uncaughtException', 'Uncaught exception in main process', err);
  });
  process.on('unhandledRejection', (reason) => {
    logger.error('electron.unhandledRejection', 'Unhandled promise rejection', reason);
  });

  const dbHolder: DbHolder = {
    current: openDatabase(paths.dbPath),
  };
  runMigrations(dbHolder.current, logger);
  const sessionCleanupTimer = setInterval(() => {
    try {
      dbHolder.current
        .prepare('DELETE FROM sessions WHERE expires_at <= ?')
        .run(new Date().toISOString());
    } catch (error) {
      logger.warn('auth.sessions', 'Periodic expired-session cleanup failed', error);
    }
  }, 15 * 60 * 1000);
  sessionCleanupTimer.unref();
  app.on('before-quit', () => clearInterval(sessionCleanupTimer));

  syncLanServerWithSettings(dbHolder.current, paths, logger);
  syncBackupScheduler(dbHolder, paths, logger);

  registerIpcHandlers(ipcMain, dbHolder, paths, logger, {
    onSettingsChanged: () => {
      syncLanServerWithSettings(dbHolder.current, paths, logger);
      syncBackupScheduler(dbHolder, paths, logger);
    },
    onRestored: () => {
      syncLanServerWithSettings(dbHolder.current, paths, logger);
      syncBackupScheduler(dbHolder, paths, logger);
    },
  });

  ipcMain.handle('system:pickDirectory', async (_event: unknown, token: string) => {
    try {
      const ctx = resolveSessionContext(dbHolder.current, token, {
        allowLocked: false,
      });
      if (
        !ctx.permissions.includes('settings.manage') &&
        !ctx.permissions.includes('backup.manage')
      ) {
        throw new AppServiceError(
          'ليس لديك الصلاحية الكافية لاختيار مسار المجلد.',
          403,
          'FORBIDDEN'
        );
      }
      if (!mainWindow) {
        return { ok: true, data: null };
      }
      const result = await dialog.showOpenDialog(mainWindow, {
        title: 'اختر مجلد الحفظ',
        properties: ['openDirectory', 'createDirectory'],
      });
      if (result.canceled || result.filePaths.length === 0) {
        return { ok: true, data: null };
      }
      return { ok: true, data: result.filePaths[0] };
    } catch (err) {
      return toIpcError(
        logger,
        'system:pickDirectory',
        err,
        'تعذر فتح نافذة اختيار المجلد.',
        'PICK_DIRECTORY_FAILED'
      );
    }
  });

  ipcMain.handle('system:pickBackupFile', async (_event: unknown, token: string) => {
    try {
      const ctx = resolveSessionContext(dbHolder.current, token, {
        allowLocked: false,
      });
      if (
        !ctx.permissions.includes('backup.view') &&
        !ctx.permissions.includes('backup.manage')
      ) {
        throw new AppServiceError(
          'ليس لديك الصلاحية الكافية لاختيار ملف النسخة الاحتياطية.',
          403,
          'FORBIDDEN'
        );
      }
      if (!mainWindow) {
        return { ok: true, data: null };
      }
      const result = await dialog.showOpenDialog(mainWindow, {
        title: 'اختر ملف النسخة الاحتياطية (ZIP)',
        properties: ['openFile'],
        filters: [{ name: 'أرشيف النسخ الاحتياطية (ZIP)', extensions: ['zip'] }],
      });
      if (result.canceled || result.filePaths.length === 0) {
        return { ok: true, data: null };
      }
      return { ok: true, data: result.filePaths[0] };
    } catch (err) {
      return toIpcError(
        logger,
        'system:pickBackupFile',
        err,
        'تعذر فتح نافذة اختيار ملف النسخة الاحتياطية.',
        'PICK_BACKUP_FILE_FAILED'
      );
    }
  });

  ipcMain.handle(
    'reports:renderPdf',
    async (_event: unknown, token: string, input: ReportGenerateInput) => {
      try {
        const preview = buildOfficialReportHtml(
          dbHolder.current,
          paths,
          token,
          input
        );
        const pdfBuffer = await renderHtmlWithHiddenWindow(
          preview.html,
          async (win) =>
            win.webContents.printToPDF({
              printBackground: true,
              pageSize: 'A4',
              landscape: preview.orientation === 'landscape',
            })
        );
        recordPdfExportAudit(
          dbHolder.current,
          token,
          input.dataset,
          preview.reportNumber,
          preview.rowCount
        );
        return {
          ok: true,
          data: {
            filename: preview.suggestedFilename,
            mimeType: 'application/pdf' as const,
            base64Data: pdfBuffer.toString('base64'),
          },
        };
      } catch (err) {
        return toIpcError(
          logger,
          'reports:renderPdf',
          err,
          'تعذر إنشاء ملف PDF الرسمي.',
          'PDF_RENDER_FAILED'
        );
      }
    }
  );

  ipcMain.handle(
    'reports:printHtml',
    async (_event: unknown, token: string, html: string) => {
      try {
        assertPermission(dbHolder.current, token, 'reports_export.view');
        if (!html || typeof html !== 'string') {
          throw new AppServiceError('محتوى الطباعة غير صالح.', 400, 'INVALID_HTML');
        }
        await renderHtmlWithHiddenWindow(
          html,
          (win) =>
            new Promise<void>((resolve, reject) => {
              win.webContents.print(
                { silent: false, printBackground: true },
                (success, failureReason) => {
                  if (success || failureReason === 'cancelled') {
                    resolve();
                  } else {
                    reject(new Error(failureReason || 'Print failed'));
                  }
                }
              );
            })
        );
        return { ok: true, data: { printed: true } };
      } catch (err) {
        return toIpcError(
          logger,
          'reports:printHtml',
          err,
          'تعذر إرسال التقرير إلى الطابعة.',
          'PRINT_FAILED'
        );
      }
    }
  );

  createMainWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow();
    }
  });
});

app.on('window-all-closed', () => {
  stopBackupScheduler();
  stopLanServer();
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
