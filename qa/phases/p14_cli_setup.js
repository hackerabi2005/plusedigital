/**
 * Helper to authenticate Doctor A in-memory (via Admin API reset-password)
 * and write a temporary Playwright storageState JSON in os.tmpdir() for playwright-cli -s=p14.
 * Zero passwords are ever printed or saved to disk.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { DEFAULT_BASE_URL, RUN_TAG, launchBrowser, loadHandoffCreds, loginAdmin, loginDoctor } = require('../lib');
const crypto = require('crypto');

async function main() {
  const baseUrl = process.env.BASE_URL || DEFAULT_BASE_URL;
  const creds = loadHandoffCreds();
  const docAId = `DG-A-${RUN_TAG}`;
  const tempPw = 'TmpP14#' + crypto.randomBytes(10).toString('hex') + '!';
  const outPath = path.join(os.tmpdir(), 'dg_p14_state.json');

  const { browser } = await launchBrowser({ channel: 'chrome' });
  try {
    const admCtx = await browser.newContext();
    const admPage = await admCtx.newPage();
    await loginAdmin(admPage, baseUrl, creds.adminPassword);
    const ok = await admPage.evaluate(async ({ loginId, pw }) => {
      const list = await fetch('/api/admin/doctors').then(r => r.json()).then(x => x.doctors || []);
      const found = list.find(d => String(d.loginId || '').toUpperCase() === loginId.toUpperCase());
      if (!found) return false;
      const r = await fetch('/api/admin/doctors/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: found.id, password: pw })
      });
      return r.ok;
    }, { loginId: docAId, pw: tempPw });
    await admCtx.close();
    if (!ok) throw new Error(`Could not refresh session for ${docAId}`);

    const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await ctx.newPage();
    await loginDoctor(page, baseUrl, docAId, tempPw);
    await page.goto(`${baseUrl}/home/index`, { waitUntil: 'networkidle' });
    await ctx.storageState({ path: outPath });
    await ctx.close();
    console.log(outPath);
  } finally {
    await browser.close();
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
