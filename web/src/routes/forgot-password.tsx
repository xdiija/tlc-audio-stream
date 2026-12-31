import { zodResolver } from '@hookform/resolvers/zod';
import { Link, useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { api } from '@/api/client';
import { apiError } from '@/api/messages';
import { FormField } from '@/components/form-field';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
  forgotSchema,
  resetCodeSchema,
  type ForgotForm,
  type ResetCodeForm,
} from '@/forms/rules';

/** ACC-08, ACC-09: ask for the email, then reset with the 6-digit code in this browser. */
export function ForgotPasswordPage() {
  const navigate = useNavigate();
  const [email, setEmail] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const ask = useForm<ForgotForm>({ resolver: zodResolver(forgotSchema) });
  const reset = useForm<ResetCodeForm>({
    resolver: zodResolver(resetCodeSchema),
  });

  const onAsk = ask.handleSubmit(async (values) => {
    setError(null);
    const { response, error: body } = await api.POST('/auth/password/forgot', {
      body: values,
    });
    if (response.status === 202) {
      setEmail(values.email);
      return;
    }
    setError(apiError('POST /auth/password/forgot', response.status, body));
  });

  const onReset = reset.handleSubmit(async (values) => {
    setError(null);
    // The transaction cookie the forgot call set travels with this one (credentials: 'include').
    const { response, error: body } = await api.POST(
      '/auth/password/reset-code',
      { body: { email: email ?? '', ...values } },
    );
    if (response.status === 204) {
      await navigate({ to: '/login', search: { notice: 'password-changed' } });
      return;
    }
    setError(apiError('POST /auth/password/reset-code', response.status, body));
  });

  return (
    <main className="mx-auto grid min-h-dvh max-w-sm content-center gap-6 p-4">
      <h1 className="text-center text-2xl font-semibold">Recuperar a senha</h1>
      <Card>
        {email === null ? (
          <form className="grid gap-4" onSubmit={onAsk} noValidate>
            <FormField
              id="email"
              label="E-mail"
              type="email"
              autoComplete="email"
              error={ask.formState.errors.email?.message}
              {...ask.register('email')}
            />
            {error && <Alert tone="error">{error}</Alert>}
            <Button type="submit" disabled={ask.formState.isSubmitting}>
              Enviar link e código
            </Button>
          </form>
        ) : (
          <form className="grid gap-4" onSubmit={onReset} noValidate>
            <Alert>
              Se houver uma conta com este e-mail, enviamos um link e um código.
            </Alert>
            <FormField
              id="code"
              label="Código"
              inputMode="numeric"
              autoComplete="one-time-code"
              error={reset.formState.errors.code?.message}
              {...reset.register('code')}
            />
            <FormField
              id="new-password"
              label="Nova senha"
              type="password"
              autoComplete="new-password"
              error={reset.formState.errors.password?.message}
              {...reset.register('password')}
            />
            {error && <Alert tone="error">{error}</Alert>}
            <Button type="submit" disabled={reset.formState.isSubmitting}>
              Alterar senha
            </Button>
          </form>
        )}
      </Card>
      <Link
        to="/login"
        className="text-center text-sm text-primary underline-offset-4 hover:underline"
      >
        Voltar para o login
      </Link>
    </main>
  );
}
