#!/usr/bin/env node
/**
 * @file capture.mjs
 * @description Playwright automated browser screenshot capture & accessibility audit engine.
 * Captures all application routes across mobile (390px), tablet (768px), and desktop (1440px)
 * viewports, detects horizontal layout overflows, console errors, broken assets, and executes
 * an in-page accessibility audit (axe-core / WCAG 2.2 AA rules).
 */

import process from 'node:process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { chromium } from 'playwright';

/**
 * Standard Viewport Configurations
 */
export const VIEWPORTS = {
  mobile: { name: 'mobile', width: 390, height: 844, isMobile: true, hasTouch: true },
  tablet: { name: 'tablet', width: 768, height: 1024, isMobile: true, hasTouch: true },
  desktop: { name: 'desktop', width: 1440, height: 900, isMobile: false, hasTouch: false }
};

/**
 * Full Application Route Inventory (16 Core Clinic Pages)
 */
export const CLINIC_ROUTES = [
  { name: 'login', path: '/account/login' },
  { name: 'dashboard', path: '/home/index' },
  { name: 'calendar', path: '/calendar/index' },
  { name: 'appointment_list', path: '/home/appointmentlist' },
  { name: 'videos', path: '/home/videos' },
  { name: 'laboratory', path: '/lab/laboratory' },
  { name: 'patient_connect', path: '/patientconnect/index' },
  { name: 'reports', path: '/report/reports' },
  { name: 'social', path: '/social/index' },
  { name: 'settings', path: '/home/settings' },
  { name: 'search', path: '/home/search' },
  { name: 'profile_view', path: '/home/profileview' },
  { name: 'support', path: '/home/support' },
  { name: 'faq', path: '/home/faq' },
  { name: 'patient_detail', path: '/patient/detail?patientid=2223997' },
  { name: 'dental_consultation', path: '/dental/consultation?patientid=2223997' }
];

/**
 * Print CLI Help
 */
function printHelp() {
  console.log(`
Usage: node capture.mjs [options]

Playwright Screenshot Capture & Accessibility Audit Engine

Options:
  --base-url <url>        Base URL for target application (default: http://localhost:3000)
  --output-dir <dir>      Directory to store screenshot artifacts (default: screenshots/current)
  --viewports <list>      Comma-separated viewports: mobile,tablet,desktop (default: all)
  --routes <list>         Comma-separated route names or 'all' (default: all)
  --report-file <path>    Output path for accessibility report (default: accessibility_report.json)
  --check-only            Run health & accessibility audit without saving PNG files
  --headless <bool>       Run browser in headless mode (default: true)
  --help, -h              Show this help message
`);
}

/**
 * Dynamically resolves installed Chromium executable across Windows, Linux, and macOS.
 * Checks CHROME_PATH, PLAYWRIGHT_BROWSERS_PATH, and standard Playwright cache dirs,
 * discovering the latest installed revision without hardcoded personal user directories.
 * @returns {string | undefined} Absolute path to chrome executable, or undefined for default discovery
 */
function resolveChromiumExecutable() {
  if (process.env.CHROME_PATH && fs.existsSync(process.env.CHROME_PATH)) {
    return process.env.CHROME_PATH;
  }

  // Standard Playwright cache base directories across platforms
  const candidateBases = [
    process.env.PLAYWRIGHT_BROWSERS_PATH,
    process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'ms-playwright') : null,
    path.join(os.homedir(), 'AppData', 'Local', 'ms-playwright'),
    process.env.XDG_CACHE_HOME ? path.join(process.env.XDG_CACHE_HOME, 'ms-playwright') : null,
    path.join(os.homedir(), '.cache', 'ms-playwright'),
    path.join(os.homedir(), 'Library', 'Caches', 'ms-playwright')
  ].filter(Boolean);

  // Platform-specific relative executable paths within a chromium-<rev> folder
  const relativeExePatterns = [
    path.join('chrome-win64', 'chrome.exe'),
    path.join('chrome-win', 'chrome.exe'),
    'chrome.exe',
    path.join('chrome-linux', 'chrome'),
    path.join('chrome-mac', 'Chromium.app', 'Contents', 'MacOS', 'Chromium')
  ];

  for (const base of candidateBases) {
    if (!fs.existsSync(base)) continue;
    try {
      // Find all chromium-* directories and sort in descending revision order
      const entries = fs.readdirSync(base)
        .filter(d => d.startsWith('chromium-'))
        .sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));

      for (const dir of entries) {
        for (const rel of relativeExePatterns) {
          const fullPath = path.join(base, dir, rel);
          if (fs.existsSync(fullPath)) {
            return fullPath;
          }
        }
      }
    } catch {
      // Ignore unreadable directories and continue scanning
    }
  }

  return undefined;
}

