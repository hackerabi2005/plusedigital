const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const root = path.resolve(__dirname, '..');
const crateDir = path.join(root, 'wasm', 'pulse-compute');
const manifestPath = path.join(crateDir, 'Cargo.toml');
const outFile = path.join(root, 'ui', 'pulse-compute.wasm');
const target = 'wasm32-unknown-unknown';
const skipTest = process.argv.includes('--no-test');

if (!skipTest) {
  console.log('[wasm:test] Running offline Rust unit tests...');
  execFileSync('cargo', ['test', '--offline', '--manifest-path', manifestPath], { stdio: 'inherit' });
}

console.log(`[wasm:build] Building pulse-compute (${target} --release)...`);
execFileSync('cargo', ['build', '--release', '--target', target, '--manifest-path', manifestPath], { stdio: 'inherit' });
const built = path.join(crateDir, 'target', target, 'release', 'pulse_compute.wasm');
fs.copyFileSync(built, outFile);
console.log(`Copied ${built} -> ${outFile} (${fs.statSync(outFile).size} bytes)`);
