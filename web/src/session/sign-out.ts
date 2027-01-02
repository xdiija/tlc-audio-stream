import { api } from '@/api/client';
import { endSession } from '@/session/end-session';
import { withCookieLock } from '@/session/session';

/**
 * Ends this browser's sign-in on the API (the cookie is revoked and expired), then here. A failed
 * call still signs out locally: the user asked to leave.
 */
export async function signOut(): Promise<void> {
  try {
    await withCookieLock(() => api.POST('/auth/logout'));
  } catch {
    // Offline: the cookie stays until it expires or the next sign-in replaces it.
  }
  await endSession('signed-out');
}
