import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient, type InfiniteData } from '@tanstack/react-query';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { api } from '@/api/client';
import { apiError, GENERIC_ERROR } from '@/api/messages';
import { FormField } from '@/components/form-field';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { importSchema, type ImportForm } from '@/forms/rules';
import { insertTrack, TRACKS_KEY } from './cache';
import type { Track, TrackPage } from './types';

const ROUTE = 'POST /tracks/import';

/** Starts a YouTube import (IMPW-01..04); the polling in `useTracks` follows it (LIB-05). */
export function ImportTrackForm() {
  const queryClient = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const form = useForm<ImportForm>({ resolver: zodResolver(importSchema) });

  const onSubmit = form.handleSubmit(async ({ url, title, artist }) => {
    setError(null);
    try {
      const {
        data,
        error: body,
        response,
      } = await api.POST('/tracks/import', {
        // Blank optional fields are left out: the API takes them from the video.
        body: {
          url,
          ...(title ? { title } : {}),
          ...(artist ? { artist } : {}),
        },
      });
      if (data) {
        queryClient.setQueryData<InfiniteData<TrackPage>>(TRACKS_KEY, (old) =>
          insertTrack(old, data as Track),
        );
        form.reset();
        return;
      }
      const text = apiError(ROUTE, response.status, body);
      if (response.status === 400 && text !== GENERIC_ERROR) {
        form.setError('url', { message: text });
      } else {
        setError(text);
      }
    } catch {
      setError(GENERIC_ERROR);
    }
  });

  const errors = form.formState.errors;
  const sending = form.formState.isSubmitting;
  return (
    <Card>
      <form className="grid gap-4" onSubmit={onSubmit} noValidate>
        <h2 className="text-lg font-medium">Importar do YouTube</h2>
        <FormField
          id="import-url"
          label="Link do YouTube"
          type="url"
          placeholder="https://www.youtube.com/watch?v=…"
          error={errors.url?.message}
          {...form.register('url')}
        />
        <FormField
          id="import-title"
          label="Título (opcional)"
          error={errors.title?.message}
          {...form.register('title')}
        />
        <FormField
          id="import-artist"
          label="Artista (opcional)"
          error={errors.artist?.message}
          {...form.register('artist')}
        />
        {error && <Alert tone="error">{error}</Alert>}
        <Button type="submit" className="justify-self-start" disabled={sending}>
          {sending ? 'Iniciando…' : 'Importar'}
        </Button>
      </form>
    </Card>
  );
}
