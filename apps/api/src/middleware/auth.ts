import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import { HttpError } from '../lib/errors.js';

declare global {
  namespace Express {
    interface Request {
      userId: string;
    }
  }
}

export function requireAuth(req: Request, _res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) return next(new HttpError(401, 'Sign in to continue', 'unauthenticated'));
  try {
    const payload = jwt.verify(header.slice(7), config.JWT_ACCESS_SECRET) as jwt.JwtPayload;
    if (!payload.sub) throw new Error('no subject');
    req.userId = payload.sub;
    next();
  } catch {
    next(new HttpError(401, 'Your session has expired', 'token_expired'));
  }
}
