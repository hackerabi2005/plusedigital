const fs = require('fs');

const content = fs.readFileSync('docs/ui-upgrade/backlog.csv', 'utf8');
const lines = content.trim().split(/\r?\n/);

const phasePoints = {};
const phaseTasks = {};

lines.slice(1).forEach((l, idx) => {
  // RFC 4180 parsing
  const parts = [];
  let cur = '', inQ = false;
  for (let i = 0; i < l.length; i++) {
    const c = l[i];
    if (c === '"') {
      if (inQ && l[i+1] === '"') { cur += '"'; i++; }
      else { inQ = !inQ; }
    } else if (c === ',' && !inQ) {
      parts.push(cur);
      cur = '';
    } else {
      cur += c;
    }
  }
  parts.push(cur);

  // If line 70 had unquoted comma:
  let phase, pts, id;
  if (parts.length === 10 && parts[0] === 'TASK-069') {
    id = parts[0];
    phase = parts[1];
    pts = parseFloat(parts[9]);
  } else {
    id = parts[0];
    phase = parts[1];
    pts = parseFloat(parts[8]);
  }
  phasePoints[phase] = (phasePoints[phase] || 0) + pts;
  phaseTasks[phase] = (phaseTasks[phase] || 0) + 1;
});

console.log('Phase breakdown in backlog.csv:');
console.table(Object.keys(phasePoints).map(p => ({
  Phase: p,
  Tasks: phaseTasks[p],
  Points: phasePoints[p]
})));

const totalPoints = Object.values(phasePoints).reduce((a, b) => a + b, 0);
console.log('Total backlog.csv points:', totalPoints);
