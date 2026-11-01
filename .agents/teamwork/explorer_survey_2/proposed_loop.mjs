#!/usr/bin/env node
/**
 * @file loop.mjs
 * @description Mode A Autonomous Self-Looping Driver for Claude Code & UI_EVOLVE.
 * Manages the complete iteration lifecycle:
 *  - Dev server lifecycle (spawn, health check, restart, graceful cleanup)
 *  - Iteration execution loop (driving Claude Code CLI with bounded timeouts)
 *  - Quality gate validation (`node gate.mjs`)
 *  - Rubric score updates (`node score.mjs`)
 *  - Crash quarantine & rollback on failure (`node revert.mjs`)
 *  - Git staging, commit, and state ledger updates (`STATE.md`, `BACKLOG.md`, `LOG.md`)
 */

import process from 'node:process';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { spawn, execSync } from 'node:child_process';

/**
 * Print CLI Help
 */
function printHelp() {
  console.log(`
Usage: node loop.mjs [options]

Mode A Autonomous Self-Looping Driver for UI_EVOLVE

Options:
  --iterations <N>        Maximum loop iterations to execute (default: 10)
  --goal "<text>"         High-level objective or specific focus unit
  --timeout <ms>          Per-iteration execution timeout in ms (default: 600000 [10m])
  --max-retries <N>       Consecutive gate failure threshold before halt (default: 3)
  --dev-server-cmd <cmd>  Command to launch dev server (default: node server.js)
  --dev-server-url <url>  Health check URL for dev server (default: http://localhost:3000)
  --claude-cmd <cmd>      Command to invoke Claude Code (default: claude)
  --dry-run               Simulate loop execution without invoking Claude or git commit
  --help, -h              Show this help message
`);
}

/**
 * Executes a shell command synchronously and returns stdout.
 * @param {string} cmd
 * @param {object} opts
 * @returns {string}
 */
function run(cmd, opts = {}) {
  try {
    return execSync(cmd, {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      ...opts
    }).trim();
  } catch (err) {
    if (opts.allowFail) return '';
    throw new Error(`Command failed: ${cmd}\n${err.stderr || err.message}`);
  }
}

/**
 * Health check helper: polls an HTTP endpoint
 * @param {string} urlString
 * @param {number} timeoutMs
 * @returns {Promise<boolean>}
 */
function pingUrl(urlString, timeoutMs = 2000) {
  return new Promise(resolve => {
    try {
      const parsed = new URL(urlString);
      const req = http.request({
        hostname: parsed.hostname,
        port: parsed.port || 80,
        path: parsed.pathname || '/',
        method: 'GET',
        timeout: timeoutMs
      }, res => {
        // Any HTTP response means the server process is listening
        resolve(res.statusCode >= 200 && res.statusCode < 500);
      });

      req.on('error', () => resolve(false));
      req.on('timeout', () => {
        req.destroy();
        resolve(false);
      });
      req.end();
    } catch (e) {
      resolve(false);
    }
  });
}

/**
 * Dev Server Manager Class
 */
class DevServerManager {
  constructor(cmd, url, logDir) {
    this.cmd = cmd || 'node server.js';
    this.url = url || 'http://localhost:3000';
    this.logDir = logDir || '.claude/logs';
    this.child = null;
    this.logStream = null;
  }

  async isHealthy() {
    return await pingUrl(this.url, 1500);
  }

  async waitForHealthy(maxAttempts = 30, intervalMs = 1000) {
    for (let i = 1; i <= maxAttempts; i++) {
      if (await this.isHealthy()) {
        return true;
      }
      await new Promise(r => setTimeout(r, intervalMs));
    }
    return false;
  }

  async start() {
    console.log(`[DEV SERVER] Checking if dev server is already running at ${this.url}...`);
    if (await this.isHealthy()) {
      console.log('[DEV SERVER] Existing server instance detected and healthy.');
      return true;
    }

    console.log(`[DEV SERVER] Spawning server process: "${this.cmd}"...`);
    fs.mkdirSync(this.logDir, { recursive: true });
    const logFile = path.join(this.logDir, 'dev_server.log');
    this.logStream = fs.createWriteStream(logFile, { flags: 'a' });

    const isWindows = process.platform === 'win32';
    this.child = spawn(this.cmd, {
      shell: true,
      stdio: ['ignore', 'pipe', 'pipe'],
      detached: !isWindows
    });

    this.child.stdout.pipe(this.logStream);
    this.child.stderr.pipe(this.logStream);

    this.child.on('exit', (code, sig) => {
      console.log(`[DEV SERVER] Process exited (code: ${code}, signal: ${sig})`);
      this.child = null;
    });

    const ready = await this.waitForHealthy(30, 1000);
    if (!ready) {
      console.error('[DEV SERVER] Failed to become healthy within 30 seconds.');
      await this.stop();
      return false;
    }

    console.log('[DEV SERVER] Dev server is healthy and accepting traffic.\n');
    return true;
  }

