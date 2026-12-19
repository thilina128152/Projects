import type { Prisma } from '@prisma/client';
import { prisma } from '../db.js';

/** Serialize a user's related task changes, including concurrent requests. */
export function withUserLock<T>(userId: string, work: (tx: Prisma.TransactionClient) => Promise<T>) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${userId} FOR UPDATE`;
    return work(tx);
  }, { maxWait: 10_000, timeout: 15_000 });
}
