import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

// The tests run with apps/api as the working directory; the repository root is two levels up.
const ROOT = join(process.cwd(), '..', '..');

const read = async (path: string) =>
  JSON.parse(await readFile(join(ROOT, path), 'utf8')) as {
    name: string;
    private?: boolean;
    workspaces?: string[];
    scripts: Record<string, string>;
    dependencies?: Record<string, string>;
    devDependencies?: Record<string, string>;
    prisma?: { schema: string };
  };

/** The API's commands the root keeps, each run in the `api` workspace (monorepo-apps 1). */
const DELEGATED = [
  'build',
  'deploy',
  'start',
  'start:dev',
  'start:debug',
  'start:prod',
  'lint',
  'test',
  'test:watch',
  'test:cov',
  'test:debug',
  'test:e2e',
  'openapi',
  'prisma',
];

describe('Monorepo layout (AD-005, stage 2: monorepo-apps)', () => {
  it('monorepo-apps 1 the root is the private fakespotify package whose API commands run in the api workspace', async () => {
    const root = await read('package.json');

    expect(root.name).toBe('fakespotify');
    expect(root.private).toBe(true);
    expect(root.workspaces).toEqual(['apps/*']);
    for (const script of DELEGATED) {
      expect(root.scripts[script], script).toBe(`yarn workspace api ${script}`);
    }
    // prettier is the root's own dependency, so formatting runs there.
    expect(root.scripts.format).toBe('prettier --write "apps/api/src/**/*.ts"');
    expect(root.devDependencies).toEqual({ prettier: expect.any(String) });
    expect(root.dependencies).toBeUndefined();
  });

  it('monorepo-apps 2 apps/api is the api workspace with the API dependencies, scripts and Prisma schema', async () => {
    const api = await read('apps/api/package.json');

    expect(api.name).toBe('api');
    expect(api.scripts.build).toBe('nest build');
    expect(api.scripts['test:e2e']).toBe(
      'vitest run --config ./vitest.config.e2e.ts',
    );
    // Prisma's own postinstall generates from the repository root, which has no schema.
    expect(api.scripts.postinstall).toBe('prisma generate');
    expect(api.prisma).toEqual({ schema: 'database/schema.prisma' });
    expect(existsSync(join(ROOT, 'apps/api/database/schema.prisma'))).toBe(
      true,
    );
    expect(api.dependencies).toHaveProperty('@nestjs/core');
    expect(api.devDependencies).toHaveProperty('prisma');
  });

  it('monorepo-apps 6 apps/web is the web workspace, with dev on port 5173 and a static build', async () => {
    const web = await read('apps/web/package.json');

    expect(web.name).toBe('web');
    expect(web.scripts.dev).toBe('vite --port 5173 --strictPort');
    expect(web.scripts.build).toBe('vite build');
  });

  it('monorepo-apps 8 the root holds no file of either app', () => {
    for (const path of [
      'src',
      'test',
      'database',
      'web',
      'nest-cli.json',
      'tsconfig.json',
      'tsconfig.build.json',
      'vitest.config.ts',
      'vitest.config.e2e.ts',
      '.oxlintrc.json',
      '.env',
      '.env.example',
    ]) {
      expect(existsSync(join(ROOT, path)), path).toBe(false);
    }
  });
});
