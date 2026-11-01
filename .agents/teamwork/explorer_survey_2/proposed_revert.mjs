#!/usr/bin/env node
/**
 * @file revert.mjs
 * @description Automated git rollback / reset mechanism for UI_EVOLVE harness.
 * Restores working tree and index to last known good commit while preserving
 * crash forensics in a quarantine log directory.
 */

import process from 'node:process';
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';

/**
 * Execute a shell command and return stdout string.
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
    if (opts.allowFail) {
      return '';
    }
    throw new Error(`Command failed: ${cmd}\nError: ${err.stderr || err.message}`);
  }
}

/**
 * Print CLI Help
 */
function printHelp() {
  console.log(`
Usage: node revert.mjs [options]

Automated Git Rollback & Forensics Quarantine Utility

Options:
  --iteration <N>         Iteration number that triggered rollback (default: 0)
  --reason "<text>"       Explanation for why rollback occurred
  --target-commit <SHA>   Commit SHA/ref to restore to (default: HEAD)
  --quarantine-dir <dir>  Directory to store quarantined diffs (default: .claude/quarantine)
  --dry-run               Simulate rollback and forensics without touching git worktree
  --help, -h              Show this help message
`);
}

/**
 * Main rollback & quarantine procedure
 */
export async function revertWorkingTree(options = {}) {
  const iteration = options.iteration || 0;
  const reason = options.reason || 'Unspecified gate failure or abort';
  const targetCommit = options.targetCommit || 'HEAD';
  const quarantineBase = path.resolve(process.cwd(), options.quarantineDir || '.claude/quarantine');
  const dryRun = Boolean(options.dryRun);

  console.log('====================================================');
  console.log(` ROLLBACK & QUARANTINE FORENSICS (Iteration ${iteration}) `);
  console.log('====================================================');
  console.log(`Reason:        ${reason}`);
  console.log(`Target Commit: ${targetCommit}`);
  console.log(`Dry Run:       ${dryRun}\n`);

  // 1. Check current git status
  const statusOutput = run('git status --porcelain', { allowFail: true });
  const isDirty = statusOutput.length > 0;
  const currentHead = run('git rev-parse HEAD', { allowFail: true }) || 'UNKNOWN';

  if (!isDirty) {
    console.log('[INFO] Working directory is completely clean. No uncommitted modifications to revert.');
    return { reverted: false, dirty: false, quarantinePath: null };
  }

  // 2. Prepare quarantine folder
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const quarantineRunName = `quarantine_iter_${iteration}_${timestamp}`;
  const quarantineRunDir = path.join(quarantineBase, quarantineRunName);

  if (!dryRun) {
    fs.mkdirSync(quarantineRunDir, { recursive: true });
  }

  console.log(`[QUARANTINE] Isolating broken state to: ${quarantineRunDir}`);

  // 3. Export diffs for forensic analysis
  const worktreeDiff = run('git diff HEAD', { allowFail: true });
  const stagedDiff = run('git diff --cached', { allowFail: true });
  const untrackedFilesStr = run('git ls-files --others --exclude-standard', { allowFail: true });
  const untrackedFiles = untrackedFilesStr ? untrackedFilesStr.split(/\r?\n/).filter(Boolean) : [];

  if (!dryRun) {
    if (worktreeDiff) {
      fs.writeFileSync(path.join(quarantineRunDir, 'worktree.patch'), worktreeDiff, 'utf8');
    }
    if (stagedDiff) {
      fs.writeFileSync(path.join(quarantineRunDir, 'staged.patch'), stagedDiff, 'utf8');
    }

    // Copy any untracked files into quarantine
    if (untrackedFiles.length > 0) {
      const untrackedDir = path.join(quarantineRunDir, 'untracked');
      fs.mkdirSync(untrackedDir, { recursive: true });
      for (const relFile of untrackedFiles) {
        const srcFile = path.resolve(process.cwd(), relFile);
        const destFile = path.join(untrackedDir, relFile);
        try {
          if (fs.existsSync(srcFile) && fs.statSync(srcFile).isFile()) {
            fs.mkdirSync(path.dirname(destFile), { recursive: true });
            fs.copyFileSync(srcFile, destFile);
          }
        } catch (copyErr) {
          console.warn(`[WARN] Could not copy untracked file to quarantine: ${relFile}`);
        }
      }
    }

    // Copy gate_report.json if present
    const gateReportPath = path.resolve(process.cwd(), 'gate_report.json');
    if (fs.existsSync(gateReportPath)) {
      fs.copyFileSync(gateReportPath, path.join(quarantineRunDir, 'gate_report.json'));
    }

    // Write forensics manifest JSON
    const manifest = {
      timestamp: new Date().toISOString(),
      iteration,
      reason,
      baseCommit: currentHead,
      targetCommit,
      untrackedCount: untrackedFiles.length,
      untrackedFiles,
      worktreePatchBytes: Buffer.byteLength(worktreeDiff, 'utf8'),
      stagedPatchBytes: Buffer.byteLength(stagedDiff, 'utf8')
    };

    fs.writeFileSync(
      path.join(quarantineRunDir, 'forensics_manifest.json'),
      JSON.stringify(manifest, null, 2),
      'utf8'
    );

    // Append to central QUARANTINE_LOG.md
    const logPath = path.join(quarantineBase, 'QUARANTINE_LOG.md');
    const logHeader = !fs.existsSync(logPath)
      ? '# Crash Quarantine & Forensics Audit Log\n\n| Timestamp | Iteration | Reason | Target Commit | Quarantine Path | Status |\n|---|---|---|---|---|---|\n'
      : '';
    const logEntry = `| ${new Date().toISOString()} | Iteration ${iteration} | ${reason.replace(/\|/g, '-')} | \`${currentHead.slice(0, 8)}\` | \`${quarantineRunName}\` | RESTORED |\n`;
    fs.appendFileSync(logPath, logHeader + logEntry, 'utf8');
  }

  // 4. Perform Git Reset & Clean
  if (dryRun) {
    console.log('[DRY-RUN] Would execute: git reset --hard ' + targetCommit);
    console.log('[DRY-RUN] Would execute: git clean -fd');
  } else {
    console.log(`[ROLLBACK] Resetting tracked files to ${targetCommit}...`);
    run(`git reset --hard ${targetCommit}`);

    console.log('[ROLLBACK] Cleaning untracked files and artifacts...');
    run('git clean -fd');

    // Double check status
    const verifyStatus = run('git status --porcelain', { allowFail: true });
    if (verifyStatus.length > 0) {
      console.warn('[WARN] Working tree not completely clean after standard reset. Forcing checkout...');
      run('git checkout -f HEAD -- .', { allowFail: true });
    }
  }

  console.log('\n[SUCCESS] Working tree successfully restored to clean state.');
  console.log(`[FORENSICS] Isolated crash artifacts preserved in: ${quarantineRunDir}\n`);

  return {
    reverted: true,
    dirty: true,
    quarantinePath: quarantineRunDir,
    baseCommit: currentHead
  };
}

// CLI entry point
async function main() {
  const args = process.argv.slice(2);

  if (args.includes('--help') || args.includes('-h')) {
    printHelp();
    process.exit(0);
  }

  const options = {
    iteration: 0,
    reason: 'Manual or unhandled rollback invocation',
    targetCommit: 'HEAD',
    quarantineDir: '.claude/quarantine',
    dryRun: false
  };

  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--iteration' && args[i + 1]) {
      options.iteration = parseInt(args[i + 1], 10) || 0;
      i++;
    } else if (args[i] === '--reason' && args[i + 1]) {
      options.reason = args[i + 1];
      i++;
    } else if (args[i] === '--target-commit' && args[i + 1]) {
      options.targetCommit = args[i + 1];
      i++;
    } else if (args[i] === '--quarantine-dir' && args[i + 1]) {
      options.quarantineDir = args[i + 1];
      i++;
    } else if (args[i] === '--dry-run') {
      options.dryRun = true;
    }
  }

  try {
    await revertWorkingTree(options);
    process.exit(0);
  } catch (err) {
    console.error('[FATAL ROLLBACK ERROR]', err.message);
    process.exit(1);
  }
}

if (process.argv[1] && process.argv[1].endsWith('revert.mjs')) {
  main();
}
