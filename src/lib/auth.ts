import type { Context } from 'hono'
import { deleteCookie, getCookie, setCookie } from 'hono/cookie'
import { prisma } from './db'

export const SESSION_COOKIE = 'session'
export const PASSWORD_MIN_LENGTH = 8

const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000
const SESSION_TTL_SECONDS = SESSION_TTL_MS / 1000

const MAX_FAILURES = 5
const BASE_BACKOFF_MS = 30_000
const MAX_BACKOFF_MS = 15 * 60_000

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE'])

export type SessionUser = { id: string; email: string; name: string | null }

const COMMON_PASSWORDS = new Set([
  '12345678', '123456789', '1234567890', 'password', 'password1', 'password123', 'passw0rd',
  'qwerty123', 'qwertyuiop', 'qwertyui', 'iloveyou', 'admin123', 'administrator', 'letmein1',
  'letmein123', 'welcome1', 'welcome123', 'monkey123', 'dragon123', 'sunshine', 'princess',
  'football', 'baseball', 'basketball', 'superman', 'batman123', 'trustno1', 'abc12345',
  'abcd1234', 'a1b2c3d4', '1q2w3e4r', '1qaz2wsx', 'zaq12wsx', 'qazwsxedc', 'asdfghjkl',
  'zxcvbnm1', 'starwars', 'whatever', 'freedom1', 'shadow123', 'master123', 'michael1',
  'jennifer', 'computer', 'internet', 'samsung1', 'google123', 'facebook', 'linkedin',
  'changeme', 'changeme1', 'secret123', 'secret1234', 'mypassword', 'mypass123', 'test1234',
  'test12345', 'testing1', 'temp1234', 'default1', 'guest123', 'root1234', 'toor1234',
  'spendly1', 'spendly123', 'expense1', 'expenses', 'money123', 'finance1', 'budget123',
  'summer2024', 'summer2025', 'summer2026', 'winter2024', 'winter2025', 'spring2025',
  'autumn2025', 'january1', 'december1', 'q1w2e3r4', 'a1s2d3f4', 'z1x2c3v4', 'asdf1234',
  'qwer1234', '1234qwer', '1234abcd', 'abc123abc', 'aaaa1111', '11111111', '00000000',
  '88888888', '87654321', '11223344', '12121212', '123123123', '69696969', '987654321',
  'lovelove', 'iloveu123', 'hunter12', 'hunter123', 'pokemon1', 'minecraft', 'naruto123',
])

export function validatePassword(password: string): string | null {
  if (password.length < PASSWORD_MIN_LENGTH) {
    return `Password must be at least ${PASSWORD_MIN_LENGTH} characters.`
  }
  if (COMMON_PASSWORDS.has(password.trim().toLowerCase())) {
    return 'That password is one of the most common passwords. Choose a different one.'
  }
  return null
}

export async function hashPassword(password: string): Promise<string> {
  return Bun.password.hash(password, { algorithm: 'argon2id', memoryCost: 19_456, timeCost: 2 })
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  try {
    return await Bun.password.verify(password, hash)
  } catch {
    return false
  }
}

let dummyHash: Promise<string> | null = null

/** Verified against when the email is unknown, so a failed login costs the same either way. */
export function verifyAgainstDummyHash(password: string): Promise<boolean> {
  dummyHash ??= Bun.password.hash('not-a-real-password', { algorithm: 'argon2id', memoryCost: 19_456, timeCost: 2 })
  return dummyHash.then((hash) => verifyPassword(password, hash))
}

function randomToken(): string {
  const bytes = new Uint8Array(32)
  crypto.getRandomValues(bytes)
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
}

export async function createSession(userId: string): Promise<string> {
  const id = randomToken()
  await prisma.session.create({
    data: { id, userId, expiresAt: new Date(Date.now() + SESSION_TTL_MS) },
  })
  return id
}

export async function resolveSession(token: string | undefined): Promise<{ id: string; user: SessionUser } | null> {
  if (!token) return null
  const session = await prisma.session.findUnique({ where: { id: token }, include: { user: true } })
  if (!session) return null
  if (session.expiresAt.getTime() <= Date.now()) {
    await prisma.session.deleteMany({ where: { id: session.id } })
    return null
  }
  return {
    id: session.id,
    user: { id: session.user.id, email: session.user.email, name: session.user.name },
  }
}

export async function destroySession(token: string | undefined): Promise<void> {
  if (!token) return
  await prisma.session.deleteMany({ where: { id: token } })
}

const PREVIEW_HOST_SUFFIX = '.preview.shogo.ai'
const BEARER_PATTERN = /^Bearer\s+(\S+)$/i

function effectiveHost(c: Context): string {
  const raw = c.req.header('x-forwarded-host') ?? c.req.header('host') ?? ''
  return raw.split(',')[0]!.trim().replace(/:\d+$/, '').toLowerCase()
}

