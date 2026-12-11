// Renders a small picture of every built-in preset and writes them to
// js/modules/presetThumbs.js, which the preset gallery shows.
//
//   npm run build && npm run thumbs && npm run build
//
// Run it again after adding or changing a built-in preset. It opens the built
// app in headless Chrome, plays a made-up test track through each preset and
// photographs the result. Set CHROME to the browser's path if it isn't in
// the usual place.
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');
const page = path.join(root, 'tools', 'preset-thumbnails.html');
const output = path.join(root, 'js', 'modules', 'presetThumbs.js');
const chrome = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const PORT = 8791;

if (!fs.existsSync(path.join(dist, 'index.html'))) {
  console.error('Build the app first: npm run build');
  process.exit(1);
}

const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml' };
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'preset-thumbs-'));
let browser;

const finish = (code) => {
  browser?.kill();
  fs.rmSync(profile, { recursive: true, force: true });
  process.exit(code);
};

http.createServer((request, response) => {
  if (request.method === 'POST' && request.url === '/done') {
    const parts = [];
    request.on('data', (part) => parts.push(part));
    request.on('end', () => {
      response.end('ok');
      const { thumbs, error } = JSON.parse(Buffer.concat(parts).toString());
      if (error) {
        console.error(error);
        finish(1);
      }
      const lines = Object.entries(thumbs).map(([name, picture]) => `  ${JSON.stringify(name)}: ${JSON.stringify(picture)},`);
      fs.writeFileSync(output, `// Made by tools/preset-thumbnails.mjs (npm run thumbs). Don't edit by hand.\n// A small picture of each built-in preset, for the preset gallery.\nexport const PRESET_THUMBS = {\n${lines.join('\n')}\n};\n`);
      console.log(`Wrote ${lines.length} pictures to ${path.relative(root, output)} (${Math.round(fs.statSync(output).size / 1024)} KB)`);
      finish(0);
    });
    return;
  }
  const url = request.url.split('?')[0];
  const file = url === '/thumbnails.html' ? page : path.join(dist, url === '/' ? 'index.html' : url);
  fs.readFile(file, (error, data) => {
    if (error) {
      response.writeHead(404);
      response.end();
      return;
    }
    response.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream' });
    response.end(data);
  });
}).listen(PORT, '127.0.0.1', () => {
  browser = spawn(chrome, [
    '--headless=new', `--user-data-dir=${profile}`, '--no-first-run', '--mute-audio',
    '--autoplay-policy=no-user-gesture-required', '--window-size=1500,950', '--force-device-scale-factor=1',
    `http://127.0.0.1:${PORT}/thumbnails.html`,
  ], { stdio: 'ignore' });
  browser.on('error', (error) => {
    console.error(`Couldn't start the browser at ${chrome}: ${error.message}`);
    finish(1);
  });
});

setTimeout(() => {
  console.error('Gave up after three minutes.');
  finish(1);
}, 180000);
