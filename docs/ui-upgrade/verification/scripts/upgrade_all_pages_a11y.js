const fs = require('fs');
const path = require('path');

const pagesDir = path.join(__dirname, 'cleaned-pages');

const pageTitles = {
  'account_login.html': 'Sign In',
  'appointment_list.html': 'Appointment List',
  'calendar.html': 'Appointment Calendar',
  'dental_consultation.html': 'Dental Consultation',
  'faq.html': 'Frequently Asked Questions',
  'home_index.html': 'Clinic Dashboard',
  'lab.html': 'Dental Laboratory Orders',
  'patientconnect.html': 'Patient Connect & Communications',
  'patient_detail.html': 'Patient Clinical Record',
  'profileview.html': 'Doctor Profile & Settings',
  'reports.html': 'Practice Analytics & Reports',
  'search.html': 'Patient Search Directory',
  'settings.html': 'Clinic Master Settings',
  'social.html': 'Clinic Marketing & Social Media',
  'support.html': 'Customer Support & Tickets',
  'videos.html': 'Patient Dental Education Videos'
};

const uiHeadSnippet = `    <!-- Modern UI Design System, Typography, Accessibility & Print Styles -->
    <link rel="stylesheet" href="/Content/ui/tokens.css">
    <link rel="stylesheet" href="/Content/ui/typography.css">
    <link rel="stylesheet" href="/Content/ui/a11y.css">
    <link rel="stylesheet" href="/Content/ui/print.css">
</head>`;

const skipLinkSnippet = `
    <!-- Skip to main content bypass link (WCAG 2.2 AA SC 2.4.1) -->
    <a href="#main-content" class="ui-skip-link">Skip to main content</a>`;

const files = Object.keys(pageTitles);

files.forEach(f => {
  const filePath = path.join(pagesDir, f);
  let content = fs.readFileSync(filePath, 'utf8');

  // 1. Viewport zoom unlock
  content = content.replace(/<meta\s+name=["']viewport["']\s+content=["'][^"']*["']\s*\/?>/i,
    '<meta name="viewport" content="width=device-width, initial-scale=1.0">');

  // 2. Link CSS stylesheets before </head> if not already linked
  if (!content.includes('/Content/ui/a11y.css')) {
    content = content.replace('</head>', uiHeadSnippet);
  }

  // 3. Skip link right after <body ...>
  if (!content.includes('class="ui-skip-link"')) {
    content = content.replace(/(<body\b[^>]*>)/i, `$1${skipLinkSnippet}`);
  }

  // 4. Main landmark and single <h1>
  const title = pageTitles[f];
  if (f === 'account_login.html') {
    if (!content.includes('<main')) {
      content = content.replace('<div class="login-section">',
        `<main id="main-content" role="main" class="login-section" tabindex="-1">`);
      content = content.replace('</div>\n\n<!-- Footer -->', '</main>\n\n<!-- Footer -->');
      content = content.replace('</div>\r\n\r\n<!-- Footer -->', '</main>\r\n\r\n<!-- Footer -->');
    }
  } else {
    if (!content.includes('<main')) {
      const m = content.match(/<div([^>]*class=["'][^"']*content-wrapper[^"']*["'][^>]*)>/i);
      if (m) {
        const startTag = m[0];
        const startIdx = m.index;
        
        // Find matching closing </div>
        let depth = 0;
        let endIdx = -1;
        const tagRegex = /<\/?div\b[^>]*>/gi;
        tagRegex.lastIndex = startIdx;
        let tagMatch;
        while ((tagMatch = tagRegex.exec(content)) !== null) {
          if (tagMatch[0].startsWith('</')) {
            depth--;
            if (depth === 0) {
              endIdx = tagMatch.index;
              break;
            }
          } else if (!tagMatch[0].endsWith('/>')) {
            depth++;
          }
        }

        if (endIdx !== -1) {
          const mainOpenTag = `<main$1 role="main" tabindex="-1">\n    <a id="main-content" class="sr-only"></a>\n    <h1 class="ui-page-title sr-only">${title}</h1>`;
          const newStart = startTag.replace(/^<div/i, '<main') + `\n    <a id="main-content" class="sr-only"></a>\n    <h1 class="ui-page-title sr-only">${title}</h1>`;
          
          content = content.substring(0, startIdx) + newStart + content.substring(startIdx + startTag.length, endIdx) + '</main>' + content.substring(endIdx + 6);
          console.log(`Successfully migrated ${f} with <main> landmark and <h1>`);
        } else {
          console.warn(`Could not find closing div for wrapper in ${f}`);
        }
      } else {
        console.warn(`No content-wrapper found in ${f}`);
      }
    }
  }

  fs.writeFileSync(filePath, content, 'utf8');
});

console.log('Finished updating all 16 pages.');
