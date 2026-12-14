import { resolveMx } from 'node:dns/promises';
import { Router } from 'express';
import { randomBytes, randomUUID } from 'node:crypto';
import { z } from 'zod';
import { CreateEmailIdentityCommand, GetEmailIdentityCommand } from '@aws-sdk/client-sesv2';
import { GetObjectCommand, HeadObjectCommand } from '@aws-sdk/client-s3';
import { createPresignedPost } from '@aws-sdk/s3-presigned-post';
import { env } from '../config/env.js';
import { query, transaction } from '../db/pool.js';
import { hashSecret, randomToken } from '../lib/crypto.js';
import { badRequest, conflict, notFound } from '../lib/errors.js';
import { createUnsubscribeToken, verifyUnsubscribeToken } from '../lib/tokens.js';
import { emailAddress, emailList, pagination, parseOrThrow, safeDomain } from '../lib/validators.js';
import { authenticate, requireRole, requireScope } from '../middleware/auth.js';
import { rateLimit } from '../middleware/rate-limit.js';
import { logger } from '../lib/logger.js';
import { s3, ses } from '../services/aws.js';
import { enqueueWithClient } from '../services/queue.js';
import { sanitizeEmailHtml } from '../services/render-email.js';

export const platformRouter = Router();

// Public one-click unsubscribe endpoint. GET is intentionally non-mutating because mail scanners may prefetch links.
platformRouter.get('/unsubscribe', (req, res) => {
  const token = String(req.query.token ?? '');
  try {
    verifyUnsubscribeToken(token);
    const action = `${env.PUBLIC_API_URL}/v1/unsubscribe?token=${encodeURIComponent(token)}`;
    return res.type('html').send(`<!doctype html><html><head><meta charset="utf-8"><title>Unsubscribe</title></head><body><main><h1>Unsubscribe</h1><p>Confirm that you want to stop receiving marketing emails.</p><form method="post" action="${action}"><button type="submit">Unsubscribe</button></form></main></body></html>`);
  } catch {
    return res.status(400).type('text').send('Invalid or expired unsubscribe link.');
  }
});
platformRouter.post('/unsubscribe', async (req, res) => {
  const token = String(req.body?.token ?? req.query.token ?? '');
  try {
    const payload = verifyUnsubscribeToken(token);
    await query(
      `INSERT INTO suppressions(workspace_id,email,reason,source) VALUES ($1,$2,'unsubscribe','one_click') ON CONFLICT DO NOTHING`,
      [payload.workspaceId, payload.email]
    );
    await query("UPDATE contacts SET marketing_status='unsubscribed',updated_at=now() WHERE workspace_id=$1 AND lower(email)=lower($2)", [payload.workspaceId, payload.email]);
    return res.status(200).json({ message: 'You have been unsubscribed from marketing emails.' });
  } catch {
    return res.status(400).json({ error: { code: 'INVALID_UNSUBSCRIBE_TOKEN', message: 'Invalid or expired unsubscribe token' } });
  }
});

platformRouter.use(authenticate);

platformRouter.get('/me', async (req, res) => {
  const auth = req.auth!;
  const result = await query<{ id: string; email: string; full_name: string | null; email_verified_at: Date }>(
    'SELECT id,email,full_name,email_verified_at FROM users WHERE id=$1', [auth.principalType === 'user' ? auth.principalId : '']
  );
  return res.json({ data: { ...(result.rows[0] ?? {}), workspaceId: auth.workspaceId, role: auth.role, principalType: auth.principalType } });
});

platformRouter.get('/workspaces', async (req, res) => {
  const result = await query<{ id: string; name: string; slug: string; role: string }>(
    `SELECT w.id,w.name,w.slug,wm.role FROM workspaces w JOIN workspace_members wm ON wm.workspace_id=w.id
     WHERE wm.user_id=$1 ORDER BY w.created_at`, [req.auth!.principalType === 'user' ? req.auth!.principalId : '']
  );
  return res.json({ data: result.rows });
});

platformRouter.get('/api-keys', async (req, res) => {
  const result = await query(
    `SELECT id,name,prefix,scopes,last_used_at,expires_at,created_at FROM api_keys
     WHERE workspace_id=$1 AND revoked_at IS NULL ORDER BY created_at DESC`, [req.auth!.workspaceId]
  );
  return res.json({ data: result.rows });
});

