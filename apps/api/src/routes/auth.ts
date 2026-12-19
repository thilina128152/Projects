import { Router } from 'express';
import argon2 from 'argon2';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { prisma } from '../db.js';
import { wrap } from '../lib/http.js';
import { HttpError } from '../lib/errors.js';
import { isValidTimezone } from '../lib/dates.js';
import { REFRESH_COOKIE, issueRefreshToken, revokeRefreshToken, rotateRefreshToken, signAccessToken } from '../lib/tokens.js';
import { requireAuth } from '../middleware/auth.js';
import type { User } from '@prisma/client';

export const authRouter = Router();

const limiter = rateLimit({ windowMs: 15 * 60_000, limit: 50, standardHeaders: true, legacyHeaders: false });

const registerSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  name: z.string().trim().min(1).max(80),
  password: z.string().min(8, 'Use at least 8 characters').max(128),
  timezone: z.string().refine(isValidTimezone, 'Unknown timezone').optional(),
});
const loginSchema = z.object({ email: z.string().trim().toLowerCase().email(), password: z.string().min(1) });

export const publicUser = (user: User) => ({
  id: user.id, email: user.email, name: user.name, theme: user.theme,
});

authRouter.post('/register', limiter, wrap(async (req, res) => {
  const body = registerSchema.parse(req.body);
  if (await prisma.user.findUnique({ where: { email: body.email } })) throw new HttpError(409, 'An account with this email already exists', 'email_taken');
  const passwordHash = await argon2.hash(body.password, { type: argon2.argon2id });
  const user = await prisma.user.create({ data: { email: body.email, name: body.name, passwordHash, timezone: body.timezone ?? 'UTC' } });
  await issueRefreshToken(user.id, res);
  res.status(201).json({ accessToken: signAccessToken(user.id), user: publicUser(user) });
}));

authRouter.post('/login', limiter, wrap(async (req, res) => {
  const body = loginSchema.parse(req.body);
  const user = await prisma.user.findUnique({ where: { email: body.email } });
  const ok = user ? await argon2.verify(user.passwordHash, body.password) : await argon2.verify(DUMMY_HASH, body.password).catch(() => false);
  if (!user || !ok) throw new HttpError(401, 'Email or password is incorrect', 'bad_credentials');
  await issueRefreshToken(user.id, res);
  res.json({ accessToken: signAccessToken(user.id), user: publicUser(user) });
}));

authRouter.post('/refresh', wrap(async (req, res) => {
  const userId = await rotateRefreshToken(req.cookies?.[REFRESH_COOKIE], res);
  if (!userId) throw new HttpError(401, 'Please sign in again', 'unauthenticated');
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  res.json({ accessToken: signAccessToken(userId), user: publicUser(user) });
}));

authRouter.post('/logout', wrap(async (req, res) => {
  await revokeRefreshToken(req.cookies?.[REFRESH_COOKIE]);
  res.clearCookie(REFRESH_COOKIE, { path: '/api/v1/auth' });
  res.status(204).end();
}));

authRouter.get('/me', requireAuth, wrap(async (req, res) => {
  res.json({ user: publicUser(await prisma.user.findUniqueOrThrow({ where: { id: req.userId } })) });
}));

// Used to keep login timing similar for unknown emails.
const DUMMY_HASH = '$argon2id$v=19$m=65536,t=3,p=4$c29tZXNhbHRzb21lc2FsdA$0000000000000000000000000000000000000000000';
