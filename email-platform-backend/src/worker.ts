import { DeleteMessageCommand, ReceiveMessageCommand } from '@aws-sdk/client-sqs';
import { env } from './config/env.js';
import { pool } from './db/pool.js';
import { logger } from './lib/logger.js';
import { sqs } from './services/aws.js';
import { drainOutbox, queueUrls, type QueueJob } from './services/queue.js';
import { dispatchJob, scheduleDueCampaigns } from './workers/processors.js';

const shutdown = new AbortController();

function decodeQueueBody(body: string): QueueJob[] {
  let payload = JSON.parse(body) as Record<string, unknown>;
  if (payload.Type === 'Notification' && typeof payload.Message === 'string') payload = JSON.parse(payload.Message) as Record<string, unknown>;
  if (Array.isArray(payload.Records)) {
    return payload.Records.flatMap((recordValue) => {
      const record = recordValue as Record<string, unknown>;
      const s3Record = record.s3 as Record<string, unknown> | undefined;
      const bucket = s3Record?.bucket as Record<string, unknown> | undefined;
      const object = s3Record?.object as Record<string, unknown> | undefined;
      const bucketName = typeof bucket?.name === 'string' ? bucket.name : undefined;
      const key = typeof object?.key === 'string' ? decodeURIComponent(object.key.replace(/\+/g, ' ')) : undefined;
      return bucketName && key ? [{ type: 'inbound.process' as const, data: { bucket: bucketName, key }, createdAt: new Date().toISOString() }] : [];
    });
  }
  if (payload.source === 'aws.ses' || payload['detail-type'] || payload.detail) {
    return [{ type: 'ses.event', data: payload, createdAt: new Date().toISOString() }];
  }
  if (typeof payload.type === 'string' && payload.data && typeof payload.data === 'object') return [payload as unknown as QueueJob];
  throw new Error('Unsupported queue message format');
}

async function poll(queueUrl: string) {
  while (!shutdown.signal.aborted) {
    try {
      const response = await sqs.send(new ReceiveMessageCommand({
        QueueUrl: queueUrl,
        MaxNumberOfMessages: Math.min(10, Math.max(1, env.WORKER_CONCURRENCY)),
        WaitTimeSeconds: env.SQS_WAIT_TIME_SECONDS,
        VisibilityTimeout: 300,
        AttributeNames: ['ApproximateReceiveCount']
      }), { abortSignal: shutdown.signal });
      const messages = response.Messages ?? [];
      await Promise.all(messages.map(async (message) => {
        if (!message.ReceiptHandle || !message.Body) return;
        try {
          const jobs = decodeQueueBody(message.Body);
          for (const job of jobs) await dispatchJob(job);
          await sqs.send(new DeleteMessageCommand({ QueueUrl: queueUrl, ReceiptHandle: message.ReceiptHandle }));
        } catch (error) {
          logger.error({ error, messageId: message.MessageId, queueUrl }, 'Worker job failed; SQS will retry or redrive it');
        }
      }));
    } catch (error) {
      if (shutdown.signal.aborted) break;
      logger.error({ error, queueUrl }, 'SQS polling failed');
      await new Promise((resolve) => setTimeout(resolve, 2_000));
    }
  }
}

async function main() {
  logger.info({ queues: Object.keys(queueUrls), concurrency: env.WORKER_CONCURRENCY }, 'Email platform workers starting');
  const scheduler = setInterval(() => {
    void scheduleDueCampaigns().catch((error) => logger.error({ error }, 'Campaign scheduler failed'));
  }, 30_000);
  void scheduleDueCampaigns().catch((error) => logger.error({ error }, 'Initial campaign scheduler failed'));
  const outboxDrainer = setInterval(() => {
    void drainOutbox().catch((error) => logger.error({ error }, 'Outbox drainer failed'));
  }, 1_000);
  void drainOutbox().catch((error) => logger.error({ error }, 'Initial outbox drain failed'));
  const queueList = Object.values(queueUrls);
  await Promise.all(queueList.map((url) => poll(url)));
  clearInterval(scheduler);
  clearInterval(outboxDrainer);
}

function stop(signal: string) {
  logger.info({ signal }, 'Worker shutting down');
  shutdown.abort();
}
process.on('SIGINT', () => stop('SIGINT'));
process.on('SIGTERM', () => stop('SIGTERM'));

main().catch((error) => {
  logger.fatal({ error }, 'Worker process failed');
  process.exitCode = 1;
}).finally(async () => {
  await pool.end();
});