platformRouter.post('/api-keys', requireRole('owner','admin','developer'), async (req, res) => {
  const input = parseOrThrow(z.object({ name: z.string().trim().min(1).max(80), scopes: z.array(z.string().min(1).max(100)).max(30).default(['*']), expiresAt: z.coerce.date().optional() }), req.body);
  const raw = `ep_live_${randomToken(32)}`;
  const result = await query<{ id: string; created_at: Date }>(
    `INSERT INTO api_keys(workspace_id,name,prefix,key_hash,scopes,expires_at)
     VALUES ($1,$2,$3,$4,$5,$6) RETURNING id,created_at`,
    [req.auth!.workspaceId, input.name, raw.slice(0, 15), hashSecret(raw), input.scopes, input.expiresAt ?? null]
  );
  return res.status(201).json({ data: { id: result.rows[0]!.id, name: input.name, key: raw, prefix: raw.slice(0, 15), scopes: input.scopes, createdAt: result.rows[0]!.created_at }, warning: 'Copy this API key now. It will not be shown again.' });
});

platformRouter.delete('/api-keys/:id', requireRole('owner','admin','developer'), async (req, res) => {
  const result = await query('UPDATE api_keys SET revoked_at=now() WHERE id=$1 AND workspace_id=$2 AND revoked_at IS NULL', [req.params.id, req.auth!.workspaceId]);
  if (!result.rowCount) throw notFound('API key not found');
  return res.status(204).send();
});

platformRouter.get('/domains', async (req, res) => {
  const result = await query('SELECT * FROM domains WHERE workspace_id=$1 ORDER BY created_at DESC', [req.auth!.workspaceId]);
  return res.json({ data: result.rows });
});

