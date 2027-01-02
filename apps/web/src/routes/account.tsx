import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { api } from '@/api/client';
import { apiError } from '@/api/messages';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { FormField } from '@/components/form-field';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { changePasswordSchema, type ChangePasswordForm } from '@/forms/rules';
import { endSession } from '@/session/end-session';
import { session, withCookieLock } from '@/session/session';
import { useMe } from '@/session/use-me';

export function AccountPage() {
  const me = useMe();
  return (
    <main className="mx-auto grid max-w-xl gap-6 p-4">
      <h1 className="text-2xl font-semibold">Sua conta</h1>
      {me.data && (
        <p className="text-muted-foreground">
          {me.data.name} · {me.data.email}
        </p>
      )}
      <ChangePassword />
      <DeleteAccount />
    </main>
  );
}

/** ACC-13: the user stays signed in; the API hands a new pair and signs out other devices. */
function ChangePassword() {
  const [notice, setNotice] = useState<{ text: string; error: boolean } | null>(
    null,
  );
  const form = useForm<ChangePasswordForm>({
    resolver: zodResolver(changePasswordSchema),
  });

  const onSubmit = form.handleSubmit(async (values) => {
    setNotice(null);
    const { data, error, response } = await withCookieLock(() =>
      api.PUT('/me/password', { body: values }),
    );
    if (data) {
      session.setToken(data.accessToken);
      form.reset();
      setNotice({ text: 'Senha alterada.', error: false });
      return;
    }
    setNotice({
      text: apiError('PUT /me/password', response.status, error),
      error: true,
    });
  });

  return (
    <Card>
      <form className="grid gap-4" onSubmit={onSubmit} noValidate>
        <h2 className="text-lg font-medium">Trocar a senha</h2>
        <FormField
          id="current-password"
          label="Senha atual"
          type="password"
          autoComplete="current-password"
          error={form.formState.errors.currentPassword?.message}
          {...form.register('currentPassword')}
        />
        <FormField
          id="new-password"
          label="Nova senha"
          type="password"
          autoComplete="new-password"
          error={form.formState.errors.newPassword?.message}
          {...form.register('newPassword')}
        />
        {notice && (
          <Alert tone={notice.error ? 'error' : 'info'}>{notice.text}</Alert>
        )}
        <Button
          type="submit"
          className="justify-self-start"
          disabled={form.formState.isSubmitting}
        >
          Trocar a senha
        </Button>
      </form>
    </Card>
  );
}

/** ACC-11, ACC-12: deleting asks for the password inside the confirmation, and only there. */
function DeleteAccount() {
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);

  async function confirm(): Promise<boolean> {
    setError(null);
    const { response, error: body } = await withCookieLock(() =>
      api.DELETE('/me', { body: { password } }),
    );
    if (response.status === 204) {
      await endSession('deleted');
      return true;
    }
    setError(apiError('DELETE /me', response.status, body));
    return false;
  }

  return (
    <Card className="grid gap-4">
      <h2 className="text-lg font-medium">Apagar a conta</h2>
      <ConfirmDialog
        trigger={
          <Button variant="destructive" className="justify-self-start">
            Apagar conta
          </Button>
        }
        title="Apagar a conta?"
        description="Sua conta e todas as suas faixas serão apagadas. Isso não pode ser desfeito."
        confirmLabel="Apagar definitivamente"
        onConfirm={confirm}
      >
        <FormField
          id="delete-password"
          label="Senha"
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
        {error && <Alert tone="error">{error}</Alert>}
      </ConfirmDialog>
    </Card>
  );
}
