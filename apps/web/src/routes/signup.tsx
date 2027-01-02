import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { api } from '@/api/client';
import { apiError } from '@/api/messages';
import { FormField } from '@/components/form-field';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { signupSchema, type SignupForm } from '@/forms/rules';
import { session, withCookieLock } from '@/session/session';
import { ME_KEY } from '@/session/use-me';

export function SignupPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const form = useForm<SignupForm>({ resolver: zodResolver(signupSchema) });

  const onSubmit = form.handleSubmit(async (values) => {
    setError(null);
    const {
      data,
      error: body,
      response,
    } = await withCookieLock(() => api.POST('/auth/signup', { body: values }));
    if (!data) {
      setError(apiError('POST /auth/signup', response.status, body));
      // ACC-02: the form stays filled, except the password.
      form.resetField('password');
      return;
    }
    session.setToken(data.accessToken);
    queryClient.setQueryData(ME_KEY, data.user);
    await navigate({ to: '/' });
  });

  const errors = form.formState.errors;
  return (
    <main className="mx-auto grid min-h-dvh max-w-sm content-center gap-6 p-4">
      <h1 className="text-center text-2xl font-semibold">fakeSpotify</h1>
      <Card>
        <form className="grid gap-4" onSubmit={onSubmit} noValidate>
          <h2 className="text-lg font-medium">Criar conta</h2>
          <FormField
            id="name"
            label="Nome"
            autoComplete="name"
            error={errors.name?.message}
            {...form.register('name')}
          />
          <FormField
            id="email"
            label="E-mail"
            type="email"
            autoComplete="email"
            error={errors.email?.message}
            {...form.register('email')}
          />
          <FormField
            id="password"
            label="Senha"
            type="password"
            autoComplete="new-password"
            error={errors.password?.message}
            {...form.register('password')}
          />
          {error && <Alert tone="error">{error}</Alert>}
          <Button type="submit" disabled={form.formState.isSubmitting}>
            Criar conta
          </Button>
        </form>
      </Card>
      <p className="text-center text-sm text-muted-foreground">
        Já tem conta?{' '}
        <Link
          to="/login"
          className="text-primary underline-offset-4 hover:underline"
        >
          Entrar
        </Link>
      </p>
    </main>
  );
}
