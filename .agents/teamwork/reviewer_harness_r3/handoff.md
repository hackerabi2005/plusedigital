# Section §15 Harness Source Code Review & Adversarial Challenge Report

**Target Document**: `c:\Users\Abish\Desktop\REA\UI_EVOLVE.md` (Section §15, lines 1085–3822)  
**Reviewer**: Reviewer 2 (`teamwork_reviewer`, adversarial critic)  
**Date**: 2026-10-31  
**Verdict**: **REQUEST_CHANGES**

---

## 1. Observation

Direct empirical observations from inspecting `UI_EVOLVE.md` Section §15, executing verification scripts, and running standalone reproduction scripts:

### Obs 1: Verification Suite Baseline Pass
- Running `node verify_ui_evolve.mjs UI_EVOLVE.md` exited 0 in 807ms, reporting 5/5 passes:
  - 15/15 section headers present in sequential order.
  - Zero `TODO`, `TBD`, `FIXME`, `COMING SOON`, `[INSERT` markers detected.
  - Extracted all 9 harness files (`loop.mjs`, `gate.mjs`, `revert.mjs`, `score.mjs`, `capture.mjs`, `diff.mjs`, `.claude/hooks/guard.mjs`, `.claude/agents/ui-critic.md`, `.claude/settings.json`).
  - `node --check` passed syntax validation across all 7 `.mjs` scripts.
  - `.claude/hooks/guard.mjs --selftest` reported `33 PASSED, 0 FAILED`.
- However, `verify_ui_evolve.mjs` tests only static syntax (`node --check`) for the other 6 scripts and does NOT test runtime execution, contract compatibility between scripts, or Windows shell semantics.

### Obs 2: Omission of 3x Consecutive Green Runs in `gate.mjs`
- The prompt explicitly specifies:
  > "gate.mjs (pre-commit quality gate with 3x green runs)"
- Sections §1 (line 22), §4 (line 169), §5 Rule R18 (lines 333–340), §8 Step 11 (line 715), and §14 (line 1059) mandate that every gate pass requires 3 consecutive green runs to eliminate flaky passes.
- In `UI_EVOLVE.md` lines 1848–1905 (`gate.mjs` `runQualityGate()`), the 5 stages (`stage1_syntax`, `stage2_security`, `stage3_parity`, `stage4_browser`, `stage5_diff`) are executed strictly **once (1x)**.
- `gate.mjs` provides no `--runs` or `--consecutive` option (lines 1585–1596, lines 1923–1940), and contains no repetition loop.
- In `loop.mjs` line 1440:
  `run('node gate.mjs --iteration ' + iter + ' --unit "' + nextUnit.id + '"');`
  `loop.mjs` executes `gate.mjs` once and considers a single pass sufficient to commit.

### Obs 3: Schema Disconnect Between `gate.mjs` and `score.mjs` (Facade Scoring)
- In `gate.mjs` lines 1865–1897, the generated `gate_report.json` structure is:
  ```json
  {
    "timestamp": "...",
    "iteration": 1,
    "unit": "...",
    "allStagesPassed": true,
    "stages": {
      "stage1_syntax": { "passed": true, "errors": [] },
      "stage2_security": { "passed": true, "errors": [] },
      "stage3_parity": { "passed": true, "apiPassed": 69, "apiTotal": 69, "errors": [] },
      "stage4_browser": { "passed": true, "criticalViolations": 0, "seriousViolations": 0, "overflows": 0, "errors": [] },
      "stage5_diff": { "passed": true, "errors": [] }
    }
  }
  ```
- In `score.mjs` lines 2262–2345 (`calculateScores()`), the script accesses:
  - `gateReport.visualDiff` (line 2267, 2273) -> `undefined`
  - `gateReport.hasSemanticTokens` (line 2270) -> `undefined`
  - `gateReport.overflowChecks` (line 2279) -> `undefined`
  - `gateReport.touchTargets` (line 2289) -> `undefined`
  - `gateReport.a11yHeadings` (line 2307) -> `undefined`
  - `gateReport.syntaxChecks` (line 2313) -> `undefined`
  - `gateReport.hermeticCheck` (line 2316, 2318) -> `undefined`
  - `gateReport.consoleErrors` (line 2321) -> `undefined`
  - `gateReport.apiTests` (line 2329) -> `undefined`
  - `gateReport.navigationChecks` (line 2334) -> `undefined`
- We executed `test_schema_disconnect.mjs` comparing `calculateScores()` with a 100% green gate report vs. a 100% failed gate report. In both cases, the calculated overall score was identical: **88/100** (`visualDesign: 75`, `responsiveness: 85`, `accessibility: 95`, `codeQuality: 90`, `behavioralParity: 100`). The gate report results are completely ignored.

