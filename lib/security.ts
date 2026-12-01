import { randomBytes } from 'crypto';
import type { Session } from 'next-auth';
import connectDB from './db';
import { User } from './models';

export const TRAINEE_ALLOWED_KEYS = new Set([
  't_name',
  't_staff_id',
  't_email',
  't_department',
  't_location',
  't_supervisor',
  't_supervisor_name',
  't_supervisor_other',
  't_r1',
  't_r2',
  't_r3',
  't_r4',
  't_r5',
  't_c1',
  't_c2',
  't_c3',
  't_c4',
  't_c5',
  't_r1_comment',
  't_r2_comment',
  't_r3_comment',
  't_r4_comment',
  't_r5_comment',
  't_q1a',
  't_q1b',
  't_q1c',
  't_q2',
  't_q3',
  't_q4',
  't_overall',
  't_signature',
  't_signature_svg',
  't_signature_date',
]);

export const SUPERVISOR_ALLOWED_KEYS = new Set([
  's_name',
  's_staff_id',
  's_department',
  's_location',
  's_trainee_name',
  's_r1',
  's_r2',
  's_r3',
  's_r4',
  's_r5',
  's_r6',
  's_r7',
  's_c1',
  's_c2',
  's_c3',
  's_c4',
  's_c5',
  's_c6',
  's_c7',
  's_r1_comment',
  's_r2_comment',
  's_r3_comment',
  's_r4_comment',
  's_r5_comment',
  's_r6_comment',
  's_r7_comment',
  's_q1a',
  's_q1b',
  's_q1c',
  's_q_dev',
  's_q2',
  's_overall',
  's_recommendation',
  's_signature',
  's_signature_svg',
  's_signature_name',
  's_signature_date',
]);

const SIGNATURE_KEYS = new Set([
  't_signature',
  't_signature_svg',
  's_signature',
  's_signature_svg',
]);

export function hasAdminAccess(roles: string[]): boolean {
  return roles.includes('hr_admin') || roles.includes('superadmin');
}

export function hasHrViewerAccess(roles: string[]): boolean {
  return hasAdminAccess(roles) || roles.includes('hr_viewer');
}

export function isSuperAdminRole(roles: string[]): boolean {
  return roles.includes('superadmin');
}

export interface CallerAuthResult {
  userId: string;
  roles: string[];
  staffId: string;
  name: string;
}

/**
 * Verifies the live MongoDB user record for an authenticated session,
 * rejecting deactivated or locked accounts immediately.
 */
export async function resolveCallerAuth(session: Session | null): Promise<CallerAuthResult | null> {
  const userId = session?.user?.id;
  if (!userId) return null;

  await connectDB();
  const dbUser = await User.findById(userId).select('roles active lockedUntil staffId name');
  if (!dbUser || !dbUser.active) return null;
  if (dbUser.lockedUntil && dbUser.lockedUntil > new Date()) return null;

  return {
    userId: dbUser._id.toString(),
    roles: Array.from(dbUser.roles || []).map(String),
    staffId: String(dbUser.staffId || ''),
    name: String(dbUser.name || ''),
  };
}

/**
 * Generates a high-entropy access code (40 bits of randomness) for supervisor logins.
 */
export function generateSecureAccessCode(): string {
  return `SUP-${randomBytes(5).toString('hex').toUpperCase()}`;
}

/**
 * Validates signature data URIs (PNG/JPEG/WebP base64 only) or safe relative paths,
 * rejecting HTML attribute breakouts or script payloads.
 */
export function sanitizeSignatureSrc(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 524_288) return null;

  if (/^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) {
    return trimmed;
  }
  if (/^\/[A-Za-z0-9/_.-]+$/.test(trimmed)) {
    return trimmed;
  }
  return null;
}

/**
 * Prevents spreadsheet formula injection (CSV/XLSX) when cells begin with formula triggers.
 */
export function sanitizeSpreadsheetCell(value: unknown): string | number | boolean {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  const str = String(value);
  if (/^[\t\r ]*[=+\-@]/.test(str)) {
    return `'${str}`;
  }
  return str;
}

/**
 * Filters an untrusted answers payload against an explicit key allowlist,
 * protecting against prototype keys, signature injection, and oversized strings.
 */
export function pickAllowedAnswers(
  raw: unknown,
  allowedKeys: Set<string>,
  maxTextLen = 8000
): Record<string, string | number> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};

  const out: Record<string, string | number> = {};
  for (const [key, val] of Object.entries(raw as Record<string, unknown>)) {
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') continue;
    if (!allowedKeys.has(key)) continue;

    if (SIGNATURE_KEYS.has(key)) {
      if (val === null || val === '') {
        out[key] = '';
      } else {
        const safeSig = sanitizeSignatureSrc(val);
        if (safeSig) out[key] = safeSig;
      }
      continue;
    }

    if (val === null || val === undefined) {
      out[key] = '';
    } else if (typeof val === 'number') {
      out[key] = val;
    } else if (typeof val === 'boolean') {
      out[key] = String(val);
    } else if (typeof val === 'string') {
      out[key] = val.slice(0, maxTextLen);
    }
  }
  return out;
}

// Per-instance sliding window rate limiter for token and auth endpoints
const rateBuckets = new Map<string, number[]>();

export function checkRateLimit(key: string, maxRequests: number, windowMs: number): boolean {
  const now = Date.now();
  const cutoff = now - windowMs;
  const timestamps = (rateBuckets.get(key) || []).filter((ts) => ts > cutoff);

  if (timestamps.length >= maxRequests) {
    rateBuckets.set(key, timestamps);
    return false;
  }

  timestamps.push(now);
  rateBuckets.set(key, timestamps);

  if (rateBuckets.size > 5000) {
    for (const [k, list] of rateBuckets.entries()) {
      if (list.length === 0 || list[list.length - 1] <= cutoff) {
        rateBuckets.delete(k);
      }
    }
  }

  return true;
}

export function getClientIp(headers: Headers): string {
  const fwd = headers.get('x-forwarded-for');
  if (fwd) {
    return fwd.split(',')[0].trim().slice(0, 64) || 'unknown';
  }
  return (headers.get('x-real-ip') || 'unknown').slice(0, 64);
}
