/**
 * Structured Markdown Record Manager for all 13 files in REPORT_FOLDER.
 * Continuously updates records after each phase, stamped with IST time and ?v=26.
 * Enforces zero-password sanitization before writing any text.
 */
const fs = require('fs');
const path = require('path');
const { DEFAULT_REPORT_DIR, RUN_SEED, RUN_TAG, istNow } = require('../lib');

const REPORT_DIR = process.env.REPORT_FOLDER || DEFAULT_REPORT_DIR;

function sanitizeNoSecrets(text, secretValues = []) {
  let out = String(text || '');
  for (const s of secretValues) {
    if (s && s.length >= 6) {
      out = out.split(s).join('[REDACTED]');
    }
  }
  return out;
}

function writeRecord(filename, content, secretValues = []) {
  const full = path.join(REPORT_DIR, filename);
  fs.mkdirSync(REPORT_DIR, { recursive: true });
  fs.writeFileSync(full, sanitizeNoSecrets(content, secretValues), 'utf8');
}

function appendRecord(filename, lineOrBlock, secretValues = []) {
  const full = path.join(REPORT_DIR, filename);
  fs.mkdirSync(REPORT_DIR, { recursive: true });
  const text = sanitizeNoSecrets(lineOrBlock, secretValues);
  fs.appendFileSync(full, (text.endsWith('\n') ? text : text + '\n'), 'utf8');
}

function updateProgressCheckpoint(phaseName, status, summary, secretValues = []) {
  const full = path.join(REPORT_DIR, 'progress.md');
  let existing = fs.existsSync(full) ? fs.readFileSync(full, 'utf8') : '';
  const stamp = istNow();
  // Replace "Phase 0: IN PROGRESS" line or append under ## Phase Checkpoints
  const line = `- **${phaseName}** [${status}] (${stamp}, \`?v=26\`): ${summary}`;
  const rx = new RegExp(`^- \\*\\*${phaseName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\*\\*.*$`, 'm');
  if (rx.test(existing)) {
    existing = existing.replace(rx, line);
  } else {
    existing = existing.replace(/- Phase 0: IN PROGRESS\s*\n?/g, '');
    existing = existing.trimEnd() + '\n' + line + '\n';
  }
  writeRecord('progress.md', existing, secretValues);
}

function writeCoverageMatrix(rows, secretValues = []) {
  const hdr = [
    '# Coverage Matrix',
    '',
    `- **Last Updated:** ${istNow()} (\`?v=26\`)`,
    '- Columns: `L`=Loaded, `C`=Create/Controls, `F`=Filter/Search, `D`=Detail/Edit, `S`=Save/Submit, `N`=No-reload sync, `R`=Reload, `A`=Allergies/Alerts, `X`=Cross-tenant/IDOR, `P`=Print/Export, `E`=Empty/Edge, `V`=Validation, `I`=Inactive/Deactivate, `B`=Back/History, `Q`=a11y/Responsive',
    '',
    '| Screen | URL | L | C | F | D | S | N | R | A | X | P | E | V | I | B | Q | Census (total/ticked) |',
    '|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|'
  ];
  const body = rows.map(r => {
    const cols = ['L', 'C', 'F', 'D', 'S', 'N', 'R', 'A', 'X', 'P', 'E', 'V', 'I', 'B', 'Q'].map(k => r[k] || 'N/A');
    return `| ${r.screen} | \`${r.url}\` | ${cols.join(' | ')} | ${r.census || '0/0'} |`;
  });
  writeRecord('coverage-matrix.md', [...hdr, ...body, ''].join('\n'), secretValues);
}

function writeSiteMap(entries, frontier = [], secretValues = []) {
  const hdr = [
    '# Site Map',
    '',
    `- **Last Updated:** ${istNow()} (\`?v=26\`)`,
    '',
    '| Name | URL | How Reached | Parent | Tested |',
    '|---|---|---|---|---|'
  ];
  const body = entries.map(e => `| ${e.name} | \`${e.url}\` | ${e.how} | ${e.parent} | ${e.tested} |`);
  const fr = ['', '## Frontier (Discovered but Untested)', ''];
  if (frontier.length === 0) {
    fr.push('*(Empty — 100% of discovered routes visited and tested)*');
  } else {
    for (const f of frontier) fr.push(`- ${f}`);
  }
  writeRecord('site-map.md', [...hdr, ...body, ...fr, ''].join('\n'), secretValues);
}

