import crypto from 'crypto';
import { Request, Response, NextFunction } from 'express';
import { adminAuth } from '../lib/firebase-admin.ts';
import { DecodedIdToken } from 'firebase-admin/auth';
import { getOrCreateUser } from '../db/users.ts';
import { isSqlConfigured } from '../db/index.ts';

export interface AuthRequest extends Request {
  user?: DecodedIdToken;
  authIdentity?: string;
}

const USER_UPSERT_TTL_MS = 10 * 60 * 1000;
const recentlySyncedUsers = new Map<string, number>();

function markUserSynced(cacheKey: string) {
  if (recentlySyncedUsers.size >= 500) {
    const oldestKey = recentlySyncedUsers.keys().next().value;
    if (oldestKey) recentlySyncedUsers.delete(oldestKey);
  }
  recentlySyncedUsers.set(cacheKey, Date.now());
}

export function isBridgeTokenMatch(suppliedToken: string, expectedToken: string): boolean {
  if (!suppliedToken || !expectedToken) return false;
  const a = Buffer.from(suppliedToken, 'utf8');
  const b = Buffer.from(expectedToken, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

/**
 * Verifies either:
 * 1) `x-gem-bridge-token` timing-safe matching `process.env.GEM_AI_BRIDGE_TOKEN`, OR
 * 2) Firebase ID token (`Authorization: Bearer <idToken>`) via `adminAuth.verifyIdToken(token)`
 *    (no SQL query and no `checkRevoked=true`, compatible with Google-hosted Starter Tier projects).
 */
export const verifyFirebaseOrBridgeAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  const configuredBridgeToken = String(process.env.GEM_AI_BRIDGE_TOKEN || '').trim();
  const headerBridgeToken = String(req.headers['x-gem-bridge-token'] || '').trim();

  if (configuredBridgeToken && isBridgeTokenMatch(headerBridgeToken, configuredBridgeToken)) {
    req.authIdentity = 'bridge:server_token';
    next();
    return;
  }

  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({
      success: false,
      error: 'Unauthorized: Missing authentication token',
    });
    return;
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    res.status(401).json({
      success: false,
      error: 'Unauthorized: Empty authentication token',
    });
    return;
  }

  try {
    const decodedToken = await adminAuth.verifyIdToken(token);
    req.user = decodedToken;
    req.authIdentity = `uid:${decodedToken.uid}`;
    next();
  } catch (error) {
    console.error('Token verification failed on protected API route:', error);
    res.status(401).json({
      success: false,
      error: 'Unauthorized: Invalid authentication token',
    });
  }
};

/**
 * Sliding-window per-identity/IP rate limiter for AI and bridge endpoints.
 */
export function createUserRateLimiter(options: { windowMs?: number; max?: number } = {}) {
  const windowMs = options.windowMs ?? 60_000;
  const max = options.max ?? 30;
  const hits = new Map<string, number[]>();

  return (req: AuthRequest, res: Response, next: NextFunction) => {
    const now = Date.now();
    const key = req.authIdentity || `ip:${req.ip || 'unknown'}`;
    const prev = hits.get(key) || [];
    const active = prev.filter((ts) => now - ts < windowMs);

    if (active.length >= max) {
      const oldest = active[0] ?? now;
      const retryAfterSec = Math.max(1, Math.ceil((windowMs - (now - oldest)) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      res.status(429).json({
        success: false,
        error: 'Too many requests. Please wait before retrying.',
        retryAfterSec,
      });
      return;
    }

    active.push(now);
    hits.set(key, active);

    // Opportunistic cleanup so memory stays bounded
    if (hits.size > 2000) {
      for (const [k, stamps] of hits.entries()) {
        const fresh = stamps.filter((ts) => now - ts < windowMs);
        if (fresh.length === 0) hits.delete(k);
        else hits.set(k, fresh);
      }
    }

    next();
  };
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  if (!isSqlConfigured()) {
    res.status(503).json({
      ok: false,
      sqlUnavailable: true,
      error: 'SQL_BACKEND_UNAVAILABLE',
    });
    return;
  }

  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Unauthorized: Missing token' });
    return;
  }

  const token = authHeader.split('Bearer ')[1];
  let decodedToken: DecodedIdToken;
  try {
    decodedToken = await adminAuth.verifyIdToken(token);
  } catch (error) {
    console.error('Error verifying Firebase ID token:', error);
    res.status(401).json({ error: 'Unauthorized: Invalid token' });
    return;
  }

  req.user = decodedToken;
  req.authIdentity = `uid:${decodedToken.uid}`;
  const rawDevice =
    typeof req.headers['x-device-source'] === 'string'
      ? req.headers['x-device-source'].slice(0, 40)
      : 'web';

  const cacheKey = `${decodedToken.uid}|${rawDevice}|${decodedToken.email || ''}`;
  const lastSyncedAt = recentlySyncedUsers.get(cacheKey);
  if (lastSyncedAt && Date.now() - lastSyncedAt < USER_UPSERT_TTL_MS) {
    next();
    return;
  }

  try {
    await getOrCreateUser(
      decodedToken.uid,
      decodedToken.email || '',
      typeof decodedToken.name === 'string' ? decodedToken.name : undefined,
      rawDevice
    );
    markUserSynced(cacheKey);
    next();
  } catch (dbErr) {
    console.error('SQL user registration error in requireAuth:', dbErr);
    res.status(503).json({
      ok: false,
      sqlUnavailable: true,
      error: 'Database connection unavailable',
    });
  }
};
