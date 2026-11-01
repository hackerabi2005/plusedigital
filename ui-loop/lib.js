// ui-loop/lib.js - shared helpers: page list, viewports, server start, browser launch.
const http = require('http');
const fs = require('fs');
const { spawn } = require('child_process');
let pw;
try { pw = require('playwright'); } catch (e) { pw = require('playwright-core'); }

const PORT = Number(process.env.SNAP_PORT || 3100);

const PAGES = [
  { name: 'Dashboard', url: '/home/index' },
  { name: 'Calendar', url: '/calendar/index' },
  { name: 'Appointment_List', url: '/home/appointmentlist' },
  { name: 'Dental_Consultation', url: '/dental/consultation' },
  { name: 'Patient_Detail', url: '/patient/detail' },
  { name: 'Laboratory', url: '/lab/laboratory' },
  { name: 'Patient_Connect', url: '/patientconnect/index' },
  { name: 'Reports', url: '/report/reports' },
  { name: 'Social', url: '/social/index' },
  { name: 'Settings', url: '/home/settings' },
  { name: 'Search', url: '/home/search' },
  { name: 'Profile_View', url: '/home/profileview' },
  { name: 'Support', url: '/home/support' },
  { name: 'FAQ', url: '/home/faq' },
  { name: 'Videos', url: '/home/videos' },
  { name: 'Login', url: '/account/login' }
];

const VPS = {
  desktop: { w: 1440, h: 900 },
  tablet: { w: 1024, h: 768 },
  phone: { w: 390, h: 844, mobile: true }
};

function ping(port) {
  return new Promise(resolve => {
    const req = http.get({ host: 'localhost', port, path: '/account/login', timeout: 1500 }, res => { res.resume(); resolve(true); });
    req.on('error', () => resolve(false));
    req.on('timeout', () => { req.destroy(); resolve(false); });
  });
}

// Starts "node server.js" on the port unless something already answers there. Returns the child process or null.
async function startServer(port = PORT) {
  if (await ping(port)) return null;
  const child = spawn(process.execPath, ['server.js'], { env: { ...process.env, PORT: String(port) }, stdio: 'ignore' });
  for (let i = 0; i < 60; i++) {
    if (await ping(port)) return child;
    await new Promise(r => setTimeout(r, 250));
  }
  child.kill();
  throw new Error('server.js did not start on port ' + port + ' - run this from the repo root');
}

async function launchBrowser() {
  const opts = { headless: true };
  const fallbackChrome = 'C:\\Users\\Abish\\AppData\\Local\\ms-playwright\\chromium-1228\\chrome-win64\\chrome.exe';
  opts.executablePath = process.env.CHROMIUM_PATH || (fs.existsSync(fallbackChrome) ? fallbackChrome : undefined);
  if (process.env.CHROMIUM_ARGS) opts.args = process.env.CHROMIUM_ARGS.split(' ').filter(Boolean);
  try {
    return await pw.chromium.launch(opts);
  } catch (e) {
    console.error('BROWSER LAUNCH FAILED: ' + e.message.split('\n')[0]);
    console.error('Fix 1: set CHROMIUM_PATH to the chrome.exe path that is hard-coded in snapshot_all_pages.js');
    console.error('Fix 2 (only if Fix 1 fails): npx playwright install chromium');
    process.exit(2);
  }
}

module.exports = { PORT, BASE: 'http://localhost:' + PORT, PAGES, VPS, ping, startServer, launchBrowser };
