import { InMemoryMailTransport, SmtpTransport } from '@nestjs/mail';
import { AccountMailer } from '@src/mail/account.mailer.js';
import {
  OBSERVE_REDACTED_KEYS,
  OBSERVE_SERVICE_ID,
  skipObserveInstrumentation,
} from '@src/observe.config.js';
import fs from 'fs';

describe('project name', () => {
  it('REN-01 package.json is named fakespotify', () => {
    const pkg = JSON.parse(fs.readFileSync('../../package.json', 'utf8'));

    expect(pkg.name).toBe('fakespotify');
  });

  it('REN-02 ObserveModule is registered with serviceId fakespotify', () => {
    const appModule = fs.readFileSync('./src/app.module.ts', 'utf8');

    expect(OBSERVE_SERVICE_ID).toBe('fakespotify');
    expect(appModule).toMatch(/serviceId:\s*OBSERVE_SERVICE_ID/);
  });

  it('SEC-02 ObserveModule masks the password fields', () => {
    const appModule = fs.readFileSync('./src/app.module.ts', 'utf8');

    expect(OBSERVE_REDACTED_KEYS).toEqual(
      expect.arrayContaining([
        'password',
        'currentPassword',
        'newPassword',
        'passwordHash',
      ]),
    );
    expect(appModule).toMatch(
      /redaction:\s*\{\s*keys:\s*OBSERVE_REDACTED_KEYS\s*\}/,
    );
    expect(appModule).not.toMatch(/body:\s*true/);
  });
});

describe('Observe instrumentation', () => {
  it('leaves SmtpTransport unwrapped: its compiled private fields fail through the proxy', async () => {
    const smtp = new SmtpTransport({ host: 'localhost', port: 1025 });
    try {
      expect(skipObserveInstrumentation(smtp)).toBe(true);
    } finally {
      await smtp.close();
    }
  });

  it("still instruments the app's own providers and other transports", () => {
    expect(
      skipObserveInstrumentation(Object.create(AccountMailer.prototype)),
    ).toBe(false);
    expect(skipObserveInstrumentation(new InMemoryMailTransport())).toBe(false);
    expect(skipObserveInstrumentation(undefined)).toBe(false);
  });

  it('ObserveModule is registered with the skip', () => {
    const appModule = fs.readFileSync('./src/app.module.ts', 'utf8');

    expect(appModule).toMatch(
      /skipInstrumentation:\s*skipObserveInstrumentation/,
    );
  });
});
