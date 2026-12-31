/** What a user reads when the API refuses something the criteria do not name (UI-01). */
export const GENERIC_ERROR = 'Algo deu errado. Tente de novo.';

type Known = { status: number; message?: string; text: string };

/**
 * Each API answer the spec names, by route, status and (when two share them) the API's English
 * message, which is a key only and never shown.
 */
const TOO_MANY = {
  status: 429,
  text: 'Muitas tentativas. Tente de novo em alguns minutos.',
};

const KNOWN: Record<string, Known[]> = {
  'POST /auth/login': [
    { status: 401, text: 'E-mail ou senha incorretos.' },
    TOO_MANY,
  ],
  'POST /auth/signup': [
    { status: 409, text: 'Este e-mail já tem uma conta.' },
    TOO_MANY,
  ],
  'POST /auth/verify-email': [
    { status: 400, text: 'Link inválido ou vencido.' },
  ],
  'POST /auth/verify-email/resend': [TOO_MANY],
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
