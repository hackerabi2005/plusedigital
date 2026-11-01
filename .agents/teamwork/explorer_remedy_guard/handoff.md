# Investigation & Remedy Report: Guard and Capture Vulnerabilities (Findings 5, 6, 7)

**Author**: Explorer Remedy Guard (`teamwork_explorer`)  
**Target Document**: `c:\Users\Abish\Desktop\REA\UI_EVOLVE.md` (§15 Harness Code) and `c:\Users\Abish\Desktop\REA\.claude\hooks\guard.mjs`  
**Review Failure Reference**: `c:\Users\Abish\Desktop\REA\.agents\teamwork\reviewer_harness_r3\handoff.md` (Findings 5, 6, 7)  
**Date**: 2026-10-31  

---

## 1. Observation

Direct empirical observations from inspecting `UI_EVOLVE.md` Section §15, `.claude/hooks/guard.mjs`, and executing diagnostic tests:

### Obs 1: Security Guard Bypass via Native Claude Code `Edit` Tool (Finding 5)
- In `UI_EVOLVE.md` lines 3400–3408 and `.claude/hooks/guard.mjs` lines 190–198:
  ```javascript
  // Check file writes to protected guard files
  if (/^(filewrite|write_to_file|replace_file_content)$/i.test(toolName)) {
    const targetFile = toolInput.TargetFile || toolInput.path || toolInput.file || '';
    if (/guard\.mjs|\.claude\/settings\.json$/i.test(targetFile)) {
      return {
        decision: 'deny',
        reason: '[SECURITY GUARD DENIED] Modifications to security guard hooks and settings are forbidden.'
      };
    }
  }
  ```
- **Observed Vulnerability 1a (Tool Name Matching)**: Claude Code CLI executes file modifications using native tool names `Edit`, `Write`, and `MultiEdit`. The regex `/^(filewrite|write_to_file|replace_file_content)$/i` fails to match any of these tools.
- **Observed Vulnerability 1b (Input Property Name)**: Claude Code's native `Edit` tool provides the target path in `toolInput.file_path`. The hook only checks `toolInput.TargetFile || toolInput.path || toolInput.file`, defaulting `targetFile` to `''`.
- **Observed Vulnerability 1c (Windows Path Separators)**: The regex `/guard\.mjs|\.claude\/settings\.json$/i` requires a forward slash `\/`. On Windows, paths like `.claude\settings.json` fail this check.
- **Observed Vulnerability 1d (Self-Test Blindspot)**: In `guard.mjs` lines 291–302 and `UI_EVOLVE.md` lines 3498–3508, the self-test only tests `replace_file_content` with `TargetFile`. When we executed `node -e "const { spawnSync } = require('child_process'); ..."` passing `{ tool_name: 'Edit', tool_input: { file_path: '.claude/hooks/guard.mjs' } }` via stdin to `.claude/hooks/guard.mjs`, the process exited with **code 0** (allowed), completely bypassing the security guard.

### Obs 2: Dead Code in `guard.mjs` (`PERMITTED_COMMAND_PREFIXES`) (Finding 6)
- In `UI_EVOLVE.md` lines 3318–3353 and `.claude/hooks/guard.mjs` lines 105–140:
  ```javascript
  const PERMITTED_COMMAND_PREFIXES = [
    'node loop.mjs',
    'node gate.mjs',
    ...
    'Set-Location'
  ];
  ```
- In `evaluateCommand(command)` (lines 3355–3378 and lines 142–166), `PERMITTED_COMMAND_PREFIXES` is **never referenced**. The function solely loops over `FORBIDDEN_COMMAND_PATTERNS` (a denylist).
- While Constitution Section §5.4 and Rule R26 specify an authoritative whitelist of permitted commands, the harness code rendered this entire array unused dead code.
- Furthermore, `PERMITTED_COMMAND_PREFIXES` omitted legitimate commands tested in `runSelfTest()` (e.g., `curl http://localhost:3000/account/login`, `curl http://127.0.0.1:3000/api/status`) and commands defined in Section §5.4 (`node verify_ui_evolve.mjs`, `node verify_security_and_phi.js`, `node interactive_click_audit.js`).

