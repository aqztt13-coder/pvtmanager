import crypto, { type ScryptOptions } from 'node:crypto';
import path from 'node:path';
import { AppServiceError } from './types.ts';

import fs from 'node:fs';

const SCRYPT_KEYLEN = 64;
const SCRYPT_PARAMS = { N: 65536, r: 8, p: 1, maxmem: 128 * 1024 * 1024 } as const;
const LEGACY_SCRYPT_PARAMS = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 } as const;
const DUMMY_PASSWORD_HASH =
  'scrypt$65536$8$1$00112233445566778899aabbccddeeff$dcd92a0e5f70922bc7f670ff59dca765557ebb000af6bdb7777f8dea1e274adc6b5dc29be38bf466fef5fe5f0719050d73329af0ecc0372da1b93505a1c679ad';

function scryptAsync(
  password: string,
  salt: string,
  keyLength: number,
  options: ScryptOptions
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    crypto.scrypt(password, salt, keyLength, options, (error, key) => {
      if (error) reject(error);
      else resolve(key as Buffer);
    });
  });
}

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = await scryptAsync(password, salt, SCRYPT_KEYLEN, SCRYPT_PARAMS);
  return `scrypt$${SCRYPT_PARAMS.N}$${SCRYPT_PARAMS.r}$${SCRYPT_PARAMS.p}$${salt}$${derived.toString('hex')}`;
}

export async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  if (typeof password !== 'string' || typeof storedHash !== 'string') return false;
  const parts = storedHash.split('$');
  try {
    let salt: string;
    let digestHex: string;
    let params: ScryptOptions;
    if (parts.length === 6 && parts[0] === 'scrypt') {
      const n = Number(parts[1]);
      const r = Number(parts[2]);
      const p = Number(parts[3]);
      salt = parts[4];
      digestHex = parts[5];
      if (![16384, 32768, 65536].includes(n) || r !== 8 || p !== 1) return false;
      params = { N: n, r, p, maxmem: 128 * 1024 * 1024 };
    } else if (parts.length === 3 && parts[0] === 'scrypt') {
      // Backward compatibility for existing accounts; successful login upgrades the hash.
      salt = parts[1];
      digestHex = parts[2];
      params = LEGACY_SCRYPT_PARAMS;
    } else {
      return false;
    }
    if (!salt || !/^[a-f0-9]{32,128}$/i.test(salt) || !/^[a-f0-9]{128}$/i.test(digestHex)) {
      return false;
    }
    const expected = Buffer.from(digestHex, 'hex');
    const actual = await scryptAsync(password, salt, expected.length, params);
    return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
  } catch {
    return false;
  }
}

export async function verifyPasswordOrDummy(password: string, storedHash?: string | null): Promise<boolean> {
  return verifyPassword(password, storedHash || DUMMY_PASSWORD_HASH);
}

export function hashSessionToken(token: string): string {
  return crypto.createHash('sha256').update(token, 'utf8').digest('hex');
}

export function generateSessionToken(): string {
  return crypto.randomBytes(32).toString('hex');
}

export function validateUsername(username: string): string {
  const trimmed = username.trim();
  if (!/^[a-zA-Z0-9_.-]{3,32}$/.test(trimmed)) {
    throw new AppServiceError(
      'يجب أن يتكون اسم المستخدم من 3 إلى 32 حرفاً باللغة الإنجليزية والأرقام والرموز (. _ -) فقط.',
      400,
      'INVALID_USERNAME'
    );
  }
  return trimmed;
}

export function validatePasswordStrength(password: string): void {
  if (typeof password !== 'string' || password.length < 8 || password.length > 128) {
    throw new AppServiceError(
      'يجب أن تتكون كلمة المرور من 8 أحرف على الأقل ولا تتجاوز 128 حرفاً.',
      400,
      'WEAK_PASSWORD'
    );
  }
  const hasLetter = /[a-zA-Z]/.test(password);
  const hasDigit = /\d/.test(password);
  if (!hasLetter || !hasDigit) {
    throw new AppServiceError(
      'يجب أن تحتوي كلمة المرور على حروف إنجليزية وأرقام معاً.',
      400,
      'WEAK_PASSWORD'
    );
  }
}

