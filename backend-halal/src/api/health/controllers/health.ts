/**
 * /api/health         — liveness  (no DB, used by Docker healthcheck)
 * /api/health/ready   — readiness (verifies DB is reachable)
 * /api/health/metrics — internal metrics: memory, DB pool
 *                       Protected: only accessible from localhost / private IP
 *                       or when METRICS_TOKEN env var matches Bearer token.
 */
declare const strapi: any;

const startedAt = Date.now();

/** Allow metrics only from localhost or with a valid token. */
function isMetricsAllowed(ctx: any): boolean {
  const token = process.env.METRICS_TOKEN;
  if (token) {
    const auth = ctx.request.headers['authorization'] ?? '';
    return auth === `Bearer ${token}`;
  }
  // Fallback: allow from loopback / Docker internal network
  const ip: string = ctx.request.ip ?? '';
  return ip === '127.0.0.1' || ip === '::1' || ip.startsWith('172.') || ip.startsWith('10.');
}

export default {
  // ── Liveness ────────────────────────────────────────────────────────────
  async check(ctx: any) {
    ctx.body = {
      status: 'ok',
      uptimeSeconds: Math.floor((Date.now() - startedAt) / 1000),
      timestamp: new Date().toISOString(),
    };
  },

  // ── Readiness ───────────────────────────────────────────────────────────
  async ready(ctx: any) {
    const checks: Record<string, { status: 'ok' | 'fail'; message?: string }> = {};
    let overall: 'ok' | 'fail' = 'ok';

    try {
      await strapi.db.connection.raw('SELECT 1');
      checks.database = { status: 'ok' };
    } catch (err) {
      overall = 'fail';
      checks.database = {
        status: 'fail',
        message: err instanceof Error ? err.message : 'unknown',
      };
    }

    ctx.status = overall === 'ok' ? 200 : 503;
    ctx.body = { status: overall, checks, uptimeSeconds: Math.floor((Date.now() - startedAt) / 1000), timestamp: new Date().toISOString() };
  },

  // ── Metrics ─────────────────────────────────────────────────────────────
  async metrics(ctx: any) {
    if (!isMetricsAllowed(ctx)) {
      ctx.status = 403;
      ctx.body = { error: 'Forbidden' };
      return;
    }

    const result: Record<string, any> = {
      uptime_seconds: Math.floor((Date.now() - startedAt) / 1000),
      timestamp: new Date().toISOString(),
      node_version: process.version,
    };

    // ── Memory ──
    const mem = process.memoryUsage();
    result.memory = {
      rss_mb:        Math.round(mem.rss / 1024 / 1024),
      heap_used_mb:  Math.round(mem.heapUsed / 1024 / 1024),
      heap_total_mb: Math.round(mem.heapTotal / 1024 / 1024),
      external_mb:   Math.round(mem.external / 1024 / 1024),
    };

    // ── PostgreSQL ──
    try {
      const dbResult: any = await strapi.db.connection.raw(
        `SELECT count(*)::int AS count FROM pg_stat_activity WHERE datname = current_database()`
      );
      // Knex wraps result in { rows: [...] }
      const rows = dbResult?.rows ?? dbResult;
      const count = Array.isArray(rows) ? rows[0]?.count : 0;
      result.database = {
        status: 'connected',
        active_connections: count ?? 0,
      };
    } catch (err) {
      result.database = { status: 'error', message: err instanceof Error ? err.message : 'unknown' };
    }

    ctx.body = result;
  },
};
