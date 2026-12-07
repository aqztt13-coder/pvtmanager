import fs from 'node:fs';
import path from 'node:path';

export interface LogEntry {
  timestamp: string;
  level: 'INFO' | 'WARN' | 'ERROR';
  scope: string;
  message: string;
  details?: string;
}

const MAX_LOG_BYTES = 5 * 1024 * 1024; // 5 MB

export class FileLogger {
  private readonly logDir: string;
  private readonly errorLogPath: string;

  constructor(dataDir: string) {
    this.logDir = path.join(dataDir, 'logs');
    fs.mkdirSync(this.logDir, { recursive: true });
    this.errorLogPath = path.join(this.logDir, 'app-error.log');
  }

  public getErrorLogPath(): string {
    return this.errorLogPath;
  }

  private rotateIfNeeded(): void {
    try {
      if (fs.existsSync(this.errorLogPath)) {
        const stat = fs.statSync(this.errorLogPath);
        if (stat.size >= MAX_LOG_BYTES) {
          const backupPath = path.join(
            this.logDir,
            `app-error-${Date.now()}.log`
          );
          fs.renameSync(this.errorLogPath, backupPath);
        }
      }
    } catch {
      // Avoid crashing app if log rotation fails
    }
  }

  private redactSensitive(raw: string): string {
    return raw
      .replace(/(Bearer\s+)[A-Za-z0-9._-]{12,}/gi, '$1[REDACTED]')
      .replace(/(scrypt\$[a-f0-9]+\$[a-f0-9]+)/gi, '[REDACTED_HASH]')
      .replace(/((?:password|token|secret|authorization)["'\s:=]+)([^\s,"'}]{4,})/gi, '$1[REDACTED]')
      .replace(/(data:[^;]+;base64,)[A-Za-z0-9+/=]{80,}/gi, '$1[BASE64_TRUNCATED]')
      .slice(0, 1500);
  }

  public log(
    level: LogEntry['level'],
    scope: string,
    message: string,
    error?: unknown
  ): void {
    const rawDetails =
      error instanceof Error
        ? `${error.name}: ${error.message}`
        : error
          ? String(error)
          : undefined;
    const details = rawDetails ? this.redactSensitive(rawDetails) : undefined;
    const safeMessage = this.redactSensitive(message);

    const entry: LogEntry = {
      timestamp: new Date().toISOString(),
      level,
      scope,
      message: safeMessage,
      ...(details ? { details } : {}),
    };

    try {
      this.rotateIfNeeded();
      fs.appendFileSync(this.errorLogPath, `${JSON.stringify(entry)}\n`, 'utf8');
    } catch {
      // Last-resort console fallback without leaking secrets
      if (level === 'ERROR') {
        console.error(`[${entry.timestamp}] [${scope}] ${safeMessage}`);
      }
    }
  }

  public error(scope: string, message: string, error?: unknown): void {
    this.log('ERROR', scope, message, error);
  }

  public warn(scope: string, message: string, details?: unknown): void {
    this.log('WARN', scope, message, details);
  }

  public info(scope: string, message: string, details?: unknown): void {
    this.log('INFO', scope, message, details);
  }

  public readRecentLines(limit = 50): LogEntry[] {
    if (!fs.existsSync(this.errorLogPath)) {
      return [];
    }
    try {
      const content = fs.readFileSync(this.errorLogPath, 'utf8');
      const lines = content
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean);
      return lines
        .slice(-limit)
        .reverse()
        .map((line) => {
          try {
            return JSON.parse(line) as LogEntry;
          } catch {
            return {
              timestamp: new Date().toISOString(),
              level: 'INFO',
              scope: 'raw',
              message: line,
            };
          }
        });
    } catch {
      return [];
    }
  }
}
