// ui-loop/run.js - the OUTER LOOP. Starts a fresh Claude Code run for each iteration, so a weak or
// forgetful agent can never quit the loop early or drown in its own context. State lives in ui-loop/ files.
//   node ui-loop/run.js [maxRuns]     (default 20)      Stop: Ctrl+C, or create the file ui-loop/STOP
// Optional env: UI_MAX_TURNS (150), UI_MAX_USD (5 per run), UI_TOOLS, UI_PERMISSION_MODE (dontAsk)
const fs = require('fs');
const { spawnSync } = require('child_process');

const maxRuns = Number(process.argv[2] || 20);
const read = f => { try { return fs.readFileSync(f, 'utf8'); } catch (e) { return null; } };
const stateOf = () => { try { return JSON.parse(read('ui-loop/STATE.json')); } catch (e) { return {}; } };
const log = msg => {
  const line = new Date().toISOString() + '  ' + msg;
  console.log(line);
  try { fs.appendFileSync('ui-loop/runner.log', line + '\n'); } catch (e) { /* ignore */ }
};

const prompt = read('UI_LOOP.md');
if (!prompt) { console.error('UI_LOOP.md not found. Run this from the repo root.'); process.exit(1); }

const tools = process.env.UI_TOOLS || 'Read,Edit,Write,Glob,Grep,Bash';
const mode = process.env.UI_PERMISSION_MODE || 'dontAsk';
let stuck = 0;

for (let i = 1; i <= maxRuns; i++) {
  if (fs.existsSync('ui-loop/STOP')) { log('STOP file found - ending.'); break; }
  const before = stateOf();
  if (before.done === true) { log('STATE.done is true - ending.'); break; }
  const dirty = (spawnSync('git', ['status', '--porcelain'], { encoding: 'utf8' }).stdout || '').split('\n').filter(Boolean).length;
  log('run ' + i + '/' + maxRuns + ' - iteration counter ' + (before.iteration || 0) + ', uncommitted files: ' + dirty);

  const args = ['-p', '--permission-mode', mode, '--allowedTools', tools,
    '--max-turns', process.env.UI_MAX_TURNS || '150', '--max-budget-usd', process.env.UI_MAX_USD || '5'];
  const note = '\n\nRUNNER NOTE: MODE=SINGLE_ITERATION. Do exactly ONE iteration of section 5, save state, then stop.\n';
  const r = spawnSync('claude', args, { input: prompt + note, encoding: 'utf8', stdio: ['pipe', 'inherit', 'inherit'], shell: process.platform === 'win32' });
  if (r.error) log('could not start claude: ' + r.error.message);

  const after = stateOf();
  log('claude exit code ' + r.status + '; iteration counter now ' + (after.iteration || 0));
  stuck = (after.iteration || 0) > (before.iteration || 0) ? 0 : stuck + 1;
  if (stuck >= 3) { log('Three runs in a row made no progress. Stopping so you do not burn money. Read ui-loop/runner.log and ui-loop/NOTES_FOR_HUMAN.md.'); break; }
}
log('runner finished.');
