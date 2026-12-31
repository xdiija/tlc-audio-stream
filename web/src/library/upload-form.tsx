import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient, type InfiniteData } from '@tanstack/react-query';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { api } from '@/api/client';
import { FormField } from '@/components/form-field';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
  ARTIST_RULES,
  TITLE_RULES,
  uploadSchema,
  type UploadForm,
} from '@/forms/rules';
import { insertTrack, TRACKS_KEY } from './cache';
import type { Track, TrackPage } from './types';

const FILE_ERRORS = new Set([
  'Invalid file type. Only audio/mpeg is supported.',
  'Could not read the audio duration.',
  'The audio file is required.',
]);
const TEXT_REQUIRED = 'title and artist are required.';

export function UploadTrackForm() {
  const queryClient = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const form = useForm<UploadForm>({ resolver: zodResolver(uploadSchema) });

  /** UP-03: the API's refusal of a title or an artist, as UP-02's rule on the field it breaks. */
  function showTextError(message: string) {
    const values = form.getValues();
    const rule = message === TEXT_REQUIRED ? 'blank' : 'long';
    const breaks = (value: string) =>
      rule === 'blank' ? value.trim() === '' : value.trim().length > 200;
    const fields = (['title', 'artist'] as const).filter((field) =>
      breaks(values[field] ?? ''),
    );
    for (const field of fields.length > 0 ? fields : (['title'] as const)) {
      form.setError(field, {
        message: (field === 'title' ? TITLE_RULES : ARTIST_RULES)[rule],
      });
    }
  }

  const onSubmit = form.handleSubmit(async (values) => {
    setError(null);
    try {
      const {
        data,
        error: body,
        response,
      } = await api.POST('/tracks', {
        body: values as unknown as {
          audio: string;
          title: string;
          artist: string;
        },
        bodySerializer: (fields) => {
          const formData = new FormData();
          for (const [key, value] of Object.entries(fields)) {
            formData.append(key, value as Blob | string);
          }
          return formData;
        },
      });
      if (data) {
        queryClient.setQueryData<InfiniteData<TrackPage>>(TRACKS_KEY, (old) =>
          insertTrack(old, data as Track),
        );
        form.reset();
        return;
      }
      const message = (body as { message?: unknown } | undefined)?.message;
      if (response.status === 413) {
        form.setError('audio', { message: 'O arquivo passa de 50 MB.' });
      } else if (response.status === 400 && FILE_ERRORS.has(String(message))) {
        form.setError('audio', { message: 'O arquivo não é um MP3 válido.' });
      } else if (response.status === 400 && typeof message === 'string') {
        showTextError(message);
      } else {
        setError('Não foi possível enviar. Tente de novo.');
      }
    } catch {
      setError('Não foi possível enviar. Tente de novo.');
    }
  });

  const errors = form.formState.errors;
  const sending = form.formState.isSubmitting;
  const audio = form.register('audio');
  return (
    <Card>
      <form className="grid gap-4" onSubmit={onSubmit} noValidate>
        <h2 className="text-lg font-medium">Enviar MP3</h2>
        <FormField
          id="upload-audio"
          label="Arquivo MP3"
          type="file"
          accept=".mp3,audio/mpeg"
          error={errors.audio?.message}
          // No `ref`: react-hook-form would read the input's FileList; the field holds the File.
          name={audio.name}
          onBlur={audio.onBlur}
          onChange={(event) =>
            form.setValue('audio', event.target.files?.[0] as File, {
              shouldValidate: form.formState.isSubmitted,
            })
          }
        />
        <FormField
          id="upload-title"
          label="Título"
          error={errors.title?.message}
          {...form.register('title')}
        />
        <FormField
          id="upload-artist"
          label="Artista"
          error={errors.artist?.message}
          {...form.register('artist')}
        />
        {error && <Alert tone="error">{error}</Alert>}
        <Button type="submit" className="justify-self-start" disabled={sending}>
          {sending ? 'Enviando…' : 'Enviar'}
        </Button>
      </form>
    </Card>
  );
}
