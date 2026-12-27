import { copyFile, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { build } from 'esbuild';

const outdir = 'dist/web';
await mkdir(outdir, { recursive: true });
const { metafile } = await build({
  entryPoints: { app: 'src/web/main.ts' },
  bundle: true,
  platform: 'browser',
  format: 'esm',
  target: 'es2022',
  outdir,
  entryNames: '[name]-[hash]',
  minify: true,
  metafile: true,
  loader: { '.woff': 'file', '.woff2': 'file', '.ttf': 'file' },
  assetNames: 'fonts/[name]-[hash]'
});
const bundle = Object.entries(metafile.outputs).find(([, output]) => output.entryPoint === 'src/web/main.ts');
if (!bundle?.[1].cssBundle) throw new Error('Expected JavaScript and CSS for the Notesheet entry point.');
const index = (await readFile('web/index.html', 'utf8'))
  .replace('./app.js', `./${basename(bundle[0])}`)
  .replace('./app.css', `./${basename(bundle[1].cssBundle)}`);
await writeFile(`${outdir}/index.html`, index);

// Keep the notices for the libraries distributed in the compiled site.
const dependencies = new Set();
for (const input of Object.keys(metafile.inputs)) {
  const directory = /^(.*node_modules\/((?:@[^/]+\/)?[^/]+))\//.exec(input)?.[1];
  if (directory) dependencies.add(directory);
}
const notices = await Promise.all([...dependencies].sort().map(async directory => {
  const files = await readdir(directory);
  const names = files.filter(name => /^(?:license|licence|copying|notice|ofl)(?:[.-].+)?$/i.test(name)).sort();
  return Promise.all(names.map(async name => {
    const source = await readFile(join(directory, name), 'utf8');
    return `${directory.replace(/^.*node_modules\//, '')} — ${name}\n\n${source.trimEnd()}`;
  }));
}));
await copyFile('LICENSE', `${outdir}/LICENSE.txt`);
await writeFile(`${outdir}/THIRD-PARTY-NOTICES.txt`, notices.flat().join('\n\n---\n\n') + '\n');
