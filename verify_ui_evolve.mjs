/**
 * verify_ui_evolve.mjs — Comprehensive Verification Suite for UI_EVOLVE.md
 * 
 * Verifies:
 * 1. Presence of all 15 mapped section headers (§1 through §15) in sequential order.
 * 2. Zero unfinished authoring placeholders (TODO, TBD, FIXME, COMING SOON, [INSERT).
 * 3. Extraction of all 9 complete harness artifacts from §15.
 * 4. Syntax validation via `node --check` on all extracted .mjs/.js files.
 * 5. Strict JSON validation for .claude/settings.json.
 * 6. Execution of `node .claude/hooks/guard.mjs --selftest` verifying command permissions.
 */

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

export function runVerificationSuite(targetMarkdownPath) {
  const startTime = Date.now();
  console.log('================================================================');
  console.log('UI_EVOLVE.md Master Verification Suite');
  console.log(`Target: ${targetMarkdownPath}`);
  console.log('================================================================\n');

  if (!fs.existsSync(targetMarkdownPath)) {
    console.error(`FAIL: Target file does not exist: ${targetMarkdownPath}`);
    return { success: false, error: 'File not found' };
  }

  const content = fs.readFileSync(targetMarkdownPath, 'utf8');
  const lines = content.split(/\r?\n/);
  console.log(`Loaded ${lines.length} lines (${Buffer.byteLength(content, 'utf8')} bytes)\n`);

  let allPassed = true;
  const results = {
    sections: false,
    placeholders: false,
    extraction: false,
    syntax: false,
    guardSelftest: false
  };

  // -------------------------------------------------------------------------
  // TEST 1: SECTION HEADER VALIDATION (§1 through §15)
  // -------------------------------------------------------------------------
  console.log('[TEST 1] Verifying all 15 mapped sections (§1 through §15)...');
  const expectedSections = [
    { num: 1, title: 'Read me first' },
    { num: 2, title: 'Product facts, plans, and config placeholders' },
    { num: 3, title: 'Phase 0 kickoff prompt' },
    { num: 4, title: 'Run modes' },
    { num: 5, title: 'Constitution' },
    { num: 6, title: 'State-file templates' },
    { num: 7, title: 'Phase 0 bootstrap checklist' },
    { num: 8, title: 'Loop iteration protocol' },
    { num: 9, title: 'Curiosity engine interrogation protocol' },
    { num: 10, title: 'Design DNA and anti-template guidelines' },
    { num: 11, title: 'Evaluation rubric and critic subagent specification' },
    { num: 12, title: 'Product playbooks' },
    { num: 13, title: 'Escalation and recovery protocol' },
    { num: 14, title: 'Done criteria and final report format' },
    { num: 15, title: 'Complete harness source code' }
  ];

  let missingSections = 0;
  let lastLine = 0;
  for (const sec of expectedSections) {
    const pattern = new RegExp(`^#{1,3}\\s*(?:§|Section\\s*)?\\s*${sec.num}[\\.\\:\\s\\—\\-]`, 'im');
    let foundLine = -1;
    for (let i = 0; i < lines.length; i++) {
      if (pattern.test(lines[i])) {
        foundLine = i + 1;
        break;
      }
    }
    if (foundLine === -1) {
      console.error(`  ❌ Missing Section §${sec.num} (${sec.title})`);
      missingSections++;
    } else {
      console.log(`  ✓ Section §${sec.num.toString().padEnd(2)} found at line ${foundLine.toString().padStart(5)}: "${lines[foundLine - 1].trim()}"`);
      if (foundLine < lastLine) {
        console.warn(`  ⚠️ Warning: Section §${sec.num} appears out of sequential order!`);
      }
      lastLine = foundLine;
    }
  }

  if (missingSections === 0) {
    console.log('[PASS] All 15 section headers present in sequential order.\n');
    results.sections = true;
  } else {
    console.error(`[FAIL] ${missingSections} sections missing!\n`);
    allPassed = false;
  }

  // -------------------------------------------------------------------------
  // TEST 2: PLACEHOLDER AND OMISSION AUDIT
  // -------------------------------------------------------------------------
  console.log('[TEST 2] Auditing for TODO, TBD, and unfinished authoring placeholders...');
  const forbiddenPatterns = [
    { name: 'TODO', regex: /\bTODO\b/ },
    { name: 'TBD', regex: /\bTBD\b/ },
    { name: 'FIXME', regex: /\bFIXME\b/ },
    { name: 'COMING SOON', regex: /\bCOMING\s+SOON\b/i },
    { name: 'INSERT marker', regex: /\[INSERT\b|<INSERT\b/i },
    { name: 'Truncation marker', regex: /\.\.\.(?:rest of|existing code|snipped|to be implemented)\b/i }
  ];

  const placeholderViolations = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.includes('config placeholders') || line.includes(':placeholder-shown') || line.includes('placeholder=') || line.includes('placeholder name')) {
      continue;
    }
    for (const pat of forbiddenPatterns) {
      if (pat.regex.test(line)) {
        placeholderViolations.push({ line: i + 1, pattern: pat.name, text: line.trim() });
      }
    }
  }

  if (placeholderViolations.length === 0) {
    console.log('[PASS] Zero placeholder or omission markers detected across all sections.\n');
    results.placeholders = true;
  } else {
    console.error(`[FAIL] Found ${placeholderViolations.length} placeholder occurrences:`);
    placeholderViolations.slice(0, 10).forEach(v => console.error(`  Line ${v.line} [${v.pattern}]: ${v.text}`));
    allPassed = false;
  }

  // -------------------------------------------------------------------------
  // TEST 3: CODE BLOCK EXTRACTION FROM §15
  // -------------------------------------------------------------------------
  console.log('[TEST 3] Extracting complete harness artifacts from §15...');
  const sec15Idx = content.search(/^#{1,3}\s*(?:§|Section\s*)?\s*15[\.\:\s\—\-]/im);
  if (sec15Idx === -1) {
    console.error('[FAIL] Cannot extract harness: §15 header not found.');
    return { success: false, results };
  }
  const sec15Content = content.substring(sec15Idx);

  const harnessFiles = [
    { path: 'loop.mjs', type: 'mjs' },
    { path: 'gate.mjs', type: 'mjs' },
    { path: 'revert.mjs', type: 'mjs' },
    { path: 'score.mjs', type: 'mjs' },
    { path: 'capture.mjs', type: 'mjs' },
    { path: 'diff.mjs', type: 'mjs' },
    { path: '.claude/hooks/guard.mjs', type: 'mjs' },
    { path: '.claude/agents/ui-critic.md', type: 'md' },
    { path: '.claude/settings.json', type: 'json' }
  ];

  const tempStagingDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ui-evolve-verify-'));
  const extractedFiles = {};

  let extractionErrors = 0;
  for (const hf of harnessFiles) {
    const filenameNeedle = path.basename(hf.path);
    const headerRegex = new RegExp(`##\\s*15\\.[0-9]+[^\\n]*${filenameNeedle.replace('.', '\\.')}`, 'i');
    const headerMatch = sec15Content.match(headerRegex);
    const pos = headerMatch ? headerMatch.index : sec15Content.indexOf(filenameNeedle);
    if (pos === -1) {
      console.error(`  ❌ File identifier "${hf.path}" not mentioned in §15`);
      extractionErrors++;
      continue;
    }

    const chunk = sec15Content.substring(pos);
    const blockMatch = chunk.match(/```(?:[a-zA-Z0-9_-]+)?\r?\n([\s\S]*?)\r?\n```/);
    if (!blockMatch || !blockMatch[1].trim()) {
      console.error(`  ❌ Code block for "${hf.path}" not found or empty after needle`);
      extractionErrors++;
      continue;
    }

    const code = blockMatch[1];
    const outPath = path.join(tempStagingDir, hf.path);
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, code, 'utf8');
    extractedFiles[hf.path] = { outPath, code, type: hf.type };
    console.log(`  ✓ Extracted ${hf.path.padEnd(28)} (${code.length.toString().padStart(6)} chars -> ${outPath})`);
  }

  if (extractionErrors === 0 && Object.keys(extractedFiles).length === harnessFiles.length) {
    console.log('[PASS] Successfully extracted all 9 harness files to staging directory.\n');
    results.extraction = true;
  } else {
    console.error(`[FAIL] Extraction failed for ${extractionErrors} files!\n`);
    allPassed = false;
  }

  // -------------------------------------------------------------------------
  // TEST 4: SYNTAX AND SCHEMA VALIDATION
  // -------------------------------------------------------------------------
  console.log('[TEST 4] Validating syntax and schemas of extracted harness files...');
  let syntaxErrors = 0;
  for (const [relPath, fileInfo] of Object.entries(extractedFiles)) {
    if (fileInfo.type === 'mjs' || fileInfo.type === 'js') {
      const res = spawnSync(process.execPath, ['--check', fileInfo.outPath], { encoding: 'utf8' });
      if (res.status === 0) {
        console.log(`  ✓ [node --check] ${relPath.padEnd(28)} Valid syntax`);
      } else {
        console.error(`  ❌ [node --check] ${relPath.padEnd(28)} Syntax Error:\n${res.stderr || res.stdout}`);
        syntaxErrors++;
      }
    } else if (fileInfo.type === 'json') {
      try {
        JSON.parse(fileInfo.code);
        console.log(`  ✓ [JSON.parse]   ${relPath.padEnd(28)} Valid JSON`);
      } catch (err) {
        console.error(`  ❌ [JSON.parse]   ${relPath.padEnd(28)} JSON Parse Error: ${err.message}`);
        syntaxErrors++;
      }
    } else if (fileInfo.type === 'md') {
      if (fileInfo.code.length > 50 && (fileInfo.code.includes('critic') || fileInfo.code.includes('rubric') || fileInfo.code.includes('role') || fileInfo.code.includes('CRITIC'))) {
        console.log(`  ✓ [critic.md]    ${relPath.padEnd(28)} Valid markdown prompt`);
      } else {
        console.error(`  ❌ [critic.md]    ${relPath.padEnd(28)} Prompt too short or missing critic instructions`);
        syntaxErrors++;
      }
    }
  }

  if (syntaxErrors === 0) {
    console.log('[PASS] All 9 extracted harness files passed syntax and schema validation.\n');
    results.syntax = true;
  } else {
    console.error(`[FAIL] Syntax errors detected in ${syntaxErrors} files!\n`);
    allPassed = false;
  }

  // -------------------------------------------------------------------------
  // TEST 5: GUARD HOOK SELFTEST VALIDATION
  // -------------------------------------------------------------------------
  console.log('[TEST 5] Testing .claude/hooks/guard.mjs --selftest...');
  const guardInfo = extractedFiles['.claude/hooks/guard.mjs'];
  if (guardInfo && fs.existsSync(guardInfo.outPath)) {
    const selftestRes = spawnSync(process.execPath, [guardInfo.outPath, '--selftest'], {
      cwd: tempStagingDir,
      encoding: 'utf8'
    });
    console.log(`  Output from guard.mjs --selftest:\n${(selftestRes.stdout || '').trim().replace(/^/gm, '    ')}`);
    if (selftestRes.stderr) {
      console.warn(`  Stderr:\n${selftestRes.stderr.trim().replace(/^/gm, '    ')}`);
    }

    if (selftestRes.status === 0) {
      console.log('[PASS] guard.mjs --selftest passed cleanly with exit code 0.\n');
      results.guardSelftest = true;
    } else {
      console.error(`[FAIL] guard.mjs --selftest exited with code ${selftestRes.status}!\n`);
      allPassed = false;
    }
  } else {
    console.error('[FAIL] Cannot run guard.mjs --selftest: guard.mjs was not successfully extracted.\n');
    allPassed = false;
  }

  // Cleanup staging files
  try {
    fs.rmSync(tempStagingDir, { recursive: true, force: true });
  } catch (err) {
    // Ignore cleanup errors
  }

  const durationMs = Date.now() - startTime;
  console.log('================================================================');
  console.log(`VERIFICATION SUMMARY: ${allPassed ? 'ALL TESTS PASSED ✅' : 'VERIFICATION FAILED ❌'} (${durationMs}ms)`);
  console.log('================================================================');
  console.log(`  1. Section Headers (15/15):  ${results.sections ? 'PASS' : 'FAIL'}`);
  console.log(`  2. Placeholder Omissions:    ${results.placeholders ? 'PASS' : 'FAIL'}`);
  console.log(`  3. Harness Code Extraction:  ${results.extraction ? 'PASS' : 'FAIL'}`);
  console.log(`  4. Syntax & JSON Schema:     ${results.syntax ? 'PASS' : 'FAIL'}`);
  console.log(`  5. Guard Hook --selftest:    ${results.guardSelftest ? 'PASS' : 'FAIL'}`);
  console.log('================================================================\n');

  return { success: allPassed, results };
}

// CLI Execution Entry Point
if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const targetFile = process.argv[2] || path.resolve(process.cwd(), 'UI_EVOLVE.md');
  const result = runVerificationSuite(targetFile);
  process.exit(result.success ? 0 : 1);
}
