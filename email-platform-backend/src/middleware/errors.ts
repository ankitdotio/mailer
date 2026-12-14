import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../lib/errors.js';
import { logger } from '../lib/logger.js';

export function notFoundHandler(req: Request, res: Response) {
  res.status(404).json({ error: { code: 'NOT_FOUND', message: `Route ${req.method} ${req.path} was not found` } });
}

export function errorHandler(error: unknown, req: Request, res: Response, _next: NextFunction) {
  const candidate = error as { statusCode?: number; code?: string; details?: unknown; message?: string };
  const status = error instanceof AppError ? error.statusCode : candidate.statusCode ?? 500;
  const code = error instanceof AppError ? error.code : candidate.code ?? 'INTERNAL_ERROR';
  const message = status >= 500 ? 'An unexpected error occurred' : candidate.message ?? 'Request failed';
  if (status >= 500) logger.error({ err: error, path: req.path, requestId: req.header('x-request-id') }, 'Request failed');
  res.status(status).json({ error: { code, message, ...(status < 500 && candidate.details ? { details: candidate.details } : {}) } });
}
