const fs = require('fs');
const path = require('path');

function getAllFiles(dir, fileList = []) {
  const files = fs.readdirSync(dir);
  for (const file of files) {
    const fullPath = path.join(dir, file);
    const stat = fs.statSync(fullPath);
    if (stat.isDirectory()) {
      getAllFiles(fullPath, fileList);
    } else {
      fileList.push(fullPath);
    }
  }
  return fileList;
}

const allFiles = getAllFiles('docs/ui-upgrade');

const terms = ['password', 'passwd', 'secret', 'bearer', 'api_key', 'apikey', 'credential', 'ssn', 'social security'];

allFiles.forEach(file => {
  const lines = fs.readFileSync(file, 'utf8').split('\n');
  lines.forEach((line, idx) => {
    terms.forEach(term => {
      const lower = line.toLowerCase();
      if (lower.includes(term)) {
        // filter out markdown descriptions or token names
        console.log(`${file}:${idx+1} [${term}]: ${line.trim().slice(0, 120)}`);
      }
    });
  });
});