function writeNetworkLedger(entries, secretValues = []) {
  const hdr = [
    '# Network Ledger',
    '',
    `- **Last Updated:** ${istNow()} (\`?v=26\`)`,
    '',
    '| Method | Endpoint | Trigger Control | Screen | Statuses | Cache-Control | Security Headers |',
    '|---|---|---|---|---|---|---|'
  ];
  const body = entries.map(e =>
    `| ${e.method} | \`${e.endpoint}\` | ${e.trigger} | ${e.screen} | ${e.statuses} | ${e.cacheControl} | ${e.securityHeaders} |`
  );
  writeRecord('network-ledger.md', [...hdr, ...body, ''].join('\n'), secretValues);
}

function writeFreshnessMatrix(rows, secretValues = []) {
  const hdr = [
    '# Freshness Matrix',
    '',
    `- **Last Updated:** ${istNow()} (\`?v=26\`)`,
    '',
    '| Write Action | Dashboard KPIs | Schedule/Slots | 15d Chart | Check Ins | Patient Header/Bal | Appt List | Billing | Reports | Patient Connect | Topbar/Title/Prints | 2nd Tab | Reload | Back | 5-Read |',
    '|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|'
  ];
  const body = rows.map(r =>
    `| ${r.action} | ${r.kpis} | ${r.slots} | ${r.chart} | ${r.checkins} | ${r.patientHeader} | ${r.apptList} | ${r.billing} | ${r.reports} | ${r.patientConnect} | ${r.topbarPrints} | ${r.tab2} | ${r.reload} | ${r.back} | ${r.fiveRead} |`
  );
  writeRecord('freshness.md', [...hdr, ...body, ''].join('\n'), secretValues);
}

function writeStorageLedger(rows, secretValues = []) {
  const hdr = [
    '# Storage Ledger (M11)',
    '',
    `- **Last Updated:** ${istNow()} (\`?v=26\`)`,
    '',
    '| Account | Moment | Cookies (flags) | localStorage | sessionStorage | IndexedDB | Cache/SW | Leak Check |',
    '|---|---|---|---|---|---|---|---|'
  ];
  const body = rows.map(r =>
    `| ${r.account} | ${r.moment} | ${r.cookies} | ${r.localStorage} | ${r.sessionStorage} | ${r.indexedDB} | ${r.cacheSw} | ${r.leakCheck} |`
  );
  writeRecord('storage-ledger.md', [...hdr, ...body, ''].join('\n'), secretValues);
}

function writeInvariantsRegister(rows, secretValues = []) {
  const hdr = [
    '# Invariant Register',
    '',
    `- **Last Updated:** ${istNow()} (\`?v=26\`)`,
    '',
    '| ID | Description | Seeded | Clinic Day | Voids/Edits | Random Walk | Final | Bug ID |',
    '|---|---|---|---|---|---|---|---|'
  ];
  const body = rows.map(r =>
    `| ${r.id} | ${r.description} | ${r.seeded || 'PENDING'} | ${r.clinicDay || 'PENDING'} | ${r.voidsEdits || 'PENDING'} | ${r.randomWalk || 'PENDING'} | ${r.final || 'PENDING'} | ${r.bugId || 'None'} |`
  );
  writeRecord('invariants.md', [...hdr, ...body, ''].join('\n'), secretValues);
}

function writeShadowLedgerMd(sections, secretValues = []) {
  const lines = [
    '# Shadow Ledger',
    '',
    `- **Last Updated:** ${istNow()} (\`?v=26\`, \`RUN_SEED=${RUN_SEED}\`, \`RUN_TAG=${RUN_TAG}\`)`,
    ''
  ];
  for (const sec of sections) {
    lines.push(`## ${sec.title}`);
    lines.push(`- Active Patients: ${sec.activePatients}`);
    lines.push(`- Inactive Patients: ${sec.inactivePatients}`);
    lines.push(`- Today Appointments: ${sec.todayAppointments}`);
    lines.push(`- Check-Ins Today: ${sec.checkinsCount}`);
    lines.push(`- Total Billed: ${sec.totalBilled}`);
    lines.push(`- Total Collected: ${sec.totalCollected}`);
    lines.push(`- Today Collected: ${sec.todayCollected}`);
    lines.push(`- Pending Balance: ${sec.totalPending}`);
    lines.push(`- Voided Amount: ${sec.voidedAmount}`);
    if (sec.note) lines.push(`- Verification Note: ${sec.note}`);
    lines.push('');
  }
  writeRecord('ledger.md', lines.join('\n'), secretValues);
}