  async stop() {
    if (!this.child && !(await this.isHealthy())) return;

    console.log('[DEV SERVER] Stopping dev server process...');
    if (this.child) {
      try {
        if (process.platform === 'win32') {
          execSync(`taskkill /pid ${this.child.pid} /T /F`, { stdio: 'ignore' });
        } else {
          this.child.kill('SIGTERM');
        }
      } catch (e) {
        // Ignore kill errors
      }
      this.child = null;
    }

    if (this.logStream) {
      this.logStream.end();
      this.logStream = null;
    }

    // Wait for port release
    for (let i = 0; i < 10; i++) {
      if (!(await this.isHealthy())) break;
      await new Promise(r => setTimeout(r, 500));
    }
    console.log('[DEV SERVER] Server stopped cleanly.');
  }

  async restart() {
    console.log('[DEV SERVER] Restarting dev server...');
    await this.stop();
    return await this.start();
  }
}

/**
 * State & Backlog Helpers
 */
function readBacklogNextUnit() {
  const backlogPath = path.resolve(process.cwd(), 'BACKLOG.md');
  if (!fs.existsSync(backlogPath)) {
    return { id: 'BOOTSTRAP', title: 'Phase 0 Bootstrap & Environment Setup', files: [] };
  }

  const content = fs.readFileSync(backlogPath, 'utf8');
  // Match next PENDING task row in table: | id | title | files | PENDING |
  const pendingMatch = content.match(/\|\s*([A-Za-z0-9_-]+)\s*\|\s*([^|]+)\|\s*([^|]+)\|\s*PENDING\s*\|/i);
  if (pendingMatch) {
    return {
      id: pendingMatch[1].trim(),
      title: pendingMatch[2].trim(),
      files: pendingMatch[3].trim().split(',').map(s => s.trim())
    };
  }

  return { id: 'GENERAL_REPAIR', title: 'Iterative Refinement & Polish', files: [] };
}

function updateBacklogStatus(unitId, newStatus) {
  const backlogPath = path.resolve(process.cwd(), 'BACKLOG.md');
  if (!fs.existsSync(backlogPath)) return;

  let content = fs.readFileSync(backlogPath, 'utf8');
  const unitRegex = new RegExp(`(\\|\\s*${unitId}\\s*\\|[^|]+\\|[^|]+\\|)\\s*(PENDING|IN_PROGRESS|FAILED|DONE)\\s*(\\|)`, 'i');
  if (unitRegex.test(content)) {
    content = content.replace(unitRegex, `$1 ${newStatus} $3`);
    fs.writeFileSync(backlogPath, content, 'utf8');
  }
}

function updateStateFile(iteration, status, unitId) {
  const statePath = path.resolve(process.cwd(), 'STATE.md');
  const timestamp = new Date().toISOString();
  const stateTemplate = `# AUTONOMOUS LOOP RUNTIME STATE (STATE.md)

- **Current Iteration**: ${iteration}
- **Last Updated**: ${timestamp}
- **Active Focus Unit**: ${unitId}
- **Engine Status**: ${status}

## Recent Checkpoint
- Gate Status: ${status === 'PASS' ? 'PASSED' : status}
- Execution Mode: Mode A Unattended Autonomous Looping
`;
  fs.writeFileSync(statePath, stateTemplate, 'utf8');
}

function appendLog(iteration, unitId, status, details) {
  const logPath = path.resolve(process.cwd(), 'LOG.md');
  const timestamp = new Date().toISOString();
  const entry = `| ${timestamp} | Iteration ${iteration} | \`${unitId}\` | **${status}** | ${details} |\n`;

  if (!fs.existsSync(logPath)) {
    const header = `# AUTONOMOUS EXECUTION AUDIT LOG (LOG.md)\n\n| Timestamp | Iteration | Unit | Verdict | Details |\n|---|---|---|---|---|\n`;
    fs.writeFileSync(logPath, header + entry, 'utf8');
  } else {
    fs.appendFileSync(logPath, entry, 'utf8');
  }
}

