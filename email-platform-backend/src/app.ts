import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import compression from 'compression';
import cookieParser from 'cookie-parser';
import pinoHttp from 'pino-http';
import { randomUUID } from 'node:crypto';
import { env } from './config/env.js';
import { logger } from './lib/logger.js';
import { authRouter } from './routes/auth.js';
import { platformRouter } from './routes/platform.js';
import { campaignsRouter } from './routes/campaigns.js';
import { webhooksRouter } from './routes/webhooks.js';
import { errorHandler, notFoundHandler } from './middleware/errors.js';
import { query } from './db/pool.js';
import { redis } from './middleware/rate-limit.js';

export const app = express();
app.disable('x-powered-by');
app.set('trust proxy', env.isProduction ? 1 : false);
app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
app.use(cors({
  origin(origin, callback) {
    if (!origin || env.corsOrigins.includes(origin)) return callback(null, true);
    return callback(new Error('Origin not allowed by CORS'));
  },
  credentials: true,
  methods: ['GET','POST','PUT','PATCH','DELETE','OPTIONS'],
  allowedHeaders: ['Content-Type','Authorization','Idempotency-Key','X-Request-Id']
}));
app.use(compression());
app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: false, limit: '100kb' }));
app.use(cookieParser());
app.use((req, res, next) => {
  const requestId = req.header('x-request-id')?.slice(0, 100) || randomUUID();
  res.setHeader('x-request-id', requestId);
  next();
});
app.use(pinoHttp({ logger, redact: ['req.headers.authorization','req.headers.cookie'], customProps: (req) => ({ requestId: req.headers['x-request-id'] }) }));

app.get('/health/live', (_req, res) => res.json({ status: 'ok' }));
app.get('/health/ready', async (_req, res) => {
  try {
    await query('SELECT 1');
    await redis.ping();
    return res.json({ status: 'ready' });
  } catch {
    return res.status(503).json({ status: 'not_ready' });
  }
});

app.get('/openapi.yaml', (_req, res) => res.sendFile(new URL('../docs/openapi.yaml', import.meta.url).pathname));
app.use('/v1/auth', authRouter);
app.use('/v1/campaigns', campaignsRouter);
app.use('/v1/webhooks', webhooksRouter);
app.use('/v1', platformRouter);

app.use(notFoundHandler);
app.use(errorHandler);
