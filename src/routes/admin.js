const auth = require('../auth');
const sec = require('../security');
const db = require('../db');
const { sendStaticPage, sendJson, redirectResponse, parseBody } = require('./shared');

async function handleAdminRoutes({ request, env, d1, pathname, method, finish }) {
  if (pathname !== '/admin/doctors' && !pathname.startsWith('/api/admin/')) return null;

  const adminSession = await auth.getAuthenticatedAdmin(request, env, d1);
  if (!adminSession) {
    if (pathname.startsWith('/api/')) return finish(sendJson({ ok: false, error: 'Admin authentication required' }, 401));
    return finish(redirectResponse('/admin/login'));
  }

  if (pathname === '/admin/doctors') {
    return finish(sendStaticPage('admin_doctors.html', '', null), { isHtml: true, noStore: true });
  }
  if (pathname === '/api/admin/doctors' && method === 'GET') {
    const doctors = await db.listDoctorAccountsWithStats(d1);
    return finish(sendJson({ ok: true, count: doctors.length, doctors }));
  }
  if (pathname === '/api/admin/doctors' && method === 'POST') {
    const body = await parseBody(request);
    const rawLoginId = String(body.loginId || body.username || '').trim();
    if (!/^[a-zA-Z0-9._@-]{3,64}$/.test(rawLoginId)) {
      return finish(sendJson({ ok: false, error: 'Login ID must be 3–64 characters using only letters, numbers, and . _ @ - (no spaces or special characters).' }, 400));
    }
    const loginId = rawLoginId;
    const password = String(body.password || '').trim() || auth.generateStrongPassword(12);
    if (password.length < 8 || password.length > 128) {
      return finish(sendJson({ ok: false, error: 'Password must be between 8 and 128 characters.' }, 400));
    }
    const existing = await d1.prepare(`SELECT id FROM doctor_accounts WHERE login_id = ? COLLATE NOCASE LIMIT 1`).bind(loginId).first();
    if (existing) {
      return finish(sendJson({ ok: false, error: `Login ID "${loginId}" already exists. Choose a unique Login ID.` }, 409));
    }
    const passwordHash = await auth.hashPassword(password);
    const doctor = await db.createDoctorAccount(d1, {
      loginId,
      passwordHash,
      email: sec.clampString(body.email || '', 120),
      doctorName: sec.clampString(body.doctorName || '', 100),
      clinicName: sec.clampString(body.clinicName || '', 120),
      phone: sec.clampString(body.phone || '', 20)
    });
    return finish(sendJson({ ok: true, doctor, initialPassword: password }));
  }
  if (pathname === '/api/admin/doctors/reset-password' && method === 'POST') {
    const body = await parseBody(request);
    const id = sec.clampString(body.id || '', 64);
    const nextPw = String(body.password || '').trim() || auth.generateStrongPassword(12);
    if (!id || nextPw.length < 8) return finish(sendJson({ ok: false, error: 'Valid doctor ID and password (min 8 chars) required.' }, 400));
    const hash = await auth.hashPassword(nextPw);
    const updated = await db.updateDoctorPassword(d1, id, hash);
    if (!updated) return finish(sendJson({ ok: false, error: 'Doctor account not found.' }, 404));
    return finish(sendJson({ ok: true, doctor: updated, newPassword: nextPw }));
  }
  if (pathname === '/api/admin/doctors/status' && method === 'POST') {
    const body = await parseBody(request);
    const id = sec.clampString(body.id || '', 64);
    if (!id) return finish(sendJson({ ok: false, error: 'Doctor ID is required.' }, 400));
    const updated = await db.setDoctorStatus(d1, id, body.status || 'Active');
    if (!updated) return finish(sendJson({ ok: false, error: 'Doctor account not found.' }, 404));
    return finish(sendJson({ ok: true, doctor: updated }));
  }
  if (pathname === '/api/admin/doctors/delete' && method === 'POST') {
    const body = await parseBody(request);
    const id = sec.clampString(body.id || '', 64);
    if (!id) return finish(sendJson({ ok: false, error: 'Doctor ID is required.' }, 400));
    const existing = await db.getDoctorAccountById(d1, id);
    if (!existing) return finish(sendJson({ ok: false, error: 'Doctor account not found.' }, 404));
    await db.deleteDoctorAccount(d1, id, env && env.CLINIC_FILES);
    return finish(sendJson({ ok: true, deletedId: id }));
  }
  const adminDocDeleteMatch = pathname.match(/^\/api\/admin\/doctors\/([^/]+)$/);
  if (adminDocDeleteMatch && method === 'DELETE') {
    const id = sec.clampString(decodeURIComponent(adminDocDeleteMatch[1] || ''), 64);
    if (!id) return finish(sendJson({ ok: false, error: 'Doctor ID is required.' }, 400));
    const existing = await db.getDoctorAccountById(d1, id);
    if (!existing) return finish(sendJson({ ok: false, error: 'Doctor account not found.' }, 404));
    await db.deleteDoctorAccount(d1, id, env && env.CLINIC_FILES);
    return finish(sendJson({ ok: true, deletedId: id }));
  }
  return finish(sendJson({ ok: false, error: 'Admin endpoint not found' }, 404));
}

module.exports = { handleAdminRoutes };