/**
 * Main Autonomous Self-Loop Driver
 */
export async function runAutonomousLoop(options = {}) {
  const maxIterations = options.iterations || 10;
  const goal = options.goal || 'Complete Full Modernization of Dental Clinic UI';
  const timeoutMs = options.timeout || 600000;
  const maxRetries = options.maxRetries || 3;
  const dryRun = Boolean(options.dryRun);
  const devServerCmd = options.devServerCmd || 'node server.js';
  const devServerUrl = options.devServerUrl || 'http://localhost:3000';
  const claudeCmd = options.claudeCmd || 'claude';

  console.log('====================================================');
  console.log('   UI_EVOLVE AUTONOMOUS SELF-LOOPING DRIVER (MODE A)  ');
  console.log('====================================================');
  console.log(`Max Iterations: ${maxIterations}`);
  console.log(`Goal:           ${goal}`);
  console.log(`Timeout:        ${timeoutMs / 1000}s per iteration`);
  console.log(`Max Retries:    ${maxRetries} consecutive failures`);
  console.log(`Dev Server:     ${devServerCmd} -> ${devServerUrl}`);
  console.log(`Dry Run:        ${dryRun}\n`);

  const server = new DevServerManager(devServerCmd, devServerUrl, '.claude/logs');

  // Register clean shutdown on exit signals
  const cleanup = async () => {
    console.log('\n[SHUTDOWN] Cleaning up autonomous loop resources...');
    await server.stop();
    process.exit(0);
  };
  process.on('SIGINT', cleanup);
  process.on('SIGTERM', cleanup);

  // 1. Launch Dev Server
  const serverStarted = await server.start();
  if (!serverStarted) {
    console.error('[FATAL] Dev server failed to start. Aborting loop.');
    process.exit(1);
  }

  let consecutiveFailures = 0;

  try {
    for (let iter = 1; iter <= maxIterations; iter++) {
      console.log(`\n======================================================`);
      console.log(` >>> ITERATION ${iter} OF ${maxIterations} STARTING `);
      console.log(`======================================================`);

      const nextUnit = readBacklogNextUnit();
      console.log(`Focus Unit:    [${nextUnit.id}] ${nextUnit.title}`);
      console.log(`Target Files:  ${nextUnit.files.join(', ') || 'All appropriate'}`);

      updateStateFile(iter, 'RUNNING', nextUnit.id);
      updateBacklogStatus(nextUnit.id, 'IN_PROGRESS');

      // Construct Iteration Prompt
      const iterationPrompt = `
You are an autonomous UI modernization engineer executing Iteration ${iter} of ${maxIterations}.
Active Focus Unit: [${nextUnit.id}] - ${nextUnit.title}
Target Files: ${nextUnit.files.join(', ') || 'Repository views & styles'}

Requirements:
1. Make surgical changes satisfying the acceptance criteria for this focus unit.
2. Adhere strictly to WCAG 2.2 AA standards (contrast >= 4.5:1, targets >= 44px on mobile, <main>, one <h1>).
3. Preserve 100% legacy DOM IDs, form field names, and AJAX payloads.
4. Keep all asset loading hermetic (no external CDNs, fonts, or images).
5. When finished, ensure all tests pass cleanly.
`.trim();

      // 2. Execute Iteration via Claude Code CLI (or simulate in dry-run)
      if (dryRun) {
        console.log('[DRY-RUN] Simulating Claude Code execution...');
        await new Promise(r => setTimeout(r, 1000));
      } else {
        console.log(`[CLAUDE CODE] Dispatching iteration task via ${claudeCmd}...`);
        fs.mkdirSync('.claude/logs', { recursive: true });
        const iterLogPath = path.join('.claude/logs', `iter_${iter}_claude.log`);

        try {
          // Invoking claude in non-interactive print mode with prompt
          run(`${claudeCmd} -p "${iterationPrompt.replace(/"/g, '\\"')}" --dangerously-skip-permissions > "${iterLogPath}" 2>&1`, {
            timeout: timeoutMs
          });
        } catch (claudeErr) {
          console.warn(`[WARN] Claude Code execution returned error or timed out: ${claudeErr.message}`);
        }
      }

      // 3. Pre-Commit Quality Gate Validation
      console.log('\n[GATE] Running quality gate validation (node gate.mjs)...');
      updateStateFile(iter, 'GATING', nextUnit.id);

      let gatePassed = false;
      let gateReport = null;

      try {
        const gateOutput = run(`node gate.mjs --iteration ${iter} --unit "${nextUnit.id}"`);
        gatePassed = true;
      } catch (gateErr) {
        gatePassed = false;
        console.error(`[GATE FAILED] Quality gate validation failed:\n${gateErr.message}`);
      }

      // 4. Decision Branch: Pass vs Fail
      if (gatePassed) {
        console.log('\n[VERDICT: PASS] Quality gate passed with zero defects!');
        consecutiveFailures = 0;

        // Update Rubric Scores
        console.log('[SCORE] Updating multi-dimensional rubric scores (node score.mjs)...');
        run(`node score.mjs --iteration ${iter}`);

        // Commit to Git
        if (!dryRun) {
          console.log('[GIT] Staging changes and committing to branch...');
          run('git add .');
          run(`git commit -m "loop(iter-${iter}): verified [${nextUnit.id}] - gate pass"`, { allowFail: true });
          const commitSha = run('git rev-parse HEAD', { allowFail: true }) || 'UNKNOWN';
          console.log(`[GIT] Progress committed: SHA ${commitSha.slice(0, 8)}`);
        }

        updateBacklogStatus(nextUnit.id, 'DONE');
        updateStateFile(iter, 'PASS', nextUnit.id);
        appendLog(iter, nextUnit.id, 'PASS', 'Gate passed all 5 validation stages cleanly.');

      } else {
        // Gate Failed: Trigger Crash Quarantine & Rollback
        consecutiveFailures++;
        console.warn(`\n[VERDICT: FAIL] Gate failure detected (consecutive failures: ${consecutiveFailures}/${maxRetries})`);
        updateStateFile(iter, 'ROLLBACK', nextUnit.id);

        console.log('[QUARANTINE] Executing crash forensics & rollback (node revert.mjs)...');
        run(`node revert.mjs --iteration ${iter} --reason "Quality gate validation failure at Iteration ${iter}"`);

        updateBacklogStatus(nextUnit.id, 'FAILED');
        appendLog(iter, nextUnit.id, 'ROLLBACK', `Reverted uncommitted changes after gate failure. Quarantine archived.`);

        // Check if consecutive failure threshold exceeded
        if (consecutiveFailures >= maxRetries) {
          console.error(`\n[FATAL ESCALATION] Exceeded ${maxRetries} consecutive failures. Halting autonomous loop.`);
          updateStateFile(iter, 'HALTED_ESCALATION', nextUnit.id);
          break;
        }

        // Restart dev server to clear any hung state
        await server.restart();
      }
    }
  } finally {
    await server.stop();
  }

  console.log('\n====================================================');
  console.log('   AUTONOMOUS SELF-LOOP COMPLETED OR HALTED           ');
  console.log('====================================================\n');
}