export function validateNonEmptyText(
  value: unknown,
  fieldLabelAr: string,
  minLen = 2,
  maxLen = 150
): string {
  if (typeof value !== 'string') {
    throw new AppServiceError(`حقل (${fieldLabelAr}) مطلوب.`, 400, 'VALIDATION_ERROR');
  }
  const trimmed = value.trim();
  if (trimmed.length < minLen || trimmed.length > maxLen) {
    throw new AppServiceError(
      `حقل (${fieldLabelAr}) يجب أن يكون بين ${minLen} و ${maxLen} حرفاً.`,
      400,
      'VALIDATION_ERROR'
    );
  }
  return trimmed;
}

export function isPathWithinDirectory(baseDir: string, candidatePath: string): boolean {
  const resolvedBase = path.resolve(baseDir);
  const resolvedCandidate = path.resolve(candidatePath);
  const relative = path.relative(resolvedBase, resolvedCandidate);
  return relative === '' ||
    (relative !== '..' &&
      !relative.startsWith(`..${path.sep}`) &&
      !path.isAbsolute(relative));
}

export function resolveConfinedPath(baseDir: string, untrustedSubPath: string): string {
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(resolvedBase, untrustedSubPath);
  const within = (base: string, candidate: string): boolean => {
    const relative = path.relative(base, candidate);
    return relative === '' || (
      relative !== '..' &&
      !relative.startsWith(`..${path.sep}`) &&
      !path.isAbsolute(relative)
    );
  };

  if (!within(resolvedBase, resolvedTarget)) {
    throw new AppServiceError(
      'مسار الملف غير مصرح به خارج مجلد البيانات المحدد.',
      403,
      'PATH_TRAVERSAL_BLOCKED'
    );
  }

  try {
    // Resolve real filesystem paths to block symlinks that escape the data directory.
    const realBase = fs.realpathSync.native(resolvedBase);
    const realParent = fs.realpathSync.native(path.dirname(resolvedTarget));
    if (!within(realBase, realParent)) {
      throw new AppServiceError(
        'تم رفض مسار يحتوي على رابط رمزي خارج مجلد البيانات.',
        403,
        'SYMLINK_ESCAPE_BLOCKED'
      );
    }
    let targetExists = false;
    try {
      // lstat detects a symlink itself, including dangling links that existsSync ignores.
      fs.lstatSync(resolvedTarget);
      targetExists = true;
    } catch (targetError) {
      if ((targetError as NodeJS.ErrnoException).code !== 'ENOENT') throw targetError;
    }
    if (targetExists) {
      // Do not swallow ENOENT from realpath: a dangling symlink is not a safe missing file.
      const realTarget = fs.realpathSync.native(resolvedTarget);
      if (!within(realBase, realTarget)) {
        throw new AppServiceError(
          'تم رفض مسار ملف خارج مجلد البيانات.',
          403,
          'SYMLINK_ESCAPE_BLOCKED'
        );
      }
    }
  } catch (error) {
    if (error instanceof AppServiceError) throw error;
    throw new AppServiceError(
      'تعذر التحقق من المسار الحقيقي للملف.',
      400,
      'PATH_REALPATH_FAILED'
    );
  }
  return resolvedTarget;
}

export function escapeLikePattern(raw: string): string {
  return raw.trim().replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

export function normalizeBoundedInteger(
  value: unknown,
  fallback: number,
  minimum: number,
  maximum: number
): number {
  const numeric = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(numeric)) return fallback;
  return Math.min(maximum, Math.max(minimum, Math.floor(numeric)));
}

export function parsePositiveInt(value: unknown, labelAr = 'المعرف'): number {
  const num =
    typeof value === 'number'
      ? value
      : typeof value === 'string' && value.trim() !== ''
        ? Number(value)
        : NaN;
  if (!Number.isInteger(num) || num <= 0 || num > Number.MAX_SAFE_INTEGER) {
    throw new AppServiceError(`قيمة (${labelAr}) غير صالحة.`, 400, 'INVALID_ID');
  }
  return num;
}

export function assertPlainObject(
  value: unknown,
  labelAr = 'البيانات المرسلة'
): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new AppServiceError(`صيغة (${labelAr}) غير صالحة.`, 400, 'INVALID_PAYLOAD');
  }
  return value as Record<string, unknown>;
}

