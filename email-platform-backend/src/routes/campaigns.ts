import { Router } from 'express';
import { z } from 'zod';
import { query, transaction } from '../db/pool.js';
import { badRequest, notFound } from '../lib/errors.js';
import { parseOrThrow, safeDomain } from '../lib/validators.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { enqueueWithClient } from '../services/queue.js';

export const campaignsRouter = Router();
campaignsRouter.use(authenticate);

campaignsRouter.get('/', async (req, res) => {
  const result = await query(
    `SELECT c.id,c.name,c.subject,c.status,c.scheduled_at,c.started_at,c.completed_at,c.total_recipients,c.created_at,
      l.name AS list_name FROM campaigns c JOIN contact_lists l ON l.id=c.list_id
     WHERE c.workspace_id=$1 ORDER BY c.created_at DESC LIMIT 100`, [req.auth!.workspaceId]
  );
  return res.json({ data: result.rows });
});

campaignsRouter.post('/', requireRole('owner','admin','marketer'), async (req, res) => {
  const input = parseOrThrow(z.object({ name: z.string().trim().min(1).max(120), listId: z.string().uuid(), templateId: z.string().uuid(), from: z.string().email(), subject: z.string().max(998), scheduledAt: z.coerce.date().optional() }), req.body);
  const list = await query('SELECT id FROM contact_lists WHERE id=$1 AND workspace_id=$2', [input.listId, req.auth!.workspaceId]);
  const template = await query<{ id: string; category: string }>('SELECT id,category FROM email_templates WHERE id=$1 AND workspace_id=$2', [input.templateId, req.auth!.workspaceId]);
  if (!list.rowCount || !template.rowCount) throw notFound('Contact list or template not found');
  if (template.rows[0]!.category !== 'marketing') throw badRequest('Campaigns require a marketing-category template');
  const fromDomain = input.from.split('@')[1]!.toLowerCase();
  const domain = await query('SELECT verified_for_sending FROM domains WHERE workspace_id=$1 AND domain=$2', [req.auth!.workspaceId, fromDomain]);
  if (!domain.rows[0]?.verified_for_sending) throw badRequest('Verify the sender domain before creating a campaign');
  const result = await query<{ id: string }>(
    `INSERT INTO campaigns(workspace_id,list_id,template_id,name,from_email,subject,scheduled_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
    [req.auth!.workspaceId, input.listId, input.templateId, input.name, input.from, input.subject, input.scheduledAt ?? null]
  );
  return res.status(201).json({ data: { id: result.rows[0]!.id, status: 'draft' } });
});

campaignsRouter.post('/:id/send', requireRole('owner','admin','marketer'), async (req, res) => {
  const outcome = await transaction(async (client) => {
    const campaignResult = await client.query<{
      id: string; workspace_id: string; list_id: string; status: string; scheduled_at: Date | null
    }>('SELECT id,workspace_id,list_id,status,scheduled_at FROM campaigns WHERE id=$1 AND workspace_id=$2 FOR UPDATE', [req.params.id, req.auth!.workspaceId]);
    const row = campaignResult.rows[0];
    if (!row) throw notFound('Campaign not found');
    if (row.status !== 'draft') throw badRequest(`Campaign cannot be sent from status ${row.status}`);
    await client.query(
      `INSERT INTO campaign_recipients(campaign_id,contact_id,email,contact_snapshot,status)
       SELECT $1,c.id,c.email,jsonb_build_object(
         'first_name',c.first_name,'last_name',c.last_name,'email',c.email
       ) || c.properties,'queued'
       FROM contact_list_members lm JOIN contacts c ON c.id=lm.contact_id
       WHERE lm.list_id=$2 AND lm.workspace_id=$3 AND c.workspace_id=$3 AND c.marketing_status='subscribed'
         AND NOT EXISTS (SELECT 1 FROM suppressions s WHERE s.workspace_id=c.workspace_id AND lower(s.email)=lower(c.email))
         AND NOT EXISTS (SELECT 1 FROM global_suppressions gs WHERE lower(gs.email)=lower(c.email))
       ON CONFLICT (campaign_id,contact_id) DO NOTHING`, [row.id, row.list_id, req.auth!.workspaceId]
    );
    const count = await client.query<{ count: string }>('SELECT count(*)::text AS count FROM campaign_recipients WHERE campaign_id=$1', [row.id]);
    const recipients = Number(count.rows[0]?.count ?? 0);
    if (recipients === 0) throw badRequest('Campaign has no eligible subscribed contacts');
    const scheduled = Boolean(row.scheduled_at && row.scheduled_at.getTime() > Date.now());
    await client.query('UPDATE campaigns SET status=$2,total_recipients=$3,updated_at=now() WHERE id=$1', [row.id, scheduled ? 'scheduled' : 'queued', recipients]);
    if (!scheduled) await enqueueWithClient(client, 'campaign.send', { campaignId: row.id });
    return { id: row.id, status: scheduled ? 'scheduled' : 'queued', scheduledAt: row.scheduled_at, eligibleRecipients: recipients };
  });
  return res.status(202).json({ data: outcome });
});

campaignsRouter.post('/:id/pause', requireRole('owner','admin','marketer'), async (req, res) => {
  await transaction(async (client) => {
    const result = await client.query("UPDATE campaigns SET status='paused',updated_at=now() WHERE id=$1 AND workspace_id=$2 AND status IN ('queued','sending','scheduled') RETURNING id", [req.params.id, req.auth!.workspaceId]);
    if (!result.rowCount) throw notFound('An active campaign was not found');
    await client.query("UPDATE email_messages SET status='cancelled',updated_at=now() WHERE campaign_id=$1 AND status IN ('queued','retrying')", [req.params.id]);
    await client.query("UPDATE campaign_recipients SET status='cancelled' WHERE campaign_id=$1 AND status='queued' AND email_message_id IS NULL", [req.params.id]);
  });
  return res.json({ data: { id: req.params.id, status: 'paused' } });
});

campaignsRouter.get('/:id', async (req, res) => {
  const result = await query('SELECT * FROM campaigns WHERE id=$1 AND workspace_id=$2', [req.params.id, req.auth!.workspaceId]);
  const campaign = result.rows[0];
  if (!campaign) throw notFound('Campaign not found');
  const stats = await query(
    `SELECT event_type,count(*)::int AS count FROM email_events e JOIN email_messages m ON m.id=e.email_message_id
     WHERE m.campaign_id=$1 GROUP BY event_type`, [req.params.id]
  );
  return res.json({ data: { ...campaign, events: stats.rows } });
});
