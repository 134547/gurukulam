import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';

/**
 * Extracts normalized client IP behind reverse proxy (Cloud Run / Vercel).
 */
export function getClientIp(req: Request): string {
  const fwd = req.headers['x-forwarded-for'];
  const raw = Array.isArray(fwd) ? fwd[0] : typeof fwd === 'string' ? fwd.split(',')[0] : '';
  return (raw || req.ip || req.socket?.remoteAddress || 'unknown').trim().slice(0, 80);
}

/**
 * Applies defensive HTTP security headers and request correlation ID.
 * Note: Intentionally omits X-Frame-Options: DENY so embedded iframe preview remains functional.
 */
export function securityHeadersMiddleware(req: Request, res: Response, next: NextFunction): void {
  const reqId = crypto.randomBytes(8).toString('hex');
  res.setHeader('X-Request-Id', reqId);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(self), microphone=(), geolocation=(), payment=()');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  const proto = String(req.headers['x-forwarded-proto'] || req.protocol || '');
  if (proto.toLowerCase().includes('https')) {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  next();
}

export interface RateLimitOptions {
  name: string;
  windowMs: number;
  max: number;
  message?: string;
  skip?: (req: Request) => boolean;
}

/**
 * Bounded-memory sliding-window rate limiter protecting API routes against traffic spikes and abuse.
 */
export function createRateLimiter(options: RateLimitOptions) {
  const hits = new Map<string, number[]>();
  const maxKeys = 4000;

  return (req: Request, res: Response, next: NextFunction): void => {
    if (options.skip && options.skip(req)) {
      next();
      return;
    }

    const now = Date.now();
    const key = getClientIp(req);
    const existing = hits.get(key) || [];
    const active = existing.filter((t) => now - t < options.windowMs);

    if (active.length >= options.max) {
      const oldest = active[0] ?? now;
      const retryAfterSec = Math.max(1, Math.ceil((options.windowMs - (now - oldest)) / 1000));
      res.setHeader('X-RateLimit-Limit', String(options.max));
      res.setHeader('X-RateLimit-Remaining', '0');
      res.setHeader('X-RateLimit-Reset', String(Math.ceil((oldest + options.windowMs) / 1000)));
      res.setHeader('Retry-After', String(retryAfterSec));
      hits.set(key, active);
      res.status(429).json({
        error:
          options.message ||
          `Too many requests. Please wait ${retryAfterSec} second(s) and try again.`,
        limiter: options.name,
        retryAfterSec,
      });
      return;
    }

    active.push(now);
    hits.set(key, active);

    const remaining = Math.max(0, options.max - active.length);
    const resetAt = Math.ceil(((active[0] ?? now) + options.windowMs) / 1000);
    res.setHeader('X-RateLimit-Limit', String(options.max));
    res.setHeader('X-RateLimit-Remaining', String(remaining));
    res.setHeader('X-RateLimit-Reset', String(resetAt));

    if (hits.size > maxKeys) {
      for (const [k, list] of hits.entries()) {
        if (!list.some((t) => now - t < options.windowMs)) {
          hits.delete(k);
        }
      }
      if (hits.size > maxKeys) {
        const firstKey = hits.keys().next().value;
        if (firstKey !== undefined) hits.delete(firstKey);
      }
    }

    next();
  };
}

// ---------- LOGIN BRUTE-FORCE LOCKOUT ----------

const MAX_LOGIN_FAILURES = 8;
const LOCKOUT_WINDOW_MS = 5 * 60 * 1000;
const loginFailures = new Map<string, { count: number; lockedUntil: number; lastAt: number }>();

function loginKey(ip: string, username: string): string {
  return `${ip}::${(username || '').toLowerCase().trim()}`;
}

export function checkLoginLockout(req: Request, username: string): {
  locked: boolean;
  retryAfterSec: number;
} {
  const key = loginKey(getClientIp(req), username);
  const entry = loginFailures.get(key);
  if (!entry) return { locked: false, retryAfterSec: 0 };
  const now = Date.now();
  if (entry.lockedUntil > now) {
    return {
      locked: true,
      retryAfterSec: Math.max(1, Math.ceil((entry.lockedUntil - now) / 1000)),
    };
  }
  if (now - entry.lastAt > LOCKOUT_WINDOW_MS) {
    loginFailures.delete(key);
  }
  return { locked: false, retryAfterSec: 0 };
}

export function recordLoginFailure(req: Request, username: string): void {
  const key = loginKey(getClientIp(req), username);
  const now = Date.now();
  const prev = loginFailures.get(key);
  const count = prev && now - prev.lastAt <= LOCKOUT_WINDOW_MS ? prev.count + 1 : 1;
  loginFailures.set(key, {
    count,
    lastAt: now,
    lockedUntil: count >= MAX_LOGIN_FAILURES ? now + LOCKOUT_WINDOW_MS : 0,
  });
  if (loginFailures.size > 2000) {
    for (const [k, v] of loginFailures.entries()) {
      if (now - v.lastAt > LOCKOUT_WINDOW_MS && v.lockedUntil < now) {
        loginFailures.delete(k);
      }
    }
  }
}

export function clearLoginFailures(req: Request, username: string): void {
  loginFailures.delete(loginKey(getClientIp(req), username));
}

// ---------- SERVER-SIDE SESSION REVOCATION ----------

const revokedTokens = new Map<string, number>();

export function revokeTokenJti(jti: string | undefined, expMs: number): void {
  if (!jti) return;
  const now = Date.now();
  revokedTokens.set(jti, expMs > now ? expMs : now + 24 * 60 * 60 * 1000);
  if (revokedTokens.size > 5000) {
    for (const [k, exp] of revokedTokens.entries()) {
      if (exp < now) revokedTokens.delete(k);
    }
  }
}

export function isTokenRevoked(jti: string | undefined): boolean {
  if (!jti) return false;
  const exp = revokedTokens.get(jti);
  if (!exp) return false;
  if (Date.now() > exp) {
    revokedTokens.delete(jti);
    return false;
  }
  return true;
}
