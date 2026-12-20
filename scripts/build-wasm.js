const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const root = path.resolve(__dirname, '..');
const crateDir = path.join(root, 'wasm', 'pulse-compute');
const outFile = path.join(root, 'ui', 'pulse-compute.wasm');
const target = 'wasm32-unknown-unknown';

execFileSync('cargo', ['build', '--release', '--target', target, '--manifest-path', path.join(crateDir, 'Cargo.toml')], { stdio: 'inherit' });
const built = path.join(crateDir, 'target', target, 'release', 'pulse_compute.wasm');
fs.copyFileSync(built, outFile);
console.log(`Copied ${built} -> ${outFile} (${fs.statSync(outFile).size} bytes)`);
