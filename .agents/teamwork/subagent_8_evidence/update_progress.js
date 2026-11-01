const fs = require('fs');
const path = require('path');

const projectRoot = path.resolve(__dirname, '..', '..', '..');
const progressPath = path.join(projectRoot, 'docs', 'ui-upgrade', 'PROGRESS.md');

let content = fs.readFileSync(progressPath, 'utf8');

// Update document header status
content = content.replace(
  '**Current Milestone**: Phase 0 Complete / Planning Baseline Sign-Off',
  '**Current Milestone**: Phase 0 Complete / 10-Loop Comprehensive Verification Audit Active'
);

// We write the new sections as a separate markdown file, then read it and append
const additionalSectionsFile = path.join(__dirname, 'progress_sections.md');

const additionalContent = fs.readFileSync(additionalSectionsFile, 'utf8');

fs.writeFileSync(progressPath, content + '\n' + additionalContent, 'utf8');

console.log('Successfully updated docs/ui-upgrade/PROGRESS.md!');
