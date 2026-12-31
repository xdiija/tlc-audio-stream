import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider, type RouterHistory } from '@tanstack/react-router';
import { useState } from 'react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { GENERIC_ERROR } from '@/api/messages';
import { createAppRouter } from '@/router';
import { session, type RefreshResult } from '@/session/session';

/**
 * Opens the app: one refresh with the cookie decides between the library and the login screen
 * (SESS-01). A network error is not a sign-out: it offers to try again.
 */
export async function boot(): Promise<RefreshResult> {
  return session.refresh();
}

export function App({
  initial,
  history,
}: {
  initial: RefreshResult;
  history?: RouterHistory;
}) {
  const [queryClient] = useState(() => new QueryClient());
  const [router] = useState(() => createAppRouter(queryClient, history));
  const [status, setStatus] = useState(initial);

  if (status === 'error') {
    return (
      <main className="mx-auto grid min-h-dvh max-w-sm content-center gap-4 p-4">
        <Alert tone="error">{GENERIC_ERROR}</Alert>
        <Button onClick={async () => setStatus(await boot())}>
          Tentar de novo
        </Button>
      </main>
    );
  }
  return (
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  );
}
