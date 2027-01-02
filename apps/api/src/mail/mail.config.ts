import type { ConfigService } from '@nestjs/config';
import { type MailModuleOptions, SmtpTransport } from '@nestjs/mail';

/**
 * SMTP from the environment (MAIL-01). `startTls` stays unset: the package picks `opportunistic`
 * for localhost (Mailpit) and `required` everywhere else.
 */
export function createMailOptions(config: ConfigService): MailModuleOptions {
  const user = config.get<string>('SMTP_USER');
  return {
    transport: new SmtpTransport({
      host: config.getOrThrow<string>('SMTP_HOST'),
      port: Number(config.getOrThrow<string>('SMTP_PORT')),
      ...(user && {
        auth: { user, pass: config.getOrThrow<string>('SMTP_PASSWORD') },
      }),
    }),
    from: config.getOrThrow<string>('MAIL_FROM'),
  };
}