export function validateSafeStorageDirectory(
  candidateDir: string,
  labelAr = 'المجلد المحدد'
): string {
  if (typeof candidateDir !== 'string' || candidateDir.includes('\0')) {
    throw new AppServiceError(`مسار (${labelAr}) غير صالح.`, 400, 'INVALID_DIRECTORY');
  }
  const trimmed = candidateDir.trim();
  if (!trimmed || trimmed.length > 500) {
    throw new AppServiceError(`مسار (${labelAr}) غير صالح.`, 400, 'INVALID_DIRECTORY');
  }
  // UNC/network share paths are deliberately rejected; choose a local folder in Electron.
  if (/^(?:\\\\|\/\/)/.test(trimmed)) {
    throw new AppServiceError('لا يُسمح بمسارات الشبكة UNC لهذا المجلد.', 400, 'NETWORK_PATH_FORBIDDEN');
  }
  const resolved = path.resolve(trimmed);
  const appRoot = path.resolve(process.cwd());
  if (resolved === appRoot || resolved.startsWith(appRoot + path.sep)) {
    throw new AppServiceError(
      `لا يُسمح باختيار مسار (${labelAr}) داخل مجلد تثبيت التطبيق.`,
      400,
      'DIRECTORY_INSIDE_APP_INSTALL'
    );
  }

  const normalizedLower = resolved.toLowerCase();
  const forbiddenPrefixes = [
    '/', '/etc', '/usr', '/bin', '/sbin', '/lib', '/lib64',
    '/proc', '/sys', '/dev', '/boot', '/run'
  ];
  if (forbiddenPrefixes.some((prefix) =>
    normalizedLower === prefix || normalizedLower.startsWith(prefix + path.sep)
  )) {
    throw new AppServiceError(`مسار (${labelAr}) غير مسموح به.`, 400, 'FORBIDDEN_DIRECTORY');
  }
  if (
    /^[a-z]:\\(windows|program files|program files \(x86\)|programdata)(\\|$)/i.test(
      resolved
    ) ||
    /^[a-z]:\\$/i.test(resolved)
  ) {
    throw new AppServiceError(
      `لا يُسمح باختيار مجلد النظام (${labelAr}).`,
      400,
      'FORBIDDEN_DIRECTORY'
    );
  }
  try {
    let directoryExists = false;
    try {
      fs.lstatSync(resolved);
      directoryExists = true;
    } catch (statError) {
      if ((statError as NodeJS.ErrnoException).code !== 'ENOENT') throw statError;
    }
    if (directoryExists) {
      const realResolved = fs.realpathSync.native(resolved);
      const realLower = realResolved.toLowerCase();
      if (forbiddenPrefixes.some((prefix) =>
        realLower === prefix || realLower.startsWith(prefix + path.sep)
      )) {
        throw new AppServiceError(
          `لا يُسمح بمجلد مرتبط رمزياً بمجلد نظام (${labelAr}).`,
          400,
          'FORBIDDEN_DIRECTORY'
        );
      }
      return realResolved;
    }
  } catch (error) {
    if (error instanceof AppServiceError) throw error;
    throw new AppServiceError('تعذر التحقق من المسار الحقيقي للمجلد.', 400, 'PATH_REALPATH_FAILED');
  }
  return resolved;
}

const MAX_PRINT_HTML_BYTES = 10 * 1024 * 1024; // 10 MB

/**
 * This legacy helper is intentionally disabled: regex-based HTML filtering is not a
 * security boundary. Electron printing must use the isolated DOM-sandbox renderer.
 */
export function sanitizeHtmlForOfflinePrint(_rawHtml: unknown): string {
  throw new AppServiceError(
    'عرض HTML للطباعة يجب أن يمر عبر نافذة العرض المعزولة في Electron.',
    501,
    'SANDBOXED_HTML_RENDERER_REQUIRED'
  );
}

export interface ValidatedLogoFile {
  extension: '.png' | '.jpg' | '.webp';
  mimeType: string;
  buffer: Buffer;
}

const MAX_LOGO_BYTES = 2 * 1024 * 1024; // 2 MB

