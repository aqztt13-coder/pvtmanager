import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export interface DataPaths {
  dataDir: string;
  dbPath: string;
  attachmentsDir: string;
  labAttachmentsDir: string;
  hrFilesDir: string;
  equipmentFilesDir: string;
  inventorySdsDir: string;
  correspondenceFilesDir: string;
  reportsArchiveDir: string;
  operationsFilesDir: string;
  meetingsFilesDir: string;
  safetyFilesDir: string;
  brandingDir: string;
  logsDir: string;
  backupsDir: string;
  configPointerPath: string;
}

function getDefaultAppDataBase(): string {
  if (process.env.PVT_DATA_DIR && process.env.PVT_DATA_DIR.trim() !== '') {
    return path.resolve(process.env.PVT_DATA_DIR.trim());
  }
  if (process.platform === 'win32') {
    const appData =
      process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
    return path.join(appData, 'PVT_Administrative_System');
  }
  // Outside installation/src/dist directory on Linux/macOS dev environments
  const xdgConfig =
    process.env.XDG_DATA_HOME || path.join(os.homedir(), '.local', 'share');
  return path.join(xdgConfig, 'PVT_Administrative_System');
}

function getConfigPointerFile(baseDir: string): string {
  return path.join(baseDir, 'storage-location.json');
}

export function resolveDataPaths(overrideDataDir?: string): DataPaths {
  const defaultBase = getDefaultAppDataBase();
  const configPointerPath = getConfigPointerFile(defaultBase);

  let activeDataDir = overrideDataDir
    ? path.resolve(overrideDataDir)
    : defaultBase;

  if (!overrideDataDir && fs.existsSync(configPointerPath)) {
    try {
      const raw = fs.readFileSync(configPointerPath, 'utf8');
      const parsed = JSON.parse(raw) as { dataDir?: string };
      if (parsed.dataDir && typeof parsed.dataDir === 'string') {
        activeDataDir = path.resolve(parsed.dataDir);
      }
    } catch {
      activeDataDir = defaultBase;
    }
  }

  const attachmentsDir = path.join(activeDataDir, 'attachments');
  const labAttachmentsDir = path.join(attachmentsDir, 'lab');
  const hrFilesDir = path.join(attachmentsDir, 'hr_files');
  const equipmentFilesDir = path.join(attachmentsDir, 'equipment');
  const inventorySdsDir = path.join(attachmentsDir, 'sds');
  const correspondenceFilesDir = path.join(attachmentsDir, 'correspondence');
  const reportsArchiveDir = path.join(attachmentsDir, 'reports');
  const operationsFilesDir = path.join(attachmentsDir, 'operations');
  const meetingsFilesDir = path.join(attachmentsDir, 'meetings');
  const safetyFilesDir = path.join(attachmentsDir, 'safety');
  const brandingDir = path.join(attachmentsDir, 'branding');
  const logsDir = path.join(activeDataDir, 'logs');
  const backupsDir = path.join(activeDataDir, 'backups');
  const dbPath = path.join(activeDataDir, 'pvt_admin.db');

  fs.mkdirSync(defaultBase, { recursive: true });
  fs.mkdirSync(activeDataDir, { recursive: true });
  fs.mkdirSync(attachmentsDir, { recursive: true });
  fs.mkdirSync(labAttachmentsDir, { recursive: true });
  fs.mkdirSync(hrFilesDir, { recursive: true });
  fs.mkdirSync(equipmentFilesDir, { recursive: true });
  fs.mkdirSync(inventorySdsDir, { recursive: true });
  fs.mkdirSync(correspondenceFilesDir, { recursive: true });
  fs.mkdirSync(reportsArchiveDir, { recursive: true });
  fs.mkdirSync(operationsFilesDir, { recursive: true });
  fs.mkdirSync(meetingsFilesDir, { recursive: true });
  fs.mkdirSync(safetyFilesDir, { recursive: true });
  fs.mkdirSync(brandingDir, { recursive: true });
  fs.mkdirSync(logsDir, { recursive: true });
  fs.mkdirSync(backupsDir, { recursive: true });

  return {
    dataDir: activeDataDir,
    dbPath,
    attachmentsDir,
    labAttachmentsDir,
    hrFilesDir,
    equipmentFilesDir,
    inventorySdsDir,
    correspondenceFilesDir,
    reportsArchiveDir,
    operationsFilesDir,
    meetingsFilesDir,
    safetyFilesDir,
    brandingDir,
    logsDir,
    backupsDir,
    configPointerPath,
  };
}

export function saveCustomDataDirPointer(
  configPointerPath: string,
  newDataDir: string
): void {
  const resolved = path.resolve(newDataDir);
  fs.mkdirSync(path.dirname(configPointerPath), { recursive: true });
  fs.writeFileSync(
    configPointerPath,
    JSON.stringify({ dataDir: resolved, updatedAt: new Date().toISOString() }, null, 2),
    'utf8'
  );
}
