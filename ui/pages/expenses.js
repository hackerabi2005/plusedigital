(function(){
          var wrap = document.getElementById('expenseTableWrap');
          var box = document.getElementById('expenseInlineEdit');
          var form = document.getElementById('expenseEditForm');
          var errBox = document.getElementById('expenseEditErr');
          if (!wrap || !box || !form) return;
          function showExpErr(msg) {
            if (errBox) { errBox.textContent = msg; errBox.classList.remove('d-none'); }
            if (window.uiNotify) window.uiNotify(msg, 'error');
          }
          function clearExpErr() {
            if (errBox) { errBox.textContent = ''; errBox.classList.add('d-none'); }
          }
          wrap.addEventListener('click', function(e){
            var btn = e.target.closest('.js-exp-edit');
            if (!btn) return;
            clearExpErr();
            document.getElementById('editExpId').value = btn.getAttribute('data-id') || '';
            document.getElementById('editExpDate').value = btn.getAttribute('data-date') || '';
            document.getElementById('editExpCat').value = btn.getAttribute('data-category') || '';
            document.getElementById('editExpVendor').value = btn.getAttribute('data-vendor') || '';
            document.getElementById('editExpAmt').value = btn.getAttribute('data-amount') || '0';
            document.getElementById('editExpMode').value = btn.getAttribute('data-mode') || 'UPI';
            document.getElementById('editExpNotes').value = btn.getAttribute('data-notes') || '';
            box.style.display = 'block';
            document.getElementById('editExpCat').focus();
          });
          function closeExpEdit(refocus) {
            clearExpErr();
            box.style.display = 'none';
            if (refocus) {
              var primaryInp = document.getElementById('expCat');
              if (primaryInp && typeof primaryInp.focus === 'function') primaryInp.focus();
            }
          }
          document.getElementById('cancelExpEditBtn').addEventListener('click', function(){ closeExpEdit(true); });
          document.addEventListener('keydown', function(e){
            if (e.key === 'Escape' && box.style.display !== 'none' && window.getComputedStyle(box).display !== 'none') {
              e.preventDefault();
              closeExpEdit(true);
            }
          });
          form.addEventListener('submit', function(e){
            e.preventDefault();
            clearExpErr();
            var sb = form.querySelector('button[type="submit"]');
            if (sb && sb.disabled) return;
            var data = Object.fromEntries(new FormData(form).entries());
            var amtNum = Number(data.amount);
            if (!Number.isFinite(amtNum) || amtNum <= 0) {
              showExpErr('Expense amount must be greater than zero.');
              return;
            }
            if (sb) { sb.disabled = true; sb.setAttribute('aria-busy', 'true'); }
            fetch('/expense/update', { method:'POST', headers:{'Content-Type':'application/json'}, credentials:'same-origin', body: JSON.stringify(data) })
              .then(function(r){
                return r.text().then(function(txt){
                  if (!r.ok) {
                    var msg = 'Could not update expense.';
                    try { var j = JSON.parse(txt); if (j && (j.error || j.message)) msg = j.error || j.message; } catch (_) { if (txt && txt.trim() && txt.trim().charAt(0) !== '<') msg = txt.trim(); }
                    throw new Error(msg);
                  }
                  return txt;
                });
              })
              .then(function(html){
                closeExpEdit(true);
                var tmp = document.createElement('div');
                tmp.innerHTML = html;
                var oobBadge = tmp.querySelector('#expenseTotalBadge');
                if (oobBadge) {
                  var curBadge = document.getElementById('expenseTotalBadge');
                  if (curBadge) curBadge.outerHTML = oobBadge.outerHTML;
                  oobBadge.remove();
                }
                if (window.uiSwapHtml) {
                  window.uiSwapHtml(wrap, tmp.innerHTML);
                } else {
                  wrap.innerHTML = tmp.innerHTML;
                  if (window.htmx) window.htmx.process(wrap);
                }
                if (window.uiNotify) window.uiNotify('Expense updated', 'success');
              })
              .catch(function(err){
                showExpErr((err && err.message) || 'Could not update expense.');
              })
              .finally(function(){
                if (sb) { sb.disabled = false; sb.removeAttribute('aria-busy'); }
              });
          });
        })();
