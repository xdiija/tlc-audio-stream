import { session } from '@/session/session';

export type EndReason = 'signed-out' | 'expired' | 'deleted' | 'remote';

type Cleanup = (reason: EndReason) => void | Promise<void>;
const cleanups = new Set<Cleanup>();

const CHANNEL = 'fs-session';
const channel =
  typeof BroadcastChannel === 'undefined'
    ? null
    : new BroadcastChannel(CHANNEL);

/**
 * Registers what ending a session must undo (the Query cache, the player, the route). Returns the
 * unregister function.
 */
export function onSessionEnd(cleanup: Cleanup): () => void {
  cleanups.add(cleanup);
  return () => cleanups.delete(cleanup);
}

/**
 * Forgets the access token and runs every cleanup (SESS-05, SESS-06, ACC-12). A sign-out or an
 * account deletion reaches every other tab of the app.
 */
export async function endSession(reason: EndReason): Promise<void> {
  session.setToken(null);
  if (reason === 'signed-out' || reason === 'deleted') {
    channel?.postMessage({ type: 'signed-out' });
  }
  // A copy: a cleanup may unregister itself while this runs.
  for (const cleanup of Array.from(cleanups)) await cleanup(reason);
}

channel?.addEventListener('message', (event: MessageEvent) => {
  if ((event.data as { type?: string })?.type === 'signed-out') {
    void endSession('remote');
  }
});
