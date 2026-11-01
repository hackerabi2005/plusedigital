import { execSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

// Test if claude -p reads from stdin or if < prompt.txt works
console.log('Testing claude -p behavior with --help or version...');
const ver = execSync('claude --version', { encoding: 'utf8' });
console.log('Claude version:', ver.trim());
