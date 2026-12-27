import { OBSERVE_SERVICE_ID } from '@src/observe.config.js';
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
});
