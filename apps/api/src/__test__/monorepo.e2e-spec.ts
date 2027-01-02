import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

const read = async (path: string) =>
  JSON.parse(await readFile(join(process.cwd(), path), 'utf8')) as {
    name: string;
    workspaces?: string[];
    scripts: Record<string, string>;
  };

describe('Monorepo layout (AD-005, stage 1)', () => {
  it('MONO-01 lists web/ as a workspace while the API stays the root package with its scripts', async () => {
    const root = await read('package.json');
    const web = await read('web/package.json');

    expect(root.workspaces).toEqual(['web']);
    expect(root.name).toBe('fakespotify');
    for (const script of ['build', 'start:dev', 'test', 'test:e2e', 'lint']) {
      expect(root.scripts[script], script).toEqual(expect.any(String));
    }
    expect(root.scripts.build).toBe('nest build');
    expect(web.name).toBe('web');
  });

  it('MONO-02 the web workspace has dev on port 5173 and a static build', async () => {
    const web = await read('web/package.json');

    expect(web.scripts.dev).toBe('vite --port 5173 --strictPort');
    expect(web.scripts.build).toBe('vite build');
  });
});
