import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient, type InfiniteData } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { api } from '@/api/client';
import { FormField } from '@/components/form-field';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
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
  const fileInput = useRef<HTMLInputElement>(null);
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
        // The same file can be chosen again: an unchanged input fires no change.
        if (fileInput.current) fileInput.current.value = '';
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
  const chosen = form.watch('audio') as File | undefined;
  return (
    <Card>
      <form className="grid gap-4" onSubmit={onSubmit} noValidate>
        <h2 className="text-lg font-medium">Enviar MP3</h2>
        {/* The browser's own file button speaks the browser's language: this one is pt-BR (UI-01). */}
        <div className="grid gap-2">
          <Label htmlFor="upload-audio">Arquivo MP3</Label>
          <div className="flex min-w-0 items-center gap-3">
            <Button variant="outline" size="sm" asChild>
              <label htmlFor="upload-audio" className="cursor-pointer">
                Escolher arquivo
              </label>
            </Button>
            <span className="truncate text-sm text-muted-foreground">
              {chosen?.name ?? 'Nenhum arquivo escolhido'}
            </span>
          </div>
          <input
            id="upload-audio"
            ref={fileInput}
            type="file"
            accept=".mp3,audio/mpeg"
            className="sr-only"
            aria-invalid={errors.audio ? true : undefined}
            aria-describedby={errors.audio ? 'upload-audio-error' : undefined}
            // react-hook-form's own `ref` would read the input's FileList; the field holds the File.
            name={audio.name}
            onBlur={audio.onBlur}
            onChange={(event) =>
              form.setValue('audio', event.target.files?.[0] as File, {
                shouldValidate: form.formState.isSubmitted,
              })
            }
          />
          {errors.audio && (
            <p id="upload-audio-error" className="text-sm text-destructive">
              {errors.audio.message}
            </p>
          )}
        </div>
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
