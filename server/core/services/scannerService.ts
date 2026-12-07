import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { promisify } from 'node:util';
import type { SqliteDb } from '../db/connection.ts';
import type { DataPaths } from '../paths.ts';
import { resolveConfinedPath, wrapJpegAsPdfBuffer } from '../security.ts';
import {
  AppServiceError,
  type ScannerColorMode,
  type ScannerOutputFormat,
  type WiaCapabilitiesResponse,
  type WiaScannerDevice,
  type WiaScanResult,
} from '../types.ts';
import { assertPermission } from './rbacService.ts';

const execFileAsync = promisify(execFile);

const LIST_WIA_SCRIPT = `
$ErrorActionPreference = 'Stop'
try {
  $dm = New-Object -ComObject WIA.DeviceManager
  $list = @()
  foreach ($info in $dm.DeviceInfos) {
    if ($info.Type -eq 1) {
      $name = ''
      $mfg = ''
      try { $name = [string]$info.Properties('Name').Value } catch {}
      try { $mfg = [string]$info.Properties('Manufacturer').Value } catch {}
      $list += [PSCustomObject]@{
        id = [string]$info.DeviceID
        name = if ($name) { $name } else { [string]$info.DeviceID }
        manufacturer = $mfg
      }
    }
  }
  if ($list.Count -eq 0) { '[]' } else { $list | ConvertTo-Json -Compress }
} catch {
  '[]'
}
`;

const SCAN_WIA_SCRIPT = `
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$devId = $env:PVT_WIA_DEVICE_ID
$dpi = [int]$env:PVT_WIA_DPI
$intent = [int]$env:PVT_WIA_INTENT
$outPath = $env:PVT_WIA_OUT_PATH
$wantPng = $env:PVT_WIA_FORMAT -eq 'png'

$dm = New-Object -ComObject WIA.DeviceManager
$targetInfo = $null
foreach ($info in $dm.DeviceInfos) {
  if ($info.Type -eq 1) {
    if (-not $devId -or [string]$info.DeviceID -eq $devId) {
      $targetInfo = $info
      break
    }
  }
}
if ($null -eq $targetInfo) {
  throw 'NO_SCANNER_FOUND'
}

$device = $targetInfo.Connect()
$item = $device.Items(1)
try { $item.Properties('6146').Value = $intent } catch {}
try { $item.Properties('6147').Value = $dpi } catch {}
try { $item.Properties('6148').Value = $dpi } catch {}

# Transfer as BMP ({B96B3CAB-0728-11D3-9D7B-0000F81EF32E}) then re-encode cleanly via System.Drawing
$wiaImg = $item.Transfer('{B96B3CAB-0728-11D3-9D7B-0000F81EF32E}')
$bytes = [byte[]]$wiaImg.FileData.BinaryData
$ms = New-Object System.IO.MemoryStream(,$bytes)
try {
  $bmp = [System.Drawing.Image]::FromStream($ms)
  try {
    if ($wantPng) {
      $bmp.Save($outPath, [System.Drawing.Imaging.ImageFormat]::Png)
    } else {
      $bmp.Save($outPath, [System.Drawing.Imaging.ImageFormat]::Jpeg)
    }
  } finally {
    $bmp.Dispose()
  }
} finally {
  $ms.Dispose()
}
`;

export async function listWiaScanners(
  db: SqliteDb,
  token: string | undefined
): Promise<WiaCapabilitiesResponse> {
  assertPermission(db, token, 'correspondence.view');

  if (process.platform !== 'win32') {
    return {
      platform: process.platform,
      wiaSupported: false,
      scanners: [],
      messageAr:
        'المسح الضوئي المباشر عبر واجهة Windows WIA متاح عند تشغيل التطبيق على نظام Windows. يمكنك استيراد الملفات الممسوحة مسبقاً (PDF أو صور) من الحاسوب مباشرة.',
    };
  }

  try {
    const { stdout } = await execFileAsync(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-STA', '-Command', LIST_WIA_SCRIPT],
      { timeout: 15000, windowsHide: true }
    );
    const trimmed = (stdout ?? '').trim();
    let parsed: WiaScannerDevice[] = [];
    if (trimmed) {
      const jsonVal = JSON.parse(trimmed) as WiaScannerDevice | WiaScannerDevice[];
      parsed = Array.isArray(jsonVal) ? jsonVal : [jsonVal];
    }
    return {
      platform: process.platform,
      wiaSupported: true,
      scanners: parsed.filter((d) => d && typeof d.id === 'string'),
      messageAr:
        parsed.length > 0
          ? `تم العثور على ${parsed.length} ماسح ضوئي متصل وجاهز للعمل دون إنترنت.`
          : 'لم يتم العثور على أي ماسح ضوئي متصل عبر Windows WIA. تحقق من توصيل الجهاز أو استخدم الاستيراد المحلي الفوري.',
    };
  } catch {
    return {
      platform: process.platform,
      wiaSupported: true,
      scanners: [],
      messageAr:
        'تعذر الاستعلام عن أجهزة المسح الضوئي WIA حالياً. يمكنك استخدام خيار الاستيراد المحلي المباشر كبديل فوري.',
    };
  }
}

