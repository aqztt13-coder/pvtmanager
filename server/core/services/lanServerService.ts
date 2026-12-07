import crypto from 'node:crypto';
import http from 'node:http';
import https from 'node:https';
import fs from 'node:fs';
import os from 'node:os';
import type { SqliteDb } from '../db/connection.ts';
import type { FileLogger } from '../logger.ts';
import type { DataPaths } from '../paths.ts';
import { AppServiceError, type SampleCustodyLog, type SampleRecord } from '../types.ts';
import { getPublicBranding } from './settingsService.ts';

let lanServer: http.Server | https.Server | null = null;
let activeLanPort: number | null = null;

export function getLanIpv4Addresses(): string[] {
  const ifaces = os.networkInterfaces();
  const addresses: string[] = [];
  for (const entries of Object.values(ifaces)) {
    if (!entries) continue;
    for (const info of entries) {
      if (info.family === 'IPv4' && !info.internal && info.address) {
        addresses.push(info.address);
      }
    }
  }
  return addresses;
}

function getLanProtocol(): 'http' | 'https' {
  return process.env.PVT_LAN_TLS_CERT_FILE && process.env.PVT_LAN_TLS_KEY_FILE ? 'https' : 'http';
}

function getLanBindHost(): string {
  const configured = process.env.PVT_LAN_BIND_HOST?.trim();
  if (configured) return configured;
  // Bind to one active LAN address rather than every network interface by default.
  return getLanIpv4Addresses()[0] ?? '127.0.0.1';
}

export function buildLanBaseUrls(port: number): string[] {
  const protocol = getLanProtocol();
  const bindHost = getLanBindHost();
  if (bindHost === '0.0.0.0' || bindHost === '::') {
    return getLanIpv4Addresses().map((ip) => `${protocol}://${ip}:${port}`);
  }
  return [`${protocol}://${bindHost}:${port}`];
}

