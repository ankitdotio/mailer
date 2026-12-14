import { SignJWT, jwtVerify } from 'jose';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { env } from '../config/env.js';

const jwtKey = new TextEncoder().encode(env.JWT_SECRET);

export type AccessClaims = { sub: string; workspaceId: string; role: string; email: string };

export async function createAccessToken(claims: AccessClaims) {
  return new SignJWT({ workspaceId: claims.workspaceId, role: claims.role, email: claims.email })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(claims.sub)
    .setIssuedAt()
    .setExpirationTime(`${env.ACCESS_TOKEN_TTL_SECONDS}s`)
    .sign(jwtKey);
}

export async function verifyAccessToken(token: string) {
  const { payload } = await jwtVerify(token, jwtKey);
  if (typeof payload.sub !== 'string' || typeof payload.workspaceId !== 'string') throw new Error('Invalid token claims');
  return payload as typeof payload & { sub: string; workspaceId: string; role: string; email: string };
}

export function createUnsubscribeToken(workspaceId: string, email: string) {
  const payload = Buffer.from(JSON.stringify({ workspaceId, email: email.toLowerCase(), exp: Date.now() + 180 * 24 * 60 * 60 * 1000 })).toString('base64url');
  const signature = createHmac('sha256', env.REFRESH_TOKEN_PEPPER).update(payload).digest('base64url');
  return `${payload}.${signature}`;
}

export function verifyUnsubscribeToken(token: string) {
  const [payload, signature] = token.split('.');
  if (!payload || !signature) throw new Error('Invalid unsubscribe token');
  const expected = createHmac('sha256', env.REFRESH_TOKEN_PEPPER).update(payload).digest('base64url');
  const supplied = Buffer.from(signature);
  const expectedBytes = Buffer.from(expected);
  if (supplied.length !== expectedBytes.length || !timingSafeEqual(supplied, expectedBytes)) throw new Error('Invalid unsubscribe signature');
  const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as { workspaceId: string; email: string; exp: number };
  if (data.exp < Date.now()) throw new Error('Unsubscribe token expired');
  return data;
}
