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
import { AccountPage } from '@/routes/account';
import { AuthedLayout } from '@/routes/authed-layout';
import { ForgotPasswordPage } from '@/routes/forgot-password';
import { LibraryPage } from '@/routes/library';
import { LoginPage } from '@/routes/login';
import { ResetPasswordPage } from '@/routes/reset-password';
import { SignupPage } from '@/routes/signup';
import { VerifyEmailPage } from '@/routes/verify-email';

export type RouterContext = { queryClient: QueryClient };

const rootRoute = createRootRouteWithContext<RouterContext>()({
  component: () => (
    <div className="min-h-dvh">
      <Outlet />
    </div>
  ),
});

/** ACC-14: signed-in pages send anyone else to the login screen... */
const requireSession = () => {
  if (!session.token()) throw redirect({ to: '/login' });
};
/** ...and the sign-in pages send a signed-in user to the library. */
const requireGuest = () => {
  if (session.token()) throw redirect({ to: '/' });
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

const accountRoute = createRoute({
  getParentRoute: () => authedRoute,
  path: '/account',
  component: AccountPage,
});

const guestRoute = createRoute({
  getParentRoute: () => rootRoute,
  id: 'guest',
  beforeLoad: requireGuest,
});

export type LoginNotice = 'password-changed' | 'account-deleted';

const loginRoute = createRoute({
  getParentRoute: () => guestRoute,
  path: '/login',
  validateSearch: (
    search: Record<string, unknown>,
  ): { notice?: LoginNotice } =>
    search.notice === 'password-changed' || search.notice === 'account-deleted'
      ? { notice: search.notice }
      : {},
  component: LoginPage,
});

const signupRoute = createRoute({
  getParentRoute: () => guestRoute,
  path: '/signup',
  component: SignupPage,
});

const forgotPasswordRoute = createRoute({
  getParentRoute: () => guestRoute,
  path: '/forgot-password',
  component: ForgotPasswordPage,
});

/** Open to anyone: the email's link may be opened signed in or not. */
const verifyEmailRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/verify-email',
  validateSearch: (search: Record<string, unknown>): { token?: string } => ({
    token: typeof search.token === 'string' ? search.token : undefined,
  }),
  component: VerifyEmailPage,
});

const resetPasswordRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/reset-password',
  validateSearch: (search: Record<string, unknown>): { token?: string } => ({
    token: typeof search.token === 'string' ? search.token : undefined,
  }),
  component: ResetPasswordPage,
});

const routeTree = rootRoute.addChildren([
  verifyEmailRoute,
  resetPasswordRoute,
  authedRoute.addChildren([libraryRoute, accountRoute]),
  guestRoute.addChildren([loginRoute, signupRoute, forgotPasswordRoute]),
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
