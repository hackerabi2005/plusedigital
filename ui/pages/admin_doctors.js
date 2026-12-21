(function () {
      function esc(s) {
        return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
          return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
        });
      }
      function fmtClinicMoney(v) {
        if (window.dentagramCurrency && typeof window.dentagramCurrency.formatMoney === 'function') {
          return window.dentagramCurrency.formatMoney(v || 0);
        }
        var code = (document.documentElement && document.documentElement.dataset && document.documentElement.dataset.currency) ||
          (window.__DENTAGRAM_DOCTOR__ && window.__DENTAGRAM_DOCTOR__.currencyCode) || 'USD';
        var num = Number(v || 0);
        try {
          return new Intl.NumberFormat(code === 'INR' ? 'en-IN' : 'en-US', {
            style: 'currency',
            currency: code,
            maximumFractionDigits: Math.abs(num - Math.round(num)) < 1e-6 ? 0 : 2
          }).format(num);
        } catch (e) {
          var sym = (document.documentElement && document.documentElement.dataset && document.documentElement.dataset.currencySymbol) || '$';
          return sym + num.toLocaleString('en-US');
        }
      }
      function randPassword() {
        var chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789@#%';
        var arr = new Uint8Array(12);
        crypto.getRandomValues(arr);
        var out = '';
        for (var i = 0; i < arr.length; i++) out += chars[arr[i] % chars.length];
        return out;
      }

      var lastCredText = '';
      function showAlert(msg, isErr) {
        var el = document.getElementById('adminAlert');
        el.className = 'alert ' + (isErr ? 'alert-danger' : 'alert-success') + ' mb-3';
        el.textContent = msg;
      }
      function showCreds(title, loginId, password) {
        var al = document.getElementById('adminAlert');
        if (al) { al.className = 'alert d-none mb-3'; al.textContent = ''; }
        var loginUrl = window.location.origin + '/account/login';
        document.getElementById('credBannerTitle').textContent = title;
        document.getElementById('credUrl').textContent = loginUrl;
        document.getElementById('credLoginId').textContent = loginId;
        document.getElementById('credPassword').textContent = password;
        document.getElementById('credBanner').style.display = 'block';
        lastCredText = 'Dentagram Doctor Login\nURL: ' + loginUrl + '\nLogin ID: ' + loginId + '\nPassword: ' + password;
      }

      document.getElementById('copyCredsBtn').addEventListener('click', function () {
        var btn = this;
        if (!lastCredText) return;
        function markCopied() {
          btn.textContent = 'Copied!';
          showAlert('Login credentials copied to clipboard.', false);
          setTimeout(function () {
            if (btn) btn.textContent = 'Copy Credentials';
          }, 2200);
        }
        function fallbackCopy() {
          try {
            var ta = document.createElement('textarea');
            ta.value = lastCredText;
            ta.setAttribute('readonly', '');
            ta.style.position = 'fixed';
            ta.style.opacity = '0';
            document.body.appendChild(ta);
            ta.select();
            var ok = document.execCommand && document.execCommand('copy');
            document.body.removeChild(ta);
            if (ok) { markCopied(); return; }
          } catch (e) {
            console.warn('Clipboard fallback copy failed', e);
          }
          showAlert('Could not access clipboard automatically. Please copy the credentials manually.', true);
        }
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(lastCredText).then(markCopied).catch(fallbackCopy);
        } else {
          fallbackCopy();
        }
      });

      var dismissCredBtn = document.getElementById('dismissCredBannerBtn');
      if (dismissCredBtn) {
        dismissCredBtn.addEventListener('click', function () {
          var cb = document.getElementById('credBanner');
          if (cb) cb.style.display = 'none';
        });
      }

      function clearAdminAlert() {
        var al = document.getElementById('adminAlert');
        if (al && !al.classList.contains('d-none')) {
          al.className = 'alert d-none mb-3';
          al.textContent = '';
        }
      }
      var createFormEl = document.getElementById('createDoctorForm');
      if (createFormEl) createFormEl.addEventListener('input', clearAdminAlert);

      var newPwInput = document.getElementById('newPassword');
      var toggleNewPwBtn = document.getElementById('toggleNewPwBtn');
      if (toggleNewPwBtn && newPwInput) {
        toggleNewPwBtn.addEventListener('click', function () {
          var show = newPwInput.type === 'password';
          newPwInput.type = show ? 'text' : 'password';
          toggleNewPwBtn.textContent = show ? 'Hide' : 'Show';
          toggleNewPwBtn.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
          toggleNewPwBtn.setAttribute('aria-pressed', show ? 'true' : 'false');
        });
      }
      document.getElementById('genPwBtn').addEventListener('click', function () {
        document.getElementById('newPassword').value = randPassword();
      });

      function suggestNextLoginId(list) {
        var inp = document.getElementById('newLoginId');
        if (inp && !inp.value) {
          var maxN = 1000;
          (list || []).forEach(function (d) {
            var m = String(d.loginId || '').match(/^DG-(\d+)$/i);
            if (m) maxN = Math.max(maxN, parseInt(m[1], 10));
          });
          inp.value = 'DG-' + (maxN + 1);
        }
        var pw = document.getElementById('newPassword');
        if (pw && !pw.value) pw.value = randPassword();
      }

      var cachedDoctorsList = [];
      function fmtDateIST(iso) {
        if (!iso) return 'Never';
        try {
          return new Intl.DateTimeFormat('en-GB', {
            timeZone: 'Asia/Kolkata',
            day: '2-digit', month: 'short', year: 'numeric'
          }).format(new Date(iso));
        } catch (e) {
          return new Date(iso).toLocaleDateString();
        }
      }

      function renderDoctorsTable() {
        var q = (document.getElementById('adminDocSearch') && document.getElementById('adminDocSearch').value || '').trim().toLowerCase();
        var list = q
          ? cachedDoctorsList.filter(function (d) {
              return [d.loginId, d.doctorName, d.clinicName, d.email, d.status].join(' ').toLowerCase().indexOf(q) !== -1;
            })
          : cachedDoctorsList;
        var tbody = document.getElementById('doctorsTbody');
        if (!list.length) {
          tbody.innerHTML = '<tr><td colspan="7" class="text-center text-muted py-4">' + (cachedDoctorsList.length ? 'No doctor accounts match your search.' : 'No doctor accounts created yet. Create your first isolated doctor login above.') + '</td></tr>';
          return;
        }
        tbody.innerHTML = list.map(function (d) {
          var active = d.status === 'Active';
          var st = d.stats || {};
          var statusPill = !active
            ? '<span class="ui-pill-danger">Suspended</span>'
            : (d.profileCompleted ? '<span class="ui-pill-ok">Active</span>' : '<span class="ui-pill-warn">Pending setup</span>');
          var lastLogin = fmtDateIST(d.lastLoginAt);
          var actPts = Number(st.activePatients != null ? st.activePatients : (st.patients || 0));
          var totPts = Number(st.totalPatients != null ? st.totalPatients : actPts);
          var ptCell = totPts > actPts ? (esc(actPts) + ' <span class="small text-muted">(' + esc(totPts) + ' total)</span>') : esc(actPts);
          return '<tr>' +
            '<td data-label="Login ID" style="white-space:nowrap;"><div><strong>' + esc(d.loginId) + '</strong><div class="small text-muted">' + esc(d.email || '') + '</div></div></td>' +
            '<td data-label="Doctor &amp; clinic"><div><strong>' + esc(d.doctorName || 'Pending setup') + '</strong><div class="small text-muted">' + esc(d.clinicName || 'Not set yet') + '</div></div></td>' +
            '<td data-label="Status">' + statusPill + '</td>' +
            '<td data-label="Patients" class="tabular-nums">' + ptCell + '</td>' +
            '<td data-label="Collected" class="tabular-nums">' + esc(fmtClinicMoney(st.totalCollected || 0)) + '</td>' +
            '<td data-label="Last login" class="small text-muted tabular-nums" style="white-space:nowrap;">' + esc(lastLogin) + '</td>' +
            '<td data-label="Actions" style="white-space:nowrap;">' +
              '<button type="button" class="btn btn-xs btn-outline-secondary mr-1 js-reset-pw" data-id="' + esc(d.id) + '" data-login="' + esc(d.loginId) + '">Reset PW</button>' +
              '<button type="button" class="btn btn-xs btn-outline-secondary mr-1 js-toggle-status" data-id="' + esc(d.id) + '" data-next="' + (active ? 'Suspended' : 'Active') + '">' + (active ? 'Suspend' : 'Activate') + '</button>' +
              '<button type="button" class="btn btn-xs btn-outline-danger js-delete-doc" data-id="' + esc(d.id) + '" data-login="' + esc(d.loginId) + '">Delete</button>' +
            '</td>' +
          '</tr>';
        }).join('');
      }

      function loadDoctors() {
        fetch('/api/admin/doctors', { credentials: 'same-origin', cache: 'no-store' })
          .then(function (r) {
            if (r.status === 401) { window.location.href = '/admin/login'; return null; }
            return r.json();
          })
          .then(function (res) {
            if (!res || !res.ok) return;
            cachedDoctorsList = res.doctors || [];
            var list = cachedDoctorsList;
            document.getElementById('kpiDoctors').textContent = String(list.length);
            document.getElementById('kpiActive').textContent = String(list.filter(function (d) { return d.status === 'Active' && Boolean(d.profileCompleted); }).length);
            document.getElementById('kpiPatients').textContent = String(list.reduce(function (s, d) { return s + Number((d.stats && (d.stats.activePatients != null ? d.stats.activePatients : d.stats.patients)) || 0); }, 0));
            document.getElementById('kpiCollected').textContent = fmtClinicMoney(list.reduce(function (s, d) { return s + Number((d.stats && d.stats.totalCollected) || 0); }, 0));
            suggestNextLoginId(list);
            renderDoctorsTable();
          })
          .catch(function (err) {
            showAlert((err && err.message) || 'Could not load doctor accounts. Please retry.', true);
          });
      }

      var searchDocInp = document.getElementById('adminDocSearch');
      if (searchDocInp) searchDocInp.addEventListener('input', function () { clearAdminAlert(); renderDoctorsTable(); });

      document.getElementById('createDoctorForm').addEventListener('submit', function (e) {
        e.preventDefault();
        var btn = document.getElementById('createDocSubmitBtn');
        if (btn && btn.disabled) return;
        if (btn) btn.disabled = true;
        var payload = {
          loginId: document.getElementById('newLoginId').value.trim(),
          password: document.getElementById('newPassword').value,
          doctorName: document.getElementById('newDocName').value.trim(),
          email: document.getElementById('newDocEmail').value.trim()
        };
        fetch('/api/admin/doctors', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'same-origin',
          cache: 'no-store',
          body: JSON.stringify(payload)
        })
          .then(function (r) { return r.json(); })
          .then(function (res) {
            if (!res || !res.ok) {
              showAlert((res && res.error) || 'Could not create doctor account.', true);
              return;
            }
            showCreds('New Doctor Account Created — Share These Credentials', res.doctor.loginId, res.initialPassword);
            document.getElementById('newLoginId').value = '';
            document.getElementById('newPassword').value = '';
            if (newPwInput) newPwInput.type = 'password';
            if (toggleNewPwBtn) {
              toggleNewPwBtn.textContent = 'Show';
              toggleNewPwBtn.setAttribute('aria-label', 'Show password');
              toggleNewPwBtn.setAttribute('aria-pressed', 'false');
            }
            document.getElementById('newDocName').value = '';
            document.getElementById('newDocEmail').value = '';
            loadDoctors();
          })
          .catch(function () { showAlert('Request failed.', true); })
          .finally(function () { if (btn) btn.disabled = false; });
      });

      var pendingDeleteDoc = null;
      var adminDelModal = document.getElementById('adminDeleteModal');
      var adminDelMsg = document.getElementById('adminDelMsg');
      var confirmAdminDelBtn = document.getElementById('confirmAdminDeleteBtn');

      function closeAdminDeleteModal() {
        pendingDeleteDoc = null;
        if (window.uiCloseModal) window.uiCloseModal(adminDelModal);
        else {
          adminDelModal.style.display = 'none';
          adminDelModal.setAttribute('data-ui-modal', 'closed');
        }
      }

      if (adminDelModal) {
        adminDelModal.addEventListener('ui:modal-close', function () { pendingDeleteDoc = null; });
      }

      function bindAdminDeleteHold(btn, onConfirm) {
        if (!btn) return;
        var HOLD_MS = 1200;
        var timer = null;
        var raf = null;
        var startTs = 0;
        var fired = false;
        function resetHold() {
          if (timer) { clearTimeout(timer); timer = null; }
          if (raf) { cancelAnimationFrame(raf); raf = null; }
          btn.style.backgroundImage = '';
          btn.removeAttribute('data-holding');
          if (!fired) btn.textContent = 'Hold to Delete (1.2s)';
        }
        function tick() {
          var pct = Math.min(100, Math.round(((Date.now() - startTs) / HOLD_MS) * 100));
          btn.style.backgroundImage = 'linear-gradient(90deg, rgba(0,0,0,0.28) ' + pct + '%, transparent ' + pct + '%)';
          if (pct < 100 && btn.getAttribute('data-holding') === '1') {
            raf = requestAnimationFrame(tick);
          }
        }
        function startHold(e) {
          if (btn.disabled || e.button === 2) return;
          if (e.type === 'keydown' && e.key !== ' ' && e.key !== 'Enter') return;
          if (e.type === 'keydown' && e.repeat) return;
          if (e.type === 'keydown') e.preventDefault();
          fired = false;
          startTs = Date.now();
          btn.setAttribute('data-holding', '1');
          btn.textContent = 'Keep holding\u2026';
          raf = requestAnimationFrame(tick);
          timer = setTimeout(function () {
            fired = true;
            resetHold();
            onConfirm();
          }, HOLD_MS);
        }
        btn.addEventListener('pointerdown', startHold);
        btn.addEventListener('pointerup', resetHold);
        btn.addEventListener('pointerleave', resetHold);
        btn.addEventListener('pointercancel', resetHold);
        btn.addEventListener('keydown', startHold);
        btn.addEventListener('keyup', resetHold);
        btn.addEventListener('blur', resetHold);
        btn.addEventListener('click', function (e) {
          e.preventDefault();
        });
      }

      if (confirmAdminDelBtn) {
        bindAdminDeleteHold(confirmAdminDelBtn, function () {
          if (!pendingDeleteDoc) return;
          var targetId = pendingDeleteDoc.id;
          var targetLogin = pendingDeleteDoc.login;
          confirmAdminDelBtn.disabled = true;
          fetch('/api/admin/doctors/delete', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
            credentials: 'same-origin',
            cache: 'no-store',
            body: JSON.stringify({ id: targetId })
          }).then(function (r) {
            if (r.status === 401) { window.location.href = '/admin/login'; return null; }
            return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, data: d }; });
          }).then(function (wrap) {
            if (!wrap) return;
            closeAdminDeleteModal();
            if (wrap.ok && wrap.data && wrap.data.ok) {
              cachedDoctorsList = cachedDoctorsList.filter(function (d) { return String(d.id) !== String(targetId); });
              var credBannerEl = document.getElementById('credBanner');
              var credLoginEl = document.getElementById('credLoginId');
              if (credLoginEl && credLoginEl.textContent.trim() === String(targetLogin || '').trim()) {
                if (credBannerEl) credBannerEl.style.display = 'none';
                lastCredText = '';
              }
              renderDoctorsTable();
              showAlert('Doctor account "' + targetLogin + '" deleted.', false);
              loadDoctors();
            } else {
              showAlert((wrap.data && wrap.data.error) || 'Could not delete doctor account.', true);
            }
          }).catch(function () {
            closeAdminDeleteModal();
            showAlert('Delete request failed.', true);
          }).finally(function () {
            confirmAdminDelBtn.disabled = false;
            confirmAdminDelBtn.textContent = 'Hold to Delete (1.2s)';
          });
        });
      }

      var pendingResetDoc = null;
      var adminResetModal = document.getElementById('adminResetPwModal');
      var adminResetMsg = document.getElementById('adminResetMsg');
      var confirmAdminResetBtn = document.getElementById('confirmAdminResetBtn');

      function closeAdminResetModal() {
        pendingResetDoc = null;
        if (window.uiCloseModal) window.uiCloseModal(adminResetModal);
        else if (adminResetModal) {
          adminResetModal.style.display = 'none';
          adminResetModal.setAttribute('data-ui-modal', 'closed');
        }
      }

      if (confirmAdminResetBtn) {
        confirmAdminResetBtn.addEventListener('click', function () {
          if (!pendingResetDoc) return;
          var targetId = pendingResetDoc.id;
          var targetLogin = pendingResetDoc.login;
          var nextPw = randPassword();
          confirmAdminResetBtn.disabled = true;
          fetch('/api/admin/doctors/reset-password', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'same-origin',
            cache: 'no-store',
            body: JSON.stringify({ id: targetId, password: nextPw })
          }).then(function (r) { return r.json(); }).then(function (res) {
            closeAdminResetModal();
            if (res && res.ok) showCreds('Password Reset — Share Updated Credentials', targetLogin, res.newPassword);
            else showAlert((res && res.error) || 'Password reset failed.', true);
          }).catch(function () {
            closeAdminResetModal();
            showAlert('Password reset request failed.', true);
          }).finally(function () {
            confirmAdminResetBtn.disabled = false;
          });
        });
      }

      document.getElementById('doctorsTbody').addEventListener('click', function (e) {
        var resetBtn = e.target.closest('.js-reset-pw');
        if (resetBtn) {
          pendingResetDoc = {
            id: resetBtn.getAttribute('data-id'),
            login: resetBtn.getAttribute('data-login')
          };
          if (adminResetMsg) {
            adminResetMsg.innerHTML = 'Reset password for doctor account <strong>' + esc(pendingResetDoc.login) + '</strong>?';
          }
          if (window.uiOpenModal) {
            window.uiOpenModal(adminResetModal, resetBtn);
          } else if (adminResetModal) {
            adminResetModal.setAttribute('data-ui-modal', 'open');
            adminResetModal.setAttribute('aria-hidden', 'false');
            adminResetModal.style.display = 'flex';
          }
          setTimeout(function () {
            if (confirmAdminResetBtn && typeof confirmAdminResetBtn.focus === 'function') confirmAdminResetBtn.focus();
          }, 30);
          return;
        }
        var toggleBtn = e.target.closest('.js-toggle-status');
        if (toggleBtn) {
          var targetDocId = toggleBtn.getAttribute('data-id');
          var nextStatus = toggleBtn.getAttribute('data-next');
          var matchedDoc = cachedDoctorsList.find(function (x) { return String(x.id) === String(targetDocId); });
          var docLabel = (matchedDoc && matchedDoc.loginId) || 'this doctor account';
          var runStatusToggle = function () {
            fetch('/api/admin/doctors/status', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
              credentials: 'same-origin',
              body: JSON.stringify({ id: targetDocId, status: nextStatus })
            }).then(function (r) {
              if (r.status === 401) { window.location.href = '/admin/login'; return null; }
              return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, data: d }; });
            }).then(function (wrap) {
              if (!wrap) return;
              if (wrap.ok && wrap.data && wrap.data.ok) {
                showAlert('Doctor account status updated.', false);
                loadDoctors();
              } else {
                showAlert((wrap.data && wrap.data.error) || 'Could not update doctor status.', true);
              }
            }).catch(function () {
              showAlert('Could not update doctor status.', true);
            });
          };
          if (nextStatus === 'Suspended' && typeof window.uiConfirm === 'function') {
            window.uiConfirm({
              title: 'Suspend Doctor Account?',
              message: 'Suspend "' + docLabel + '"? They will be signed out and blocked from signing in until reactivated.',
              confirmLabel: 'Suspend Account',
              danger: true
            }).then(function (ok) { if (ok) runStatusToggle(); });
          } else {
            runStatusToggle();
          }
          return;
        }
        var delBtn = e.target.closest('.js-delete-doc');
        if (delBtn) {
          var delId = delBtn.getAttribute('data-id');
          var delLogin = delBtn.getAttribute('data-login');
          var delDoc = cachedDoctorsList.find(function (x) { return String(x.id) === String(delId); });
          var delStats = (delDoc && delDoc.stats) || {};
          var delPatients = Number(delStats.totalPatients != null ? delStats.totalPatients : (delStats.activePatients != null ? delStats.activePatients : (delStats.patients || 0)));
          var delCollected = Number(delStats.totalCollected || 0);
          pendingDeleteDoc = { id: delId, login: delLogin };
          if (adminDelMsg) {
            adminDelMsg.innerHTML = 'Permanently delete doctor account <strong>' + esc(delLogin) + '</strong>? This will remove <strong>' + esc(delPatients) + ' ' + (delPatients === 1 ? 'patient' : 'patients') + '</strong> and <strong>' + esc(fmtClinicMoney(delCollected)) + '</strong> in billing history.';
          }
          if (window.uiOpenModal) {
            window.uiOpenModal(adminDelModal, delBtn);
          } else {
            adminDelModal.setAttribute('data-ui-modal', 'open');
            adminDelModal.setAttribute('aria-hidden', 'false');
            adminDelModal.style.display = 'flex';
          }
          setTimeout(function () {
            if (confirmAdminDelBtn && typeof confirmAdminDelBtn.focus === 'function') confirmAdminDelBtn.focus();
          }, 30);
        }
      });

      document.getElementById('refreshDoctorsBtn').addEventListener('click', loadDoctors);
      loadDoctors();
    })();
