// ui-loop/audit.js - runs the existing click audit against a FRESH server on port 3000
// (the old audit scripts hard-code port 3000). Exit code 0 = every interactive click passed.
const { spawnSync } = require('child_process');
const { startServer } = require('./lib');

(async () => {
  const script = process.env.AUDIT_SCRIPT || 'interactive_click_audit.js';
  const server = await startServer(3000);
  const r = spawnSync(process.execPath, [script], { stdio: 'inherit', env: process.env });
  if (server) server.kill();
  process.exit(r.status === null ? 2 : r.status);
})().catch(e => { console.error('audit.js failed: ' + e.message); process.exit(2); });
