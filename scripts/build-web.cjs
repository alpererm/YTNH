#!/usr/bin/env node
// Builds the browser version: one self-contained HTML file to open from disk (dist/ytnh-web.html).
// It combines the same source files as the desktop build (src-tauri/build.rs), but loads web-bridge.js
// (libraries in the browser and .ytnh files through ytnh-core.js and sql.js) instead of the desktop bridge.
'use strict';
const fs = require('node:fs'), path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = name => fs.readFileSync(path.join(root, name), 'utf8');
const out = path.resolve(root, process.argv[2] || 'dist/ytnh-web.html');

function inlineScript(name) {
  const code = read(name);
  if (/<\/script/i.test(code)) throw new Error(`${name} contains </script and can't be inlined`);
  return `<script>${code}</script>`;
}
let html = read('app.html');
html = html.replace(/<script src="([^"]+)"><\/script>/g, (_, name) => inlineScript(name));
html = html.replace(/<link rel="stylesheet" href="([^"]+)">/g, (_, name) => `<style>${read(name)}</style>`);
if (/<script src=|<link rel="stylesheet"/.test(html)) throw new Error('A script or stylesheet was left unlinked');

const marker = '<script>"use strict";';
if (!html.includes(marker)) throw new Error('Expected the shared app script marker');
// Library files: SQLite (sql.js, with its WebAssembly inside the page) and the port of the desktop's library code.
const wasm = fs.readFileSync(path.join(root, 'vendor/sqljs/sql-wasm.wasm')).toString('base64');
html = html.replace(marker, `<script>window.YTNH_SQL_WASM="${wasm}";</script>` + inlineScript('vendor/sqljs/sql-wasm.js') + inlineScript('ytnh-core.js') + inlineScript('web-bridge.js') + marker);

// Nothing in the file may load or send anything over the network: everything it needs is inside it.
const csp = "default-src 'none'; script-src 'unsafe-inline' 'wasm-unsafe-eval'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src data: blob:; connect-src 'none'; object-src 'none'; frame-src 'none'; base-uri 'none'; form-action 'none'";
html = html.replace('<meta charset="UTF-8">', `<meta charset="UTF-8"><meta http-equiv="Content-Security-Policy" content="${csp}">`);
html = html.replace('<html lang="en">', '<html lang="en" data-build="web">');

fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, html);
console.log(`Wrote ${path.relative(root, out)} (${(html.length / 1048576).toFixed(2)} MB)`);
