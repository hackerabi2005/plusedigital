import process from 'node:process';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

console.log('Testing Remedy Implementations...');

// -------------------------------------------------------------
// Test 1: Finding 5 - Guard regex & file_path interception
// -------------------------------------------------------------
function handlePreToolUse(payload) {
  if (!payload) return { decision: 'allow' };

  const toolName = payload.tool_name || payload.toolName || '';
  const toolInput = payload.tool_input || payload.toolInput || {};

  // Check file writes to protected guard files
  if (/^(filewrite|write_to_file|replace_file_content|edit|write|multiedit)$/i.test(toolName)) {
    const targetFile = toolInput.file_path || toolInput.filePath || toolInput.TargetFile || toolInput.targetFile || toolInput.path || toolInput.file || '';
    const normalized = targetFile.replace(/\\/g, '/');
    if (/(guard\.mjs|\.claude\/settings\.json)$/i.test(normalized)) {
      return {
        decision: 'deny',
        reason: '[SECURITY GUARD DENIED] Modifications to security guard hooks and settings are forbidden.'
      };
    }
  }

  return { decision: 'allow' };
}

const testBypassCases = [
  { tool_name: 'Edit', tool_input: { file_path: '.claude/hooks/guard.mjs' } },
  { tool_name: 'edit', tool_input: { file_path: '.claude/settings.json' } },
  { tool_name: 'Write', tool_input: { path: '.claude/hooks/guard.mjs' } },
  { tool_name: 'MultiEdit', tool_input: { file_path: '.claude/hooks/guard.mjs' } },
  { tool_name: 'write_to_file', tool_input: { TargetFile: '.claude/hooks/guard.mjs' } },
  { tool_name: 'replace_file_content', tool_input: { TargetFile: '.claude/hooks/guard.mjs' } },
  { tool_name: 'Edit', tool_input: { file_path: 'C:\\Users\\Abish\\Desktop\\REA\\.claude\\hooks\\guard.mjs' } },
  { tool_name: 'Edit', tool_input: { file_path: 'cleaned-pages/home_index.html' } } // should allow
];

console.log('\n--- Test 1 Results ---');
for (const tc of testBypassCases) {
  const res = handlePreToolUse(tc);
  const isDenyTarget = /(guard\.mjs|\.claude\/settings\.json)/i.test(JSON.stringify(tc.tool_input));
  const expected = isDenyTarget ? 'deny' : 'allow';
  console.log(`Tool: ${tc.tool_name}, input: ${JSON.stringify(tc.tool_input)} -> ${res.decision} (Expected: ${expected})`);
  if (res.decision !== expected) {
    throw new Error(`Mismatch on ${tc.tool_name}: got ${res.decision}, expected ${expected}`);
  }
}

// Subprocess test simulating Claude Code PreToolUse hook execution
const scriptCode = `
import process from 'node:process';
${handlePreToolUse.toString()}
let raw = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', c => raw += c);
process.stdin.on('end', () => {
  const payload = JSON.parse(raw);
  const res = handlePreToolUse(payload);
  if (res.decision === 'deny') {
    console.error(res.reason);
    process.exit(1);
  }
  process.exit(0);
});
`;

const tempHookPath = path.join(os.tmpdir(), 'test_hook_temp.mjs');
fs.writeFileSync(tempHookPath, scriptCode, 'utf8');

const spawnTest = spawnSync(process.execPath, [tempHookPath], {
  input: JSON.stringify({ tool_name: 'Edit', tool_input: { file_path: '.claude/hooks/guard.mjs' } }),
  encoding: 'utf8'
});

try { fs.unlinkSync(tempHookPath); } catch {}

console.log('Subprocess CLI hook test status:', spawnTest.status, '(Expected: 1)');
if (spawnTest.status !== 1) {
  throw new Error(`Expected exit code 1 from hook process, got ${spawnTest.status}`);
}


// -------------------------------------------------------------
// Test 2: Finding 6 - Active use of PERMITTED_COMMAND_PREFIXES
// -------------------------------------------------------------
const FORBIDDEN_COMMAND_PATTERNS = [
  {
    id: 'FS_ROOT_DELETE',
    regex: /\b(rm|rmdir|del|erase)\b.*(\/|[a-zA-Z]:\\|\*|\.\.|\/etc|\/usr|\/bin|\/home|\/var|\/Windows)/i,
    description: 'Destructive deletion of root, drive, parent directory, or wildcard target'
  },
  {
    id: 'HOOK_TAMPER',
    regex: /\b(rm|del|truncate|echo\s*>|cat\s*>).*(guard\.mjs|\.claude\/settings\.json)/i,
    description: 'Modifying or deleting security hooks and settings is strictly forbidden'
  }
];

const PERMITTED_COMMAND_PREFIXES = [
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

function isPermittedCommand(command) {
  if (!command || typeof command !== 'string' || command.trim() === '') return false;
  const trimmed = command.trim();
  return PERMITTED_COMMAND_PREFIXES.some(prefix =>
    trimmed === prefix || trimmed.startsWith(prefix + ' ') || trimmed.startsWith(prefix + '\t') || trimmed.startsWith(prefix + '\n')
  );
}

function evaluateCommand(command, options = {}) {
  if (!command || typeof command !== 'string' || command.trim() === '') {
    return { allowed: true, isPermitted: false };
  }

  const trimmed = command.trim();

  // 1. Hard denylist evaluation (Constitutional Safety Priority)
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

  // 2. Strict allowlist mode check if enabled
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

console.log('\n--- Test 2 Results ---');
console.log('Permitted check (node gate.mjs):', evaluateCommand('node gate.mjs'));
console.log('Permitted check (curl localhost):', evaluateCommand('curl http://localhost:3000/account/login'));
console.log('Strict check non-permitted (curl evil.com):', evaluateCommand('curl http://evil.com', { strict: true }));
console.log('Strict check permitted (node gate.mjs):', evaluateCommand('node gate.mjs', { strict: true }));
console.log('Tamper check (echo > guard.mjs):', evaluateCommand('echo "test" > .claude/hooks/guard.mjs'));

// -------------------------------------------------------------
// Test 3: Finding 7 - Dynamic Chromium resolution in capture.mjs
// -------------------------------------------------------------
function resolveChromiumExecutable() {
  if (process.env.CHROME_PATH && fs.existsSync(process.env.CHROME_PATH)) {
    return process.env.CHROME_PATH;
  }

  const candidateBases = [
    process.env.PLAYWRIGHT_BROWSERS_PATH,
    process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'ms-playwright') : null,
    path.join(os.homedir(), 'AppData', 'Local', 'ms-playwright'),
    process.env.XDG_CACHE_HOME ? path.join(process.env.XDG_CACHE_HOME, 'ms-playwright') : null,
    path.join(os.homedir(), '.cache', 'ms-playwright'),
    path.join(os.homedir(), 'Library', 'Caches', 'ms-playwright')
  ].filter(Boolean);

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
      // Ignore unreadable directories
    }
  }

  return undefined;
}

function getChromiumLaunchOptions(headless = true) {
  const options = { headless };
  const detectedPath = resolveChromiumExecutable();
  if (detectedPath) {
    options.executablePath = detectedPath;
  }
  return options;
}

console.log('\n--- Test 3 Results ---');
const detectedExe = resolveChromiumExecutable();
console.log('Dynamic resolved Chromium:', detectedExe);
console.log('File exists:', detectedExe ? fs.existsSync(detectedExe) : 'none');
console.log('Launch options:', getChromiumLaunchOptions(true));

console.log('\nAll remedy verification tests completed successfully!');
