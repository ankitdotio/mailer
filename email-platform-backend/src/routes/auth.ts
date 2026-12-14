import { Router } from 'express';
import { randomInt } from 'node:crypto';
import { z } from 'zod';
import { SendEmailCommand } from '@aws-sdk/client-sesv2';
import { env } from '../config/env.js';
import { query, transaction } from '../db/pool.js';
import { hashPassword, verifyPassword, hashSecret, randomToken, slugify } from '../lib/crypto.js';
import { conflict, unauthorized } from '../lib/errors.js';
import { parseOrThrow, emailAddress } from '../lib/validators.js';
import { createAccessToken } from '../lib/tokens.js';
import { ses } from '../services/aws.js';
import { logger } from '../lib/logger.js';
import { authenticate } from '../middleware/auth.js';
import { rateLimit } from '../middleware/rate-limit.js';

export const authRouter = Router();

const signupSchema = z.object({
  email: emailAddress,
  password: z.string().min(12).max(128),
  fullName: z.string().trim().min(1).max(120).optional(),
  workspaceName: z.string().trim().min(2).max(80).optional()
});

function setRefreshCookie(res: import('express').Response, token: string) {
  res.cookie('refresh_token', token, {
    httpOnly: true,
    secure: env.COOKIE_SECURE || env.isProduction,
    sameSite: 'strict',
    path: '/v1/auth',
    maxAge: env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000,
    ...(env.COOKIE_DOMAIN ? { domain: env.COOKIE_DOMAIN } : {})
  });
}

function clearRefreshCookie(res: import('express').Response) {
  res.clearCookie('refresh_token', { httpOnly: true, secure: env.COOKIE_SECURE || env.isProduction, sameSite: 'strict', path: '/v1/auth', ...(env.COOKIE_DOMAIN ? { domain: env.COOKIE_DOMAIN } : {}) });
}

async function sendVerification(email: string, code: string) {
  if (env.MAIL_PROVIDER === 'console') {
    logger.info({ email, verificationCode: code }, 'Development email verification code');
    return;
  }
  await ses.send(new SendEmailCommand({
    FromEmailAddress: env.SES_SYSTEM_FROM_EMAIL,
    Destination: { ToAddresses: [email] },
    Content: { Simple: {
      Subject: { Data: 'Verify your email address', Charset: 'UTF-8' },
      Body: { Text: { Data: `Your verification code is ${code}. It expires in ${env.EMAIL_VERIFICATION_TTL_MINUTES} minutes.`, Charset: 'UTF-8' } }
    } }
  }));
}

async function issueSession(userId: string, workspaceId: string, role: string, email: string, res: import('express').Response) {
  const refresh = randomToken(48);
  const expires = new Date(Date.now() + env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000);
  await query('INSERT INTO refresh_sessions(user_id,workspace_id,token_hash,expires_at) VALUES ($1,$2,$3,$4)', [userId, workspaceId, hashSecret(refresh, env.REFRESH_TOKEN_PEPPER), expires]);
  setRefreshCookie(res, refresh);
  const accessToken = await createAccessToken({ sub: userId, workspaceId, role, email });
  return { accessToken, tokenType: 'Bearer', expiresIn: env.ACCESS_TOKEN_TTL_SECONDS, user: { id: userId, email }, workspace: { id: workspaceId, role } };
}

