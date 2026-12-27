import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const suites = (await readdir('tests')).filter(name => /^test_.*\.mjs$/.test(name));
const outdir = await mkdtemp(join(tmpdir(), 'notesheet-tests-'));
try {
  await build({
    entryPoints: suites.map(name => join('tests', name)),
    outdir,
    bundle: true,
    platform: 'node',
    format: 'esm',
    outExtension: { '.js': '.mjs' },
    alias: { obsidian: './tests/mock_obsidian.js' }
  });
  for (const suite of suites) {
    execFileSync(process.execPath, [join(outdir, suite)], { stdio: 'inherit' });
  }
} finally {
  await rm(outdir, { recursive: true, force: true });
}
