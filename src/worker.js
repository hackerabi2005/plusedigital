import store from '../lib/store';
import shell from '../lib/shell';
import auth from './auth';
import sec from './security';
import db from './db';
import router from './router';
import shared from './routes/shared';
import authRoutes from './routes/auth';
import adminRoutes from './routes/admin';
import opsRoutes from './routes/ops';
import labRoutes from './routes/lab';
import patientRoutes from './routes/patients';
import dashboardRoutes from './routes/dashboard';
import scheduleRoutes from './routes/schedule';
import settingsRoutes from './routes/settings';
import dentalRoutes from './routes/dental';
import billingRoutes from './routes/billing';
import connectRoutes from './routes/connect';
import reportRoutes from './routes/reports';

const {
  D1_BOOKMARK_COOKIE,
  STATIC_PAGES,
  sendStaticPage,
  sendHtml,
  sendJson,
  sendPlain,
  redirectResponse,
  methodNotAllowed,
  isApiOrAjaxRequest,
  attachBookmarkCookie,
  isKnownProtectedRoute,
  handleStaticAssets
} = shared;

const ROUTE_HANDLERS = [
  opsRoutes.handleOpsRoutes,
  labRoutes.handleLabRoutes,
  patientRoutes.handlePatientRoutes,
  dashboardRoutes.handleDashboardRoutes,
  scheduleRoutes.handleScheduleRoutes,
  settingsRoutes.handleSettingsRoutes,
  dentalRoutes.handleDentalRoutes,
  billingRoutes.handleBillingRoutes,
  connectRoutes.handleConnectRoutes,
  reportRoutes.handleReportRoutes
];

