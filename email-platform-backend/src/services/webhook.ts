import { createHmac, randomUUID, createDecipheriv } from 'node:crypto';
import { env } from '../config/env.js';
import { query, transaction } from '../db/pool.js';
import { enqueueWithClient } from './queue.js';

function decryptSecret(value: string) {
  const [ivHex, tagHex, encryptedHex] = value.split(':');
  if (!ivHex || !tagHex || !encryptedHex) throw new Error('Invalid encrypted webhook secret');
  const key = Buffer.from(env.WEBHOOK_ENCRYPTION_KEY, 'base64');
  if (key.length !== 32) throw new Error('WEBHOOK_ENCRYPTION_KEY must decode to exactly 32 bytes');
  const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(ivHex, 'hex'));
  decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
  return Buffer.concat([decipher.update(Buffer.from(encryptedHex, 'hex')), decipher.final()]).toString('utf8');
}

export async function publishWorkspaceEvent(workspaceId: string, type: string, data: Record<string, unknown>, eventId?: string) {
  const id = eventId ?? randomUUID();
  await transaction(async (client) => {
    const endpoints = await client.query<{ id: string; events: string[] }>(
      'SELECT id,events FROM webhooks WHERE workspace_id=$1 AND enabled=true', [workspaceId]
    );
    for (const endpoint of endpoints.rows) {
      if (!endpoint.events.includes('*') && !endpoint.events.includes(type)) continue;
      const delivery = await client.query<{ id: string }>(
        `INSERT INTO webhook_deliveries(webhook_id,event_id,status) VALUES ($1,$2,'queued')
         ON CONFLICT (webhook_id,event_id) DO NOTHING RETURNING id`, [endpoint.id, id]
      );
      if (delivery.rows[0]) {
        await enqueueWithClient(client, 'webhook.deliver', {
          deliveryId: delivery.rows[0].id,
          event: { id, type, created_at: new Date().toISOString(), data }
        });
      }
    }
  });
}

export async function deliverWebhook(deliveryId: string, event: Record<string, unknown>) {
  const found = await query<{ id: string; url: string; secret: string; attempts: number; webhook_id: string; status: string }>(
    `SELECT wd.id,wd.attempts,wd.webhook_id,wd.status,w.url,w.secret
     FROM webhook_deliveries wd JOIN webhooks w ON w.id=wd.webhook_id
     WHERE wd.id=$1 AND w.enabled=true`, [deliveryId]
  );
  const endpoint = found.rows[0];
  if (!endpoint || endpoint.status === 'delivered') return;
  const body = JSON.stringify(event);
  const timestamp = Math.floor(Date.now() / 1000).toString();
  const signature = createHmac('sha256', decryptSecret(endpoint.secret)).update(`${timestamp}.${body}`).digest('hex');
  const nextAttempt = endpoint.attempts + 1;
  try {
    const response = await fetch(endpoint.url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'user-agent': 'EmailPlatform-Webhooks/1.0',
        'x-emailplatform-event': String(event.id),
        'x-emailplatform-timestamp': timestamp,
        'x-emailplatform-signature': `v1=${signature}`
      },
      body,
      signal: AbortSignal.timeout(10_000)
    });
    await query(
      `UPDATE webhook_deliveries SET attempts=$2,response_status=$3,status=$4,delivered_at=CASE WHEN $4='delivered' THEN now() ELSE delivered_at END,last_error=$5 WHERE id=$1`,
      [deliveryId, nextAttempt, response.status, response.ok ? 'delivered' : 'retrying', response.ok ? null : `HTTP ${response.status}`]
    );
    if (!response.ok) throw new Error(`Webhook endpoint returned ${response.status}`);
  } catch (error) {
    await query('UPDATE webhook_deliveries SET attempts=$2,status=$3,last_error=$4 WHERE id=$1', [deliveryId, nextAttempt, nextAttempt >= 8 ? 'failed' : 'retrying', error instanceof Error ? error.message : 'Unknown error']);
    if (nextAttempt < 8) throw error;
  }
}