### Obs 4: Multiline Command Truncation on Windows `cmd.exe` in `loop.mjs`
- In `loop.mjs` lines 1404–1415, `iterationPrompt` is defined as a multiline template string.
- In line 1426, `run()` executes:
  ```javascript
  run(`${claudeCmd} -p "${iterationPrompt.replace(/"/g, '\\"')}" --dangerously-skip-permissions > "${iterLogPath}" 2>&1`, {
    timeout: timeoutMs
  });
  ```
- On Windows, `execSync(cmd)` uses `cmd.exe`. In `cmd.exe`, literal newline characters (`\n` or `\r\n`) act as command delimiters.
- In `test_multiline.mjs`, executing `execSync('node -e "..." "Line 1\nLine 2\nLine 3"')` resulted in only `[ 'Line 1' ]` reaching the process. Lines 2 through 15 are dropped or treated as invalid separate shell commands (`Active`, `Target`, `Requirements`, etc.).

### Obs 5: Visual Diff Catch-22 in `gate.mjs` Stage 5 / `diff.mjs`
- In `gate.mjs` line 1832:
  `const res = execCommand('node diff.mjs --threshold 0.1 --max-mismatch 1.0');`
- In `diff.mjs` lines 3019–3139, `diff.mjs` compares every screenshot in `screenshots/current` against `screenshots/baseline`.
- In Phase 0 bootstrap (P0.3 / line 3743), `screenshots/baseline` captures the legacy dental clinic UI.
- When an iteration modernizes a page, its visual mismatch against the legacy baseline will significantly exceed 1.0%.
- `diff.mjs` marks the screen as `REGRESSION`, sets `allPassed = false`, and exits with code 1.
- `gate.mjs` Stage 5 fails, causing `loop.mjs` to invoke `revert.mjs`, which executes `git reset --hard HEAD` and discards the modernization changes.
- Additionally, §8 line 710 directs running `node diff.mjs ... --output-dir ...`, but `diff.mjs` lines 2933 and 3177 only support `--diff-dir`.

### Obs 6: Security Guard Bypass via Native Claude Code `Edit` Tool in `guard.mjs`
- In `.claude/hooks/guard.mjs` lines 3400–3407:
  ```javascript
  if (/^(filewrite|write_to_file|replace_file_content)$/i.test(toolName)) {
    const targetFile = toolInput.TargetFile || toolInput.path || toolInput.file || '';
    if (/guard\.mjs|\.claude\/settings\.json$/i.test(targetFile)) {
      return { decision: 'deny', reason: '...' };
    }
  }
  ```
- Claude Code CLI uses the `Edit` tool with input property `file_path`.
- We executed `test_guard_bypass.mjs` passing `{ tool_name: 'Edit', tool_input: { file_path: '.claude/hooks/guard.mjs' } }`.
- `handlePreToolUse()` returned `{ decision: 'allow' }`.
- The self-test in `guard.mjs` only tested `replace_file_content` with `TargetFile`, missing Claude Code's native editing tool.

### Obs 7: Dead / Unused `PERMITTED_COMMAND_PREFIXES` in `guard.mjs`
- In `guard.mjs` lines 3318–3353, `const PERMITTED_COMMAND_PREFIXES = [...]` defines 35 allowed command strings.
- However, `PERMITTED_COMMAND_PREFIXES` is never referenced anywhere in `evaluateCommand()` or `handlePreToolUse()`. The guard enforces only `FORBIDDEN_COMMAND_PATTERNS` (a denylist), leaving the declared allowlist as unused dead code.

### Obs 8: Hardcoded Machine-Specific Absolute Path in `capture.mjs`
- In `capture.mjs` line 2562:
  `const knownWindowsPath = 'C:\\Users\\Abish\\AppData\\Local\\ms-playwright\\chromium-1228\\chrome-win64\\chrome.exe';`
- This hardcodes an absolute path specific to a single developer machine. While it falls back to default Playwright discovery if not found, embedding personal user paths into the master specification is an anti-pattern.

### Obs 9: Permissive Backend Invariant Threshold in `gate.mjs`
- In `gate.mjs` line 1703:
  `if (suspiciousChanges.length > 15)`
- Rule R2 in §5 specifies zero edits to backend logic. Allowing up to 15 suspicious lines of modification in `server.js` before triggering a gate error is an unprincipled loophole.

---

## 2. Logic Chain

1. **Premise 1 (Deterministic Gating & Flakiness Prevention)**:
   - Sections §1, §4, §5 Rule R18, §8, and §14 mandate that the quality gate must enforce 3 consecutive green runs before allowing progression or commit.
   - Observation 2 demonstrates that `gate.mjs` executes only a single run, and `loop.mjs` commits after a single pass.
   - *Inference*: A flaky test run that passes once will be erroneously committed, violating Rule R18.

2. **Premise 2 (Integrity of Scoring Engine)**:
   - §15.4 `score.mjs` is specified to compute rubric scores dynamically from `gate_report.json` and `accessibility_report.json`.
   - Observation 3 proves that `gate.mjs` writes `{ stages: { stage1_syntax, ... } }`, whereas `score.mjs` reads non-existent top-level properties (`gateReport.syntaxChecks`, `gateReport.apiTests`, etc.).
   - *Inference*: `score.mjs` evaluates to default fallback values (88/100) regardless of whether gate tests pass or fail. This constitutes a facade implementation that bypasses real gate validation.

3. **Premise 3 (Windows Cross-Platform Operability)**:
   - Section §15 requires scripts to be cross-platform compatible.
   - Observation 4 proves that passing multiline template strings in `execSync` via `cmd.exe` in `loop.mjs` drops lines 2–15 of `iterationPrompt`.
   - *Inference*: In unattended Mode A on Windows, Claude Code will receive an incomplete prompt missing focus unit instructions, causing loop failure or uncontrolled hallucinations.

4. **Premise 4 (Redesign Execution Feasibility)**:
   - The primary objective of `UI_EVOLVE.md` is to iteratively modernize 16 legacy pages to a new clinical design system.
   - Observation 5 proves that `gate.mjs` Stage 5 runs `diff.mjs` with `--max-mismatch 1.0` comparing current screenshots to legacy baseline screenshots.
   - *Inference*: Every modernization change causes mismatch > 1.0%, triggering `revert.mjs` and aborting the loop. The autonomous harness cannot modernize any page under this gate setup.

5. **Premise 5 (Security Guard Robustness)**:
   - Section §15.7 `guard.mjs` is designed to intercept PreToolUse events and prevent tampering with `.claude/hooks/guard.mjs` and `.claude/settings.json`.
   - Observation 6 proves that `handlePreToolUse()` fails to match the `Edit` tool or `file_path` property.
   - *Inference*: An autonomous subagent can modify or disable `guard.mjs` via Claude Code's native editing tool without triggering a security block.

---

## 3. Caveats

- Playwright and Node.js v26.2.0 are installed and functional in the local workspace.
- The verification script `verify_ui_evolve.mjs` correctly verifies that all 15 sections are present and free of `TODO`/`TBD` markers.
- `revert.mjs` correctly handles diff extraction, untracked file quarantine, and git resets.
- `.claude/agents/ui-critic.md` provides high-quality, comprehensive clinical critique instructions.
- Section §15 prompt templates (§15.10) provide clear, well-structured instructions.
- The critique above does not question the architectural intent of `UI_EVOLVE.md`, but rather the concrete execution bugs, interface contract mismatches, and logic traps within §15 harness code.

---

## 4. Conclusion

**Verdict: REQUEST_CHANGES**

Section §15 contains well-structured, ESM-valid harness scripts, but cannot be approved in its current state due to two Critical findings and three Major findings:

1. **[CRITICAL] Missing 3x Consecutive Green Runs in `gate.mjs`**: `gate.mjs` lacks a repetition loop or CLI flag for 3 consecutive green runs, and `loop.mjs` accepts a single pass, violating Constitution Rule R18.
2. **[CRITICAL - INTEGRITY VIOLATION] Facade Scoring in `score.mjs`**: Complete property schema disconnect with `gate.mjs` results in `score.mjs` calculating static 88/100 regardless of whether the gate passed or failed.
3. **[MAJOR] Windows Command Truncation in `loop.mjs`**: Passing a multiline prompt string via `execSync` drops all prompt lines after line 1 in `cmd.exe`.
4. **[MAJOR] Visual Diff Catch-22 in `gate.mjs`**: Running `diff.mjs --max-mismatch 1.0` against legacy baseline screens during a UI redesign guarantees gate failure and automatic rollback.
5. **[MAJOR] Security Hook Bypass in `guard.mjs`**: Claude Code's native `Edit` tool with `file_path` is not matched by `handlePreToolUse()`, allowing tampering with security hooks.
6. **[MEDIUM] Dead Code in `guard.mjs`**: `PERMITTED_COMMAND_PREFIXES` is defined but never checked.
7. **[MEDIUM] User-Specific Hardcoded Path in `capture.mjs`**: Line 2562 hardcodes `C:\Users\Abish\...`.

---

## 5. Verification Method

To independently reproduce all findings:

1. **Verify Schema Disconnect**:
   ```bash
   node .agents/teamwork/reviewer_harness_r3/test_schema_disconnect.mjs
   ```
   *Expected Output*: Both all-passed and all-failed gate reports result in identical scores (88/100).

2. **Verify Windows Multiline Truncation**:
   ```bash
   node .agents/teamwork/reviewer_harness_r3/test_multiline.mjs
   ```
   *Expected Output*: `Result: [ 'Line 1' ]` (lines 2 and 3 dropped by `cmd.exe`).

3. **Verify Security Guard Edit Bypass**:
   ```bash
   node .agents/teamwork/reviewer_harness_r3/test_guard_bypass.mjs
   ```
   *Expected Output*: `{ decision: 'allow' }` for editing `guard.mjs` via `Edit` tool.

4. **Verify Dead Code in `guard.mjs`**:
   Search for `PERMITTED_COMMAND_PREFIXES` in `.claude/hooks/guard.mjs`. It appears only once on line 105 (declaration) and is never referenced in `evaluateCommand()`.

5. **Verify Single-Run Execution in `gate.mjs`**:
   Inspect `gate.mjs:1848-1905` in `UI_EVOLVE.md`. Observe absence of any loop iterating 3 times before returning exit code 0.
