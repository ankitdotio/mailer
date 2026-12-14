import { S3Client } from '@aws-sdk/client-s3';
import { SESv2Client } from '@aws-sdk/client-sesv2';
import { SQSClient } from '@aws-sdk/client-sqs';
import { env } from '../config/env.js';

const credentials = env.AWS_ACCESS_KEY_ID && env.AWS_SECRET_ACCESS_KEY
  ? { accessKeyId: env.AWS_ACCESS_KEY_ID, secretAccessKey: env.AWS_SECRET_ACCESS_KEY }
  : undefined;

const common = {
  region: env.AWS_REGION,
  ...(credentials ? { credentials } : {}),
  ...(env.AWS_ENDPOINT_URL ? { endpoint: env.AWS_ENDPOINT_URL } : {})
};

export const s3 = new S3Client({
  ...common,
  forcePathStyle: env.AWS_S3_FORCE_PATH_STYLE || Boolean(env.AWS_ENDPOINT_URL)
});
export const ses = new SESv2Client(common);
export const sqs = new SQSClient(common);
