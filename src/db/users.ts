import { db } from './index.ts';
import { users } from './schema.ts';

function isTransientSqlConnectionError(err: unknown): boolean {
  const raw = String(
    (err as { message?: string; cause?: { message?: string; code?: string }; code?: string } | null)?.cause?.message ||
      (err as { message?: string } | null)?.message ||
      err ||
      ''
  ).toLowerCase();
  const code = String(
    (err as { code?: string; cause?: { code?: string } } | null)?.cause?.code ||
      (err as { code?: string } | null)?.code ||
      ''
  ).toLowerCase();
  return (
    raw.includes('connection timeout') ||
    raw.includes('connection terminated') ||
    raw.includes('econnreset') ||
    raw.includes('etimedout') ||
    code === 'econnreset' ||
    code === 'etimedout' ||
    code === '57p01'
  );
}

export async function getOrCreateUser(
  uid: string,
  email: string,
  displayName?: string,
  lastDevice?: string
) {
  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const now = new Date();
      const result = await db
        .insert(users)
        .values({
          uid,
          email,
          displayName: displayName || email.split('@')[0] || 'GEM Engineer',
          lastDevice: lastDevice || 'web',
          createdAt: now,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: users.uid,
          set: {
            email,
            ...(displayName ? { displayName } : {}),
            ...(lastDevice ? { lastDevice } : {}),
            updatedAt: now,
          },
        })
        .returning();

      return result[0];
    } catch (error) {
      lastError = error;
      if (attempt === 0 && isTransientSqlConnectionError(error)) {
        await new Promise((resolve) => setTimeout(resolve, 500));
        continue;
      }
      console.error('Failed to upsert user record:', error);
      throw new Error('User database sync failed. Please try again later.', { cause: error });
    }
  }
  throw new Error('User database sync failed. Please try again later.', { cause: lastError });
}
