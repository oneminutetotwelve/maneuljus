import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
const types = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/style.css': ['style.css', 'text/css; charset=utf-8'],
  '/app.js': ['app.js', 'text/javascript; charset=utf-8'],
  '/runners.png': ['runners.png', 'image/png'],
  '/runner_c.png': ['runner_c.png', 'image/png'],
  '/cry-faces.webp': ['cry-faces.webp', 'image/webp'],
};
const assets = {};
for (const [url, [path, type]] of Object.entries(types)) {
  assets[url] = [type, (await readFile('web/' + path)).toString('base64')];
}
await mkdir('dist/server', { recursive: true });
await mkdir('dist/.openai', { recursive: true });
await cp('.openai/hosting.json', 'dist/.openai/hosting.json');
await cp('drizzle', 'dist/drizzle', { recursive: true });
await writeFile('dist/server/index.js', 'const assets = ' + JSON.stringify(assets) + ';\n' + await readFile('worker/index.js', 'utf8'));

