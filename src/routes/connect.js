const store = require('../../lib/store');
const { SOCIAL_POSTERS, PATIENT_CONNECT_PRESETS, buildSocialCardsHtml, generateSocialImageSvg } = require('../../lib/views');
const sec = require('../security');
const messaging = require('../messaging');
const db = require('../db');
const mut = require('../mutations');
const {
  TOKENS_CSS,
  esc,
  createViews,
  readPage,
  sendHtml,
  sendPartialHtml,
  sendJson,
  methodNotAllowed,
  parseBody,
  isJsonRequest,
  getActorMeta,
  hasPermission
} = require('./shared');

const SOCIAL_NICE_MAP = {
  'independence day': 'Happy Independence Day',
  'world environment day': 'World Environment Day',
  'ganesh chathurthi': 'Ganesh Chaturthi',
  'ganesh chaturthi': 'Ganesh Chaturthi',
  'akshay tritiya': 'Akshay Tritiya',
  'eid mubarak': 'Eid Mubarak',
  'janmashtami': 'Happy Janmashtami',
  'uttarayan': 'Happy Uttarayan',
  'world health day': 'World Health Day',
  'diwali': 'Happy Diwali',
  'happy new year': 'Happy New Year',
  'republic day': 'Happy Republic Day'
};

function handleSocialImageRoute({ parsedUrl, doctorMeta, pathname, query, finish }) {
  if (
    !pathname.startsWith('/social/image') &&
    !pathname.includes('/content/images/social/') &&
    !pathname.includes('/uploads/imagecategories/')
  ) return null;

  let rawDecoded = parsedUrl.pathname;
  try { rawDecoded = decodeURIComponent(parsedUrl.pathname); } catch {}
  const parts = rawDecoded.split('/').filter(Boolean);
  const catIdx = parts.findIndex((seg) => seg.toLowerCase() === 'imagecategories');
  const derivedCat = catIdx >= 0 && parts[catIdx + 1] ? parts[catIdx + 1] : '';
  const rawFile = parts[parts.length - 1] || '';
  const stem = rawFile.replace(/\.(png|jpe?g|gif|svg)$/i, '').trim();
  const isUglyStem = !stem || /^\d+$/.test(stem) || /^(janma|uttaryan|health day|eid mubark|diwali-\d+|happy new year \d+)$/i.test(stem);
  const derivedTitle = isUglyStem
    ? (SOCIAL_NICE_MAP[derivedCat.toLowerCase()] || derivedCat || stem)
    : (SOCIAL_NICE_MAP[stem.toLowerCase()] || stem);
  const svg = generateSocialImageSvg(
    query.title || derivedTitle || derivedCat,
    query.category || derivedCat || 'Dental Care',
    query.kind || '',
    TOKENS_CSS,
    doctorMeta
  );
  return finish(new Response(svg, {
    status: 200,
    headers: {
      'Content-Type': 'image/svg+xml; charset=utf-8',
      'Cache-Control': 'private, no-store, no-cache, must-revalidate',
      'Vary': 'Cookie'
    }
  }), { isHtml: false });
}

