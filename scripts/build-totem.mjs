// Compile the Totem tools (totem/) into static/totem/, which Hugo copies as is.
// Runs after `npm install`; use `npm run totem` after an edit, or `npm run totem:watch` while working.
import { existsSync } from 'node:fs';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';
import { compile, compileModule } from 'svelte/compiler';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const outdir = path.join(root, 'static/totem');

// Totem's artwork has its palette baked in. Swap it for the site's neutrals, and its mint for a plain green.
// Keep these in step with the --tt-* values in assets/css/extended/totem.css.
const palette = {
    '#07070a': '#161616', '#101015': '#1f1f1f', '#3c3c44': '#3f3f42', '#8a8a92': '#939397',
    '#ecebe6': '#ece9e6', '#3ee0a8': '#7fd069', '#ff5c5c': '#ff6b63',
};
const recolor = svg => svg
    .replace(/#[0-9a-f]{6}/gi, hex => palette[hex.toLowerCase()] ?? hex)
    .replace(/ id="[^"]*"/g, '')
    .replace(/>\s+</g, '><')
    .trim();

const svelte = {
    name: 'svelte',
    setup(build) {
        const dev = false;
        build.onLoad({ filter: /\.svelte$/ }, async ({ path: file }) => {
            const { js, warnings } = compile(await readFile(file, 'utf8'), { filename: file, generate: 'client', css: 'injected', dev });
            // Mount-time props are read once on purpose, so skip that hint.
            const own = /node_modules|totem.examples/.test(file) ? [] : warnings.filter(w => w.code !== 'state_referenced_locally');
            return { contents: js.code, loader: 'js', warnings: own.map(w => ({ text: `${w.code}: ${w.message}`, location: { file, line: w.start?.line } })) };
        });
        build.onLoad({ filter: /\.svelte\.[jt]s$/ }, async ({ path: file }) => {
            let source = await readFile(file, 'utf8');
            if (file.endsWith('.ts')) source = (await esbuild.transform(source, { loader: 'ts', target: 'esnext' })).code;
            const { js } = compileModule(source, { filename: file, generate: 'client', dev });
            return { contents: js.code, loader: 'js' };
        });
        // TypeScript sources import each other as ".js".
        build.onResolve({ filter: /^\.{1,2}\/.*\.js$/ }, async ({ path: file, resolveDir }) => {
            const ts = path.resolve(resolveDir, file).replace(/\.js$/, '.ts');
            return resolveDir.includes('node_modules') || !existsSync(ts) ? undefined : { path: ts };
        });
        build.onLoad({ filter: /\.svg$/ }, async ({ path: file }) => {
            const svg = recolor(await readFile(file, 'utf8')).replace(/"/g, "'");
            const url = 'data:image/svg+xml,' + svg.replace(/[%#<>\\]/g, encodeURIComponent);
            return { contents: `export default ${JSON.stringify(url)}`, loader: 'js' };
        });
    },
};

const options = {
    entryPoints: [path.join(root, 'totem/totem.js')],
    outdir,
    bundle: true,
    splitting: true,
    format: 'esm',
    target: 'es2022',
    minify: true,
    legalComments: 'none',
    banner: { js: '/*! Includes TOTEMui, (c) 2026 Iltimas Doha, and Svelte, both MIT licensed. See /totem/licenses.txt */' },
    chunkNames: 'chunks/[name]-[hash]',
    conditions: ['svelte', 'browser', 'production'],
    plugins: [svelte],
    logLevel: 'warning',
    metafile: true,
    absWorkingDir: root,
};

// Old chunks have other hashes, so clear them first.
await rm(outdir, { recursive: true, force: true });
await mkdir(outdir, { recursive: true });
const licenses = ['@totemui/svelte/LICENSE', 'svelte/LICENSE.md'].map(file => readFile(path.join(root, 'node_modules', file), 'utf8'));
await writeFile(path.join(outdir, 'licenses.txt'), (await Promise.all(licenses)).join('\n\n----\n\n'));

if (process.argv.includes('--watch')) {
    const context = await esbuild.context(options);
    await context.watch();
    console.log('Watching totem/ ...');
} else {
    const { metafile } = await esbuild.build(options);
    const files = Object.values(metafile.outputs);
    console.log(`Built static/totem: ${files.length} files, ${Math.round(files.reduce((sum, f) => sum + f.bytes, 0) / 1024)} KB`);
}
