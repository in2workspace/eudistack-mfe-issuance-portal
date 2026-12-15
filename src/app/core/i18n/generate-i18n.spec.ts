import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

/** EUD-408: scripts/generate-i18n.mjs, run in a scratch copy of the folders it reads and writes. */
describe('generate-i18n', () => {
  const script = resolve(__dirname, '../../../../scripts/generate-i18n.mjs');
  let dir: string;

  const writeTexts = (texts: Record<string, string>) => {
    rmSync(join(dir, 'src/assets/i18n'), { recursive: true, force: true });
    mkdirSync(join(dir, 'src/assets/i18n'), { recursive: true });
    for (const [name, content] of Object.entries(texts)) {
      writeFileSync(join(dir, 'src/assets/i18n', name), content);
    }
  };
  const run = () => spawnSync(process.execPath, [script], { cwd: dir, encoding: 'utf-8' });
  const version = () =>
    /I18N_VERSION = '([0-9a-f]+)'/.exec(readFileSync(join(dir, 'src/app/core/i18n/generated/i18n-version.ts'), 'utf-8'))?.[1];

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'eud-408-'));
  });

  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('AC-01: copies the texts to a folder named after their version and writes that version', () => {
    writeTexts({ 'es.json': '{"a":"Hola"}', 'en.json': '{"a":"Hello"}' });

    expect(run().status).toBe(0);

    const v = version();
    expect(v).toMatch(/^[0-9a-f]{16}$/);
    expect(readdirSync(join(dir, 'build/i18n'))).toEqual([v]);
    expect(readdirSync(join(dir, 'build/i18n', v!)).sort()).toEqual(['en.json', 'es.json']);
    expect(readFileSync(join(dir, 'build/i18n', v!, 'es.json'), 'utf-8')).toBe('{"a":"Hola"}');
  });

  it('AC-01: a change in any text gives a new version and drops the previous folder', () => {
    writeTexts({ 'es.json': '{"a":"Hola"}', 'en.json': '{"a":"Hello"}' });
    run();
    const before = version();

    writeTexts({ 'es.json': '{"a":"Hola","b":"Nuevo"}', 'en.json': '{"a":"Hello"}' });
    expect(run().status).toBe(0);

    const after = version();
    expect(after).not.toBe(before);
    expect(readdirSync(join(dir, 'build/i18n'))).toEqual([after]);
  });

  it('EC-01: the same texts keep the same version', () => {
    writeTexts({ 'es.json': '{"a":"Hola"}', 'en.json': '{"a":"Hello"}' });
    run();
    const first = version();

    run();

    expect(version()).toBe(first);
  });

  it('ES-01: a text file that is not valid JSON stops the build', () => {
    writeTexts({ 'es.json': '{"a":"Hola",}', 'en.json': '{"a":"Hello"}' });

    const result = run();

    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('es.json is not valid JSON');
    expect(existsSync(join(dir, 'src/app/core/i18n/generated/i18n-version.ts'))).toBe(false);
  });
});
