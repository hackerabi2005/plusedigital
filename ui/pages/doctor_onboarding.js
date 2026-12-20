(function () {
      var form = document.getElementById('onboardingForm');
      var docEl = document.getElementById('doctorName');
      var clinicEl = document.getElementById('clinicName');
      var phoneEl = document.getElementById('phone');
      var branchEl = document.getElementById('branch1Name');
      var qualEl = document.getElementById('qualification');
      var regEl = document.getElementById('registrationNo');
      var phoneErrEl = document.getElementById('onboardPhoneErr');
      var errEl = document.getElementById('onboardClientErr');
      var barEl = document.getElementById('onboardProgressBar');
      var lblEl = document.getElementById('onboardProgressLabel');
      if (!form || !phoneEl) return;

      function isPhoneValid() {
        var digits = String(phoneEl.value || '').replace(/\D/g, '');
        return digits.length >= 10 && digits.length <= 15;
      }

      function updatePhoneState(showEmptyErr) {
        var hasVal = String(phoneEl.value || '').trim().length > 0;
        var invalid = (hasVal || showEmptyErr) && !isPhoneValid();
        phoneEl.classList.toggle('is-invalid', invalid);
        if (phoneErrEl) phoneErrEl.classList.toggle('d-none', !invalid);
      }

      function updateOnboardingChrome() {
        var done = 0;
        if (docEl && docEl.value.trim()) done += 1;
        if (clinicEl && clinicEl.value.trim()) done += 1;
        if (isPhoneValid()) done += 1;
        if (branchEl && branchEl.value.trim()) done += 1;
        if (barEl) {
          barEl.style.width = (done * 25) + '%';
          barEl.setAttribute('aria-valuenow', String(done));
        }
        if (lblEl) lblEl.textContent = done + '/4 essential fields' + (done === 4 ? ' \u2014 ready!' : '');

        var lhClinic = document.getElementById('lhClinic');
        var lhDoctor = document.getElementById('lhDoctor');
        var lhBranch = document.getElementById('lhBranch');
        var lhPhone = document.getElementById('lhPhone');
        if (lhClinic) lhClinic.textContent = (clinicEl && clinicEl.value.trim()) || 'Your Clinic Name';
        if (lhDoctor) {
          var docParts = [(docEl && docEl.value.trim()) || 'Dr. Your Name'];
          if (qualEl && qualEl.value.trim()) docParts.push(qualEl.value.trim());
          if (regEl && regEl.value.trim()) docParts.push('Reg: ' + regEl.value.trim());
          lhDoctor.textContent = docParts.join(' \u00B7 ');
        }
        if (lhBranch) lhBranch.textContent = (branchEl && branchEl.value.trim()) || 'Primary Branch';
        if (lhPhone) lhPhone.textContent = (phoneEl && phoneEl.value.trim()) || 'Contact phone';
      }

      [docEl, clinicEl, phoneEl, branchEl, qualEl, regEl].forEach(function (el) {
        if (!el) return;
        el.addEventListener('input', function () {
          if (el === phoneEl) updatePhoneState(false);
          updateOnboardingChrome();
        });
      });
      phoneEl.addEventListener('blur', function () { updatePhoneState(false); });

      document.querySelectorAll('.js-onboard-pw-toggle').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var inp = document.getElementById(btn.getAttribute('data-target'));
          if (!inp) return;
          var show = inp.type === 'password';
          inp.type = show ? 'text' : 'password';
          btn.setAttribute('aria-pressed', show ? 'true' : 'false');
          btn.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
          var icon = btn.querySelector('i');
          if (icon) icon.className = show ? 'far fa-eye-slash' : 'far fa-eye';
        });
      });

      updateOnboardingChrome();

      form.addEventListener('submit', function (e) {
        if (errEl) { errEl.classList.add('d-none'); errEl.textContent = ''; }
        if (!isPhoneValid()) {
          e.preventDefault();
          updatePhoneState(true);
          if (errEl) {
            errEl.textContent = 'Please enter a valid clinic phone number with 10 to 15 digits.';
            errEl.classList.remove('d-none');
          }
          phoneEl.focus();
        }
      });
    })();
