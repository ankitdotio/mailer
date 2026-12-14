import { GetObjectCommand } from '@aws-sdk/client-s3';
import { parse } from 'csv-parse';
import { Readable } from 'node:stream';
import { randomUUID } from 'node:crypto';
import { simpleParser } from 'mailparser';
import { query, transaction } from '../db/pool.js';
import { env } from '../config/env.js';
import { logger } from '../lib/logger.js';
import { notFound } from '../lib/errors.js';
import { s3 } from '../services/aws.js';
import { scanBuffer } from '../services/clamav.js';
import { sendStoredEmail } from '../services/mailer.js';
import { sanitizeEmailHtml } from '../services/render-email.js';
import { deliverWebhook, publishWorkspaceEvent } from '../services/webhook.js';
import { enqueueWithClient, type QueueJob } from '../services/queue.js';

export async function processSendJob(data: Record<string, unknown>) {
  const messageId = String(data.messageId ?? '');
  if (!messageId) throw new Error('email.send job missing messageId');
  try {
    const claim = await query("UPDATE email_messages SET status='processing',updated_at=now() WHERE id=$1 AND (status IN ('queued','retrying') OR (status='processing' AND updated_at < now()-interval '4 minutes')) RETURNING id", [messageId]);
    if (!claim.rowCount) return; // another worker already owns it, or the email is complete
    await sendStoredEmail(messageId);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown email sending error';
    const permanent = /not verified|not found|suppressed|exceeds the configured|invalid sender|not ready|active subscription/i.test(message);
    if (permanent) {
      await query("UPDATE email_messages SET status='failed',error_code='VALIDATION_FAILED',error_message=$2,updated_at=now() WHERE id=$1", [messageId, message]);
      await query("UPDATE campaign_recipients SET status='failed' WHERE email_message_id=$1", [messageId]);
      logger.warn({ messageId, error: message }, 'Email permanently failed');
      return;
    }
    await query("UPDATE email_messages SET status='retrying',error_message=$2,updated_at=now() WHERE id=$1", [messageId, message]);
    throw error;
  }
}

export async function processFileScan(data: Record<string, unknown>) {
  const fileId = String(data.fileId ?? '');
  const result = await query<{ object_key: string; version_id: string | null; upload_status: string }>('SELECT object_key,version_id,upload_status FROM files WHERE id=$1', [fileId]);
  const file = result.rows[0];
  if (!file) throw notFound('File not found for scan');
  if (file.upload_status !== 'uploaded') return;
  if (!file.version_id) throw new Error('File has no pinned S3 object version; enable bucket versioning');
  const object = await s3.send(new GetObjectCommand({ Bucket: env.S3_BUCKET, Key: file.object_key, VersionId: file.version_id }));
  if (!object.Body) throw new Error('Uploaded file has no body');
  const buffer = Buffer.from(await object.Body.transformToByteArray());
  const verdict = await scanBuffer(buffer);
  await query('UPDATE files SET scan_status=$2 WHERE id=$1', [fileId, verdict]);
  if (verdict === 'infected') {
    logger.warn({ fileId }, 'Malware detected in uploaded file');
    return;
  }
  logger.info({ fileId }, 'File passed malware scan');
}

