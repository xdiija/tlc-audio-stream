import {
  OBSERVE_REDACTED_KEYS,
  OBSERVE_SERVICE_ID,
} from '@src/observe.config.js';
import fs from 'fs';

describe('project name', () => {
  it('REN-01 package.json is named fakespotify', () => {
    const pkg = JSON.parse(fs.readFileSync('./package.json', 'utf8'));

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
