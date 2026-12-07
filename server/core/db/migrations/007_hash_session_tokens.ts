import crypto from 'node:crypto';
import type { SqliteDb } from '../connection.ts';
import type { Migration } from './001_initial_schema.ts';

export const migration007HashSessionTokens: Migration = {
  version: 7,
  name: '007_hash_session_tokens',
  up(db: SqliteDb): void {
    const rows = db.prepare('SELECT token FROM sessions').all() as Array<{ token: string }>;
    const update = db.prepare('UPDATE sessions SET token = ? WHERE token = ?');
    for (const row of rows) {
      const hashed = crypto.createHash('sha256').update(row.token, 'utf8').digest('hex');
      update.run(hashed, row.token);
    }
  },
};