export async function processContactImport(data: Record<string, unknown>) {
  const importId = String(data.importId ?? '');
  const record = await query<{
    workspace_id: string; file_id: string; list_id: string | null; consent_confirmed: boolean; status: string;
    object_key: string; version_id: string | null; scan_status: string; upload_status: string
  }>(
    `SELECT ci.workspace_id,ci.file_id,ci.list_id,ci.consent_confirmed,ci.status,f.object_key,f.version_id,f.scan_status,f.upload_status
     FROM contact_imports ci JOIN files f ON f.id=ci.file_id WHERE ci.id=$1`, [importId]
  );
  const job = record.rows[0];
  if (!job) throw notFound('Contact import job not found');
  if (job.status === 'completed') return;
  if (!job.consent_confirmed) throw new Error('Contact import lacks consent confirmation');
  if (job.scan_status !== 'clean' || job.upload_status !== 'uploaded') throw new Error('Import file is not uploaded and malware-scanned');
  await query("UPDATE contact_imports SET status='processing' WHERE id=$1", [importId]);
  if (!job.version_id) throw new Error('Import file has no pinned S3 object version; enable bucket versioning');
  const object = await s3.send(new GetObjectCommand({ Bucket: env.S3_BUCKET, Key: job.object_key, VersionId: job.version_id }));
  if (!object.Body) throw new Error('Import file is empty');
  const readable = object.Body as unknown as Readable;
  const parser = readable.pipe(parse({ columns: true, bom: true, skip_empty_lines: true, trim: true, relax_column_count: true }));
  let total = 0;
  let created = 0;
  let updated = 0;
  let skipped = 0;
  let failed = 0;
  let batch: Array<{ email: string; firstName: string | null; lastName: string | null; phone: string | null; properties: Record<string, unknown>; status: string }> = [];

  const flush = async () => {
    for (const item of batch) {
      try {
        const existing = await query<{ id: string }>('SELECT id FROM contacts WHERE workspace_id=$1 AND lower(email)=lower($2)', [job.workspace_id, item.email]);
        const status = item.status === 'unsubscribed' ? 'unsubscribed' : (item.status === 'subscribed' && job.consent_confirmed ? 'subscribed' : 'pending');
        const saved = await query<{ id: string; inserted: boolean }>(
          `INSERT INTO contacts(workspace_id,email,first_name,last_name,phone,properties,marketing_status,source,consent_source,consent_recorded_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7,'csv_import',$8,CASE WHEN $7='subscribed' THEN now() ELSE NULL END)
           ON CONFLICT (workspace_id, (lower(email))) DO UPDATE SET
             first_name=COALESCE(EXCLUDED.first_name,contacts.first_name),
             last_name=COALESCE(EXCLUDED.last_name,contacts.last_name),
             phone=COALESCE(EXCLUDED.phone,contacts.phone),
             properties=contacts.properties || EXCLUDED.properties,
             marketing_status=CASE WHEN contacts.marketing_status='unsubscribed' THEN 'unsubscribed' WHEN EXCLUDED.marketing_status='pending' THEN contacts.marketing_status ELSE EXCLUDED.marketing_status END,
             consent_source=CASE WHEN contacts.marketing_status<>'unsubscribed' AND EXCLUDED.marketing_status='subscribed' THEN EXCLUDED.consent_source ELSE contacts.consent_source END,
             consent_recorded_at=CASE WHEN contacts.marketing_status<>'unsubscribed' AND EXCLUDED.marketing_status='subscribed' THEN now() ELSE contacts.consent_recorded_at END,
             updated_at=now()
           RETURNING id,(xmax=0) AS inserted`,
          [job.workspace_id, item.email, item.firstName, item.lastName, item.phone, JSON.stringify(item.properties), status, job.consent_confirmed ? 'customer_attested_csv_import' : null]
        );
        const contactId = saved.rows[0]?.id;
        if (!contactId) { skipped++; continue; }
        if (job.list_id) await query('INSERT INTO contact_list_members(workspace_id,list_id,contact_id) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING', [job.workspace_id, job.list_id, contactId]);
        if (existing.rowCount) updated++; else created++;
      } catch (error) {
        failed++;
        if (failed <= 10) logger.warn({ importId, error }, 'Contact import row failed');
      }
    }
    batch = [];
    await query(
      'UPDATE contact_imports SET total_rows=$2,created_count=$3,updated_count=$4,skipped_count=$5,failed_count=$6 WHERE id=$1',
      [importId, total, created, updated, skipped, failed]
    );
  };

  try {
    for await (const row of parser as AsyncIterable<Record<string, string>>) {
      total++;
      const email = String(row.email ?? row.Email ?? row['Email Address'] ?? '').trim().toLowerCase();
      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { skipped++; continue; }
      const reserved = new Set(['email','Email','Email Address','first_name','First Name','last_name','Last Name','phone','Phone','status','Status']);
      const properties: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(row)) if (!reserved.has(key)) properties[key] = value;
      batch.push({
        email,
        firstName: row.first_name ?? row['First Name'] ?? null,
        lastName: row.last_name ?? row['Last Name'] ?? null,
        phone: row.phone ?? row.Phone ?? null,
        properties,
        status: String(row.status ?? row.Status ?? 'pending').toLowerCase()
      });
      if (batch.length >= 250) await flush();
    }
    if (batch.length) await flush();
    await query("UPDATE contact_imports SET status='completed',completed_at=now(),total_rows=$2,created_count=$3,updated_count=$4,skipped_count=$5,failed_count=$6 WHERE id=$1", [importId, total, created, updated, skipped, failed]);
  } catch (error) {
    await query("UPDATE contact_imports SET status='failed',completed_at=now() WHERE id=$1", [importId]);
    throw error;
  }
}

