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

      function autoResizeImageForUpload(file, maxDim, maxBytes) {
        return new Promise(function (resolve, reject) {
          var t = String(file.type || '').toLowerCase();
          var isPng = t === 'image/png' || /\.png$/i.test(file.name || '');
          var isJpg = t === 'image/jpeg' || t === 'image/jpg' || /\.jpe?g$/i.test(file.name || '');
          if (!isPng && !isJpg) {
            return reject(new Error('Only PNG and JPG/JPEG images are supported.'));
          }
          var img = new Image();
          var objUrl = URL.createObjectURL(file);
          img.onload = function () {
            URL.revokeObjectURL(objUrl);
            var w = img.naturalWidth || img.width || 1;
            var h = img.naturalHeight || img.height || 1;
            if (file.size <= maxBytes && w <= maxDim && h <= maxDim) {
              return resolve(file);
            }
            var scale = Math.min(1, maxDim / Math.max(w, h));
            var tw = Math.max(1, Math.round(w * scale));
            var th = Math.max(1, Math.round(h * scale));
            var canvas = document.createElement('canvas');
            canvas.width = tw;
            canvas.height = th;
            var ctx = canvas.getContext('2d');
            if (!ctx) return resolve(file);
            if (!isPng) {
              ctx.fillStyle = '#FFFFFF';
              ctx.fillRect(0, 0, tw, th);
            }
            ctx.drawImage(img, 0, 0, tw, th);
            var outMime = isPng ? 'image/png' : 'image/jpeg';
            var qualities = isPng ? [undefined, 0.85, 0.72] : [0.88, 0.76, 0.62, 0.5];
            function tryEncode(idx) {
              var q = qualities[idx];
              var mime = (isPng && idx > 0) ? 'image/jpeg' : outMime;
              if (mime === 'image/jpeg' && isPng) {
                ctx.fillStyle = '#FFFFFF';
                ctx.fillRect(0, 0, tw, th);
                ctx.drawImage(img, 0, 0, tw, th);
              }
              canvas.toBlob(function (blob) {
                if (!blob) return reject(new Error('Could not process image.'));
                if (blob.size <= maxBytes || idx >= qualities.length - 1) {
                  var ext = mime === 'image/png' ? '.png' : '.jpg';
                  return resolve(new File([blob], (file.name || 'image').replace(/\.[^.]+$/, '') + ext, { type: mime }));
                }
                tryEncode(idx + 1);
              }, mime, q);
            }
            tryEncode(0);
          };
          img.onerror = function () {
            URL.revokeObjectURL(objUrl);
            reject(new Error('Could not read the selected image file.'));
          };
          img.src = objUrl;
        });
      }

      function updateLetterheadPreview() {
        var doc = window.__DENTAGRAM_DOCTOR__ || {};
        var clEl = document.getElementById('pvLhClinic');
        var metaEl = document.getElementById('pvLhMeta');
        var docEl = document.getElementById('pvLhDoctor');
        var lhLogo = document.getElementById('pvLhLogo');
        var lhSig = document.getElementById('pvLhSig');
        if (clEl) clEl.textContent = doc.clinicName || 'Dental Clinic';
        if (metaEl) metaEl.textContent = [doc.name, doc.qualification, doc.phone, doc.city].filter(Boolean).join(' · ') || 'Doctor · Address · Phone';
        if (docEl) docEl.textContent = doc.name || 'Authorized Signature';
        if (lhLogo) {
          if (doc.hasClinicLogo && doc.clinicLogoUrl) {
            lhLogo.setAttribute('src', doc.clinicLogoUrl);
            lhLogo.classList.remove('ui-d-none');
          } else {
            lhLogo.removeAttribute('src');
            lhLogo.classList.add('ui-d-none');
          }
        }
        if (lhSig) {
          if (doc.hasClinicSignature && doc.clinicSignatureUrl) {
            lhSig.setAttribute('src', doc.clinicSignatureUrl);
            lhSig.classList.remove('ui-d-none');
          } else {
            lhSig.removeAttribute('src');
            lhSig.classList.add('ui-d-none');
          }
        }
      }

      var initDoc = window.__DENTAGRAM_DOCTOR__ || {};
      applyLogoState(Boolean(initDoc.hasClinicLogo), initDoc.clinicLogoUrl || '', initDoc.clinicLogoEtag || '');
      updateLetterheadPreview();

      if (pvUploadLogoBtn && pvLogoInput) {
        pvUploadLogoBtn.addEventListener('click', function () {
          pvLogoInput.click();
        });
        pvLogoInput.addEventListener('change', function (e) {
          var file = e.target.files && e.target.files[0];
          e.target.value = '';
          if (!file) return;
          pvUploadLogoBtn.disabled = true;
          autoResizeImageForUpload(file, 1024, 240 * 1024)
            .then(function (readyFile) {
              var fd = new FormData();
              fd.append('logo', readyFile, readyFile.name || 'clinic-logo.png');
              return fetch('/api/clinic-logo', {
                method: 'POST',
                credentials: 'same-origin',
                cache: 'no-store',
                body: fd
              });
            })
            .then(function (r) {
              return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, data: d }; });
            })
            .then(function (wrap) {
              if (!wrap.ok || !wrap.data || !wrap.data.ok) {
                throw new Error((wrap.data && wrap.data.error) || 'Could not upload clinic logo.');
              }
              applyLogoState(true, wrap.data.clinicLogoUrl, wrap.data.etag);
              updateLetterheadPreview();
              showLogoFeedback('Clinic logo updated (auto-optimized if needed). It will appear on Prescriptions, Invoices, Receipts, and Case Papers.', false);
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
              updateLetterheadPreview();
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

      // Doctor Signature / Clinic Seal upload
      var pvSigImg = document.getElementById('pvClinicSigImg');
      var pvSigEmpty = document.getElementById('pvClinicSigEmpty');
      var pvSigInput = document.getElementById('pvClinicSigInput');
      var pvUploadSigBtn = document.getElementById('pvUploadSigBtn');
      var pvRemoveSigBtn = document.getElementById('pvRemoveSigBtn');
      var pvSigFb = document.getElementById('pvSigFeedback');

      function showSigFeedback(text, isError) {
        if (!pvSigFb) return;
        pvSigFb.className = isError ? 'ui-error-banner mt-2 mb-0' : 'ui-alert ui-alert-success mt-2 mb-0';
        pvSigFb.setAttribute('role', isError ? 'alert' : 'status');
        pvSigFb.textContent = text;
        pvSigFb.classList.remove('ui-d-none');
      }

      function applySigState(hasSig, sigUrl) {
        if (window.__DENTAGRAM_DOCTOR__ && typeof window.__DENTAGRAM_DOCTOR__ === 'object') {
          window.__DENTAGRAM_DOCTOR__.hasClinicSignature = Boolean(hasSig);
          window.__DENTAGRAM_DOCTOR__.clinicSignatureUrl = hasSig ? String(sigUrl || '/api/clinic-signature') : '';
        }
        if (pvSigImg) {
          if (hasSig && sigUrl) {
            pvSigImg.setAttribute('src', sigUrl);
            pvSigImg.classList.remove('ui-d-none');
          } else {
            pvSigImg.removeAttribute('src');
            pvSigImg.classList.add('ui-d-none');
          }
        }
        if (pvSigEmpty) pvSigEmpty.classList.toggle('ui-d-none', Boolean(hasSig));
        if (pvRemoveSigBtn) pvRemoveSigBtn.classList.toggle('ui-d-none', !hasSig);
        updateLetterheadPreview();
      }

      if (typeof window.uiEnsureQrPdf === 'function') window.uiEnsureQrPdf();
      if (initDoc.hasClinicSignature === true) {
        applySigState(true, initDoc.clinicSignatureUrl || '/api/clinic-signature');
      } else if (initDoc.hasClinicSignature === false) {
        applySigState(false, '');
      } else {
        fetch('/api/clinic-signature', { method: 'HEAD', credentials: 'same-origin', cache: 'no-store' })
          .then(function (r) { if (r.ok) applySigState(true, '/api/clinic-signature?v=' + Date.now()); })
          .catch(function () { /* no signature uploaded yet */ });
      }

      if (pvUploadSigBtn && pvSigInput) {
        pvUploadSigBtn.addEventListener('click', function () { pvSigInput.click(); });
        pvSigInput.addEventListener('change', function (e) {
          var file = e.target.files && e.target.files[0];
          e.target.value = '';
          if (!file) return;
          pvUploadSigBtn.disabled = true;
          autoResizeImageForUpload(file, 800, 200 * 1024)
            .then(function (readyFile) {
              var fd = new FormData();
              fd.append('signature', readyFile, readyFile.name || 'signature.png');
              return fetch('/api/clinic-signature', { method: 'POST', credentials: 'same-origin', cache: 'no-store', body: fd });
            })
            .then(function (r) {
              return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, data: d }; });
            })
            .then(function (wrap) {
              if (!wrap.ok || !wrap.data || !wrap.data.ok) {
                throw new Error((wrap.data && wrap.data.error) || 'Could not upload signature.');
              }
              applySigState(true, (wrap.data.url || '/api/clinic-signature') + (wrap.data.etag ? ('?v=' + encodeURIComponent(wrap.data.etag)) : ('?v=' + Date.now())));
              showSigFeedback('Doctor signature uploaded. It will appear on printed prescriptions, invoices, and consents.', false);
              if (window.uiNotify) window.uiNotify('Signature uploaded.', 'success');
            })
            .catch(function (err) {
              showSigFeedback((err && err.message) || 'Could not upload signature.', true);
            })
            .finally(function () { pvUploadSigBtn.disabled = false; });
        });
      }

      if (pvRemoveSigBtn) {
        pvRemoveSigBtn.addEventListener('click', function () {
          pvRemoveSigBtn.disabled = true;
          fetch('/api/clinic-signature', { method: 'DELETE', headers: { 'Accept': 'application/json' }, credentials: 'same-origin', cache: 'no-store' })
            .then(function (r) {
              return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, data: d }; });
            })
            .then(function (wrap) {
              if (!wrap.ok || !wrap.data || !wrap.data.ok) {
                throw new Error((wrap.data && wrap.data.error) || 'Could not remove signature.');
              }
              applySigState(false, '');
              showSigFeedback('Doctor signature removed.', false);
            })
            .catch(function (err) {
              showSigFeedback((err && err.message) || 'Could not remove signature.', true);
            })
            .finally(function () { pvRemoveSigBtn.disabled = false; });
        });
      }

      /* Simple 3-Step Append-Only CSV Import (Patients, Procedures, Inventory) */
      var CSV_MAX_BYTES = 2 * 1024 * 1024;
      var CSV_MAX_ROWS = 2000;
      var CSV_TARGETS = {
        patients: {
          heading: 'Import Patients (CSV)',
          subtitle: 'Adds new patient records from a CSV spreadsheet. Existing patients and duplicate mobile numbers are never overwritten.',
          dupeLabel: 'Duplicate Mobile',
          step2Hint: 'patient',
          noRowsError: 'CSV file has no patient rows under the header.',
          defaultFileName: 'patients.csv',
          sampleFileName: 'dentagram-patients-sample.csv',
          sampleCsv: '\uFEFFFile #,First Name,Last Name,Mobile,Gender,Age,Email,Allergies,Notes\r\nPF-101,Aarav,Menon,9876501234,Male,32,aarav@example.com,None,Prefers morning slots\r\nPF-102,Meera,Nair,9876505678,Female,28,meera@example.com,Penicillin,Regular scaling\r\n',
          confirmLabel: 'Import Patients',
          confirmNoun: 'Patients',
          importedNoun: 'patients',
          dupeSummaryLabel: 'duplicate mobile / File #',
          syncKey: 'patients',
          previewCols: [
            { label: 'Row', key: 'rowNumber', cls: 'ui-tabular-nums' },
            { label: 'File #', key: 'fileNumber', cls: 'ui-tabular-nums', dashIfEmpty: true },
            { label: 'Name', key: 'name', bold: true },
            { label: 'Mobile', key: 'mobile', cls: 'ui-tabular-nums' },
            { label: 'Email', key: 'email', dashIfEmpty: true },
            { label: 'Gender', key: 'gender' },
            { label: 'Age', key: 'age', cls: 'ui-tabular-nums', dashIfEmpty: true },
            { label: 'Status', key: 'status', isStatus: true },
            { label: 'Note', key: 'reason', cls: 'small text-muted' }
          ],
          validateMapping: function (m) {
            return (m.firstName === undefined && m.fullName === undefined)
              ? 'Please map First Name (or Full Name) before previewing.'
              : '';
          },
          fields: [
            { key: 'fileNumber', label: 'File # (optional)', aliases: ['file number', 'filenumber', 'file no', 'file #', 'chart no', 'chart number', 'patient id', 'mrn', 'uhid', 'reg no', 'registration no', 'card no'] },
            { key: 'firstName', label: 'First Name *', aliases: ['first name', 'firstname', 'first', 'fname', 'given name'] },
            { key: 'lastName', label: 'Last Name', aliases: ['last name', 'lastname', 'last', 'lname', 'surname', 'family name'] },
            { key: 'fullName', label: 'Full Name (optional single col)', aliases: ['full name', 'fullname', 'patient name', 'patient', 'name'] },
            { key: 'mobile', label: 'Mobile', aliases: ['mobile', 'phone', 'phone number', 'contact', 'tel', 'whatsapp', 'cell', 'mobile number'] },
            { key: 'gender', label: 'Gender', aliases: ['gender', 'sex'] },
            { key: 'age', label: 'Age', aliases: ['age', 'years', 'age years'] },
            { key: 'email', label: 'Email', aliases: ['email', 'email address', 'mail', 'e-mail'] },
            { key: 'allergies', label: 'Allergies', aliases: ['allergies', 'allergy', 'drug allergy', 'medical alert'] },
            { key: 'notes', label: 'Notes', aliases: ['notes', 'note', 'remarks', 'remark', 'comments', 'comment'] }
          ]
        },
        procedures: {
          heading: 'Import Procedures Catalog (CSV)',
          subtitle: 'Adds new procedures and pricing tariffs from a CSV spreadsheet. Existing procedures with matching names are never overwritten.',
          dupeLabel: 'Duplicate Name',
          step2Hint: 'procedure',
          noRowsError: 'CSV file has no procedure rows under the header.',
          defaultFileName: 'procedures.csv',
          sampleFileName: 'dentagram-procedures-sample.csv',
          sampleCsv: '\uFEFFCode,Name,Cost,Category,Notes\r\nRCT-02,Root Canal Treatment (Multi-Sitting),4500,Endodontics,Includes two follow-up visits\r\nVNR-01,Ceramic Laminate Veneer,8500,Cosmetic Dentistry,Per tooth shade matched\r\n',
          confirmLabel: 'Import Procedures',
          confirmNoun: 'Procedures',
          importedNoun: 'procedures',
          dupeSummaryLabel: 'duplicate name',
          syncKey: 'settings',
          previewCols: [
            { label: 'Row', key: 'rowNumber', cls: 'ui-tabular-nums' },
            { label: 'Code', key: 'code', cls: 'ui-tabular-nums' },
            { label: 'Name', key: 'name', bold: true },
            { label: 'Category', key: 'category' },
            { label: 'Cost', key: 'cost', cls: 'ui-tabular-nums' },
            { label: 'Status', key: 'status', isStatus: true },
            { label: 'Note', key: 'reason', cls: 'small text-muted' }
          ],
          validateMapping: function (m) {
            if (m.name === undefined) return 'Please map Procedure Name before previewing.';
            if (m.cost === undefined) return 'Please map Cost before previewing.';
            return '';
          },
          fields: [
            { key: 'code', label: 'Code', aliases: ['code', 'procedure code', 'proc code', 'tariff code', 'item code'] },
            { key: 'name', label: 'Name *', aliases: ['name', 'procedure', 'procedure name', 'treatment', 'treatment name', 'service', 'service name'] },
            { key: 'cost', label: 'Cost *', aliases: ['cost', 'price', 'rate', 'fee', 'tariff', 'amount', 'charge'] },
            { key: 'category', label: 'Category', aliases: ['category', 'department', 'group', 'specialty', 'type'] },
            { key: 'notes', label: 'Notes', aliases: ['notes', 'note', 'description', 'remarks', 'details'] }
          ]
        },
        inventory: {
          heading: 'Import Inventory Stock (CSV)',
          subtitle: 'Adds new clinic supply items from a CSV spreadsheet. Existing items with matching SKU or name are never overwritten.',
          dupeLabel: 'Duplicate SKU / Name',
          step2Hint: 'inventory',
          noRowsError: 'CSV file has no inventory rows under the header.',
          defaultFileName: 'inventory.csv',
          sampleFileName: 'dentagram-inventory-sample.csv',
          sampleCsv: '\uFEFFSKU,Name,Category,Stock,Unit,Reorder Level,Unit Cost,Batch No,Expiry Date,Supplier\r\nCON-101,Nitrile Exam Gloves (Box of 100),Consumables,24,Boxes,8,350,BN-2026-01,31/12/2027,DentalCare Supplies\r\nANE-201,Lignocaine 2% Cartridges (Pack of 50),Anesthetics,10,Packs,4,980,LN-882,30/09/2027,MedDent Distributors\r\n',
          confirmLabel: 'Import Items',
          confirmNoun: 'Items',
          importedNoun: 'inventory items',
          dupeSummaryLabel: 'duplicate SKU or name',
          syncKey: 'inventory',
          previewCols: [
            { label: 'Row', key: 'rowNumber', cls: 'ui-tabular-nums' },
            { label: 'SKU', key: 'sku', cls: 'ui-tabular-nums' },
            { label: 'Name', key: 'name', bold: true },
            { label: 'Category', key: 'category' },
            { label: 'Stock', key: 'stock', cls: 'ui-tabular-nums' },
            { label: 'Unit Cost', key: 'unitCost', cls: 'ui-tabular-nums' },
            { label: 'Status', key: 'status', isStatus: true },
            { label: 'Note', key: 'reason', cls: 'small text-muted' }
          ],
          validateMapping: function (m) {
            return m.name === undefined ? 'Please map Item Name before previewing.' : '';
          },
          fields: [
            { key: 'sku', label: 'SKU', aliases: ['sku', 'item code', 'code', 'product code', 'part no'] },
            { key: 'name', label: 'Name *', aliases: ['name', 'item', 'item name', 'product', 'product name', 'material', 'supply'] },
            { key: 'category', label: 'Category', aliases: ['category', 'group', 'type', 'department'] },
            { key: 'stock', label: 'Stock', aliases: ['stock', 'qty', 'quantity', 'on hand', 'count', 'opening stock'] },
            { key: 'unit', label: 'Unit', aliases: ['unit', 'uom', 'pack', 'unit of measure', 'units'] },
            { key: 'reorderLevel', label: 'Reorder Level', aliases: ['reorder level', 'reorder', 'min stock', 'minimum stock', 'threshold', 'alert level'] },
            { key: 'unitCost', label: 'Unit Cost', aliases: ['unit cost', 'cost', 'rate', 'price', 'purchase price', 'unit price'] },
            { key: 'batchNo', label: 'Batch No', aliases: ['batch no', 'batch', 'lot', 'lot no', 'batch number'] },
            { key: 'expiryDate', label: 'Expiry Date', aliases: ['expiry date', 'expiry', 'exp date', 'exp', 'expiration date'] },
            { key: 'supplier', label: 'Supplier', aliases: ['supplier', 'supplier name', 'vendor', 'vendor name', 'manufacturer'] }
          ]
        }
      };

      var csvTargetSel = document.getElementById('csvImportTarget');
      var csvHeadingEl = document.getElementById('csvImportHeading');
      var csvSubtitleEl = document.getElementById('csvImportSubtitle');
      var csvDupesLabelEl = document.getElementById('csvMetricDupesLabel');
      var csvPreviewHeadRow = document.getElementById('csvPreviewHeadRow');
      var csvState = { target: 'patients', csvText: '', fileName: '', headers: [], sampleRow: [], rowCount: 0, mapping: {}, validCount: 0 };
      var csvStep1 = document.getElementById('csvStep1');
      var csvStep2 = document.getElementById('csvStep2');
      var csvStep3 = document.getElementById('csvStep3');
      var csvFb = document.getElementById('csvImportFeedback');
      var csvFileInput = document.getElementById('csvImportFileInput');
      var csvChooseBtn = document.getElementById('csvChooseFileBtn');
      var csvSampleBtn = document.getElementById('csvSampleTemplateBtn');
      var csvMetaEl = document.getElementById('csvSelectedFileMeta');
      var csvMapGrid = document.getElementById('csvMappingGrid');
      var csvStep2Meta = document.getElementById('csvStep2Meta');
      var csvPreviewBtn = document.getElementById('csvRunPreviewBtn');
      var csvConfirmBtn = document.getElementById('csvConfirmImportBtn');

      function getCsvTargetCfg() {
        return CSV_TARGETS[csvState.target] || CSV_TARGETS.patients;
      }

      function applyCsvTargetCopy() {
        var cfg = getCsvTargetCfg();
        if (csvHeadingEl) csvHeadingEl.textContent = cfg.heading;
        if (csvSubtitleEl) csvSubtitleEl.textContent = cfg.subtitle;
        if (csvDupesLabelEl) csvDupesLabelEl.textContent = cfg.dupeLabel;
        if (csvConfirmBtn) csvConfirmBtn.textContent = cfg.confirmLabel;
        if (csvPreviewHeadRow) {
          csvPreviewHeadRow.innerHTML = cfg.previewCols.map(function (c) {
            return '<th>' + escCsvUi(c.label) + '</th>';
          }).join('');
        }
      }

      function escCsvUi(s) {
        return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
          return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
        });
      }

      function showCsvFeedback(msg, isError) {
        if (!csvFb) return;
        if (!msg) {
          csvFb.classList.add('ui-d-none');
          csvFb.textContent = '';
          return;
        }
        csvFb.className = isError ? 'ui-error-banner mb-3' : 'ui-alert ui-alert-success mb-3';
        csvFb.setAttribute('role', isError ? 'alert' : 'status');
        csvFb.textContent = msg;
        csvFb.classList.remove('ui-d-none');
      }

      function setCsvStep(stepNum) {
        if (csvStep1) csvStep1.classList.toggle('ui-d-none', stepNum !== 1);
        if (csvStep2) csvStep2.classList.toggle('ui-d-none', stepNum !== 2);
        if (csvStep3) csvStep3.classList.toggle('ui-d-none', stepNum !== 3);
        [1, 2, 3].forEach(function (n) {
          var badge = document.getElementById('csvStepBadge' + n);
          if (!badge) return;
          badge.classList.toggle('badge-primary', n === stepNum);
          badge.classList.toggle('badge-success', n < stepNum);
          badge.classList.toggle('badge-light', n > stepNum);
          badge.classList.toggle('border', n > stepNum);
        });
      }

      function parseCsvLocalPreview(rawText) {
        var cfg = getCsvTargetCfg();
        var text = String(rawText || '');
        if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1);
        var rows = [];
        var row = [];
        var field = '';
        var inQ = false;
        for (var i = 0; i < text.length; i += 1) {
          var ch = text[i];
          if (inQ) {
            if (ch === '"') {
              if (text[i + 1] === '"') { field += '"'; i += 1; }
              else inQ = false;
            } else field += ch;
            continue;
          }
          if (ch === '"') inQ = true;
          else if (ch === ',') { row.push(field); field = ''; }
          else if (ch === '\r' || ch === '\n') {
            if (ch === '\r' && text[i + 1] === '\n') i += 1;
            row.push(field); field = '';
            if (row.some(function (c) { return String(c).trim() !== ''; })) rows.push(row);
            row = [];
          } else field += ch;
        }
        if (inQ) return { ok: false, error: 'CSV has an unclosed quoted field.' };
        row.push(field);
        if (row.some(function (c) { return String(c).trim() !== ''; })) rows.push(row);
        if (!rows.length) return { ok: false, error: 'CSV file is empty.' };
        var headers = rows[0].map(function (h, idx) { return String(h || '').trim() || ('Column ' + (idx + 1)); });
        var dataRows = rows.slice(1);
        if (!dataRows.length) return { ok: false, error: cfg.noRowsError };
        if (dataRows.length > CSV_MAX_ROWS) return { ok: false, error: 'CSV exceeds the 2,000 row limit (' + dataRows.length + ' rows found).' };
        return { ok: true, headers: headers, sampleRow: dataRows[0] || [], rowCount: dataRows.length };
      }

      function autoMapCsvHeaders(headers, fields) {
        var used = {};
        var map = {};
        fields.forEach(function (tf) {
          for (var i = 0; i < headers.length; i += 1) {
            if (used[i]) continue;
            var norm = String(headers[i] || '').toLowerCase().replace(/[_\-]+/g, ' ').replace(/\.+$/g, '').trim();
            if (tf.aliases.indexOf(norm) >= 0) {
              map[tf.key] = i;
              used[i] = true;
              break;
            }
          }
        });
        fields.forEach(function (tf) {
          if (map[tf.key] !== undefined) return;
          for (var j = 0; j < headers.length; j += 1) {
            if (used[j]) continue;
            var norm2 = String(headers[j] || '').toLowerCase().replace(/[_\-]+/g, ' ').replace(/\.+$/g, '').trim();
            if (tf.aliases.some(function (a) { return a.length >= 4 && norm2.indexOf(a) >= 0; })) {
              map[tf.key] = j;
              used[j] = true;
              break;
            }
          }
        });
        return map;
      }

      function renderCsvMappingGrid() {
        if (!csvMapGrid) return;
        var cfg = getCsvTargetCfg();
        var html = cfg.fields.map(function (tf) {
          var selIdx = csvState.mapping[tf.key];
          var opts = '<option value="">-- Skip --</option>' + csvState.headers.map(function (h, i) {
            return '<option value="' + i + '"' + (selIdx === i ? ' selected' : '') + '>' + escCsvUi(h) + '</option>';
          }).join('');
          var sampleVal = (selIdx !== undefined && csvState.sampleRow[selIdx] !== undefined) ? String(csvState.sampleRow[selIdx]).trim() : '';
          return '<div class="col-12 col-md-6 mb-2">' +
            '<label class="small font-weight-bold mb-1" for="csvMap_' + tf.key + '">' + escCsvUi(tf.label) + '</label>' +
            '<select id="csvMap_' + tf.key + '" class="form-control form-control-sm js-csv-map-select" data-csv-target="' + tf.key + '">' + opts + '</select>' +
            '<div class="small text-muted text-truncate" id="csvSample_' + tf.key + '">' + (sampleVal ? ('Sample: ' + escCsvUi(sampleVal)) : 'Not mapped') + '</div>' +
          '</div>';
        }).join('');
        csvMapGrid.innerHTML = html;
        if (csvStep2Meta) csvStep2Meta.textContent = 'Loaded "' + csvState.fileName + '" (' + csvState.rowCount + ' rows, ' + csvState.headers.length + ' columns). Match each column to the ' + cfg.step2Hint + ' field below.';
      }

      function resetCsvWizard() {
        var keepTarget = csvTargetSel && CSV_TARGETS[csvTargetSel.value] ? csvTargetSel.value : 'patients';
        csvState = { target: keepTarget, csvText: '', fileName: '', headers: [], sampleRow: [], rowCount: 0, mapping: {}, validCount: 0 };
        applyCsvTargetCopy();
        if (csvFileInput) csvFileInput.value = '';
        if (csvMetaEl) csvMetaEl.textContent = 'Max 2 MB · Up to 2,000 rows · Append-only';
        showCsvFeedback('', false);
        setCsvStep(1);
      }

      applyCsvTargetCopy();

      if (csvTargetSel) {
        csvTargetSel.addEventListener('change', resetCsvWizard);
      }

      if (csvSampleBtn) {
        csvSampleBtn.addEventListener('click', function () {
          var cfg = getCsvTargetCfg();
          var blob = new Blob([cfg.sampleCsv], { type: 'text/csv;charset=utf-8' });
          var url = URL.createObjectURL(blob);
          var a = document.createElement('a');
          a.href = url;
          a.download = cfg.sampleFileName;
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
          URL.revokeObjectURL(url);
        });
      }

      if (csvChooseBtn && csvFileInput) {
        csvChooseBtn.addEventListener('click', function () { csvFileInput.click(); });
        csvFileInput.addEventListener('change', function (e) {
          var file = e.target.files && e.target.files[0];
          if (!file) return;
          var cfg = getCsvTargetCfg();
          showCsvFeedback('', false);
          if (file.size > CSV_MAX_BYTES) {
            showCsvFeedback('Selected CSV file exceeds the 2 MB limit.', true);
            e.target.value = '';
            return;
          }
          var reader = new FileReader();
          reader.onload = function () {
            var raw = String(reader.result || '');
            var parsed = parseCsvLocalPreview(raw);
            if (!parsed.ok) {
              showCsvFeedback(parsed.error, true);
              return;
            }
            csvState.csvText = raw;
            csvState.fileName = file.name || cfg.defaultFileName;
            csvState.headers = parsed.headers;
            csvState.sampleRow = parsed.sampleRow;
            csvState.rowCount = parsed.rowCount;
            csvState.mapping = autoMapCsvHeaders(parsed.headers, cfg.fields);
            if (csvMetaEl) csvMetaEl.textContent = csvState.fileName + ' (' + csvState.rowCount + ' rows)';
            renderCsvMappingGrid();
            setCsvStep(2);
          };
          reader.onerror = function () {
            showCsvFeedback('Could not read the selected CSV file.', true);
          };
          reader.readAsText(file);
        });
      }

      if (csvMapGrid) {
        csvMapGrid.addEventListener('change', function (e) {
          var sel = e.target && e.target.closest ? e.target.closest('.js-csv-map-select') : null;
          if (!sel) return;
          var key = sel.getAttribute('data-csv-target');
          var val = sel.value;
          var sampleEl = document.getElementById('csvSample_' + key);
          if (val === '') {
            delete csvState.mapping[key];
            if (sampleEl) sampleEl.textContent = 'Not mapped';
          } else {
            var idx = parseInt(val, 10);
            csvState.mapping[key] = idx;
            var sv = csvState.sampleRow[idx] !== undefined ? String(csvState.sampleRow[idx]).trim() : '';
            if (sampleEl) sampleEl.textContent = sv ? ('Sample: ' + sv) : 'Empty in first row';
          }
        });
      }

      var csvBack1 = document.getElementById('csvBackToStep1Btn');
      var csvBack2 = document.getElementById('csvBackToStep2Btn');
      var csvReset = document.getElementById('csvResetBtn');
      if (csvBack1) csvBack1.addEventListener('click', function () { showCsvFeedback('', false); setCsvStep(1); });
      if (csvBack2) csvBack2.addEventListener('click', function () { showCsvFeedback('', false); setCsvStep(2); });
      if (csvReset) csvReset.addEventListener('click', resetCsvWizard);

      if (csvPreviewBtn) {
        csvPreviewBtn.addEventListener('click', function () {
          var cfg = getCsvTargetCfg();
          showCsvFeedback('', false);
          var mapErr = cfg.validateMapping(csvState.mapping);
          if (mapErr) {
            showCsvFeedback(mapErr, true);
            return;
          }
          csvPreviewBtn.disabled = true;
          fetch('/api/import/csv', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
            credentials: 'same-origin',
            body: JSON.stringify({
              target: csvState.target,
              csvText: csvState.csvText,
              fileName: csvState.fileName,
              mapping: csvState.mapping,
              dryRun: true
            })
          })
            .then(function (r) {
              return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, data: d }; });
            })
            .then(function (wrap) {
              if (!wrap.ok || !wrap.data || !wrap.data.ok) {
                throw new Error((wrap.data && wrap.data.error) || 'Could not preview CSV import.');
              }
              var d = wrap.data;
              csvState.validCount = Number(d.validCount || 0);
              document.getElementById('csvMetricTotal').textContent = String(d.totalRows || 0);
              document.getElementById('csvMetricValid').textContent = String(d.validCount || 0);
              document.getElementById('csvMetricDupes').textContent = String(d.duplicateCount || 0);
              document.getElementById('csvMetricSkipped').textContent = String(d.skippedCount || 0);
              applyCsvTargetCopy();
              if (csvFb) {
                var warnParts = [];
                if (Number(d.skippedCount || 0) > 0) {
                  warnParts.push(d.skippedCount + ' row' + (d.skippedCount === 1 ? '' : 's') + ' skipped (check Note column for invalid email, <10-digit mobile, or missing name)');
                }
                if (Number(d.warningCount || 0) > 0) {
                  warnParts.push(d.warningCount + ' row' + (d.warningCount === 1 ? '' : 's') + ' with unrecognized gender left Unspecified');
                }
                if (warnParts.length) {
                  csvFb.className = 'ui-alert ui-alert-warning mb-3';
                  csvFb.setAttribute('role', 'alert');
                  csvFb.textContent = warnParts.join('. ') + '.';
                  csvFb.classList.remove('ui-d-none');
                }
              }
              var pBody = document.getElementById('csvPreviewBody');
              var rows = Array.isArray(d.preview) ? d.preview : [];
              if (pBody) {
                pBody.innerHTML = rows.length ? rows.map(function (row) {
                  var cells = cfg.previewCols.map(function (col) {
                    var rawVal = row[col.key];
                    var val = col.dashIfEmpty ? (rawVal || '—') : rawVal;
                    if (col.isStatus) {
                      var stCls = rawVal === 'import' ? 'ui-status-confirmed' : ((rawVal === 'duplicate' || rawVal === 'warning') ? 'ui-status-waiting' : 'ui-status-cancelled');
                      var stLbl = rawVal === 'import' ? 'Import' : (rawVal === 'duplicate' ? 'Duplicate' : (rawVal === 'warning' ? 'Warning' : 'Skip'));
                      return '<td data-label="' + escCsvUi(col.label) + '"><span class="ui-status ' + stCls + '">' + stLbl + '</span></td>';
                    }
                    var resolvedCls = (col.key === 'reason' && row.status === 'skip')
                      ? 'small text-danger font-weight-semibold'
                      : ((col.key === 'reason' && row.status === 'duplicate') ? 'small ui-text-warn font-weight-semibold' : (col.cls || ''));
                    var clsAttr = resolvedCls ? (' class="' + resolvedCls + '"') : '';
                    var inner = col.bold ? ('<strong>' + escCsvUi(val) + '</strong>') : escCsvUi(val);
                    return '<td' + clsAttr + ' data-label="' + escCsvUi(col.label) + '">' + inner + '</td>';
                  }).join('');
                  return '<tr>' + cells + '</tr>';
                }).join('') : '<tr><td colspan="' + cfg.previewCols.length + '" class="text-center text-muted py-2">No preview rows found.</td></tr>';
              }
              if (csvConfirmBtn) {
                csvConfirmBtn.disabled = csvState.validCount === 0;
                csvConfirmBtn.textContent = csvState.validCount > 0 ? ('Import ' + csvState.validCount + ' ' + cfg.confirmNoun) : 'Nothing to Import';
              }
              var fnEl = document.getElementById('csvPreviewFootnote');
              if (fnEl) fnEl.textContent = d.totalRows > 25 ? ('Showing first 25 of ' + d.totalRows + ' rows.') : ('Showing all ' + d.totalRows + ' rows.');
              setCsvStep(3);
            })
            .catch(function (err) {
              showCsvFeedback((err && err.message) || 'Could not preview CSV import.', true);
            })
            .finally(function () { csvPreviewBtn.disabled = false; });
        });
      }

      if (csvConfirmBtn) {
        csvConfirmBtn.addEventListener('click', function () {
          if (csvState.validCount <= 0) return;
          var cfg = getCsvTargetCfg();
          csvConfirmBtn.disabled = true;
          showCsvFeedback('', false);
          fetch('/api/import/csv', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
            credentials: 'same-origin',
            body: JSON.stringify({
              target: csvState.target,
              csvText: csvState.csvText,
              fileName: csvState.fileName,
              mapping: csvState.mapping,
              dryRun: false
            })
          })
            .then(function (r) {
              if (r.status === 401) throw new Error('Session expired. Please sign in again and retry.');
              return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, data: d }; });
            })
            .then(function (wrap) {
              if (!wrap.ok || !wrap.data || !wrap.data.ok) {
                throw new Error((wrap.data && wrap.data.error) || 'Could not import CSV records.');
              }
              var d = wrap.data;
              applyMetrics(d);
              var summary = 'Imported ' + (d.importedCount || 0) + ' new ' + cfg.importedNoun +
                ((d.duplicateCount || 0) > 0 ? (', skipped ' + d.duplicateCount + ' ' + cfg.dupeSummaryLabel) : '') +
                ((d.skippedCount || 0) > 0 ? (', skipped ' + d.skippedCount + ' invalid rows') : '') + '.';
              resetCsvWizard();
              showCsvFeedback(summary, false);
              if (window.uiNotify) window.uiNotify('Imported ' + (d.importedCount || 0) + ' ' + cfg.importedNoun + '.', 'success');
              if (window.dentagramSync) window.dentagramSync.notify(cfg.syncKey);
              refreshMetrics(true);
            })
            .catch(function (err) {
              showCsvFeedback((err && err.message) || 'Could not import CSV records.', true);
              csvConfirmBtn.disabled = false;
            });
        });
      }

      if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { refreshMetrics(); });
      else refreshMetrics();
    })();
