import { ConfigService } from '@nestjs/config';
import { Mailer, MailModule } from '@nestjs/mail';
import { Test } from '@nestjs/testing';
import { createMailOptions } from '@src/mail/mail.config.js';
import fs from 'fs';
import { createServer, type AddressInfo, type Server } from 'net';

/** A minimal SMTP server that records the envelope of each message it accepts. */
function startSmtpServer(): Promise<{
  server: Server;
  port: number;
  envelopes: { from: string; to: string[] }[];
  logins: string[];
}> {
  const envelopes: { from: string; to: string[] }[] = [];
  const logins: string[] = [];
  const server = createServer((socket) => {
    let current = { from: '', to: [] as string[] };
    let inData = false;
    socket.write('220 test ESMTP\r\n');
    let buffer = '';
    socket.on('data', (chunk) => {
      buffer += chunk.toString();
      let index: number;
      while ((index = buffer.indexOf('\r\n')) >= 0) {
        const line = buffer.slice(0, index);
        buffer = buffer.slice(index + 2);
        if (inData) {
          if (line === '.') {
            inData = false;
            envelopes.push(current);
            current = { from: '', to: [] };
            socket.write('250 OK queued\r\n');
          }
          continue;
        }
        const command = line.toUpperCase();
        if (command.startsWith('EHLO') || command.startsWith('HELO')) {
          socket.write('250-test\r\n250 AUTH PLAIN\r\n');
        } else if (command.startsWith('AUTH PLAIN ')) {
          logins.push(Buffer.from(line.slice(11), 'base64').toString());
          socket.write('235 authenticated\r\n');
        } else if (command.startsWith('MAIL FROM:')) {
          current.from = line.slice(10).trim();
          socket.write('250 OK\r\n');
        } else if (command.startsWith('RCPT TO:')) {
          current.to.push(line.slice(8).trim());
          socket.write('250 OK\r\n');
        } else if (command === 'DATA') {
          inData = true;
          socket.write('354 go ahead\r\n');
        } else if (command === 'QUIT') {
          socket.end('221 bye\r\n');
        } else {
          socket.write('250 OK\r\n');
        }
      }
    });
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () =>
      resolve({
        server,
        port: (server.address() as AddressInfo).port,
        envelopes,
        logins,
      }),
    );
  });
}

describe('createMailOptions', () => {
  it('MAIL-01 sends through the SMTP server of SMTP_HOST and SMTP_PORT, from MAIL_FROM', async () => {
    const smtp = await startSmtpServer();
    const config = new ConfigService({
      SMTP_HOST: 'localhost',
      SMTP_PORT: String(smtp.port),
      MAIL_FROM: 'fakeSpotify <no-reply@fakespotify.local>',
    });
    const module = await Test.createTestingModule({
      imports: [
        MailModule.forRootAsync({
          useFactory: () => createMailOptions(config),
        }),
      ],
    }).compile();

    try {
      await module.get(Mailer).send({
        to: 'ana@example.com',
        subject: 'Teste',
        text: 'Olá',
      });

      expect(smtp.envelopes).toEqual([
        { from: '<no-reply@fakespotify.local>', to: ['<ana@example.com>'] },
      ]);
    } finally {
      await module.close();
      smtp.server.close();
    }
  });

  it('MAIL-01 signs in with SMTP_USER and SMTP_PASSWORD when they are set', async () => {
    const smtp = await startSmtpServer();
    const config = new ConfigService({
      SMTP_HOST: 'localhost',
      SMTP_PORT: String(smtp.port),
      SMTP_USER: 'mailer',
      SMTP_PASSWORD: 'secret',
      MAIL_FROM: 'no-reply@example.com',
    });
    const module = await Test.createTestingModule({
      imports: [
        MailModule.forRootAsync({
          useFactory: () => createMailOptions(config),
        }),
      ],
    }).compile();

    try {
      await module.get(Mailer).send({
        to: 'bia@example.com',
        subject: 'Teste',
        text: 'Olá',
      });

      expect(smtp.logins).toEqual(['\u0000mailer\u0000secret']);
      expect(smtp.envelopes).toEqual([
        { from: '<no-reply@example.com>', to: ['<bia@example.com>'] },
      ]);
    } finally {
      await module.close();
      smtp.server.close();
    }
  });
});

describe('docker-compose.yml', () => {
  it('MAIL-02 runs Mailpit with SMTP on 1025 and the inbox on 8025', () => {
    const compose = fs.readFileSync('../../docker-compose.yml', 'utf8');
    const service = compose
      .split(/\n  (?=\S)/)
      .find((block) => block.startsWith('mailpit:'));

    expect(service).toBeDefined();
    expect(service).toContain('image: axllent/mailpit');
    expect(service).toContain("'1025:1025'");
    expect(service).toContain("'8025:8025'");
  });
});