async function handleConnectRoutes({ request, env, d1, tenantId, doctorAccount, doctorMeta, hasFileStorage, pathname, query, method, activeKey, finish }) {
  if (pathname === '/patientconnect' || pathname === '/patientconnect/index') {
    const pRows = await d1.prepare(`SELECT mobile FROM patients WHERE tenant_id = ? AND active = 1`).bind(tenantId).all();
    const activePts = (pRows.results || []).filter((r) => store.normalizePhone(r.mobile || '').length >= 7).length;
    const html = readPage('patientconnect.html')
      .replace('id="pcAudienceBadge">0 matching recipients<', `id="pcAudienceBadge">${activePts} matching recipient${activePts === 1 ? '' : 's'}<`)
      .replace('id="pcRecipientCount">&mdash;<', `id="pcRecipientCount">${activePts}<`)
      .replace('id="pcCreditEstimate">&mdash;<', `id="pcCreditEstimate">${activePts}<`)
      .replace('id="pcCostEstimate">&mdash;<', `id="pcCostEstimate">${esc(store.formatMoney(Math.ceil(activePts * 0.5), doctorMeta.currencyCode))}<`);
    return finish(sendHtml(html, 200, activeKey, doctorMeta));
  }

  if (pathname === '/videos' || pathname === '/home/videos') {
    const cntRow = await d1.prepare(`SELECT COUNT(*) AS cnt FROM videos WHERE tenant_id = ?`).bind(tenantId).first();
    const vidCount = Number(cntRow ? cntRow.cnt : 0);
    const html = readPage('videos.html')
      .replace('id="videoCountBadge" class="badge ui-badge ui-badge-teal tabular-nums text-nowrap">0 topics<', `id="videoCountBadge" class="badge ui-badge ui-badge-teal tabular-nums text-nowrap">${vidCount} ${vidCount === 1 ? 'topic' : 'topics'}<`);
    return finish(sendHtml(html, 200, activeKey, doctorMeta));
  }

  if (pathname === '/api/videos') {
    const q = String(query.q || query.category || '').trim().toLowerCase();
    const rows = q
      ? await d1.prepare(
          `SELECT * FROM videos WHERE tenant_id = ? AND (lower(title) LIKE ? OR lower(category) LIKE ? OR lower(summary) LIKE ?) ORDER BY rowid ASC`
        ).bind(tenantId, `%${q}%`, `%${q}%`, `%${q}%`).all()
      : await d1.prepare(`SELECT * FROM videos WHERE tenant_id = ? ORDER BY rowid ASC`).bind(tenantId).all();
    const list = (rows.results || []).map(db.rowToVideo);
    return finish(sendJson({ ok: true, count: list.length, videos: list }));
  }

  if (pathname === '/api/patientconnect/audience' || pathname === '/patientconnect/templates') {
    const lang = String(query.lang || 'all').trim().toLowerCase();
    const rawPresets = lang === 'en' || lang === 'ta'
      ? PATIENT_CONNECT_PRESETS.filter((p) => p.lang === lang)
      : PATIENT_CONNECT_PRESETS;
    const presets = rawPresets.map((pr) => ({
      ...pr,
      text: pr.text.replace(/\{Clinic Name\}/g, doctorMeta.clinicName)
    }));
    if (pathname === '/patientconnect/templates' && !isJsonRequest(request, query)) {
      const chips = presets.map((pr) => {
        const langClass = pr.lang === 'ta' ? 'ui-preset-chip-ta' : 'ui-preset-chip-en';
        return `<button type="button" class="btn btn-sm btn-outline-secondary ui-preset-chip ${langClass}" data-preset-id="${esc(pr.id)}" data-preset-lang="${esc(pr.lang)}" lang="${esc(pr.lang)}" data-template-text="${esc(pr.text)}">${esc(pr.title)}</button>`;
      }).join('');
      return finish(sendPartialHtml(`<div class="d-flex flex-wrap ui-gap-2">${chips}</div>`));
    }
    const dateRaw = String(query.dateWindow ?? query.dateRange ?? query.pcDateRange ?? 'all').trim().toLowerCase();
    const needAppointments = !['', 'all', 'n/a'].includes(dateRaw);
    const state = await db.loadAudienceState(d1, tenantId, { needAppointments, needConditions: true, doctorMeta });
    const views = createViews(state, TOKENS_CSS, env);
    const filtered = views.filterAudiencePatients(query);
    return finish(sendJson({
      ok: true,
      dialCode: doctorMeta.dialCode,
      r2Enabled: hasFileStorage,
      count: filtered.patients.length,
      skippedNoPhone: Number(filtered.skippedNoPhone || 0),
      messaging: messaging.getMessagingCapabilities(env),
      patients: filtered.patients.map((p) => ({
        id: p.id,
        fileNumber: p.fileNumber,
        fullName: p.fullName,
        mobile: p.mobile,
        gender: p.gender,
        age: views.computePatientAgeYears(p),
        locationId: p.locationId,
        locationName: p.locationName,
        patientGroup: p.patientGroup || 'General',
        addedDate: p.addedDate,
        conditions: (state.patientConditions[p.id] || []).map((c) => c.name)
      })),
      filters: { ...filtered.filters, lang: lang || 'all' },
      presets
    }));
  }
  if (pathname === '/patientconnect/getbulkpatientcount') {
    const params = method === 'POST' ? await parseBody(request) : query;
    const dateRaw = String(params.dateWindow ?? params.dateRange ?? params.pcDateRange ?? 'all').trim().toLowerCase();
    const condRaw = String(params.medicalCondition ?? params.conditionId ?? params.condition ?? 'all').trim().toLowerCase();
    const state = await db.loadAudienceState(d1, tenantId, {
      doctorMeta,
      needAppointments: !['', 'all', 'n/a'].includes(dateRaw),
      needConditions: !['', 'all', 'n/a'].includes(condRaw)
    });
    const filtered = createViews(state, TOKENS_CSS, env).filterAudiencePatients(params);
    return finish(sendJson(filtered.patients.length));
  }
  if (pathname === '/patientconnect/addcredit') {
    if (method !== 'POST') return finish(methodNotAllowed('POST'));
    const body = await parseBody(request);
    const amt = sec.safeNumber(body.amount, { min: 0, max: 1000000, fallback: 0 });
    if (amt > 0) {
      return finish(sendJson({
        ok: false,
        comingSoon: true,
        error: 'Wallet top-ups require a payment gateway webhook (coming soon).'
      }, 501));
    }
    const [metaRes, txRes] = await d1.batch([
      d1.prepare(`SELECT value_json FROM clinic_meta WHERE tenant_id = ? AND key = 'walletBalance'`).bind(tenantId),
      d1.prepare(`SELECT * FROM wallet_transactions WHERE tenant_id = ? ORDER BY rowid DESC`).bind(tenantId)
    ]);
    const walletBalance = metaRes.results[0] ? Number(db.safeJsonParse(metaRes.results[0].value_json, 0)) || 0 : 0;
    return finish(sendJson({ ok: true, comingSoon: true, walletBalance, transactions: (txRes.results || []).map(db.rowToWalletTx) }));
  }
  if (pathname === '/patientconnect/sendbulkpatientmessage') {
    if (method !== 'POST') return finish(methodNotAllowed('POST'));
    const body = await parseBody(request);
    const params = body;
    const lang = String(params.lang || 'en').trim().toLowerCase() === 'ta' ? 'ta' : 'en';
    const channel = sec.clampString(params.channel || 'SMS', 30);
    const dateRaw = String(params.dateWindow ?? params.dateRange ?? params.pcDateRange ?? 'all').trim().toLowerCase();
    const condRaw = String(params.medicalCondition ?? params.conditionId ?? params.condition ?? 'all').trim().toLowerCase();
    const state = await db.loadAudienceState(d1, tenantId, {
      doctorMeta,
      needAppointments: !['', 'all', 'n/a'].includes(dateRaw),
      needConditions: !['', 'all', 'n/a'].includes(condRaw)
    });
    const views = createViews(state, TOKENS_CSS, env);
    const rawTemplate = sec.clampString(params.Message || params.message || '', 1000);
    const preset = params.templateId ? PATIENT_CONNECT_PRESETS.find((t) => t.id === params.templateId) : null;
    const msgTemplate = (rawTemplate || (preset && preset.text) || `Clinic update from ${doctorMeta.clinicName}`).replace(/\{Clinic Name\}/g, doctorMeta.clinicName);
    const filtered = views.filterAudiencePatients(params);
    const recipients = filtered.patients;
    const deliveryStatus = messaging.getLocalDeliveryStatus(channel);
    if (recipients.length > 0) {
      const hasUnicode = /[^\x00-\x7F]/.test(msgTemplate);
      await mut.saveCommunication(d1, tenantId, {
        id: db.newId(),
        patientId: '',
        date: store.getClinicDateTimeDisplay(),
        type: channel.toLowerCase().includes('whatsapp')
          ? (hasUnicode ? 'WhatsApp SMS (Unicode)' : 'WhatsApp SMS')
          : (hasUnicode ? 'Bulk SMS (Unicode)' : 'Bulk SMS'),
        lang,
        recipient: `${recipients.length} Filtered Patient${recipients.length === 1 ? '' : 's'}`,
        recipientIds: recipients.map((p) => p.id),
        message: msgTemplate,
        status: deliveryStatus
      });
    }
    return finish(sendJson({
      ok: true,
      comingSoon: true,
      status: deliveryStatus,
      sent: recipients.length,
      audienceCount: recipients.length,
      audienceIds: recipients.map((p) => p.id),
      lang,
      channel,
      filters: filtered.filters,
      message: msgTemplate
    }));
  }
  if (pathname === '/patientconnect/smshistorydetail') {
    const rawPid = query.patientid || query.patientID || 'all';
    const isAll = !rawPid || String(rawPid).toLowerCase() === 'all';
    if (isAll) {
      const rows = await d1.prepare(`SELECT * FROM communications WHERE tenant_id = ? ORDER BY rowid DESC`).bind(tenantId).all();
      const state = db.createBlankStateSkeleton(doctorMeta);
      state.communicationsList = (rows.results || []).map(db.rowToCommunication);
      return finish(sendPartialHtml(createViews(state, TOKENS_CSS, env).buildPatientCommunicationFragment('all')));
    }
    const { state, pid } = await db.loadPatientWithTables(d1, tenantId, rawPid, { doctorMeta, tables: ['communications'] });
    return finish(sendPartialHtml(createViews(state, TOKENS_CSS, env).buildPatientCommunicationFragment(pid)));
  }
  if (pathname === '/social/showimages') {
    const filter = String(query.name || query.category || '').trim();
    if (query.format === 'json') {
      const q = filter.toLowerCase();
      const list = !q || q === 'all' ? SOCIAL_POSTERS : SOCIAL_POSTERS.filter((p) => p.category.toLowerCase().includes(q) || p.title.toLowerCase().includes(q));
      return finish(sendJson({ ok: true, posters: list }));
    }
    return finish(sendPartialHtml(buildSocialCardsHtml(filter)));
  }

  // Support tickets (strictly tenant-scoped)
  if (pathname === '/api/support/tickets' && method === 'GET') {
    const rows = await d1.prepare(`SELECT * FROM support_tickets WHERE tenant_id = ? ORDER BY rowid DESC`).bind(tenantId).all();
    const tickets = (rows.results || []).map(db.rowToSupportTicket);
    return finish(sendJson({ ok: true, count: tickets.length, tickets }));
  }
  if (pathname === '/home/submitsupport' && method === 'POST') {
    const body = await parseBody(request);
    const subject = sec.clampString(body.subject || '', 200);
    const message = sec.clampString(body.message || body.description || '', 2000);
    if (!subject) {
      return finish(sendJson({ ok: false, error: 'Support subject is required.' }, 400));
    }
    if (!message) {
      return finish(sendJson({ ok: false, error: 'Support message is required.' }, 400));
    }
    const ticket = {
      id: `SUP-${db.newId()}`,
      date: store.formatDisplayDate(store.getClinicTodayDDMMYYYY(env)),
      name: sec.clampString(body.name || doctorMeta.name, 100),
      email: sec.clampString(body.email || doctorMeta.email || '', 120),
      subject,
      message,
      status: 'Logged'
    };
    await mut.saveSupportTicket(d1, tenantId, ticket);
    return finish(sendJson({ ok: true, ticket }));
  }

  // Videos CRUD (sanitized embedUrl + tenant-scoped)
  if (pathname === '/home/getvideos') {
    const q = String(query.name || query.q || '').trim().toLowerCase();
    const rows = q
      ? await d1.prepare(`SELECT * FROM videos WHERE tenant_id = ? AND (lower(title) LIKE ? OR lower(category) LIKE ? OR lower(summary) LIKE ?) ORDER BY rowid ASC`).bind(tenantId, `%${q}%`, `%${q}%`, `%${q}%`).all()
      : await d1.prepare(`SELECT * FROM videos WHERE tenant_id = ? ORDER BY rowid ASC`).bind(tenantId).all();
    const state = db.createBlankStateSkeleton(doctorMeta);
    state.videos = (rows.results || []).map(db.rowToVideo);
    return finish(sendPartialHtml(createViews(state, TOKENS_CSS, env).buildVideosListHtml(query.name || query.q || '')));
  }
  if (pathname === '/home/videonameautocomplete') {
    const rows = await d1.prepare(`SELECT title FROM videos WHERE tenant_id = ? ORDER BY rowid ASC`).bind(tenantId).all();
    return finish(sendJson((rows.results || []).map((v) => String(v.title))));
  }
  if (pathname === '/home/videos/save' && method === 'POST') {
    const body = await parseBody(request);
    const title = sec.clampString(body.title || '', 160);
    if (!title) return finish(sendJson({ error: 'Video title is required' }, 400));
    const id = sec.clampString(body.id || '', 80);
    const rawEmbed = String(body.embedUrl || '').trim();
    const safeEmbed = sec.sanitizeEmbedUrl(rawEmbed);
    if (rawEmbed && !safeEmbed) {
      return finish(sendJson({ error: 'Only HTTPS YouTube or Vimeo embed URLs are permitted.' }, 400));
    }
    const item = {
      id: id || `vid-${db.newId()}`,
      title,
      category: sec.clampString(body.category || 'Dental Care', 80),
      summary: sec.clampString(body.summary || '', 500),
      duration: sec.clampString(body.duration || '3:00', 20),
      embedUrl: safeEmbed
    };
    const count = await mut.upsertVideo(d1, tenantId, item);
    return finish(sendJson({ ok: true, video: item, count }));
  }
  if (pathname === '/home/videos/delete' && method === 'POST') {
    const actor = getActorMeta(doctorAccount || doctorMeta);
    if (!hasPermission(actor, 'catalog_edit') && !hasPermission(actor, 'clinical_delete')) {
      return finish(sendJson({ ok: false, error: 'You do not have permission to delete clinic videos.' }, 403));
    }
    const body = await parseBody(request);
    const id = sec.clampString(body.id || '', 80);
    if (!id) return finish(sendJson({ ok: false, error: 'Video ID is required.' }, 400));
    const count = await mut.deleteVideo(d1, tenantId, id, true);
    if (request.headers.get('hx-request') === 'true' && !isJsonRequest(request, query)) {
      const rows = await d1.prepare(`SELECT * FROM videos WHERE tenant_id = ? ORDER BY rowid ASC`).bind(tenantId).all();
      const state = db.createBlankStateSkeleton(doctorMeta);
      state.videos = (rows.results || []).map(db.rowToVideo);
      return finish(sendPartialHtml(createViews(state, TOKENS_CSS, env).buildVideosListHtml('')));
    }
    return finish(sendJson({ ok: true, count }));
  }

  return null;
}

module.exports = {
  handleSocialImageRoute,
  handleConnectRoutes
};