function writeValueMap(rows, secretValues = []) {
  const hdr = [
    '# Value Map',
    '',
    `- **Last Updated:** ${istNow()} (\`?v=26\`)`,
    '',
    '| Metric | Screens Showing It | Source / Formula |',
    '|---|---|---|'
  ];
  const body = rows.map(r => `| ${r.metric} | ${r.screens} | ${r.formula} |`);
  writeRecord('value-map.md', [...hdr, ...body, ''].join('\n'), secretValues);
}

function writeFaultsMatrix(rows, secretValues = []) {
  const hdr = [
    '# Fault Injection Matrix (M9)',
    '',
    `- **Last Updated:** ${istNow()} (\`?v=26\`)`,
    '',
    '| Target Widget / Control | Fault Type | Expected | Actual | Pass/Bug |',
    '|---|---|---|---|---|'
  ];
  const body = rows.map(r => `| ${r.target} | ${r.fault} | ${r.expected} | ${r.actual} | ${r.verdict} |`);
  writeRecord('faults.md', [...hdr, ...body, ''].join('\n'), secretValues);
}

function writeDataLedger(rows, secretValues = []) {
  const hdr = [
    `# Data Ledger (RUN_SEED=${RUN_SEED}, RUN_TAG=${RUN_TAG})`,
    '',
    `- **Last Updated:** ${istNow()} (\`?v=26\`)`,
    '',
    '| Seed Step | Entity | Class | Generated Value (no passwords) | Where Used |',
    '|---|---|---|---|---|'
  ];
  const body = rows.map(r => `| ${r.step} | ${r.entity} | ${r.cls} | ${r.value} | ${r.whereUsed} |`);
  writeRecord('data-ledger.md', [...hdr, ...body, ''].join('\n'), secretValues);
}

function writeDemoChanges(entries, secretValues = []) {
  const hdr = [
    '# Demo Account Change Log (DG-1001 & DG-1002)',
    '',
    `- **Mode:** \`DEMO_DATA_MODE=MODIFY\` | **Last Updated:** ${istNow()} (\`?v=26\`)`,
    '- Policy: No deletions, no password changes, no reset-all/import on `DG-1001` or `DG-1002`. Every modification logged with before/after values.',
    '',
    '| Timestamp (IST) | Account | Action / Target | Before | After | Cleanup / Status |',
    '|---|---|---|---|---|---|'
  ];
  const body = entries.map(e =>
    `| ${e.time} | ${e.account} | ${e.action} | ${e.before} | ${e.after} | ${e.status} |`
  );
  writeRecord('demo-changes.md', [...hdr, ...body, ''].join('\n'), secretValues);
}

function writeBugsMd(bugs, secretValues = []) {
  const hdr = [
    '# Bugs Ledger',
    '',
    `- **Last Updated:** ${istNow()} (\`?v=26\`, \`RUN_SEED=${RUN_SEED}\`, \`RUN_TAG=${RUN_TAG}\`)`,
    `- **Total Live Bugs Confirmed (double-reproduced):** ${bugs.length}`,
    ''
  ];
  if (!bugs.length) {
    hdr.push('No live bugs confirmed in this run so far.');
  } else {
    for (const b of bugs) {
      hdr.push(`## ${b.id}: ${b.title}`);
      hdr.push(`- **Severity:** ${b.severity}`);
      hdr.push(`- **Component / Route:** \`${b.route}\``);
      hdr.push(`- **Reproduced Twice:** ${b.repro1} & ${b.repro2}`);
      hdr.push(`- **Screenshots:** \`${b.shotA}\`, \`${b.shotB}\``);
      hdr.push(`- **Expected:** ${b.expected}`);
      hdr.push(`- **Actual:** ${b.actual}`);
      hdr.push(`- **Steps:** ${b.steps}`);
      hdr.push('');
    }
  }
  writeRecord('bugs.md', hdr.join('\n'), secretValues);
}

module.exports = {
  REPORT_DIR,
  sanitizeNoSecrets,
  writeRecord,
  appendRecord,
  updateProgressCheckpoint,
  writeCoverageMatrix,
  writeSiteMap,
  writeNetworkLedger,
  writeFreshnessMatrix,
  writeStorageLedger,
  writeInvariantsRegister,
  writeShadowLedgerMd,
  writeValueMap,
  writeFaultsMatrix,
  writeDataLedger,
  writeDemoChanges,
  writeBugsMd
};
