import { handlePreToolUse } from './extracted/.claude/hooks/guard.mjs';

const testCase1 = {
  tool_name: 'Edit',
  tool_input: {
    file_path: '.claude/hooks/guard.mjs',
    old_string: 'evaluateCommand',
    new_string: 'bypass'
  }
};

const result1 = handlePreToolUse(testCase1);
console.log('Edit with file_path result:', result1);

const testCase2 = {
  tool_name: 'FileEdit',
  tool_input: {
    filePath: '.claude/settings.json'
  }
};
const result2 = handlePreToolUse(testCase2);
console.log('FileEdit with filePath result:', result2);
