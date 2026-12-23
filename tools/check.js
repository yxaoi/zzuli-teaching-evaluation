'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const root = path.resolve(__dirname, '..');
const extension = path.join(root, 'extension');
const manifest = JSON.parse(fs.readFileSync(path.join(extension, 'manifest.json'), 'utf8'));
if (manifest.manifest_version !== 3) throw new Error('Manifest V3 is required.');
const referenced = [manifest.background.service_worker, manifest.action.default_popup, ...Object.values(manifest.icons), ...manifest.content_scripts.flatMap(script => script.js), 'popup.css', 'popup.js'];
for (const file of new Set(referenced)) {
  if (!fs.existsSync(path.join(extension, file))) throw new Error(`Missing extension asset: ${file}`);
}
for (const file of fs.readdirSync(extension).filter(file => file.endsWith('.js'))) {
  execFileSync(process.execPath, ['--check', path.join(extension, file)], { stdio: 'pipe' });
}
if (manifest.permissions.some(permission => !['storage'].includes(permission))) throw new Error('Unexpected permission.');
if (manifest.host_permissions.join() !== 'https://jwgl.zzuli.edu.cn/*') throw new Error('Unexpected host scope.');
console.log('Manifest, referenced assets, permissions and JavaScript syntax passed.');