platformRouter.post('/domains', rateLimit({ windowSeconds: 60, max: 10, keyPrefix: 'domains:create' }), async (req, res) => {
  const input = parseOrThrow(z.object({ domain: safeDomain }), req.body);
  const workspaceId = req.auth!.workspaceId;
  const existing = await query('SELECT id FROM domains WHERE workspace_id=$1 AND domain=$2', [workspaceId, input.domain]);
  if (existing.rowCount) throw conflict('Domain already exists in this workspace');
  let tokens: string[] = [];
  let verified = false;
  let identityStatus = 'pending';
  let dkimStatus = 'pending';
  if (env.MAIL_PROVIDER === 'console') {
    tokens = [randomBytes(8).toString('hex'), randomBytes(8).toString('hex'), randomBytes(8).toString('hex')];
  } else {
    const created = await ses.send(new CreateEmailIdentityCommand({
      EmailIdentity: input.domain,
      Tags: [{ Key: 'workspace_id', Value: workspaceId }]
    }));
    tokens = created.DkimAttributes?.Tokens ?? [];
    identityStatus = 'pending';
    dkimStatus = created.DkimAttributes?.Status?.toLowerCase() ?? 'pending';
    verified = Boolean(created.VerifiedForSendingStatus);
  }
  const dns = tokens.map((token) => ({ type: 'CNAME', name: `${token}._domainkey.${input.domain}`, value: `${token}.dkim.amazonses.com`, purpose: 'DKIM' }));
  const saved = await query<{ id: string }>(
    `INSERT INTO domains(workspace_id,domain,identity_status,dkim_status,verified_for_sending,dkim_tokens,dns_records,configuration_set)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
    [workspaceId, input.domain, identityStatus, dkimStatus, verified, JSON.stringify(tokens), JSON.stringify(dns), env.SES_CONFIGURATION_SET || null]
  );
  return res.status(201).json({ data: { id: saved.rows[0]!.id, domain: input.domain, verifiedForSending: verified, dnsRecords: dns } });
});

platformRouter.post('/domains/:id/refresh', async (req, res) => {
  const found = await query<{ id: string; domain: string }>('SELECT id,domain FROM domains WHERE id=$1 AND workspace_id=$2', [req.params.id, req.auth!.workspaceId]);
  const domain = found.rows[0];
  if (!domain) throw notFound('Domain not found');
  let verified = false;
  let identityStatus = 'pending';
  let dkimStatus = 'pending';
  if (env.MAIL_PROVIDER === 'console') {
    verified = true;
    identityStatus = 'verified';
    dkimStatus = 'verified';
  } else {
    const response = await ses.send(new GetEmailIdentityCommand({ EmailIdentity: domain.domain }));
    verified = Boolean(response.VerifiedForSendingStatus);
    identityStatus = verified ? 'verified' : 'pending';
    dkimStatus = response.DkimAttributes?.Status?.toLowerCase() ?? 'pending';
  }
  await query('UPDATE domains SET verified_for_sending=$2,identity_status=$3,dkim_status=$4,last_checked_at=now(),updated_at=now() WHERE id=$1', [domain.id, verified, identityStatus, dkimStatus]);
  return res.json({ data: { id: domain.id, domain: domain.domain, verifiedForSending: verified, identityStatus, dkimStatus } });
});

platformRouter.post('/emails', requireScope('emails:send'), rateLimit({ windowSeconds: 60, max: 120, keyPrefix: 'emails:send' }), async (req, res) => {
  const schema = z.object({
    from: emailAddress,
    to: emailList,
    cc: z.array(emailAddress).max(50).optional(),
    bcc: z.array(emailAddress).max(50).optional(),
    replyTo: z.array(emailAddress).max(10).optional(),
    subject: z.string().max(998).regex(/^[^\r\n]*$/).optional(),
    html: z.string().max(2_000_000).optional(),
    text: z.string().max(2_000_000).optional(),
    templateId: z.string().uuid().optional(),
    variables: z.record(z.string(), z.unknown()).default({}),
    attachments: z.array(z.string().uuid()).max(20).default([]),
    category: z.enum(['transactional','marketing']).default('transactional')
  }).refine((data) => Boolean(data.templateId || data.subject) && Boolean(data.templateId || data.html || data.text), {
    message: 'Provide either a templateId or subject and HTML/text content'
  });
  const input = parseOrThrow(schema, req.body);
  if (input.category === 'marketing' && (input.to.length !== 1 || (input.cc?.length ?? 0) > 0 || (input.bcc?.length ?? 0) > 0)) {
    throw badRequest('Marketing email requests must target exactly one recipient per message; use campaigns for bulk delivery');
  }
  const rawIdempotencyKey = req.header('idempotency-key');
  if (rawIdempotencyKey && rawIdempotencyKey.length > 200) throw badRequest('Idempotency-Key must be 200 characters or fewer');
  const idempotencyKey = rawIdempotencyKey ?? null;
  if (input.attachments.length) {
    const sizeResult = await query<{ total: string; count: string }>(
      `SELECT COALESCE(sum(size_bytes),0)::text AS total,count(*)::text AS count FROM files
       WHERE workspace_id=$1 AND id=ANY($2::uuid[]) AND upload_status='uploaded' AND scan_status='clean'`, [req.auth!.workspaceId, input.attachments]
    );
    if (Number(sizeResult.rows[0]?.count) !== input.attachments.length) throw badRequest('One or more attachments are missing, still scanning or not available');
    if (Number(sizeResult.rows[0]?.total) > env.MAX_ATTACHMENT_BYTES) throw badRequest('Attachments exceed the configured raw attachment limit');
  }
  if (input.templateId) {
    const template = await query('SELECT id FROM email_templates WHERE id=$1 AND workspace_id=$2', [input.templateId, req.auth!.workspaceId]);
    if (!template.rowCount) throw notFound('Template not found');
  }
  const domain = input.from.split('@')[1]!.toLowerCase();
  const verifiedDomain = await query<{ verified_for_sending: boolean }>(`SELECT verified_for_sending FROM domains WHERE workspace_id=$1 AND ($2=domain OR $2 LIKE '%.' || domain) ORDER BY length(domain) DESC LIMIT 1`, [req.auth!.workspaceId, domain]);
  if (!verifiedDomain.rows[0]?.verified_for_sending && env.MAIL_PROVIDER !== 'console') throw badRequest('Sender domain must be verified in this workspace');

  const saved = await transaction(async (client) => {
    const inserted = await client.query<{ id: string }>(
      `INSERT INTO email_messages(workspace_id,from_email,to_addresses,cc_addresses,bcc_addresses,reply_to_addresses,subject,html_content,text_content,
        template_id,template_variables,attachment_file_ids,category,status,idempotency_key)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,'queued',$14)
       ON CONFLICT (workspace_id,idempotency_key) WHERE idempotency_key IS NOT NULL DO NOTHING RETURNING id`,
      [req.auth!.workspaceId, input.from, JSON.stringify(input.to), JSON.stringify(input.cc ?? []), JSON.stringify(input.bcc ?? []),
       JSON.stringify(input.replyTo ?? []), input.subject ?? '', input.html ? sanitizeEmailHtml(input.html) : null, input.text ?? null,
       input.templateId ?? null, JSON.stringify(input.variables), JSON.stringify(input.attachments), input.category, idempotencyKey]
    );
    if (inserted.rows[0]) {
      const messageId = inserted.rows[0].id;
      await enqueueWithClient(client, 'email.send', { messageId });
      return { id: messageId, status: 'queued', created: true };
    }
    const existing = await client.query<{ id: string; status: string }>(
      'SELECT id,status FROM email_messages WHERE workspace_id=$1 AND idempotency_key=$2', [req.auth!.workspaceId, idempotencyKey]
    );
    if (!existing.rows[0]) throw new Error('Idempotent email record disappeared during insert');
    return { id: existing.rows[0].id, status: existing.rows[0].status, created: false };
  });
  return res.status(saved.created ? 202 : 200).json({ data: { id: saved.id, status: saved.status }, ...(saved.created ? {} : { idempotentReplay: true }) });
});

platformRouter.get('/emails', async (req, res) => {
  const page = parseOrThrow(pagination, req.query);
  const status = typeof req.query.status === 'string' ? req.query.status : null;
  const result = await query(
    `SELECT id,from_email,to_addresses,subject,status,ses_message_id,category,queued_at,sent_at,created_at
     FROM email_messages WHERE workspace_id=$1 AND ($2::text IS NULL OR status=$2)
     ORDER BY created_at DESC LIMIT $3 OFFSET $4`, [req.auth!.workspaceId, status, page.limit, page.offset]
  );
  return res.json({ data: result.rows, pagination: page });
});

platformRouter.get('/inbound-messages/:id', async (req, res) => {
  const result = await query<{ id: string; from_email: string | null; to_addresses: string[]; subject: string | null; text_body: string | null; html_body: string | null; attachments: Array<{ filename: string; contentType: string; size: number; scanStatus?: string; objectKey?: string }>; received_at: Date }>(
    'SELECT id,from_email,to_addresses,subject,text_body,html_body,attachments,received_at FROM inbound_messages WHERE id=$1 AND workspace_id=$2', [req.params.id, req.auth!.workspaceId]
  );
  const message = result.rows[0];
  if (!message) throw notFound('Inbound message not found');
  const attachments = await Promise.all((message.attachments ?? []).map(async (attachment) => ({
    filename: attachment.filename, contentType: attachment.contentType, size: attachment.size, scanStatus: attachment.scanStatus ?? 'unknown',
    ...(attachment.objectKey && attachment.scanStatus === 'clean' ? { downloadUrl: await (await import('@aws-sdk/s3-request-presigner')).getSignedUrl(s3, new GetObjectCommand({ Bucket: env.S3_BUCKET, Key: attachment.objectKey }), { expiresIn: 300 }) } : {})
  })));
  return res.json({ data: { ...message, attachments } });
});

platformRouter.get('/emails/:id', async (req, res) => {
  const result = await query('SELECT * FROM email_messages WHERE id=$1 AND workspace_id=$2', [req.params.id, req.auth!.workspaceId]);
  const message = result.rows[0];
  if (!message) throw notFound('Email not found');
  const events = await query('SELECT event_type,recipient,occurred_at,payload FROM email_events WHERE email_message_id=$1 ORDER BY occurred_at', [req.params.id]);
  return res.json({ data: { ...message, events: events.rows } });
});

platformRouter.post('/templates/preview', async (req, res) => {
  const input = parseOrThrow(z.object({ subject: z.string().max(998), html: z.string().max(2_000_000), text: z.string().max(2_000_000).optional(), variables: z.record(z.string(), z.unknown()).default({}) }), req.body);
  const { renderTemplate } = await import('../services/render-email.js');
  const rendered = renderTemplate({ subject: input.subject, html_content: input.html, text_content: input.text ?? null }, input.variables);
  return res.json({ data: rendered });
});

platformRouter.get('/templates', async (req, res) => {
  const result = await query('SELECT id,name,subject,category,current_version,created_at,updated_at FROM email_templates WHERE workspace_id=$1 ORDER BY updated_at DESC', [req.auth!.workspaceId]);
  return res.json({ data: result.rows });
});

platformRouter.post('/templates', async (req, res) => {
  const input = parseOrThrow(z.object({
    name: z.string().trim().min(1).max(120), subject: z.string().max(998), html: z.string().max(2_000_000),
    text: z.string().max(2_000_000).optional(), variables: z.array(z.string().max(100)).default([]), category: z.enum(['transactional','marketing']).default('transactional')
  }), req.body);
  const created = await transaction(async (client) => {
    const template = await client.query<{ id: string }>(
      `INSERT INTO email_templates(workspace_id,name,subject,html_content,text_content,variables,category)
       VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
      [req.auth!.workspaceId, input.name, input.subject, sanitizeEmailHtml(input.html), input.text ?? null, JSON.stringify(input.variables), input.category]
    );
    await client.query('INSERT INTO template_versions(template_id,version,subject,html_content,text_content) VALUES ($1,1,$2,$3,$4)',
      [template.rows[0]!.id, input.subject, sanitizeEmailHtml(input.html), input.text ?? null]);
    return template.rows[0]!.id;
  });
  return res.status(201).json({ data: { id: created, name: input.name, currentVersion: 1 } });
});