authRouter.post('/signup', rateLimit({ windowSeconds: 3600, max: 5, keyPrefix: 'auth:signup' }), async (req, res) => {
  const input = parseOrThrow(signupSchema, req.body);
  const exists = await query('SELECT 1 FROM users WHERE lower(email)=lower($1)', [input.email]);
  if (exists.rowCount) throw conflict('An account with this email already exists');
  const passwordHash = await hashPassword(input.password);
  const code = String(randomInt(100000, 1_000_000));
  const codeHash = hashSecret(code, env.REFRESH_TOKEN_PEPPER);
  const workspaceName = input.workspaceName ?? `${input.fullName ?? input.email.split('@')[0]}'s workspace`;
  const baseSlug = slugify(workspaceName);
  const slug = `${baseSlug}-${randomInt(0, 0x100000000).toString(16).padStart(8, '0')}`;

  const created = await transaction(async (client) => {
    const user = await client.query<{ id: string }>(
      'INSERT INTO users(email,password_hash,full_name) VALUES ($1,$2,$3) RETURNING id', [input.email.toLowerCase(), passwordHash, input.fullName ?? null]
    );
    const workspace = await client.query<{ id: string }>(
      'INSERT INTO workspaces(name,slug) VALUES ($1,$2) RETURNING id', [workspaceName, slug]
    );
    await client.query('INSERT INTO workspace_members(workspace_id,user_id,role) VALUES ($1,$2,\'owner\')', [workspace.rows[0]!.id, user.rows[0]!.id]);
    await client.query('INSERT INTO verification_codes(user_id,code_hash,expires_at) VALUES ($1,$2,now()+($3 || \' minutes\')::interval)', [user.rows[0]!.id, codeHash, String(env.EMAIL_VERIFICATION_TTL_MINUTES)]);
    return { userId: user.rows[0]!.id, workspaceId: workspace.rows[0]!.id };
  });
  await sendVerification(input.email, code);
  return res.status(201).json({ data: { ...created, verificationRequired: true }, message: 'Check your email for a verification code' });
});

authRouter.post('/verify-email', rateLimit({ windowSeconds: 900, max: 10, keyPrefix: 'auth:verify' }), async (req, res) => {
  const input = parseOrThrow(z.object({ email: emailAddress, code: z.string().regex(/^\d{6}$/) }), req.body);
  const userResult = await query<{ id: string; email: string }>('SELECT id,email FROM users WHERE lower(email)=lower($1)', [input.email]);
  const user = userResult.rows[0];
  if (!user) throw unauthorized('Invalid verification code');
  const codes = await query<{ id: string; code_hash: string }>(
    'SELECT id,code_hash FROM verification_codes WHERE user_id=$1 AND consumed_at IS NULL AND expires_at>now() ORDER BY created_at DESC LIMIT 5', [user.id]
  );
  const match = codes.rows.find((item) => item.code_hash === hashSecret(input.code, env.REFRESH_TOKEN_PEPPER));
  if (!match) throw unauthorized('Invalid or expired verification code');
  const memberships = await query<{ workspace_id: string; role: string }>(
    'SELECT workspace_id,role FROM workspace_members WHERE user_id=$1 ORDER BY created_at LIMIT 1', [user.id]
  );
  const membership = memberships.rows[0];
  if (!membership) throw unauthorized('Workspace membership not found');
  const consumed = await query('UPDATE verification_codes SET consumed_at=now() WHERE id=$1 AND consumed_at IS NULL RETURNING id', [match.id]);
  if (!consumed.rowCount) throw unauthorized('Verification code has already been used');
  await query('UPDATE users SET email_verified_at=COALESCE(email_verified_at,now()),updated_at=now() WHERE id=$1', [user.id]);
  const session = await issueSession(user.id, membership.workspace_id, membership.role, user.email, res);
  return res.json({ data: session });
});

authRouter.post('/resend-verification', rateLimit({ windowSeconds: 1800, max: 3, keyPrefix: 'auth:resend' }), async (req, res) => {
  const input = parseOrThrow(z.object({ email: emailAddress }), req.body);
  const userResult = await query<{ id: string; email: string; email_verified_at: Date | null }>('SELECT id,email,email_verified_at FROM users WHERE lower(email)=lower($1)', [input.email]);
  const user = userResult.rows[0];
  if (!user || user.email_verified_at) return res.json({ message: 'If verification is required, a code has been sent' });
  const code = String(randomInt(100000, 1_000_000));
  await query('UPDATE verification_codes SET consumed_at=now() WHERE user_id=$1 AND consumed_at IS NULL', [user.id]);
  await query('INSERT INTO verification_codes(user_id,code_hash,expires_at) VALUES ($1,$2,now()+($3 || \' minutes\')::interval)', [user.id, hashSecret(code, env.REFRESH_TOKEN_PEPPER), String(env.EMAIL_VERIFICATION_TTL_MINUTES)]);
  await sendVerification(user.email, code);
  return res.json({ message: 'If verification is required, a code has been sent' });
});

