import type { Request } from 'express';

declare global {
  namespace Express {
    interface Request {
      auth?: {
        workspaceId: string;
        role: string;
        principalId: string;
        principalType: 'user' | 'api_key';
        scopes: string[];
        email?: string;
      };
    }
  }
}
export {};
