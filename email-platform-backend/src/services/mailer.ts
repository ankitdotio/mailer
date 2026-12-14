import { SendEmailCommand } from '@aws-sdk/client-sesv2';
import { GetObjectCommand } from '@aws-sdk/client-s3';
import { env } from '../config/env.js';
import { query } from '../db/pool.js';
import { badRequest, notFound } from '../lib/errors.js';
import { logger } from '../lib/logger.js';
import { createUnsubscribeToken } from '../lib/tokens.js';
import { s3, ses } from './aws.js';
import { renderTemplate } from './render-email.js';

export type SendMessageInput = {
  id: string;
  workspace_id: string;
  template_id: string | null;
  from_email: string;
  to_addresses: string[];
  cc_addresses: string[];
  bcc_addresses: string[];
  reply_to_addresses: string[];
  subject: string;
  html_content: string | null;
  text_content: string | null;
  template_variables: Record<string, unknown>;
  attachment_file_ids: string[];
  category: 'transactional' | 'marketing';
};

async function getFileAttachment(workspaceId: string, fileId: string) {
  const found = await query<{
    original_name: string; object_key: string; version_id: string | null; content_type: string; size_bytes: string; scan_status: string; upload_status: string; purpose: string
  }>(
    `SELECT original_name, object_key, version_id, content_type, size_bytes, scan_status, upload_status, purpose
     FROM files WHERE id=$1 AND workspace_id=$2`, [fileId, workspaceId]
  );
  const file = found.rows[0];
  if (!file) throw notFound(`Attachment ${fileId} not found`);
  if (file.purpose === 'contact_import') throw badRequest('A contact import file cannot be attached to an email');
  if (file.upload_status !== 'uploaded' || file.scan_status !== 'clean') throw badRequest(`Attachment ${file.original_name} is not ready or did not pass malware scanning`);
  if (!file.version_id) throw badRequest(`Attachment ${file.original_name} has no pinned S3 object version`);
  const result = await s3.send(new GetObjectCommand({ Bucket: env.S3_BUCKET, Key: file.object_key, VersionId: file.version_id }));
  if (!result.Body) throw new Error(`S3 returned an empty object for ${fileId}`);
  const raw = Buffer.from(await result.Body.transformToByteArray());
  return {
    FileName: file.original_name,
    ContentType: file.content_type,
    ContentDisposition: 'ATTACHMENT' as const,
    ContentTransferEncoding: 'BASE64' as const,
    RawContent: raw,
    rawSize: Number(file.size_bytes)
  };
}

