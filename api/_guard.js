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

function parseBearerJwt(authHeader) {
  const m = String(authHeader || '').match(/^Bearer\s+([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/i);
  if (!m) return null;
  try {
    const payloadB64 = m[1].split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const json = JSON.parse(Buffer.from(payloadB64, 'base64').toString('utf8'));
    if (!json || typeof json !== 'object') return null;
    if (json.exp && (json.exp * 1000) < Date.now()) return { expired: true, sub: json.sub || null };
    return { expired: false, sub: json.sub || null, role: json.role || null };
  } catch (_) {
    return null;
  }
}

function isAllowedReferer(referer) {
  if (!referer) return true;
  try {
    const u = new URL(String(referer));
    return isAllowedOrigin(u.origin);
  } catch (_) {
    return false;
  }
}

function applyApiGuard(req, res, opts = {}) {
  const methods = Array.isArray(opts.methods) ? opts.methods : ['GET'];
  const bucket = opts.bucket || 'api';
  const hdrs = (req && req.headers) || {};
  const origin = hdrs.origin || hdrs.Origin || '';
  const referer = hdrs.referer || hdrs.Referer || '';

  if (origin && !isAllowedOrigin(origin)) {
    res.setHeader('Vary', 'Origin');
    res.status(403).json({ ok: false, error: 'Origen no autorizado' });
    return false;
  }
  if (!origin && referer && !isAllowedReferer(referer)) {
    res.status(403).json({ ok: false, error: 'Referer no autorizado' });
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

  const authRaw = String(hdrs.authorization || hdrs.Authorization || '');
  const jwtInfo = parseBearerJwt(authRaw);
  const validJwt = !!(jwtInfo && !jwtInfo.expired && jwtInfo.sub);
  const requireAuth = Boolean(opts.requireAuth || process.env.REQUIRE_API_AUTH === 'true');
  if (requireAuth && !validJwt) {
    res.status(401).json({ ok: false, error: 'Autenticación requerida' });
    return false;
  }

  const baseLimit = Number(opts.maxPerMin) || 60;
  const limit = validJwt ? Math.round(baseLimit * 2) : baseLimit;
  const identity = validJwt ? ('u:' + jwtInfo.sub) : ('ip:' + extractClientIp(req));
  const rl = checkRateLimit(bucket + ':' + identity, limit);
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
  isAllowedReferer,
  parseBearerJwt,
  checkRateLimit,
  _resetRateLimits: () => _buckets.clear(),
};
