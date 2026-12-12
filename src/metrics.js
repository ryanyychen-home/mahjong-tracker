import { createServer } from 'node:http';
import client from '@prometheus-io/client';

const { Counter, Gauge, Histogram, Registry, collectDefaultMetrics } = client;

const sqliteReasons = new Map([
  [5, 'busy'],
  [6, 'locked'],
  [8, 'read_only'],
  [10, 'io'],
  [11, 'corrupt'],
  [13, 'full'],
  [14, 'cannot_open'],
  [19, 'constraint'],
  [26, 'corrupt'],
]);

export function createMetrics() {
  const registry = new Registry();
  collectDefaultMetrics({ register: registry });
  if (!registry.getSingleMetric('process_resident_memory_bytes')) {
    new Gauge({
      name: 'process_resident_memory_bytes',
      help: 'Resident memory size in bytes.',
      registers: [registry],
      collect() {
        this.set(process.memoryUsage.rss());
      },
    });
  }
  const requests = new Counter({
    name: 'mahjong_http_requests_total',
    help: 'Completed app HTTP requests.',
    labelNames: ['route', 'method', 'status_class'],
    registers: [registry],
  });
  const duration = new Histogram({
    name: 'mahjong_http_request_duration_seconds',
    help: 'Time to complete an app HTTP response.',
    labelNames: ['route', 'method'],
    buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10],
    registers: [registry],
  });
  const stateSize = new Histogram({
    name: 'mahjong_state_response_size_bytes',
    help: 'Uncompressed JSON response size for successful state requests.',
    buckets: [4096, 16384, 65536, 262144, 524288, 1048576, 4194304],
    registers: [registry],
  });
  const sqliteErrors = new Counter({
    name: 'mahjong_sqlite_errors_total',
    help: 'SQLite errors by database operation and primary result code category.',
    labelNames: ['operation', 'reason'],
    registers: [registry],
  });
  const uploads = new Counter({
    name: 'mahjong_avatar_uploads_total',
    help: 'Profile photo processing attempts by outcome.',
    labelNames: ['outcome'],
    registers: [registry],
  });
  for (const outcome of ['success', 'invalid_image', 'encoding_error', 'storage_error']) {
    uploads.labels(outcome).inc(0);
  }
  for (const operation of ['read', 'write']) {
    for (const reason of [...sqliteReasons.values(), 'other']) {
      sqliteErrors.labels(operation, reason).inc(0);
    }
  }

  const server = createServer(async (req, res) => {
    const [path] = req.url.split('?');
    res.setHeader('Cache-Control', 'no-store');
    if (path !== '/metrics') {
      res.writeHead(404).end();
      return;
    }
    if (req.method !== 'GET') {
      res.writeHead(405, { Allow: 'GET' }).end();
      return;
    }
    try {
      const body = await registry.metrics();
      res.writeHead(200, { 'Content-Type': registry.contentType }).end(body);
    } catch (error) {
      console.error('Unable to collect Prometheus metrics', error);
      res.writeHead(500).end();
    }
  });
  return {
    server,
    trackRequest(req, res, route) {
      const method = ['GET', 'POST', 'HEAD', 'OPTIONS'].includes(req.method) ? req.method : 'OTHER';
      const stop = duration.startTimer({ route, method });
      res.once('finish', () => {
        requests.inc({ route, method, status_class: `${Math.floor(res.statusCode / 100)}xx` });
        stop();
      });
    },
    observeStateSize: (bytes) => stateSize.observe(bytes),
    recordSqliteError(operation, error) {
      if (error?.code === 'ERR_SQLITE_ERROR') {
        sqliteErrors.inc({ operation, reason: sqliteReasons.get(error.errcode & 0xff) ?? 'other' });
      }
    },
    recordAvatarUpload: (outcome) => uploads.inc({ outcome }),
  };
}
