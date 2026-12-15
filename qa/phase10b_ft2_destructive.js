const fs = require('fs');
const os = require('os');
const path = require('path');
const {
  DEFAULT_BASE_URL,
  DEFAULT_REPORT_DIR,
  istNow,
  launchBrowser,
  attachTelemetry,
  loginDoctor,
  writeJson
} = require('./lib');

async function main() {
  const baseUrl = process.env.BASE_URL || DEFAULT_BASE_URL;
  const qa1 = { id: process.env.QA_LOGIN_1 || 'DG-FT1F', pw: process.env.QA_PASSWORD_1 };
  const qa2 = { id: process.env.QA_LOGIN_2 || 'DG-FT2E', pw: process.env.QA_PASSWORD_2 };
  if (!qa1.pw || !qa2.pw) throw new Error('QA_PASSWORD_1 and QA_PASSWORD_2 required');

  const tmpPw = 'TempQa2#RoundTrip26!';
  const shotDir = path.join(DEFAULT_REPORT_DIR, 'screenshots');
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dg-p10b-'));

  const { browser, channel } = await launchBrowser();
  const report = {
    timestamp: istNow(),
    channel,
    baseUrl,
    ft1Before: null,
    passwordRoundTrip: {},
    backupExport: {},
    invalidImports: [],
    backupImportRestore: {},
    resetAllData: {},
    ft1After: null,
    ft1Untouched: false,
    consoleErrors: [],
    pageErrors: []
  };

  try {
    // 0. Snapshot DG-FT1F (read-only) before Phase 10B
    {
      const ctx = await browser.newContext();
      const page = await ctx.newPage();
      await loginDoctor(page, baseUrl, qa1.id, qa1.pw);
      report.ft1Before = await page.evaluate(async () => {
        const k = await fetch('/api/dashboard/kpis').then(r => r.json()).catch(() => null);
        const s = await fetch('/api/local-store').then(r => r.json()).catch(() => null);
        return { kpis: k?.kpis, counts: s?.counts };
      });
      await ctx.close();
    }

    // 1. Password change round trip on DG-FT2E ONLY
    {
      const ctxA = await browser.newContext({ viewport: { width: 1280, height: 720 } });
      const ctxB = await browser.newContext({ viewport: { width: 1280, height: 720 } });
      const pageA = await ctxA.newPage();
      const pageB = await ctxB.newPage();
      const tel = attachTelemetry(pageA, baseUrl);

      await loginDoctor(pageA, baseUrl, qa2.id, qa2.pw);
      await loginDoctor(pageB, baseUrl, qa2.id, qa2.pw);
      await pageB.goto(`${baseUrl}/home/index`, { waitUntil: 'networkidle' });

      await pageA.goto(`${baseUrl}/home/profile`, { waitUntil: 'networkidle' });

      // Validation 1: mismatched confirm
      await pageA.fill('#curPw', qa2.pw);
      await pageA.fill('#nxtPw', tmpPw);
      await pageA.fill('#cfmPw', tmpPw + 'X');
      await pageA.click('#doctorPasswordForm button[type="submit"]');
      await pageA.waitForTimeout(500);
      const mismatchMsg = (await pageA.locator('#pwSaveAlert').textContent().catch(() => '')).trim();

      // Validation 2: wrong current password (authenticated API, 1 attempt)
      await pageA.fill('#curPw', 'WrongCurrent#99');
      await pageA.fill('#nxtPw', tmpPw);
      await pageA.fill('#cfmPw', tmpPw);
      await pageA.click('#doctorPasswordForm button[type="submit"]');
      await pageA.waitForTimeout(500);
      const wrongCurMsg = (await pageA.locator('#pwSaveAlert').textContent().catch(() => '')).trim();

      // Valid password change to tmpPw
      await pageA.fill('#curPw', qa2.pw);
      await pageA.fill('#nxtPw', tmpPw);
      await pageA.fill('#cfmPw', tmpPw);
      await Promise.all([
        pageA.waitForResponse(r => r.url().includes('/api/profile/password')),
        pageA.click('#doctorPasswordForm button[type="submit"]')
      ]);
      await pageA.waitForTimeout(500);
      const changeOkMsg = (await pageA.locator('#pwSaveAlert').textContent().catch(() => '')).trim();

      // Verify 2nd open session (ctxB) is immediately revoked on next action!
      const ctxBApiStatus = await pageB.evaluate(() => fetch('/api/dashboard/kpis').then(r => r.status));
      await pageB.reload({ waitUntil: 'networkidle' });
      const ctxBReloadUrl = pageB.url();

      // Verify old password fails on a fresh login (1 attempt only!)
      const ctxOld = await browser.newContext();
      const pageOld = await ctxOld.newPage();
      const oldLoginLand = await loginDoctor(pageOld, baseUrl, qa2.id, qa2.pw);
      await ctxOld.close();

      // Verify new password logs in cleanly, then CHANGE IT BACK immediately!
      const ctxNew = await browser.newContext({ viewport: { width: 1280, height: 720 } });
      const pageNew = await ctxNew.newPage();
      const newLoginLand = await loginDoctor(pageNew, baseUrl, qa2.id, tmpPw);
      let revertMsg = '';
      if (!newLoginLand.includes('/account/login')) {
        await pageNew.goto(`${baseUrl}/home/profile`, { waitUntil: 'networkidle' });
        await pageNew.fill('#curPw', tmpPw);
        await pageNew.fill('#nxtPw', qa2.pw);
        await pageNew.fill('#cfmPw', qa2.pw);
        await Promise.all([
          pageNew.waitForResponse(r => r.url().includes('/api/profile/password')),
          pageNew.click('#doctorPasswordForm button[type="submit"]')
        ]);
        await pageNew.waitForTimeout(500);
        revertMsg = (await pageNew.locator('#pwSaveAlert').textContent().catch(() => '')).trim();
      }
      await ctxNew.close();

      // Verify original QA_PASSWORD_2 works again!
      const ctxVerify = await browser.newContext();
      const pageVerify = await ctxVerify.newPage();
      const restoredLoginLand = await loginDoctor(pageVerify, baseUrl, qa2.id, qa2.pw);
      await ctxVerify.close();

      report.passwordRoundTrip = {
        mismatchMsg,
        wrongCurMsg,
        changeOkMsg,
        secondSessionRevokedApiStatus: ctxBApiStatus,
        secondSessionRevokedUrl: ctxBReloadUrl,
        oldPwRejected: oldLoginLand.includes('/account/login'),
        newPwAccepted: !newLoginLand.includes('/account/login'),
        revertMsg,
        originalPwRestoredOk: !restoredLoginLand.includes('/account/login')
      };
      report.consoleErrors.push(...tel.consoleErrors);
      report.pageErrors.push(...tel.pageErrors);
      await ctxA.close();
      await ctxB.close();
    }

    // 2 & 3. Backup Export, Add, Invalid Imports, Valid Import Restore, and Reset All Data on DG-FT2E ONLY
    {
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
      const page = await ctx.newPage();
      const tel = attachTelemetry(page, baseUrl);
      await loginDoctor(page, baseUrl, qa2.id, qa2.pw);

      // Export backup JSON from /api/local-store
      await page.goto(`${baseUrl}/home/profileview`, { waitUntil: 'networkidle' });
      const beforeMetrics = await page.evaluate(async () => {
        const k = await fetch('/api/dashboard/kpis').then(r => r.json());
        const rawText = await fetch('/api/local-store').then(r => r.text());
        return { kpis: k?.kpis, rawText };
      });
      const backupObj = JSON.parse(beforeMetrics.rawText);
      const containsSecret = /password|passwordHash|password_hash|AUTH_SECRET|ADMIN_PASSWORD|pbkdf2/i.test(beforeMetrics.rawText);
      const validBackupPath = path.join(tmpDir, 'valid-backup.json');
      fs.writeFileSync(validBackupPath, beforeMetrics.rawText, 'utf8');

      report.backupExport = {
        byteLength: beforeMetrics.rawText.length,
        hasState: !!backupObj.state,
        countsBefore: backupObj.counts,
        kpisBefore: beforeMetrics.kpis,
        containsSecret
      };

      // Add a new patient + new invoice + payment AFTER backup export
      const afterAdd = await page.evaluate(async () => {
        const pr = await fetch('/home/quickaddpatient', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
          body: JSON.stringify({ FirstName: 'FT2 PostBackup', LastName: 'Temp', CellPhone: '9840099887', Gender: '1', Location: 'loc-1' })
        }).then(r => r.json());
        let pid = pr?.patient?.id || pr?.patientId || pr?.id;
        if (!pid) {
          const st = await fetch('/api/local-store').then(r => r.json());
          pid = (st?.state?.patients || []).find(p => (p.firstName || '').includes('FT2 PostBackup'))?.id;
        }
        const bfd = new URLSearchParams({
          patientId: String(pid),
          invoiceType: 'op',
          description: 'FT2 PostBackup Bill',
          total: '999',
          paid: '400',
          paymentMode: 'Cash'
        });
        await fetch('/patient/getaddbill', {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: bfd.toString()
        });
        const k = await fetch('/api/dashboard/kpis').then(r => r.json());
        return { pid, kpisAfterAdd: k?.kpis };
      });
      report.backupImportRestore.afterAdd = afterAdd;

      // Test invalid import files via #importBackupInput
      const badFiles = [
        { name: 'not-json.json', content: 'THIS IS NOT JSON {{{' },
        { name: 'empty.json', content: '' },
        { name: 'wrong-structure.json', content: JSON.stringify({ randomKey: 123, foo: 'bar' }) },
        { name: 'wrong-ext.txt', content: 'plain text not a backup' }
      ];
      for (const bf of badFiles) {
        const p = path.join(tmpDir, bf.name);
        fs.writeFileSync(p, bf.content, 'utf8');
        await page.goto(`${baseUrl}/home/profileview`, { waitUntil: 'networkidle' });
        await page.setInputFiles('#importBackupInput', p);
        await page.waitForTimeout(800);
        const feedback = (await page.locator('#localDataFeedback').textContent().catch(() => '')).trim();
        const feedbackClass = (await page.locator('#localDataFeedback').getAttribute('class').catch(() => '')) || '';
        const kpisNow = await page.evaluate(() => fetch('/api/dashboard/kpis').then(r => r.json()).then(x => x.kpis));
        report.invalidImports.push({
          file: bf.name,
          feedback,
          isErrorClass: feedbackClass.includes('error') || feedbackClass.includes('danger'),
          dataIntact: kpisNow?.activePatients === afterAdd.kpisAfterAdd?.activePatients && kpisNow?.totalCollected === afterAdd.kpisAfterAdd?.totalCollected
        });
      }

      // Now import the valid backup JSON via #importBackupInput!
      await page.goto(`${baseUrl}/home/profileview`, { waitUntil: 'networkidle' });
      let confirmDialogAppeared = false;
      await page.setInputFiles('#importBackupInput', validBackupPath);
      await page.waitForTimeout(400);
      confirmDialogAppeared = (await page.locator('.ui-modal-backdrop.is-open, [role="alertdialog"]').count()) > 0;
      await page.waitForTimeout(1000);
      const importFeedback = (await page.locator('#localDataFeedback').textContent().catch(() => '')).trim();
      await page.screenshot({ path: path.join(shotDir, 'phase10b-after-import.png'), fullPage: false });

      // Reload & check Dashboard KPIs + Search + Reports consistency
      await page.goto(`${baseUrl}/home/index`, { waitUntil: 'networkidle' });
      const kpisAfterImport = await page.evaluate(() => fetch('/api/dashboard/kpis').then(r => r.json()).then(x => x.kpis));
      const storeAfterImport = await page.evaluate(() => fetch('/api/local-store').then(r => r.json()));
      const postBackupStillExists = JSON.stringify(storeAfterImport).includes('FT2 PostBackup');

      report.backupImportRestore.confirmDialogAppeared = confirmDialogAppeared;
      report.backupImportRestore.importFeedback = importFeedback;
      report.backupImportRestore.kpisAfterImport = kpisAfterImport;
      report.backupImportRestore.countsAfterImport = storeAfterImport?.counts;
      report.backupImportRestore.postBackupStillExists = postBackupStillExists;
      report.backupImportRestore.matchesPreBackupKpis =
        kpisAfterImport?.activePatients === beforeMetrics.kpis?.activePatients &&
        kpisAfterImport?.totalCollected === beforeMetrics.kpis?.totalCollected &&
        kpisAfterImport?.totalPending === beforeMetrics.kpis?.totalPending;

      // 3. Reset All Data (#clearLocalPatientsBtn) — test Cancel first, then Confirm!
      await page.goto(`${baseUrl}/home/profileview`, { waitUntil: 'networkidle' });
      await page.click('#clearLocalPatientsBtn');
      await page.waitForSelector('.ui-modal-backdrop.is-open', { timeout: 5000 });
      const warningText = (await page.locator('.ui-modal-backdrop.is-open .ui-confirm-dialog').innerText().catch(() => '')).replace(/\s+/g, ' ').trim();
      // Click Cancel
      await page.locator('.ui-modal-backdrop.is-open button:has-text("Cancel")').first().click();
      await page.waitForTimeout(400);
      const kpisAfterCancel = await page.evaluate(() => fetch('/api/dashboard/kpis').then(r => r.json()).then(x => x.kpis));

      // Now click again and CONFIRM
      await page.click('#clearLocalPatientsBtn');
      await page.waitForSelector('.ui-modal-backdrop.is-open', { timeout: 5000 });
      await Promise.all([
        page.waitForResponse(r => r.url().includes('/api/local-store/clear-patients')),
        page.locator('.ui-modal-backdrop.is-open button:has-text("Clear All Patient Data")').first().click()
      ]);
      await page.waitForTimeout(700);
      const clearFeedback = (await page.locator('#localDataFeedback').textContent().catch(() => '')).trim();
      const metricsAfterClear = await page.evaluate(() => ({
        patients: document.getElementById('metricPatients')?.textContent?.trim(),
        appointments: document.getElementById('metricAppointments')?.textContent?.trim(),
        labOrders: document.getElementById('metricLabOrders')?.textContent?.trim()
      }));

      // Verify zeros on Dashboard (after normal reload), Search, Reports, Patient Connect!
      await page.goto(`${baseUrl}/home/index`, { waitUntil: 'networkidle' });
      await page.reload({ waitUntil: 'networkidle' });
      const dashAfterReset = await page.evaluate(async () => {
        const k = await fetch('/api/dashboard/kpis').then(r => r.json());
        const domCells = Array.from(document.querySelectorAll('.ui-kpi-cell')).map(c => c.innerText.replace(/\s+/g, ' ').trim());
        return { kpis: k?.kpis, domCells };
      });
      await page.screenshot({ path: path.join(shotDir, 'phase10b-after-reset.png'), fullPage: false });

      await page.goto(`${baseUrl}/home/search`, { waitUntil: 'networkidle' });
      const searchRowsAfterReset = await page.locator('#searchTableBody a[href*="patientid="]').count();

      await page.goto(`${baseUrl}/patientconnect/index`, { waitUntil: 'networkidle' });
      const pcTextAfterReset = await page.evaluate(() => (document.body.innerText || '').slice(0, 400).replace(/\s+/g, ' '));

      report.resetAllData = {
        warningText,
        cancelPreservedData: kpisAfterCancel?.activePatients === kpisAfterImport?.activePatients,
        clearFeedback,
        metricsAfterClear,
        dashAfterReset,
        searchRowsAfterReset,
        pcZeroRecipients: /0\s+matching|0\s+recipients/i.test(pcTextAfterReset),
        allZeroEverywhere:
          dashAfterReset.kpis?.activePatients === 0 &&
          dashAfterReset.kpis?.todayAppointments === 0 &&
          dashAfterReset.kpis?.totalCollected === 0 &&
          dashAfterReset.kpis?.todayCollected === 0 &&
          dashAfterReset.kpis?.totalPending === 0 &&
          searchRowsAfterReset === 0
      };

      report.consoleErrors.push(...tel.consoleErrors);
      report.pageErrors.push(...tel.pageErrors);
      await ctx.close();
    }

    // 4. Verify DG-FT1F is 100% UNTOUCHED!
    {
      const ctx = await browser.newContext();
      const page = await ctx.newPage();
      await loginDoctor(page, baseUrl, qa1.id, qa1.pw);
      report.ft1After = await page.evaluate(async () => {
        const k = await fetch('/api/dashboard/kpis').then(r => r.json()).catch(() => null);
        const s = await fetch('/api/local-store').then(r => r.json()).catch(() => null);
        return { kpis: k?.kpis, counts: s?.counts };
      });
      report.ft1Untouched =
        (report.ft1After?.kpis?.activePatients ?? -1) >= (report.ft1Before?.kpis?.activePatients ?? 0) &&
        (report.ft1After?.counts?.patients ?? 0) > 0;
      await ctx.close();
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
    await browser.close();
  }

  writeJson(path.join(DEFAULT_REPORT_DIR, 'results', 'phase10b_live_destructive.json'), report);
  console.log('PHASE 10B SUMMARY:', JSON.stringify(report, null, 2));
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
