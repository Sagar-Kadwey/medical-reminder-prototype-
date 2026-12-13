// Medical Reminder — Firebase Edition (v2.0.0)
import crypto from 'crypto';
import { Router } from 'express';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/index.ts';
import { storeSettings, stores, users } from '../db/schema.ts';
import { hasValidCookieCsrfSignal } from '../middleware/auth.ts';
import { createRateLimiter } from '../middleware/security.ts';
import { sanitizePlainText } from '../utils/sanitize.ts';
import {
  SESSION_TOKEN_PREFIX,
  clearSessionCookie,
  createSession,
  extractSessionCookie,
  hashPassword,
  normalizeEmail,
  resolveSessionToken,
  revokeSessionToken,
  setSessionCookie,
  verifyPassword,
} from './authService.ts';

const authRouter = Router();

const authRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 25,
  keyPrefix: 'api-auth',
  message: 'Too many authentication attempts. Please wait a few minutes and try again.',
});

const signUpSchema = z.object({
  email: z
    .string()
    .trim()
    .email('Please enter a valid email address.')
    .max(200),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters long.')
    .max(128, 'Password is too long.')
    .refine(
      (val) => /[A-Za-z]/.test(val) && /\d/.test(val),
      'Password must include both letters and numbers.',
    ),
  displayName: z
    .string()
    .optional()
    .default('')
    .transform((v) => sanitizePlainText(v, 100)),
});

const signInSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address.').max(200),
  password: z.string().min(1, 'Password is required.').max(128),
});

async function loadStoreContext(uid: string) {
  const [store] = await db
    .select()
    .from(stores)
    .where(eq(stores.ownerUid, uid))
    .limit(1);

  if (!store) {
    return { store: null, settings: null };
  }

  let [settings] = await db
    .select()
    .from(storeSettings)
    .where(eq(storeSettings.storeId, store.id))
    .limit(1);

  if (!settings) {
    [settings] = await db
      .insert(storeSettings)
      .values({ storeId: store.id })
      .returning();
  }

  return { store, settings };
}

authRouter.get('/session', async (req, res) => {
  try {
    let rawToken = extractSessionCookie(req);
    const authHeader = req.headers.authorization;
    if (!rawToken && authHeader?.startsWith('Bearer ')) {
      const candidate = authHeader.slice('Bearer '.length).trim();
      if (candidate.startsWith(SESSION_TOKEN_PREFIX)) {
        rawToken = candidate;
      }
    }

    if (!rawToken) {
      return res.json({ authenticated: false, user: null, store: null, settings: null });
    }

    const sessionUser = await resolveSessionToken(rawToken);
    if (!sessionUser) {
      clearSessionCookie(req, res);
      return res.json({ authenticated: false, user: null, store: null, settings: null });
    }

    const { store, settings } = await loadStoreContext(sessionUser.uid);

    return res.json({
      authenticated: true,
      user: {
        uid: sessionUser.uid,
        email: sessionUser.email,
        displayName: sessionUser.displayName,
        provider: 'password',
      },
      store,
      settings,
    });
  } catch (error) {
    console.error('Session check failed:', error instanceof Error ? error.message : 'Unknown error');
    return res.status(500).json({ error: 'Failed to check authentication session.' });
  }
});

authRouter.post('/signup', authRateLimiter, async (req, res) => {
  try {
    const parsed = signUpSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Invalid registration details.',
      });
    }

    const email = normalizeEmail(parsed.data.email);
    const existing = await db
      .select()
      .from(users)
      .where(eq(users.email, email))
      .limit(1);

    if (existing.length > 0) {
      return res.status(409).json({
        error: 'An account with this email already exists. Please sign in instead.',
      });
    }

    const passwordHash = await hashPassword(parsed.data.password);
    const uid = `usr_${crypto.randomUUID()}`;
    const displayName = parsed.data.displayName || email.split('@')[0] || 'Store Owner';

    const [created] = await db
      .insert(users)
      .values({
        uid,
        email,
        displayName,
        passwordHash,
      })
      .returning();

    const { token } = await createSession(created.uid);
    setSessionCookie(req, res, token);

    return res.status(201).json({
      user: {
        uid: created.uid,
        email: created.email,
        displayName: created.displayName,
        provider: 'password',
      },
      token,
      store: null,
      settings: null,
    });
  } catch (error) {
    console.error('Signup failed:', error instanceof Error ? error.message : 'Unknown error');
    return res.status(500).json({ error: 'Account creation failed. Please try again.' });
  }
});

authRouter.post('/signin', authRateLimiter, async (req, res) => {
  try {
    const parsed = signInSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Please enter your email and password.',
      });
    }

    const email = normalizeEmail(parsed.data.email);
    const [user] = await db
      .select()
      .from(users)
      .where(eq(users.email, email))
      .limit(1);

    const passwordOk = await verifyPassword(parsed.data.password, user?.passwordHash);
    if (!user || !passwordOk) {
      return res.status(401).json({
        error: 'Invalid email or password. Please check your credentials or create an account.',
      });
    }

    const { token } = await createSession(user.uid);
    setSessionCookie(req, res, token);

    const { store, settings } = await loadStoreContext(user.uid);

    return res.json({
      user: {
        uid: user.uid,
        email: user.email,
        displayName: user.displayName || '',
        provider: 'password',
      },
      token,
      store,
      settings,
    });
  } catch (error) {
    console.error('Signin failed:', error instanceof Error ? error.message : 'Unknown error');
    return res.status(500).json({ error: 'Sign-in failed. Please try again.' });
  }
});

authRouter.post('/signout', async (req, res) => {
  try {
    const authHeader = req.headers.authorization;
    const hasBearer = Boolean(authHeader?.startsWith('Bearer '));
    const cookieToken = extractSessionCookie(req);

    if (cookieToken && !hasBearer && !hasValidCookieCsrfSignal(req)) {
      return res.status(403).json({ error: 'Forbidden: Missing CSRF verification header' });
    }

    if (cookieToken) {
      await revokeSessionToken(cookieToken);
    }

    if (hasBearer && authHeader) {
      const bearerToken = authHeader.slice('Bearer '.length).trim();
      if (bearerToken.startsWith(SESSION_TOKEN_PREFIX)) {
        await revokeSessionToken(bearerToken);
      }
    }

    clearSessionCookie(req, res);
    return res.json({ success: true });
  } catch (error) {
    console.error('Signout failed:', error instanceof Error ? error.message : 'Unknown error');
    clearSessionCookie(req, res);
    return res.json({ success: true });
  }
});

export default authRouter;