platformRouter.get('/templates/:id', async (req, res) => {
  const result = await query('SELECT * FROM email_templates WHERE id=$1 AND workspace_id=$2', [req.params.id, req.auth!.workspaceId]);
  if (!result.rows[0]) throw notFound('Template not found');
  const versions = await query('SELECT version,created_at FROM template_versions WHERE template_id=$1 ORDER BY version DESC', [req.params.id]);
  return res.json({ data: { ...result.rows[0], versions: versions.rows } });
});

platformRouter.put('/templates/:id', async (req, res) => {
  const input = parseOrThrow(z.object({ name: z.string().trim().min(1).max(120), subject: z.string().max(998), html: z.string().max(2_000_000), text: z.string().max(2_000_000).optional(), variables: z.array(z.string().max(100)).default([]), category: z.enum(['transactional','marketing']).default('transactional') }), req.body);
  const updated = await transaction(async (client) => {
    const current = await client.query<{ current_version: number }>('SELECT current_version FROM email_templates WHERE id=$1 AND workspace_id=$2 FOR UPDATE', [req.params.id, req.auth!.workspaceId]);
    if (!current.rows[0]) throw notFound('Template not found');
    const version = current.rows[0].current_version + 1;
    await client.query(
      `UPDATE email_templates SET name=$3,subject=$4,html_content=$5,text_content=$6,variables=$7,category=$8,current_version=$9,updated_at=now()
       WHERE id=$1 AND workspace_id=$2`,
      [req.params.id, req.auth!.workspaceId, input.name, input.subject, sanitizeEmailHtml(input.html), input.text ?? null, JSON.stringify(input.variables), input.category, version]
    );
    await client.query('INSERT INTO template_versions(template_id,version,subject,html_content,text_content) VALUES ($1,$2,$3,$4,$5)',
      [req.params.id, version, input.subject, sanitizeEmailHtml(input.html), input.text ?? null]);
    return version;
  });
  return res.json({ data: { id: req.params.id, currentVersion: updated } });
});

