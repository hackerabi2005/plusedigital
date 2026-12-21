(function(){
          var pf = document.getElementById('doctorProfileForm');
          var pa = document.getElementById('profileSaveAlert');
          if (pf) pf.addEventListener('submit', function(e){
            e.preventDefault();
            var btn = pf.querySelector('button[type="submit"]');
            if (btn && btn.disabled) return;
            if (btn) btn.disabled = true;
            var data = Object.fromEntries(new FormData(pf).entries());
            var phoneInp = document.getElementById('profPhone');
            if (phoneInp) phoneInp.removeAttribute('aria-invalid');
            fetch('/api/profile/update', { method:'POST', headers:{'Content-Type':'application/json','Accept':'application/json'}, credentials:'same-origin', cache:'no-store', body: JSON.stringify(data) })
              .then(function(r){ return r.json().catch(function(){ return {}; }).then(function(d){ return { ok: r.ok, status: r.status, data: d }; }); })
              .then(function(wrap){
                var res = wrap.data || {};
                var isOk = Boolean(wrap.ok && res.ok);
                pa.className = isOk ? 'ui-alert ui-alert-success mb-3' : 'ui-error-banner mb-3';
                pa.setAttribute('role', isOk ? 'status' : 'alert');
                pa.textContent = isOk ? 'Profile updated & clinic branding applied.' : (res.error || 'Could not update profile.');
                pa.style.display = 'block';
                if (isOk) {
                  var updatedDoc = res.doctor || data || {};
                  if (window.__DENTAGRAM_DOCTOR__ && typeof window.__DENTAGRAM_DOCTOR__ === 'object') {
                    Object.assign(window.__DENTAGRAM_DOCTOR__, updatedDoc);
                    if (data.doctorName && !window.__DENTAGRAM_DOCTOR__.name) window.__DENTAGRAM_DOCTOR__.name = data.doctorName;
                  }
                  var nextDocName = updatedDoc.doctorName || updatedDoc.name || data.doctorName || '';
                  var nextClinicName = updatedDoc.clinicName || data.clinicName || '';
                  if (nextDocName) {
                    document.querySelectorAll('.TsDoctorName').forEach(function (el) { el.textContent = nextDocName; });
                  }
                  if (nextClinicName) {
                    document.querySelectorAll('.ui-brand-name, [data-clinic-name]').forEach(function (el) { el.textContent = nextClinicName; });
                  }
                  if (window.dentagramSync) window.dentagramSync.notify('profile');
                  if (window.uiNotify) window.uiNotify('Profile updated.', 'success');
                  if (btn) btn.disabled = false;
                } else {
                  if (phoneInp && /phone/i.test(String(res.error || ''))) {
                    phoneInp.setAttribute('aria-invalid', 'true');
                    if (typeof phoneInp.focus === 'function') phoneInp.focus();
                  }
                  if (typeof pa.scrollIntoView === 'function') pa.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                  if (btn) btn.disabled = false;
                }
              }).catch(function(){
                pa.className = 'ui-error-banner mb-3';
                pa.setAttribute('role', 'alert');
                pa.textContent = 'Could not update profile. Please check your connection and retry.';
                pa.style.display = 'block';
                if (btn) btn.disabled = false;
              });
          });
          var pwf = document.getElementById('doctorPasswordForm');
          var pwa = document.getElementById('pwSaveAlert');
          if (pwf) pwf.addEventListener('submit', function(e){
            e.preventDefault();
            var btn = pwf.querySelector('button[type="submit"]');
            if (btn && btn.disabled) return;
            if (btn) btn.disabled = true;
            var data = Object.fromEntries(new FormData(pwf).entries());
            fetch('/api/profile/password', { method:'POST', headers:{'Content-Type':'application/json','Accept':'application/json'}, credentials:'same-origin', cache:'no-store', body: JSON.stringify(data) })
              .then(function(r){ return r.json().catch(function(){ return {}; }).then(function(d){ return { ok: r.ok, status: r.status, data: d }; }); })
              .then(function(wrap){
                var res = wrap.data || {};
                var isOk = Boolean(wrap.ok && res.ok);
                pwa.className = isOk ? 'ui-alert ui-alert-success mb-2' : 'ui-error-banner mb-2';
                pwa.setAttribute('role', isOk ? 'status' : 'alert');
                pwa.textContent = isOk ? 'Password updated securely.' : (res.error || 'Could not update password.');
                pwa.style.display = 'block';
                if (isOk) pwf.reset();
                else if (typeof pwa.scrollIntoView === 'function') pwa.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
              }).catch(function(){
                pwa.className = 'ui-error-banner mb-2';
                pwa.setAttribute('role', 'alert');
                pwa.textContent = 'Could not update password. Please retry.';
                pwa.style.display = 'block';
              }).finally(function(){ if (btn) btn.disabled = false; });
          });
        })();
