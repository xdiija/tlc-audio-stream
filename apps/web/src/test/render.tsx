import { QueryClient } from '@tanstack/react-query';
import { createMemoryHistory } from '@tanstack/react-router';
import { render } from '@testing-library/react';
import { App } from '@/app';
import type { RefreshResult } from '@/session/session';

/** Renders the whole app at `path`, as `boot()` left it. */
export function renderApp(path: string, initial: RefreshResult = 'ok') {
  const history = createMemoryHistory({ initialEntries: [path] });
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return {
    ...render(
      <App initial={initial} history={history} queryClient={queryClient} />,
    ),
    history,
    queryClient,
  };
}