function tagValue(tags: unknown, key: string): string | undefined {
  if (!tags || typeof tags !== 'object') return undefined;
  const value = (tags as Record<string, unknown>)[key];
  if (Array.isArray(value)) return typeof value[0] === 'string' ? value[0] : undefined;
  return typeof value === 'string' ? value : undefined;
}

export async function processSesEvent(event: Record<string, unknown>) {
  const detail = (event.detail && typeof event.detail === 'object' ? event.detail : event) as Record<string, unknown>;
  const mail = (detail.mail && typeof detail.mail === 'object' ? detail.mail : {}) as Record<string, unknown>;
  const tags = mail.tags;
  const messageId = tagValue(tags, 'app_message_id');
  const providerMessageId = typeof mail.messageId === 'string' ? mail.messageId : undefined;
  const eventTypeRaw = String(detail.eventType ?? event['detail-type'] ?? 'UNKNOWN').replace(/([a-z0-9])([A-Z])/g, '$1_$2').toUpperCase().replace(/[^A-Z_]/g, '_').replace(/^EMAIL_/, '');
  const mapped: Record<string, string> = {
    SEND: 'sent', DELIVERY: 'delivered', OPEN: 'opened', CLICK: 'clicked', BOUNCE: 'bounced',
    COMPLAINT: 'complained', REJECT: 'rejected', DELIVERY_DELAY: 'delivery_delayed',
    RENDERING_FAILURE: 'failed', SUBSCRIPTION: 'subscription'
  };
  const eventType = mapped[eventTypeRaw] ?? eventTypeRaw.toLowerCase();
  const workspaceIdFromTag = tagValue(tags, 'workspace_id');
  const found = messageId
    ? await query<{ id: string; workspace_id: string; campaign_id: string | null }>('SELECT id,workspace_id,campaign_id FROM email_messages WHERE id=$1', [messageId])
    : await query<{ id: string; workspace_id: string; campaign_id: string | null }>('SELECT id,workspace_id,campaign_id FROM email_messages WHERE ses_message_id=$1', [providerMessageId ?? '']);
  const message = found.rows[0];
  if (message && workspaceIdFromTag && message.workspace_id !== workspaceIdFromTag) throw new Error('SES event workspace tag does not match the message record');
  if (!message) {
    logger.warn({ eventTypeRaw, providerMessageId }, 'SES event did not match a platform message');
    return;
  }
  const recipientBlock = (detail.delivery ?? detail.bounce ?? detail.complaint ?? {}) as Record<string, unknown>;
  const recipientsRaw = Array.isArray(recipientBlock.recipients) ? recipientBlock.recipients
    : Array.isArray(recipientBlock.bouncedRecipients) ? recipientBlock.bouncedRecipients.map((item) => (item as Record<string, unknown>).emailAddress)
    : Array.isArray(recipientBlock.complainedRecipients) ? recipientBlock.complainedRecipients.map((item) => (item as Record<string, unknown>).emailAddress)
    : Array.isArray(mail.destination) ? mail.destination : [];
  const recipients = recipientsRaw.map((value) => typeof value === 'string' ? value : String(value ?? '')).filter(Boolean);
  const recipient = recipients[0];
  const providerEventId = typeof event.id === 'string' ? event.id : undefined;
  const payload = JSON.stringify(event);
  const inserted = await query<{ id: string }>(
    `INSERT INTO email_events(workspace_id,email_message_id,provider_event_id,provider_message_id,event_type,recipient,payload)
     VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (provider_event_id) DO NOTHING RETURNING id`,
    [message.workspace_id, message.id, providerEventId ?? null, providerMessageId ?? null, eventType, recipient ?? null, payload]
  );
  let eventRecordId = inserted.rows[0]?.id;
  if (!eventRecordId && providerEventId) {
    const existingEvent = await query<{ id: string }>('SELECT id FROM email_events WHERE provider_event_id=$1', [providerEventId]);
    eventRecordId = existingEvent.rows[0]?.id;
  }
  const status = eventType === 'subscription' ? null : eventType;
  if (status) {
    await query(
      `UPDATE email_messages SET status=CASE
         WHEN status IN ('bounced','complained','rejected','failed','cancelled') THEN status
         WHEN $2 IN ('bounced','complained','rejected','failed') THEN $2
         WHEN (CASE status WHEN 'clicked' THEN 6 WHEN 'opened' THEN 5 WHEN 'delivered' THEN 4 WHEN 'sent' THEN 3 WHEN 'processing' THEN 2 ELSE 0 END)
            < (CASE $2 WHEN 'clicked' THEN 6 WHEN 'opened' THEN 5 WHEN 'delivered' THEN 4 WHEN 'sent' THEN 3 ELSE 0 END) THEN $2
         ELSE status END, updated_at=now() WHERE id=$1`, [message.id, status]
    );
  }
  if (eventType === 'complained' || (eventType === 'bounced' && String((detail.bounce as Record<string, unknown> | undefined)?.bounceType ?? '').toUpperCase() === 'PERMANENT')) {
    const addresses = recipients;
    const reason = eventType === 'bounced' ? 'bounce' : 'complaint';
    for (const email of addresses) {
      await query('INSERT INTO suppressions(workspace_id,email,reason,source) VALUES ($1,$2,$3,\'ses_event\') ON CONFLICT DO NOTHING', [message.workspace_id, email.toLowerCase(), reason]);
      await query('INSERT INTO global_suppressions(email,reason,source) VALUES ($1,$2,\'ses_event\') ON CONFLICT DO NOTHING', [email.toLowerCase(), eventType === 'bounced' ? 'hard_bounce' : 'complaint']);
    }
  }
  if (message.campaign_id) {
    await query('UPDATE campaign_recipients SET status=$2 WHERE email_message_id=$1', [message.id, status ?? eventType]);
  }
  await publishWorkspaceEvent(message.workspace_id, `email.${eventType}`, { email_id: message.id, recipient, event: detail }, eventRecordId);
}

