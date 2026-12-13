// Medical Reminder — Firebase Edition (v2.0.0)
import { NextFunction, Request, Response } from 'express';

const BLOCKED_PATH_PREFIXES = [
  '/.env',
  '/.git',
  '/.vscode',
  '/.data',
  '/server.ts',
  '/src/server',
  '/src/db',
  '/src/middleware',
  '/migrations',
  '/drizzle',
  '/drizzle.config',
  '/firestore',
  '/firebase-blueprint',
  '/security_spec',
  '/vite.config',
  '/metadata.json',
  '/readme',
  '/walkthrough.md',
  '/package.json',
  '/package-lock.json',
  '/bun.lock',
  '/tsconfig.json',
];

export function exposedFilesGuard(req: Request, res: Response, next: NextFunction) {
  let decodedPath = req.path;
  try {
    decodedPath = decodeURIComponent(req.path);
  } catch {
    return res.status(400).json({ error: 'Invalid request path.' });
  }

  const normalized = decodedPath.toLowerCase();
  if (
    normalized.includes('..') ||
    BLOCKED_PATH_PREFIXES.some(
      (prefix) => normalized === prefix || normalized.startsWith(`${prefix}/`) || normalized.startsWith(`${prefix}.`),
    )
  ) {
    return res.status(404).end();
  }

  next();
}

export function securityHeadersMiddleware(req: Request, res: Response, next: NextFunction) {
  const isProd = process.env.NODE_ENV === 'production';

  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-DNS-Prefetch-Control', 'off');
  res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
  res.setHeader('Origin-Agent-Cluster', '?1');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  res.setHeader(
    'Permissions-Policy',
    'camera=(self), microphone=(), geolocation=(), payment=(), usb=()',
  );

  if (isProd || req.secure || req.headers['x-forwarded-proto'] === 'https') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }

  const scriptSrc = isProd
    ? "script-src 'self' https://apis.google.com https://www.gstatic.com https://accounts.google.com https://www.google.com https://*.firebaseapp.com"
    : "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://apis.google.com https://www.gstatic.com https://accounts.google.com https://www.google.com https://*.firebaseapp.com";

  const csp = [
    "default-src 'self'",
    scriptSrc,
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com data:",
    "img-src 'self' blob: data: https://*.googleusercontent.com https://*.gstatic.com",
    "connect-src 'self' https://*.googleapis.com https://www.googleapis.com https://apis.google.com https://accounts.google.com https://www.google.com https://firestore.googleapis.com https://*.firebaseio.com wss://*.firebaseio.com https://*.firebaseapp.com https://*.web.app https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://www.gstatic.com",
    "frame-src 'self' https://*.firebaseapp.com https://*.web.app https://accounts.google.com https://apis.google.com https://www.google.com",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'self' https://aistudio.google.com https://*.google.com",
  ].join('; ');

  res.setHeader('Content-Security-Policy', csp);
  next();
}

const DEFAULT_APP_ORIGINS = [
  'https://ais-dev-kzsjxqkudysvbvzwwukpfi-467270863019.asia-northeast1.run.app',
  'https://ais-pre-kzsjxqkudysvbvzwwukpfi-467270863019.asia-northeast1.run.app',
];

const TRUSTED_CLOUD_RUN_HOST_RE = /^ais-(?:dev|pre)-[a-z0-9-]+-\d+\.[a-z0-9-]+\.run\.app$/i;

export function getAllowedOrigins(req: Request): Set<string> {
  const allowed = new Set<string>(DEFAULT_APP_ORIGINS);
  const isProd = process.env.NODE_ENV === 'production';

  const envOrigins = (process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  for (const origin of envOrigins) {
    try {
      allowed.add(new URL(origin).origin);
    } catch {
      // ignore invalid origin strings
    }
  }

  for (const singleOrigin of [process.env.APP_URL, process.env.RENDER_EXTERNAL_URL]) {
    if (singleOrigin) {
      try {
        allowed.add(new URL(singleOrigin).origin);
      } catch {
        // ignore invalid origin URL
      }
    }
  }

  // Only allow trusted platform hostnames resolved via Express trust proxy (never arbitrary X-Forwarded-Host values)
  const resolvedHost = (req.hostname || '').trim();
  if (resolvedHost && TRUSTED_CLOUD_RUN_HOST_RE.test(resolvedHost)) {
    allowed.add(`https://${resolvedHost}`);
  }

  if (!isProd) {
    allowed.add('http://localhost:3000');
    allowed.add('http://127.0.0.1:3000');
  }

  return allowed;
}

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

export function corsMiddleware(req: Request, res: Response, next: NextFunction) {
  const originHeader = req.headers.origin;
  const fetchSite = typeof req.headers['sec-fetch-site'] === 'string'
    ? req.headers['sec-fetch-site'].toLowerCase()
    : '';

  res.setHeader('Vary', 'Origin');
  res.setHeader('Cache-Control', 'no-store, private');
  res.setHeader('Pragma', 'no-cache');

  const allowedOrigins = getAllowedOrigins(req);

  if (MUTATING_METHODS.has(req.method) && fetchSite === 'cross-site') {
    if (!originHeader || !allowedOrigins.has(originHeader)) {
      return res.status(403).json({ error: 'Cross-site mutation request blocked.' });
    }
  }

  if (!originHeader) {
    if (req.method === 'OPTIONS') {
      return res.status(204).end();
    }
    return next();
  }

  if (!allowedOrigins.has(originHeader)) {
    return res.status(403).json({ error: 'Cross-origin request blocked by CORS policy.' });
  }

  res.setHeader('Access-Control-Allow-Origin', originHeader);
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type, X-Requested-With');
  res.setHeader('Access-Control-Max-Age', '600');

  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }

  next();
}

interface RateLimitOptions {
  windowMs: number;
  max: number;
  keyPrefix: string;
  message?: string;
  keyResolver?: (req: Request) => string;
}

interface RateLimitEntry {
  count: number;
  resetAt: number;
}

export function createRateLimiter(options: RateLimitOptions) {
  const store = new Map<string, RateLimitEntry>();
  const MAX_KEYS = 10000;

  const cleanup = setInterval(() => {
    const now = Date.now();
    for (const [k, entry] of store.entries()) {
      if (entry.resetAt <= now) {
        store.delete(k);
      }
    }
  }, Math.max(30000, options.windowMs));
  cleanup.unref();

  return (req: Request, res: Response, next: NextFunction) => {
    const now = Date.now();
    const clientKey = options.keyResolver ? options.keyResolver(req) : req.ip || 'unknown';
    const bucketKey = `${options.keyPrefix}:${clientKey}`;

    let entry = store.get(bucketKey);
    if (!entry || entry.resetAt <= now) {
      if (store.size >= MAX_KEYS) {
        const firstKey = store.keys().next().value;
        if (firstKey) store.delete(firstKey);
      }
      entry = { count: 0, resetAt: now + options.windowMs };
    }

    entry.count += 1;
    store.set(bucketKey, entry);

    const remaining = Math.max(0, options.max - entry.count);
    const resetSeconds = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));

    res.setHeader('RateLimit-Limit', String(options.max));
    res.setHeader('RateLimit-Remaining', String(remaining));
    res.setHeader('RateLimit-Reset', String(resetSeconds));

    if (entry.count > options.max) {
      res.setHeader('Retry-After', String(resetSeconds));
      return res.status(429).json({
        error: options.message || 'Too many requests. Please wait a moment and try again.',
      });
    }

    next();
  };
}
