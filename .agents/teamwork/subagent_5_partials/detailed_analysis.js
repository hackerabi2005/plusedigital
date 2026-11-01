const fs = require('fs');
const path = require('path');

const PARTIALS_DIR = path.resolve('c:/Users/Abish/Desktop/REA/cleaned-partials');
const files = fs.readdirSync(PARTIALS_DIR).filter(f => f.endsWith('.html')).sort();

const fullAnalysis = [];

files.forEach((file, index) => {
  const filePath = path.join(PARTIALS_DIR, file);
  const content = fs.readFileSync(filePath, 'utf8');
  const lines = content.split('\n');

  const analysis = {
    index: index + 1,
    file,
    lineCount: lines.length,
    byteSize: Buffer.byteLength(content, 'utf8'),
    styleBlocks: [],
    inlineStyles: [],
    zIndexes: [],
    importants: [],
    classes: new Set(),
    ids: [],
    pseudoClassInClassAttribute: [],
    customOrWeirdAttributes: [],
    buttons: [],
    modals: [],
    tables: [],
    forms: []
  };

  // Find style blocks
  const styleRegex = /<style\b[^>]*>([\s\S]*?)<\/style>/gi;
  let m;
  while ((m = styleRegex.exec(content)) !== null) {
    const startLine = content.substring(0, m.index).split('\n').length;
    const endLine = content.substring(0, styleRegex.lastIndex).split('\n').length;
    analysis.styleBlocks.push({
      startLine,
      endLine,
      content: m[1]
    });
  }

  lines.forEach((line, idx) => {
    const lineNum = idx + 1;

    // Inline style
    const inlineM = /style\s*=\s*["']([^"']*)["']/gi;
    let im;
    while ((im = inlineM.exec(line)) !== null) {
      analysis.inlineStyles.push({
        line: lineNum,
        style: im[1]
      });
    }

    // z-index
    const zM = /z-index\s*:\s*([^;!"']+)/gi;
    let zm;
    while ((zm = zM.exec(line)) !== null) {
      analysis.zIndexes.push({
        line: lineNum,
        val: zm[1].trim()
      });
    }

    // !important
    if (line.includes('!important')) {
      analysis.importants.push({
        line: lineNum,
        content: line.trim()
      });
    }

    // Classes
    const cM = /class\s*=\s*["']([^"']*)["']/gi;
    let cm;
    while ((cm = cM.exec(line)) !== null) {
      cm[1].split(/\s+/).filter(Boolean).forEach(c => {
        analysis.classes.add(c);
        if (c.includes(':')) {
          analysis.pseudoClassInClassAttribute.push({
            line: lineNum,
            className: c
          });
        }
      });
    }

    // IDs
    const idM = /id\s*=\s*["']([^"']*)["']/gi;
    let idm;
    while ((idm = idM.exec(line)) !== null) {
      analysis.ids.push({
        line: lineNum,
        id: idm[1]
      });
    }

    // Modals
    if (line.includes('modal') && (line.includes('class=') || line.includes('id='))) {
      analysis.modals.push({
        line: lineNum,
        snippet: line.trim()
      });
    }

    // Tables
    if (line.includes('<table') || line.includes('class="table') || line.includes("class='table")) {
      analysis.tables.push({
        line: lineNum,
        snippet: line.trim()
      });
    }

    // Buttons
    if (line.includes('<button') || line.includes('class="btn') || line.includes("class='btn")) {
      analysis.buttons.push({
        line: lineNum,
        snippet: line.trim()
      });
    }
  });

  analysis.classes = Array.from(analysis.classes);
  fullAnalysis.push(analysis);
});

fs.writeFileSync(
  path.resolve(__dirname, 'detailed_partials_breakdown.json'),
  JSON.stringify(fullAnalysis, null, 2)
);

console.log('Processed all 24 partial templates into detailed_partials_breakdown.json');