const allowedContentTypes = new Set([
  'application/pdf','image/png','image/jpeg','image/gif','image/webp','text/plain','text/csv',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/zip','application/octet-stream'
]);

platformRouter.post('/files/upload-url', async (req, res) => {
  const input = parseOrThrow(z.object({ filename: z.string().min(1).max(180), contentType: z.string().min(1).max(120), sizeBytes: z.number().int().positive(), purpose: z.enum(['attachment','contact_import','asset']).default('attachment') }), req.body);
  const maxSize = input.purpose === 'contact_import' ? env.MAX_IMPORT_BYTES : env.MAX_ATTACHMENT_BYTES;
  if (input.sizeBytes > maxSize) throw badRequest(`File exceeds the ${maxSize} byte limit for ${input.purpose}`);
  if (!allowedContentTypes.has(input.contentType.toLowerCase())) throw badRequest('File content type is not supported');
  if (input.purpose === 'contact_import' && !['text/csv','text/plain'].includes(input.contentType.toLowerCase())) throw badRequest('Contact import files must be CSV or plain text');
  const id = randomUUID();
  const safeName = input.filename.replace(/[\\/\r\n\0]/g, '_').replace(/\.\./g, '_');
  const key = `workspaces/${req.auth!.workspaceId}/files/${id}/${safeName}`;
  await query(
    'INSERT INTO files(id,workspace_id,original_name,object_key,content_type,purpose,size_bytes) VALUES ($1,$2,$3,$4,$5,$6,$7)',
    [id, req.auth!.workspaceId, safeName, key, input.contentType, input.purpose, input.sizeBytes]
  );
  const upload = await createPresignedPost(s3, {
    Bucket: env.S3_BUCKET, Key: key, Expires: env.UPLOAD_URL_TTL_SECONDS,
    Fields: { 'Content-Type': input.contentType },
    Conditions: [['content-length-range', 1, input.sizeBytes], ['eq', '$Content-Type', input.contentType]]
  });
  return res.status(201).json({ data: { fileId: id, uploadUrl: upload.url, fields: upload.fields, method: 'POST', expiresIn: env.UPLOAD_URL_TTL_SECONDS } });
});

platformRouter.post('/files/:id/complete', async (req, res) => {
  const found = await query<{ object_key: string; size_bytes: string; upload_status: string }>('SELECT object_key,size_bytes,upload_status FROM files WHERE id=$1 AND workspace_id=$2', [req.params.id, req.auth!.workspaceId]);
  const file = found.rows[0];
  if (!file) throw notFound('File not found');
  if (file.upload_status === 'uploaded') return res.json({ data: { fileId: req.params.id, status: 'uploaded' } });
  const head = await s3.send(new HeadObjectCommand({ Bucket: env.S3_BUCKET, Key: file.object_key }));
  if (!head.VersionId) throw badRequest('The S3 bucket must have versioning enabled to safely complete uploads');
  if (Number(head.ContentLength ?? 0) !== Number(file.size_bytes)) throw badRequest('Uploaded file size does not match the declared size');
  await transaction(async (client) => {
    await client.query("UPDATE files SET upload_status='uploaded',scan_status='pending',version_id=$3 WHERE id=$1 AND workspace_id=$2", [req.params.id, req.auth!.workspaceId, head.VersionId]);
    await enqueueWithClient(client, 'file.scan', { fileId: req.params.id });
  });
  return res.status(202).json({ data: { fileId: req.params.id, status: 'scanning' } });
});

