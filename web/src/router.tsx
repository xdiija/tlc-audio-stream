import type { QueryClient } from '@tanstack/react-query';
import {
  createRootRouteWithContext,
  createRoute,
  createRouter,
  Outlet,
  redirect,
  type RouterHistory,
} from '@tanstack/react-router';
import { session } from '@/session/session';
import { AuthedLayout } from '@/routes/authed-layout';
import { LibraryPage } from '@/routes/library';
import { LoginPage } from '@/routes/login';

export type RouterContext = { queryClient: QueryClient };

const rootRoute = createRootRouteWithContext<RouterContext>()({
  component: () => (
    <div className="min-h-dvh">
      <Outlet />
    </div>
  ),
});

/** Signed in only; anyone else goes to the login screen. */
const requireSession = () => {
  if (!session.token()) throw redirect({ to: '/login' });
};

/** Every page of a signed-in user, under the header with "Sair". */
const authedRoute = createRoute({
  getParentRoute: () => rootRoute,
  id: 'authed',
  beforeLoad: requireSession,
  component: AuthedLayout,
});

const libraryRoute = createRoute({
  getParentRoute: () => authedRoute,
  path: '/',
  component: LibraryPage,
});

const loginRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/login',
  component: LoginPage,
});

const routeTree = rootRoute.addChildren([
  authedRoute.addChildren([libraryRoute]),
  loginRoute,
]);

export function createAppRouter(
  queryClient: QueryClient,
  history?: RouterHistory,
) {
  return createRouter({ routeTree, context: { queryClient }, history });
}

declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof createAppRouter>;
  }
}