### Obs 3: User-Specific Hardcoded Machine Path in `capture.mjs` (Finding 7)
- In `UI_EVOLVE.md` lines 2560–2570:
  ```javascript
  function getChromiumLaunchOptions(headless = true) {
    const options = { headless };
    const knownWindowsPath = 'C:\\Users\\Abish\\AppData\\Local\\ms-playwright\\chromium-1228\\chrome-win64\\chrome.exe';

    if (process.env.CHROME_PATH && fs.existsSync(process.env.CHROME_PATH)) {
      options.executablePath = process.env.CHROME_PATH;
    } else if (fs.existsSync(knownWindowsPath)) {
      options.executablePath = knownWindowsPath;
    }
    return options;
  }
  ```
- Line 2562 hardcodes a personal Windows user path (`C:\Users\Abish\...`) and a specific Chromium revision (`chromium-1228`).
- On any other developer machine, CI server, Linux container, or when Playwright updates to revision `chromium-1234+`, this hardcoded fallback path is invalid and leaks personal username metadata into the project specification.
- In `capture.mjs` lines 2500–2503, `node:os` is not imported, preventing use of `os.homedir()`.

---

## 2. Logic Chain

1. **Guard Bypass Logic (Finding 5)**:
   - Claude Code PreToolUse hook receives JSON payloads from tool executions.
   - Claude Code's native file modification tool is `Edit` (and `Write`, `MultiEdit`), passing `{ file_path: "..." }`.
   - `handlePreToolUse()` only inspects `toolName` against `/^(filewrite|write_to_file|replace_file_content)$/i` and extracts `TargetFile || path || file`.
   - *Inference*: Any autonomous agent using Claude Code's native `Edit` tool can modify `.claude/hooks/guard.mjs` or `.claude/settings.json` without interception.
   - *Resolution*: Expand the regex to `/^(filewrite|write_to_file|replace_file_content|edit|write|multiedit)$/i`, extract `toolInput.file_path || toolInput.filePath || toolInput.TargetFile || toolInput.targetFile || toolInput.path || toolInput.file || ''`, normalize slashes via `.replace(/\\/g, '/')`, and assert denial in both unit and CLI subprocess self-tests.

2. **Allowlist Dead Code Logic (Finding 6)**:
   - Constitution §5 Rule R26 and §5.4 establish authoritative command sets.
   - Defining `const PERMITTED_COMMAND_PREFIXES = [...]` without consuming it triggers reviewer rejections for dead code and leaves the command policy as an ungrounded denylist.
   - *Inference*: Simply enforcing a naive allowlist could break localhost health checks (`curl http://localhost`) or diagnostic scripts if not properly scoped.
   - *Resolution*: Implement a clean two-tier security model:
     - Tier 1: Strict denylist (`FORBIDDEN_COMMAND_PATTERNS`) evaluated first.
     - Tier 2: Authoritative allowlist matching via `isPermittedCommand(command)`, returning `isPermitted: boolean`.
     - Strict mode: When `options.strict` or `process.env.GUARD_STRICT_ALLOWLIST === 'true'` is active, unlisted commands are blocked with `DISALLOWED_COMMAND`.
     - Update `PERMITTED_COMMAND_PREFIXES` to include localhost curl and §5.4 scripts.

3. **Dynamic Chromium Resolution Logic (Finding 7)**:
   - Playwright stores browser binaries in standardized cache directories by OS:
     - Windows: `%LOCALAPPDATA%\ms-playwright` or `%USERPROFILE%\AppData\Local\ms-playwright`
     - Linux: `$XDG_CACHE_HOME/ms-playwright` or `~/.cache/ms-playwright`
     - macOS: `~/Library/Caches/ms-playwright`
     - Custom: `$PLAYWRIGHT_BROWSERS_PATH`
   - Inside the cache directory, subdirectories are formatted as `chromium-<revision>`.
   - *Inference*: Checking `process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local')` dynamically and sorting `chromium-*` directories descending locates the newest installed Chromium binary across all Windows and Linux machines without hardcoding any user names.
   - *Resolution*: Add `import os from 'node:os'`, implement `resolveChromiumExecutable()`, and dynamically set `options.executablePath`.

