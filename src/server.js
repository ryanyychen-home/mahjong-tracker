import { createServer } from 'node:http';
import { inlineStyleImages } from './style-assets.js';
import { seasonConfig, seasonalHtml, seasonalWorker } from './season.js';
import { DatabaseSync } from 'node:sqlite';
import { randomBytes, randomUUID, createHash, timingSafeEqual } from 'node:crypto';
import { readFileSync, readdirSync, mkdirSync, existsSync, statSync } from 'node:fs';
import { dirname, resolve, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { playerNameKey } from '../public/player-name.js';
import { isTitleColor } from '../public/title-colors.js';
import { isAppPath, resolveRoute } from '../public/router.js';
import { pageLoadingPlaceholder } from '../public/loading-state.js';
import { mainNavigation } from '../public/navigation-ui.js';
import { sessionPhase, sessionStartTime } from '../public/session-time.js';
import { paymentService } from './payments.js';
import { gameResultService } from './game-results.js';
import { avatarBodyLimit, avatarStorage, encodeAvatar } from './avatars.js';
import { createMetrics } from './metrics.js';
import { sqliteQueries } from './sqlite-queries.js';
import { createNotifications, notificationConfig } from './notifications.js';
import { announcementService } from './announcements.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const exactApiRoutes = new Set([
  '/api/health',
  '/api/announcements',
  '/api/notifications',
  '/api/notifications/subscribe',
  '/api/notifications/unsubscribe',
  '/api/notifications/preferences',
  '/api/notifications/test',
  '/api/state',
  '/api/payments',
  '/api/payments/mark',
  '/api/payments/remind',
  '/api/payments/record',
  '/api/payments/void',
  '/api/players',
  '/api/profile',
  '/api/profile/avatar',
  '/api/profile/update',
  '/api/admin/login',
  '/api/admin/logout',
  '/api/sessions',
]);
const announcementActionPath = /^\/api\/announcements\/([a-zA-Z0-9_-]+)\/(update|remove)$/;
const avatarPath = /^\/api\/avatars\/([a-zA-Z0-9_-]+)$/;
const sessionActionPath =
  /^\/api\/sessions\/([^/]+)\/(join|add-player|remove-player|leave|result|settings|settle|reopen|delete|delete-result|delete-range-result|rename|date)$/;
