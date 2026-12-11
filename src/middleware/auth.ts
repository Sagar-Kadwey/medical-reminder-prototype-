import { Request, Response, NextFunction } from 'express';
import { DecodedIdToken } from 'firebase-admin/auth';
import { eq } from 'drizzle-orm';
import { adminAuth } from '../lib/firebase-admin.ts';
import { getOrCreateUser } from '../db/users.ts';
import { db } from '../db/index.ts';
import { stores } from '../db/schema.ts';

export interface AuthRequest extends Request {
  user?: DecodedIdToken;
  storeId?: number;
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Unauthorized: Missing authentication token' });
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (
    token.length < 20 ||
    token.length > 8192 ||
    !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token)
  ) {
    return res.status(401).json({ error: 'Unauthorized: Invalid authentication token format' });
  }

  let decodedToken: DecodedIdToken;
  try {
    decodedToken = await adminAuth.verifyIdToken(token);
    if (!decodedToken || typeof decodedToken.uid !== 'string' || !decodedToken.uid.trim()) {
      return res.status(401).json({ error: 'Unauthorized: Invalid token claims' });
    }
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
      typeof decodedToken.name === 'string' ? decodedToken.name : '',
    );
    next();
  } catch (error) {
    console.error(
      'Failed to synchronize user account:',
      error instanceof Error ? error.message : 'Unknown error',
    );
    return res.status(500).json({ error: 'Failed to synchronize account data. Please try again.' });
  }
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
