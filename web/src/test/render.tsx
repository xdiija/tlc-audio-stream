import { createMemoryHistory } from '@tanstack/react-router';
import { render } from '@testing-library/react';
import { App } from '@/app';
import type { RefreshResult } from '@/session/session';

/** Renders the whole app at `path`, as `boot()` left it. */
export function renderApp(path: string, initial: RefreshResult = 'ok') {
  const history = createMemoryHistory({ initialEntries: [path] });
  return { ...render(<App initial={initial} history={history} />), history };
}
