import { randomUUID } from 'node:crypto';
import { sqliteQueries } from './sqlite-queries.js';
const fail = (status, message) => {
  throw Object.assign(new Error(message), { status });
};
function message(value) {
  if (typeof value !== 'string' || !value.trim() || value.length > 500 || value.includes('\0'))
    fail(400, '請填寫公告（最多 500 字）。');
  return value.replace(/\r\n?/g, '\n').trim();
}
// Mutations run inside the application's transaction, including optional push.
export function announcementService(db, notifications, pushAvailable, onSqliteError) {
  const { get, run, all } = sqliteQueries(db, onSqliteError);
  const current = () => get('SELECT id,message,version FROM announcements WHERE active=1') || null;
  const check = (id, version) => {
    const active = current();
    if (!active || active.id !== id || active.version !== version)
      fail(409, '公告已更新或移除，請重新開啟管理公告。');
    return active;
  };
  function publish(body, actor) {
    const text = message(body.message);
    if (body.sendPush !== undefined && typeof body.sendPush !== 'boolean')
      fail(400, '推播選項無效。');
    if (body.sendPush && !pushAvailable) fail(503, '目前無法發送推播，請取消推播選項後發布。');
    const active = current();
    if (body.previousId !== (active?.id || null) || body.previousVersion !== (active?.version || 0))
      fail(409, '目前公告已變更，請重新確認後發布。');
    run('UPDATE announcements SET active=0,updated_at=CURRENT_TIMESTAMP WHERE active=1');
    const id = randomUUID();
    run('INSERT INTO announcements(id,message,created_by) VALUES (?,?,?)', id, text, actor || null);
    if (body.sendPush) {
      const characters = Array.from(text.replace(/\s*\n\s*/g, ' · '));
      const preview = characters.slice(0, 120).join('') + (characters.length > 120 ? '…' : '');
      notifications.publish(
        all('SELECT id FROM players').map((p) => p.id),
        null,
        '管理員公告',
        preview,
        `/sessions#announcement-${id}`,
        'announcements',
      );
    }
    return { ok: true, announcement: current() };
  }
  function update(id, body) {
    check(id, body.version);
    if (body.sendPush) fail(400, '修改公告不會重新發送推播，請發布新公告。');
    run(
      'UPDATE announcements SET message=?,version=version+1,updated_at=CURRENT_TIMESTAMP WHERE id=?',
      message(body.message),
      id,
    );
    return { ok: true, announcement: current() };
  }
  function remove(id, body) {
    check(id, body.version);
    run(
      'UPDATE announcements SET active=0,version=version+1,updated_at=CURRENT_TIMESTAMP WHERE id=?',
      id,
    );
    return { ok: true };
  }
  return { current, publish, update, remove };
}
