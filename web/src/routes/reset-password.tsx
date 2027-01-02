import { zodResolver } from '@hookform/resolvers/zod';
import { useNavigate, useSearch } from '@tanstack/react-router';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { api } from '@/api/client';
import { apiError } from '@/api/messages';
import { FormField } from '@/components/form-field';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { resetLinkSchema, type ResetLinkForm } from '@/forms/rules';

/** The page the reset email links to (ACC-10). */
export function ResetPasswordPage() {
  const { token } = useSearch({ from: '/reset-password' });
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);
  const form = useForm<ResetLinkForm>({
    resolver: zodResolver(resetLinkSchema),
  });

  const onSubmit = form.handleSubmit(async ({ password }) => {
    setError(null);
    const { response, error: body } = await api.POST('/auth/password/reset', {
      body: { token: token ?? '', password },
    });
    if (response.status === 204) {
      await navigate({ to: '/login', search: { notice: 'password-changed' } });
      return;
    }
    setError(apiError('POST /auth/password/reset', response.status, body));
  });

  return (
    <main className="mx-auto grid min-h-dvh max-w-sm content-center gap-6 p-4">
      <h1 className="text-center text-2xl font-semibold">Nova senha</h1>
      <Card>
        <form className="grid gap-4" onSubmit={onSubmit} noValidate>
          <FormField
            id="new-password"
            label="Nova senha"
            type="password"
            autoComplete="new-password"
            error={form.formState.errors.password?.message}
            {...form.register('password')}
          />
          {error && <Alert tone="error">{error}</Alert>}
          <Button type="submit" disabled={form.formState.isSubmitting}>
            Alterar senha
          </Button>
        </form>
      </Card>
    </main>
  );
}