export async function processCampaignSend(data: Record<string, unknown>) {
  const campaignId = String(data.campaignId ?? '');
  if (!campaignId) throw new Error('campaign.send job missing campaignId');
  const result = await transaction(async (client) => {
    const campaignResult = await client.query<{
      id: string; workspace_id: string; template_id: string; from_email: string; subject: string; status: string
    }>('SELECT id,workspace_id,template_id,from_email,subject,status FROM campaigns WHERE id=$1 FOR UPDATE', [campaignId]);
    const campaign = campaignResult.rows[0];
    if (!campaign || ['paused','cancelled','failed','scheduled','draft'].includes(campaign.status)) return { completed: false, workspaceId: null as string | null };
    if (campaign.status === 'completed') return { completed: true, workspaceId: campaign.workspace_id };
    await client.query("UPDATE campaigns SET status='sending',started_at=COALESCE(started_at,now()) WHERE id=$1", [campaignId]);
    const recipients = await client.query<{
      id: string; contact_id: string; email: string; contact_snapshot: Record<string, unknown>
    }>(
      `SELECT id,contact_id,email,contact_snapshot FROM campaign_recipients
       WHERE campaign_id=$1 AND status='queued' AND email_message_id IS NULL
       ORDER BY id LIMIT 250 FOR UPDATE SKIP LOCKED`, [campaignId]
    );
    if (!recipients.rowCount) {
      await client.query("UPDATE campaigns SET status='completed',completed_at=now(),updated_at=now() WHERE id=$1", [campaignId]);
      return { completed: true, workspaceId: campaign.workspace_id };
    }
    for (const recipient of recipients.rows) {
      const email = await client.query<{ id: string }>(
        `INSERT INTO email_messages(workspace_id,template_id,campaign_id,contact_id,from_email,to_addresses,subject,template_variables,category,status)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'marketing','queued') RETURNING id`,
        [campaign.workspace_id, campaign.template_id, campaign.id, recipient.contact_id, campaign.from_email,
          JSON.stringify([recipient.email]), campaign.subject, JSON.stringify(recipient.contact_snapshot)]
      );
      const emailId = email.rows[0]!.id;
      await client.query("UPDATE campaign_recipients SET email_message_id=$2,status='processing' WHERE id=$1", [recipient.id, emailId]);
      await enqueueWithClient(client, 'email.send', { messageId: emailId });
    }
    const remaining = await client.query<{ count: string }>(
      "SELECT count(*)::text AS count FROM campaign_recipients WHERE campaign_id=$1 AND status='queued' AND email_message_id IS NULL", [campaignId]
    );
    if (Number(remaining.rows[0]?.count ?? 0) > 0) await enqueueWithClient(client, 'campaign.send', { campaignId });
    else await client.query("UPDATE campaigns SET status='completed',completed_at=now(),updated_at=now() WHERE id=$1", [campaignId]);
    return { completed: Number(remaining.rows[0]?.count ?? 0) === 0, workspaceId: campaign.workspace_id };
  });
  if (result.completed && result.workspaceId) await publishWorkspaceEvent(result.workspaceId, 'campaign.completed', { campaign_id: campaignId }, campaignId);
}

