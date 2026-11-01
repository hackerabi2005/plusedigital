
let data = '';
process.stdin.on('data', chunk => data += chunk);
process.stdin.on('end', () => {
  console.log('RECEIVED STDIN LINES:', data.split('\n').length);
  console.log('FULL DATA:\n' + data);
});
