import type { NextFunction, Request, Response } from 'express';
import { query } from '../db/pool.js';
import { hashSecret } from '../lib/crypto.js';
import { forbidden, unauthorized } from '../lib/errors.js';
import { verifyAccessToken } from '../lib/tokens.js';

export async function authenticate(req: Request, _res: Response, next: NextFunction) {
  try {
    const header = req.header('authorization');
    if (!header?.startsWith('Bearer ')) throw unauthorized();
    const token = header.slice(7).trim();

    if (token.startsWith('ep_live_') || token.startsWith('ep_test_')) {
      const result = await query<{
        id: string; workspace_id: string; workspace_status: string; scopes: string[]; expires_at: Date | null; revoked_at: Date | null
      }>(
        `SELECT k.id, k.workspace_id, k.scopes, k.expires_at, k.revoked_at, w.status AS workspace_status
         FROM api_keys k JOIN workspaces w ON w.id=k.workspace_id
         WHERE k.key_hash = $1 AND k.revoked_at IS NULL AND (k.expires_at IS NULL OR k.expires_at > now())`,
        [hashSecret(token)]
      );
      const key = result.rows[0];
      if (!key || key.workspace_status !== 'active') throw unauthorized('Invalid, revoked or suspended API key');
      await query('UPDATE api_keys SET last_used_at = now() WHERE id = $1', [key.id]);
      req.auth = { workspaceId: key.workspace_id, role: 'api_key', principalId: key.id, principalType: 'api_key', scopes: key.scopes };
      return next();
    }

    const claims = await verifyAccessToken(token);
    const membership = await query<{ role: string; status: string }>(
      `SELECT wm.role, w.status FROM workspace_members wm JOIN workspaces w ON w.id = wm.workspace_id
       WHERE wm.user_id = $1 AND wm.workspace_id = $2`,
      [claims.sub, claims.workspaceId]
    );
    const member = membership.rows[0];
    if (!member || member.status !== 'active') throw unauthorized('Workspace access is no longer valid');
    req.auth = {
      workspaceId: claims.workspaceId,
      role: member.role,
      principalId: claims.sub,
      principalType: 'user',
      scopes: ['*'],
      email: claims.email
    };
    return next();
  } catch (error) {
    return next(error);
  }
}

export function requireScope(scope: string) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.auth) return next(unauthorized());
    if (req.auth.scopes.includes('*') || req.auth.scopes.includes(scope)) return next();
    return next(forbidden(`API key lacks the ${scope} scope`));
  };
}

export function requireRole(...roles: string[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.auth) return next(unauthorized());
    if (req.auth.principalType === 'api_key') return next(forbidden('This operation requires a workspace user'));
    if (roles.includes(req.auth.role)) return next();
    return next(forbidden());
  };
}
