import { app, BrowserWindow, dialog, ipcMain } from 'electron';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDatabase } from '../server/core/db/connection.js';
import { runMigrations } from '../server/core/db/migrator.js';
import { FileLogger } from '../server/core/logger.js';
import { resolveDataPaths } from '../server/core/paths.js';
import { stopBackupScheduler, syncBackupScheduler, } from '../server/core/services/backupService.js';
import { stopLanServer, syncLanServerWithSettings, } from '../server/core/services/lanServerService.js';
import { buildOfficialReportHtml, recordPdfExportAudit, } from '../server/core/services/reportingService.js';
import { AppServiceError } from '../server/core/types.js';
import { registerIpcHandlers } from './ipc/registerHandlers.js';
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
let mainWindow = null;
function createMainWindow() {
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
        },
    });
    mainWindow.setMenuBarVisibility(false);
    const devUrl = process.env.ELECTRON_RENDERER_URL;
    if (devUrl) {
        void mainWindow.loadURL(devUrl);
    }
    else {
        void mainWindow.loadFile(path.join(__dirname, '..', '..', 'dist', 'index.html'));
    }
    mainWindow.on('closed', () => {
        mainWindow = null;
    });
}
async function renderHtmlWithHiddenWindow(html, action) {
    const printWin = new BrowserWindow({
        show: false,
        width: 1200,
        height: 900,
        webPreferences: {
            sandbox: true,
            contextIsolation: true,
            nodeIntegration: false,
            webSecurity: true,
        },
    });
    try {
        await printWin.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
        return await action(printWin);
    }
    finally {
        if (!printWin.isDestroyed()) {
            printWin.destroy();
        }
    }
}
app.whenReady().then(() => {
    // Store DB and attachments outside installation directory (%APPDATA%/PVT_Administrative_System)
    const defaultExternalDir = path.join(app.getPath('appData'), 'PVT_Administrative_System');
    process.env.PVT_DATA_DIR = process.env.PVT_DATA_DIR || defaultExternalDir;
    const paths = resolveDataPaths();
    const logger = new FileLogger(paths.dataDir);
    process.on('uncaughtException', (err) => {
        logger.error('electron.uncaughtException', 'Uncaught exception in main process', err);
    });
    process.on('unhandledRejection', (reason) => {
        logger.error('electron.unhandledRejection', 'Unhandled promise rejection', reason);
    });
    const dbHolder = {
        current: openDatabase(paths.dbPath),
    };
    runMigrations(dbHolder.current, logger);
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
    ipcMain.handle('system:pickDirectory', async () => {
        if (!mainWindow)
            return null;
        const result = await dialog.showOpenDialog(mainWindow, {
            title: 'اختر مجلد الحفظ',
            properties: ['openDirectory', 'createDirectory'],
        });
        if (result.canceled || result.filePaths.length === 0) {
            return null;
        }
        return result.filePaths[0];
    });
    ipcMain.handle('system:pickBackupFile', async () => {
        if (!mainWindow)
            return null;
        const result = await dialog.showOpenDialog(mainWindow, {
            title: 'اختر ملف النسخة الاحتياطية (ZIP)',
            properties: ['openFile'],
            filters: [{ name: 'أرشيف النسخ الاحتياطية (ZIP)', extensions: ['zip'] }],
        });
        if (result.canceled || result.filePaths.length === 0) {
            return null;
        }
        return result.filePaths[0];
    });
    ipcMain.handle('reports:renderPdf', async (_event, token, input) => {
        try {
            const preview = buildOfficialReportHtml(dbHolder.current, paths, token, input);
            const pdfBuffer = await renderHtmlWithHiddenWindow(preview.html, async (win) => win.webContents.printToPDF({
                printBackground: true,
                pageSize: 'A4',
                landscape: preview.orientation === 'landscape',
            }));
            recordPdfExportAudit(dbHolder.current, token, input.dataset, preview.reportNumber, preview.rowCount);
            return {
                ok: true,
                data: {
                    filename: preview.suggestedFilename,
                    mimeType: 'application/pdf',
                    base64Data: pdfBuffer.toString('base64'),
                },
            };
        }
        catch (err) {
            if (err instanceof AppServiceError) {
                return {
                    ok: false,
                    error: {
                        message: err.message,
                        code: err.code,
                        statusCode: err.statusCode,
                    },
                };
            }
            logger.error('ipc.reports:renderPdf', 'PDF generation error', err);
            return {
                ok: false,
                error: {
                    message: 'تعذر إنشاء ملف PDF الرسمي.',
                    code: 'PDF_RENDER_FAILED',
                    statusCode: 500,
                },
            };
        }
    });
    ipcMain.handle('reports:printHtml', async (_event, token, html) => {
        try {
            if (!html || typeof html !== 'string') {
                throw new AppServiceError('محتوى الطباعة غير صالح.', 400, 'INVALID_HTML');
            }
            await renderHtmlWithHiddenWindow(html, (win) => new Promise((resolve, reject) => {
                win.webContents.print({ silent: false, printBackground: true }, (success, failureReason) => {
                    if (success || failureReason === 'cancelled') {
                        resolve();
                    }
                    else {
                        reject(new Error(failureReason || 'Print failed'));
                    }
                });
            }));
            return { ok: true, data: { printed: true, tokenProvided: Boolean(token) } };
        }
        catch (err) {
            if (err instanceof AppServiceError) {
                return {
                    ok: false,
                    error: {
                        message: err.message,
                        code: err.code,
                        statusCode: err.statusCode,
                    },
                };
            }
            logger.error('ipc.reports:printHtml', 'HTML print error', err);
            return {
                ok: false,
                error: {
                    message: 'تعذر إرسال التقرير إلى الطابعة.',
                    code: 'PRINT_FAILED',
                    statusCode: 500,
                },
            };
        }
    });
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
