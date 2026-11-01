import { execSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const multilinePrompt = `You are an autonomous UI modernization engineer executing Iteration 1.
Active Focus Unit: [TEST] - Test Title
Target Files: server.js

Requirements:
1. Make surgical changes.
2. Adhere to WCAG 2.2 AA.
3. Preserve 100% legacy DOM IDs.`;

console.log('--- Testing Option 1: File input redirection via node ---');
const promptFile = path.resolve('.agents/teamwork/explorer_remedy_score/test_prompt.txt');
fs.writeFileSync(promptFile, multilinePrompt, 'utf8');

// Test if node receiver gets full prompt when passed via input:
const receiverScript = `
let data = '';
process.stdin.on('data', chunk => data += chunk);
process.stdin.on('end', () => {
  console.log('RECEIVED STDIN LINES:', data.split('\\n').length);
  console.log('FULL DATA:\\n' + data);
});
`;
const receiverFile = path.resolve('.agents/teamwork/explorer_remedy_score/test_receiver.mjs');
fs.writeFileSync(receiverFile, receiverScript, 'utf8');

const output1 = execSync(`node "${receiverFile}"`, {
  input: multilinePrompt,
  encoding: 'utf8'
});
console.log('Option 1 (execSync input) output:');
console.log(output1);

console.log('--- Testing Option 2: Reading from prompt file via Node stdin redirection ---');
// In shell: < promptFile
// On Windows cmd.exe: node receiver < promptFile
const output2 = execSync(`node "${receiverFile}" < "${promptFile}"`, {
  encoding: 'utf8'
});
console.log('Option 2 (cmd.exe < file) output:');
console.log(output2);
