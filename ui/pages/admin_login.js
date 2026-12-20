(function () {
      var err = new URLSearchParams(window.location.search).get('error');
      var el = document.getElementById('adminErrBanner');
      if (el && err) {
        el.textContent = err === 'locked'
          ? 'Too many failed attempts. Please wait 15 minutes and try again.'
          : 'Invalid administrator password. Please try again.';
        el.classList.add('is-visible');
      }
      var pw = document.getElementById('adminPassword');
      var btn = document.getElementById('toggleAdminPw');
      if (btn && pw) {
        btn.addEventListener('click', function () {
          var show = pw.type === 'password';
          pw.type = show ? 'text' : 'password';
          btn.textContent = show ? 'Hide' : 'Show';
          btn.setAttribute('aria-pressed', show ? 'true' : 'false');
        });
      }
    })();
