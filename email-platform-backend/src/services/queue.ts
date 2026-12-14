import { SendMessageCommand } from '@aws-sdk/client-sqs';
import type { PoolClient } from 'pg';
import { sqs } from './aws.js';
import { env } from '../config/env.js';
import { query, transaction } from '../db/pool.js';
import { logger } from '../lib/logger.js';

export type JobType = 'email.send' | 'contacts.import' | 'ses.event' | 'webhook.deliver' | 'file.scan' | 'campaign.send' | 'inbound.process';
export type QueueJob = { type: JobType; data: Record<string, unknown>; createdAt: string };

export const queueUrls: Record<JobType, string> = {
  'email.send': env.SQS_SEND_QUEUE_URL,
  'contacts.import': env.SQS_IMPORT_QUEUE_URL,
  'ses.event': env.SQS_EVENT_QUEUE_URL,
  'webhook.deliver': env.SQS_WEBHOOK_QUEUE_URL,
  'file.scan': env.SQS_FILE_SCAN_QUEUE_URL,
  'campaign.send': env.SQS_CAMPAIGN_QUEUE_URL,
  'inbound.process': env.SQS_INBOUND_QUEUE_URL
};

export async function enqueueWithClient(client: PoolClient, type: JobType, data: Record<string, unknown>) {
  const job: QueueJob = { type, data, createdAt: new Date().toISOString() };
  const result = await client.query<{ id: string }>('INSERT INTO job_outbox(job_type,payload) VALUES ($1,$2) RETURNING id', [type, JSON.stringify(job)]);
  return result.rows[0]!.id;
}

export async function enqueue(type: JobType, data: Record<string, unknown>) {
  const job: QueueJob = { type, data, createdAt: new Date().toISOString() };
  const result = await query<{ id: string }>('INSERT INTO job_outbox(job_type,payload) VALUES ($1,$2) RETURNING id', [type, JSON.stringify(job)]);
  return result.rows[0]!.id;
}

export async function drainOutbox(batchSize = 50) {
  return transaction(async (client) => {
    const pending = await client.query<{ id: string; job_type: JobType; payload: QueueJob; attempts: number }>(
      `SELECT id,job_type,payload,attempts FROM job_outbox
       WHERE published_at IS NULL AND available_at<=now()
       ORDER BY created_at LIMIT $1 FOR UPDATE SKIP LOCKED`, [batchSize]
    );
    let published = 0;
    for (const row of pending.rows) {
      try {
        const queueUrl = queueUrls[row.job_type];
        if (!queueUrl) throw new Error(`Unknown outbox job type ${row.job_type}`);
        await sqs.send(new SendMessageCommand({ QueueUrl: queueUrl, MessageBody: JSON.stringify(row.payload) }));
        await client.query('UPDATE job_outbox SET published_at=now(),attempts=attempts+1,last_error=NULL WHERE id=$1', [row.id]);
        published++;
      } catch (error) {
        const attempts = row.attempts + 1;
        const delaySeconds = Math.min(300, Math.pow(2, Math.min(attempts, 8)));
        await client.query(
          `UPDATE job_outbox SET attempts=$2,available_at=now()+($3 || ' seconds')::interval,last_error=$4 WHERE id=$1`,
          [row.id, attempts, String(delaySeconds), error instanceof Error ? error.message.slice(0, 1000) : 'Unknown SQS error']
        );
        logger.error({ outboxId: row.id, attempts, error }, 'Failed to publish outbox job');
      }
    }
    return { inspected: pending.rowCount, published };
  });
}