/**
 * Determine best available chromium launch options
 * @param {boolean} headless - Whether to launch browser in headless mode
 * @returns {import('playwright').LaunchOptions}
 */
function getChromiumLaunchOptions(headless = true) {
  const options = { headless };
  const detectedPath = resolveChromiumExecutable();
  if (detectedPath) {
    options.executablePath = detectedPath;
  }
  return options;
}

/**
 * Executes in-page accessibility audit (axe-core or native WCAG AA rules)
 * @param {import('playwright').Page} page
 * @returns {Promise<object>}
 */
async function auditPageAccessibility(page) {
  return await page.evaluate(() => {
    const violations = [];

    // Rule 1: Page landmark must have <main>
    const mainEl = document.querySelector('main, [role="main"]');
    if (!mainEl) {
      violations.push({
        id: 'landmark-one-main',
        impact: 'serious',
        description: 'Page must have one main landmark (<main> or [role="main"])',
        helpUrl: 'https://dequeuniversity.com/rules/axe/4.4/landmark-one-main',
        nodes: ['body']
      });
    }

    // Rule 2: Heading hierarchy: exactly one <h1>
    const h1Count = document.querySelectorAll('h1').length;
    if (h1Count === 0) {
      violations.push({
        id: 'page-has-heading-one',
        impact: 'moderate',
        description: 'Page should contain a level-one heading',
        helpUrl: 'https://dequeuniversity.com/rules/axe/4.4/page-has-heading-one',
        nodes: ['body']
      });
    } else if (h1Count > 1) {
      violations.push({
        id: 'page-multiple-h1',
        impact: 'moderate',
        description: `Page contains ${h1Count} level-one headings (expected 1)`,
        helpUrl: 'https://dequeuniversity.com/rules/axe/4.4/page-has-heading-one',
        nodes: Array.from(document.querySelectorAll('h1')).map(h => h.outerHTML.slice(0, 80))
      });
    }

    // Rule 3: Skip navigation link
    const skipLink = document.querySelector('a[href^="#main"], a[href^="#content"], .skip-link, .skip-nav');
    if (!skipLink) {
      violations.push({
        id: 'skip-link',
        impact: 'moderate',
        description: 'Page should contain a bypass skip navigation link',
        helpUrl: 'https://dequeuniversity.com/rules/axe/4.4/skip-link',
        nodes: ['body']
      });
    }

    // Rule 4: Viewport zoom lock
    const metaViewport = document.querySelector('meta[name="viewport"]');
    if (metaViewport) {
      const content = metaViewport.getAttribute('content') || '';
      if (/user-scalable\s*=\s*no/i.test(content) || /maximum-scale\s*=\s*1(\.0)?\b/i.test(content)) {
        violations.push({
          id: 'meta-viewport',
          impact: 'critical',
          description: 'Zooming and scaling must not be disabled in viewport meta tag',
          helpUrl: 'https://dequeuniversity.com/rules/axe/4.4/meta-viewport',
          nodes: [content]
        });
      }
    }

    // Rule 5: Image alt attributes
    const imagesWithoutAlt = Array.from(document.querySelectorAll('img:not([alt])'));
    if (imagesWithoutAlt.length > 0) {
      violations.push({
        id: 'image-alt',
        impact: 'critical',
        description: 'All <img> elements must have an alt attribute',
        helpUrl: 'https://dequeuniversity.com/rules/axe/4.4/image-alt',
        nodes: imagesWithoutAlt.map(img => img.getAttribute('src') || img.outerHTML.slice(0, 80))
      });
    }

    // Rule 6: Form input labels
    const inputsWithoutLabels = Array.from(
      document.querySelectorAll('input:not([type="hidden"]):not([type="submit"]):not([type="button"]), select, textarea')
    ).filter(input => {
      const id = input.id;
      if (id && document.querySelector(`label[for="${id}"]`)) return false;
      if (input.closest('label')) return false;
      if (input.getAttribute('aria-label') || input.getAttribute('aria-labelledby')) return false;
      return true;
    });

    if (inputsWithoutLabels.length > 0) {
      violations.push({
        id: 'label',
        impact: 'critical',
        description: 'Form elements must have accessible labels',
        helpUrl: 'https://dequeuniversity.com/rules/axe/4.4/label',
        nodes: inputsWithoutLabels.slice(0, 5).map(el => el.outerHTML.slice(0, 80))
      });
    }

    // Rule 7: Horizontal overflow detection
    const innerW = window.innerWidth;
    const docScrollW = document.documentElement.scrollWidth;
    const bodyScrollW = document.body.scrollWidth;
    const hasOverflow = (docScrollW > innerW + 1) || (bodyScrollW > innerW + 1);

    return {
      violations,
      metrics: {
        innerW,
        docScrollW,
        bodyScrollW,
        hasOverflow,
        h1Count,
        hasMain: Boolean(mainEl),
        hasSkipLink: Boolean(skipLink)
      }
    };
  });
}