export async function scanFromWiaDevice(
  db: SqliteDb,
  paths: DataPaths,
  token: string | undefined,
  input: {
    deviceId?: string;
    dpi?: number;
    colorMode?: ScannerColorMode;
    outputFormat?: ScannerOutputFormat;
  }
): Promise<WiaScanResult> {
  assertPermission(db, token, 'correspondence.create');

  if (process.platform !== 'win32') {
    throw new AppServiceError(
      'المسح المباشر عبر WIA غير متاح خارج بيئة Windows. الرجاء استخدام الاستيراد المحلي لملف المسح الضوئي.',
      400,
      'WIA_PLATFORM_UNSUPPORTED'
    );
  }

  const deviceId = (input.deviceId ?? '').trim();
  if (deviceId && !/^[A-Za-z0-9{}\-_.:\\]{1,120}$/.test(deviceId)) {
    throw new AppServiceError('معرف جهاز المسح الضوئي غير صالح.', 400, 'INVALID_DEVICE_ID');
  }

  const dpi = input.dpi === 150 || input.dpi === 600 ? input.dpi : 300;
  const colorMode: ScannerColorMode =
    input.colorMode === 'grayscale' || input.colorMode === 'bw'
      ? input.colorMode
      : 'color';
  const outputFormat: ScannerOutputFormat =
    input.outputFormat === 'png' || input.outputFormat === 'jpg'
      ? input.outputFormat
      : 'pdf';

  // WIA Current Intent: 1 = Color, 2 = Grayscale, 4 = Black & White
  const wiaIntent = colorMode === 'color' ? '1' : colorMode === 'grayscale' ? '2' : '4';
  const tempExt = outputFormat === 'png' ? '.png' : '.jpg';
  const tempFile = resolveConfinedPath(
    paths.correspondenceFilesDir,
    `.wia_tmp_${crypto.randomUUID()}${tempExt}`
  );

  try {
    await execFileAsync(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-STA', '-Command', SCAN_WIA_SCRIPT],
      {
        timeout: 60000,
        windowsHide: true,
        env: {
          ...process.env,
          PVT_WIA_DEVICE_ID: deviceId,
          PVT_WIA_DPI: String(dpi),
          PVT_WIA_INTENT: wiaIntent,
          PVT_WIA_FORMAT: outputFormat === 'png' ? 'png' : 'jpg',
          PVT_WIA_OUT_PATH: tempFile,
        },
      }
    );

    if (!fs.existsSync(tempFile)) {
      throw new AppServiceError(
        'لم يُنتج الماسح الضوئي ملف صورة. تأكد من وضع الورقة وجاهزية السكنر.',
        500,
        'SCAN_EMPTY_OUTPUT'
      );
    }

    const rawBuffer = fs.readFileSync(tempFile);
    if (rawBuffer.length === 0) {
      throw new AppServiceError('الملف الناتج عن المسح الضوئي فارغ.', 500, 'SCAN_EMPTY_OUTPUT');
    }

    const timestampTag = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    if (outputFormat === 'pdf') {
      const pdfBuffer = wrapJpegAsPdfBuffer(rawBuffer);
      return {
        filename: `scan_${timestampTag}.pdf`,
        mimeType: 'application/pdf',
        sizeBytes: pdfBuffer.length,
        base64: pdfBuffer.toString('base64'),
      };
    }

    return {
      filename: `scan_${timestampTag}.${outputFormat}`,
      mimeType: outputFormat === 'png' ? 'image/png' : 'image/jpeg',
      sizeBytes: rawBuffer.length,
      base64: rawBuffer.toString('base64'),
    };
  } catch (error) {
    if (error instanceof AppServiceError) throw error;
    const msg = error instanceof Error ? error.message : String(error);
    if (msg.includes('NO_SCANNER_FOUND')) {
      throw new AppServiceError(
        'لم يتم العثور على ماسح ضوئي متصل عبر WIA. يمكنك الاستيراد من ملف محلي كبديل فوري.',
        404,
        'NO_SCANNER_FOUND'
      );
    }
    throw new AppServiceError(
      'فشل المسح الضوئي عبر Windows WIA. تحقق من تعريف السكنر وتغذية الورق أو استخدم الاستيراد المحلي.',
      500,
      'WIA_SCAN_FAILED'
    );
  } finally {
    if (fs.existsSync(tempFile)) {
      try {
        fs.unlinkSync(tempFile);
      } catch {
        // ignore cleanup failure
      }
    }
  }
}