// CLI entry point
async function main() {
  const args = process.argv.slice(2);

  if (args.includes('--help') || args.includes('-h')) {
    printHelp();
    process.exit(0);
  }

  const options = {
    iterations: 10,
    goal: 'Modernize legacy dental clinic UI across all 16 routes',
    timeout: 600000,
    maxRetries: 3,
    devServerCmd: 'node server.js',
    devServerUrl: 'http://localhost:3000',
    claudeCmd: 'claude',
    dryRun: false
  };

  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--iterations' && args[i + 1]) {
      options.iterations = parseInt(args[i + 1], 10) || 10;
      i++;
    } else if (args[i] === '--goal' && args[i + 1]) {
      options.goal = args[i + 1];
      i++;
    } else if (args[i] === '--timeout' && args[i + 1]) {
      options.timeout = parseInt(args[i + 1], 10) || 600000;
      i++;
    } else if (args[i] === '--max-retries' && args[i + 1]) {
      options.maxRetries = parseInt(args[i + 1], 10) || 3;
      i++;
    } else if (args[i] === '--dev-server-cmd' && args[i + 1]) {
      options.devServerCmd = args[i + 1];
      i++;
    } else if (args[i] === '--dev-server-url' && args[i + 1]) {
      options.devServerUrl = args[i + 1];
      i++;
    } else if (args[i] === '--claude-cmd' && args[i + 1]) {
      options.claudeCmd = args[i + 1];
      i++;
    } else if (args[i] === '--dry-run') {
      options.dryRun = true;
    }
  }

  try {
    await runAutonomousLoop(options);
    process.exit(0);
  } catch (err) {
    console.error('[FATAL LOOP ERROR]', err);
    process.exit(1);
  }
}

if (process.argv[1] && process.argv[1].endsWith('loop.mjs')) {
  main();
}
