export function recordAuditLog(db, input) {
    db.prepare(`
    INSERT INTO audit_logs (
      user_id,
      username_snapshot,
      action,
      target_type,
      target_id,
      details_json,
      created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(input.userId, input.usernameSnapshot, input.action, input.targetType, input.targetId !== undefined ? String(input.targetId) : '', JSON.stringify(input.details ?? {}), new Date().toISOString());
}
export function queryAuditLogs(db, params) {
    const page = Math.max(1, Math.floor(params.page ?? 1));
    const pageSize = Math.min(100, Math.max(5, Math.floor(params.pageSize ?? 15)));
    const offset = (page - 1) * pageSize;
    const sortOrder = params.sortDir === 'asc' ? 'ASC' : 'DESC';
    const whereClauses = [];
    const bindValues = [];
    if (params.action && params.action !== 'ALL') {
        whereClauses.push('action = ?');
        bindValues.push(params.action);
    }
    if (params.search && params.search.trim() !== '') {
        const pattern = `%${params.search.trim()}%`;
        whereClauses.push(`(username_snapshot LIKE ? OR action LIKE ? OR target_type LIKE ? OR target_id LIKE ? OR details_json LIKE ?)`);
        bindValues.push(pattern, pattern, pattern, pattern, pattern);
    }
    const whereSql = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';
    const countRow = db
        .prepare(`SELECT COUNT(*) AS total FROM audit_logs ${whereSql}`)
        .get(...bindValues);
    const items = db
        .prepare(`
      SELECT id, user_id, username_snapshot, action, target_type, target_id, details_json, created_at
      FROM audit_logs
      ${whereSql}
      ORDER BY id ${sortOrder}
      LIMIT ? OFFSET ?
    `)
        .all(...bindValues, pageSize, offset);
    return {
        items,
        total: countRow.total,
        page,
        pageSize,
    };
}
