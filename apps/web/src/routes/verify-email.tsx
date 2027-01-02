import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useSearch } from '@tanstack/react-router';
import { api } from '@/api/client';
import { apiError } from '@/api/messages';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { session } from '@/session/session';
import { ME_KEY } from '@/session/use-me';
import { VerificationBanner } from '@/session/verification-banner';

/** The page the verification email links to: posts its token once (ACC-06). */
export function VerifyEmailPage() {
  const { token } = useSearch({ from: '/verify-email' });
  const queryClient = useQueryClient();
  const verify = useQuery({
    queryKey: ['verify-email', token],
    // One POST per token: a remount or a refocus never sends it again.
    staleTime: Infinity,
    gcTime: Infinity,
    retry: false,
    refetchOnWindowFocus: false,
    queryFn: async () => {
      const { response, error } = await api.POST('/auth/verify-email', {
        body: { token: token ?? '' },
      });
      if (response.ok) {
        await queryClient.invalidateQueries({ queryKey: ME_KEY });
        return { ok: true as const };
      }
      return {
        ok: false as const,
        text: apiError('POST /auth/verify-email', response.status, error),
      };
    },
  });
  const signedIn = session.token() !== null;

  return (
    <main className="mx-auto grid min-h-dvh max-w-sm content-center gap-4 p-4">
      <h1 className="text-center text-2xl font-semibold">
        Confirmação de e-mail
      </h1>
      {verify.isPending && <p role="status">Confirmando…</p>}
      {verify.data?.ok && (
        <>
          <Alert>E-mail confirmado.</Alert>
          <Button asChild>
            <Link to={signedIn ? '/' : '/login'}>Ir para a biblioteca</Link>
          </Button>
        </>
      )}
      {verify.data && !verify.data.ok && (
        <>
          <Alert tone="error">{verify.data.text}</Alert>
          {signedIn && <VerificationBanner />}
        </>
      )}
      {verify.isError && (
        <Alert tone="error">Algo deu errado. Tente de novo.</Alert>
      )}
    </main>
  );
}