platformRouter.get('/files', async (req, res) => {
  const result = await query('SELECT id,original_name,content_type,size_bytes,scan_status,upload_status,created_at FROM files WHERE workspace_id=$1 AND upload_status<>\'deleted\' ORDER BY created_at DESC LIMIT 100', [req.auth!.workspaceId]);
  return res.json({ data: result.rows });
});

platformRouter.post('/contacts', async (req, res) => {
  const input = parseOrThrow(z.object({ email: emailAddress, firstName: z.string().max(120).optional(), lastName: z.string().max(120).optional(), phone: z.string().max(40).optional(), properties: z.record(z.string(), z.unknown()).default({}), marketingStatus: z.enum(['pending','subscribed','unsubscribed']).default('pending'), consentSource: z.string().max(120).optional() }), req.body);
  if (input.marketingStatus === 'subscribed' && !input.consentSource) throw badRequest('consentSource is required when marking a contact subscribed');
  const result = await query<{ id: string }>(
    `INSERT INTO contacts(workspace_id,email,first_name,last_name,phone,properties,marketing_status,source,consent_source,consent_recorded_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,'api',$8,CASE WHEN $7='subscribed' THEN now() ELSE NULL END)
     ON CONFLICT (workspace_id, (lower(email))) DO UPDATE SET first_name=COALESCE(EXCLUDED.first_name,contacts.first_name),last_name=COALESCE(EXCLUDED.last_name,contacts.last_name),
       phone=COALESCE(EXCLUDED.phone,contacts.phone),properties=contacts.properties || EXCLUDED.properties,
       marketing_status=CASE WHEN contacts.marketing_status='unsubscribed' THEN 'unsubscribed' WHEN EXCLUDED.marketing_status='pending' THEN contacts.marketing_status ELSE EXCLUDED.marketing_status END,
       consent_source=CASE WHEN contacts.marketing_status<>'unsubscribed' AND EXCLUDED.marketing_status='subscribed' THEN EXCLUDED.consent_source ELSE contacts.consent_source END,
       consent_recorded_at=CASE WHEN contacts.marketing_status<>'unsubscribed' AND EXCLUDED.marketing_status='subscribed' THEN now() ELSE contacts.consent_recorded_at END,updated_at=now()
     RETURNING id`,
    [req.auth!.workspaceId, input.email.toLowerCase(), input.firstName ?? null, input.lastName ?? null, input.phone ?? null, JSON.stringify(input.properties), input.marketingStatus, input.consentSource ?? null]
  );
  return res.status(201).json({ data: { id: result.rows[0]!.id, email: input.email } });
});

platformRouter.get('/contacts', async (req, res) => {
  const page = parseOrThrow(pagination, req.query);
  const search = typeof req.query.search === 'string' ? `%${req.query.search.slice(0, 100)}%` : null;
  const result = await query(
    `SELECT id,email,first_name,last_name,phone,properties,marketing_status,source,created_at
     FROM contacts WHERE workspace_id=$1 AND ($2::text IS NULL OR email ILIKE $2 OR first_name ILIKE $2 OR last_name ILIKE $2)
     ORDER BY created_at DESC LIMIT $3 OFFSET $4`, [req.auth!.workspaceId, search, page.limit, page.offset]
  );
  return res.json({ data: result.rows, pagination: page });
});

platformRouter.patch('/contacts/:id', async (req, res) => {
  const input = parseOrThrow(z.object({ firstName: z.string().max(120).nullable().optional(), lastName: z.string().max(120).nullable().optional(), phone: z.string().max(40).nullable().optional(), properties: z.record(z.string(), z.unknown()).optional(), marketingStatus: z.enum(['pending','subscribed','unsubscribed']).optional(), consentSource: z.string().max(120).optional() }), req.body);
  if (input.marketingStatus === 'subscribed' && !input.consentSource) throw badRequest('consentSource is required to subscribe a contact');
  const result = await query(
    `UPDATE contacts SET first_name=COALESCE($3,first_name),last_name=COALESCE($4,last_name),phone=COALESCE($5,phone),
       properties=properties || $6::jsonb,
       marketing_status=CASE WHEN marketing_status='unsubscribed' AND $7='subscribed' THEN 'unsubscribed' ELSE COALESCE($7,marketing_status) END,
       consent_source=COALESCE($8,consent_source),consent_recorded_at=CASE WHEN $7='subscribed' THEN now() ELSE consent_recorded_at END,updated_at=now()
     WHERE id=$1 AND workspace_id=$2 RETURNING id,email,marketing_status`,
    [req.params.id, req.auth!.workspaceId, input.firstName ?? null, input.lastName ?? null, input.phone ?? null, JSON.stringify(input.properties ?? {}), input.marketingStatus ?? null, input.consentSource ?? null]
  );
  if (!result.rowCount) throw notFound('Contact not found');
  return res.json({ data: result.rows[0] });
});

