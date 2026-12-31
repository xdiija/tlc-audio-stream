/** What a user reads when the API refuses something the criteria do not name (UI-01). */
export const GENERIC_ERROR = 'Algo deu errado. Tente de novo.';

type Known = { status: number; message?: string; text: string };

/**
 * Each API answer the spec names, by route, status and (when two share them) the API's English
 * message, which is a key only and never shown.
 */
const KNOWN: Record<string, Known[]> = {
  'POST /auth/login': [
    { status: 401, text: 'E-mail ou senha incorretos.' },
    { status: 429, text: 'Muitas tentativas. Tente de novo em alguns minutos.' },
  ],
};

export function apiError(
  route: string,
  status: number,
  message?: unknown,
): string {
  const text = typeof message === 'string' ? message : undefined;
  const match = (KNOWN[route] ?? []).find(
    (known) =>
      known.status === status &&
      (known.message === undefined || known.message === text),
  );
  return match?.text ?? GENERIC_ERROR;
}
