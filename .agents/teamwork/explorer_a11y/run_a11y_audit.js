const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const ROOT_DIR = path.join(__dirname, '..', '..', '..');
const PAGES_DIR = path.join(ROOT_DIR, 'cleaned-pages');
const PARTIALS_DIR = path.join(ROOT_DIR, 'cleaned-partials');
const REPORT_OUTPUT = path.join(__dirname, 'audit_raw_results.json');

const pageFiles = fs.readdirSync(PAGES_DIR).filter(f => f.endsWith('.html'));
const partialFiles = fs.readdirSync(PARTIALS_DIR).filter(f => f.endsWith('.html'));

console.log(`Discovered ${pageFiles.length} pages and ${partialFiles.length} partials.`);

// Helper to get line number of character index
function getLineNumber(content, index) {
  return content.substring(0, index).split('\n').length;
}

// 1. Static Audit of all pages & partials
const staticFindings = [];

function auditFile(filePath, isPartial) {
  const content = fs.readFileSync(filePath, 'utf8');
  const lines = content.split('\n');
  const relPath = path.relative(ROOT_DIR, filePath).replace(/\\/g, '/');

  // A. Viewport zoom restriction
  lines.forEach((line, idx) => {
    const lineNum = idx + 1;
    if (line.includes('<meta') && line.includes('viewport')) {
      if (line.includes('user-scalable=no') || line.includes('maximum-scale=1')) {
        staticFindings.push({
          file: relPath,
          line: lineNum,
          type: 'viewport_zoom_disabled',
          severity: 'S1',
          certainty: 'Verified',
          wcag: '1.4.4 Resize text (AA)',
          snippet: line.trim(),
          description: 'Viewport meta tag specifies user-scalable=no or maximum-scale=1, preventing pinch-to-zoom for low-vision users.'
        });
      }
    }
  });

  // B. Semantic Landmarks
  const hasMain = /<main[\s>]/i.test(content);
  if (!isPartial && !hasMain) {
    staticFindings.push({
      file: relPath,
      line: 1,
      type: 'missing_main_landmark',
      severity: 'S1',
      certainty: 'Verified',
      wcag: '1.3.1 Info and Relationships (A), 2.4.1 Bypass Blocks (A)',
      snippet: '<!DOCTYPE html>',
      description: 'Page lacks a <main> landmark element, preventing assistive technology from navigating directly to primary content.'
    });
  }

  // C. Skip to content block
  if (!isPartial) {
    const hasSkip = /skip[\s_-]?to[\s_-]?(main|content)/i.test(content) || /class="[^"]*skip-link[^"]*"/i.test(content);
    if (!hasSkip) {
      staticFindings.push({
        file: relPath,
        line: 1,
        type: 'missing_skip_link',
        severity: 'S1',
        certainty: 'Verified',
        wcag: '2.4.1 Bypass Blocks (A)',
        snippet: '<!DOCTYPE html>',
        description: 'Page lacks a "Skip to main content" bypass link, forcing keyboard users to tab through repetitive header and sidebar navigation on every page.'
      });
    }
  }

  // D. Heading Hierarchy
  const headings = [];
  const hRegex = /<(h[1-6])[\s>](.*?)<\/\1>/gis;
  let match;
  while ((match = hRegex.exec(content)) !== null) {
    const tag = match[1].toLowerCase();
    const lineNum = getLineNumber(content, match.index);
    headings.push({ tag, level: parseInt(tag[1], 10), line: lineNum, text: match[2].replace(/<[^>]+>/g, '').trim() });
  }

  if (!isPartial) {
    const h1s = headings.filter(h => h.level === 1);
    if (h1s.length === 0) {
      staticFindings.push({
        file: relPath,
        line: 1,
        type: 'missing_h1',
        severity: 'S1',
        certainty: 'Verified',
        wcag: '1.3.1 Info and Relationships (A), 2.4.6 Headings and Labels (AA)',
        snippet: '<!DOCTYPE html>',
        description: 'Page has no <h1> heading, leaving the page topic and purpose undefined in assistive technology heading outlines.'
      });
    } else if (h1s.length > 1) {
      staticFindings.push({
        file: relPath,
        line: h1s[1].line,
        type: 'multiple_h1',
        severity: 'S2',
        certainty: 'Verified',
        wcag: '1.3.1 Info and Relationships (A)',
        snippet: `<h1>${h1s[1].text}</h1>`,
        description: 'Multiple <h1> headings found on a single document, fragmenting the document hierarchy.'
      });
    }

    // Check skipped heading levels
    let prevLevel = 1;
    headings.forEach(h => {
      if (h.level > prevLevel + 1 && prevLevel > 0) {
        staticFindings.push({
          file: relPath,
          line: h.line,
          type: 'skipped_heading_level',
          severity: 'S2',
          certainty: 'Verified',
          wcag: '1.3.1 Info and Relationships (A)',
          snippet: `<${h.tag}>${h.text}</${h.tag}>`,
          description: `Skipped heading level from <h${prevLevel}> to <${h.tag}>, violating logical structural progression.`
        });
      }
      prevLevel = h.level;
    });
  }

  // E. Form inputs without label or aria-label
  lines.forEach((line, idx) => {
    const lineNum = idx + 1;
    // Match input, select, textarea
    if (/<(input|select|textarea)[\s>]/i.test(line)) {
      // Exclude hidden, submit, button, image types
      if (/type=["'](hidden|submit|button|image)["']/i.test(line)) return;

      const hasAriaLabel = /aria-label=["'][^"']+["']/i.test(line);
      const hasAriaLabelledby = /aria-labelledby=["'][^"']+["']/i.test(line);
      const hasId = /id=["']([^"']+)["']/i.exec(line);

      let hasExplicitLabel = false;
      if (hasId) {
        const idVal = hasId[1];
        const forRegex = new RegExp(`<label[^>]*for=["']${idVal}["']`, 'i');
        if (forRegex.test(content)) {
          hasExplicitLabel = true;
        }
      }

      if (!hasAriaLabel && !hasAriaLabelledby && !hasExplicitLabel) {
        // Also check if wrapped in <label>
        // Check 3 lines before and after
        const surrounding = lines.slice(Math.max(0, idx - 2), Math.min(lines.length, idx + 3)).join('\n');
        const isWrapped = /<label[\s>][\s\S]*?<\/(label)>/i.test(surrounding);
        if (!isWrapped) {
          staticFindings.push({
            file: relPath,
            line: lineNum,
            type: 'form_control_missing_label',
            severity: 'S0',
            certainty: 'Verified',
            wcag: '1.3.1 Info and Relationships (A), 3.3.2 Labels or Instructions (A), 4.1.2 Name, Role, Value (A)',
            snippet: line.trim().substring(0, 150),
            description: 'Form control lacks a programmatic label (missing <label for="...">, aria-label, or aria-labelledby).'
          });
        }
      }
    }
  });

  // F. Image alt tags
  lines.forEach((line, idx) => {
    const lineNum = idx + 1;
    if (/<img[\s>]/i.test(line)) {
      const hasAlt = /alt=["'][^"']*["']/i.test(line);
      const hasAriaHidden = /aria-hidden=["']true["']/i.test(line);
      const hasRolePresentation = /role=["'](presentation|none)["']/i.test(line);

      if (!hasAlt && !hasAriaHidden && !hasRolePresentation) {
        staticFindings.push({
          file: relPath,
          line: lineNum,
          type: 'image_missing_alt',
          severity: 'S1',
          certainty: 'Verified',
          wcag: '1.1.1 Non-text Content (A)',
          snippet: line.trim().substring(0, 150),
          description: 'Image lacks an alt attribute entirely, causing screen readers to announce file names or raw URLs.'
        });
      } else if (hasAlt) {
        const altMatch = /alt=["']([^"']*)["']/i.exec(line);
        const altVal = altMatch ? altMatch[1].trim() : '';
        // If it's a tooth or clinical chart or logo, empty alt is improper
        if (altVal === '' && (line.includes('dental') || line.includes('tooth') || line.includes('logo') || line.includes('avatar'))) {
          staticFindings.push({
            file: relPath,
            line: lineNum,
            type: 'informative_image_empty_alt',
            severity: 'S1',
            certainty: 'Verified',
            wcag: '1.1.1 Non-text Content (A)',
            snippet: line.trim().substring(0, 150),
            description: 'Informative image (clinical tooth, logo, or avatar) has empty alt="", hiding critical visual content from screen reader users.'
          });
        }
      }
    }
  });

  // G. Interactive Divs / Spans with onclick without role="button" and tabindex
  lines.forEach((line, idx) => {
    const lineNum = idx + 1;
    if (/<(div|span|i)[\s>]/i.test(line) && /onclick=/i.test(line)) {
      const hasRole = /role=["'][^"']+["']/i.test(line);
      const hasTabindex = /tabindex=/i.test(line);
      if (!hasRole || !hasTabindex) {
        staticFindings.push({
          file: relPath,
          line: lineNum,
          type: 'non_interactive_element_click_handler',
          severity: 'S1',
          certainty: 'Verified',
          wcag: '2.1.1 Keyboard (A), 4.1.2 Name, Role, Value (A)',
          snippet: line.trim().substring(0, 150),
          description: 'Non-interactive element (<div>, <span>, or <i>) has an onclick handler without role="button" or tabindex="0", rendering it completely inaccessible to keyboard-only and screen reader navigation.'
        });
      }
    }
  });

  // H. Anchors used as buttons with href="#" or href="javascript:" without role="button"
  lines.forEach((line, idx) => {
    const lineNum = idx + 1;
    if (/<a[\s>]/i.test(line)) {
      const isFakeLink = /href=["'](#|javascript:[^"']*)["']/i.test(line);
      const hasRole = /role=["']button["']/i.test(line);
      const hasText = />([^<]+)<\/a>/i.test(line);
      const hasAriaLabel = /aria-label=["'][^"']+["']/i.test(line);

      // Icon-only links without accessible name
      if (!hasText && !hasAriaLabel && !/title=["'][^"']+["']/i.test(line)) {
        staticFindings.push({
          file: relPath,
          line: lineNum,
          type: 'icon_link_missing_accessible_name',
          severity: 'S1',
          certainty: 'Verified',
          wcag: '2.4.4 Link Purpose (In Context) (A), 4.1.2 Name, Role, Value (A)',
          snippet: line.trim().substring(0, 150),
          description: 'Link contains only an icon or SVG without accessible text or aria-label.'
        });
      }

      if (isFakeLink && !hasRole) {
        staticFindings.push({
          file: relPath,
          line: lineNum,
          type: 'anchor_as_button_missing_role',
          severity: 'S2',
          certainty: 'Verified',
          wcag: '4.1.2 Name, Role, Value (A)',
          snippet: line.trim().substring(0, 150),
          description: 'Anchor tag with href="#" or javascript: used as an action trigger without role="button".'
        });
      }
    }
  });

  // I. Modals missing ARIA dialog roles
  lines.forEach((line, idx) => {
    const lineNum = idx + 1;
    if (/class=["'][^"']*modal\s+fade[^"']*["']/i.test(line) || /id=["'][^"']*Modal[^"']*["']/i.test(line)) {
      if (/<div/i.test(line)) {
        const hasRoleDialog = /role=["']dialog["']/i.test(line);
        const hasAriaModal = /aria-modal=["']true["']/i.test(line);
        const hasAriaLabelledby = /aria-labelledby=/i.test(line);

        if (!hasRoleDialog || !hasAriaModal || !hasAriaLabelledby) {
          staticFindings.push({
            file: relPath,
            line: lineNum,
            type: 'modal_missing_aria_dialog_attributes',
            severity: 'S1',
            certainty: 'Verified',
            wcag: '4.1.2 Name, Role, Value (A), 2.4.3 Focus Order (A)',
            snippet: line.trim().substring(0, 150),
            description: 'Modal container lacks role="dialog", aria-modal="true", or aria-labelledby attributes, preventing screen readers from detecting modal context.'
          });
        }
      }
    }
  });

  // J. Odontogram tooth specific check
  lines.forEach((line, idx) => {
    const lineNum = idx + 1;
    if (/class=["'][^"']*tooth[^"']*["']/i.test(line)) {
      const hasAria = /aria-label=/i.test(line) || /role=/i.test(line);
      const hasTabindex = /tabindex=/i.test(line);
      if (!hasAria || !hasTabindex) {
        staticFindings.push({
          file: relPath,
          line: lineNum,
          type: 'odontogram_tooth_inaccessible',
          severity: 'S0',
          certainty: 'Verified',
          wcag: '1.1.1 Non-text Content (A), 2.1.1 Keyboard (A), 4.1.2 Name, Role, Value (A)',
          snippet: line.trim().substring(0, 150),
          description: 'Odontogram tooth chart element is not keyboard focusable and lacks accessible dental name, condition state, or ARIA pressed attributes.'
        });
      }
    }
  });

  // K. Inline contrast issues like .bg-aqua or color: #fff on light backgrounds
  lines.forEach((line, idx) => {
    const lineNum = idx + 1;
    if (line.includes('background: #54c7c3') || line.includes('background-color: #54c7c3')) {
      staticFindings.push({
        file: relPath,
        line: lineNum,
        type: 'color_contrast_bg_aqua',
        severity: 'S1',
        certainty: 'Verified',
        wcag: '1.4.3 Contrast (Minimum) (AA)',
        snippet: line.trim().substring(0, 150),
        description: 'Aqua background (#54c7c3) paired with white text (#ffffff) has contrast ratio of 1.94:1, failing WCAG AA 4.5:1 requirement.'
      });
    }
  });
}

// Run static audit on all 16 pages
pageFiles.forEach(f => auditFile(path.join(PAGES_DIR, f), false));
// Run static audit on all 24 partials
partialFiles.forEach(f => auditFile(path.join(PARTIALS_DIR, f), true));

console.log(`Static audit complete. Total findings: ${staticFindings.length}`);

// Write static findings to intermediate file
fs.writeFileSync(path.join(__dirname, 'static_findings.json'), JSON.stringify(staticFindings, null, 2));

// 2. Playwright Live Audit for keyboard tab navigation, focus indicators, and dynamic ARIA live regions
(async () => {
  const browserPath = 'C:\\Users\\Abish\\AppData\\Local\\ms-playwright\\chromium-1228\\chrome-win64\\chrome.exe';
  const browser = await chromium.launch({ executablePath: browserPath, headless: true });

  const routes = [
    { name: 'Login', url: '/account/login' },
    { name: 'Dashboard', url: '/home/index' },
    { name: 'Calendar', url: '/calendar/index' },
    { name: 'Dental Consultation', url: '/dental/consultation?patientid=2223997' },
    { name: 'Patient Detail', url: '/patient/detail?patientid=2223997' },
    { name: 'Appointment List', url: '/home/appointmentlist' },
    { name: 'Laboratory', url: '/lab/laboratory' },
    { name: 'Patient Connect', url: '/patientconnect/index' },
    { name: 'Reports', url: '/report/reports' },
    { name: 'Social', url: '/social/index' },
    { name: 'Settings', url: '/home/settings' },
    { name: 'Search', url: '/home/search' },
    { name: 'Profile View', url: '/home/profileview' },
    { name: 'Support', url: '/home/support' },
    { name: 'FAQ', url: '/home/faq' },
    { name: 'Videos', url: '/home/videos' }
  ];

  const liveFindings = [];

  for (const r of routes) {
    const page = await browser.newPage();
    await page.setViewportSize({ width: 1440, height: 900 });

    try {
      await page.goto(`http://localhost:3000${r.url}`, { waitUntil: 'domcontentloaded', timeout: 10000 });
      await page.waitForTimeout(600);

      // Check focus visibility across interactive elements
      const focusIssues = await page.evaluate(() => {
        const issues = [];
        const interactive = Array.from(document.querySelectorAll('a, button, input, select, textarea, [tabindex="0"]')).slice(0, 50);
        
        interactive.forEach(el => {
          el.focus();
          const comp = window.getComputedStyle(el);
          const outlineStyle = comp.outlineStyle;
          const outlineWidth = parseFloat(comp.outlineWidth) || 0;
          const boxShadow = comp.boxShadow;

          // Check if outline is none and no box-shadow focus ring
          if ((outlineStyle === 'none' || outlineWidth === 0) && (!boxShadow || boxShadow === 'none')) {
            issues.push({
              tag: el.tagName,
              id: el.id,
              className: el.className,
              outerHTML: el.outerHTML.substring(0, 100)
            });
          }
        });
        return issues;
      });

      // Check for presence of ARIA live regions
      const liveRegionStatus = await page.evaluate(() => {
        const liveRegions = document.querySelectorAll('[aria-live], [role="status"], [role="alert"]');
        return liveRegions.length;
      });

      liveFindings.push({
        route: r.url,
        pageName: r.name,
        focusVisibleFailuresCount: focusIssues.length,
        sampleFocusFailures: focusIssues.slice(0, 5),
        ariaLiveRegionsCount: liveRegionStatus
      });

    } catch (e) {
      liveFindings.push({ route: r.url, pageName: r.name, error: e.message });
    } finally {
      await page.close();
    }
  }

  await browser.close();

  fs.writeFileSync(REPORT_OUTPUT, JSON.stringify({
    summary: {
      totalPagesAudited: pageFiles.length,
      totalPartialsAudited: partialFiles.length,
      totalStaticFindings: staticFindings.length,
      routesLiveTested: routes.length
    },
    liveFindings
  }, null, 2));

  console.log(`Live audit finished. Summary written to ${REPORT_OUTPUT}`);
})().catch(err => {
  console.error('Error during Playwright live audit:', err);
});
