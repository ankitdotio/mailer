import type { NextFunction, Request, Response } from 'express';
import Redis from 'ioredis';
import { env } from '../config/env.js';
import { logger } from '../lib/logger.js';

export const redis = new Redis(env.REDIS_URL, { maxRetriesPerRequest: 1, lazyConnect: false });
redis.on('error', (error) => logger.error({ error }, 'Redis connection error'));

export function rateLimit(options: { windowSeconds: number; max: number; keyPrefix: string }) {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      const identity = req.auth?.workspaceId ?? req.ip ?? 'unknown';
      const key = `${options.keyPrefix}:${identity}`;
      const result = await redis.eval(
        `local count = redis.call('INCR', KEYS[1])
         if count == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end
         local ttl = redis.call('TTL', KEYS[1])
         return { count, ttl }`,
        1, key, String(options.windowSeconds)
      ) as [number, number];
      const current = Number(result[0]);
      const ttl = Number(result[1]);
      res.setHeader('RateLimit-Limit', options.max);
      res.setHeader('RateLimit-Remaining', Math.max(0, options.max - current));
      res.setHeader('RateLimit-Reset', Math.max(0, ttl));
      if (current > options.max) return res.status(429).json({ error: { code: 'RATE_LIMITED', message: 'Too many requests' } });
      return next();
    } catch (error) {
      logger.error({ error }, 'Rate limiter unavailable');
      if (env.isProduction) return res.status(503).json({ error: { code: 'RATE_LIMIT_UNAVAILABLE', message: 'Temporarily unavailable' } });
      return next();
    }
  };
}
