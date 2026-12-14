import 'dotenv/config';
import { z } from 'zod';

const bool = z.string().optional().transform((v) => v === 'true');
const optionalUrl = z.string().url().optional();

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  LOG_LEVEL: z.string().default('info'),
  DATABASE_URL: z.string().min(1),
  REDIS_URL: z.string().default('redis://localhost:6379'),
  MAIL_PROVIDER: z.enum(['console', 'ses']).default('console'),
  AWS_REGION: z.string().default('ap-south-1'),
  AWS_ACCESS_KEY_ID: z.string().optional(),
  AWS_SECRET_ACCESS_KEY: z.string().optional(),
  AWS_ENDPOINT_URL: optionalUrl,
  AWS_S3_FORCE_PATH_STYLE: bool,
  S3_BUCKET: z.string().default('email-platform'),
  SES_CONFIGURATION_SET: z.string().default(''),
  SES_SYSTEM_FROM_EMAIL: z.string().email().default('notifications@example.com'),
  SQS_SEND_QUEUE_URL: z.string().min(1),
  SQS_IMPORT_QUEUE_URL: z.string().min(1),
  SQS_EVENT_QUEUE_URL: z.string().min(1),
  SQS_WEBHOOK_QUEUE_URL: z.string().min(1),
  SQS_FILE_SCAN_QUEUE_URL: z.string().min(1),
  SQS_CAMPAIGN_QUEUE_URL: z.string().min(1),
  SQS_INBOUND_QUEUE_URL: z.string().min(1),
  JWT_SECRET: z.string().min(32),
  API_KEY_PEPPER: z.string().min(24),
  REFRESH_TOKEN_PEPPER: z.string().min(24),
  WEBHOOK_ENCRYPTION_KEY: z.string().refine((value) => Buffer.from(value, 'base64').length === 32, 'Must be a base64-encoded 32-byte key'),
  PUBLIC_API_URL: z.string().url(),
  PUBLIC_APP_URL: z.string().url(),
  CORS_ORIGINS: z.string().default('http://localhost:3000'),
  COOKIE_SECURE: bool,
  COOKIE_DOMAIN: z.string().optional(),
  ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().int().positive().default(900),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().positive().default(30),
  EMAIL_VERIFICATION_TTL_MINUTES: z.coerce.number().int().positive().default(15),
  MAX_ATTACHMENT_BYTES: z.coerce.number().int().positive().default(25 * 1024 * 1024),
  MAX_MESSAGE_BYTES: z.coerce.number().int().positive().default(35 * 1024 * 1024),
  MAX_IMPORT_BYTES: z.coerce.number().int().positive().default(50 * 1024 * 1024),
  UPLOAD_URL_TTL_SECONDS: z.coerce.number().int().positive().default(600),
  WORKER_CONCURRENCY: z.coerce.number().int().positive().default(5),
  SQS_WAIT_TIME_SECONDS: z.coerce.number().int().min(0).max(20).default(20),
  CLAMAV_HOST: z.string().default('localhost'),
  CLAMAV_PORT: z.coerce.number().int().positive().default(3310),
  CLAMAV_TIMEOUT_MS: z.coerce.number().int().positive().default(30000)
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  console.error('Invalid environment configuration:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = {
  ...parsed.data,
  corsOrigins: parsed.data.CORS_ORIGINS.split(',').map((origin) => origin.trim()).filter(Boolean),
  isProduction: parsed.data.NODE_ENV === 'production'
};