export function validateLogoUpload(
  filename: string,
  mimeType: string,
  base64Payload: string
): ValidatedLogoFile {
  if (!filename || typeof base64Payload !== 'string') {
    throw new AppServiceError('بيانات ملف الشعار غير صالحة.', 400, 'INVALID_FILE');
  }

  // Strip optional data URI prefix
  const cleanBase64 = base64Payload.replace(/^data:[^;]+;base64,/, '');
  const buffer = Buffer.from(cleanBase64, 'base64');

  if (buffer.length === 0 || buffer.length > MAX_LOGO_BYTES) {
    throw new AppServiceError(
      'حجم ملف الشعار يجب أن لا يتجاوز 2 ميجابايت.',
      400,
      'FILE_TOO_LARGE'
    );
  }

  const ext = path.extname(filename).toLowerCase();
  const isPng =
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47;
  const isJpg =
    buffer.length >= 3 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff;
  const isWebp =
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP';

  if (isPng && ext === '.png' && mimeType === 'image/png') {
    return { extension: '.png', mimeType: 'image/png', buffer };
  }
  if (
    isJpg &&
    (ext === '.jpg' || ext === '.jpeg') &&
    (mimeType === 'image/jpeg' || mimeType === 'image/jpg')
  ) {
    return { extension: '.jpg', mimeType: 'image/jpeg', buffer };
  }
  if (isWebp && ext === '.webp' && mimeType === 'image/webp') {
    return { extension: '.webp', mimeType: 'image/webp', buffer };
  }

  throw new AppServiceError(
    'يُسمح فقط بملفات الصور الموثوقة (PNG أو JPG أو WEBP) للشعار الرسمي.',
    400,
    'UNSUPPORTED_FILE_TYPE'
  );
}

export interface ValidatedLabAttachment {
  extension: string;
  mimeType: string;
  safeOriginalName: string;
  buffer: Buffer;
}

const MAX_LAB_ATTACHMENT_BYTES = 10 * 1024 * 1024; // 10 MB

export function validateLabAttachmentUpload(
  filename: string,
  mimeType: string,
  base64Payload: string
): ValidatedLabAttachment {
  if (!filename || typeof base64Payload !== 'string') {
    throw new AppServiceError('بيانات الملف المرفق غير صالحة.', 400, 'INVALID_FILE');
  }

  const safeOriginalName = path.basename(filename).replace(/[\r\n\0]/g, '').trim();
  if (!safeOriginalName || safeOriginalName.length > 180) {
    throw new AppServiceError('اسم الملف المرفق غير صالح.', 400, 'INVALID_FILENAME');
  }

  const cleanBase64 = base64Payload.replace(/^data:[^;]+;base64,/, '');
  const buffer = Buffer.from(cleanBase64, 'base64');

  if (buffer.length === 0 || buffer.length > MAX_LAB_ATTACHMENT_BYTES) {
    throw new AppServiceError(
      'حجم الملف المرفق يجب أن يكون بين 1 بايت و 10 ميجابايت.',
      400,
      'FILE_TOO_LARGE'
    );
  }

  const ext = path.extname(safeOriginalName).toLowerCase();

  const isPdf =
    buffer.length >= 4 && buffer.subarray(0, 4).toString('ascii') === '%PDF';
  const isPng =
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47;
  const isJpg =
    buffer.length >= 3 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff;
  const isWebp =
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP';
  const isZipOffice =
    buffer.length >= 4 &&
    buffer[0] === 0x50 &&
    buffer[1] === 0x4b &&
    (buffer[2] === 0x03 || buffer[2] === 0x05) &&
    (buffer[3] === 0x04 || buffer[3] === 0x06);
  const isOle2Office =
    buffer.length >= 8 &&
    buffer[0] === 0xd0 &&
    buffer[1] === 0xcf &&
    buffer[2] === 0x11 &&
    buffer[3] === 0xe0 &&
    buffer[4] === 0xa1 &&
    buffer[5] === 0xb1 &&
    buffer[6] === 0x1a &&
    buffer[7] === 0xe1;

  if (isPdf && ext === '.pdf') {
    return {
      extension: '.pdf',
      mimeType: 'application/pdf',
      safeOriginalName,
      buffer,
    };
  }
  if (isPng && ext === '.png') {
    return {
      extension: '.png',
      mimeType: 'image/png',
      safeOriginalName,
      buffer,
    };
  }
  if (isJpg && (ext === '.jpg' || ext === '.jpeg')) {
    return {
      extension: '.jpg',
      mimeType: 'image/jpeg',
      safeOriginalName,
      buffer,
    };
  }
  if (isWebp && ext === '.webp') {
    return {
      extension: '.webp',
      mimeType: 'image/webp',
      safeOriginalName,
      buffer,
    };
  }
  if (isZipOffice && (ext === '.xlsx' || ext === '.docx')) {
    return {
      extension: ext,
      mimeType:
        ext === '.xlsx'
          ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
          : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      safeOriginalName,
      buffer,
    };
  }
  if (isOle2Office && (ext === '.xls' || ext === '.doc')) {
    return {
      extension: ext,
      mimeType: ext === '.xls' ? 'application/vnd.ms-excel' : 'application/msword',
      safeOriginalName,
      buffer,
    };
  }
  if (ext === '.csv' || ext === '.txt') {
    // Disallow NUL bytes in plain text / CSV uploads
    if (buffer.includes(0x00)) {
      throw new AppServiceError(
        'الملف النصي يحتوي على بايتات ثنائية غير صالحة.',
        400,
        'UNSUPPORTED_FILE_TYPE'
      );
    }
    return {
      extension: ext,
      mimeType: ext === '.csv' ? 'text/csv' : 'text/plain',
      safeOriginalName,
      buffer,
    };
  }

  throw new AppServiceError(
    `نوع الملف غير مدعوم (${mimeType || ext}). الأنواع المسموحة: PDF, PNG, JPG, WEBP, DOC, DOCX, XLS, XLSX, CSV, TXT.`,
    400,
    'UNSUPPORTED_FILE_TYPE'
  );
}

