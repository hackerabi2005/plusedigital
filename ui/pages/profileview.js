(function () {

      function formatSavedAtIST(iso) {
        if (!iso) return 'Synced';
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
            showFeedback('Selected file is not valid JSON. Existing clinic data was not modified.', true);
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
          var confirmPromise = window.uiConfirm
            ? window.uiConfirm({
                title: 'Replace Clinic Data With Backup?',
                message: 'This backup contains ' + ptCnt + ' patients and ' + apptCnt + ' appointments. Importing it will replace your current ' + curPts + ' patients and overwrite any records added after this backup was exported.',
                confirmLabel: 'Import & Replace Data',
                cancelLabel: 'Cancel',
                danger: true
              })
            : Promise.resolve(true);

          confirmPromise.then(function (confirmed) {
            if (!confirmed) return;
            fetch('/api/local-store/import', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              credentials: 'same-origin',
              body: JSON.stringify(parsed)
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
        var confirmPromise = window.uiConfirm
          ? window.uiConfirm({
              title: 'Clear All Patient Data?',
              message: 'This permanently deletes all patient records, appointments, clinical notes, bills, lab orders, and communication logs from your isolated clinic workspace. Clinic settings and education guides remain intact.',
              confirmLabel: 'Clear All Patient Data',
              cancelLabel: 'Cancel',
              danger: true
            })
          : Promise.resolve(true);

        confirmPromise.then(function (confirmed) {
          if (!confirmed) return;
          fetch('/api/local-store/clear-patients', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'same-origin',
            body: '{}'
          })
            .then(function (r) { return r.json(); })
            .then(function (res) {
              applyMetrics(res);
              showFeedback('All patient records cleared. Your clinic workspace is ready for new entries.', false);
              if (window.uiNotify) window.uiNotify('All patient data cleared');
              if (window.dentagramSync) window.dentagramSync.notify('clear-patients');
              if (window.pulseLocalStore) window.pulseLocalStore.sync(true);
            })
            .catch(function () {
              showFeedback('Could not clear patient data.', true);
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

      function updateCurrencyPreview() {
        if (!pvCurPreview || !pvCurSel) return;
        var nextCode = pvCurSel.value;
        var conv = Boolean(pvCurConv && pvCurConv.checked);
        if (!conv || nextCode === initCur) {
          pvCurPreview.style.display = 'none';
          pvCurPreview.textContent = '';
          return;
        }
        pvCurPreview.textContent = 'Calculating conversion preview\u2026';
        pvCurPreview.style.display = 'block';
        fetch('/api/currency/convert?amount=1000&from=' + encodeURIComponent(initCur) + '&to=' + encodeURIComponent(nextCode), { credentials: 'same-origin' })
          .then(function (r) { return r.ok ? r.json() : null; })
          .then(function (res) {
            if (!res || !res.ok || res.converted == null) {
              pvCurPreview.textContent = 'Existing invoices, fees, and expenses will be converted from ' + initCur + ' to ' + nextCode + ' on save.';
              return;
            }
            var rateTxt = Number(res.rate || 0).toFixed(4);
            pvCurPreview.textContent = 'Preview: 1,000 ' + initCur + ' \u2192 ' + Number(res.converted).toLocaleString('en-US', { maximumFractionDigits: 2 }) + ' ' + nextCode + ' (rate ' + rateTxt + '). Existing records will be converted on save.';
          })
          .catch(function () {
            pvCurPreview.textContent = 'Existing invoices, fees, and expenses will be converted from ' + initCur + ' to ' + nextCode + ' on save.';
          });
      }
      if (pvCurSel) pvCurSel.addEventListener('change', updateCurrencyPreview);
      if (pvCurConv) pvCurConv.addEventListener('change', updateCurrencyPreview);
      if (pvCurBtn && pvCurSel) {
        pvCurBtn.addEventListener('click', function () {
          pvCurBtn.disabled = true;
          var nextCode = pvCurSel.value;
          var conv = Boolean(document.getElementById('pvConvertExistingChk') && document.getElementById('pvConvertExistingChk').checked);
          fetch('/api/currency', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
            credentials: 'same-origin',
            cache: 'no-store',
            body: JSON.stringify({ currencyCode: nextCode, convertExisting: conv })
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

      if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { refreshMetrics(); });
      else refreshMetrics();
    })();