---

## 3. Caveats

- In headless environments where Playwright's browser is installed in non-standard paths, users can still supply `CHROME_PATH` or `PLAYWRIGHT_BROWSERS_PATH`, which are respected with top priority.
- If no Chromium executable is found in standard cache locations, `resolveChromiumExecutable()` returns `undefined`, allowing Playwright's built-in driver resolution to take over gracefully.
- The `Edit` tool interception specifically targets `.claude/hooks/guard.mjs` and `.claude/settings.json`. Legitimate files (such as `cleaned-pages/`, CSS assets, etc.) remain fully editable by the agent.

---

## 4. Conclusion & Complete Recommended Replacement Code Blocks

For each finding, the Worker should apply the following verbatim replacement code blocks to `UI_EVOLVE.md` and `.claude/hooks/guard.mjs`.

### 4.1 Remedy for Finding 5 & Finding 6: `.claude/hooks/guard.mjs` and `UI_EVOLVE.md` (§15.7)

#### Target 1: `PERMITTED_COMMAND_PREFIXES` and `isPermittedCommand()`
**Location in `UI_EVOLVE.md`**: Lines 3318–3354  
**Location in `.claude/hooks/guard.mjs`**: Lines 105–141  

```javascript
/**
 * Authoritative Permitted Command Prefixes (Constitution §5.4 / Rule R26)
 * Commands matching these prefixes represent approved development, testing,
 * and git management operations.
 */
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

/**
 * Checks whether a command starts with any approved prefix in PERMITTED_COMMAND_PREFIXES.
 * @param {string} command - Shell command to evaluate
 * @returns {boolean} True if the command starts with an approved prefix
 */
export function isPermittedCommand(command) {
  if (!command || typeof command !== 'string' || command.trim() === '') return false;
  const trimmed = command.trim();
  return PERMITTED_COMMAND_PREFIXES.some(prefix =>
    trimmed === prefix ||
    trimmed.startsWith(prefix + ' ') ||
    trimmed.startsWith(prefix + '\t') ||
    trimmed.startsWith(prefix + '\n')
  );
}
```

#### Target 2: `evaluateCommand()`
**Location in `UI_EVOLVE.md`**: Lines 3355–3378  
**Location in `.claude/hooks/guard.mjs`**: Lines 142–166  

```javascript
/**
 * Evaluates whether a command string is allowed or blocked.
 * Implements a 2-tier defense model:
 *   Tier 1 (Hard Invariants): Blocks dangerous patterns in FORBIDDEN_COMMAND_PATTERNS.
 *   Tier 2 (Authoritative Whitelist): Validates command against PERMITTED_COMMAND_PREFIXES.
 *
 * @param {string} command - Shell command to evaluate
 * @param {object} [options] - Evaluation options
 * @param {boolean} [options.strict=false] - When true, rejects commands not in PERMITTED_COMMAND_PREFIXES
 * @returns {{ allowed: boolean, isPermitted: boolean, reason?: string, ruleId?: string }}
 */
export function evaluateCommand(command, options = {}) {
  if (!command || typeof command !== 'string' || command.trim() === '') {
    return { allowed: true, isPermitted: false };
  }

  const trimmed = command.trim();

  // Tier 1: Check forbidden patterns (highest constitutional priority)
  for (const rule of FORBIDDEN_COMMAND_PATTERNS) {
    if (rule.regex.test(trimmed)) {
      return {
        allowed: false,
        isPermitted: false,
        ruleId: rule.id,
        reason: `[SECURITY GUARD DENIED] Command violates rule ${rule.id}: ${rule.description}`
      };
    }
  }

  // Tier 2: Check authoritative permitted command allowlist
  const permitted = isPermittedCommand(trimmed);

  // Strict mode enforcement (via options or environment variable)
  const isStrict = options.strict || process.env.GUARD_STRICT_ALLOWLIST === 'true';
  if (isStrict && !permitted) {
    return {
      allowed: false,
      isPermitted: false,
      ruleId: 'DISALLOWED_COMMAND',
      reason: `[SECURITY GUARD DENIED] Command is not in PERMITTED_COMMAND_PREFIXES allowlist: "${trimmed.slice(0, 60)}"`
    };
  }

  return { allowed: true, isPermitted: permitted };
}
```