async function routeRequest(request, env, ctx, parsedUrl) {
  const pathname = parsedUrl.pathname.toLowerCase().replace(/\/+$/, '') || '/';
  const query = Object.fromEntries(parsedUrl.searchParams.entries());
  const method = request.method.toUpperCase();
  const activeKey = shell.resolveActiveKeyFromPath(pathname);
  const isHttps = parsedUrl.protocol === 'https:';

  // 0. Public Legal & Robots Routes (zero D1 I/O)
  const publicResp = authRoutes.handlePublicRoutes({ pathname, method, isHttps });
  if (publicResp) return publicResp;

  // 1. Static Assets (publicly accessible, zero D1 I/O)
  const staticResp = await handleStaticAssets(request, env, parsedUrl, pathname);
  if (staticResp) return sec.applySecurityHeaders(staticResp, isHttps, { isHtml: false });

  // 2. CSRF Same-Origin Protection on all state-changing requests
  if (!sec.isSameOriginMutation(request, parsedUrl)) {
    return sec.applySecurityHeaders(
      sendJson({ ok: false, error: 'Cross-origin request blocked by CSRF protection.' }, 403),
      isHttps
    );
  }

  const cookieHeader = request.headers.get('Cookie');
  const incomingBookmark = auth.getCookieValue(cookieHeader, D1_BOOKMARK_COOKIE);
  const d1 = typeof env.DB.withSession === 'function'
    ? env.DB.withSession(incomingBookmark || 'first-primary')
    : env.DB;

  let activeCurrencyCode = '';
  const setCurrency = (code) => { activeCurrencyCode = code; };
  const finish = (resp, opts = {}) => {
    const ct = String(resp.headers.get('content-type') || '').toLowerCase();
    const isHtml = opts.isHtml !== undefined ? opts.isHtml : ct.includes('text/html');
    const noStore = opts.noStore !== undefined ? opts.noStore : true;
    const frameOptions = opts.frameOptions || 'DENY';
    const csp = opts.csp || '';
    const withBookmark = attachBookmarkCookie(resp, d1, incomingBookmark, isHttps);
    const secured = sec.applySecurityHeaders(withBookmark, isHttps, { isHtml, noStore, frameOptions, csp });
    if (activeCurrencyCode) {
      try { secured.headers.set('X-Dentagram-Currency', activeCurrencyCode); } catch { /* immutable */ }
    }
    return secured;
  };

  const baseCtx = { request, env, ctx, d1, parsedUrl, pathname, query, method, activeKey, isHttps, finish, setCurrency };

  // 3. Public Auth Routes (Doctor Login / Logoff & Admin Login / Logout)
  const preAuthResp = await authRoutes.handlePreAuthRoutes(baseCtx);
  if (preAuthResp) return preAuthResp;

  // 4. Super Admin Portal Routes (/admin/doctors & /api/admin/*)
  const adminResp = await adminRoutes.handleAdminRoutes(baseCtx);
  if (adminResp) return adminResp;

  // 5. Doctor Login POST (PBKDF2-SHA256 + D1 rate limiting + Onboarding redirect)
  const loginResp = await authRoutes.handleDoctorLoginPost(baseCtx);
  if (loginResp) return loginResp;

  // 6. Authenticated Doctor Gate & Tenant Resolution
  const session = await auth.getAuthenticatedSession(request, env);
  if (!session || !session.tid) {
    if (!pathname.startsWith('/api/') && !isKnownProtectedRoute(pathname)) {
      return finish(sendHtml(shell.renderNotFoundHtml(parsedUrl.pathname, null), 404, activeKey, null));
    }
    if (isApiOrAjaxRequest(request, pathname, query)) {
      return finish(sendJson({ ok: false, error: 'Authentication required' }, 401));
    }
    const targetPath = `${parsedUrl.pathname}${parsedUrl.search || ''}`;
    const loginDest = (targetPath && targetPath !== '/' && targetPath !== '/home' && !targetPath.startsWith('/account/'))
      ? `/account/login?returnUrl=${encodeURIComponent(targetPath)}`
      : '/account/login';
    return finish(redirectResponse(loginDest));
  }

  const doctorAccount = await db.getDoctorAccountById(d1, session.tid);
  let activeStaff = null;
  if (session.staffId) {
    activeStaff = await auth.verifyActiveStaffSession(d1, session);
  }
  if (
    !doctorAccount ||
    String(doctorAccount.status).toLowerCase() !== 'active' ||
    (session.staffId
      ? !activeStaff
      : Number(doctorAccount.tokenVersion) !== Number(session.tv))
  ) {
    const clearCookie = auth.buildClearCookie(isHttps);
    if (isApiOrAjaxRequest(request, pathname, query)) {
      const resp = sendJson({ ok: false, error: 'Session expired or revoked' }, 401);
      resp.headers.append('Set-Cookie', clearCookie);
      return finish(resp);
    }
    return finish(redirectResponse('/account/login', clearCookie));
  }
  if (activeStaff) {
    session.staffPermissions = activeStaff.permissions || {};
    doctorAccount.staffId = activeStaff.id;
    doctorAccount.staffName = activeStaff.fullName;
    doctorAccount.staffRole = activeStaff.role;
    doctorAccount.staffEmail = activeStaff.email;
    doctorAccount.staffCommissionPct = activeStaff.commissionPct;
    doctorAccount.staffPermissions = activeStaff.permissions || {};
    doctorAccount.role = activeStaff.role;
    doctorAccount.isStaff = true;
  }

  // STRICT TENANT ISOLATION KEY — derived exclusively from verified HMAC session + DB check!
  const tenantId = doctorAccount.id;
  // Binary file storage is always available: R2 when CLINIC_FILES is bound, D1 patient_file_blobs fallback otherwise
  const hasFileStorage = true;
  const fileStorageBackend = (env && env.CLINIC_FILES) ? 'r2' : 'd1';
  const actorMeta = auth.getActorMeta(doctorAccount, session);
  const sigDoctorKey = actorMeta.isStaff && actorMeta.staffId ? actorMeta.staffId : 'default';
  let hasClinicSignature = false;
  let clinicSignatureEtag = '';
  let resolvedSigKey = sigDoctorKey;
  try {
    const sigRow = await d1.prepare(
      `SELECT etag FROM clinic_signatures WHERE tenant_id = ? AND doctor_key = ? LIMIT 1`
    ).bind(tenantId, sigDoctorKey).first();
    if (sigRow && sigRow.etag) {
      hasClinicSignature = true;
      clinicSignatureEtag = String(sigRow.etag).trim();
      resolvedSigKey = sigDoctorKey;
    } else if (sigDoctorKey !== 'default') {
      const defSig = await d1.prepare(
        `SELECT etag FROM clinic_signatures WHERE tenant_id = ? AND doctor_key = 'default' LIMIT 1`
      ).bind(tenantId).first();
      if (defSig && defSig.etag) {
        hasClinicSignature = true;
        clinicSignatureEtag = String(defSig.etag).trim();
        resolvedSigKey = 'default';
      }
    }
  } catch {}
  const doctorMeta = {
    ...db.accountToDoctorMeta(doctorAccount),
    actorId: actorMeta.id,
    actorName: actorMeta.name,
    actorRole: actorMeta.role,
    isStaff: actorMeta.isStaff,
    staffId: actorMeta.staffId || '',
    staffPermissions: actorMeta.staffPermissions || {},
    hasClinicSignature,
    clinicSignatureEtag,
    clinicSignatureUrl: hasClinicSignature
      ? `/api/clinic-signature?doctorKey=${encodeURIComponent(resolvedSigKey)}&v=${encodeURIComponent(clinicSignatureEtag)}`
      : '',
    r2Enabled: hasFileStorage,
    hasFileStorage,
    fileStorageBackend
  };
  activeCurrencyCode = doctorMeta.currencyCode || store.DEFAULT_CURRENCY_CODE;

  // Enforce POST-only policy centrally for all strictly-mutating routes
  if (router.isPostOnlyRoute(pathname) && method !== 'POST') {
    return finish(methodNotAllowed('POST'));
  }

  const rc = { ...baseCtx, tenantId, doctorAccount, doctorMeta, hasFileStorage };

  // 7. Doctor Onboarding & Profile APIs
  const onboardResp = await authRoutes.handleOnboardingRoutes(rc);
  if (onboardResp) return onboardResp;

  const profileResp = await authRoutes.handleProfileRoutes(rc);
  if (profileResp) return profileResp;

  // 8. Authenticated Social Posters SVG (Branded dynamically with logged-in doctor's clinic!)
  const socialImgResp = connectRoutes.handleSocialImageRoute(rc);
  if (socialImgResp) return socialImgResp;

  // 9. Domain Route Modules
  for (const handler of ROUTE_HANDLERS) {
    const resp = await handler(rc);
    if (resp) return resp;
  }

  // 10. Static Page Fallback
  if (STATIC_PAGES[pathname]) {
    return finish(sendStaticPage(STATIC_PAGES[pathname], activeKey, doctorMeta));
  }

  // HTTP 404 Handling
  if (pathname.startsWith('/api/')) {
    return finish(sendJson({ error: 'Not found', path: parsedUrl.pathname }, 404));
  }
  return finish(sendHtml(shell.renderNotFoundHtml(parsedUrl.pathname, doctorMeta), 404, activeKey, doctorMeta));
}

