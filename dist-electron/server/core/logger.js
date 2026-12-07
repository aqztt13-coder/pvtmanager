import fs from 'node:fs';
import path from 'node:path';
const MAX_LOG_BYTES = 5 * 1024 * 1024; // 5 MB
export class FileLogger {
    logDir;
    errorLogPath;
    constructor(dataDir) {
        this.logDir = path.join(dataDir, 'logs');
        fs.mkdirSync(this.logDir, { recursive: true });
        this.errorLogPath = path.join(this.logDir, 'app-error.log');
    }
    getErrorLogPath() {
        return this.errorLogPath;
    }
    rotateIfNeeded() {
        try {
            if (fs.existsSync(this.errorLogPath)) {
                const stat = fs.statSync(this.errorLogPath);
                if (stat.size >= MAX_LOG_BYTES) {
                    const backupPath = path.join(this.logDir, `app-error-${Date.now()}.log`);
                    fs.renameSync(this.errorLogPath, backupPath);
                }
            }
        }
        catch {
            // Avoid crashing app if log rotation fails
        }
    }
    log(level, scope, message, error) {
        const details = error instanceof Error
            ? `${error.name}: ${error.message}`
            : error
                ? String(error)
                : undefined;
        const entry = {
            timestamp: new Date().toISOString(),
            level,
            scope,
            message,
            ...(details ? { details } : {}),
        };
        try {
            this.rotateIfNeeded();
            fs.appendFileSync(this.errorLogPath, `${JSON.stringify(entry)}\n`, 'utf8');
        }
        catch {
            // Last-resort console fallback without leaking secrets
            if (level === 'ERROR') {
                console.error(`[${entry.timestamp}] [${scope}] ${message}`);
            }
        }
    }
    error(scope, message, error) {
        this.log('ERROR', scope, message, error);
    }
    warn(scope, message, details) {
        this.log('WARN', scope, message, details);
    }
    info(scope, message, details) {
        this.log('INFO', scope, message, details);
    }
    readRecentLines(limit = 50) {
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
                    return JSON.parse(line);
                }
                catch {
                    return {
                        timestamp: new Date().toISOString(),
                        level: 'INFO',
                        scope: 'raw',
                        message: line,
                    };
                }
            });
        }
        catch {
            return [];
        }
    }
}
