const store = require('../../lib/store');
const auth = require('../auth');
const sec = require('../security');
const messaging = require('../messaging');
const db = require('../db');
const {
  UI_ASSET_HASH,
  esc,
  readPage,
  sendStaticPage,
  sendHtml,
  sendJson,
  sendPlain,
  redirectResponse,
  methodNotAllowed,
  parseBody,
  isJsonRequest,
  isApiOrAjaxRequest,
  attachKpiHeader,
  getActorMeta,
  hasPermission
} = require('./shared');

const CTRL_OR_BACKSLASH_RE = /[\u0000-\u001f\u007f\\]/;

function sanitizeReturnUrl(raw) {
  const s = String(raw || '').trim();
  if (!s || CTRL_OR_BACKSLASH_RE.test(s)) return '';
  let decoded = '';
  try {
    decoded = decodeURIComponent(s);
  } catch {
    return '';
  }
  if (CTRL_OR_BACKSLASH_RE.test(decoded)) return '';
  if (!s.startsWith('/') || s.startsWith('//')) return '';
  if (!decoded.startsWith('/') || decoded.startsWith('//')) return '';
  const lowRaw = s.toLowerCase();
  const lowDec = decoded.toLowerCase();
  if (lowRaw.startsWith('/account/') || lowRaw.startsWith('/admin/') || lowDec.startsWith('/account/') || lowDec.startsWith('/admin/')) {
    return '';
  }
  return s;
}

