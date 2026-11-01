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

allFiles.forEach(file => {
  const lines = fs.readFileSync(file, 'utf8').split('\n');
  lines.forEach((line, idx) => {
    // Check if line mentions patient name, mobile, phone, mrn, id
    if (/(patient\s*name|patientname|patient\s*id|patientid|patient\s*mobile|patientmobile|phone\s*number|mobile\s*number)/i.test(line)) {
      console.log(`${file}:${idx+1}: ${line.trim().slice(0, 120)}`);
    }
  });
});
