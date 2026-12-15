const fs = require('fs');
const os = require('os');
const path = require('path');
const {
  DEFAULT_BASE_URL,
  DEFAULT_REPORT_DIR,
  istNow,
  launchBrowser,
  loginDoctor,
  writeJson
} = require('./lib');

async function seedOne(page) {
  return page.evaluate(async () => {
    const pr = await fetch('/home/quickaddpatient', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
      body: JSON.stringify({ FirstName: 'FT2 Repro', LastName: 'Check', CellPhone: '9840055667', Gender: '1', Location: 'loc-1' })
    }).then(r => r.json());
    const st = await fetch('/api/local-store').then(r => r.json());
    const pid = pr?.patient?.id || pr?.patientId || st?.state?.patients?.[0]?.id;
    const bfd = new URLSearchParams({
      patientId: String(pid),
      invoiceType: 'op',
      description: 'FT2 Repro Bill',
      total: '1500',
      paid: '500',
      paymentMode: 'Cash'
    });
    await fetch('/patient/getaddbill', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: bfd.toString()
    });
    const k = await fetch('/api/dashboard/kpis').then(r => r.json());
    return { pid, kpis: k?.kpis };
  });
}

async function main() {
  const baseUrl = process.env.BASE_URL || DEFAULT_BASE_URL;
  const qa2 = { id: process.env.QA_LOGIN_2 || 'DG-FT2E', pw: process.env.QA_PASSWORD_2 };
  if (!qa2.pw) throw new Error('QA_PASSWORD_2 required');

  const shotDir = path.join(DEFAULT_REPORT_DIR, 'screenshots');
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dg-repro2-'));
  const { browser } = await launchBrowser();
  const out = { timestamp: istNow(), wrongStructRepro2: {}, emptyJsonRepro2: {}, twoWindowRepro2: {}, sessionLostRepro2: {} };

  try {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await ctx.newPage();
    await loginDoctor(page, baseUrl, qa2.id, qa2.pw);

    // Repro 2A: wrong-structure JSON wipes all clinic data with "imported successfully"
    const s1 = await seedOne(page);
    await page.goto(`${baseUrl}/home/profileview`, { waitUntil: 'networkidle' });
    await page.screenshot({ path: path.join(shotDir, 'BUG-IMPORT-WIPE-before.png'), fullPage: false });
    const badStructPath = path.join(tmpDir, 'wrong-structure.json');
    fs.writeFileSync(badStructPath, JSON.stringify({ hello: 'world', notADentagramBackup: true }), 'utf8');
    await page.setInputFiles('#importBackupInput', badStructPath);
    await page.waitForTimeout(1000);
    const fb1 = (await page.locator('#localDataFeedback').textContent().catch(() => '')).trim();
    const kAfterBadStruct = await page.evaluate(() => fetch('/api/dashboard/kpis').then(r => r.json()).then(x => x.kpis));
    await page.screenshot({ path: path.join(shotDir, 'BUG-IMPORT-WIPE-after.png'), fullPage: false });
    out.wrongStructRepro2 = { beforeKpis: s1.kpis, feedback: fb1, afterKpis: kAfterBadStruct, wipedAllData: kAfterBadStruct?.activePatients === 0 && kAfterBadStruct?.totalCollected === 0 };

    // Repro 2B: 0-byte empty.json wipes all clinic data silently!
    const s2 = await seedOne(page);
    await page.goto(`${baseUrl}/home/profileview`, { waitUntil: 'networkidle' });
    const emptyPath = path.join(tmpDir, 'empty.json');
    fs.writeFileSync(emptyPath, '', 'utf8');
    await page.setInputFiles('#importBackupInput', emptyPath);
    await page.waitForTimeout(1000);
    const fb2 = (await page.locator('#localDataFeedback').textContent().catch(() => '')).trim();
    const kAfterEmpty = await page.evaluate(() => fetch('/api/dashboard/kpis').then(r => r.json()).then(x => x.kpis));
    out.emptyJsonRepro2 = { beforeKpis: s2.kpis, feedback: fb2, afterKpis: kAfterEmpty, wipedAllData: kAfterEmpty?.activePatients === 0 && kAfterEmpty?.totalCollected === 0 };

    // Repro 2C: two-window silent overwrite on clinical allergies + session lost mid-form generic alert
    const s3 = await seedOne(page);
    const page2 = await ctx.newPage();
    await page.goto(`${baseUrl}/patient/detail?patientid=${s3.pid}`, { waitUntil: 'networkidle' });
    await page2.goto(`${baseUrl}/patient/detail?patientid=${s3.pid}`, { waitUntil: 'networkidle' });
    await page.click('#pdBtnEditProfile');
    await page2.click('#pdBtnEditProfile');
    await page.waitForSelector('#pdFullEditForm', { state: 'visible', timeout: 6000 });
    await page2.waitForSelector('#pdFullEditForm', { state: 'visible', timeout: 6000 });
    await page.fill('#edAllergies', 'Penicillin-TabA');
    await Promise.all([page.waitForResponse(r => r.request().method() === 'POST'), page.click('#pdFullEditForm button[type="submit"]')]);
    await page.waitForTimeout(300);
    await page2.fill('#edAllergies', 'Aspirin-TabB');
    const [r2] = await Promise.all([page2.waitForResponse(r => r.request().method() === 'POST'), page2.click('#pdFullEditForm button[type="submit"]')]);
    await page2.waitForTimeout(400);
    const finalBanner = (await page2.locator('#pdHeaderAllergyBanner').innerText().catch(() => '')).trim();
    out.twoWindowRepro2 = { status: r2.status(), finalBanner, silentOverwrite: r2.status() === 200 && finalBanner.includes('Aspirin-TabB') && !finalBanner.includes('Penicillin-TabA') };

    // Repro 2D: session lost mid-form
    await page.goto(`${baseUrl}/patient/detail?patientid=${s3.pid}`, { waitUntil: 'networkidle' });
    await page.click('#pdBtnEditProfile');
    await page.waitForSelector('#pdFullEditForm', { state: 'visible', timeout: 6000 });
    await page.fill('#edAllergies', 'UnsavedAllergyRepro2');
    await page2.goto(`${baseUrl}/account/logoff`, { waitUntil: 'networkidle' });
    await page.click('#pdFullEditForm button[type="submit"]');
    await page.waitForTimeout(1000);
    out.sessionLostRepro2 = {
      alert: (await page.locator('.alert, .ui-error-banner, [role="alert"]').first().innerText().catch(() => '')).trim(),
      keptValue: await page.locator('#edAllergies').inputValue().catch(() => null),
      mentionsSessionExpired: /session|sign in|expired|log in/i.test((await page.locator('.alert, .ui-error-banner, [role="alert"]').first().innerText().catch(() => '')).trim())
    };
    await ctx.close();

    // Clean DG-FT2E back to 0 patients via clear-patients
    const ctxClean = await browser.newContext();
    const pClean = await ctxClean.newPage();
    await loginDoctor(pClean, baseUrl, qa2.id, qa2.pw);
    await pClean.evaluate(() => fetch('/api/local-store/clear-patients', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }));
    await ctxClean.close();
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
    await browser.close();
  }

  writeJson(path.join(DEFAULT_REPORT_DIR, 'results', 'phase6_10b_repro2.json'), out);
  console.log('REPRO 2 SUMMARY:', JSON.stringify(out, null, 2));
}

main().catch(err => { console.error(err); process.exit(1); });