platformRouter.delete('/contacts/:id', async (req, res) => {
  const result = await query('DELETE FROM contacts WHERE id=$1 AND workspace_id=$2', [req.params.id, req.auth!.workspaceId]);
  if (!result.rowCount) throw notFound('Contact not found');
  return res.status(204).send();
});

platformRouter.get('/suppressions', async (req, res) => {
  const result = await query('SELECT id,email,reason,source,created_at FROM suppressions WHERE workspace_id=$1 ORDER BY created_at DESC LIMIT 500', [req.auth!.workspaceId]);
  return res.json({ data: result.rows });
});

platformRouter.post('/suppressions', async (req, res) => {
  const input = parseOrThrow(z.object({ email: emailAddress, reason: z.literal('manual').default('manual') }), req.body);
  const result = await query<{ id: string }>(
    `INSERT INTO suppressions(workspace_id,email,reason,source) VALUES ($1,$2,'manual','workspace_api')
     ON CONFLICT (workspace_id,email,reason) DO NOTHING RETURNING id`, [req.auth!.workspaceId, input.email.toLowerCase()]
  );
  await query("UPDATE contacts SET marketing_status='unsubscribed',updated_at=now() WHERE workspace_id=$1 AND lower(email)=lower($2)", [req.auth!.workspaceId, input.email]);
  return res.status(201).json({ data: { id: result.rows[0]?.id ?? null, email: input.email, reason: 'manual' } });
});

platformRouter.post('/contact-lists', async (req, res) => {
  const input = parseOrThrow(z.object({ name: z.string().trim().min(1).max(120), description: z.string().max(500).optional() }), req.body);
  const result = await query<{ id: string }>('INSERT INTO contact_lists(workspace_id,name,description) VALUES ($1,$2,$3) RETURNING id', [req.auth!.workspaceId, input.name, input.description ?? null]);
  return res.status(201).json({ data: { id: result.rows[0]!.id, ...input } });
});

platformRouter.get('/contact-lists', async (req, res) => {
  const result = await query(
    `SELECT l.id,l.name,l.description,l.created_at,count(c.id)::int AS contact_count
     FROM contact_lists l LEFT JOIN contact_list_members lm ON lm.list_id=l.id LEFT JOIN contacts c ON c.id=lm.contact_id
     WHERE l.workspace_id=$1 GROUP BY l.id ORDER BY l.created_at DESC`, [req.auth!.workspaceId]
  );
  return res.json({ data: result.rows });
});

platformRouter.post('/contact-lists/:id/contacts', async (req, res) => {
  const input = parseOrThrow(z.object({ contactId: z.string().uuid() }), req.body);
  const result = await query(
    `INSERT INTO contact_list_members(workspace_id,list_id,contact_id)
     SELECT $1,l.id,c.id FROM contact_lists l JOIN contacts c ON c.id=$2 AND c.workspace_id=$1
     WHERE l.id=$3 AND l.workspace_id=$1 ON CONFLICT (list_id,contact_id) DO UPDATE SET created_at=contact_list_members.created_at`, [req.auth!.workspaceId, input.contactId, req.params.id]
  );
  if (!result.rowCount) throw notFound('Contact or list not found in this workspace');
  return res.status(204).send();
});

platformRouter.post('/contacts/imports', async (req, res) => {
  const input = parseOrThrow(z.object({ fileId: z.string().uuid(), listId: z.string().uuid().optional(), consentConfirmed: z.literal(true) }), req.body);
  const file = await query<{ scan_status: string; upload_status: string; purpose: string }>('SELECT scan_status,upload_status,purpose FROM files WHERE id=$1 AND workspace_id=$2', [input.fileId, req.auth!.workspaceId]);
  if (!file.rows[0]) throw notFound('Import file not found');
  if (file.rows[0].purpose !== 'contact_import') throw badRequest('File must be uploaded with purpose=contact_import');
  if (file.rows[0].upload_status !== 'uploaded' || file.rows[0].scan_status !== 'clean') throw badRequest('Wait for the file upload and malware scan to complete');
  if (input.listId) {
    const list = await query('SELECT id FROM contact_lists WHERE id=$1 AND workspace_id=$2', [input.listId, req.auth!.workspaceId]);
    if (!list.rowCount) throw notFound('Contact list not found');
  }
  const jobId = await transaction(async (client) => {
    const job = await client.query<{ id: string }>(
      `INSERT INTO contact_imports(workspace_id,file_id,list_id,consent_confirmed) VALUES ($1,$2,$3,$4) RETURNING id`,
      [req.auth!.workspaceId, input.fileId, input.listId ?? null, input.consentConfirmed]
    );
    await enqueueWithClient(client, 'contacts.import', { importId: job.rows[0]!.id });
    return job.rows[0]!.id;
  });
  return res.status(202).json({ data: { id: jobId, status: 'queued' } });
});

