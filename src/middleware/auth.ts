import { Request, Response, NextFunction } from 'express';
import { eq } from 'drizzle-orm';
import { adminAuth } from '../lib/firebase-admin.ts';
import { getOrCreateUser } from '../db/users.ts';
import { db } from '../db/index.ts';
import { stores } from '../db/schema.ts';
import {
  SESSION_TOKEN_PREFIX,
  extractSessionCookie,
  resolveSessionToken,
} from '../server/authService.ts';

export interface AuthenticatedUser {
  uid: string;
  email?: string;
  name?: string;
}

export interface AuthRequest extends Request {
  user?: AuthenticatedUser;
  storeId?: number;
}

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

function hasValidCookieCsrfSignal(req: Request): boolean {
  if (!MUTATING_METHODS.has(req.method)) return true;

  const requestedWith = req.headers['x-requested-with'];
  if (typeof requestedWith === 'string' && requestedWith.toLowerCase() === 'xmlhttprequest') {
    return true;
  }

  const origin = req.headers.origin;
  const host = (req.headers['x-forwarded-host'] || req.headers.host || '').toString().split(',')[0].trim();
  if (origin && host) {
    try {
      const originHost = new URL(origin).host;
      if (originHost === host) return true;
    } catch {
      return false;
    }
  }

  return false;
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
) => {
  const authHeader = req.headers.authorization;

  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice('Bearer '.length).trim();

    if (token.startsWith(SESSION_TOKEN_PREFIX)) {
      try {
        const sessionUser = await resolveSessionToken(token);
        if (!sessionUser) {
          return res.status(401).json({ error: 'Unauthorized: Invalid or expired session' });
        }
        req.user = {
          uid: sessionUser.uid,
          email: sessionUser.email,
          name: sessionUser.displayName,
        };
        return next();
      } catch (error) {
        console.error(
          'Session verification error:',
          error instanceof Error ? error.message : 'Unknown error',
        );
        return res.status(500).json({ error: 'Failed to verify session. Please try again.' });
      }
    }

    if (
      token.length < 20 ||
      token.length > 8192 ||
      !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token)
    ) {
      return res.status(401).json({ error: 'Unauthorized: Invalid authentication token format' });
    }

    let decodedToken: { uid: string; email?: string; name?: string };
    try {
      const verified = await adminAuth.verifyIdToken(token);
      if (!verified || typeof verified.uid !== 'string' || !verified.uid.trim()) {
        return res.status(401).json({ error: 'Unauthorized: Invalid token claims' });
      }
      decodedToken = {
        uid: verified.uid,
        email: verified.email,
        name: typeof verified.name === 'string' ? verified.name : '',
      };
      req.user = decodedToken;
    } catch (error) {
      const safeCode =
        error && typeof error === 'object' && 'code' in error
          ? String((error as { code: unknown }).code)
          : 'auth_verification_failed';
      console.error('Firebase ID token verification failed:', safeCode);
      return res.status(401).json({ error: 'Unauthorized: Invalid or expired session' });
    }

    try {
      await getOrCreateUser(
        decodedToken.uid,
        decodedToken.email || `${decodedToken.uid}@user.local`,
        decodedToken.name || '',
      );
      return next();
    } catch (error) {
      console.error(
        'Failed to synchronize user account:',
        error instanceof Error ? error.message : 'Unknown error',
      );
      return res.status(500).json({ error: 'Failed to synchronize account data. Please try again.' });
    }
  }

  const cookieToken = extractSessionCookie(req);
  if (cookieToken) {
    if (!hasValidCookieCsrfSignal(req)) {
      return res.status(403).json({ error: 'Forbidden: Missing CSRF verification header' });
    }
    try {
      const sessionUser = await resolveSessionToken(cookieToken);
      if (!sessionUser) {
        return res.status(401).json({ error: 'Unauthorized: Invalid or expired session' });
      }
      req.user = {
        uid: sessionUser.uid,
        email: sessionUser.email,
        name: sessionUser.displayName,
      };
      return next();
    } catch (error) {
      console.error(
        'Cookie session verification error:',
        error instanceof Error ? error.message : 'Unknown error',
      );
      return res.status(500).json({ error: 'Failed to verify session. Please try again.' });
    }
  }

  return res.status(401).json({ error: 'Unauthorized: Missing authentication token' });
};

export const requireStore = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
) => {
  if (!req.user) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  try {
    const [store] = await db
      .select({ id: stores.id })
      .from(stores)
      .where(eq(stores.ownerUid, req.user.uid))
      .limit(1);

    if (!store) {
      return res.status(404).json({ error: 'Store profile not found. Please complete store setup.' });
    }
    req.storeId = store.id;
    next();
  } catch (error) {
    console.error(
      'Failed to resolve store for user:',
      error instanceof Error ? error.message : 'Unknown error',
    );
    return res.status(500).json({ error: 'Failed to load store context.' });
  }
};