const hash = (value) => createHash('sha256').update(value).digest('hex');
const fail = (status, message) => {
  throw Object.assign(new Error(message), { status });
};
const integer = (value) => Number.isSafeInteger(value) && value > 0 && value <= 1000000;
function startTime(value, date) {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(value))
    fail(400, '請輸入有效時間（00:00–23:59）。');
  if (sessionStartTime({ date, start_time: value }) === null)
    fail(400, '此時間因夏令時間調整而不存在，請選擇其他時間。');
  return value;
}
export function parsePoints(value) {
  if (typeof value !== 'string' || !/^[+-]?\d{1,9}$/.test(value.trim()))
    fail(400, '淨輸贏必須為整數；零分請明確輸入 0。');
  const v = value.trim();
  const units = Number(v.replace(/^[+-]/, '')) * 100;
  if (units > 100000000000) fail(400, '點數超出範圍。');
  return v.startsWith('-') ? -units : units;
}
function profileFields(body) {
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  const zelle = typeof body.zelle === 'string' ? body.zelle.trim() : '';
  if (!name || name.length > 12) fail(400, '請填寫姓名（最多 12 字）。');
  if (
    zelle.length > 254 ||
    (zelle && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(zelle) && !/^\+?[\d ()-]{7,25}$/.test(zelle))
  )
    fail(400, 'Zelle 請填寫電話號碼或電子郵件。');
  return { name, zelle };
}
function profileTitle(value = '') {
  if (typeof value !== 'string') fail(400, '稱號請填寫文字（最多 7 字）。');
  const title = value.trim();
  if (Array.from(title).length > 7 || title.includes('\0')) fail(400, '稱號最多 7 字。');
  return title;
}
function profileTitleColor(value = 'lavender') {
  if (!isTitleColor(value)) fail(400, '請選擇稱號的預設顏色。');
  return value;
}
export function createApp({
  dbPath = process.env.DB_PATH || resolve(root, 'data/mahjong.sqlite'),
  password = process.env.ADMIN_PASSWORD,
  secure = process.env.NODE_ENV === 'production',
  metrics,
  push = notificationConfig(),
  season: seasonMode,
} = {}) {
  if (!password || password.length < 12)
    throw new Error('ADMIN_PASSWORD must contain at least 12 characters');
  const season = seasonConfig(seasonMode);
  const assetVersion = hash(
    JSON.stringify(season) +
      readdirSync(resolve(root, 'public'))
        .filter((file) => /\.(html|js|css|svg)$/.test(file))
        .sort()
        .map((file) => readFileSync(resolve(root, 'public', file), 'utf8'))
        .join('\n'),
  ).slice(0, 16);
  if (dbPath !== ':memory:') mkdirSync(dirname(dbPath), { recursive: true });
  const db = new DatabaseSync(dbPath);
  db.exec(
    'PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS migrations (name TEXT PRIMARY KEY);',
  );
  for (const file of readdirSync(resolve(root, 'migrations'))
    .filter((f) => /^\d+.*\.sql$/.test(f))
    .sort()) {
    const name = file.slice(0, -4);
    if (db.prepare('SELECT 1 FROM migrations WHERE name=?').get(name)) continue;
    db.exec('BEGIN IMMEDIATE');
    try {
      db.exec(readFileSync(resolve(root, 'migrations', file), 'utf8'));
      if (name === '003_unique_player_names') {
        const claim = db.prepare(`
          UPDATE players SET name_key = ? WHERE id = ?
          AND NOT EXISTS (SELECT 1 FROM players WHERE name_key = ?)
        `);
        for (const player of db
          .prepare('SELECT id, name FROM players ORDER BY created_at, id')
          .all()) {
          const key = playerNameKey(player.name);
          claim.run(key, player.id, key);
        }
      }
      db.prepare('INSERT INTO migrations VALUES (?)').run(name);
      db.exec('COMMIT');
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }
  }
  const { get, all, run, exec } = sqliteQueries(db, metrics?.recordSqliteError);
  const gameResults = gameResultService(db, parsePoints, metrics?.recordSqliteError);
  const notifications = createNotifications(db, push);
  const announcements = announcementService(db, notifications, !!push, metrics?.recordSqliteError);
  const transaction = (fn, after) => {
    exec('BEGIN IMMEDIATE');
    try {
      const before = after ? get('SELECT total_changes() AS n').n : 0;
      const value = fn();
      if (after && get('SELECT total_changes() AS n').n !== before) after();
      exec('COMMIT');
      return value;
    } catch (e) {
      exec('ROLLBACK');
      throw e;
    }
  };
  const createPlayer = (fields) => {
    const { name, zelle } = profileFields(fields);
    const title = profileTitle(fields.title);
    const titleColor = profileTitleColor(fields.title_color);
    const key = playerNameKey(name);
    if (all('SELECT name FROM players').some((player) => playerNameKey(player.name) === key))
      fail(409, '此姓名已被使用，請選擇現有玩家或使用其他姓名。');
    const id = randomUUID();
    run(
      'INSERT INTO players(id,name,title,title_color,zelle,name_key) VALUES (?,?,?,?,?,?)',
      id,
      name,
      title,
      titleColor,
      zelle,
      key,
    );
    return id;
  };
  const payments = paymentService(
    db,
    metrics?.recordSqliteError,
    notifications.paymentChanged,
    notifications.remind,
  );
  const avatars = avatarStorage(dbPath === ':memory:' ? null : resolve(dirname(dbPath), 'avatars'));
  const server = createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'same-origin');
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
    );
    try {
      const url = new URL(req.url, 'http://localhost');
      const avatarRoute = avatarPath.exec(url.pathname);
      const announcementAction = announcementActionPath.exec(url.pathname);
      const sessionAction = sessionActionPath.exec(url.pathname);
      if (metrics) {
        let route = 'static';
        if (exactApiRoutes.has(url.pathname)) route = url.pathname;
        else if (avatarRoute) route = '/api/avatars/:playerId';
        else if (announcementAction) route = `/api/announcements/:id/${announcementAction[2]}`;
        else if (sessionAction) route = `/api/sessions/:id/${sessionAction[2]}`;
        else if (url.pathname.startsWith('/api/')) route = 'unknown_api';
        else if (isAppPath(url.pathname)) route = 'app_page';
        metrics.trackRequest(req, res, route);
      }
      if (!url.pathname.startsWith('/api/')) {
        if (req.method !== 'GET') fail(405, '不支援此操作。');
        const path = resolve(
          root,
          'public',
          isAppPath(url.pathname) ? 'index.html' : '.' + url.pathname,
        );
        if (
          !path.startsWith(resolve(root, 'public') + '\\') &&
          !path.startsWith(resolve(root, 'public') + '/')
        )
          fail(404, '找不到頁面。');
        if (!existsSync(path) || !statSync(path).isFile()) fail(404, '找不到頁面。');
        res.setHeader(
          'Content-Type',
          {
            '.html': 'text/html; charset=utf-8',
            '.css': 'text/css',
            '.js': 'text/javascript',
            '.webmanifest': 'application/manifest+json; charset=utf-8',
            '.svg': 'image/svg+xml',
            '.png': 'image/png',
            '.webp': 'image/webp',
            '.ico': 'image/x-icon',
            '.ttf': 'font/ttf',
            '.woff2': 'font/woff2',
            '.txt': 'text/plain; charset=utf-8',
          }[extname(path)] || 'application/octet-stream',
        );
        let content = readFileSync(path);
        if (/^\/apple-touch-icon(?:-v\d+)?\.png$/.test(url.pathname))
          res.setHeader('Cache-Control', 'public, max-age=86400');
        else if (/^\/Huninn-Regular\.[a-f0-9]{16}\.woff2$/.test(url.pathname))
          res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        if (['.html', '.js', '.css'].includes(extname(path))) {
          content = content.toString('utf8');
        }
        if (extname(path) === '.html') {
          content = seasonalHtml(content, season);
          // Share navigation and skeletons with the client to avoid layout shifts.
          const route = resolveRoute(url.pathname);
          content = content.replace(
            '<!--initial-loading-->',
            mainNavigation(route.page === 'player' ? null : route.section, { inert: true }) +
              (pageLoadingPlaceholder(route) || pageLoadingPlaceholder({ page: 'sessions' })),
          );
          content = content.replace(
            /(src|href)="(\/[^"?]+\.(?:js|css))"/g,
            `$1="$2?v=${assetVersion}"`,
          );
        } else if (extname(path) === '.js') {
          if (url.pathname === '/sw.js') content = seasonalWorker(content, season);
          content = content.replace(
            /from\s*(['"])(\.\/[^'"?]+\.js)\1/g,
            `from $1$2?v=${assetVersion}$1`,
          );
        } else if (extname(path) === '.css') {
          content = inlineStyleImages(content, (asset) =>
            readFileSync(resolve(root, 'public', '.' + asset)),
          );
          content = content.replace(
            /url\((['"]?)(\/[^'"()\s?]+\.svg)\1\)/g,
            `url($1$2?v=${assetVersion}$1)`,
          );
        }
        res.end(content);
        return;
      }
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      if (url.pathname === '/api/health') {
        res.end(JSON.stringify({ ok: !!get('SELECT 1') }));
        return;
      }
      if (req.method === 'GET' && avatarRoute) {
        const photo = avatars.read(avatarRoute[1]);
        if (!photo) fail(404, '找不到玩家照片。');
        res.setHeader('Content-Type', 'image/webp');
        if (url.searchParams.get('v') === photo.version)
          res.setHeader('Cache-Control', 'private, max-age=31536000, immutable');
        res.end(photo.bytes);
        return;
      }
      if (req.method !== 'GET') {
        if (req.headers['sec-fetch-site'] === 'cross-site') fail(403, '請從本站進行操作。');
        if (
          req.headers.origin &&
          req.headers.origin !==
            (process.env.PUBLIC_ORIGIN || `${secure ? 'https' : 'http'}://${req.headers.host}`)
        )
          fail(403, '來源不符。');
        if (!req.headers['content-type']?.startsWith('application/json'))
          fail(415, '請使用 JSON。');
      }
      let raw = '';
      const bodyLimit = url.pathname === '/api/profile/avatar' ? avatarBodyLimit : 16384;
      for await (const chunk of req) {
        raw += chunk;
        if (raw.length > bodyLimit) fail(413, '資料過長。');
      }
      let body = {};
      try {
        body = raw ? JSON.parse(raw) : {};
      } catch {
        fail(400, '資料格式錯誤。');
      }
      if (!body || typeof body !== 'object' || Array.isArray(body)) fail(400, '資料格式錯誤。');
      const now = Date.now();
      const cookieName = secure ? '__Host-mahjong' : 'mahjong';
      let token = req.headers.cookie
        ?.split(';')
        .map((x) => x.trim())
        .find((x) => x.startsWith(cookieName + '='))
        ?.slice(cookieName.length + 1);
      let device =
        token && get('SELECT * FROM devices WHERE token_hash=? AND expires_at>?', hash(token), now);
      const setCookie = (t) =>
        res.setHeader(
          'Set-Cookie',
          `${cookieName}=${t}; Path=/; HttpOnly; SameSite=Strict; Max-Age=31536000${secure ? '; Secure' : ''}`,
        );
      if (!device) {
        token = randomBytes(32).toString('hex');
        run(
          'INSERT INTO devices(token_hash,player_id,admin_until,expires_at) VALUES (?,NULL,0,?)',
          hash(token),
          now + 31536000000,
        );
        device = get('SELECT * FROM devices WHERE token_hash=?', hash(token));
        setCookie(token);
      }
      if (!device.notification_id) {
        device.notification_id = randomUUID();
        run(
          'UPDATE devices SET notification_id=? WHERE token_hash=?',
          device.notification_id,
          hash(token),
        );
      }
      const admin = () => {
        if (device.admin_until <= now) fail(403, '需要管理員權限。');
      };
      const player = () => {
        if (!device.player_id) fail(400, '請先選擇玩家。');
        return device.player_id;
      };
      const session = (id) => {
        const s = get('SELECT * FROM sessions WHERE id=? AND deleted_at IS NULL', id);
        if (!s) fail(404, '找不到牌局。');
        return s;
      };
      const scoring = (fallback = { base_units: 300, tai_units: 100, multiplier_units: 2500 }) => {
        const fixed = (value, scale, defaultValue, label) => {
          if (value === undefined) return defaultValue;
          if (
            typeof value !== 'string' ||
            !new RegExp(`^\\d{1,7}(\\.\\d{1,${scale}})?$`).test(value)
          )
            fail(400, `${label}請輸入正數，最多 ${scale} 位小數。`);
          const [whole, fraction = ''] = value.split('.');
          const units = Number(whole) * 10 ** scale + Number(fraction.padEnd(scale, '0'));
          if (units <= 0 || units > 100000000) fail(400, `${label}超出範圍。`);
          return units;
        };
        return [
          fixed(body.base, 2, fallback.base_units, '底'),
          fixed(body.tai, 2, fallback.tai_units, '台'),
          fixed(body.multiplier, 4, fallback.multiplier_units, '倍率'),
        ];
      };
      const version = (s) => {
        if (!Number.isSafeInteger(body.version) || body.version !== s.version)
          fail(409, '資料已更新，請重新整理後再試。');
      };
      let result = { ok: true };
      if (url.pathname.startsWith('/api/notifications')) {
        player();
        if (req.method === 'GET' && url.pathname === '/api/notifications')
          result = notifications.settings(device);
        else if (req.method === 'POST') {
          if (body.playerId !== device.player_id) fail(409, '目前玩家已切換，請重新開啟設定。');
          transaction(() => {
            if (url.pathname === '/api/notifications/subscribe')
              notifications.subscribe(device, body.subscription);
            else if (url.pathname === '/api/notifications/unsubscribe')
              notifications.unbind(device.notification_id);
            else if (url.pathname === '/api/notifications/preferences')
              notifications.preference(device, body.category, body.enabled);
            else if (url.pathname === '/api/notifications/test')
              notifications.publish([player()], null, '推播測試', '通知已成功送達。', '/sessions');
            else fail(404, '找不到操作。');
          });
        } else fail(404, '找不到操作。');
      } else if (req.method === 'GET' && url.pathname === '/api/state') {
        const players = all(
          'SELECT id,name,title,title_color,zelle,created_at,version FROM players ORDER BY created_at,id',
        );
        const avatarVersions = new Map(players.map(({ id }) => [id, avatars.version(id)]));
        result = {
          assetVersion,
          announcement: announcements.current(),
          pushAvailable: !!push,
          playerId: device.player_id,
          admin: device.admin_until > now,
          players: players.map((p) => ({ ...p, avatarVersion: avatarVersions.get(p.id) })),
          sessions: all(
            'SELECT * FROM sessions WHERE deleted_at IS NULL ORDER BY date,created_at,id',
          ).map((s) => ({
            ...s,
            participants: all(
              "SELECT p.id,p.name,p.title,p.title_color,p.zelle,t.rowid AS join_order,CASE WHEN r.deleted=0 THEN r.points END AS points,CASE WHEN r.deleted=0 THEN r.rounds END AS rounds,CASE WHEN r.deleted=0 THEN r.note ELSE '' END AS note,r.version AS result_version FROM participation t JOIN players p ON p.id=t.player_id LEFT JOIN results r ON r.session_id=t.session_id AND r.player_id=t.player_id WHERE t.session_id=? AND t.left_at IS NULL ORDER BY t.rowid",
              s.id,
            ).map((p) => ({
              ...p,
              avatarVersion: avatarVersions.get(p.id),
              ...(s.recording_mode === 'ranges'
                ? {
                    entries: all(
                      'SELECT id,start_game,end_game,points,note,participation_rounds,rounds_played FROM game_results WHERE session_id=? AND player_id=? AND deleted=0 ORDER BY start_game,id',
                      s.id,
                      p.id,
                    ),
                  }
                : {}),
            })),
          })),
        };
      } else if (req.method === 'GET' && url.pathname === '/api/payments') {
        result = await payments.view();
      } else if (req.method === 'POST' && url.pathname === '/api/payments/remind') {
        if (body.playerId !== player()) fail(409, '目前玩家已切換，請重新確認提醒。');
        result = await payments.remind(body, device.player_id);
      } else if (req.method === 'POST' && url.pathname === '/api/payments/mark') {
        result = await payments.mark(body, device.player_id, device.admin_until > now);
      } else if (req.method === 'POST' && url.pathname === '/api/payments/record') {
        result = await payments.mark(body, device.player_id, device.admin_until > now, true);
      } else if (req.method === 'POST' && url.pathname === '/api/payments/void') {
        result = payments.voidPayment(body, device.player_id, device.admin_until > now);
      } else if (req.method === 'POST' && url.pathname === '/api/players') {
        transaction(() => {
          const id = createPlayer(body);
          if (device.player_id) notifications.unbind(device.notification_id);
          run('UPDATE devices SET player_id=? WHERE token_hash=?', id, hash(token));
        });
      } else if (req.method === 'POST' && url.pathname === '/api/profile') {
        if (body.expectedPlayerId !== undefined && body.expectedPlayerId !== device.player_id)
          fail(409, '目前玩家已切換，請重新確認。');
        if (
          body.playerId !== null &&
          (typeof body.playerId !== 'string' ||
            !body.playerId ||
            !get('SELECT 1 FROM players WHERE id=?', body.playerId))
        )
          fail(400, '請選擇現有玩家。');
        transaction(() => {
          if (device.player_id !== body.playerId) notifications.unbind(device.notification_id);
          run('UPDATE devices SET player_id=? WHERE token_hash=?', body.playerId, hash(token));
        });
      } else if (req.method === 'POST' && url.pathname === '/api/profile/avatar') {
        const id = player();
        if (body.playerId !== id) fail(409, '目前玩家已切換，請重新開啟個人資料。');
        const bytes = await encodeAvatar(body.png).catch(() => {
          metrics?.recordAvatarUpload('encoding_error');
          fail(400, '請選擇有效的照片（最多 2 MB）。');
        });
        if (!bytes) {
          metrics?.recordAvatarUpload('invalid_image');
          fail(400, '請選擇有效的照片（最多 2 MB）。');
        }
        const current = get('SELECT player_id FROM devices WHERE token_hash=?', hash(token));
        if (current?.player_id !== id) fail(409, '目前玩家已切換，請重新開啟個人資料。');
        try {
          if (!avatars.replace(id, bytes)) fail(503, '目前無法儲存玩家照片。');
          result.avatarVersion = avatars.version(id);
        } catch (error) {
          metrics?.recordAvatarUpload('storage_error');
          throw error;
        }
        metrics?.recordAvatarUpload('success');
      } else if (req.method === 'POST' && url.pathname === '/api/profile/update') {
        transaction(() => {
          const id = player();
          if (body.playerId !== id) fail(409, '目前玩家已切換，請重新開啟個人資料。');
          const current = get('SELECT * FROM players WHERE id=?', id);
          version(current);
          const { name, zelle } = profileFields(body);
          const title = profileTitle(body.title === undefined ? current.title : body.title);
          const titleColor = profileTitleColor(
            body.title_color === undefined ? current.title_color : body.title_color,
          );
          const key = playerNameKey(name);
          const renamed = key !== playerNameKey(current.name);
          if (
            renamed &&
            all('SELECT name FROM players WHERE id<>?', id).some(
              (p) => playerNameKey(p.name) === key,
            )
          ) {
            fail(409, '此姓名已被使用，請使用其他姓名。');
          }
          run(
            'UPDATE players SET name=?,title=?,title_color=?,zelle=?,name_key=?,version=version+1 WHERE id=?',
            name,
            title,
            titleColor,
            zelle,
            renamed ? key : current.name_key,
            id,
          );
        });
      } else if (req.method === 'POST' && url.pathname === '/api/admin/login') {
        const key = hash(req.socket.remoteAddress || 'unknown');
        const attempt = get('SELECT * FROM login_attempts WHERE key=?', key);
        if (attempt && attempt.reset_at > now && attempt.count >= 10)
          fail(429, '嘗試次數過多，請於 15 分鐘後再試。');
        run(
          'INSERT INTO login_attempts VALUES (?,1,?) ON CONFLICT(key) DO UPDATE SET count=CASE WHEN reset_at<=? THEN 1 ELSE count+1 END,reset_at=CASE WHEN reset_at<=? THEN excluded.reset_at ELSE reset_at END',
          key,
          now + 900000,
          now,
          now,
        );
        if (
          typeof body.password !== 'string' ||
          !timingSafeEqual(Buffer.from(hash(body.password)), Buffer.from(hash(password)))
        )
          fail(401, '管理員密碼不正確。');
        const next = randomBytes(32).toString('hex');
        transaction(() => {
          run(
            'UPDATE devices SET token_hash=?,admin_until=? WHERE token_hash=?',
            hash(next),
            now + 2592000000,
            hash(token),
          );
          run('DELETE FROM login_attempts WHERE key=?', key);
        });
        setCookie(next);
      } else if (req.method === 'POST' && url.pathname === '/api/admin/logout') {
        run('UPDATE devices SET admin_until=0 WHERE token_hash=?', hash(token));
      } else if (req.method === 'POST' && url.pathname === '/api/announcements') {
        admin();
        result = transaction(() => announcements.publish(body, device.player_id));
      } else if (req.method === 'POST' && announcementAction) {
        admin();
        const [, id, action] = announcementAction;
        result = transaction(() => announcements[action](id, body));
      } else if (req.method === 'POST' && url.pathname === '/api/sessions') {
        admin();
        if (
          typeof body.date !== 'string' ||
          !/^\d{4}-\d{2}-\d{2}$/.test(body.date) ||
          !Number.isFinite(Date.parse(body.date)) ||
          new Date(body.date).toISOString().slice(0, 10) !== body.date
        )
          fail(400, '請輸入有效日期。');
        if (typeof body.title !== 'string' || body.title.length > 100)
          fail(400, '標題最多 100 字。');
        const rounds = body.totalRounds === undefined ? 1 : body.totalRounds;
        if (!integer(rounds)) fail(400, '總將數必須為正整數。');
        const [base, tai, multiplier] = scoring();
        const time = startTime(body.startTime, body.date);
        if (body.recordingMode !== undefined && body.recordingMode !== 'ranges')
          fail(400, '牌局統一使用按將記錄，請重新整理後再試。');
        const mode = 'ranges';
        run(
          'INSERT INTO sessions(id,date,title,total_rounds,base_units,tai_units,multiplier_units,start_time,recording_mode) VALUES (?,?,?,?,?,?,?,?,?)',
          randomUUID(),
          body.date,
          body.title.trim(),
          rounds,
          base,
          tai,
          multiplier,
          time,
          mode,
        );
      } else {
        if (req.method !== 'POST' || !sessionAction) fail(404, '找不到操作。');
        const [, id, action] = sessionAction;
        const updateSession = (fn) =>
          transaction(fn, () => notifications.sessionChanged(id, action, body, device.player_id));
        updateSession(() => {
          const s = session(id);
          if (action === 'date') {
            admin();
            version(s);
            if (
              typeof body.date !== 'string' ||
              !/^\d{4}-\d{2}-\d{2}$/.test(body.date) ||
              !Number.isFinite(Date.parse(body.date)) ||
              new Date(body.date).toISOString().slice(0, 10) !== body.date
            )
              fail(400, '請輸入有效日期。');

            const time = startTime(
              body.startTime === undefined ? s.start_time : body.startTime,
              body.date,
            );
            run(
              'UPDATE sessions SET date=?,start_time=?,version=version+1,revision=revision+1 WHERE id=?',
              body.date,
              time,
              id,
            );
            return;
          }
          if (action === 'rename') {
            admin();
            version(s);
            if (typeof body.title !== 'string' || body.title.length > 100)
              fail(400, '標題最多 100 字。');
            run(
              'UPDATE sessions SET title=?,version=version+1,revision=revision+1 WHERE id=?',
              body.title.trim(),
              id,
            );
            return;
          }
          if (action === 'delete') {
            admin();
            version(s);
            if (body.revision !== s.revision)
              fail(409, '牌局已有新成績或玩家加入，請重新整理後確認刪除。');
            run(
              'UPDATE sessions SET deleted_at=CURRENT_TIMESTAMP,version=version+1,revision=revision+1 WHERE id=?',
              id,
            );
            return;
          }
          if (action === 'reopen') {
            admin();
            version(s);
            if (s.status !== 'settled') fail(409, '牌局已開放。');
            run("UPDATE sessions SET status='active',version=version+1 WHERE id=?", id);
            return;
          }
          if (
            s.status === 'settled' &&
            (action !== 'settings' ||
              ['totalRounds', 'base', 'tai', 'multiplier'].some((key) => body[key] !== undefined))
          )
            fail(409, '牌局已結算，請由管理員重新開放。');
          if (
            ['result', 'delete-result', 'delete-range-result', 'settle'].includes(action) &&
            sessionPhase(s) === 'future'
          )
            fail(400, '未來牌局尚未開放填寫成績或結算；請於預定開始時間（洛杉磯時間）後再試。');
          if (action === 'join' || action === 'add-player') {
            let pid;
            if (action === 'add-player') {
              admin();
              version(s);
              if (body.name !== undefined) {
                if (body.playerId !== undefined) fail(400, '請選擇現有玩家，或填寫新玩家姓名。');
                // Creation and session membership commit together; keep the admin's identity.
                pid = createPlayer(body);
                result.playerId = pid;
              } else {
                if (typeof body.playerId !== 'string' || !body.playerId)
                  fail(400, '請選擇要加入的玩家。');
                if (!get('SELECT 1 FROM players WHERE id=?', body.playerId))
                  fail(404, '找不到玩家。');
                pid = body.playerId;
              }
            } else {
              pid = player();
              if (body.playerId !== undefined && body.playerId !== pid)
                fail(409, '目前玩家已切換，請重新確認。');
            }
            run(
              'INSERT INTO participation(session_id,player_id) VALUES (?,?) ON CONFLICT(session_id,player_id) DO UPDATE SET left_at=NULL WHERE participation.left_at IS NOT NULL',
              id,
              pid,
            );
            return;
          }
          if (action === 'remove-player') {
            admin();
            if (typeof body.playerId !== 'string' || !body.playerId)
              fail(400, '請選擇要移除的玩家。');
            const member = get(
              'SELECT left_at FROM participation WHERE session_id=? AND player_id=?',
              id,
              body.playerId,
            );
            if (!member || member.left_at) return;
            version(s);
            if (body.revision !== s.revision) fail(409, '牌局資料已更新，請重新整理後再確認移除。');
            if (
              body.onlyEmpty &&
              get(
                'SELECT 1 FROM results WHERE session_id=? AND player_id=? AND deleted=0',
                id,
                body.playerId,
              )
            )
              fail(409, '此玩家已有成績，請重新確認移除。');
            run(
              'UPDATE game_results SET deleted=1 WHERE session_id=? AND player_id=? AND deleted=0',
              id,
              body.playerId,
            );
            run(
              'UPDATE results SET deleted=1,version=version+1 WHERE session_id=? AND player_id=? AND deleted=0',
              id,
              body.playerId,
            );
            run(
              'UPDATE participation SET left_at=CURRENT_TIMESTAMP WHERE session_id=? AND player_id=?',
              id,
              body.playerId,
            );
            return;
          }
          if (action === 'leave') {
            const pid = player();
            if (body.playerId !== pid) fail(409, '目前玩家已切換，請重新確認。');
            const member = get(
              'SELECT left_at FROM participation WHERE session_id=? AND player_id=?',
              id,
              pid,
            );
            if (!member || member.left_at) return;
            version(s);
            if (body.revision !== s.revision) fail(409, '牌局資料已更新，請重新整理後再確認退出。');
            if (
              get('SELECT 1 FROM results WHERE session_id=? AND player_id=? AND deleted=0', id, pid)
            )
              fail(409, '請先刪除自己的成績，再退出牌局。');
            run(
              'UPDATE participation SET left_at=CURRENT_TIMESTAMP WHERE session_id=? AND player_id=?',
              id,
              pid,
            );
            return;
          }
          if (action === 'delete-result' || action === 'delete-range-result') {
            if (!device.player_id || body.playerId !== device.player_id) admin();
            if (s.recording_mode === 'ranges') {
              gameResults.remove(s, body.playerId, body, action === 'delete-result');
              return;
            }
            if (action === 'delete-range-result') fail(400, '此牌局使用整場記錄。');
            const old = get(
              'SELECT * FROM results WHERE session_id=? AND player_id=?',
              id,
              body.playerId,
            );
            if (!old || old.deleted) fail(404, '找不到成績。');
            if (body.version !== old.version) fail(409, '成績已被更新，請重新整理後再試。');
            run(
              'UPDATE results SET deleted=1,version=version+1 WHERE session_id=? AND player_id=?',
              id,
              body.playerId,
            );
            return;
          }
          if (action === 'result') {
            const pid = body.playerId || player();
            if (pid !== device.player_id) admin();
            if (s.recording_mode === 'ranges') {
              gameResults.save(s, pid, body);
              return;
            }
            if (
              !get(
                'SELECT 1 FROM participation WHERE session_id=? AND player_id=? AND left_at IS NULL',
                id,
                pid,
              )
            )
              fail(400, '請先加入牌局。');
            const old = get('SELECT * FROM results WHERE session_id=? AND player_id=?', id, pid);
            if (body.version !== (old?.version || 0)) fail(409, '成績已被更新，請重新整理後再試。');
            const points = parsePoints(body.points);
            const note =
              body.note === undefined ? (old?.deleted ? '' : (old?.note ?? '')) : body.note;
            if (typeof note !== 'string' || note.length > 500) fail(400, '心得最多 500 字。');
            if (!integer(body.rounds)) fail(400, '參與將數必須為正整數。');
            if (body.rounds > s.total_rounds) fail(400, '參與將數不能超過總將數。');
            run(
              'INSERT INTO results(session_id,player_id,points,rounds,note,version) VALUES (?,?,?,?,?,1) ON CONFLICT(session_id,player_id) DO UPDATE SET points=excluded.points,rounds=excluded.rounds,note=excluded.note,deleted=0,version=results.version+1',
              id,
              pid,
              points,
              body.rounds,
              note.trim(),
            );
            return;
          }
          admin();
          version(s);
          if (action === 'settings') {
            const date = body.date === undefined ? s.date : body.date;
            if (
              typeof date !== 'string' ||
              !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
              !Number.isFinite(Date.parse(date)) ||
              new Date(date).toISOString().slice(0, 10) !== date
            )
              fail(400, '請輸入有效日期。');
            const time = startTime(
              body.startTime === undefined ? s.start_time : body.startTime,
              date,
            );
            const title = body.title === undefined ? s.title : body.title;
            if (typeof title !== 'string' || title.length > 100) fail(400, '標題最多 100 字。');
            const total = body.totalRounds === undefined ? s.total_rounds : body.totalRounds;
            if (!integer(total)) fail(400, '總將數必須為正整數。');
            if (
              get(
                'SELECT 1 FROM game_results WHERE session_id=? AND deleted=0 AND end_game>?',
                id,
                total,
              )
            )
              fail(400, '總將數不能低於已記錄的結束將。');
            if (
              get('SELECT 1 FROM results WHERE session_id=? AND deleted=0 AND rounds>?', id, total)
            )
              fail(400, '總將數不能低於已填寫的參與將數。');
            const [base, tai, multiplier] = scoring(s);
            run(
              'UPDATE sessions SET title=?,date=?,start_time=?,total_rounds=?,base_units=?,tai_units=?,multiplier_units=?,version=version+1,revision=revision+1 WHERE id=?',
              title.trim(),
              date,
              time,
              total,
              base,
              tai,
              multiplier,
              id,
            );
          } else if (action === 'settle') {
            const lastReported =
              s.recording_mode === 'ranges'
                ? get(
                    'SELECT MAX(end_game) AS last FROM game_results WHERE session_id=? AND deleted=0',
                    id,
                  ).last
                : s.total_rounds;
            const totalRounds = lastReported || s.total_rounds;
            const trimming = totalRounds < s.total_rounds;
            if (trimming && (body.trimToRounds !== totalRounds || body.revision !== s.revision))
              fail(409, '牌局仍有未填成績的多餘將數，請重新確認移除後結算。');
            if (body.trimToRounds !== undefined && body.trimToRounds !== totalRounds)
              fail(409, '牌局成績已更新，請重新確認結算將數。');
            if (body.revision !== undefined && body.revision !== s.revision)
              fail(409, '牌局資料已更新，請重新確認結算。');
            const rows = all(
              'SELECT r.points,r.rounds FROM participation p LEFT JOIN results r ON r.session_id=p.session_id AND r.player_id=p.player_id AND r.deleted=0 WHERE p.session_id=? AND p.left_at IS NULL',
              id,
            );
            if (!rows.length || rows.some((r) => r.points === null || r.rounds > totalRounds))
              fail(400, '每位參與玩家都必須填寫完整成績，且參與將數不得超過總將數。');
            if (rows.reduce((sum, r) => sum + BigInt(r.points), 0n) !== 0n)
              fail(400, '點數合計必須剛好為 0。');
            if (
              rows.reduce((sum, r) => sum + r.rounds, 0) !== totalRounds * 4 &&
              !body.acknowledgeWarning
            )
              fail(
                400,
                '參與將數合計與四人牌局預期不同；三人牌局或其他輪替情況可由管理員確認後結算。',
              );
            run(
              "UPDATE sessions SET status='settled',total_rounds=?,version=version+1,revision=revision+? WHERE id=?",
              totalRounds,
              Number(trimming),
              id,
            );
          }
        });
      }
      const response = JSON.stringify(result);
      if (metrics && req.method === 'GET' && url.pathname === '/api/state')
        res.once('finish', () => metrics.observeStateSize(Buffer.byteLength(response)));
      res.end(response);
    } catch (e) {
      res.statusCode = e.status || 500;
      res.end(JSON.stringify({ error: e.status ? e.message : '伺服器發生錯誤，請稍後再試。' }));
      if (!e.status) console.error(e);
    }
  });
  server.once('listening', notifications.start);
  server.once('close', notifications.stop);
  return { server, db, notifications };
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const storagePaths = {
    data: dirname(resolve(process.env.DB_PATH || resolve(root, 'data/mahjong.sqlite'))),
  };
  if (process.env.BACKUP_PATH) storagePaths.backups = process.env.BACKUP_PATH;
  const metrics = createMetrics({ storagePaths });
  const { server, db } = createApp({ metrics });
  server.listen(Number(process.env.PORT || 3000), process.env.APP_HOST || '0.0.0.0', () =>
    console.log('Mahjong tracker listening'),
  );
  metrics.server.listen(
    Number(process.env.METRICS_PORT || 9091),
    process.env.METRICS_HOST || '127.0.0.1',
    () => console.log('Prometheus metrics listener ready'),
  );
  process.once('SIGTERM', async () => {
    await Promise.all(
      [server, metrics.server].map((http) => new Promise((done) => http.close(done))),
    );
    db.close();
  });
}
