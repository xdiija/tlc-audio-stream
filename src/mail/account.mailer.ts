import { Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import { html, Mailer } from '@nestjs/mail';

export const VERIFICATION_SUBJECT = 'Confirme seu e-mail';
export const PASSWORD_RESET_SUBJECT = 'Redefina sua senha';

/**
 * The account emails, in Portuguese (MAIL-03). Each send starts at once and is not awaited by the
 * request; a failure is logged with the user id only. Shutdown waits for the sends in flight.
 */
@Injectable()
export class AccountMailer implements OnModuleDestroy {
  private readonly logger = new Logger(AccountMailer.name);
  private readonly inFlight = new Set<Promise<unknown>>();

  constructor(private readonly mailer: Mailer) {}

  sendVerification(link: { userId: string; email: string; url: string }): void {
    this.start(link.userId, () =>
      this.mailer.send({
        to: link.email,
        subject: VERIFICATION_SUBJECT,
        text: [
          'Olá!',
          '',
          'Para confirmar seu e-mail no fakeSpotify, abra o link abaixo:',
          link.url,
          '',
          'O link vale por 24 horas. Se você não criou esta conta, ignore este e-mail.',
        ].join('\n'),
        html: html`<p>Olá!</p>
          <p>Para confirmar seu e-mail no fakeSpotify, abra o link abaixo:</p>
          <p><a href="${link.url}">${link.url}</a></p>
          <p>
            O link vale por 24 horas. Se você não criou esta conta, ignore este
            e-mail.
          </p>`,
      }),
    );
  }

  /** The link, and the 6-digit code when the package issued one for this email. */
  sendPasswordReset(link: {
    userId: string;
    email: string;
    url: string;
    code?: string;
  }): void {
    const codeLine = link.code
      ? `Seu código para redefinir a senha é ${link.code}`
      : undefined;
    this.start(link.userId, () =>
      this.mailer.send({
        to: link.email,
        subject: PASSWORD_RESET_SUBJECT,
        text: [
          'Olá!',
          '',
          'Recebemos um pedido para redefinir a senha da sua conta no fakeSpotify.',
          'Para escolher uma nova senha, abra o link abaixo:',
          link.url,
          ...(codeLine ? ['', `${codeLine}.`] : []),
          '',
          'O link e o código valem por 1 hora. Se você não pediu isso, ignore este e-mail: sua senha continua a mesma.',
        ].join('\n'),
        html: html`<p>Olá!</p>
          <p>
            Recebemos um pedido para redefinir a senha da sua conta no
            fakeSpotify. Para escolher uma nova senha, abra o link abaixo:
          </p>
          <p><a href="${link.url}">${link.url}</a></p>
          ${codeLine && html`<p><strong>${codeLine}</strong>.</p>`}
          <p>
            O link e o código valem por 1 hora. Se você não pediu isso, ignore
            este e-mail: sua senha continua a mesma.
          </p>`,
      }),
    );
  }

  async onModuleDestroy(): Promise<void> {
    await Promise.allSettled(this.inFlight);
  }

  private start(userId: string, send: () => Promise<unknown>): void {
    const sending = send()
      .catch((error: unknown) => {
        this.logger.error(
          `Could not send an account email to user ${userId}: ${error instanceof Error ? error.name : 'unknown error'}`,
        );
      })
      .finally(() => this.inFlight.delete(sending));
    this.inFlight.add(sending);
  }
}
