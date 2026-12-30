import { build } from 'esbuild';
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';

const { outputFiles } = await build({
  entryPoints: ['admin/admin.js'], bundle: true, write: false, minify: true,
  format: 'iife', target: ['safari15', 'chrome95'], legalComments: 'inline',
});
const js = outputFiles[0].text;
const digest = createHash('sha256').update(js).digest('base64');
const policy = [
  "default-src 'none'", "script-src 'sha256-" + digest + "'",
  "style-src 'unsafe-inline' https://fonts.googleapis.com",
  "font-src https://fonts.gstatic.com data:", "img-src https: data: blob:",
  "connect-src https://firestore.googleapis.com https://firebasestorage.googleapis.com https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://firebaseinstallations.googleapis.com https://europe-west1-othmanforgaming.cloudfunctions.net",
  "base-uri 'none'", "form-action 'none'", "object-src 'none'",
].join('; ');
let html = await readFile('admin.html', 'utf8');
for (const name of ['admin', 'dashboard']) {
  const css = await readFile('admin/' + name + '.css', 'utf8');
  html = html.replace('<link rel="stylesheet" href="admin/' + name + '.css">', () => '<style>' + css + '</style>');
}
const logo = await readFile('../assets/brand.png', 'base64');
html = html.replace('<head>', '<head><meta http-equiv="Content-Security-Policy" content="' + policy + '">')
  .replaceAll('images/logo.jpg', 'data:image/png;base64,' + logo)
  .replace('<script type="module" src="admin/admin.js"></script>', () => '<script>' + js + '</script>');
if (!html.includes('<script>') || /<script[^>]+src=|href="\/"/.test(html)) throw Error('Unexpected external application resources');
await writeFile('../assets/panel.html', html);
