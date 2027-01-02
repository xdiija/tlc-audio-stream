import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '@/api/client';
import { apiError } from '@/api/messages';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { ME_KEY } from '@/session/use-me';

/** ACC-01, ACC-07: the unverified user's banner, with "Reenviar e-mail". */
export function VerificationBanner() {
  const queryClient = useQueryClient();
  const [notice, setNotice] = useState<{ text: string; error: boolean } | null>(
    null,
  );
  const [sending, setSending] = useState(false);

  async function resend() {
    setSending(true);
    setNotice(null);
    try {
      const { response, error } = await api.POST('/auth/verify-email/resend');
      if (response.status === 202) {
        setNotice({ text: 'E-mail reenviado.', error: false });
      } else if (response.status === 409) {
        // Already verified (another tab, the link): read the account again.
        await queryClient.invalidateQueries({ queryKey: ME_KEY });
      } else {
        setNotice({
          text: apiError(
            'POST /auth/verify-email/resend',
            response.status,
            error,
          ),
          error: true,
        });
      }
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="grid justify-items-start gap-3">
      <Alert>Confirme seu e-mail para usar a biblioteca.</Alert>
      <Button variant="outline" disabled={sending} onClick={resend}>
        Reenviar e-mail
      </Button>
      {notice && (
        <Alert tone={notice.error ? 'error' : 'info'}>{notice.text}</Alert>
      )}
    </div>
  );
}
