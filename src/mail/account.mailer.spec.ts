import { Logger } from '@nestjs/common';
import type { Mailer } from '@nestjs/mail';
import { AccountMailer } from '@src/mail/account.mailer.js';

describe('AccountMailer', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('SEC-02 logs a failed send with the user id only, never the address, link or code', async () => {
    const mailer = {
      send: vi
        .fn()
        .mockRejectedValue(new Error('smtp down for ana@example.com')),
    } as unknown as Mailer;
    const lines: string[] = [];
    vi.spyOn(Logger.prototype, 'error').mockImplementation((message) => {
      lines.push(String(message));
    });
    const accountMailer = new AccountMailer(mailer);

    accountMailer.sendPasswordReset({
      userId: 'user-1',
      email: 'ana@example.com',
      url: 'http://localhost:5173/reset-password?token=secret-token',
      code: '123456',
    });
    await accountMailer.onModuleDestroy();

    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain('user-1');
    for (const secret of ['ana@example.com', 'secret-token', '123456']) {
      expect(lines[0]).not.toContain(secret);
    }
  });

  it('MAIL-01 starts the send without holding up the request, and shutdown waits for it', async () => {
    let finish: () => void = () => undefined;
    const send = vi.fn(
      () => new Promise<void>((resolve) => (finish = resolve)),
    );
    const mailer = { send } as unknown as Mailer;
    const accountMailer = new AccountMailer(mailer);

    accountMailer.sendVerification({
      userId: 'user-1',
      email: 'ana@example.com',
      url: 'http://localhost:5173/verify-email?token=t',
    });
    let drained = false;
    const shutdown = accountMailer.onModuleDestroy().then(() => {
      drained = true;
    });
    await Promise.resolve();

    expect(drained).toBe(false);
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({
        to: 'ana@example.com',
        subject: 'Confirme seu e-mail',
      }),
    );
    finish();
    await shutdown;
    expect(drained).toBe(true);
  });
});