platformRouter.get('/contacts/imports/:id', async (req, res) => {
  const result = await query('SELECT * FROM contact_imports WHERE id=$1 AND workspace_id=$2', [req.params.id, req.auth!.workspaceId]);
  if (!result.rows[0]) throw notFound('Import job not found');
  return res.json({ data: result.rows[0] });
});

platformRouter.get('/usage', async (req, res) => {
  const summary = await query(
    `SELECT event_type,COALESCE(sum(quantity),0)::bigint AS quantity FROM usage_ledger
     WHERE workspace_id=$1 AND period_start>=date_trunc('month',CURRENT_DATE)::date GROUP BY event_type`, [req.auth!.workspaceId]
  );
  const contacts = await query<{ total: string }>('SELECT count(*)::text AS total FROM contacts WHERE workspace_id=$1', [req.auth!.workspaceId]);
  return res.json({ data: { periodStart: new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString().slice(0, 10), usage: summary.rows, totalContacts: Number(contacts.rows[0]?.total ?? 0) } });
});

platformRouter.post('/inbound-domains', async (req, res) => {
  const input = parseOrThrow(z.object({ domain: safeDomain }), req.body);
  const identity = await query('SELECT id FROM domains WHERE workspace_id=$1 AND domain=$2 AND verified_for_sending=true', [req.auth!.workspaceId, input.domain]);
  if (!identity.rowCount && env.MAIL_PROVIDER !== 'console') throw badRequest('Verify this domain in the sending Domains section before enabling inbound email');
  const result = await query<{ id: string }>(
    'INSERT INTO inbound_domains(workspace_id,domain) VALUES ($1,$2) ON CONFLICT (workspace_id,domain) DO UPDATE SET domain=EXCLUDED.domain RETURNING id',
    [req.auth!.workspaceId, input.domain]
  );
  return res.status(201).json({ data: { id: result.rows[0]!.id, domain: input.domain, status: 'pending', mxRecord: `inbound-smtp.${env.AWS_REGION}.amazonaws.com` } });
});

platformRouter.post('/inbound-domains/:id/verify-mx', async (req, res) => {
  const found = await query<{ id: string; domain: string }>('SELECT id,domain FROM inbound_domains WHERE id=$1 AND workspace_id=$2', [req.params.id, req.auth!.workspaceId]);
  const inbound = found.rows[0];
  if (!inbound) throw notFound('Inbound domain not found');
  let records: Array<{ exchange: string; priority: number }> = [];
  try { records = await resolveMx(inbound.domain); } catch { records = []; }
  const expected = `inbound-smtp.${env.AWS_REGION}.amazonaws.com`.toLowerCase();
  const matched = records.some((record) => record.exchange.replace(/\.$/, '').toLowerCase() === expected);
  if (matched) await query("UPDATE inbound_domains SET status='mx_verified' WHERE id=$1", [inbound.id]);
  return res.json({ data: { domain: inbound.domain, status: matched ? 'mx_verified' : 'pending', expectedMx: expected, observedMx: records } });
});

platformRouter.post('/inbound-domains/:id/activate', requireRole('owner','admin'), async (req, res) => {
  const found = await query<{ id: string; domain: string; status: string }>('SELECT id,domain,status FROM inbound_domains WHERE id=$1 AND workspace_id=$2', [req.params.id, req.auth!.workspaceId]);
  const inbound = found.rows[0];
  if (!inbound) throw notFound('Inbound domain not found');
  if (inbound.status !== 'mx_verified') throw badRequest('Verify the SES MX record before activating inbound routing');
  await query("UPDATE inbound_domains SET status='active' WHERE id=$1", [inbound.id]);
  return res.json({ data: { id: inbound.id, domain: inbound.domain, status: 'active' }, note: 'The SES receipt-rule set and S3-to-SQS notification path must already be configured for this region.' });
});

platformRouter.get('/inbound-domains', async (req, res) => {
  const result = await query('SELECT * FROM inbound_domains WHERE workspace_id=$1 ORDER BY created_at DESC', [req.auth!.workspaceId]);
  return res.json({ data: result.rows });
});

platformRouter.get('/inbound-messages', async (req, res) => {
  const page = parseOrThrow(pagination, req.query);
  const result = await query(
    'SELECT id,from_email,to_addresses,subject,received_at FROM inbound_messages WHERE workspace_id=$1 ORDER BY received_at DESC LIMIT $2 OFFSET $3',
    [req.auth!.workspaceId, page.limit, page.offset]
  );
  return res.json({ data: result.rows, pagination: page });
});
