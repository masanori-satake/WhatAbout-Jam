import * as esbuild from 'esbuild';
import * as fs from 'node:fs';
import * as path from 'node:path';

const testMode = process.argv.includes('--test');
const watch = process.argv.includes('--watch');

if (testMode) {
  const testFiles = fs
    .readdirSync('test')
    .filter((f) => f.endsWith('.test.ts'))
    .map((f) => path.join('test', f));
  await esbuild.build({
    entryPoints: testFiles,
    outdir: 'dist-test',
    bundle: true,
    platform: 'node',
    format: 'cjs',
    target: 'node20',
    sourcemap: true,
  });
  console.log('test build done');
} else {
  const ctx = await esbuild.context({
    entryPoints: ['src/extension.ts'],
    outfile: 'dist/extension.js',
    bundle: true,
    platform: 'node',
    format: 'cjs',
    target: 'node20',
    external: ['vscode'],
    sourcemap: true,
  });
  if (watch) {
    await ctx.watch();
    console.log('watching...');
  } else {
    await ctx.rebuild();
    await ctx.dispose();
    console.log('build done');
  }
}
