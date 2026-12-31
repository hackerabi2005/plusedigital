(function () {

      function esc(s) {
        return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
          return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
        });
      }

      function getDialCode() {
        var m = document.querySelector('meta[name="clinic-dial-code"]');
        var v = m && m.getAttribute('content') ? String(m.getAttribute('content')).replace(/\D/g, '') : '';
        return v || '91';
      }

      var msgInput = document.getElementById('pcMessageInput');
      var previewEl = document.getElementById('pcMessagePreview');
      var counterEl = document.getElementById('pcCharCounter');
      var recCountEl = document.getElementById('pcRecipientCount');
      var credEstEl = document.getElementById('pcCreditEstimate');
      var costEstEl = document.getElementById('pcCostEstimate');
      var skippedNoticeEl = document.getElementById('pcSkippedNotice');
      var badgeEl = document.getElementById('pcAudienceBadge');
      var langSelect = document.getElementById('pcLanguageSelect');
      var presetChipsEl = document.getElementById('pcPresetChips');

      var currentCount = 0;
      var allPatients = [];
      var matchingPatients = [];
      var groupsList = [];
      var conditionsMaster = [];
      var patientConditionsMap = {};
      var allAppointments = [];
      var audienceReqSeq = 0;
      var initialHydrated = false;

      var BUILTIN_PRESETS = [
        {
          id: 'recall-en',
          lang: 'en',
          title: '6-Month Checkup Recall',
          text: 'Hello {Patient Name}, it is time for your 6-month dental checkup at {Clinic Name}.'
        },
        {
          id: 'appt-en',
          lang: 'en',
          title: 'Appointment Reminder',
          text: 'Dear {Patient Name}, your dental visit at {Clinic Name} is confirmed. Reply to reschedule.'
        },
        {
          id: 'camp-en',
          lang: 'en',
          title: 'Preventive Scaling Notice',
          text: 'Dear {Patient Name}, preventive oral screening slots are open at {Clinic Name} this week.'
        },
        {
          id: 'care-en',
          lang: 'en',
          title: 'Post-Op Care Follow-Up',
          text: 'Hello {Patient Name}, please contact {Clinic Name} if you experience any discomfort after your dental procedure.'
        }
      ];
      var activePresets = BUILTIN_PRESETS.slice();

      function fmtMoney(v) {
        if (window.dentagramCurrency && typeof window.dentagramCurrency.formatMoney === 'function') {
          return window.dentagramCurrency.formatMoney(v);
        }
        if (window.uiFormatINR) return window.uiFormatINR(v);
        var sym = (document.documentElement && document.documentElement.dataset && document.documentElement.dataset.currencySymbol) || '\u20B9';
        return sym + Number(v || 0).toLocaleString('en-IN');
      }

      function getExamplePatientName() {
        if (matchingPatients.length && matchingPatients[0] && matchingPatients[0].fullName) {
          return matchingPatients[0].fullName;
        }
        if (allPatients.length && allPatients[0] && allPatients[0].fullName) {
          return allPatients[0].fullName;
        }
        return 'Ravi Kumar';
      }

      function getClinicLabel() {
        var doc = window.__DENTAGRAM_DOCTOR__ || {};
        return doc.clinicName || 'Dentagram Dental Clinic';
      }

      function populateClinicLocations() {
        var locSel = document.getElementById('pcLocationSelect');
        if (!locSel) return;
        var doc = window.__DENTAGRAM_DOCTOR__ || {};
        var locs = Array.isArray(doc.locations) ? doc.locations : [];
        locSel.innerHTML = '<option value="all">All Clinic Branches</option>';
        locs.forEach(function (l) {
          var o = document.createElement('option');
          o.value = String(l.id);
          o.textContent = l.name;
          locSel.appendChild(o);
        });
      }
      populateClinicLocations();

      var todayRemindersOnly = false;

      function applyLanguageStyling(lang) {
        var code = String(lang || 'en').toLowerCase();
        msgInput.setAttribute('lang', code);
        previewEl.setAttribute('lang', code);
      }

      function getIndiaLangTemplates(lang) {
        var code = String(lang || 'en').toLowerCase();
        var data = window.DentagramIndiaData;
        if (code !== 'en' && data && typeof data.getPostOpGuide === 'function') {
          var langInfo = (data.LANGUAGES && data.LANGUAGES[code]) || { label: code.toUpperCase(), nativeLabel: code.toUpperCase() };
          var lbl = langInfo.nativeLabel || langInfo.label || code.toUpperCase();
          var scaling = data.getPostOpGuide('scaling', code);
          var rct = data.getPostOpGuide('rct', code);
          var ext = data.getPostOpGuide('extraction', code);
          var dosSample = (typeof data.formatDosageTranslation === 'function')
            ? data.formatDosageTranslation({ lang: code, dosage: '1-0-1', food: 'After Food', durationDays: 5 })
            : '';
          var out = [];
          if (scaling && scaling.title && Array.isArray(scaling.items) && scaling.items.length) {
            out.push({ id: 'scaling-' + code, lang: code, title: 'Scaling Care (' + lbl + ')', text: '{Patient Name} — ' + scaling.title + ' ({Clinic Name}): ' + scaling.items.join(' ') });
          }
          if (rct && rct.title && Array.isArray(rct.items) && rct.items.length) {
            out.push({ id: 'rct-' + code, lang: code, title: 'RCT Care (' + lbl + ')', text: '{Patient Name} — ' + rct.title + ' ({Clinic Name}): ' + rct.items.join(' ') });
          }
          if (ext && ext.title && Array.isArray(ext.items) && ext.items.length) {
            out.push({ id: 'ext-' + code, lang: code, title: 'Extraction Care (' + lbl + ')', text: '{Patient Name} — ' + ext.title + ' ({Clinic Name}): ' + ext.items.join(' ') });
          }
          if (dosSample) {
            out.push({ id: 'rx-' + code, lang: code, title: 'Dosage Guide (' + lbl + ')', text: '{Patient Name} ({Clinic Name}): ' + dosSample });
          }
          return out;
        }
        return [];
      }

      function renderPresetChips(lang) {
        var code = String(lang || 'en').toLowerCase();
        var filtered = code === 'en'
          ? activePresets.filter(function (pr) { return !pr.lang || pr.lang === 'en'; })
          : getIndiaLangTemplates(code);
        if (!filtered.length) filtered = BUILTIN_PRESETS;
        presetChipsEl.innerHTML = filtered.map(function (pr) {
          return '<button type="button" class="pc-chip-btn js-pc-preset" data-preset-id="' + esc(pr.id) + '" data-template-text="' + esc(pr.text) + '">' + esc(pr.title) + '</button>';
        }).join('');
      }

      function isKnownPresetText(txt) {
        var norm = String(txt || '').trim();
        if (!norm) return true;
        return activePresets.some(function (pr) { return pr.text.trim() === norm; }) ||
               BUILTIN_PRESETS.some(function (pr) { return pr.text.trim() === norm; });
      }

      function updatePreview() {
        var raw = msgInput.value || '';
        var rendered = raw
          .replace(/\{Patient Name\}|%patientname%/gi, getExamplePatientName())
          .replace(/\{Clinic Name\}/gi, getClinicLabel());
        previewEl.textContent = rendered || '(Preview appears here as you type)';
        var len = rendered.length;
        var isUnicode = langSelect.value === 'unicode' || /[^\u0000-\u007F]/.test(rendered);
        var singleMax = isUnicode ? 70 : 160;
        var concatUnit = isUnicode ? 67 : 153;
        var segments = len === 0 ? 0 : (len <= singleMax ? 1 : Math.ceil(len / concatUnit));
        var maxChars = segments <= 1 ? singleMax : (segments * concatUnit);
        counterEl.textContent = len + ' / ' + maxChars + ' chars (' + segments + ' SMS' + (isUnicode ? ', Unicode' : '') + ')';
        var credits = currentCount * segments;
        credEstEl.textContent = String(credits);
        costEstEl.textContent = fmtMoney(Math.ceil(credits * 0.5));
        var waBtn = document.getElementById('pcWhatsAppWebBtn');
        var selectedPt = window.__pcSelectedRecallPatient || (matchingPatients.length ? matchingPatients[0] : null);
        if (waBtn) {
          var rawMob = selectedPt ? String(selectedPt.mobile || selectedPt.phone || '').replace(/\D/g, '') : '';
          var dial = getDialCode();
          var waPhone = rawMob.length === 10 ? (dial + rawMob) : rawMob;
          var ptMsg = (rendered || raw).replace(/\{Patient Name\}|%patientname%/gi, selectedPt ? (selectedPt.fullName || 'Patient') : 'Patient');
          waBtn.href = waPhone ? ('https://wa.me/' + encodeURIComponent(waPhone) + '?text=' + encodeURIComponent(ptMsg)) : '#';
          waBtn.classList.toggle('disabled', !waPhone);
          waBtn.setAttribute('aria-disabled', waPhone ? 'false' : 'true');
          waBtn.title = selectedPt && waPhone
            ? ('Open WhatsApp Web recall for ' + (selectedPt.fullName || 'patient'))
            : 'Select a patient with a mobile number first';
          waBtn.textContent = selectedPt ? ('WhatsApp ' + (selectedPt.fullName || 'Patient')) : 'Send via WhatsApp Web';
          if (!waBtn.dataset.waGuardBound) {
            waBtn.dataset.waGuardBound = '1';
            waBtn.addEventListener('click', function (ev) {
              if (waBtn.getAttribute('aria-disabled') === 'true') {
                ev.preventDefault();
                if (window.uiNotify) window.uiNotify('Select a patient with a valid mobile number first.', 'error');
              }
            });
          }
        }
        renderRecallQueue(raw);
      }

      function renderRecallQueue(rawTpl) {
        var qEl = document.getElementById('pcRecallQueue');
        var queueRows = matchingPatients;
        if (todayRemindersOnly) {
          var sixMonthsAgo = Date.now() - 180 * 86400000;
          queueRows = matchingPatients.filter(function (pt) {
            if (pt.dueRecall || pt.followupDue || pt.recallDue) return true;
            var lastMs = parseDateMs(pt.lastVisitDate || pt.lastScalingDate || pt.addedDate);
            return Boolean(lastMs && lastMs <= sixMonthsAgo);
          });
        }
        var sumEl = document.getElementById('pcQueueSummary');
        if (!qEl) return;
        var skippedText = (skippedNoticeEl && skippedNoticeEl.textContent) ? skippedNoticeEl.textContent : '';
        if (sumEl) {
          sumEl.textContent = queueRows.length + (todayRemindersOnly ? ' due / 6m+ recall' : ' ready') + (skippedText ? (' · ' + skippedText) : '');
        }
        if (!queueRows.length) {
          qEl.innerHTML = '<div class="small text-muted py-2">No matching patients' + (todayRemindersOnly ? ' due for today\'s reminder or 6-month scaling recall.' : ' with a valid phone number.') + (skippedText ? (' (' + esc(skippedText) + ')') : '') + '</div>';
          return;
        }
        var curId = window.__pcSelectedRecallPatient ? String(window.__pcSelectedRecallPatient.id) : String(queueRows[0].id);
        var dial = getDialCode();
        qEl.innerHTML = queueRows.slice(0, 50).map(function (pt) {
          var rawMob = String(pt.mobile || pt.phone || '').replace(/\D/g, '');
          var waPhone = rawMob.length === 10 ? (dial + rawMob) : rawMob;
          var msgText = String(rawTpl || msgInput.value || '')
            .replace(/\{Patient Name\}|%patientname%/gi, pt.fullName || 'Patient')
            .replace(/\{Clinic Name\}/gi, getClinicLabel());
          var isSel = String(pt.id) === curId;
          return '<div class="d-flex flex-wrap align-items-center justify-content-between p-2 rounded border ' + (isSel ? 'border-primary bg-light' : '') + ' ui-gap-2">' +
            '<label class="d-flex align-items-center mb-0 small ui-gap-2 ui-cursor-pointer">' +
              '<input type="radio" name="pcRecallPick" class="js-pc-recall-pick" value="' + esc(pt.id) + '"' + (isSel ? ' checked' : '') + '>' +
              '<span><strong>' + esc(pt.fullName || 'Patient') + '</strong> <span class="text-muted tabular-nums">' + esc(pt.mobile || pt.phone || '') + '</span></span>' +
            '</label>' +
            '<a href="https://wa.me/' + encodeURIComponent(waPhone) + '?text=' + encodeURIComponent(msgText) + '" target="_blank" rel="noopener noreferrer" class="btn btn-xs btn-outline-success"><i class="fab fa-whatsapp mr-1" aria-hidden="true"></i>Open</a>' +
          '</div>';
        }).join('');
        qEl.querySelectorAll('.js-pc-recall-pick').forEach(function (radio) {
          radio.addEventListener('change', function () {
            var found = matchingPatients.find(function (p) { return String(p.id) === String(radio.value); });
            if (found) {
              window.__pcSelectedRecallPatient = found;
              updatePreview();
            }
          });
        });
      }

      function insertToken(token) {
        var start = msgInput.selectionStart || msgInput.value.length;
        var end = msgInput.selectionEnd || msgInput.value.length;
        msgInput.value = msgInput.value.slice(0, start) + token + msgInput.value.slice(end);
        msgInput.focus();
        updatePreview();
      }

      document.getElementById('pcInsertNameChip').addEventListener('click', function () { insertToken('{Patient Name}'); });
      document.getElementById('pcInsertClinicChip').addEventListener('click', function () { insertToken('{Clinic Name}'); });
      msgInput.addEventListener('input', updatePreview);

      presetChipsEl.addEventListener('click', function (e) {
        var btn = e.target.closest('.js-pc-preset');
        if (!btn) return;
        msgInput.value = btn.getAttribute('data-template-text') || '';
        updatePreview();
        msgInput.focus();
      });

      var todayQueueBtn = document.getElementById('pcQueueTodayRemindersBtn');
      if (todayQueueBtn) {
        todayQueueBtn.addEventListener('click', function () {
          todayRemindersOnly = !todayRemindersOnly;
          todayQueueBtn.setAttribute('aria-pressed', todayRemindersOnly ? 'true' : 'false');
          todayQueueBtn.classList.toggle('btn-primary', todayRemindersOnly);
          todayQueueBtn.classList.toggle('btn-outline-primary', !todayRemindersOnly);
          renderRecallQueue(msgInput.value || '');
        });
      }

      langSelect.addEventListener('change', function () {
        var lang = String(langSelect.value || 'en').toLowerCase();
        var applyLangChange = function () {
          applyLanguageStyling(lang);
          renderPresetChips(lang);
          if (isKnownPresetText(msgInput.value) || lang !== 'en') {
            var langList = lang === 'en' ? activePresets.filter(function (pr) { return !pr.lang || pr.lang === 'en'; }) : getIndiaLangTemplates(lang);
            var first = (langList && langList[0]) || BUILTIN_PRESETS[0];
            if (first) msgInput.value = first.text;
          }
          updatePreview();
        };
        if (lang !== 'en' && !window.DentagramIndiaData && typeof window.uiEnsureRxData === 'function') {
          window.uiEnsureRxData().then(applyLangChange).catch(applyLangChange);
        } else {
          applyLangChange();
        }
      });

      function parseDateMs(str) {
        var raw = String(str || '').trim();
        if (!raw) return 0;
        var iso = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
        if (iso) return new Date(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3])).getTime();
        var dmy = raw.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
        if (dmy) return new Date(Number(dmy[3]), Number(dmy[2]) - 1, Number(dmy[1])).getTime();
        var ts = Date.parse(raw);
        return Number.isFinite(ts) ? ts : 0;
      }

      function computeAgeYears(p) {
        if (!p) return null;
        if (p.age !== undefined && p.age !== null && String(p.age).trim() !== '' && Number.isFinite(Number(p.age))) {
          return Math.max(0, Math.floor(Number(p.age)));
        }
        var rawDob = String(p.dob || '').trim();
        if (!rawDob) return null;
        var birth = null;
        var iso = rawDob.match(/^(\d{4})-(\d{2})-(\d{2})$/);
        var dmy = rawDob.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
        if (iso) birth = new Date(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]));
        else if (dmy) birth = new Date(Number(dmy[3]), Number(dmy[2]) - 1, Number(dmy[1]));
        if (!birth || isNaN(birth.getTime()) || birth.getFullYear() < 1900) return null;
        var now = new Date();
        var years = now.getFullYear() - birth.getFullYear();
        var m = now.getMonth() - birth.getMonth();
        if (m < 0 || (m === 0 && now.getDate() < birth.getDate())) years -= 1;
        return Math.max(0, years);
      }

      function getFilterState() {
        var male = document.getElementById('pcGenderMale').checked;
        var female = document.getElementById('pcGenderFemale').checked;
        var gender = male && female ? 'all' : (male ? '1' : (female ? '2' : 'none'));
        var dateRadio = document.querySelector('input[name="pcDateRange"]:checked');
        var dateWindow = dateRadio ? dateRadio.value : 'all';
        var rawMin = document.getElementById('pcAgeMin').value;
        var rawMax = document.getElementById('pcAgeMax').value;
        var ageMin = rawMin === '' ? 0 : Math.max(0, Math.min(120, Number(rawMin) || 0));
        var ageMax = rawMax === '' ? 120 : Math.max(0, Math.min(120, Number(rawMax) || 120));
        return {
          dateWindow: dateWindow,
          gender: gender,
          ageMin: ageMin,
          ageMax: ageMax,
          patientGroup: document.getElementById('pcGroupSelect').value || 'all',
          medicalCondition: document.getElementById('pcConditionSelect').value || 'all',
          locationId: document.getElementById('pcLocationSelect').value || 'all',
          lang: 'en'
        };
      }

      function buildPatientFlags(p) {
        var flags = 0;
        if (p.active !== false) flags |= 1;
        if (String(p.gender) === '1') flags |= 2;
        if (String(p.gender) === '2') flags |= 4;
        return flags;
      }

      function hasValidPhone(p) {
        var digits = String((p && (p.mobile || p.phone)) || '').replace(/\D/g, '');
        return digits.length >= 7;
      }

      function filterLocalWithWasm(f) {
        if (f.gender === 'none' || !allPatients.length) return { patients: [], skippedNoPhone: 0 };
        var facetMask = 1; // active
        if (f.gender === '1') facetMask |= 2;
        else if (f.gender === '2') facetMask |= 4;

        var candidates = (window.pulseWasm && typeof window.pulseWasm.filterRecords === 'function')
          ? window.pulseWasm.filterRecords(allPatients, {
              query: '',
              facetMask: facetMask,
              getFlags: buildPatientFlags
            }).items
          : allPatients.filter(function (p) { return (buildPatientFlags(p) & facetMask) === facetMask; });

        if (f.locationId && f.locationId !== 'all') {
          candidates = candidates.filter(function (p) { return String(p.locationId || '') === String(f.locationId); });
        }

        var cutoffDays = f.dateWindow === '1' ? 30 : (f.dateWindow === '3' ? 90 : (f.dateWindow === '12' ? 365 : 0));
        var nowMs = Date.now();
        var ageFilterActive = f.ageMin > 0 || f.ageMax < 120;

        var grpObj = f.patientGroup !== 'all'
          ? groupsList.find(function (g) { return String(g.id) === String(f.patientGroup) || g.name.toLowerCase() === String(f.patientGroup).toLowerCase(); })
          : null;
        var grpTargets = f.patientGroup !== 'all'
          ? [String(f.patientGroup).toLowerCase(), grpObj && grpObj.name.toLowerCase(), grpObj && String(grpObj.id)].filter(Boolean)
          : [];

        var condObj = f.medicalCondition !== 'all'
          ? conditionsMaster.find(function (m) { return String(m.id) === String(f.medicalCondition) || m.name.toLowerCase() === String(f.medicalCondition).toLowerCase(); })
          : null;
        var condTargets = f.medicalCondition !== 'all'
          ? [String(f.medicalCondition).toLowerCase(), condObj && condObj.name.toLowerCase(), condObj && String(condObj.id)].filter(Boolean)
          : [];

        var matched = candidates.filter(function (p) {
          if (ageFilterActive) {
            var age = computeAgeYears(p);
            if (age === null || age < f.ageMin || age > f.ageMax) return false;
          }
          if (grpTargets.length) {
            var pg = String(p.patientGroup || p.groupId || p.group || '').toLowerCase();
            if (grpTargets.indexOf(pg) === -1) return false;
          }
          if (condTargets.length) {
            var pConds = patientConditionsMap[p.id] || [];
            var hist = String(p.medicalHistory || '').toLowerCase();
            var hit = pConds.some(function (c) {
              return condTargets.indexOf(String(c.id || '').toLowerCase()) >= 0 ||
                     condTargets.indexOf(String(c.name || '').toLowerCase()) >= 0;
            }) || condTargets.some(function (t) { return hist.indexOf(t) >= 0; });
            if (!hit) return false;
          }
          if (cutoffDays > 0) {
            var latestMs = parseDateMs(p.lastVisitDate || p.addedDate);
            for (var i = 0; i < allAppointments.length; i++) {
              var a = allAppointments[i];
              if (String(a.patientId) === String(p.id) && String(a.status || '').toLowerCase() !== 'cancelled') {
                var ams = parseDateMs(a.date);
                if (ams > latestMs) latestMs = ams;
              }
            }
            if (!latestMs || (nowMs - latestMs) > cutoffDays * 86400000) return false;
          }
          return true;
        });
        var withPhone = matched.filter(hasValidPhone);
        return { patients: withPhone, skippedNoPhone: matched.length - withPhone.length };
      }

      function applyAudienceSummary(list, skippedNoPhone) {
        var rawList = Array.isArray(list) ? list : [];
        matchingPatients = rawList.filter(hasValidPhone);
        currentCount = matchingPatients.length;
        var clientSkipped = rawList.length - matchingPatients.length;
        var skipped = typeof skippedNoPhone === 'number' ? Math.max(skippedNoPhone, clientSkipped) : clientSkipped;
        recCountEl.textContent = String(currentCount);
        badgeEl.textContent = currentCount + (currentCount === 1 ? ' matching recipient' : ' matching recipients');
        if (skippedNoticeEl) {
          if (skipped > 0) {
            skippedNoticeEl.textContent = skipped + ' skipped: no phone';
            skippedNoticeEl.style.display = 'inline';
          } else {
            skippedNoticeEl.textContent = '';
            skippedNoticeEl.style.display = 'none';
          }
        }
        updatePreview();
      }

      function updateAudienceCount() {
        var f = getFilterState();
        // Instant local Rust WASM filtering feedback once initial patient state is loaded
        if (initialHydrated) {
          var localRes = filterLocalWithWasm(f);
          applyAudienceSummary(localRes.patients, localRes.skippedNoPhone);
        }

        var reqId = ++audienceReqSeq;
        var qs = new URLSearchParams({
          gender: f.gender,
          locationId: f.locationId,
          dateWindow: f.dateWindow,
          ageMin: String(f.ageMin),
          ageMax: String(f.ageMax),
          patientGroup: f.patientGroup,
          medicalCondition: f.medicalCondition,
          lang: f.lang
        });

        fetch('/api/patientconnect/audience?' + qs.toString(), { credentials: 'same-origin', cache: 'no-store' })
          .then(function (r) { return r.ok ? r.json() : null; })
          .then(function (res) {
            if (!res || reqId !== audienceReqSeq) return;
            initialHydrated = true;
            if (Array.isArray(res.presets) && res.presets.length) {
              // Merge server presets for current language without losing the other language
              var other = activePresets.filter(function (pr) { return pr.lang !== f.lang; });
              activePresets = other.concat(res.presets);
              renderPresetChips(f.lang);
            }
            applyAudienceSummary(res.patients || [], typeof res.skippedNoPhone === 'number' ? res.skippedNoPhone : undefined);
          })
          .catch(function (err) {
            if (window.uiNotify) window.uiNotify((err && err.message) || 'Could not update audience count.', 'error');
          });
      }

      ['pcDateAll', 'pcDate1m', 'pcDate3m', 'pcDate12m', 'pcGenderMale', 'pcGenderFemale', 'pcAgeMin', 'pcAgeMax', 'pcGroupSelect', 'pcConditionSelect', 'pcLocationSelect'].forEach(function (id) {
        var el = document.getElementById(id);
        if (!el) return;
        el.addEventListener('change', updateAudienceCount);
        if (el.type === 'number') el.addEventListener('input', updateAudienceCount);
      });

      document.getElementById('pcResetFilters').addEventListener('click', function () {
        document.getElementById('pcDateAll').checked = true;
        document.getElementById('pcGenderMale').checked = true;
        document.getElementById('pcGenderFemale').checked = true;
        document.getElementById('pcAgeMin').value = '0';
        document.getElementById('pcAgeMax').value = '120';
        document.getElementById('pcGroupSelect').value = 'all';
        document.getElementById('pcConditionSelect').value = 'all';
        document.getElementById('pcLocationSelect').value = 'all';
        updateAudienceCount();
      });

      function loadSmsHistory() {
        var wrap = document.getElementById('pcSmsHistoryWrap');
        fetch('/patientconnect/smshistorydetail?patientid=all', { credentials: 'same-origin' })
          .then(function (r) { return r.text(); })
          .then(function (html) {
            if (window.uiSwapHtml) window.uiSwapHtml(wrap, html);
            else { wrap.innerHTML = html; if (window.htmx) window.htmx.process(wrap); }
            wrap.querySelectorAll('.table-responsive').forEach(function (t) {
              t.setAttribute('tabindex', '0');
              if (!t.getAttribute('aria-label')) t.setAttribute('aria-label', 'SMS history table');
            });
          })
          .catch(function () {
            wrap.innerHTML = '<div class="ui-error-banner">Could not load SMS history.</div>';
          });
      }

      function renderWallet(transactions) {
        var list = Array.isArray(transactions) ? transactions : [];
        var txCountEl = document.getElementById('pcTxCount');
        var emptyEl = document.getElementById('pcTxEmpty');
        var wrapEl = document.getElementById('pcTxTableWrap');
        var tbody = document.getElementById('pcTxBody');
        if (txCountEl) txCountEl.textContent = list.length + (list.length === 1 ? ' entry' : ' entries');
        if (!emptyEl || !wrapEl || !tbody) return;
        if (!list.length) {
          emptyEl.style.display = 'flex';
          wrapEl.style.display = 'none';
          tbody.innerHTML = '';
          return;
        }
        emptyEl.style.display = 'none';
        wrapEl.style.display = 'block';
        tbody.innerHTML = list.map(function (tx) {
          return '<tr>' +
            '<td data-label="Date" class="tabular-nums">' + esc(tx.date) + '</td>' +
            '<td data-label="Product">' + esc(tx.product) + '</td>' +
            '<td data-label="Type">' + esc(tx.type || 'Credit') + '</td>' +
            '<td data-label="Amount" class="tabular-nums"><strong>' + esc(fmtMoney(tx.amount || 0)) + '</strong></td>' +
            '<td data-label="Status"><span class="ui-status ui-status-confirmed">' + esc(tx.status || 'Completed') + '</span></td>' +
            '</tr>';
        }).join('');
      }

      function hydrateInitialData() {
        fetch('/api/patientconnect/audience?gender=all&locationId=all&dateWindow=all&ageMin=0&ageMax=120&patientGroup=all&medicalCondition=all&lang=en', { credentials: 'same-origin', cache: 'no-store' })
          .then(function (r) {
            if (!r.ok) throw new Error('Could not load patients (HTTP ' + r.status + ').');
            return r.json();
          })
          .then(function (res) {
            if (!res) return;
            allPatients = Array.isArray(res.patients) ? res.patients : [];
            var grpSeen = {};
            groupsList = [];
            var condSeen = {};
            conditionsMaster = [];
            patientConditionsMap = {};
            allPatients.forEach(function (pt) {
              var g = String(pt.patientGroup || '').trim();
              if (g && !grpSeen[g.toLowerCase()]) {
                grpSeen[g.toLowerCase()] = true;
                groupsList.push({ id: g, name: g });
              }
              var cs = Array.isArray(pt.conditions) ? pt.conditions : [];
              patientConditionsMap[pt.id] = cs.map(function (cname) { return { id: cname, name: cname }; });
              cs.forEach(function (cname) {
                var cleanC = String(cname || '').trim();
                if (cleanC && !condSeen[cleanC.toLowerCase()]) {
                  condSeen[cleanC.toLowerCase()] = true;
                  conditionsMaster.push({ id: cleanC, name: cleanC });
                }
              });
            });
            if (Array.isArray(res.presets) && res.presets.length) {
              activePresets = res.presets;
              renderPresetChips('en');
            }
            renderWallet([]);
            var grpSel = document.getElementById('pcGroupSelect');
            if (grpSel) {
              grpSel.innerHTML = '<option value="all">All Groups</option>';
              groupsList.forEach(function (g) {
                var o = document.createElement('option');
                o.value = String(g.id);
                o.textContent = g.name;
                grpSel.appendChild(o);
              });
            }
            var condSel = document.getElementById('pcConditionSelect');
            if (condSel) {
              condSel.innerHTML = '<option value="all">All Conditions</option>';
              conditionsMaster.forEach(function (m) {
                var o = document.createElement('option');
                o.value = String(m.id);
                o.textContent = m.name;
                condSel.appendChild(o);
              });
            }
            initialHydrated = true;
            applyAudienceSummary(allPatients, typeof res.skippedNoPhone === 'number' ? res.skippedNoPhone : undefined);
          })
          .catch(function (err) {
            if (window.uiNotify) window.uiNotify((err && err.message) || 'Could not load Patient Connect data.', 'error');
          });
      }

      document.getElementById('pcSmsForm').addEventListener('submit', function (e) {
        e.preventDefault();
        var btn = document.getElementById('pcSendNowBtn');
        if (btn && btn.disabled) {
          if (window.uiNotify) window.uiNotify('SMS & WhatsApp campaign dispatch is coming soon.', 'info');
          return;
        }
        var message = (msgInput.value || '').trim();
        if (!message) return;
        if (currentCount === 0) {
          if (window.uiNotify) window.uiNotify('No matching patients yet — register patients or adjust filters.');
          return;
        }
        var f = getFilterState();
        var channelEl = document.getElementById('pcChannelSelect');
        var channel = (channelEl && channelEl.value) || 'SMS';
        if (btn) btn.disabled = true;
        fetch('/patientconnect/sendbulkpatientmessage', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
          credentials: 'same-origin',
          cache: 'no-store',
          body: JSON.stringify({
            Message: message,
            PatientCount: currentCount,
            recipientIds: matchingPatients.map(function (p) { return p.id; }),
            channel: channel,
            lang: f.lang,
            gender: f.gender,
            locationId: f.locationId,
            dateWindow: f.dateWindow,
            ageMin: f.ageMin,
            ageMax: f.ageMax,
            patientGroup: f.patientGroup,
            medicalCondition: f.medicalCondition
          })
        })
          .then(function (r) {
            return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, data: d }; });
          })
          .then(function (wrap) {
            if (!wrap.ok || (wrap.data && wrap.data.ok === false)) {
              throw new Error((wrap.data && wrap.data.error) || 'Could not log campaign.');
            }
            var res = wrap.data;
            loadSmsHistory();
            var sent = (res && res.sent !== undefined) ? res.sent : currentCount;
            if (window.uiNotify) window.uiNotify(channel + ' campaign logged for ' + sent + ' recipients (live gateway coming soon)', 'success');
            if (window.dentagramSync) window.dentagramSync.notify('communications');
          })
          .catch(function (err) {
            var msg = window.uiFormatFriendlyError
              ? window.uiFormatFriendlyError(err, 'Could not log campaign.')
              : ((err && err.message) || 'Could not log campaign.');
            if (window.uiNotify) window.uiNotify(msg, 'error');
          })
          .finally(function () { if (btn) btn.disabled = false; });
      });

      document.addEventListener('dentagram:refresh', function (ev) {
        if (ev && ev.detail && ev.detail.source === 'poll') return;
        hydrateInitialData();
        loadSmsHistory();
      });

      document.getElementById('pcRefreshHistoryBtn').addEventListener('click', loadSmsHistory);
      document.addEventListener('keydown', function (ev) {
        if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
        try {
          var pref = window.localStorage.getItem('dentagram_single_key_shortcuts');
          if (pref === 'false' || pref === '0') return;
        } catch (err) { console.warn('Shortcut pref read failed:', err); }
        var t = ev.target;
        if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
        if (document.querySelector('.ui-drawer.is-open, .ui-modal-backdrop.is-open')) return;
        var k = String(ev.key || '').toLowerCase();
        var items = Array.from(document.querySelectorAll('#pcPatientCheckList > div'));
        if ((k === 'j' || k === 'k') && items.length) {
          ev.preventDefault();
          var activeIdx = items.findIndex(function (el) { return el.classList.contains('border-primary'); });
          var nextIdx = k === 'j' ? Math.min(items.length - 1, activeIdx + 1) : Math.max(0, activeIdx <= 0 ? 0 : activeIdx - 1);
          var cb = items[nextIdx].querySelector('input[type="checkbox"]');
          if (cb) { cb.focus(); items[nextIdx].scrollIntoView({ block: 'nearest' }); }
        }
      });

      applyLanguageStyling('en');
      renderPresetChips('en');
      if (typeof window.uiEnsureRxData === 'function') {
        window.uiEnsureRxData().then(function () {
          var curLang = String((langSelect && langSelect.value) || 'en').toLowerCase();
          if (curLang !== 'en') renderPresetChips(curLang);
        }).catch(function () {});
      }
      if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', hydrateInitialData);
      else hydrateInitialData();
      loadSmsHistory();
    })();
