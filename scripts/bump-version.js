#!/usr/bin/env node
// Increments js/config.js assetVersion (N -> N+1) and aligns app.html config.js?v= (N) atomically.
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const cfgPath = path.join(ROOT, 'js', 'config.js');
const appPath = path.join(ROOT, 'app.html');

const cfg = fs.readFileSync(cfgPath, 'utf8');
const m = cfg.match(/assetVersion:\s*'(\d+)'/);
if (!m) {
  console.error('No se encontró assetVersion en js/config.js');
  process.exit(1);
}

const current = parseInt(m[1], 10);
const next = current + 1;
const nextCfg = cfg.replace(/assetVersion:\s*'\d+'/, `assetVersion: '${next}'`);

const app = fs.readFileSync(appPath, 'utf8');
if (!/js\/config\.js\?v=\d+/.test(app)) {
  console.error('No se encontró js/config.js?v=N en app.html');
  process.exit(1);
}
const nextApp = app.replace(/js\/config\.js\?v=\d+/, `js/config.js?v=${current}`);

fs.writeFileSync(cfgPath, nextCfg, 'utf8');
fs.writeFileSync(appPath, nextApp, 'utf8');
console.log(`Versionado actualizado: assetVersion '${current}' -> '${next}' | app.html config.js?v=${current}`);
