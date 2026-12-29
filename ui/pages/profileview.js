(function () {

      function formatSavedAtIST(iso) {
        if (!iso) return 'Saved';
        try {
          return new Intl.DateTimeFormat('en-GB', {
            timeZone: 'Asia/Kolkata',
            day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true
          }).format(new Date(iso)).replace(/\b(am|pm)\b/gi, function (m) { return m.toUpperCase(); }) + ' IST';
        } catch (e) {
          return new Date(iso).toLocaleString();
        }
      }

      function applyMetrics(p) {
        if (!p || !p.counts) return;
        document.getElementById('metricPatients').textContent = String(p.counts.patients ?? 0);
        document.getElementById('metricAppointments').textContent = String(p.counts.appointments ?? 0);
        document.getElementById('metricLabOrders').textContent = String(p.counts.labOrders ?? 0);
        document.getElementById('metricSavedAt').textContent = formatSavedAtIST(p.savedAt);
      }

      function refreshMetrics(force) {
        var req = fetch('/api/local-store' + (force ? ('?_ts=' + Date.now()) : ''), { credentials: 'same-origin', cache: 'no-store' })
          .then(function (r) {
            if (!r.ok) throw new Error('Could not load backup metrics (HTTP ' + r.status + ').');
            return r.json();
          });
        req.then(applyMetrics).catch(function (err) {
          showFeedback((err && err.message) || 'Could not load backup metrics.', true);
        });
      }

      function showFeedback(text, isError) {
        var el = document.getElementById('localDataFeedback');
        el.className = isError ? 'ui-error-banner mb-3' : 'ui-alert ui-alert-success mb-3';
        el.setAttribute('role', isError ? 'alert' : 'status');
        el.textContent = text;
        el.style.display = 'block';
        if (isError && window.uiNotify) window.uiNotify(text, 'error');
      }

      var pwModalSeq = 0;
      function promptPasswordConfirm(opts) {
        var cfg = opts || {};
        var prevFocus = document.activeElement;
        pwModalSeq += 1;
        var titleId = 'pvPwConfirmTitle_' + pwModalSeq;
        var bodyId = 'pvPwConfirmBody_' + pwModalSeq;
        var inputId = 'pvPwConfirmInput_' + pwModalSeq;
        return new Promise(function (resolve) {
          var backdrop = document.createElement('div');
          backdrop.className = 'ui-modal-backdrop';
          backdrop.setAttribute('data-ui-modal', 'open');

          var dialog = document.createElement('div');
          dialog.className = 'ui-confirm-dialog';
          dialog.setAttribute('role', 'alertdialog');
          dialog.setAttribute('aria-modal', 'true');
          dialog.setAttribute('aria-labelledby', titleId);
          dialog.setAttribute('aria-describedby', bodyId);

          var header = document.createElement('div');
          header.className = 'ui-confirm-dialog-header';
          header.id = titleId;
          header.textContent = cfg.title || 'Confirm Destructive Action';

          var body = document.createElement('div');
          body.className = 'ui-confirm-dialog-body';
          body.id = bodyId;

          var msgP = document.createElement('p');
          msgP.className = 'mb-2';
          msgP.textContent = cfg.message || 'Enter your current password to continue.';

          var label = document.createElement('label');
          label.className = 'small font-weight-bold d-block mb-1';
          label.setAttribute('for', inputId);
          label.textContent = 'Current doctor password';

          var input = document.createElement('input');
          input.id = inputId;
          input.type = 'password';
          input.className = 'form-control form-control-sm';
          input.autocomplete = 'current-password';
          input.placeholder = 'Enter current password to confirm';

          var errDiv = document.createElement('div');
          errDiv.className = 'small text-danger mt-1 ui-d-none';
          errDiv.setAttribute('role', 'alert');

          body.appendChild(msgP);
          body.appendChild(label);
          body.appendChild(input);
          body.appendChild(errDiv);

          var actions = document.createElement('div');
          actions.className = 'ui-confirm-dialog-actions';

          var cancelBtn = document.createElement('button');
          cancelBtn.type = 'button';
          cancelBtn.className = 'ui-btn ui-btn-secondary';
          cancelBtn.setAttribute('data-ui-modal-close', 'cancel');
          cancelBtn.textContent = cfg.cancelLabel || 'Cancel';

          var confirmBtn = document.createElement('button');
          confirmBtn.type = 'button';
          confirmBtn.className = 'ui-btn ui-btn-danger';
          confirmBtn.textContent = cfg.confirmLabel || 'Confirm';

          actions.appendChild(cancelBtn);
          actions.appendChild(confirmBtn);
          dialog.appendChild(header);
          dialog.appendChild(body);
          dialog.appendChild(actions);
          backdrop.appendChild(dialog);
          document.body.appendChild(backdrop);

          var finished = false;
          function finish(val) {
            if (finished) return;
            finished = true;
            if (typeof window.uiCloseModal === 'function') {
              window.uiCloseModal(backdrop, { openerEl: prevFocus, onClosed: function () { backdrop.remove(); } });
            } else {
              if (prevFocus && document.contains(prevFocus) && typeof prevFocus.focus === 'function') {
                try { prevFocus.focus(); } catch (e) { /* noop */ }
              }
              backdrop.remove();
            }
            resolve(val);
          }

          function submit() {
            var pw = String(input.value || '');
            if (!pw) {
              errDiv.textContent = 'Please enter your current password.';
              errDiv.classList.remove('ui-d-none');
              input.focus();
              return;
            }
            finish(pw);
          }

          if (typeof window.uiOpenModal === 'function') {
            window.uiOpenModal(backdrop, prevFocus);
          }
          setTimeout(function () {
            try { input.focus(); } catch (e) { /* noop */ }
          }, 30);

          backdrop.addEventListener('click', function (e) {
            if (e.target === backdrop) finish(null);
          });
          backdrop.addEventListener('ui:escape-modal', function (ev) {
            ev.preventDefault();
            finish(null);
          });
          backdrop.addEventListener('ui:modal-close', function () { finish(null); });
          cancelBtn.addEventListener('click', function () { finish(null); });
          confirmBtn.addEventListener('click', submit);
          input.addEventListener('keydown', function (ev) {
            if (ev.key === 'Enter') {
              ev.preventDefault();
              submit();
            } else if (ev.key === 'Escape') {
              ev.preventDefault();
              finish(null);
            }
          });
        });
      }

      document.getElementById('importBackupBtn').addEventListener('click', function () {
        document.getElementById('importBackupInput').click();
      });

      document.getElementById('importBackupInput').addEventListener('change', function (e) {
        var file = e.target.files && e.target.files[0];
        if (!file) return;
        var reader = new FileReader();
        reader.onload = function () {
          var raw = String(reader.result || '');
          if (!raw.trim()) {
            showFeedback('Selected backup file is empty. Existing clinic data was not modified.', true);
            return;
          }
          var parsed;
          try {
            parsed = JSON.parse(raw);
          } catch (err) {
            showFeedback('Selected file is not a valid clinic backup. Existing clinic data was not modified.', true);
            return;
          }
          var target = (parsed && typeof parsed === 'object' && !Array.isArray(parsed) && parsed.state && typeof parsed.state === 'object' && !Array.isArray(parsed.state))
            ? parsed.state
            : parsed;
          if (!target || typeof target !== 'object' || Array.isArray(target) || !Array.isArray(target.patients) || !Array.isArray(target.appointments)) {
            showFeedback('Invalid Dentagram clinic backup file (missing patients or appointments). Existing clinic data was not modified.', true);
            return;
          }
          var ptCnt = target.patients.length;
          var apptCnt = target.appointments.length;
          var curPts = document.getElementById('metricPatients').textContent || '0';
          promptPasswordConfirm({
            title: 'Replace Clinic Data With Backup?',
            message: 'This backup contains ' + ptCnt + ' patients and ' + apptCnt + ' appointments. Importing it will replace your current ' + curPts + ' patients and overwrite any records added after this backup was exported.',
            confirmLabel: 'Import & Replace Data',
            cancelLabel: 'Cancel'
          }).then(function (password) {
            if (!password) return;
            var payload = Object.assign({}, parsed, { currentPassword: password });
            fetch('/api/local-store/import', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              credentials: 'same-origin',
              body: JSON.stringify(payload)
            })
              .then(function (r) {
                if (r.status === 401) throw new Error('Session expired. Please sign in again in a new tab and retry.');
                return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, data: d }; });
              })
              .then(function (wrap) {
                var res = wrap.data;
                if (wrap.ok && res && res.ok) {
                  applyMetrics(res);
                  showFeedback('Clinic backup restored (' + (res.counts ? res.counts.patients : ptCnt) + ' patients). Any records added after the backup date were replaced.', false);
                  if (window.uiNotify) window.uiNotify('Clinic backup restored');
                  if (window.dentagramSync) window.dentagramSync.notify('import');
                  if (window.pulseLocalStore) window.pulseLocalStore.sync(true);
                } else {
                  showFeedback((res && res.error) || 'Backup file could not be imported. Existing clinic data was not modified.', true);
                }
              })
              .catch(function (err) {
                showFeedback((err && err.message) || 'Backup file could not be imported.', true);
              });
          });
        };
        reader.onerror = function () {
          showFeedback('Could not read the selected backup file. Existing clinic data was not modified.', true);
        };
        reader.readAsText(file);
        e.target.value = '';
      });

      document.getElementById('clearLocalPatientsBtn').addEventListener('click', function () {
        promptPasswordConfirm({
          title: 'Clear All Patient Data?',
          message: 'This permanently deletes all patient records, appointments, clinical notes, bills, lab orders, and communication logs from your clinic account. Clinic settings and education guides remain intact.',
          confirmLabel: 'Clear All Patient Data',
          cancelLabel: 'Cancel'
        }).then(function (password) {
          if (!password) return;
          fetch('/api/local-store/clear-patients', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'same-origin',
            body: JSON.stringify({ currentPassword: password })
          })
            .then(function (r) {
              if (r.status === 401) throw new Error('Session expired. Please sign in again in a new tab and retry.');
              return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, data: d }; });
            })
            .then(function (wrap) {
              var res = wrap.data;
              if (wrap.ok && res && res.ok) {
                applyMetrics(res);
                showFeedback('All patient records cleared. Your clinic workspace is ready for new entries.', false);
                if (window.uiNotify) window.uiNotify('All patient data cleared');
                if (window.dentagramSync) window.dentagramSync.notify('clear-patients');
                if (window.pulseLocalStore) window.pulseLocalStore.sync(true);
              } else {
                showFeedback((res && res.error) || 'Could not clear patient data. Existing clinic data was not modified.', true);
              }
            })
            .catch(function (err) {
              showFeedback((err && err.message) || 'Could not clear patient data.', true);
            });
        });
      });

      document.addEventListener('dentagram:refresh', function (ev) {
        if (ev && ev.detail && ev.detail.source === 'poll') return;
        refreshMetrics(true);
      });

      var pvCurSel = document.getElementById('pvCurrencySelect');
      var pvCurBtn = document.getElementById('pvSaveCurrencyBtn');
      var pvCurFb = document.getElementById('pvCurrencyFeedback');
      var pvCurConv = document.getElementById('pvConvertExistingChk');
      var pvCurPreview = document.getElementById('pvCurrencyPreview');
      var initCur = (document.documentElement && document.documentElement.dataset && document.documentElement.dataset.currency)
        || (window.__DENTAGRAM_DOCTOR__ && window.__DENTAGRAM_DOCTOR__.currencyCode)
        || 'INR';
      if (pvCurSel) pvCurSel.value = initCur;

      if (pvCurConv) {
        pvCurConv.checked = false;
        pvCurConv.disabled = true;
        if (pvCurConv.parentElement) pvCurConv.parentElement.classList.add('ui-d-none');
      }
      if (pvCurPreview) {
        pvCurPreview.classList.add('ui-d-none');
        pvCurPreview.textContent = '';
      }
      if (pvCurBtn && pvCurSel) {
        pvCurBtn.addEventListener('click', function () {
          pvCurBtn.disabled = true;
          var nextCode = pvCurSel.value;
          fetch('/api/currency', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
            credentials: 'same-origin',
            cache: 'no-store',
            body: JSON.stringify({ currencyCode: nextCode, convertExisting: false })
          }).then(function (r) {
            return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, data: d }; });
          }).then(function (wrap) {
            if (!wrap.ok || !wrap.data || !wrap.data.ok) {
              throw new Error((wrap.data && wrap.data.error) || 'Could not update currency.');
            }
            var nextCurrency = wrap.data.currencyCode || nextCode;
            var nextSym = wrap.data.currencySymbol || ((window.dentagramCurrency && typeof window.dentagramCurrency.getSymbol === 'function') ? window.dentagramCurrency.getSymbol(nextCurrency) : '');
            initCur = nextCurrency;
            if (document.documentElement && document.documentElement.dataset) {
              document.documentElement.dataset.currency = nextCurrency;
              if (nextSym) document.documentElement.dataset.currencySymbol = nextSym;
            }
            if (window.__DENTAGRAM_DOCTOR__ && typeof window.__DENTAGRAM_DOCTOR__ === 'object') {
              window.__DENTAGRAM_DOCTOR__.currencyCode = nextCurrency;
              if (nextSym) window.__DENTAGRAM_DOCTOR__.currencySymbol = nextSym;
            }
            if (pvCurPreview) {
              pvCurPreview.style.display = 'none';
              pvCurPreview.textContent = '';
            }
            if (pvCurFb) {
              pvCurFb.className = 'ui-alert ui-alert-success mt-2 mb-0';
              pvCurFb.textContent = 'Clinic currency updated to ' + nextCurrency + (wrap.data.convertedExisting ? ' (existing amounts converted).' : '.');
              pvCurFb.style.display = 'block';
            }
            if (window.dentagramSync) window.dentagramSync.notify('currency');
            if (window.uiNotify) window.uiNotify('Clinic currency updated to ' + nextCurrency + '.', 'success');
            refreshMetrics(true);
            pvCurBtn.disabled = false;
          }).catch(function (err) {
            if (pvCurFb) {
              pvCurFb.className = 'ui-error-banner mt-2 mb-0';
              pvCurFb.textContent = (err && err.message) || 'Could not update currency.';
              pvCurFb.style.display = 'block';
            }
            pvCurBtn.disabled = false;
          });
        });
      }

      var pvLogoImg = document.getElementById('pvClinicLogoImg');
      var pvLogoEmpty = document.getElementById('pvClinicLogoEmpty');
      var pvLogoInput = document.getElementById('pvClinicLogoInput');
      var pvUploadLogoBtn = document.getElementById('pvUploadLogoBtn');
      var pvRemoveLogoBtn = document.getElementById('pvRemoveLogoBtn');
      var pvLogoFb = document.getElementById('pvLogoFeedback');

      function showLogoFeedback(text, isError) {
        if (!pvLogoFb) return;
        pvLogoFb.className = isError ? 'ui-error-banner mt-2 mb-0' : 'ui-alert ui-alert-success mt-2 mb-0';
        pvLogoFb.setAttribute('role', isError ? 'alert' : 'status');
        pvLogoFb.textContent = text;
        pvLogoFb.classList.remove('ui-d-none');
      }

      function applyLogoState(hasLogo, logoUrl, etag) {
        if (window.__DENTAGRAM_DOCTOR__ && typeof window.__DENTAGRAM_DOCTOR__ === 'object') {
          window.__DENTAGRAM_DOCTOR__.hasClinicLogo = Boolean(hasLogo);
          window.__DENTAGRAM_DOCTOR__.clinicLogoUrl = hasLogo ? String(logoUrl || '/api/clinic-logo') : '';
          window.__DENTAGRAM_DOCTOR__.clinicLogoEtag = hasLogo ? String(etag || '') : '';
        }
        if (pvLogoImg) {
          if (hasLogo && logoUrl) {
            pvLogoImg.setAttribute('src', logoUrl);
            pvLogoImg.classList.remove('ui-d-none');
          } else {
            pvLogoImg.removeAttribute('src');
            pvLogoImg.classList.add('ui-d-none');
          }
        }
        if (pvLogoEmpty) pvLogoEmpty.classList.toggle('ui-d-none', Boolean(hasLogo));
        if (pvRemoveLogoBtn) pvRemoveLogoBtn.classList.toggle('ui-d-none', !hasLogo);
      }

      var initDoc = window.__DENTAGRAM_DOCTOR__ || {};
      applyLogoState(Boolean(initDoc.hasClinicLogo), initDoc.clinicLogoUrl || '', initDoc.clinicLogoEtag || '');

      if (pvUploadLogoBtn && pvLogoInput) {
        pvUploadLogoBtn.addEventListener('click', function () {
          pvLogoInput.click();
        });
        pvLogoInput.addEventListener('change', function (e) {
          var file = e.target.files && e.target.files[0];
          e.target.value = '';
          if (!file) return;
          if (file.size > 250 * 1024) {
            showLogoFeedback('Clinic logo must be 250 KB or smaller.', true);
            return;
          }
          var t = String(file.type || '').toLowerCase();
          if (t && t !== 'image/png' && t !== 'image/jpeg' && t !== 'image/jpg') {
            showLogoFeedback('Only PNG and JPG/JPEG clinic logos are supported.', true);
            return;
          }
          pvUploadLogoBtn.disabled = true;
          var fd = new FormData();
          fd.append('logo', file, file.name || 'clinic-logo.png');
          fetch('/api/clinic-logo', {
            method: 'POST',
            credentials: 'same-origin',
            cache: 'no-store',
            body: fd
          })
            .then(function (r) {
              return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, data: d }; });
            })
            .then(function (wrap) {
              if (!wrap.ok || !wrap.data || !wrap.data.ok) {
                throw new Error((wrap.data && wrap.data.error) || 'Could not upload clinic logo.');
              }
              applyLogoState(true, wrap.data.clinicLogoUrl, wrap.data.etag);
              showLogoFeedback('Clinic logo updated. It will appear on Prescriptions, Invoices, Receipts, and Case Papers.', false);
              if (window.uiNotify) window.uiNotify('Clinic logo uploaded.', 'success');
            })
            .catch(function (err) {
              showLogoFeedback((err && err.message) || 'Could not upload clinic logo.', true);
            })
            .finally(function () {
              pvUploadLogoBtn.disabled = false;
            });
        });
      }

      if (pvRemoveLogoBtn) {
        pvRemoveLogoBtn.addEventListener('click', function () {
          pvRemoveLogoBtn.disabled = true;
          fetch('/api/clinic-logo', {
            method: 'DELETE',
            headers: { 'Accept': 'application/json' },
            credentials: 'same-origin',
            cache: 'no-store'
          })
            .then(function (r) {
              return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, data: d }; });
            })
            .then(function (wrap) {
              if (!wrap.ok || !wrap.data || !wrap.data.ok) {
                throw new Error((wrap.data && wrap.data.error) || 'Could not remove clinic logo.');
              }
              applyLogoState(false, '', '');
              showLogoFeedback('Clinic logo removed. Text letterhead will be used.', false);
              if (window.uiNotify) window.uiNotify('Clinic logo removed.', 'success');
            })
            .catch(function (err) {
              showLogoFeedback((err && err.message) || 'Could not remove clinic logo.', true);
            })
            .finally(function () {
              pvRemoveLogoBtn.disabled = false;
            });
        });
      }

      if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { refreshMetrics(); });
      else refreshMetrics();
    })();