function renderLegalPageHtml({ title, updated, otherHref, otherLabel, bodyHtml }) {
  const verSuffix = UI_ASSET_HASH ? `?v=${encodeURIComponent(UI_ASSET_HASH)}` : '';
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="robots" content="noindex, nofollow">
  <title>${esc(title)} — Dentagram</title>
  <link rel="stylesheet" href="/ui/tokens.css${verSuffix}">
  <link rel="stylesheet" href="/ui/ui.css${verSuffix}">
</head>
<body class="ui-legal-page">
  <a class="ui-legal-skip" href="#main-content">Skip to main content</a>
  <div class="ui-legal-wrap">
    <header class="ui-legal-topbar">
      <span class="ui-legal-brand">Dentagram</span>
      <nav aria-label="Legal page navigation">
        <a class="ui-legal-nav-link" href="/account/login">&larr; Back to Sign In</a>
      </nav>
    </header>
    <main id="main-content" class="ui-legal-main">
      <h1>${esc(title)}</h1>
      <p class="ui-legal-meta">Last updated: ${esc(updated)}</p>
      ${bodyHtml}
    </main>
    <footer class="ui-legal-footer">
      <span>&copy; Dentagram Clinic Management</span>
      <a class="ui-legal-nav-link" href="${esc(otherHref)}">${esc(otherLabel)}</a>
    </footer>
  </div>
</body>
</html>`;
}

function renderOnboardingHtml(account, errorMsg = '', { openPasswordDetails = false } = {}) {
  let html = readPage('doctor_onboarding.html');
  const b1 = (account.branches && account.branches[0] && account.branches[0].name) || '';
  const b2 = (account.branches && account.branches[1] && account.branches[1].name) || '';
  const errHtml = errorMsg
    ? `<div class="alert alert-danger mb-3" role="alert">${esc(errorMsg)}</div>`
    : '';
  html = html
    .replace('<!-- ONBOARD_LOGIN_ID -->', esc(account.loginId || ''))
    .replace('<!-- ONBOARD_ERROR -->', errHtml)
    .replace('<!-- ONBOARD_DOCTOR_NAME -->', esc(account.doctorName || ''))
    .replace('<!-- ONBOARD_CLINIC_NAME -->', esc(account.clinicName || ''))
    .replace('<!-- ONBOARD_QUALIFICATION -->', esc(account.qualification || ''))
    .replace('<!-- ONBOARD_REG_NO -->', esc(account.registrationNo || ''))
    .replace('<!-- ONBOARD_PHONE -->', esc(account.phone || ''))
    .replace('<!-- ONBOARD_EMAIL -->', esc(account.email || ''))
    .replace('<!-- ONBOARD_BRANCH1 -->', esc(b1))
    .replace('<!-- ONBOARD_BRANCH2 -->', esc(b2))
    .replace('<!-- ONBOARD_CITY -->', esc(account.city || ''))
    .replace('<!-- ONBOARD_STATE -->', esc(account.state || ''))
    .replace('<!-- ONBOARD_ADDRESS -->', esc(account.address || ''));
  const spec = String(account.specialization || '').trim();
  if (spec) {
    const optNeedle = `<option value="${esc(spec)}">`;
    if (html.includes(optNeedle)) html = html.replace(optNeedle, `<option value="${esc(spec)}" selected>`);
  }
  const curCode = store.normalizeCurrencyCode(account.currencyCode || store.DEFAULT_CURRENCY_CODE);
  const curOptNeedle = `<option value="${esc(curCode)}">`;
  if (html.includes(curOptNeedle)) html = html.replace(curOptNeedle, `<option value="${esc(curCode)}" selected>`);
  html = html.replace('<!-- ONBOARD_CURRENCY_CODE -->', esc(curCode));
  if (openPasswordDetails) {
    html = html.replace('<details class="mb-4', '<details open class="mb-4');
  }
  return html;
}

function buildBranchesFromProfileBody(body, existingBranches = []) {
  const city = sec.clampString(body.city || '', 60);
  const phone = sec.clampString(body.phone || '', 20);
  if (Array.isArray(body.branches) && body.branches.length) {
    const parsed = body.branches
      .map((item, i) => {
        const rawName = typeof item === 'string' ? item : (item && item.name);
        const name = sec.clampString(rawName || '', 120);
        if (!name) return null;
        const prev = existingBranches && existingBranches[i];
        return {
          id: sec.clampString((typeof item === 'object' && item && item.id) || (prev && prev.id) || `loc-${i + 1}`, 40),
          code: sec.clampString((typeof item === 'object' && item && item.code) || (prev && prev.code) || `LOC-0${i + 1}`, 20),
          name,
          city: sec.clampString((typeof item === 'object' && item && item.city) || city, 60),
          phone: sec.clampString((typeof item === 'object' && item && item.phone) || phone, 20),
          status: i === 0 ? 'Primary Active' : 'Active Branch'
        };
      })
      .filter(Boolean);
    if (parsed.length) return parsed;
  }
  const b1 = sec.clampString(body.branch1Name || body.branch1 || body.address || 'Main Clinic', 120);
  const b2 = sec.clampString(body.branch2Name || body.branch2 || '', 120);
  const prev1 = existingBranches && existingBranches[0];
  const prev2 = existingBranches && existingBranches[1];
  const branches = [{
    id: (prev1 && prev1.id) || 'loc-1',
    code: (prev1 && prev1.code) || 'LOC-01',
    name: b1 || 'Main Clinic',
    city,
    phone,
    status: 'Primary Active'
  }];
  if (b2) {
    branches.push({
      id: (prev2 && prev2.id) || 'loc-2',
      code: (prev2 && prev2.code) || 'LOC-02',
      name: b2,
      city,
      phone,
      status: 'Active Branch'
    });
  }
  if (Array.isArray(existingBranches) && existingBranches.length > 2) {
    for (const extra of existingBranches.slice(2)) {
      if (extra && extra.name) branches.push(extra);
    }
  }
  return branches;
}

function handlePublicRoutes({ pathname, method, isHttps }) {
  if ((method === 'GET' || method === 'HEAD') && pathname === '/robots.txt') {
    return sec.applySecurityHeaders(
      new Response('User-agent: *\nDisallow: /\n', {
        status: 200,
        headers: {
          'Content-Type': 'text/plain; charset=utf-8',
          'Cache-Control': 'public, max-age=3600'
        }
      }),
      isHttps,
      { isHtml: false }
    );
  }

  if ((method === 'GET' || method === 'HEAD') && (pathname === '/privacy' || pathname === '/terms')) {
    const isPrivacy = pathname === '/privacy';
    const html = renderLegalPageHtml(isPrivacy ? {
      title: 'Privacy Policy & DPDP Act 2023 Notice',
      updated: 'December 2026',
      otherHref: '/terms',
      otherLabel: 'Terms of Service',
      bodyHtml: `
      <h2>1. Multi-Tenant Clinic Data Isolation</h2>
      <p>Dentagram partitions every clinic workspace by a dedicated tenant identifier. Patient records, appointments, clinical notes, prescriptions, billing ledgers, and clinic settings are strictly isolated and cannot be accessed across clinics.</p>
      <h2>2. Authentication &amp; Security</h2>
      <p>Doctor accounts are protected with PBKDF2-SHA256 password hashing (100,000 iterations), HMAC-SHA256 signed <code>HttpOnly</code> session cookies, brute-force login rate limiting, same-origin CSRF checks, and HTTPS transport security.</p>
      <h2>3. Data Storage</h2>
      <p>Clinic operational data is stored securely in encrypted cloud databases scoped strictly to your clinic.</p>
      <h2>4. Clinic Ownership Under the Indian DPDP Act, 2023</h2>
      <p>Each participating clinic or practitioner acts as the <strong>Data Fiduciary</strong> for its patients' personal and health data and retains full ownership of its records. Dentagram operates solely as a software data processor on the clinic's behalf. Clinics are responsible for obtaining patient notice/consent and fulfilling correction or erasure requests.</p>
      <h2>5. Data Portability &amp; Backups</h2>
      <p>Authorized doctors can export a complete clinic backup of their records at any time from the Profile page, as well as UTF-8 CSV reports from the Reports module.</p>
      <h2>6. Privacy-Safe Usage Counters &amp; No Third-Party Ad Tracking</h2>
      <p>Dentagram does not embed third-party advertising trackers, cross-site behavioral analytics pixels, or data-brokering scripts. Essential cookies are used solely for authentication and session security. To improve clinic usability, Dentagram records strictly first-party aggregate UI counters (event name, date, device type, and screen-size bucket) scoped to your clinic—never patient names, phone numbers, IDs, clinical notes, or free-text input.</p>`
    } : {
      title: 'Terms of Service',
      updated: 'December 2026',
      otherHref: '/privacy',
      otherLabel: 'Privacy Policy',
      bodyHtml: `
      <h2>1. Clinical Decision-Support Disclaimer</h2>
      <p>Dentagram provides clinic workflow tools, including automated drug-allergy, pregnancy, and interaction alerts. These alerts are informational clinical decision-support aids only and are not a substitute for independent professional medical or dental judgment. The treating practitioner remains solely responsible for all diagnoses, prescriptions, and treatments.</p>
      <h2>2. Clinic Responsibility for Records &amp; Credentials</h2>
      <p>Each clinic and authorized doctor is responsible for safeguarding login credentials, maintaining accurate patient and financial records, and complying with applicable healthcare, taxation, and data-protection regulations (including the Indian DPDP Act, 2023).</p>
      <h2>3. Acceptable Use</h2>
      <p>You agree to use Dentagram solely for lawful clinic management. Unauthorized access attempts, cross-tenant probing, automated abuse, or disruption of service availability are prohibited.</p>
      <h2>4. Availability &amp; Clinic Backups</h2>
      <p>Dentagram is provided on a best-effort cloud availability basis. Clinics are encouraged to periodically export clinic backups from the Profile page for independent archival and continuity.</p>`
    });
    return sec.applySecurityHeaders(
      new Response(method === 'HEAD' ? null : html, {
        status: 200,
        headers: {
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': 'public, max-age=3600'
        }
      }),
      isHttps,
      { isHtml: true }
    );
  }

  return null;
}

async function handlePreAuthRoutes({ request, env, d1, pathname, method, activeKey, isHttps, finish }) {
  if (pathname === '/account/logoff') {
    if (method !== 'POST') return finish(methodNotAllowed('POST'));
    const curSess = await auth.getAuthenticatedSession(request, env);
    if (curSess && curSess.tid) {
      if (curSess.staffId) {
        await d1.prepare(`UPDATE staff_accounts SET token_version = token_version + 1 WHERE tenant_id = ? AND id = ?`).bind(String(curSess.tid), String(curSess.staffId)).run();
      } else {
        await d1.prepare(`UPDATE doctor_accounts SET token_version = token_version + 1 WHERE id = ?`).bind(String(curSess.tid)).run();
      }
    }
    const resp = redirectResponse('/account/login', auth.buildClearCookie(isHttps));
    resp.headers.set('Clear-Site-Data', '"cache", "storage"');
    return finish(resp);
  }
  if (pathname === '/account/login' && method !== 'POST') {
    const flash = await auth.parseLoginFlashCookie(request, env.AUTH_SECRET);
    let html = readPage('account_login.html');
    if (flash && flash.u) {
      html = html.replace(
        '<input id="UserName" name="UserName" type="text" class="login-input" value=""',
        `<input id="UserName" name="UserName" type="text" class="login-input" value="${esc(flash.u)}"`
      );
    }
    if (flash && flash.error) {
      const errMsg = flash.error === 'locked'
        ? 'Too many failed sign-in attempts. Please wait 15 minutes and try again.'
        : (flash.error === 'suspended'
          ? 'Your account has been suspended. Please contact the clinic administrator.'
          : 'Invalid Doctor Login ID or password. Please check your credentials and try again.');
      html = html.replace(
        '<div id="loginErrorBanner" class="login-error" role="alert"></div>',
        `<div id="loginErrorBanner" class="login-error is-visible" role="alert">${esc(errMsg)}</div>`
      );
    }
    const resp = sendHtml(html, 200, activeKey, null);
    if (flash) resp.headers.append('Set-Cookie', auth.buildClearLoginFlashCookie(isHttps));
    return finish(resp);
  }
  if (pathname === '/admin/logout') {
    if (method !== 'POST') return finish(methodNotAllowed('POST'));
    const curAdmin = await auth.getAuthenticatedAdmin(request, env, d1);
    if (curAdmin) await auth.bumpAdminTokenVersion(d1);
    return finish(redirectResponse('/admin/login', auth.buildAdminClearCookie(isHttps)));
  }
  if (pathname === '/admin/login' && method !== 'POST') {
    return finish(sendStaticPage('admin_login.html', '', null), { isHtml: true, noStore: true });
  }
  if (pathname === '/admin/login' && method === 'POST') {
    const clientIp = sec.getClientIp(request);
    const adminRateKey = `admin_ip:${clientIp}`;
    const rl = await auth.consumeRateLimit(d1, [{ key: adminRateKey, maxAttempts: auth.RATE_MAX_ATTEMPTS }]);
    if (!rl.allowed) return finish(redirectResponse('/admin/login?error=locked'));

    const body = await parseBody(request);
    const res = await auth.verifyAdminPassword(body.Password || body.password, env);
    if (res.misconfigured) {
      console.error(JSON.stringify({ message: 'admin auth misconfigured: missing ADMIN_PASSWORD/CLINIC_PASSWORD or AUTH_SECRET' }));
      return finish(sendPlain('Server authentication secrets are not configured.', 500));
    }
    if (!res.ok) {
      return finish(redirectResponse('/admin/login?error=1'));
    }
    await auth.clearRateLimit(d1, [adminRateKey]);
    const adminTv = await auth.getAdminTokenVersion(d1);
    if (adminTv === null) {
      console.error(JSON.stringify({ message: 'admin login failed: unable to read admin_token_version' }));
      return finish(sendPlain('Unable to establish admin session. Please try again.', 503));
    }
    const token = await auth.createAdminSessionToken(env, adminTv);
    return finish(redirectResponse('/admin/doctors', auth.buildAdminSessionCookie(token, isHttps)));
  }
  return null;
}

async function handleDoctorLoginPost({ request, env, d1, pathname, query, method, isHttps, finish }) {
  if (pathname !== '/account/login' || method !== 'POST') return null;

  const body = await parseBody(request);
  const loginIdent = sec.clampString(body.UserName || body.username || body.loginId || body.email || '', 120);
  const password = String(body.Password || body.password || '');
  const safeReturnPath = sanitizeReturnUrl(body.returnUrl || query.returnUrl || '');
  const failRedirect = safeReturnPath
    ? `/account/login?returnUrl=${encodeURIComponent(safeReturnPath)}`
    : '/account/login';
  const clientIp = sec.getClientIp(request);
  const normIdent = loginIdent ? loginIdent.toLowerCase() : '';
  const ipKey = `ip:${clientIp}`;
  const acctIpKey = normIdent ? `acct:${normIdent}|${clientIp}` : '';
  const acctWideKey = normIdent ? `acct_wide:${normIdent}` : '';
  const rateEntries = [
    { key: ipKey, maxAttempts: auth.RATE_MAX_ATTEMPTS },
    ...(acctIpKey ? [{ key: acctIpKey, maxAttempts: auth.RATE_MAX_ATTEMPTS }] : []),
    ...(acctWideKey ? [{ key: acctWideKey, maxAttempts: auth.RATE_ACCOUNT_WIDE_MAX_ATTEMPTS }] : [])
  ];

  const rl = await auth.consumeRateLimit(d1, rateEntries);
  if (!rl.allowed) {
    if (acctWideKey && rl.exceededKeys && rl.exceededKeys.some((e) => e.key === acctWideKey)) {
      console.warn(JSON.stringify({ message: 'account_wide_login_rate_limit_exceeded', loginIdent: normIdent }));
    }
    if (isJsonRequest(request, query)) {
      return finish(sendJson({ ok: false, error: 'Too many failed attempts. Try again later.', retryAfter: rl.retryAfter }, 429));
    }
    return finish(redirectResponse(failRedirect, await auth.buildLoginFlashCookie({ error: 'locked', u: loginIdent }, isHttps, env.AUTH_SECRET)));
  }

  let res = await auth.verifyDoctorCredentials(d1, loginIdent, password, env);
  if (!res.ok && !res.suspended && !res.misconfigured) {
    const clinicCode = sec.clampString(body.clinicCode || body.clinicLoginId || '', 64);
    const staffRes = await auth.verifyStaffCredentials(d1, loginIdent, password, env, clinicCode);
    if (staffRes.ok || staffRes.suspended || staffRes.misconfigured) {
      res = staffRes;
    }
  }
  if (res.misconfigured) {
    console.error(JSON.stringify({ message: 'doctor auth misconfigured: missing AUTH_SECRET' }));
    return finish(sendPlain('Server authentication secret is not configured.', 500));
  }
  if (res.suspended) {
    const suspMsg = 'Your account has been suspended. Please contact the clinic administrator.';
    return finish(isJsonRequest(request, query)
      ? sendJson({ ok: false, suspended: true, error: suspMsg }, 403)
      : redirectResponse(failRedirect, await auth.buildLoginFlashCookie({ error: 'suspended', u: loginIdent }, isHttps, env.AUTH_SECRET)));
  }
  if (!res.ok) {
    return finish(isJsonRequest(request, query)
      ? sendJson({ ok: false, error: 'Invalid credentials' }, 401)
      : redirectResponse(failRedirect, await auth.buildLoginFlashCookie({ error: 'invalid', u: loginIdent }, isHttps, env.AUTH_SECRET)));
  }

  if (acctIpKey) await auth.clearRateLimit(d1, [acctIpKey]);
  await auth.releaseRateLimitAttempt(d1, [ipKey, acctWideKey]);
  let token;
  let nextPath;
  let profileCompleted;
  if (res.isStaff && res.staff) {
    token = await auth.createSessionToken(res.account, env.AUTH_SECRET, {
      tenantId: res.account.id,
      userId: res.staff.id,
      staffId: res.staff.id,
      staffName: res.staff.fullName,
      name: res.staff.fullName,
      role: res.staff.role,
      tv: res.staff.tokenVersion
    });
    nextPath = safeReturnPath || '/home/index';
    profileCompleted = true;
  } else {
    await db.touchDoctorLastLogin(d1, res.account.id);
    token = await auth.createSessionToken(res.account, env.AUTH_SECRET);
    nextPath = res.account.profile_completed ? (safeReturnPath || '/home/index') : '/onboarding/profile';
    profileCompleted = Boolean(res.account.profile_completed);
  }
  if (isJsonRequest(request, query)) {
    const resp = sendJson({ ok: true, redirect: nextPath, profileCompleted });
    resp.headers.append('Set-Cookie', auth.buildSessionCookie(token, isHttps));
    resp.headers.append('Set-Cookie', auth.buildClearLoginFlashCookie(isHttps));
    return finish(resp);
  }
  const resp = redirectResponse(nextPath, auth.buildSessionCookie(token, isHttps));
  resp.headers.append('Set-Cookie', auth.buildClearLoginFlashCookie(isHttps));
  return finish(resp);
}

async function handleOnboardingRoutes({ request, env, d1, tenantId, doctorAccount, pathname, query, method, isHttps, finish, setCurrency }) {
  if (pathname === '/onboarding/profile') {
    if (method === 'POST') {
      if (doctorAccount && doctorAccount.isStaff) {
        return finish(sendJson({ ok: false, error: 'Staff accounts cannot modify clinic owner onboarding or profile.' }, 403));
      }
      const body = await parseBody(request);
      const doctorName = sec.clampString(body.doctorName || '', 100);
      const clinicName = sec.clampString(body.clinicName || '', 120);
      const newPw = String(body.newPassword || '').trim();
      const confirmPw = String(body.confirmPassword || '').trim();
      const draftAccount = {
        ...doctorAccount,
        doctorName,
        clinicName,
        qualification: sec.clampString(body.qualification || '', 100),
        registrationNo: sec.clampString(body.registrationNo || '', 60),
        specialization: sec.clampString(body.specialization || 'General Dentistry', 80),
        phone: sec.clampString(body.phone || '', 20),
        email: sec.clampString(body.email || '', 120),
        address: sec.clampString(body.address || '', 200),
        city: sec.clampString(body.city || '', 60),
        state: sec.clampString(body.state || '', 60),
        currencyCode: body.currencyCode ? store.normalizeCurrencyCode(body.currencyCode) : (doctorAccount.currencyCode || store.DEFAULT_CURRENCY_CODE),
        branches: [
          { id: 'loc-1', name: sec.clampString(body.branch1Name || body.branch1 || '', 120) },
          ...(sec.clampString(body.branch2Name || body.branch2 || '', 120) ? [{ id: 'loc-2', name: sec.clampString(body.branch2Name || body.branch2 || '', 120) }] : [])
        ]
      };
      if (!doctorName || !clinicName) {
        return finish(sendHtml(renderOnboardingHtml(draftAccount, 'Please enter both Doctor Full Name and Clinic Name.'), 400, '', null));
      }
      if (draftAccount.phone && draftAccount.phone.replace(/\D/g, '').length < 10) {
        return finish(sendHtml(renderOnboardingHtml(draftAccount, 'Please enter a valid clinic contact phone number with at least 10 digits.'), 400, '', null));
      }
      if (newPw) {
        if (doctorAccount.profileCompleted) {
          const curPw = String(body.currentPassword || '');
          if (!curPw) {
            return finish(sendHtml(renderOnboardingHtml(draftAccount, 'Current password is required to change your password once setup is complete.', { openPasswordDetails: true }), 400, '', null));
          }
          const pwRow = await d1.prepare(`SELECT password_hash FROM doctor_accounts WHERE id = ? LIMIT 1`).bind(tenantId).first();
          const curOk = pwRow && await auth.verifyPassword(curPw, pwRow.password_hash);
          if (!curOk) {
            return finish(sendHtml(renderOnboardingHtml(draftAccount, 'Current password is incorrect.', { openPasswordDetails: true }), 403, '', null));
          }
        }
        if (newPw.length < 8 || newPw.length > 128) {
          return finish(sendHtml(renderOnboardingHtml(draftAccount, 'New password must be at least 8 characters.', { openPasswordDetails: true }), 400, '', null));
        }
        if (newPw !== confirmPw) {
          return finish(sendHtml(renderOnboardingHtml(draftAccount, 'New password and confirmation do not match.', { openPasswordDetails: true }), 400, '', null));
        }
      }
      await db.updateDoctorProfile(d1, tenantId, {
        doctorName,
        clinicName,
        qualification: sec.clampString(body.qualification || '', 100),
        registrationNo: sec.clampString(body.registrationNo || '', 60),
        specialization: sec.clampString(body.specialization || 'General Dentistry', 80),
        phone: sec.clampString(body.phone || '', 20),
        email: sec.clampString(body.email || '', 120),
        address: sec.clampString(body.address || '', 200),
        city: sec.clampString(body.city || '', 60),
        state: sec.clampString(body.state || '', 60),
        currencyCode: body.currencyCode ? store.normalizeCurrencyCode(body.currencyCode) : undefined,
        branches: buildBranchesFromProfileBody(body, doctorAccount.branches)
      });
      if (body.currencyCode) setCurrency(store.normalizeCurrencyCode(body.currencyCode));
      let refreshedCookie = null;
      if (newPw) {
        const hash = await auth.hashPassword(newPw);
        const updatedAcc = await db.updateDoctorPassword(d1, tenantId, hash);
        const freshToken = await auth.createSessionToken(updatedAcc, env.AUTH_SECRET);
        refreshedCookie = auth.buildSessionCookie(freshToken, isHttps);
      }
      return finish(redirectResponse('/home/index', refreshedCookie));
    }
    return finish(sendHtml(renderOnboardingHtml(doctorAccount), 200, '', null));
  }

  // Redirect un-onboarded doctors on full HTML navigations straight to /onboarding/profile
  if (
    !doctorAccount.profileCompleted &&
    method === 'GET' &&
    !isApiOrAjaxRequest(request, pathname, query) &&
    !pathname.startsWith('/social/image') &&
    pathname !== '/home/profile'
  ) {
    return finish(redirectResponse('/onboarding/profile'));
  }

  return null;
}

async function handleProfileRoutes({ request, env, d1, tenantId, doctorAccount, doctorMeta, hasFileStorage, pathname, query, method, isHttps, finish, setCurrency }) {
  if (pathname === '/api/doctor/me') {
    return finish(sendJson({
      ok: true,
      doctor: doctorMeta,
      dialCode: doctorMeta.dialCode,
      r2Enabled: hasFileStorage,
      hasFileStorage,
      messaging: messaging.getMessagingCapabilities(env)
    }));
  }
  if (pathname === '/api/profile/update' && method === 'POST') {
    const curSess = await auth.getAuthenticatedSession(request, env);
    if (curSess && curSess.staffId) {
      return finish(sendJson({ ok: false, error: 'Only the clinic owner may update clinic profile settings.' }, 403));
    }
    const body = await parseBody(request);
    const doctorName = sec.clampString(body.doctorName || '', 100);
    const clinicName = sec.clampString(body.clinicName || '', 120);
    if (!doctorName || !clinicName) {
      return finish(sendJson({ ok: false, error: 'Doctor name and clinic name are required.' }, 400));
    }
    const updPhone = sec.clampString(body.phone || '', 20);
    if (updPhone && updPhone.replace(/\D/g, '').length < 10) {
      return finish(sendJson({ ok: false, error: 'Please enter a valid clinic contact phone number with at least 10 digits.' }, 400));
    }
    const updated = await db.updateDoctorProfile(d1, tenantId, {
      doctorName,
      clinicName,
      qualification: sec.clampString(body.qualification || '', 100),
      registrationNo: sec.clampString(body.registrationNo || '', 60),
      specialization: sec.clampString(body.specialization || 'General Dentistry', 80),
      phone: sec.clampString(body.phone || '', 20),
      email: sec.clampString(body.email || '', 120),
      address: sec.clampString(body.address || '', 200),
      city: sec.clampString(body.city || '', 60),
      state: sec.clampString(body.state || '', 60),
      dialCode: body.dialCode !== undefined ? String(body.dialCode).replace(/\D/g, '').slice(0, 4) : undefined,
      currencyCode: body.currencyCode ? store.normalizeCurrencyCode(body.currencyCode) : undefined,
      branches: buildBranchesFromProfileBody(body, doctorAccount.branches)
    });
    const nextMeta = { ...db.accountToDoctorMeta(updated), r2Enabled: hasFileStorage, hasFileStorage };
    if (nextMeta.currencyCode) setCurrency(nextMeta.currencyCode);
    return finish(sendJson({ ok: true, doctor: nextMeta, dialCode: nextMeta.dialCode, r2Enabled: hasFileStorage, hasFileStorage }));
  }
  if (pathname === '/api/currency') {
    if (method === 'POST') {
      const actor = getActorMeta(doctorAccount);
      if (!hasPermission(actor, 'billing_settings')) {
        return finish(sendJson({ ok: false, error: 'Only the clinic owner or authorized staff may change clinic currency settings.' }, 403));
      }
      const body = await parseBody(request);
      const rawCode = String(body.currencyCode || body.code || '').trim().toUpperCase();
      if (!store.isSupportedCurrency(rawCode)) {
        return finish(sendJson({ ok: false, error: 'Unsupported currency code.' }, 400));
      }
      const prevCode = doctorMeta.currencyCode || store.DEFAULT_CURRENCY_CODE;
      const nextRates = (body.rates && typeof body.rates === 'object') ? body.rates : (doctorMeta.currencyRates || {});
      // ponytail: bill conversion on currency switch disabled to prevent corrupting historical ledgers with client-supplied rates; bills keep their original amounts.
      const saved = await db.saveTenantCurrency(d1, tenantId, { currencyCode: rawCode, rates: nextRates });
      setCurrency(saved.code);
      const curMeta = store.getCurrencyMeta(saved.code);
      const kpis = await db.loadDashboardKpisOnly(d1, tenantId, store.getClinicTodayDDMMYYYY(env), 'all');
      return finish(attachKpiHeader(sendJson({
        ok: true,
        previousCurrencyCode: prevCode,
        currencyCode: saved.code,
        currency: curMeta,
        rates: saved.rates,
        convertedExisting: false,
        rate: 1,
        kpis
      }), kpis));
    }
    const curMeta = store.getCurrencyMeta(doctorMeta.currencyCode || store.DEFAULT_CURRENCY_CODE);
    return finish(sendJson({
      ok: true,
      currencyCode: curMeta.code,
      currency: curMeta,
      currencies: store.SUPPORTED_CURRENCIES,
      rates: doctorMeta.currencyRates || {}
    }));
  }
  if (pathname === '/api/currency/convert') {
    const rawAmt = String(query.amount ?? '').trim();
    const amt = Number(rawAmt);
    if (!rawAmt || !Number.isFinite(amt)) {
      return finish(sendJson({ ok: false, error: 'A valid numeric amount is required.' }, 400));
    }
    const fromCode = String(query.from || doctorMeta.currencyCode || store.DEFAULT_CURRENCY_CODE).trim().toUpperCase();
    const toCode = String(query.to || 'USD').trim().toUpperCase();
    if (!store.isSupportedCurrency(fromCode) || !store.isSupportedCurrency(toCode)) {
      return finish(sendJson({ ok: false, error: 'Unsupported currency code.' }, 400));
    }
    const result = store.convertCurrency(amt, fromCode, toCode, doctorMeta.currencyRates || {});
    return finish(sendJson({ ok: true, ...result }));
  }
  if (pathname === '/api/profile/password' && method === 'POST') {
    const curSess = await auth.getAuthenticatedSession(request, env);
    if (curSess && curSess.staffId) {
      return finish(sendJson({ ok: false, error: 'Only the clinic owner may change the clinic owner password.' }, 403));
    }
    const body = await parseBody(request);
    const curPw = String(body.currentPassword || '');
    const newPw = String(body.newPassword || '');
    const confirmPw = String(body.confirmPassword || '');
    if (!curPw || newPw.length < 8 || newPw.length > 128) {
      return finish(sendJson({ ok: false, error: 'Enter current password and a new password (min 8 characters).' }, 400));
    }
    if (newPw !== confirmPw) {
      return finish(sendJson({ ok: false, error: 'New password and confirmation do not match.' }, 400));
    }
    const row = await d1.prepare(`SELECT password_hash FROM doctor_accounts WHERE id = ? LIMIT 1`).bind(tenantId).first();
    const ok = row && await auth.verifyPassword(curPw, row.password_hash);
    if (!ok) return finish(sendJson({ ok: false, error: 'Current password is incorrect.' }, 403));
    const hash = await auth.hashPassword(newPw);
    const updatedAcc = await db.updateDoctorPassword(d1, tenantId, hash);
    const freshToken = await auth.createSessionToken(updatedAcc, env.AUTH_SECRET);
    const resp = sendJson({ ok: true, message: 'Password updated.' });
    resp.headers.append('Set-Cookie', auth.buildSessionCookie(freshToken, isHttps));
    return finish(resp);
  }
  return null;
}

module.exports = {
  sanitizeReturnUrl,
  renderLegalPageHtml,
  renderOnboardingHtml,
  buildBranchesFromProfileBody,
  handlePublicRoutes,
  handlePreAuthRoutes,
  handleDoctorLoginPost,
  handleOnboardingRoutes,
  handleProfileRoutes
};