/**
 * This deployment's own public URL, when the platform gives us one. The preview
 * pod carries `PUBLIC_PREVIEW_URL=https://<project>.preview.shogo.ai`; a
 * published app carries its own domain. That makes this a property of the
 * deployment, not of a request: no header and no client can turn it on.
 */
function isPreviewDeployment(): boolean {
  for (const name of ['PUBLIC_PREVIEW_URL', 'PREVIEW_URL']) {
    const value = process.env[name]
    if (!value) continue
    try {
      if (new URL(value).hostname.toLowerCase().endsWith(PREVIEW_HOST_SUFFIX)) return true
    } catch {
      // Not a URL; ignore it rather than guess.
    }
  }
  return false
}

/**
 * The public preview gateway drops `Set-Cookie` and strips every request header
 * it does not recognise (verified 2026-12-18), so the preview is the only place
 * that needs a non-cookie session transport. Both conditions below identify the
 * preview and neither can be satisfied by a published deployment: the preview
 * hostname belongs to the preview service, and the deployment URL is set by the
 * platform, not by a request.
 */
export function allowsHeaderSession(c: Context): boolean {
  if (effectiveHost(c).endsWith(PREVIEW_HOST_SUFFIX)) return true
  return isPreviewDeployment()
}

/**
 * The preview host also needs the token in the sign-in response body, since it
 * never arrives as a cookie. Anywhere else the body stays token-free.
 */
export function sessionTokenBody(c: Context, token: string): { sessionToken?: string } {
  return allowsHeaderSession(c) ? { sessionToken: token } : {}
}

export function readSessionToken(c: Context): string | undefined {
  const cookie = getCookie(c, SESSION_COOKIE)
  if (cookie) return cookie
  if (!allowsHeaderSession(c)) return undefined
  return BEARER_PATTERN.exec(c.req.header('authorization')?.trim() ?? '')?.[1]
}

export function setSessionCookie(c: Context, token: string): void {
  setCookie(c, SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'Lax',
    path: '/',
    maxAge: SESSION_TTL_SECONDS,
    secure: process.env.NODE_ENV === 'production',
  })
}

export function clearSessionCookie(c: Context): void {
  deleteCookie(c, SESSION_COOKIE, { path: '/' })
}

export function clientIp(c: Context): string {
  const forwarded = c.req.header('x-forwarded-for')
  if (forwarded) return forwarded.split(',')[0]!.trim()
  return c.req.header('x-real-ip') ?? 'unknown'
}

export function rateLimitKey(ip: string, email: string): string {
  return `${ip}|${email.trim().toLowerCase()}`
}

type Attempt = { failures: number; blockedUntil: number }

const attempts = new Map<string, Attempt>()

export function rateLimitStatus(key: string): { blocked: boolean; retryAfter: number } {
  const entry = attempts.get(key)
  if (!entry || entry.blockedUntil <= Date.now()) return { blocked: false, retryAfter: 0 }
  return { blocked: true, retryAfter: Math.max(1, Math.ceil((entry.blockedUntil - Date.now()) / 1000)) }
}

export function recordLoginFailure(key: string): void {
  const entry = attempts.get(key) ?? { failures: 0, blockedUntil: 0 }
  entry.failures += 1
  if (entry.failures >= MAX_FAILURES) {
    const over = entry.failures - MAX_FAILURES
    entry.blockedUntil = Date.now() + Math.min(BASE_BACKOFF_MS * 2 ** over, MAX_BACKOFF_MS)
  }
  attempts.set(key, entry)
  if (attempts.size > 1_000) {
    for (const [existingKey, value] of attempts) {
      if (value.blockedUntil <= Date.now()) attempts.delete(existingKey)
    }
  }
}

export function clearLoginFailures(key: string): void {
  attempts.delete(key)
}

/** Test hook: the limiter is process-wide, so tests reset it between cases. */
export function resetLoginFailures(): void {
  attempts.clear()
}

/**
 * Same-origin guard for mutating requests. `SameSite=Lax` already blocks the
 * cookie on cross-site POSTs; this rejects the request outright when a browser
 * tells us it came from another origin.
 */
export function isSameOrigin(c: Context): boolean {
  const origin = c.req.header('origin')
  if (!origin) return true
  const host = c.req.header('x-forwarded-host') ?? c.req.header('host')
  if (!host) return false
  try {
    return new URL(origin).host === host
  } catch {
    return false
  }
}

export function requiresOriginCheck(method: string): boolean {
  return MUTATING_METHODS.has(method.toUpperCase())
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export function normalizeEmail(value: unknown): string {
  return String(value ?? '').trim().toLowerCase()
}

export function isValidEmail(email: string): boolean {
  return EMAIL_PATTERN.test(email) && email.length <= 254
}
