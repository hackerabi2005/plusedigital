import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const promptPath = path.resolve('.agents/teamwork/explorer_remedy_score/test_prompt.txt');
const logPath = path.resolve('.agents/teamwork/explorer_remedy_score/test_output2.log');
const receiverFile = path.resolve('.agents/teamwork/explorer_remedy_score/test_receiver.mjs');

// Test 1: execSync with cmd.exe default shell using `<`
console.log('Test 1: execSync with < redirection...');
try {
  execSync(`node "${receiverFile}" < "${promptPath}" > "${logPath}" 2>&1`);
  console.log('Test 1 success, log size:', fs.readFileSync(logPath, 'utf8').length);
} catch (e) {
  console.log('Test 1 failed:', e.message);
}

// Test 2: execSync with input option and writing log
console.log('Test 2: execSync with input option...');
try {
  const content = fs.readFileSync(promptPath, 'utf8');
  const res = execSync(`node "${receiverFile}"`, {
    input: content,
    encoding: 'utf8',
    stdio: ['pipe', 'pipe', 'pipe']
  });
  fs.writeFileSync(logPath, res, 'utf8');
  console.log('Test 2 success, log size:', res.length);
} catch (e) {
  console.log('Test 2 failed:', e.message);
}