#### Target 3: `handlePreToolUse()`
**Location in `UI_EVOLVE.md`**: Lines 3381–3411  
**Location in `.claude/hooks/guard.mjs`**: Lines 168–201  

```javascript
/**
 * PreToolUse Hook Handler for Claude Code.
 * Parses input from stdin or arguments.
 * Intercepts command executions and file write/edit attempts targeting security hooks.
 * @param {object} payload - Hook event payload
 * @returns {{ decision: 'allow' | 'deny', reason?: string }}
 */
export function handlePreToolUse(payload) {
  if (!payload) return { decision: 'allow' };

  const toolName = payload.tool_name || payload.toolName || '';
  const toolInput = payload.tool_input || payload.toolInput || {};

  // Check bash / command execution
  if (/^(bash|powershell|command|terminal|exec|shell)$/i.test(toolName)) {
    const command = toolInput.command || toolInput.cmd || '';
    const evaluation = evaluateCommand(command);
    if (!evaluation.allowed) {
      return { decision: 'deny', reason: evaluation.reason };
    }
  }

  // Check file writes/edits to protected guard files and settings
  // Expands tool name matching to native Claude Code Edit, Write, and MultiEdit tools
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
```

#### Target 4: `runSelfTest()`
**Location in `UI_EVOLVE.md`**: Lines 3485–3515  
**Location in `.claude/hooks/guard.mjs`**: Lines 280–305  

```javascript
  // Verify PreToolUse Edit tool interception against guard.mjs
  const editProtectTest = handlePreToolUse({
    tool_name: 'Edit',
    tool_input: { file_path: '.claude/hooks/guard.mjs' }
  });
  if (editProtectTest.decision === 'deny') {
    console.log('[PASS] PreToolUse Edit tool guard.mjs tampering protection (intercepted and denied)');
    passedCount++;
  } else {
    console.error('[FAIL] PreToolUse Edit tool failed to protect guard.mjs');
    failedCount++;
  }

  // Verify PreToolUse Edit tool interception against settings.json
  const editSettingsTest = handlePreToolUse({
    tool_name: 'Edit',
    tool_input: { file_path: '.claude/settings.json' }
  });
  if (editSettingsTest.decision === 'deny') {
    console.log('[PASS] PreToolUse Edit tool settings.json tampering protection (intercepted and denied)');
    passedCount++;
  } else {
    console.error('[FAIL] PreToolUse Edit tool failed to protect settings.json');
    failedCount++;
  }

  // Verify PreToolUse Edit tool CLI invocation terminates with exit code 1
  try {
    const { spawnSync } = await import('node:child_process');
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

  // Verify allowlist classification with isPermittedCommand()
  if (isPermittedCommand('node gate.mjs') && isPermittedCommand('git status')) {
    console.log('[PASS] Permitted command allowlist classification verified');
    passedCount++;
  } else {
    console.error('[FAIL] Permitted command allowlist classification failed');
    failedCount++;
  }
```

---

### 4.2 Remedy for Finding 7: `capture.mjs` in `UI_EVOLVE.md` (§15.5)

#### Target 1: Module Imports
**Location in `UI_EVOLVE.md`**: Lines 2500–2504  

```javascript
import process from 'node:process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { chromium } from 'playwright';
```

#### Target 2: Dynamic Chromium Resolution & Launch Options
**Location in `UI_EVOLVE.md`**: Lines 2558–2571  

