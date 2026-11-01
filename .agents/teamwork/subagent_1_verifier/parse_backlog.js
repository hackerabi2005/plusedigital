const fs = require('fs');
const path = require('path');

const root = 'c:\\Users\\Abish\\Desktop\\REA';
const backlogPath = path.join(root, 'docs', 'ui-upgrade', 'backlog.csv');

const content = fs.readFileSync(backlogPath, 'utf8');
const lines = content.split('\r\n').join('\n').split('\n').filter(l => l.trim().length > 0);
const header = lines[0];

console.log('Total lines in backlog.csv:', lines.length);
console.log('Header:', header);

// Parse CSV lines handling quoted commas
function parseCSVLine(line) {
  const result = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (char === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (char === ',' && !inQuotes) {
      result.push(current);
      current = '';
    } else {
      current += char;
    }
  }
  result.push(current);
  return result;
}

const tasks = [];
for (let i = 1; i < lines.length; i++) {
  const cols = parseCSVLine(lines[i]);
  tasks.push({
    id: cols[0],
    phase: cols[1],
    stream: cols[2],
    screen: cols[3],
    description: cols[4],
    severity: cols[5],
    certainty: cols[6],
    source: cols[7],
    points: cols[8],
    status: cols[9],
    category: cols[10],
    details: cols[11]
  });
}

console.log(`Parsed ${tasks.length} tasks (from ${tasks[0].id} to ${tasks[tasks.length - 1].id})`);
