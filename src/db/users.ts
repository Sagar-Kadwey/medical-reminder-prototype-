// Medical Reminder — Firebase Edition (v2.0.0)
import { db } from './index.ts';
import { users } from './schema.ts';

export async function getOrCreateUser(uid: string, email: string, displayName = '') {
  try {
    const result = await db
      .insert(users)
      .values({
        uid,
        email,
        displayName,
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email,
          displayName,
        },
      })
      .returning();

    return result[0];
  } catch (error) {
    console.error(
      'Failed to upsert user:',
      error instanceof Error ? error.message : 'Unknown database error',
    );
    throw new Error('Failed to synchronize user account.', { cause: error });
  }
}
