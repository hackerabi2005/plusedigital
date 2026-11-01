const fs = require('fs');
const path = require('path');

const serverFile = path.join(__dirname, '..', '..', '..', 'server.js');
const content = fs.readFileSync(serverFile, 'utf8');
const lines = content.split('\n');

const routes = [];
let currentRoute = null;

lines.forEach((line, idx) => {
  const lineNum = idx + 1;
  const match = line.match(/if\s*\(([^)]*pathname[^)]*)\)/);
  if (match) {
    const cond = match[1];
    // extract all pathname literals
    const pathMatches = [...cond.matchAll(/pathname(?:\.startsWith\(['"]([^'"]+)['"]\)| === ['"]([^'"]+)['"])/g)];
    const paths = pathMatches.map(m => m[1] || m[2]);
    if (paths.length > 0) {
      routes.push({
        line: lineNum,
        condition: cond.trim(),
        paths: paths,
        context: lines.slice(idx, Math.min(lines.length, idx + 25)).join('\n')
      });
    }
  }
});

console.log('Total route blocks found in server.js:', routes.length);

const parsedRoutes = routes.map(r => {
  const isPost = /req\.method\s*===\s*['"]POST['"]/i.test(r.context) || /parseBody/i.test(r.context);
  const isGet = /req\.method\s*===\s*['"]GET['"]/i.test(r.context) || !isPost;
  const sendsJson = /sendJson/i.test(r.context);
  const sendsHtml = /sendHtml/i.test(r.context);
  const readsPartial = /readPartial\(['"]([^'"]+)['"]\)/i.exec(r.context);
  const readsPage = /readPage\(['"]([^'"]+)['"]\)/i.exec(r.context);

  return {
    line: r.line,
    paths: r.paths,
    method: isPost && isGet ? 'GET/POST' : (isPost ? 'POST' : 'GET'),
    responseType: sendsJson ? 'JSON' : (sendsHtml ? 'HTML' : 'Other'),
    source: readsPage ? `Page: ${readsPage[1]}` : (readsPartial ? `Partial: ${readsPartial[1]}` : 'Dynamic/Inline')
  };
});

console.log(JSON.stringify(parsedRoutes, null, 2));
