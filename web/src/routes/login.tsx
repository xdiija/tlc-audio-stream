import { zodResolver } from '@hookform/resolvers/zod';
import { Link, useNavigate, useSearch } from '@tanstack/react-router';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { api } from '@/api/client';
import { apiError } from '@/api/messages';
import { FormField } from '@/components/form-field';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { loginSchema, type LoginForm } from '@/forms/rules';
import { session, withCookieLock } from '@/session/session';

const NOTICES = {
  'password-changed': 'Senha alterada. Entre com a nova senha.',
  'account-deleted': 'Conta apagada.',
} as const;

export function LoginPage() {
  const { notice } = useSearch({ from: '/guest/login' });
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);
  const form = useForm<LoginForm>({ resolver: zodResolver(loginSchema) });

  const onSubmit = form.handleSubmit(async (values) => {
    setError(null);
    const {
      data,
      error: body,
      response,
    } = await withCookieLock(() => api.POST('/auth/login', { body: values }));
    if (!data) {
      setError(apiError('POST /auth/login', response.status, body));
      return;
    }
    session.setToken(data.accessToken);
    await navigate({ to: '/' });
  });

  return (
    <main className="mx-auto grid min-h-dvh max-w-sm content-center gap-6 p-4">
      <h1 className="text-center text-2xl font-semibold">fakeSpotify</h1>
      <Card>
        <form className="grid gap-4" onSubmit={onSubmit} noValidate>
          <h2 className="text-lg font-medium">Entrar</h2>
          {notice && <Alert>{NOTICES[notice]}</Alert>}
          <FormField
            id="email"
            label="E-mail"
            type="email"
            autoComplete="email"
            error={form.formState.errors.email?.message}
            {...form.register('email')}
          />
          <FormField
            id="password"
            label="Senha"
            type="password"
            autoComplete="current-password"
            error={form.formState.errors.password?.message}
            {...form.register('password')}
          />
          {error && <Alert tone="error">{error}</Alert>}
          <Button type="submit" disabled={form.formState.isSubmitting}>
            Entrar
          </Button>
        </form>
      </Card>
      <div className="flex justify-between text-sm">
        <Link
          to="/signup"
          className="text-primary underline-offset-4 hover:underline"
        >
          Criar conta
        </Link>
        <Link
          to="/forgot-password"
          className="text-primary underline-offset-4 hover:underline"
        >
          Esqueci a senha
        </Link>
      </div>
    </main>
  );
}