export async function scheduleDueCampaigns() {
  const scheduled = await transaction(async (client) => {
    const rows = await client.query<{ id: string }>(
      `SELECT id FROM campaigns WHERE status='scheduled' AND scheduled_at<=now()
       ORDER BY scheduled_at LIMIT 100 FOR UPDATE SKIP LOCKED`
    );
    for (const row of rows.rows) {
      await client.query("UPDATE campaigns SET status='queued',updated_at=now() WHERE id=$1", [row.id]);
      await enqueueWithClient(client, 'campaign.send', { campaignId: row.id });
    }
    return rows.rows.map((row) => row.id);
  });
  if (scheduled.length) logger.info({ count: scheduled.length }, 'Scheduled campaigns enqueued');
}

export async function processInboundEmail(data: Record<string, unknown>) {
  const bucket = String(data.bucket ?? '');
  const key = String(data.key ?? '');
  if (!bucket || !key || bucket !== env.S3_BUCKET) throw new Error('Inbound job must contain the configured S3 bucket and an object key');
  const object = await s3.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
  if (!object.Body) throw new Error('Inbound raw email object is empty');
  const raw = Buffer.from(await object.Body.transformToByteArray());
  const parsed = await simpleParser(raw);
  const recipients = (parsed.to?.value ?? []).map((item) => item.address).filter((v): v is string => Boolean(v));
  const domains = [...new Set(recipients.map((address) => address.split('@')[1]?.toLowerCase()).filter((v): v is string => Boolean(v)))];
  if (!domains.length) return;
  const domainResult = await query<{ id: string; workspace_id: string; domain: string }>(
    'SELECT id,workspace_id,domain FROM inbound_domains WHERE domain=ANY($1::text[]) AND status=\'active\'', [domains]
  );
  for (const domain of domainResult.rows) {
    const alreadyStored = await query('SELECT id FROM inbound_messages WHERE workspace_id=$1 AND raw_object_key=$2', [domain.workspace_id, key]);
    if (alreadyStored.rowCount) continue;
    const domainRecipients = recipients.filter((address) => address.toLowerCase().endsWith(`@${domain.domain}`));
    const attachments: Array<{ filename: string; contentType: string; size: number; scanStatus: 'clean' | 'infected'; objectKey?: string }> = [];
    for (const attachment of parsed.attachments ?? []) {
      const fileId = randomUUID();
      const safeFilename = (attachment.filename ?? 'attachment.bin').replace(/[\\/\r\n\0]/g, '_').replace(/\.\./g, '_').slice(0, 180);
      const verdict = await scanBuffer(attachment.content);
      if (verdict === 'infected') {
        attachments.push({ filename: safeFilename, contentType: attachment.contentType, size: attachment.size, scanStatus: 'infected' });
        logger.warn({ workspaceId: domain.workspace_id, filename: safeFilename }, 'Inbound attachment quarantined after malware detection');
        continue;
      }
      const objectKey = `workspaces/${domain.workspace_id}/inbound/${fileId}/${safeFilename}`;
      const { PutObjectCommand } = await import('@aws-sdk/client-s3');
      await s3.send(new PutObjectCommand({ Bucket: env.S3_BUCKET, Key: objectKey, Body: attachment.content, ContentType: attachment.contentType, ServerSideEncryption: 'AES256' }));
      attachments.push({ filename: safeFilename, contentType: attachment.contentType, size: attachment.size, scanStatus: 'clean', objectKey });
    }
    const inserted = await query<{ id: string }>(
      `INSERT INTO inbound_messages(workspace_id,inbound_domain_id,from_email,to_addresses,subject,text_body,html_body,raw_object_key,attachments)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`,
      [domain.workspace_id, domain.id, parsed.from?.value[0]?.address ?? null, JSON.stringify(domainRecipients), parsed.subject ?? null,
       parsed.text ?? null, typeof parsed.html === 'string' ? sanitizeEmailHtml(parsed.html) : null, key, JSON.stringify(attachments)]
    );
    await publishWorkspaceEvent(domain.workspace_id, 'email.received', { inbound_message_id: inserted.rows[0]!.id, from: parsed.from?.text, to: domainRecipients, subject: parsed.subject, attachments: attachments.map(({ filename, contentType, size, scanStatus }) => ({ filename, contentType, size, scanStatus })) });
  }
}

export async function dispatchJob(job: QueueJob) {
  switch (job.type) {
    case 'email.send': return processSendJob(job.data);
    case 'contacts.import': return processContactImport(job.data);
    case 'ses.event': return processSesEvent(job.data);
    case 'webhook.deliver': return deliverWebhook(String(job.data.deliveryId), job.data.event as Record<string, unknown>);
    case 'file.scan': return processFileScan(job.data);
    case 'campaign.send': return processCampaignSend(job.data);
    case 'inbound.process': return processInboundEmail(job.data);
    default: throw new Error(`Unsupported job type: ${(job as QueueJob).type}`);
  }
}

export async function appendImportResult(importId: string, error: string) {
  await transaction(async (client) => {
    await client.query("UPDATE contact_imports SET error_summary=error_summary || $2::jsonb WHERE id=$1", [importId, JSON.stringify([{ error }])]);
  });
}
