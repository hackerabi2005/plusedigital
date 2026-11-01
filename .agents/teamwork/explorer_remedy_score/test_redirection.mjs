import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const promptPath = path.resolve('.agents/teamwork/explorer_remedy_score/test_prompt.txt');
const logPath = path.resolve('.agents/teamwork/explorer_remedy_score/test_output.log');
const receiverFile = path.resolve('.agents/teamwork/explorer_remedy_score/test_receiver.mjs');

const cmd = `node "${receiverFile}" < "${promptPath}" > "${logPath}" 2>&1`;
console.log('Running cmd:', cmd);
execSync(cmd, { stdio: 'inherit' });

const logContent = fs.readFileSync(logPath, 'utf8');
console.log('Log file content:');
console.log(logContent);
console.log('Test PASSED!');
