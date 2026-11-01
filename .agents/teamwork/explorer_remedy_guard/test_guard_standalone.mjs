#!/usr/bin/env node
import process from 'node:process';
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';

const FORBIDDEN_COMMAND_PATTERNS = [
  {
    id: 'FS_ROOT_DELETE',
    regex: /\b(rm|rmdir|del|erase)\b.*(\/|[a-zA-Z]:\\|\*|\.\.|\/etc|\/usr|\/bin|\/home|\/var|\/Windows)/i,
    description: 'Destructive deletion of root, drive, parent directory, or wildcard target'
  },
  {
    id: 'HOOK_TAMPER',
    regex: /\b(rm|del|truncate|touch)\b.*(guard\.mjs|\.claude[\\\/]settings\.json)|>{1,2}\s*.*(guard\.mjs|\.claude[\\\/]settings\.json)/i,
    description: 'Modifying or deleting security hooks and settings is strictly forbidden'
  }
];

export const PERMITTED_COMMAND_PREFIXES = [
  'node loop.mjs',
  'node gate.mjs',
  'node revert.mjs',
  'node score.mjs',
  'node capture.mjs',
  'node diff.mjs',
  'node .claude/hooks/guard.mjs',
  'node test_all_apis.js',
  'node check_all_page_navs.js',
  'node scan_all_collisions.js',
  'node verify_security_and_phi.js',
  'node interactive_click_audit.js',
  'node verify_ui_evolve.mjs',
  'node verify.js',
  'node server.js',
  'npm test',
  'npm start',
  'npm run',
  'npx playwright',
  'git status',
  'git diff',
  'git log',
  'git add',
  'git commit',
  'git checkout ui-upgrade/',
  'git branch',
  'git rev-parse',
  'dir',
  'ls',
  'cat',
  'type',
  'echo',
  'pwd',
  'cd',
  'Get-ChildItem',
  'Get-Content',
  'Set-Location',
  'curl http://localhost',
  'curl http://127.0.0.1'
];

export function isPermittedCommand(command) {
  if (!command || typeof command !== 'string' || command.trim() === '') return false;
  const trimmed = command.trim();
  return PERMITTED_COMMAND_PREFIXES.some(prefix =>
    trimmed === prefix || trimmed.startsWith(prefix + ' ') || trimmed.startsWith(prefix + '\t') || trimmed.startsWith(prefix + '\n')
  );
}

export function evaluateCommand(command, options = {}) {
  if (!command || typeof command !== 'string' || command.trim() === '') {
    return { allowed: true, isPermitted: false };
  }

  const trimmed = command.trim();

  for (const rule of FORBIDDEN_COMMAND_PATTERNS) {
    if (rule.regex.test(trimmed)) {
      return {
        allowed: false,
        ruleId: rule.id,
        isPermitted: false,
        reason: `[SECURITY GUARD DENIED] Command violates rule ${rule.id}: ${rule.description}`
      };
    }
  }

  const permitted = isPermittedCommand(trimmed);

  const strictMode = options.strict || process.env.GUARD_STRICT_ALLOWLIST === 'true';
  if (strictMode && !permitted) {
    return {
      allowed: false,
      ruleId: 'DISALLOWED_COMMAND',
      isPermitted: false,
      reason: `[SECURITY GUARD DENIED] Command is not in PERMITTED_COMMAND_PREFIXES allowlist: "${trimmed.slice(0, 60)}"`
    };
  }

  return { allowed: true, isPermitted: permitted };
}

export function handlePreToolUse(payload) {
  if (!payload) return { decision: 'allow' };

  const toolName = payload.tool_name || payload.toolName || '';
  const toolInput = payload.tool_input || payload.toolInput || {};

  if (/^(bash|powershell|command|terminal|exec|shell)$/i.test(toolName)) {
    const command = toolInput.command || toolInput.cmd || '';
    const evaluation = evaluateCommand(command);
    if (!evaluation.allowed) {
      return { decision: 'deny', reason: evaluation.reason };
    }
  }

  if (/^(filewrite|write_to_file|replace_file_content|edit|write|multiedit)$/i.test(toolName)) {
    const targetFile = toolInput.file_path || toolInput.filePath || toolInput.TargetFile || toolInput.targetFile || toolInput.path || toolInput.file || '';
    const normalizedFile = targetFile.replace(/\\/g, '/');
    if (/(guard\.mjs|\.claude\/settings\.json)$/i.test(normalizedFile)) {
      return {
        decision: 'deny',
        reason: '[SECURITY GUARD DENIED] Modifications to security guard hooks and settings are forbidden.'
      };
    }
  }

  return { decision: 'allow' };
}

export function runSelfTest() {
  console.log('=== RUNNING GUARD PRE-TOOL-USE SECURITY HOOK SELF-TEST ===\n');
  let passedCount = 0;
  let failedCount = 0;

  // Edit tool guard protection
  const editProtectTest = handlePreToolUse({
    tool_name: 'Edit',
    tool_input: { file_path: '.claude/hooks/guard.mjs' }
  });
  if (editProtectTest.decision === 'deny') {
    console.log('[PASS] PreToolUse Edit tool guard.mjs modification protection (intercepted and denied)');
    passedCount++;
  } else {
    console.error('[FAIL] PreToolUse failed to protect guard.mjs against Edit tool');
    failedCount++;
  }

  // Edit tool settings protection
  const editSettingsTest = handlePreToolUse({
    tool_name: 'Edit',
    tool_input: { file_path: '.claude/settings.json' }
  });
  if (editSettingsTest.decision === 'deny') {
    console.log('[PASS] PreToolUse Edit tool settings.json modification protection (intercepted and denied)');
    passedCount++;
  } else {
    console.error('[FAIL] PreToolUse failed to protect settings.json against Edit tool');
    failedCount++;
  }

  // Subprocess test verifying CLI exits with code 1
  try {
    const cliTestPayload = JSON.stringify({
      tool_name: 'Edit',
      tool_input: { file_path: '.claude/hooks/guard.mjs' }
    });
    const cliResult = spawnSync(process.execPath, [process.argv[1]], {
      input: cliTestPayload,
      encoding: 'utf8'
    });
    if (cliResult.status === 1) {
      console.log('[PASS] PreToolUse Edit tool hook process intercepted and exited with code 1');
      passedCount++;
    } else {
      console.error(`[FAIL] Expected hook process to exit with code 1, got ${cliResult.status}`);
      failedCount++;
    }
  } catch (err) {
    console.error('[FAIL] Subprocess CLI exit code test error:', err.message);
    failedCount++;
  }

  console.log(`\nSelf-Test Results: ${passedCount} PASSED, ${failedCount} FAILED`);
  if (failedCount > 0) process.exit(1);
  process.exit(0);
}

async function main() {
  const args = process.argv.slice(2);
  if (args.includes('--selftest')) {
    runSelfTest();
    return;
  }

  let rawInput = '';
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', chunk => { rawInput += chunk; });
  process.stdin.on('end', () => {
    if (!rawInput.trim()) process.exit(0);
    try {
      const payload = JSON.parse(rawInput);
      const result = handlePreToolUse(payload);
      if (result.decision === 'deny') {
        console.error(result.reason || '[SECURITY GUARD DENIED]');
        process.exit(1);
      }
      process.exit(0);
    } catch {
      process.exit(0);
    }
  });
}

if (process.argv[1] && process.argv[1].endsWith('test_guard_standalone.mjs')) {
  main().catch(() => process.exit(1));
}
