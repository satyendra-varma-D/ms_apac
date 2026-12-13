import { createHash, createHmac, randomBytes, timingSafeEqual } from 'crypto'
import fs from 'fs'
import { cookies } from 'next/headers'
import os from 'os'
import path from 'path'
import { toPublicUser, USER_ACCOUNTS, type PublicUser, type UserAccount } from './accounts'

const COOKIE_NAME = 'bizops_session'
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 7
const DATA_DIR = process.env.VERCEL
  ? path.join(os.tmpdir(), 'bizops-data')
  : path.join(process.cwd(), '.bizops-data')
const SECRET_FILE = path.join(DATA_DIR, 'session.key')

let cachedSecret: Buffer | null = null

function getSessionSecret(): Buffer {
  if (cachedSecret) return cachedSecret
  const envSecret = process.env.BIZOPS_SESSION_SECRET?.trim()
  if (envSecret) {
    cachedSecret = Buffer.from(envSecret, 'utf8')
    return cachedSecret
  }
  if (process.env.VERCEL) {
    // Keep a consistent signing key across Vercel serverless invocations when no custom secret is set.
    const seed =
      process.env.VERCEL_PROJECT_PRODUCTION_URL ||
      process.env.VERCEL_URL ||
      'ms-apac-bizops-vercel-session-key'
    cachedSecret = createHash('sha256').update(seed).digest()
    return cachedSecret
  }
  fs.mkdirSync(DATA_DIR, { recursive: true })
  if (fs.existsSync(SECRET_FILE)) {
    const raw = fs.readFileSync(SECRET_FILE, 'utf8').trim()
    if (raw.length >= 32) {
      cachedSecret = Buffer.from(raw, 'hex')
      return cachedSecret
    }
  }
  const generated = randomBytes(32)
  fs.writeFileSync(SECRET_FILE, generated.toString('hex'), { mode: 0o600 })
  cachedSecret = generated
  return cachedSecret
}

function safeEqualText(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8')
  const bufB = Buffer.from(b, 'utf8')
  if (bufA.length !== bufB.length) return false
  return timingSafeEqual(bufA, bufB)
}

function sign(payloadBase64: string): string {
  return createHmac('sha256', getSessionSecret()).update(payloadBase64).digest('base64url')
}

function encodeToken(userId: string): string {
  const payload = JSON.stringify({ uid: userId, exp: Date.now() + SESSION_TTL_MS })
  const body = Buffer.from(payload, 'utf8').toString('base64url')
  return `${body}.${sign(body)}`
}

function decodeToken(token: string): string | null {
  const parts = token.split('.')
  if (parts.length !== 2) return null
  const [body, sig] = parts
  const expectedSig = sign(body)
  if (!safeEqualText(sig, expectedSig)) return null
  try {
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as {
      uid?: unknown
      exp?: unknown
    }
    if (typeof parsed.uid !== 'string' || typeof parsed.exp !== 'number') return null
    if (Date.now() > parsed.exp) return null
    return parsed.uid
  } catch {
    return null
  }
}

export function authenticateCredentials(email: string, password: string): UserAccount | null {
  const normalized = email.trim().toLowerCase()
  const match = USER_ACCOUNTS.find((u) => u.email.toLowerCase() === normalized)
  if (!match) return null
  if (!safeEqualText(password, match.password)) return null
  return match
}

export async function setSessionCookie(userId: string, rememberMe = true): Promise<void> {
  const store = await cookies()
  store.set(COOKIE_NAME, encodeToken(userId), {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    ...(rememberMe ? { maxAge: Math.floor(SESSION_TTL_MS / 1000) } : {}),
  })
}

export async function clearSessionCookie(): Promise<void> {
  const store = await cookies()
  store.delete(COOKIE_NAME)
}

export async function getSessionUser(): Promise<PublicUser | null> {
  const store = await cookies()
  const token = store.get(COOKIE_NAME)?.value
  if (!token) return null
  const userId = decodeToken(token)
  if (!userId) return null
  const account = USER_ACCOUNTS.find((u) => u.id === userId)
  return account ? toPublicUser(account) : null
}