function writeLanShareSecret(db: SqliteDb, secret: string): void {
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO system_settings (key, value, updated_at, updated_by)
    VALUES ('lan_share_secret', ?, ?, NULL)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value,
      updated_at = excluded.updated_at, updated_by = NULL
  `).run(secret, now);
}

function getLanShareSecret(db: SqliteDb): string {
  const row = db.prepare(`SELECT value FROM system_settings WHERE key = 'lan_share_secret'`)
    .get() as { value: string } | undefined;
  if (row && /^[a-f0-9]{64}$/i.test(row.value)) return row.value;
  const secret = crypto.randomBytes(32).toString('hex');
  writeLanShareSecret(db, secret);
  return secret;
}

function sampleNonceSettingKey(sampleNumber: string): string {
  const id = crypto.createHash('sha256').update(sampleNumber, 'utf8').digest('hex');
  return 'lan_share_nonce_' + id;
}

function getLanSampleNonce(db: SqliteDb, sampleNumber: string, create: boolean): string | null {
  const key = sampleNonceSettingKey(sampleNumber);
  const row = db.prepare('SELECT value FROM system_settings WHERE key = ?').get(key) as
    | { value: string }
    | undefined;
  if (row && /^[a-f0-9]{64}$/i.test(row.value)) return row.value;
  if (!create) return null;

  const nonce = crypto.randomBytes(32).toString('hex');
  db.prepare(
    "INSERT INTO system_settings (key, value, updated_at, updated_by) VALUES (?, ?, ?, NULL) " +
    "ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at, updated_by = NULL"
  ).run(key, nonce, new Date().toISOString());
  return nonce;
}

function signLanSampleNumber(secret: string, sampleNumber: string, nonce: string): string {
  return crypto.createHmac('sha256', secret)
    .update(sampleNumber + '\0' + nonce, 'utf8')
    .digest('hex');
}

export function createLanSampleShareToken(db: SqliteDb, sampleNumber: string): string {
  const nonce = getLanSampleNonce(db, sampleNumber, true);
  if (!nonce) throw new AppServiceError('تعذر إنشاء رمز مشاركة العينة.', 500, 'LAN_TOKEN_CREATE_FAILED');
  return signLanSampleNumber(getLanShareSecret(db), sampleNumber, nonce);
}

export function verifyLanSampleShareToken(db: SqliteDb, sampleNumber: string, suppliedToken: unknown): boolean {
  if (typeof suppliedToken !== 'string' || !/^[a-f0-9]{64}$/i.test(suppliedToken)) return false;
  const nonce = getLanSampleNonce(db, sampleNumber, false);
  if (!nonce) return false;
  const expected = Buffer.from(signLanSampleNumber(getLanShareSecret(db), sampleNumber, nonce), 'hex');
  const supplied = Buffer.from(suppliedToken, 'hex');
  return supplied.length === expected.length && crypto.timingSafeEqual(expected, supplied);
}

export function buildLanSampleShareUrl(db: SqliteDb, baseUrl: string, sampleNumber: string): string {
  const token = createLanSampleShareToken(db, sampleNumber);
  return baseUrl + '/lan/sample/' + encodeURIComponent(sampleNumber) + '?sig=' + token;
}

function rotateLanShareSecret(db: SqliteDb): void {
  writeLanShareSecret(db, crypto.randomBytes(32).toString('hex'));
}

function refreshStoredSampleQrLinks(db: SqliteDb, port: number | null): void {
  const rows = db.prepare(`
    SELECT id, sample_number, qr_payload_json FROM samples
    WHERE qr_enabled = 1 AND deleted_at IS NULL
      AND qr_payload_json IS NOT NULL AND qr_payload_json != ''
  `).all() as Array<{ id: number; sample_number: string; qr_payload_json: string }>;
  const baseUrl = port === null ? null : buildLanBaseUrls(port)[0];
  const secret = baseUrl ? getLanShareSecret(db) : null;
  const update = db.prepare(`UPDATE samples SET qr_payload_json = ? WHERE id = ?`);

  db.transaction(() => {
    for (const row of rows) {
      try {
        const payload = JSON.parse(row.qr_payload_json) as Record<string, unknown>;
        if (!payload || payload.sys !== 'PVT-LAB-IRAQ' || payload.sample_number !== row.sample_number) continue;
        if (baseUrl && secret) {
          payload.lan_pdf_url = baseUrl + '/lan/sample/' + encodeURIComponent(row.sample_number) +
            '?sig=' + createLanSampleShareToken(db, row.sample_number);
        } else {
          delete payload.lan_pdf_url;
        }
        const next = JSON.stringify(payload);
        if (next !== row.qr_payload_json) update.run(next, row.id);
      } catch {
        // Leave malformed legacy QR payloads untouched.
      }
    }
  })();
}

function escapeHtml(raw: unknown): string {
  const text = raw === null || raw === undefined ? '' : String(raw);
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function escapePdfAscii(raw: unknown): string {
  const text = raw === null || raw === undefined ? '-' : String(raw);
  // Helvetica PDF WinAnsi built-in font renders ASCII reliably; replace non-ASCII cleanly
  const asciiSafe = text.replace(/[^\x20-\x7E]/g, ' ').replace(/\s+/g, ' ').trim();
  const val = asciiSafe || '-';
  return val.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

function getSampleByNumberForLan(
  db: SqliteDb,
  sampleNumber: string
): { sample: SampleRecord; custody: SampleCustodyLog[] } {
  const cleaned = sampleNumber.trim();
  if (!cleaned) {
    throw new AppServiceError('رقم العينة غير محدد.', 400, 'INVALID_SAMPLE_NUMBER');
  }

  const sample = db
    .prepare(
      `
      SELECT s.*, f.name AS field_name, f.code AS field_code,
             w.well_name, w.well_code
      FROM samples s
      JOIN fields f ON f.id = s.field_id
      JOIN wells w ON w.id = s.well_id
      WHERE s.sample_number = ? COLLATE NOCASE AND s.deleted_at IS NULL
    `
    )
    .get(cleaned) as SampleRecord | undefined;

  if (!sample) {
    throw new AppServiceError('لم يتم العثور على العينة المطلوبة.', 404, 'SAMPLE_NOT_FOUND');
  }

  const custody = db
    .prepare(
      `
      SELECT id, sample_id, stage, from_location, to_location, responsible_person,
             transfer_timestamp, notes, recorded_by, created_at
      FROM sample_custody_logs
      WHERE sample_id = ?
      ORDER BY transfer_timestamp DESC, id DESC
    `
    )
    .all(sample.id) as SampleCustodyLog[];

  return { sample, custody };
}

const QC_LABELS_AR: Record<string, string> = {
  pending: 'قيد الانتظار',
  passed: 'ناجح / معتمد',
  failed: 'فاشل / مرفوض',
};

const CUSTODY_STAGE_AR: Record<string, string> = {
  received: 'استلام العينة',
  moved_to_lab: 'نقل إلى المختبر',
  transferred: 'مناقلة داخلية',
  returned_to_field: 'إعادة إلى الحقل',
  disposed: 'إتلاف / تصريف نظامي',
};

export function renderSampleLanHtml(
  db: SqliteDb,
  paths: DataPaths,
  sampleNumber: string
): string {
  const { sample, custody } = getSampleByNumberForLan(db, sampleNumber);
  const branding = getPublicBranding(db, paths);
  const encodedNum = encodeURIComponent(sample.sample_number);
  const shareToken = createLanSampleShareToken(db, sample.sample_number);
  const printNonce = crypto.randomBytes(18).toString('base64');

  const custodyRows =
    custody.length > 0
      ? custody
          .map(
            (c) => `
          <tr>
            <td>${escapeHtml(CUSTODY_STAGE_AR[c.stage] ?? c.stage)}</td>
            <td>${escapeHtml(c.from_location || '—')}</td>
            <td>${escapeHtml(c.to_location || '—')}</td>
            <td>${escapeHtml(c.responsible_person)}</td>
            <td dir="ltr">${escapeHtml(c.transfer_timestamp.slice(0, 16).replace('T', ' '))}</td>
            <td>${escapeHtml(c.notes || '—')}</td>
          </tr>
        `
          )
          .join('')
      : `<tr><td colspan="6" style="text-align:center;color:#64748b;">لا توجد حركات حيازة مسجلة بعد</td></tr>`;

  return `<!doctype html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'nonce-${printNonce}'; style-src 'unsafe-inline'; img-src data:; font-src data:; object-src 'none'; base-uri 'none'; form-action 'none';" />
  <title>بطاقة بيانات العينة ${escapeHtml(sample.sample_number)}</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 24px;
      font-family: 'Segoe UI', Tahoma, Arial, sans-serif;
      background: #f1f5f9;
      color: #0f172a;
    }
    .sheet {
      max-width: 900px;
      margin: 0 auto;
      background: #ffffff;
      border: 1px solid #cbd5e1;
      border-radius: 12px;
      padding: 28px;
    }
    .header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      border-bottom: 2px solid #0B192C;
      padding-bottom: 16px;
      margin-bottom: 20px;
      gap: 16px;
    }
    .header h1 {
      margin: 0 0 4px;
      font-size: 20px;
      color: #0B192C;
    }
    .header p {
      margin: 0;
      font-size: 13px;
      color: #475569;
    }
    .actions {
      display: flex;
      gap: 10px;
      flex-wrap: wrap;
    }
    .btn {
      display: inline-block;
      padding: 8px 14px;
      border-radius: 8px;
      text-decoration: none;
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
      border: 1px solid #cbd5e1;
      background: #ffffff;
      color: #0f172a;
    }
    .btn-primary {
      background: #0B192C;
      color: #ffffff;
      border-color: #0B192C;
    }
    .grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
      gap: 12px;
      margin-bottom: 22px;
    }
    .cell {
      padding: 10px 12px;
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 8px;
    }
    .cell-label {
      font-size: 11px;
      color: #64748b;
      margin-bottom: 4px;
    }
    .cell-value {
      font-size: 14px;
      font-weight: 600;
      color: #0f172a;
    }
    h2 {
      font-size: 15px;
      color: #0B192C;
      margin: 20px 0 10px;
      border-right: 4px solid #C59B27;
      padding-right: 10px;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      font-size: 13px;
    }
    th, td {
      border: 1px solid #e2e8f0;
      padding: 8px 10px;
      text-align: right;
    }
    th {
      background: #f1f5f9;
      color: #334155;
      font-weight: 600;
    }
    @media print {
      body { background: #fff; padding: 0; }
      .sheet { border: none; padding: 0; }
      .actions { display: none; }
    }
  </style>
</head>
<body>
  <div class="sheet">
    <div class="header">
      <div style="display:flex;align-items:center;gap:14px;">
        ${
          branding.logoDataUrl
            ? `<img src="${branding.logoDataUrl}" alt="Logo" style="width:56px;height:56px;object-fit:cover;border-radius:8px;border:1px solid #cbd5e1;" />`
            : ''
        }
        <div>
          <h1>${escapeHtml(branding.organizationName)}</h1>
          <p>${escapeHtml(branding.divisionName)} — ${escapeHtml(branding.reportHeaderSubtitle)}</p>
        </div>
      </div>
      <div class="actions">
        <button id="print-sample-sheet" class="btn btn-primary" type="button">طباعة / حفظ كـ PDF</button>
        <a class="btn" href="/lan/sample/${encodedNum}/pdf?sig=${shareToken}">تنزيل ملف PDF</a>
      </div>
    </div>

    <h2>بطاقة التعريف والقياسات المخبرية للعينة (${escapeHtml(sample.sample_number)})</h2>
    <div class="grid">
      <div class="cell"><div class="cell-label">رقم العينة</div><div class="cell-value" dir="ltr">${escapeHtml(sample.sample_number)}</div></div>
      <div class="cell"><div class="cell-label">نوع العينة</div><div class="cell-value">${escapeHtml(sample.sample_type_label)}</div></div>
      <div class="cell"><div class="cell-label">الحقل / البئر</div><div class="cell-value">${escapeHtml(sample.field_name)} / ${escapeHtml(sample.well_name)}</div></div>
      <div class="cell"><div class="cell-label">التكوين المكمني</div><div class="cell-value">${escapeHtml(sample.formation || '—')}</div></div>
      <div class="cell"><div class="cell-label">تاريخ أخذ العينة</div><div class="cell-value" dir="ltr">${escapeHtml(sample.sampling_date || '—')}</div></div>
      <div class="cell"><div class="cell-label">تاريخ الاستلام</div><div class="cell-value" dir="ltr">${escapeHtml(sample.receipt_date || '—')}</div></div>
      <div class="cell"><div class="cell-label">ضغط العينة</div><div class="cell-value" dir="ltr">${sample.sample_pressure !== null ? `${escapeHtml(sample.sample_pressure)} ${escapeHtml(sample.sample_pressure_unit)}` : '—'}</div></div>
      <div class="cell"><div class="cell-label">درجة الحرارة</div><div class="cell-value" dir="ltr">${sample.sample_temperature !== null ? `${escapeHtml(sample.sample_temperature)} °${escapeHtml(sample.sample_temperature_unit)}` : '—'}</div></div>
      <div class="cell"><div class="cell-label">ضغط الفتح</div><div class="cell-value" dir="ltr">${sample.opening_pressure !== null ? `${escapeHtml(sample.opening_pressure)} ${escapeHtml(sample.opening_pressure_unit)}` : '—'}</div></div>
      <div class="cell"><div class="cell-label">الحجم</div><div class="cell-value" dir="ltr">${sample.volume !== null ? `${escapeHtml(sample.volume)} ${escapeHtml(sample.volume_unit)}` : '—'}</div></div>
      <div class="cell"><div class="cell-label">مقاس الخانق (Choke)</div><div class="cell-value" dir="ltr">${escapeHtml(sample.choke_size || '—')}</div></div>
      <div class="cell"><div class="cell-label">الأسطوانة / المستلم</div><div class="cell-value">${escapeHtml(sample.cylinder_number || '—')} · ${escapeHtml(sample.receiver_name || '—')}</div></div>
    </div>

    <h2>فحص صلاحية وتمثيل العينة (QC Check)</h2>
    <div class="grid">
      <div class="cell"><div class="cell-label">الحالة النهائية</div><div class="cell-value">${escapeHtml(QC_LABELS_AR[sample.qc_status] ?? sample.qc_status)}</div></div>
      <div class="cell"><div class="cell-label">فحص التسرب (Leak Check)</div><div class="cell-value">${escapeHtml(QC_LABELS_AR[sample.qc_leak_check] ?? sample.qc_leak_check)}</div></div>
      <div class="cell"><div class="cell-label">فحص الضغط مقابل التشبع</div><div class="cell-value">${escapeHtml(QC_LABELS_AR[sample.qc_pressure_check] ?? sample.qc_pressure_check)}</div></div>
      <div class="cell"><div class="cell-label">الفاحص / الملاحظات</div><div class="cell-value">${escapeHtml(sample.qc_checked_by || '—')} — ${escapeHtml(sample.qc_notes || '—')}</div></div>
    </div>

    <h2>سجل سلسلة الحيازة (Chain of Custody)</h2>
    <table>
      <thead>
        <tr>
          <th>المرحلة</th>
          <th>من موقع</th>
          <th>إلى موقع</th>
          <th>المسؤول</th>
          <th>التاريخ والوقت</th>
          <th>ملاحظات</th>
        </tr>
      </thead>
      <tbody>
        ${custodyRows}
      </tbody>
    </table>
  </div>
  <script nonce="${printNonce}">
    document.getElementById('print-sample-sheet')?.addEventListener('click', () => window.print());
  </script>
</body>
</html>`;
}

export function generateSamplePdfBuffer(
  db: SqliteDb,
  paths: DataPaths,
  sampleNumber: string
): Buffer {
  const { sample, custody } = getSampleByNumberForLan(db, sampleNumber);
  const branding = getPublicBranding(db, paths);

  const lines: Array<{ text: string; size?: number; bold?: boolean }> = [
    { text: 'PVT ADMINISTRATIVE SYSTEM - SAMPLE TECHNICAL DATASHEET', size: 13, bold: true },
    { text: `Division: ${escapePdfAscii(branding.divisionName)}`, size: 10 },
    { text: '--------------------------------------------------------------------', size: 9 },
    { text: `Sample Number     : ${escapePdfAscii(sample.sample_number)}`, size: 11, bold: true },
    { text: `Sample Type Code  : ${escapePdfAscii(sample.sample_type_code)}`, size: 10 },
    { text: `Field Code / Name : ${escapePdfAscii(sample.field_code)} (${escapePdfAscii(sample.field_name)})`, size: 10 },
    { text: `Well Code / Name  : ${escapePdfAscii(sample.well_code)} (${escapePdfAscii(sample.well_name)})`, size: 10 },
    { text: `Formation         : ${escapePdfAscii(sample.formation)}`, size: 10 },
    { text: `Source            : ${escapePdfAscii(sample.source)}`, size: 10 },
    { text: `Sampling Date     : ${escapePdfAscii(sample.sampling_date)}`, size: 10 },
    { text: `Receipt Date      : ${escapePdfAscii(sample.receipt_date)}`, size: 10 },
    {
      text: `Sample Pressure   : ${sample.sample_pressure !== null ? `${sample.sample_pressure} ${sample.sample_pressure_unit}` : '-'}`,
      size: 10,
    },
    {
      text: `Temperature       : ${sample.sample_temperature !== null ? `${sample.sample_temperature} ${sample.sample_temperature_unit}` : '-'}`,
      size: 10,
    },
    {
      text: `Opening Pressure  : ${sample.opening_pressure !== null ? `${sample.opening_pressure} ${sample.opening_pressure_unit}` : '-'}`,
      size: 10,
    },
    {
      text: `Volume            : ${sample.volume !== null ? `${sample.volume} ${sample.volume_unit}` : '-'}`,
      size: 10,
    },
    { text: `Choke Size        : ${escapePdfAscii(sample.choke_size)}`, size: 10 },
    { text: `Cylinder Number   : ${escapePdfAscii(sample.cylinder_number)}`, size: 10 },
    { text: `Receiver / Tester : ${escapePdfAscii(sample.receiver_name)}`, size: 10 },
    { text: '--------------------------------------------------------------------', size: 9 },
    {
      text: `QC Validity       : Status=${sample.qc_status.toUpperCase()} | Leak=${sample.qc_leak_check.toUpperCase()} | Pressure=${sample.qc_pressure_check.toUpperCase()}`,
      size: 10,
      bold: true,
    },
    { text: `QC Checked By     : ${escapePdfAscii(sample.qc_checked_by)}`, size: 10 },
    { text: `Custody Events    : ${custody.length}`, size: 10 },
    ...custody.slice(0, 8).map((c, idx) => ({
      text: `  ${idx + 1}. [${c.stage}] ${c.transfer_timestamp.slice(0, 16)} -> ${escapePdfAscii(c.to_location)} (${escapePdfAscii(c.responsible_person)})`,
      size: 9,
    })),
  ];

  // Build valid PDF 1.4 stream with accurate byte offsets
  const commands: string[] = ['BT'];
  let y = 780;
  for (const item of lines) {
    const fontRef = item.bold ? '/F2' : '/F1';
    const fontSize = item.size ?? 10;
    commands.push(`${fontRef} ${fontSize} Tf`);
    commands.push(`1 0 0 1 48 ${y} Tm`);
    commands.push(`(${escapePdfAscii(item.text)}) Tj`);
    y -= fontSize + 7;
    if (y < 48) break;
  }
  commands.push('ET');
  const streamContent = commands.join('\n');

  const objects: string[] = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R /F2 6 0 R >> >> >>\nendobj\n',
    `4 0 obj\n<< /Length ${Buffer.byteLength(streamContent, 'utf8')} >>\nstream\n${streamContent}\nendstream\nendobj\n`,
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
    '6 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n',
  ];

  const chunks: Buffer[] = [Buffer.from('%PDF-1.4\n', 'ascii')];
  const offsets: number[] = [0];
  let currentOffset = chunks[0].length;

  for (const obj of objects) {
    offsets.push(currentOffset);
    const buf = Buffer.from(obj, 'utf8');
    chunks.push(buf);
    currentOffset += buf.length;
  }

  const xrefOffset = currentOffset;
  const xrefLines = [`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`];
  for (let i = 1; i <= objects.length; i++) {
    xrefLines.push(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
  }
  xrefLines.push(
    `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`
  );
  chunks.push(Buffer.from(xrefLines.join(''), 'ascii'));

  return Buffer.concat(chunks);
}

export function stopLanServer(logger?: FileLogger): void {
  if (lanServer) {
    try {
      lanServer.close();
      logger?.info('lan.server', `Stopped LAN PDF server on port ${activeLanPort}`);
    } catch {
      // Ignore close error
    }
    lanServer = null;
    activeLanPort = null;
  }
}

export function syncLanServerWithSettings(
  db: SqliteDb,
  paths: DataPaths,
  logger?: FileLogger
): void {
  const rows = db
    .prepare(
      `SELECT key, value FROM system_settings WHERE key IN ('lan_server_enabled', 'lan_server_port')`
    )
    .all() as Array<{ key: string; value: string }>;
  const map = new Map(rows.map((r) => [r.key, r.value]));
  const enabled = map.get('lan_server_enabled') === '1';
  const portParsed = Number.parseInt(map.get('lan_server_port') ?? '4872', 10);
  const targetPort =
    Number.isFinite(portParsed) && portParsed >= 1024 && portParsed <= 65535
      ? portParsed
      : 4872;

  if (!enabled) {
    rotateLanShareSecret(db);
    refreshStoredSampleQrLinks(db, null);
    stopLanServer(logger);
    return;
  }

  refreshStoredSampleQrLinks(db, targetPort);

  if (lanServer && activeLanPort === targetPort) {
    return;
  }

  stopLanServer(logger);

  const requestHandler: http.RequestListener = (req, res) => {
    try {
      const reqUrl = new URL(req.url ?? '/', 'http://127.0.0.1');
      const pdfMatch = reqUrl.pathname.match(/^\/lan\/sample\/([^/]+)\/pdf$/i);
      if (pdfMatch && pdfMatch[1]) {
        const sampleNum = decodeURIComponent(pdfMatch[1]);
        if (!verifyLanSampleShareToken(db, sampleNum, reqUrl.searchParams.get('sig'))) {
          res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
          res.end('رابط مشاركة العينة غير صالح أو تم إلغاؤه.');
          return;
        }
        const pdf = generateSamplePdfBuffer(db, paths, sampleNum);
        res.writeHead(200, {
          'Content-Type': 'application/pdf',
          'Content-Disposition': `inline; filename="sample-${sampleNum.replace(/[^a-zA-Z0-9._-]/g, '_')}.pdf"`,
          'Cache-Control': 'no-store',
          'Referrer-Policy': 'no-referrer',
          'X-Content-Type-Options': 'nosniff',
          'X-Frame-Options': 'DENY',
        });
        res.end(pdf);
        return;
      }

      const htmlMatch = reqUrl.pathname.match(/^\/lan\/sample\/([^/]+)\/?$/i);
      if (htmlMatch && htmlMatch[1]) {
        const sampleNum = decodeURIComponent(htmlMatch[1]);
        if (!verifyLanSampleShareToken(db, sampleNum, reqUrl.searchParams.get('sig'))) {
          res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
          res.end('رابط مشاركة العينة غير صالح أو تم إلغاؤه.');
          return;
        }
        const html = renderSampleLanHtml(db, paths, sampleNum);
        res.writeHead(200, {
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': 'no-store',
          'Referrer-Policy': 'no-referrer',
          'X-Content-Type-Options': 'nosniff',
          'X-Frame-Options': 'DENY',
        });
        res.end(html);
        return;
      }

      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
    } catch (error) {
      if (error instanceof AppServiceError) {
        res.writeHead(error.statusCode, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end(error.message);
        return;
      }
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Internal Error');
    }
  };

  const certPath = process.env.PVT_LAN_TLS_CERT_FILE?.trim();
  const keyPath = process.env.PVT_LAN_TLS_KEY_FILE?.trim();
  if (Boolean(certPath) !== Boolean(keyPath)) {
    throw new AppServiceError(
      'يجب تحديد مساري شهادة TLS والمفتاح الخاص معاً أو تركهما فارغين.',
      400,
      'LAN_TLS_CONFIGURATION_INVALID'
    );
  }
  const srv: http.Server | https.Server = certPath && keyPath
    ? https.createServer({ cert: fs.readFileSync(certPath), key: fs.readFileSync(keyPath) }, requestHandler)
    : http.createServer(requestHandler);

  srv.on('error', (err) => {
    logger?.warn('lan.server', `LAN server failed on port ${targetPort}: ${err.message}`);
    if (lanServer === srv) {
      lanServer = null;
      activeLanPort = null;
    }
  });

  const bindHost = getLanBindHost();
  srv.listen(targetPort, bindHost, () => {
    logger?.info('lan.server', `LAN sample server listening on ${getLanProtocol()}://${bindHost}:${targetPort}`);
  });

  lanServer = srv;
  activeLanPort = targetPort;
}
