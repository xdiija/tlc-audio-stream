/** What a user reads when the API refuses something the criteria do not name (UI-01). */
export const GENERIC_ERROR = 'Algo deu errado. Tente de novo.';

type Known = { status: number; message?: string; text: string };

/**
 * Each API answer the spec names, by route, status and (when two share them) the API's English
 * message, which is a key only and never shown.
 */
const TOO_MANY_TEXT = 'Muitas tentativas. Tente de novo em alguns minutos.';

const KNOWN: Record<string, Known[]> = {
  'POST /auth/login': [{ status: 401, text: 'E-mail ou senha incorretos.' }],
  'POST /auth/signup': [{ status: 409, text: 'Este e-mail já tem uma conta.' }],
  'POST /auth/verify-email': [
    { status: 400, text: 'Link inválido ou vencido.' },
  ],
  'POST /auth/password/reset': [
    { status: 400, text: 'Link inválido ou vencido.' },
  ],
  'POST /auth/password/reset-code': [
    { status: 400, text: 'Código inválido ou vencido.' },
  ],
  'PUT /me/password': [{ status: 403, text: 'Senha atual incorreta.' }],
  'DELETE /me': [{ status: 403, text: 'Senha incorreta.' }],
  'POST /tracks/import': [
    {
      status: 400,
      message: 'Invalid YouTube URL.',
      text: 'Link do YouTube inválido. Use o link de um vídeo.',
    },
    {
      status: 409,
      text: 'Você já tem esta faixa na biblioteca ou ela ainda está sendo importada.',
    },
    // The per-IP limit answers 429 too, with its own message: that one is generic.
    {
      status: 429,
      message: 'Too many imports in progress.',
      text: 'Você já tem 3 importações em andamento. Espere uma terminar.',
    },
  ],
};

/** Every account form answers a 429 the same way (ACC-05). */
const ACCOUNT_ROUTE = /^(POST \/auth\/|PUT \/me\/|DELETE \/me$)/;

/** The API's `message`, from the error body or as given. */
function messageOf(body: unknown): string | undefined {
  if (typeof body === 'string') return body;
  const message = (body as { message?: unknown } | null | undefined)?.message;
  return typeof message === 'string' ? message : undefined;
}

/** `body` is the API's error body (or its `message`): a key, never shown. */
export function apiError(
  route: string,
  status: number,
  body?: unknown,
): string {
  if (status === 429 && ACCOUNT_ROUTE.test(route)) return TOO_MANY_TEXT;
  const text = messageOf(body);
  const match = (KNOWN[route] ?? []).find(
    (known) =>
      known.status === status &&
      (known.message === undefined || known.message === text),
  );
  return match?.text ?? GENERIC_ERROR;
}