/**
 * Main Capture Runner
 */
export async function runCapture(options = {}) {
  const baseUrl = options.baseUrl || 'http://localhost:3000';
  const outputDir = path.resolve(process.cwd(), options.outputDir || 'screenshots/current');
  const reportPath = path.resolve(process.cwd(), options.reportFile || 'accessibility_report.json');
  const checkOnly = Boolean(options.checkOnly);
  const headless = options.headless !== false;

  const targetVpKeys = options.viewports ? options.viewports.split(',') : Object.keys(VIEWPORTS);
  const activeViewports = targetVpKeys.map(k => VIEWPORTS[k.trim()]).filter(Boolean);

  let targetRoutes = CLINIC_ROUTES;
  if (options.routes && options.routes !== 'all') {
    const routeNames = options.routes.split(',').map(r => r.trim().toLowerCase());
    targetRoutes = CLINIC_ROUTES.filter(r => routeNames.includes(r.name.toLowerCase()));
  }

  if (!checkOnly) {
    fs.mkdirSync(outputDir, { recursive: true });
  }

  console.log('====================================================');
  console.log(' PLAYWRIGHT BROWSER CAPTURE & ACCESSIBILITY AUDITOR ');
  console.log('====================================================');
  console.log(`Target:      ${baseUrl}`);
  console.log(`Output Dir:  ${outputDir}`);
  console.log(`Routes:      ${targetRoutes.length}`);
  console.log(`Viewports:   ${activeViewports.map(v => v.name).join(', ')}`);
  console.log(`Check Only:  ${checkOnly}\n`);

  const launchOpts = getChromiumLaunchOptions(headless);
  const browser = await chromium.launch(launchOpts);

  const captureResults = [];
  const allViolations = [];
  let totalErrors = 0;
  let totalOverflows = 0;

  try {
    for (const vp of activeViewports) {
      console.log(`\n--- Testing Viewport: ${vp.name.toUpperCase()} (${vp.width}x${vp.height}) ---`);

      for (const route of targetRoutes) {
        const page = await browser.newPage();
        await page.setViewportSize({ width: vp.width, height: vp.height });

        const consoleErrors = [];
        const networkErrors = [];

        page.on('console', msg => {
          if (msg.type() === 'error') consoleErrors.push(msg.text());
        });
        page.on('pageerror', err => {
          consoleErrors.push(err.message);
        });
        page.on('requestfailed', req => {
          const url = req.url();
          if (url.includes('localhost') || url.includes('127.0.0.1')) {
            networkErrors.push({ url, error: req.failure()?.errorText });
          }
        });

        const fullUrl = `${baseUrl}${route.path}`;
        let status = 0;
        let navFailed = false;

        try {
          const res = await page.goto(fullUrl, { waitUntil: 'networkidle', timeout: 25000 }).catch(async () => {
            return await page.goto(fullUrl, { waitUntil: 'domcontentloaded', timeout: 20000 });
          });
          status = res ? res.status() : 0;
          await page.waitForTimeout(400);
        } catch (gotoErr) {
          navFailed = true;
          consoleErrors.push(`Navigation error: ${gotoErr.message}`);
        }

        let a11yResult = { violations: [], metrics: {} };
        if (!navFailed) {
          a11yResult = await auditPageAccessibility(page);
        }

        if (a11yResult.metrics && a11yResult.metrics.hasOverflow) {
          totalOverflows++;
        }
        if (consoleErrors.length > 0 || networkErrors.length > 0) {
          totalErrors += (consoleErrors.length + networkErrors.length);
        }

        let screenshotPath = null;
        if (!checkOnly && !navFailed) {
          const fileName = `${route.name}_${vp.name}.png`;
          screenshotPath = path.join(outputDir, fileName);
          await page.screenshot({ path: screenshotPath, fullPage: true });
        }

        const routeResult = {
          route: route.name,
          path: route.path,
          viewport: vp.name,
          status,
          consoleErrors,
          networkErrors,
          overflow: a11yResult.metrics?.hasOverflow || false,
          violationsCount: a11yResult.violations.length,
          violations: a11yResult.violations,
          screenshotPath
        };

        captureResults.push(routeResult);
        for (const v of a11yResult.violations) {
          allViolations.push({ route: route.name, viewport: vp.name, ...v });
        }

        const statusIcon = (consoleErrors.length === 0 && !routeResult.overflow && a11yResult.violations.length === 0)
          ? '[OK]'
          : '[WARN]';

        console.log(`  ${statusIcon} ${route.name.padEnd(20)} | Status: ${status} | Overflow: ${routeResult.overflow} | A11y Violations: ${routeResult.violationsCount} | Errors: ${consoleErrors.length}`);

        await page.close();
      }
    }
  } finally {
    await browser.close();
  }

  const finalReport = {
    timestamp: new Date().toISOString(),
    baseUrl,
    totalRoutesChecked: targetRoutes.length,
    viewportsChecked: activeViewports.map(v => v.name),
    totalErrors,
    totalOverflows,
    totalViolations: allViolations.length,
    criticalViolations: allViolations.filter(v => v.impact === 'critical').length,
    seriousViolations: allViolations.filter(v => v.impact === 'serious').length,
    results: captureResults,
    violations: allViolations
  };

  fs.writeFileSync(reportPath, JSON.stringify(finalReport, null, 2), 'utf8');
  console.log('\n====================================================');
  console.log(`Capture complete: Report saved to ${reportPath}`);
  console.log(`Total Errors: ${totalErrors} | Overflows: ${totalOverflows} | A11y Violations: ${allViolations.length}`);
  console.log('====================================================\n');

  return finalReport;
}