authRouter.post('/login', rateLimit({ windowSeconds: 900, max: 10, keyPrefix: 'auth:login' }), async (req, res) => {
  const input = parseOrThrow(z.object({ email: emailAddress, password: z.string().min(1).max(128) }), req.body);
  const result = await query<{ id: string; email: string; password_hash: string; email_verified_at: Date | null }>(
    'SELECT id,email,password_hash,email_verified_at FROM users WHERE lower(email)=lower($1)', [input.email]
  );
  const user = result.rows[0];
  if (!user || !(await verifyPassword(input.password, user.password_hash))) throw unauthorized('Invalid email or password');
  if (!user.email_verified_at) throw unauthorized('Verify your email before signing in');
  const memberships = await query<{ workspace_id: string; role: string }>(
    'SELECT workspace_id,role FROM workspace_members WHERE user_id=$1 ORDER BY created_at LIMIT 1', [user.id]
  );
  const membership = memberships.rows[0];
  if (!membership) throw unauthorized('Workspace membership not found');
  const session = await issueSession(user.id, membership.workspace_id, membership.role, user.email, res);
  return res.json({ data: session });
});

authRouter.post('/refresh', async (req, res) => {
  const current = req.cookies?.refresh_token as string | undefined;
  if (!current) throw unauthorized('Refresh session missing');
  const hash = hashSecret(current, env.REFRESH_TOKEN_PEPPER);
  const found = await query<{ session_id: string; user_id: string; email: string; workspace_id: string; role: string }>(
    `SELECT rs.id AS session_id,u.id AS user_id,u.email,wm.workspace_id,wm.role
     FROM refresh_sessions rs JOIN users u ON u.id=rs.user_id
     JOIN workspace_members wm ON wm.user_id=u.id AND wm.workspace_id=rs.workspace_id
     WHERE rs.token_hash=$1 AND rs.revoked_at IS NULL AND rs.expires_at>now() LIMIT 1`, [hash]
  );
  const session = found.rows[0];
  if (!session) { clearRefreshCookie(res); throw unauthorized('Refresh session expired or revoked'); }
  await query('UPDATE refresh_sessions SET revoked_at=now() WHERE id=$1', [session.session_id]);
  const data = await issueSession(session.user_id, session.workspace_id, session.role, session.email, res);
  return res.json({ data });
});

authRouter.post('/switch-workspace', authenticate, async (req, res) => {
  if (req.auth?.principalType !== 'user') throw unauthorized('Workspace switching requires a user session');
  const input = parseOrThrow(z.object({ workspaceId: z.string().uuid() }), req.body);
  const membership = await query<{ role: string; email: string }>(
    `SELECT wm.role,u.email FROM workspace_members wm JOIN users u ON u.id=wm.user_id
     WHERE wm.user_id=$1 AND wm.workspace_id=$2`, [req.auth.principalId, input.workspaceId]
  );
  const member = membership.rows[0];
  if (!member) throw unauthorized('You are not a member of that workspace');
  const currentRefresh = req.cookies?.refresh_token as string | undefined;
  if (currentRefresh) {
    await query('UPDATE refresh_sessions SET revoked_at=now() WHERE token_hash=$1 AND revoked_at IS NULL', [hashSecret(currentRefresh, env.REFRESH_TOKEN_PEPPER)]);
  }
  const session = await issueSession(req.auth.principalId, input.workspaceId, member.role, member.email, res);
  return res.json({ data: session });
});

authRouter.post('/logout', async (req, res) => {
  const current = req.cookies?.refresh_token as string | undefined;
  if (current) await query('UPDATE refresh_sessions SET revoked_at=now() WHERE token_hash=$1 AND revoked_at IS NULL', [hashSecret(current, env.REFRESH_TOKEN_PEPPER)]);
  clearRefreshCookie(res);
  return res.status(204).send();
});
