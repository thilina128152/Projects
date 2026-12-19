import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import type { Response } from 'express';
import { config, isProd } from '../config.js';
import { prisma } from '../db.js';

const REFRESH_DAYS = 30;
export const REFRESH_COOKIE = 'tf_rt';
const sha = (s: string) => crypto.createHash('sha256').update(s).digest('hex');

export const signAccessToken = (userId: string) => jwt.sign({}, config.JWT_ACCESS_SECRET, { subject: userId, expiresIn: '15m' });

export async function issueRefreshToken(userId: string, res: Response) {
  const raw = crypto.randomBytes(48).toString('hex');
  const expiresAt = new Date(Date.now() + REFRESH_DAYS * 86_400_000);
  await prisma.refreshToken.create({ data: { userId, tokenHash: sha(raw), expiresAt } });
  setRefreshCookie(raw, expiresAt, res);
}

function setRefreshCookie(raw: string, expiresAt: Date, res: Response) {
  res.cookie(REFRESH_COOKIE, raw, {
    httpOnly: true,
    sameSite: 'lax',
    secure: isProd && config.CLIENT_ORIGIN.startsWith('https'),
    path: '/api/v1/auth',
    expires: expiresAt,
  });
}

/** Rotates a refresh token: the presented one is revoked and a new one is issued. */
export async function rotateRefreshToken(raw: string | undefined, res: Response): Promise<string | null> {
  if (!raw) return null;
  const rotated = await prisma.$transaction(async (tx) => {
    const tokenHash = sha(raw);
    await tx.$queryRaw`SELECT "id" FROM "RefreshToken" WHERE "tokenHash" = ${tokenHash} FOR UPDATE`;
    const row = await tx.refreshToken.findUnique({ where: { tokenHash } });
    const now = new Date();
    if (!row || row.expiresAt <= now) return null;
    const successor = crypto.createHmac('sha256', config.JWT_ACCESS_SECRET).update(`refresh:${raw}`).digest('hex');
    if (row.revokedAt) {
      // Requests dispatched together can present the same cookie. Return the same
      // successor during a short grace period instead of signing out other tabs.
      if (now.getTime() - row.revokedAt.getTime() < 10_000) {
        const next = await tx.refreshToken.findUnique({ where: { tokenHash: sha(successor) } });
        if (next && !next.revokedAt && next.expiresAt > now) return { userId: row.userId, raw: successor, expiresAt: next.expiresAt };
        return null;
      }
      await tx.refreshToken.updateMany({ where: { familyId: row.familyId, revokedAt: null }, data: { revokedAt: now } });
      return null;
    }
    await tx.refreshToken.update({ where: { id: row.id }, data: { revokedAt: now } });
    const expiresAt = new Date(now.getTime() + REFRESH_DAYS * 86_400_000);
    await tx.refreshToken.create({ data: { userId: row.userId, familyId: row.familyId, tokenHash: sha(successor), expiresAt } });
    return { userId: row.userId, raw: successor, expiresAt };
  }, { maxWait: 10_000, timeout: 15_000 });
  if (!rotated) return null;
  setRefreshCookie(rotated.raw, rotated.expiresAt, res);
  return rotated.userId;
}

export async function revokeRefreshToken(raw: string | undefined) {
  if (!raw) return;
  const token = await prisma.refreshToken.findUnique({ where: { tokenHash: sha(raw) } });
  if (token) await prisma.refreshToken.updateMany({ where: { familyId: token.familyId, revokedAt: null }, data: { revokedAt: new Date() } });
}