/**
 * Wraps a valid baseline/progressive JPEG buffer into a self-contained single-page PDF
 * without requiring external binary dependencies (100% offline).
 */
export function wrapJpegAsPdfBuffer(jpegBuffer: Buffer): Buffer {
  if (
    jpegBuffer.length < 4 ||
    jpegBuffer[0] !== 0xff ||
    jpegBuffer[1] !== 0xd8
  ) {
    throw new AppServiceError(
      'تعذر تحويل الصورة الممسوحة إلى PDF: بيانات JPEG غير صالحة.',
      400,
      'INVALID_JPEG_BUFFER'
    );
  }

  let width = 595;
  let height = 842;
  let components = 3;
  let offset = 2;

  while (offset + 4 < jpegBuffer.length) {
    if (jpegBuffer[offset] !== 0xff) {
      offset += 1;
      continue;
    }
    const marker = jpegBuffer[offset + 1];
    // SOF0 (0xC0) or SOF2 (0xC2)
    if (marker === 0xc0 || marker === 0xc2) {
      if (offset + 9 < jpegBuffer.length) {
        height = jpegBuffer.readUInt16BE(offset + 5);
        width = jpegBuffer.readUInt16BE(offset + 7);
        components = jpegBuffer[offset + 9] || 3;
      }
      break;
    }
    if (marker === 0xd8 || marker === 0xd9 || (marker >= 0xd0 && marker <= 0xd7)) {
      offset += 2;
      continue;
    }
    const segmentLen = jpegBuffer.readUInt16BE(offset + 2);
    if (segmentLen < 2) break;
    offset += 2 + segmentLen;
  }

  // Fit scanned image proportionally onto an A4-like page (595x842 pt)
  const pageWidth = 595;
  const pageHeight = Math.max(200, Math.round((pageWidth * height) / Math.max(1, width)));
  const colorSpace = components === 1 ? '/DeviceGray' : '/DeviceRGB';

  const header = Buffer.from('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n', 'binary');
  const objects: Buffer[] = [];

  objects.push(Buffer.from('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n', 'utf8'));
  objects.push(Buffer.from('2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n', 'utf8'));
  objects.push(
    Buffer.from(
      `3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>\nendobj\n`,
      'utf8'
    )
  );

  const imgHeader = Buffer.from(
    `4 0 obj\n<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace ${colorSpace} /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpegBuffer.length} >>\nstream\n`,
    'utf8'
  );
  const imgFooter = Buffer.from('\nendstream\nendobj\n', 'utf8');
  objects.push(Buffer.concat([imgHeader, jpegBuffer, imgFooter]));

  const contentStream = `q\n${pageWidth} 0 0 ${pageHeight} 0 0 cm\n/Im0 Do\nQ\n`;
  objects.push(
    Buffer.from(
      `5 0 obj\n<< /Length ${Buffer.byteLength(contentStream, 'utf8')} >>\nstream\n${contentStream}endstream\nendobj\n`,
      'utf8'
    )
  );

  const chunks: Buffer[] = [header];
  const offsets: number[] = [0];
  let cursor = header.length;

  for (const obj of objects) {
    offsets.push(cursor);
    chunks.push(obj);
    cursor += obj.length;
  }

  const xrefStart = cursor;
  let xref = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i += 1) {
    xref += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  xref += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;
  chunks.push(Buffer.from(xref, 'utf8'));

  return Buffer.concat(chunks);
}

