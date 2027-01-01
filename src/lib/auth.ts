import { SignJWT, jwtVerify, type JWTPayload } from 'jose';
import { cookies } from 'next/headers';

import { loadRuntimeEnv } from './runtimeEnv';

function signingKey() {
  loadRuntimeEnv();
  const secret = process.env.JWT_SECRET;
  if (!secret) throw new Error('缺少 JWT_SECRET');
  return new TextEncoder().encode(secret);
}
function expiryHours() {
  const hours = Number(process.env.JWT_EXPIRES_HOURS || '24');
  return Number.isFinite(hours) && hours > 0 ? hours : 24;
}

export interface SessionPayload extends JWTPayload {
  user: { id: number; username: string };
}

interface LoginChallengePayload extends JWTPayload {
  user: { id: number; username: string };
  purpose: 'login-challenge';
}

/** Creates the signed HTTP-only session value stored in the browser cookie. */
async function createSessionToken(payload: SessionPayload): Promise<string> {
  return new SignJWT(payload)
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime(`${expiryHours()}h`)
    .sign(signingKey());
}

export function authCookieOptions() {
  loadRuntimeEnv();
  return {
    httpOnly: true,
    path: '/',
    sameSite: 'lax' as const,
    secure: process.env.SITE_HTTPS_ENABLED === 'true',
  };
}

export async function setSessionCookie(user: SessionPayload['user']): Promise<Date> {
  const expires = new Date(Date.now() + getTokenExpiresIn());
  const token = await createSessionToken({ user });
  (await cookies()).set('session', token, { ...authCookieOptions(), expires });
  return expires;
}

/** Creates a short-lived signed marker used between password and email-code verification. */
export async function createLoginChallengeToken(user: SessionPayload['user']): Promise<string> {
  return new SignJWT({ user, purpose: 'login-challenge' })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('10m')
    .sign(signingKey());
}

async function verifySessionToken(input: string): Promise<SessionPayload> {
  const { payload } = await jwtVerify(input, signingKey(), {
    algorithms: ['HS256'],
  });
  if (payload.purpose !== undefined) throw new Error('登录挑战不能作为会话');
  if (!payload.user || typeof payload.user !== 'object') throw new Error('会话中缺少用户信息');

  const user = payload.user as { id?: unknown; username?: unknown };
  if (typeof user.id !== 'number' || typeof user.username !== 'string') {
    throw new Error('会话中的用户信息无效');
  }
  return payload as SessionPayload;
}

/** Returns the verified session for server components and route handlers. */
export async function getSession(): Promise<SessionPayload | null> {
  const session = (await cookies()).get('session')?.value;
  if (!session) return null;
  try {
    return await verifySessionToken(session);
  } catch {
    return null;
  }
}

/** Returns the pending, short-lived login challenge if it is valid. */
export async function getLoginChallenge(): Promise<LoginChallengePayload | null> {
  const challenge = (await cookies()).get('login_challenge')?.value;
  if (!challenge) return null;
  try {
    const { payload } = await jwtVerify(challenge, signingKey(), { algorithms: ['HS256'] });
    if (payload.purpose !== 'login-challenge' || !payload.user || typeof payload.user !== 'object') return null;
    const user = payload.user as { id?: unknown; username?: unknown };
    if (typeof user.id !== 'number' || typeof user.username !== 'string') return null;
    return payload as LoginChallengePayload;
  } catch {
    return null;
  }
}

/** Session lifetime in milliseconds; used to set the browser cookie expiry. */
export function getTokenExpiresIn(): number {
  return expiryHours() * 60 * 60 * 1000;
}