export async function sendStoredEmail(messageId: string) {
  const result = await query<SendMessageInput>(
    `SELECT id, workspace_id, template_id, from_email, to_addresses, cc_addresses, bcc_addresses,
            reply_to_addresses, subject, html_content, text_content, template_variables,
            attachment_file_ids, category
     FROM email_messages WHERE id=$1`, [messageId]
  );
  const message = result.rows[0];
  if (!message) throw notFound('Email message was not found');

  const current = await query<{ status: string; ses_message_id: string | null }>('SELECT status, ses_message_id FROM email_messages WHERE id=$1', [messageId]);
  if (!current.rows[0] || ['sent','delivered','opened','clicked','bounced','complained','failed'].includes(current.rows[0].status)) return;

  const fromDomain = message.from_email.split('@')[1]?.toLowerCase();
  if (!fromDomain) throw badRequest('Invalid sender address');
  const identity = await query<{ verified_for_sending: boolean }>(
    `SELECT verified_for_sending FROM domains WHERE workspace_id=$1 AND ($2=domain OR $2 LIKE '%.' || domain) ORDER BY length(domain) DESC LIMIT 1`, [message.workspace_id, fromDomain]
  );
  if (!identity.rows[0]?.verified_for_sending && env.MAIL_PROVIDER !== 'console') {
    throw badRequest(`Sending domain ${fromDomain} is not verified for this workspace`);
  }

  const allRecipients = [...message.to_addresses, ...message.cc_addresses, ...message.bcc_addresses].map((email) => email.toLowerCase());
  const globalBlocked = await query<{ email: string }>(
    `SELECT email FROM global_suppressions WHERE lower(email)=ANY($1::text[]) AND reason IN ('hard_bounce','complaint','abuse')`, [allRecipients]
  );
  if (globalBlocked.rowCount) throw badRequest('Email contains a platform-suppressed recipient', { suppressed: globalBlocked.rows.map((row) => row.email) });

  if (message.category === 'marketing') {
    const contacts = await query<{ email: string; marketing_status: string }>(
      `SELECT email,marketing_status FROM contacts WHERE workspace_id=$1 AND lower(email)=ANY($2::text[])`, [message.workspace_id, allRecipients]
    );
    const eligible = new Set(contacts.rows.filter((contact) => contact.marketing_status === 'subscribed').map((contact) => contact.email.toLowerCase()));
    const notEligible = allRecipients.filter((email) => !eligible.has(email));
    if (notEligible.length) throw badRequest('Marketing messages can only be sent to contacts with an active subscription and recorded consent', { ineligible: notEligible });
    const suppression = await query<{ email: string }>(
      `SELECT email FROM suppressions WHERE workspace_id=$1 AND lower(email)=ANY($2::text[])`, [message.workspace_id, allRecipients]
    );
    if (suppression.rowCount) throw badRequest('Marketing email contains one or more suppressed recipients', { suppressed: suppression.rows.map((row) => row.email) });
  }

  let subject = message.subject;
  let html = message.html_content ?? '';
  let text = message.text_content ?? '';
  const variables = { ...message.template_variables };
  const primaryRecipient = message.to_addresses[0];
  if (message.category === 'marketing' && primaryRecipient) {
    const unsubscribeToken = createUnsubscribeToken(message.workspace_id, primaryRecipient);
    variables.unsubscribe_url = `${env.PUBLIC_API_URL}/v1/unsubscribe?token=${encodeURIComponent(unsubscribeToken)}`;
  }

  if (message.template_id) {
    const templateResult = await query<{ subject: string; html_content: string; text_content: string | null }>(
      'SELECT subject, html_content, text_content FROM email_templates WHERE id=$1 AND workspace_id=$2', [message.template_id, message.workspace_id]
    );
    const template = templateResult.rows[0];
    if (!template) throw notFound('Email template not found');
    const rendered = renderTemplate({ ...template, subject: message.subject.trim() ? message.subject : template.subject }, variables);
    subject = rendered.subject;
    html = rendered.html;
    text = rendered.text;
  }

  const attachments = [];
  let estimatedBytes = Buffer.byteLength(subject + html + text, 'utf8') + 12_000;
  for (const fileId of message.attachment_file_ids) {
    const attachment = await getFileAttachment(message.workspace_id, fileId);
    estimatedBytes += Math.ceil(attachment.rawSize * 4 / 3) + 2_000;
    const { rawSize: _rawSize, ...sesAttachment } = attachment;
    attachments.push(sesAttachment);
  }
  if (estimatedBytes > env.MAX_MESSAGE_BYTES) throw badRequest(`Encoded email size exceeds the configured ${env.MAX_MESSAGE_BYTES} byte limit`);

  const emailTags = [
    { Name: 'app_message_id', Value: message.id },
    { Name: 'workspace_id', Value: message.workspace_id },
    { Name: 'category', Value: message.category }
  ];
  const unsubscribeHeaders = message.category === 'marketing' && variables.unsubscribe_url
    ? [
        { Name: 'List-Unsubscribe', Value: `<${String(variables.unsubscribe_url)}>` },
        { Name: 'List-Unsubscribe-Post', Value: 'List-Unsubscribe=One-Click' }
      ]
    : [];

  let providerMessageId: string;
  if (env.MAIL_PROVIDER === 'console') {
    providerMessageId = `mock_${message.id}`;
    logger.info({ messageId, from: message.from_email, to: message.to_addresses, subject, attachmentCount: attachments.length }, 'Mock email accepted (not delivered)');
  } else {
    const response = await ses.send(new SendEmailCommand({
      FromEmailAddress: message.from_email,
      Destination: {
        ToAddresses: message.to_addresses,
        ...(message.cc_addresses.length ? { CcAddresses: message.cc_addresses } : {}),
        ...(message.bcc_addresses.length ? { BccAddresses: message.bcc_addresses } : {})
      },
      ...(message.reply_to_addresses.length ? { ReplyToAddresses: message.reply_to_addresses } : {}),
      ...(env.SES_CONFIGURATION_SET ? { ConfigurationSetName: env.SES_CONFIGURATION_SET } : {}),
      EmailTags: emailTags,
      Content: {
        Simple: {
          Subject: { Data: subject, Charset: 'UTF-8' },
          Body: {
            ...(html ? { Html: { Data: html, Charset: 'UTF-8' } } : {}),
            ...(text ? { Text: { Data: text, Charset: 'UTF-8' } } : {})
          },
          ...(attachments.length ? { Attachments: attachments } : {}),
          ...(unsubscribeHeaders.length ? { Headers: unsubscribeHeaders } : {})
        }
      }
    }));
    if (!response.MessageId) throw new Error('SES did not return a MessageId');
    providerMessageId = response.MessageId;
  }

  await query(
    `UPDATE email_messages SET status='sent', ses_message_id=$2, sent_at=now(), updated_at=now(), subject=$3 WHERE id=$1`,
    [message.id, providerMessageId, subject]
  );
  await query(
    `INSERT INTO usage_ledger(workspace_id,event_type,quantity,resource_id,idempotency_key)
     VALUES ($1,'email_recipient_sent',$2,$3,$4) ON CONFLICT (workspace_id,idempotency_key) DO NOTHING`,
    [message.workspace_id, message.to_addresses.length + message.cc_addresses.length + message.bcc_addresses.length, message.id, `send:${message.id}`]
  );

  if (env.MAIL_PROVIDER === 'console') {
    const simulated = {
      version: '0', id: `mock-event-${message.id}`, source: 'aws.ses', 'detail-type': 'Email Delivered',
      time: new Date().toISOString(), detail: {
        eventType: 'DELIVERY', mail: { messageId: providerMessageId, tags: { app_message_id: [message.id], workspace_id: [message.workspace_id] } },
        delivery: { recipients: message.to_addresses, timestamp: new Date().toISOString() }
      }
    };
    const { enqueue } = await import('./queue.js');
    await enqueue('ses.event', simulated);
  }

  return { providerMessageId };
}