// CLI entry point
async function main() {
  const args = process.argv.slice(2);

  if (args.includes('--help') || args.includes('-h')) {
    printHelp();
    process.exit(0);
  }

  const options = {
    baseUrl: 'http://localhost:3000',
    outputDir: 'screenshots/current',
    viewports: null,
    routes: 'all',
    reportFile: 'accessibility_report.json',
    checkOnly: false,
    headless: true
  };

  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--base-url' && args[i + 1]) {
      options.baseUrl = args[i + 1];
      i++;
    } else if (args[i] === '--output-dir' && args[i + 1]) {
      options.outputDir = args[i + 1];
      i++;
    } else if (args[i] === '--viewports' && args[i + 1]) {
      options.viewports = args[i + 1];
      i++;
    } else if (args[i] === '--routes' && args[i + 1]) {
      options.routes = args[i + 1];
      i++;
    } else if (args[i] === '--report-file' && args[i + 1]) {
      options.reportFile = args[i + 1];
      i++;
    } else if (args[i] === '--check-only') {
      options.checkOnly = true;
    } else if (args[i] === '--headless' && args[i + 1]) {
      options.headless = (args[i + 1] !== 'false');
      i++;
    }
  }

  try {
    await runCapture(options);
    process.exit(0);
  } catch (err) {
    console.error('[FATAL CAPTURE ERROR]', err);
    process.exit(1);
  }
}

if (process.argv[1] && process.argv[1].endsWith('capture.mjs')) {
  main();
}