// Shared security guard for AgroMotor Vercel serverless APIs:
// 1. Restrictive CORS (allows agromotor.com.ar, Vercel previews, and localhost)
// 2. Per-IP sliding-window rate limiter (protects Copernicus, Open-Meteo, NOAA, SoilGrids quotas)

const ALLOWED_EXACT = new Set([
  'https://agromotor.com.ar',
  'https://www.agromotor.com.ar',
]);

const _buckets = new Map();
const WINDOW_MS = 60 * 1000;

function isAllowedOrigin(origin) {
  if (!origin) return true; // same-origin GET or server/unit test without Origin header
  const o = String(origin).trim().replace(/\/$/, '');
  if (ALLOWED_EXACT.has(o)) return true;
  if (/^https:\/\/[a-z0-9-]+\.vercel\.app$/i.test(o)) return true;
  if (/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(o)) return true;
  return false;
}

function extractClientIp(req) {
  const hdrs = (req && req.headers) || {};
  const xff = hdrs['x-forwarded-for'] || hdrs['X-Forwarded-For'];
  if (xff) return String(xff).split(',')[0].trim();
  const realIp = hdrs['x-real-ip'] || hdrs['X-Real-IP'];
  if (realIp) return String(realIp).trim();
  return (req && req.socket && req.socket.remoteAddress) || 'unknown';
}

function checkRateLimit(key, limit, now) {
  const t = now || Date.now();
  let entry = _buckets.get(key);
  if (!entry || (t - entry.start) >= WINDOW_MS) {
    entry = { start: t, count: 0 };
    _buckets.set(key, entry);
  }
  entry.count += 1;
  if (_buckets.size > 2000) {
    for (const [k, v] of _buckets.entries()) {
      if ((t - v.start) >= WINDOW_MS) _buckets.delete(k);
    }
  }
  return {
    allowed: entry.count <= limit,
    remaining: Math.max(0, limit - entry.count),
    resetSec: Math.max(1, Math.ceil((WINDOW_MS - (t - entry.start)) / 1000)),
  };
}

function applyApiGuard(req, res, opts = {}) {
  const methods = Array.isArray(opts.methods) ? opts.methods : ['GET'];
  const bucket = opts.bucket || 'api';
  const hdrs = (req && req.headers) || {};
  const origin = hdrs.origin || hdrs.Origin || '';

  if (origin && !isAllowedOrigin(origin)) {
    res.setHeader('Vary', 'Origin');
    res.status(403).json({ ok: false, error: 'Origen no autorizado' });
    return false;
  }

  if (origin && isAllowedOrigin(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', methods.concat(['OPTIONS']).join(', '));
    res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
  }

  if (req && req.method === 'OPTIONS') {
    res.status(204).end();
    return false;
  }

  const hasBearer = /^Bearer\s+\S+/i.test(String(hdrs.authorization || hdrs.Authorization || ''));
  const baseLimit = Number(opts.maxPerMin) || 60;
  const limit = hasBearer ? Math.round(baseLimit * 2) : baseLimit;
  const ip = extractClientIp(req);
  const rl = checkRateLimit(bucket + ':' + ip, limit);
  res.setHeader('X-RateLimit-Limit', String(limit));
  res.setHeader('X-RateLimit-Remaining', String(rl.remaining));

  if (!rl.allowed) {
    res.setHeader('Retry-After', String(rl.resetSec));
    res.status(429).json({ ok: false, error: 'Demasiadas consultas; reintentá en ' + rl.resetSec + 's' });
    return false;
  }

  return true;
}

module.exports = {
  applyApiGuard,
  isAllowedOrigin,
  checkRateLimit,
  _resetRateLimits: () => _buckets.clear(),
};
