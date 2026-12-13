// Medical Reminder — Firebase Edition (v2.0.0)
import crypto from 'crypto';
import { eq } from 'drizzle-orm';
import type { Request, Response } from 'express';
import { db } from '../db/index.ts';
import { authSessions, users } from '../db/schema.ts';

export const SESSION_COOKIE_NAME = 'mr_session';
export const SESSION_TOKEN_PREFIX = 'mrs_';
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
const SCRYPT_KEYLEN = 64;
const SCRYPT_OPTIONS = { N: 16384, r: 8, p: 1 } as const;

export interface SessionUser {
  uid: string;
  email: string;
  displayName: string;
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function hashPassword(password: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const salt = crypto.randomBytes(16).toString('hex');
    crypto.scrypt(password, salt, SCRYPT_KEYLEN, SCRYPT_OPTIONS, (err, derivedKey) => {
      if (err) {
        reject(err);
        return;
      }
      resolve(`scrypt$${salt}$${derivedKey.toString('hex')}`);
    });
  });
}

export function verifyPassword(password: string, storedHash: string | null | undefined): Promise<boolean> {
  return new Promise((resolve) => {
    if (!storedHash || typeof storedHash !== 'string') {
      resolve(false);
      return;
    }
    const parts = storedHash.split('$');
    if (parts.length !== 3 || parts[0] !== 'scrypt') {
      resolve(false);
      return;
    }
    const [, salt, expectedHex] = parts;
    if (!salt || !expectedHex || expectedHex.length % 2 !== 0) {
      resolve(false);
      return;
    }
    crypto.scrypt(password, salt, SCRYPT_KEYLEN, SCRYPT_OPTIONS, (err, derivedKey) => {
      if (err) {
        resolve(false);
        return;
      }
      const expectedBuf = Buffer.from(expectedHex, 'hex');
      if (expectedBuf.length !== derivedKey.length) {
        resolve(false);
        return;
      }
      resolve(crypto.timingSafeEqual(expectedBuf, derivedKey));
    });
  });
}

export function hashSessionToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export async function createSession(uid: string): Promise<{ token: string; expiresAt: Date }> {
  const token = `${SESSION_TOKEN_PREFIX}${crypto.randomBytes(32).toString('base64url')}`;
  const tokenHash = hashSessionToken(token);
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);

  await db.insert(authSessions).values({
    tokenHash,
    uid,
    expiresAt,
  });

  return { token, expiresAt };
}

export async function resolveSessionToken(rawToken: string): Promise<SessionUser | null> {
  if (
    typeof rawToken !== 'string' ||
    !rawToken.startsWith(SESSION_TOKEN_PREFIX) ||
    rawToken.length < 32 ||
    rawToken.length > 256
  ) {
    return null;
  }

  const tokenHash = hashSessionToken(rawToken);
  const [session] = await db
    .select()
    .from(authSessions)
    .where(eq(authSessions.tokenHash, tokenHash))
    .limit(1);

  if (!session) {
    return null;
  }

  const expiresAtMs =
    session.expiresAt instanceof Date
      ? session.expiresAt.getTime()
      : new Date(session.expiresAt).getTime();

  if (Number.isNaN(expiresAtMs) || expiresAtMs <= Date.now()) {
    await db.delete(authSessions).where(eq(authSessions.id, session.id));
    return null;
  }

  const [user] = await db
    .select()
    .from(users)
    .where(eq(users.uid, session.uid))
    .limit(1);

  if (!user) {
    await db.delete(authSessions).where(eq(authSessions.id, session.id));
    return null;
  }

  return {
    uid: user.uid,
    email: user.email,
    displayName: user.displayName || '',
  };
}

export async function revokeSessionToken(rawToken: string): Promise<void> {
  if (!rawToken || !rawToken.startsWith(SESSION_TOKEN_PREFIX)) return;
  const tokenHash = hashSessionToken(rawToken);
  await db.delete(authSessions).where(eq(authSessions.tokenHash, tokenHash));
}

export function extractSessionCookie(req: Request): string | null {
  const cookieHeader = req.headers.cookie;
  if (!cookieHeader || typeof cookieHeader !== 'string') return null;

  const parts = cookieHeader.split(';');
  for (const part of parts) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    if (key === SESSION_COOKIE_NAME) {
      const val = part.slice(idx + 1).trim();
      try {
        return decodeURIComponent(val);
      } catch {
        return val;
      }
    }
  }
  return null;
}

function isSecureRequest(req: Request): boolean {
  return (
    process.env.NODE_ENV === 'production' ||
    req.secure ||
    req.headers['x-forwarded-proto'] === 'https'
  );
}

export function setSessionCookie(req: Request, res: Response, token: string): void {
  const maxAgeSeconds = Math.floor(SESSION_TTL_MS / 1000);
  const attributes = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${maxAgeSeconds}`,
  ];
  if (isSecureRequest(req)) {
    attributes.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    attributes.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', attributes.join('; '));
}

export function clearSessionCookie(req: Request, res: Response): void {
  const attributes = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'Max-Age=0',
  ];
  if (isSecureRequest(req)) {
    attributes.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    attributes.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', attributes.join('; '));
}
