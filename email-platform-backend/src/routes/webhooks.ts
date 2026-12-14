import { Router } from 'express';
import { isIP } from 'node:net';
import { createCipheriv, randomBytes } from 'node:crypto';
import { lookup } from 'node:dns/promises';
import { z } from 'zod';
import { query } from '../db/pool.js';
import { env } from '../config/env.js';
import { badRequest, notFound } from '../lib/errors.js';
import { parseOrThrow } from '../lib/validators.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { randomToken } from '../lib/crypto.js';

export const webhooksRouter = Router();
webhooksRouter.use(authenticate);

function encryptSecret(value: string) {
  const key = Buffer.from(env.WEBHOOK_ENCRYPTION_KEY, 'base64');
  if (key.length !== 32) throw new Error('WEBHOOK_ENCRYPTION_KEY must decode to exactly 32 bytes');
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  return `${iv.toString('hex')}:${cipher.getAuthTag().toString('hex')}:${encrypted.toString('hex')}`;
}

function isPrivateIp(address: string) {
  if (isIP(address) === 4) {
    const parts = address.split('.').map(Number);
    const [a, b] = parts;
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b! >= 16 && b! <= 31) || (a === 192 && b === 168) || (a! >= 224);
  }
  const v = address.toLowerCase();
  return v === '::1' || v === '::' || v.startsWith('fc') || v.startsWith('fd') || v.startsWith('fe80:') || v.startsWith('::ffff:127.');
}

async function assertPublicHttpsUrl(value: string) {
  const url = new URL(value);
  if (url.protocol !== 'https:') throw badRequest('Webhook endpoints must use HTTPS');
  if (url.username || url.password || url.port && !['443'].includes(url.port)) throw badRequest('Webhook URL contains unsupported credentials or port');
  const hostname = url.hostname.toLowerCase();
  if (hostname === 'localhost' || hostname.endsWith('.local') || isIP(hostname)) throw badRequest('Webhook URL must use a public DNS hostname');
  const records = await lookup(hostname, { all: true, verbatim: true });
  if (!records.length || records.some((record) => isPrivateIp(record.address))) throw badRequest('Webhook host resolves to a private or reserved IP address');
}

webhooksRouter.get('/', async (req, res) => {
  const result = await query('SELECT id,url,events,enabled,created_at FROM webhooks WHERE workspace_id=$1 ORDER BY created_at DESC', [req.auth!.workspaceId]);
  return res.json({ data: result.rows });
});

webhooksRouter.post('/', requireRole('owner','admin','developer'), async (req, res) => {
  const input = parseOrThrow(z.object({ url: z.string().url().max(2048), events: z.array(z.string().min(1).max(100)).min(1).max(50).default(['*']) }), req.body);
  await assertPublicHttpsUrl(input.url);
  const secret = `whsec_${randomToken(32)}`;
  const result = await query<{ id: string }>('INSERT INTO webhooks(workspace_id,url,secret,events) VALUES ($1,$2,$3,$4) RETURNING id', [req.auth!.workspaceId, input.url, encryptSecret(secret), input.events]);
  return res.status(201).json({ data: { id: result.rows[0]!.id, url: input.url, events: input.events, secret }, warning: 'Copy the webhook secret now; it will not be shown again.' });
});

webhooksRouter.delete('/:id', requireRole('owner','admin','developer'), async (req, res) => {
  const result = await query('DELETE FROM webhooks WHERE id=$1 AND workspace_id=$2', [req.params.id, req.auth!.workspaceId]);
  if (!result.rowCount) throw notFound('Webhook not found');
  return res.status(204).send();
});

webhooksRouter.get('/:id/deliveries', async (req, res) => {
  const owns = await query('SELECT id FROM webhooks WHERE id=$1 AND workspace_id=$2', [req.params.id, req.auth!.workspaceId]);
  if (!owns.rowCount) throw notFound('Webhook not found');
  const result = await query('SELECT id,status,attempts,response_status,last_error,created_at,delivered_at FROM webhook_deliveries WHERE webhook_id=$1 ORDER BY created_at DESC LIMIT 100', [req.params.id]);
  return res.json({ data: result.rows });
});