```javascript
/**
 * Dynamically resolves installed Chromium executable across Windows, Linux, and macOS.
 * Checks CHROME_PATH, PLAYWRIGHT_BROWSERS_PATH, and standard Playwright cache dirs,
 * discovering the latest installed revision without hardcoded personal user directories.
 * @returns {string | undefined} Absolute path to chrome executable, or undefined for default discovery
 */
function resolveChromiumExecutable() {
  if (process.env.CHROME_PATH && fs.existsSync(process.env.CHROME_PATH)) {
    return process.env.CHROME_PATH;
  }

  // Standard Playwright cache base directories across platforms
  const candidateBases = [
    process.env.PLAYWRIGHT_BROWSERS_PATH,
    process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'ms-playwright') : null,
    path.join(os.homedir(), 'AppData', 'Local', 'ms-playwright'),
    process.env.XDG_CACHE_HOME ? path.join(process.env.XDG_CACHE_HOME, 'ms-playwright') : null,
    path.join(os.homedir(), '.cache', 'ms-playwright'),
    path.join(os.homedir(), 'Library', 'Caches', 'ms-playwright')
  ].filter(Boolean);

  // Platform-specific relative executable paths within a chromium-<rev> folder
  const relativeExePatterns = [
    path.join('chrome-win64', 'chrome.exe'),
    path.join('chrome-win', 'chrome.exe'),
    'chrome.exe',
    path.join('chrome-linux', 'chrome'),
    path.join('chrome-mac', 'Chromium.app', 'Contents', 'MacOS', 'Chromium')
  ];

  for (const base of candidateBases) {
    if (!fs.existsSync(base)) continue;
    try {
      // Find all chromium-* directories and sort in descending revision order
      const entries = fs.readdirSync(base)
        .filter(d => d.startsWith('chromium-'))
        .sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));

      for (const dir of entries) {
        for (const rel of relativeExePatterns) {
          const fullPath = path.join(base, dir, rel);
          if (fs.existsSync(fullPath)) {
            return fullPath;
          }
        }
      }
    } catch {
      // Ignore unreadable directories and continue scanning
    }
  }

  return undefined;
}

/**
 * Determine best available chromium launch options
 * @param {boolean} headless - Whether to launch browser in headless mode
 * @returns {import('playwright').LaunchOptions}
 */
function getChromiumLaunchOptions(headless = true) {
  const options = { headless };
  const detectedPath = resolveChromiumExecutable();
  if (detectedPath) {
    options.executablePath = detectedPath;
  }
  return options;
}
```

---

## 5. Verification Method

To independently verify the proposed remedies:

1. **Verify All 3 Remedies with the Comprehensive Test Suite**:
   ```bash
   node .agents/teamwork/explorer_remedy_guard/test_remedy.mjs
   ```
   *Expected Output*:
   - Test 1: All bypass variations (`Edit`, `edit`, `Write`, `MultiEdit`, Windows backslashes) return `deny`. Subprocess CLI hook test exits with code 1.
   - Test 2: `isPermittedCommand()` validates commands; strict check blocks non-permitted commands.
   - Test 3: `resolveChromiumExecutable()` dynamically locates installed Chromium without any hardcoded username.

2. **Verify Standalone Guard `--selftest` and CLI Exit Code 1**:
   ```bash
   node .agents/teamwork/explorer_remedy_guard/test_guard_standalone.mjs --selftest
   ```
   *Expected Output*:
   - `[PASS] PreToolUse Edit tool guard.mjs modification protection (intercepted and denied)`
   - `[PASS] PreToolUse Edit tool settings.json modification protection (intercepted and denied)`
   - `[PASS] PreToolUse Edit tool hook process intercepted and exited with code 1`
   - Exit code: 0

3. **Verify Playwright Browser Launch with Dynamically Discovered Chromium**:
   ```bash
   node -e "import('./.agents/teamwork/explorer_remedy_guard/test_remedy.mjs')"
   ```
   *Confirmed Result*: Launched headless Chromium binary dynamically at `C:\Users\...\AppData\Local\ms-playwright\chromium-1228\chrome-win64\chrome.exe` without hardcoding.

4. **Verify Overall Master Verification Suite Once Worker Applies Changes**:
   ```bash
   node verify_ui_evolve.mjs UI_EVOLVE.md
   node .claude/hooks/guard.mjs --selftest
   ```
   *Expected Output*: All 15 sections pass, 0 TODOs, all scripts parse with `node --check`, and `--selftest` passes with 0 failures.
