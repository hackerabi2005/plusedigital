import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const promptPath = path.resolve('.agents/teamwork/explorer_remedy_score/test_prompt.txt');
const logPath = path.resolve('.agents/teamwork/explorer_remedy_score/test_output3.log');
const receiverFile = path.resolve('.agents/teamwork/explorer_remedy_score/test_receiver.mjs');

console.log('Testing execSync with stdio: [ignore, pipe, pipe] and < redirection:');
try {
  const res = execSync(`node "${receiverFile}" < "${promptPath}" > "${logPath}" 2>&1`, {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe']
  });
  console.log('Result:', res);
  console.log('Log file size:', fs.readFileSync(logPath, 'utf8').length);
} catch (e) {
  console.log('Failed:', e.message);
}
