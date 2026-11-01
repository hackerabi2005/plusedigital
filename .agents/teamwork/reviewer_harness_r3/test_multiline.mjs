import { execSync } from 'node:child_process';

const prompt = `Line 1
Line 2
Line 3`;

console.log('Testing execSync with multiline string on Windows cmd.exe...');
try {
  const cmd = `node -e "console.log(process.argv.slice(1))" "${prompt.replace(/"/g, '\\"')}"`;
  const res = execSync(cmd, { encoding: 'utf8' });
  console.log('Result:', res);
} catch (err) {
  console.error('Failed:', err.message);
}