export default {
  async fetch(request, env, ctx) {
    const parsedUrl = new URL(request.url);
    const host = String(parsedUrl.hostname || '').toLowerCase();
    const isLocalHost = host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '[::1]' || host === '0.0.0.0' || host.endsWith('.local');
    if (parsedUrl.protocol === 'http:' && !isLocalHost) {
      const httpsUrl = `https://${parsedUrl.host}${parsedUrl.pathname}${parsedUrl.search}`;
      return new Response(null, {
        status: 301,
        headers: {
          Location: httpsUrl,
          'Cache-Control': 'no-store'
        }
      });
    }
    const isHttps = parsedUrl.protocol === 'https:';
    try {
      return await routeRequest(request, env, ctx, parsedUrl);
    } catch (err) {
      const status = err && typeof err.status === 'number' ? err.status : 500;
      const msg = err instanceof Error ? err.message : String(err);
      console.error(JSON.stringify({ message: 'worker request failed', method: request.method, path: parsedUrl.pathname, status, error: msg }));
      if (parsedUrl.pathname.startsWith('/api/')) {
        return sec.applySecurityHeaders(sendJson({ ok: false, error: status === 413 ? 'Payload too large' : 'Internal server error' }, status), isHttps);
      }
      return sec.applySecurityHeaders(sendPlain(status === 413 ? 'Payload too large' : 'Internal server error', status), isHttps);
    }
  }
};
