# Zero-Backend Code Modification Invariant & Technical Enforcement Protocol

**Document ID:** ZB-INVARIANT-2026-R2-01  
**Author:** Top-Level Manager 2: Executive Quality & Architecture Director  
**Target:** `server.js`, `api/`, and all backend API handlers  
**Authority:** Approved Project Mandate (`NEW_CHAT_IMPLEMENTATION_PROMPT.md § 0, 4, 8`)  
**Status:** ACTIVE & STRICTLY ENFORCED  

---

## 1. The Core Invariant Statement
The dental clinic web application's backend logic, database state, API endpoints, serialization logic, and calculation routines are **100% frozen**.

No engineering subagent or stream manager is authorized to modify, refactor, "clean up", or fix any backend code under any circumstances. The UI redesign project is strictly bounded to front-end templates, presentation markup, CSS styling, client-side behavior, accessibility, and static assets.

---

## 2. Permitted vs. Prohibited Modifications in `server.js`

`server.js` is the sole server entrypoint (2,136 physical lines). It contains both backend API handlers and static template serving logic. Because of this architectural coupling, surgical edits to `server.js` are permitted **ONLY** within two explicit, isolated sections:

### 2.1 Permitted Scope
1. **Allowlist Configuration (`MIGRATED_PAGES_ALLOWLIST`)**:
   - Location: Adjacent to `sendHtml()` (around lines 235-265).
   - Permitted: Declaring and populating a `Set` or `Array` of routes migrating to the new design system.
2. **Layout Injection Bypass**:
   - Location: Inside `sendHtml(res, html, statusCode)` (lines 260-268).
   - Permitted: Conditionally skipping the concatenation of `GLOBAL_LAYOUT_FIX` if `res.req.url` matches an allowlisted page.
3. **Loop 10 Decommissioning**:
   - Location: Lines 238-268.
   - Permitted: Removing `GLOBAL_LAYOUT_FIX` completely once all 16 pages are migrated and verified.

### 2.2 Prohibited Scope (Strictly Enforced)
- ❌ **Lines 1-237**: In-memory data store (`const state = { ... }`), helper utilities (`findDir`, `MIME_TYPES`, `parseBody`). NO changes permitted.
- ❌ **Lines 270-1160**: In-memory database mutations, mock clinic business logic, API route handlers (`/dental/*`, `/calendar/*`, `/patient/*`, `/home/*`, billing calculations, SMS simulations). NO changes permitted.
- ❌ **Lines 1440-2136**: POST transaction handlers, DataTables JSON serializers, consultation completions, billing status mutations. NO changes permitted.
- ❌ **`api/index.js`**: Vercel serverless adapter. NO changes permitted.

---

## 3. Pre-Existing Backend Bugs & Quarantine Protocol

The previous exploratory audits identified several bugs in `server.js`. Engineers may feel tempted to "fix" them while inspecting templates. **DO NOT FIX THEM.**

### 3.1 Known Pre-Existing Backend Bugs
1. **Malformed Date Hang (`server.js:291-298` / `1666`)**:
   - Description: Passing an invalid date format to certain calendar query endpoints can cause an unhandled parse rejection or timeout.
   - Action: **DO NOT FIX.** Document in `docs/ui-upgrade/BACKEND_DEPENDENCIES.md`.
2. **Unescaped Patient Autocomplete**:
   - Description: Search terms containing special characters are not sanitized prior to regex creation in `server.js:560`.
   - Action: **DO NOT FIX.** Sanitize in front-end client script prior to sending GET request. Document in `BACKEND_DEPENDENCIES.md`.
3. **Billing Zero Coercion (`server.js:675`)**:
   - Description: Use of `||` rather than `??` causes numerical zero (`0`) balance to coerce to a default fallback.
   - Action: **DO NOT FIX.** Document in `BACKEND_DEPENDENCIES.md`.

### 3.2 Quarantine Procedure
If a subagent encounters a backend issue:
1. Log the exact line in `server.js`, HTTP route, input payload, and error behavior.
2. File an entry in `docs/ui-upgrade/BACKEND_DEPENDENCIES.md`.
3. Add a client-side defensive safeguard (e.g., input validation or fallback UI state) marked with `<!-- ponytail: client-side guard for backend dependency BE-00X -->`.
4. Leave `server.js` completely untouched.

---

## 4. Automated Invariant Verification Gate

To ensure continuous adherence without manual friction, the Quality Director provides this automated verification algorithm.

### 4.1 Invariant Check Command
```powershell
node -e "
const { execSync } = require('child_process');
const diff = execSync('git diff main -- server.js', { encoding: 'utf8' });
if (!diff) {
  console.log('✅ server.js is identical to main.');
  process.exit(0);
}
const allowedTerms = ['MIGRATED_PAGES', 'ALLOWLIST', 'allowlist', 'sendHtml', 'layout-fix', 'GLOBAL_LAYOUT_FIX'];
const modifiedLines = diff.split('\n').filter(l => l.startsWith('+') && !l.startsWith('+++'));
const suspicious = modifiedLines.filter(l => !allowedTerms.some(t => l.includes(t)));
if (suspicious.length > 0) {
  console.error('❌ INVARIANT VIOLATION: server.js contains unauthorized modifications:');
  suspicious.forEach(s => console.error('   ' + s));
  process.exit(1);
} else {
  console.log('✅ server.js modifications are strictly within allowed allowlist/injection scope.');
}
"
```

### 4.2 Gate Status in 10-Loop Progression
This automated check is integrated into Gate 1 verification. Any PR, commit, or loop handoff that fails this check will receive an immediate Executive Veto.

---
**Approved by:**  
*Executive Quality & Architecture Director (Top-Level Manager 2)*  
*Teamwork Conversation ID: 0854381c-a1eb-4de7-8aef-3d06b47961cf*
