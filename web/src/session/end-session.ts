import { session } from '@/session/session';

export type EndReason = 'signed-out' | 'expired' | 'deleted' | 'remote';

type Cleanup = (reason: EndReason) => void | Promise<void>;
const cleanups = new Set<Cleanup>();

/**
 * Registers what ending a session must undo (the Query cache, the player, the route). Returns the
 * unregister function.
 */
export function onSessionEnd(cleanup: Cleanup): () => void {
  cleanups.add(cleanup);
  return () => cleanups.delete(cleanup);
}

/** Forgets the access token and runs every cleanup (SESS-05, SESS-06, ACC-12). */
export async function endSession(reason: EndReason): Promise<void> {
  session.setToken(null);
  // A copy: a cleanup may unregister itself while this runs.
  for (const cleanup of Array.from(cleanups)) await cleanup(reason);
}
