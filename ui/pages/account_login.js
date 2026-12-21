(function () {
      var form = document.getElementById('loginForm');
      var userInput = document.getElementById('UserName');
      var passInput = document.getElementById('Password');
      var errBanner = document.getElementById('loginErrorBanner');
      var backdrop = document.getElementById('forgotModalBackdrop');
      var openBtn = document.getElementById('openForgotBtn');
      var closeBtn = document.getElementById('closeForgotBtn');
      var cancelBtn = document.getElementById('cancelForgotBtn');

      var params = new URLSearchParams(window.location.search);
      var errCode = params.get('error');
      var preUser = params.get('u');
      var returnUrlVal = params.get('returnUrl');
      var returnInput = document.getElementById('loginReturnUrl');
      if (returnInput && returnUrlVal) returnInput.value = returnUrlVal;
      if (userInput && preUser && !userInput.value) {
        userInput.value = preUser;
      }
      if (errBanner && errCode) {
        if (errCode === 'locked') {
          errBanner.textContent = 'Too many failed sign-in attempts. Please wait 15 minutes and try again.';
        } else {
          errBanner.textContent = 'Invalid Doctor Login ID or password. Please check your credentials and try again.';
        }
        errBanner.classList.add('is-visible');
        if (userInput && userInput.value && passInput) {
          setTimeout(function () {
            if (typeof passInput.focus === 'function') passInput.focus();
          }, 20);
        }
      }

      function openModal() {
        if (window.uiOpenModal) {
          window.uiOpenModal(backdrop, openBtn);
        } else {
          backdrop.setAttribute('data-ui-modal', 'open');
          backdrop.classList.add('is-open');
          backdrop.setAttribute('aria-hidden', 'false');
          backdrop.style.display = 'flex';
          closeBtn.focus();
        }
      }
      function closeModal() {
        if (window.uiCloseModal) {
          window.uiCloseModal(backdrop);
        } else {
          backdrop.setAttribute('data-ui-modal', 'closed');
          backdrop.classList.remove('is-open');
          backdrop.setAttribute('aria-hidden', 'true');
          backdrop.style.display = 'none';
          openBtn.focus();
        }
      }

      var togglePwBtn = document.getElementById('togglePasswordBtn');
      if (togglePwBtn && passInput) {
        togglePwBtn.addEventListener('click', function () {
          var show = passInput.type === 'password';
          passInput.type = show ? 'text' : 'password';
          togglePwBtn.classList.toggle('is-revealed', show);
          togglePwBtn.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
          togglePwBtn.setAttribute('title', show ? 'Hide password' : 'Show password');
          togglePwBtn.setAttribute('aria-pressed', show ? 'true' : 'false');
        });
      }
      if (openBtn) openBtn.addEventListener('click', openModal);
      if (closeBtn) closeBtn.addEventListener('click', closeModal);
      if (cancelBtn) cancelBtn.addEventListener('click', closeModal);
      var copyForgotBtn = document.getElementById('copyForgotRequestBtn');
      var copyForgotStatus = document.getElementById('copyForgotStatus');
      if (copyForgotBtn) {
        copyForgotBtn.addEventListener('click', function () {
          var base = copyForgotBtn.getAttribute('data-copy-text') || 'Hi Clinic Administrator, please reset the password for my Dentagram doctor account.';
          var loginVal = (userInput && userInput.value || '').trim();
          var text = loginVal ? (base + ' Login ID: ' + loginVal) : base;
          var setStatus = function (msg) {
            if (copyForgotStatus) copyForgotStatus.textContent = msg;
          };
          if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(text).then(function () {
              setStatus('Reset request copied.');
            }).catch(function () {
              setStatus('Could not copy automatically — select and copy: ' + text);
            });
          } else {
            var ta = document.createElement('textarea');
            ta.value = text;
            ta.setAttribute('readonly', '');
            ta.style.position = 'fixed';
            ta.style.opacity = '0';
            document.body.appendChild(ta);
            ta.select();
            var ok = false;
            try { ok = Boolean(document.execCommand('copy')); } catch (err) { console.warn('Copy fallback failed:', err); }
            document.body.removeChild(ta);
            setStatus(ok ? 'Reset request copied.' : ('Copy manually: ' + text));
          }
        });
      }
      var submitBtn = form ? form.querySelector('.login-submit') : null;
      function triggerSubmitError() {
        if (!submitBtn) return;
        if (window.uiMotion && typeof window.uiMotion.error === 'function') {
          window.uiMotion.error(submitBtn);
          return;
        }
        submitBtn.classList.remove('is-error');
        void submitBtn.offsetWidth;
        submitBtn.classList.add('is-error');
        setTimeout(function () { submitBtn.classList.remove('is-error'); }, 450);
      }
      window.addEventListener('pageshow', function (ev) {
        if (ev && ev.persisted && submitBtn) {
          submitBtn.disabled = false;
          submitBtn.removeAttribute('aria-busy');
          submitBtn.classList.remove('is-processing', 'is-error', 'is-success');
        }
      });
      if (form) {
        form.addEventListener('submit', function (e) {
          if (submitBtn && submitBtn.getAttribute('aria-busy') === 'true') {
            e.preventDefault();
            return;
          }
          var u = (userInput.value || '').trim();
          var p = (passInput.value || '').trim();
          if (!u || !p) {
            e.preventDefault();
            errBanner.textContent = 'Please enter both your Doctor Login ID and password.';
            errBanner.classList.add('is-visible');
            triggerSubmitError();
            (!u ? userInput : passInput).focus();
            return;
          }
          if (submitBtn) {
            submitBtn.classList.remove('is-error', 'is-success');
            submitBtn.classList.add('is-processing');
            submitBtn.setAttribute('aria-busy', 'true');
            setTimeout(function () { submitBtn.disabled = true; }, 0);
          }
        });
      }
    })();
